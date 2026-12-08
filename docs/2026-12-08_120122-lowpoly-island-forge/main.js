import {
  GRID, THEMES, validateSeed, computeStats, editHeight, pickNearestVertex,
} from "./logic.js";
import { renderScene } from "./render.js";
import {
  DEFAULT_ANGLE, createState, randomSeed, wrapAngle, generateForState,
  applyWorldToState, pushHistory, undoHistory,
} from "./state.js";
import { loadSavedWorld, storeWorld } from "./storage.js";
import {
  buildThemeButtons, showSeedError, clearSeedError, formatSavedAt,
} from "./ui.js";

const $ = (sel) => document.querySelector(sel);
const canvas = $("#scene");
const seedInput = $("#seedInput");
const seedError = $("#seedError");
const statusEl = $("#status");
const slotDetail = $("#slotDetail");
const seedChip = $("#seedChip");
const statsChip = $("#statsChip");
const zoomLabel = $("#zoomLabel");
const canvasHint = $("#canvasHint");
const sizeRange = $("#sizeRange");
const waterRange = $("#waterRange");
const roughRange = $("#roughRange");
const sizeValue = $("#sizeValue");
const waterValue = $("#waterValue");
const roughValue = $("#roughValue");

const state = createState();
let lastFrame = null;
let hoverRaf = 0;
let saveTimer = 0;

function setStatus(message) { statusEl.textContent = message; }

function draw() {
  if (!state.heights) return;
  lastFrame = renderScene(canvas, state);
}

function syncControls() {
  seedInput.value = state.seed;
  sizeRange.value = String(Math.round(state.size * 100));
  waterRange.value = String(Math.round(state.water * 100));
  roughRange.value = String(Math.round(state.roughness * 100));
  sizeValue.textContent = `${Math.round(state.size * 100)}%`;
  waterValue.textContent = `${Math.round(state.water * 100)}%`;
  roughValue.textContent = `${Math.round(state.roughness * 100)}%`;
  zoomLabel.textContent = `${Math.round(state.zoom * 100)}%`;
  seedChip.textContent = `씨앗 · ${state.seed}`;
  const stats = computeStats(state.heights, state.water);
  statsChip.textContent = `봉우리 ${Math.round(stats.peak * 1450)}m · 육지 ${stats.landPct}%`;
  document.querySelectorAll(".theme-btn").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.theme === state.theme));
  });
  document.querySelectorAll("[data-tool]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.tool === state.tool));
  });
  canvasHint.textContent = state.tool === "raise"
    ? "누르면 지형이 높아져요. 화살표 + Enter도 가능해요."
    : "누르면 지형이 낮아져요. 화살표 + Enter도 가능해요.";
}

function updateSlot() {
  slotDetail.textContent = state.savedAt
    ? `${formatSavedAt(state.savedAt)} · 씨앗 “${state.seed}”`
    : "아직 저장된 월드가 없어요.";
}

function persist(showMessage) {
  const now = Date.now();
  if (storeWorld(state, now)) {
    state.savedAt = now;
    updateSlot();
    if (showMessage) setStatus("월드를 이 브라우저에 저장했어요.");
  } else {
    setStatus("저장 공간을 쓸 수 없어요. 브라우저 설정을 확인해 주세요.");
  }
}

function scheduleAutosave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => persist(false), 450);
}

function refresh(opts = {}) {
  syncControls();
  draw();
  if (opts.save !== false) scheduleAutosave();
}

function regenerate(message) {
  generateForState(state);
  refresh();
  if (message) setStatus(message);
}

function applyWorld(world) {
  applyWorldToState(state, world);
  refresh({ save: false });
  updateSlot();
}

function applySeed() {
  const result = validateSeed(seedInput.value);
  if (!result.ok) {
    showSeedError(seedError, seedInput, result.message);
    seedInput.focus();
    return;
  }
  clearSeedError(seedError, seedInput);
  pushHistory(state);
  state.seed = result.seed;
  regenerate("입력한 씨앗값으로 섬을 다시 만들었어요.");
}

function newIsland() {
  pushHistory(state);
  state.seed = randomSeed();
  clearSeedError(seedError, seedInput);
  regenerate("새로운 섬이 태어났어요.");
}

function undo() {
  if (!undoHistory(state)) {
    setStatus("되돌릴 편집이 아직 없어요.");
    return;
  }
  refresh({ save: false });
  scheduleAutosave();
  setStatus("직전 상태로 되돌렸어요.");
}

function setTool(tool) {
  state.tool = tool === "lower" ? "lower" : "raise";
  syncControls();
  draw();
}

function setTheme(themeId) {
  if (!THEMES[themeId]) return;
  state.theme = themeId;
  refresh();
  setStatus(`${THEMES[themeId].name} 테마로 물들였어요.`);
}

function adjustZoom(factor) {
  state.zoom = Math.min(2.5, Math.max(0.4, state.zoom * factor));
  refresh({ save: false });
  scheduleAutosave();
}

function rotate(delta) {
  state.angle = wrapAngle(state.angle + delta);
  refresh({ save: false });
  scheduleAutosave();
}

function applyEdit(index) {
  if (!Number.isInteger(index) || index < 0 || !state.heights) return;
  pushHistory(state);
  const delta = state.tool === "raise" ? 0.085 : -0.085;
  state.heights = editHeight(state.heights, GRID, index, delta);
  state.cursorIndex = index;
  refresh();
  setStatus(state.tool === "raise" ? "지형을 높였어요." : "지형을 낮췄어요.");
}

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function hoverAt(point) {
  if (!lastFrame) return -1;
  return pickNearestVertex(lastFrame.vertices, point.x, point.y, 28);
}

function scheduleHoverDraw() {
  if (hoverRaf) return;
  hoverRaf = requestAnimationFrame(() => {
    hoverRaf = 0;
    draw();
  });
}

