import {
  computeFrameRects,
  findTrimBounds,
  planAlignment,
  sampleCornerColor,
  hexToRgb,
  rgbToHex,
  removeBackground,
  buildPalette,
  mapToPalette,
  composeFrame,
  buildFrameMetadata,
  validateSlice,
  parsePositiveInt,
  parseNumber,
  anchorToPivot,
} from "./logic.js";

const $ = (id) => document.getElementById(id);
const els = {
  fileInput: $("fileInput"),
  chooseFileBtn: $("chooseFileBtn"),
  demoBtn: $("demoBtn"),
  dropzone: $("dropzone"),
  sourceInfo: $("sourceInfo"),
  rowsInput: $("rowsInput"),
  colsInput: $("colsInput"),
  sliceBtn: $("sliceBtn"),
  sliceInfo: $("sliceInfo"),
  trimToggle: $("trimToggle"),
  alphaThreshold: $("alphaThreshold"),
  alphaOut: $("alphaOut"),
  anchorSelect: $("anchorSelect"),
  fpsInput: $("fpsInput"),
  fpsRange: $("fpsRange"),
  onionToggle: $("onionToggle"),
  onionOpacity: $("onionOpacity"),
  onionOut: $("onionOut"),
  frameSlider: $("frameSlider"),
  frameOut: $("frameOut"),
  prevFrameBtn: $("prevFrameBtn"),
  playBtn: $("playBtn"),
  nextFrameBtn: $("nextFrameBtn"),
  bgToggle: $("bgToggle"),
  bgColor: $("bgColor"),
  bgTolerance: $("bgTolerance"),
  bgTolOut: $("bgTolOut"),
  sampleCornerBtn: $("sampleCornerBtn"),
  paletteToggle: $("paletteToggle"),
  paletteMax: $("paletteMax"),
  paletteTolerance: $("paletteTolerance"),
  paletteSwatches: $("paletteSwatches"),
  gridToggle: $("gridToggle"),
  exportPngBtn: $("exportPngBtn"),
  exportJsonBtn: $("exportJsonBtn"),
  resetBtn: $("resetBtn"),
  previewCanvas: $("previewCanvas"),
  emptyPreview: $("emptyPreview"),
  previewMeta: $("previewMeta"),
  playState: $("playState"),
  frameReadout: $("frameReadout"),
  thumbStrip: $("thumbStrip"),
  statusLine: $("statusLine"),
  autosaveBadge: $("autosaveBadge"),
};

const KEY = "sprite-sheet-surgeon.v1";
const DEFAULTS = {
  rows: 4, cols: 4, selected: 0, fps: 10, onion: false, onionOpacity: 0.35,
  trim: true, alpha: 8, anchor: "bottom-center", bgOn: false, bgColor: "#0f1115",
  bgTol: 24, paletteOn: false, paletteMax: 16, paletteTol: 48, grid: true,
};
const state = {
  ...DEFAULTS,
  source: null,
  processed: null,
  frames: [],
  palette: [],
  outW: 0,
  outH: 0,
  playing: false,
};

let saveTimer = null;
let playTimer = null;
let booting = true;
const scratch = document.createElement("canvas");

function setStatus(message, kind = "") {
  els.statusLine.textContent = message || "";
  els.statusLine.className = "status-line" + (kind ? " " + kind : "");
}

function setBadge(message, saved = false) {
  els.autosaveBadge.textContent = message;
  els.autosaveBadge.classList.toggle("saved", Boolean(saved));
}

function setSliceInfo(message, kind = "") {
  els.sliceInfo.textContent = message;
  els.sliceInfo.className = "hint" + (kind === "error" ? " status-line error" : "");
}

function syncOutputs() {
  els.alphaOut.textContent = String(state.alpha);
  els.onionOut.textContent = `${Math.round(state.onionOpacity * 100)}%`;
  els.bgTolOut.textContent = String(state.bgTol);
  els.fpsInput.value = String(state.fps);
  els.fpsRange.value = String(state.fps);
  els.onionToggle.checked = state.onion;
  els.trimToggle.checked = state.trim;
  els.bgToggle.checked = state.bgOn;
  els.paletteToggle.checked = state.paletteOn;
  els.gridToggle.checked = state.grid;
  els.anchorSelect.value = state.anchor;
  els.bgColor.value = state.bgColor;
  els.bgTolerance.value = String(state.bgTol);
  els.paletteMax.value = String(state.paletteMax);
  els.paletteTolerance.value = String(state.paletteTol);
  els.alphaThreshold.value = String(state.alpha);
  els.onionOpacity.value = String(Math.round(state.onionOpacity * 100));
}

