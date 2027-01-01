import {
  animateLight, applyHeightBrush, clamp, estimateHeightMap, fitSize, hexToRgb, LIMITS,
  renderScene,
} from './logic.js';
import {
  ANIM_MODES, DEFAULT_AMBIENT, DEFAULT_ANIM, DEFAULT_QUANT, PRESETS, applyPreset,
  createLight, createScene, parseScene, serializeScene,
} from './scene.js';
import { makeSampleSprite } from './sample.js';
import {
  deleteProjectFromStore, listProjects, loadCurrentScene, saveCurrentScene, saveProjectToStore,
} from './projects.js';
import {
  canvasToPngBlob, downloadBlob, downloadText, filenameStamp, formatSavedAt, pixelsToCanvas,
  renderSheetCanvas,
} from './files.js';

const $ = (id) => document.getElementById(id);
const view = $('view');
const overlay = $('overlay');
const stage = $('stage');
let vctx = null;

const TOOL_HINTS = {
  light: '빛 도구: 조명을 끌어 옮기거나 빈 곳을 눌러 새 조명을 놓으세요.',
  raise: '높이 + 도구: 캔버스를 문질러 픽셀 높이를 올리세요.',
  lower: '높이 − 도구: 캔버스를 문질러 픽셀 높이를 내리세요.',
};
const LIGHT_FIELD_IDS = ['lightColor', 'lightAnim', 'lightIntensity', 'lightRadius', 'lightElevation', 'lightX', 'lightY'];

const state = {
  width: 0,
  height: 0,
  sprite: null,
  heightMap: null,
  lights: [],
  activeLightId: null,
  ambient: { ...DEFAULT_AMBIENT },
  quant: { ...DEFAULT_QUANT },
  anim: { ...DEFAULT_ANIM },
  tool: 'light',
  brushRadius: 2,
};

let playing = false;
let currentFrame = 0;
let rafId = 0;
let playStart = 0;
let drag = null;
let brushCursor = null;
let statusTimer = 0;
let saveTimer = 0;
let projects = [];

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function errorText(err) {
  return err && err.message ? err.message : '알 수 없는 오류가 발생했습니다.';
}

function showStatus(message, kind = 'ok') {
  const el = $('status');
  el.textContent = message;
  el.classList.toggle('error', kind === 'error');
  clearTimeout(statusTimer);
  if (message) {
    statusTimer = setTimeout(() => {
      el.textContent = '';
      el.classList.remove('error');
    }, 7000);
  }
}

function activeLight() {
  return state.lights.find((l) => l.id === state.activeLightId) || null;
}

function nextLightId() {
  let id = 1;
  const used = new Set(state.lights.map((l) => l.id));
  while (used.has(id)) id++;
  return id;
}

function makeSampleScene() {
  const s = makeSampleSprite();
  const scene = createScene(s.data, s.width, s.height, { x: 30.5, y: 18.5 });
  scene.heightMap = estimateHeightMap(s.data, s.width, s.height);
  scene.lights[0].radius = 27;
  scene.lights[0].elevation = 12;
  scene.lights[0].intensity = 1.9;
  scene.lights[0].color = '#ffb45a';
  scene.lights[0].anim = 'flicker';
  return scene;
}

function syncMeta() {
  stage.dataset.tool = state.tool;
  document.querySelectorAll('[data-tool]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.tool === state.tool));
  });
  $('hint').textContent = TOOL_HINTS[state.tool] || '';
  $('brushRadiusOut').textContent = String(state.brushRadius);
  const frames = state.anim.frames;
  $('info').textContent = `${state.width}×${state.height} · 조명 ${state.lights.length}개 · ${frames}프레임${playing ? ' · 재생 중' : ''}`;
  $('exportInfo').textContent = `시트 크기: ${state.width * frames}×${state.height}px · ${frames}프레임 · ${state.anim.fps}fps`;
  const btn = $('btnPlay');
  btn.textContent = playing ? '정지' : '재생';
  btn.setAttribute('aria-pressed', String(playing));
}

