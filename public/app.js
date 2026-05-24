"use strict";

const LOCAL_TICK_MS = 120;
const SINGLE_INITIAL_LENGTH = 7;
const ACCOUNT_STORAGE_KEY = "dragonSnakeArenaAccountName";

const state = {
  clientId: null,
  presets: null,
  lobby: {
    openRooms: [],
    liveRooms: [],
    leaderboard: [],
    recentMatches: [],
    matchmakingQueueSize: 0
  },
  room: null,
  game: null,
  playContext: null,
  modeSelection: "single",
  matchmakingActive: false,
  inputBoost: false,
  introDismissed: false,
  paused: false,
  singleHistory: [],
  singleLoop: null,
  eventSource: null,
  statusMessage: "",
  camera: {
    x: 0,
    y: 0,
    cellSize: 28,
    initialized: false
  },
  selected: {
    style: null,
    mapPreset: null,
    sizePreset: null,
    ability: null,
    color: "#49d06f",
    foodShuffleInterval: 24,
    scoreLimit: 36
  }
};

const spriteImages = {};
function getSprite(key) {
  if (!spriteImages[key]) {
    const img = new Image();
    img.src = `sprites/${key}.png`;
    spriteImages[key] = img;
  }
  return spriteImages[key];
}

const ui = {
  introScreen: document.getElementById("introScreen"),
  skipIntroBtn: document.getElementById("skipIntroBtn"),
  homeScreen: document.getElementById("homeScreen"),
  playScreen: document.getElementById("playScreen"),
  singleModeBtn: document.getElementById("singleModeBtn"),
  duoModeBtn: document.getElementById("duoModeBtn"),
  modeDescription: document.getElementById("modeDescription"),
  playerName: document.getElementById("playerName"),
  snakeColor: document.getElementById("snakeColor"),
  foodInterval: document.getElementById("foodInterval"),
  scoreLimit: document.getElementById("scoreLimit"),
  snakeRail: document.getElementById("snakeRail"),
  mapRail: document.getElementById("mapRail"),
  sizeRail: document.getElementById("sizeRail"),
  abilityRail: document.getElementById("abilityRail"),
  styleSummary: document.getElementById("styleSummary"),
  mapSummary: document.getElementById("mapSummary"),
  sizeSummary: document.getElementById("sizeSummary"),
  abilitySummary: document.getElementById("abilitySummary"),
  startSingleBtn: document.getElementById("startSingleBtn"),
  quickMatchBtn: document.getElementById("quickMatchBtn"),
  cancelMatchBtn: document.getElementById("cancelMatchBtn"),
  createRoomBtn: document.getElementById("createRoomBtn"),
  readyBtn: document.getElementById("readyBtn"),
  joinCode: document.getElementById("joinCode"),
  joinRoomBtn: document.getElementById("joinRoomBtn"),
  startGameBtn: document.getElementById("startGameBtn"),
  leaveRoomBtn: document.getElementById("leaveRoomBtn"),
  roomCodeText: document.getElementById("roomCodeText"),
  roomStatusTitle: document.getElementById("roomStatusTitle"),
  roomStatusText: document.getElementById("roomStatusText"),
  roomSlots: document.getElementById("roomSlots"),
  connectionStatus: document.getElementById("connectionStatus"),
  openRoomsList: document.getElementById("openRoomsList"),
  liveRoomsList: document.getElementById("liveRoomsList"),
  lobbyGrid: document.querySelector(".lobby-grid"),
  historyGrid: document.querySelector(".history-grid"),
  recentMatchesList: document.getElementById("recentMatchesList"),
  singleMatchesList: document.getElementById("singleMatchesList"),
  guideToggle: document.getElementById("guideToggle"),
  guideBody: document.getElementById("guideBody"),
  guideArrow: document.getElementById("guideArrow"),
  playExitBtn: document.getElementById("playExitBtn"),
  fullscreenBtn: document.getElementById("fullscreenBtn"),
  hudMode: document.getElementById("hudMode"),
  hudRoomCode: document.getElementById("hudRoomCode"),
  matchStatus: document.getElementById("matchStatus"),
  mapName: document.getElementById("mapName"),
  hudRuleText: document.getElementById("hudRuleText"),
  boardTitle: document.getElementById("boardTitle"),
  eventText: document.getElementById("eventText"),
  tickText: document.getElementById("tickText"),
  miniLabel: document.getElementById("miniLabel"),
  feedTitle: document.getElementById("feedTitle"),
  feedHint: document.getElementById("feedHint"),
  feedList: document.getElementById("feedList"),
  scoreboard: document.getElementById("scoreboard"),
  resultOverlay: document.getElementById("resultOverlay"),
  resultTitle: document.getElementById("resultTitle"),
  resultText: document.getElementById("resultText"),
  playAgainBtn: document.getElementById("playAgainBtn"),
  returnLobbyBtn: document.getElementById("returnLobbyBtn"),
  backToMenuBtn: document.getElementById("backToMenuBtn"),
  gameCanvas: document.getElementById("gameCanvas"),
  miniCanvas: document.getElementById("miniCanvas"),
  duoActions: document.querySelector(".duo-actions"),
  duoOnlyBlocks: Array.from(document.querySelectorAll(".duo-only")),
  duoSettingFields: Array.from(document.querySelectorAll(".duo-setting"))
};

document.body.classList.add("is-intro-active");

const keyboardMap = {
  ArrowUp: "up",
  KeyW: "up",
  ArrowDown: "down",
  KeyS: "down",
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right"
};

const directionVectors = {
  up: { x: 0, y: -1, opposite: "down" },
  down: { x: 0, y: 1, opposite: "up" },
  left: { x: -1, y: 0, opposite: "right" },
  right: { x: 1, y: 0, opposite: "left" }
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function keyOf(x, y) {
  return `${x},${y}`;
}

function sameCell(a, b) {
  return Boolean(a && b && a.x === b.x && a.y === b.y);
}

function escapeHtml(text) {
  return String(text || "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  }[char]));
}

function notify(message) {
  state.statusMessage = message;
  ui.connectionStatus.textContent = message;
}

async function api(path, payload = {}) {
  const response = await fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });
  const data = await response.json();
  if (!data.ok) {
    throw new Error(data.message || "请求失败");
  }
  return data;
}

function currentRoomSlot() {
  return state.room ? state.room.slots.find((slot) => slot.isMe) || null : null;
}

function currentRoomRole() {
  return state.room?.myRole || null;
}

function getPresetMap(key) {
  return (state.presets?.maps || []).find((item) => item.key === key) || null;
}

function getPresetSize(key) {
  return (state.presets?.sizes || []).find((item) => item.key === key) || null;
}

function getPresetStyle(key) {
  return (state.presets?.snakeStyles || []).find((item) => item.key === key) || null;
}

function getPresetAbility(key) {
  return (state.presets?.abilities || []).find((item) => item.key === key) || null;
}

function getMyName() {
  return ui.playerName.value.trim() || "";
}

function persistAccountName() {
  try {
    window.localStorage.setItem(ACCOUNT_STORAGE_KEY, ui.playerName.value.trim());
  } catch (error) {
    // Ignore storage errors.
  }
}

function getSelectedProfile() {
  return {
    name: getMyName(),
    style: state.selected.style,
    color: state.selected.color,
    ability: state.selected.ability
  };
}

function getSelectedSettings() {
  return {
    mapPreset: state.selected.mapPreset,
    sizePreset: state.selected.sizePreset,
    foodShuffleInterval: clamp(Number(state.selected.foodShuffleInterval) || 24, 10, 60),
    scoreLimit: clamp(Number(state.selected.scoreLimit) || 36, 18, 60),
    initialLength: 8
  };
}

function populateDefaults(presets) {
  state.selected.mapPreset = presets.defaults.mapPreset;
  state.selected.sizePreset = presets.defaults.sizePreset;
  state.selected.foodShuffleInterval = presets.defaults.foodShuffleInterval;
  state.selected.scoreLimit = presets.defaults.scoreLimit;
  state.selected.style = presets.snakeStyles[0]?.key || null;
  state.selected.ability = presets.abilities[0]?.key || null;
  state.selected.color = ui.snakeColor.value || state.selected.color;
  ui.foodInterval.value = state.selected.foodShuffleInterval;
  ui.scoreLimit.value = state.selected.scoreLimit;
}

function syncSelectionsFromRoom() {
  if (!state.room) {
    return;
  }
  const mySlot = currentRoomSlot();
  if (mySlot) {
    state.selected.style = mySlot.style;
    state.selected.ability = mySlot.ability;
    state.selected.color = mySlot.color;
    ui.snakeColor.value = mySlot.color;
    ui.playerName.value = mySlot.name;
    persistAccountName();
  }
  state.selected.mapPreset = state.room.settings.mapPreset;
  state.selected.sizePreset = state.room.settings.sizePreset;
  state.selected.foodShuffleInterval = state.room.settings.foodShuffleInterval;
  state.selected.scoreLimit = state.room.settings.scoreLimit;
  ui.foodInterval.value = state.selected.foodShuffleInterval;
  ui.scoreLimit.value = state.selected.scoreLimit;
}

function setMode(mode) {
  state.modeSelection = mode;
  renderApp();
}

function dismissIntro() {
  if (state.introDismissed) {
    return;
  }
  state.introDismissed = true;
  ui.introScreen.classList.add("is-leaving");
  window.setTimeout(() => {
    document.body.classList.remove("is-intro-active");
  }, 160);
  window.setTimeout(() => {
    ui.introScreen.classList.add("is-hidden");
  }, 820);
}

async function requestArenaFullscreen() {
  const target = ui.playScreen;
  if (document.fullscreenElement || !target.requestFullscreen) {
    return;
  }
  try {
    await target.requestFullscreen();
  } catch (error) {
    // Browser may block without user gesture.
  }
}

async function exitArenaFullscreen() {
  if (!document.fullscreenElement || !document.exitFullscreen) {
    return;
  }
  try {
    await document.exitFullscreen();
  } catch (error) {
    // Ignore exit errors.
  }
}

async function toggleArenaFullscreen() {
  if (document.fullscreenElement) {
    await exitArenaFullscreen();
  } else {
    await requestArenaFullscreen();
  }
}

function styleLabelMap() {
  return Object.fromEntries((state.presets?.snakeStyles || []).map((item) => [item.key, item.label]));
}

function abilityLabelMap() {
  return Object.fromEntries((state.presets?.abilities || []).map((item) => [item.key, item.label]));
}

function selectedTheme() {
  return getPresetMap(state.selected.mapPreset);
}

function selectedStyle() {
  return getPresetStyle(state.selected.style);
}

function selectedSize() {
  return getPresetSize(state.selected.sizePreset);
}

function selectedAbility() {
  return getPresetAbility(state.selected.ability);
}

function buildStylePreviewSvg(style, baseColor) {
  const primary = baseColor || style.previewPrimary || "#67d598";
  const secondary = style.previewSecondary || "#ffffff";
  const key = style.key || "dragon";
  const bgA = key === "inferno" ? "#1a0800" : key === "thunder" ? "#0d0520" : key === "jade" ? "#041a14" : key === "mecha" ? "#0b1624" : key === "koi" ? "#2a120d" : "#0f1913";
  const bgB = key === "inferno" ? "#4a1800" : key === "thunder" ? "#2a1050" : key === "jade" ? "#0a3828" : key === "mecha" ? "#173550" : key === "koi" ? "#5a2417" : "#1f4333";
  return `
    <svg viewBox="0 0 300 138" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="sp-${key}-bg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${bgA}" />
          <stop offset="100%" stop-color="${bgB}" />
        </linearGradient>
        <linearGradient id="sp-${key}-body" x1="0%" y1="50%" x2="100%" y2="50%">
          <stop offset="0%" stop-color="${primary}" />
          <stop offset="100%" stop-color="${secondary}" />
        </linearGradient>
      </defs>
      <rect width="300" height="138" rx="16" fill="url(#sp-${key}-bg)" />
      <path d="M24 88 C56 52, 92 98, 130 72 S200 38, 232 62 S262 90, 280 54" fill="none" stroke="url(#sp-${key}-body)" stroke-width="22" stroke-linecap="round" />
      <path d="M44 74 C80 62, 124 56, 162 58 S232 52, 270 50" fill="none" stroke="rgba(255,255,255,0.25)" stroke-width="5" stroke-linecap="round" />
      <circle cx="270" cy="50" r="7" fill="${primary}" />
      <circle cx="272" cy="48" r="3" fill="#111" />
    </svg>
  `;
}

