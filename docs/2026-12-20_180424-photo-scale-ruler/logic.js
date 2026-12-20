export const UNIT_IDS = ['cm', 'in'];
export const MODES = ['pan', 'calibrate', 'perspective', 'measure'];
export const MAX_MM = 100000;
export const MIN_POINT_PX = 4;

export const REFERENCE_PRESETS = [
  { id: 'a4', label: 'A4 용지', kind: 'rect', longMm: 297, shortMm: 210 },
  { id: 'card', label: '신용카드', kind: 'rect', longMm: 85.6, shortMm: 54 },
  { id: 'coin500', label: '500원 동전', kind: 'circle', longMm: 26.5 },
  { id: 'coin100', label: '100원 동전', kind: 'circle', longMm: 23 },
  { id: 'custom', label: '직접 입력', kind: 'custom' },
];

export const PLANE_PRESETS = [
  { id: 'a4', label: 'A4 용지', widthMm: 210, heightMm: 297 },
  { id: 'card', label: '신용카드', widthMm: 85.6, heightMm: 54 },
  { id: 'custom', label: '직접 입력' },
];

export const MEASURE_COLORS = ['#fb923c', '#34d399', '#60a5fa', '#f472b6', '#facc15', '#c084fc'];

export function toUnit(mm, unit) {
  return unit === 'in' ? mm / 25.4 : mm / 10;
}

export function fromUnit(value, unit) {
  return unit === 'in' ? value * 25.4 : value * 10;
}

export function formatLength(mm, unit) {
  if (!Number.isFinite(mm)) return '—';
  return `${toUnit(mm, unit).toFixed(1)} ${unit}`;
}

export function formatInput(mm, unit) {
  if (!Number.isFinite(mm)) return '';
  const rounded = Number(toUnit(mm, unit).toFixed(2));
  return String(rounded);
}

export function parseLengthInput(text, unit) {
  const raw = String(text ?? '').trim().replace(/\s+/g, '').replace(',', '.');
  if (raw === '') return { ok: false, error: '길이를 입력해 주세요.' };
  if (!/^(\d+(\.\d+)?|\.\d+)$/.test(raw)) {
    return { ok: false, error: '숫자로 길이를 입력해 주세요. 예: 30 또는 30.5' };
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    return { ok: false, error: '0보다 큰 숫자를 입력해 주세요.' };
  }
  const mm = fromUnit(value, unit);
  if (mm > MAX_MM) {
    return { ok: false, error: '100 m보다 짧은 길이를 입력해 주세요.' };
  }
  return { ok: true, mm };
}

export function convertText(text, from, to) {
  if (from === to) return text;
  const parsed = parseLengthInput(text, from);
  if (!parsed.ok) return text;
  return formatInput(parsed.mm, to);
}

export function validPoint(p) {
  return Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);
}

export function distance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

export function getReferencePreset(id) {
  return REFERENCE_PRESETS.find((p) => p.id === id) || REFERENCE_PRESETS[0];
}

export function getPlanePreset(id) {
  return PLANE_PRESETS.find((p) => p.id === id) || PLANE_PRESETS[0];
}

export function referenceLength(state) {
  const preset = getReferencePreset(state.refPresetId);
  if (preset.kind === 'custom') {
    const parsed = parseLengthInput(state.refCustomText, state.unit);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    return { ok: true, mm: parsed.mm, label: '직접 입력 기준' };
  }
  if (preset.kind === 'rect') {
    const short = state.refEdge === 'short';
    return { ok: true, mm: short ? preset.shortMm : preset.longMm, label: `${preset.label} ${short ? '짧은 변' : '긴 변'}` };
  }
  return { ok: true, mm: preset.longMm, label: `${preset.label} 지름` };
}

