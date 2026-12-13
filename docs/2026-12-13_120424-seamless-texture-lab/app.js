import {
  DEFAULT_PARAMS,
  PALETTES,
  PRESETS,
  advance,
  clamp,
  createField,
  displayParams,
  getPalette,
  hexToRgb,
  makeRecipe,
  normalizeParams,
  parseRecipeStore,
  randomParams,
  serializeRecipeStore,
  smoothstep,
  validateRecipeName,
} from "./logic.js";

const STORE_KEY = "seamless-texture-lab.recipes.v1";
const newSeed = () => Math.floor(Math.random() * 1e9) + 1;

const dom = {
  canvas: document.getElementById("texture-canvas"),
  preview: document.getElementById("preview-canvas"),
  stageStatus: document.getElementById("stage-status"),
  toggle: document.getElementById("toggle-btn"),
  reseed: document.getElementById("reseed-btn"),
  random: document.getElementById("random-btn"),
  presets: document.getElementById("preset-list"),
  feed: document.getElementById("feed-range"),
  feedOut: document.getElementById("feed-out"),
  kill: document.getElementById("kill-range"),
  killOut: document.getElementById("kill-out"),
  scale: document.getElementById("scale-range"),
  scaleOut: document.getElementById("scale-out"),
  palette: document.getElementById("palette-select"),
  zoom: document.getElementById("zoom-range"),
  zoomOut: document.getElementById("zoom-out"),
  export512: document.getElementById("export-512"),
  export1024: document.getElementById("export-1024"),
  exportNote: document.getElementById("export-note"),
  recipeForm: document.getElementById("recipe-form"),
  recipeName: document.getElementById("recipe-name"),
  recipeMessage: document.getElementById("recipe-message"),
  recipeList: document.getElementById("recipe-list"),
  recipeEmpty: document.getElementById("recipe-empty"),
};

const state = {
  params: normalizeParams(DEFAULT_PARAMS),
  field: null,
  running: true,
  zoom: 1.4,
  frame: 0,
  recipes: [],
  simCanvas: document.createElement("canvas"),
  simCtx: null,
  imageData: null,
};

function setStatus(text) {
  dom.stageStatus.textContent = text;
}

function setRecipeMessage(text, tone = "") {
  dom.recipeMessage.textContent = text;
  dom.recipeMessage.className = "message" + (tone ? " " + tone : "");
}

function loadRecipes() {
  try {
    return parseRecipeStore(localStorage.getItem(STORE_KEY));
  } catch {
    return [];
  }
}

function persistRecipes() {
  try {
    localStorage.setItem(STORE_KEY, serializeRecipeStore(state.recipes));
    return true;
  } catch {
    setRecipeMessage("브라우저 저장 공간을 쓸 수 없어 레시피를 남기지 못했습니다.", "error");
    return false;
  }
}

function rebuildField() {
  state.params = normalizeParams(state.params);
  state.field = createField(state.params.scale, state.params.seed);
  state.simCanvas.width = state.field.size;
  state.simCanvas.height = state.field.size;
  state.simCtx = state.simCanvas.getContext("2d");
  state.imageData = state.simCtx.createImageData(state.field.size, state.field.size);
  renderTexture();
  renderPreview();
}

function renderTexture() {
  if (!state.field || !state.imageData) return;
  const pal = getPalette(state.params.palette);
  const lo = hexToRgb(pal.light);
  const hi = hexToRgb(pal.dark);
  const b = state.field.b;
  const data = state.imageData.data;
  for (let i = 0, j = 0; i < b.length; i++, j += 4) {
    const t = smoothstep((b[i] - 0.02) / 0.38);
    data[j] = lo[0] + (hi[0] - lo[0]) * t;
    data[j + 1] = lo[1] + (hi[1] - lo[1]) * t;
    data[j + 2] = lo[2] + (hi[2] - lo[2]) * t;
    data[j + 3] = 255;
  }
  state.simCtx.putImageData(state.imageData, 0, 0);
  const ctx = dom.canvas.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.clearRect(0, 0, dom.canvas.width, dom.canvas.height);
  ctx.drawImage(state.simCanvas, 0, 0, dom.canvas.width, dom.canvas.height);
}

