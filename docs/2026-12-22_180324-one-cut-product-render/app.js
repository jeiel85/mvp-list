import {
  STORAGE_KEYS, LIMITS, EXPORT_SIZES, TYPE_LABELS,
  defaultScene, builtinTemplates, addObject, updateObject, removeObject, duplicateObject, snapObjectToGround,
  updateLighting, updateCamera, sanitizeScene, parseStoredScene, serializeScene, parseStoredPresets,
  serializePresets, validatePresetName, addPreset, removePreset, parseNumberInput, formatNumber, exportFileName,
  guideSegments, describeScene, lightingPresets, cameraPresets, halfHeightFor, sizeRange, clamp, normalizeHex,
} from './logic.js';
import { createRenderJob, QUALITY } from './render.js';

const PREVIEW_W = 320;
const PREVIEW_H = 400;
const GUIDE_ORDER = ['none', 'thirds', 'center'];
const GUIDE_BUTTON_LABELS = { none: '가이드: 없음', thirds: '가이드: 삼분할', center: '가이드: 중앙 십자' };
const GUIDE_NAMES = { none: '없음', thirds: '삼분할', center: '중앙 십자' };

const $ = (id) => document.getElementById(id);

let scene = defaultScene();
let selectedId = null;
let presets = [];
let activeTab = 'scene';
let previewToken = 0;
let previewRaf = 0;
let refineTimer = 0;
let previewData = null;
let previewImage = null;
let exportRunning = false;
let toastTimer = 0;
let idCounter = 0;
let storageWarned = false;
let drag = null;

let viewCanvas, viewCtx, guideCanvas, guideCtx, stageFrame, toastEl, busyEl;

