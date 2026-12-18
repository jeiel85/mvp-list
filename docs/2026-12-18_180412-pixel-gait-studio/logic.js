// Pure rules for 픽셀 걸음 공방: config normalisation, 2-bone IK, walk poses,
// frame metadata, presets and store parsing. No DOM or browser APIs here.

export const SIZE_OPTIONS = [32, 48, 64];
export const FRAME_OPTIONS = [4, 8];
export const CENTER_BASE = 16;
export const ANCHOR_BASE = 30.5;
export const ANKLE_BASE = 29;
export const MAX_PRESETS = 20;
export const MAX_NAME_LEN = 24;
export const STORE_KEY = 'pixel-gait-studio.v1';

export const COLOR_KEYS = ['skin', 'hair', 'shirt', 'pants', 'shoes', 'accent', 'ink'];

export const PALETTES = [
  {
    id: 'forest',
    name: '숲 지기',
    colors: { skin: '#f2c39b', hair: '#5a3926', shirt: '#4f8f5b', pants: '#33415c', shoes: '#2a1d1a', accent: '#e0b04a', ink: '#1d1b26' },
  },
  {
    id: 'dusk',
    name: '황혼 도적',
    colors: { skin: '#e8b48f', hair: '#2c2540', shirt: '#7a4f9e', pants: '#2f2b45', shoes: '#1f1b2e', accent: '#f2a65a', ink: '#16131f' },
  },
  {
    id: 'market',
    name: '마을 상인',
    colors: { skin: '#f6cfa8', hair: '#8a4b2a', shirt: '#d9834a', pants: '#5b4636', shoes: '#3a2a22', accent: '#f4e3b2', ink: '#2a1c17' },
  },
  {
    id: 'frost',
    name: '서리 순찰자',
    colors: { skin: '#f0c8a0', hair: '#dce8f2', shirt: '#3e6d8e', pants: '#263b52', shoes: '#1b2a3a', accent: '#8fd3e8', ink: '#0f1b2a' },
  },
];

export const DEFAULT_CONFIG = {
  size: 32,
  frames: 4,
  paletteId: 'forest',
  colors: { ...PALETTES[0].colors },
  body: {
    headSize: 7,
    torsoLen: 8,
    torsoWidth: 5.5,
    upperLeg: 5.5,
    lowerLeg: 5.5,
    upperArm: 4.5,
    lowerArm: 4.5,
    legWidth: 2.6,
    armWidth: 2.2,
  },
  walk: { stride: 3.2, lift: 1.6, bob: 1.1, armSwing: 28, lean: 6 },
};

export const LIMITS = {
  body: {
    headSize: [5, 10],
    torsoLen: [5, 12],
    torsoWidth: [3.5, 8],
    upperLeg: [4, 8],
    lowerLeg: [4, 8],
    upperArm: [3, 7],
    lowerArm: [3, 7],
    legWidth: [1.5, 4],
    armWidth: [1.5, 3.5],
  },
  walk: {
    stride: [1, 6],
    lift: [0, 4],
    bob: [0, 2.5],
    armSwing: [0, 50],
    lean: [-8, 25],
  },
};

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function isHexColor(value) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
}

export function getPalette(id) {
  return PALETTES.find((p) => p.id === id) || PALETTES[0];
}

export function anchorYForSize(size) {
  return size - 1.5 * (size / 32);
}

export function normalizeConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const size = SIZE_OPTIONS.includes(src.size) ? src.size : DEFAULT_CONFIG.size;
  const frames = FRAME_OPTIONS.includes(src.frames) ? src.frames : DEFAULT_CONFIG.frames;
  const paletteOk = src.paletteId === 'custom' || PALETTES.some((p) => p.id === src.paletteId);
  const paletteId = paletteOk ? src.paletteId : DEFAULT_CONFIG.paletteId;
  const palette = getPalette(paletteId);
  const rawColors = src.colors && typeof src.colors === 'object' ? src.colors : {};
  const colors = {};
  for (const key of COLOR_KEYS) {
    if (paletteId === 'custom' && isHexColor(rawColors[key])) {
      colors[key] = rawColors[key].toLowerCase();
    } else {
      colors[key] = palette.colors[key];
    }
  }
  const body = {};
  for (const key of Object.keys(LIMITS.body)) {
    const [min, max] = LIMITS.body[key];
    const n = Number(src.body && src.body[key]);
    body[key] = Number.isFinite(n) ? clamp(n, min, max) : DEFAULT_CONFIG.body[key];
  }
  const walk = {};
  for (const key of Object.keys(LIMITS.walk)) {
    const [min, max] = LIMITS.walk[key];
    const n = Number(src.walk && src.walk[key]);
    walk[key] = Number.isFinite(n) ? clamp(n, min, max) : DEFAULT_CONFIG.walk[key];
  }
  const legLen = body.upperLeg + body.lowerLeg;
  walk.stride = Math.min(walk.stride, legLen * 0.78);
  return { size, frames, paletteId, colors, body, walk };
}

export function cloneConfig(config) {
  return normalizeConfig(config);
}

