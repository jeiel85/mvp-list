// DOM glue for 포즈 마네킹 스튜디오. Logic lives in logic.mjs / render.mjs / store.mjs.
import {
  STAGE, PROPORTION_KEYS, PROPORTION_LIMITS, PROPORTION_LABELS, DEFAULT_PROPORTIONS,
  PRESETS, neutralPose, clamp, clampPose, clampProportions, validateName,
  applyPreset, dragJoint, nudgeJoint, mirrorPose, lerpPose, posesEqual,
} from './logic.mjs';
import { buildStageSvg, buildExportSvg, renderThumbnail, isSafeThumb } from './render.mjs';
import { createPoseStore, loadPrefs, savePrefs, MAX_SAVED } from './store.mjs';

const $ = (id) => document.getElementById(id);
const els = {
  stage: $('stage'), onionToggle: $('onionToggle'),
  undoBtn: $('undoBtn'), redoBtn: $('redoBtn'), neutralBtn: $('neutralBtn'), mirrorBtn: $('mirrorBtn'),
  propWrap: $('proportionSliders'), resetPropsBtn: $('resetPropsBtn'),
  presetGrid: $('presetGrid'), presetCount: $('presetCount'),
  savedList: $('savedList'), savedCount: $('savedCount'), saveForm: $('saveForm'),
  poseName: $('poseName'), saveError: $('saveError'),
  pngScale: $('pngScale'), exportPngBtn: $('exportPngBtn'), exportSvgBtn: $('exportSvgBtn'),
  toast: $('toast'),
};

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}
function pickStorage() {
  try {
    const s = window.localStorage;
    const probe = '__pms_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return { storage: s, persistent: true };
  } catch {
    return { storage: memoryStorage(), persistent: false };
  }
}

const { storage, persistent } = pickStorage();
const store = createPoseStore(storage);
const savedPrefs = loadPrefs(storage);

const state = {
  pose: neutralPose(),
  proportions: { ...DEFAULT_PROPORTIONS, ...savedPrefs.proportions },
  previous: null, // { pose, proportions } shown as the onion-skin ghost
  onion: savedPrefs.onion,
  past: [],
  future: [],
  saved: store.list(),
  drag: null,
  exporting: false,
  anim: 0,
  animTarget: null,
};
const propInputs = new Map();
const propOutputs = new Map();

let toastTimer = 0;
function toast(message, ms = 3000) {
  els.toast.textContent = message;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), ms);
}

function snapshot() {
  return { pose: { ...state.pose }, proportions: { ...state.proportions } };
}

/* ---------- rendering ---------- */

function renderStage() {
  els.stage.innerHTML = buildStageSvg({
    pose: state.pose,
    proportions: state.proportions,
    ghost: state.previous,
    onion: state.onion,
  });
}

function renderActions() {
  els.undoBtn.disabled = state.past.length === 0;
  els.redoBtn.disabled = state.future.length === 0;
}

function syncProportionControls() {
  for (const key of PROPORTION_KEYS) {
    const input = propInputs.get(key);
    const out = propOutputs.get(key);
    if (!input || !out) continue;
    const value = state.proportions[key];
    input.value = String(value);
    out.textContent = `${Math.round(value * 100)}%`;
    input.setAttribute('aria-valuetext', `${PROPORTION_LABELS[key]} ${Math.round(value * 100)}%`);
  }
}

function buildProportionSliders() {
  const frag = document.createDocumentFragment();
  for (const key of PROPORTION_KEYS) {
    const [min, max] = PROPORTION_LIMITS[key];
    const row = document.createElement('div');
    row.className = 'slider-row';
    const label = document.createElement('label');
    label.htmlFor = `prop-${key}`;
    label.textContent = PROPORTION_LABELS[key];
    const out = document.createElement('output');
    out.className = 'slider-value';
    out.id = `propOut-${key}`;
    out.htmlFor = `prop-${key}`;
    const input = document.createElement('input');
    input.type = 'range';
    input.id = `prop-${key}`;
    input.min = String(min);
    input.max = String(max);
    input.step = '0.01';
    input.dataset.prop = key;
    input.setAttribute('aria-describedby', out.id);
    row.append(label, out, input);
    frag.appendChild(row);
    propInputs.set(key, input);
    propOutputs.set(key, out);
  }
  els.propWrap.replaceChildren(frag);
  syncProportionControls();
}

