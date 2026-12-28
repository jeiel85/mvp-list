import {
  PALETTE, SIZES, MAX_FRAMES, MIN_DURATION, MAX_DURATION, MAX_NAME_LENGTH, DEFAULT_DURATION,
  createBlankFrame, paintLine, pixelsEqual, clampHotspot, clampDuration, frameIndexAt,
  addBlankFrame, duplicateFrame, deleteFrame, moveFrame, updateFrameDuration,
  scaleFrame, serializeProject, deserializeProject, totalDuration,
} from './logic.js';
import { encodeCur, encodeAni, encodeSpriteSheet, msToJiffies } from './export.js';
import { TEMPLATES, instantiateTemplate, getTemplate } from './templates.js';

const SAVED_KEY = 'cursor-forge.saved.v1';
const SESSION_KEY = 'cursor-forge.session.v1';
const UNDO_LIMIT = 40;
const CELL = 12;
const CHECKER_A = '#241f3a';
const CHECKER_B = '#1b1730';
const DEFAULT_READOUT = '데스크톱 위를 움직이고 눌러서 클릭이 어디에 찍히는지 확인해 보세요.';

const $ = (id) => document.getElementById(id);

const dom = {
  canvas: $('editorCanvas'), hint: $('editorHint'),
  hotspotX: $('hotspotX'), hotspotY: $('hotspotY'), hotspotError: $('hotspotError'),
  palette: $('palette'),
  mirrorBtn: $('mirrorBtn'), onionBtn: $('onionBtn'), gridBtn: $('gridBtn'),
  undoBtn: $('undoBtn'), redoBtn: $('redoBtn'), clearBtn: $('clearBtn'),
  frameStrip: $('frameStrip'), frameCount: $('frameCount'),
  addFrameBtn: $('addFrameBtn'), dupFrameBtn: $('dupFrameBtn'), delFrameBtn: $('delFrameBtn'),
  moveLeftBtn: $('moveLeftBtn'), moveRightBtn: $('moveRightBtn'),
  durationInput: $('durationInput'), playBtn: $('playBtn'), timelineError: $('timelineError'),
  desktop: $('desktop'), previewCursor: $('previewCursor'), previewBadge: $('previewBadge'),
  rippleLayer: $('rippleLayer'), clickReadout: $('clickReadout'),
  exportCur: $('exportCur'), exportAni: $('exportAni'), exportPng: $('exportPng'), exportStatus: $('exportStatus'),
  templateGrid: $('templateGrid'),
  saveForm: $('saveForm'), projectName: $('projectName'), newBtn: $('newBtn'),
  nameError: $('nameError'), savedList: $('savedList'),
  toast: $('toast'),
  sizeRadios: Array.from(document.querySelectorAll('input[name="size"]')),
  toolRadios: Array.from(document.querySelectorAll('input[name="tool"]')),
};

const state = {
  project: null,
  activeFrame: 0,
  color: 1,
  tool: 'pen',
  mirror: false,
  onion: true,
  grid: false,
  playing: true,
  undoStack: [],
  redoStack: [],
  previewFrame: 0,
  animElapsed: 0,
  pointer: null,
  clickCount: 0,
  kbCell: { x: 0, y: 0 },
  keyboardCursor: false,
  stroke: null,
};

let toastTimer = 0;
let sessionTimer = 0;
let lastTickTime = 0;

function showToast(message) {
  dom.toast.textContent = message;
  dom.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => dom.toast.classList.remove('show'), 2600);
}

function setError(el, message) {
  if (message) {
    el.textContent = message;
    el.hidden = false;
  } else {
    el.textContent = '';
    el.hidden = true;
  }
}

function activeFrame() {
  return state.project.frames[state.activeFrame];
}

function startTimeOfFrame(index) {
  let sum = 0;
  for (let i = 0; i < index && i < state.project.frames.length; i++) {
    sum += clampDuration(state.project.frames[i].duration);
  }
  return sum;
}

function resetAnim() {
  state.activeFrame = Math.min(Math.max(0, state.activeFrame), state.project.frames.length - 1);
  state.animElapsed = startTimeOfFrame(state.activeFrame);
  state.previewFrame = currentPreviewIndex();
}

function clearRipples() {
  dom.rippleLayer.replaceChildren();
}

function resetReadout() {
  dom.clickReadout.textContent = DEFAULT_READOUT;
}

/* ---------- storage ---------- */
function loadSavedProjects() {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string' && item.project);
  } catch {
    return [];
  }
}

function writeSavedProjects(list) {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

function saveSession() {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify({
      project: serializeProject(state.project),
      activeFrame: state.activeFrame,
    }));
  } catch {
    /* storage may be full or blocked: the editor still works in memory */
  }
}

function scheduleSession() {
  clearTimeout(sessionTimer);
  sessionTimer = setTimeout(saveSession, 200);
}

function loadSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    const project = deserializeProject(data && data.project ? data.project : data);
    const active = Number.isInteger(data && data.activeFrame)
      ? Math.min(Math.max(0, data.activeFrame), project.frames.length - 1)
      : 0;
    return { project, activeFrame: active };
  } catch {
    return null;
  }
}

/* ---------- undo / redo ---------- */
function snapshotProject() {
  return {
    name: state.project.name,
    size: state.project.size,
    hotspot: { ...state.project.hotspot },
    frames: state.project.frames.map((frame) => ({ pixels: frame.pixels.slice(), duration: frame.duration })),
  };
}

function restoreProject(snapshot) {
  state.project = {
    name: snapshot.name,
    size: snapshot.size,
    hotspot: { ...snapshot.hotspot },
    frames: snapshot.frames.map((frame) => ({ pixels: frame.pixels.slice(), duration: frame.duration })),
  };
  state.activeFrame = Math.min(state.activeFrame, state.project.frames.length - 1);
}

