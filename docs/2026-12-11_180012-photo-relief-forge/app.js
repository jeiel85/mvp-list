import {
  DEFAULTS,
  applyTone,
  buildBinaryStl,
  buildPlaqueMesh,
  computeGrid,
  coverCrop,
  grayFromRgba,
  normalizeSettings,
  validatePresetName,
  validateSettings,
  formatSettingsSummary,
} from "./logic.js";
import { drawPlaceholder, drawPreview, DEFAULT_CAMERA, clampCamera } from "./preview.js";
import { createDemoImage } from "./demo.js";
import {
  loadPresets,
  persistPresets,
  upsertPreset,
  removePreset,
} from "./storage.js";

const $ = (id) => document.getElementById(id);
const els = {
  canvas: $("previewCanvas"),
  previewEmpty: $("previewEmpty"),
  meshStats: $("meshStats"),
  settingsForm: $("settingsForm"),
  settingsError: $("settingsError"),
  photoInput: $("photoInput"),
  photoName: $("photoName"),
  demoBtn: $("demoBtn"),
  demoStart: $("demoStart"),
  resetView: $("resetView"),
  brightness: $("brightness"),
  brightnessOut: $("brightnessOut"),
  contrast: $("contrast"),
  contrastOut: $("contrastOut"),
  invert: $("invert"),
  reliefDepth: $("reliefDepth"),
  reliefDepthOut: $("reliefDepthOut"),
  baseThickness: $("baseThickness"),
  baseThicknessOut: $("baseThicknessOut"),
  borderStyle: $("borderStyle"),
  borderPct: $("borderPct"),
  borderPctOut: $("borderPctOut"),
  width: $("width"),
  height: $("height"),
  exportQuality: $("exportQuality"),
  exportBtn: $("exportBtn"),
  exportNote: $("exportNote"),
  presetName: $("presetName"),
  savePreset: $("savePreset"),
  presetList: $("presetList"),
  presetEmpty: $("presetEmpty"),
  resetSettings: $("resetSettings"),
  statusMessage: $("statusMessage"),
};

const state = {
  settings: normalizeSettings(DEFAULTS),
  source: null,
  mesh: null,
  camera: { ...DEFAULT_CAMERA },
  presets: loadPresets(),
  formValid: true,
  busy: false,
  dragging: false,
  lastX: 0,
  lastY: 0,
  sourceUrl: "",
  frame: 0,
  timer: 0,
};

const sampler = document.createElement("canvas");
const sampleCtx = sampler.getContext("2d", { willReadFrequently: true });

function showStatus(message, isError = false) {
  els.statusMessage.textContent = message;
  els.statusMessage.classList.toggle("is-error", Boolean(isError));
}

function showSettingsErrors(errors) {
  const messages = Object.values(errors);
  els.settingsError.textContent = messages.join(" ");
  els.settingsError.hidden = messages.length === 0;
  for (const field of ["width", "height", "reliefDepth", "baseThickness", "borderPct"]) {
    if (els[field]) els[field].setAttribute("aria-invalid", errors[field] ? "true" : "false");
  }
}

function readFormSettings() {
  const n = (el) => Number(el.value);
  return {
    width: n(els.width),
    height: n(els.height),
    baseThickness: n(els.baseThickness),
    reliefDepth: n(els.reliefDepth),
    borderPct: n(els.borderPct),
    borderStyle: els.borderStyle.value,
    brightness: n(els.brightness),
    contrast: n(els.contrast),
    invert: els.invert.checked,
    exportQuality: n(els.exportQuality),
  };
}

function updateOutputs(s) {
  const finite = (v, unit = "", digits = 0) =>
    Number.isFinite(Number(v)) ? `${Number(v).toFixed(digits)}${unit}` : "—";
  els.brightnessOut.textContent = Number.isFinite(Number(s.brightness))
    ? `${s.brightness > 0 ? "+" : ""}${s.brightness}`
    : "—";
  els.contrastOut.textContent = finite(s.contrast, "%");
  els.reliefDepthOut.textContent = finite(s.reliefDepth, " mm", 1);
  els.baseThicknessOut.textContent = finite(s.baseThickness, " mm", 1);
  els.borderPctOut.textContent = finite(s.borderPct, "%", 1).replace(".0%", "%");
}

