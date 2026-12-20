import {
  createInitialState, reducer, formatLength, referenceLength, planeSize,
  getReferencePreset, getPlanePreset, viewOrigin, zoomAt, clampView, fitScale,
  measurePoints, MEASURE_COLORS, validPoint,
} from './logic.js';

const STORAGE_KEY = 'photo-scale-ruler:v1';
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const $ = (id) => document.getElementById(id);

const dom = {
  canvas: $('canvas'), stage: $('stage'), emptyState: $('emptyState'),
  modeHint: $('modeHint'), status: $('status'), zoomIn: $('zoomIn'), zoomOut: $('zoomOut'),
  zoomFit: $('zoomFit'), zoomLabel: $('zoomLabel'),
  fileInput: $('fileInput'), sampleBtn: $('sampleBtn'), photoInfo: $('photoInfo'),
  refPreset: $('refPreset'), refEdgeField: $('refEdgeField'), edgeLong: $('edgeLong'),
  edgeShort: $('edgeShort'), refCustomField: $('refCustomField'), refCustom: $('refCustom'),
  calibrateBtn: $('calibrateBtn'), calibrateInfo: $('calibrateInfo'),
  planePreset: $('planePreset'), planeCustomField: $('planeCustomField'), planeW: $('planeW'),
  planeH: $('planeH'), swapPlaneBtn: $('swapPlaneBtn'), perspectiveBtn: $('perspectiveBtn'),
  clearPerspectiveBtn: $('clearPerspectiveBtn'), perspectiveInfo: $('perspectiveInfo'),
  measureBtn: $('measureBtn'), measureEmpty: $('measureEmpty'), measureList: $('measureList'),
  unitCm: $('unitCm'), unitIn: $('unitIn'), exportBtn: $('exportBtn'), clearAllBtn: $('clearAllBtn'),
};
const modeBtns = [...document.querySelectorAll('.mode-btn')];
const unitLabels = [...document.querySelectorAll('.unit-label')];

function loadPrefs() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

function savePrefs() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ unit: state.unit }));
  } catch {
    /* storage may be disabled; the app still works in memory */
  }
}

let state = createInitialState(loadPrefs());
let image = null;
let view = { zoom: 1, tx: 0, ty: 0 };
let canvasW = 0;
let canvasH = 0;
let dpr = 1;
let hoverPoint = null;
let pointers = new Map();
let gesture = null;
let sampleBusy = false;

function dispatch(action) {
  const next = reducer(state, action);
  if (next === state) {
    renderUI();
    return;
  }
  state = next;
  savePrefs();
  renderUI();
  draw();
}

function syncValue(input, value) {
  if (input.value !== value) input.value = value;
}

function updateHint() {
  let text;
  if (!image) {
    text = '먼저 사진을 불러와 주세요. 사진을 불러오면 지금 모드에서 무엇을 찍어야 하는지 여기에 안내돼요.';
  } else if (state.mode === 'pan') {
    text = '사진을 끌어 옮기고, 두 손가락으로 벌리거나 휠·+ − 버튼으로 확대·축소할 수 있어요.';
  } else if (state.mode === 'calibrate') {
    const ref = referenceLength(state);
    text = ref.ok
      ? `${state.pending.length} / 2 · ${ref.label}의 양 끝을 차례로 누르세요.`
      : `${state.pending.length} / 2 · 아래 기준 길이 입력칸에 올바른 숫자를 먼저 넣어 주세요.`;
  } else if (state.mode === 'perspective') {
    text = `${state.pending.length} / 4 · 기준면의 위쪽 왼쪽 → 위쪽 오른쪽 → 아래쪽 오른쪽 → 아래쪽 왼쪽 순서로 네 모서리를 누르세요.`;
  } else if (!state.perspective && !state.calibration) {
    text = '아직 축척이 없어요. 2단계에서 기준 자를 찍거나 원근 보정(4점)을 먼저 해 주세요.';
  } else {
    text = '길이를 잴 두 지점을 차례로 누르세요. 두 번째 점을 누르면 값이 사진에 표시돼요.';
  }
  dom.modeHint.textContent = text;
}