function buildThemePreviewSvg(theme) {
  const palette = theme.palette || {};
  const svgKey = `theme-${theme.key}`;

  if (theme.key === "ruins") {
    return `
      <svg viewBox="0 0 300 138" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <radialGradient id="${svgKey}-bg" cx="50%" cy="50%">
            <stop offset="0%" stop-color="#4c271d" />
            <stop offset="100%" stop-color="#180f10" />
          </radialGradient>
        </defs>
        <rect width="300" height="138" rx="20" fill="url(#${svgKey}-bg)" />
        <g stroke="rgba(255,180,100,0.15)" stroke-width="1" fill="none">
          <polygon points="40,50 55,42 65,52 60,65 45,65 35,55" />
          <polygon points="100,30 115,22 125,32 120,45 105,45 95,35" />
          <polygon points="180,60 195,52 205,62 200,75 185,75 175,65" />
          <polygon points="240,35 255,27 265,37 260,50 245,50 235,40" />
        </g>
        <g fill="rgba(255,150,60,0.5)">
          <circle cx="52" cy="38" r="2.5" /><circle cx="88" cy="72" r="2" />
          <circle cx="134" cy="44" r="3" /><circle cx="172" cy="92" r="2" />
          <circle cx="210" cy="36" r="2.5" /><circle cx="258" cy="78" r="2" />
          <circle cx="36" cy="98" r="1.8" /><circle cx="276" cy="52" r="2.2" />
        </g>
        <rect x="42" y="72" width="36" height="32" rx="6" fill="${palette.obstacle}" stroke="${palette.obstacleEdge}" stroke-width="2" />
        <rect x="125" y="54" width="50" height="42" rx="7" fill="${palette.obstacle}" stroke="${palette.obstacleEdge}" stroke-width="2" />
        <rect x="222" y="66" width="30" height="30" rx="5" fill="${palette.obstacle}" stroke="${palette.obstacleEdge}" stroke-width="2" />
        <g fill="rgba(255,100,30,0.8)">
          <circle cx="60" cy="68" r="4" /><circle cx="150" cy="50" r="5" />
          <circle cx="237" cy="62" r="3.5" />
        </g>
        <g fill="rgba(255,200,100,0.3)">
          <circle cx="60" cy="68" r="10" /><circle cx="150" cy="50" r="12" />
          <circle cx="237" cy="62" r="9" />
        </g>
        <path d="M20 120 Q80 105, 150 112 T280 108" fill="none" stroke="rgba(255,160,80,0.3)" stroke-width="2" />
      </svg>
    `;
  }

  if (theme.key === "glacier") {
    return `
      <svg viewBox="0 0 300 138" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <radialGradient id="${svgKey}-bg" cx="50%" cy="40%">
            <stop offset="0%" stop-color="#17324f" />
            <stop offset="100%" stop-color="#09101c" />
          </radialGradient>
          <linearGradient id="${svgKey}-aurora" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="rgba(100,255,200,0.3)" />
            <stop offset="33%" stop-color="rgba(100,200,255,0.4)" />
            <stop offset="66%" stop-color="rgba(200,100,255,0.3)" />
            <stop offset="100%" stop-color="rgba(100,255,180,0.2)" />
          </linearGradient>
        </defs>
        <rect width="300" height="138" rx="20" fill="url(#${svgKey}-bg)" />
        <path d="M0 18 Q75 8, 150 22 T300 14" fill="none" stroke="url(#${svgKey}-aurora)" stroke-width="8" opacity="0.6" />
        <path d="M0 28 Q100 38, 200 24 T300 32" fill="none" stroke="url(#${svgKey}-aurora)" stroke-width="5" opacity="0.4" />
        <g stroke="rgba(160,220,255,0.12)" stroke-width="1" fill="none">
          <polygon points="50,55 65,47 75,57 70,70 55,70 45,60" />
          <polygon points="130,45 145,37 155,47 150,60 135,60 125,50" />
          <polygon points="210,55 225,47 235,57 230,70 215,70 205,60" />
        </g>
        <g fill="rgba(200,240,255,0.5)">
          <circle cx="38" cy="42" r="2" /><circle cx="76" cy="88" r="1.5" />
          <circle cx="112" cy="56" r="2.5" /><circle cx="158" cy="98" r="1.5" />
          <circle cx="196" cy="42" r="2" /><circle cx="234" cy="82" r="1.8" />
          <circle cx="268" cy="48" r="2" /><circle cx="28" cy="102" r="1.5" />
          <circle cx="142" cy="72" r="1.2" /><circle cx="252" cy="108" r="1.8" />
        </g>
        <polygon points="66,96 90,60 112,96" fill="${palette.obstacle}" stroke="${palette.obstacleEdge}" stroke-width="2" />
        <polygon points="186,88 205,52 224,88" fill="${palette.obstacle}" stroke="${palette.obstacleEdge}" stroke-width="2" />
        <g fill="white" opacity="0.6">
          <circle cx="48" cy="34" r="1" /><circle cx="92" cy="48" r="1.2" />
          <circle cx="144" cy="32" r="0.8" /><circle cx="200" cy="38" r="1" />
          <circle cx="260" cy="44" r="1.2" /><circle cx="72" cy="110" r="0.8" />
          <circle cx="170" cy="115" r="1" /><circle cx="240" cy="112" r="0.8" />
        </g>
      </svg>
    `;
  }

  return `
    <svg viewBox="0 0 300 138" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <radialGradient id="${svgKey}-bg" cx="50%" cy="50%">
          <stop offset="0%" stop-color="#1f3a30" />
          <stop offset="100%" stop-color="#101512" />
        </radialGradient>
      </defs>
      <rect width="300" height="138" rx="20" fill="url(#${svgKey}-bg)" />
      <g stroke="rgba(150,255,180,0.12)" stroke-width="1" fill="none">
        <polygon points="35,45 50,37 60,47 55,60 40,60 30,50" />
        <polygon points="95,65 110,57 120,67 115,80 100,80 90,70" />
        <polygon points="155,35 170,27 180,37 175,50 160,50 150,40" />
        <polygon points="215,55 230,47 240,57 235,70 220,70 210,60" />
        <polygon points="265,40 280,32 290,42 285,55 270,55 260,45" />
      </g>
      <g fill="rgba(100,255,130,0.5)">
        <circle cx="42" cy="32" r="2.5" /><circle cx="78" cy="92" r="2" />
        <circle cx="118" cy="48" r="3" /><circle cx="162" cy="102" r="2" />
        <circle cx="198" cy="38" r="2.5" /><circle cx="242" cy="88" r="2" />
        <circle cx="268" cy="52" r="1.8" /><circle cx="56" cy="112" r="2.2" />
      </g>
      <g stroke="${palette.obstacleEdge}" stroke-width="4" opacity="0.9" stroke-linecap="round">
        <line x1="58" y1="36" x2="58" y2="110" />
        <line x1="96" y1="28" x2="96" y2="104" />
        <line x1="228" y1="32" x2="228" y2="112" />
      </g>
      <g fill="rgba(200,255,200,0.2)">
        <ellipse cx="58" cy="30" rx="12" ry="8" />
        <ellipse cx="96" cy="22" rx="14" ry="9" />
        <ellipse cx="228" cy="26" rx="11" ry="7" />
      </g>
      <g fill="rgba(180,255,100,0.6)">
        <circle cx="70" cy="78" r="3" /><circle cx="140" cy="68" r="2.5" />
        <circle cx="200" cy="82" r="2" /><circle cx="260" cy="72" r="2.5" />
      </g>
      <path d="M30 118 Q90 102, 150 110 T270 106" fill="none" stroke="rgba(100,255,150,0.2)" stroke-width="2" />
    </svg>
  `;
}

function renderRails() {
  if (!state.presets) {
    return;
  }
  const style = selectedStyle();
  const theme = selectedTheme();
  const ability = selectedAbility();

  ui.snakeRail.innerHTML = state.presets.snakeStyles.map((item) => `
    <button class="select-card ${item.key === state.selected.style ? "is-active" : ""}" type="button" data-style-key="${item.key}">
      <div class="preview-surface">${buildStylePreviewSvg(item, state.selected.color)}</div>
      <h4>${escapeHtml(item.label)}</h4>
      <p class="card-meta">${escapeHtml(item.description || "")}</p>
    </button>
  `).join("");

  ui.mapRail.innerHTML = state.presets.maps.map((item) => `
    <button class="select-card ${item.key === state.selected.mapPreset ? "is-active" : ""}" type="button" data-map-key="${item.key}">
      <div class="preview-surface">${buildThemePreviewSvg(item)}</div>
      <h4>${escapeHtml(item.name)}</h4>
      <p class="card-meta">${escapeHtml(item.subtitle || item.description || "")}</p>
    </button>
  `).join("");

  ui.sizeRail.innerHTML = state.presets.sizes.map((item) => `
    <button class="chip-btn ${item.key === state.selected.sizePreset ? "is-active" : ""}" type="button" data-size-key="${item.key}">
      ${escapeHtml(item.label)}
    </button>
  `).join("");

  ui.abilityRail.innerHTML = state.presets.abilities.map((item) => `
    <button class="chip-btn ${item.key === state.selected.ability ? "is-active" : ""}" type="button" data-ability-key="${item.key}">
      ${escapeHtml(item.label)}
    </button>
  `).join("");

  ui.styleSummary.textContent = style ? style.label : "选一条龙";
  ui.mapSummary.textContent = theme ? `${theme.name} · ${theme.subtitle || ""}` : "选一张场景";
  ui.sizeSummary.textContent = "固定战场";
  ui.abilitySummary.textContent = ability ? ability.label : "选一个技能";
}

function roomStatusText() {
  if (!state.room) {
    return state.modeSelection === "duo" ? "选好就开打。" : "";
  }
  if (state.room.status === "lobby") {
    if (currentRoomRole() === "spectator") {
      return "观战待命。";
    }
    return currentRoomSlot()?.isHost ? "等对手准备。" : "等房主开局。";
  }
  if (state.room.status === "playing") {
    return currentRoomRole() === "spectator" ? "观战中。" : "战斗进行中。";
  }
  return "本局结束。";
}

function renderRoomSlots() {
  const styleLabels = styleLabelMap();
  const abilityLabels = abilityLabelMap();

  if (!state.room) {
    const name = getMyName();
    if (!name) {
      ui.roomSlots.innerHTML = "";
      return;
    }
    const style = selectedStyle();
    const theme = selectedTheme();
    ui.roomSlots.innerHTML = `
      <div class="room-slot">
        <strong>${escapeHtml(name)}</strong>
        <p>${escapeHtml(style?.label || "未选龙形")}</p>
        <p>${escapeHtml(theme?.name || "未选场景")}</p>
      </div>
    `;
    return;
  }

  const slotHtml = state.room.slots.map((slot) => `
    <div class="room-slot">
      <strong style="color:${escapeHtml(slot.color)}">${escapeHtml(slot.name)}</strong>
      <p>${slot.occupied ? escapeHtml(styleLabels[slot.style] || slot.style) : "空位"} / ${slot.occupied ? escapeHtml(abilityLabels[slot.ability] || slot.ability) : "等待加入"}</p>
      <p>${slot.isHost ? "房主" : "玩家"}${slot.ready ? " · 已准备" : slot.occupied ? " · 未准备" : ""}${slot.isMe ? " · 我方" : ""}</p>
    </div>
  `).join("");
  const spectators = state.room.spectators?.length
    ? `<div class="room-slot"><strong>观战席</strong><p>${state.room.spectators.map((item) => escapeHtml(item.name)).join("、")}</p></div>`
    : "";
  ui.roomSlots.innerHTML = slotHtml + spectators;
}

function renderLobbyList(container, html, emptyText) {
  if (!container) {
    return;
  }
  container.innerHTML = html || `<div class="list-card"><div class="row-line"><strong>${emptyText}</strong></div></div>`;
}

