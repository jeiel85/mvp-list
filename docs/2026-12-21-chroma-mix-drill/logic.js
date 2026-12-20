// Pure color math, drill generation and progress logic for 색감 배합소.

export const MEMORY_PREVIEW_MS = 3000;
export const UNLOCK_RULES = { mid: 60, pro: 70 };

const RAD = Math.PI / 180;

export function clamp(n, lo = 0, hi = 100) {
  const v = Number.isFinite(Number(n)) ? Number(n) : lo;
  return Math.min(hi, Math.max(lo, v));
}

export function cmykToRgb({ c = 0, m = 0, y = 0, k = 0 }) {
  const cc = clamp(c) / 100;
  const mm = clamp(m) / 100;
  const yy = clamp(y) / 100;
  const kk = clamp(k) / 100;
  return {
    r: Math.round(255 * (1 - cc) * (1 - kk)),
    g: Math.round(255 * (1 - mm) * (1 - kk)),
    b: Math.round(255 * (1 - yy) * (1 - kk)),
  };
}

export function rgbToHex({ r, g, b }) {
  const h = (v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`.toUpperCase();
}

export function cmykToHex(cmyk) {
  return rgbToHex(cmykToRgb(cmyk));
}

export function rgbToLab({ r, g, b }) {
  const lin = (v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const R = lin(r);
  const G = lin(g);
  const B = lin(b);
  const X = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047;
  const Y = (0.2126729 * R + 0.7151522 * G + 0.072175 * B) / 1.0;
  const Z = (0.0193339 * R + 0.119192 * G + 0.9503041 * B) / 1.08883;
  const f = (t) => (t > 0.008856451679 ? Math.cbrt(t) : t / (3 * 0.2068965517 * 0.2068965517) + 4 / 29);
  const fx = f(X);
  const fy = f(Y);
  const fz = f(Z);
  return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

// CIEDE2000 perceptual difference (Sharma et al. formulation).
export function deltaE2000(lab1, lab2) {
  const L1 = lab1.L, a1 = lab1.a, b1 = lab1.b;
  const L2 = lab2.L, a2 = lab2.a, b2 = lab2.b;
  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cbar = (C1 + C2) / 2;
  const Cbar7 = Math.pow(Cbar, 7);
  const G = 0.5 * (1 - Math.sqrt(Cbar7 / (Cbar7 + Math.pow(25, 7))));
  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);
  const hue = (bb, aa) => {
    if (aa === 0 && bb === 0) return 0;
    const h = Math.atan2(bb, aa) / RAD;
    return h < 0 ? h + 360 : h;
  };
  const h1p = hue(b1, a1p);
  const h2p = hue(b2, a2p);
  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360;
    else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * RAD);
  const Lbarp = (L1 + L2) / 2;
  const Cbarp = (C1p + C2p) / 2;
  let hbarp;
  if (C1p * C2p === 0) hbarp = h1p + h2p;
  else if (Math.abs(h1p - h2p) <= 180) hbarp = (h1p + h2p) / 2;
  else if (h1p + h2p < 360) hbarp = (h1p + h2p + 360) / 2;
  else hbarp = (h1p + h2p - 360) / 2;
  const T =
    1 -
    0.17 * Math.cos((hbarp - 30) * RAD) +
    0.24 * Math.cos(2 * hbarp * RAD) +
    0.32 * Math.cos((3 * hbarp + 6) * RAD) -
    0.2 * Math.cos((4 * hbarp - 63) * RAD);
  const dTheta = 30 * Math.exp(-Math.pow((hbarp - 275) / 25, 2));
  const Cbarp7 = Math.pow(Cbarp, 7);
  const Rc = 2 * Math.sqrt(Cbarp7 / (Cbarp7 + Math.pow(25, 7)));
  const Sl = 1 + (0.015 * Math.pow(Lbarp - 50, 2)) / Math.sqrt(20 + Math.pow(Lbarp - 50, 2));
  const Sc = 1 + 0.045 * Cbarp;
  const Sh = 1 + 0.015 * Cbarp * T;
  const Rt = -Math.sin(2 * dTheta * RAD) * Rc;
  const tL = dLp / Sl;
  const tC = dCp / Sc;
  const tH = dHp / Sh;
  return Math.sqrt(tL * tL + tC * tC + tH * tH + Rt * tC * tH);
}

export function deltaEForCmyk(a, b) {
  return deltaE2000(rgbToLab(cmykToRgb(a)), rgbToLab(cmykToRgb(b)));
}

export function scoreFromDeltaE(dE) {
  if (!Number.isFinite(dE)) return 0;
  const raw = 100 * Math.exp(-Math.max(0, dE) / 18);
  return Math.max(0, Math.min(100, Math.round(raw)));
}

export function scoreLabel(score) {
  if (score >= 95) return "완벽에 가까워요";
  if (score >= 85) return "아주 좋아요";
  if (score >= 70) return "꽤 잘 맞췄어요";
  if (score >= 50) return "조금 더 가까워질 수 있어요";
  return "다시 도전해 볼까요";
}

export const TIERS = [
  {
    id: "basic",
    name: "입문",
    setKo: "파스텔 세트",
    desc: "부드러운 파스텔 톤으로 기본기를 익혀요.",
    requires: null,
  },
  {
    id: "mid",
    name: "중급",
    setKo: "대지 세트",
    desc: "깊이 있는 자연·흙빛 톤에 도전해요.",
    requires: { tier: "basic", best: UNLOCK_RULES.mid },
  },
  {
    id: "pro",
    name: "고급",
    setKo: "네온 세트",
    desc: "선명한 고채도 색을 눈으로 배합해요.",
    requires: { tier: "mid", best: UNLOCK_RULES.pro },
  },
];

export function tierById(id) {
  return TIERS.find((t) => t.id === id) || TIERS[0];
}

export function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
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

export function targetFor(tierId, dateStr) {
  const rng = mulberry32(hashString(`${tierId}|${dateStr}`));
  const between = (lo, hi) => Math.round(lo + rng() * (hi - lo));
  let cmyk;
  if (tierId === "mid") {
    cmyk = { c: between(15, 70), m: between(20, 72), y: between(20, 72), k: between(8, 28) };
  } else if (tierId === "pro") {
    const vals = [between(55, 95), between(55, 95), between(55, 95)];
    vals[Math.floor(rng() * 3)] = between(8, 28);
    cmyk = { c: vals[0], m: vals[1], y: vals[2], k: between(0, 4) };
  } else {
    cmyk = { c: between(12, 48), m: between(12, 48), y: between(12, 48), k: between(0, 8) };
  }
  return { ...cmyk, hex: cmykToHex(cmyk) };
}

export function bestScoreForTier(attempts, tierId) {
  let best = 0;
  for (const a of attempts || []) {
    if (a && a.tierId === tierId && Number.isFinite(a.score)) best = Math.max(best, a.score);
  }
  return best;
}

export function isTierUnlocked(tierId, attempts) {
  const tier = tierById(tierId);
  if (!tier.requires) return true;
  return bestScoreForTier(attempts, tier.requires.tier) >= tier.requires.best;
}

export function unlockHint(tierId, attempts) {
  const tier = tierById(tierId);
  if (!tier.requires) return "";
  const needTier = tierById(tier.requires.tier);
  const current = bestScoreForTier(attempts, tier.requires.tier);
  if (current >= tier.requires.best) return "잠금이 풀렸어요";
  return `${needTier.name}에서 ${tier.requires.best}점 이상 받으면 열려요 (현재 최고 ${current}점)`;
}

export function pad2(n) {
  return String(n).padStart(2, "0");
}

export function toDateStr(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function addDays(dateStr, delta) {
  const [y, m, d] = String(dateStr).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function formatKoreanDate(dateStr) {
  const [y, m, d] = String(dateStr).split("-").map(Number);
  const wd = ["일", "월", "화", "수", "목", "금", "토"][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}월 ${d}일 ${wd}요일`;
}

export function computeStreak(dateStrs, todayStr) {
  const days = new Set((dateStrs || []).filter(Boolean));
  let cursor;
  if (days.has(todayStr)) cursor = todayStr;
  else if (days.has(addDays(todayStr, -1))) cursor = addDays(todayStr, -1);
  else return 0;
  let count = 0;
  while (days.has(cursor)) {
    count += 1;
    cursor = addDays(cursor, -1);
  }
  return count;
}

export function summarize(attempts, todayStr) {
  const list = (attempts || []).filter((a) => a && Number.isFinite(a.score));
  const best = list.reduce((m, a) => Math.max(m, a.score), 0);
  const avg = list.length ? list.reduce((s, a) => s + a.score, 0) / list.length : 0;
  const bestByTier = {};
  for (const t of TIERS) bestByTier[t.id] = bestScoreForTier(list, t.id);
  return {
    total: list.length,
    best,
    average: Math.round(avg * 10) / 10,
    streak: computeStreak(list.map((a) => a.date), todayStr),
    bestByTier,
    todayDone: list.some((a) => a.date === todayStr),
  };
}