function syncControls(settings) {
  els.brightness.value = settings.brightness;
  els.contrast.value = settings.contrast;
  els.invert.checked = settings.invert;
  els.reliefDepth.value = settings.reliefDepth;
  els.baseThickness.value = settings.baseThickness;
  els.borderStyle.value = settings.borderStyle;
  els.borderPct.value = settings.borderPct;
  els.width.value = settings.width;
  els.height.value = settings.height;
  els.exportQuality.value = settings.exportQuality;
  updateOutputs(settings);
}

function refreshExportState() {
  els.exportBtn.disabled = !state.source || !state.formValid || state.busy;
  if (!state.source) {
    els.exportNote.textContent = "사진을 불러오면 내보낼 수 있습니다.";
  } else if (!state.formValid) {
    els.exportNote.textContent = "설정 값을 먼저 고쳐 주세요.";
  } else {
    els.exportNote.textContent = `약 ${state.settings.exportQuality} 격자로 물샘 없는 바이너리 STL을 만듭니다.`;
  }
}

function sourceSize(source) {
  return {
    width: source.naturalWidth || source.width || 0,
    height: source.naturalHeight || source.height || 0,
  };
}

function buildMeshAt(maxCells) {
  const s = state.settings;
  const grid = computeGrid(s.width, s.height, maxCells);
  const w = grid.gw + 1;
  const h = grid.gh + 1;
  sampler.width = w;
  sampler.height = h;
  sampleCtx.clearRect(0, 0, w, h);
  sampleCtx.imageSmoothingEnabled = true;
  const size = sourceSize(state.source);
  const crop = coverCrop(size.width, size.height, s.width / s.height);
  sampleCtx.drawImage(
    state.source,
    crop.sx,
    crop.sy,
    Math.max(1, crop.sw),
    Math.max(1, crop.sh),
    0,
    0,
    w,
    h,
  );
  const image = sampleCtx.getImageData(0, 0, w, h).data;
  const values = applyTone(grayFromRgba(image), s);
  return buildPlaqueMesh({ ...s, gw: grid.gw, gh: grid.gh, values });
}

function drawNow() {
  if (state.source && state.mesh) {
    drawPreview(els.canvas, state.mesh, state.camera);
  } else {
    drawPlaceholder(els.canvas);
  }
}

function scheduleDraw() {
  if (state.frame) return;
  state.frame = requestAnimationFrame(() => {
    state.frame = 0;
    drawNow();
  });
}

function rebuildPreview() {
  if (!state.source) {
    state.mesh = null;
    els.meshStats.textContent = "사진을 기다리는 중";
    refreshExportState();
    scheduleDraw();
    return;
  }
  try {
    state.mesh = buildMeshAt(52);
    const mesh = state.mesh;
    els.meshStats.textContent =
      `${Math.round(mesh.width)}×${Math.round(mesh.height)}×${mesh.maxHeight.toFixed(1)}mm · ` +
      `${mesh.triangleCount.toLocaleString("ko-KR")} 삼각형`;
    showSettingsErrors({});
  } catch {
    state.mesh = null;
    els.meshStats.textContent = "미리보기를 만들지 못했습니다";
    showStatus("미리보기 생성 중 문제가 생겼습니다. 사진을 다시 불러와 주세요.", true);
  }
  refreshExportState();
  scheduleDraw();
}

function scheduleRebuild(delay = 70) {
  clearTimeout(state.timer);
  state.timer = setTimeout(rebuildPreview, delay);
}

function setSource(source, label, detail = "") {
  if (state.sourceUrl) {
    URL.revokeObjectURL(state.sourceUrl);
    state.sourceUrl = "";
  }
  state.source = source;
  state.mesh = null;
  els.previewEmpty.hidden = true;
  els.photoName.textContent = detail ? `${label} · ${detail}` : label;
  rebuildPreview();
  showStatus(`${label}을 준비했습니다.`);
}

function loadDemo() {
  try {
    const demo = createDemoImage();
    setSource(demo, "예시 사진", "노을 언덕");
  } catch {
    showStatus("예시 사진을 만들지 못했습니다.", true);
  }
}