function makeId(prefix) {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}`;
}

function toast(message) {
  if (!toastEl) return;
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 3200);
}

function showError(el, message) {
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
}

function hideError(el) {
  if (!el) return;
  el.hidden = true;
  el.textContent = '';
}

function safeGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function safeSet(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    if (!storageWarned) {
      storageWarned = true;
      toast('브라우저 저장 공간을 쓸 수 없어 이번 세션에만 유지됩니다.');
    }
    return false;
  }
}

function saveScene() {
  const text = serializeScene(scene);
  if (text) safeSet(STORAGE_KEYS.scene, text);
}

function savePresets() {
  safeSet(STORAGE_KEYS.presets, serializePresets(presets));
}

function pickDefaultSelection(scn = scene) {
  const solid = scn.objects.find((o) => o.type !== 'plane');
  if (solid) return solid.id;
  return scn.objects.length ? scn.objects[0].id : null;
}

function selectedObject() {
  return scene.objects.find((o) => o.id === selectedId) || null;
}

function loadState() {
  let loaded = null;
  try { loaded = parseStoredScene(safeGet(STORAGE_KEYS.scene)); } catch { loaded = null; }
  scene = loaded || defaultScene();
  try { presets = parseStoredPresets(safeGet(STORAGE_KEYS.presets)); } catch { presets = []; }
  selectedId = pickDefaultSelection();
}

function wrapDeg(value) {
  return ((((value + 180) % 360) + 360) % 360) - 180;
}

/* ---------- Preview rendering ---------- */

const PREVIEW_REFINE_DELAY = 220;

function previewFailed() {
  const summary = $('stage-summary');
  if (summary) summary.textContent = '미리보기를 그리지 못했습니다';
}

function requestPreview() {
  if (previewRaf) cancelAnimationFrame(previewRaf);
  if (refineTimer) { clearTimeout(refineTimer); refineTimer = 0; }
  const token = ++previewToken;
  previewRaf = requestAnimationFrame(() => {
    previewRaf = 0;
    runPreview(token, QUALITY.preview).then(() => {
      if (token !== previewToken || exportRunning) return;
      refineTimer = setTimeout(() => {
        refineTimer = 0;
        if (token !== previewToken || exportRunning) return;
        const refineToken = ++previewToken;
        runPreview(refineToken, QUALITY.previewRefine).catch(previewFailed);
      }, PREVIEW_REFINE_DELAY);
    }).catch(previewFailed);
  });
}

async function runPreview(token, quality) {
  const started = performance.now();
  const job = createRenderJob(scene, PREVIEW_W, PREVIEW_H, quality);
  const data = previewImage.data;
  let lastYield = performance.now();
  const rowsPerChunk = 16;
  for (let y = 0; y < job.height; y += rowsPerChunk) {
    if (token !== previewToken) return;
    job.renderRows(y, y + rowsPerChunk, data);
    if (performance.now() - lastYield > 12) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      lastYield = performance.now();
      if (token !== previewToken) return;
    }
  }
  if (token !== previewToken) return;
  viewCtx.putImageData(previewImage, 0, 0);
  drawGuides();
  const ms = performance.now() - started;
  const summary = $('stage-summary');
  if (summary && quality === QUALITY.preview) {
    summary.textContent = `${describeScene(scene)} · 미리보기 ${Math.max(1, Math.round(ms))}ms`;
  }
}

function drawGuides() {
  const guide = scene.camera.guide;
  guideCtx.clearRect(0, 0, PREVIEW_W, PREVIEW_H);
  if (guide === 'none') return;
  paintGuide(guideCtx, PREVIEW_W, PREVIEW_H, guide, PREVIEW_W / 320);
}

function paintGuide(ctx, width, height, guide, scale) {
  const segs = guideSegments(guide, width, height);
  ctx.lineCap = 'round';
  const passes = [
    { color: 'rgba(16, 19, 26, 0.5)', width: 2.6 * scale },
    { color: 'rgba(255, 255, 255, 0.88)', width: 1 * scale },
  ];
  for (const pass of passes) {
    ctx.strokeStyle = pass.color;
    ctx.lineWidth = pass.width;
    for (const seg of segs) {
      ctx.beginPath();
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
      ctx.stroke();
    }
  }
}

/* ---------- Export ---------- */

function nextPaint() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
}

async function renderChunked(job, data, onProgress) {
  const rowsPerChunk = 32;
  let lastYield = performance.now();
  for (let y = 0; y < job.height; y += rowsPerChunk) {
    job.renderRows(y, y + rowsPerChunk, data);
    onProgress(Math.min(1, (y + rowsPerChunk) / job.height));
    if (performance.now() - lastYield > 28) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      lastYield = performance.now();
    }
  }
}

async function handleExport() {
  if (exportRunning) return;
  const errorEl = $('export-error');
  hideError(errorEl);
  if (!scene.objects.length) {
    showError(errorEl, '내보낼 장면이 비어 있습니다. 먼저 ‘장면’ 탭에서 도형을 추가해 주세요.');
    $('export-error').scrollIntoView({ block: 'nearest' });
    return;
  }
  const sizeKey = EXPORT_SIZES[$('export-size').value] ? $('export-size').value : '1x';
  const dims = EXPORT_SIZES[sizeKey];
  const includeGuides = $('export-guides').checked && scene.camera.guide !== 'none';

  previewToken += 1;
  if (previewRaf) { cancelAnimationFrame(previewRaf); previewRaf = 0; }
  if (refineTimer) { clearTimeout(refineTimer); refineTimer = 0; }

  exportRunning = true;
  const exportBtn = $('btn-export');
  exportBtn.disabled = true;
  busyEl.hidden = false;
  busyEl.dataset.kind = 'export';
  $('busy-text').textContent = `${dims.label} 렌더링 중…`;
  $('busy-progress').value = 0;
  await nextPaint();

  try {
    const quality = sizeKey === '2x' ? QUALITY.export2x : QUALITY.export1x;
    const job = createRenderJob(scene, dims.width, dims.height, quality);
    const data = new Uint8ClampedArray(job.width * job.height * 4);
    await renderChunked(job, data, (fraction) => {
      $('busy-progress').value = Math.round(fraction * 100);
    });
    $('busy-text').textContent = 'PNG로 저장하는 중…';
    await nextPaint();

    const out = document.createElement('canvas');
    out.width = job.width;
    out.height = job.height;
    const outCtx = out.getContext('2d');
    if (!outCtx) throw new Error('canvas context unavailable');
    outCtx.putImageData(new ImageData(data, job.width, job.height), 0, 0);
    if (includeGuides) paintGuide(outCtx, job.width, job.height, scene.camera.guide, job.width / 320);

    const blob = await new Promise((resolve, reject) => {
      out.toBlob((result) => (result ? resolve(result) : reject(new Error('toBlob failed'))), 'image/png');
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = exportFileName(new Date());
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast(`PNG를 내려받았습니다 · ${job.width}×${job.height} · ${Math.max(1, Math.round(blob.size / 1024))}KB`);
  } catch {
    showError(errorEl, 'PNG를 만들지 못했습니다. 해상도를 1배로 낮추거나 다시 시도해 주세요.');
    toast('내보내기에 실패했어요.');
  } finally {
    exportRunning = false;
    exportBtn.disabled = false;
    busyEl.hidden = true;
  }
}

/* ---------- Orbit drag on the preview ---------- */

function bindStageDrag() {
  stageFrame.addEventListener('pointerdown', (event) => {
    if (exportRunning) return;
    drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      azimuth: scene.camera.azimuth,
      height: scene.camera.height,
    };
    try { stageFrame.setPointerCapture(event.pointerId); } catch { /* ignore */ }
    stageFrame.classList.add('dragging');
  });
  stageFrame.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    const azimuth = wrapDeg(drag.azimuth - dx * 0.45);
    const height = clamp(drag.height + dy * 0.02, LIMITS.camHeight[0], LIMITS.camHeight[1]);
    scene = updateCamera(scene, { azimuth, height: Math.round(height * 100) / 100 });
    syncCameraUI();
    saveScene();
    requestPreview();
  });
  const end = (event) => {
    if (!drag || (event && event.pointerId !== drag.id)) return;
    drag = null;
    stageFrame.classList.remove('dragging');
    saveScene();
  };
  stageFrame.addEventListener('pointerup', end);
  stageFrame.addEventListener('pointercancel', end);
  stageFrame.addEventListener('lostpointercapture', end);
}

/* ---------- UI sync ---------- */

function clearObjectError() {
  hideError($('err-object'));
  document.querySelectorAll('#object-editor input[type="number"]').forEach((input) => input.removeAttribute('aria-invalid'));
}

function labelOf(input) {
  const span = input.parentElement ? input.parentElement.querySelector('span') : null;
  return span ? span.textContent.trim() : '값';
}

function setRangeField(id, outId, value, format) {
  const input = $(id);
  const out = $(outId);
  if (input) input.value = String(value);
  if (out) out.textContent = format(value);
}

function syncNumberField(id, value, min, max) {
  const el = $(id);
  if (!el) return;
  el.value = formatNumber(value, 3);
  el.min = String(min);
  el.max = String(max);
}

function renderObjectList() {
  const list = $('object-list');
  if (!list) return;
  list.textContent = '';
  if (selectedId && !scene.objects.some((o) => o.id === selectedId)) selectedId = pickDefaultSelection();
  for (const obj of scene.objects) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'object-item';
    btn.dataset.id = obj.id;
    btn.setAttribute('aria-pressed', String(obj.id === selectedId));
    const dot = document.createElement('span');
    dot.className = 'object-dot' + (obj.type === 'plane' ? ' plane' : '');
    dot.style.setProperty('--dot', obj.color);
    const name = document.createElement('span');
    name.className = 'object-name';
    name.textContent = obj.name;
    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = TYPE_LABELS[obj.type];
    btn.append(dot, name, badge);
    btn.addEventListener('click', () => selectObject(obj.id));
    list.appendChild(btn);
  }
  $('object-empty').hidden = scene.objects.length > 0;
}

function selectObject(id) {
  if (selectedId === id) return;
  selectedId = id;
  clearObjectError();
  renderObjectList();
  syncEditor();
  syncMaterialUI();
}

function syncEditor() {
  const obj = selectedObject();
  const editor = $('object-editor');
  editor.hidden = !obj;
  if (!obj) return;
  const isPlane = obj.type === 'plane';
  const isSphere = obj.type === 'sphere';
  const isCylinder = obj.type === 'cylinder';
  $('editor-title').textContent = obj.name;
  $('editor-type').textContent = TYPE_LABELS[obj.type];
  $('obj-name').value = obj.name;
  $('wrap-sizeX').hidden = false;
  $('wrap-sizeY').hidden = isSphere || isPlane;
  $('wrap-sizeZ').hidden = isSphere || isCylinder;
  $('label-sizeX').textContent = isPlane ? '너비' : (isSphere || isCylinder) ? '지름' : '가로';
  $('label-sizeY').textContent = '높이';
  $('label-sizeZ').textContent = '깊이';
  const range = sizeRange(obj.type);
  syncNumberField('obj-sizeX', obj.size.x, range[0], range[1]);
  syncNumberField('obj-sizeY', obj.size.y, range[0], range[1]);
  syncNumberField('obj-sizeZ', obj.size.z, range[0], range[1]);
  syncNumberField('obj-x', obj.pos.x, LIMITS.posXZ[0], LIMITS.posXZ[1]);
  syncNumberField('obj-y', obj.pos.y, 0, isPlane ? LIMITS.planePosY[1] : LIMITS.posY[1]);
  syncNumberField('obj-z', obj.pos.z, LIMITS.posXZ[0], LIMITS.posXZ[1]);
  $('label-obj-y').textContent = isPlane ? '바닥 높이' : '높이 위치';
  $('wrap-rotY').hidden = isSphere;
  $('obj-rotY').value = String(Math.round(obj.rotY));
  $('out-rotY').textContent = `${Math.round(obj.rotY)}°`;
  $('obj-color').value = obj.color;
}

function syncMaterialUI() {
  const obj = selectedObject();
  const target = $('mat-target');
  if (target) target.textContent = obj ? `· ${obj.name}` : '· 선택 없음';
  document.querySelectorAll('[data-material]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(!!obj && obj.material === btn.dataset.material));
  });
}

function syncSwatches() {
  const current = scene.lighting.bgColor;
  document.querySelectorAll('[data-bg]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(normalizeHex(btn.dataset.bg, '') === current));
  });
}

function syncLightingUI() {
  const l = scene.lighting;
  setRangeField('light-keyAngle', 'out-keyAngle', l.keyAngle, (v) => `${Math.round(v)}°`);
  setRangeField('light-softness', 'out-softness', l.softness, (v) => formatNumber(v, 2));
  setRangeField('light-rim', 'out-rim', l.rim, (v) => formatNumber(v, 2));
  setRangeField('light-exposure', 'out-exposure', l.exposure, (v) => v.toFixed(2));
  $('light-bgColor').value = l.bgColor;
  syncSwatches();
}

function syncCameraUI() {
  const c = scene.camera;
  setRangeField('cam-distance', 'out-distance', c.distance, (v) => v.toFixed(2));
  setRangeField('cam-height', 'out-height', c.height, (v) => v.toFixed(2));
  setRangeField('cam-azimuth', 'out-azimuth', c.azimuth, (v) => `${Math.round(v)}°`);
  setRangeField('cam-focal', 'out-focal', c.focal, (v) => `${Math.round(v)}mm`);
  setRangeField('cam-targetY', 'out-targetY', c.targetY, (v) => v.toFixed(2));
  document.querySelectorAll('[data-guide]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.guide === c.guide));
  });
}

function updateGuideButton() {
  const guide = scene.camera.guide;
  const btn = $('btn-guide');
  if (!btn) return;
  btn.textContent = GUIDE_BUTTON_LABELS[guide] || GUIDE_BUTTON_LABELS.none;
  btn.setAttribute('aria-pressed', String(guide !== 'none'));
}

function syncStageChrome() {
  $('stage-empty').hidden = scene.objects.length > 0;
  $('stage-summary').textContent = describeScene(scene);
  updateGuideButton();
}

function syncSceneUI() {
  renderObjectList();
  syncEditor();
  syncMaterialUI();
  syncLightingUI();
  syncCameraUI();
  syncStageChrome();
}

function afterSceneChange() {
  if (selectedId && !scene.objects.some((o) => o.id === selectedId)) selectedId = pickDefaultSelection();
  saveScene();
  syncSceneUI();
  requestPreview();
}

/* ---------- Tabs ---------- */

function setTab(tab, options = {}) {
  if (!['scene', 'lighting', 'camera', 'export'].includes(tab)) return;
  activeTab = tab;
  document.querySelectorAll('[data-tab]').forEach((btn) => {
    const on = btn.dataset.tab === tab;
    btn.setAttribute('aria-selected', String(on));
    btn.tabIndex = on ? 0 : -1;
    if (on && options.focus) btn.focus();
  });
  document.querySelectorAll('[data-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.panel !== tab;
  });
}

function bindTabs() {
  const tabBtns = [...document.querySelectorAll('[data-tab]')];
  tabBtns.forEach((btn, index) => {
    btn.addEventListener('click', () => setTab(btn.dataset.tab));
    btn.addEventListener('keydown', (event) => {
      let next = -1;
      if (event.key === 'ArrowRight') next = (index + 1) % tabBtns.length;
      else if (event.key === 'ArrowLeft') next = (index - 1 + tabBtns.length) % tabBtns.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabBtns.length - 1;
      if (next >= 0) {
        event.preventDefault();
        setTab(tabBtns[next].dataset.tab, { focus: true });
      }
    });
  });
}

/* ---------- Templates & saved scenes ---------- */

function scrollStageOnMobile() {
  if (window.matchMedia && window.matchMedia('(max-width: 959px)').matches) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function renderTemplates() {
  const list = $('template-list');
  if (!list) return;
  list.textContent = '';
  for (const tpl of builtinTemplates()) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'template-btn';
    const title = document.createElement('strong');
    title.textContent = tpl.name;
    const note = document.createElement('span');
    note.textContent = tpl.note;
    btn.append(title, note);
    btn.addEventListener('click', () => {
      const built = tpl.build();
      if (!built) return;
      scene = built;
      selectedId = pickDefaultSelection();
      clearObjectError();
      afterSceneChange();
      toast(`"${tpl.name}" 템플릿을 적용했습니다.`);
      scrollStageOnMobile();
    });
    list.appendChild(btn);
  }
}

function formatSavedAt(iso) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return '저장된 장면';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}. ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function renderPresets() {
  const list = $('preset-list');
  if (!list) return;
  list.textContent = '';
  $('preset-empty').hidden = presets.length > 0;
  for (const preset of presets) {
    const row = document.createElement('div');
    row.className = 'preset-row';
    const info = document.createElement('div');
    info.className = 'preset-info';
    const name = document.createElement('strong');
    name.textContent = preset.name;
    const meta = document.createElement('span');
    meta.textContent = formatSavedAt(preset.savedAt);
    info.append(name, meta);
    const actions = document.createElement('div');
    actions.className = 'preset-actions';

    const loadBtn = document.createElement('button');
    loadBtn.type = 'button';
    loadBtn.className = 'btn';
    loadBtn.textContent = '불러오기';
    loadBtn.setAttribute('aria-label', `"${preset.name}" 장면 불러오기`);
    loadBtn.addEventListener('click', () => {
      const copy = sanitizeScene(JSON.parse(JSON.stringify(preset.scene)));
      if (!copy) { toast('저장된 장면을 읽지 못했습니다.'); return; }
      scene = copy;
      selectedId = pickDefaultSelection();
      clearObjectError();
      afterSceneChange();
      toast(`"${preset.name}" 장면을 불러왔습니다.`);
      scrollStageOnMobile();
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn danger';
    delBtn.textContent = '삭제';
    delBtn.setAttribute('aria-label', `"${preset.name}" 저장 장면 삭제`);
    delBtn.addEventListener('click', () => {
      presets = removePreset(presets, preset.id);
      savePresets();
      renderPresets();
      toast(`"${preset.name}" 저장 장면을 삭제했습니다.`);
    });

    actions.append(loadBtn, delBtn);
    row.append(info, actions);
    list.appendChild(row);
  }
}

/* ---------- Bindings ---------- */

function bindRange(inputId, outputId, format, apply) {
  const input = $(inputId);
  const out = $(outputId);
  if (!input) return;
  input.addEventListener('input', () => {
    const value = Number(input.value);
    if (!Number.isFinite(value)) return;
    if (out) out.textContent = format(value);
    apply(value);
    saveScene();
    requestPreview();
  });
}

function commitObjectNumber(input, kind, axis) {
  const obj = selectedObject();
  if (!obj) return;
  const label = labelOf(input);
  let min, max;
  if (kind === 'size') {
    const range = sizeRange(obj.type);
    min = range[0]; max = range[1];
  } else if (axis === 'y') {
    min = 0; max = obj.type === 'plane' ? LIMITS.planePosY[1] : LIMITS.posY[1];
  } else {
    min = LIMITS.posXZ[0]; max = LIMITS.posXZ[1];
  }
  const err = $('err-object');
  hideError(err);
  input.removeAttribute('aria-invalid');
  const result = parseNumberInput(input.value, { min, max, label });
  if (!result.ok) {
    input.setAttribute('aria-invalid', 'true');
    showError(err, result.error);
    input.focus();
    return;
  }
  const patch = kind === 'size' ? { size: { [axis]: result.value } } : { pos: { [axis]: result.value } };
  scene = updateObject(scene, obj.id, patch);
  afterSceneChange();
  if (result.clamped) {
    showError($('err-object'), `${result.message} 입력값을 자동으로 조정했습니다.`);
    toast(result.message);
  }
}

function bindNumberField(id, kind, axis) {
  const input = $(id);
  if (!input) return;
  input.addEventListener('change', () => commitObjectNumber(input, kind, axis));
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') { event.preventDefault(); input.blur(); }
  });
  input.addEventListener('input', () => {
    input.removeAttribute('aria-invalid');
    hideError($('err-object'));
  });
}

function bindScenePanel() {
  document.querySelectorAll('[data-add]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const type = btn.dataset.add;
      if (!TYPE_LABELS[type]) return;
      const id = makeId(type);
      scene = addObject(scene, type, id);
      selectedId = id;
      clearObjectError();
      afterSceneChange();
      toast(`"${TYPE_LABELS[type]}" 도형을 추가했습니다.`);
    });
  });

  bindNumberField('obj-sizeX', 'size', 'x');
  bindNumberField('obj-sizeY', 'size', 'y');
  bindNumberField('obj-sizeZ', 'size', 'z');
  bindNumberField('obj-x', 'pos', 'x');
  bindNumberField('obj-y', 'pos', 'y');
  bindNumberField('obj-z', 'pos', 'z');

  const nameInput = $('obj-name');
  nameInput.addEventListener('input', () => {
    const obj = selectedObject();
    if (!obj) return;
    const value = nameInput.value.slice(0, 24);
    if (!value.trim()) return;
    scene = updateObject(scene, obj.id, { name: value });
    const fresh = selectedObject();
    if (fresh) $('editor-title').textContent = fresh.name;
    renderObjectList();
    syncMaterialUI();
    saveScene();
  });
  nameInput.addEventListener('blur', () => { if (selectedObject()) syncEditor(); });

  const rot = $('obj-rotY');
  rot.addEventListener('input', () => {
    const obj = selectedObject();
    if (!obj) return;
    const value = Number(rot.value);
    if (!Number.isFinite(value)) return;
    scene = updateObject(scene, obj.id, { rotY: value });
    $('out-rotY').textContent = `${Math.round(value)}°`;
    saveScene();
    requestPreview();
  });

  const colorInput = $('obj-color');
  colorInput.addEventListener('input', () => {
    const obj = selectedObject();
    if (!obj) return;
    scene = updateObject(scene, obj.id, { color: normalizeHex(colorInput.value, obj.color) });
    renderObjectList();
    saveScene();
    requestPreview();
  });

  $('btn-snap').addEventListener('click', () => {
    const obj = selectedObject();
    if (!obj) return;
    scene = snapObjectToGround(scene, obj.id);
    afterSceneChange();
    toast(`"${obj.name}" 오브젝트를 바닥에 붙였습니다.`);
  });

  $('btn-duplicate').addEventListener('click', () => {
    const obj = selectedObject();
    if (!obj) return;
    const newId = makeId(obj.type);
    scene = duplicateObject(scene, obj.id, newId);
    selectedId = newId;
    clearObjectError();
    afterSceneChange();
    toast(`"${obj.name}" 오브젝트를 복제했습니다.`);
  });

  $('btn-delete').addEventListener('click', () => {
    const obj = selectedObject();
    if (!obj) return;
    scene = removeObject(scene, obj.id);
    selectedId = pickDefaultSelection();
    clearObjectError();
    afterSceneChange();
    toast(`"${obj.name}" 오브젝트를 삭제했습니다.`);
  });
}

function bindLightingPanel() {
  document.querySelectorAll('[data-material]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const obj = selectedObject();
      if (!obj) {
        toast('먼저 ‘장면’ 탭에서 오브젝트를 추가하거나 선택해 주세요.');
        return;
      }
      scene = updateObject(scene, obj.id, { material: btn.dataset.material });
      saveScene();
      syncMaterialUI();
      requestPreview();
    });
  });

  document.querySelectorAll('[data-light-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = lightingPresets().find((p) => p.id === btn.dataset.lightPreset);
      if (!preset) return;
      scene = updateLighting(scene, preset.lighting);
      syncLightingUI();
      saveScene();
      requestPreview();
      toast(`"${preset.name}" 조명을 적용했습니다.`);
    });
  });

  bindRange('light-keyAngle', 'out-keyAngle', (v) => `${Math.round(v)}°`, (v) => { scene = updateLighting(scene, { keyAngle: v }); });
  bindRange('light-softness', 'out-softness', (v) => formatNumber(v, 2), (v) => { scene = updateLighting(scene, { softness: v }); });
  bindRange('light-rim', 'out-rim', (v) => formatNumber(v, 2), (v) => { scene = updateLighting(scene, { rim: v }); });
  bindRange('light-exposure', 'out-exposure', (v) => v.toFixed(2), (v) => { scene = updateLighting(scene, { exposure: v }); });

  const bgInput = $('light-bgColor');
  bgInput.addEventListener('input', () => {
    const value = normalizeHex(bgInput.value, scene.lighting.bgColor);
    scene = updateLighting(scene, { bgColor: value });
    syncSwatches();
    saveScene();
    requestPreview();
  });

  document.querySelectorAll('[data-bg]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const value = normalizeHex(btn.dataset.bg, scene.lighting.bgColor);
      scene = updateLighting(scene, { bgColor: value });
      syncLightingUI();
      saveScene();
      requestPreview();
    });
  });
}

function setGuide(guide) {
  if (!GUIDE_ORDER.includes(guide) || scene.camera.guide === guide) return;
  scene = updateCamera(scene, { guide });
  syncCameraUI();
  updateGuideButton();
  drawGuides();
  saveScene();
}

function bindCameraPanel() {
  bindRange('cam-distance', 'out-distance', (v) => v.toFixed(2), (v) => { scene = updateCamera(scene, { distance: v }); });
  bindRange('cam-height', 'out-height', (v) => v.toFixed(2), (v) => { scene = updateCamera(scene, { height: v }); });
  bindRange('cam-azimuth', 'out-azimuth', (v) => `${Math.round(v)}°`, (v) => { scene = updateCamera(scene, { azimuth: v }); });
  bindRange('cam-focal', 'out-focal', (v) => `${Math.round(v)}mm`, (v) => { scene = updateCamera(scene, { focal: v }); });
  bindRange('cam-targetY', 'out-targetY', (v) => v.toFixed(2), (v) => { scene = updateCamera(scene, { targetY: v }); });

  document.querySelectorAll('[data-cam-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = cameraPresets().find((p) => p.id === btn.dataset.camPreset);
      if (!preset) return;
      scene = updateCamera(scene, preset.camera);
      syncCameraUI();
      saveScene();
      requestPreview();
      toast(`"${preset.name}" 카메라 구도를 적용했습니다.`);
    });
  });

  document.querySelectorAll('[data-guide]').forEach((btn) => {
    btn.addEventListener('click', () => setGuide(btn.dataset.guide));
  });
}

function bindExportPanel() {
  $('save-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const input = $('preset-name');
    const err = $('preset-error');
    const result = validatePresetName(input.value, presets);
    if (!result.ok) {
      input.setAttribute('aria-invalid', 'true');
      showError(err, result.error);
      input.focus();
      return;
    }
    input.removeAttribute('aria-invalid');
    hideError(err);
    presets = addPreset(presets, {
      id: makeId('preset'),
      name: result.value,
      savedAt: new Date().toISOString(),
      scene,
    });
    savePresets();
    input.value = '';
    renderPresets();
    toast(`"${result.value}" 장면을 저장했습니다.`);
  });

  $('preset-name').addEventListener('input', () => {
    $('preset-name').removeAttribute('aria-invalid');
    hideError($('preset-error'));
  });

  $('btn-export').addEventListener('click', () => {
    handleExport().catch(() => {
      exportRunning = false;
      $('btn-export').disabled = false;
      busyEl.hidden = true;
    });
  });
}

function bindStage() {
  $('btn-guide').addEventListener('click', () => {
    const index = GUIDE_ORDER.indexOf(scene.camera.guide);
    setGuide(GUIDE_ORDER[(index + 1) % GUIDE_ORDER.length]);
  });
  bindStageDrag();
}

/* ---------- Boot ---------- */

function boot() {
  toastEl = $('toast');
  busyEl = $('render-busy');
  stageFrame = $('stage-frame');
  viewCanvas = $('view');
  guideCanvas = $('guides');
  if (!toastEl || !busyEl || !stageFrame || !viewCanvas || !guideCanvas) return;
  viewCtx = viewCanvas.getContext('2d');
  guideCtx = guideCanvas.getContext('2d');
  if (!viewCtx || !guideCtx) return;
  viewCanvas.width = PREVIEW_W;
  viewCanvas.height = PREVIEW_H;
  guideCanvas.width = PREVIEW_W;
  guideCanvas.height = PREVIEW_H;
  previewImage = viewCtx.createImageData(PREVIEW_W, PREVIEW_H);
  previewData = previewImage.data;

  loadState();
  renderTemplates();
  renderPresets();
  bindTabs();
  bindStage();
  bindScenePanel();
  bindLightingPanel();
  bindCameraPanel();
  bindExportPanel();
  setTab('scene');
  syncSceneUI();
  drawGuides();
  requestPreview();

  window.addEventListener('pagehide', () => {
    saveScene();
    savePresets();
  });
}

boot();