function renderPreview() {
  if (!state.field) return;
  const ctx = dom.preview.getContext("2d");
  const width = dom.preview.width;
  const height = dom.preview.height;
  const pal = getPalette(state.params.palette);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = pal.light;
  ctx.fillRect(0, 0, width, height);
  const tile = Math.round((width / 2) * state.zoom);
  const total = tile * 2;
  const offset = Math.round((width - total) / 2);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 2; col++) {
      ctx.drawImage(
        state.simCanvas,
        0,
        0,
        state.field.size,
        state.field.size,
        offset + col * tile,
        offset + row * tile,
        tile,
        tile,
      );
    }
  }
  ctx.save();
  ctx.strokeStyle = "rgba(201, 138, 43, 0.85)";
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 7]);
  ctx.beginPath();
  ctx.moveTo(width / 2, 0);
  ctx.lineTo(width / 2, height);
  ctx.moveTo(0, height / 2);
  ctx.lineTo(width, height / 2);
  ctx.stroke();
  ctx.restore();
}

function syncControls() {
  const shown = displayParams(state.params);
  dom.feed.value = String(state.params.feed);
  dom.kill.value = String(state.params.kill);
  dom.scale.value = String(state.params.scale);
  dom.palette.value = state.params.palette;
  dom.feedOut.textContent = shown.feed;
  dom.killOut.textContent = state.params.kill.toFixed(4);
  dom.scaleOut.textContent = shown.scale;
  const match = PRESETS.find(
    (preset) =>
      Math.abs(preset.feed - state.params.feed) < 1e-9 &&
      Math.abs(preset.kill - state.params.kill) < 1e-9,
  );
  for (const button of dom.presets.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(Boolean(match) && button.dataset.preset === match.id));
  }
}

function populatePalettes() {
  for (const pal of PALETTES) {
    const option = document.createElement("option");
    option.value = pal.id;
    option.textContent = pal.name;
    dom.palette.append(option);
  }
}

function populatePresets() {
  for (const preset of PRESETS) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.preset = preset.id;
    button.textContent = preset.name;
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => applyPreset(preset));
    dom.presets.append(button);
  }
}

function applyPreset(preset) {
  state.params = normalizeParams({
    ...state.params,
    feed: preset.feed,
    kill: preset.kill,
    seed: newSeed(),
  });
  rebuildField();
  syncControls();
  setStatus(`${preset.name} 프리셋 적용됨`);
}

function reseed() {
  state.params = normalizeParams({ ...state.params, seed: newSeed() });
  rebuildField();
  syncControls();
  setStatus(`새 씨앗으로 다시 시작 · #${state.params.seed}`);
}

function randomize() {
  state.params = randomParams();
  rebuildField();
  syncControls();
  setStatus("무작위 조합을 적용했습니다");
}

function exportPNG(size) {
  renderTexture();
  const out = document.createElement("canvas");
  out.width = size;
  out.height = size;
  const ctx = out.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(state.simCanvas, 0, 0, size, size);
  try {
    const url = out.toDataURL("image/png");
    const link = document.createElement("a");
    link.href = url;
    link.download = `texture-${state.params.palette}-${size}.png`;
    document.body.append(link);
    link.click();
    link.remove();
    dom.exportNote.textContent = `${size}×${size} PNG를 저장했습니다.`;
    setStatus(`${size}px PNG 내보내기 완료`);
  } catch {
    dom.exportNote.textContent = "PNG를 만들지 못했습니다. 잠시 후 다시 시도해 주세요.";
  }
}

function renderRecipes() {
  dom.recipeList.replaceChildren();
  dom.recipeEmpty.hidden = state.recipes.length > 0;
  for (const recipe of state.recipes) {
    const item = document.createElement("li");
    item.className = "recipe-item";
    const meta = document.createElement("span");
    meta.className = "recipe-meta";
    const name = document.createElement("span");
    name.className = "recipe-name";
    name.textContent = recipe.name;
    const detail = document.createElement("span");
    detail.className = "recipe-detail";
    detail.textContent = `먹이 ${recipe.params.feed.toFixed(4)} · 죽음 ${recipe.params.kill.toFixed(4)} · ${recipe.params.scale}px · ${getPalette(recipe.params.palette).name}`;
    meta.append(name, detail);
    const actions = document.createElement("span");
    actions.className = "recipe-actions";
    const load = document.createElement("button");
    load.type = "button";
    load.textContent = "불러오기";
    load.addEventListener("click", () => applyRecipe(recipe));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "danger";
    remove.textContent = "삭제";
    remove.addEventListener("click", () => deleteRecipe(recipe.id));
    actions.append(load, remove);
    item.append(meta, actions);
    dom.recipeList.append(item);
  }
}

