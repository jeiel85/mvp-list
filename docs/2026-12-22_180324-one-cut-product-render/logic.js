export const OBJECT_TYPES = ['box', 'cylinder', 'sphere', 'plane'];
export const MATERIALS = ['matte', 'glossy', 'metal'];
export const GUIDES = ['none', 'thirds', 'center'];

export const TYPE_LABELS = { box: '상자', cylinder: '원기둥', sphere: '구', plane: '바닥' };
export const MATERIAL_LABELS = { matte: '무광', glossy: '유광', metal: '금속' };
export const GUIDE_LABELS = { none: '없음', thirds: '삼분할', center: '중앙 십자' };

export const STORAGE_KEYS = { scene: 'onecut.scene.v1', presets: 'onecut.presets.v1' };

export const LIMITS = {
  size: [0.15, 8],
  planeSize: [1, 30],
  posXZ: [-6, 6],
  posY: [0, 6],
  planePosY: [0, 4],
  rotY: [-180, 180],
  distance: [2.5, 14],
  camHeight: [0.3, 8],
  azimuth: [-180, 180],
  focal: [24, 85],
  targetY: [0, 3],
  keyAngle: [-180, 180],
  softness: [0, 1],
  rim: [0, 1],
  exposure: [0.5, 1.8],
};

export const EXPORT_SIZES = {
  '1x': { width: 720, height: 900, label: '1배 · 720×900' },
  '2x': { width: 1440, height: 1800, label: '2배 · 1440×1800' },
};

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function clampNum(value, range, fallback) {
  if (!isFiniteNumber(value)) return fallback;
  return clamp(value, range[0], range[1]);
}

