// app.js — 화면(DOM)과 엔진을 연결한다. 계산·검증 로직은 logic.js / state.js의 순수 함수를 쓴다.
import {
  DEFAULT_SETTINGS, LIMITS, SETTING_KEYS, clamp, encodeWav, formatTime, processStereo, sameSettings, sanitizeSettings, wavFileName,
} from './logic.js';
import {
  MAX_PRESETS, PREVIEW_SECONDS, QUICK_PRESETS, STORAGE_KEYS, buildExportPlan, describeSettings, formatDb, isValidLicense,
  normalizeLicense, removePreset, upsertPreset, validateStoredPresets,
} from './state.js';
import { MAX_FILE_BYTES, createEngine } from './engine.js';

const $ = (id) => document.getElementById(id);

const els = {
  fileInput: $('fileInput'), dropZone: $('dropZone'), dropTitle: $('dropTitle'), fileInfo: $('fileInfo'),
  fileStatus: $('fileStatus'), fileError: $('fileError'),
  playBtn: $('playBtn'), playLabel: $('playLabel'), backBtn: $('backBtn'), fwdBtn: $('fwdBtn'),
  abBtn: $('abBtn'), abLabel: $('abLabel'), audioMsg: $('audioMsg'),
  curTime: $('curTime'), durTime: $('durTime'), sourceBadge: $('sourceBadge'),
  waveWrap: $('waveWrap'), wave: $('wave'), waveEmpty: $('waveEmpty'),
  loopStartBtn: $('loopStartBtn'), loopEndBtn: $('loopEndBtn'), loopToggle: $('loopToggle'),
  loopClearBtn: $('loopClearBtn'), loopInfo: $('loopInfo'),
  quickRow: $('quickRow'), resetBtn: $('resetBtn'), mixSummary: $('mixSummary'), clipMsg: $('clipMsg'),
  presetName: $('presetName'), savePresetBtn: $('savePresetBtn'), presetMsg: $('presetMsg'),
  presetList: $('presetList'), presetEmpty: $('presetEmpty'),
  exportPill: $('exportPill'), exportHint: $('exportHint'), exportRange: $('exportRange'),
  exportBtn: $('exportBtn'), exportMsg: $('exportMsg'),
  licenseBox: $('licenseBox'), licenseInput: $('licenseInput'), licenseBtn: $('licenseBtn'),
  licenseMsg: $('licenseMsg'), licenseClearBtn: $('licenseClearBtn'),
};
const inputs = {};
const outputs = {};
for (const key of SETTING_KEYS) {
  inputs[key] = $(key);
  outputs[key] = $(`${key}Out`);
}

let engine = null;
const ui = { presets: [], unlocked: false, exporting: false, pending: null, settingsTimer: 0 };

const COLORS = {
  ghost: 'rgba(148, 163, 184, 0.32)', wet: '#5eead4', dry: '#fbbf24', playhead: '#f8fafc',
  loopOn: 'rgba(251, 191, 36, 0.15)', loopOff: 'rgba(251, 191, 36, 0.06)', loopEdge: 'rgba(251, 191, 36, 0.85)',
};

// ---------- 저장소 (실패해도 앱은 계속 동작) ----------
function storageGet(key) { try { return window.localStorage.getItem(key); } catch { return null; } }
function storageSet(key, value) { try { window.localStorage.setItem(key, value); return true; } catch { return false; } }
function storageRemove(key) { try { window.localStorage.removeItem(key); } catch { /* 무시 */ } }

function loadInitialSettings() {
  try { return sanitizeSettings(JSON.parse(storageGet(STORAGE_KEYS.settings) || 'null')); } catch { return { ...DEFAULT_SETTINGS }; }
}
function loadInitialPresets() {
  try { return validateStoredPresets(JSON.parse(storageGet(STORAGE_KEYS.presets) || '[]')); } catch { return []; }
}
function persistSettings() {
  // 저장소를 못 쓰는 환경(시크릿 모드 등)이어도 화면 동작은 그대로 유지한다.
  storageSet(STORAGE_KEYS.settings, JSON.stringify(sanitizeSettings(engine.state.settings)));
}
function persistPresets() {
  return storageSet(STORAGE_KEYS.presets, JSON.stringify(ui.presets));
}