function stopPlayback() {
  state.playing = false;
  if (playTimer !== null) {
    clearInterval(playTimer);
    playTimer = null;
  }
  els.playBtn.textContent = "재생";
  els.playState.textContent = "정지";
  els.playState.classList.remove("live");
}

function startPlayback() {
  if (state.frames.length === 0) {
    setStatus("먼저 시트를 불러오고 잘라 주세요.", "error");
    return;
  }
  stopPlayback();
  state.playing = true;
  els.playBtn.textContent = "일시정지";
  els.playState.textContent = "재생 중";
  els.playState.classList.add("live");
  const delay = Math.max(30, Math.round(1000 / state.fps));
  playTimer = setInterval(() => {
    if (!state.frames.length) return;
    state.selected = (state.selected + 1) % state.frames.length;
    renderPreview();
    updateFrameUI();
  }, delay);
}

function togglePlayback() {
  if (state.playing) {
    stopPlayback();
    setStatus("재생을 멈췄습니다.");
  } else {
    startPlayback();
  }
}

function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("이미지를 읽을 수 없습니다."));
    img.src = dataUrl;
  });
}

function extractPixels(img) {
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

function makeDemoSheet() {
  const cols = 4;
  const rows = 2;
  const cell = 32;
  const canvas = document.createElement("canvas");
  canvas.width = cols * cell;
  canvas.height = rows * cell;
  const ctx = canvas.getContext("2d");
  const bounce = [0, 1, 3, 4, 3, 1, 0, -1];
  const squash = [0, 0, 1, 2, 1, 0, 0, 0];
  for (let i = 0; i < cols * rows; i++) {
    const ox = (i % cols) * cell;
    const oy = Math.floor(i / cols) * cell;
    const b = bounce[i];
    const sq = squash[i];
    const bodyW = 16 - sq;
    const bodyH = 10 + sq;
    const bx = ox + 16 - Math.floor(bodyW / 2);
    const by = oy + 24 - b - bodyH;
    ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
    ctx.fillRect(ox + 9, oy + 25, 14, 3);
    ctx.fillStyle = "#16321f";
    ctx.fillRect(bx - 1, by - 1, bodyW + 2, bodyH + 2);
    ctx.fillRect(bx + 3, by + bodyH + 1, 4, 2);
    ctx.fillRect(bx + bodyW - 7, by + bodyH + 1, 4, 2);
    ctx.fillStyle = "#6fe3a1";
    ctx.fillRect(bx, by, bodyW, bodyH);
    ctx.fillStyle = "#b8f24a";
    ctx.fillRect(bx + 2, by + 2, Math.max(3, bodyW - 6), 2);
    ctx.fillStyle = "#eafff2";
    ctx.fillRect(bx + 3, by + 4, 3, 3);
    ctx.fillRect(bx + bodyW - 6, by + 4, 3, 3);
    ctx.fillStyle = "#0b1a10";
    ctx.fillRect(bx + 4, by + 5, 1, 1);
    ctx.fillRect(bx + bodyW - 5, by + 5, 1, 1);
    ctx.fillStyle = "#58d3ff";
    ctx.fillRect(bx + Math.floor(bodyW / 2) - 1, by - 3, 2, 3);
    ctx.fillStyle = "#ffd45e";
    ctx.fillRect(bx + Math.floor(bodyW / 2) - 2, by - 5, 4, 2);
  }
  return { dataUrl: canvas.toDataURL("image/png"), name: "example-slime.png" };
}

async function setSourceFromDataUrl(dataUrl, name) {
  const img = await loadImage(dataUrl);
  const width = img.naturalWidth;
  const height = img.naturalHeight;
  if (width < 4 || height < 4) throw new Error("이미지가 너무 작습니다. 4px 이상이어야 합니다.");
  if (width > 4096 || height > 4096) throw new Error("이미지는 한 변 4096px 이하만 지원합니다.");
  const imageData = extractPixels(img);
  state.source = { name, dataUrl, width, height, pixels: new Uint8ClampedArray(imageData.data) };
  const errors = validateSlice(width, height, state.rows, state.cols);
  if (errors.length) {
    state.rows = Math.min(state.rows, Math.max(1, Math.floor(height / 2)));
    state.cols = Math.min(state.cols, Math.max(1, Math.floor(width / 2)));
    els.rowsInput.value = String(state.rows);
    els.colsInput.value = String(state.cols);
  }
  els.sourceInfo.textContent = `${name} · ${width}×${height}px`;
  rebuild();
  scheduleSave();
}

async function handleFile(file) {
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    setStatus("이미지 파일만 불러올 수 있습니다.", "error");
    return;
  }
  if (file.size > 12 * 1024 * 1024) {
    setStatus("12MB 이하 이미지만 불러올 수 있습니다.", "error");
    return;
  }
  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("파일을 읽지 못했습니다."));
      reader.readAsDataURL(file);
    });
    await setSourceFromDataUrl(dataUrl, file.name || "sprite-sheet.png");
    setStatus(`${file.name || "시트"}를 불러왔습니다.`, "ok");
  } catch (error) {
    setStatus(error.message || "파일을 불러오지 못했습니다.", "error");
  }
}

