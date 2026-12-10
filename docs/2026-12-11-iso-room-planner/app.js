import {
  FURNITURE_TYPES,
  MIN_WALL_LENGTH,
  analyze,
  createEmptyState,
  exampleState,
  formatArea,
  formatLength,
  hitTest,
  makeId,
  rotateFurniture,
  round,
  sanitizeState,
  snapPoint,
  snapValue,
  wallLength,
} from './logic.js';
import {
  drawIso,
  drawTopDown,
  fitIsoView,
  fitView,
  isoViewFor,
  planBounds,
  prepareCanvas,
  screenPointToWorld,
} from './render.js';
import { sceneToSvg } from './iso.js';

const PLANS_KEY = 'iso-room-planner:plans:v1';
const DRAFT_KEY = 'iso-room-planner:draft:v1';
const $ = (id) => document.getElementById(id);

const topCanvas = $('topCanvas');
const isoCanvas = $('isoCanvas');
const el = {
  areaValue: $('areaValue'),
  areaHint: $('areaHint'),
  wallLengthValue: $('wallLengthValue'),
  furnitureValue: $('furnitureValue'),
  warningBox: $('warningBox'),
  wallHeight: $('wallHeight'),
  wallThickness: $('wallThickness'),
  furnitureType: $('furnitureType'),
  snapToggle: $('snapToggle'),
  inputError: $('inputError'),
  deleteBtn: $('deleteBtn'),
  rotateBtn: $('rotateBtn'),
  saveBtn: $('saveBtn'),
  exampleBtn: $('exampleBtn'),
  pngBtn: $('pngBtn'),
  svgBtn: $('svgBtn'),
  planName: $('planName'),
  savedList: $('savedList'),
  storageMsg: $('storageMsg'),
  modeHint: $('modeHint'),
  fitBtn: $('fitBtn'),
  newBtn: $('newBtn'),
  toast: $('toast'),
};

const MODE_HINTS = {
  select: '선택 · 드래그로 이동',
  wall: '벽 그리기 · 드래그',
  furniture: '가구 놓기 · 탭',
};

let state = createEmptyState();
const draft = readStorage(DRAFT_KEY, null);
if (draft) state = sanitizeState(draft);
let mode = 'select';
let selection = null;
let preview = null;
let drag = null;
let topView = null;
let isoView = null;
let viewTouched = false;
let toastTimer = 0;
let draftTimer = 0;
const armed = {};

function readStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function loadPlans() {
  const plans = readStorage(PLANS_KEY, []);
  if (!Array.isArray(plans)) return [];
  return plans.filter((plan) => plan && typeof plan === 'object' && plan.id && plan.state);
}

function savePlans(plans) {
  return writeStorage(PLANS_KEY, plans);
}

function showToast(message, isError = false) {
  el.toast.textContent = message;
  el.toast.classList.toggle('error', isError);
  el.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el.toast.hidden = true;
  }, 2800);
}

function queueDraftSave() {
  clearTimeout(draftTimer);
  draftTimer = window.setTimeout(() => {
    writeStorage(DRAFT_KEY, state);
  }, 200);
}

function saveDraftNow() {
  clearTimeout(draftTimer);
  writeStorage(DRAFT_KEY, state);
}

function commit() {
  renderUI();
  repaint();
  queueDraftSave();
}

function showInputError(message) {
  el.inputError.textContent = message;
  el.inputError.hidden = false;
}

function clearInputError() {
  el.inputError.textContent = '';
  el.inputError.hidden = true;
}

function fitViews() {
  const top = prepareCanvas(topCanvas);
  const iso = prepareCanvas(isoCanvas);
  topView = fitView(planBounds(state), top.width, top.height);
  isoView = isoViewFor(state, iso.width, iso.height);
  viewTouched = false;
  repaint();
}

