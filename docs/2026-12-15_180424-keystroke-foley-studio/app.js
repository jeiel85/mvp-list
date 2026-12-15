import {
  PROFILES,
  clamp,
  sanitizeProfile,
  sanitizePreset,
  parsePresets,
  scriptToKeystrokes,
  waveformPeaks,
  previewPeaks,
  encodeWav,
  formatDuration,
  wavByteSize,
} from "./logic.js";
import {
  playKeystroke,
  playPreview,
  playSamples,
  renderTrack,
  stopPlayback,
} from "./audio.js";

const STORE_KEY = "keystroke-foley-studio:v1";
const SAMPLE_RATE = 44100;
const $ = (id) => document.getElementById(id);

const state = {
  tab: "live",
  baseId: "linear",
  profile: sanitizeProfile(PROFILES[0]),
  presets: [],
  rendered: null,
  seed: (Date.now() % 2147483647) >>> 0,
};

const tabs = [...document.querySelectorAll("[data-tab]")];
const panels = [...document.querySelectorAll("[data-panel]")];
const tabList = document.querySelector(".tabs");
const liveInput = $("live-input");
const liveStatus = $("live-status");
const liveProfileName = $("live-profile-name");
const profileCards = [...document.querySelectorAll("[data-profile]")];
const editorName = $("editor-profile-name");
const profileStatus = $("profile-status");
const profileWave = $("profile-wave");
const scriptInput = $("script-input");
const speedInput = $("speed");
const speedOut = $("out-speed");
const roomTone = $("room-tone");
const renderBtn = $("render-btn");
const downloadBtn = $("download-btn");
const listenBtn = $("listen-btn");
const renderStatus = $("render-status");
const renderStats = $("render-stats");
const waveCanvas = $("wave-canvas");
const presetName = $("preset-name");
const presetStatus = $("preset-status");
const presetList = $("preset-list");

const SLIDERS = [
  { id: "slider-tone", out: "out-tone", key: "tone" },
  { id: "slider-noise", out: "out-noise", key: "noise" },
  { id: "slider-gain", out: "out-gain", key: "gain" },
  { id: "slider-pitch", out: "out-pitch", key: "pitchVar" },
];

function message(el, text, kind = "") {
  if (!el) return;
  el.textContent = text;
  el.classList.toggle("is-error", kind === "error");
  el.classList.toggle("is-ok", kind === "ok");
}