function renderMeasureList() {
  dom.measureList.textContent = '';
  for (const m of state.measurements) {
    const li = document.createElement('li');
    li.className = 'measure-item';
    const swatch = document.createElement('span');
    swatch.className = `swatch m-c${(m.id - 1) % MEASURE_COLORS.length}`;
    swatch.setAttribute('aria-hidden', 'true');
    const name = document.createElement('span');
    name.className = 'm-name';
    name.textContent = `길이 ${m.id}`;
    const result = measurePoints(state, m.p1, m.p2);
    const value = document.createElement('strong');
    value.className = result.ok ? 'm-value' : 'm-value invalid';
    value.textContent = result.ok ? formatLength(result.mm, state.unit) : '기준 필요';
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'btn tiny danger';
    del.textContent = '삭제';
    del.setAttribute('aria-label', `길이 ${m.id} 삭제`);
    del.addEventListener('click', () => dispatch({ type: 'REMOVE_MEASUREMENT', id: m.id }));
    li.append(swatch, name, value, del);
    dom.measureList.append(li);
  }
  dom.measureEmpty.hidden = state.measurements.length > 0;
}

function renderUI() {
  dom.stage.dataset.mode = state.mode;
  for (const btn of modeBtns) {
    btn.setAttribute('aria-pressed', String(btn.dataset.mode === state.mode));
  }
  dom.unitCm.setAttribute('aria-pressed', String(state.unit === 'cm'));
  dom.unitIn.setAttribute('aria-pressed', String(state.unit === 'in'));
  for (const el of unitLabels) el.textContent = state.unit;

  dom.emptyState.hidden = Boolean(image);
  dom.photoInfo.textContent = image
    ? `${image.name} · ${image.width} × ${image.height} px`
    : 'JPG·PNG·WebP 같은 이미지 파일을 고르세요. 사진은 이 브라우저 안에서만 열려요.';

  const preset = getReferencePreset(state.refPresetId);
  syncValue(dom.refPreset, preset.id);
  dom.refEdgeField.hidden = preset.kind !== 'rect';
  if (preset.kind === 'rect') {
    dom.edgeLong.textContent = `긴 변 · ${preset.longMm} mm`;
    dom.edgeShort.textContent = `짧은 변 · ${preset.shortMm} mm`;
    dom.edgeLong.setAttribute('aria-pressed', String(state.refEdge === 'long'));
    dom.edgeShort.setAttribute('aria-pressed', String(state.refEdge === 'short'));
  }
  dom.refCustomField.hidden = preset.kind !== 'custom';
  syncValue(dom.refCustom, state.refCustomText);
  dom.calibrateInfo.textContent = state.calibration
    ? `현재 축척: ${state.calibration.label} ${formatLength(state.calibration.knownMm, state.unit)} · 1 px = ${state.calibration.mmPerPx.toFixed(3)} mm`
    : '아직 직선 기준 축척이 없어요.';

  const plane = getPlanePreset(state.planePresetId);
  syncValue(dom.planePreset, plane.id);
  dom.planeCustomField.hidden = plane.id !== 'custom';
  syncValue(dom.planeW, state.planeWText);
  syncValue(dom.planeH, state.planeHText);
  dom.perspectiveInfo.hidden = !state.perspective;
  dom.perspectiveInfo.textContent = state.perspective
    ? `원근 보정 켜짐: ${state.perspective.label} ${state.perspective.widthMm} × ${state.perspective.heightMm} mm 기준면 위의 길이를 계산해요.`
    : '';
  dom.clearPerspectiveBtn.hidden = !state.perspective;
  dom.perspectiveBtn.textContent = state.pending.length && state.mode === 'perspective'
    ? `네 모서리 찍는 중 (${state.pending.length}/4)`
    : '네 모서리 찍기';
  dom.calibrateBtn.textContent = state.pending.length && state.mode === 'calibrate'
    ? `기준 자 찍는 중 (${state.pending.length}/2)`
    : '기준 자로 찍기';

  if (state.message && state.message.text) {
    dom.status.textContent = state.message.text;
    dom.status.dataset.tone = state.message.tone || 'info';
  } else {
    dom.status.textContent = '';
    delete dom.status.dataset.tone;
  }

  renderMeasureList();
  updateHint();
  dom.zoomLabel.textContent = `${Math.round(view.zoom * 100)}%`;
}