function syncLightControls() {
  const l = activeLight();
  const sel = $('lightSelect');
  const sig = state.lights.map((x) => x.id + ':' + x.name).join('|');
  if (sel.dataset.sig !== sig) {
    sel.dataset.sig = sig;
    sel.textContent = '';
    if (!state.lights.length) {
      const o = document.createElement('option');
      o.value = '';
      o.textContent = '조명 없음';
      sel.appendChild(o);
    } else {
      state.lights.forEach((x, i) => {
        const o = document.createElement('option');
        o.value = String(x.id);
        o.textContent = `${i + 1}. ${x.name}`;
        sel.appendChild(o);
      });
    }
  }
  sel.disabled = state.lights.length === 0;
  sel.value = l ? String(l.id) : '';
  for (const id of LIGHT_FIELD_IDS) $(id).disabled = !l;
  $('btnDeleteLight').disabled = !l;
  if (!l) return;
  $('lightColor').value = hexToRgb(l.color) ? l.color.toLowerCase() : '#ffb45a';
  $('lightAnim').value = l.anim;
  $('lightIntensity').value = String(clamp(l.intensity, 0, 2.5));
  $('lightIntensityOut').textContent = l.intensity.toFixed(2);
  $('lightRadius').value = String(Math.round(clamp(l.radius, 4, 80)));
  $('lightRadiusOut').textContent = String(Math.round(l.radius));
  $('lightElevation').value = String(Math.round(clamp(l.elevation, 2, 48)));
  $('lightElevationOut').textContent = String(Math.round(l.elevation));
  $('lightX').min = '-8';
  $('lightX').max = String(state.width + 8);
  $('lightY').min = '-8';
  $('lightY').max = String(state.height + 8);
  $('lightX').value = String(Math.round(l.x * 10) / 10);
  $('lightY').value = String(Math.round(l.y * 10) / 10);
}

function syncLookControls() {
  $('ambientColor').value = hexToRgb(state.ambient.color) ? state.ambient.color.toLowerCase() : '#26325c';
  $('ambientIntensity').value = String(clamp(state.ambient.intensity, 0, 1.5));
  $('ambientIntensityOut').textContent = Number(state.ambient.intensity).toFixed(2);
  $('quantLevels').value = String(clamp(Math.round(state.quant.levels), 2, 16));
  $('quantLevelsOut').textContent = String(Math.round(state.quant.levels));
  $('quantDither').checked = !!state.quant.dither;
  $('quantDitherStrength').value = String(clamp(state.quant.ditherStrength, 0, 1));
  $('quantDitherStrengthOut').textContent = Number(state.quant.ditherStrength).toFixed(2);
  $('quantDitherStrength').disabled = !state.quant.dither;
  $('animFrames').value = String(clamp(Math.round(state.anim.frames), 2, 16));
  $('animFramesOut').textContent = String(state.anim.frames);
  $('animFps').value = String(clamp(Math.round(state.anim.fps), 2, 12));
  $('animFpsOut').textContent = String(state.anim.fps);
}

function syncAll() {
  syncMeta();
  syncLightControls();
  syncLookControls();
}

function updateStageLayout() {
  const r = stage.getBoundingClientRect();
  if (!r.width || !r.height || !state.width || !state.height) return null;
  const scale = Math.min(r.width / state.width, r.height / state.height);
  const width = state.width * scale;
  const height = state.height * scale;
  const left = (r.width - width) / 2;
  const top = (r.height - height) / 2;
  view.style.left = `${left}px`;
  view.style.top = `${top}px`;
  view.style.width = `${width}px`;
  view.style.height = `${height}px`;
  if (view.width !== state.width) view.width = state.width;
  if (view.height !== state.height) view.height = state.height;
  return { left, top, width, height, scale };
}

function render() {
  if (!state.sprite) return;
  const viewRect = updateStageLayout();
  if (!vctx) vctx = view.getContext('2d');
  const animatedId = playing ? state.activeLightId : null;
  const frame = playing ? currentFrame : 0;
  const pixels = renderScene(state, frame, animatedId);
  vctx.putImageData(new ImageData(pixels, state.width, state.height), 0, 0);
  drawOverlay(viewRect);
}