export function solveTwoBoneIK(root, target, l1, l2, bendDir = 1) {
  const a1 = Math.max(0.0001, Number(l1) || 0);
  const a2 = Math.max(0.0001, Number(l2) || 0);
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const rawDist = Math.hypot(dx, dy);
  const d = clamp(rawDist, Math.abs(a1 - a2) + 0.0001, a1 + a2 - 0.0001);
  const ux = rawDist > 1e-9 ? dx / rawDist : 0;
  const uy = rawDist > 1e-9 ? dy / rawDist : 1;
  const along = (a1 * a1 - a2 * a2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, a1 * a1 - along * along));
  const sign = bendDir < 0 ? -1 : 1;
  return {
    joint: { x: root.x + ux * along - uy * h * sign, y: root.y + uy * along + ux * h * sign },
    end: { x: root.x + ux * d, y: root.y + uy * d },
    clamped: Math.abs(rawDist - d) > 1e-6,
    distance: d,
  };
}

export function computePose(configOr, frameIndex) {
  const config = normalizeConfig(configOr);
  const b = config.body;
  const w = config.walk;
  const frames = config.frames;
  const fi = ((Math.trunc(Number(frameIndex) || 0) % frames) + frames) % frames;
  const t = fi / frames;
  const p = 2 * Math.PI * t;

  const legLen = b.upperLeg + b.lowerLeg;
  const stride = w.stride;
  const reachSpan = stride + 0.5;
  const reach = Math.sqrt(Math.max(legLen * legLen - reachSpan * reachSpan, 0.25));
  const bobH = w.bob * (0.5 + 0.5 * Math.cos(2 * p));
  const hipHeight = Math.max(1.5, reach - w.bob);
  const hip = { x: CENTER_BASE, y: ANKLE_BASE - hipHeight - bobH };

  const leanRad = (w.lean * Math.PI) / 180;
  const up = { x: Math.sin(leanRad), y: -Math.cos(leanRad) };
  const shoulder = { x: hip.x + up.x * b.torsoLen, y: hip.y + up.y * b.torsoLen };
  const head = {
    x: shoulder.x + up.x * (b.headSize / 2 + 0.5),
    y: shoulder.y + up.y * (b.headSize / 2 + 0.5),
    r: b.headSize / 2,
  };

  const maxLift = Math.max(0.4, hipHeight + bobH - 0.6);
  const makeLeg = (side, offset) => {
    const phase = p + offset * Math.PI * 2;
    const fx = CENTER_BASE + stride * Math.cos(phase);
    const lift = Math.min(Math.max(0, -Math.sin(phase)) * w.lift, maxLift);
    const target = { x: fx, y: ANKLE_BASE - lift };
    const root = { x: hip.x + (side === 'far' ? -0.5 : 0.5), y: hip.y + 0.2 };
    const ik = solveTwoBoneIK(root, target, b.upperLeg, b.lowerLeg, -1);
    return { hip: root, knee: ik.joint, ankle: ik.end, target, lift, phase, clamped: ik.clamped };
  };

  const swingRad = (w.armSwing * Math.PI) / 180;
  const makeArm = (side) => {
    const phase = p + (side === 'far' ? Math.PI : 0);
    const theta = -swingRad * Math.cos(phase);
    const reachArm = (b.upperArm + b.lowerArm) * 0.92;
    const root = {
      x: shoulder.x + up.x * 0.2 + (side === 'far' ? -0.4 : 0.4),
      y: shoulder.y + up.y * 0.2,
    };
    const target = { x: root.x + Math.sin(theta) * reachArm, y: root.y + Math.cos(theta) * reachArm };
    const ik = solveTwoBoneIK(root, target, b.upperArm, b.lowerArm, 1);
    return { shoulder: root, elbow: ik.joint, hand: ik.end, target, angle: theta, clamped: ik.clamped };
  };

  const naturalHeight = legLen + b.torsoLen + b.headSize + 0.5 + w.bob + 0.9;
  const fit = Math.min(1, (ANCHOR_BASE - 1.2) / naturalHeight);

  return {
    frame: fi,
    t,
    hip,
    shoulder,
    head,
    up,
    leanRad,
    fit,
    legs: { near: makeLeg('near', 0), far: makeLeg('far', 0.5) },
    arms: { near: makeArm('near'), far: makeArm('far') },
  };
}

export function frameAtTime(ms, fps, frameCount) {
  const n = Math.max(1, Math.trunc(Number(frameCount) || 1));
  const f = Math.max(0.1, Number(fps) || 8);
  const time = Number.isFinite(Number(ms)) ? Number(ms) : 0;
  return ((Math.floor((time * f) / 1000) % n) + n) % n;
}