function buildPresetButtons() {
  const frag = document.createDocumentFragment();
  for (const preset of PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preset-btn';
    btn.dataset.preset = preset.id;
    btn.setAttribute('aria-label', `${preset.name} 자세 적용`);
    const thumb = document.createElement('span');
    thumb.className = 'preset-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    thumb.innerHTML = renderThumbnail(applyPreset(preset.id), DEFAULT_PROPORTIONS, 68);
    const name = document.createElement('span');
    name.className = 'preset-name';
    name.textContent = preset.name;
    btn.append(thumb, name);
    btn.addEventListener('click', () => onPresetClick(preset.id));
    frag.appendChild(btn);
  }
  els.presetGrid.replaceChildren(frag);
  els.presetCount.textContent = `${PRESETS.length}개`;
}

function formatDate(ts) {
  if (!ts) return '저장 시각 정보 없음';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '저장 시각 정보 없음';
  return d.toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });
}

function renderSaved() {
  els.savedCount.textContent = state.saved.length ? `${state.saved.length} / ${MAX_SAVED}` : '';
  const frag = document.createDocumentFragment();
  if (state.saved.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty-state';
    empty.textContent = '아직 저장한 자세가 없어요. 위에 이름을 입력하고 [자세 저장]을 누르면 썸네일과 함께 여기에 보관됩니다.';
    frag.appendChild(empty);
    els.savedList.replaceChildren(frag);
    return;
  }
  for (const rec of state.saved) {
    const card = document.createElement('article');
    card.className = 'saved-card';

    const thumb = document.createElement('div');
    thumb.className = 'saved-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    thumb.innerHTML = isSafeThumb(rec.thumb)
      ? rec.thumb
      : renderThumbnail(rec.pose, rec.proportions, 88);

    const meta = document.createElement('div');
    meta.className = 'saved-meta';
    const title = document.createElement('h3');
    title.className = 'saved-name';
    title.textContent = rec.name;
    const date = document.createElement('p');
    date.className = 'saved-date';
    date.textContent = formatDate(rec.createdAt);
    meta.append(title, date);

    const actions = document.createElement('div');
    actions.className = 'saved-actions';
    const loadBtn = document.createElement('button');
    loadBtn.type = 'button';
    loadBtn.className = 'btn btn-small btn-primary';
    loadBtn.textContent = '불러오기';
    loadBtn.setAttribute('aria-label', `${rec.name} 자세 불러오기`);
    loadBtn.addEventListener('click', () => loadSaved(rec.id));
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-small btn-text';
    delBtn.textContent = '삭제';
    delBtn.setAttribute('aria-label', `${rec.name} 자세 삭제`);
    delBtn.addEventListener('click', () => deleteSaved(rec.id));
    actions.append(loadBtn, delBtn);

    card.append(thumb, meta, actions);
    frag.appendChild(card);
  }
  els.savedList.replaceChildren(frag);
}

function renderAll() {
  renderActions();
  syncProportionControls();
  renderStage();
  renderSaved();
}

/* ---------- pose changes & history ---------- */

const HISTORY_MAX = 80;
function pushHistory() {
  state.past.push({ pose: { ...state.pose } });
  if (state.past.length > HISTORY_MAX) state.past.shift();
  state.future = [];
}
function setPose(next, { ghost = true, record = true } = {}) {
  if (record) pushHistory();
  if (ghost) state.previous = snapshot();
  state.pose = clampPose(next);
  renderStage();
  renderActions();
}
// Stops a running glide and returns the pose it was heading to (or null).
function cancelAnimation() {
  if (!state.anim) return null;
  cancelAnimationFrame(state.anim);
  state.anim = 0;
  const target = state.animTarget;
  state.animTarget = null;
  return target;
}
// Snap a running glide to its destination before saving/exporting.
function finishPendingAnimation() {
  const pending = cancelAnimation();
  if (pending) {
    state.pose = clampPose(pending);
    renderStage();
  }
  return pending;
}
const prefersReducedMotion = () =>
  Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

