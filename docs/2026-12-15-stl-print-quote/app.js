import {
  DEFAULT_SETTINGS,
  MATERIALS,
  buildQuoteSummary,
  computeGeometry,
  estimatePrint,
  formatDuration,
  formatKRW,
  formatNum,
  makeSampleSTL,
  parseSTL,
  validateSettings
} from "./logic.js";
import { createPreview } from "./preview.js";
import { downloadQuoteCard } from "./quote.js";

const PRESET_KEY = "stl-quote-presets-v1";
const SETTINGS_KEY = "stl-quote-settings-v1";
const FIELD_KEYS = [
  "material", "nozzle", "layerHeight", "walls", "infill", "speed",
  "filamentDiameter", "pricePerKg", "machineHourly", "wastePercent",
  "quantity", "marginPercent"
];

const $ = (id) => document.getElementById(id);
const state = { vertices: null, geometry: null, settings: null, estimate: null, fileName: "" };
const preview = createPreview($("preview"));
const settingsForm = $("settings-form");
const settingsError = $("settings-error");
const importStatus = $("import-status");
const presetStatus = $("preset-status");
const exportStatus = $("export-status");
const exportButton = $("export-png-btn");
const presetList = $("preset-list");
const presetName = $("preset-name");
const fileInput = $("file-input");
const dropZone = $("drop-zone");

let presets = loadPresets();