function boundsInFrame(pixels, sourceWidth, rect) {
  const slice = new Uint8ClampedArray(rect.w * rect.h * 4);
  for (let y = 0; y < rect.h; y++) {
    const from = ((rect.y + y) * sourceWidth + rect.x) * 4;
    slice.set(pixels.subarray(from, from + rect.w * 4), y * rect.w * 4);
  }
  return findTrimBounds(slice, rect.w, rect.h, state.alpha);
}

function rebuild() {
  stopPlayback();
  if (!state.source) {
    state.processed = null;
    state.frames = [];
    state.palette = [];
    state.outW = 0;
    state.outH = 0;
    renderAll();
    return;
  }
  const { width, height, pixels } = state.source;
  let processed = new Uint8ClampedArray(pixels);
  if (state.bgOn) {
    processed = removeBackground(processed, width, height, hexToRgb(state.bgColor), state.bgTol);
  }
  state.palette = buildPalette(processed, state.paletteMax, 16);
  if (state.paletteOn && state.palette.length) {
    processed = mapToPalette(processed, state.palette, state.paletteTol);
  }
  state.processed = processed;
  const rects = computeFrameRects(width, height, state.rows, state.cols);
  const boundsList = rects.map((rect) =>
    state.trim ? boundsInFrame(processed, width, rect) : { x: 0, y: 0, w: rect.w, h: rect.h }
  );
  const plan = planAlignment(boundsList, state.anchor);
  state.outW = plan.cellW;
  state.outH = plan.cellH;
  state.frames = rects.map((rect, i) => {
    const bounds = boundsList[i];
    const offset = plan.offsets[i];
    return {
      rect,
      bounds,
      offset,
      composed: composeFrame(processed, width, rect, bounds, offset, plan.cellW, plan.cellH),
    };
  });
  if (state.selected >= state.frames.length) state.selected = Math.max(0, state.frames.length - 1);
  renderAll();
  scheduleSave();
}