function pushUndo(snapshot = snapshotProject()) {
  state.undoStack.push(snapshot);
  if (state.undoStack.length > UNDO_LIMIT) state.undoStack.shift();
  state.redoStack = [];
}

function afterProjectChange() {
  state.kbCell = {
    x: Math.min(state.kbCell.x, state.project.size - 1),
    y: Math.min(state.kbCell.y, state.project.size - 1),
  };
  resetAnim();
  clearRipples();
  state.clickCount = 0;
  resetReadout();
  setError(dom.hotspotError, '');
  dom.hotspotX.value = String(state.project.hotspot.x);
  dom.hotspotY.value = String(state.project.hotspot.y);
  dom.projectName.value = state.project.name;
  dom.projectName.removeAttribute('aria-invalid');
  renderAll();
  saveSession();
}

function undo() {
  const snapshot = state.undoStack.pop();
  if (!snapshot) {
    showToast('되돌릴 작업이 없어요.');
    return;
  }
  state.redoStack.push(snapshotProject());
  restoreProject(snapshot);
  afterProjectChange();
  showToast('되돌렸어요.');
}

function redo() {
  const snapshot = state.redoStack.pop();
  if (!snapshot) {
    showToast('다시 실행할 작업이 없어요.');
    return;
  }
  state.undoStack.push(snapshotProject());
  restoreProject(snapshot);
  afterProjectChange();
  showToast('다시 실행했어요.');
}

/* ---------- drawing helpers ---------- */
let checkerSource = null;
function checkerPattern(ctx) {
  if (!checkerSource) {
    const tile = document.createElement('canvas');
    tile.width = CELL * 2;
    tile.height = CELL * 2;
    const tctx = tile.getContext('2d');
    tctx.fillStyle = CHECKER_A;
    tctx.fillRect(0, 0, CELL * 2, CELL * 2);
    tctx.fillStyle = CHECKER_B;
    tctx.fillRect(0, 0, CELL, CELL);
    tctx.fillRect(CELL, CELL, CELL, CELL);
    checkerSource = tile;
  }
  return ctx.createPattern(checkerSource, 'repeat');
}

function drawPixels(ctx, pixels, size, cell, alpha = 1, colorOverride = null) {
  ctx.globalAlpha = alpha;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const value = pixels[y * size + x];
      if (value === 0) continue;
      ctx.fillStyle = colorOverride || PALETTE[value].hex;
      ctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }
  ctx.globalAlpha = 1;
}

function drawHotspotMarker(ctx, hotspot, cell) {
  const cx = (hotspot.x + 0.5) * cell;
  const cy = (hotspot.y + 0.5) * cell;
  const radius = cell * 1.05;
  const arm = radius + cell * 0.85;
  const stroke = (color, width) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.moveTo(cx - arm, cy);
    ctx.lineTo(cx + arm, cy);
    ctx.moveTo(cx, cy - arm);
    ctx.lineTo(cx, cy + arm);
    ctx.stroke();
  };
  ctx.save();
  stroke('rgba(13, 10, 26, 0.9)', 4);
  stroke('#ffd166', 2);
  ctx.restore();
}

function renderEditor() {
  const { size, frames, hotspot } = state.project;
  const pixels = activeFrame().pixels;
  const canvas = dom.canvas;
  const width = size * CELL;
  if (canvas.width !== width || canvas.height !== width) {
    canvas.width = width;
    canvas.height = width;
  }
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = checkerPattern(ctx);
  ctx.fillRect(0, 0, width, width);

  if (state.onion && frames.length > 1) {
    const prev = frames[(state.activeFrame - 1 + frames.length) % frames.length];
    drawPixels(ctx, prev.pixels, size, CELL, 0.4, '#7bdff2');
  }
  drawPixels(ctx, pixels, size, CELL, 1);

  if (state.grid) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.11)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < size; i++) {
      const p = i * CELL + 0.5;
      ctx.moveTo(p, 0);
      ctx.lineTo(p, width);
      ctx.moveTo(0, p);
      ctx.lineTo(width, p);
    }
    ctx.stroke();
    ctx.restore();
  }

  drawHotspotMarker(ctx, hotspot, CELL);

  if (state.keyboardCursor) {
    const px = state.kbCell.x * CELL;
    const py = state.kbCell.y * CELL;
    ctx.save();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(13, 10, 26, 0.9)';
    ctx.strokeRect(px - 1.5, py - 1.5, CELL + 3, CELL + 3);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeRect(px, py, CELL, CELL);
    ctx.restore();
  }
}

function previewScale() {
  return state.project.size === 32 ? 2 : 1.5;
}

function positionPreviewCursor() {
  if (!state.pointer) return;
  const s = previewScale();
  dom.previewCursor.style.left = `${state.pointer.x - state.project.hotspot.x * s}px`;
  dom.previewCursor.style.top = `${state.pointer.y - state.project.hotspot.y * s}px`;
}

function drawPreviewCursor(frameIndex) {
  const { size, frames } = state.project;
  const frame = frames[Math.min(Math.max(0, frameIndex), frames.length - 1)];
  const cell = 6;
  const width = size * cell;
  const canvas = dom.previewCursor;
  if (canvas.width !== width || canvas.height !== width) {
    canvas.width = width;
    canvas.height = width;
  }
  canvas.style.width = `${size * previewScale()}px`;
  canvas.style.height = `${size * previewScale()}px`;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, width);
  ctx.imageSmoothingEnabled = false;
  drawPixels(ctx, frame.pixels, size, cell, 1);
  positionPreviewCursor();
}

function currentPreviewIndex() {
  const { frames } = state.project;
  if (!state.playing || frames.length <= 1) {
    return Math.min(state.activeFrame, frames.length - 1);
  }
  return frameIndexAt(frames, state.animElapsed);
}