export function hexToRgb(hex) {
  if (typeof hex !== 'string') return null;
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const n = parseInt(match[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex(r, g, b) {
  const to = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return '#' + to(r) + to(g) + to(b);
}

export function normalizeHex(hex, fallback = '#cccccc') {
  const rgb = hexToRgb(hex);
  return rgb ? rgbToHex(rgb.r, rgb.g, rgb.b) : fallback;
}

export function srgbToLinear(v) {
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function linearToSrgb(v) {
  const c = clamp(v, 0, 1);
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

export function hexToLinear(hex) {
  const rgb = hexToRgb(hex) || { r: 204, g: 204, b: 204 };
  return [srgbToLinear(rgb.r / 255), srgbToLinear(rgb.g / 255), srgbToLinear(rgb.b / 255)];
}

export function mixRgb(a, b, t) {
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  };
}

const DEFAULTS = {
  box: { size: { x: 1.3, y: 1.2, z: 0.9 }, color: '#d9603f', material: 'matte', rotY: 18 },
  cylinder: { size: { x: 0.85, y: 1.4, z: 0.85 }, color: '#3f6f95', material: 'glossy', rotY: 0 },
  sphere: { size: { x: 0.8, y: 0.8, z: 0.8 }, color: '#f0b23f', material: 'glossy', rotY: 0 },
  plane: { size: { x: 18, y: 0.02, z: 18 }, color: '#ece7df', material: 'matte', rotY: 0 },
};

export function sizeRange(type) {
  return type === 'plane' ? LIMITS.planeSize : LIMITS.size;
}

export function halfHeightFor(type, size) {
  if (type === 'plane') return 0;
  if (type === 'sphere') return size.x / 2;
  return size.y / 2;
}

export function createObject(type, id, overrides = {}) {
  if (!OBJECT_TYPES.includes(type)) throw new Error('알 수 없는 도형: ' + type);
  const def = DEFAULTS[type];
  const size = { x: overrides.size?.x ?? def.size.x, y: overrides.size?.y ?? def.size.y, z: overrides.size?.z ?? def.size.z };
  if (type === 'sphere') { size.y = size.x; size.z = size.x; }
  if (type === 'cylinder') size.z = size.x;
  const half = halfHeightFor(type, size);
  return {
    id: String(id),
    type,
    name: overrides.name || TYPE_LABELS[type],
    size,
    pos: {
      x: overrides.pos?.x ?? 0,
      y: overrides.pos?.y ?? half,
      z: overrides.pos?.z ?? 0,
    },
    rotY: overrides.rotY ?? def.rotY,
    color: normalizeHex(overrides.color, def.color),
    material: MATERIALS.includes(overrides.material) ? overrides.material : def.material,
  };
}

export function uniqueId(base, used) {
  let id = String(base || 'obj');
  let n = 2;
  while (used.has(id)) id = `${base}-${n++}`;
  used.add(id);
  return id;
}

export function sanitizeObject(raw, index, used) {
  if (!raw || typeof raw !== 'object' || !OBJECT_TYPES.includes(raw.type)) return null;
  const type = raw.type;
  const def = DEFAULTS[type];
  const lim = sizeRange(type);
  const rawSize = raw.size && typeof raw.size === 'object' ? raw.size : {};
  const numOr = (v, fallback) => (isFiniteNumber(v) ? v : fallback);
  const size = {
    x: clamp(numOr(rawSize.x, def.size.x), lim[0], lim[1]),
    y: clamp(numOr(rawSize.y, def.size.y), type === 'plane' ? 0.02 : lim[0], type === 'plane' ? 0.02 : lim[1]),
    z: clamp(numOr(rawSize.z, def.size.z), lim[0], lim[1]),
  };
  if (type === 'sphere') { size.y = size.x; size.z = size.x; }
  if (type === 'cylinder') size.z = size.x;
  const rawPos = raw.pos && typeof raw.pos === 'object' ? raw.pos : {};
  const pos = {
    x: clamp(numOr(rawPos.x, 0), LIMITS.posXZ[0], LIMITS.posXZ[1]),
    y: clamp(numOr(rawPos.y, 0), 0, type === 'plane' ? LIMITS.planePosY[1] : LIMITS.posY[1]),
    z: clamp(numOr(rawPos.z, 0), LIMITS.posXZ[0], LIMITS.posXZ[1]),
  };
  const id = uniqueId(typeof raw.id === 'string' && raw.id ? raw.id : `obj-${index + 1}`, used);
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 24) : TYPE_LABELS[type];
  return {
    id,
    type,
    name,
    size,
    pos,
    rotY: clamp(numOr(raw.rotY, def.rotY), LIMITS.rotY[0], LIMITS.rotY[1]),
    color: normalizeHex(raw.color, def.color),
    material: MATERIALS.includes(raw.material) ? raw.material : def.material,
  };
}

export function sanitizeScene(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.objects)) return null;
  const used = new Set();
  const objects = [];
  for (let i = 0; i < raw.objects.length && objects.length < 24; i++) {
    const obj = sanitizeObject(raw.objects[i], i, used);
    if (obj) objects.push(obj);
  }
  const L = raw.lighting && typeof raw.lighting === 'object' ? raw.lighting : {};
  const C = raw.camera && typeof raw.camera === 'object' ? raw.camera : {};
  const lighting = {
    keyAngle: clampNum(L.keyAngle, LIMITS.keyAngle, -40),
    softness: clampNum(L.softness, LIMITS.softness, 0.45),
    rim: clampNum(L.rim, LIMITS.rim, 0.55),
    exposure: clampNum(L.exposure, LIMITS.exposure, 1),
    bgColor: normalizeHex(L.bgColor, '#f2efe9'),
  };
  const camera = {
    distance: clampNum(C.distance, LIMITS.distance, 6.4),
    height: clampNum(C.height, LIMITS.camHeight, 2.5),
    azimuth: clampNum(C.azimuth, LIMITS.azimuth, 22),
    focal: clampNum(C.focal, LIMITS.focal, 50),
    targetY: clampNum(C.targetY, LIMITS.targetY, 0.68),
    guide: GUIDES.includes(C.guide) ? C.guide : 'none',
  };
  return { version: 1, objects, lighting, camera };
}

export function cloneScene(scene) {
  return sanitizeScene(JSON.parse(JSON.stringify(scene)));
}

export function addObject(scene, type, id) {
  const base = TYPE_LABELS[type];
  const names = new Set(scene.objects.map((o) => o.name));
  let n = 1;
  while (names.has(`${base} ${n}`)) n++;
  const solids = scene.objects.filter((o) => o.type !== 'plane').length;
  const offset = type === 'plane' ? 0 : ((solids % 3) - 1) * 0.85;
  const obj = createObject(type, id, { name: `${base} ${n}`, pos: { x: offset, z: 0 } });
  return { ...scene, objects: [...scene.objects, obj] };
}

export function updateObject(scene, id, patch = {}) {
  const index = scene.objects.findIndex((o) => o.id === id);
  if (index < 0) return scene;
  const prev = scene.objects[index];
  const merged = {
    ...prev,
    id: prev.id,
    pos: { ...prev.pos, ...(patch.pos || {}) },
    size: { ...prev.size, ...(patch.size || {}) },
  };
  if (patch.color !== undefined) merged.color = patch.color;
  if (patch.material !== undefined) merged.material = patch.material;
  if (patch.name !== undefined) merged.name = patch.name;
  if (patch.rotY !== undefined) merged.rotY = patch.rotY;
  const seatedBefore = Math.abs(prev.pos.y - halfHeightFor(prev.type, prev.size)) < 0.02;
  const clean = sanitizeObject(merged, index, new Set());
  if (!clean) return scene;
  if (patch.size && !patch.pos && seatedBefore) {
    const maxY = prev.type === 'plane' ? LIMITS.planePosY[1] : LIMITS.posY[1];
    clean.pos.y = clamp(halfHeightFor(clean.type, clean.size), 0, maxY);
  }
  const objects = scene.objects.slice();
  objects[index] = clean;
  return { ...scene, objects };
}

export function removeObject(scene, id) {
  return { ...scene, objects: scene.objects.filter((o) => o.id !== id) };
}

export function duplicateObject(scene, id, newId) {
  const index = scene.objects.findIndex((o) => o.id === id);
  if (index < 0) return scene;
  const src = scene.objects[index];
  const copy = JSON.parse(JSON.stringify(src));
  copy.id = String(newId);
  copy.name = `${src.name} 사본`.slice(0, 24);
  copy.pos.x = clamp(src.pos.x + 0.5, LIMITS.posXZ[0], LIMITS.posXZ[1]);
  const objects = scene.objects.slice();
  objects.splice(index + 1, 0, copy);
  return { ...scene, objects };
}

export function snapObjectToGround(scene, id) {
  const obj = scene.objects.find((o) => o.id === id);
  if (!obj) return scene;
  return updateObject(scene, id, { pos: { y: halfHeightFor(obj.type, obj.size) } });
}

export function updateLighting(scene, patch) {
  return sanitizeScene({ ...scene, lighting: { ...scene.lighting, ...patch } }) || scene;
}

export function updateCamera(scene, patch) {
  const camera = { ...scene.camera, ...patch };
  if (patch && patch.guide !== undefined && !GUIDES.includes(patch.guide)) camera.guide = scene.camera.guide;
  return sanitizeScene({ ...scene, camera }) || scene;
}

export function defaultScene() {
  return sanitizeScene({
    objects: [
      { type: 'plane', id: 'ground', name: '바닥', pos: { x: 0, y: 0, z: 0 }, size: { x: 24, z: 24 }, color: '#ece7df', material: 'matte' },
      { type: 'box', id: 'box-1', name: '상자 1', pos: { x: -0.65, y: 0.7, z: 0 }, size: { x: 1.5, y: 1.4, z: 1.0 }, rotY: 22, color: '#dd5a3c', material: 'matte' },
      { type: 'cylinder', id: 'cyl-1', name: '원기둥 1', pos: { x: 0.8, y: 0.675, z: 0.1 }, size: { x: 0.8, y: 1.35, z: 0.8 }, color: '#3f6f95', material: 'glossy' },
      { type: 'sphere', id: 'sph-1', name: '구 1', pos: { x: 0.3, y: 0.29, z: 0.88 }, size: { x: 0.58, y: 0.58, z: 0.58 }, color: '#f0b23f', material: 'glossy' },
    ],
    lighting: { keyAngle: -40, softness: 0.45, rim: 0.55, exposure: 1.0, bgColor: '#f2efe9' },
    camera: { distance: 5.8, height: 2.2, azimuth: 24, focal: 55, targetY: 0.6, guide: 'thirds' },
  });
}

const TEMPLATE_DEFS = [
  {
    id: 'minimal', name: '미니멀 화이트', note: '흰 배경에 붉은 상자 하나',
    lighting: { keyAngle: -42, softness: 0.5, rim: 0.45, exposure: 1.02, bgColor: '#f4f1eb' },
    camera: { distance: 5.6, height: 2.1, azimuth: 24, focal: 55, targetY: 0.68, guide: 'thirds' },
    objects: [
      { type: 'plane', id: 'min-ground', name: '바닥', pos: { x: 0, y: 0, z: 0 }, size: { x: 24, z: 24 }, color: '#eeeae3', material: 'matte' },
      { type: 'box', id: 'min-box', name: '상자', pos: { x: -0.3, y: 0.75, z: 0 }, size: { x: 1.5, y: 1.5, z: 1.0 }, rotY: 24, color: '#e2563b', material: 'matte' },
      { type: 'sphere', id: 'min-sphere', name: '구', pos: { x: 0.95, y: 0.3, z: 0.55 }, size: { x: 0.6 }, color: '#f2b544', material: 'glossy' },
    ],
  },
  {
    id: 'cosmetic', name: '코스메틱 세트', note: '따뜻한 베이지 톤의 용기와 단지',
    lighting: { keyAngle: -30, softness: 0.6, rim: 0.55, exposure: 1.02, bgColor: '#f1e6da' },
    camera: { distance: 5.4, height: 2.05, azimuth: 18, focal: 60, targetY: 0.95, guide: 'thirds' },
    objects: [
      { type: 'plane', id: 'cos-ground', name: '바닥', pos: { x: 0, y: 0, z: 0 }, size: { x: 24, z: 24 }, color: '#e7dccf', material: 'matte' },
      { type: 'cylinder', id: 'cos-bottle', name: '용기', pos: { x: -0.6, y: 1.05, z: 0 }, size: { x: 0.75, y: 2.1 }, rotY: 0, color: '#c2445f', material: 'glossy' },
      { type: 'cylinder', id: 'cos-jar', name: '크림 단지', pos: { x: 0.55, y: 0.42, z: 0.2 }, size: { x: 0.8, y: 0.84 }, color: '#f7f1e6', material: 'glossy' },
      { type: 'sphere', id: 'cos-drop', name: '구', pos: { x: 1.3, y: 0.26, z: 0.8 }, size: { x: 0.52 }, color: '#e7b6a0', material: 'glossy' },
    ],
  },
  {
    id: 'tech', name: '테크 다크', note: '어두운 스튜디오의 금속 기기',
    lighting: { keyAngle: -35, softness: 0.35, rim: 0.85, exposure: 1.2, bgColor: '#1c2027' },
    camera: { distance: 5.6, height: 2.1, azimuth: 28, focal: 55, targetY: 0.95, guide: 'thirds' },
    objects: [
      { type: 'plane', id: 'tech-ground', name: '바닥', pos: { x: 0, y: 0, z: 0 }, size: { x: 26, z: 26 }, color: '#252a33', material: 'glossy' },
      { type: 'box', id: 'tech-body', name: '본체', pos: { x: -0.1, y: 1.15, z: 0 }, size: { x: 1.25, y: 2.3, z: 0.16 }, rotY: -18, color: '#6b7686', material: 'metal' },
      { type: 'cylinder', id: 'tech-dial', name: '다이얼', pos: { x: 1.05, y: 0.35, z: 0.35 }, size: { x: 1.0, y: 0.7 }, color: '#d7dce3', material: 'metal' },
      { type: 'sphere', id: 'tech-dot', name: '버튼', pos: { x: 0.95, y: 0.22, z: 0.95 }, size: { x: 0.44 }, color: '#ff6b4a', material: 'glossy' },
    ],
  },
  {
    id: 'ceramic', name: '세라믹 머그', note: '밝고 부드러운 생활용품 컷',
    lighting: { keyAngle: -50, softness: 0.65, rim: 0.4, exposure: 1.0, bgColor: '#eef0ea' },
    camera: { distance: 5.2, height: 2.2, azimuth: 15, focal: 58, targetY: 0.72, guide: 'center' },
    objects: [
      { type: 'plane', id: 'cer-ground', name: '바닥', pos: { x: 0, y: 0, z: 0 }, size: { x: 24, z: 24 }, color: '#e9e4da', material: 'matte' },
      { type: 'cylinder', id: 'cer-mug', name: '머그', pos: { x: -0.35, y: 0.8, z: 0 }, size: { x: 1.1, y: 1.6 }, color: '#f3f1ec', material: 'glossy' },
      { type: 'sphere', id: 'cer-lemon', name: '레몬', pos: { x: 0.72, y: 0.25, z: 0.45 }, size: { x: 0.5 }, color: '#efc63f', material: 'glossy' },
      { type: 'box', id: 'cer-box', name: '받침', pos: { x: 0.15, y: 0.08, z: 0.1 }, size: { x: 1.9, y: 0.16, z: 1.2 }, rotY: 12, color: '#b9a58c', material: 'matte' },
    ],
  },
];

export function builtinTemplates() {
  return TEMPLATE_DEFS.map((t) => ({
    id: t.id,
    name: t.name,
    note: t.note,
    build: () => sanitizeScene({ objects: JSON.parse(JSON.stringify(t.objects)), lighting: { ...t.lighting }, camera: { ...t.camera } }),
  }));
}

export function parseStoredScene(text) {
  if (typeof text !== 'string' || !text.trim()) return null;
  try {
    return sanitizeScene(JSON.parse(text));
  } catch {
    return null;
  }
}

export function serializeScene(scene) {
  const clean = sanitizeScene(scene);
  return clean ? JSON.stringify(clean) : null;
}

export function parseStoredPresets(text) {
  if (typeof text !== 'string' || !text.trim()) return [];
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const usedPresetIds = new Set();
  const usedNames = new Set();
  const list = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const scene = sanitizeScene(item.scene);
    if (!scene) continue;
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 24) : '';
    if (!name || usedNames.has(name)) continue;
    const id = uniqueId(typeof item.id === 'string' && item.id ? item.id : 'preset', usedPresetIds);
    const savedAt = typeof item.savedAt === 'string' ? item.savedAt : '';
    list.push({ id, name, savedAt, scene });
    usedNames.add(name);
    if (list.length >= 30) break;
  }
  return list;
}

