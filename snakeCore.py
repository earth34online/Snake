from __future__ import annotations

import copy
import math
import random
import time
import uuid


defaultSettings = {
    "mapPreset": "bamboo",
    "sizePreset": "duel",
    "foodShuffleInterval": 24,
    "scoreLimit": 36,
    "initialLength": 8,
}

sizePresets = {
    "duel": {
        "key": "duel",
        "label": "双龙战场 156 x 88",
        "width": 156,
        "height": 88,
    },
}

mapThemes = {
    "bamboo": {
        "key": "bamboo",
        "name": "龙庭春渚",
        "subtitle": "碧水玉桥",
        "description": "玉桥和水岸把战场拉成长线，适合绕后与反包。",
        "palette": {
            "skyTop": "#101512",
            "skyBottom": "#214336",
            "floorA": "#162620",
            "floorB": "#1f3a30",
            "grid": "rgba(214, 255, 228, 0.6)",
            "mist": "rgba(218, 255, 235, 0.11)",
            "spark": "rgba(208, 255, 226, 0.16)",
            "obstacle": "#4f8668",
            "obstacleEdge": "#e1f6d8",
            "foodCore": "#ffd774",
            "foodGlow": "rgba(255, 218, 112, 0.6)",
            "energyCore": "#8df0de",
            "energyGlow": "rgba(141, 240, 222, 0.48)",
            "accent": "#b8f3c8",
        },
    },
    "ruins": {
        "key": "ruins",
        "name": "烛夜龙阙",
        "subtitle": "赤瓦断墙",
        "description": "残墙把中心切成几段，贴脸争珠更凶。",
        "palette": {
            "skyTop": "#180f10",
            "skyBottom": "#562b22",
            "floorA": "#301915",
            "floorB": "#4c271d",
            "grid": "rgba(255, 219, 184, 0.6)",
            "mist": "rgba(255, 224, 186, 0.08)",
            "spark": "rgba(255, 188, 130, 0.15)",
            "obstacle": "#a86d4d",
            "obstacleEdge": "#ffe6c8",
            "foodCore": "#ffe9b0",
            "foodGlow": "rgba(255, 233, 176, 0.6)",
            "energyCore": "#7ecfff",
            "energyGlow": "rgba(126, 207, 255, 0.44)",
            "accent": "#ffd0a2",
        },
    },
    "glacier": {
        "key": "glacier",
        "name": "寒渊镜海",
        "subtitle": "寒辉冰镜",
        "description": "镜海更开阔，长冲和变线空间都更大。",
        "palette": {
            "skyTop": "#09101c",
            "skyBottom": "#20476f",
            "floorA": "#12243b",
            "floorB": "#17324f",
            "grid": "rgba(201, 234, 255, 0.6)",
            "mist": "rgba(220, 242, 255, 0.12)",
            "spark": "rgba(160, 222, 255, 0.15)",
            "obstacle": "#7ab6da",
            "obstacleEdge": "#eefbff",
            "foodCore": "#ffd899",
            "foodGlow": "rgba(255, 216, 153, 0.58)",
            "energyCore": "#9ef8ff",
            "energyGlow": "rgba(158, 248, 255, 0.46)",
            "accent": "#c5ebff",
        },
    },
}

snakeStyles = {
    "dragon": {
        "key": "dragon",
        "label": "青霄龙",
        "description": "玉鳞长脊，线条最飘。",
        "previewPrimary": "#67d598",
        "previewSecondary": "#efffd0",
        "previewType": "dragon",
    },
    "koi": {
        "key": "koi",
        "label": "赤焰龙",
        "description": "通体暖金，尾势最张扬。",
        "previewPrimary": "#ff9b63",
        "previewSecondary": "#fff0d2",
        "previewType": "koi",
    },
    "mecha": {
        "key": "mecha",
        "label": "玄甲龙",
        "description": "甲片分明，压迫感最强。",
        "previewPrimary": "#7acbff",
        "previewSecondary": "#e5f2ff",
        "previewType": "mecha",
    },
    "inferno": {
        "key": "inferno",
        "label": "炎魔龙",
        "description": "通体岩浆纹路，尾焰翻卷如炬。",
        "previewPrimary": "#ff4d1a",
        "previewSecondary": "#ffe066",
        "previewType": "inferno",
    },
    "thunder": {
        "key": "thunder",
        "label": "雷霆龙",
        "description": "电弧缠身，过境如雷暴。",
        "previewPrimary": "#b388ff",
        "previewSecondary": "#e0f7ff",
        "previewType": "thunder",
    },
    "jade": {
        "key": "jade",
        "label": "苍玉龙",
        "description": "通体翡翠微透，龙息如雾。",
        "previewPrimary": "#4de8b0",
        "previewSecondary": "#e0fff0",
        "previewType": "jade",
    },
}