function readStore(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeStore(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function pickSettings(values) {
  const picked = {};
  for (const key of FIELD_KEYS) picked[key] = values[key];
  return picked;
}

function setStatus(element, text, kind = "") {
  element.textContent = text;
  element.classList.toggle("error", kind === "error");
  element.classList.toggle("ok", kind === "ok");
}

function todayISO() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function readForm() {
  const raw = {};
  for (const key of FIELD_KEYS) {
    const element = $(key);
    raw[key] = element ? element.value : "";
  }
  return raw;
}

function applySettings(settings) {
  for (const key of FIELD_KEYS) {
    const element = $(key);
    if (element) element.value = settings[key];
  }
}

function refreshEstimate() {
  const validation = validateSettings(readForm());
  for (const key of FIELD_KEYS) {
    const element = $(key);
    if (!element) continue;
    if (validation.errors[key]) element.setAttribute("aria-invalid", "true");
    else element.removeAttribute("aria-invalid");
  }
  const errorKeys = Object.keys(validation.errors);
  if (errorKeys.length > 0) {
    const first = validation.errors[errorKeys[0]];
    settingsError.textContent = errorKeys.length > 1 ? `${first} (외 ${errorKeys.length - 1}개 확인)` : first;
    settingsError.hidden = false;
    if (state.geometry) {
      $("results-warning").classList.remove("hidden");
      $("results-body").classList.add("hidden");
      $("results-empty").classList.add("hidden");
    }
    state.settings = null;
    state.estimate = null;
    return;
  }
  settingsError.hidden = true;
  $("results-warning").classList.add("hidden");
  state.settings = validation.values;
  writeStore(SETTINGS_KEY, pickSettings(validation.values));
  if (!state.geometry) return;
  state.estimate = estimatePrint(state.geometry, validation.values);
  renderStats();
  renderResults();
}

function renderStats() {
  const geometry = state.geometry;
  const estimate = state.estimate;
  if (!geometry || !estimate) return;
  $("stat-triangles").textContent = `${geometry.triangleCount.toLocaleString("ko-KR")}개`;
  $("stat-size").textContent = `${geometry.bbox.size.map((value) => formatNum(value, 1)).join(" × ")} mm`;
  $("stat-volume").textContent = `${formatNum(geometry.volume / 1000, 2)} cm³`;
  $("stat-area").textContent = `${formatNum(geometry.surfaceArea / 100, 1)} cm²`;
  $("stat-weight").textContent = `${formatNum(estimate.weightG, 1)} g`;
  $("stat-length").textContent = `${formatNum(estimate.filamentM, 2)} m`;
  $("stat-time").textContent = formatDuration(estimate.seconds);
  $("stat-layers").textContent = `${estimate.layerCount.toLocaleString("ko-KR")}장`;
}

function renderResults() {
  const estimate = state.estimate;
  const settings = state.settings;
  if (!estimate || !settings) return;
  $("results-empty").classList.add("hidden");
  $("results-body").classList.remove("hidden");
  $("total-price").textContent = formatKRW(estimate.totalPrice);
  $("quantity-note").textContent = `${settings.quantity}개 기준`;
  $("unit-price").textContent = formatKRW(estimate.unitPrice);
  $("cost-price").textContent = formatKRW(estimate.cost);
  $("material-cost").textContent = formatKRW(estimate.materialCost);
  $("machine-cost").textContent = formatKRW(estimate.machineCost);
  $("result-weight").textContent = `${formatNum(estimate.weightG, 1)} g`;
  $("result-time").textContent = formatDuration(estimate.seconds);
  $("result-length").textContent = `${formatNum(estimate.filamentM, 2)} m`;
  $("result-layers").textContent = estimate.layerCount.toLocaleString("ko-KR");
  $("result-margin").textContent = `${formatNum(settings.marginPercent, 1)}%`;
}

function setModel(vertices, geometry, name, format) {
  state.vertices = vertices;
  state.geometry = geometry;
  state.fileName = name || "이름 없는 모델";
  $("model-name").textContent = state.fileName;
  const badge = $("format-badge");
  badge.textContent = format === "binary" ? "BINARY" : "ASCII";
  badge.classList.remove("hidden");
  $("preview-empty").classList.add("hidden");
  $("stats-empty").classList.add("hidden");
  $("stats-grid").classList.remove("hidden");
  preview.setModel(vertices, geometry);
  refreshEstimate();
  setStatus(importStatus, `${state.fileName} · 삼각형 ${geometry.triangleCount.toLocaleString("ko-KR")}개를 읽었습니다.`, "ok");
  setStatus(exportStatus, "견적서를 PNG 이미지로 내보낼 수 있습니다.");
}

function clearModel() {
  state.vertices = null;
  state.geometry = null;
  state.estimate = null;
  state.fileName = "";
  preview.clear();
  $("preview-empty").classList.remove("hidden");
  $("stats-empty").classList.remove("hidden");
  $("stats-grid").classList.add("hidden");
  $("results-empty").classList.remove("hidden");
  $("results-body").classList.add("hidden");
  $("results-warning").classList.add("hidden");
  $("format-badge").classList.add("hidden");
  $("model-name").textContent = "";
  setStatus(importStatus, "모델을 비웠습니다. 새 STL을 불러와 주세요.");
  setStatus(exportStatus, "모델을 불러오면 견적서를 만들 수 있습니다.");
}

async function handleFile(file) {
  if (!file) return;
  const looksSTL = /\.stl$/i.test(file.name) || file.type === "model/stl" || file.type === "application/sla";
  if (!looksSTL) {
    setStatus(importStatus, "STL 파일만 불러올 수 있습니다. .stl 파일을 선택해 주세요.", "error");
    return;
  }
  setStatus(importStatus, `${file.name} 파일을 읽는 중…`);
  try {
    const buffer = await file.arrayBuffer();
    const parsed = parseSTL(buffer);
    const geometry = computeGeometry(parsed.vertices);
    setModel(parsed.vertices, geometry, file.name, parsed.format);
  } catch (error) {
    setStatus(importStatus, error instanceof Error ? error.message : "파일을 읽지 못했습니다.", "error");
  }
}

function loadSample() {
  try {
    const parsed = parseSTL(makeSampleSTL(30, 30, 30));
    const geometry = computeGeometry(parsed.vertices);
    setModel(parsed.vertices, geometry, "샘플 큐브 30mm", parsed.format);
  } catch (error) {
    setStatus(importStatus, error instanceof Error ? error.message : "샘플을 만들지 못했습니다.", "error");
  }
}

function renderPresets() {
  presetList.textContent = "";
  if (presets.length === 0) {
    setStatus(presetStatus, "저장된 프리셋이 없습니다.");
    return;
  }
  for (const [index, preset] of presets.entries()) {
    const item = document.createElement("li");
    const label = document.createElement("div");
    label.className = "preset-label";
    const name = document.createElement("strong");
    name.textContent = preset.name;
    const detail = document.createElement("small");
    const material = MATERIALS[preset.settings.material]?.label || preset.settings.material;
    detail.textContent = `${material} · ${preset.settings.layerHeight}mm · 채움 ${preset.settings.infill}% · 벽 ${preset.settings.walls}`;
    label.append(name, detail);

    const apply = document.createElement("button");
    apply.type = "button";
    apply.className = "btn secondary";
    apply.dataset.action = "apply";
    apply.dataset.index = String(index);
    apply.textContent = "적용";

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn quiet";
    remove.dataset.action = "delete";
    remove.dataset.index = String(index);
    remove.textContent = "삭제";
    remove.setAttribute("aria-label", `${preset.name} 프리셋 삭제`);

    item.append(label, apply, remove);
    presetList.appendChild(item);
  }
  setStatus(presetStatus, `${presets.length}개의 프리셋이 저장되어 있습니다.`);
}

function loadPresets() {
  const raw = readStore(PRESET_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((preset) => preset && typeof preset.name === "string" && preset.settings && typeof preset.settings === "object")
    .slice(0, 50);
}

function savePresets() {
  if (!writeStore(PRESET_KEY, presets)) {
    setStatus(presetStatus, "이 브라우저에서는 저장 공간을 쓸 수 없습니다.", "error");
  }
}

function applyPreset(preset) {
  const result = validateSettings({ ...DEFAULT_SETTINGS, ...preset.settings });
  if (!result.ok) {
    setStatus(presetStatus, "이 프리셋의 값이 올바르지 않습니다. 삭제 후 다시 저장해 주세요.", "error");
    return;
  }
  applySettings(result.values);
  refreshEstimate();
  setStatus(presetStatus, `"${preset.name}" 프리셋을 적용했습니다.`, "ok");
}

function saveCurrentPreset(event) {
  event.preventDefault();
  const name = presetName.value.trim();
  if (!name) {
    setStatus(presetStatus, "프리셋 이름을 입력해 주세요.", "error");
    presetName.focus();
    return;
  }
  const validation = validateSettings(readForm());
  if (!validation.ok) {
    setStatus(presetStatus, "설정값을 먼저 고쳐 주세요. 잘못된 값이 있습니다.", "error");
    return;
  }
  presets.unshift({
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    name,
    settings: pickSettings(validation.values)
  });
  presets = presets.slice(0, 50);
  savePresets();
  renderPresets();
  presetName.value = "";
  setStatus(presetStatus, `"${name}" 프리셋을 저장했습니다.`, "ok");
}

function handlePresetClick(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const index = Number(button.dataset.index);
  const preset = presets[index];
  if (!preset) return;
  if (button.dataset.action === "apply") {
    applyPreset(preset);
  } else if (button.dataset.action === "delete") {
    presets.splice(index, 1);
    savePresets();
    renderPresets();
    setStatus(presetStatus, `"${preset.name}" 프리셋을 삭제했습니다.`);
  }
}

async function exportQuote() {
  if (!state.geometry) {
    setStatus(exportStatus, "모델을 먼저 불러온 뒤 견적서를 만들 수 있습니다.", "error");
    return;
  }
  const validation = validateSettings(readForm());
  if (!validation.ok) {
    setStatus(exportStatus, "출력 설정에 잘못된 값이 있어 견적서를 만들 수 없습니다.", "error");
    return;
  }
  const estimate = estimatePrint(state.geometry, validation.values);
  if (!estimate) {
    setStatus(exportStatus, "모델 부피가 0이라 견적서를 만들 수 없습니다.", "error");
    return;
  }
  const date = $("quote-date").value || todayISO();
  const project = $("project-name").value.trim();
  const customer = $("customer-name").value.trim();
  const summary = buildQuoteSummary({
    geometry: state.geometry,
    estimate,
    settings: validation.values,
    customer,
    project,
    date
  });
  exportButton.disabled = true;
  exportButton.textContent = "견적서 만드는 중…";
  try {
    const safeName = (project || state.fileName || "모델").replace(/[\\/:*?"<>|%\s]+/g, "_").slice(0, 40);
    await downloadQuoteCard(summary, `견적서_${date}_${safeName}.png`);
    setStatus(exportStatus, "견적서 PNG를 저장했습니다. 다운로드 폴더를 확인해 주세요.", "ok");
  } catch (error) {
    setStatus(exportStatus, error instanceof Error ? error.message : "견적서를 저장하지 못했습니다.", "error");
  } finally {
    exportButton.disabled = false;
    exportButton.textContent = "견적서 PNG로 내보내기";
  }
}

function initSettings() {
  const saved = readStore(SETTINGS_KEY, null);
  let settings = DEFAULT_SETTINGS;
  if (saved && typeof saved === "object") {
    const restored = validateSettings({ ...DEFAULT_SETTINGS, ...saved });
    if (restored.ok) settings = restored.values;
  }
  applySettings(settings);
  refreshEstimate();
}

dropZone.addEventListener("click", () => fileInput.click());
dropZone.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    fileInput.click();
  }
});
for (const type of ["dragenter", "dragover"]) {
  dropZone.addEventListener(type, (event) => {
    event.preventDefault();
    dropZone.classList.add("is-dragging");
  });
}
for (const type of ["dragleave", "drop"]) {
  dropZone.addEventListener(type, (event) => {
    event.preventDefault();
    dropZone.classList.remove("is-dragging");
  });
}
dropZone.addEventListener("drop", (event) => {
  const file = event.dataTransfer?.files?.[0];
  handleFile(file);
});
fileInput.addEventListener("change", () => {
  const file = fileInput.files?.[0];
  fileInput.value = "";
  handleFile(file);
});
$("sample-btn").addEventListener("click", loadSample);
$("clear-model-btn").addEventListener("click", clearModel);
$("zoom-in-btn").addEventListener("click", () => preview.zoomBy(1.15));
$("zoom-out-btn").addEventListener("click", () => preview.zoomBy(0.87));
$("view-reset-btn").addEventListener("click", () => preview.resetView());
settingsForm.addEventListener("input", refreshEstimate);
settingsForm.addEventListener("submit", (event) => event.preventDefault());
$("material").addEventListener("change", () => {
  const material = MATERIALS[$("material").value];
  if (material) $("pricePerKg").value = material.pricePerKg;
  refreshEstimate();
});
$("preset-form").addEventListener("submit", saveCurrentPreset);
presetList.addEventListener("click", handlePresetClick);
exportButton.addEventListener("click", exportQuote);

$("quote-date").value = todayISO();
initSettings();
renderPresets();