function repaint() {
  const top = prepareCanvas(topCanvas);
  const iso = prepareCanvas(isoCanvas);
  if (!topView) topView = fitView(planBounds(state), top.width, top.height);
  if (!isoView) isoView = fitIsoView({ minX: -3, minY: -2, maxX: 3, maxY: 2 }, iso.width, iso.height);
  drawTopDown(top.ctx, state, topView, selection, preview, top.width, top.height);
  drawIso(iso.ctx, state, isoView, iso.width, iso.height);
}

function renderUI() {
  const result = analyze(state);
  el.areaValue.textContent = result.area === null ? '—' : formatArea(result.area);
  el.areaHint.textContent =
    result.area === null ? '벽을 닫으면 바닥 면적이 계산됩니다.' : '벽 중심선을 기준으로 계산합니다.';
  el.wallLengthValue.textContent = formatLength(result.wallLength);
  el.furnitureValue.textContent = `${result.furnitureCount}개`;
  el.warningBox.replaceChildren();
  if (!result.warnings.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = '겹침이나 좁은 통로가 없습니다.';
    el.warningBox.append(empty);
  } else {
    for (const warning of result.warnings) {
      const item = document.createElement('p');
      item.className = `warning-item ${warning.level === 'error' ? 'error' : ''}`;
      item.textContent = warning.message || warning.text;
      el.warningBox.append(item);
    }
    if (result.warningCount > result.warnings.length) {
      const more = document.createElement('p');
      more.className = 'hint';
      more.textContent = `외 ${result.warningCount - result.warnings.length}건 더 있습니다.`;
      el.warningBox.append(more);
    }
  }
  renderSavedList();
}