specialAbilities = {
    "timeStop": {
        "key": "timeStop",
        "label": "时停脉冲",
        "description": "冻结对手 5 tick，强行打断对线。",
        "cooldown": 40,
    },
    "overgrow": {
        "key": "overgrow",
        "label": "龙尾再生",
        "description": "立刻额外长出 3 节，适合稳分或反扑。",
        "cooldown": 30,
    },
    "magnet": {
        "key": "magnet",
        "label": "引力吞食",
        "description": "把食物吸到自己附近，强制改线。",
        "cooldown": 26,
    },
    "phaseShift": {
        "key": "phaseShift",
        "label": "虚相穿梭",
        "description": "进入 4 tick 虚化状态，可穿过蛇身和障碍。",
        "cooldown": 34,
    },
}

directionVectors = {
    "up": {"x": 0, "y": -1, "opposite": "down"},
    "down": {"x": 0, "y": 1, "opposite": "up"},
    "left": {"x": -1, "y": 0, "opposite": "right"},
    "right": {"x": 1, "y": 0, "opposite": "left"},
}

slotDefaults = {
    "alpha": {
        "name": "玩家一",
        "color": "#49d06f",
        "style": "dragon",
        "ability": "timeStop",
    },
    "beta": {
        "name": "玩家二",
        "color": "#ff9362",
        "style": "koi",
        "ability": "magnet",
    },
}

boostMax = 100
boostDrain = 16
boostRegen = 7
boostCooldownTicks = 20
wallDamage = 2
phaseShiftTicks = 4
energyRespawnMoves = 16
energyLifetimeMoves = 12
energyBoostGain = 36
energyCooldownReduce = 10


def nowMs() -> int:
    return int(time.time() * 1000)


def randomSuffix() -> str:
    return uuid.uuid4().hex[:6]


def clamp(value: float, minimum: float, maximum: float) -> float:
    return max(minimum, min(maximum, value))


def keyOf(x: int, y: int) -> str:
    return f"{x},{y}"


def sameCell(a: dict | None, b: dict | None) -> bool:
    return bool(a and b and a["x"] == b["x"] and a["y"] == b["y"])


def trimName(name: str | None, fallback: str) -> str:
    value = str(name or "").strip()
    return value[:18] if value else fallback


def getSizePreset(key: str | None) -> dict:
    return sizePresets.get(str(key), sizePresets[defaultSettings["sizePreset"]])


def getTheme(key: str | None) -> dict:
    return mapThemes.get(str(key), mapThemes[defaultSettings["mapPreset"]])


def getStyle(key: str | None) -> dict:
    return snakeStyles.get(str(key), snakeStyles["dragon"])


def getAbility(key: str | None) -> dict:
    return specialAbilities.get(str(key), specialAbilities["timeStop"])


def addFeed(room: dict, text: str) -> None:
    room["feed"].append({
        "id": f"{nowMs()}-{randomSuffix()}",
        "text": text,
    })
    room["feed"] = room["feed"][-10:]


def emptySlot(key: str) -> dict:
    preset = slotDefaults[key]
    return {
        "key": key,
        "clientId": None,
        "name": preset["name"],
        "color": preset["color"],
        "style": preset["style"],
        "ability": preset["ability"],
        "ready": False,
    }


def createRoom(code: str, hostClientId: str, hostName: str) -> dict:
    room = {
        "code": code,
        "createdAt": nowMs(),
        "updatedAt": nowMs(),
        "status": "lobby",
        "hostId": hostClientId,
        "settings": copy.deepcopy(defaultSettings),
        "slots": [emptySlot("alpha"), emptySlot("beta")],
        "spectators": [],
        "feed": [],
        "game": None,
    }
    hostSlot = room["slots"][0]
    hostSlot["clientId"] = hostClientId
    hostSlot["name"] = trimName(hostName, slotDefaults["alpha"]["name"])
    addFeed(room, f"{hostSlot['name']} 创建了房间 {code}")
    return room


def getSlotByClient(room: dict, clientId: str) -> dict | None:
    return next((slot for slot in room["slots"] if slot["clientId"] == clientId), None)


def getSlotByKey(room: dict, key: str) -> dict | None:
    return next((slot for slot in room["slots"] if slot["key"] == key), None)


def getOpponentSlot(room: dict, slotKey: str) -> dict | None:
    return next((slot for slot in room["slots"] if slot["key"] != slotKey), None)


def addPlayerToRoom(room: dict, clientId: str, playerName: str) -> dict:
    current = getSlotByClient(room, clientId)
    if current:
        return current

    freeSlot = next((slot for slot in room["slots"] if not slot["clientId"]), None)
    if not freeSlot:
        raise ValueError("房间已满")

    freeSlot["clientId"] = clientId
    freeSlot["name"] = trimName(playerName, slotDefaults[freeSlot["key"]]["name"])
    freeSlot["ready"] = False
    freeSlot["color"] = slotDefaults[freeSlot["key"]]["color"]
    freeSlot["style"] = slotDefaults[freeSlot["key"]]["style"]
    freeSlot["ability"] = slotDefaults[freeSlot["key"]]["ability"]
    room["updatedAt"] = nowMs()
    addFeed(room, f"{freeSlot['name']} 加入了房间")
    return freeSlot


