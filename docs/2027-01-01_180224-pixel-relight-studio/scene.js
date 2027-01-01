import { clamp, hexToRgb, LIMITS, num } from './logic.js';

export const SCENE_VERSION = 1;
export const APP_ID = 'pixel-relight-studio';

export const ANIM_MODES = [
  { id: 'none', label: '없음' },
  { id: 'flicker', label: '깜빡임' },
  { id: 'sway', label: '흔들림' },
  { id: 'pulse', label: '맥동' },
  { id: 'bolt', label: '번개' },
];
export const ANIM_IDS = ANIM_MODES.map((m) => m.id);

export const DEFAULT_AMBIENT = { color: '#8a9be0', intensity: 0.62 };
export const DEFAULT_QUANT = { levels: 14, dither: true, ditherStrength: 0.22 };
export const DEFAULT_ANIM = { frames: 8, fps: 8 };

export const PRESETS = [
  {
    id: 'torch', label: '횃불', color: '#ff9a3c', intensity: 1.9, radiusRatio: 0.62, elevation: 10, anim: 'flicker',
    ambient: { color: '#5d6fc0', intensity: 0.5 }, quant: { levels: 14, dither: true, ditherStrength: 0.25 },
  },
  {
    id: 'campfire', label: '모닥불', color: '#ff7a2a', intensity: 2.2, radiusRatio: 0.74, elevation: 7, anim: 'flicker',
    ambient: { color: '#5a5aa8', intensity: 0.42 }, quant: { levels: 12, dither: true, ditherStrength: 0.3 },
  },
  {
    id: 'neon', label: '네온', color: '#ff4fd8', intensity: 2.0, radiusRatio: 0.5, elevation: 18, anim: 'pulse',
    ambient: { color: '#3d3a8a', intensity: 0.45 }, quant: { levels: 10, dither: true, ditherStrength: 0.35 },
  },
  {
    id: 'moon', label: '달빛', color: '#9fc4ff', intensity: 1.25, radiusRatio: 0.95, elevation: 34, anim: 'none',
    ambient: { color: '#4a64a8', intensity: 0.5 }, quant: { levels: 12, dither: true, ditherStrength: 0.2 },
  },
  {
    id: 'bolt', label: '번개', color: '#cfe4ff', intensity: 2.4, radiusRatio: 0.85, elevation: 28, anim: 'bolt',
    ambient: { color: '#33417a', intensity: 0.4 }, quant: { levels: 8, dither: false, ditherStrength: 0.2 },
  },
];

export function createLight(id, width, height, overrides = {}) {
  return {
    id,
    name: `조명 ${id}`,
    x: clamp(num(overrides.x, width * 0.74), -8, width + 8),
    y: clamp(num(overrides.y, height * 0.5), -8, height + 8),
    color: '#ffb45a',
    intensity: 1.8,
    radius: clamp(Math.max(width, height) * 0.62, 8, 80),
    elevation: 12,
    anim: 'flicker',
    seed: (id * 1.73) % 6.283,
    ...overrides,
  };
}

export function createScene(sprite, width, height, lightAt = null) {
  const lx = lightAt ? lightAt.x : width * 0.76;
  const ly = lightAt ? lightAt.y : height * 0.46;
  const light = createLight(1, width, height, { x: lx, y: ly });
  return {
    width,
    height,
    sprite,
    heightMap: new Float32Array(width * height),
    lights: [light],
    activeLightId: 1,
    ambient: { ...DEFAULT_AMBIENT },
    quant: { ...DEFAULT_QUANT },
    anim: { ...DEFAULT_ANIM },
  };
}

export function applyPreset(light, preset, width, height) {
  return {
    ...light,
    color: preset.color,
    intensity: preset.intensity,
    radius: clamp(Math.max(width, height) * preset.radiusRatio, 6, 80),
    elevation: preset.elevation,
    anim: preset.anim,
  };
}

export function bytesToBase64(bytes) {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(s);
}