function renderPreview() {
  const canvas = els.previewCanvas;
  const ctx = canvas.getContext("2d");
  const frame = state.frames[state.selected];
  if (!frame) {
    canvas.width = 320;
    canvas.height = 320;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    els.emptyPreview.hidden = false;
    return;
  }
  els.emptyPreview.hidden = true;
  const base = Math.max(state.outW, state.outH);
  const scale = Math.min(16, Math.max(1, Math.floor(360 / Math.max(1, base))));
  canvas.width = state.outW * scale;
  canvas.height = state.outH * scale;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  scratch.width = state.outW;
  scratch.height = state.outH;
  const sctx = scratch.getContext("2d");
  const paint = (pixels, alpha) => {
    sctx.clearRect(0, 0, state.outW, state.outH);
    sctx.putImageData(new ImageData(new Uint8ClampedArray(pixels), state.outW, state.outH), 0, 0);
    ctx.globalAlpha = alpha;
    ctx.drawImage(scratch, 0, 0, state.outW, state.outH, 0, 0, canvas.width, canvas.height);
  };
  if (state.onion && state.frames.length > 1) {
    const prev = state.frames[(state.selected - 1 + state.frames.length) % state.frames.length];
    paint(prev.composed, state.onionOpacity);
  }
  paint(frame.composed, 1);
  ctx.globalAlpha = 1;
  if (state.grid) {
    ctx.strokeStyle = "rgba(184, 242, 74, 0.45)";
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, canvas.width - 1, canvas.height - 1);
    const pivot = anchorToPivot(state.anchor);
    const px = Math.round(pivot.x * canvas.width);
    const py = Math.round(pivot.y * canvas.height);
    ctx.strokeStyle = "rgba(88, 211, 255, 0.95)";
    ctx.beginPath();
    ctx.moveTo(px, Math.max(0, py - 8));
    ctx.lineTo(px, Math.min(canvas.height, py + 8));
    ctx.moveTo(Math.max(0, px - 8), py);
    ctx.lineTo(Math.min(canvas.width, px + 8), py);
    ctx.stroke();
    ctx.fillStyle = "#58d3ff";
    ctx.fillRect(px - 1, py - 1, 2, 2);
  }
}

function updateFrameUI() {
  const count = state.frames.length;
  els.frameSlider.max = String(Math.max(0, count - 1));
  els.frameSlider.value = String(count ? state.selected : 0);
  els.frameSlider.disabled = count < 2;
  els.frameOut.textContent = count ? `${state.selected + 1} / ${count}` : "0 / 0";
  els.frameReadout.textContent = count
    ? `프레임 ${state.selected + 1} · ${state.outW}×${state.outH}px 칸`
    : "선택한 프레임이 없습니다.";
  els.playState.textContent = state.playing ? "재생 중" : "정지";
  els.playState.classList.toggle("live", state.playing);
  els.playBtn.textContent = state.playing ? "일시정지" : "재생";
  els.previewMeta.textContent = count
    ? `프레임 ${count}개 · 칸 ${state.outW}×${state.outH}px`
    : "프레임 0개";
  updateActiveThumb();
}

function updateActiveThumb() {
  els.thumbStrip.querySelectorAll(".thumb").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.frame) === state.selected);
  });
}