function renderPreviewFrame() {
  state.previewFrame = currentPreviewIndex();
  drawPreviewCursor(state.previewFrame);
}

/* ---------- palette, tools and control sync ---------- */
function updateEditorHint() {
  if (state.tool === 'hotspot') {
    dom.hint.textContent = '캔버스에서 기준점을 놓을 칸을 누르거나 끌어 보세요. 그 칸이 실제 클릭이 찍히는 자리가 됩니다.';
  } else if (state.tool === 'eraser') {
    dom.hint.textContent = '지우개: 누르거나 끌어서 픽셀을 투명하게 지웁니다. 방향키와 스페이스로도 지울 수 있어요.';
  } else {
    dom.hint.textContent = '캔버스를 누르거나 끌어서 그려 보세요. 방향키로 칸을 옮기고 스페이스로도 칠할 수 있어요.';
  }
}

function setTool(tool) {
  state.tool = tool;
  for (const radio of dom.toolRadios) radio.checked = radio.value === tool;
  dom.canvas.style.cursor = tool === 'hotspot' ? 'cell' : tool === 'eraser' ? 'not-allowed' : 'crosshair';
  updateEditorHint();
}

function buildPalette() {
  const frag = document.createDocumentFragment();
  for (const entry of PALETTE.slice(1)) {
    const label = document.createElement('label');
    label.className = 'swatch';
    label.title = entry.name;
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'color';
    input.value = String(entry.index);
    input.checked = entry.index === state.color;
    input.setAttribute('aria-label', `${entry.name} 색상`);
    const swatch = document.createElement('span');
    swatch.style.background = entry.hex;
    label.append(input, swatch);
    frag.append(label);
  }
  dom.palette.replaceChildren(frag);
  dom.palette.addEventListener('change', (e) => {
    const target = e.target;
    if (!target || target.name !== 'color') return;
    state.color = Number(target.value);
    if (state.tool !== 'pen') setTool('pen');
  });
}

function syncControls() {
  const { size, hotspot, frames, name } = state.project;
  if (document.activeElement !== dom.projectName) dom.projectName.value = name;
  for (const radio of dom.sizeRadios) radio.checked = Number(radio.value) === size;
  dom.hotspotX.max = String(size - 1);
  dom.hotspotY.max = String(size - 1);
  if (document.activeElement !== dom.hotspotX) dom.hotspotX.value = String(hotspot.x);
  if (document.activeElement !== dom.hotspotY) dom.hotspotY.value = String(hotspot.y);
  dom.mirrorBtn.setAttribute('aria-pressed', String(state.mirror));
  dom.onionBtn.setAttribute('aria-pressed', String(state.onion));
  dom.gridBtn.setAttribute('aria-pressed', String(state.grid));
  dom.undoBtn.disabled = state.undoStack.length === 0;
  dom.redoBtn.disabled = state.redoStack.length === 0;
  dom.playBtn.setAttribute('aria-pressed', String(state.playing));
  dom.playBtn.textContent = state.playing ? '일시정지' : '재생';
  dom.previewBadge.textContent = `${size}×${size} · ${frames.length}프레임`;
  for (const radio of dom.toolRadios) radio.checked = radio.value === state.tool;
}

function renderAll() {
  syncControls();
  renderEditor();
  renderTimeline();
  renderPreviewFrame();
}

function selectFrame(index) {
  if (!Number.isInteger(index) || index < 0 || index >= state.project.frames.length) return;
  state.activeFrame = index;
  state.animElapsed = startTimeOfFrame(index);
  state.previewFrame = currentPreviewIndex();
  setError(dom.timelineError, '');
  renderAll();
  saveSession();
}

function renderTimeline() {
  const { size, frames } = state.project;
  const active = state.activeFrame;
  const focused = document.activeElement && document.activeElement.classList.contains('frame-chip')
    ? Number(document.activeElement.dataset.frame)
    : null;

  const frag = document.createDocumentFragment();
  frames.forEach((frame, index) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'frame-chip';
    chip.dataset.frame = String(index);
    chip.setAttribute('aria-pressed', String(index === active));
    chip.setAttribute('aria-label', `${index + 1}번 프레임${index === active ? ', 선택됨' : ''}, ${frame.duration}밀리초`);
    const thumb = document.createElement('canvas');
    thumb.width = size;
    thumb.height = size;
    thumb.setAttribute('aria-hidden', 'true');
    drawPixels(thumb.getContext('2d'), frame.pixels, size, 1, 1);
    const num = document.createElement('span');
    num.className = 'frame-num';
    num.textContent = `${index + 1}`;
    const ms = document.createElement('span');
    ms.className = 'frame-ms';
    ms.textContent = `${frame.duration}ms`;
    chip.append(thumb, num, ms);
    chip.addEventListener('click', () => selectFrame(index));
    frag.append(chip);
  });
  dom.frameStrip.replaceChildren(frag);

  dom.frameCount.textContent = `${frames.length} / ${MAX_FRAMES} 프레임`;
  const frame = frames[active];
  if (document.activeElement !== dom.durationInput) dom.durationInput.value = String(frame.duration);
  dom.addFrameBtn.disabled = frames.length >= MAX_FRAMES;
  dom.dupFrameBtn.disabled = frames.length >= MAX_FRAMES;
  dom.delFrameBtn.disabled = frames.length <= 1;
  dom.moveLeftBtn.disabled = active === 0;
  dom.moveRightBtn.disabled = active === frames.length - 1;

  if (focused !== null) {
    const nextChip = dom.frameStrip.querySelector(`[data-frame="${active}"]`);
    if (nextChip) nextChip.focus({ preventScroll: true });
  }
}