function drawOverlay(viewRect = null) {
  const r = stage.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const bw = Math.max(1, Math.round(r.width * dpr));
  const bh = Math.max(1, Math.round(r.height * dpr));
  if (overlay.width !== bw || overlay.height !== bh) {
    overlay.width = bw;
    overlay.height = bh;
  }
  const ctx = overlay.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, r.width, r.height);
  const vr = viewRect || updateStageLayout();
  if (!vr) return;
  const frames = state.anim.frames;
  state.lights.forEach((light, index) => {
    const l = playing && light.id === state.activeLightId ? animateLight(light, currentFrame, frames) : light;
    const cx = vr.left + l.x * vr.scale;
    const cy = vr.top + l.y * vr.scale;
    const radius = Math.max(4, l.radius * vr.scale);
    const isActive = light.id === state.activeLightId;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = isActive ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.22)';
    ctx.lineWidth = isActive ? 1.25 : 1;
    ctx.setLineDash(isActive ? [] : [4, 4]);
    ctx.stroke();
    ctx.restore();
    const rgb = hexToRgb(light.color) || { r: 255, g: 180, b: 90 };
    const lum = (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, isActive ? 10 : 8, 0, Math.PI * 2);
    ctx.fillStyle = light.color;
    ctx.fill();
    ctx.lineWidth = isActive ? 2 : 1.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.stroke();
    ctx.fillStyle = lum > 0.55 ? '#1b1206' : '#ffffff';
    ctx.font = '700 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(index + 1), cx, cy + 0.5);
    ctx.restore();
  });
  if (brushCursor && state.tool !== 'light') {
    const cx = vr.left + brushCursor.x * vr.scale;
    const cy = vr.top + brushCursor.y * vr.scale;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(2, state.brushRadius * vr.scale), 0, Math.PI * 2);
    ctx.strokeStyle = state.tool === 'raise' ? 'rgba(255,214,145,0.95)' : 'rgba(150,200,255,0.95)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }
}

function startPlayback() {
  if (playing) return;
  if (!activeLight()) {
    showStatus('재생할 조명이 없습니다. 먼저 조명을 추가해 주세요.', 'error');
    return;
  }
  playing = true;
  currentFrame = 0;
  playStart = performance.now();
  syncMeta();
  render();
  rafId = requestAnimationFrame(tick);
}

function stopPlayback(silent = true) {
  if (!playing) return;
  playing = false;
  currentFrame = 0;
  if (rafId) cancelAnimationFrame(rafId);
  rafId = 0;
  syncMeta();
  render();
  if (!silent) showStatus('애니메이션을 정지했습니다.');
}

function tick(ts) {
  if (!playing) return;
  const frames = Math.max(1, state.anim.frames);
  const f = Math.floor(((ts - playStart) / 1000) * state.anim.fps) % frames;
  if (f !== currentFrame) {
    currentFrame = f;
    render();
  }
  rafId = requestAnimationFrame(tick);
}

function setActiveLight(id) {
  if (!state.lights.some((l) => l.id === id)) return;
  state.activeLightId = id;
  syncLightControls();
  render();
  scheduleSave();
}

function addLightAt(x, y) {
  if (state.lights.length >= LIMITS.maxLights) {
    showStatus(`조명은 최대 ${LIMITS.maxLights}개까지 놓을 수 있습니다.`, 'error');
    return null;
  }
  const id = nextLightId();
  const n = state.lights.length;
  const lx = x == null ? state.width * 0.5 + ((n % 3) - 1) * state.width * 0.12 : x;
  const ly = y == null ? state.height * 0.5 + ((n % 2) * 2 - 1) * 0.06 * state.height : y;
  const light = createLight(id, state.width, state.height, {
    x: clamp(lx, -8, state.width + 8),
    y: clamp(ly, -8, state.height + 8),
  });
  state.lights.push(light);
  state.activeLightId = id;
  syncLightControls();
  syncMeta();
  render();
  scheduleSave();
  return light;
}

function deleteActiveLight() {
  const l = activeLight();
  if (!l) {
    showStatus('삭제할 조명이 없습니다.', 'error');
    return;
  }
  const idx = state.lights.indexOf(l);
  state.lights.splice(idx, 1);
  state.activeLightId = state.lights.length ? state.lights[Math.min(idx, state.lights.length - 1)].id : null;
  if (!state.lights.length && playing) stopPlayback(true);
  syncLightControls();
  syncMeta();
  render();
  scheduleSave();
  showStatus(state.lights.length ? '조명을 삭제했습니다.' : '조명을 모두 삭제했습니다. 주변광만 남습니다.');
}