def sanitizeSettings(nextSettings: dict | None = None) -> dict:
    settings = copy.deepcopy(defaultSettings)
    nextSettings = nextSettings or {}
    if nextSettings.get("mapPreset") in mapThemes:
        settings["mapPreset"] = nextSettings["mapPreset"]
    if nextSettings.get("sizePreset") in sizePresets:
        settings["sizePreset"] = nextSettings["sizePreset"]
    settings["foodShuffleInterval"] = int(clamp(
        int(nextSettings.get("foodShuffleInterval", settings["foodShuffleInterval"]) or settings["foodShuffleInterval"]),
        10,
        60,
    ))
    settings["scoreLimit"] = int(clamp(
        int(nextSettings.get("scoreLimit", settings["scoreLimit"]) or settings["scoreLimit"]),
        18,
        60,
    ))
    settings["initialLength"] = int(clamp(
        int(nextSettings.get("initialLength", settings["initialLength"]) or settings["initialLength"]),
        6,
        12,
    ))
    return settings


def updateRoomSettings(room: dict, clientId: str, nextSettings: dict | None) -> None:
    if room["hostId"] != clientId:
        raise ValueError("只有房主可以修改战场规则")
    room["settings"] = sanitizeSettings({**room["settings"], **(nextSettings or {})})
    room["updatedAt"] = nowMs()


def updatePlayerProfile(room: dict, clientId: str, payload: dict | None = None) -> None:
    slot = getSlotByClient(room, clientId)
    if not slot:
        raise ValueError("当前不在玩家席位中")
    payload = payload or {}
    slot["name"] = trimName(payload.get("name"), slot["name"])
    color = str(payload.get("color") or "")
    if color.startswith("#") and len(color) == 7:
        slot["color"] = color
    if payload.get("style") in snakeStyles:
        slot["style"] = payload["style"]
    if payload.get("ability") in specialAbilities:
        slot["ability"] = payload["ability"]
    room["updatedAt"] = nowMs()


def toggleReady(room: dict, clientId: str) -> bool:
    if room["status"] != "lobby":
        raise ValueError("只有大厅阶段可以切换准备")
    slot = getSlotByClient(room, clientId)
    if not slot:
        raise ValueError("你还没有加入房间")
    slot["ready"] = not slot["ready"]
    room["updatedAt"] = nowMs()
    addFeed(room, f"{slot['name']}{' 已准备' if slot['ready'] else ' 取消准备'}")
    return slot["ready"]


def canStartMatch(room: dict) -> bool:
    return (
        room["status"] == "lobby"
        and all(slot["clientId"] for slot in room["slots"])
        and all(slot["ready"] for slot in room["slots"])
    )


def buildSnake(startX: int, startY: int, direction: str, length: int) -> list[dict]:
    vector = directionVectors[direction]
    oppositeX = -vector["x"]
    oppositeY = -vector["y"]
    segments = []
    for index in range(length):
        segments.append({
            "x": startX + oppositeX * index,
            "y": startY + oppositeY * index,
        })
    return segments


