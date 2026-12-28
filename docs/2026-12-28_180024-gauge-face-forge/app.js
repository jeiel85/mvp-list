import {
  BASE_SIZE, DEFAULT_CONFIG, buildGaugeSVG, coerceConfig, formatValue, initialValue,
  sweepValue, templateConfigs, validateConfig, valuePatch,
} from "./gauge.js";
import { FIELD_GROUPS, buildFields, readField, writeField } from "./fields.js";
import { setupPresetPanel } from "./preset-panel.js";
import { setupExportPanel } from "./export-panel.js";

const $ = (id) => document.getElementById(id);

const el = {
  gauge: $("gauge"), sourceChip: $("source-chip"),
  valueRange: $("value-range"), valueOut: $("value-out"),
  sweepBtn: $("sweep-btn"), resetBtn: $("reset-btn"),
  presetName: $("preset-name"), presetSelect: $("preset-select"),
  presetSave: $("preset-save"), presetLoad: $("preset-load"),
  presetDup: $("preset-dup"), presetDel: $("preset-del"),
  presetEmptyHint: $("preset-empty-hint"), templateButtons: $("template-buttons"),
  exportSize: $("export-size"), exportSizeErr: $("e-export-size"),
  exportTransparent: $("export-transparent"),
  exportSvg: $("export-svg"), exportPng: $("export-png"), toast: $("toast"),
};

const state = {
  config: { ...DEFAULT_CONFIG },
  value: initialValue(DEFAULT_CONFIG),
  sourceLabel: "기본값",
  exportBase: "gauge",
  sweeping: false,
  sweepStart: 0,
  rafId: 0,
};

const fieldMap = new Map();
let toastTimer = 0;

// ---------- feedback ----------
function showToast(message, kind = "info") {
  el.toast.textContent = message;
  el.toast.dataset.kind = kind;
  el.toast.classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.toast.classList.remove("show"), 4200);
}

// ---------- preview & value ----------
function applyValuePatch() {
  const patch = valuePatch(state.config, state.value, BASE_SIZE);
  const needle = el.gauge.querySelector('[data-role="needle"]');
  if (needle) needle.setAttribute("transform", patch.needleTransform);
  const readout = el.gauge.querySelector('[data-role="value"]');
  if (readout) {
    readout.textContent = patch.valueText;
    readout.setAttribute("font-size", String(patch.valueFontSize));
  }
  const arc = el.gauge.querySelector('[data-role="valuearc"]');
  if (arc) arc.setAttribute("d", patch.valueArcPath);
}

function renderPreview() {
  el.gauge.innerHTML = buildGaugeSVG(state.config, state.value, { size: BASE_SIZE });
  applyValuePatch();
}

function valueLabel() {
  const unit = state.config.unit.trim();
  return `${formatValue(state.value, state.config.decimals)}${unit ? ` ${unit}` : ""}`;
}

function setValue(next) {
  const c = state.config;
  const n = Number.isFinite(next) ? next : c.min;
  state.value = Math.min(c.max, Math.max(c.min, n));
  el.valueRange.value = String(state.value);
  el.valueOut.textContent = valueLabel();
  el.valueRange.setAttribute("aria-valuetext", valueLabel());
  applyValuePatch();
}

function syncValueControls() {
  const c = state.config;
  state.value = Math.min(c.max, Math.max(c.min, state.value));
  el.valueRange.min = String(c.min);
  el.valueRange.max = String(c.max);
  el.valueRange.step = "any";
  setValue(state.value);
}

// ---------- form ----------
function showErrors(errors) {
  for (const [key, entry] of fieldMap) {
    const msg = errors[key] || "";
    entry.err.textContent = msg;
    entry.err.hidden = !msg;
    entry.input.setAttribute("aria-invalid", msg ? "true" : "false");
  }
}

function syncFields() {
  for (const [key, entry] of fieldMap) {
    const type = entry.field.type;
    const focused = document.activeElement === entry.input;
    if (focused && (type === "number" || type === "text")) continue;
    writeField(entry, state.config[key]);
  }
}

