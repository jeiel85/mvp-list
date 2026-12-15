// Pure geometry, validation, folding and A4 tiling logic for 상자 전개도 공방.
// All lengths are millimetres. Net coordinates: x right, y down, z out of page.

export const STYLES = {
  mailer: { id: 'mailer', name: '택탑 우편 상자', short: '우편 상자' },
  lidded: { id: 'lidded', name: '뚜껑 있는 선물 상자', short: '선물 상자' },
};

export const LIMITS = {
  length: { min: 30, max: 300, label: '가로' },
  width: { min: 20, max: 250, label: '세로' },
  height: { min: 15, max: 180, label: '높이' },
  thickness: { min: 0.2, max: 6, label: '두께' },
};

export const PRINT = {
  pageW: 210,
  pageH: 297,
  marginX: 12,
  marginTop: 18,
  marginBottom: 22,
  usableW: 186,
  usableH: 257,
};

export const DEFAULTS = {
  style: 'mailer',
  length: 100,
  width: 80,
  height: 35,
  thickness: 2,
  name: '기본 상자',
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function round(v, digits = 3) {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

export function parseNumber(raw) {
  if (typeof raw === 'number') return raw;
  if (typeof raw !== 'string') return NaN;
  const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (cleaned === '') return NaN;
  return Number(cleaned);
}

export function validateDimensions(raw) {
  const values = {};
  const errors = {};
  for (const key of ['length', 'width', 'height', 'thickness']) {
    const lim = LIMITS[key];
    const n = parseNumber(raw ? raw[key] : undefined);
    if (Number.isNaN(n)) {
      errors[key] = `${lim.label}를 숫자로 입력해 주세요.`;
    } else if (!Number.isFinite(n)) {
      errors[key] = `${lim.label}는 유한한 숫자여야 합니다.`;
    } else if (n < lim.min || n > lim.max) {
      errors[key] = `${lim.label}는 ${lim.min}~${lim.max}mm 사이여야 합니다.`;
    } else {
      values[key] = n;
    }
  }
  const ok = Object.keys(errors).length === 0;
  return { ok, errors, values: ok ? values : null };
}

function rect(x, y, w, h) {
  return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
}

function polygonBounds(points) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

function face(id, component, kind, label, points, hinge, parent) {
  return {
    id,
    component,
    kind,
    label,
    points,
    hinge: hinge ? { a: hinge.a, b: hinge.b, angle: hinge.angle } : null,
    parent: parent || null,
  };
}

function edgeKey(p, q) {
  const a = `${round(p[0], 4)},${round(p[1], 4)}`;
  const b = `${round(q[0], 4)},${round(q[1], 4)}`;
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function classifyEdges(faces) {
  const map = new Map();
  for (const f of faces) {
    const pts = f.points;
    for (let i = 0; i < pts.length; i += 1) {
      const p = pts[i];
      const q = pts[(i + 1) % pts.length];
      if (Math.abs(p[0] - q[0]) < 1e-6 && Math.abs(p[1] - q[1]) < 1e-6) continue;
      const key = edgeKey(p, q);
      const hit = map.get(key);
      if (hit) hit.count += 1;
      else map.set(key, { p, q, count: 1 });
    }
  }
  const cuts = [];
  const folds = [];
  for (const e of map.values()) {
    if (e.count >= 2) folds.push([e.p, e.q]);
    else cuts.push([e.p, e.q]);
  }
  return { cuts, folds };
}

function finalizeNet(style, rawFaces, meta) {
  const all = rawFaces.flatMap((f) => f.points);
  const b = polygonBounds(all);
  const dx = -b.minX;
  const dy = -b.minY;
  const shift = (p) => [round(p[0] + dx, 4), round(p[1] + dy, 4)];
  const faces = rawFaces.map((f) => ({
    ...f,
    points: f.points.map(shift),
    hinge: f.hinge ? { ...f.hinge, a: shift(f.hinge.a), b: shift(f.hinge.b) } : null,
  }));
  const { cuts, folds } = classifyEdges(faces);
  const comps = {};
  for (const f of faces) {
    const fb = polygonBounds(f.points);
    if (!comps[f.component]) comps[f.component] = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    const c = comps[f.component];
    c.minX = Math.min(c.minX, fb.minX);
    c.minY = Math.min(c.minY, fb.minY);
    c.maxX = Math.max(c.maxX, fb.maxX);
    c.maxY = Math.max(c.maxY, fb.maxY);
  }
  const centers = {};
  for (const [id, c] of Object.entries(comps)) {
    centers[id] = [(c.minX + c.maxX) / 2, (c.minY + c.maxY) / 2];
  }
  return {
    style,
    styleName: STYLES[style].name,
    bounds: { minX: 0, minY: 0, width: b.maxX - b.minX, height: b.maxY - b.minY },
    faces,
    cuts,
    folds,
    components: Object.keys(comps),
    componentBounds: comps,
    componentCenters: centers,
    ...meta,
  };
}

function glueWidth(t) {
  return round(clamp(10 + t * 0.8, 10, 18), 2);
}

export function buildMailerNet(dims) {
  const { length: L, width: W, height: H, thickness: t } = dims;
  const g = glueWidth(t);
  const tuck = round(clamp(14 + t * 0.5, 14, 20), 2);
  const dust = round(clamp(W * 0.55, 12, 80), 2);
  const D = W + 2 * t;
  const wallY = D + tuck;
  const backX = L + 2 * W;
  const bottomY = wallY + H;
  const f = [];

  f.push(face('front', 'body', 'wall', '앞면', rect(W, wallY, L, H), null, null));
  f.push(face('left', 'body', 'wall', '왼쪽', rect(0, wallY, W, H),
    { a: [W, wallY], b: [W, wallY + H], angle: 90 }, 'front'));
  f.push(face('right', 'body', 'wall', '오른쪽', rect(W + L, wallY, W, H),
    { a: [W + L, wallY], b: [W + L, wallY + H], angle: -90 }, 'front'));
  f.push(face('back', 'body', 'wall', '뒷면', rect(backX, wallY, L, H),
    { a: [backX, wallY], b: [backX, wallY + H], angle: -90 }, 'right'));

  f.push(face('glue', 'body', 'tab', '접착 탭',
    [[0, wallY], [-g, wallY + 5], [-g, wallY + H - 5], [0, wallY + H]],
    { a: [0, wallY], b: [0, wallY + H], angle: 90 }, 'left'));

  f.push(face('dust-lt', 'body', 'dust', '', rect(0, wallY - dust, W, dust),
    { a: [0, wallY], b: [W, wallY], angle: -90 }, 'left'));
  f.push(face('dust-lb', 'body', 'dust', '', rect(0, bottomY, W, dust),
    { a: [0, bottomY], b: [W, bottomY], angle: 90 }, 'left'));
  f.push(face('dust-rt', 'body', 'dust', '', rect(W + L, wallY - dust, W, dust),
    { a: [W + L, wallY], b: [W + L + W, wallY], angle: -90 }, 'right'));
  f.push(face('dust-rb', 'body', 'dust', '', rect(W + L, bottomY, W, dust),
    { a: [W + L, bottomY], b: [W + L + W, bottomY], angle: 90 }, 'right'));

  const lidTop = [[backX, wallY - D], [backX + L, wallY - D], [backX + L, wallY], [backX, wallY]];
  f.push(face('lid-top', 'body', 'lid', '뚜껑', lidTop,
    { a: [backX, wallY], b: [backX + L, wallY], angle: -90 }, 'back'));
  f.push(face('tuck-top', 'body', 'tuck', '잠금 탭',
    [[backX, wallY - D], [backX + L, wallY - D], [backX + L - 5, wallY - D - tuck],
      [backX + 5, wallY - D - tuck]],
    { a: [backX, wallY - D], b: [backX + L, wallY - D], angle: -90 }, 'lid-top'));

  f.push(face('lid-bottom', 'body', 'lid', '바닥',
    rect(W, bottomY, L, D),
    { a: [W, bottomY], b: [W + L, bottomY], angle: 90 }, 'front'));
  f.push(face('tuck-bottom', 'body', 'tuck', '잠금 탭',
    [[W, bottomY + D], [W + L, bottomY + D], [W + L - 5, bottomY + D + tuck],
      [W + 5, bottomY + D + tuck]],
    { a: [W, bottomY + D], b: [W + L, bottomY + D], angle: 90 }, 'lid-bottom'));

  return finalizeNet('mailer', f, {
    dims: { ...dims },
    keyDims: { glueWidth: g, tuckDepth: tuck, dustDepth: dust, flapDepth: D },
    outer: {
      length: round(L + 2 * t, 2),
      width: round(W + 2 * t, 2),
      height: round(H + 2 * t, 2),
    },
    summary: `완성 외경 약 ${round(L + 2 * t, 1)} × ${round(W + 2 * t, 1)} × ${round(H + 2 * t, 1)}mm`,
  });
}

function trayFaces(prefix, component, x0, y0, L, W, H, g, direction, startIndex) {
  const sign = direction === 'up' ? 1 : -1;
  const f = [];
  const add = (id, kind, label, points, hinge, parent) => {
    const h = hinge ? { ...hinge, angle: hinge.angle * sign } : null;
    f.push(face(`${prefix}-${id}`, component, kind, label, points, h, parent ? `${prefix}-${parent}` : null));
  };
  add('bottom', 'bottom', component === 'base' ? '바닥' : '뚜껑', rect(x0, y0, L, W), null, null);
  add('top', 'wall', '뒤', rect(x0, y0 - H, L, H),
    { a: [x0, y0], b: [x0 + L, y0], angle: -90 }, 'bottom');
  add('bottomwall', 'wall', '앞', rect(x0, y0 + W, L, H),
    { a: [x0, y0 + W], b: [x0 + L, y0 + W], angle: 90 }, 'bottom');
  add('left', 'wall', '옆', rect(x0 - H, y0, H, W),
    { a: [x0, y0], b: [x0, y0 + W], angle: 90 }, 'bottom');
  add('right', 'wall', '옆', rect(x0 + L, y0, H, W),
    { a: [x0 + L, y0], b: [x0 + L, y0 + W], angle: -90 }, 'bottom');
  add('tab-lt', 'tab', '', rect(x0 - H, y0 - g, H, g),
    { a: [x0 - H, y0], b: [x0, y0], angle: -90 }, 'left');
  add('tab-lb', 'tab', '', rect(x0 - H, y0 + W, H, g),
    { a: [x0 - H, y0 + W], b: [x0, y0 + W], angle: 90 }, 'left');
  add('tab-rt', 'tab', '', rect(x0 + L, y0 - g, H, g),
    { a: [x0 + L, y0], b: [x0 + L + H, y0], angle: -90 }, 'right');
  add('tab-rb', 'tab', '', rect(x0 + L, y0 + W, H, g),
    { a: [x0 + L, y0 + W], b: [x0 + L + H, y0 + W], angle: 90 }, 'right');
  return f;
}

export function buildLiddedNet(dims) {
  const { length: L, width: W, height: H, thickness: t } = dims;
  const clearance = 0.5;
  const gBase = glueWidth(t);
  const gLid = round(clamp(8 + t * 0.6, 8, 14), 2);
  const lidH = round(Math.min(H, 45, Math.max(12, H * 0.45)), 2);
  const L2 = round(L + 2 * t + 2 * clearance, 3);
  const W2 = round(W + 2 * t + 2 * clearance, 3);
  const gap = 18;
  const baseW = L + 2 * H;
  const baseH = W + 2 * H;
  const lidW = L2 + 2 * lidH;
  const lidHtotal = W2 + 2 * lidH;
  const baseX0 = H;
  const baseY0 = H;
  const lidX0 = baseW + gap + lidH;
  const lidY0 = lidH;

  const base = trayFaces('base', 'base', baseX0, baseY0, L, W, H, gBase, 'up');
  const lid = trayFaces('lid', 'lid', lidX0, lidY0, L2, W2, lidH, gLid, 'down');

  return finalizeNet('lidded', [...base, ...lid], {
    dims: { ...dims },
    keyDims: {
      glueWidth: gBase,
      lidGlueWidth: gLid,
      lidHeight: lidH,
      clearance,
      lidInner: { length: L2, width: W2 },
    },
    outer: {
      length: round(L + 2 * t, 2),
      width: round(W + 2 * t, 2),
      height: round(H + 2 * t, 2),
      lidLength: round(L2 + 2 * t, 2),
      lidWidth: round(W2 + 2 * t, 2),
      lidHeight: lidH,
    },
    summary: `본체 약 ${round(L + 2 * t, 1)} × ${round(W + 2 * t, 1)} × ${round(H + 2 * t, 1)}mm · 뚜껑 약 ${round(L2 + 2 * t, 1)} × ${round(W2 + 2 * t, 1)} × ${lidH}mm`,
  });
}

export function buildNet(style, rawDims) {
  const check = validateDimensions(rawDims);
  if (!check.ok) {
    const err = new Error(Object.values(check.errors).join(' '));
    err.errors = check.errors;
    throw err;
  }
  return style === 'lidded' ? buildLiddedNet(check.values) : buildMailerNet(check.values);
}

// ---------- 3D folding ----------

function matIdentity() {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

function matMul(a, b) {
  const out = new Array(16).fill(0);
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      let s = 0;
      for (let k = 0; k < 4; k += 1) s += a[r * 4 + k] * b[k * 4 + c];
      out[r * 4 + c] = s;
    }
  }
  return out;
}

function matTranslate(x, y, z) {
  return [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];
}

function matRotX(rad) {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1];
}

function matRotY(rad) {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1];
}