function drawThumb(canvas, frame) {
  const ctx = canvas.getContext("2d");
  const scale = Math.min(canvas.width / state.outW, canvas.height / state.outH);
  const dw = Math.max(1, Math.round(state.outW * scale));
  const dh = Math.max(1, Math.round(state.outH * scale));
  scratch.width = state.outW;
  scratch.height = state.outH;
  const sctx = scratch.getContext("2d");
  sctx.putImageData(new ImageData(new Uint8ClampedArray(frame.composed), state.outW, state.outH), 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(scratch, 0, 0, state.outW, state.outH, Math.floor((canvas.width - dw) / 2), Math.floor((canvas.height - dh) / 2), dw, dh);
}

function renderThumbs() {
  els.thumbStrip.innerHTML = "";
  if (!state.frames.length) {
    const p = document.createElement("p");
    p.className = "hint";
    p.textContent = "시트를 자르면 프레임 썸네일이 여기에 표시됩니다.";
    els.thumbStrip.append(p);
    return;
  }
  state.frames.forEach((frame, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "thumb" + (i === state.selected ? " active" : "");
    btn.dataset.frame = String(i);
    btn.setAttribute("aria-label", `프레임 ${i + 1} 선택`);
    btn.title = `프레임 ${i + 1}`;
    const canvas = document.createElement("canvas");
    canvas.width = 52;
    canvas.height = 52;
    drawThumb(canvas, frame);
    btn.append(canvas);
    btn.addEventListener("click", () => {
      stopPlayback();
      state.selected = i;
      renderPreview();
      updateFrameUI();
      scheduleSave();
    });
    els.thumbStrip.append(btn);
  });
}

function renderSwatches() {
  els.paletteSwatches.innerHTML = "";
  if (!state.palette.length) {
    const span = document.createElement("span");
    span.className = "swatch-empty";
    span.textContent = "시트를 불러오면 팔레트를 추출합니다.";
    els.paletteSwatches.append(span);
    return;
  }
  state.palette.forEach((color) => {
    const hex = rgbToHex(color);
    const swatch = document.createElement("span");
    swatch.className = "swatch";
    swatch.style.background = hex;
    swatch.title = `${hex} · ${color.count}px`;
    els.paletteSwatches.append(swatch);
  });
}

function renderAll() {
  renderPreview();
  updateFrameUI();
  renderThumbs();
  renderSwatches();
  els.emptyPreview.hidden = state.frames.length > 0;
}

function scheduleSave() {
  if (booting) return;
  setBadge("저장 중…");
  if (saveTimer !== null) clearTimeout(saveTimer);
  saveTimer = setTimeout(saveProject, 350);
}

function saveProject() {
  try {
    const payload = {
      version: 1,
      source: state.source
        ? { name: state.source.name, dataUrl: state.source.dataUrl, width: state.source.width, height: state.source.height }
        : null,
      settings: {
        rows: state.rows, cols: state.cols, selected: state.selected, fps: state.fps,
        onion: state.onion, onionOpacity: state.onionOpacity, trim: state.trim,
        alpha: state.alpha, anchor: state.anchor, bgOn: state.bgOn, bgColor: state.bgColor,
        bgTol: state.bgTol, paletteOn: state.paletteOn, paletteMax: state.paletteMax,
        paletteTol: state.paletteTol, grid: state.grid,
      },
    };
    localStorage.setItem(KEY, JSON.stringify(payload));
    setBadge("자동 저장됨", true);
  } catch {
    setBadge("자동 저장 불가");
  }
}

function applyStoredSettings(settings) {
  if (!settings) return;
  state.rows = parsePositiveInt(settings.rows, DEFAULTS.rows, 1, 64);
  state.cols = parsePositiveInt(settings.cols, DEFAULTS.cols, 1, 64);
  state.fps = parsePositiveInt(settings.fps, DEFAULTS.fps, 1, 60);
  state.alpha = parsePositiveInt(settings.alpha, DEFAULTS.alpha, 0, 128);
  state.bgTol = parsePositiveInt(settings.bgTol, DEFAULTS.bgTol, 0, 120);
  state.paletteMax = parsePositiveInt(settings.paletteMax, DEFAULTS.paletteMax, 2, 64);
  state.paletteTol = parsePositiveInt(settings.paletteTol, DEFAULTS.paletteTol, 0, 255);
  state.onionOpacity = parseNumber(settings.onionOpacity, DEFAULTS.onionOpacity, 0.05, 0.8);
  state.trim = settings.trim !== false;
  state.onion = Boolean(settings.onion);
  state.bgOn = Boolean(settings.bgOn);
  state.paletteOn = Boolean(settings.paletteOn);
  state.grid = settings.grid !== false;
  state.bgColor = /^#[0-9a-f]{6}$/i.test(settings.bgColor || "") ? settings.bgColor : DEFAULTS.bgColor;
  state.anchor = typeof settings.anchor === "string" ? settings.anchor : DEFAULTS.anchor;
  state.selected = Math.max(0, parsePositiveInt(settings.selected, 0, 0, 4096));
  els.rowsInput.value = String(state.rows);
  els.colsInput.value = String(state.cols);
  syncOutputs();
}

async function restoreProject() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return;
  }
  if (!raw) return;
  try {
    const saved = JSON.parse(raw);
    applyStoredSettings(saved.settings);
    if (saved.source && saved.source.dataUrl) {
      const img = await loadImage(saved.source.dataUrl);
      const imageData = extractPixels(img);
      state.source = {
        name: saved.source.name || "saved-sheet.png",
        dataUrl: saved.source.dataUrl,
        width: img.naturalWidth,
        height: img.naturalHeight,
        pixels: new Uint8ClampedArray(imageData.data),
      };
      els.sourceInfo.textContent = `${state.source.name} · ${state.source.width}×${state.source.height}px`;
      rebuild();
      setStatus("이전 작업을 복원했습니다.", "ok");
      setSliceInfo("저장된 설정으로 프레임을 다시 만들었습니다.");
    } else {
      renderAll();
    }
  } catch {
    setStatus("저장된 작업을 복원하지 못했습니다.", "error");
  }
}