function renderSavedList() {
  const plans = loadPlans().sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
  el.savedList.replaceChildren();
  if (!plans.length) {
    const empty = document.createElement('p');
    empty.className = 'hint';
    empty.textContent = '저장된 도면이 없습니다.';
    el.savedList.append(empty);
    return;
  }
  for (const plan of plans) {
    const item = document.createElement('div');
    item.className = 'saved-item';
    const label = document.createElement('div');
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = plan.name || '이름 없는 도면';
    const date = document.createElement('span');
    date.className = 'date';
    date.textContent = new Date(plan.savedAt || Date.now()).toLocaleString('ko-KR', {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    label.append(name, date);
    const load = document.createElement('button');
    load.type = 'button';
    load.dataset.planLoad = plan.id;
    load.textContent = '불러오기';
    load.setAttribute('aria-label', `${plan.name || '저장된 도면'} 불러오기`);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.dataset.planDelete = plan.id;
    remove.textContent = '삭제';
    remove.setAttribute('aria-label', `${plan.name || '저장된 도면'} 삭제`);
    item.append(label, load, remove);
    el.savedList.append(item);
  }
}

function setMode(next) {
  mode = next;
  preview = null;
  document.querySelectorAll('.mode-btn').forEach((button) => {
    const active = button.dataset.mode === next;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  el.modeHint.textContent = MODE_HINTS[next] || MODE_HINTS.select;
  repaint();
}

function syncInputs() {
  el.wallHeight.value = String(state.wallHeight);
  el.wallThickness.value = String(state.wallThickness);
  el.furnitureType.value = state.furnitureType;
  el.snapToggle.checked = state.snapEnabled;
  document.querySelectorAll('.mode-btn').forEach((button) => {
    const active = button.dataset.mode === mode;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  el.modeHint.textContent = MODE_HINTS[mode] || MODE_HINTS.select;
}

function selectedWall() {
  return selection && selection.kind === 'wall'
    ? state.walls.find((wall) => wall.id === selection.id) || null
    : null;
}

function selectedFurniture() {
  return selection && selection.kind === 'furniture'
    ? state.furniture.find((item) => item.id === selection.id) || null
    : null;
}

function arm(key, message, action) {
  if (armed[key]) {
    armed[key] = false;
    action();
    return;
  }
  armed[key] = true;
  showToast(message);
  window.setTimeout(() => {
    armed[key] = false;
  }, 3800);
}

function parseNumberInput(input, min, max, label) {
  const value = Number(input.value);
  if (input.value.trim() === '' || !Number.isFinite(value) || value < min || value > max) {
    input.setAttribute('aria-invalid', 'true');
    showInputError(`${label}: ${min} 이상 ${max} 이하 숫자를 입력하세요.`);
    return null;
  }
  input.removeAttribute('aria-invalid');
  clearInputError();
  return value;
}

function worldPoint(event) {
  return screenPointToWorld(topCanvas, event, topView);
}

function snappedPoint(event) {
  return snapPoint(worldPoint(event), state.snapEnabled);
}

function hitTolerance() {
  return 11 / (topView ? topView.scale : 50);
}

function placeFurniture(point) {
  const type = FURNITURE_TYPES[state.furnitureType] || FURNITURE_TYPES.bed;
  const item = {
    id: makeId('furn'),
    type: state.furnitureType,
    x: round(point.x, 3),
    y: round(point.y, 3),
    w: type.w,
    d: type.d,
    rotation: 0,
  };
  state.furniture.push(item);
  selection = { kind: 'furniture', id: item.id };
  commit();
  showToast(`${type.label}을(를) 놓았습니다.`);
}

function deleteSelection() {
  if (!selection) {
    showToast('먼저 벽이나 가구를 선택하세요.');
    return;
  }
  if (selection.kind === 'wall') {
    state.walls = state.walls.filter((wall) => wall.id !== selection.id);
  } else {
    state.furniture = state.furniture.filter((item) => item.id !== selection.id);
  }
  selection = null;
  commit();
  showToast('선택한 항목을 삭제했습니다.');
}

function rotateSelection() {
  const item = selectedFurniture();
  if (!item) {
    showToast('회전할 가구를 먼저 선택하세요.');
    return;
  }
  const index = state.furniture.findIndex((entry) => entry.id === item.id);
  if (index >= 0) state.furniture[index] = rotateFurniture(item);
  commit();
  showToast('가구를 90° 회전했습니다.');
}

topCanvas.addEventListener('contextmenu', (event) => event.preventDefault());

topCanvas.addEventListener('pointerdown', (event) => {
  if (!topView) return;
  if (event.button === 1 || event.button === 2 || (event.button === 0 && event.shiftKey)) {
    drag = {
      type: 'pan',
      startX: event.clientX,
      startY: event.clientY,
      originX: topView.offsetX,
      originY: topView.offsetY,
    };
    topCanvas.setPointerCapture?.(event.pointerId);
    return;
  }
  if (event.button !== 0) return;
  const point = snappedPoint(event);
  if (mode === 'wall') {
    drag = { type: 'create', start: point, current: point, pointerId: event.pointerId };
    preview = { x1: point.x, y1: point.y, x2: point.x, y2: point.y };
    selection = null;
    repaint();
    return;
  }
  if (mode === 'furniture') {
    placeFurniture(point);
    return;
  }
  const tolerance = hitTolerance();
  let hit = null;
  const activeWall = selectedWall();
  if (activeWall) {
    if (Math.hypot(point.x - activeWall.x1, point.y - activeWall.y1) <= tolerance) {
      hit = { kind: 'wall', id: activeWall.id, part: 'start' };
    } else if (Math.hypot(point.x - activeWall.x2, point.y - activeWall.y2) <= tolerance) {
      hit = { kind: 'wall', id: activeWall.id, part: 'end' };
    }
  }
  if (!hit) hit = hitTest(state, point, tolerance);
  selection = hit ? { kind: hit.kind, id: hit.id } : null;
  if (hit && hit.kind === 'wall') {
    const wall = state.walls.find((entry) => entry.id === hit.id);
    if (!wall) {
      selection = null;
    } else if (hit.part === 'start' || hit.part === 'end') {
      drag = {
        type: 'wall-endpoint',
        id: wall.id,
        part: hit.part,
        original: { ...wall },
        originalWalls: state.walls.map((entry) => ({ ...entry })),
        joint: hit.part === 'start' ? { x: wall.x1, y: wall.y1 } : { x: wall.x2, y: wall.y2 },
      };
    } else {
      drag = {
        type: 'wall-move',
        id: wall.id,
        start: worldPoint(event),
        original: { ...wall },
      };
    }
  } else if (hit) {
    const item = state.furniture.find((entry) => entry.id === hit.id);
    if (!item) {
      selection = null;
    } else {
      drag = {
        type: 'furniture-move',
        id: item.id,
        start: worldPoint(event),
        original: { ...item },
      };
    }
  }
  renderUI();
  repaint();
});

window.addEventListener('pointermove', (event) => {
  if (!drag) return;
  if (drag.type === 'pan') {
    topView.offsetX = drag.originX + (event.clientX - drag.startX);
    topView.offsetY = drag.originY + (event.clientY - drag.startY);
    viewTouched = true;
    repaint();
    return;
  }
  if (!topView) return;
  const point = snappedPoint(event);
  if (drag.type === 'create') {
    drag.current = point;
    preview = { x1: drag.start.x, y1: drag.start.y, x2: point.x, y2: point.y };
    repaint();
    return;
  }
  if (drag.type === 'wall-endpoint') {
    let moved = false;
    for (const wall of state.walls) {
      if (Math.hypot(wall.x1 - drag.joint.x, wall.y1 - drag.joint.y) < 0.02) {
        wall.x1 = point.x;
        wall.y1 = point.y;
        moved = true;
      }
      if (Math.hypot(wall.x2 - drag.joint.x, wall.y2 - drag.joint.y) < 0.02) {
        wall.x2 = point.x;
        wall.y2 = point.y;
        moved = true;
      }
    }
    if (moved) drag.joint = { x: point.x, y: point.y };
    repaint();
    return;
  }
  if (drag.type === 'wall-move') {
    const wall = state.walls.find((entry) => entry.id === drag.id);
    if (!wall) return;
    const dx = point.x - drag.start.x;
    const dy = point.y - drag.start.y;
    const x1 = state.snapEnabled ? snapValue(drag.original.x1 + dx) : drag.original.x1 + dx;
    const y1 = state.snapEnabled ? snapValue(drag.original.y1 + dy) : drag.original.y1 + dy;
    wall.x1 = round(x1, 3);
    wall.y1 = round(y1, 3);
    wall.x2 = round(x1 + (drag.original.x2 - drag.original.x1), 3);
    wall.y2 = round(y1 + (drag.original.y2 - drag.original.y1), 3);
    repaint();
    return;
  }
  if (drag.type === 'furniture-move') {
    const item = state.furniture.find((entry) => entry.id === drag.id);
    if (!item) return;
    const dx = point.x - drag.start.x;
    const dy = point.y - drag.start.y;
    item.x = round(state.snapEnabled ? snapValue(drag.original.x + dx) : drag.original.x + dx, 3);
    item.y = round(state.snapEnabled ? snapValue(drag.original.y + dy) : drag.original.y + dy, 3);
    repaint();
  }
});

function endDrag() {
  if (!drag) return;
  if (drag.type === 'create') {
    const point = drag.current;
    const length = Math.hypot(point.x - drag.start.x, point.y - drag.start.y);
    preview = null;
    if (length >= MIN_WALL_LENGTH) {
      const wall = {
        id: makeId('wall'),
        x1: drag.start.x,
        y1: drag.start.y,
        x2: point.x,
        y2: point.y,
        height: state.wallHeight,
        thickness: state.wallThickness,
      };
      state.walls.push(wall);
      selection = { kind: 'wall', id: wall.id };
      commit();
      showToast('벽을 추가했습니다.');
    } else {
      repaint();
      showToast('벽은 25cm 이상 드래그해서 그려 주세요.');
    }
  } else if (drag.type === 'wall-endpoint') {
    const tooShort = state.walls.some((wall) => wallLength(wall) < MIN_WALL_LENGTH);
    if (tooShort) {
      state.walls = drag.originalWalls.map((entry) => ({ ...entry }));
      showToast('벽이 너무 짧아 원래대로 되돌렸습니다.');
    }
    commit();
  } else if (drag.type === 'wall-move' || drag.type === 'furniture-move') {
    commit();
  }
  drag = null;
}

window.addEventListener('pointerup', endDrag);
window.addEventListener('pointercancel', () => {
  drag = null;
  preview = null;
  repaint();
});

function attachZoom(canvas, getView) {
  canvas.addEventListener(
    'wheel',
    (event) => {
      const view = getView();
      if (!view) return;
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const sx = event.clientX - rect.left;
      const sy = event.clientY - rect.top;
      const factor = Math.exp(-event.deltaY * 0.0012);
      const nextScale = Math.max(6, Math.min(260, view.scale * factor));
      const wx = (sx - view.offsetX) / view.scale;
      const wy = (sy - view.offsetY) / view.scale;
      view.scale = nextScale;
      view.offsetX = sx - wx * nextScale;
      view.offsetY = sy - wy * nextScale;
      viewTouched = true;
      repaint();
    },
    { passive: false },
  );
}

attachZoom(topCanvas, () => topView);
attachZoom(isoCanvas, () => isoView);

function currentPlanName() {
  return el.planName.value.trim() || '이름 없는 도면';
}

function saveCurrentPlan() {
  const name = currentPlanName();
  const plans = loadPlans();
  const existing = plans.find((plan) => plan.name === name);
  const snapshot = JSON.parse(JSON.stringify(state));
  if (existing) {
    existing.state = snapshot;
    existing.savedAt = Date.now();
  } else {
    plans.push({ id: makeId('plan'), name, savedAt: Date.now(), state: snapshot });
  }
  if (!savePlans(plans)) {
    el.storageMsg.textContent = '저장하지 못했습니다.';
    showToast('브라우저 저장 공간을 쓸 수 없습니다.', true);
    return;
  }
  if (!el.planName.value.trim()) el.planName.value = name;
  el.storageMsg.textContent = `"${name}" 저장됨`;
  saveDraftNow();
  renderSavedList();
  showToast('도면을 저장했습니다.');
}

function loadPlan(planId) {
  const plan = loadPlans().find((entry) => entry.id === planId);
  if (!plan) {
    showToast('저장된 도면을 찾을 수 없습니다.', true);
    renderSavedList();
    return;
  }
  state = sanitizeState(plan.state);
  selection = null;
  preview = null;
  el.planName.value = plan.name || '';
  clearInputError();
  syncInputs();
  fitViews();
  renderUI();
  saveDraftNow();
  showToast(`"${plan.name || '도면'}"을(를) 불러왔습니다.`);
}

function safeFileName(base) {
  const cleaned = String(base || '방 도면')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
  return cleaned || '방 도면';
}

function triggerDownload(url, filename) {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
}

function exportPng() {
  try {
    const data = isoCanvas.toDataURL('image/png');
    triggerDownload(data, `${safeFileName(currentPlanName())}.png`);
    showToast('PNG 파일을 내보냈습니다.');
  } catch {
    showToast('PNG 내보내기에 실패했습니다.', true);
  }
}

function exportSvg() {
  try {
    const svg = sceneToSvg(state, { title: currentPlanName() });
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    triggerDownload(url, `${safeFileName(currentPlanName())}.svg`);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast('SVG 파일을 내보냈습니다.');
  } catch {
    showToast('SVG 내보내기에 실패했습니다.', true);
  }
}

function loadExample() {
  state = sanitizeState(exampleState());
  selection = null;
  preview = null;
  el.planName.value = '예시 방 4.5 × 3.6 m';
  clearInputError();
  syncInputs();
  fitViews();
  renderUI();
  saveDraftNow();
  showToast('예시 방을 불러왔습니다.');
}

document.querySelectorAll('.mode-btn').forEach((button) => {
  button.addEventListener('click', () => setMode(button.dataset.mode));
});

el.fitBtn.addEventListener('click', () => {
  fitViews();
  showToast('화면을 맞췄습니다.');
});

el.newBtn.addEventListener('click', () => {
  if (!state.walls.length && !state.furniture.length) {
    showToast('이미 빈 도면입니다.');
    return;
  }
  arm('new', '한 번 더 누르면 새 도면을 시작합니다.', () => {
    state = createEmptyState();
    selection = null;
    preview = null;
    el.planName.value = '';
    clearInputError();
    syncInputs();
    fitViews();
    renderUI();
    saveDraftNow();
    showToast('새 도면을 시작했습니다.');
  });
});

el.exampleBtn.addEventListener('click', () => {
  if (!state.walls.length && !state.furniture.length) {
    loadExample();
    return;
  }
  arm('example', '한 번 더 누르면 예시 방으로 바뀝니다.', loadExample);
});

el.deleteBtn.addEventListener('click', deleteSelection);
el.rotateBtn.addEventListener('click', rotateSelection);
el.saveBtn.addEventListener('click', saveCurrentPlan);
el.pngBtn.addEventListener('click', exportPng);
el.svgBtn.addEventListener('click', exportSvg);

el.savedList.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const loadId = button.dataset.planLoad;
  const deleteId = button.dataset.planDelete;
  if (loadId) {
    loadPlan(loadId);
    return;
  }
  if (!deleteId) return;
  if (button.dataset.armed === '1') {
    if (savePlans(loadPlans().filter((plan) => plan.id !== deleteId))) {
      el.storageMsg.textContent = '';
      renderSavedList();
      showToast('저장된 도면을 삭제했습니다.');
    } else {
      showToast('도면을 삭제하지 못했습니다.', true);
    }
  } else {
    button.dataset.armed = '1';
    button.textContent = '정말 삭제?';
    window.setTimeout(() => {
      if (button.isConnected) {
        button.dataset.armed = '';
        button.textContent = '삭제';
      }
    }, 3000);
  }
});

function applyNumericField(field, input, min, max, label) {
  const value = parseNumberInput(input, min, max, label);
  if (value === null) return;
  state[field] = value;
  const wall = selectedWall();
  if (wall) wall[field] = value;
  commit();
}

el.wallHeight.addEventListener('change', () =>
  applyNumericField('wallHeight', el.wallHeight, 0.5, 5, '벽 높이'),
);
el.wallThickness.addEventListener('change', () =>
  applyNumericField('wallThickness', el.wallThickness, 0.04, 0.6, '벽 두께'),
);

el.furnitureType.addEventListener('change', () => {
  state.furnitureType = el.furnitureType.value;
  const item = selectedFurniture();
  if (item) {
    const type = FURNITURE_TYPES[state.furnitureType];
    item.type = state.furnitureType;
    item.w = type.w;
    item.d = type.d;
  }
  commit();
});

el.snapToggle.addEventListener('change', () => {
  state.snapEnabled = el.snapToggle.checked;
  queueDraftSave();
  repaint();
});

window.addEventListener('keydown', (event) => {
  const tag = String(event.target?.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
  if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault();
    deleteSelection();
  } else if (event.key === 'r' || event.key === 'R') {
    event.preventDefault();
    rotateSelection();
  } else if (event.key === '1') {
    setMode('select');
  } else if (event.key === '2') {
    setMode('wall');
  } else if (event.key === '3') {
    setMode('furniture');
  } else if (event.key === 'Escape') {
    selection = null;
    preview = null;
    renderUI();
    repaint();
  }
});

let resizeFrame = 0;
window.addEventListener('resize', () => {
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(() => {
    if (!viewTouched) fitViews();
    else repaint();
  });
});

window.addEventListener('beforeunload', saveDraftNow);

syncInputs();
renderUI();
requestAnimationFrame(() => {
  fitViews();
});