function hashSeed(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

function drawWave(canvas, peaks, color = "#f0b429") {
  if (!canvas) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cssWidth = canvas.clientWidth || 320;
  const cssHeight = canvas.clientHeight || 72;
  const width = Math.max(1, Math.round(cssWidth * dpr));
  const height = Math.max(1, Math.round(cssHeight * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);
  const mid = height / 2;
  ctx.strokeStyle = "rgba(255,255,255,0.09)";
  ctx.lineWidth = Math.max(1, dpr);
  ctx.beginPath();
  ctx.moveTo(0, mid);
  ctx.lineTo(width, mid);
  ctx.stroke();
  const data = peaks && peaks.length ? peaks : [0];
  const step = width / data.length;
  ctx.fillStyle = color;
  for (let i = 0; i < data.length; i++) {
    const h = Math.max(dpr, Math.min(1, data[i]) * height * 0.43);
    ctx.fillRect(i * step, mid - h, Math.max(1, step * 0.72), h * 2);
  }
}

function drawProfileWave() {
  drawWave(profileWave, previewPeaks(state.profile, 64, hashSeed(state.profile.id)), "#f0b429");
}

function syncSliders() {
  for (const slider of SLIDERS) {
    const input = $(slider.id);
    const out = $(slider.out);
    const value = Math.round(state.profile[slider.key] * 100);
    if (input) input.value = String(value);
    if (out) out.textContent = `${value}%`;
  }
}

function useProfile(raw, baseId, displayName) {
  state.profile = sanitizeProfile(raw);
  state.baseId = PROFILES.some((p) => p.id === baseId) ? baseId : "linear";
  const name = displayName || state.profile.name;
  if (liveProfileName) liveProfileName.textContent = name;
  if (editorName) editorName.textContent = name;
  syncSliders();
  for (const card of profileCards) {
    card.setAttribute("aria-pressed", String(card.dataset.profile === state.baseId));
  }
  drawProfileWave();
  invalidateRender();
  updateEstimate();
}

function invalidateRender() {
  state.rendered = null;
  if (downloadBtn) downloadBtn.disabled = true;
  if (listenBtn) listenBtn.disabled = true;
}

function setTab(name, focus = false) {
  state.tab = name;
  for (const tab of tabs) {
    const active = tab.dataset.tab === name;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    if (active && focus) tab.focus();
  }
  for (const panel of panels) {
    panel.hidden = panel.dataset.panel !== name;
  }
  if (name === "switch") drawProfileWave();
  if (name === "render") {
    drawWave(waveCanvas, state.rendered ? state.rendered.peaks : []);
  }
  if (name === "presets") renderPresetList();
}

function updateEstimate() {
  if (!scriptInput || !renderStats) return;
  const track = scriptToKeystrokes(scriptInput.value, {
    cpm: Number(speedInput && speedInput.value),
    profile: state.profile,
    seed: state.seed,
  });
  if (!track.events.length) {
    renderStats.textContent = "대본을 입력하면 예상 길이가 표시됩니다.";
    return;
  }
  const mb = wavByteSize(Math.ceil(track.duration * SAMPLE_RATE)) / 1048576;
  renderStats.textContent = `예상 ${track.events.length}타 · ${formatDuration(
    track.duration
  )} · WAV 약 ${mb.toFixed(2)}MB${track.truncated ? " · 2000자까지만 반영" : ""}`;
}

function currentTrack() {
  return scriptToKeystrokes(scriptInput.value, {
    cpm: Number(speedInput.value),
    profile: state.profile,
    seed: state.seed,
  });
}

async function handleRender() {
  if (!scriptInput.value.trim()) {
    message(renderStatus, "대본을 입력해 주세요.", "error");
    return;
  }
  const track = currentTrack();
  if (!track.events.length) {
    message(renderStatus, "소리를 낼 수 있는 글자가 없습니다. 대본을 확인해 주세요.", "error");
    return;
  }
  if (track.duration > 120) {
    message(
      renderStatus,
      "대본이 너무 깁니다. 글자 수를 줄이거나 타속을 올려 2분 안으로 맞춰 주세요.",
      "error"
    );
    return;
  }
  renderBtn.disabled = true;
  message(renderStatus, "타건 트랙을 렌더링하는 중입니다…");
  const started = Date.now();
  try {
    const result = await renderTrack(state.profile, track.events, {
      sampleRate: SAMPLE_RATE,
      roomTone: roomTone.checked,
      duration: track.duration,
    });
    const peaks = waveformPeaks(result.samples, 180);
    state.rendered = { ...result, peaks };
    drawWave(waveCanvas, peaks);
    downloadBtn.disabled = false;
    listenBtn.disabled = false;
    const mb = wavByteSize(result.samples.length) / 1048576;
    renderStats.textContent = `${track.events.length}타 · ${formatDuration(
      result.duration
    )} · WAV 약 ${mb.toFixed(2)}MB${track.truncated ? " · 일부 잘림" : ""}`;
    message(
      renderStatus,
      `렌더 완료 (${Date.now() - started}ms). WAV로 내려받거나 미리 들어 보세요.`,
      "ok"
    );
  } catch (error) {
    state.rendered = null;
    downloadBtn.disabled = true;
    listenBtn.disabled = true;
    message(
      renderStatus,
      `렌더에 실패했습니다: ${error && error.message ? error.message : "알 수 없는 오류"}`,
      "error"
    );
  } finally {
    renderBtn.disabled = false;
  }
}

function handleDownload() {
  if (!state.rendered) {
    message(renderStatus, "먼저 타건 트랙을 렌더해 주세요.", "error");
    return;
  }
  try {
    const wav = encodeWav(state.rendered.samples, state.rendered.sampleRate);
    const blob = new Blob([wav], { type: "audio/wav" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `keystroke-foley-${state.baseId}.wav`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    message(
      renderStatus,
      `WAV 파일을 내려받았습니다 (${(wav.length / 1048576).toFixed(2)}MB).`,
      "ok"
    );
  } catch {
    message(renderStatus, "WAV 파일을 만들지 못했습니다. 다시 시도해 주세요.", "error");
  }
}

function loadPresets() {
  try {
    state.presets = parsePresets(localStorage.getItem(STORE_KEY) || "");
  } catch {
    state.presets = [];
  }
}

function persistPresets() {
  try {
    localStorage.setItem(
      STORE_KEY,
      JSON.stringify({ version: 1, presets: state.presets })
    );
    return true;
  } catch {
    return false;
  }
}

function renderPresetList() {
  if (!presetList) return;
  presetList.textContent = "";
  if (!state.presets.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent =
      "아직 저장한 프리셋이 없습니다. 스위치를 조정한 뒤 이름을 붙여 저장해 보세요.";
    presetList.append(empty);
    return;
  }
  for (const preset of state.presets) {
    const card = document.createElement("article");
    card.className = "preset-card";
    const head = document.createElement("div");
    head.className = "preset-head";
    const name = document.createElement("h3");
    name.className = "preset-name";
    name.textContent = preset.name;
    const meta = document.createElement("span");
    meta.className = "preset-meta";
    const p = preset.profile;
    meta.textContent = `톤 ${Math.round(p.tone * 100)} · 노이즈 ${Math.round(
      p.noise * 100
    )} · 볼륨 ${Math.round(p.gain * 100)}`;
    head.append(name, meta);

    const canvas = document.createElement("canvas");
    canvas.className = "wave";
    canvas.height = 54;
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", `${preset.name} 프리셋 파형 미리보기`);

    const actions = document.createElement("div");
    actions.className = "preset-actions";
    const load = document.createElement("button");
    load.type = "button";
    load.className = "btn btn-primary";
    load.textContent = "불러오기";
    load.addEventListener("click", () => {
      useProfile(preset.profile, preset.profile.id, preset.name);
      setTab("switch");
      message(profileStatus, `'${preset.name}' 프리셋을 불러왔습니다.`, "ok");
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn";
    remove.textContent = "삭제";
    remove.addEventListener("click", () => {
      state.presets = state.presets.filter((item) => item.id !== preset.id);
      const saved = persistPresets();
      renderPresetList();
      message(
        presetStatus,
        saved
          ? `'${preset.name}' 프리셋을 삭제했습니다.`
          : "삭제했지만 브라우저 저장 공간에 반영하지 못했습니다.",
        saved ? "ok" : "error"
      );
    });
    actions.append(load, remove);
    card.append(head, canvas, actions);
    presetList.append(card);
    drawWave(canvas, previewPeaks(p, 56, hashSeed(preset.id)), "#f0b429");
  }
}

function savePreset() {
  const name = presetName.value.trim();
  if (!name) {
    message(presetStatus, "프리셋 이름을 입력해 주세요.", "error");
    presetName.focus();
    return;
  }
  const preset = sanitizePreset({
    id: `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    createdAt: Date.now(),
    profile: state.profile,
  });
  if (!preset) {
    message(presetStatus, "이름을 확인해 주세요.", "error");
    return;
  }
  state.presets = [preset, ...state.presets.filter((item) => item.name !== name)].slice(0, 30);
  const saved = persistPresets();
  renderPresetList();
  message(
    presetStatus,
    saved
      ? `'${preset.name}' 프리셋을 저장했습니다. 같은 이름은 덮어씁니다.`
      : "브라우저 저장 공간에 저장하지 못했습니다. 시크릿 모드인지 확인해 주세요.",
    saved ? "ok" : "error"
  );
}

function playLive(velocity = 0.82, pitch = 1) {
  const ok = playKeystroke(state.profile, { velocity, pitch });
  if (!ok) {
    message(liveStatus, "이 브라우저에서는 오디오를 시작할 수 없습니다.", "error");
  }
}

function bindEvents() {
  for (const tab of tabs) {
    tab.addEventListener("click", () => setTab(tab.dataset.tab));
  }
  if (tabList) {
    tabList.addEventListener("keydown", (event) => {
      const order = tabs.map((tab) => tab.dataset.tab);
      const index = order.indexOf(state.tab);
      let next = null;
      if (event.key === "ArrowRight") next = order[(index + 1) % order.length];
      if (event.key === "ArrowLeft") next = order[(index - 1 + order.length) % order.length];
      if (event.key === "Home") next = order[0];
      if (event.key === "End") next = order[order.length - 1];
      if (next) {
        event.preventDefault();
        setTab(next, true);
      }
    });
  }

  for (const key of document.querySelectorAll("[data-key]")) {
    key.addEventListener("click", () => {
      const char = key.dataset.key;
      playLive(0.7 + Math.random() * 0.3, 0.96 + Math.random() * 0.08);
      if (liveInput && liveInput.value.length < Number(liveInput.maxLength || 500)) {
        liveInput.value += char;
      }
    });
  }

  if (liveInput) {
    liveInput.addEventListener("keydown", (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key.length === 1 || event.key === "Enter" || event.key === "Backspace") {
        playLive(0.7 + Math.random() * 0.3, 0.95 + Math.random() * 0.1);
      }
    });
  }

  for (const card of profileCards) {
    card.addEventListener("click", () => {
      const base = PROFILES.find((p) => p.id === card.dataset.profile) || PROFILES[0];
      useProfile(base, base.id, base.name);
      message(profileStatus, `'${base.name}' 기본 설정을 불러왔습니다.`, "ok");
    });
  }

  for (const slider of SLIDERS) {
    const input = $(slider.id);
    if (!input) continue;
    input.addEventListener("input", () => {
      state.profile[slider.key] = clamp(Number(input.value) / 100, 0, 1);
      const out = $(slider.out);
      if (out) out.textContent = `${input.value}%`;
      if (editorName) editorName.textContent = "직접 조정";
      if (liveProfileName) liveProfileName.textContent = "직접 조정";
      drawProfileWave();
      invalidateRender();
      updateEstimate();
      message(profileStatus, "설정을 조정했습니다. 프리셋으로 저장할 수 있습니다.");
    });
  }

  if ($("preview-btn")) {
    $("preview-btn").addEventListener("click", () => {
      const ok = playPreview(state.profile, 6);
      message(
        profileStatus,
        ok ? "미리 타건을 재생합니다." : "이 브라우저에서는 오디오를 시작할 수 없습니다.",
        ok ? "ok" : "error"
      );
    });
  }

  if ($("reset-btn")) {
    $("reset-btn").addEventListener("click", () => {
      const base = PROFILES.find((p) => p.id === state.baseId) || PROFILES[0];
      useProfile(base, base.id, base.name);
      message(profileStatus, `'${base.name}' 기본값으로 되돌렸습니다.`, "ok");
    });
  }

  if (speedInput) {
    speedInput.addEventListener("input", () => {
      if (speedOut) speedOut.textContent = `${speedInput.value}타/분`;
      invalidateRender();
      updateEstimate();
    });
  }

  if (scriptInput) {
    scriptInput.addEventListener("input", () => {
      invalidateRender();
      updateEstimate();
    });
  }

  if (roomTone) {
    roomTone.addEventListener("change", invalidateRender);
  }

  if (renderBtn) renderBtn.addEventListener("click", handleRender);
  if (downloadBtn) downloadBtn.addEventListener("click", handleDownload);
  if (listenBtn) {
    listenBtn.addEventListener("click", () => {
      if (!state.rendered) {
        message(renderStatus, "먼저 타건 트랙을 렌더해 주세요.", "error");
        return;
      }
      stopPlayback();
      const ok = playSamples(state.rendered.samples, state.rendered.sampleRate);
      message(
        renderStatus,
        ok ? "렌더된 타건 트랙을 재생합니다." : "오디오를 재생할 수 없습니다.",
        ok ? "ok" : "error"
      );
    });
  }

  if ($("save-preset-btn")) {
    $("save-preset-btn").addEventListener("click", savePreset);
  }
}

function init() {
  loadPresets();
  useProfile(PROFILES[0], PROFILES[0].id, PROFILES[0].name);
  if (speedOut) speedOut.textContent = `${speedInput.value}타/분`;
  renderPresetList();
  bindEvents();
  setTab("live");
  updateEstimate();
  drawWave(waveCanvas, []);
}

init();