function clampNum(v, lo, hi) {
  if (hi < lo) return lo;
  return Math.min(hi, Math.max(lo, v));
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function drawDot(ctx, p, r, fill, stroke, u) {
  ctx.beginPath();
  ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 1.8 * u;
  ctx.strokeStyle = stroke;
  ctx.stroke();
}

function drawBadge(ctx, text, x, y, u, accent, opts, anchor = 'center', big = false) {
  ctx.save();
  ctx.font = `700 ${(big ? 15 : 13) * u}px system-ui, -apple-system, "Malgun Gothic", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const padX = 9 * u;
  const h = (big ? 31 : 26) * u;
  const w = ctx.measureText(text).width + padX * 2;
  let cx = anchor === 'top-left' || anchor === 'bottom-left' ? x + w / 2 : x;
  let cy = anchor === 'top-left' ? y + h / 2 : anchor === 'bottom-left' ? y - h / 2 : y;
  if (w <= opts.width - 8 * u) cx = clampNum(cx, 4 * u + w / 2, opts.width - 4 * u - w / 2);
  cy = clampNum(cy, 4 * u + h / 2, opts.height - 4 * u - h / 2);
  roundRectPath(ctx, cx - w / 2, cy - h / 2, w, h, 7 * u);
  ctx.fillStyle = 'rgba(15, 23, 28, 0.9)';
  ctx.fill();
  ctx.lineWidth = 2 * u;
  ctx.strokeStyle = accent;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, cx, cy + 0.5 * u);
  ctx.restore();
}

function drawAnnotations(ctx, st, opts) {
  const u = opts.unit;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (st.perspective) {
    const p = st.perspective;
    ctx.save();
    ctx.lineWidth = 2 * u;
    ctx.strokeStyle = '#38bdf8';
    ctx.setLineDash([9 * u, 6 * u]);
    ctx.beginPath();
    p.quad.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt[0], pt[1]) : ctx.lineTo(pt[0], pt[1])));
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
    for (const pt of p.quad) drawDot(ctx, pt, 4.5 * u, '#38bdf8', '#0b1a20', u);
    ctx.restore();
    drawBadge(ctx, `원근 기준면 ${p.widthMm} × ${p.heightMm} mm`, 8 * u, opts.height - 8 * u, u, '#38bdf8', opts, 'bottom-left');
  }

  if (st.calibration) {
    const c = st.calibration;
    const color = '#fde047';
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.4 * u;
    ctx.setLineDash([9 * u, 6 * u]);
    ctx.beginPath();
    ctx.moveTo(c.p1[0], c.p1[1]);
    ctx.lineTo(c.p2[0], c.p2[1]);
    ctx.stroke();
    ctx.setLineDash([]);
    for (const pt of [c.p1, c.p2]) drawDot(ctx, pt, 5 * u, color, '#1b2428', u);
    ctx.restore();
    const dx = c.p2[0] - c.p1[0];
    const dy = c.p2[1] - c.p1[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const side = ny > 0 ? -1 : 1;
    const off = 26 * u * side;
    drawBadge(ctx, `기준 ${formatLength(c.knownMm, st.unit)}`, (c.p1[0] + c.p2[0]) / 2 + nx * off, (c.p1[1] + c.p2[1]) / 2 + ny * off, u, color, opts);
  }

  for (const m of st.measurements) {
    const color = MEASURE_COLORS[(m.id - 1) % MEASURE_COLORS.length];
    const result = measurePoints(st, m.p1, m.p2);
    const [x1, y1] = m.p1;
    const [x2, y2] = m.p2;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const tick = 7 * u;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6 * u;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.moveTo(x1 - nx * tick, y1 - ny * tick);
    ctx.lineTo(x1 + nx * tick, y1 + ny * tick);
    ctx.moveTo(x2 - nx * tick, y2 - ny * tick);
    ctx.lineTo(x2 + nx * tick, y2 + ny * tick);
    ctx.stroke();
    ctx.restore();
    drawDot(ctx, m.p1, 4.5 * u, color, '#0b1a20', u);
    drawDot(ctx, m.p2, 4.5 * u, color, '#0b1a20', u);
    const side = ny > 0 ? -1 : 1;
    const off = 21 * u * side;
    const label = result.ok ? formatLength(result.mm, st.unit) : '기준 필요';
    drawBadge(ctx, label, (x1 + x2) / 2 + nx * off, (y1 + y2) / 2 + ny * off, u, color, opts, 'center', true);
  }

  if (st.pending.length && st.mode !== 'pan') {
    const color = st.mode === 'calibrate'
      ? '#fde047'
      : st.mode === 'perspective'
        ? '#38bdf8'
        : MEASURE_COLORS[(st.nextId - 1) % MEASURE_COLORS.length];
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2 * u;
    ctx.setLineDash([6 * u, 5 * u]);
    if (st.pending.length > 1) {
      ctx.beginPath();
      st.pending.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt[0], pt[1]) : ctx.lineTo(pt[0], pt[1])));
      ctx.stroke();
    }
    if (validPoint(opts.hover)) {
      const last = st.pending[st.pending.length - 1];
      ctx.beginPath();
      ctx.moveTo(last[0], last[1]);
      ctx.lineTo(opts.hover[0], opts.hover[1]);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if (validPoint(opts.hover)) {
      drawDot(ctx, opts.hover, 6 * u, 'rgba(255, 255, 255, 0.35)', color, u);
    }
    st.pending.forEach((pt, i) => {
      drawDot(ctx, pt, 10 * u, color, '#0b1a20', u);
      ctx.fillStyle = '#0b1a20';
      ctx.font = `700 ${11 * u}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), pt[0], pt[1] + 0.5 * u);
    });
    ctx.restore();
  }

  ctx.restore();
}