function hingeMatrix(hinge, angleDeg) {
  const [ax, ay] = hinge.a;
  const [bx, by] = hinge.b;
  let ux = bx - ax;
  let uy = by - ay;
  const len = Math.hypot(ux, uy) || 1;
  ux /= len;
  uy /= len;
  const rad = (angleDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const v = 1 - c;
  const r = [
    c + ux * ux * v, ux * uy * v, uy * s, 0,
    uy * ux * v, c + uy * uy * v, -ux * s, 0,
    -uy * s, ux * s, c, 0,
    0, 0, 0, 1,
  ];
  return matMul(matMul(matTranslate(ax, ay, 0), r), matTranslate(-ax, -ay, 0));
}

function matApply(m, p) {
  const [x, y, z] = p;
  return [
    m[0] * x + m[1] * y + m[2] * z + m[3],
    m[4] * x + m[5] * y + m[6] * z + m[7],
    m[8] * x + m[9] * y + m[10] * z + m[11],
  ];
}

function easeInOut(p) {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  return p < 0.5 ? 4 * p * p * p : 1 - ((-2 * p + 2) ** 3) / 2;
}

export function foldNet(net, rawProgress) {
  const progress = clamp(Number(rawProgress) || 0, 0, 1);
  const e = easeInOut(progress);
  const byId = new Map(net.faces.map((f) => [f.id, f]));
  const mats = new Map();
  const calc = (f) => {
    if (mats.has(f.id)) return mats.get(f.id);
    let m;
    if (!f.parent || !f.hinge) {
      m = matIdentity();
    } else {
      const parent = byId.get(f.parent);
      m = matMul(calc(parent), hingeMatrix(f.hinge, f.hinge.angle * e));
    }
    mats.set(f.id, m);
    return m;
  };

  let compOffsets = {};
  if (net.style === 'mailer') {
    const stand = matRotX((Math.PI / 2) * e);
    compOffsets = { body: stand };
  } else {
    const [bx, by] = net.componentCenters.base;
    const [lx, ly] = net.componentCenters.lid;
    const lift = net.dims.height + 1.5;
    const ox = -bx + (bx - lx) * e;
    const oy = -by + (by - ly) * e;
    const oz = lift * e;
    compOffsets = {
      base: matTranslate(-bx, -by, 0),
      lid: matTranslate(ox, oy, oz),
    };
  }

  const faces = net.faces.map((f) => {
    const m = calc(f);
    const offset = compOffsets[f.component] || matIdentity();
    const total = matMul(offset, m);
    const points3d = f.points.map(([x, y]) => matApply(total, [x, y, 0]));
    const n = points3d.length;
    const center = points3d.reduce((acc, p) => [acc[0] + p[0] / n, acc[1] + p[1] / n, acc[2] + p[2] / n], [0, 0, 0]);
    return { ...f, points3d, center3d: center };
  });
  return { progress, eased: e, faces };
}

function normalOf(points) {
  for (let i = 1; i < points.length - 1; i += 1) {
    const a = points[0];
    const b = points[i];
    const c = points[i + 1];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(n[0], n[1], n[2]);
    if (len > 1e-9) return n.map((x) => x / len);
  }
  return [0, 0, 1];
}

export function projectFolded(folded, view = {}) {
  const yaw = ((view.yaw ?? -35) * Math.PI) / 180;
  const elev = ((view.elev ?? 30) * Math.PI) / 180;
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const ce = Math.cos(elev);
  const se = Math.sin(elev);
  const light = [-0.35, -0.45, 0.82];
  const llen = Math.hypot(...light);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const projected = folded.faces.map((f) => {
    const pts = f.points3d.map(([x, y, z]) => {
      const u = x * cy - y * sy;
      const v = x * sy + y * cy;
      return [u, -(v * se + z * ce)];
    });
    const depth = f.points3d.reduce((s, [x, y, z]) => {
      const v = x * sy + y * cy;
      return s + (v * ce - z * se);
    }, 0) / f.points3d.length;
    const n = normalOf(f.points3d);
    const diff = Math.abs(n[0] * light[0] + n[1] * light[1] + n[2] * light[2]) / llen;
    const shade = Math.round(clamp(0.66 + 0.34 * diff, 0.55, 1) * 100) / 100;
    for (const [px, py] of pts) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    return { ...f, points2d: pts, depth, shade };
  });
  projected.sort((a, b) => b.depth - a.depth);
  return {
    faces: projected,
    bounds: { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY },
  };
}

// ---------- A4 tiling ----------

export function computeTiles(net) {
  const { width, height } = net.bounds;
  const P = PRINT;
  const cols = Math.max(1, Math.ceil((width - 1e-6) / P.usableW));
  const rows = Math.max(1, Math.ceil((height - 1e-6) / P.usableH));
  const total = cols * rows;
  const centerX = cols === 1 ? (P.usableW - width) / 2 : 0;
  const centerY = rows === 1 ? (P.usableH - height) / 2 : 0;
  const pages = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const index = r * cols + c;
      pages.push({
        index,
        pageNumber: index + 1,
        total,
        row: r,
        col: c,
        cols,
        rows,
        label: `${r + 1}행 ${c + 1}열`,
        offsetX: P.marginX - c * P.usableW + centerX - net.bounds.minX,
        offsetY: P.marginTop - r * P.usableH + centerY - net.bounds.minY,
      });
    }
  }
  return {
    ...P,
    cols,
    rows,
    total,
    pages,
    netWidth: width,
    netHeight: height,
    needsTiling: total > 1,
  };
}

