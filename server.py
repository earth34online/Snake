from __future__ import annotations

import json
import mimetypes
import os
import queue
import random
import socket
import threading
import time
import uuid
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

import snakeCore as game


publicDir = Path(__file__).resolve().parent / "public"
dataDir = Path(__file__).resolve().parent / "data"
stateFile = dataDir / "server-state.json"
defaultPort = int(os.environ.get("PORT", "3000"))
defaultHost = os.environ.get("HOST", "0.0.0.0")
tickRateSeconds = 0.14
disconnectGraceSeconds = 10
recentMatchLimit = 24
openRoomLimit = 8
liveRoomLimit = 8
leaderboardLimit = 8


def nowIso() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def randomId(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


def normalizeName(name: str | None) -> str:
    return str(name or "").strip().lower()


def ensureDirectory(path: Path) -> None:
    path.mkdir(parents=True, exist_ok=True)


def localAddresses() -> list[str]:
    addresses = {"127.0.0.1"}
    try:
        hostname = socket.gethostname()
        for family, _, _, _, sockaddr in socket.getaddrinfo(hostname, None):
            if family == socket.AF_INET:
                ip = sockaddr[0]
                if ip and not ip.startswith("127."):
                    addresses.add(ip)
    except OSError:
        pass
    return sorted(addresses)


@dataclass
class ClientSession:
    id: str
    roomCode: str | None = None
    roomRole: str | None = None
    eventQueue: queue.Queue = field(default_factory=lambda: queue.Queue(maxsize=256))
    connected: bool = False
    disconnectTimer: threading.Timer | None = None
    matchmakingQueued: bool = False
    streamToken: str = ""


class AppState:
    def __init__(self) -> None:
        self.lock = threading.RLock()
        self.clients: dict[str, ClientSession] = {}
        self.rooms: dict[str, dict[str, Any]] = {}
        self.roomLoops: dict[str, threading.Event] = {}
        self.leaderboard: dict[str, dict[str, Any]] = {}
        self.recentMatches: list[dict[str, Any]] = []
        self.matchmakingQueue: list[dict[str, Any]] = []
        self.bootAt = time.time()
        self.shutdownEvent = threading.Event()
        self.loadPersistedState()

    def loadPersistedState(self) -> None:
        with self.lock:
            self.leaderboard = {}
            self.recentMatches = []
            if not stateFile.exists():
                return
            try:
                payload = json.loads(stateFile.read_text("utf-8"))
                for entry in payload.get("leaderboard", []):
                    if isinstance(entry, dict) and entry.get("key"):
                        self.leaderboard[entry["key"]] = {
                            "key": entry["key"],
                            "name": entry.get("name") or entry["key"],
                            "matches": int(entry.get("matches", 0) or 0),
                            "wins": int(entry.get("wins", 0) or 0),
                            "losses": int(entry.get("losses", 0) or 0),
                            "draws": int(entry.get("draws", 0) or 0),
                            "bestScore": int(entry.get("bestScore", 0) or 0),
                        }
                self.recentMatches = list(payload.get("recentMatches", []))[:recentMatchLimit]
            except (OSError, json.JSONDecodeError, TypeError, ValueError):
                self.leaderboard = {}
                self.recentMatches = []

    def savePersistedState(self) -> None:
        ensureDirectory(dataDir)
        with self.lock:
            payload = {
                "savedAt": nowIso(),
                "leaderboard": list(self.leaderboard.values()),
                "recentMatches": self.recentMatches[:recentMatchLimit],
            }
        stateFile.write_text(json.dumps(payload, ensure_ascii=False, indent=2), "utf-8")

    def createClient(self) -> ClientSession:
        with self.lock:
            client = ClientSession(id=randomId("client"))
            self.clients[client.id] = client
            return client

    def getClientOrRaise(self, clientId: str) -> ClientSession:
        with self.lock:
            client = self.clients.get(clientId)
            if not client:
                raise ValueError("会话不存在，请刷新页面重试")
            return client

    def randomRoomCode(self) -> str:
        alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        while True:
            code = "".join(random.choice(alphabet) for _ in range(5))
            if code not in self.rooms:
                return code

    def pushEvent(self, clientId: str, eventName: str, payload: dict[str, Any]) -> None:
        with self.lock:
            client = self.clients.get(clientId)
            if not client or not client.connected:
                return
            try:
                client.eventQueue.put_nowait((eventName, payload))
            except queue.Full:
                try:
                    client.eventQueue.get_nowait()
                except queue.Empty:
                    pass
                try:
                    client.eventQueue.put_nowait((eventName, payload))
                except queue.Full:
                    pass

    def removeClientFromMatchmaking(self, clientId: str) -> None:
        with self.lock:
            self.matchmakingQueue = [
                entry for entry in self.matchmakingQueue if entry["clientId"] != clientId
            ]
            client = self.clients.get(clientId)
            if client:
                client.matchmakingQueued = False

    def listRoomAudienceIds(self, room: dict[str, Any]) -> list[str]:
        playerIds = [slot["clientId"] for slot in room["slots"] if slot["clientId"]]
        spectatorIds = [spectator["clientId"] for spectator in room["spectators"]]
        return playerIds + spectatorIds

    def addSpectatorToRoom(self, room: dict[str, Any], clientId: str, name: str) -> None:
        existing = next((spectator for spectator in room["spectators"] if spectator["clientId"] == clientId), None)
        if existing:
            return
        spectator = {
            "clientId": clientId,
            "name": str(name or "").strip()[:18] or "观战者",
        }
        room["spectators"].append(spectator)
        room["updatedAt"] = int(time.time() * 1000)
        game.addFeed(room, f"{spectator['name']} 进入了观战席")

    def removeSpectatorFromRoom(self, room: dict[str, Any], clientId: str) -> bool:
        for index, spectator in enumerate(room["spectators"]):
            if spectator["clientId"] == clientId:
                room["spectators"].pop(index)
                room["updatedAt"] = int(time.time() * 1000)
                game.addFeed(room, f"{spectator['name']} 离开了观战席")
                return True
        return False

    def getLobbySnapshot(self) -> dict[str, Any]:
        with self.lock:
            openRooms = [
                {
                    "code": room["code"],
                    "hostName": next((slot["name"] for slot in room["slots"] if slot["clientId"] == room["hostId"]), "房主"),
                    "joinedCount": sum(1 for slot in room["slots"] if slot["clientId"]),
                    "spectatorCount": len(room["spectators"]),
                    "readyCount": sum(1 for slot in room["slots"] if slot["ready"]),
                    "mapPreset": room["settings"]["mapPreset"],
                    "sizePreset": room["settings"]["sizePreset"],
                    "scoreLimit": room["settings"]["scoreLimit"],
                    "foodShuffleInterval": room["settings"]["foodShuffleInterval"],
                }
                for room in sorted(self.rooms.values(), key=lambda item: item["updatedAt"], reverse=True)
                if room["status"] == "lobby" and any(slot["clientId"] for slot in room["slots"])
            ][:openRoomLimit]

            liveRooms = [
                {
                    "code": room["code"],
                    "spectatorCount": len(room["spectators"]),
                    "mapPreset": room["settings"]["mapPreset"],
                    "sizePreset": room["settings"]["sizePreset"],
                    "players": [
                        {
                            "key": slot["key"],
                            "name": slot["name"],
                            "color": slot["color"],
                        }
                        for slot in room["slots"]
                        if slot["clientId"]
                    ],
                }
                for room in sorted(self.rooms.values(), key=lambda item: item["updatedAt"], reverse=True)
                if room.get("game") and room["game"]["status"] == "playing"
            ][:liveRoomLimit]

            leaderboardEntries = sorted(
                self.leaderboard.values(),
                key=lambda item: (-item["wins"], -item["bestScore"], -item["matches"]),
            )[:leaderboardLimit]

            return {
                "openRooms": openRooms,
                "liveRooms": liveRooms,
                "matchmakingQueueSize": len(self.matchmakingQueue),
                "leaderboard": leaderboardEntries,
                "recentMatches": self.recentMatches[:recentMatchLimit],
            }

    def getServerSnapshot(self) -> dict[str, Any]:
        with self.lock:
            return {
                "uptimeSeconds": int(time.time() - self.bootAt),
                "activeClients": sum(1 for client in self.clients.values() if client.connected),
                "totalSessions": len(self.clients),
                "activeRooms": len(self.rooms),
                "playingRooms": sum(1 for room in self.rooms.values() if room["status"] == "playing"),
                "openLobbyRooms": sum(1 for room in self.rooms.values() if room["status"] == "lobby"),
                "matchmakingQueueSize": len(self.matchmakingQueue),
                "leaderboardSize": len(self.leaderboard),
                "recentMatchCount": len(self.recentMatches),
                "savedStateFile": str(stateFile),
            }

    def broadcastLobbySnapshot(self) -> None:
        snapshot = self.getLobbySnapshot()
        with self.lock:
            clientIds = [client.id for client in self.clients.values() if client.connected]
        for clientId in clientIds:
            self.pushEvent(clientId, "lobby-state", snapshot)

    def broadcastRoom(self, room: dict[str, Any]) -> None:
        audience = self.listRoomAudienceIds(room)
        for clientId in audience:
            self.pushEvent(clientId, "room-state", {
                "room": game.serializeRoom(room, clientId)
            })
            if room.get("game"):
                self.pushEvent(clientId, "game-state", {
                    "game": game.serializeGame(room)
                })

    def stopRoomLoop(self, roomCode: str) -> None:
        with self.lock:
            event = self.roomLoops.pop(roomCode, None)
        if event:
            event.set()

    def ensureStatRecord(self, name: str) -> dict[str, Any] | None:
        key = normalizeName(name)
        if not key:
            return None
        if key not in self.leaderboard:
            self.leaderboard[key] = {
                "key": key,
                "name": name,
                "matches": 0,
                "wins": 0,
                "losses": 0,
                "draws": 0,
                "bestScore": 0,
            }
        return self.leaderboard[key]

    def updateLeaderboardEntry(self, name: str, result: str, score: int) -> None:
        with self.lock:
            entry = self.ensureStatRecord(name)
            if not entry:
                return
            entry["name"] = name
            entry["matches"] += 1
            entry["bestScore"] = max(entry["bestScore"], int(score or 0))
            if result == "win":
                entry["wins"] += 1
            elif result == "loss":
                entry["losses"] += 1
            else:
                entry["draws"] += 1
        self.savePersistedState()

    def maybeRecordFinishedMatch(self, room: dict[str, Any]) -> None:
        with self.lock:
            if not room.get("game") or room["game"]["status"] != "ended" or room["game"].get("recorded"):
                return
            snapshot = game.serializeGame(room)
            room["game"]["recorded"] = True

        players = [
            {
                "slotKey": player["slotKey"],
                "name": player["name"],
                "score": player["score"],
            }
            for player in snapshot["players"]
        ]

        for player in players:
            result = "draw"
            if snapshot["winner"]:
                result = "win" if snapshot["winner"] == player["slotKey"] else "loss"
            self.updateLeaderboardEntry(player["name"], result, player["score"])

        with self.lock:
            self.recentMatches.insert(0, {
                "id": f"{room['code']}-{int(time.time() * 1000)}",
                "endedAt": nowIso(),
                "roomCode": room["code"],
                "mapName": snapshot["themeName"],
                "sizeLabel": snapshot["sizeLabel"],
                "resultText": snapshot["resultText"],
                "winner": snapshot["winner"],
                "players": players,
            })
            self.recentMatches = self.recentMatches[:recentMatchLimit]
        self.savePersistedState()

    def getAccountSummary(self, accountName: str) -> dict[str, Any]:
        normalized = normalizeName(accountName)
        with self.lock:
            entry = self.leaderboard.get(normalized) if normalized else None
            history = [
                match for match in self.recentMatches
                if any(normalizeName(player.get("name")) == normalized for player in match.get("players", []))
            ] if normalized else []
            return {
                "accountName": accountName or "",
                "found": bool(entry),
                "stats": entry or {
                    "name": accountName or "",
                    "matches": 0,
                    "wins": 0,
                    "losses": 0,
                    "draws": 0,
                    "bestScore": 0,
                },
                "recentMatches": history[:10],
            }

    def runRoomLoop(self, roomCode: str, stopEvent: threading.Event) -> None:
        while not stopEvent.wait(tickRateSeconds):
            with self.lock:
                room = self.rooms.get(roomCode)
                if not room or not room.get("game") or room["game"]["status"] != "playing":
                    break
                game.advanceGame(room)
                self.broadcastRoom(room)
                if not room.get("game") or room["game"]["status"] != "playing":
                    self.maybeRecordFinishedMatch(room)
                    self.broadcastRoom(room)
                    self.broadcastLobbySnapshot()
                    break
        with self.lock:
            current = self.roomLoops.get(roomCode)
            if current is stopEvent:
                self.roomLoops.pop(roomCode, None)

    def ensureRoomLoop(self, room: dict[str, Any]) -> None:
        self.stopRoomLoop(room["code"])
        stopEvent = threading.Event()
        with self.lock:
            self.roomLoops[room["code"]] = stopEvent
        thread = threading.Thread(
            target=self.runRoomLoop,
            args=(room["code"], stopEvent),
            daemon=True,
        )
        thread.start()

    def joinRoom(self, client: ClientSession, room: dict[str, Any], name: str) -> None:
        self.removeClientFromMatchmaking(client.id)
        game.addPlayerToRoom(room, client.id, name)
        client.roomCode = room["code"]
        client.roomRole = "player"
        self.broadcastRoom(room)
        self.broadcastLobbySnapshot()

    def watchRoom(self, client: ClientSession, room: dict[str, Any], name: str) -> None:
        self.removeClientFromMatchmaking(client.id)
        self.addSpectatorToRoom(room, client.id, name)
        client.roomCode = room["code"]
        client.roomRole = "spectator"
        self.broadcastRoom(room)
        self.broadcastLobbySnapshot()

    def removeClientFromRoom(self, client: ClientSession) -> None:
        self.removeClientFromMatchmaking(client.id)
        if not client.roomCode:
            return

        roomCode = client.roomCode
        previousRole = client.roomRole
        client.roomCode = None
        client.roomRole = None

        with self.lock:
            room = self.rooms.get(roomCode)
        if not room:
            self.broadcastLobbySnapshot()
            return

        if previousRole == "spectator":
            self.removeSpectatorFromRoom(room, client.id)
            result = {
                "shouldDelete": all(not item["clientId"] for item in room["slots"]) and not room["spectators"]
            }
        else:
            result = game.removePlayer(room, client.id)

        self.maybeRecordFinishedMatch(room)
        self.broadcastRoom(room)
        if result["shouldDelete"]:
            self.stopRoomLoop(room["code"])
            with self.lock:
                self.rooms.pop(room["code"], None)
        self.broadcastLobbySnapshot()

    def detachClient(self, clientId: str) -> None:
        with self.lock:
            client = self.clients.get(clientId)
            if not client:
                return
            if client.connected:
                return
            timer = client.disconnectTimer
            client.disconnectTimer = None
        if timer:
            timer.cancel()
        self.removeClientFromRoom(client)
        with self.lock:
            self.clients.pop(clientId, None)

    def markClientDisconnected(self, clientId: str, token: str) -> None:
        with self.lock:
            client = self.clients.get(clientId)
            if not client or client.streamToken != token:
                return
            client.connected = False
            if client.disconnectTimer:
                client.disconnectTimer.cancel()
            client.disconnectTimer = threading.Timer(
                disconnectGraceSeconds,
                lambda: self.detachClient(clientId),
            )
            client.disconnectTimer.daemon = True
            client.disconnectTimer.start()

    def settleMatchmakingQueue(self) -> None:
        while True:
            with self.lock:
                if len(self.matchmakingQueue) < 2:
                    break
                firstEntry = self.matchmakingQueue.pop(0)
                secondEntry = self.matchmakingQueue.pop(0)
                firstClient = self.clients.get(firstEntry["clientId"])
                secondClient = self.clients.get(secondEntry["clientId"])

                if not firstClient or firstClient.roomCode:
                    if secondClient:
                        secondClient.matchmakingQueued = False
                    continue
                if not secondClient or secondClient.roomCode:
                    firstClient.matchmakingQueued = False
                    continue

                room = game.createRoom(self.randomRoomCode(), firstClient.id, firstEntry.get("name"))
                self.rooms[room["code"]] = room
                firstClient.roomCode = room["code"]
                firstClient.roomRole = "player"
                firstClient.matchmakingQueued = False
                secondClient.roomCode = room["code"]
                secondClient.roomRole = "player"
                secondClient.matchmakingQueued = False

                if firstEntry.get("profile"):
                    game.updatePlayerProfile(room, firstClient.id, firstEntry["profile"])
                if firstEntry.get("settings"):
                    game.updateRoomSettings(room, firstClient.id, firstEntry["settings"])

                game.addPlayerToRoom(room, secondClient.id, secondEntry.get("name"))
                if secondEntry.get("profile"):
                    game.updatePlayerProfile(room, secondClient.id, secondEntry["profile"])

                game.addFeed(room, "在线匹配成功，系统已自动开局")
                for slot in room["slots"]:
                    slot["ready"] = True
                game.startMatch(room)
                self.broadcastRoom(room)
                self.ensureRoomLoop(room)

            self.broadcastLobbySnapshot()

    def requireRoom(self, client: ClientSession) -> dict[str, Any]:
        if not client.roomCode:
            raise ValueError("请先创建或加入房间")
        with self.lock:
            room = self.rooms.get(client.roomCode)
        if not room:
            raise ValueError("房间不存在")
        return room

    def requirePlayerRoom(self, client: ClientSession) -> dict[str, Any]:
        room = self.requireRoom(client)
        if client.roomRole != "player" or not game.getSlotByClient(room, client.id):
            raise ValueError("观战者不能执行这个操作")
        return room

    def shutdown(self) -> None:
        self.shutdownEvent.set()
        with self.lock:
            timers = list(self.roomLoops.values())
            for client in self.clients.values():
                if client.disconnectTimer:
                    client.disconnectTimer.cancel()
        for event in timers:
            event.set()
        self.savePersistedState()


APP = AppState()


class SnakeRequestHandler(BaseHTTPRequestHandler):
    server_version = "SnakeWebPython/2.0"

    def log_message(self, format: str, *args: Any) -> None:
        return

    def sendJson(self, statusCode: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(statusCode)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def readJsonBody(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        if len(raw) > 1024 * 1024:
            raise ValueError("请求体过大")
        try:
            return json.loads(raw.decode("utf-8"))
        except json.JSONDecodeError as error:
            raise ValueError("JSON 解析失败") from error

    def handleApiError(self, error: Exception) -> None:
        self.sendJson(400, {
            "ok": False,
            "message": str(error) if isinstance(error, Exception) else "请求失败",
        })

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path == "/api/events":
            self.handleEvents(parsed)
            return
        if parsed.path == "/api/lobby":
            self.sendJson(200, {"ok": True, **APP.getLobbySnapshot()})
            return
        if parsed.path == "/api/health":
            self.sendJson(200, {
                "ok": True,
                "status": "ok",
                "server": APP.getServerSnapshot(),
            })
            return
        if parsed.path == "/api/presets":
            self.sendJson(200, {
                "ok": True,
                "maps": list(game.mapThemes.values()),
                "sizes": list(game.sizePresets.values()),
                "snakeStyles": list(game.snakeStyles.values()),
                "abilities": list(game.specialAbilities.values()),
                "defaults": game.defaultSettings,
            })
            return
        self.serveStatic(parsed.path)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        try:
            if parsed.path == "/api/session":
                client = APP.createClient()
                self.sendJson(200, {
                    "ok": True,
                    "clientId": client.id,
                    "presets": {
                        "maps": list(game.mapThemes.values()),
                        "sizes": list(game.sizePresets.values()),
                        "snakeStyles": list(game.snakeStyles.values()),
                        "abilities": list(game.specialAbilities.values()),
                        "defaults": game.defaultSettings,
                    },
                    "lobby": APP.getLobbySnapshot(),
                })
                return

            body = self.readJsonBody()

            if parsed.path == "/api/create-room":
                client = APP.getClientOrRaise(body.get("clientId"))
                if client.roomCode:
                    raise ValueError("当前会话已经在房间中")
                APP.removeClientFromMatchmaking(client.id)
                room = game.createRoom(APP.randomRoomCode(), client.id, body.get("name"))
                if body.get("profile"):
                    game.updatePlayerProfile(room, client.id, body["profile"])
                if body.get("settings"):
                    game.updateRoomSettings(room, client.id, body["settings"])
                with APP.lock:
                    APP.rooms[room["code"]] = room
                client.roomCode = room["code"]
                client.roomRole = "player"
                APP.broadcastRoom(room)
                APP.broadcastLobbySnapshot()
                self.sendJson(200, {"ok": True, "room": game.serializeRoom(room, client.id)})
                return

            if parsed.path == "/api/join-room":
                client = APP.getClientOrRaise(body.get("clientId"))
                if client.roomCode:
                    raise ValueError("当前会话已经在房间中")
                code = str(body.get("code") or "").strip().upper()
                with APP.lock:
                    room = APP.rooms.get(code)
                if not room:
                    raise ValueError("房间号不存在")
                shouldSpectate = (
                    body.get("spectate") is True
                    or room["status"] == "playing"
                    or all(bool(slot["clientId"]) for slot in room["slots"])
                )
                if shouldSpectate:
                    APP.watchRoom(client, room, body.get("name"))
                else:
                    APP.joinRoom(client, room, body.get("name"))
                    if body.get("profile"):
                        game.updatePlayerProfile(room, client.id, body["profile"])
                APP.broadcastRoom(room)
                APP.broadcastLobbySnapshot()
                self.sendJson(200, {"ok": True, "room": game.serializeRoom(room, client.id)})
                return

            if parsed.path == "/api/watch-room":
                client = APP.getClientOrRaise(body.get("clientId"))
                if client.roomCode:
                    raise ValueError("当前会话已经在房间中")
                code = str(body.get("code") or "").strip().upper()
                with APP.lock:
                    room = APP.rooms.get(code)
                if not room:
                    raise ValueError("房间不存在")
                APP.watchRoom(client, room, body.get("name"))
                self.sendJson(200, {"ok": True, "room": game.serializeRoom(room, client.id)})
                return

            if parsed.path == "/api/update-settings":
                client = APP.getClientOrRaise(body.get("clientId"))
                room = APP.requirePlayerRoom(client)
                game.updateRoomSettings(room, client.id, body.get("settings"))
                APP.broadcastRoom(room)
                APP.broadcastLobbySnapshot()
                self.sendJson(200, {"ok": True})
                return

            if parsed.path == "/api/update-profile":
                client = APP.getClientOrRaise(body.get("clientId"))
                room = APP.requirePlayerRoom(client)
                game.updatePlayerProfile(room, client.id, body.get("profile"))
                APP.broadcastRoom(room)
                APP.broadcastLobbySnapshot()
                self.sendJson(200, {"ok": True})
                return

            if parsed.path == "/api/toggle-ready":
                client = APP.getClientOrRaise(body.get("clientId"))
                room = APP.requirePlayerRoom(client)
                game.toggleReady(room, client.id)
                APP.broadcastRoom(room)
                APP.broadcastLobbySnapshot()
                self.sendJson(200, {"ok": True})
                return

            if parsed.path == "/api/start-game":
                client = APP.getClientOrRaise(body.get("clientId"))
                room = APP.requirePlayerRoom(client)
                if room["hostId"] != client.id:
                    raise ValueError("只有房主可以开始比赛")
                game.startMatch(room)
                APP.broadcastRoom(room)
                APP.broadcastLobbySnapshot()
                APP.ensureRoomLoop(room)
                self.sendJson(200, {"ok": True, "game": game.serializeGame(room)})
                return

            if parsed.path == "/api/input":
                client = APP.getClientOrRaise(body.get("clientId"))
                room = APP.requirePlayerRoom(client)
                game.applyInput(room, client.id, body)
                self.sendJson(200, {"ok": True})
                return

            if parsed.path == "/api/rematch":
                client = APP.getClientOrRaise(body.get("clientId"))
                room = APP.requirePlayerRoom(client)
                game.rematch(room)
                APP.stopRoomLoop(room["code"])
                APP.broadcastRoom(room)
                APP.broadcastLobbySnapshot()
                self.sendJson(200, {"ok": True})
                return

            if parsed.path == "/api/leave-room":
                client = APP.getClientOrRaise(body.get("clientId"))
                APP.removeClientFromRoom(client)
                self.sendJson(200, {"ok": True})
                return

            if parsed.path == "/api/start-matchmaking":
                client = APP.getClientOrRaise(body.get("clientId"))
                if client.roomCode:
                    raise ValueError("请先离开当前房间再开始匹配")
                APP.removeClientFromMatchmaking(client.id)
                with APP.lock:
                    APP.matchmakingQueue.append({
                        "clientId": client.id,
                        "name": body.get("name"),
                        "profile": body.get("profile") or {},
                        "settings": body.get("settings") or {},
                    })
                    client.matchmakingQueued = True
                APP.settleMatchmakingQueue()
                with APP.lock:
                    room = APP.rooms.get(client.roomCode) if client.roomCode else None
                self.sendJson(200, {
                    "ok": True,
                    "queued": client.matchmakingQueued,
                    "queueSize": len(APP.matchmakingQueue),
                    "room": game.serializeRoom(room, client.id) if room else None,
                })
                return

            if parsed.path == "/api/cancel-matchmaking":
                client = APP.getClientOrRaise(body.get("clientId"))
                APP.removeClientFromMatchmaking(client.id)
                APP.broadcastLobbySnapshot()
                self.sendJson(200, {
                    "ok": True,
                    "queued": False,
                    "queueSize": len(APP.matchmakingQueue),
                })
                return

            if parsed.path == "/api/account-summary":
                self.sendJson(200, {
                    "ok": True,
                    "account": APP.getAccountSummary(str(body.get("accountName") or body.get("name") or "").strip()),
                })
                return

            self.sendJson(404, {"ok": False, "message": "接口不存在"})
        except Exception as error:
            self.handleApiError(error)

    def handleEvents(self, parsed) -> None:
        clientId = parse_qs(parsed.query).get("clientId", [""])[0]
        if not clientId:
            self.sendJson(404, {"ok": False, "message": "无效 clientId"})
            return

        try:
            client = APP.getClientOrRaise(clientId)
        except Exception as error:
            self.handleApiError(error)
            return

        token = uuid.uuid4().hex
        with APP.lock:
            if client.disconnectTimer:
                client.disconnectTimer.cancel()
                client.disconnectTimer = None
            client.connected = True
            client.streamToken = token
            client.eventQueue = queue.Queue(maxsize=256)

        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "keep-alive")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()

        try:
            self.wfile.write(b": connected\n\n")
            self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError):
            APP.markClientDisconnected(clientId, token)
            return

        APP.pushEvent(clientId, "welcome", {"clientId": clientId})
        APP.pushEvent(clientId, "lobby-state", APP.getLobbySnapshot())
        if client.roomCode:
            with APP.lock:
                room = APP.rooms.get(client.roomCode)
            if room:
                APP.pushEvent(clientId, "room-state", {"room": game.serializeRoom(room, clientId)})
                if room.get("game"):
                    APP.pushEvent(clientId, "game-state", {"game": game.serializeGame(room)})

        try:
            while not APP.shutdownEvent.is_set():
                with APP.lock:
                    live = APP.clients.get(clientId)
                    if not live or live.streamToken != token or not live.connected:
                        break
                try:
                    eventName, payload = client.eventQueue.get(timeout=12)
                except queue.Empty:
                    self.wfile.write(b": ping\n\n")
                    self.wfile.flush()
                    continue
                encoded = json.dumps(payload, ensure_ascii=False).encode("utf-8")
                self.wfile.write(f"event: {eventName}\n".encode("utf-8"))
                self.wfile.write(b"data: ")
                self.wfile.write(encoded)
                self.wfile.write(b"\n\n")
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        finally:
            APP.markClientDisconnected(clientId, token)

    def serveStatic(self, path: str) -> None:
        requested = "index.html" if path == "/" else path.lstrip("/")
        target = (publicDir / requested).resolve()
        publicRoot = publicDir.resolve()
        if publicRoot not in target.parents and target != publicRoot:
            self.sendJson(403, {"ok": False, "message": "禁止访问"})
            return
        if not target.exists() or not target.is_file():
            self.sendJson(404, {"ok": False, "message": "资源不存在"})
            return
        mimeType, _ = mimetypes.guess_type(str(target))
        body = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", f"{mimeType or 'application/octet-stream'}; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def main() -> None:
    server = ThreadingHTTPServer((defaultHost, defaultPort), SnakeRequestHandler)
    server.daemon_threads = True
    urls = [f"http://localhost:{defaultPort}"]
    if defaultHost == "0.0.0.0":
        urls.extend(f"http://{ip}:{defaultPort}" for ip in localAddresses() if ip != "127.0.0.1")
    elif defaultHost not in ("127.0.0.1", "localhost"):
        urls.append(f"http://{defaultHost}:{defaultPort}")

    print("贪吃蛇网页战场已启动")
    for url in urls:
        print(f"  {url}")

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        APP.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
