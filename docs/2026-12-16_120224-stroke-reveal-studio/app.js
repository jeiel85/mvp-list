import {
  EASING_PRESETS, analyzeSvg, buildAnimatedSvg, normalizeSettings,
  parsePresets, removePreset, serializePresets, upsertPreset, validatePresetName,
} from "./logic.js";

const KEYS = {
  settings: "strokeRevealStudio.settings.v1",
  presets: "strokeRevealStudio.presets.v1",
};

const SAMPLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" role="img" aria-label="선화 스튜디오 예시 로고">
  <g fill="none" stroke="#1f6f5c" stroke-width="10" stroke-linecap="round" stroke-linejoin="round">
    <path d="M52 168 C52 92 108 44 188 44 C188 124 140 180 64 180"/>
    <path d="M64 180 C92 140 128 104 168 76"/>
    <path d="M72 112 C96 120 120 116 140 100"/>
  </g>
  <circle cx="188" cy="44" r="13" fill="#e2723d"/>
</svg>`;

const $ = (id) => document.getElementById(id);

const ui = {
  preview: $("preview"), empty: $("empty"), status: $("status"), notice: $("notice"),
  replay: $("replay"), exportButton: $("export"),
  file: $("file"), paste: $("paste"), loadPaste: $("loadPaste"), sample: $("sample"),
  sourceError: $("sourceError"),
  duration: $("duration"), durationOut: $("durationOut"),
  stagger: $("stagger"), staggerOut: $("staggerOut"),
  easing: $("easing"), loop: $("loop"), fillFade: $("fillFade"),
  presetName: $("presetName"), savePreset: $("savePreset"), presetError: $("presetError"),
  presetList: $("presetList"), presetEmpty: $("presetEmpty"),
};
function readText(key) {
  try { return localStorage.getItem(key) || ""; } catch { return ""; }
}
function writeText(key, value) {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}
function readStoredSettings() {
  try { return normalizeSettings(JSON.parse(readText(KEYS.settings) || "{}")); }
  catch { return normalizeSettings(); }
}

const state = {
  analysis: null,
  settings: readStoredSettings(),
  presets: parsePresets(readText(KEYS.presets)),
};

let noticeTimer = 0;
let previewTimer = 0;
function showNotice(message) {
  ui.notice.textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { ui.notice.textContent = ""; }, 4500);
}
function showSourceError(message) {
  ui.sourceError.textContent = message;
  ui.sourceError.hidden = false;
}
function clearSourceError() {
  ui.sourceError.textContent = "";
  ui.sourceError.hidden = true;
}
function updateOutputs() {
  ui.durationOut.textContent = `${(state.settings.duration / 1000).toFixed(1)}초`;
  ui.staggerOut.textContent = `${state.settings.stagger}ms`;
}
function applySettingsToControls() {
  ui.duration.value = String(state.settings.duration);
  ui.stagger.value = String(state.settings.stagger);
  ui.easing.value = state.settings.easing;
  ui.loop.checked = state.settings.loop;
  ui.fillFade.checked = state.settings.fillFade;
  updateOutputs();
}
function readSettingsFromControls() {
  return normalizeSettings({
    duration: ui.duration.value,
    stagger: ui.stagger.value,
    easing: ui.easing.value,
    loop: ui.loop.checked,
    fillFade: ui.fillFade.checked,
  });
}
function renderPreview() {
  if (!state.analysis) {
    ui.preview.replaceChildren();
    ui.empty.hidden = false;
    ui.status.textContent = "로고 없음";
    return;
  }
  const built = buildAnimatedSvg(state.analysis.svg, state.settings);
  if (!built.ok) {
    showSourceError(built.error);
    ui.status.textContent = "미리보기 오류";
    return;
  }
  clearSourceError();
  ui.empty.hidden = true;
  ui.preview.replaceChildren();
  ui.preview.innerHTML = built.svg;
  const a = state.analysis;
  ui.status.textContent = `선 ${a.strokeCount}개 · 채움 ${a.fillCount}개 · 길이 약 ${Math.round(a.totalLength)}`;
}
function loadSvg(raw, label) {
  const result = analyzeSvg(raw);
  if (!result.ok) {
    showSourceError(result.error);
    showNotice("로고를 불러오지 못했습니다. 오류 문구를 확인해 주세요.");
    return false;
  }
  state.analysis = result;
  clearSourceError();
  renderPreview();
  showNotice(`${label} 불러오기 완료. 미리보기를 확인하세요.`);
  return true;
}
async function handleFile() {
  const file = ui.file.files && ui.file.files[0];
  if (!file) return;
  if (file.size > 2 * 1024 * 1024) {
    showSourceError("파일이 너무 큽니다. 2MB 이하의 SVG 파일을 사용해 주세요.");
    ui.file.value = "";
    return;
  }
  try {
    const text = await file.text();
    loadSvg(text, "SVG 파일");
  } catch {
    showSourceError("파일을 읽지 못했습니다. 다른 SVG 파일로 다시 시도해 주세요.");
  } finally {
    ui.file.value = "";
  }
}
function handlePaste() {
  const text = ui.paste.value.trim();
  if (!text) {
    showSourceError("붙여넣은 SVG 코드가 비어 있습니다.");
    ui.paste.focus();
    return;
  }
  loadSvg(text, "붙여넣은 SVG");
}
function handleSample() {
  ui.paste.value = "";
  loadSvg(SAMPLE_SVG, "예시 로고");
}
function handleExport() {
  if (!state.analysis) {
    showNotice("먼저 로고를 불러와 주세요.");
    return;
  }
  const built = buildAnimatedSvg(state.analysis.svg, state.settings);
  if (!built.ok) {
    showSourceError(built.error);
    return;
  }
  const blob = new Blob([built.svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "logo-stroke-reveal.svg";
  anchor.style.display = "none";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  showNotice("애니메이션 SVG를 내려받았습니다.");
}
function handleSettingsChange() {
  state.settings = readSettingsFromControls();
  updateOutputs();
  writeText(KEYS.settings, JSON.stringify(state.settings));
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => { if (state.analysis) renderPreview(); }, 90);
}
function presetId() {
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
function renderPresetList() {
  ui.presetList.replaceChildren();
  ui.presetEmpty.hidden = state.presets.length > 0;
  for (const preset of state.presets) {
    const item = document.createElement("li");
    item.className = "preset";

    const info = document.createElement("div");
    info.className = "preset-info";
    const name = document.createElement("strong");
    name.textContent = preset.name;
    const meta = document.createElement("span");
    meta.className = "preset-meta";
    const easingLabel = EASING_PRESETS[preset.settings.easing]?.label ?? "";
    meta.textContent = `${(preset.settings.duration / 1000).toFixed(1)}초 · 간격 ${preset.settings.stagger}ms · ${easingLabel}${preset.settings.loop ? " · 반복" : ""}`;
    info.append(name, meta);

    const actions = document.createElement("div");
    actions.className = "preset-actions";
    const apply = document.createElement("button");
    apply.type = "button";
    apply.className = "btn btn-small";
    apply.textContent = "적용";
    apply.dataset.action = "apply";
    apply.dataset.id = preset.id;
    apply.setAttribute("aria-label", `${preset.name} 프리셋 적용`);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn btn-small";
    remove.textContent = "삭제";
    remove.dataset.action = "delete";
    remove.dataset.id = preset.id;
    remove.setAttribute("aria-label", `${preset.name} 프리셋 삭제`);
    actions.append(apply, remove);

    item.append(info, actions);
    ui.presetList.append(item);
  }
}
function handleSavePreset() {
  const check = validatePresetName(ui.presetName.value);
  if (!check.ok) {
    ui.presetError.textContent = check.error;
    ui.presetError.hidden = false;
    ui.presetName.focus();
    return;
  }
  ui.presetError.hidden = true;
  const preset = {
    id: presetId(),
    name: check.name,
    settings: { ...state.settings },
    createdAt: Date.now(),
  };
  state.presets = upsertPreset(state.presets, preset);
  const stored = writeText(KEYS.presets, serializePresets(state.presets));
  renderPresetList();
  ui.presetName.value = "";
  showNotice(stored
    ? `‘${check.name}’ 프리셋을 저장했습니다.`
    : `‘${check.name}’ 프리셋을 저장했지만 이 브라우저에서는 영구 보관이 제한됩니다.`);
}
function applyPreset(id) {
  const preset = state.presets.find((p) => p.id === id);
  if (!preset) return;
  state.settings = normalizeSettings(preset.settings);
  applySettingsToControls();
  writeText(KEYS.settings, JSON.stringify(state.settings));
  renderPreview();
  showNotice(`‘${preset.name}’ 프리셋을 적용했습니다.`);
}
function deletePreset(id) {
  state.presets = removePreset(state.presets, id);
  writeText(KEYS.presets, serializePresets(state.presets));
  renderPresetList();
  showNotice("프리셋을 삭제했습니다.");
}
function handlePresetListClick(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  if (button.dataset.action === "apply") applyPreset(button.dataset.id);
  if (button.dataset.action === "delete") deletePreset(button.dataset.id);
}
function bindEvents() {
  ui.replay.addEventListener("click", () => {
    if (!state.analysis) {
      showNotice("먼저 로고를 불러와 주세요.");
      return;
    }
    renderPreview();
    showNotice("처음부터 다시 재생합니다.");
  });
  ui.exportButton.addEventListener("click", handleExport);
  ui.file.addEventListener("change", handleFile);
  ui.loadPaste.addEventListener("click", handlePaste);
  ui.sample.addEventListener("click", handleSample);
  ui.savePreset.addEventListener("click", handleSavePreset);
  ui.presetList.addEventListener("click", handlePresetListClick);
  ui.presetName.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleSavePreset();
    }
  });
  ui.duration.addEventListener("input", handleSettingsChange);
  ui.stagger.addEventListener("input", handleSettingsChange);
  ui.easing.addEventListener("change", handleSettingsChange);
  ui.loop.addEventListener("change", handleSettingsChange);
  ui.fillFade.addEventListener("change", handleSettingsChange);
}

applySettingsToControls();
renderPresetList();
ui.empty.hidden = false;
ui.status.textContent = "로고 없음";
bindEvents();