// ---------- preset helpers ----------

export const MAX_PRESETS = 24;

export function validatePresetName(raw) {
  const name = typeof raw === 'string' ? raw.trim() : '';
  if (!name) return '프리셋 이름을 입력해 주세요.';
  if (name.length > 30) return '이름은 30자 이내로 지어 주세요.';
  return '';
}

export function normalizePreset(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 30) : '';
  if (!name) return null;
  const style = raw.style === 'lidded' ? 'lidded' : raw.style === 'mailer' ? 'mailer' : null;
  if (!style) return null;
  const check = validateDimensions(raw);
  if (!check.ok) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `p-${Math.random().toString(36).slice(2, 10)}`,
    name,
    style,
    ...check.values,
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
  };
}

export function upsertPreset(list, preset, max = MAX_PRESETS) {
  const incoming = normalizePreset(preset);
  if (!incoming) return { list: Array.isArray(list) ? list.filter(Boolean) : [], updated: false, overflow: false };
  const clean = (Array.isArray(list) ? list : []).map(normalizePreset).filter(Boolean);
  const idx = clean.findIndex((p) => p.name === incoming.name);
  if (idx >= 0) {
    const next = clean.slice();
    next[idx] = { ...incoming, id: clean[idx].id, createdAt: Date.now() };
    return { list: next, updated: true, overflow: false };
  }
  if (clean.length >= max) return { list: clean, updated: false, overflow: true };
  return { list: [...clean, incoming], updated: false, overflow: false };
}

export function removePreset(list, id) {
  return (Array.isArray(list) ? list : []).filter((p) => p && p.id !== id);
}