function renderLobbyPanels() {
  const openRoomsHtml = (state.lobby.openRooms || []).map((room) => `
    <div class="list-card">
      <h4>${escapeHtml(room.code)}</h4>
      <div class="row-line">
        <span class="stat-line">${escapeHtml(getPresetMap(room.mapPreset)?.name || room.mapPreset)} · 胜利分 ${room.scoreLimit}</span>
        <button class="ghost-btn small-btn" type="button" data-join-room="${room.code}">加入</button>
      </div>
      <div class="row-line">
        <span class="stat-line">${escapeHtml(room.hostName)} 主场</span>
        <span class="stat-line">${room.readyCount}/${room.joinedCount} 已备</span>
      </div>
    </div>
  `).join("");

  const liveRoomsHtml = (state.lobby.liveRooms || []).map((room) => `
    <div class="list-card">
      <h4>${escapeHtml(room.code)}</h4>
      <div class="row-line">
        <span class="stat-line">${room.players.map((player) => escapeHtml(player.name)).join(" 对 ")}</span>
        <button class="ghost-btn small-btn" type="button" data-watch-room="${room.code}">观战</button>
      </div>
      <div class="row-line">
        <span class="stat-line">观战 ${room.spectatorCount} 人</span>
        <span class="stat-line">${escapeHtml(getPresetMap(room.mapPreset)?.name || room.mapPreset)}</span>
      </div>
    </div>
  `).join("");

  const duoMatches = (state.lobby.recentMatches || []).filter((m) => m.players && m.players.length > 1);
  const recentMatchesHtml = duoMatches.map((match) => {
    const players = match.players || [];
    const names = players.map((p) => escapeHtml(p.name)).join(" vs ");
    const scores = players.map((p) => p.score).join(" : ");
    return `
      <div class="list-card">
        <div class="row-line">
          <strong>${names}</strong>
          <span class="stat-line">${scores}</span>
        </div>
        <div class="row-line">
          <span class="stat-line">${escapeHtml(match.resultText || "")}</span>
          <span class="stat-line">${escapeHtml(match.mapName || "")}</span>
        </div>
      </div>
    `;
  }).join("");

  const singleMatches = (state.singleHistory || []);
  const singleMatchesHtml = singleMatches.map((match) => `
    <div class="list-card">
      <div class="row-line">
        <strong>${escapeHtml(match.name || "龙")}</strong>
        <span class="stat-line">长度 ${match.score}</span>
      </div>
      <div class="row-line">
        <span class="stat-line">${escapeHtml(match.reason || "")}</span>
        <span class="stat-line">${escapeHtml(match.mapName || "")}</span>
      </div>
    </div>
  `).join("");

  renderLobbyList(ui.openRoomsList, openRoomsHtml, "现在没有开放房间");
  renderLobbyList(ui.liveRoomsList, liveRoomsHtml, "现在没有进行中的战斗");
  renderLobbyList(ui.recentMatchesList, recentMatchesHtml, "暂无双人对战记录");
  renderLobbyList(ui.singleMatchesList, singleMatchesHtml, "暂无单人记录");
}

function renderSetupUi() {
  if (!state.presets) {
    return;
  }

  const room = state.room;
  const mySlot = currentRoomSlot();
  const isHost = Boolean(mySlot && mySlot.isHost);
  const inLobby = Boolean(room && room.status === "lobby");
  const isSpectator = currentRoomRole() === "spectator";
  const isDuo = state.modeSelection === "duo";
  const canEditProfile = !room || (inLobby && !isSpectator);
  const canEditRules = !room || (inLobby && isHost);

  ui.singleModeBtn.classList.toggle("is-active", state.modeSelection === "single");
  ui.duoModeBtn.classList.toggle("is-active", state.modeSelection === "duo");
  ui.modeDescription.textContent = state.modeSelection === "single"
    ? ""
    : "";

  ui.roomCodeText.textContent = room
    ? `${currentRoomRole() === "spectator" ? "观战房间" : "房间"} ${room.code}`
    : state.modeSelection === "duo" ? "还没进房" : "本地练习";
  ui.roomStatusTitle.textContent = room
    ? room.status === "lobby" ? "选龙备战" : room.status === "playing" ? "正在交锋" : "本局结束"
    : state.modeSelection === "duo" ? "双人对战" : "单人练习";
  ui.roomStatusText.textContent = roomStatusText();
  ui.connectionStatus.textContent = state.statusMessage || "战场连接正常";

  ui.playerName.disabled = Boolean(room);
  ui.snakeColor.disabled = !canEditProfile;
  ui.foodInterval.disabled = !isDuo || !canEditRules;
  ui.scoreLimit.disabled = !isDuo || !canEditRules;
  ui.snakeRail.classList.toggle("is-locked", !canEditProfile);
  ui.abilityRail.classList.toggle("is-locked", !isDuo || !canEditProfile);
  ui.mapRail.classList.toggle("is-locked", !canEditRules);
  ui.sizeRail.classList.toggle("is-locked", !canEditRules);
  ui.quickMatchBtn.disabled = Boolean(room) || state.matchmakingActive || !isDuo;
  ui.cancelMatchBtn.disabled = !state.matchmakingActive || !isDuo;
  ui.createRoomBtn.disabled = Boolean(room) || state.matchmakingActive || !isDuo;
  ui.joinRoomBtn.disabled = Boolean(room) || state.matchmakingActive || !ui.joinCode.value.trim() || !isDuo;
  ui.readyBtn.disabled = !room || !inLobby || !mySlot || isSpectator;
  ui.startGameBtn.disabled = !(room && inLobby && isHost && room.slots.every((slot) => slot.occupied && slot.ready));
  ui.leaveRoomBtn.disabled = !room;
  ui.readyBtn.textContent = mySlot?.ready ? "取消准备" : "准备";

  ui.duoActions.classList.toggle("hidden", !isDuo);
  ui.duoOnlyBlocks.forEach((element) => element.classList.toggle("hidden", !isDuo));
  ui.duoSettingFields.forEach((element) => element.classList.toggle("hidden", !isDuo));
  ui.lobbyGrid?.classList.toggle("hidden", !isDuo);

  renderRails();
  renderRoomSlots();
  renderLobbyPanels();
}

function getGamePlayers() {
  return Array.isArray(state.game?.players) ? state.game.players : [];
}

function getPlayerBySlot(slotKey) {
  return getGamePlayers().find((player) => player.slotKey === slotKey) || null;
}

function orderedHudPlayers(players, mySlotKey) {
  return [...players].sort((left, right) => {
    const leftPriority = left.slotKey === mySlotKey ? -1 : 0;
    const rightPriority = right.slotKey === mySlotKey ? -1 : 0;
    if (leftPriority !== rightPriority) {
      return leftPriority - rightPriority;
    }
    return right.score - left.score;
  });
}

function boostStatusText(player) {
  if (player.hazardBoostTicks > 0) {
    return `破障 ${player.hazardBoostTicks}`;
  }
  if (player.boostActive) {
    return `冲刺 ${Math.round(player.boostMeter || 0)}%`;
  }
  if (player.boostCooldown > 0) {
    return `冲刺冷却 ${player.boostCooldown}`;
  }
  return `冲刺 ${Math.round(player.boostMeter || 0)}%`;
}

function skillStatusText(player, abilityName) {
  if (player.frozenTicks > 0) {
    return `冻结 ${player.frozenTicks}`;
  }
  if (player.skillCooldown > 0) {
    return `${abilityName} ${player.skillCooldown}`;
  }
  return `${abilityName} 就绪`;
}

function renderScoreboard() {
  if (!state.game) {
    ui.scoreboard.innerHTML = "";
    return;
  }
  const styles = styleLabelMap();
  const abilities = abilityLabelMap();
  const isDuo = state.playContext === "duo";
  const mySlotKey = state.playContext === "duo" ? state.room?.mySlot : "solo";
  const players = orderedHudPlayers(getGamePlayers(), mySlotKey);

  ui.scoreboard.innerHTML = players.map((player, index) => {
    const isMe = player.slotKey === mySlotKey || (!isDuo && player.slotKey === "solo");
    const roleText = isDuo
      ? (isMe ? "我方" : currentRoomRole() === "spectator" ? `龙位 ${index + 1}` : "敌方")
      : "练习";
    const styleText = styles[player.style] || player.style || "龙形";
    const abilityText = abilities[player.abilityKey] || "技能";
    const tags = isDuo
      ? [styleText, skillStatusText(player, abilityText), boostStatusText(player)]
      : [styleText, `长度 ${player.score}`];

    return `
      <div class="score-card ${isMe ? "is-me is-primary" : "is-rival"}" style="color:${escapeHtml(player.color)}">
        <div class="score-head">
          <div class="score-name">
            <span class="swatch" style="background:${escapeHtml(player.color)};color:${escapeHtml(player.color)}"></span>
            <div>
              <div class="score-kicker">${escapeHtml(roleText)}</div>
              <strong>${escapeHtml(player.name)}</strong>
            </div>
          </div>
          <div class="score-value">${player.score}</div>
        </div>
        <div class="score-tags">
          ${tags.map((item) => `<span class="score-tag">${escapeHtml(item)}</span>`).join("")}
        </div>
        ${isDuo ? `
          <div class="boost-track">
            <div class="boost-fill" style="width:${player.boostMeter || 0}%;background:linear-gradient(90deg, rgba(255,255,255,0.16), ${escapeHtml(player.color)})"></div>
          </div>
        ` : ""}
      </div>
    `;
  }).join("");
}

function renderFeedPanel() {
  ui.feedTitle.textContent = "";
  ui.feedHint.textContent = "";
  ui.feedList.innerHTML = "";
}

function renderResultOverlay() {
  if (!state.game || state.game.status !== "ended") {
    ui.resultOverlay.classList.add("hidden");
    return;
  }

  ui.resultOverlay.classList.remove("hidden");
  if (state.playContext === "single") {
    const player = getGamePlayers()[0];
    ui.resultTitle.textContent = state.game.resultText || "本局结束";
    ui.resultText.textContent = `${state.game.lastEvent}，最终长度 ${player?.score || 0}`;
    ui.playAgainBtn.classList.remove("hidden");
    ui.returnLobbyBtn.classList.add("hidden");
  } else {
    const winner = getGamePlayers().find((player) => player.slotKey === state.game.winner);
    ui.resultTitle.textContent = winner ? `${winner.name} 获胜` : "本局平手";
    ui.resultText.textContent = state.game.resultText || state.game.lastEvent;
    ui.playAgainBtn.classList.add("hidden");
    ui.returnLobbyBtn.classList.toggle("hidden", currentRoomRole() === "spectator");
  }
}

function renderPlayUi() {
  if (!state.game) {
    return;
  }

  const isDuo = state.playContext === "duo";
  ui.hudMode.textContent = isDuo ? (currentRoomRole() === "spectator" ? "房间观战" : "双龙对局") : "单人练习";
  ui.hudRoomCode.textContent = isDuo ? `房间 ${state.room?.code || ""}` : "本地";
  ui.matchStatus.textContent = state.game.status === "playing" ? "进行中" : "已结束";
  ui.mapName.textContent = state.game.themeName;
  ui.hudRuleText.textContent = isDuo
    ? "方向键 / WASD · Shift 冲刺 · 空格或 E 放技能"
    : "方向键 / WASD · 空格暂停";
  ui.fullscreenBtn.textContent = document.fullscreenElement ? "退出全屏" : "进入全屏";
  ui.boardTitle.textContent = state.game.status === "ended"
    ? state.game.resultText || "本局结束"
    : isDuo ? "双龙对局" : "单人练习";
  ui.eventText.textContent = state.game.lastEvent;
  ui.tickText.textContent = `Tick ${state.game.tick}`;
  ui.miniLabel.textContent = "以地图中心为基准";

  renderScoreboard();
  renderFeedPanel();
  renderResultOverlay();
}

function syncVisibility() {
  const showPlay = Boolean(state.playContext && state.game);
  ui.homeScreen.classList.toggle("hidden", showPlay);
  ui.playScreen.classList.toggle("hidden", !showPlay);
  document.body.classList.toggle("is-playing", showPlay);
  if (!showPlay && document.fullscreenElement) {
    exitArenaFullscreen();
  }
}

function renderApp() {
  renderSetupUi();
  syncVisibility();
  renderPlayUi();
}

