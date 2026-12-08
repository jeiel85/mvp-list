export const GRID = 25;
export const WORLD_VERSION = 1;

export const THEMES = {
  jungle: {
    id: "jungle", name: "정글", sky: "#e4f1d8", skyDeep: "#b8d9c4",
    shallow: "#6fd0b6", water: "#2b9aa0", deep: "#175f74",
    sand: "#e7d49d", low: "#7fb95b", mid: "#4f9145", high: "#326b3d",
    peak: "#dbe7c2", rock: "#697b64",
  },
  arctic: {
    id: "arctic", name: "극지", sky: "#dceaf2", skyDeep: "#9fc6da",
    shallow: "#a8dbe8", water: "#4f9ebe", deep: "#1f506b",
    sand: "#dbe6ea", low: "#b8d4ce", mid: "#e8f2f2", high: "#fbfdfb",
    peak: "#ffffff", rock: "#8ca0ab",
  },
  desert: {
    id: "desert", name: "사막", sky: "#f6e6c6", skyDeep: "#e3b982",
    shallow: "#65bfc2", water: "#2e8fa4", deep: "#1b5f78",
    sand: "#f1d79b", low: "#e3b46a", mid: "#cb8a4d", high: "#a05f3f",
    peak: "#f7e7c2", rock: "#7c5341",
  },
  dusk: {
    id: "dusk", name: "황혼", sky: "#3a355f", skyDeep: "#17152e",
    shallow: "#6660a0", water: "#3b356e", deep: "#211d45",
    sand: "#b993a1", low: "#8a618f", mid: "#60477a", high: "#3d2f58",
    peak: "#d9b8d4", rock: "#4b3f5f",
  },
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function clamp01(v) {
  return clamp(Number(v) || 0, 0, 1);
}

export function hashString(input) {
  const text = String(input);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function hash2(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 362437);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

export function valueNoise2(x, y, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = smooth(x - xi);
  const v = smooth(y - yi);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

export function fbm(x, y, seed, octaves = 4) {
  let amp = 0.5;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise2(x * freq, y * freq, seed + o * 1013);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

export function validateSeed(raw) {
  const seed = String(raw ?? "").trim();
  if (!seed) return { ok: false, message: "씨앗값을 입력해 주세요." };
  if (seed.length > 24) return { ok: false, message: "씨앗값은 24자 이하로 입력해 주세요." };
  if (!/^[\p{L}\p{N}_\- ]+$/u.test(seed)) {
    return { ok: false, message: "씨앗값에는 한글, 영문, 숫자, 공백, -, _만 쓸 수 있어요." };
  }
  return { ok: true, seed };
}

export function generateHeights(seed, options = {}) {
  const grid = options.grid ?? GRID;
  const size = clamp(Number(options.size) || 0.72, 0.35, 1.15);
  const roughness = clamp01(options.roughness ?? 0.5);
  const baseSeed = hashString(seed);
  const heights = new Array(grid * grid);

  for (let j = 0; j < grid; j++) {
    for (let i = 0; i < grid; i++) {
      const nx = (i / (grid - 1)) * 2 - 1;
      const ny = (j / (grid - 1)) * 2 - 1;
      const d = Math.hypot(nx, ny) / size;
      const falloff = Math.pow(clamp(1 - d * d, 0, 1), 0.92);
      const broad = fbm(nx * 2.15 + 11.3, ny * 2.15 - 7.9, baseSeed, 3);
      const detail = fbm(nx * 5.6 - 3.1, ny * 5.6 + 9.7, baseSeed + 977, 4);
      const base = broad * (1 - roughness * 0.58) + detail * roughness * 0.58;
      heights[j * grid + i] = clamp01((0.16 + 0.98 * base) * falloff);
    }
  }
  return heights;
}

export function computeStats(heights, water) {
  let peak = 0;
  let land = 0;
  for (const h of heights) {
    if (h > peak) peak = h;
    if (h >= water) land++;
  }
  return {
    peak,
    land,
    total: heights.length,
    landPct: heights.length ? Math.round((land / heights.length) * 100) : 0,
  };
}

export function editHeight(heights, grid, index, delta, radius = 1.6) {
  const out = heights.slice();
  if (!Number.isInteger(index) || index < 0 || index >= heights.length) return out;
  const cx = index % grid;
  const cy = Math.floor(index / grid);
  const reach = Math.ceil(radius);
  for (let j = cy - reach; j <= cy + reach; j++) {
    for (let i = cx - reach; i <= cx + reach; i++) {
      if (i < 0 || j < 0 || i >= grid || j >= grid) continue;
      const dist = Math.hypot(i - cx, j - cy);
      if (dist > radius) continue;
      const weight = 1 - (dist / radius) * 0.85;
      const k = j * grid + i;
      out[k] = clamp01(out[k] + delta * weight);
    }
  }
  return out;
}

export function hexToRgb(hex) {
  const h = String(hex).replace("#", "");
  const value = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(value, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function mixHex(a, b, t) {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const k = clamp01(t);
  const to = (v) => Math.round(v).toString(16).padStart(2, "0");
  return `#${to(ca.r + (cb.r - ca.r) * k)}${to(ca.g + (cb.g - ca.g) * k)}${to(ca.b + (cb.b - ca.b) * k)}`;
}

export function shadeHex(hex, factor) {
  const c = hexToRgb(hex);
  const f = clamp(Number(factor) || 1, 0.2, 1.8);
  const to = (v) => Math.round(clamp(v * f, 0, 255)).toString(16).padStart(2, "0");
  return `#${to(c.r)}${to(c.g)}${to(c.b)}`;
}

export function terrainColor(themeId, height, water) {
  const t = THEMES[themeId] || THEMES.jungle;
  const sea = clamp01(water);
  const h = clamp01(height);
  if (h < sea) {
    const depth = clamp((sea - h) / Math.max(0.08, sea), 0, 1);
    return mixHex(t.shallow, t.deep, depth * 0.9);
  }
  const land = (h - sea) / Math.max(0.08, 1 - sea);
  if (land < 0.06) return t.sand;
  if (land < 0.3) return mixHex(t.sand, t.low, (land - 0.06) / 0.24);
  if (land < 0.58) return mixHex(t.low, t.mid, (land - 0.3) / 0.28);
  if (land < 0.82) return mixHex(t.mid, t.high, (land - 0.58) / 0.24);
  if (land < 0.93) return mixHex(t.high, t.rock, (land - 0.82) / 0.11);
  return mixHex(t.rock, t.peak, (land - 0.93) / 0.07);
}

export function projectVertex(x, y, z, view) {
  const cos = Math.cos(view.angle);
  const sin = Math.sin(view.angle);
  const rx = x * cos - z * sin;
  const rz = x * sin + z * cos;
  return {
    x: view.cx + rx * view.scale,
    y: view.cy + (rz * view.tilt - y * view.heightScale) * view.scale,
    depth: rz + y * 0.8,
    rx,
    rz,
  };
}

export function pickNearestVertex(points, x, y, maxDist = 26) {
  let best = -1;
  let bestDist = maxDist * maxDist;
  for (let i = 0; i < points.length; i++) {
    const dx = points[i].x - x;
    const dy = points[i].y - y;
    const d = dx * dx + dy * dy;
    if (d <= bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}

export function serializeWorld(world, savedAt = Date.now()) {
  return JSON.stringify({
    version: WORLD_VERSION,
    seed: world.seed,
    size: world.size,
    water: world.water,
    roughness: world.roughness,
    theme: world.theme,
    angle: world.angle,
    zoom: world.zoom,
    heights: world.heights.map((h) => Math.round(h * 10000) / 10000),
    savedAt,
  });
}

export function parseWorld(raw) {
  let data;
  try {
    data = typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    return null;
  }
  if (!data || typeof data !== "object" || data.version !== WORLD_VERSION) return null;
  const seed = validateSeed(data.seed);
  if (!seed.ok) return null;
  const heights = data.heights;
  if (!Array.isArray(heights) || heights.length !== GRID * GRID) return null;
  if (!heights.every((h) => Number.isFinite(h) && h >= 0 && h <= 1)) return null;
  if (!THEMES[data.theme]) return null;
  const num = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
  if (!num(data.size, 0.35, 1.15)) return null;
  if (!num(data.water, 0, 0.9)) return null;
  if (!num(data.roughness, 0, 1)) return null;
  if (!num(data.angle, -10, 10)) return null;
  if (!num(data.zoom, 0.4, 2.5)) return null;
  return {
    seed: seed.seed,
    size: data.size,
    water: data.water,
    roughness: data.roughness,
    theme: data.theme,
    angle: data.angle,
    zoom: data.zoom,
    heights,
    savedAt: Number.isFinite(data.savedAt) ? data.savedAt : null,
  };
}
