// Pure state, derivation, palette and share-link logic for 씨앗 마스코트 공방.

export const PART_NAMES = ["head", "eyes", "ears", "body", "palette"];
export const BODY_PARTS = ["head", "eyes", "ears", "body"];
export const PALETTE_LABELS = ["몸", "포인트", "눈", "귀·뿔", "윤곽"];
export const VARIANTS = {
  head: ["둥근 머리", "넓적 머리", "뾰족 머리", "모난 머리", "갸름한 머리"],
  eyes: ["점눈", "큰눈", "졸린눈", "반짝눈", "고글눈"],
  ears: ["없음", "고양이 귀", "뿔", "더듬이", "늘어진 귀"],
  body: ["통통 몸", "얼룩 몸", "줄무늬 몸", "망토 몸", "네모 몸"],
};
export const MAX_SEED = 40;
export const DEFAULT_SEED = "별빛 두부 7";

export function cleanSeed(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_SEED);
}

export function hashString(text) {
  let h = 2166136261 >>> 0;
  const str = String(text);
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function deriveVariant(seed, part, counter = 0) {
  const list = VARIANTS[part];
  if (!list) throw new Error("unknown part: " + part);
  const rnd = mulberry32(hashString(`${seed}|${part}|${counter}`));
  return Math.floor(rnd() * list.length) % list.length;
}

export function isHexColor(value) {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
}

export function normalizeHex(value, fallback = "#888888") {
  if (typeof value !== "string") return fallback;
  let s = value.trim();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    s = "#" + s.slice(1).split("").map((c) => c + c).join("");
  }
  return isHexColor(s) ? s.toLowerCase() : fallback;
}

export function hexToRgb(hex) {
  const h = normalizeHex(hex, "#000000");
  return [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16),
  ];
}

export function hslToHex(h, s, l) {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const lig = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;
  let r = 0, g = 0, b = 0;
  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (v) => Math.round((v + m) * 255).toString(16).padStart(2, "0");
  return "#" + toHex(r) + toHex(g) + toHex(b);
}

export function derivePalette(seed, counter = 0) {
  const rnd = mulberry32(hashString(`${seed}|palette|${counter}`));
  const h = Math.floor(rnd() * 360);
  const sat = 52 + Math.floor(rnd() * 22);
  const bodyL = 56 + Math.floor(rnd() * 10);
  const body = hslToHex(h, sat, bodyL);
  const accent = hslToHex(h + 140 + Math.floor(rnd() * 80), Math.min(86, sat + 8), 64);
  const ear = hslToHex(h + 25 + Math.floor(rnd() * 50), sat, Math.max(36, bodyL - 18));
  const eye = hslToHex(h + 200 + Math.floor(rnd() * 40), 45 + Math.floor(rnd() * 25), 24 + Math.floor(rnd() * 10));
  const detail = hslToHex(h, 26 + Math.floor(rnd() * 22), 18 + Math.floor(rnd() * 8));
  return [body, accent, eye, ear, detail];
}

export function createState(seed = DEFAULT_SEED) {
  const clean = cleanSeed(seed) || DEFAULT_SEED;
  return {
    seed: clean,
    parts: {
      head: deriveVariant(clean, "head", 0),
      eyes: deriveVariant(clean, "eyes", 0),
      ears: deriveVariant(clean, "ears", 0),
      body: deriveVariant(clean, "body", 0),
    },
    palette: derivePalette(clean, 0),
    locks: { head: false, eyes: false, ears: false, body: false, palette: false },
    counters: { head: 0, eyes: 0, ears: 0, body: 0, palette: 0 },
  };
}

export function cloneState(state) {
  return {
    seed: state.seed,
    parts: { ...state.parts },
    palette: [...state.palette],
    locks: { ...state.locks },
    counters: { ...state.counters },
  };
}

function samePalette(a, b) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

export function rerollPart(state, part) {
  if (!PART_NAMES.includes(part)) throw new Error("unknown part: " + part);
  const next = cloneState(state);
  if (part === "palette") {
    let counter = state.counters.palette || 0;
    let palette = state.palette;
    for (let guard = 0; guard < 8; guard++) {
      counter++;
      palette = derivePalette(state.seed, counter);
      if (!samePalette(palette, state.palette)) break;
    }
    next.counters.palette = counter;
    next.palette = palette;
    return next;
  }
  const n = VARIANTS[part].length;
  let counter = state.counters[part] || 0;
  let value = state.parts[part];
  for (let guard = 0; guard < Math.min(n * 2, 10); guard++) {
    counter++;
    value = deriveVariant(state.seed, part, counter);
    if (value !== state.parts[part]) break;
  }
  next.counters[part] = counter;
  next.parts[part] = value;
  return next;
}

