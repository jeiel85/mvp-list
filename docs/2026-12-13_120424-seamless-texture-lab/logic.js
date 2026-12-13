// Pure simulation, palette and recipe helpers. No DOM, no network.
export const GRID_MIN = 64;
export const GRID_MAX = 192;
export const GRID_STEP = 16;
export const EXPORT_SIZES = [512, 1024];

export const DEFAULT_PARAMS = Object.freeze({
  feed: 0.0545,
  kill: 0.062,
  scale: 128,
  palette: "bone",
  seed: 1337,
});

export const PRESETS = [
  { id: "coral", name: "산호", feed: 0.0545, kill: 0.062 },
  { id: "mitosis", name: "세포 분열", feed: 0.0367, kill: 0.0649 },
  { id: "worm", name: "실지렁이", feed: 0.078, kill: 0.061 },
  { id: "maze", name: "미로", feed: 0.029, kill: 0.057 },
  { id: "spot", name: "물방울", feed: 0.035, kill: 0.065 },
  { id: "wave", name: "물결", feed: 0.014, kill: 0.054 },
  { id: "hole", name: "구멍", feed: 0.039, kill: 0.058 },
  { id: "chaos", name: "소용돌이", feed: 0.026, kill: 0.051 },
];

export const PALETTES = [
  { id: "bone", name: "뼈와 먹", light: "#efe9dd", dark: "#2b2a27" },
  { id: "teal", name: "청록 잉크", light: "#e6f2ee", dark: "#0f5a52" },
  { id: "dusk", name: "자주 노을", light: "#fde9e1", dark: "#6b1f4d" },
  { id: "night", name: "네온 밤", light: "#0b1020", dark: "#34e0c8" },
  { id: "iron", name: "철광석", light: "#d8d5cf", dark: "#3a4652" },
  { id: "wax", name: "밀랍", light: "#f7edd2", dark: "#8a4b1e" },
  { id: "pine", name: "소나무", light: "#e3ecdd", dark: "#20452e" },
  { id: "ruby", name: "홍옥", light: "#f6e7ea", dark: "#8c1d33" },
];

export function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function smoothstep(t) {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

export function hashSeed(seed) {
  let h = 2166136261 >>> 0;
  const text = String(seed);
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function normalizeParams(input = {}) {
  const src = input && typeof input === "object" ? input : {};
  const scaleRaw = Number.isFinite(Number(src.scale)) ? Number(src.scale) : DEFAULT_PARAMS.scale;
  const snapped = Math.round(clamp(scaleRaw, GRID_MIN, GRID_MAX) / GRID_STEP) * GRID_STEP;
  const palette = PALETTES.some((p) => p.id === src.palette) ? src.palette : DEFAULT_PARAMS.palette;
  const seedNum = Number(src.seed);
  return {
    feed: Number(clamp(
      Number.isFinite(Number(src.feed)) ? Number(src.feed) : DEFAULT_PARAMS.feed,
      0.005,
      0.12,
    ).toFixed(4)),
    kill: Number(clamp(
      Number.isFinite(Number(src.kill)) ? Number(src.kill) : DEFAULT_PARAMS.kill,
      0.03,
      0.085,
    ).toFixed(4)),
    scale: clamp(snapped, GRID_MIN, GRID_MAX),
    palette,
    seed: Number.isFinite(seedNum) ? Math.floor(seedNum) : DEFAULT_PARAMS.seed,
  };
}

export function randomParams(rand = Math.random, previous = DEFAULT_PARAMS) {
  const pick = (list) => list[Math.floor(clamp(rand(), 0, 0.999999) * list.length)];
  return normalizeParams({
    feed: 0.012 + rand() * 0.09,
    kill: 0.048 + rand() * 0.034,
    scale: pick([96, 112, 128, 144, 160]),
    palette: pick(PALETTES).id,
    seed: Math.floor(rand() * 1e9) + 1,
  });
}

export function createField(size, seed) {
  const n = clamp(Math.round(size), GRID_MIN, GRID_MAX);
  const total = n * n;
  const a = new Float32Array(total);
  const b = new Float32Array(total);
  const a2 = new Float32Array(total);
  const b2 = new Float32Array(total);
  a.fill(1);
  const rand = mulberry32(hashSeed(seed));
  const blobs = Math.max(8, Math.round(n / 10));
  for (let s = 0; s < blobs; s++) {
    const cx = Math.floor(rand() * n);
    const cy = Math.floor(rand() * n);
    const radius = 2 + Math.floor(rand() * (n / 22));
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy > radius * radius) continue;
        const x = (cx + dx + n) % n;
        const y = (cy + dy + n) % n;
        const i = y * n + x;
        a[i] = 0;
        b[i] = 1;
      }
    }
  }
  for (let i = 0; i < total; i++) {
    if (rand() < 0.0025) {
      a[i] = 0;
      b[i] = 1;
    }
  }
  return { size: n, a, b, a2, b2 };
}