export function serializePresets(presets) {
  return JSON.stringify(presets.map((p) => ({ id: p.id, name: p.name, savedAt: p.savedAt, scene: sanitizeScene(p.scene) })));
}

export function validatePresetName(name, existing = []) {
  const value = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
  if (!value) return { ok: false, error: '장면 이름을 입력해 주세요.' };
  if (value.length > 24) return { ok: false, error: '이름은 24자 이하로 입력해 주세요.' };
  if (existing.some((p) => p.name === value)) return { ok: false, error: '같은 이름의 저장 장면이 이미 있습니다.' };
  return { ok: true, value };
}

export function addPreset(presets, { id, name, savedAt, scene }) {
  const entry = { id, name, savedAt, scene: sanitizeScene(scene) };
  const next = [entry, ...presets];
  return next.slice(0, 20);
}

export function removePreset(presets, id) {
  return presets.filter((p) => p.id !== id);
}

export function parseNumberInput(raw, { min = -Infinity, max = Infinity, label = '값' } = {}) {
  const text = String(raw ?? '').trim().replace(',', '.');
  if (!text) return { ok: false, error: `‘${label}’ 값을 입력해 주세요.` };
  const value = Number(text);
  if (!Number.isFinite(value)) return { ok: false, error: `‘${label}’ 값은 숫자로 입력해 주세요.` };
  if (value < min) return { ok: true, value: min, clamped: true, message: `‘${label}’ 값은 최소 ${min}으로 맞췄습니다.` };
  if (value > max) return { ok: true, value: max, clamped: true, message: `‘${label}’ 값은 최대 ${max}로 맞췄습니다.` };
  return { ok: true, value, clamped: false };
}