function baseName(suffix) {
  const raw = state.source && state.source.name ? state.source.name : "sprite-sheet";
  return raw.replace(/\.[^.]+$/, "") + suffix;
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function exportPng() {
  if (!state.frames.length) {
    setStatus("내보낼 프레임이 없습니다. 먼저 시트를 잘라 주세요.", "error");
    return;
  }
  const canvas = document.createElement("canvas");
  canvas.width = state.outW * state.cols;
  canvas.height = state.outH * state.rows;
  const ctx = canvas.getContext("2d");
  state.frames.forEach((frame, i) => {
    const col = i % state.cols;
    const row = Math.floor(i / state.cols);
    ctx.putImageData(new ImageData(new Uint8ClampedArray(frame.composed), state.outW, state.outH), col * state.outW, row * state.outH);
  });
  canvas.toBlob((blob) => {
    if (!blob) {
      setStatus("PNG를 만들지 못했습니다.", "error");
      return;
    }
    downloadBlob(blob, baseName("-clean.png"));
    setStatus(`PNG 시트를 내보냈습니다. (${canvas.width}×${canvas.height}px)`, "ok");
  }, "image/png");
}

function exportJson() {
  if (!state.frames.length) {
    setStatus("내보낼 프레임이 없습니다. 먼저 시트를 잘라 주세요.", "error");
    return;
  }
  const pivot = anchorToPivot(state.anchor);
  const frames = state.frames.map((frame, i) => {
    const col = i % state.cols;
    const row = Math.floor(i / state.cols);
    const b = frame.bounds;
    return {
      x: col * state.outW,
      y: row * state.outH,
      w: state.outW,
      h: state.outH,
      source: b
        ? { x: frame.rect.x + b.x, y: frame.rect.y + b.y, w: b.w, h: b.h }
        : { x: frame.rect.x, y: frame.rect.y, w: frame.rect.w, h: frame.rect.h },
      pivot,
    };
  });
  const data = buildFrameMetadata({
    imageName: baseName("-clean.png"),
    sheetWidth: state.outW * state.cols,
    sheetHeight: state.outH * state.rows,
    rows: state.rows,
    cols: state.cols,
    cellWidth: state.outW,
    cellHeight: state.outH,
    fps: state.fps,
    anchor: state.anchor,
    generatedAt: new Date().toISOString(),
    frames,
  });
  downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }), baseName(".json"));
  setStatus("JSON 메타데이터를 내보냈습니다.", "ok");
}

function stepFrame(delta) {
  if (!state.frames.length) {
    setStatus("프레임이 없습니다. 먼저 시트를 잘라 주세요.", "error");
    return;
  }
  stopPlayback();
  state.selected = (state.selected + delta + state.frames.length) % state.frames.length;
  renderPreview();
  updateFrameUI();
  scheduleSave();
}

function resetAll() {
  stopPlayback();
  try {
    localStorage.removeItem(KEY);
  } catch {
    return;
  }
  state.source = null;
  state.processed = null;
  state.frames = [];
  state.palette = [];
  state.outW = 0;
  state.outH = 0;
  Object.assign(state, {
    rows: DEFAULTS.rows, cols: DEFAULTS.cols, selected: 0, fps: DEFAULTS.fps,
    onion: DEFAULTS.onion, onionOpacity: DEFAULTS.onionOpacity, trim: DEFAULTS.trim,
    alpha: DEFAULTS.alpha, anchor: DEFAULTS.anchor, bgOn: DEFAULTS.bgOn,
    bgColor: DEFAULTS.bgColor, bgTol: DEFAULTS.bgTol, paletteOn: DEFAULTS.paletteOn,
    paletteMax: DEFAULTS.paletteMax, paletteTol: DEFAULTS.paletteTol, grid: DEFAULTS.grid,
  });
  els.rowsInput.value = String(DEFAULTS.rows);
  els.colsInput.value = String(DEFAULTS.cols);
  els.fileInput.value = "";
  els.sourceInfo.textContent = "아직 시트가 없습니다. 예제로 먼저 둘러보세요.";
  setBadge("자동 저장 대기");
  setStatus("작업을 모두 지웠습니다.");
  setSliceInfo("행과 열을 정한 뒤 자르기를 누르세요.");
  syncOutputs();
  renderAll();
}