function applyScene(scene) {
  stopPlayback(true);
  state.width = scene.width;
  state.height = scene.height;
  state.sprite = scene.sprite;
  state.heightMap = scene.heightMap;
  state.lights = scene.lights.map((l) => ({ ...l }));
  state.activeLightId = scene.activeLightId ?? null;
  state.ambient = { ...DEFAULT_AMBIENT, ...scene.ambient };
  state.quant = { ...DEFAULT_QUANT, ...scene.quant };
  state.anim = { ...DEFAULT_ANIM, ...scene.anim };
  if (!state.lights.some((l) => l.id === state.activeLightId)) {
    state.activeLightId = state.lights.length ? state.lights[0].id : null;
  }
  drag = null;
  brushCursor = null;
  stage.classList.remove('dragging');
  syncAll();
  render();
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveCurrentScene(state, safeStorage());
  }, 350);
}

function flushSave() {
  clearTimeout(saveTimer);
  saveCurrentScene(state, safeStorage());
}

function spritePointFromEvent(e) {
  const r = stage.getBoundingClientRect();
  const vr = updateStageLayout();
  if (!vr) return null;
  return {
    x: (e.clientX - r.left - vr.left) / vr.scale,
    y: (e.clientY - r.top - vr.top) / vr.scale,
  };
}

function lightAtCurrentFrame(light) {
  return playing && light.id === state.activeLightId
    ? animateLight(light, currentFrame, state.anim.frames)
    : light;
}

function hitLight(pt) {
  const vr = updateStageLayout();
  if (!vr) return null;
  const tol = 12 / vr.scale;
  let best = null;
  let bestDist = Infinity;
  for (const light of state.lights) {
    const l = lightAtCurrentFrame(light);
    const d = Math.hypot(l.x - pt.x, l.y - pt.y);
    if (d <= tol && d < bestDist) {
      best = light;
      bestDist = d;
    }
  }
  return best;
}

function paintHeightAt(pt) {
  if (!pt || state.tool === 'light') return;
  if (pt.x < -2 || pt.y < -2 || pt.x > state.width + 2 || pt.y > state.height + 2) return;
  const delta = state.tool === 'raise' ? 0.12 : -0.12;
  state.heightMap = applyHeightBrush(
    state.heightMap, state.width, state.height, pt.x, pt.y, state.brushRadius, delta, state.sprite,
  );
  render();
  scheduleSave();
}

function onPointerDown(e) {
  if (!state.sprite) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  const pt = spritePointFromEvent(e);
  if (!pt) return;
  try {
    overlay.setPointerCapture(e.pointerId);
  } catch {
    // pointer capture is optional
  }
  if (playing) stopPlayback(true);
  if (state.tool === 'light') {
    const hit = hitLight(pt);
    if (hit) {
      state.activeLightId = hit.id;
      syncLightControls();
      drag = { kind: 'light', id: hit.id, ox: hit.x - pt.x, oy: hit.y - pt.y };
    } else {
      const l = addLightAt(clamp(pt.x, -8, state.width + 8), clamp(pt.y, -8, state.height + 8));
      if (!l) {
        drag = null;
        return;
      }
      drag = { kind: 'light', id: l.id, ox: 0, oy: 0 };
    }
    brushCursor = null;
    stage.classList.add('dragging');
    render();
  } else {
    drag = { kind: 'height' };
    brushCursor = pt;
    paintHeightAt(pt);
  }
  e.preventDefault();
}

function onPointerMove(e) {
  if (!state.sprite) return;
  if (!drag) {
    updateBrushCursor(e);
    return;
  }
  const pt = spritePointFromEvent(e);
  if (!pt) return;
  if (drag.kind === 'light') {
    const l = state.lights.find((x) => x.id === drag.id);
    if (!l) return;
    l.x = clamp(pt.x + drag.ox, -8, state.width + 8);
    l.y = clamp(pt.y + drag.oy, -8, state.height + 8);
    syncLightControls();
    render();
    scheduleSave();
  } else if (drag.kind === 'height') {
    brushCursor = pt;
    paintHeightAt(pt);
  }
}