function resizeCanvas() {
  const rect = dom.stage.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  if (w !== canvasW || h !== canvasH) {
    canvasW = w;
    canvasH = h;
    dom.canvas.width = Math.round(w * dpr);
    dom.canvas.height = Math.round(h * dpr);
  }
  draw();
}

function draw() {
  if (!canvasW || !canvasH) return;
  const ctx = dom.canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, dom.canvas.width, dom.canvas.height);
  if (!image) return;
  const fit = fitScale(image.width, image.height, canvasW, canvasH);
  view = clampView(view, fit, image.width, image.height, canvasW, canvasH);
  const o = viewOrigin(image.width, image.height, canvasW, canvasH, view);
  ctx.setTransform(dpr * o.scale, 0, 0, dpr * o.scale, dpr * o.ox, dpr * o.oy);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image.el, 0, 0, image.width, image.height);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, image.width, image.height);
  ctx.clip();
  drawAnnotations(ctx, state, { unit: 1 / o.scale, width: image.width, height: image.height, hover: hoverPoint });
  ctx.restore();
  dom.zoomLabel.textContent = `${Math.round(view.zoom * 100)}%`;
}

function buildExportCanvas() {
  const out = document.createElement('canvas');
  out.width = image.width;
  out.height = image.height;
  const ctx = out.getContext('2d');
  ctx.drawImage(image.el, 0, 0, image.width, image.height);
  const u = Math.max(1.2, Math.max(image.width, image.height) / 520);
  drawAnnotations(ctx, state, { unit: u, width: image.width, height: image.height, hover: null });
  return out;
}

function timestamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