function applyRecipe(recipe) {
  state.params = normalizeParams(recipe.params);
  rebuildField();
  syncControls();
  setRecipeMessage(`‘${recipe.name}’ 레시피를 불러왔습니다.`, "ok");
  setStatus(`레시피 적용 · ${recipe.name}`);
}

function deleteRecipe(id) {
  state.recipes = state.recipes.filter((recipe) => recipe.id !== id);
  persistRecipes();
  renderRecipes();
  setRecipeMessage("레시피를 삭제했습니다.", "");
}

function saveRecipe(event) {
  event.preventDefault();
  const check = validateRecipeName(dom.recipeName.value);
  if (!check.ok) {
    setRecipeMessage(check.message, "error");
    dom.recipeName.focus();
    return;
  }
  const recipe = makeRecipe(
    "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    check.name,
    state.params,
  );
  state.recipes = [recipe, ...state.recipes].slice(0, 40);
  if (!persistRecipes()) return;
  dom.recipeName.value = "";
  renderRecipes();
  setRecipeMessage(`‘${recipe.name}’ 레시피를 저장했습니다.`, "ok");
  setStatus("레시피 저장됨");
}

function wireEvents() {
  dom.toggle.addEventListener("click", () => {
    state.running = !state.running;
    dom.toggle.textContent = state.running ? "일시정지" : "다시 재생";
    setStatus(state.running ? "시뮬레이션 다시 시작" : "일시정지됨");
  });
  dom.reseed.addEventListener("click", reseed);
  dom.random.addEventListener("click", randomize);
  dom.feed.addEventListener("input", (event) => {
    state.params = normalizeParams({ ...state.params, feed: Number(event.target.value) });
    dom.feedOut.textContent = state.params.feed.toFixed(4);
    syncControls();
  });
  dom.kill.addEventListener("input", (event) => {
    state.params = normalizeParams({ ...state.params, kill: Number(event.target.value) });
    dom.killOut.textContent = state.params.kill.toFixed(4);
    syncControls();
  });
  dom.scale.addEventListener("input", (event) => {
    dom.scaleOut.textContent = `${event.target.value}px`;
  });
  dom.scale.addEventListener("change", (event) => {
    state.params = normalizeParams({ ...state.params, scale: Number(event.target.value) });
    rebuildField();
    syncControls();
    setStatus(`격자 ${state.params.scale}px로 다시 계산`);
  });
  dom.palette.addEventListener("change", (event) => {
    state.params = normalizeParams({ ...state.params, palette: event.target.value });
    renderTexture();
    renderPreview();
    setStatus(`팔레트 · ${getPalette(state.params.palette).name}`);
  });
  dom.zoom.addEventListener("input", (event) => {
    state.zoom = clamp(Number(event.target.value), 1, 3);
    dom.zoomOut.textContent = `${state.zoom.toFixed(1)}×`;
    renderPreview();
  });
  dom.export512.addEventListener("click", () => exportPNG(512));
  dom.export1024.addEventListener("click", () => exportPNG(1024));
  dom.recipeForm.addEventListener("submit", saveRecipe);
}

function loop() {
  if (state.running) {
    const started = performance.now();
    let steps = 0;
    while (steps < 32) {
      advance(state.field, state.params, 4);
      steps += 4;
      if (performance.now() - started > 9) break;
    }
    renderTexture();
    state.frame += 1;
    if (state.frame % 3 === 0) renderPreview();
  }
  requestAnimationFrame(loop);
}

function init() {
  populatePalettes();
  populatePresets();
  state.recipes = loadRecipes();
  wireEvents();
  rebuildField();
  syncControls();
  renderRecipes();
  dom.zoomOut.textContent = `${state.zoom.toFixed(1)}×`;
  setStatus("시뮬레이션 준비됨");
  requestAnimationFrame(loop);
}

init();