/* ---------- templates, saved list and preview pointer ---------- */
function buildTemplateGrid() {
  const frag = document.createDocumentFragment();
  for (const template of TEMPLATES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'template-card';
    btn.dataset.template = template.id;
    btn.setAttribute('aria-label', `${template.name} 템플릿 불러오기, ${template.frames.length}프레임`);
    const thumb = document.createElement('canvas');
    thumb.width = 32;
    thumb.height = 32;
    thumb.setAttribute('aria-hidden', 'true');
    drawPixels(thumb.getContext('2d'), template.frames[0].pixels, 32, 1, 1);
    const name = document.createElement('span');
    name.className = 'tpl-name';
    name.textContent = template.name;
    const note = document.createElement('span');
    note.className = 'tpl-note';
    note.textContent = `${template.note} · ${template.frames.length}프레임`;
    btn.append(thumb, name, note);
    btn.addEventListener('click', () => applyTemplate(template.id));
    frag.append(btn);
  }
  dom.templateGrid.replaceChildren(frag);
}

function formatWhen(timestamp) {
  if (!Number.isFinite(timestamp)) return '날짜 모름';
  try {
    return new Date(timestamp).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return new Date(timestamp).toISOString().slice(0, 16).replace('T', ' ');
  }
}

function refreshSavedList(projects = loadSavedProjects()) {
  if (!projects.length) {
    const empty = document.createElement('p');
    empty.className = 'saved-empty';
    empty.textContent = '아직 저장한 프로젝트가 없어요. 위에 이름을 적고 ‘저장’을 누르면 이 브라우저에 보관되고, 다음에 다시 열어도 불러올 수 있어요.';
    dom.savedList.replaceChildren(empty);
    return;
  }
  const sorted = projects.slice().sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
  const frag = document.createDocumentFragment();
  for (const item of sorted) {
    const row = document.createElement('div');
    row.className = 'saved-item';
    const info = document.createElement('div');
    info.className = 'saved-info';
    const title = document.createElement('strong');
    title.textContent = item.name;
    const meta = document.createElement('span');
    const size = item.project && item.project.size;
    const frames = item.project && Array.isArray(item.project.frames) ? item.project.frames.length : 0;
    meta.textContent = `${size || '?'}×${size || '?'} · ${frames}프레임 · ${formatWhen(item.savedAt)}`;
    info.append(title, meta);

    const actions = document.createElement('div');
    actions.className = 'saved-actions';
    const loadBtn = document.createElement('button');
    loadBtn.type = 'button';
    loadBtn.textContent = '불러오기';
    loadBtn.setAttribute('aria-label', `${item.name} 불러오기`);
    loadBtn.addEventListener('click', () => loadSavedProject(item.id));
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'danger-ghost';
    delBtn.textContent = '삭제';
    delBtn.setAttribute('aria-label', `${item.name} 삭제`);
    delBtn.addEventListener('click', () => deleteSavedProject(item.id));
    actions.append(loadBtn, delBtn);
    row.append(info, actions);
    frag.append(row);
  }
  dom.savedList.replaceChildren(frag);
}

function desktopPoint(e) {
  const rect = dom.desktop.getBoundingClientRect();
  return {
    x: Math.min(rect.width, Math.max(0, e.clientX - rect.left)),
    y: Math.min(rect.height, Math.max(0, e.clientY - rect.top)),
  };
}

function simulateDesktopClick(x, y) {
  state.pointer = { x, y };
  dom.previewCursor.classList.add('visible');
  positionPreviewCursor();
  const hotspot = state.project.hotspot;
  state.clickCount += 1;
  const ripple = document.createElement('span');
  ripple.className = 'ripple';
  ripple.style.left = `${x}px`;
  ripple.style.top = `${y}px`;
  dom.rippleLayer.append(ripple);
  setTimeout(() => ripple.remove(), 700);
  dom.clickReadout.textContent = `클릭 ${state.clickCount}번 · 화면 (${Math.round(x)}, ${Math.round(y)})px에 커서의 기준점 (${hotspot.x}, ${hotspot.y})이 정확히 닿았어요.`;
}

/* ---------- export ---------- */
function exportBaseName() {
  const clean = String(state.project.name || '')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 30);
  return clean || 'cursor';
}

