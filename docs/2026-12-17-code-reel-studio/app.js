import {
  ASPECTS,
  DEFAULT_SETTINGS,
  LIMITS,
  SAMPLE_CODE,
  durationMs,
  formatDuration,
  normalizeCode,
  parseSaved,
  serializeSaved,
  tokenize,
  validateCode,
  validateSettings,
} from "./logic.js";
import { drawScene } from "./render.js";
import { recordingSupported, startRecording } from "./export.js";

const STORAGE_KEY = "code-reel-studio:v1";
const ASPECT_SHORT = { wide: "16:9", square: "1:1", vertical: "9:16" };

const el = {
  code: document.getElementById("code-input"),
  codeError: document.getElementById("code-error"),
  charCount: document.getElementById("char-count"),
  language: document.getElementById("language-select"),
  theme: document.getElementById("theme-select"),
  fontSize: document.getElementById("font-size"),
  fontSizeValue: document.getElementById("font-size-value"),
  speed: document.getElementById("speed"),
  speedValue: document.getElementById("speed-value"),
  lineNumbers: document.getElementById("line-numbers"),
  durationEstimate: document.getElementById("duration-estimate"),
  sampleBtn: document.getElementById("sample-btn"),
  playBtn: document.getElementById("play-btn"),
  pauseBtn: document.getElementById("pause-btn"),
  resetBtn: document.getElementById("reset-btn"),
  exportBtn: document.getElementById("export-btn"),
  canvas: document.getElementById("preview-canvas"),
  emptyState: document.getElementById("empty-state"),
  aspectBadge: document.getElementById("aspect-badge"),
  status: document.getElementById("status"),
  metaLines: document.getElementById("meta-lines"),
  metaDuration: document.getElementById("meta-duration"),
  recordingNote: document.getElementById("recording-note"),
  storageNote: document.getElementById("storage-note"),
};
const aspectButtons = Array.from(document.querySelectorAll("#aspect-group button"));

const state = {
  code: "",
  settings: { ...DEFAULT_SETTINGS },
  mode: "idle",
  typedCount: 0,
  startedAt: 0,
  holdStart: 0,
  rafId: 0,
  exporting: false,
  recorder: null,
};

let saveTimer = 0;

function setStatus(message, kind = "") {
  el.status.textContent = message;
  el.status.className = "status" + (kind ? ` ${kind}` : "");
}

function showError(message) {
  el.codeError.textContent = message;
  el.codeError.hidden = false;
  setStatus(message, "error");
  el.code.focus();
}

function clearError() {
  el.codeError.hidden = true;
  el.codeError.textContent = "";
}

function updateAspectButtons() {
  for (const button of aspectButtons) {
    button.setAttribute("aria-pressed", button.dataset.aspect === state.settings.aspect ? "true" : "false");
  }
}

function applyControls() {
  el.language.value = state.settings.language;
  el.theme.value = state.settings.theme;
  el.fontSize.value = String(state.settings.fontSize);
  el.speed.value = String(state.settings.speed);
  el.lineNumbers.checked = state.settings.lineNumbers;
  el.fontSizeValue.textContent = String(state.settings.fontSize);
  el.speedValue.textContent = String(state.settings.speed);
  updateAspectButtons();
}

function readControls() {
  state.settings = validateSettings({
    ...state.settings,
    language: el.language.value,
    theme: el.theme.value,
    fontSize: el.fontSize.value,
    speed: el.speed.value,
    lineNumbers: el.lineNumbers.checked,
  });
  el.fontSizeValue.textContent = String(state.settings.fontSize);
  el.speedValue.textContent = String(state.settings.speed);
}

function updateAll() {
  const code = state.code;
  const lineCount = code.trim() ? tokenize(code, state.settings.language).length : 0;
  const estimate = formatDuration(durationMs(code, state.settings.speed));
  el.charCount.textContent = `${code.length}자`;
  el.durationEstimate.textContent = estimate;
  el.metaLines.textContent = `${lineCount}줄`;
  el.metaDuration.textContent = estimate;
  el.emptyState.hidden = code.trim().length > 0;
  el.aspectBadge.textContent = ASPECT_SHORT[state.settings.aspect];
  el.canvas.setAttribute(
    "aria-label",
    code.trim() ? `코드 ${lineCount}줄 타이핑 미리보기` : "코드 타이핑 미리보기 캔버스, 코드 없음",
  );
}