export function rerollAll(state) {
  let next = cloneState(state);
  for (const part of PART_NAMES) {
    if (!next.locks[part]) next = rerollPart(next, part);
  }
  return next;
}

export function changeSeed(state, seed) {
  const clean = cleanSeed(seed);
  if (!clean) return null;
  const fresh = createState(clean);
  const next = cloneState(fresh);
  next.locks = { ...state.locks };
  for (const part of BODY_PARTS) {
    if (state.locks[part]) {
      next.parts[part] = state.parts[part];
      next.counters[part] = state.counters[part];
    }
  }
  if (state.locks.palette) {
    next.palette = [...state.palette];
    next.counters.palette = state.counters.palette;
  }
  return next;
}

export function toggleLock(state, part) {
  if (!PART_NAMES.includes(part)) throw new Error("unknown part: " + part);
  const next = cloneState(state);
  next.locks[part] = !next.locks[part];
  return next;
}

export function setPart(state, part, index) {
  if (!BODY_PARTS.includes(part)) throw new Error("unknown part: " + part);
  const n = VARIANTS[part].length;
  const idx = Number(index);
  if (!Number.isFinite(idx)) return state;
  const next = cloneState(state);
  next.parts[part] = ((Math.trunc(idx) % n) + n) % n;
  return next;
}

export function setPaletteColor(state, index, color) {
  if (!Number.isInteger(index) || index < 0 || index >= state.palette.length) return state;
  if (!isHexColor(color)) return state;
  const next = cloneState(state);
  next.palette[index] = color.toLowerCase();
  return next;
}

const SEED_A = ["포근한", "용감한", "졸린", "반짝이는", "수줍은", "엉뚱한", "느긋한", "씩씩한", "몽글한", "새침한"];
const SEED_B = ["두부", "고양이", "도토리", "구름", "감자", "별빛", "단풍", "호빵", "복숭아", "연필", "양말", "참새"];

export function randomSeed(rand = Math.random) {
  const a = SEED_A[Math.floor(rand() * SEED_A.length) % SEED_A.length];
  const b = SEED_B[Math.floor(rand() * SEED_B.length) % SEED_B.length];
  const n = Math.floor(rand() * 900) + 100;
  return `${a} ${b} ${n}`;
}

export function serializeState(state) {
  return {
    v: 1,
    s: state.seed,
    p: BODY_PARTS.map((k) => state.parts[k]),
    pal: state.palette.map((c) => normalizeHex(c)),
    l: PART_NAMES.map((k) => (state.locks[k] ? 1 : 0)),
    c: PART_NAMES.map((k) => state.counters[k] || 0),
  };
}

export function sanitizeState(raw) {
  if (!raw || typeof raw !== "object") return null;
  const seed = cleanSeed(raw.s ?? raw.seed) || DEFAULT_SEED;
  const fresh = createState(seed);
  const parts = Array.isArray(raw.p) ? raw.p : [];
  BODY_PARTS.forEach((key, i) => {
    const n = VARIANTS[key].length;
    if (Number.isFinite(parts[i])) fresh.parts[key] = ((Math.trunc(parts[i]) % n) + n) % n;
  });
  const pal = Array.isArray(raw.pal) ? raw.pal : [];
  fresh.palette = fresh.palette.map((fallback, i) => normalizeHex(pal[i], fallback));
  const locks = Array.isArray(raw.l) ? raw.l : [];
  PART_NAMES.forEach((key, i) => { fresh.locks[key] = locks[i] === 1 || locks[i] === true; });
  const counters = Array.isArray(raw.c) ? raw.c : [];
  PART_NAMES.forEach((key, i) => {
    if (Number.isFinite(counters[i])) fresh.counters[key] = Math.max(0, Math.trunc(counters[i]));
  });
  return fresh;
}

export function encodeState(state) {
  const json = JSON.stringify(serializeState(state));
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeState(hash) {
  try {
    const raw = String(hash ?? "").replace(/^#/, "").trim();
    if (!raw) return null;
    const b64 = raw.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    return sanitizeState(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return null;
  }
}