export function formatNumber(value, digits = 2) {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 10 ** digits) / 10 ** digits;
  return String(rounded);
}

export function exportFileName(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `onecut-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.png`;
}

export function lightDirection(angleDeg, elevationDeg = 38) {
  const a = (angleDeg * Math.PI) / 180;
  const e = (elevationDeg * Math.PI) / 180;
  const ce = Math.cos(e);
  return [Math.sin(a) * ce, Math.sin(e), Math.cos(a) * ce];
}

export function rimDirection(keyAngle) {
  return lightDirection(keyAngle + 155, 24);
}

export function cameraRig(scene, aspect) {
  const { distance, height, azimuth, focal, targetY } = scene.camera;
  const az = (azimuth * Math.PI) / 180;
  const pos = [Math.sin(az) * distance, height, Math.cos(az) * distance];
  const target = [0, targetY, 0];
  let fx = target[0] - pos[0];
  let fy = target[1] - pos[1];
  let fz = target[2] - pos[2];
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl; fy /= fl; fz /= fl;
  let rx = -fz;
  let ry = 0;
  let rz = fx;
  const rl = Math.hypot(rx, ry, rz) || 1;
  rx /= rl; ry /= rl; rz /= rl;
  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;
  const tanHalfH = 18 / focal;
  const tanHalfV = tanHalfH / aspect;
  return { pos, target, forward: [fx, fy, fz], right: [rx, ry, rz], up: [ux, uy, uz], tanHalfH, tanHalfV, focal };
}