export function planeSize(state) {
  const preset = getPlanePreset(state.planePresetId);
  if (preset.id === 'custom') {
    const w = parseLengthInput(state.planeWText, state.unit);
    if (!w.ok) return { ok: false, error: `가로: ${w.error}` };
    const h = parseLengthInput(state.planeHText, state.unit);
    if (!h.ok) return { ok: false, error: `세로: ${h.error}` };
    return { ok: true, widthMm: w.mm, heightMm: h.mm, label: '직접 입력 기준면' };
  }
  const widthMm = state.planeSwapped ? preset.heightMm : preset.widthMm;
  const heightMm = state.planeSwapped ? preset.widthMm : preset.heightMm;
  return { ok: true, widthMm, heightMm, label: `${preset.label} 기준면` };
}

export function computeCalibration(p1, p2, knownMm) {
  if (!validPoint(p1) || !validPoint(p2)) {
    return { ok: false, error: '기준점이 올바르지 않아요.' };
  }
  if (!Number.isFinite(knownMm) || knownMm <= 0) {
    return { ok: false, error: '기준 길이는 0보다 커야 해요.' };
  }
  if (knownMm > MAX_MM) {
    return { ok: false, error: '기준 길이는 100 m 이하여야 해요.' };
  }
  const px = distance(p1, p2);
  if (px < MIN_POINT_PX) {
    return { ok: false, error: '두 점이 너무 가까워요. 기준 물건의 양 끝을 더 멀리 찍어 주세요.' };
  }
  return { ok: true, mmPerPx: knownMm / px, px };
}

function cross(o, a, b) {
  return (a[0] - o[0]) * (b[1] - a[1]) - (a[1] - o[1]) * (b[0] - a[0]);
}

export function isConvexQuad(quad) {
  if (!Array.isArray(quad) || quad.length !== 4 || !quad.every(validPoint)) return false;
  const signs = [];
  for (let i = 0; i < 4; i += 1) {
    signs.push(cross(quad[i], quad[(i + 1) % 4], quad[(i + 2) % 4]));
  }
  if (signs.some((v) => Math.abs(v) < 1e-6)) return false;
  return signs.every((v) => v > 0) || signs.every((v) => v < 0);
}

function solveLinear(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let r = col + 1; r < n; r += 1) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (Math.abs(M[pivot][col]) < 1e-12) return null;
    [M[col], M[pivot]] = [M[pivot], M[col]];
    for (let r = col + 1; r < n; r += 1) {
      const factor = M[r][col] / M[col][col];
      if (factor === 0) continue;
      for (let c = col; c <= n; c += 1) M[r][c] -= factor * M[col][c];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r -= 1) {
    let sum = M[r][n];
    for (let c = r + 1; c < n; c += 1) sum -= M[r][c] * x[c];
    x[r] = sum / M[r][r];
  }
  return x;
}

export function applyHomography(h, p) {
  const [x, y] = p;
  const w = h[6] * x + h[7] * y + h[8];
  if (!Number.isFinite(w) || Math.abs(w) < 1e-12) return [NaN, NaN];
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
}