function downloadBytes(bytes, filename, mime) {
  const blob = new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function setExportStatus(message, isError = false) {
  dom.exportStatus.textContent = message;
  dom.exportStatus.classList.toggle('error', isError);
}

function exportCurFile() {
  try {
    const { size, hotspot } = state.project;
    const bytes = encodeCur(activeFrame().pixels, size, hotspot);
    const filename = `${exportBaseName()}.cur`;
    downloadBytes(bytes, filename, 'image/x-icon');
    setExportStatus(`‘${filename}’ 파일을 만들었어요. ${size}×${size} · 기준점 (${hotspot.x}, ${hotspot.y}) · ${bytes.length.toLocaleString()}바이트. 지금 고른 프레임만 담깁니다.`);
    showToast('.cur 파일을 내려받아요.');
  } catch (error) {
    setExportStatus(error.message || '커서 파일을 만들지 못했어요.', true);
  }
}

function exportAniFile() {
  try {
    const { size, hotspot, frames } = state.project;
    const bytes = encodeAni(frames, size, hotspot);
    const filename = `${exportBaseName()}.ani`;
    downloadBytes(bytes, filename, 'application/x-ani');
    const firstJiffy = msToJiffies(frames[0].duration);
    const timing = frames.length > 1
      ? `프레임 ${frames.length}개 · 한 바퀴 ${totalDuration(frames).toLocaleString()}ms`
      : '프레임이 1개라 움직이지 않아요. 프레임을 더하면 움직이는 커서가 됩니다.';
    setExportStatus(`‘${filename}’ 파일을 만들었어요. ${size}×${size} · ${timing} · 기준점 (${hotspot.x}, ${hotspot.y}) · ${bytes.length.toLocaleString()}바이트. 첫 프레임 타이밍은 ${firstJiffy}/60초 단위로 저장돼요.`);
    showToast('.ani 파일을 내려받아요.');
  } catch (error) {
    setExportStatus(error.message || '움직이는 커서 파일을 만들지 못했어요.', true);
  }
}

function exportPngFile() {
  try {
    const { size, frames } = state.project;
    const bytes = encodeSpriteSheet(frames, size);
    const filename = `${exportBaseName()}-sheet.png`;
    downloadBytes(bytes, filename, 'image/png');
    setExportStatus(`‘${filename}’ 스프라이트 시트를 만들었어요. ${size * frames.length}×${size}px · 프레임 ${frames.length}개를 왼쪽에서 오른쪽으로 이어 붙였어요 · ${bytes.length.toLocaleString()}바이트.`);
    showToast('.png 스프라이트 시트를 내려받아요.');
  } catch (error) {
    setExportStatus(error.message || '스프라이트 시트를 만들지 못했어요.', true);
  }
}

/* ---------- save, load and new project ---------- */
function loadSavedProject(id) {
  const list = loadSavedProjects();
  const item = list.find((entry) => entry.id === id);
  if (!item) {
    refreshSavedList();
    showToast('저장본을 찾지 못해 목록을 새로 고쳤어요.');
    return;
  }
  try {
    const project = deserializeProject(item.project);
    const restored = { ...project, name: project.name || item.name };
    pushUndo();
    state.project = restored;
    state.activeFrame = 0;
    state.kbCell = { x: 0, y: 0 };
    state.keyboardCursor = false;
    afterProjectChange();
    setError(dom.timelineError, '');
    setError(dom.nameError, '');
    setExportStatus('내보내면 파일이 이 기기의 다운로드 폴더에 저장됩니다. 서버로 보내지 않아요.');
    showToast(`‘${restored.name}’ 프로젝트를 불러왔어요.`);
  } catch (error) {
    setError(dom.nameError, error.message || '저장본을 불러오지 못했어요.');
  }
}

function deleteSavedProject(id) {
  const list = loadSavedProjects();
  const next = list.filter((entry) => entry.id !== id);
  if (next.length === list.length) {
    refreshSavedList();
    return;
  }
  if (!writeSavedProjects(next)) {
    setError(dom.nameError, '브라우저 저장 공간에 쓰지 못해 삭제하지 못했어요.');
    return;
  }
  refreshSavedList(next);
  showToast('저장본을 삭제했어요.');
}

function onSaveSubmit(e) {
  e.preventDefault();
  const name = dom.projectName.value.trim();
  if (!name) {
    setError(dom.nameError, '프로젝트 이름을 입력해 주세요.');
    dom.projectName.setAttribute('aria-invalid', 'true');
    dom.projectName.focus();
    return;
  }
  if (name.length > MAX_NAME_LENGTH) {
    setError(dom.nameError, `이름은 ${MAX_NAME_LENGTH}자까지 쓸 수 있어요.`);
    dom.projectName.setAttribute('aria-invalid', 'true');
    dom.projectName.focus();
    return;
  }
  dom.projectName.removeAttribute('aria-invalid');
  setError(dom.nameError, '');
  dom.projectName.value = name;
  state.project.name = name;

  const list = loadSavedProjects();
  const existing = list.find((entry) => entry.name === name);
  let serialized;
  try {
    serialized = serializeProject(state.project);
  } catch (error) {
    setError(dom.nameError, error.message || '프로젝트를 저장하지 못했어요.');
    return;
  }
  const savedAt = Date.now();
  const entry = existing
    ? { ...existing, name, savedAt, project: serialized }
    : { id: `p_${savedAt.toString(36)}_${Math.random().toString(36).slice(2, 8)}`, name, savedAt, project: serialized };
  let next = existing ? list.map((item) => (item.id === existing.id ? entry : item)) : [entry, ...list];
  if (next.length > 40) {
    next.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
    next = next.slice(0, 40);
  }
  if (!writeSavedProjects(next)) {
    setError(dom.nameError, '브라우저 저장 공간이 부족해 저장하지 못했어요. 오래된 저장본을 지우고 다시 시도해 주세요.');
    return;
  }
  refreshSavedList(next);
  saveSession();
  showToast(existing ? `‘${name}’ 저장본을 새 내용으로 덮어썼어요.` : `‘${name}’ 프로젝트를 저장했어요.`);
}

function newProject() {
  pushUndo();
  const size = state.project.size;
  state.project = {
    name: '',
    size,
    hotspot: { x: 0, y: 0 },
    frames: [{ pixels: createBlankFrame(size), duration: DEFAULT_DURATION }],
  };
  state.activeFrame = 0;
  state.kbCell = { x: 0, y: 0 };
  state.keyboardCursor = false;
  afterProjectChange();
  setError(dom.timelineError, '');
  setError(dom.nameError, '');
  dom.projectName.focus({ preventScroll: true });
  showToast('빈 캔버스를 열었어요. 이름을 정하고 그려 보세요.');
}

/* ---------- frame actions ---------- */
function addFrame() {
  try {
    const next = addBlankFrame(state.project.frames, state.activeFrame, state.project.size, activeFrame().duration);
    pushUndo();
    state.project.frames = next;
    state.activeFrame += 1;
    setError(dom.timelineError, '');
    resetAnim();
    renderAll();
    saveSession();
    showToast('새 프레임을 추가했어요. 이제 여기에 그려 보세요.');
  } catch (error) {
    setError(dom.timelineError, error.message || '프레임을 추가하지 못했어요.');
  }
}

function duplicateActiveFrame() {
  try {
    const next = duplicateFrame(state.project.frames, state.activeFrame);
    pushUndo();
    state.project.frames = next;
    state.activeFrame += 1;
    setError(dom.timelineError, '');
    resetAnim();
    renderAll();
    saveSession();
    showToast('현재 프레임을 복제했어요. 살짝 고쳐 움직임을 만들어 보세요.');
  } catch (error) {
    setError(dom.timelineError, error.message || '프레임을 복제하지 못했어요.');
  }
}

function deleteActiveFrame() {
  try {
    const next = deleteFrame(state.project.frames, state.activeFrame);
    pushUndo();
    state.project.frames = next;
    state.activeFrame = Math.min(state.activeFrame, next.length - 1);
    setError(dom.timelineError, '');
    resetAnim();
    renderAll();
    saveSession();
    showToast('선택한 프레임을 삭제했어요. 되돌리기로 되살릴 수 있어요.');
  } catch (error) {
    setError(dom.timelineError, error.message || '프레임을 삭제하지 못했어요.');
  }
}

function moveActiveFrame(delta) {
  const target = state.activeFrame + delta;
  if (target < 0 || target >= state.project.frames.length) {
    setError(dom.timelineError, '이 방향으로는 더 옮길 수 없어요.');
    return;
  }
  const next = moveFrame(state.project.frames, state.activeFrame, target);
  pushUndo();
  state.project.frames = next;
  state.activeFrame = target;
  setError(dom.timelineError, '');
  resetAnim();
  renderAll();
  saveSession();
  showToast(delta < 0 ? '프레임을 앞으로 옮겼어요.' : '프레임을 뒤로 옮겼어요.');
}

function onDurationChange() {
  const raw = dom.durationInput.value.trim();
  const value = Number(raw);
  if (raw === '' || !Number.isFinite(value)) {
    setError(dom.timelineError, `표시 시간은 ${MIN_DURATION}~${MAX_DURATION}ms 사이의 숫자로 적어 주세요.`);
    dom.durationInput.value = String(activeFrame().duration);
    return;
  }
  const clamped = clampDuration(value);
  if (value < MIN_DURATION || value > MAX_DURATION) {
    setError(dom.timelineError, `표시 시간은 ${MIN_DURATION}~${MAX_DURATION}ms 사이여야 해서 ${clamped}ms로 맞췄어요.`);
  } else {
    setError(dom.timelineError, '');
  }
  const next = updateFrameDuration(state.project.frames, state.activeFrame, clamped);
  if (next[state.activeFrame].duration !== activeFrame().duration) {
    pushUndo();
    state.project.frames = next;
    resetAnim();
    renderAll();
    saveSession();
  }
  dom.durationInput.value = String(activeFrame().duration);
}

function togglePlay() {
  state.playing = !state.playing;
  if (state.playing) {
    state.animElapsed = startTimeOfFrame(state.activeFrame);
  } else {
    state.previewFrame = state.activeFrame;
  }
  syncControls();
  renderPreviewFrame();
  showToast(state.playing ? '애니메이션을 재생해요.' : '미리보기를 현재 프레임에서 멈췄어요.');
}

function toggleOption(key) {
  state[key] = !state[key];
  syncControls();
  renderEditor();
}

function clearFrame() {
  if (activeFrame().pixels.every((value) => value === 0)) {
    showToast('이 프레임은 이미 비어 있어요.');
    return;
  }
  pushUndo();
  activeFrame().pixels = createBlankFrame(state.project.size);
  renderAll();
  saveSession();
  showToast('현재 프레임을 비웠어요. 되돌리기로 되살릴 수 있어요.');
}

/* ---------- hotspot and size ---------- */
function setHotspotFromPointer(x, y, stroke) {
  const next = clampHotspot(x, y, state.project.size);
  if (next.x === state.project.hotspot.x && next.y === state.project.hotspot.y) return;
  if (stroke && !stroke.pushedUndo) {
    pushUndo(stroke.snapshot);
    stroke.pushedUndo = true;
  }
  state.project.hotspot = next;
  setError(dom.hotspotError, '');
  syncControls();
  renderEditor();
  renderPreviewFrame();
  scheduleSession();
}

function onHotspotCommit() {
  const { size } = state.project;
  const rawX = dom.hotspotX.value.trim();
  const rawY = dom.hotspotY.value.trim();
  const nx = Number(rawX);
  const ny = Number(rawY);
  if (rawX === '' || rawY === '' || !Number.isInteger(nx) || !Number.isInteger(ny)) {
    setError(dom.hotspotError, `기준점은 0에서 ${size - 1} 사이의 정수여야 해요.`);
    dom.hotspotX.value = String(state.project.hotspot.x);
    dom.hotspotY.value = String(state.project.hotspot.y);
    return;
  }
  const next = clampHotspot(nx, ny, size);
  if (next.x !== nx || next.y !== ny) {
    setError(dom.hotspotError, `기준점은 0에서 ${size - 1} 사이여야 해서 (${next.x}, ${next.y})로 맞췄어요.`);
  } else {
    setError(dom.hotspotError, '');
  }
  dom.hotspotX.value = String(next.x);
  dom.hotspotY.value = String(next.y);
  if (next.x === state.project.hotspot.x && next.y === state.project.hotspot.y) {
    syncControls();
    return;
  }
  pushUndo();
  state.project.hotspot = next;
  syncControls();
  renderEditor();
  renderPreviewFrame();
  renderTimeline();
  saveSession();
}

function applySizeChange(size) {
  if (!SIZES.includes(size) || size === state.project.size) return;
  const oldSize = state.project.size;
  const changed = state.project.frames.map((frame) => ({
    pixels: scaleFrame(frame.pixels, oldSize, size),
    duration: frame.duration,
  }));
  pushUndo();
  const ratio = size / oldSize;
  state.project = {
    ...state.project,
    size,
    frames: changed,
    hotspot: clampHotspot(
      Math.round(state.project.hotspot.x * ratio),
      Math.round(state.project.hotspot.y * ratio),
      size,
    ),
  };
  state.kbCell = {
    x: Math.min(state.kbCell.x, size - 1),
    y: Math.min(state.kbCell.y, size - 1),
  };
  state.pointer = null;
  dom.previewCursor.classList.remove('visible');
  clearRipples();
  state.clickCount = 0;
  resetReadout();
  setError(dom.hotspotError, '');
  setError(dom.timelineError, '');
  resetAnim();
  renderAll();
  saveSession();
  showToast(`${size}×${size}로 바꿨어요. 그림을 비슷하게 늘려 맞췄어요.`);
}

/* ---------- painting on the editor canvas ---------- */
function cellFromPoint(clientX, clientY) {
  const rect = dom.canvas.getBoundingClientRect();
  const size = state.project.size;
  const x = Math.floor(((clientX - rect.left) / rect.width) * size);
  const y = Math.floor(((clientY - rect.top) / rect.height) * size);
  return { x: Math.min(size - 1, Math.max(0, x)), y: Math.min(size - 1, Math.max(0, y)) };
}

function applyStrokeTo(x, y) {
  const stroke = state.stroke;
  if (!stroke) return;
  const { size } = state.project;
  const frame = activeFrame();
  const color = stroke.erase ? 0 : state.color;
  const nextPixels = paintLine(frame.pixels, stroke.last.x, stroke.last.y, x, y, color, state.mirror, size);
  stroke.last = { x, y };
  state.kbCell = { x, y };
  if (pixelsEqual(nextPixels, frame.pixels)) return;
  if (!stroke.pushedUndo) {
    pushUndo(stroke.snapshot);
    stroke.pushedUndo = true;
  }
  frame.pixels = nextPixels;
  syncControls();
  renderEditor();
  renderPreviewFrame();
  scheduleSession();
}

function onCanvasPointerDown(e) {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  e.preventDefault();
  dom.canvas.focus({ preventScroll: true });
  const cell = cellFromPoint(e.clientX, e.clientY);
  state.kbCell = cell;
  state.keyboardCursor = false;
  try {
    dom.canvas.setPointerCapture(e.pointerId);
  } catch {
    /* pointer capture is a nice-to-have */
  }
  if (state.tool === 'hotspot') {
    state.stroke = { mode: 'hotspot', snapshot: snapshotProject(), pushedUndo: false };
    setHotspotFromPointer(cell.x, cell.y, state.stroke);
    return;
  }
  state.stroke = {
    mode: 'paint',
    erase: state.tool === 'eraser',
    last: cell,
    snapshot: snapshotProject(),
    pushedUndo: false,
  };
  applyStrokeTo(cell.x, cell.y);
}

function onCanvasPointerMove(e) {
  const stroke = state.stroke;
  if (!stroke) return;
  const cell = cellFromPoint(e.clientX, e.clientY);
  if (stroke.mode === 'hotspot') {
    setHotspotFromPointer(cell.x, cell.y, stroke);
    return;
  }
  if (cell.x === stroke.last.x && cell.y === stroke.last.y) return;
  applyStrokeTo(cell.x, cell.y);
}

function endStroke(e) {
  if (!state.stroke) return;
  state.stroke = null;
  try {
    if (e && e.pointerId !== undefined) dom.canvas.releasePointerCapture(e.pointerId);
  } catch {
    /* already released */
  }
  syncControls();
  renderTimeline();
  renderPreviewFrame();
  saveSession();
}

const PAINT_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Enter']);

function onCanvasKeyDown(e) {
  if (!PAINT_KEYS.has(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
  e.preventDefault();
  const { size } = state.project;
  let { x, y } = state.kbCell;
  if (e.key === 'ArrowLeft') x = Math.max(0, x - 1);
  else if (e.key === 'ArrowRight') x = Math.min(size - 1, x + 1);
  else if (e.key === 'ArrowUp') y = Math.max(0, y - 1);
  else if (e.key === 'ArrowDown') y = Math.min(size - 1, y + 1);
  state.kbCell = { x, y };
  state.keyboardCursor = true;

  if (e.key === ' ' || e.key === 'Enter') {
    if (state.tool === 'hotspot') {
      setHotspotFromPointer(x, y, { snapshot: snapshotProject(), pushedUndo: false });
      syncControls();
      renderTimeline();
    } else {
      const frame = activeFrame();
      const color = state.tool === 'eraser' ? 0 : state.color;
      const nextPixels = paintLine(frame.pixels, x, y, x, y, color, state.mirror, size);
      if (!pixelsEqual(nextPixels, frame.pixels)) {
        pushUndo();
        frame.pixels = nextPixels;
        syncControls();
        renderTimeline();
        renderPreviewFrame();
        saveSession();
      }
    }
  }
  renderEditor();
}

/* ---------- preview pointer, keyboard test and animation ---------- */
function onDesktopPointerMove(e) {
  state.pointer = desktopPoint(e);
  dom.previewCursor.classList.add('visible');
  positionPreviewCursor();
}

function onDesktopPointerDown(e) {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  e.preventDefault();
  dom.desktop.focus({ preventScroll: true });
  onDesktopPointerMove(e);
  simulateDesktopClick(state.pointer.x, state.pointer.y);
}

function onDesktopPointerLeave(e) {
  if (e.pointerType !== 'mouse') return;
  state.pointer = null;
  dom.previewCursor.classList.remove('visible');
}

function onDesktopKeyDown(e) {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  const rect = dom.desktop.getBoundingClientRect();
  const x = state.pointer ? state.pointer.x : rect.width * 0.62;
  const y = state.pointer ? state.pointer.y : rect.height * 0.55;
  simulateDesktopClick(x, y);
}

function tick(now) {
  if (!lastTickTime) lastTickTime = now;
  const delta = Math.min(120, Math.max(0, now - lastTickTime));
  lastTickTime = now;
  if (state.project && state.playing && state.project.frames.length > 1) {
    state.animElapsed += delta;
    const index = frameIndexAt(state.project.frames, state.animElapsed);
    if (index !== state.previewFrame) {
      state.previewFrame = index;
      drawPreviewCursor(index);
    }
  }
  requestAnimationFrame(tick);
}

/* ---------- templates ---------- */
function applyTemplate(id) {
  const template = getTemplate(id);
  if (!template) return;
  try {
    const next = instantiateTemplate(template, state.project.size);
    pushUndo();
    state.project = next;
    state.activeFrame = 0;
    state.kbCell = { x: 0, y: 0 };
    state.keyboardCursor = false;
    afterProjectChange();
    setError(dom.timelineError, '');
    setError(dom.nameError, '');
    setExportStatus('내보내면 파일이 이 기기의 다운로드 폴더에 저장됩니다. 서버로 보내지 않아요.');
    showToast(`‘${template.name}’ 템플릿을 불러왔어요.`);
  } catch (error) {
    setError(dom.timelineError, error.message || '템플릿을 불러오지 못했어요.');
  }
}

/* ---------- events and start-up ---------- */
function onFrameStripKeyDown(e) {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  const chips = Array.from(dom.frameStrip.querySelectorAll('.frame-chip'));
  const current = chips.indexOf(document.activeElement);
  if (current < 0) return;
  e.preventDefault();
  const next = (current + (e.key === 'ArrowRight' ? 1 : -1) + chips.length) % chips.length;
  selectFrame(next);
}

function bindEvents() {
  for (const radio of dom.sizeRadios) {
    radio.addEventListener('change', () => {
      if (radio.checked) applySizeChange(Number(radio.value));
    });
  }
  for (const radio of dom.toolRadios) {
    radio.addEventListener('change', () => {
      if (radio.checked) setTool(radio.value);
    });
  }
  dom.mirrorBtn.addEventListener('click', () => toggleOption('mirror'));
  dom.onionBtn.addEventListener('click', () => toggleOption('onion'));
  dom.gridBtn.addEventListener('click', () => toggleOption('grid'));
  dom.undoBtn.addEventListener('click', undo);
  dom.redoBtn.addEventListener('click', redo);
  dom.clearBtn.addEventListener('click', clearFrame);
  dom.hotspotX.addEventListener('change', onHotspotCommit);
  dom.hotspotY.addEventListener('change', onHotspotCommit);

  dom.canvas.addEventListener('pointerdown', onCanvasPointerDown);
  dom.canvas.addEventListener('pointermove', onCanvasPointerMove);
  dom.canvas.addEventListener('pointerup', endStroke);
  dom.canvas.addEventListener('pointercancel', endStroke);
  dom.canvas.addEventListener('lostpointercapture', endStroke);
  dom.canvas.addEventListener('keydown', onCanvasKeyDown);
  dom.canvas.addEventListener('blur', () => {
    if (state.keyboardCursor) {
      state.keyboardCursor = false;
      renderEditor();
    }
  });

  dom.frameStrip.addEventListener('keydown', onFrameStripKeyDown);
  dom.addFrameBtn.addEventListener('click', addFrame);
  dom.dupFrameBtn.addEventListener('click', duplicateActiveFrame);
  dom.delFrameBtn.addEventListener('click', deleteActiveFrame);
  dom.moveLeftBtn.addEventListener('click', () => moveActiveFrame(-1));
  dom.moveRightBtn.addEventListener('click', () => moveActiveFrame(1));
  dom.durationInput.addEventListener('change', onDurationChange);
  dom.playBtn.addEventListener('click', togglePlay);

  dom.desktop.addEventListener('pointermove', onDesktopPointerMove);
  dom.desktop.addEventListener('pointerdown', onDesktopPointerDown);
  dom.desktop.addEventListener('pointerleave', onDesktopPointerLeave);
  dom.desktop.addEventListener('pointercancel', onDesktopPointerLeave);
  dom.desktop.addEventListener('keydown', onDesktopKeyDown);

  dom.exportCur.addEventListener('click', exportCurFile);
  dom.exportAni.addEventListener('click', exportAniFile);
  dom.exportPng.addEventListener('click', exportPngFile);

  dom.saveForm.addEventListener('submit', onSaveSubmit);
  dom.newBtn.addEventListener('click', newProject);
  dom.projectName.addEventListener('input', () => {
    state.project.name = dom.projectName.value.slice(0, MAX_NAME_LENGTH);
    if (!dom.nameError.hidden) {
      setError(dom.nameError, '');
      dom.projectName.removeAttribute('aria-invalid');
    }
    scheduleSession();
  });

  window.addEventListener('pagehide', saveSession);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveSession();
  });
}

function defaultProject() {
  try {
    const project = instantiateTemplate(getTemplate('arrow'), 32);
    project.name = '내 첫 커서';
    return project;
  } catch {
    return {
      name: '내 첫 커서',
      size: 32,
      hotspot: { x: 0, y: 0 },
      frames: [{ pixels: createBlankFrame(32), duration: DEFAULT_DURATION }],
    };
  }
}

function init() {
  buildPalette();
  buildTemplateGrid();
  const session = loadSession();
  if (session) {
    state.project = session.project;
    state.activeFrame = session.activeFrame;
  } else {
    state.project = defaultProject();
  }
  setTool('pen');
  resetAnim();
  refreshSavedList();
  bindEvents();
  renderAll();
  requestAnimationFrame(tick);
}

init();