function draw() {
  const now = performance.now();
  drawScene(el.canvas, {
    code: state.code,
    language: state.settings.language,
    theme: state.settings.theme,
    aspect: state.settings.aspect,
    fontSize: state.settings.fontSize,
    lineNumbers: state.settings.lineNumbers,
    typedCount: state.typedCount,
    blinkMs: state.mode === "playing" ? now - state.startedAt : now,
  });
}

function stopLoop() {
  if (state.rafId) cancelAnimationFrame(state.rafId);
  state.rafId = 0;
}

function showFullPreview() {
  stopLoop();
  state.mode = "idle";
  state.typedCount = normalizeCode(state.code).length;
  state.holdStart = 0;
}

function setBusy(busy) {
  const controls = [
    el.code, el.language, el.theme, el.fontSize, el.speed, el.lineNumbers,
    el.sampleBtn, el.playBtn, el.pauseBtn, el.resetBtn, el.exportBtn,
    ...aspectButtons,
  ];
  for (const node of controls) node.disabled = busy;
}

function finishPlayback() {
  stopLoop();
  state.mode = "idle";
  state.typedCount = normalizeCode(state.code).length;
  state.holdStart = 0;
  draw();
  if (state.exporting) {
    const recorder = state.recorder;
    state.recorder = null;
    state.exporting = false;
    el.recordingNote.hidden = true;
    setStatus("영상 파일을 마무리하는 중입니다.", "");
    if (recorder) recorder.stop();
  } else {
    setStatus("재생이 끝났습니다.", "ok");
  }
}

function loop() {
  if (state.mode !== "playing") return;
  const now = performance.now();
  const total = normalizeCode(state.code).length;
  const elapsed = now - state.startedAt;
  state.typedCount = Math.min(total, Math.floor((elapsed / 1000) * state.settings.speed));
  draw();
  if (state.typedCount >= total) {
    if (!state.holdStart) state.holdStart = now;
    if (now - state.holdStart >= LIMITS.holdMs) {
      finishPlayback();
      return;
    }
  } else {
    state.holdStart = 0;
  }
  state.rafId = requestAnimationFrame(loop);
}

function startPlayback() {
  if (state.exporting) {
    setStatus("영상 저장이 끝날 때까지 기다려 주세요.", "error");
    return;
  }
  const check = validateCode(state.code);
  if (!check.ok) {
    showError(check.message);
    return;
  }
  clearError();
  const total = normalizeCode(state.code).length;
  if (state.mode !== "paused" || state.typedCount >= total) state.typedCount = 0;
  state.mode = "playing";
  state.holdStart = 0;
  state.startedAt = performance.now() - (state.typedCount / state.settings.speed) * 1000;
  setStatus("타이핑을 재생합니다.", "ok");
  draw();
  loop();
}

function pausePlayback() {
  if (state.exporting) {
    setStatus("영상 저장 중에는 일시정지할 수 없습니다.", "error");
    return;
  }
  if (state.mode !== "playing") {
    setStatus("재생 중일 때만 일시정지할 수 있습니다.", "");
    return;
  }
  stopLoop();
  state.mode = "paused";
  state.holdStart = 0;
  draw();
  setStatus("일시정지했습니다. 재생을 누르면 이어집니다.", "");
}

function resetPlayback() {
  if (state.exporting) {
    setStatus("영상 저장 중에는 처음으로 돌아갈 수 없습니다.", "error");
    return;
  }
  stopLoop();
  state.mode = "idle";
  state.typedCount = 0;
  state.holdStart = 0;
  draw();
  setStatus("처음 위치로 돌아갔습니다. 재생을 눌러 주세요.", "");
}