// Smoothly glide the rig to a new pose (presets, neutral reset, mirror).
function animatePoseTo(target, { duration = 300 } = {}) {
  const pending = cancelAnimation();
  if (pending) state.pose = clampPose(pending);
  const from = { ...state.pose };
  const to = clampPose(target);
  if (posesEqual(from, to)) {
    setPose(to);
    return;
  }
  pushHistory();
  state.previous = snapshot();
  renderActions();
  if (prefersReducedMotion() || typeof requestAnimationFrame !== 'function' || duration <= 0) {
    state.pose = to;
    renderStage();
    return;
  }
  const startTime = performance.now();
  state.animTarget = to;
  const frame = (now) => {
    const t = Math.min(1, Math.max(0, (now - startTime) / duration));
    const eased = 1 - Math.pow(1 - t, 3);
    state.pose = clampPose(lerpPose(from, to, eased));
    renderStage();
    if (t < 1) {
      state.anim = requestAnimationFrame(frame);
    } else {
      state.anim = 0;
      state.animTarget = null;
      state.pose = to;
      renderStage();
      renderActions();
    }
  };
  state.anim = requestAnimationFrame(frame);
}
function undo() {
  const pending = cancelAnimation();
  if (state.past.length === 0) return;
  state.future.push({ pose: pending ? { ...pending } : { ...state.pose } });
  state.previous = snapshot();
  state.pose = clampPose(state.past.pop().pose);
  renderStage();
  renderActions();
}
function redo() {
  const pending = cancelAnimation();
  if (pending) state.pose = clampPose(pending);
  if (state.future.length === 0) return;
  state.past.push({ pose: { ...state.pose } });
  state.previous = snapshot();
  state.pose = clampPose(state.future.pop().pose);
  renderStage();
  renderActions();
}
function onPresetClick(id) {
  const preset = PRESETS.find((p) => p.id === id);
  if (!preset) return;
  animatePoseTo(applyPreset(id, { x: state.pose.x, y: state.pose.y }));
  toast(preset.id === 'neutral'
    ? '중립 자세를 적용했어요.'
    : `'${preset.name}' 자세를 적용했어요. 고스트로 이전 자세와 비교해 보세요.`);
}
function onNeutral() {
  animatePoseTo(neutralPose(), { duration: 420 });
  toast('중립 자세로 되돌렸어요. [되돌리기]로 취소할 수 있어요.');
}
function onMirror() {
  animatePoseTo(mirrorPose(state.pose));
  toast('좌우를 반전했어요.');
}

/* ---------- preferences & proportions ---------- */

let prefsTimer = 0;
function queuePrefsSave() {
  clearTimeout(prefsTimer);
  prefsTimer = setTimeout(() => {
    savePrefs(storage, { proportions: state.proportions, onion: state.onion });
  }, 200);
}
function onPropInput(e) {
  const key = e.target && e.target.dataset ? e.target.dataset.prop : null;
  if (!key || !PROPORTION_KEYS.includes(key)) return;
  const value = Number(e.target.value);
  if (!Number.isFinite(value)) return;
  state.proportions = clampProportions({ ...state.proportions, [key]: value });
  syncProportionControls();
  renderStage();
  queuePrefsSave();
}
function onResetProps() {
  state.proportions = { ...DEFAULT_PROPORTIONS };
  syncProportionControls();
  renderStage();
  queuePrefsSave();
  toast('체형 비율을 기본값으로 되돌렸어요.');
}
function onOnionChange() {
  state.onion = els.onionToggle.checked;
  savePrefs(storage, { proportions: state.proportions, onion: state.onion });
  renderStage();
}

/* ---------- dragging joints on the stage ---------- */