function exportPng() {
  if (!image) {
    dispatch({ type: 'NOTICE', tone: 'error', text: '먼저 사진을 불러와 주세요. 사진을 불러온 뒤 PNG로 저장할 수 있어요.' });
    return;
  }
  try {
    const out = buildExportCanvas();
    const dataUrl = out.toDataURL('image/png');
    if (!dataUrl || !dataUrl.startsWith('data:image/png')) throw new Error('encode failed');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `사진실측_${timestamp()}.png`;
    document.body.append(a);
    a.click();
    a.remove();
    dispatch({ type: 'NOTICE', tone: 'ok', text: '주석 이미지를 PNG로 저장했어요. 다운로드 폴더를 확인해 보세요.' });
  } catch (err) {
    dispatch({ type: 'NOTICE', tone: 'error', text: 'PNG를 만들지 못했어요. 사진을 다시 불러와 주세요.' });
  }
}

function zoomBy(factor, anchorX, anchorY) {
  if (!image) return;
  const fit = fitScale(image.width, image.height, canvasW, canvasH);
  const ax = Number.isFinite(anchorX) ? anchorX : canvasW / 2;
  const ay = Number.isFinite(anchorY) ? anchorY : canvasH / 2;
  view = zoomAt(view, fit, image.width, image.height, canvasW, canvasH, factor, ax, ay);
  view = clampView(view, fit, image.width, image.height, canvasW, canvasH);
  draw();
}

function fitView() {
  view = { zoom: 1, tx: 0, ty: 0 };
  draw();
}

function screenToImage(sx, sy) {
  if (!image) return null;
  const o = viewOrigin(image.width, image.height, canvasW, canvasH, view);
  return [(sx - o.ox) / o.scale, (sy - o.oy) / o.scale];
}

function insideImage(p) {
  return Boolean(p && image && p[0] >= 0 && p[1] >= 0 && p[0] <= image.width && p[1] <= image.height);
}

function resetPointers() {
  pointers = new Map();
  gesture = null;
  hoverPoint = null;
}

dom.canvas.addEventListener('pointerdown', (e) => {
  if (!image) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  e.preventDefault();
  try {
    dom.canvas.setPointerCapture(e.pointerId);
  } catch {
    /* pointer capture is best effort */
  }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) {
    gesture = {
      type: state.mode === 'pan' ? 'pan' : 'tap',
      id: e.pointerId, startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY,
    };
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    gesture = { type: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
    hoverPoint = null;
  }
});

dom.canvas.addEventListener('pointermove', (e) => {
  if (!image) return;
  const rect = dom.canvas.getBoundingClientRect();
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (!gesture) {
    if (state.mode !== 'pan' && e.pointerType !== 'touch') {
      hoverPoint = screenToImage(e.clientX - rect.left, e.clientY - rect.top);
      draw();
    }
    return;
  }
  if (gesture.type === 'pinch' && pointers.size >= 2) {
    const [a, b] = [...pointers.values()];
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    const cx = (a.x + b.x) / 2;
    const cy = (a.y + b.y) / 2;
    if (gesture.dist > 0 && dist > 0) {
      const fit = fitScale(image.width, image.height, canvasW, canvasH);
      view = { zoom: view.zoom, tx: view.tx + (cx - gesture.cx), ty: view.ty + (cy - gesture.cy) };
      if (Math.abs(dist - gesture.dist) > 0.5) {
        view = zoomAt(view, fit, image.width, image.height, canvasW, canvasH, dist / gesture.dist, cx - rect.left, cy - rect.top);
      }
      view = clampView(view, fit, image.width, image.height, canvasW, canvasH);
      draw();
    }
    gesture.dist = dist;
    gesture.cx = cx;
    gesture.cy = cy;
    return;
  }
  if (gesture.type === 'tap') {
    const moved = Math.hypot(e.clientX - gesture.startX, e.clientY - gesture.startY);
    if (moved > 8) {
      gesture.type = 'pan';
      gesture.lastX = gesture.startX;
      gesture.lastY = gesture.startY;
      hoverPoint = null;
    } else {
      if (e.pointerType !== 'touch') {
        hoverPoint = screenToImage(e.clientX - rect.left, e.clientY - rect.top);
        draw();
      }
      return;
    }
  }
  if (gesture.type === 'pan') {
    const dx = e.clientX - gesture.lastX;
    const dy = e.clientY - gesture.lastY;
    gesture.lastX = e.clientX;
    gesture.lastY = e.clientY;
    view = { zoom: view.zoom, tx: view.tx + dx, ty: view.ty + dy };
    draw();
  }
});