function updateBrushCursor(e) {
  if (state.tool === 'light') {
    if (brushCursor) {
      brushCursor = null;
      drawOverlay();
    }
    return;
  }
  const pt = spritePointFromEvent(e);
  const near = pt && pt.x > -state.brushRadius && pt.y > -state.brushRadius
    && pt.x < state.width + state.brushRadius && pt.y < state.height + state.brushRadius;
  if (!near) {
    if (brushCursor) {
      brushCursor = null;
      drawOverlay();
    }
    return;
  }
  if (!brushCursor || Math.abs(brushCursor.x - pt.x) > 0.05 || Math.abs(brushCursor.y - pt.y) > 0.05) {
    brushCursor = pt;
    drawOverlay();
  }
}

function endDrag(e) {
  if (!drag) return;
  drag = null;
  stage.classList.remove('dragging');
  try {
    if (e && overlay.hasPointerCapture && overlay.hasPointerCapture(e.pointerId)) {
      overlay.releasePointerCapture(e.pointerId);
    }
  } catch {
    // ignore
  }
  scheduleSave();
  render();
}

function onOverlayKeyDown(e) {
  const l = activeLight();
  if (!l || state.tool !== 'light') return;
  const step = e.shiftKey ? 2 : 0.5;
  let dx = 0;
  let dy = 0;
  if (e.key === 'ArrowLeft') dx = -step;
  else if (e.key === 'ArrowRight') dx = step;
  else if (e.key === 'ArrowUp') dy = -step;
  else if (e.key === 'ArrowDown') dy = step;
  else return;
  e.preventDefault();
  if (playing) stopPlayback(true);
  l.x = clamp(l.x + dx, -8, state.width + 8);
  l.y = clamp(l.y + dy, -8, state.height + 8);
  syncLightControls();
  render();
  scheduleSave();
}

function refreshProjects(selectedId = null) {
  projects = listProjects(safeStorage());
  const sel = $('savedList');
  sel.textContent = '';
  if (!projects.length) {
    const o = document.createElement('option');
    o.value = '';
    o.textContent = '저장된 프로젝트가 없습니다';
    sel.appendChild(o);
    sel.disabled = true;
  } else {
    sel.disabled = false;
    for (const p of projects) {
      const o = document.createElement('option');
      o.value = p.id;
      o.textContent = `${p.name} · ${formatSavedAt(p.savedAt)}`;
      sel.appendChild(o);
    }
    sel.value = selectedId && projects.some((p) => p.id === selectedId) ? selectedId : projects[0].id;
  }
  const none = projects.length === 0;
  $('btnLoadProject').disabled = none;
  $('btnDeleteProject').disabled = none;
}

function onSaveProject() {
  const input = $('projectName');
  let name = input.value.trim();
  if (!name) {
    name = `내 장면 ${projects.length + 1}`;
    input.value = name;
  }
  const res = saveProjectToStore({ name, scene: state }, safeStorage());
  if (!res.ok) {
    showStatus('저장 실패: ' + res.error, 'error');
    return;
  }
  refreshProjects(res.entry.id);
  flushSave();
  showStatus(`"${res.entry.name}" 프로젝트를 저장했습니다.`);
}

function onLoadProject() {
  const id = $('savedList').value;
  const entry = projects.find((p) => p.id === id);
  if (!entry) {
    showStatus('불러올 프로젝트를 선택해 주세요.', 'error');
    return;
  }
  const parsed = parseScene(entry.scene);
  if (!parsed.ok) {
    showStatus('불러오기 실패: ' + parsed.error, 'error');
    return;
  }
  applyScene(parsed.scene);
  $('projectName').value = entry.name;
  scheduleSave();
  showStatus(`"${entry.name}" 프로젝트를 불러왔습니다.`);
}

function onDeleteProject() {
  const id = $('savedList').value;
  const entry = projects.find((p) => p.id === id);
  if (!entry) {
    showStatus('삭제할 프로젝트를 선택해 주세요.', 'error');
    return;
  }
  const res = deleteProjectFromStore(id, safeStorage());
  if (!res.ok) {
    showStatus('삭제 실패: ' + res.error, 'error');
    return;
  }
  refreshProjects();
  showStatus(`"${entry.name}" 프로젝트를 삭제했습니다.`);
}