function clientToStage(clientX, clientY) {
  const svg = els.stage.querySelector('svg');
  if (!svg) return null;
  const r = svg.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  const x = ((clientX - r.left) / r.width) * STAGE.width;
  const y = ((clientY - r.top) / r.height) * STAGE.height;
  return { x: clamp(x, 0, STAGE.width), y: clamp(y, 0, STAGE.height) };
}

function onPointerDown(e) {
  if (state.drag) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  const handle = e.target && typeof e.target.closest === 'function' ? e.target.closest('[data-joint]') : null;
  if (!handle) return;
  e.preventDefault();
  cancelAnimation();
  state.drag = {
    joint: handle.dataset.joint,
    pointerId: e.pointerId,
    startPose: { ...state.pose },
    startProps: { ...state.proportions },
    pushed: false,
  };
  try { handle.focus({ preventScroll: true }); } catch { /* ignore */ }
  els.stage.classList.add('dragging');
}

function onPointerMove(e) {
  const d = state.drag;
  if (!d || e.pointerId !== d.pointerId) return;
  const pt = clientToStage(e.clientX, e.clientY);
  if (!pt) return;
  if (!d.pushed) { pushHistory(); d.pushed = true; }
  state.pose = clampPose(dragJoint(state.pose, d.joint, pt, state.proportions));
  renderStage();
  renderActions();
}

function onPointerEnd(e) {
  const d = state.drag;
  if (!d || (e && e.pointerId !== undefined && e.pointerId !== d.pointerId)) return;
  state.drag = null;
  els.stage.classList.remove('dragging');
  if (d.pushed) {
    state.previous = { pose: d.startPose, proportions: d.startProps };
    renderStage();
  }
}

const KEY_DELTAS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
function onStageKeyDown(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const handle = e.target && typeof e.target.closest === 'function' ? e.target.closest('[data-joint]') : null;
  if (!handle) return;
  const delta = KEY_DELTAS[e.key];
  if (!delta) return;
  e.preventDefault();
  const joint = handle.dataset.joint;
  const step = e.shiftKey ? 20 : 6;
  const next = nudgeJoint(state.pose, joint, delta[0] * step, delta[1] * step, state.proportions);
  if (posesEqual(next, state.pose)) return;
  pushHistory();
  state.previous = snapshot();
  state.pose = clampPose(next);
  renderStage();
  renderActions();
  const again = els.stage.querySelector(`[data-joint="${joint}"]`);
  if (again) again.focus({ preventScroll: true });
}

function onGlobalKeyDown(e) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const tag = e.target && e.target.tagName ? String(e.target.tagName).toLowerCase() : '';
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
  const key = String(e.key).toLowerCase();
  if (key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
  else if (key === 'y') { e.preventDefault(); redo(); }
}

/* ---------- saving, loading, deleting poses ---------- */