function wireEvents() {
  window.addEventListener("dragover", (event) => event.preventDefault());
  window.addEventListener("drop", (event) => event.preventDefault());

  els.chooseFileBtn.addEventListener("click", () => els.fileInput.click());

  els.fileInput.addEventListener("change", () => {
    const file = els.fileInput.files && els.fileInput.files[0];
    if (file) {
      handleFile(file).finally(() => {
        els.fileInput.value = "";
      });
    }
  });

  els.demoBtn.addEventListener("click", async () => {
    try {
      state.rows = 2;
      state.cols = 4;
      els.rowsInput.value = "2";
      els.colsInput.value = "4";
      const demo = makeDemoSheet();
      await setSourceFromDataUrl(demo.dataUrl, demo.name);
      setStatus("예제 시트를 불러왔습니다. 바로 재생해 보세요.", "ok");
      setSliceInfo(`${state.frames.length}개 프레임으로 잘랐습니다.`);
    } catch (error) {
      setStatus(error.message || "예제를 만들지 못했습니다.", "error");
    }
  });

  ["dragenter", "dragover"].forEach((type) => {
    els.dropzone.addEventListener(type, (event) => {
      event.preventDefault();
      els.dropzone.classList.add("drag");
    });
  });
  ["dragleave", "drop"].forEach((type) => {
    els.dropzone.addEventListener(type, (event) => {
      event.preventDefault();
      els.dropzone.classList.remove("drag");
    });
  });
  els.dropzone.addEventListener("drop", (event) => {
    const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    if (file) {
      handleFile(file);
    } else {
      setStatus("끌어다 놓은 파일이 없습니다.", "error");
    }
  });

  els.sliceBtn.addEventListener("click", () => {
    if (!state.source) {
      setSliceInfo("먼저 시트를 불러와 주세요.", "error");
      setStatus("먼저 시트를 불러와 주세요.", "error");
      return;
    }
    const rows = parsePositiveInt(els.rowsInput.value, state.rows, 1, 64);
    const cols = parsePositiveInt(els.colsInput.value, state.cols, 1, 64);
    els.rowsInput.value = String(rows);
    els.colsInput.value = String(cols);
    const errors = validateSlice(state.source.width, state.source.height, rows, cols);
    if (errors.length) {
      setSliceInfo(errors[0], "error");
      setStatus(errors[0], "error");
      return;
    }
    state.rows = rows;
    state.cols = cols;
    state.selected = 0;
    rebuild();
    setSliceInfo(`${rows}행 × ${cols}열, ${state.frames.length}개 프레임으로 잘랐습니다.`);
    setStatus(`${state.frames.length}개 프레임을 만들었습니다.`, "ok");
  });

  els.trimToggle.addEventListener("change", () => {
    state.trim = els.trimToggle.checked;
    rebuild();
    setStatus(state.trim ? "여백 자동 자르기를 켰습니다." : "원본 칸 크기를 그대로 씁니다.");
  });

  els.alphaThreshold.addEventListener("input", () => {
    state.alpha = parsePositiveInt(els.alphaThreshold.value, DEFAULTS.alpha, 0, 128);
    els.alphaOut.textContent = String(state.alpha);
  });
  els.alphaThreshold.addEventListener("change", () => {
    rebuild();
    setStatus(`투명도 기준 ${state.alpha}로 다시 계산했습니다.`);
  });

  els.anchorSelect.addEventListener("change", () => {
    state.anchor = els.anchorSelect.value;
    rebuild();
    setStatus(`기준점을 ${els.anchorSelect.options[els.anchorSelect.selectedIndex].text}로 바꿨습니다.`);
  });

  const setFps = (value, sourceInput) => {
    state.fps = parsePositiveInt(value, state.fps, 1, 60);
    els.fpsInput.value = String(state.fps);
    els.fpsRange.value = String(state.fps);
    if (sourceInput !== "range") els.fpsInput.value = String(state.fps);
    if (state.playing) startPlayback();
    scheduleSave();
  };
  els.fpsInput.addEventListener("input", () => setFps(els.fpsInput.value, "number"));
  els.fpsRange.addEventListener("input", () => setFps(els.fpsRange.value, "range"));

  els.onionToggle.addEventListener("change", () => {
    state.onion = els.onionToggle.checked;
    renderPreview();
    scheduleSave();
  });
  els.onionOpacity.addEventListener("input", () => {
    state.onionOpacity = parseNumber(els.onionOpacity.value, 35, 5, 80) / 100;
    els.onionOut.textContent = `${Math.round(state.onionOpacity * 100)}%`;
    renderPreview();
  });
  els.onionOpacity.addEventListener("change", scheduleSave);

  els.frameSlider.addEventListener("input", () => {
    if (!state.frames.length) return;
    stopPlayback();
    const max = state.frames.length - 1;
    const value = Math.max(0, Math.min(max, Number.parseInt(els.frameSlider.value, 10) || 0));
    state.selected = value;
    renderPreview();
    updateFrameUI();
    scheduleSave();
  });

  els.prevFrameBtn.addEventListener("click", () => stepFrame(-1));
  els.nextFrameBtn.addEventListener("click", () => stepFrame(1));
  els.playBtn.addEventListener("click", togglePlayback);

  els.bgToggle.addEventListener("change", () => {
    state.bgOn = els.bgToggle.checked;
    rebuild();
    setStatus(state.bgOn ? "배경색 지우기를 켰습니다." : "배경색 지우기를 껐습니다.");
  });
  els.bgColor.addEventListener("input", () => {
    state.bgColor = els.bgColor.value;
  });
  els.bgColor.addEventListener("change", () => {
    if (state.bgOn) rebuild();
    scheduleSave();
  });
  els.bgTolerance.addEventListener("input", () => {
    state.bgTol = parsePositiveInt(els.bgTolerance.value, DEFAULTS.bgTol, 0, 120);
    els.bgTolOut.textContent = String(state.bgTol);
  });
  els.bgTolerance.addEventListener("change", () => {
    if (state.bgOn) rebuild();
    scheduleSave();
  });

  els.sampleCornerBtn.addEventListener("click", () => {
    if (!state.source) {
      setStatus("먼저 시트를 불러와 주세요.", "error");
      return;
    }
    const color = sampleCornerColor(state.source.pixels, state.source.width, state.source.height);
    state.bgColor = rgbToHex(color);
    els.bgColor.value = state.bgColor;
    state.bgOn = true;
    els.bgToggle.checked = true;
    rebuild();
    setStatus(`모서리 색 ${state.bgColor}을 배경으로 지웠습니다.`, "ok");
  });

  els.paletteToggle.addEventListener("change", () => {
    state.paletteOn = els.paletteToggle.checked;
    rebuild();
    setStatus(state.paletteOn ? "팔레트 스냅을 켰습니다." : "팔레트 스냅을 껐습니다.");
  });
  els.paletteMax.addEventListener("change", () => {
    state.paletteMax = parsePositiveInt(els.paletteMax.value, DEFAULTS.paletteMax, 2, 64);
    els.paletteMax.value = String(state.paletteMax);
    rebuild();
  });
  els.paletteTolerance.addEventListener("change", () => {
    state.paletteTol = parsePositiveInt(els.paletteTolerance.value, DEFAULTS.paletteTol, 0, 255);
    els.paletteTolerance.value = String(state.paletteTol);
    rebuild();
  });

  els.gridToggle.addEventListener("change", () => {
    state.grid = els.gridToggle.checked;
    renderPreview();
    scheduleSave();
  });

  els.exportPngBtn.addEventListener("click", exportPng);
  els.exportJsonBtn.addEventListener("click", exportJson);
  els.resetBtn.addEventListener("click", resetAll);
}

function init() {
  syncOutputs();
  els.rowsInput.value = String(state.rows);
  els.colsInput.value = String(state.cols);
  renderAll();
  setSliceInfo("행과 열을 정한 뒤 자르기를 누르세요.");
  wireEvents();
  restoreProject().finally(() => {
    booting = false;
  });
}

init();