async function decodePng(file) {
  if (!file) throw new Error('PNG 파일을 선택하지 않았습니다.');
  const isPng = file.type === 'image/png' || /\.png$/i.test(file.name || '');
  if (!isPng) throw new Error('PNG 파일만 불러올 수 있습니다.');
  if (file.size > LIMITS.maxUploadBytes) throw new Error('파일이 너무 큽니다. 8MB 이하의 PNG를 선택해 주세요.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('이미지를 읽지 못했습니다. 올바른 PNG 파일인지 확인해 주세요.'));
      image.src = url;
    });
    const nw = img.naturalWidth || img.width;
    const nh = img.naturalHeight || img.height;
    if (!nw || !nh) throw new Error('이미지 크기를 읽지 못했습니다.');
    const fit = fitSize(nw, nh, LIMITS.maxSide);
    if (fit.width < LIMITS.minSide || fit.height < LIMITS.minSide) {
      throw new Error(`가로와 세로가 모두 ${LIMITS.minSide}px 이상인 PNG를 사용해 주세요.`);
    }
    const canvas = document.createElement('canvas');
    canvas.width = fit.width;
    canvas.height = fit.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0, fit.width, fit.height);
    const imageData = ctx.getImageData(0, 0, fit.width, fit.height);
    return {
      width: fit.width,
      height: fit.height,
      data: imageData.data,
      resized: fit.width !== nw || fit.height !== nh,
      naturalWidth: nw,
      naturalHeight: nh,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function onPngChosen(e) {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const img = await decodePng(file);
    const scene = createScene(img.data, img.width, img.height);
    scene.heightMap = estimateHeightMap(img.data, img.width, img.height);
    applyScene(scene);
    $('projectName').value = '';
    scheduleSave();
    const note = img.resized ? ` (원본 ${img.naturalWidth}×${img.naturalHeight} → ${img.width}×${img.height})` : '';
    showStatus(`PNG를 불러왔습니다${note}. 높이 맵을 자동으로 추정했습니다.`);
  } catch (err) {
    showStatus('PNG 불러오기 실패: ' + errorText(err), 'error');
  }
}

async function onJsonChosen(e) {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    if (file.size > LIMITS.maxUploadBytes) throw new Error('파일이 너무 큽니다. 8MB 이하의 JSON을 선택해 주세요.');
    const text = await file.text();
    const parsed = parseScene(text);
    if (!parsed.ok) {
      showStatus('JSON 가져오기 실패: ' + parsed.error, 'error');
      return;
    }
    applyScene(parsed.scene);
    scheduleSave();
    showStatus('장면 JSON을 가져왔습니다.');
  } catch (err) {
    showStatus('JSON 가져오기 실패: ' + errorText(err), 'error');
  }
}

function onJsonExport() {
  try {
    const text = JSON.stringify(serializeScene(state), null, 2);
    downloadText(text, `pixel-relight-scene-${filenameStamp()}.json`);
    showStatus('장면 JSON을 내보냈습니다.');
  } catch (err) {
    showStatus('JSON 내보내기 실패: ' + errorText(err), 'error');
  }
}

async function exportPng() {
  try {
    const animatedId = playing ? state.activeLightId : null;
    const pixels = renderScene(state, playing ? currentFrame : 0, animatedId);
    const blob = await canvasToPngBlob(pixelsToCanvas(pixels, state.width, state.height));
    downloadBlob(blob, `pixel-relight-${filenameStamp()}.png`);
    showStatus(`PNG를 저장했습니다 (${state.width}×${state.height}).`);
  } catch (err) {
    showStatus('PNG 저장 실패: ' + errorText(err), 'error');
  }
}

async function exportSheet() {
  try {
    const frames = state.anim.frames;
    const blob = await canvasToPngBlob(renderSheetCanvas(state));
    downloadBlob(blob, `pixel-relight-sheet-${frames}f-${filenameStamp()}.png`);
    let extra = '';
    const l = activeLight();
    if (!l) extra = ' 조명이 없어 모든 프레임이 같습니다.';
    else if (l.anim === 'none') extra = ' 선택한 조명에 애니메이션이 없어 모든 프레임이 같습니다.';
    showStatus(`스프라이트 시트를 저장했습니다 (${state.width * frames}×${state.height}, ${frames}프레임).${extra}`);
  } catch (err) {
    showStatus('시트 저장 실패: ' + errorText(err), 'error');
  }
}