export function base64ToBytes(str) {
  const s = atob(str);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

const r3 = (v) => Math.round(num(v, 0) * 1000) / 1000;

export function serializeScene(scene) {
  return {
    app: APP_ID,
    version: SCENE_VERSION,
    width: scene.width,
    height: scene.height,
    sprite: bytesToBase64(new Uint8Array(scene.sprite.buffer, scene.sprite.byteOffset, scene.sprite.length)),
    heightMap: Array.from(scene.heightMap, r3),
    lights: scene.lights.map((l) => ({
      id: l.id,
      name: l.name,
      x: r3(l.x),
      y: r3(l.y),
      color: l.color,
      intensity: r3(l.intensity),
      radius: r3(l.radius),
      elevation: r3(l.elevation),
      anim: l.anim,
      seed: r3(l.seed),
    })),
    activeLightId: scene.activeLightId ?? null,
    ambient: { color: scene.ambient?.color ?? DEFAULT_AMBIENT.color, intensity: r3(scene.ambient?.intensity ?? DEFAULT_AMBIENT.intensity) },
    quant: {
      levels: scene.quant?.levels ?? DEFAULT_QUANT.levels,
      dither: scene.quant?.dither !== false,
      ditherStrength: r3(scene.quant?.ditherStrength ?? DEFAULT_QUANT.ditherStrength),
    },
    anim: { frames: scene.anim?.frames ?? DEFAULT_ANIM.frames, fps: scene.anim?.fps ?? DEFAULT_ANIM.fps },
  };
}

function fail(error) {
  return { ok: false, error };
}

export function parseScene(input) {
  let obj = input;
  if (typeof input === 'string') {
    try {
      obj = JSON.parse(input);
    } catch {
      return fail('JSON 형식이 올바르지 않습니다.');
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return fail('장면 데이터가 객체가 아닙니다.');
  if (obj.app !== APP_ID) return fail('픽셀 조명실 장면 파일이 아닙니다.');
  if (obj.version !== SCENE_VERSION) return fail('지원하지 않는 장면 버전입니다.');
  const { width, height } = obj;
  if (!Number.isInteger(width) || !Number.isInteger(height)) return fail('스프라이트 크기가 올바르지 않습니다.');
  if (width < LIMITS.minSide || height < LIMITS.minSide || width > LIMITS.maxSide || height > LIMITS.maxSide) {
    return fail(`스프라이트 크기는 ${LIMITS.minSide}~${LIMITS.maxSide}px여야 합니다.`);
  }
  if (typeof obj.sprite !== 'string' || !obj.sprite) return fail('스프라이트 데이터가 없습니다.');
  let bytes;
  try {
    bytes = base64ToBytes(obj.sprite);
  } catch {
    return fail('스프라이트 데이터가 손상되었습니다.');
  }
  const count = width * height;
  if (bytes.length !== count * 4) return fail('스프라이트 데이터 크기가 이미지 크기와 맞지 않습니다.');
  if (!Array.isArray(obj.heightMap) || obj.heightMap.length !== count) {
    return fail('높이 맵 데이터 크기가 이미지 크기와 맞지 않습니다.');
  }
  const heightMap = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const v = obj.heightMap[i];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) {
      return fail('높이 맵 값은 0~1 사이의 숫자여야 합니다.');
    }
    heightMap[i] = v;
  }
  if (!Array.isArray(obj.lights)) return fail('조명 목록이 없습니다.');
  if (obj.lights.length > LIMITS.maxLights) return fail(`조명은 최대 ${LIMITS.maxLights}개까지 넣을 수 있습니다.`);
  const lights = [];
  const usedIds = new Set();
  let nextId = 1;
  for (let i = 0; i < obj.lights.length; i++) {
    const raw = obj.lights[i];
    const tag = `조명 ${i + 1}`;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail(`${tag} 데이터가 올바르지 않습니다.`);
    for (const [key, label] of [['x', '가로 위치'], ['y', '세로 위치'], ['intensity', '세기'], ['radius', '반지름'], ['elevation', '높이']]) {
      if (typeof raw[key] !== 'number' || !Number.isFinite(raw[key])) return fail(`${tag}의 ${label} 값이 올바르지 않습니다.`);
    }
    if (!hexToRgb(raw.color)) return fail(`${tag}의 색상 값이 올바르지 않습니다.`);
    if (!ANIM_IDS.includes(raw.anim)) return fail(`${tag}의 애니메이션 값이 올바르지 않습니다.`);
    let id = Number.isInteger(raw.id) && raw.id > 0 && !usedIds.has(raw.id) ? raw.id : 0;
    if (!id) {
      while (usedIds.has(nextId)) nextId++;
      id = nextId;
    }
    usedIds.add(id);
    lights.push({
      id,
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 24) : `조명 ${i + 1}`,
      x: r3(clamp(raw.x, -8, width + 8)),
      y: r3(clamp(raw.y, -8, height + 8)),
      color: raw.color.toLowerCase(),
      intensity: r3(clamp(raw.intensity, 0, 2.5)),
      radius: r3(clamp(raw.radius, 4, 80)),
      elevation: r3(clamp(raw.elevation, 2, 48)),
      anim: raw.anim,
      seed: r3(Number.isFinite(raw.seed) ? raw.seed : id * 1.73),
    });
  }
  const activeLightId = lights.some((l) => l.id === obj.activeLightId) ? obj.activeLightId : lights.length ? lights[0].id : null;

  let ambient = { ...DEFAULT_AMBIENT };
  if (obj.ambient !== undefined) {
    if (!obj.ambient || typeof obj.ambient !== 'object' || !hexToRgb(obj.ambient.color)) return fail('주변광 색상 값이 올바르지 않습니다.');
    ambient = { color: obj.ambient.color.toLowerCase(), intensity: clamp(num(obj.ambient.intensity, 0.3), 0, 1.5) };
  }
  let quant = { ...DEFAULT_QUANT };
  if (obj.quant !== undefined) {
    if (!obj.quant || typeof obj.quant !== 'object') return fail('색상 양자화 설정이 올바르지 않습니다.');
    quant = {
      levels: Math.round(clamp(num(obj.quant.levels, 8), 2, 16)),
      dither: obj.quant.dither !== false,
      ditherStrength: clamp(num(obj.quant.ditherStrength, 0.3), 0, 1),
    };
  }
  let anim = { ...DEFAULT_ANIM };
  if (obj.anim !== undefined) {
    if (!obj.anim || typeof obj.anim !== 'object') return fail('애니메이션 설정이 올바르지 않습니다.');
    anim = {
      frames: Math.round(clamp(num(obj.anim.frames, 8), 2, 16)),
      fps: Math.round(clamp(num(obj.anim.fps, 8), 2, 12)),
    };
  }
  return {
    ok: true,
    scene: {
      width,
      height,
      sprite: new Uint8ClampedArray(bytes),
      heightMap,
      lights,
      activeLightId,
      ambient,
      quant,
      anim,
    },
  };
}