function showSaveError(message) {
  els.saveError.textContent = message;
  els.saveError.hidden = false;
  els.poseName.setAttribute('aria-invalid', 'true');
}
function clearSaveError() {
  els.saveError.hidden = true;
  els.saveError.textContent = '';
  els.poseName.removeAttribute('aria-invalid');
}
function onSaveSubmit(e) {
  e.preventDefault();
  finishPendingAnimation();
  const checked = validateName(els.poseName.value);
  if (!checked.ok) {
    showSaveError(checked.error);
    els.poseName.focus();
    return;
  }
  const thumb = renderThumbnail(state.pose, state.proportions, 96);
  const res = store.save({ name: checked.value, pose: state.pose, proportions: state.proportions, thumb });
  if (!res.ok) {
    showSaveError(res.error);
    els.poseName.focus();
    return;
  }
  clearSaveError();
  state.saved = res.list || store.list();
  els.poseName.value = '';
  renderSaved();
  toast(persistent
    ? `'${res.record.name}' 자세를 보관함에 저장했어요.`
    : `'${res.record.name}' 자세를 저장했지만 이 브라우저에서는 새로고침하면 사라져요.`);
}
function onNameInput() {
  if (!els.saveError.hidden) clearSaveError();
}
function loadSaved(id) {
  const rec = state.saved.find((r) => r.id === id);
  if (!rec) return;
  const pending = cancelAnimation();
  if (pending) state.pose = clampPose(pending);
  pushHistory();
  state.previous = snapshot();
  state.pose = clampPose(rec.pose);
  state.proportions = clampProportions(rec.proportions);
  syncProportionControls();
  renderStage();
  renderActions();
  queuePrefsSave();
  toast(`'${rec.name}' 자세를 불러왔어요. 고스트로 이전 자세와 비교해 보세요.`);
  if (window.matchMedia && window.matchMedia('(max-width: 979px)').matches) {
    const panel = els.stage.closest('.stage-panel');
    if (panel && typeof panel.scrollIntoView === 'function') {
      panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
}
function deleteSaved(id) {
  const rec = state.saved.find((r) => r.id === id);
  state.saved = store.remove(id);
  renderSaved();
  if (rec) toast(`'${rec.name}' 자세를 삭제했어요.`);
}

/* ---------- export ---------- */

const pad2 = (n) => String(n).padStart(2, '0');
function stamp() {
  const d = new Date();
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}`;
}
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function exportSvg() {
  finishPendingAnimation();
  try {
    const svg = buildExportSvg({ pose: state.pose, proportions: state.proportions, width: 1200, height: 1600 });
    downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `pose-${stamp()}.svg`);
    toast('투명 배경 SVG 파일을 내려받았어요.');
  } catch {
    toast('SVG 파일을 만들지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
}
function exportPng() {
  if (state.exporting) return;
  finishPendingAnimation();
  const scale = Number(els.pngScale.value) || 2;
  const width = STAGE.width * scale;
  const height = STAGE.height * scale;
  let svg;
  try {
    svg = buildExportSvg({ pose: state.pose, proportions: state.proportions, width, height });
  } catch {
    toast('PNG 파일을 만들지 못했어요. SVG 내려받기를 이용해 주세요.');
    return;
  }
  state.exporting = true;
  const img = new Image();
  img.onload = () => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('2d context unavailable');
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob((blob) => {
        state.exporting = false;
        if (!blob) {
          toast('PNG 파일을 만들지 못했어요. SVG 내려받기를 이용해 주세요.');
          return;
        }
        downloadBlob(blob, `pose-${stamp()}.png`);
        toast(`${width} × ${height} 투명 PNG 파일을 내려받았어요.`);
      }, 'image/png');
    } catch {
      state.exporting = false;
      toast('PNG 파일을 만들지 못했어요. SVG 내려받기를 이용해 주세요.');
    }
  };
  img.onerror = () => {
    state.exporting = false;
    toast('PNG 파일을 만들지 못했어요. SVG 내려받기를 이용해 주세요.');
  };
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/* ---------- wiring & start ---------- */

function bindEvents() {
  els.onionToggle.checked = state.onion;
  els.onionToggle.addEventListener('change', onOnionChange);
  els.undoBtn.addEventListener('click', undo);
  els.redoBtn.addEventListener('click', redo);
  els.neutralBtn.addEventListener('click', onNeutral);
  els.mirrorBtn.addEventListener('click', onMirror);
  els.resetPropsBtn.addEventListener('click', onResetProps);
  els.propWrap.addEventListener('input', onPropInput);
  els.stage.addEventListener('pointerdown', onPointerDown);
  els.stage.addEventListener('keydown', onStageKeyDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerEnd);
  window.addEventListener('pointercancel', onPointerEnd);
  window.addEventListener('keydown', onGlobalKeyDown);
  els.saveForm.addEventListener('submit', onSaveSubmit);
  els.poseName.addEventListener('input', onNameInput);
  els.exportPngBtn.addEventListener('click', exportPng);
  els.exportSvgBtn.addEventListener('click', exportSvg);
}

function init() {
  buildProportionSliders();
  buildPresetButtons();
  bindEvents();
  renderAll();
  if (!persistent) {
    toast('이 브라우저에서는 저장 공간을 쓸 수 없어 새로고침하면 작업 내용이 사라질 수 있어요.', 4500);
  }
}

init();