// ---------- 공통 UI ----------
function setMsg(el, text, tone = 'info') {
  el.classList.remove('ok', 'error', 'info');
  if (!text) { el.textContent = ''; el.hidden = true; return; }
  el.textContent = text;
  el.hidden = false;
  el.classList.add(tone);
}

function metaLabel(meta) {
  const mb = meta.size / 1024 / 1024;
  const khz = Math.round(meta.sampleRate / 100) / 10;
  const size = mb >= 0.1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(meta.size / 1024))} KB`;
  const parts = [meta.name, `길이 ${formatTime(meta.duration)}`, `${khz} kHz`, size];
  if (meta.channels === 1) parts.push('모노 원본 → 좌우 동일하게 처리');
  return `${parts.join(' · ')}${meta.clipped ? ' · 출력이 0 dBFS에 닿아요' : ''}`;
}

function outputLabel(key, value) {
  const db = formatDb(value);
  if ((key === 'centerDb' || key === 'sideDb') && value <= -24) return `${db} · 거의 제거`;
  if ((key === 'centerDb' || key === 'sideDb') && value >= 3) return `${db} · 강조`;
  return db;
}

function reflectSettings(raw) {
  const s = sanitizeSettings(raw);
  const st = engine.state;
  for (const key of SETTING_KEYS) {
    if (Number(inputs[key].value) !== s[key]) inputs[key].value = String(s[key]);
    outputs[key].textContent = outputLabel(key, s[key]);
  }
  for (const chip of els.quickRow.querySelectorAll('button[data-quick]')) {
    const q = QUICK_PRESETS.find((item) => item.id === chip.dataset.quick);
    chip.setAttribute('aria-pressed', String(!!q && sameSettings(q.settings, s)));
  }
  els.mixSummary.textContent = `현재 설정 · ${describeSettings(s)}`;
  const showClip = st.clipped && sameSettings(st.settings, s);
  els.clipMsg.hidden = !showClip;
  els.clipMsg.textContent = showClip ? '출력이 0 dBFS에 닿아 일부 구간이 잘릴 수 있어요. ‘출력 게인’을 낮추거나 ‘가운데’를 조금 줄여 보세요.' : '';
}

function syncSettingsForm() {
  reflectSettings(engine.state.settings);
}

function syncLoopInfo(loop) {
  const st = engine.state;
  let text = '';
  let tone = '';
  if (!engine.hasAudio()) {
    text = '재생 중 원하는 지점에서 ‘시작점 지정’과 ‘끝점 지정’을 누르면 그 구간을 반복할 수 있어요.';
  } else if (st.loop.start == null && st.loop.end == null) {
    text = '루프 구간이 없습니다. 파형을 눌러 이동한 뒤 ‘시작점 지정’ → ‘끝점 지정’ 순서로 정하세요.';
  } else if (st.loop.start == null) {
    text = `끝점 ${formatTime(st.loop.end)} · 시작점을 지정해 주세요.`;
  } else if (st.loop.end == null) {
    text = `시작점 ${formatTime(st.loop.start)} · 이제 끝점을 지정해 주세요.`;
  } else if (!loop.valid) {
    text = `끝점은 시작점보다 0.5초 이상 뒤여야 해요. (시작 ${formatTime(st.loop.start)} · 끝 ${formatTime(st.loop.end)})`;
    tone = 'error';
  } else {
    const length = Math.round((loop.end - loop.start) * 10) / 10;
    text = `루프 구간 ${formatTime(loop.start)}–${formatTime(loop.end)} (${length}초) · ${st.loopOn ? '켜짐 — 재생하면 이 구간을 반복해요' : '꺼짐 — ‘루프’ 버튼으로 켤 수 있어요'}`;
    tone = st.loopOn ? 'ok' : '';
  }
  els.loopInfo.textContent = text;
  els.loopInfo.dataset.tone = tone;
}

function syncTransport() {
  const st = engine.state;
  const has = engine.hasAudio();
  const busy = st.busy;

  els.playBtn.disabled = !has;
  els.playBtn.setAttribute('aria-pressed', String(st.playing));
  els.playLabel.textContent = st.playing ? '일시정지' : '재생';
  els.backBtn.disabled = !has;
  els.fwdBtn.disabled = !has;
  els.abBtn.disabled = !has;
  els.abBtn.setAttribute('aria-pressed', String(st.bypass));
  els.abLabel.textContent = st.bypass ? '원음 듣는 중' : 'A/B 원음 듣기';
  els.sourceBadge.hidden = !has;
  els.sourceBadge.textContent = st.bypass ? '원음 (A/B)' : '처리음';
  els.sourceBadge.dataset.mode = st.bypass ? 'dry' : 'wet';
  els.durTime.textContent = has ? formatTime(st.duration) : '0:00';
  els.fileInput.disabled = busy;

  const loop = engine.activeLoop();
  els.loopStartBtn.disabled = !has;
  els.loopEndBtn.disabled = !has;
  els.loopToggle.disabled = !has || !loop.valid;
  els.loopToggle.setAttribute('aria-pressed', String(!!loop.valid && st.loopOn));
  els.loopClearBtn.disabled = !has || (st.loop.start == null && st.loop.end == null);
  syncLoopInfo(loop);

  const pos = engine.position();
  const dur = has ? st.duration : 0;
  els.curTime.textContent = formatTime(pos);
  els.wave.tabIndex = has ? 0 : -1;
  els.wave.setAttribute('aria-disabled', String(!has));
  els.wave.setAttribute('aria-valuemax', String(dur));
  els.wave.setAttribute('aria-valuenow', String(pos));
  els.wave.setAttribute('aria-valuetext', has
    ? `${formatTime(pos)} / ${formatTime(dur)}${loop.valid && st.loopOn ? ` · 루프 ${formatTime(loop.start)}~${formatTime(loop.end)}` : ''}`
    : '불러온 음원 없음');
  els.waveWrap.classList.toggle('is-empty', !has);
  els.waveEmpty.hidden = has;
  els.dropTitle.textContent = has ? '다른 파일 고르기' : 'MP3 · WAV · OGG 파일 고르기';

  els.exportBtn.disabled = !has || busy || ui.exporting;
  if (!ui.exporting) els.exportBtn.textContent = exportLabel(has ? exportPlan() : null);
  drawWaveform();
}

// ---------- 파형 캔버스 ----------
function drawPeaks(g, peaks, width, height, color) {
  const n = peaks.length;
  if (!n) return;
  const mid = height / 2;
  const scale = height / 2 - 5;
  const barWidth = Math.max(1, width / n - 0.6);
  g.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const x = (i / n) * width;
    const half = Math.max(0.75, Math.min(1, peaks[i]) * scale);
    g.fillRect(x, mid - half, barWidth, half * 2);
  }
}

function drawWaveform() {
  const st = engine ? engine.state : null;
  const canvas = els.wave;
  const width = Math.max(1, Math.round(els.waveWrap.clientWidth));
  const height = Math.max(1, Math.round(els.waveWrap.clientHeight));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pxW = Math.round(width * dpr);
  const pxH = Math.round(height * dpr);
  if (canvas.width !== pxW || canvas.height !== pxH) { canvas.width = pxW; canvas.height = pxH; }
  const g = canvas.getContext('2d');
  if (!g) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, width, height);
  if (!engine || !st || !engine.hasAudio() || !st.peaksOriginal) return;

  const dur = st.duration;
  const loop = engine.activeLoop();
  if (loop.valid) {
    const x1 = clamp((loop.start / dur) * width, 0, width);
    const x2 = clamp((loop.end / dur) * width, 0, width);
    g.fillStyle = st.loopOn ? COLORS.loopOn : COLORS.loopOff;
    g.fillRect(x1, 0, Math.max(2, x2 - x1), height);
    g.fillStyle = COLORS.loopEdge;
    g.fillRect(clamp(x1 - 1, 0, width - 2), 0, 2, height);
    g.fillRect(clamp(x2 - 1, 0, width - 2), 0, 2, height);
  }
  drawPeaks(g, st.peaksOriginal, width, height, COLORS.ghost);
  drawPeaks(g, st.peaksProcessed || st.peaksOriginal, width, height, st.bypass ? COLORS.dry : COLORS.wet);

  const x = clamp(dur > 0 ? engine.position() / dur : 0, 0, 1) * width;
  g.fillStyle = COLORS.playhead;
  g.fillRect(clamp(x - 1, 0, width - 2), 0, 2, height);
  g.beginPath();
  g.moveTo(x - 5, 0);
  g.lineTo(x + 5, 0);
  g.lineTo(x, 7);
  g.closePath();
  g.fill();
}

// ---------- 엔진 이벤트 ----------
function onEngineChange(reason) {
  if (!engine) return;
  if (reason === 'tick') { syncTransport(); return; }
  if (reason === 'settings') { syncSettingsForm(); syncTransport(); return; }
  if (reason === 'busy') { syncTransport(); syncExport(); return; }
  if (reason === 'loop' || reason === 'transport') { syncTransport(); syncExport(); return; }
  syncAll();
}

function syncAll() {
  syncSettingsForm();
  syncTransport();
  syncExport();
  syncLicense();
}

function togglePlaySafely() {
  setMsg(els.audioMsg, '', 'error');
  Promise.resolve().then(() => engine.togglePlay()).catch(() => {
    setMsg(els.audioMsg, '재생을 시작하지 못했어요. 화면을 한 번 누른 뒤 다시 시도하거나 페이지를 새로고침해 주세요.', 'error');
  });
}

// ---------- 1. 파일 불러오기 ----------
async function handleFile(file) {
  if (!file) return;
  if (!(window.AudioContext || window.webkitAudioContext)) {
    setMsg(els.fileError, '이 브라우저는 Web Audio를 지원하지 않아 음원을 재생·처리할 수 없어요. 최신 Chrome·Edge·Firefox·Safari에서 열어 주세요.', 'error');
    return;
  }
  setMsg(els.fileError, '', 'error');
  setMsg(els.audioMsg, '', 'error');
  setMsg(els.fileStatus, `‘${file.name}’ 분석 중… 파일이 크면 몇 초 걸릴 수 있어요.`, 'info');
  const result = await engine.loadFile(file);
  if (result.ok) {
    const meta = result.meta;
    els.fileInfo.textContent = metaLabel(meta);
    els.fileInfo.hidden = false;
    setMsg(els.fileStatus, `‘${meta.name}’을(를) 불러왔어요. 재생하거나 슬라이더로 소리를 다듬어 보세요.`, 'ok');
    return;
  }
  if (result.error === 'stale') return;
  if (result.error === 'busy') {
    setMsg(els.fileStatus, '', 'info');
    setMsg(els.fileError, '앞선 파일을 아직 분석하고 있어요. 잠시 후 다시 시도해 주세요.', 'error');
    return;
  }
  setMsg(els.fileStatus, '', 'info');
  if (result.error === 'empty-file') {
    setMsg(els.fileError, '파일이 비어 있어요. 다른 파일을 골라 주세요.', 'error');
  } else if (result.error === 'too-large') {
    setMsg(els.fileError, `파일이 너무 커요. 최대 ${Math.round(MAX_FILE_BYTES / 1024 / 1024)}MB까지 불러올 수 있어요.`, 'error');
  } else {
    setMsg(els.fileError, '이 파일은 열 수 없어요. MP3·WAV·OGG 파일인지, 파일이 손상되지 않았는지 확인해 주세요. 브라우저가 지원하지 않는 형식(일부 FLAC·M4A·AAC 등)일 수도 있어요.', 'error');
  }
}

function bindFile() {
  els.fileInput.addEventListener('change', () => {
    const file = els.fileInput.files && els.fileInput.files[0];
    els.fileInput.value = '';
    if (file) handleFile(file);
  });
  for (const type of ['dragenter', 'dragover']) {
    els.dropZone.addEventListener(type, (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      els.dropZone.classList.add('drag-over');
    });
  }
  els.dropZone.addEventListener('dragleave', (ev) => {
    if (ev.relatedTarget && els.dropZone.contains(ev.relatedTarget)) return;
    els.dropZone.classList.remove('drag-over');
  });
  els.dropZone.addEventListener('drop', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    els.dropZone.classList.remove('drag-over');
    const files = ev.dataTransfer ? ev.dataTransfer.files : null;
    if (files && files.length) handleFile(files[0]);
  });
  window.addEventListener('dragover', (ev) => ev.preventDefault());
  window.addEventListener('drop', (ev) => ev.preventDefault());
}

// ---------- 2. 재생 · 파형 · 루프 ----------
function bindTransport() {
  els.playBtn.addEventListener('click', togglePlaySafely);
  els.backBtn.addEventListener('click', () => engine.seekBy(-5));
  els.fwdBtn.addEventListener('click', () => engine.seekBy(5));
  els.abBtn.addEventListener('click', () => engine.setBypass(!engine.state.bypass));
}

function bindLoop() {
  els.loopStartBtn.addEventListener('click', () => engine.setLoopStart());
  els.loopEndBtn.addEventListener('click', () => engine.setLoopEnd());
  els.loopToggle.addEventListener('click', () => engine.toggleLoop());
  els.loopClearBtn.addEventListener('click', () => engine.clearLoop());
}

function bindWaveform() {
  const canvas = els.wave;
  const seekFromPointer = (ev) => {
    if (!engine.hasAudio()) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = clamp((ev.clientX - rect.left) / rect.width, 0, 1);
    engine.seek(ratio * engine.state.duration);
  };
  let dragging = false;
  canvas.addEventListener('pointerdown', (ev) => {
    if (!engine.hasAudio()) return;
    if (ev.button != null && ev.button !== 0) return;
    dragging = true;
    try { canvas.setPointerCapture(ev.pointerId); } catch { /* 무시 */ }
    try { canvas.focus({ preventScroll: true }); } catch { /* 무시 */ }
    seekFromPointer(ev);
    ev.preventDefault();
  });
  canvas.addEventListener('pointermove', (ev) => { if (dragging) seekFromPointer(ev); });
  const endDrag = (ev) => {
    dragging = false;
    if (ev && ev.pointerId != null) { try { canvas.releasePointerCapture(ev.pointerId); } catch { /* 무시 */ } }
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('lostpointercapture', () => { dragging = false; });
  canvas.addEventListener('keydown', (ev) => {
    if (!engine.hasAudio() || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const step = ev.shiftKey ? 10 : 2;
    let handled = true;
    switch (ev.key) {
      case 'ArrowLeft': case 'ArrowDown': engine.seekBy(-step); break;
      case 'ArrowRight': case 'ArrowUp': engine.seekBy(step); break;
      case 'Home': engine.seek(0); break;
      case 'End': engine.seek(engine.state.duration); break;
      case ' ': case 'Spacebar': case 'Enter': togglePlaySafely(); break;
      default: handled = false;
    }
    if (handled) ev.preventDefault();
  });
}

// ---------- 3. 소리 다듬기 ----------
function applyLimitsToInputs() {
  for (const key of SETTING_KEYS) {
    const [min, max] = LIMITS[key];
    inputs[key].min = String(min);
    inputs[key].max = String(max);
    inputs[key].step = '0.5';
  }
}

function currentSettings() {
  return ui.pending || engine.state.settings;
}

function applySettings(next) {
  clearTimeout(ui.settingsTimer);
  ui.settingsTimer = 0;
  ui.pending = null;
  const clean = sanitizeSettings(next);
  engine.setSettings(clean);
  reflectSettings(clean);
  persistSettings();
}

function flushSettings() {
  clearTimeout(ui.settingsTimer);
  ui.settingsTimer = 0;
  if (!ui.pending) return;
  const next = ui.pending;
  ui.pending = null;
  engine.setSettings(next);
  reflectSettings(engine.state.settings);
  persistSettings();
}

// 슬라이더를 끄는 동안에는 라벨을 즉시 바꾸고, 처리는 잠깐 모아서 실행한다.
function onSettingEvent(ev) {
  const key = ev.target && ev.target.dataset ? ev.target.dataset.setting : null;
  if (!key || !inputs[key]) return;
  const value = Number(ev.target.value);
  if (!Number.isFinite(value)) return;
  const next = sanitizeSettings({ ...currentSettings(), [key]: value });
  ui.pending = next;
  reflectSettings(next);
  clearTimeout(ui.settingsTimer);
  if (ev.type === 'change') flushSettings();
  else ui.settingsTimer = setTimeout(flushSettings, 140);
}

function buildQuickChips() {
  els.quickRow.textContent = '';
  for (const q of QUICK_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip';
    btn.dataset.quick = q.id;
    btn.setAttribute('aria-pressed', 'false');
    const name = document.createElement('strong');
    name.textContent = q.name;
    const hint = document.createElement('span');
    hint.textContent = q.hint;
    btn.append(name, hint);
    btn.addEventListener('click', () => applySettings(q.settings));
    els.quickRow.append(btn);
  }
}

function bindSettings() {
  applyLimitsToInputs();
  for (const key of SETTING_KEYS) {
    inputs[key].addEventListener('input', onSettingEvent);
    inputs[key].addEventListener('change', onSettingEvent);
  }
  els.resetBtn.addEventListener('click', () => applySettings(DEFAULT_SETTINGS));
}

// ---------- 4. 프리셋 ----------
function makeId() {
  try {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
  } catch { /* 아래 대체 ID 사용 */ }
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function renderPresets() {
  els.presetList.textContent = '';
  els.presetEmpty.hidden = ui.presets.length > 0;
  for (const preset of ui.presets) {
    const li = document.createElement('li');
    li.className = 'preset-item';
    const meta = document.createElement('div');
    meta.className = 'preset-meta';
    const name = document.createElement('span');
    name.className = 'preset-name';
    name.textContent = preset.name;
    const desc = document.createElement('span');
    desc.className = 'preset-desc';
    desc.textContent = describeSettings(preset.settings);
    meta.append(name, desc);
    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'btn small';
    applyBtn.textContent = '불러오기';
    applyBtn.dataset.action = 'apply';
    applyBtn.dataset.id = preset.id;
    applyBtn.setAttribute('aria-label', `프리셋 ${preset.name} 불러오기`);
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn small ghost';
    delBtn.textContent = '삭제';
    delBtn.dataset.action = 'delete';
    delBtn.dataset.id = preset.id;
    delBtn.setAttribute('aria-label', `프리셋 ${preset.name} 삭제`);
    li.append(meta, applyBtn, delBtn);
    els.presetList.append(li);
  }
}

function savePreset() {
  flushSettings();
  const res = upsertPreset(ui.presets, { id: makeId(), name: els.presetName.value, settings: engine.state.settings });
  if (!res.ok) {
    if (res.error === 'name') setMsg(els.presetMsg, '프리셋 이름을 먼저 입력해 주세요. (최대 24자)', 'error');
    else if (res.error === 'full') setMsg(els.presetMsg, `프리셋은 최대 ${MAX_PRESETS}개까지 저장할 수 있어요. 하나를 삭제한 뒤 다시 저장해 주세요.`, 'error');
    else setMsg(els.presetMsg, '프리셋을 저장하지 못했어요. 다른 이름으로 다시 시도해 주세요.', 'error');
    return;
  }
  ui.presets = res.list;
  const stored = persistPresets();
  renderPresets();
  els.presetName.value = '';
  const what = res.replaced
    ? `같은 이름의 ‘${res.preset.name}’ 프리셋을 지금 설정으로 덮어썼어요.`
    : `‘${res.preset.name}’ 프리셋을 저장했어요.`;
  if (stored) setMsg(els.presetMsg, what, 'ok');
  else setMsg(els.presetMsg, `${what} 다만 브라우저 저장소를 쓸 수 없어 이 화면을 닫으면 사라집니다.`, 'info');
}

function bindPresets() {
  els.savePresetBtn.addEventListener('click', savePreset);
  els.presetName.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); savePreset(); }
  });
  els.presetList.addEventListener('click', (ev) => {
    const btn = ev.target && ev.target.closest ? ev.target.closest('button[data-action]') : null;
    if (!btn || !els.presetList.contains(btn)) return;
    const preset = ui.presets.find((item) => item.id === btn.dataset.id);
    if (!preset) return;
    if (btn.dataset.action === 'apply') {
      applySettings(preset.settings);
      setMsg(els.presetMsg, `‘${preset.name}’ 프리셋을 불러왔어요. ${describeSettings(preset.settings)}`, 'ok');
    } else if (btn.dataset.action === 'delete') {
      ui.presets = removePreset(ui.presets, preset.id);
      persistPresets();
      renderPresets();
      setMsg(els.presetMsg, `‘${preset.name}’ 프리셋을 삭제했어요.`, 'info');
    }
  });
}

// ---------- 5. WAV 내보내기 ----------
function exportPlan() {
  const st = engine.state;
  const loop = st.loopOn ? engine.activeLoop() : null;
  return buildExportPlan({ duration: st.duration, unlocked: ui.unlocked, loop, position: engine.position() });
}

function exportLabel(plan) {
  if (!plan || !plan.ok) return ui.unlocked ? '전체 WAV 내보내기' : `미리보기 WAV 내보내기 (최대 ${PREVIEW_SECONDS}초)`;
  if (!plan.limited) return `WAV 내보내기 (${formatTime(plan.seconds)})`;
  return `미리보기 WAV 내보내기 (${formatTime(plan.seconds)})`;
}

function syncExport() {
  const st = engine.state;
  const has = engine.hasAudio();
  els.exportPill.textContent = ui.unlocked ? '전체 길이 사용 가능' : '무료 미리보기';
  els.exportPill.classList.toggle('unlocked', ui.unlocked);
  els.exportHint.textContent = ui.unlocked
    ? `잠금이 해제되어 곡 전체를 WAV로 내보낼 수 있어요. 루프가 켜져 있으면 곡 전체 대신 그 루프 구간만 저장합니다. (최대 ${PREVIEW_SECONDS}초 제한 없음)`
    : `무료 모드에서는 한 번에 최대 ${PREVIEW_SECONDS}초까지 WAV로 저장해요. ${PREVIEW_SECONDS}초 이하 곡은 전체가 저장되고, 곡이 길면 루프가 켜져 있을 때 그 시작점부터 최대 ${PREVIEW_SECONDS}초를 저장합니다.`;
  let rangeText = '';
  if (has) {
    const plan = exportPlan();
    if (plan.ok) {
      rangeText = plan.limited
        ? `내보낼 구간: ${formatTime(plan.start)} ~ ${formatTime(plan.end)} (약 ${Math.max(1, Math.round(plan.seconds))}초, 미리보기)`
        : `내보낼 구간: ${plan.start > 0 ? formatTime(plan.start) : '처음'} ~ ${plan.end < st.duration ? formatTime(plan.end) : '끝'} (${formatTime(plan.seconds)})`;
    }
  }
  els.exportRange.textContent = rangeText;
  els.exportRange.hidden = !rangeText;
  if (!ui.exporting) els.exportBtn.textContent = exportLabel(has ? exportPlan() : null);
}

async function exportWav() {
  if (ui.exporting || !engine.hasAudio()) return;
  flushSettings();
  const st = engine.state;
  if (st.busy) return;
  const plan = exportPlan();
  if (!plan.ok) {
    setMsg(els.exportMsg, '먼저 음원을 불러와 주세요.', 'error');
    return;
  }
  ui.exporting = true;
  setMsg(els.exportMsg, 'WAV 파일을 만들고 있어요… 잠시만 기다려 주세요.', 'info');
  syncTransport();
  await new Promise((resolve) => setTimeout(resolve, 30));
  try {
    const sr = st.sampleRate;
    const startFrame = clamp(Math.floor(plan.start * sr), 0, st.left.length);
    const endFrame = clamp(Math.floor(plan.end * sr), startFrame, st.left.length);
    const processed = processStereo(st.left, st.right, sr, st.settings, { start: startFrame, end: endFrame });
    const bytes = encodeWav(processed.left, processed.right, sr);
    const blob = new Blob([bytes], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const filename = wavFileName(st.fileName, plan.limited);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    if (plan.limited) {
      setMsg(els.exportMsg, `‘${filename}’을(를) 저장했어요. ${formatTime(plan.start)}~${formatTime(plan.end)} 미리보기예요. 전체 길이는 아래 ‘오프라인 이용 코드’를 등록하면 내보낼 수 있어요.`, 'ok');
    } else {
      setMsg(els.exportMsg, `‘${filename}’을(를) 저장했어요. (${formatTime(plan.seconds)}) 브라우저의 다운로드 폴더를 확인해 주세요.`, 'ok');
    }
  } catch (err) {
    setMsg(els.exportMsg, 'WAV를 만드는 중 문제가 생겼어요. 곡이 너무 길거나 메모리가 부족할 수 있어요. 루프 구간을 짧게 잡아 다시 시도해 주세요.', 'error');
  } finally {
    ui.exporting = false;
    syncTransport();
    syncExport();
  }
}

function bindExport() {
  els.exportBtn.addEventListener('click', exportWav);
}

// ---------- 오프라인 이용 코드 (데모) ----------
function syncLicense() {
  els.licenseClearBtn.hidden = !ui.unlocked;
}

function registerLicense() {
  const raw = els.licenseInput.value;
  if (!normalizeLicense(raw)) {
    setMsg(els.licenseMsg, '이용 코드를 입력해 주세요.', 'error');
    return;
  }
  if (!isValidLicense(raw)) {
    setMsg(els.licenseMsg, '코드가 올바르지 않아요. CCC-XXXX-XXXX 형식인지, 헷갈리는 문자(O/0, I/1)가 없는지 확인해 주세요.', 'error');
    return;
  }
  ui.unlocked = true;
  const stored = storageSet(STORAGE_KEYS.license, '1');
  els.licenseInput.value = '';
  setMsg(els.licenseMsg, stored
    ? '전체 길이 내보내기가 열렸어요. 이 브라우저에만 기억합니다.'
    : '전체 길이 내보내기가 열렸어요. 다만 브라우저 저장소를 쓸 수 없어 이 화면에서만 유지됩니다.', 'ok');
  syncTransport();
  syncExport();
  syncLicense();
}

function unregisterLicense() {
  ui.unlocked = false;
  storageRemove(STORAGE_KEYS.license);
  setMsg(els.licenseMsg, '등록을 해제했어요. 다시 미리보기(최대 30초) 모드로 내보냅니다.', 'info');
  syncTransport();
  syncExport();
  syncLicense();
}

function bindLicense() {
  els.licenseBtn.addEventListener('click', registerLicense);
  els.licenseInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); registerLicense(); }
  });
  els.licenseClearBtn.addEventListener('click', unregisterLicense);
}

// ---------- 시작 ----------
function init() {
  engine = createEngine({ settings: loadInitialSettings(), onChange: onEngineChange });
  ui.presets = loadInitialPresets();
  ui.unlocked = storageGet(STORAGE_KEYS.license) === '1';
  buildQuickChips();
  bindFile();
  bindTransport();
  bindLoop();
  bindWaveform();
  bindSettings();
  bindPresets();
  bindExport();
  bindLicense();
  renderPresets();
  syncAll();
  if (!(window.AudioContext || window.webkitAudioContext)) {
    setMsg(els.fileError, '이 브라우저는 Web Audio를 지원하지 않아 음원을 재생·처리할 수 없어요. 최신 Chrome·Edge·Firefox·Safari에서 열어 주세요.', 'error');
  }
  window.addEventListener('resize', () => drawWaveform());
  if (typeof ResizeObserver === 'function') {
    try { new ResizeObserver(() => drawWaveform()).observe(els.waveWrap); } catch { /* 무시 */ }
  }
}

init();