def createObstacleSet(themeKey: str, width: int, height: int, spawnPoints: list[dict]) -> set[str]:
    obstacleSet: set[str] = set()

    def inSpawnZone(x: int, y: int) -> bool:
        return any(abs(point["x"] - x) <= 8 and abs(point["y"] - y) <= 8 for point in spawnPoints)

    def addCell(x: int, y: int) -> None:
        if x < 2 or x > width - 1 or y < 2 or y > height - 1:
            return
        if inSpawnZone(x, y):
            return
        obstacleSet.add(keyOf(x, y))

    if themeKey == "bamboo":
        leftBand = max(14, width // 4)
        rightBand = min(width - 14, width - width // 4)
        for y in range(10, height - 9):
            if not (height * 0.36 < y < height * 0.64):
                addCell(leftBand + (1 if y % 11 in (0, 1, 2) else 0), y)
                addCell(rightBand - (1 if y % 9 in (0, 1) else 0), y)
        laneY = height // 2
        for x in range(18, width - 17, 12):
            offset = (x // 6) % 5 - 2
            for step in range(-2, 3):
                addCell(x + step, laneY + offset)
    elif themeKey == "ruins":
        midX = width // 2
        midY = height // 2
        for x in range(18, width - 17):
            if x % 4 != 0 and not (midX - 10 < x < midX + 10):
                addCell(x, midY - 12)
                addCell(x, midY + 12)
        for y in range(14, height - 13):
            if y % 5 != 0 and not (midY - 8 < y < midY + 8):
                addCell(midX - 18, y)
                addCell(midX + 18, y)
        for radius in range(0, 11):
            if radius in (4, 5, 6):
                continue
            addCell(midX - 6 + radius, midY - 4)
            addCell(midX - 6 + radius, midY + 4)
        for y in range(midY - 7, midY + 8):
            if y not in (midY - 1, midY, midY + 1):
                addCell(midX - 7, y)
                addCell(midX + 7, y)
    else:
        thirds = [width // 3, width * 2 // 3]
        for index, column in enumerate(thirds):
            for y in range(8, height - 7):
                if (y + index) % 7 not in (0, 1):
                    addCell(column, y)
                    if y % 5 == 0:
                        addCell(column + (1 if index == 0 else -1), y)
        for x in range(14, width - 13, 9):
            ridge = height // 2 + int(math.sin(x / 10) * 8)
            for spread in range(-1, 2):
                addCell(x, ridge + spread)
                if x % 18 == 0:
                    addCell(x + 1, ridge + spread)

    return obstacleSet


def buildOccupiedSet(game: dict, extraCells: list[dict] | None = None) -> set[str]:
    occupied = set(game["obstacleSet"])
    for player in game["players"].values():
        for segment in player["segments"]:
            occupied.add(keyOf(segment["x"], segment["y"]))
    for cell in extraCells or []:
        if cell:
            occupied.add(keyOf(cell["x"], cell["y"]))
    return occupied


def pickRandomFreeCell(game: dict, extraCells: list[dict] | None = None) -> dict | None:
    occupied = buildOccupiedSet(game, extraCells)
    candidates = []
    for x in range(1, game["width"] + 1):
        for y in range(1, game["height"] + 1):
            key = keyOf(x, y)
            if key not in occupied:
                candidates.append({"x": x, "y": y})
    return random.choice(candidates) if candidates else None


def pickNearbyFreeCell(game: dict, origin: dict, radius: int, extraCells: list[dict] | None = None) -> dict | None:
    occupied = buildOccupiedSet(game, extraCells)
    if game.get("food"):
        occupied.discard(keyOf(game["food"]["x"], game["food"]["y"]))
    candidates = []
    for x in range(max(1, origin["x"] - radius), min(game["width"], origin["x"] + radius) + 1):
        for y in range(max(1, origin["y"] - radius), min(game["height"], origin["y"] + radius) + 1):
            if abs(x - origin["x"]) + abs(y - origin["y"]) > radius:
                continue
            key = keyOf(x, y)
            if key not in occupied:
                candidates.append({"x": x, "y": y})
    if candidates:
        return random.choice(candidates)
    return pickRandomFreeCell(game)


def createGameState(room: dict) -> dict:
    settings = room["settings"]
    sizePreset = getSizePreset(settings["sizePreset"])
    theme = getTheme(settings["mapPreset"])
    width = sizePreset["width"]
    height = sizePreset["height"]
    alphaSpawn = {"x": max(12, width // 6), "y": max(12, height // 3)}
    betaSpawn = {"x": width - max(12, width // 6), "y": min(height - 12, height * 2 // 3)}
    obstacleSet = createObstacleSet(theme["key"], width, height, [alphaSpawn, betaSpawn])

    alphaSlot = getSlotByKey(room, "alpha")
    betaSlot = getSlotByKey(room, "beta")
    players = {
        "alpha": {
            "slotKey": "alpha",
            "name": alphaSlot["name"],
            "color": alphaSlot["color"],
            "style": alphaSlot["style"],
            "abilityKey": alphaSlot["ability"],
            "direction": "right",
            "queuedDirection": "right",
            "segments": buildSnake(alphaSpawn["x"], alphaSpawn["y"], "right", settings["initialLength"]),
            "boostMeter": boostMax,
            "boostCooldown": 0,
            "boostHeld": False,
            "boostActive": False,
            "hazardBoostTicks": 0,
            "skillCooldown": 0,
            "pendingSkill": False,
            "frozenTicks": 0,
            "phaseTicks": 0,
        },
        "beta": {
            "slotKey": "beta",
            "name": betaSlot["name"],
            "color": betaSlot["color"],
            "style": betaSlot["style"],
            "abilityKey": betaSlot["ability"],
            "direction": "left",
            "queuedDirection": "left",
            "segments": buildSnake(betaSpawn["x"], betaSpawn["y"], "left", settings["initialLength"]),
            "boostMeter": boostMax,
            "boostCooldown": 0,
            "boostHeld": False,
            "boostActive": False,
            "hazardBoostTicks": 0,
            "skillCooldown": 0,
            "pendingSkill": False,
            "frozenTicks": 0,
            "phaseTicks": 0,
        },
    }

    game = {
        "mode": "duo",
        "status": "playing",
        "tick": 0,
        "moveCount": 0,
        "width": width,
        "height": height,
        "sizeLabel": sizePreset["label"],
        "themeKey": theme["key"],
        "themeName": theme["name"],
        "themePalette": theme["palette"],
        "obstacles": [{"x": int(value.split(",")[0]), "y": int(value.split(",")[1])} for value in obstacleSet],
        "obstacleSet": obstacleSet,
        "food": None,
        "energyNode": None,
        "energyExpireMove": 0,
        "nextEnergySpawnMove": energyRespawnMoves,
        "settings": copy.deepcopy(settings),
        "players": players,
        "winner": None,
        "resultText": "",
        "lastEvent": "大地图战斗开始，先吃食物再抢节奏",
        "lastResolvedTick": 0,
        "recorded": False,
    }
    game["food"] = pickRandomFreeCell(game)
    return game


def startMatch(room: dict) -> None:
    if not canStartMatch(room):
        raise ValueError("需要两位玩家都准备后才能开始")
    room["game"] = createGameState(room)
    room["status"] = "playing"
    room["updatedAt"] = nowMs()
    addFeed(room, "战斗开始，视野已切到各自镜头")


def applyInput(room: dict, clientId: str, payload: dict | None = None) -> None:
    if not room.get("game") or room["game"]["status"] != "playing":
        return
    slot = getSlotByClient(room, clientId)
    if not slot:
        return
    player = room["game"]["players"].get(slot["key"])
    if not player or not player["segments"]:
        return
    payload = payload or {}
    direction = payload.get("direction")
    if direction in directionVectors:
        if directionVectors[player["direction"]]["opposite"] != direction:
            player["queuedDirection"] = direction
    if isinstance(payload.get("boost"), bool):
        player["boostHeld"] = payload["boost"]
    if payload.get("skill") is True:
        player["pendingSkill"] = True


def buildOccupancy(game: dict) -> dict[str, dict]:
    occupancy = {}
    for slotKey, player in game["players"].items():
        for index, segment in enumerate(player["segments"]):
            occupancy[keyOf(segment["x"], segment["y"])] = {
                "slotKey": slotKey,
                "index": index,
            }
    return occupancy


def nextHead(player: dict) -> dict:
    vector = directionVectors[player["direction"]]
    head = player["segments"][0]
    return {
        "x": head["x"] + vector["x"],
        "y": head["y"] + vector["y"],
    }


def applyTrim(player: dict, amount: int) -> int:
    damage = int(clamp(amount, 0, len(player["segments"])))
    if damage > 0:
        del player["segments"][-damage:]
    return damage


def collisionDamage(victimLength: int, hitIndex: int) -> int:
    return max(1, victimLength - hitIndex - 1)


def growTail(player: dict, amount: int) -> None:
    for _ in range(amount):
        tail = player["segments"][-1]
        beforeTail = player["segments"][-2] if len(player["segments"]) > 1 else tail
        dx = tail["x"] - beforeTail["x"]
        dy = tail["y"] - beforeTail["y"]
        player["segments"].append({
            "x": tail["x"] + dx,
            "y": tail["y"] + dy,
        })


def spawnEnergyNode(room: dict, eventText: str) -> bool:
    game = room.get("game")
    if not game or game["status"] != "playing":
        return False
    cell = pickRandomFreeCell(game, [game.get("food")])
    if not cell:
        return False
    game["energyNode"] = cell
    game["energyExpireMove"] = game["moveCount"] + energyLifetimeMoves
    game["nextEnergySpawnMove"] = game["moveCount"] + energyRespawnMoves
    game["lastEvent"] = eventText
    addFeed(room, eventText)
    return True


def activateAbility(room: dict, slotKey: str) -> bool:
    game = room.get("game")
    if not game or game["status"] != "playing":
        return False
    player = game["players"].get(slotKey)
    if not player or not player["segments"] or player["skillCooldown"] > 0 or player["frozenTicks"] > 0:
        return False

    ability = getAbility(player["abilityKey"])
    opponentKey = "beta" if slotKey == "alpha" else "alpha"
    opponent = game["players"].get(opponentKey)
    eventText = ""

    if ability["key"] == "timeStop":
        if not opponent or not opponent["segments"]:
            return False
        opponent["frozenTicks"] = max(opponent["frozenTicks"], 5)
        eventText = f"{player['name']} 释放了时停脉冲，{opponent['name']} 被冻结 5 tick"
    elif ability["key"] == "overgrow":
        growTail(player, 3)
        eventText = f"{player['name']} 启动龙尾再生，长度提升到 {len(player['segments'])}"
    elif ability["key"] == "magnet":
        head = player["segments"][0]
        game["food"] = pickNearbyFreeCell(game, head, 8, [game.get("energyNode")])
        eventText = f"{player['name']} 启动引力吞食，把食物拉到了自己附近"
    elif ability["key"] == "phaseShift":
        player["phaseTicks"] = max(player["phaseTicks"], phaseShiftTicks)
        eventText = f"{player['name']} 启动虚相穿梭，接下来 {phaseShiftTicks} tick 可穿过蛇身和障碍"
    else:
        return False

    player["skillCooldown"] = ability["cooldown"]
    game["lastEvent"] = eventText
    addFeed(room, eventText)
    return True


def finishGame(room: dict, winnerKey: str | None, reasonText: str) -> None:
    if not room.get("game"):
        return
    room["game"]["status"] = "ended"
    room["game"]["winner"] = winnerKey
    room["game"]["resultText"] = reasonText
    room["game"]["lastEvent"] = reasonText
    room["status"] = "ended"
    room["updatedAt"] = nowMs()
    addFeed(room, reasonText)


def evaluateWin(room: dict) -> None:
    game = room.get("game")
    if not game or game["status"] != "playing":
        return
    alphaScore = len(game["players"]["alpha"]["segments"])
    betaScore = len(game["players"]["beta"]["segments"])
    scoreLimit = game["settings"]["scoreLimit"]

    if alphaScore <= 0 and betaScore <= 0:
        finishGame(room, None, "双方同时归零，本局平手")
        return
    if alphaScore <= 0:
        finishGame(room, "beta", f"{game['players']['beta']['name']} 获胜，对手长度归零")
        return
    if betaScore <= 0:
        finishGame(room, "alpha", f"{game['players']['alpha']['name']} 获胜，对手长度归零")
        return
    if alphaScore >= scoreLimit and betaScore >= scoreLimit:
        if alphaScore == betaScore:
            finishGame(room, None, f"双方同时达到 {scoreLimit} 分，本局平手")
        else:
            winnerKey = "alpha" if alphaScore > betaScore else "beta"
            finishGame(room, winnerKey, f"{game['players'][winnerKey]['name']} 率先冲破上限，拿下比赛")
        return
    if alphaScore >= scoreLimit:
        finishGame(room, "alpha", f"{game['players']['alpha']['name']} 达到 {scoreLimit} 分，赢下比赛")
        return
    if betaScore >= scoreLimit:
        finishGame(room, "beta", f"{game['players']['beta']['name']} 达到 {scoreLimit} 分，赢下比赛")


def resolveRound(room: dict, movingKeys: list[str], boostRound: bool) -> None:
    game = room.get("game")
    if not game or game["status"] != "playing":
        return

    participants = [slotKey for slotKey in movingKeys if game["players"][slotKey]["segments"]]
    if not participants:
        return

    for slotKey in participants:
        player = game["players"][slotKey]
        nextDirection = player["queuedDirection"]
        if nextDirection and directionVectors[player["direction"]]["opposite"] != nextDirection:
            player["direction"] = nextDirection

    game["moveCount"] += 1
    occupancy = buildOccupancy(game)
    candidates = {}
    collisions = {}
    obstacleTouches = set()
    preLengths = {
        "alpha": len(game["players"]["alpha"]["segments"]),
        "beta": len(game["players"]["beta"]["segments"]),
    }

    for slotKey in participants:
        candidates[slotKey] = nextHead(game["players"][slotKey])

    if len(participants) == 2:
        firstKey, secondKey = participants
        firstNext = candidates[firstKey]
        secondNext = candidates[secondKey]
        firstHead = game["players"][firstKey]["segments"][0]
        secondHead = game["players"][secondKey]["segments"][0]
        if sameCell(firstNext, secondNext) or (
            sameCell(firstNext, secondHead) and sameCell(secondNext, firstHead)
        ):
            collisions[firstKey] = {
                "type": "opponent",
                "target": secondKey,
                "hitIndex": 0,
                "reason": "正面相撞",
            }
            collisions[secondKey] = {
                "type": "opponent",
                "target": firstKey,
                "hitIndex": 0,
                "reason": "正面相撞",
            }

    foodClaimants = [slotKey for slotKey in participants if sameCell(candidates[slotKey], game.get("food"))]
    uniqueFoodClaim = foodClaimants[0] if len(foodClaimants) == 1 else None
    tailWillVacate = {}

    for slotKey in participants:
        player = game["players"][slotKey]
        tailWillVacate[slotKey] = uniqueFoodClaim != slotKey
        player["boostActive"] = bool(boostRound and player["boostHeld"] and player["boostCooldown"] == 0)

    for slotKey in participants:
        if slotKey in collisions:
            continue
        player = game["players"][slotKey]
        nextPosition = candidates[slotKey]
        if (
            nextPosition["x"] < 1
            or nextPosition["x"] > game["width"]
            or nextPosition["y"] < 1
            or nextPosition["y"] > game["height"]
        ):
            collisions[slotKey] = {
                "type": "wall",
                "target": None,
                "hitIndex": 0,
                "reason": "撞上边界",
            }
            continue

        if keyOf(nextPosition["x"], nextPosition["y"]) in game["obstacleSet"] and player["phaseTicks"] <= 0:
            obstacleTouches.add(slotKey)

        occupied = occupancy.get(keyOf(nextPosition["x"], nextPosition["y"]))
        if not occupied:
            continue

        owner = game["players"][occupied["slotKey"]]
        isTail = occupied["index"] == len(owner["segments"]) - 1
        allowedTailPass = isTail and occupied["slotKey"] in participants and tailWillVacate[occupied["slotKey"]]
        if not allowedTailPass and player["phaseTicks"] <= 0:
            collisions[slotKey] = {
                "type": "self" if occupied["slotKey"] == slotKey else "opponent",
                "target": occupied["slotKey"],
                "hitIndex": occupied["index"],
                "reason": "撞到自己" if occupied["slotKey"] == slotKey else "切线失败",
            }

    for slotKey, collision in list(collisions.items()):
        player = game["players"][slotKey]
        loss = wallDamage
        if collision["type"] == "self":
            loss = collisionDamage(preLengths[slotKey], collision["hitIndex"])
        elif collision["type"] == "opponent":
            loss = collisionDamage(preLengths[collision["target"]], collision["hitIndex"])
        removed = applyTrim(player, loss)
        game["lastEvent"] = f"{player['name']}{collision['reason']}，损失 {removed} 节"

    successfulMoves = [slotKey for slotKey in participants if slotKey not in collisions and game["players"][slotKey]["segments"]]
    foodConsumedBy = None

    for slotKey in successfulMoves:
        player = game["players"][slotKey]
        nextPosition = candidates[slotKey]
        grows = uniqueFoodClaim == slotKey and sameCell(nextPosition, game.get("food"))
        player["segments"].insert(0, nextPosition)
        if not grows:
            player["segments"].pop()
        else:
            foodConsumedBy = slotKey
            game["lastEvent"] = f"{player['name']} 抢到食物，长度提升到 {len(player['segments'])}"

        if slotKey in obstacleTouches:
            removed = applyTrim(player, 1)
            player["hazardBoostTicks"] = max(player["hazardBoostTicks"], 1)
            player["boostMeter"] = int(clamp(player["boostMeter"] + 24, 0, boostMax))
            game["lastEvent"] = f"{player['name']} 擦过障碍，损失 {removed} 节但触发冲刺"

        if game.get("energyNode") and sameCell(nextPosition, game["energyNode"]):
            player["boostMeter"] = int(clamp(player["boostMeter"] + energyBoostGain, 0, boostMax))
            player["boostCooldown"] = 0
            player["hazardBoostTicks"] = max(player["hazardBoostTicks"], 1)
            player["skillCooldown"] = max(0, player["skillCooldown"] - energyCooldownReduce)
            game["energyNode"] = None
            game["energyExpireMove"] = 0
            game["nextEnergySpawnMove"] = game["moveCount"] + energyRespawnMoves
            game["lastEvent"] = f"{player['name']} 夺下能量裂隙，推进节奏瞬间回暖"
            addFeed(room, game["lastEvent"])

    if foodConsumedBy:
        game["food"] = pickRandomFreeCell(game, [game.get("energyNode")])

    if (
        not foodConsumedBy
        and game["settings"]["foodShuffleInterval"] > 0
        and game["moveCount"] % game["settings"]["foodShuffleInterval"] == 0
    ):
        game["food"] = pickRandomFreeCell(game, [game.get("energyNode")])
        game["lastEvent"] = "食物跃迁到了新的位置"

    if game.get("energyNode") and game["moveCount"] >= game["energyExpireMove"]:
        game["energyNode"] = None
        game["energyExpireMove"] = 0
        game["nextEnergySpawnMove"] = game["moveCount"] + max(8, energyRespawnMoves // 2)
        game["lastEvent"] = "能量裂隙已经消散，战场重新回到抢食节奏"
        addFeed(room, game["lastEvent"])
    elif not game.get("energyNode") and game["moveCount"] >= game["nextEnergySpawnMove"]:
        spawnEnergyNode(room, "战场生成了能量裂隙，先到先得")

    evaluateWin(room)


def advanceGame(room: dict) -> bool:
    game = room.get("game")
    if not game or game["status"] != "playing":
        return False

    game["tick"] += 1
    game["lastResolvedTick"] = nowMs()

    for slotKey in ("alpha", "beta"):
        player = game["players"][slotKey]
        if not player["segments"]:
            continue
        player["boostActive"] = False
        if player["boostCooldown"] > 0:
            player["boostCooldown"] -= 1
        if player["skillCooldown"] > 0:
            player["skillCooldown"] -= 1

    for slotKey in ("alpha", "beta"):
        player = game["players"][slotKey]
        if player["pendingSkill"]:
            player["pendingSkill"] = False
            activateAbility(room, slotKey)

    baseMovers = [
        slotKey
        for slotKey in ("alpha", "beta")
        if game["players"][slotKey]["segments"] and game["players"][slotKey]["frozenTicks"] <= 0
    ]
    resolveRound(room, baseMovers, False)
    if not room.get("game") or room["game"]["status"] != "playing":
        return True

    extraMovers = []
    for slotKey in ("alpha", "beta"):
        player = game["players"][slotKey]
        if not player["segments"] or player["frozenTicks"] > 0:
            continue
        if player["hazardBoostTicks"] > 0:
            player["hazardBoostTicks"] -= 1
            extraMovers.append(slotKey)
            player["boostActive"] = True
        elif player["boostHeld"] and player["boostCooldown"] == 0 and player["boostMeter"] > 0:
            player["boostMeter"] = int(clamp(player["boostMeter"] - boostDrain, 0, boostMax))
            extraMovers.append(slotKey)
            player["boostActive"] = True
            if player["boostMeter"] == 0:
                player["boostCooldown"] = boostCooldownTicks
        else:
            player["boostMeter"] = int(clamp(player["boostMeter"] + boostRegen, 0, boostMax))

    if extraMovers:
        resolveRound(room, extraMovers, True)

    for slotKey in ("alpha", "beta"):
        player = game["players"][slotKey]
        if player["frozenTicks"] > 0:
            player["frozenTicks"] -= 1
        if player["phaseTicks"] > 0:
            player["phaseTicks"] -= 1

    if room.get("game") and room["game"]["status"] == "playing":
        evaluateWin(room)
    return True


def rematch(room: dict) -> None:
    room["status"] = "lobby"
    room["game"] = None
    for slot in room["slots"]:
        slot["ready"] = False
    room["updatedAt"] = nowMs()
    addFeed(room, "房间已重置，可以重新准备开局")


def removePlayer(room: dict, clientId: str) -> dict:
    slot = getSlotByClient(room, clientId)
    if not slot:
        return {
            "shouldDelete": all(not item["clientId"] for item in room["slots"]) and not room["spectators"]
        }

    leavingName = slot["name"]
    slot["clientId"] = None
    slot["ready"] = False
    room["updatedAt"] = nowMs()

    if room["hostId"] == clientId:
        nextHost = next((item for item in room["slots"] if item["clientId"]), None)
        room["hostId"] = nextHost["clientId"] if nextHost else None

    if room.get("game") and room["game"]["status"] == "playing":
        winnerSlot = getOpponentSlot(room, slot["key"])
        if winnerSlot and winnerSlot["clientId"]:
            finishGame(room, winnerSlot["key"], f"{winnerSlot['name']} 获胜，对手离开了比赛")
        else:
            finishGame(room, None, "双方都离开了比赛")
    elif not any(item["clientId"] for item in room["slots"]):
        room["status"] = "lobby"
    else:
        room["status"] = "ended" if room.get("game") and room["game"]["status"] == "ended" else "lobby"

    addFeed(room, f"{leavingName} 离开了房间")
    return {
        "shouldDelete": all(not item["clientId"] for item in room["slots"]) and not room["spectators"]
    }


def serializeRoom(room: dict, clientId: str) -> dict:
    slot = getSlotByClient(room, clientId)
    isSpectator = any(spectator["clientId"] == clientId for spectator in room["spectators"])
    return {
        "code": room["code"],
        "status": room["status"],
        "hostId": room["hostId"],
        "mySlot": slot["key"] if slot else None,
        "myRole": "player" if slot else "spectator" if isSpectator else None,
        "isSpectator": isSpectator,
        "settings": copy.deepcopy(room["settings"]),
        "feed": room["feed"][-8:],
        "spectatorCount": len(room["spectators"]),
        "spectators": [{"name": spectator["name"]} for spectator in room["spectators"][:8]],
        "slots": [
            {
                "key": item["key"],
                "name": item["name"],
                "color": item["color"],
                "style": item["style"],
                "ability": item["ability"],
                "ready": item["ready"],
                "occupied": bool(item["clientId"]),
                "isHost": item["clientId"] == room["hostId"],
                "isMe": item["clientId"] == clientId,
            }
            for item in room["slots"]
        ],
    }


def serializeGame(room: dict) -> dict | None:
    if not room.get("game"):
        return None
    game = room["game"]
    return {
        "mode": "duo",
        "status": game["status"],
        "tick": game["tick"],
        "moveCount": game["moveCount"],
        "width": game["width"],
        "height": game["height"],
        "sizeLabel": game["sizeLabel"],
        "themeKey": game["themeKey"],
        "themeName": game["themeName"],
        "themePalette": copy.deepcopy(game["themePalette"]),
        "food": copy.deepcopy(game["food"]),
        "energyNode": copy.deepcopy(game["energyNode"]),
        "obstacles": [copy.deepcopy(cell) for cell in game["obstacles"]],
        "winner": game["winner"],
        "resultText": game["resultText"],
        "lastEvent": game["lastEvent"],
        "scoreLimit": game["settings"]["scoreLimit"],
        "foodShuffleInterval": game["settings"]["foodShuffleInterval"],
        "players": [
            {
                "slotKey": player["slotKey"],
                "name": player["name"],
                "color": player["color"],
                "style": player["style"],
                "abilityKey": player["abilityKey"],
                "direction": player["direction"],
                "segments": [copy.deepcopy(segment) for segment in player["segments"]],
                "score": len(player["segments"]),
                "boostMeter": player["boostMeter"],
                "boostCooldown": player["boostCooldown"],
                "boostActive": player["boostActive"],
                "hazardBoostTicks": player["hazardBoostTicks"],
                "skillCooldown": player["skillCooldown"],
                "frozenTicks": player["frozenTicks"],
                "phaseTicks": player["phaseTicks"],
            }
            for player in game["players"].values()
        ],
    }