function buildSnake(startX, startY, direction, length) {
  const vector = directionVectors[direction];
  const segments = [];
  for (let index = 0; index < length; index += 1) {
    segments.push({
      x: startX - vector.x * index,
      y: startY - vector.y * index
    });
  }
  return segments;
}

function createObstacleSet(themeKey, width, height, spawnPoints) {
  const obstacleSet = new Set();

  function inSpawnZone(x, y) {
    return spawnPoints.some((point) => Math.abs(point.x - x) <= 8 && Math.abs(point.y - y) <= 8);
  }

  function addCell(x, y) {
    if (x < 2 || x > width - 1 || y < 2 || y > height - 1) {
      return;
    }
    if (inSpawnZone(x, y)) {
      return;
    }
    obstacleSet.add(keyOf(x, y));
  }

  if (themeKey === "bamboo") {
    const leftBand = Math.max(14, Math.floor(width / 4));
    const rightBand = Math.min(width - 14, width - Math.floor(width / 4));
    for (let y = 10; y <= height - 9; y += 1) {
      if (!(y > height * 0.36 && y < height * 0.64)) {
        addCell(leftBand + ([0, 1, 2].includes(y % 11) ? 1 : 0), y);
        addCell(rightBand - ([0, 1].includes(y % 9) ? 1 : 0), y);
      }
    }
    const laneY = Math.floor(height / 2);
    for (let x = 18; x <= width - 17; x += 12) {
      const offset = Math.floor(x / 6) % 5 - 2;
      for (let step = -2; step <= 2; step += 1) {
        addCell(x + step, laneY + offset);
      }
    }
  } else if (themeKey === "ruins") {
    const midX = Math.floor(width / 2);
    const midY = Math.floor(height / 2);
    for (let x = 18; x <= width - 17; x += 1) {
      if (x % 4 !== 0 && !(x > midX - 10 && x < midX + 10)) {
        addCell(x, midY - 12);
        addCell(x, midY + 12);
      }
    }
    for (let y = 14; y <= height - 13; y += 1) {
      if (y % 5 !== 0 && !(y > midY - 8 && y < midY + 8)) {
        addCell(midX - 18, y);
        addCell(midX + 18, y);
      }
    }
    for (let radius = 0; radius <= 10; radius += 1) {
      if ([4, 5, 6].includes(radius)) {
        continue;
      }
      addCell(midX - 6 + radius, midY - 4);
      addCell(midX - 6 + radius, midY + 4);
    }
    for (let y = midY - 7; y <= midY + 7; y += 1) {
      if (![midY - 1, midY, midY + 1].includes(y)) {
        addCell(midX - 7, y);
        addCell(midX + 7, y);
      }
    }
  } else {
    const thirds = [Math.floor(width / 3), Math.floor(width * 2 / 3)];
    thirds.forEach((column, index) => {
      for (let y = 8; y <= height - 7; y += 1) {
        if ((y + index) % 7 !== 0 && (y + index) % 7 !== 1) {
          addCell(column, y);
          if (y % 5 === 0) {
            addCell(column + (index === 0 ? 1 : -1), y);
          }
        }
      }
    });
    for (let x = 14; x <= width - 13; x += 9) {
      const ridge = Math.floor(height / 2) + Math.round(Math.sin(x / 10) * 8);
      for (let spread = -1; spread <= 1; spread += 1) {
        addCell(x, ridge + spread);
        if (x % 18 === 0) {
          addCell(x + 1, ridge + spread);
        }
      }
    }
  }

  return obstacleSet;
}

function pickRandomFreeCell(gameState) {
  const occupied = new Set(gameState.obstacleSet);
  gameState.players.forEach((player) => {
    player.segments.forEach((segment) => occupied.add(keyOf(segment.x, segment.y)));
  });

  const candidates = [];
  for (let x = 1; x <= gameState.width; x += 1) {
    for (let y = 1; y <= gameState.height; y += 1) {
      if (!occupied.has(keyOf(x, y))) {
        candidates.push({ x, y });
      }
    }
  }
  return candidates.length ? candidates[Math.floor(Math.random() * candidates.length)] : null;
}

function updateSingleScore(gameState) {
  const player = gameState.players[0];
  player.score = Math.max(0, player.segments.length);
}

function finishSingleGame(title, reason) {
  if (!state.game) {
    return;
  }
  state.game.status = "ended";
  state.game.resultText = title;
  state.game.lastEvent = reason;
  updateSingleScore(state.game);
  if (state.singleLoop) {
    clearInterval(state.singleLoop);
    state.singleLoop = null;
  }
  const player = getGamePlayers()[0];
  state.singleHistory.unshift({
    name: player?.name || "龙",
    score: player?.score || 0,
    reason: reason,
    mapName: state.game.themeName || "",
  });
  if (state.singleHistory.length > 10) {
    state.singleHistory.length = 10;
  }
  renderApp();
}

function advanceSingleGame() {
  if (!state.game || state.playContext !== "single" || state.game.status !== "playing") {
    return;
  }
  if (state.paused) {
    return;
  }

  const gameState = state.game;
  const player = gameState.players[0];
  const queued = player.queuedDirection;
  if (queued && directionVectors[player.direction].opposite !== queued) {
    player.direction = queued;
  }

  const vector = directionVectors[player.direction];
  const next = {
    x: player.segments[0].x + vector.x,
    y: player.segments[0].y + vector.y
  };

  gameState.tick += 1;
  gameState.moveCount += 1;

  if (next.x < 1 || next.x > gameState.width || next.y < 1 || next.y > gameState.height) {
    finishSingleGame("本局结束", "你撞上了边界");
    return;
  }

  if (gameState.obstacleSet.has(keyOf(next.x, next.y))) {
    finishSingleGame("本局结束", "你撞上了障碍");
    return;
  }

  const grows = sameCell(next, gameState.food);
  const hitsSelf = player.segments.some((segment, index) => {
    const tailIsVacating = !grows && index === player.segments.length - 1;
    return !tailIsVacating && segment.x === next.x && segment.y === next.y;
  });
  if (hitsSelf) {
    finishSingleGame("本局结束", "你撞到了自己");
    return;
  }

  player.segments.unshift(next);
  if (!grows) {
    player.segments.pop();
    gameState.lastEvent = "继续前进，向新的食物方向推进";
  } else {
    gameState.lastEvent = "吃到食物，长度继续增加";
    gameState.food = pickRandomFreeCell(gameState);
    if (!gameState.food) {
      finishSingleGame("完美通关", "你已经占满整张地图");
      return;
    }
  }
  updateSingleScore(gameState);
}

function startSingleGame() {
  if (state.singleLoop) {
    clearInterval(state.singleLoop);
    state.singleLoop = null;
  }
  state.paused = false;

  const settings = getSelectedSettings();
  const sizePreset = getPresetSize(settings.sizePreset);
  const theme = getPresetMap(settings.mapPreset);
  const spawn = {
    x: Math.max(14, Math.floor(sizePreset.width / 6)),
    y: Math.floor(sizePreset.height / 2)
  };
  const obstacleSet = createObstacleSet(theme.key, sizePreset.width, sizePreset.height, [spawn]);
  const player = {
    slotKey: "solo",
    name: getMyName() || "龙",
    color: state.selected.color,
    style: state.selected.style,
    abilityKey: "solo",
    direction: "right",
    queuedDirection: "right",
    segments: buildSnake(spawn.x, spawn.y, "right", SINGLE_INITIAL_LENGTH),
    score: SINGLE_INITIAL_LENGTH,
    boostMeter: 0,
    boostCooldown: 0,
    boostActive: false,
    hazardBoostTicks: 0,
    skillCooldown: 0,
    frozenTicks: 0,
    phaseTicks: 0
  };

  state.playContext = "single";
  state.game = {
    mode: "single",
    status: "playing",
    tick: 0,
    moveCount: 0,
    width: sizePreset.width,
    height: sizePreset.height,
    sizeLabel: sizePreset.label,
    themeKey: theme.key,
    themeName: theme.name,
    themePalette: theme.palette,
    obstacles: Array.from(obstacleSet).map((value) => {
      const [x, y] = value.split(",").map(Number);
      return { x, y };
    }),
    obstacleSet,
    food: null,
    energyNode: null,
    players: [player],
    winner: null,
    resultText: "",
    lastEvent: "单人练习开始",
    scoreLimit: null,
    foodShuffleInterval: null
  };
  state.camera.initialized = false;
  state.game.food = pickRandomFreeCell(state.game);
  updateSingleScore(state.game);
  renderApp();
  state.singleLoop = setInterval(advanceSingleGame, LOCAL_TICK_MS);
}

async function leaveCurrentRoom() {
  if (!state.room) {
    return;
  }
  await api("/api/leave-room", {
    clientId: state.clientId
  });
  state.room = null;
  if (state.playContext === "duo") {
    state.game = null;
    state.playContext = null;
  }
  notify("已离开房间");
  renderApp();
}

function resetToMenu() {
  if (state.singleLoop) {
    clearInterval(state.singleLoop);
    state.singleLoop = null;
  }
  state.playContext = null;
  state.game = null;
  state.camera.initialized = false;
  renderApp();
}

async function syncLobbySelection(kind) {
  if (!state.room || state.room.status !== "lobby") {
    return;
  }
  const mySlot = currentRoomSlot();
  if (!mySlot) {
    return;
  }
  if (kind === "profile" || kind === "all") {
    await api("/api/update-profile", {
      clientId: state.clientId,
      profile: getSelectedProfile()
    });
  }
  if ((kind === "rules" || kind === "all") && mySlot.isHost) {
    await api("/api/update-settings", {
      clientId: state.clientId,
      settings: getSelectedSettings()
    });
  }
}

function listenEvents() {
  if (state.eventSource) {
    state.eventSource.close();
  }
  const source = new EventSource(`/api/events?clientId=${encodeURIComponent(state.clientId)}`);
  state.eventSource = source;
  source.addEventListener("welcome", () => {
    notify("战场连接成功");
  });
  source.addEventListener("lobby-state", (event) => {
    const data = JSON.parse(event.data);
    state.lobby = {
      openRooms: data.openRooms || [],
      liveRooms: data.liveRooms || [],
      leaderboard: data.leaderboard || [],
      recentMatches: data.recentMatches || [],
      matchmakingQueueSize: data.matchmakingQueueSize || 0
    };
    renderApp();
  });
  source.addEventListener("room-state", (event) => {
    const data = JSON.parse(event.data);
    state.room = data.room;
    state.matchmakingActive = false;
    state.modeSelection = "duo";
    syncSelectionsFromRoom();

    if (state.room.status === "lobby") {
      if (state.playContext === "duo") {
        state.game = null;
        state.playContext = null;
      }
      notify(`房间 ${state.room.code} 大厅中`);
    } else if (state.room.status === "playing") {
      notify(`房间 ${state.room.code} 对战中`);
    } else {
      notify(`房间 ${state.room.code} 已结束`);
    }
    renderApp();
  });
  source.addEventListener("game-state", (event) => {
    const data = JSON.parse(event.data);
    state.game = {
      ...data.game,
      mode: "duo"
    };
    state.playContext = "duo";
    state.camera.initialized = false;
    requestArenaFullscreen().catch(() => null);
    renderApp();
  });
  source.onerror = () => {
    notify("连接短暂断开，正在等待自动重连");
  };
}

function resizeCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const width = Math.max(1, Math.floor(rect.width * dpr));
  const height = Math.max(1, Math.floor(rect.height * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
}

function shadeColor(hex, factor) {
  const clean = String(hex || "#ffffff").replace("#", "");
  const value = Number.parseInt(clean, 16);
  const r = clamp(Math.floor(((value >> 16) & 255) * factor), 0, 255);
  const g = clamp(Math.floor(((value >> 8) & 255) * factor), 0, 255);
  const b = clamp(Math.floor((value & 255) * factor), 0, 255);
  return `rgb(${r}, ${g}, ${b})`;
}

function noise2d(x, y, seed = 0) {
  const s = Math.sin(x * 127.1 + y * 311.7 + seed * 17.17) * 43758.5453123;
  return s - Math.floor(s);
}

function roundedRectPath(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function getFocusPoint() {
  if (!state.game) {
    return null;
  }
  const players = getGamePlayers();
  if (!players.length) {
    return null;
  }
  if (state.playContext === "single") {
    return players[0].segments[0] || null;
  }
  if (currentRoomRole() === "player" && state.room?.mySlot) {
    const me = getPlayerBySlot(state.room.mySlot);
    return me?.segments?.[0] || null;
  }
  const liveHeads = players.map((player) => player.segments[0]).filter(Boolean);
  if (!liveHeads.length) {
    return null;
  }
  const avg = liveHeads.reduce((sum, point) => ({
    x: sum.x + point.x,
    y: sum.y + point.y
  }), { x: 0, y: 0 });
  return {
    x: avg.x / liveHeads.length,
    y: avg.y / liveHeads.length
  };
}

function clampCameraCoordinate(value, halfVisible, maxCells) {
  if (maxCells <= halfVisible * 2) {
    return maxCells / 2;
  }
  return clamp(value, halfVisible, maxCells - halfVisible);
}

function updateCamera(canvas) {
  if (!state.game) {
    return null;
  }
  const focus = getFocusPoint();
  if (!focus) {
    return null;
  }

  const dpr = window.devicePixelRatio || 1;
  const baseCssCellSize = currentRoomRole() === "spectator"
    ? (window.innerWidth < 900 ? 14 : 20)
    : (window.innerWidth < 900 ? 18 : 24);
  const targetCellSize = baseCssCellSize * dpr;
  if (!state.camera.initialized) {
    state.camera.cellSize = targetCellSize;
  } else {
    state.camera.cellSize += (targetCellSize - state.camera.cellSize) * 0.1;
  }

  const halfVisibleX = canvas.width / state.camera.cellSize / 2;
  const halfVisibleY = canvas.height / state.camera.cellSize / 2;
  const targetX = clampCameraCoordinate(focus.x, halfVisibleX, state.game.width);
  const targetY = clampCameraCoordinate(focus.y, halfVisibleY, state.game.height);

  if (!state.camera.initialized) {
    state.camera.x = targetX;
    state.camera.y = targetY;
    state.camera.initialized = true;
  } else {
    state.camera.x += (targetX - state.camera.x) * 0.18;
    state.camera.y += (targetY - state.camera.y) * 0.18;
  }

  return {
    x: state.camera.x,
    y: state.camera.y,
    cellSize: state.camera.cellSize
  };
}

function worldToScreen(cell, camera, canvas) {
  return {
    x: (cell.x - camera.x) * camera.cellSize + canvas.width / 2,
    y: (cell.y - camera.y) * camera.cellSize + canvas.height / 2
  };
}

function visibleBounds(camera, canvas, bufferCells = 3) {
  const halfX = canvas.width / camera.cellSize / 2;
  const halfY = canvas.height / camera.cellSize / 2;
  return {
    left: Math.floor(camera.x - halfX) - bufferCells,
    right: Math.ceil(camera.x + halfX) + bufferCells,
    top: Math.floor(camera.y - halfY) - bufferCells,
    bottom: Math.ceil(camera.y + halfY) + bufferCells
  };
}

function drawGrid(ctx, camera, canvas, palette) {
  const bounds = visibleBounds(camera, canvas);
  const majorStep = 5;

  ctx.save();
  ctx.lineWidth = Math.max(1, camera.cellSize * 0.03);
  ctx.strokeStyle = palette.grid;
  for (let x = bounds.left; x <= bounds.right; x += 1) {
    const point = worldToScreen({ x: x - 0.5, y: bounds.top }, camera, canvas);
    ctx.globalAlpha = (x % majorStep === 0) ? 0.35 : 0.12;
    ctx.beginPath();
    ctx.moveTo(point.x, 0);
    ctx.lineTo(point.x, canvas.height);
    ctx.stroke();
  }
  for (let y = bounds.top; y <= bounds.bottom; y += 1) {
    const point = worldToScreen({ x: bounds.left, y: y - 0.5 }, camera, canvas);
    ctx.globalAlpha = (y % majorStep === 0) ? 0.35 : 0.12;
    ctx.beginPath();
    ctx.moveTo(0, point.y);
    ctx.lineTo(canvas.width, point.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawThemeBackdrop(ctx, camera, canvas, gameState) {
  const palette = gameState.themePalette;
  ctx.fillStyle = palette.floorA;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const worldLeft = (1 - camera.x) * camera.cellSize + canvas.width / 2 - camera.cellSize / 2;
  const worldTop = (1 - camera.y) * camera.cellSize + canvas.height / 2 - camera.cellSize / 2;
  const worldW = gameState.width * camera.cellSize;
  const worldH = gameState.height * camera.cellSize;

  ctx.fillStyle = palette.floorB;
  ctx.fillRect(worldLeft, worldTop, worldW, worldH);
}

function drawMapDecorations() {
}

function drawObstacle(ctx, cell, camera, canvas, palette, themeKey) {
  const center = worldToScreen(cell, camera, canvas);
  const size = camera.cellSize;
  const half = size / 2;
  ctx.fillStyle = palette.obstacle;
  ctx.fillRect(center.x - half, center.y - half, size, size);
}

function drawFood(ctx, camera, canvas, food, palette, pulse) {
  if (!food) {
    return;
  }
  const center = worldToScreen(food, camera, canvas);
  const radius = camera.cellSize * 0.42 * (1 + pulse * 0.08);
  const time = Date.now() / 1000;

  ctx.save();
  ctx.shadowColor = palette.foodGlow;
  ctx.shadowBlur = camera.cellSize * (1.4 + pulse * 0.5);

  const orbGrad = ctx.createRadialGradient(
    center.x - radius * 0.2, center.y - radius * 0.2, radius * 0.1,
    center.x, center.y, radius
  );
  orbGrad.addColorStop(0, "#fffef0");
  orbGrad.addColorStop(0.3, palette.foodCore);
  orbGrad.addColorStop(1, shadeColor(palette.foodCore, 0.6));
  ctx.fillStyle = orbGrad;
  ctx.beginPath();
  ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.strokeStyle = "rgba(255, 248, 220, 0.7)";
  ctx.lineWidth = Math.max(1.8, camera.cellSize * 0.06);
  ctx.stroke();

  ctx.strokeStyle = "rgba(255, 220, 140, 0.3)";
  ctx.lineWidth = Math.max(1, camera.cellSize * 0.03);
  ctx.beginPath();
  ctx.arc(center.x, center.y, radius * 1.5, time % (Math.PI * 2), time % (Math.PI * 2) + Math.PI * 1.2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(center.x, center.y, radius * 1.8, (time * 0.7 + 1) % (Math.PI * 2), (time * 0.7 + 1) % (Math.PI * 2) + Math.PI * 0.8);
  ctx.stroke();

  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.beginPath();
  ctx.arc(center.x - radius * 0.28, center.y - radius * 0.3, radius * 0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.4)";
  ctx.beginPath();
  ctx.arc(center.x + radius * 0.2, center.y + radius * 0.15, radius * 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawEnergy(ctx, camera, canvas, node, palette, tick) {
  if (!node) {
    return;
  }
  const center = worldToScreen(node, camera, canvas);
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.rotate(tick / 22);
  ctx.shadowColor = palette.energyGlow;
  ctx.shadowBlur = camera.cellSize * 1.1;
  ctx.fillStyle = palette.energyCore;
  ctx.strokeStyle = "#f7fff8";
  ctx.lineWidth = Math.max(1, camera.cellSize * 0.06);
  for (let index = 0; index < 4; index += 1) {
    ctx.rotate(Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, -camera.cellSize * 0.42);
    ctx.lineTo(camera.cellSize * 0.16, 0);
    ctx.lineTo(0, camera.cellSize * 0.42);
    ctx.lineTo(-camera.cellSize * 0.16, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.beginPath();
  ctx.arc(0, 0, camera.cellSize * 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function pathFromPoints(ctx, points) {
  if (!points.length) {
    return;
  }
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let index = 1; index < points.length; index += 1) {
    const prev = points[index - 1];
    const current = points[index];
    const midX = (prev.x + current.x) / 2;
    const midY = (prev.y + current.y) / 2;
    ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
  }
  const tail = points[points.length - 1];
  ctx.lineTo(tail.x, tail.y);
}

function normalizeVector(dx, dy) {
  const length = Math.hypot(dx, dy) || 1;
  return { x: dx / length, y: dy / length };
}

function createBodyGradient(ctx, points, color, headFactor = 1.2, tailFactor = 0.58) {
  const tail = points[points.length - 1] || points[0];
  const gradient = ctx.createLinearGradient(points[0].x, points[0].y, tail.x, tail.y);
  gradient.addColorStop(0, shadeColor(color, headFactor));
  gradient.addColorStop(0.56, color);
  gradient.addColorStop(1, shadeColor(color, tailFactor));
  return gradient;
}

function drawTailAccent(ctx, points, camera, color, shape = "fin") {
  if (points.length < 3) {
    return;
  }
  const tail = points[points.length - 1];
  const prev = points[points.length - 2];
  const direction = normalizeVector(tail.x - prev.x, tail.y - prev.y);
  const normal = { x: -direction.y, y: direction.x };
  const length = camera.cellSize * 0.82;
  const width = camera.cellSize * 0.46;

  ctx.save();
  ctx.translate(tail.x, tail.y);
  ctx.fillStyle = color;
  ctx.beginPath();
  if (shape === "split") {
    ctx.moveTo(-direction.x * length, -direction.y * length);
    ctx.lineTo(normal.x * width, normal.y * width);
    ctx.lineTo(direction.x * camera.cellSize * 0.14, direction.y * camera.cellSize * 0.14);
    ctx.lineTo(-normal.x * width, -normal.y * width);
  } else {
    ctx.moveTo(-direction.x * length, -direction.y * length);
    ctx.lineTo(normal.x * width, normal.y * width);
    ctx.lineTo(-normal.x * width, -normal.y * width);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawDragon(ctx, points, player, camera) {
  const width = camera.cellSize * 1.2;
  const gradient = createBodyGradient(ctx, points, player.color, 1.3, 0.45);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  ctx.strokeStyle = shadeColor(player.color, 0.28);
  ctx.lineWidth = width;
  ctx.shadowColor = shadeColor(player.color, 1.2);
  ctx.shadowBlur = camera.cellSize * 0.6;
  pathFromPoints(ctx, points);
  ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.strokeStyle = gradient;
  ctx.lineWidth = width * 0.78;
  pathFromPoints(ctx, points);
  ctx.stroke();

  ctx.strokeStyle = "rgba(250,255,230,0.28)";
  ctx.lineWidth = width * 0.2;
  pathFromPoints(ctx, points);
  ctx.stroke();

  for (let index = 2; index < points.length - 1; index += 1) {
    const prev = points[index - 1];
    const current = points[index];
    const next = points[index + 1];
    if (!prev || !current || !next) continue;
    const tangent = normalizeVector(next.x - prev.x, next.y - prev.y);
    const normal = { x: -tangent.y, y: tangent.x };
    const spineLen = camera.cellSize * (0.28 + (index % 3 === 0 ? 0.12 : 0));
    ctx.fillStyle = shadeColor(player.color, 1.3);
    ctx.beginPath();
    ctx.moveTo(
      current.x - tangent.x * camera.cellSize * 0.08,
      current.y - tangent.y * camera.cellSize * 0.08
    );
    ctx.lineTo(
      current.x + normal.x * spineLen,
      current.y + normal.y * spineLen
    );
    ctx.lineTo(
      current.x + tangent.x * camera.cellSize * 0.1,
      current.y + tangent.y * camera.cellSize * 0.1
    );
    ctx.closePath();
    ctx.fill();
  }

  ctx.strokeStyle = shadeColor(player.color, 0.9);
  ctx.lineWidth = Math.max(0.8, camera.cellSize * 0.025);
  for (let index = 3; index < points.length - 2; index += 3) {
    const current = points[index];
    const prev = points[index - 1];
    const next = points[index + 1];
    if (!prev || !current || !next) continue;
    const tangent = normalizeVector(next.x - prev.x, next.y - prev.y);
    ctx.beginPath();
    ctx.arc(current.x, current.y, width * 0.32,
      Math.atan2(tangent.y, tangent.x) - 0.6,
      Math.atan2(tangent.y, tangent.x) + 0.6
    );
    ctx.stroke();
  }

  drawTailAccent(ctx, points, camera, "rgba(239,255,214,0.9)");
}

function drawKoi(ctx, points, player, camera) {
  const width = camera.cellSize * 1.2;
  const gradient = createBodyGradient(ctx, points, player.color, 1.2, 0.5);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = shadeColor(player.color, 0.36);
  ctx.lineWidth = width;
  ctx.shadowColor = shadeColor(player.color, 1.1);
  ctx.shadowBlur = camera.cellSize * 0.5;
  pathFromPoints(ctx, points);
  ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.strokeStyle = gradient;
  ctx.lineWidth = width * 0.8;
  pathFromPoints(ctx, points);
  ctx.stroke();

  ctx.strokeStyle = "rgba(255,245,220,0.35)";
  ctx.lineWidth = width * 0.2;
  pathFromPoints(ctx, points);
  ctx.stroke();

  ctx.fillStyle = "rgba(255,255,255,0.18)";
  for (let index = 1; index < points.length - 1; index += 2) {
    const prev = points[index - 1];
    const current = points[index];
    const next = points[index + 1];
    if (!prev || !current || !next) continue;
    const tangent = normalizeVector(next.x - prev.x, next.y - prev.y);
    const normal = { x: -tangent.y, y: tangent.x };
    ctx.beginPath();
    ctx.ellipse(
      current.x + normal.x * camera.cellSize * 0.08,
      current.y + normal.y * camera.cellSize * 0.08,
      camera.cellSize * 0.18,
      camera.cellSize * 0.12,
      Math.atan2(tangent.y, tangent.x),
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  drawTailAccent(ctx, points, camera, "rgba(255, 233, 210, 0.9)", "split");
}

function drawMecha(ctx, points, player, camera) {
  const width = camera.cellSize * 1.15;
  const gradient = createBodyGradient(ctx, points, player.color, 1.18, 0.48);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = shadeColor(player.color, 0.2);
  ctx.lineWidth = width;
  ctx.shadowColor = shadeColor(player.color, 0.95);
  ctx.shadowBlur = camera.cellSize * 0.4;
  pathFromPoints(ctx, points);
  ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.strokeStyle = gradient;
  ctx.lineWidth = width * 0.62;
  pathFromPoints(ctx, points);
  ctx.stroke();

  ctx.strokeStyle = "rgba(232,247,255,0.3)";
  ctx.lineWidth = width * 0.16;
  pathFromPoints(ctx, points);
  ctx.stroke();

  for (let index = 1; index < points.length - 1; index += 2) {
    const prev = points[index - 1];
    const current = points[index];
    const next = points[index + 1];
    if (!prev || !current || !next) continue;
    const tangent = normalizeVector(next.x - prev.x, next.y - prev.y);
    ctx.save();
    ctx.translate(current.x, current.y);
    ctx.rotate(Math.atan2(tangent.y, tangent.x));
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.strokeStyle = "rgba(200,240,255,0.35)";
    ctx.lineWidth = Math.max(1.2, camera.cellSize * 0.04);
    roundedRectPath(ctx, -camera.cellSize * 0.32, -camera.cellSize * 0.22, camera.cellSize * 0.64, camera.cellSize * 0.44, camera.cellSize * 0.08);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawTailAccent(ctx, points, camera, "rgba(213,241,255,0.88)");
}

function drawInferno(ctx, points, player, camera) {
  const width = camera.cellSize * 1.22;
  const gradient = createBodyGradient(ctx, points, player.color, 1.4, 0.4);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  ctx.strokeStyle = shadeColor(player.color, 0.2);
  ctx.lineWidth = width;
  ctx.shadowColor = "#ff4400";
  ctx.shadowBlur = camera.cellSize * 0.8;
  pathFromPoints(ctx, points);
  ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.strokeStyle = gradient;
  ctx.lineWidth = width * 0.76;
  pathFromPoints(ctx, points);
  ctx.stroke();

  ctx.strokeStyle = "rgba(255,230,100,0.35)";
  ctx.lineWidth = width * 0.22;
  pathFromPoints(ctx, points);
  ctx.stroke();

  const time = Date.now() / 600;
  for (let index = 2; index < points.length - 1; index += 2) {
    const current = points[index];
    const prev = points[index - 1];
    const next = points[index + 1];
    if (!prev || !current || !next) continue;
    const tangent = normalizeVector(next.x - prev.x, next.y - prev.y);
    const normal = { x: -tangent.y, y: tangent.x };
    const flicker = Math.sin(time + index * 1.7) * 0.3 + 0.7;
    ctx.fillStyle = `rgba(255,180,0,${0.4 * flicker})`;
    ctx.beginPath();
    ctx.arc(
      current.x + normal.x * camera.cellSize * 0.3,
      current.y + normal.y * camera.cellSize * 0.3,
      camera.cellSize * 0.14 * flicker, 0, Math.PI * 2
    );
    ctx.fill();
  }

  ctx.strokeStyle = "rgba(255,100,0,0.4)";
  ctx.lineWidth = Math.max(1, camera.cellSize * 0.03);
  for (let index = 3; index < points.length - 2; index += 3) {
    const current = points[index];
    const prev = points[index - 1];
    if (!prev || !current) continue;
    ctx.beginPath();
    ctx.moveTo(current.x - camera.cellSize * 0.2, current.y - camera.cellSize * 0.1);
    ctx.lineTo(current.x + camera.cellSize * 0.15, current.y + camera.cellSize * 0.12);
    ctx.stroke();
  }

  drawTailAccent(ctx, points, camera, "rgba(255,200,50,0.9)");
}

function drawThunder(ctx, points, player, camera) {
  const width = camera.cellSize * 0.98;
  const gradient = createBodyGradient(ctx, points, player.color, 1.3, 0.5);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  ctx.strokeStyle = shadeColor(player.color, 0.25);
  ctx.lineWidth = width;
  ctx.shadowColor = "#a855f7";
  ctx.shadowBlur = camera.cellSize * 0.7;
  pathFromPoints(ctx, points);
  ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.strokeStyle = gradient;
  ctx.lineWidth = width * 0.72;
  pathFromPoints(ctx, points);
  ctx.stroke();

  ctx.strokeStyle = "rgba(220,200,255,0.4)";
  ctx.lineWidth = width * 0.18;
  pathFromPoints(ctx, points);
  ctx.stroke();

  const time = Date.now() / 400;
  ctx.strokeStyle = "rgba(200,160,255,0.7)";
  ctx.lineWidth = Math.max(1.5, camera.cellSize * 0.04);
  for (let index = 2; index < points.length - 2; index += 3) {
    const current = points[index];
    const next = points[index + 1];
    if (!current || !next) continue;
    const flicker = Math.sin(time + index * 2.3) > 0.2 ? 1 : 0;
    if (!flicker) continue;
    const midX = (current.x + next.x) / 2;
    const midY = (current.y + next.y) / 2;
    const jolt = camera.cellSize * 0.3;
    ctx.beginPath();
    ctx.moveTo(current.x, current.y);
    ctx.lineTo(midX + Math.sin(time + index) * jolt, midY + Math.cos(time + index) * jolt);
    ctx.lineTo(next.x, next.y);
    ctx.stroke();
  }

  ctx.fillStyle = "rgba(180,140,255,0.5)";
  for (let index = 1; index < points.length - 1; index += 4) {
    const current = points[index];
    if (!current) continue;
    const pulse = Math.sin(time * 2 + index) * 0.5 + 0.5;
    ctx.beginPath();
    ctx.arc(current.x, current.y, camera.cellSize * 0.16 * pulse, 0, Math.PI * 2);
    ctx.fill();
  }

  drawTailAccent(ctx, points, camera, "rgba(200,170,255,0.9)");
}

function drawJade(ctx, points, player, camera) {
  const width = camera.cellSize * 1.2;
  const gradient = createBodyGradient(ctx, points, player.color, 1.1, 0.6);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  ctx.strokeStyle = shadeColor(player.color, 0.4);
  ctx.lineWidth = width;
  ctx.shadowColor = "#4de8b0";
  ctx.shadowBlur = camera.cellSize * 0.9;
  pathFromPoints(ctx, points);
  ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.globalAlpha = 0.75;
  ctx.strokeStyle = gradient;
  ctx.lineWidth = width * 0.82;
  pathFromPoints(ctx, points);
  ctx.stroke();
  ctx.globalAlpha = 1.0;

  ctx.strokeStyle = "rgba(255,255,255,0.3)";
  ctx.lineWidth = width * 0.3;
  pathFromPoints(ctx, points);
  ctx.stroke();

  ctx.strokeStyle = "rgba(200,255,230,0.15)";
  ctx.lineWidth = width * 0.5;
  pathFromPoints(ctx, points);
  ctx.stroke();

  const time = Date.now() / 1200;
  ctx.fillStyle = "rgba(180,255,220,0.25)";
  for (let index = 1; index < points.length; index += 2) {
    const current = points[index];
    if (!current) continue;
    const drift = Math.sin(time + index * 0.8) * camera.cellSize * 0.2;
    ctx.beginPath();
    ctx.arc(current.x + drift, current.y - camera.cellSize * 0.4, camera.cellSize * 0.12, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let index = 2; index < points.length - 1; index += 3) {
    const current = points[index];
    if (!current) continue;
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.ellipse(current.x, current.y, camera.cellSize * 0.22, camera.cellSize * 0.14, time + index, 0, Math.PI * 2);
    ctx.fill();
  }

  drawTailAccent(ctx, points, camera, "rgba(180,255,220,0.85)", "split");
}

function drawSnakeHead(ctx, player, points, camera) {
  if (!points.length) {
    return;
  }
  const head = points[0];
  const next = points[1] || { x: head.x - camera.cellSize, y: head.y };
  const direction = normalizeVector(head.x - next.x, head.y - next.y);
  const angle = Math.atan2(direction.y, direction.x);
  const radius = camera.cellSize * 0.52;

  ctx.save();
  ctx.translate(head.x, head.y);
  ctx.rotate(angle);
  ctx.shadowColor = shadeColor(player.color, 1.1);
  ctx.shadowBlur = camera.cellSize * 0.35;

  if (player.style === "mecha") {
    ctx.fillStyle = shadeColor(player.color, 0.86);
    ctx.beginPath();
    ctx.moveTo(radius, 0);
    ctx.lineTo(-radius * 0.2, -radius * 0.78);
    ctx.lineTo(-radius * 0.92, -radius * 0.5);
    ctx.lineTo(-radius * 0.92, radius * 0.5);
    ctx.lineTo(-radius * 0.2, radius * 0.78);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(230,247,255,0.5)";
    ctx.lineWidth = Math.max(1.5, camera.cellSize * 0.05);
    ctx.stroke();
  } else if (player.style === "inferno") {
    ctx.fillStyle = shadeColor(player.color, 0.9);
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 1.1, radius * 0.82, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255,200,0,0.6)";
    ctx.beginPath();
    ctx.moveTo(radius * 0.3, -radius * 0.7);
    ctx.lineTo(radius * 0.15, -radius * 1.5);
    ctx.lineTo(-radius * 0.1, -radius * 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(radius * 0.3, radius * 0.7);
    ctx.lineTo(radius * 0.15, radius * 1.5);
    ctx.lineTo(-radius * 0.1, radius * 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(255,100,0,0.6)";
    ctx.lineWidth = Math.max(1, camera.cellSize * 0.04);
    ctx.beginPath();
    ctx.moveTo(-radius * 0.4, -radius * 0.3);
    ctx.lineTo(radius * 0.3, radius * 0.1);
    ctx.moveTo(-radius * 0.2, radius * 0.4);
    ctx.lineTo(radius * 0.4, -radius * 0.1);
    ctx.stroke();
  } else if (player.style === "thunder") {
    ctx.fillStyle = shadeColor(player.color, 0.92);
    ctx.beginPath();
    ctx.moveTo(radius * 1.1, 0);
    ctx.lineTo(radius * 0.1, -radius * 0.8);
    ctx.lineTo(-radius * 0.8, -radius * 0.6);
    ctx.lineTo(-radius * 0.8, radius * 0.6);
    ctx.lineTo(radius * 0.1, radius * 0.8);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(200,160,255,0.7)";
    ctx.lineWidth = Math.max(1.5, camera.cellSize * 0.05);
    ctx.stroke();
    const t = Date.now() / 300;
    if (Math.sin(t) > 0) {
      ctx.strokeStyle = "rgba(255,255,255,0.8)";
      ctx.lineWidth = Math.max(1, camera.cellSize * 0.03);
      ctx.beginPath();
      ctx.moveTo(radius * 0.8, -radius * 0.1);
      ctx.lineTo(radius * 1.4, -radius * 0.3);
      ctx.lineTo(radius * 1.2, 0);
      ctx.lineTo(radius * 1.6, radius * 0.2);
      ctx.stroke();
    }
  } else if (player.style === "jade") {
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = shadeColor(player.color, 1.05);
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 1.05, radius * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1.0;
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.beginPath();
    ctx.ellipse(-radius * 0.1, -radius * 0.15, radius * 0.4, radius * 0.25, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(180,255,220,0.5)";
    ctx.lineWidth = Math.max(1.2, camera.cellSize * 0.04);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.9, 0, Math.PI * 2);
    ctx.stroke();
  } else if (player.style === "koi") {
    ctx.fillStyle = shadeColor(player.color, 1.02);
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 1.05, radius * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.beginPath();
    ctx.moveTo(-radius * 0.14, -radius * 0.76);
    ctx.lineTo(-radius * 0.8, -radius * 1.3);
    ctx.lineTo(-radius * 0.36, -radius * 0.16);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-radius * 0.14, radius * 0.76);
    ctx.lineTo(-radius * 0.8, radius * 1.3);
    ctx.lineTo(-radius * 0.36, radius * 0.16);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = shadeColor(player.color, 0.94);
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 1.1, radius * 0.76, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = shadeColor(player.color, 1.4);
    ctx.lineWidth = Math.max(1.8, camera.cellSize * 0.07);
    ctx.beginPath();
    ctx.moveTo(radius * 0.2, -radius * 0.7);
    ctx.lineTo(radius * 0.05, -radius * 1.4);
    ctx.lineTo(-radius * 0.15, -radius * 0.65);
    ctx.moveTo(radius * 0.2, radius * 0.7);
    ctx.lineTo(radius * 0.05, radius * 1.4);
    ctx.lineTo(-radius * 0.15, radius * 0.65);
    ctx.stroke();

    ctx.strokeStyle = "rgba(255,244,200,0.7)";
    ctx.lineWidth = Math.max(1.2, camera.cellSize * 0.04);
    ctx.beginPath();
    ctx.moveTo(radius * 0.6, -radius * 0.1);
    ctx.quadraticCurveTo(radius * 1.4, -radius * 0.5, radius * 1.8, -radius * 0.2);
    ctx.moveTo(radius * 0.6, radius * 0.1);
    ctx.quadraticCurveTo(radius * 1.4, radius * 0.5, radius * 1.8, radius * 0.2);
    ctx.stroke();

    ctx.fillStyle = shadeColor(player.color, 1.5);
    ctx.beginPath();
    ctx.moveTo(radius * 0.7, 0);
    ctx.lineTo(radius * 0.5, -radius * 0.12);
    ctx.lineTo(radius * 0.5, radius * 0.12);
    ctx.closePath();
    ctx.fill();
  }

  ctx.shadowBlur = 0;
  const eyeColor = (player.style === "mecha" || player.style === "thunder") ? "#dff6ff" : player.style === "jade" ? "#1a4030" : "#1a0800";
  ctx.fillStyle = eyeColor;
  ctx.beginPath();
  ctx.arc(radius * 0.22, -radius * 0.26, radius * 0.12, 0, Math.PI * 2);
  ctx.arc(radius * 0.22, radius * 0.26, radius * 0.12, 0, Math.PI * 2);
  ctx.fill();
  if (player.style !== "mecha" && player.style !== "thunder") {
    ctx.fillStyle = player.style === "inferno" ? "#ff3300" : player.style === "jade" ? "#00ff88" : "#ff6b2b";
    ctx.beginPath();
    ctx.arc(radius * 0.24, -radius * 0.26, radius * 0.06, 0, Math.PI * 2);
    ctx.arc(radius * 0.24, radius * 0.26, radius * 0.06, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawSnake(ctx, player, camera, canvas) {
  if (!player.segments?.length) {
    return;
  }
  const points = player.segments.map((segment) => worldToScreen(segment, camera, canvas));
  const cellSize = camera.cellSize;
  const color = player.color || "#67d598";
  const style = player.style || "dragon";

  const skinColors = {
    dragon: ["#49d06f", "#2a9e4a", "#67e88a"],
    koi: ["#ff9362", "#cc5533", "#ffbb88"],
    mecha: ["#7acbff", "#4a99dd", "#aae0ff"],
    inferno: ["#ff4d1a", "#cc2200", "#ff8844"],
    thunder: ["#b388ff", "#7744cc", "#d4b0ff"],
    jade: ["#4de8b0", "#2ab888", "#80ffd0"],
  };
  const colors = skinColors[style] || skinColors.dragon;

  ctx.save();
  if (player.phaseTicks > 0) {
    ctx.globalAlpha = 0.5;
  }

  for (let i = points.length - 1; i >= 0; i--) {
    const p = points[i];
    const r = cellSize * 0.48;
    const bandColor = colors[i % colors.length];

    ctx.shadowColor = bandColor;
    ctx.shadowBlur = cellSize * 0.3;
    ctx.fillStyle = bandColor;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.arc(p.x - r * 0.2, p.y - r * 0.3, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  const head = points[0];
  const next = points[1] || { x: head.x - cellSize, y: head.y };
  const dir = normalizeVector(head.x - next.x, head.y - next.y);
  const headR = cellSize * 0.52;

  ctx.shadowColor = colors[0];
  ctx.shadowBlur = cellSize * 0.4;
  ctx.fillStyle = colors[0];
  ctx.beginPath();
  ctx.arc(head.x, head.y, headR, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  const norm = { x: -dir.y, y: dir.x };
  const eyeOff = headR * 0.4;
  const eyeR = headR * 0.28;
  const ex1 = head.x + dir.x * eyeOff * 0.3 + norm.x * eyeOff;
  const ey1 = head.y + dir.y * eyeOff * 0.3 + norm.y * eyeOff;
  const ex2 = head.x + dir.x * eyeOff * 0.3 - norm.x * eyeOff;
  const ey2 = head.y + dir.y * eyeOff * 0.3 - norm.y * eyeOff;

  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(ex1, ey1, eyeR, 0, Math.PI * 2);
  ctx.arc(ex2, ey2, eyeR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#111111";
  ctx.beginPath();
  ctx.arc(ex1 + dir.x * eyeR * 0.3, ey1 + dir.y * eyeR * 0.3, eyeR * 0.5, 0, Math.PI * 2);
  ctx.arc(ex2 + dir.x * eyeR * 0.3, ey2 + dir.y * eyeR * 0.3, eyeR * 0.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawArena() {
  if (!state.game) {
    return;
  }
  resizeCanvas(ui.gameCanvas);
  const ctx = ui.gameCanvas.getContext("2d");
  const camera = updateCamera(ui.gameCanvas);
  if (!camera) {
    return;
  }

  const gameState = state.game;
  const palette = gameState.themePalette;
  const pulse = 0.5 + Math.sin(Date.now() / 240) * 0.5;
  drawThemeBackdrop(ctx, camera, ui.gameCanvas, gameState);
  drawGrid(ctx, camera, ui.gameCanvas, palette);
  drawMapDecorations(ctx, camera, ui.gameCanvas, gameState);

  const bounds = visibleBounds(camera, ui.gameCanvas, 3);
  gameState.obstacles.forEach((cell) => {
    if (cell.x < bounds.left || cell.x > bounds.right || cell.y < bounds.top || cell.y > bounds.bottom) {
      return;
    }
    drawObstacle(ctx, cell, camera, ui.gameCanvas, palette, gameState.themeKey);
  });

  drawFood(ctx, camera, ui.gameCanvas, gameState.food, palette, pulse);
  drawEnergy(ctx, camera, ui.gameCanvas, gameState.energyNode, palette, gameState.tick || 0);
  getGamePlayers().forEach((player) => drawSnake(ctx, player, camera, ui.gameCanvas));

  const borderWidth = gameState.width * camera.cellSize;
  const borderHeight = gameState.height * camera.cellSize;
  const worldLeft = (1 - camera.x) * camera.cellSize + ui.gameCanvas.width / 2 - camera.cellSize / 2;
  const worldTop = (1 - camera.y) * camera.cellSize + ui.gameCanvas.height / 2 - camera.cellSize / 2;

  ctx.save();
  ctx.strokeStyle = "#ff4444";
  ctx.lineWidth = Math.max(4, camera.cellSize * 0.2);
  ctx.shadowColor = "#ff0000";
  ctx.shadowBlur = 16;
  ctx.strokeRect(worldLeft, worldTop, borderWidth, borderHeight);
  ctx.shadowBlur = 0;
  ctx.restore();

  if (state.paused && state.playContext === "single") {
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(0, 0, ui.gameCanvas.width, ui.gameCanvas.height);
    ctx.fillStyle = "#ffffff";
    ctx.font = `bold ${Math.max(28, ui.gameCanvas.width * 0.03)}px Microsoft YaHei UI, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("已暂停", ui.gameCanvas.width / 2, ui.gameCanvas.height / 2 - 20);
    ctx.font = `${Math.max(16, ui.gameCanvas.width * 0.016)}px Microsoft YaHei UI, sans-serif`;
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillText("按空格键继续", ui.gameCanvas.width / 2, ui.gameCanvas.height / 2 + 24);
  }
}

function collectRadarSignals() {
  if (!state.game) {
    return [];
  }
  const mapCenter = {
    x: (state.game.width + 1) / 2,
    y: (state.game.height + 1) / 2
  };
  const halfWidth = Math.max(state.game.width / 2, 1);
  const halfHeight = Math.max(state.game.height / 2, 1);
  const signals = [];

  function addSignal(label, color, cell) {
    if (!cell) {
      return;
    }
    signals.push({
      label,
      color,
      dx: clamp((cell.x - mapCenter.x) / halfWidth, -1, 1),
      dy: clamp((cell.y - mapCenter.y) / halfHeight, -1, 1)
    });
  }

  if (state.playContext === "single") {
    addSignal("我", getGamePlayers()[0]?.color || "#63c79e", getGamePlayers()[0]?.segments?.[0]);
  } else if (state.room?.mySlot) {
    const me = getPlayerBySlot(state.room.mySlot);
    const enemy = getGamePlayers().find((player) => player.slotKey !== state.room.mySlot);
    addSignal("我", me?.color || "#63c79e", me?.segments?.[0]);
    addSignal("敌", enemy?.color || "#ff8b70", enemy?.segments?.[0]);
  } else {
    getGamePlayers().slice(0, 2).forEach((player, index) => {
      addSignal(index === 0 ? "甲" : "乙", player.color || "#f0c977", player.segments?.[0]);
    });
  }

  addSignal("珠", "#ffd76b", state.game.food);
  addSignal("能", "#86f0ff", state.game.energyNode);
  return signals;
}

function drawRadar() {
  if (!state.game) {
    return;
  }
  resizeCanvas(ui.miniCanvas);
  const ctx = ui.miniCanvas.getContext("2d");
  const width = ui.miniCanvas.width;
  const height = ui.miniCanvas.height;
  const centerX = width / 2;
  const centerY = height / 2;
  const radius = Math.min(width, height) * 0.42;

  ctx.clearRect(0, 0, width, height);
  const bg = ctx.createRadialGradient(centerX, centerY, radius * 0.18, centerX, centerY, radius);
  bg.addColorStop(0, "rgba(30, 58, 45, 0.96)");
  bg.addColorStop(1, "rgba(5, 10, 8, 0.92)");
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.lineWidth = Math.max(1.4, radius * 0.014);
  for (let ring = 1; ring <= 2; ring += 1) {
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius * ring / 2.4, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(centerX - radius, centerY);
  ctx.lineTo(centerX + radius, centerY);
  ctx.moveTo(centerX, centerY - radius);
  ctx.lineTo(centerX, centerY + radius);
  ctx.stroke();

  ctx.fillStyle = "#f4ddb0";
  ctx.beginPath();
  ctx.arc(centerX, centerY, Math.max(4, radius * 0.06), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 219, 143, 0.45)";
  ctx.beginPath();
  ctx.arc(centerX, centerY, Math.max(8, radius * 0.12), 0, Math.PI * 2);
  ctx.stroke();

  const signals = collectRadarSignals();
  signals.forEach((signal) => {
    const x = centerX + signal.dx * radius * 0.78;
    const y = centerY + signal.dy * radius * 0.78;
    ctx.fillStyle = signal.color;
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.4)";
    ctx.lineWidth = Math.max(1.2, radius * 0.012);
    ctx.stroke();
    ctx.fillStyle = "#08110b";
    ctx.font = `700 ${Math.max(12, Math.floor(radius * 0.16))}px Microsoft YaHei UI`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(signal.label, x, y + 0.5);
  });
}

function drawLoop() {
  if (state.game && state.playContext) {
    drawArena();
    drawRadar();
  }
  requestAnimationFrame(drawLoop);
}

function updateSelectedStyle(styleKey) {
  state.selected.style = styleKey;
  renderApp();
}

function updateSelectedMap(mapKey) {
  state.selected.mapPreset = mapKey;
  renderApp();
}

function updateSelectedSize(sizeKey) {
  state.selected.sizePreset = sizeKey;
  renderApp();
}

function updateSelectedAbility(abilityKey) {
  state.selected.ability = abilityKey;
  renderApp();
}

function setupEvents() {
  ui.skipIntroBtn.addEventListener("click", dismissIntro);
  ui.fullscreenBtn.addEventListener("click", () => {
    toggleArenaFullscreen().catch(() => null);
  });
  document.addEventListener("fullscreenchange", renderApp);

  ui.guideToggle.addEventListener("click", () => {
    ui.guideBody.classList.toggle("hidden");
    ui.guideArrow.classList.toggle("is-open");
  });

  ui.singleModeBtn.addEventListener("click", async () => {
    if (state.room) {
      await leaveCurrentRoom().catch((error) => notify(error.message));
    }
    if (state.matchmakingActive) {
      await api("/api/cancel-matchmaking", {
        clientId: state.clientId
      }).catch(() => null);
      state.matchmakingActive = false;
    }
    setMode("single");
  });

  ui.duoModeBtn.addEventListener("click", () => {
    setMode("duo");
  });

  ui.joinCode.addEventListener("input", () => {
    ui.joinCode.value = ui.joinCode.value.toUpperCase();
    renderApp();
  });

  ui.playerName.addEventListener("change", () => {
    persistAccountName();
    syncLobbySelection("profile").catch((error) => notify(error.message));
    renderApp();
  });
  ui.snakeColor.addEventListener("change", () => {
    state.selected.color = ui.snakeColor.value;
    syncLobbySelection("profile").catch((error) => notify(error.message));
    renderApp();
  });
  ui.foodInterval.addEventListener("change", () => {
    state.selected.foodShuffleInterval = ui.foodInterval.value;
    syncLobbySelection("rules").catch((error) => notify(error.message));
    renderApp();
  });
  ui.scoreLimit.addEventListener("change", () => {
    state.selected.scoreLimit = ui.scoreLimit.value;
    syncLobbySelection("rules").catch((error) => notify(error.message));
    renderApp();
  });

  ui.snakeRail.addEventListener("click", (event) => {
    const card = event.target.closest("[data-style-key]");
    if (!card) {
      return;
    }
    updateSelectedStyle(card.getAttribute("data-style-key"));
    syncLobbySelection("profile").catch((error) => notify(error.message));
  });

  ui.mapRail.addEventListener("click", (event) => {
    const card = event.target.closest("[data-map-key]");
    if (!card) {
      return;
    }
    updateSelectedMap(card.getAttribute("data-map-key"));
    syncLobbySelection("rules").catch((error) => notify(error.message));
  });

  ui.sizeRail.addEventListener("click", (event) => {
    const chip = event.target.closest("[data-size-key]");
    if (!chip) {
      return;
    }
    updateSelectedSize(chip.getAttribute("data-size-key"));
    syncLobbySelection("rules").catch((error) => notify(error.message));
  });

  ui.abilityRail.addEventListener("click", (event) => {
    const chip = event.target.closest("[data-ability-key]");
    if (!chip) {
      return;
    }
    updateSelectedAbility(chip.getAttribute("data-ability-key"));
    syncLobbySelection("profile").catch((error) => notify(error.message));
  });

  ui.startSingleBtn.addEventListener("click", async () => {
    if (state.room) {
      await leaveCurrentRoom().catch((error) => {
        notify(error.message);
        return null;
      });
    }
    if (state.matchmakingActive) {
      await api("/api/cancel-matchmaking", {
        clientId: state.clientId
      }).catch(() => null);
      state.matchmakingActive = false;
    }
    setMode("single");
    await requestArenaFullscreen();
    startSingleGame();
  });

  ui.quickMatchBtn.addEventListener("click", async () => {
    try {
      const data = await api("/api/start-matchmaking", {
        clientId: state.clientId,
        name: getMyName(),
        profile: getSelectedProfile(),
        settings: getSelectedSettings()
      });
      state.matchmakingActive = Boolean(data.queued);
      if (data.room) {
        state.room = data.room;
        state.modeSelection = "duo";
        syncSelectionsFromRoom();
        notify(`已匹配到房间 ${data.room.code}`);
      } else {
        notify(`正在匹配，当前队列 ${data.queueSize}`);
      }
      renderApp();
    } catch (error) {
      notify(error.message);
    }
  });

  ui.cancelMatchBtn.addEventListener("click", async () => {
    try {
      await api("/api/cancel-matchmaking", {
        clientId: state.clientId
      });
      state.matchmakingActive = false;
      notify("已取消匹配");
      renderApp();
    } catch (error) {
      notify(error.message);
    }
  });

  ui.createRoomBtn.addEventListener("click", async () => {
    try {
      const data = await api("/api/create-room", {
        clientId: state.clientId,
        name: getMyName(),
        profile: getSelectedProfile(),
        settings: getSelectedSettings()
      });
      state.room = data.room;
      state.matchmakingActive = false;
      state.modeSelection = "duo";
      syncSelectionsFromRoom();
      notify(`房间 ${data.room.code} 已创建`);
      renderApp();
    } catch (error) {
      notify(error.message);
    }
  });

  ui.joinRoomBtn.addEventListener("click", async () => {
    try {
      const code = ui.joinCode.value.trim().toUpperCase();
      if (!code) {
        notify("请输入房间号");
        return;
      }
      const data = await api("/api/join-room", {
        clientId: state.clientId,
        code,
        name: getMyName(),
        profile: getSelectedProfile()
      });
      state.room = data.room;
      state.matchmakingActive = false;
      state.modeSelection = "duo";
      syncSelectionsFromRoom();
      notify(`已加入房间 ${data.room.code}`);
      renderApp();
    } catch (error) {
      notify(error.message);
    }
  });

  ui.readyBtn.addEventListener("click", async () => {
    if (!state.room) {
      return;
    }
    try {
      await api("/api/toggle-ready", {
        clientId: state.clientId
      });
    } catch (error) {
      notify(error.message);
    }
  });

  ui.startGameBtn.addEventListener("click", async () => {
    if (!state.room) {
      return;
    }
    try {
      await requestArenaFullscreen();
      await api("/api/start-game", {
        clientId: state.clientId
      });
    } catch (error) {
      notify(error.message);
    }
  });

  ui.leaveRoomBtn.addEventListener("click", () => {
    leaveCurrentRoom().catch((error) => notify(error.message));
  });

  ui.openRoomsList.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-join-room]");
    if (!button) {
      return;
    }
    if (state.room) {
      notify("请先离开当前房间");
      return;
    }
    try {
      const code = button.getAttribute("data-join-room");
      const data = await api("/api/join-room", {
        clientId: state.clientId,
        code,
        name: getMyName(),
        profile: getSelectedProfile()
      });
      state.room = data.room;
      state.matchmakingActive = false;
      state.modeSelection = "duo";
      syncSelectionsFromRoom();
      notify(`已加入房间 ${data.room.code}`);
      renderApp();
    } catch (error) {
      notify(error.message);
    }
  });

  ui.liveRoomsList.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-watch-room]");
    if (!button) {
      return;
    }
    if (state.room) {
      notify("请先离开当前房间");
      return;
    }
    try {
      const code = button.getAttribute("data-watch-room");
      const data = await api("/api/watch-room", {
        clientId: state.clientId,
        code,
        name: getMyName()
      });
      state.room = data.room;
      state.matchmakingActive = false;
      state.modeSelection = "duo";
      notify(`已进入房间 ${data.room.code} 观战`);
      renderApp();
    } catch (error) {
      notify(error.message);
    }
  });

  ui.playAgainBtn.addEventListener("click", () => {
    startSingleGame();
  });

  ui.returnLobbyBtn.addEventListener("click", async () => {
    if (!state.room) {
      return;
    }
    try {
      await api("/api/rematch", {
        clientId: state.clientId
      });
      state.game = null;
      state.playContext = null;
      notify(`房间 ${state.room.code} 已重置`);
      renderApp();
    } catch (error) {
      notify(error.message);
    }
  });

  async function handleExitToMenu() {
    await exitArenaFullscreen();
    if (state.playContext === "single") {
      resetToMenu();
      return;
    }
    await leaveCurrentRoom();
    resetToMenu();
  }

  ui.playExitBtn.addEventListener("click", () => {
    handleExitToMenu().catch((error) => notify(error.message));
  });

  ui.backToMenuBtn.addEventListener("click", () => {
    handleExitToMenu().catch((error) => notify(error.message));
  });

  document.addEventListener("keydown", (event) => {
    const direction = keyboardMap[event.code];
    const isSkillKey = event.code === "Space" || event.code === "KeyE";
    const isPauseKey = event.code === "Space";
    const isGameInput = Boolean(direction || isSkillKey || event.code.startsWith("Shift"));

    if (isPauseKey && state.playContext === "single" && state.game && state.game.status === "playing") {
      event.preventDefault();
      state.paused = !state.paused;
      return;
    }

    if (!isGameInput || !state.game || state.game.status !== "playing") {
      return;
    }
    if (state.paused) {
      return;
    }

    event.preventDefault();
    if (!document.fullscreenElement) {
      requestArenaFullscreen();
    }

    if (state.playContext === "single") {
      if (!direction) {
        return;
      }
      const player = getGamePlayers()[0];
      if (directionVectors[player.direction].opposite !== direction) {
        player.queuedDirection = direction;
      }
      return;
    }

    if (state.playContext === "duo") {
      if (currentRoomRole() === "spectator") {
        return;
      }
      if (event.repeat) {
        return;
      }
      if (direction) {
        api("/api/input", {
          clientId: state.clientId,
          direction
        }).catch((error) => notify(error.message));
        return;
      }
      if (isSkillKey) {
        api("/api/input", {
          clientId: state.clientId,
          skill: true
        }).catch((error) => notify(error.message));
        return;
      }
      if (!state.inputBoost) {
        state.inputBoost = true;
        api("/api/input", {
          clientId: state.clientId,
          boost: true
        }).catch((error) => notify(error.message));
      }
    }
  });

  document.addEventListener("keyup", (event) => {
    if (!state.game || state.playContext !== "duo" || state.game.status !== "playing" || currentRoomRole() === "spectator") {
      return;
    }
    if (event.code.startsWith("Shift")) {
      state.inputBoost = false;
      api("/api/input", {
        clientId: state.clientId,
        boost: false
      }).catch((error) => notify(error.message));
    }
  });
}

async function bootstrap() {
  const session = await api("/api/session");
  state.clientId = session.clientId;
  state.presets = session.presets;
  state.lobby = session.lobby || state.lobby;
  try {
    ui.playerName.value = window.localStorage.getItem(ACCOUNT_STORAGE_KEY) || "";
  } catch (error) {
    ui.playerName.value = "";
  }
  populateDefaults(session.presets);
  notify("后端连接成功");
  setupEvents();
  listenEvents();
  renderApp();
  drawLoop();
  setTimeout(dismissIntro, 2800);
}

bootstrap().catch((error) => {
  notify(error.message || "启动失败");
});