function bindTools() {
  document.querySelectorAll('[data-tool]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tool = btn.dataset.tool;
      if (!TOOL_HINTS[tool]) return;
      state.tool = tool;
      brushCursor = null;
      syncMeta();
      drawOverlay();
    });
  });
  $('brushRadius').addEventListener('input', (e) => {
    const v = parseFloat(e.target.value);
    if (!Number.isFinite(v)) return;
    state.brushRadius = clamp(v, 1, 6);
    syncMeta();
    drawOverlay();
  });
  $('btnResetHeight').addEventListener('click', () => {
    if (!state.sprite) return;
    state.heightMap = estimateHeightMap(state.sprite, state.width, state.height);
    render();
    scheduleSave();
    showStatus('높이 맵을 이미지 밝기로 다시 추정했습니다.');
  });
  $('btnSample').addEventListener('click', () => {
    applyScene(makeSampleScene());
    $('projectName').value = '';
    scheduleSave();
    showStatus('샘플 장면으로 되돌렸습니다.');
  });
  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = PRESETS.find((p) => p.id === btn.dataset.preset);
      if (!preset) return;
      let l = activeLight();
      if (!l) {
        l = addLightAt(null, null);
        if (!l) return;
      }
      Object.assign(l, applyPreset(l, preset, state.width, state.height));
      state.ambient = { ...state.ambient, ...preset.ambient };
      state.quant = { ...state.quant, ...preset.quant };
      if (playing) {
        currentFrame = 0;
        playStart = performance.now();
      }
      syncAll();
      render();
      scheduleSave();
      showStatus(`${preset.label} 프리셋을 적용했습니다.`);
    });
  });
}

function bindLightControls() {
  $('lightSelect').addEventListener('change', (e) => {
    const id = Number(e.target.value);
    if (state.lights.some((l) => l.id === id)) setActiveLight(id);
  });
  $('btnAddLight').addEventListener('click', () => {
    const l = addLightAt(null, null);
    if (l) showStatus('새 조명을 추가했습니다. 끌어서 옮겨 보세요.');
  });
  $('btnDeleteLight').addEventListener('click', deleteActiveLight);
  $('lightColor').addEventListener('input', (e) => {
    const l = activeLight();
    if (!l || !hexToRgb(e.target.value)) return;
    l.color = e.target.value;
    render();
    scheduleSave();
  });
  $('lightAnim').addEventListener('change', (e) => {
    const l = activeLight();
    if (!l || !ANIM_MODES.some((m) => m.id === e.target.value)) return;
    l.anim = e.target.value;
    if (playing) {
      currentFrame = 0;
      playStart = performance.now();
    }
    render();
    scheduleSave();
  });
  const bindRange = (id, apply) => {
    $(id).addEventListener('input', (e) => {
      const l = activeLight();
      if (!l) return;
      const v = parseFloat(e.target.value);
      if (!Number.isFinite(v)) return;
      apply(l, v);
      syncLightControls();
      render();
      scheduleSave();
    });
  };
  bindRange('lightIntensity', (l, v) => { l.intensity = clamp(v, 0, 2.5); });
  bindRange('lightRadius', (l, v) => { l.radius = clamp(v, 4, 80); });
  bindRange('lightElevation', (l, v) => { l.elevation = clamp(v, 2, 48); });
  const bindAxis = (id, key, maxOf) => {
    $(id).addEventListener('change', (e) => {
      const l = activeLight();
      if (!l) return;
      const v = parseFloat(e.target.value);
      if (!Number.isFinite(v)) {
        showStatus(`${key.toUpperCase()} 위치는 숫자로 입력해 주세요.`, 'error');
        syncLightControls();
        return;
      }
      const max = maxOf() + 8;
      l[key] = clamp(v, -8, max);
      syncLightControls();
      render();
      scheduleSave();
      if (v !== l[key]) showStatus(`조명 위치는 -8~${max} 범위로 맞췄습니다.`);
    });
  };
  bindAxis('lightX', 'x', () => state.width);
  bindAxis('lightY', 'y', () => state.height);
}