export function computeHomography(quad, widthMm, heightMm) {
  if (!Array.isArray(quad) || quad.length !== 4 || !quad.every(validPoint)) {
    return { ok: false, error: '네 모서리 점이 올바르지 않아요.' };
  }
  if (!Number.isFinite(widthMm) || !Number.isFinite(heightMm) || widthMm <= 0 || heightMm <= 0) {
    return { ok: false, error: '기준면의 가로와 세로 길이는 0보다 커야 해요.' };
  }
  if (widthMm > MAX_MM || heightMm > MAX_MM) {
    return { ok: false, error: '기준면의 한 변은 100 m 이하여야 해요.' };
  }
  for (let i = 0; i < 4; i += 1) {
    if (distance(quad[i], quad[(i + 1) % 4]) < MIN_POINT_PX) {
      return { ok: false, error: '네 모서리가 서로 너무 가까워요. 기준면의 네 꼭짓점을 다시 찍어 주세요.' };
    }
  }
  const signs = [];
  for (let i = 0; i < 4; i += 1) {
    signs.push(cross(quad[i], quad[(i + 1) % 4], quad[(i + 2) % 4]));
  }
  if (signs.some((v) => Math.abs(v) < 1e-6)) {
    return { ok: false, error: '네 모서리가 한 줄에 놓여 원근 보정을 계산할 수 없어요.' };
  }
  if (!(signs.every((v) => v > 0) || signs.every((v) => v < 0))) {
    return { ok: false, error: '모서리 순서가 엇갈렸어요. 위쪽 왼쪽부터 시계 방향으로 다시 찍어 주세요.' };
  }
  const dst = [[0, 0], [widthMm, 0], [widthMm, heightMm], [0, heightMm]];
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i += 1) {
    const [x, y] = quad[i];
    const [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const sol = solveLinear(A, b);
  if (!sol) {
    return { ok: false, error: '네 모서리가 일직선에 가까워 원근 보정을 계산할 수 없어요.' };
  }
  const h = [...sol, 1];
  for (let i = 0; i < 4; i += 1) {
    const mapped = applyHomography(h, quad[i]);
    if (!mapped.every(Number.isFinite) || distance(mapped, dst[i]) > 1) {
      return { ok: false, error: '원근 보정을 계산하지 못했어요. 네 모서리를 다시 찍어 주세요.' };
    }
  }
  return { ok: true, h, widthMm, heightMm };
}

export function measurePoints(state, p1, p2) {
  if (!validPoint(p1) || !validPoint(p2)) {
    return { ok: false, error: '측정 지점이 올바르지 않아요.' };
  }
  const px = distance(p1, p2);
  if (px < MIN_POINT_PX) {
    return { ok: false, error: '두 점이 너무 가까워요. 길이를 잴 두 지점을 다시 찍어 주세요.' };
  }
  if (state.perspective && Array.isArray(state.perspective.h)) {
    const a = applyHomography(state.perspective.h, p1);
    const b = applyHomography(state.perspective.h, p2);
    if (!a.every(Number.isFinite) || !b.every(Number.isFinite)) {
      return { ok: false, error: '이 지점은 원근 보정 범위 밖이라 잴 수 없어요.' };
    }
    const mm = distance(a, b);
    if (!Number.isFinite(mm) || mm <= 0) {
      return { ok: false, error: '이 지점의 길이를 계산하지 못했어요.' };
    }
    return { ok: true, mm, px, method: 'perspective' };
  }
  if (state.calibration && Number.isFinite(state.calibration.mmPerPx)) {
    return { ok: true, mm: px * state.calibration.mmPerPx, px, method: 'linear' };
  }
  return { ok: false, error: '먼저 기준 자로 축척을 맞추거나 원근 보정을 해 주세요.' };
}

export function fitScale(imageW, imageH, viewW, viewH) {
  if (!(imageW > 0 && imageH > 0 && viewW > 0 && viewH > 0)) return 1;
  return Math.min(viewW / imageW, viewH / imageH);
}

export function viewOrigin(imageW, imageH, viewW, viewH, view) {
  const scale = fitScale(imageW, imageH, viewW, viewH) * view.zoom;
  return {
    scale,
    ox: viewW / 2 + view.tx - (imageW * scale) / 2,
    oy: viewH / 2 + view.ty - (imageH * scale) / 2,
  };
}

export function zoomAt(view, fit, imageW, imageH, viewW, viewH, factor, anchorX, anchorY) {
  const zoom = Math.min(12, Math.max(0.25, view.zoom * factor));
  if (zoom === view.zoom) return view;
  const oldScale = fit * view.zoom;
  const imgX = (anchorX - viewW / 2 - view.tx) / oldScale + imageW / 2;
  const imgY = (anchorY - viewH / 2 - view.ty) / oldScale + imageH / 2;
  const newScale = fit * zoom;
  return {
    zoom,
    tx: anchorX - viewW / 2 - (imgX - imageW / 2) * newScale,
    ty: anchorY - viewH / 2 - (imgY - imageH / 2) * newScale,
  };
}

export function clampView(view, fit, imageW, imageH, viewW, viewH, margin = 48) {
  const scaledW = imageW * fit * view.zoom;
  const scaledH = imageH * fit * view.zoom;
  const maxTx = Math.max(0, viewW / 2 + scaledW / 2 - margin);
  const maxTy = Math.max(0, viewH / 2 + scaledH / 2 - margin);
  return {
    zoom: view.zoom,
    tx: Math.min(maxTx, Math.max(-maxTx, view.tx)),
    ty: Math.min(maxTy, Math.max(-maxTy, view.ty)),
  };
}

export function createInitialState(saved = {}) {
  return {
    unit: saved && saved.unit === 'in' ? 'in' : 'cm',
    refPresetId: 'a4',
    refEdge: 'long',
    refCustomText: '',
    planePresetId: 'a4',
    planeSwapped: false,
    planeWText: '',
    planeHText: '',
    mode: 'pan',
    pending: [],
    calibration: null,
    perspective: null,
    measurements: [],
    nextId: 1,
    message: null,
  };
}

function msg(tone, text) {
  return { tone, text };
}

function clearCalibration(state, next) {
  if (!state.calibration && !state.pending.length) return next;
  const text = state.calibration
    ? '기준이 바뀌어 축척을 해제했어요. 기준 자를 다시 찍어 주세요.'
    : '기준이 바뀌었어요. 기준 자를 처음부터 다시 찍어 주세요.';
  return { ...next, calibration: null, pending: [], message: msg('info', text) };
}

function clearPerspective(state, next) {
  if (!state.perspective && !state.pending.length) return next;
  const text = state.perspective
    ? '기준면이 바뀌어 원근 보정을 해제했어요. 네 모서리를 다시 찍어 주세요.'
    : '기준면이 바뀌었어요. 네 모서리를 처음부터 다시 찍어 주세요.';
  return { ...next, perspective: null, pending: [], message: msg('info', text) };
}

function applyPoint(state, point) {
  const pending = [...state.pending, [point[0], point[1]]];
  if (state.mode === 'calibrate') {
    if (pending.length < 2) return { ...state, pending, message: null };
    const ref = referenceLength(state);
    if (!ref.ok) return { ...state, pending: [], message: msg('error', ref.error) };
    const cal = computeCalibration(pending[0], pending[1], ref.mm);
    if (!cal.ok) return { ...state, pending: [], message: msg('error', cal.error) };
    return {
      ...state,
      pending: [],
      mode: 'measure',
      calibration: { p1: pending[0], p2: pending[1], knownMm: ref.mm, mmPerPx: cal.mmPerPx, label: ref.label },
      message: msg('ok', `축척을 맞췄어요: ${ref.label} ${formatLength(ref.mm, state.unit)}`),
    };
  }
  if (state.mode === 'perspective') {
    if (pending.length < 4) return { ...state, pending, message: null };
    const plane = planeSize(state);
    if (!plane.ok) return { ...state, pending: [], message: msg('error', plane.error) };
    const homo = computeHomography(pending, plane.widthMm, plane.heightMm);
    if (!homo.ok) return { ...state, pending: [], message: msg('error', homo.error) };
    return {
      ...state,
      pending: [],
      mode: 'measure',
      perspective: {
        quad: pending,
        widthMm: plane.widthMm,
        heightMm: plane.heightMm,
        h: homo.h,
        label: plane.label,
      },
      message: msg('ok', `원근 보정을 적용했어요: ${plane.label} ${plane.widthMm} × ${plane.heightMm} mm 기준`),
    };
  }
  if (state.mode === 'measure') {
    if (pending.length < 2) return { ...state, pending, message: null };
    const result = measurePoints(state, pending[0], pending[1]);
    if (!result.ok) return { ...state, pending: [], message: msg('error', result.error) };
    const id = state.nextId;
    return {
      ...state,
      pending: [],
      measurements: [...state.measurements, { id, p1: pending[0], p2: pending[1] }],
      nextId: id + 1,
      message: msg('ok', `측정 추가: 길이 ${id} · ${formatLength(result.mm, state.unit)}`),
    };
  }
  return state;
}

export function reducer(state, action) {
  if (!action || typeof action.type !== 'string') return state;
  switch (action.type) {
    case 'SET_UNIT': {
      if (!UNIT_IDS.includes(action.unit) || action.unit === state.unit) return state;
      return {
        ...state,
        unit: action.unit,
        refCustomText: convertText(state.refCustomText, state.unit, action.unit),
        planeWText: convertText(state.planeWText, state.unit, action.unit),
        planeHText: convertText(state.planeHText, state.unit, action.unit),
        message: null,
      };
    }
    case 'SET_REF_PRESET': {
      if (!REFERENCE_PRESETS.some((p) => p.id === action.id) || action.id === state.refPresetId) return state;
      return clearCalibration(state, { ...state, refPresetId: action.id, refEdge: 'long' });
    }
    case 'SET_REF_EDGE': {
      if (action.edge !== 'long' && action.edge !== 'short') return state;
      if (action.edge === state.refEdge) return state;
      return clearCalibration(state, { ...state, refEdge: action.edge });
    }
    case 'SET_REF_CUSTOM': {
      const text = String(action.text ?? '');
      if (text === state.refCustomText) return state;
      return clearCalibration(state, { ...state, refCustomText: text });
    }
    case 'SET_PLANE_PRESET': {
      if (!PLANE_PRESETS.some((p) => p.id === action.id) || action.id === state.planePresetId) return state;
      return clearPerspective(state, { ...state, planePresetId: action.id, planeSwapped: false });
    }
    case 'SET_PLANE_FIELD': {
      const key = action.field === 'h' ? 'planeHText' : action.field === 'w' ? 'planeWText' : null;
      if (!key) return state;
      const text = String(action.text ?? '');
      if (text === state[key]) return state;
      return clearPerspective(state, { ...state, [key]: text });
    }
    case 'SWAP_PLANE': {
      const preset = getPlanePreset(state.planePresetId);
      if (preset.id === 'custom') {
        return clearPerspective(state, { ...state, planeWText: state.planeHText, planeHText: state.planeWText });
      }
      return clearPerspective(state, { ...state, planeSwapped: !state.planeSwapped });
    }
    case 'SET_MODE': {
      if (!MODES.includes(action.mode)) return state;
      let note = null;
      if (action.mode === 'measure' && !state.perspective && !state.calibration) {
        note = msg('info', '먼저 기준 자로 축척을 맞추거나 원근 보정(4점)을 해 주세요.');
      }
      return { ...state, mode: action.mode, pending: [], message: note };
    }
    case 'POINT': {
      if (state.mode === 'pan' || !validPoint(action.point)) return state;
      return applyPoint(state, action.point);
    }
    case 'CLEAR_PENDING': {
      if (!state.pending.length) return state;
      return { ...state, pending: [], message: null };
    }
    case 'REMOVE_MEASUREMENT': {
      if (!state.measurements.some((m) => m.id === action.id)) return state;
      return {
        ...state,
        measurements: state.measurements.filter((m) => m.id !== action.id),
        message: msg('ok', `길이 ${action.id}을 삭제했어요.`),
      };
    }
    case 'CLEAR_PERSPECTIVE': {
      if (!state.perspective) return { ...state, message: msg('info', '켜진 원근 보정이 없어요.') };
      return {
        ...state,
        perspective: null,
        pending: [],
        message: msg('ok', '원근 보정을 해제했어요. 직선 기준 축척이 있으면 그 기준으로 계산해요.'),
      };
    }
    case 'RESET_ANNOTATIONS': {
      const had = Boolean(state.calibration || state.perspective || state.measurements.length || state.pending.length);
      return {
        ...state,
        calibration: null,
        perspective: null,
        measurements: [],
        nextId: 1,
        pending: [],
        mode: 'pan',
        message: had ? msg('ok', '주석을 모두 지웠어요. 사진은 그대로 남아 있어요.') : msg('info', '지울 주석이 없어요.'),
      };
    }
    case 'NOTICE': {
      const tone = action.tone === 'error' || action.tone === 'ok' ? action.tone : 'info';
      return { ...state, message: msg(tone, String(action.text ?? '')) };
    }
    case 'NEW_PHOTO': {
      return {
        ...state,
        calibration: null,
        perspective: null,
        measurements: [],
        nextId: 1,
        pending: [],
        mode: 'pan',
        message: msg('ok', '사진을 불러왔어요. 2단계에서 기준을 맞춰 보세요.'),
      };
    }
    default:
      return state;
  }
}