function endPointer(e) {
  if (!pointers.has(e.pointerId)) return;
  const g = gesture;
  pointers.delete(e.pointerId);
  if (pointers.size >= 2) {
    const [a, b] = [...pointers.values()];
    gesture = { type: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
    return;
  }
  if (pointers.size === 1) {
    const [id, p] = [...pointers.entries()][0];
    gesture = { type: 'pan', id, startX: p.x, startY: p.y, lastX: p.x, lastY: p.y };
    return;
  }
  gesture = null;
  if (e.type !== 'pointerup' || !g || g.type !== 'tap' || g.id !== e.pointerId) return;
  const rect = dom.canvas.getBoundingClientRect();
  const p = screenToImage(e.clientX - rect.left, e.clientY - rect.top);
  hoverPoint = null;
  if (!insideImage(p)) {
    dispatch({ type: 'NOTICE', tone: 'info', text: '사진 영역 안쪽을 눌러 주세요.' });
    return;
  }
  dispatch({ type: 'POINT', point: [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10] });
}

dom.canvas.addEventListener('pointerup', endPointer);
dom.canvas.addEventListener('pointercancel', endPointer);
dom.canvas.addEventListener('pointerleave', () => {
  if (!gesture && hoverPoint) {
    hoverPoint = null;
    draw();
  }
});
dom.canvas.addEventListener('wheel', (e) => {
  if (!image) return;
  e.preventDefault();
  const rect = dom.canvas.getBoundingClientRect();
  const factor = Math.min(2, Math.max(0.5, Math.exp(-e.deltaY * 0.0015)));
  zoomBy(factor, e.clientX - rect.left, e.clientY - rect.top);
}, { passive: false });
dom.canvas.addEventListener('dblclick', (e) => {
  if (!image || state.mode !== 'pan') return;
  const rect = dom.canvas.getBoundingClientRect();
  zoomBy(1.6, e.clientX - rect.left, e.clientY - rect.top);
});

function enterMode(mode) {
  if (!image) {
    dispatch({ type: 'NOTICE', tone: 'info', text: '먼저 사진을 불러와 주세요. 사진을 불러온 뒤 기준을 맞출 수 있어요.' });
    return;
  }
  if (mode === 'calibrate' && state.refPresetId === 'custom') {
    const ref = referenceLength(state);
    if (!ref.ok) {
      dispatch({ type: 'NOTICE', tone: 'error', text: ref.error });
      return;
    }
  }
  if (mode === 'perspective' && state.planePresetId === 'custom') {
    const plane = planeSize(state);
    if (!plane.ok) {
      dispatch({ type: 'NOTICE', tone: 'error', text: plane.error });
      return;
    }
  }
  dispatch({ type: 'SET_MODE', mode });
}

function paperPath(ctx) {
  ctx.beginPath();
  ctx.moveTo(300, 95);
  ctx.lineTo(700, 130);
  ctx.lineTo(770, 600);
  ctx.lineTo(235, 545);
  ctx.closePath();
}

function makeSampleDataUrl() {
  const c = document.createElement('canvas');
  c.width = 1000;
  c.height = 750;
  const ctx = c.getContext('2d');
  const wood = ctx.createLinearGradient(0, 0, 1000, 750);
  wood.addColorStop(0, '#c9a078');
  wood.addColorStop(1, '#9a7047');
  ctx.fillStyle = wood;
  ctx.fillRect(0, 0, 1000, 750);
  ctx.strokeStyle = 'rgba(84, 52, 24, 0.16)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 26; i += 1) {
    const y = 16 + i * 29;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(260, y - 9, 680, y + 11, 1000, y - 3);
    ctx.stroke();
  }
  const vignette = ctx.createRadialGradient(500, 360, 160, 500, 360, 680);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(25, 12, 0, 0.34)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, 1000, 750);

  ctx.fillStyle = 'rgba(30, 16, 2, 0.28)';
  ctx.beginPath();
  ctx.ellipse(888, 552, 72, 66, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(870, 526, 62, 0, Math.PI * 2);
  ctx.fillStyle = '#f3eee4';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#d6cdbd';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(870, 526, 44, 0, Math.PI * 2);
  ctx.fillStyle = '#5a3821';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(856, 510, 17, Math.PI * 0.9, Math.PI * 1.55);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.save();
  ctx.translate(14, 19);
  ctx.fillStyle = 'rgba(35, 18, 2, 0.3)';
  paperPath(ctx);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#fbf8f0';
  paperPath(ctx);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#e3dccd';
  paperPath(ctx);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(120, 140, 165, 0.35)';
  ctx.lineWidth = 2.5;
  for (const t of [0.24, 0.76, 0.86]) {
    const lx = 300 + (235 - 300) * t;
    const ly = 95 + (545 - 95) * t;
    const rx = 700 + (770 - 700) * t;
    const ry = 130 + (600 - 130) * t;
    ctx.beginPath();
    ctx.moveTo(lx + (rx - lx) * 0.12, ly + (ry - ly) * 0.12);
    ctx.lineTo(lx + (rx - lx) * 0.88, ly + (ry - ly) * 0.88);
    ctx.stroke();
  }
  ctx.fillStyle = '#39424a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 38px system-ui, -apple-system, "Malgun Gothic", sans-serif';
  ctx.fillText('A4 · 210 × 297 mm', 498, 300);
  ctx.font = '500 22px system-ui, -apple-system, "Malgun Gothic", sans-serif';
  ctx.fillStyle = '#6b7780';
  ctx.fillText('예시 사진 · 네 모서리를 찍어 보세요', 498, 344);
  return c.toDataURL('image/png');
}