function handleFieldInput(field, input) {
  const raw = readField(field, input);
  const candidate = { ...state.config, [field.key]: raw };
  const { errors } = validateConfig(candidate);
  const nextErrors = { ...errors };
  if (field.type === "number" && typeof raw === "number" && !Number.isFinite(raw)) {
    nextErrors[field.key] = "숫자를 입력하세요.";
  }
  if (field.key === "min" && !nextErrors.min && typeof raw === "number" && raw >= candidate.max) {
    delete nextErrors.max;
    nextErrors.min = "최솟값은 최댓값보다 작아야 합니다.";
  }
  if (field.key === "majorCount" && nextErrors.labelEvery && Number.isInteger(raw) && raw >= 2 && raw < candidate.labelEvery) {
    delete nextErrors.labelEvery;
    nextErrors.majorCount = `숫자 표시 간격(${candidate.labelEvery})보다 큰 눈금 수를 입력하세요.`;
  }
  if (Object.keys(nextErrors).length > 0) {
    showErrors(nextErrors);
    return;
  }
  state.config = candidate;
  state.value = Math.min(candidate.max, Math.max(candidate.min, state.value));
  showErrors({});
  syncFields();
  syncValueControls();
  renderPreview();
}

function updateChip() {
  el.sourceChip.textContent = state.sourceLabel;
}

function applyConfig(config, label, exportBase) {
  stopSweep();
  state.config = coerceConfig(config);
  state.value = initialValue(state.config);
  state.sourceLabel = label;
  state.exportBase = exportBase;
  showErrors({});
  updateChip();
  syncFields();
  syncValueControls();
  renderPreview();
}

// ---------- auto sweep ----------
function sweepFrame(now) {
  if (!state.sweeping) return;
  setValue(sweepValue(now - state.sweepStart, state.config));
  state.rafId = window.requestAnimationFrame(sweepFrame);
}

function startSweep() {
  if (state.sweeping) return;
  state.sweeping = true;
  state.sweepStart = window.performance.now();
  el.sweepBtn.setAttribute("aria-pressed", "true");
  el.sweepBtn.textContent = "자동 스윕 정지";
  state.rafId = window.requestAnimationFrame(sweepFrame);
}

function stopSweep() {
  if (!state.sweeping) return;
  state.sweeping = false;
  window.cancelAnimationFrame(state.rafId);
  el.sweepBtn.setAttribute("aria-pressed", "false");
  el.sweepBtn.textContent = "자동 스윕 시작";
}

// ---------- wiring ----------
function buildForm() {
  for (const group of FIELD_GROUPS) {
    const container = $(`fields-${group.key}`);
    if (!container) continue;
    const map = buildFields(container, group.fields, handleFieldInput);
    for (const [key, entry] of map) fieldMap.set(key, entry);
  }
}

function bindPreviewEvents() {
  el.valueRange.addEventListener("input", () => {
    stopSweep();
    setValue(el.valueRange.valueAsNumber);
  });
  el.sweepBtn.addEventListener("click", () => {
    if (state.sweeping) {
      stopSweep();
      showToast("자동 스윕을 멈췄습니다.", "info");
    } else {
      startSweep();
      showToast("자동 스윕 중입니다. 슬라이더를 움직이면 멈춥니다.", "info");
    }
  });
  el.resetBtn.addEventListener("click", () => {
    el.presetName.value = "";
    applyConfig(DEFAULT_CONFIG, "기본값", "gauge");
    showToast("기본 설정으로 되돌렸습니다. 저장된 프리셋은 그대로 남아 있습니다.", "ok");
  });
}

function init() {
  buildForm();
  bindPreviewEvents();
  setupPresetPanel({
    els: {
      name: el.presetName, select: el.presetSelect, save: el.presetSave, load: el.presetLoad,
      dup: el.presetDup, del: el.presetDel, emptyHint: el.presetEmptyHint, templates: el.templateButtons,
    },
    templates: templateConfigs(),
    getConfig: () => state.config,
    applyLoaded: (config, label, base) => applyConfig(config, label, base),
    onSaved: (name) => {
      state.sourceLabel = name;
      state.exportBase = name;
      updateChip();
    },
    notify: showToast,
  });
  setupExportPanel({
    els: {
      size: el.exportSize, sizeErr: el.exportSizeErr, transparent: el.exportTransparent,
      svg: el.exportSvg, png: el.exportPng,
    },
    getConfig: () => state.config,
    getValue: () => state.value,
    getBaseName: () => state.exportBase,
    notify: showToast,
  });
  updateChip();
  syncFields();
  syncValueControls();
  renderPreview();
}

init();