function bindLookControls() {
  $('ambientColor').addEventListener('input', (e) => {
    if (!hexToRgb(e.target.value)) return;
    state.ambient.color = e.target.value;
    render();
    scheduleSave();
  });
  $('ambientIntensity').addEventListener('input', (e) => {
    const v = parseFloat(e.target.value);
    if (!Number.isFinite(v)) return;
    state.ambient.intensity = clamp(v, 0, 1.5);
    syncLookControls();
    render();
    scheduleSave();
  });
  $('quantLevels').addEventListener('input', (e) => {
    const v = parseFloat(e.target.value);
    if (!Number.isFinite(v)) return;
    state.quant.levels = Math.round(clamp(v, 2, 16));
    syncLookControls();
    render();
    scheduleSave();
  });
  $('quantDither').addEventListener('change', (e) => {
    state.quant.dither = !!e.target.checked;
    syncLookControls();
    render();
    scheduleSave();
  });
  $('quantDitherStrength').addEventListener('input', (e) => {
    const v = parseFloat(e.target.value);
    if (!Number.isFinite(v)) return;
    state.quant.ditherStrength = clamp(v, 0, 1);
    syncLookControls();
    render();
    scheduleSave();
  });
  const bindAnim = (id, key, lo, hi) => {
    $(id).addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      if (!Number.isFinite(v)) return;
      state.anim[key] = Math.round(clamp(v, lo, hi));
      if (playing) {
        currentFrame = 0;
        playStart = performance.now();
      }
      syncLookControls();
      syncMeta();
      render();
      scheduleSave();
    });
  };
  bindAnim('animFrames', 'frames', 2, 16);
  bindAnim('animFps', 'fps', 2, 12);
}

function bindProject() {
  $('btnSaveProject').addEventListener('click', onSaveProject);
  $('projectName').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      onSaveProject();
    }
  });
  $('btnLoadProject').addEventListener('click', onLoadProject);
  $('btnDeleteProject').addEventListener('click', onDeleteProject);
  $('btnJsonExport').addEventListener('click', onJsonExport);
  $('btnJsonImport').addEventListener('click', () => $('jsonInput').click());
  $('jsonInput').addEventListener('change', onJsonChosen);
  $('btnLoadPng').addEventListener('click', () => $('pngInput').click());
  $('pngInput').addEventListener('change', onPngChosen);
  $('btnExportPng').addEventListener('click', exportPng);
  $('btnExportSheet').addEventListener('click', exportSheet);
  $('btnPlay').addEventListener('click', () => {
    if (playing) stopPlayback(false);
    else startPlayback();
  });
}

function bindCanvas() {
  overlay.addEventListener('pointerdown', onPointerDown);
  overlay.addEventListener('pointermove', onPointerMove);
  overlay.addEventListener('pointerup', endDrag);
  overlay.addEventListener('pointercancel', endDrag);
  overlay.addEventListener('lostpointercapture', () => {
    if (drag) {
      drag = null;
      stage.classList.remove('dragging');
    }
  });
  overlay.addEventListener('pointerleave', () => {
    if (!drag && brushCursor) {
      brushCursor = null;
      drawOverlay();
    }
  });
  overlay.addEventListener('keydown', onOverlayKeyDown);
}

function observeResize() {
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      drawOverlay();
    });
    ro.observe(stage);
  }
  window.addEventListener('resize', () => {
    drawOverlay();
  });
}

function init() {
  const animSel = $('lightAnim');
  for (const m of ANIM_MODES) {
    const o = document.createElement('option');
    o.value = m.id;
    o.textContent = m.label;
    animSel.appendChild(o);
  }
  bindCanvas();
  bindTools();
  bindLightControls();
  bindLookControls();
  bindProject();
  refreshProjects();
  const restored = loadCurrentScene(safeStorage());
  if (restored) {
    applyScene(restored);
    showStatus('마지막 작업을 복원했습니다.');
  } else {
    applyScene(makeSampleScene());
    showStatus('샘플 장면을 불러왔습니다. 조명을 끌어 옮겨 보세요.');
  }
  observeResize();
  window.addEventListener('beforeunload', flushSave);
  window.addEventListener('pagehide', flushSave);
  requestAnimationFrame(() => {
    updateStageLayout();
    drawOverlay();
  });
}

init();