function exportVideo() {
  if (state.exporting) {
    setStatus("이미 녹화 중입니다.", "error");
    return;
  }
  const check = validateCode(state.code);
  if (!check.ok) {
    showError(check.message);
    return;
  }
  const estimate = durationMs(state.code, state.settings.speed);
  if (estimate > 180000) {
    showError("영상이 3분을 넘습니다. 타이핑 속도를 높이거나 코드를 줄여 주세요.");
    return;
  }
  if (!recordingSupported()) {
    showError("이 브라우저는 WebM 녹화를 지원하지 않습니다. 최신 Chrome이나 Edge에서 시도해 주세요.");
    return;
  }
  clearError();
  stopLoop();
  state.typedCount = 0;
  state.mode = "playing";
  state.holdStart = 0;
  state.startedAt = performance.now();
  state.exporting = true;
  el.recordingNote.hidden = false;
  setBusy(true);
  draw();
  const handle = startRecording(el.canvas, {
    onDone: () => {
      state.exporting = false;
      state.recorder = null;
      el.recordingNote.hidden = true;
      setBusy(false);
      setStatus("WebM 파일을 내려받았습니다.", "ok");
    },
    onError: (message) => {
      state.exporting = false;
      state.recorder = null;
      el.recordingNote.hidden = true;
      stopLoop();
      setBusy(false);
      showFullPreview();
      draw();
      setStatus(message, "error");
    },
  });
  if (!handle) {
    state.exporting = false;
    el.recordingNote.hidden = true;
    setBusy(false);
    showFullPreview();
    draw();
    return;
  }
  state.recorder = handle;
  setStatus("녹화를 시작했습니다. 타이핑이 끝나면 자동으로 저장됩니다.", "ok");
  loop();
}

function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, serializeSaved(state.code, state.settings));
      el.storageNote.textContent = "자동 저장 켜짐";
    } catch {
      el.storageNote.textContent = "자동 저장 꺼짐";
    }
  }, 400);
}

function onCodeInput() {
  state.code = el.code.value;
  showFullPreview();
  clearError();
  updateAll();
  draw();
  saveSoon();
}

function onSettingChange() {
  if (state.exporting) return;
  readControls();
  updateAspectButtons();
  showFullPreview();
  updateAll();
  draw();
  saveSoon();
}

function onAspectClick(aspect) {
  if (state.exporting || !ASPECTS[aspect]) return;
  state.settings.aspect = aspect;
  updateAspectButtons();
  showFullPreview();
  updateAll();
  draw();
  saveSoon();
}

function loadSample() {
  if (state.exporting) return;
  state.code = SAMPLE_CODE;
  state.settings.language = "javascript";
  el.code.value = SAMPLE_CODE;
  el.language.value = "javascript";
  showFullPreview();
  clearError();
  updateAll();
  draw();
  saveSoon();
  setStatus("예제 코드를 넣었습니다. 재생을 눌러 보세요.", "ok");
  el.code.focus();
}

function bindEvents() {
  el.code.addEventListener("input", onCodeInput);
  el.code.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      startPlayback();
    }
  });
  el.language.addEventListener("change", onSettingChange);
  el.theme.addEventListener("change", onSettingChange);
  el.fontSize.addEventListener("input", onSettingChange);
  el.speed.addEventListener("input", onSettingChange);
  el.lineNumbers.addEventListener("change", onSettingChange);
  for (const button of aspectButtons) {
    button.addEventListener("click", () => onAspectClick(button.dataset.aspect));
  }
  el.sampleBtn.addEventListener("click", loadSample);
  el.playBtn.addEventListener("click", startPlayback);
  el.pauseBtn.addEventListener("click", pausePlayback);
  el.resetBtn.addEventListener("click", resetPlayback);
  el.exportBtn.addEventListener("click", exportVideo);
}

function init() {
  let saved = null;
  try {
    saved = parseSaved(localStorage.getItem(STORAGE_KEY));
  } catch {
    el.storageNote.textContent = "자동 저장 꺼짐";
  }
  if (saved) {
    state.code = saved.code;
    state.settings = saved.settings;
  }
  el.code.value = state.code;
  applyControls();
  state.typedCount = normalizeCode(state.code).length;
  updateAll();
  draw();
  bindEvents();
  if (saved && saved.code.trim()) {
    setStatus("저장된 코드와 설정을 불러왔습니다.", "ok");
  }
  window.setInterval(() => {
    if (state.mode !== "playing" && state.code.trim()) draw();
  }, 530);
}

init();