export function stepSimulation(field, params) {
  const { size, a, b, a2, b2 } = field;
  const feed = params.feed;
  const kill = params.kill;
  const dt = 1;
  const da = 1;
  const db = 0.5;
  const n = size;
  for (let y = 0; y < n; y++) {
    const yUp = (y - 1 + n) % n;
    const yDown = (y + 1) % n;
    const row = y * n;
    const rowUp = yUp * n;
    const rowDown = yDown * n;
    for (let x = 0; x < n; x++) {
      const xLeft = (x - 1 + n) % n;
      const xRight = (x + 1) % n;
      const i = row + x;
      const av = a[i];
      const bv = b[i];
      const lapA =
        -av +
        0.2 * (a[rowUp + x] + a[rowDown + x] + a[row + xLeft] + a[row + xRight]) +
        0.05 * (a[rowUp + xLeft] + a[rowUp + xRight] + a[rowDown + xLeft] + a[rowDown + xRight]);
      const lapB =
        -bv +
        0.2 * (b[rowUp + x] + b[rowDown + x] + b[row + xLeft] + b[row + xRight]) +
        0.05 * (b[rowUp + xLeft] + b[rowUp + xRight] + b[rowDown + xLeft] + b[rowDown + xRight]);
      const reaction = av * bv * bv;
      a2[i] = clamp(av + (da * lapA - reaction + feed * (1 - av)) * dt, 0, 1);
      b2[i] = clamp(bv + (db * lapB + reaction - (kill + feed) * bv) * dt, 0, 1);
    }
  }
  field.a = a2;
  field.b = b2;
  field.a2 = a;
  field.b2 = b;
  return field;
}

export function advance(field, params, steps) {
  const n = Math.max(0, Math.min(32, Math.floor(steps) || 0));
  for (let i = 0; i < n; i++) stepSimulation(field, params);
  return field;
}

export function hexToRgb(hex) {
  const text = String(hex || "").trim().replace(/^#/, "");
  const full = text.length === 3 ? text.split("").map((c) => c + c).join("") : text;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return [0, 0, 0];
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

export function getPalette(id) {
  return PALETTES.find((p) => p.id === id) || PALETTES[0];
}

export function duotoneRGB(value, palette) {
  const p = typeof palette === "string" ? getPalette(palette) : palette || PALETTES[0];
  const t = smoothstep((clamp(value, 0, 1) - 0.02) / 0.38);
  const lo = hexToRgb(p.light);
  const hi = hexToRgb(p.dark);
  return [
    Math.round(lo[0] + (hi[0] - lo[0]) * t),
    Math.round(lo[1] + (hi[1] - lo[1]) * t),
    Math.round(lo[2] + (hi[2] - lo[2]) * t),
  ];
}

export function validateRecipeName(name) {
  const trimmed = String(name == null ? "" : name).trim();
  if (!trimmed) return { ok: false, name: "", message: "레시피 이름을 입력해 주세요." };
  if (trimmed.length > 24) return { ok: false, name: trimmed, message: "이름은 24자 이내로 적어 주세요." };
  return { ok: true, name: trimmed, message: "" };
}

export function makeRecipe(id, name, params, createdAt = Date.now()) {
  return {
    id: String(id),
    name: String(name).trim(),
    params: normalizeParams(params),
    createdAt: Number(createdAt) || Date.now(),
  };
}

export function parseRecipeStore(raw) {
  if (!raw) return [];
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  return data
    .filter((r) => r && typeof r === "object")
    .map((r) => {
      const check = validateRecipeName(r.name);
      if (!check.ok || !r.params) return null;
      return makeRecipe(r.id || "r" + Math.random().toString(36).slice(2), check.name, r.params, r.createdAt);
    })
    .filter(Boolean)
    .slice(0, 40);
}

export function serializeRecipeStore(list) {
  return JSON.stringify(Array.isArray(list) ? list.slice(0, 40) : []);
}

export function displayParams(params) {
  return {
    feed: params.feed.toFixed(4),
    kill: params.kill.toFixed(4),
    scale: params.scale + "px",
  };
}