function exportPng() {
  try {
    const link = document.createElement("a");
    const safeSeed = state.seed.replace(/[^\p{L}\p{N}_-]+/gu, "-").slice(0, 30) || "island";
    link.href = canvas.toDataURL("image/png");
    link.download = `lowpoly-island-${safeSeed}.png`;
    document.body.append(link);
    link.click();
    link.remove();
    setStatus("현재 화면을 PNG 파일로 내보냈어요.");
  } catch {
    setStatus("PNG를 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.");
  }
}

function saveNow() {
  clearTimeout(saveTimer);
  persist(true);
}

function loadSaved() {
  const parsed = loadSavedWorld();
  if (!parsed.world) {
    setStatus("불러올 저장 월드가 없거나 데이터를 읽지 못했어요.");
    return;
  }
  applyWorld(parsed.world);
  setStatus("저장된 월드를 불러왔어요.");
}

function moveCursor(di, dj) {
  const i = Math.min(GRID - 1, Math.max(0, (state.cursorIndex % GRID) + di));
  const j = Math.min(GRID - 1, Math.max(0, Math.floor(state.cursorIndex / GRID) + dj));
  state.cursorIndex = j * GRID + i;
  state.showCursor = true;
  scheduleHoverDraw();
}

function onCanvasKey(event) {
  const key = event.key;
  if (key === "ArrowLeft") { event.preventDefault(); moveCursor(-1, 0); }
  else if (key === "ArrowRight") { event.preventDefault(); moveCursor(1, 0); }
  else if (key === "ArrowUp") { event.preventDefault(); moveCursor(0, -1); }
  else if (key === "ArrowDown") { event.preventDefault(); moveCursor(0, 1); }
  else if (key === "Enter" || key === " ") { event.preventDefault(); applyEdit(state.cursorIndex); }
  else if (key === "+" || key === "=") { event.preventDefault(); adjustZoom(1.15); }
  else if (key === "-" || key === "_") { event.preventDefault(); adjustZoom(1 / 1.15); }
  else if (key === "[") { event.preventDefault(); rotate(-Math.PI / 14); }
  else if (key === "]") { event.preventDefault(); rotate(Math.PI / 14); }
}

function bindEvents() {
  $("#applySeed").addEventListener("click", applySeed);
  seedInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") { event.preventDefault(); applySeed(); }
  });
  seedInput.addEventListener("input", () => clearSeedError(seedError, seedInput));
  $("#generateBtn").addEventListener("click", newIsland);
  $("#undoBtn").addEventListener("click", undo);
  $("#saveBtn").addEventListener("click", saveNow);
  $("#loadBtn").addEventListener("click", loadSaved);
  $("#exportBtn").addEventListener("click", exportPng);

  document.querySelectorAll(".theme-btn").forEach((button) => {
    button.addEventListener("click", () => setTheme(button.dataset.theme));
  });
  document.querySelectorAll("[data-tool]").forEach((button) => {
    button.addEventListener("click", () => setTool(button.dataset.tool));
  });
  document.querySelectorAll("[data-action]").forEach((button) => {
    button.addEventListener("click", () => {
      const action = button.dataset.action;
      if (action === "rotate-left") rotate(-Math.PI / 14);
      else if (action === "rotate-right") rotate(Math.PI / 14);
      else if (action === "zoom-in") adjustZoom(1.15);
      else if (action === "zoom-out") adjustZoom(1 / 1.15);
      else if (action === "reset-view") {
        state.angle = DEFAULT_ANGLE;
        state.zoom = 1;
        refresh({ save: false });
        scheduleAutosave();
        setStatus("시점을 처음으로 되돌렸어요.");
      }
    });
  });

  sizeRange.addEventListener("input", () => {
    state.size = Number(sizeRange.value) / 100;
    generateForState(state);
    refresh();
  });
  waterRange.addEventListener("input", () => {
    state.water = Number(waterRange.value) / 100;
    refresh();
  });
  roughRange.addEventListener("input", () => {
    state.roughness = Number(roughRange.value) / 100;
    generateForState(state);
    refresh();
  });

  canvas.addEventListener("pointermove", (event) => {
    const index = hoverAt(canvasPoint(event));
    if (index !== state.hoverIndex) {
      state.hoverIndex = index;
      scheduleHoverDraw();
    }
  });
  canvas.addEventListener("pointerleave", () => {
    if (state.hoverIndex !== -1) {
      state.hoverIndex = -1;
      scheduleHoverDraw();
    }
  });
  canvas.addEventListener("click", (event) => {
    const index = hoverAt(canvasPoint(event));
    if (index >= 0) applyEdit(index);
    else setStatus("섬 지형 안쪽을 눌러 주세요.");
  });
  canvas.addEventListener("focus", () => {
    state.showCursor = true;
    scheduleHoverDraw();
  });
  canvas.addEventListener("blur", () => {
    state.showCursor = false;
    scheduleHoverDraw();
  });
  canvas.addEventListener("keydown", onCanvasKey);
  window.addEventListener("resize", draw);
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(() => draw()).observe(canvas);
  }
}

function init() {
  buildThemeButtons($("#themeGrid"));
  const restored = loadSavedWorld();
  if (restored.world) {
    applyWorld(restored.world);
    setStatus("마지막으로 저장한 월드를 이어서 열었어요.");
  } else {
    state.seed = randomSeed();
    generateForState(state);
    refresh({ save: false });
    updateSlot();
    setStatus(restored.corrupt
      ? "저장 데이터를 읽지 못해 새 섬으로 시작했어요."
      : "씨앗값을 바꾸거나 캔버스를 눌러 섬을 다듬어 보세요.");
  }
  bindEvents();
  draw();
}

init();