function loadImageElement(url) {
  return new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('decode failed'));
    el.src = url;
  });
}

async function useImage(src, name, revoke) {
  try {
    const el = await loadImageElement(src);
    if (!el.naturalWidth || !el.naturalHeight) throw new Error('empty image');
    if (image && image.url && image.url !== src) URL.revokeObjectURL(image.url);
    image = { el, width: el.naturalWidth, height: el.naturalHeight, name, url: revoke ? src : null };
    view = { zoom: 1, tx: 0, ty: 0 };
    resetPointers();
    dispatch({ type: 'NEW_PHOTO', name });
    resizeCanvas();
  } catch (err) {
    if (revoke && src) URL.revokeObjectURL(src);
    dispatch({ type: 'NOTICE', tone: 'error', text: '이미지를 열지 못했어요. 다른 사진 파일(JPG·PNG·WebP)을 골라 주세요.' });
  }
}

async function loadSample() {
  if (sampleBusy) return;
  sampleBusy = true;
  const original = dom.sampleBtn.textContent;
  dom.sampleBtn.textContent = '예시 준비 중…';
  try {
    await useImage(makeSampleDataUrl(), '예시 사진 (책상 위 A4)', false);
  } catch (err) {
    dispatch({ type: 'NOTICE', tone: 'error', text: '예시 사진을 만들지 못했어요. 사진 선택으로 사진을 불러와 주세요.' });
  } finally {
    dom.sampleBtn.textContent = original;
    sampleBusy = false;
  }
}