function loadPhotoFile(file) {
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    showStatus("이미지 파일(JPG, PNG, WEBP)을 골라 주세요.", true);
    return;
  }
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.onload = () => {
    state.sourceUrl = url;
    setSource(image, "내 사진", file.name);
  };
  image.onerror = () => {
    URL.revokeObjectURL(url);
    showStatus("이미지를 열지 못했습니다. 다른 파일을 골라 주세요.", true);
  };
  image.src = url;
}

function handleSettingsInput() {
  const raw = readFormSettings();
  updateOutputs(raw);
  const result = validateSettings(raw);
  state.formValid = result.ok;
  showSettingsErrors(result.errors);
  if (result.ok) {
    state.settings = raw;
    scheduleRebuild();
  }
  refreshExportState();
}

function applyPreset(preset) {
  state.settings = normalizeSettings(preset.settings);
  syncControls(state.settings);
  state.formValid = true;
  showSettingsErrors({});
  if (state.source) scheduleRebuild(0);
  refreshExportState();
}

function renderPresets() {
  els.presetList.textContent = "";
  els.presetEmpty.hidden = state.presets.length > 0;
  for (const preset of state.presets) {
    const li = document.createElement("li");
    li.className = "preset-item";
    const copy = document.createElement("div");
    copy.className = "preset-copy";
    const name = document.createElement("span");
    name.className = "preset-name";
    name.textContent = preset.name;
    const meta = document.createElement("span");
    meta.className = "preset-meta";
    meta.textContent = formatSettingsSummary(preset.settings);
    copy.append(name, meta);
    const actions = document.createElement("div");
    actions.className = "preset-actions";
    const load = document.createElement("button");
    load.type = "button";
    load.className = "btn btn-quiet";
    load.textContent = "불러오기";
    load.dataset.action = "load";
    load.dataset.name = preset.name;
    load.setAttribute("aria-label", `${preset.name} 프리셋 불러오기`);
    const del = document.createElement("button");
    del.type = "button";
    del.className = "btn btn-quiet";
    del.textContent = "삭제";
    del.dataset.action = "delete";
    del.dataset.name = preset.name;
    del.setAttribute("aria-label", `${preset.name} 프리셋 삭제`);
    actions.append(load, del);
    li.append(copy, actions);
    els.presetList.append(li);
  }
}

function savePreset() {
  const checked = validatePresetName(els.presetName.value);
  if (!checked.ok) {
    showStatus(checked.error, true);
    els.presetName.focus();
    return;
  }
  const current = readFormSettings();
  const valid = validateSettings(current);
  if (!valid.ok) {
    state.formValid = false;
    showSettingsErrors(valid.errors);
    refreshExportState();
    showStatus("설정 값을 먼저 고친 뒤 프리셋을 저장해 주세요.", true);
    return;
  }
  state.settings = current;
  const result = upsertPreset(state.presets, checked.name, state.settings);
  state.presets = result.presets;
  const persisted = persistPresets(state.presets);
  renderPresets();
  els.presetName.value = "";
  if (!persisted.ok) {
    showStatus(persisted.error, true);
    return;
  }
  showStatus(
    result.overwritten
      ? `'${checked.name}' 프리셋을 덮어썼습니다.`
      : `'${checked.name}' 프리셋을 저장했습니다.`,
  );
}