export function guideSegments(guide, width, height) {
  const segs = [];
  const line = (x1, y1, x2, y2) => segs.push({ x1, y1, x2, y2 });
  if (guide === 'thirds') {
    for (const t of [1 / 3, 2 / 3]) {
      line(width * t, 0, width * t, height);
      line(0, height * t, width, height * t);
    }
  } else if (guide === 'center') {
    line(width / 2, 0, width / 2, height);
    line(0, height / 2, width, height / 2);
    const mx = width * 0.1, my = height * 0.1;
    const x2 = width - mx, y2 = height - my;
    line(mx, my, x2, my);
    line(x2, my, x2, y2);
    line(x2, y2, mx, y2);
    line(mx, y2, mx, my);
  }
  return segs;
}

export function describeScene(scene) {
  if (!scene || !Array.isArray(scene.objects)) return '장면 없음';
  const counts = new Map();
  for (const obj of scene.objects) counts.set(obj.type, (counts.get(obj.type) || 0) + 1);
  if (!counts.size) return '오브젝트 없음';
  return OBJECT_TYPES.filter((t) => counts.has(t)).map((t) => `${TYPE_LABELS[t]} ${counts.get(t)}`).join(' · ');
}

export function lightingPresets() {
  return [
    { id: 'soft', name: '소프트 스튜디오', lighting: { keyAngle: -38, softness: 0.72, rim: 0.4, exposure: 1.02, bgColor: '#f2efe9' } },
    { id: 'dramatic', name: '드라마틱', lighting: { keyAngle: -62, softness: 0.18, rim: 0.85, exposure: 1.08, bgColor: '#1b1d22' } },
    { id: 'noon', name: '자연광', lighting: { keyAngle: 30, softness: 0.55, rim: 0.3, exposure: 1.05, bgColor: '#dfe8ee' } },
    { id: 'neon', name: '네온 나이트', lighting: { keyAngle: -25, softness: 0.3, rim: 1.0, exposure: 1.12, bgColor: '#131826' } },
  ];
}

export function cameraPresets() {
  return [
    { id: 'hero', name: '정면 45°', camera: { distance: 6.2, height: 2.3, azimuth: 35, focal: 50, targetY: 0.7 } },
    { id: 'front', name: '정면', camera: { distance: 6.0, height: 1.6, azimuth: 0, focal: 55, targetY: 0.7 } },
    { id: 'side', name: '측면', camera: { distance: 6.0, height: 2.0, azimuth: 90, focal: 55, targetY: 0.7 } },
    { id: 'top', name: '하이 앵글', camera: { distance: 5.6, height: 4.6, azimuth: 25, focal: 50, targetY: 0.6 } },
  ];
}