function onFileChange() {
  const file = dom.fileInput.files && dom.fileInput.files[0];
  dom.fileInput.value = '';
  if (!file) return;
  if (file.type && !file.type.startsWith('image/')) {
    dispatch({ type: 'NOTICE', tone: 'error', text: '이미지 파일만 불러올 수 있어요. JPG·PNG·WebP 사진을 골라 주세요.' });
    return;
  }
  if (file.size > MAX_FILE_BYTES) {
    dispatch({ type: 'NOTICE', tone: 'error', text: '사진이 너무 커요. 25 MB 이하의 파일을 골라 주세요.' });
    return;
  }
  let url;
  try {
    url = URL.createObjectURL(file);
  } catch (err) {
    dispatch({ type: 'NOTICE', tone: 'error', text: '파일을 열지 못했어요. 다른 사진을 골라 주세요.' });
    return;
  }
  useImage(url, file.name, true);
}

for (const btn of modeBtns) {
  btn.addEventListener('click', () => enterMode(btn.dataset.mode));
}
dom.calibrateBtn.addEventListener('click', () => enterMode('calibrate'));
dom.perspectiveBtn.addEventListener('click', () => enterMode('perspective'));
dom.measureBtn.addEventListener('click', () => enterMode('measure'));
dom.zoomIn.addEventListener('click', () => zoomBy(1.25));
dom.zoomOut.addEventListener('click', () => zoomBy(0.8));
dom.zoomFit.addEventListener('click', fitView);
dom.sampleBtn.addEventListener('click', loadSample);
dom.fileInput.addEventListener('change', onFileChange);

dom.refPreset.addEventListener('change', () => dispatch({ type: 'SET_REF_PRESET', id: dom.refPreset.value }));
dom.edgeLong.addEventListener('click', () => dispatch({ type: 'SET_REF_EDGE', edge: 'long' }));
dom.edgeShort.addEventListener('click', () => dispatch({ type: 'SET_REF_EDGE', edge: 'short' }));
dom.refCustom.addEventListener('input', () => dispatch({ type: 'SET_REF_CUSTOM', text: dom.refCustom.value }));

dom.planePreset.addEventListener('change', () => dispatch({ type: 'SET_PLANE_PRESET', id: dom.planePreset.value }));
dom.planeW.addEventListener('input', () => dispatch({ type: 'SET_PLANE_FIELD', field: 'w', text: dom.planeW.value }));
dom.planeH.addEventListener('input', () => dispatch({ type: 'SET_PLANE_FIELD', field: 'h', text: dom.planeH.value }));
dom.swapPlaneBtn.addEventListener('click', () => dispatch({ type: 'SWAP_PLANE' }));
dom.clearPerspectiveBtn.addEventListener('click', () => dispatch({ type: 'CLEAR_PERSPECTIVE' }));

dom.unitCm.addEventListener('click', () => dispatch({ type: 'SET_UNIT', unit: 'cm' }));
dom.unitIn.addEventListener('click', () => dispatch({ type: 'SET_UNIT', unit: 'in' }));
dom.clearAllBtn.addEventListener('click', () => dispatch({ type: 'RESET_ANNOTATIONS' }));
dom.exportBtn.addEventListener('click', exportPng);

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && state.pending.length) dispatch({ type: 'CLEAR_PENDING' });
});

dom.canvas.addEventListener('keydown', (e) => {
  if (!image) return;
  if (e.key === '+' || e.key === '=') {
    e.preventDefault();
    zoomBy(1.25);
  } else if (e.key === '-' || e.key === '_') {
    e.preventDefault();
    zoomBy(0.8);
  } else if (e.key === '0') {
    e.preventDefault();
    fitView();
  } else if (e.key.startsWith('Arrow')) {
    e.preventDefault();
    const step = e.shiftKey ? 60 : 20;
    const dx = e.key === 'ArrowRight' ? -step : e.key === 'ArrowLeft' ? step : 0;
    const dy = e.key === 'ArrowDown' ? -step : e.key === 'ArrowUp' ? step : 0;
    view = { zoom: view.zoom, tx: view.tx + dx, ty: view.ty + dy };
    draw();
  }
});

window.addEventListener('resize', resizeCanvas);
if ('ResizeObserver' in window) {
  new ResizeObserver(() => resizeCanvas()).observe(dom.stage);
}

renderUI();
resizeCanvas();