export function buildMetadata(configOr, fps = 8) {
  const cfg = normalizeConfig(configOr);
  const rate = clamp(Math.round(Number(fps) || 8), 1, 60);
  const { size, frames } = cfg;
  const duration = Math.round(1000 / rate);
  const row = (rowIndex) =>
    Array.from({ length: frames }, (_, i) => ({
      index: i,
      x: i * size,
      y: rowIndex * size,
      w: size,
      h: size,
      duration,
    }));
  return {
    meta: { tool: '픽셀 걸음 공방', version: 1 },
    sheet: {
      width: size * frames,
      height: size * 2,
      frameWidth: size,
      frameHeight: size,
      columns: frames,
      rows: 2,
      footAnchorY: Number(anchorYForSize(size).toFixed(2)),
    },
    animations: {
      walk_right: { fps: rate, loop: true, frames: row(0) },
      walk_left: { fps: rate, loop: true, frames: row(1) },
    },
  };
}

export const BUILTIN_PRESETS = [
  { id: 'default', name: '기본 설정', config: normalizeConfig(DEFAULT_CONFIG) },
  {
    id: 'merchant',
    name: '작은 상인',
    config: normalizeConfig({
      ...DEFAULT_CONFIG,
      paletteId: 'market',
      body: { ...DEFAULT_CONFIG.body, headSize: 8, torsoLen: 7, torsoWidth: 6.5, upperLeg: 4.5, lowerLeg: 4.5, upperArm: 4, lowerArm: 4, legWidth: 3, armWidth: 2.4 },
      walk: { ...DEFAULT_CONFIG.walk, stride: 2.2, lift: 1.2, bob: 1.4, armSwing: 22, lean: 8 },
    }),
  },
  {
    id: 'knight',
    name: '장신 기사',
    config: normalizeConfig({
      ...DEFAULT_CONFIG,
      paletteId: 'frost',
      body: { ...DEFAULT_CONFIG.body, headSize: 6, torsoLen: 9.5, torsoWidth: 5.5, upperLeg: 7, lowerLeg: 7, upperArm: 5, lowerArm: 5, legWidth: 2.4, armWidth: 2.2 },
      walk: { ...DEFAULT_CONFIG.walk, stride: 4, lift: 1.6, bob: 0.9, armSwing: 18, lean: 5 },
    }),
  },
  {
    id: 'runner',
    name: '날랜 주자',
    config: normalizeConfig({
      ...DEFAULT_CONFIG,
      paletteId: 'dusk',
      body: { ...DEFAULT_CONFIG.body, headSize: 6.5, torsoLen: 7.5, torsoWidth: 4.5, upperLeg: 6, lowerLeg: 6, upperArm: 4.5, lowerArm: 4.5, legWidth: 2.2, armWidth: 2 },
      walk: { ...DEFAULT_CONFIG.walk, stride: 4.6, lift: 2.6, bob: 1.6, armSwing: 46, lean: 18 },
    }),
  },
];

export function validatePresetName(name) {
  const value = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (!value) return { ok: false, value, message: '프리셋 이름을 입력해 주세요.' };
  if ([...value].length > MAX_NAME_LEN) {
    return { ok: false, value, message: `이름은 ${MAX_NAME_LEN}자 이하로 입력해 주세요.` };
  }
  return { ok: true, value, message: '' };
}

export function normalizePresets(raw) {
  if (!Array.isArray(raw)) return [];
  const list = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const name = String(item.name ?? '').trim().replace(/\s+/g, ' ').slice(0, MAX_NAME_LEN);
    if (!name) continue;
    const existing = list.findIndex((p) => p.name === name);
    const entry = { name, config: normalizeConfig(item.config) };
    if (existing >= 0) list[existing] = entry;
    else if (list.length < MAX_PRESETS) list.push(entry);
  }
  return list;
}

export function addPreset(presets, name, config) {
  const check = validatePresetName(name);
  const list = normalizePresets(presets);
  if (!check.ok) return { ok: false, error: check.message, presets: list, index: -1, overwritten: false };
  const entry = { name: check.value, config: normalizeConfig(config) };
  const idx = list.findIndex((p) => p.name === check.value);
  if (idx >= 0) {
    list[idx] = entry;
    return { ok: true, error: '', presets: list, index: idx, overwritten: true };
  }
  if (list.length >= MAX_PRESETS) {
    return { ok: false, error: `프리셋은 최대 ${MAX_PRESETS}개까지 저장할 수 있습니다.`, presets: list, index: -1, overwritten: false };
  }
  list.push(entry);
  return { ok: true, error: '', presets: list, index: list.length - 1, overwritten: false };
}

export function removePreset(presets, index) {
  const list = normalizePresets(presets);
  if (!Number.isInteger(index) || index < 0 || index >= list.length) return { ok: false, presets: list };
  list.splice(index, 1);
  return { ok: true, presets: list };
}

export function parseStore(text) {
  let raw = text;
  if (typeof text === 'string') {
    try {
      raw = JSON.parse(text);
    } catch {
      return { presets: [], current: null };
    }
  }
  if (!raw || typeof raw !== 'object') return { presets: [], current: null };
  return {
    presets: normalizePresets(raw.presets),
    current: raw.current && typeof raw.current === 'object' ? normalizeConfig(raw.current) : null,
  };
}

export function serializeStore(presets, current) {
  return JSON.stringify({
    version: 1,
    presets: normalizePresets(presets),
    current: current && typeof current === 'object' ? normalizeConfig(current) : null,
  });
}