function downloadStl() {
  if (!state.source) {
    showStatus("먼저 사진을 불러와 주세요.", true);
    return;
  }
  const result = validateSettings(readFormSettings());
  if (!result.ok) {
    state.formValid = false;
    showSettingsErrors(result.errors);
    refreshExportState();
    showStatus("설정 값을 확인해 주세요.", true);
    return;
  }
  if (state.busy) return;
  state.settings = readFormSettings();
  state.busy = true;
  state.formValid = true;
  els.exportBtn.disabled = true;
  els.exportBtn.textContent = "STL 만드는 중…";
  showStatus("고해상도 메시를 만드는 중입니다. 잠시만 기다려 주세요.");
  setTimeout(() => {
    try {
      const mesh = buildMeshAt(state.settings.exportQuality);
      const bytes = buildBinaryStl(mesh);
      const blob = new Blob([bytes], { type: "model/stl" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download =
        `부조판_${Math.round(mesh.width)}x${Math.round(mesh.height)}mm.stl`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showStatus(
        `STL을 만들었습니다. ${mesh.triangleCount.toLocaleString("ko-KR")}개 삼각형, ` +
          `${(bytes.byteLength / 1048576).toFixed(1)}MB.`,
      );
    } catch {
      showStatus("STL 생성에 실패했습니다. 사진과 설정을 확인해 주세요.", true);
    } finally {
      state.busy = false;
      els.exportBtn.textContent = "STL 내려받기";
      refreshExportState();
    }
  }, 40);
}

function resetSettings() {
  state.settings = normalizeSettings(DEFAULTS);
  state.camera = { ...DEFAULT_CAMERA };
  state.formValid = true;
  syncControls(state.settings);
  showSettingsErrors({});
  scheduleRebuild(0);
  refreshExportState();
  showStatus("설정을 기본값으로 되돌렸습니다.");
}

function handlePresetClick(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const name = button.dataset.name;
  if (button.dataset.action === "load") {
    const preset = state.presets.find((item) => item.name === name);
    if (preset) {
      applyPreset(preset);
      showStatus(`'${name}' 프리셋을 불러왔습니다.`);
    }
  } else if (button.dataset.action === "delete") {
    state.presets = removePreset(state.presets, name);
    persistPresets(state.presets);
    renderPresets();
    showStatus(`'${name}' 프리셋을 삭제했습니다.`);
  }
}

function setupCamera() {
  const canvas = els.canvas;
  canvas.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    state.dragging = true;
    state.lastX = event.clientX;
    state.lastY = event.clientY;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      /* pointer capture is optional */
    }
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!state.dragging) return;
    const dx = event.clientX - state.lastX;
    const dy = event.clientY - state.lastY;
    state.lastX = event.clientX;
    state.lastY = event.clientY;
    state.camera = clampCamera({
      ...state.camera,
      yaw: state.camera.yaw + dx * 0.012,
      elevation: state.camera.elevation - dy * 0.01,
    });
    scheduleDraw();
  });
  const stop = () => {
    state.dragging = false;
  };
  canvas.addEventListener("pointerup", stop);
  canvas.addEventListener("pointercancel", stop);
  canvas.addEventListener("lostpointercapture", stop);
  canvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      state.camera = clampCamera({
        ...state.camera,
        zoom: state.camera.zoom * Math.exp(-event.deltaY * 0.0015),
      });
      scheduleDraw();
    },
    { passive: false },
  );
  canvas.addEventListener("keydown", (event) => {
    const step = 0.09;
    let handled = true;
    if (event.key === "ArrowLeft") state.camera.yaw -= step;
    else if (event.key === "ArrowRight") state.camera.yaw += step;
    else if (event.key === "ArrowUp") state.camera.elevation += step;
    else if (event.key === "ArrowDown") state.camera.elevation -= step;
    else if (event.key === "+" || event.key === "=") state.camera.zoom *= 1.1;
    else if (event.key === "-" || event.key === "_") state.camera.zoom /= 1.1;
    else handled = false;
    if (!handled) return;
    event.preventDefault();
    state.camera = clampCamera(state.camera);
    scheduleDraw();
  });
}

function init() {
  syncControls(state.settings);
  renderPresets();
  setupCamera();
  drawPlaceholder(els.canvas);

  els.settingsForm.addEventListener("input", handleSettingsInput);
  els.settingsForm.addEventListener("change", handleSettingsInput);
  els.settingsForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (document.activeElement === els.presetName) savePreset();
  });
  els.photoInput.addEventListener("change", (event) => {
    const file = event.target.files && event.target.files[0];
    loadPhotoFile(file);
    event.target.value = "";
  });
  els.demoBtn.addEventListener("click", loadDemo);
  els.demoStart.addEventListener("click", loadDemo);
  els.resetView.addEventListener("click", () => {
    state.camera = { ...DEFAULT_CAMERA };
    scheduleDraw();
  });
  els.savePreset.addEventListener("click", savePreset);
  els.presetList.addEventListener("click", handlePresetClick);
  els.exportBtn.addEventListener("click", downloadStl);
  els.resetSettings.addEventListener("click", resetSettings);
  if ("ResizeObserver" in window) {
    new ResizeObserver(scheduleDraw).observe(els.canvas);
  } else {
    window.addEventListener("resize", scheduleDraw);
  }
  refreshExportState();
}

init();
