export const DARK_MAX = 42;
export const LIGHT_MIN = 62;
export const VIVID_MIN = 28;
export const COLOR_MATCH_THRESHOLD = 96;
export const MAX_PALETTE = 8;

const NAME_COLORS = {
  빨강: "#e53935", 빨간색: "#e53935", 레드: "#e53935", red: "#e53935",
  주황: "#f57c00", 주황색: "#f57c00", 오렌지: "#f57c00", orange: "#f57c00",
  노랑: "#fdd835", 노란색: "#fdd835", 옐로: "#fdd835", yellow: "#fdd835",
  초록: "#43a047", 초록색: "#43a047", 그린: "#43a047", green: "#43a047", 연두: "#8bc34a", lime: "#8bc34a",
  파랑: "#1e88e5", 파란색: "#1e88e5", 블루: "#1e88e5", blue: "#1e88e5",
  하늘: "#4fc3f7", 하늘색: "#4fc3f7", sky: "#4fc3f7", 남색: "#283593", 네이비: "#283593", navy: "#283593",
  보라: "#8e24aa", 보라색: "#8e24aa", 퍼플: "#8e24aa", purple: "#8e24aa",
  분홍: "#ec407a", 분홍색: "#ec407a", 핑크: "#ec407a", pink: "#ec407a",
  갈색: "#795548", 브라운: "#795548", brown: "#795548",
  회색: "#9e9e9e", 그레이: "#9e9e9e", gray: "#9e9e9e", grey: "#9e9e9e",
  검정: "#111111", 검은색: "#111111", 블랙: "#111111", black: "#111111",
  하양: "#ffffff", 흰색: "#ffffff", 화이트: "#ffffff", white: "#ffffff",
  청록: "#00897b", 청록색: "#00897b", 틸: "#00897b", teal: "#00897b",
  민트: "#4db6ac", mint: "#4db6ac", 베이지: "#e8dcc8", beige: "#e8dcc8",
};

const BRIGHTNESS = {
  dark: "dark", 어두운: "dark", 어둡게: "dark", 어둠: "dark", 다크: "dark",
  light: "light", bright: "light", 밝은: "light", 밝게: "light", 라이트: "light",
  mid: "mid", medium: "mid", 중간: "mid",
};
const ORIENTATION = {
  wide: "wide", landscape: "wide", 가로: "wide", 가로형: "wide", 와이드: "wide",
  tall: "tall", portrait: "tall", 세로: "tall", 세로형: "tall",
  square: "square", 정사각: "square", 정사각형: "square", 스퀘어: "square",
};
const MOOD = {
  vivid: "vivid", colorful: "vivid", 선명한: "vivid", 선명: "vivid", 비비드: "vivid", 화려한: "vivid",
  muted: "muted", 차분한: "muted", 차분: "muted", 은은한: "muted", 뮤트: "muted",
};

const BIN_CENTERS = Array.from({ length: 64 }, (_, i) => {
  const r = i >> 4;
  const g = (i >> 2) & 3;
  const b = i & 3;
  return { r: r * 64 + 32, g: g * 64 + 32, b: b * 64 + 32 };
});

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function hexToRgb(hex) {
  if (typeof hex !== "string") return null;
  const s = hex.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(s)) {
    return {
      r: parseInt(s[0] + s[0], 16),
      g: parseInt(s[1] + s[1], 16),
      b: parseInt(s[2] + s[2], 16),
    };
  }
  if (/^[0-9a-f]{6}$/i.test(s)) {
    return {
      r: parseInt(s.slice(0, 2), 16),
      g: parseInt(s.slice(2, 4), 16),
      b: parseInt(s.slice(4, 6), 16),
    };
  }
  return null;
}

export function rgbToHex(r, g, b) {
  const part = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`;
}

export function colorDistance(a, b) {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

export function parseColorName(token) {
  const key = String(token || "").trim().toLowerCase();
  const hex = NAME_COLORS[key];
  if (!hex) return null;
  const rgb = hexToRgb(hex);
  return { ...rgb, hex: rgbToHex(rgb.r, rgb.g, rgb.b) };
}

export function parseColorToken(token) {
  const raw = String(token || "").trim();
  if (!raw) return null;
  if (/^#?[0-9a-f]{3}$/i.test(raw) || /^#?[0-9a-f]{6}$/i.test(raw)) {
    const rgb = hexToRgb(raw.startsWith("#") ? raw : "#" + raw);
    if (rgb) return { ...rgb, hex: rgbToHex(rgb.r, rgb.g, rgb.b) };
  }
  return parseColorName(raw);
}

export function parseQuery(input) {
  const parsed = {
    raw: String(input || "").trim(),
    colors: [],
    excludeColors: [],
    wantBrightness: [],
    excludeBrightness: [],
    wantOrientation: [],
    excludeOrientation: [],
    wantMood: [],
    excludeMood: [],
    unknown: [],
  };
  const tokens = parsed.raw.split(/\s+/).filter(Boolean);
  const seen = new Set();
  for (const original of tokens) {
    const excluded = original.startsWith("-") && original.length > 1;
    const token = (excluded ? original.slice(1) : original).toLowerCase();
    const key = (excluded ? "-" : "+") + token;
    if (seen.has(key)) continue;
    seen.add(key);
    const color = parseColorToken(token);
    if (color) {
      (excluded ? parsed.excludeColors : parsed.colors).push({ ...color, raw: original });
      continue;
    }
    if (BRIGHTNESS[token]) {
      (excluded ? parsed.excludeBrightness : parsed.wantBrightness).push(BRIGHTNESS[token]);
      continue;
    }
    if (ORIENTATION[token]) {
      (excluded ? parsed.excludeOrientation : parsed.wantOrientation).push(ORIENTATION[token]);
      continue;
    }
    if (MOOD[token]) {
      (excluded ? parsed.excludeMood : parsed.wantMood).push(MOOD[token]);
      continue;
    }
    parsed.unknown.push(original);
  }
  return parsed;
}

export function classifyOrientation(width, height) {
  if (!width || !height) return "square";
  const ratio = width / height;
  if (ratio >= 1.2) return "wide";
  if (ratio <= 1 / 1.2) return "tall";
  return "square";
}

export function brightnessLevel(brightness) {
  if (brightness < DARK_MAX) return "dark";
  if (brightness > LIGHT_MIN) return "light";
  return "mid";
}

export function moodLevel(colorfulness) {
  return colorfulness >= VIVID_MIN ? "vivid" : "muted";
}

export function analyzePixels(rgba, width, height) {
  const totalPixels = width * height;
  const hist = new Array(64).fill(0);
  const sums = Array.from({ length: 64 }, () => ({ r: 0, g: 0, b: 0, n: 0 }));
  let count = 0;
  let lumaSum = 0;
  let chromaSum = 0;
  for (let i = 0; i < totalPixels; i++) {
    const o = i * 4;
    const a = rgba[o + 3];
    if (a < 16) continue;
    const r = rgba[o];
    const g = rgba[o + 1];
    const b = rgba[o + 2];
    count++;
    lumaSum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
    chromaSum += Math.max(r, g, b) - Math.min(r, g, b);
    const bin = ((r >> 6) << 4) | ((g >> 6) << 2) | (b >> 6);
    hist[bin]++;
    const s = sums[bin];
    s.r += r; s.g += g; s.b += b; s.n++;
  }
  if (count === 0) {
    return {
      width, height,
      stats: { brightness: 100, colorfulness: 0 },
      palette: [{ hex: "#ffffff", r: 255, g: 255, b: 255, weight: 1 }],
      histogram: hist.map(() => 0),
      orientation: classifyOrientation(width, height),
    };
  }
  const palette = sums
    .map((s, bin) => ({ bin, ...s, weight: s.n / count }))
    .filter((s) => s.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, MAX_PALETTE)
    .map((s) => {
      const r = Math.round(s.r / s.n);
      const g = Math.round(s.g / s.n);
      const b = Math.round(s.b / s.n);
      return { r, g, b, hex: rgbToHex(r, g, b), weight: Math.round(s.weight * 1000) / 1000 };
    });
  const brightness = Math.round((lumaSum / count / 255) * 1000) / 10;
  const colorfulness = Math.round((chromaSum / count / 255) * 1000) / 10;
  return {
    width, height,
    stats: { brightness, colorfulness },
    palette,
    histogram: hist.map((n) => n / count),
    orientation: classifyOrientation(width, height),
  };
}

function nearestDistance(color, palette) {
  let best = Infinity;
  for (const swatch of palette || []) {
    const d = colorDistance(color, swatch);
    if (d < best) best = d;
  }
  return best;
}

function matchesColor(color, image) {
  const palette = image.palette || [];
  if (!palette.length) return false;
  return nearestDistance(color, palette) <= COLOR_MATCH_THRESHOLD;
}

export function matchesQuery(image, parsed) {
  const stats = image.stats || { brightness: 0, colorfulness: 0 };
  const orientation = image.orientation || classifyOrientation(image.width, image.height);
  const bright = brightnessLevel(stats.brightness);
  const mood = moodLevel(stats.colorfulness);
  for (const c of parsed.colors) if (!matchesColor(c, image)) return false;
  for (const c of parsed.excludeColors) if (matchesColor(c, image)) return false;
  for (const b of parsed.wantBrightness) if (bright !== b) return false;
  for (const b of parsed.excludeBrightness) if (bright === b) return false;
  for (const o of parsed.wantOrientation) if (orientation !== o) return false;
  for (const o of parsed.excludeOrientation) if (orientation === o) return false;
  for (const m of parsed.wantMood) if (mood !== m) return false;
  for (const m of parsed.excludeMood) if (mood === m) return false;
  return true;
}

export function queryRelevance(image, parsed) {
  if (!parsed.colors.length) return 0;
  let sum = 0;
  for (const c of parsed.colors) {
    const d = nearestDistance(c, image.palette || []);
    sum += 1 - Math.min(d, 441.67) / 441.67;
  }
  return sum / parsed.colors.length;
}

export function queryHistogram(colors) {
  const out = new Array(64).fill(0);
  const list = colors || [];
  if (!list.length) return out;
  for (const color of list) {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < 64; i++) {
      const d = colorDistance(color, BIN_CENTERS[i]);
      if (d < bestD) { bestD = d; best = i; }
    }
    out[best] += 1 / list.length;
  }
  return out;
}

function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function paletteSimilarity(image, colors) {
  if (!image.histogram || !colors || !colors.length) return 0;
  const qHist = queryHistogram(colors);
  const histScore = cosine(image.histogram, qHist);
  const palette = image.palette || [];
  let palScore = 0;
  if (palette.length) {
    let sum = 0;
    for (const c of colors) {
      const d = nearestDistance(c, palette);
      sum += 1 - Math.min(d, 441.67) / 441.67;
    }
    palScore = sum / colors.length;
  }
  const score = 100 * (0.55 * histScore + 0.45 * palScore);
  return clamp(Math.round(score), 0, 100);
}

export function imageSimilarity(a, b) {
  const histScore = cosine(a.histogram || [], b.histogram || []);
  const palette = b.palette || [];
  let palScore = 0;
  const swatches = a.palette || [];
  if (palette.length && swatches.length) {
    let sum = 0, weightSum = 0;
    for (const s of swatches) {
      const w = typeof s.weight === "number" ? s.weight : 1;
      sum += w * (1 - Math.min(nearestDistance(s, palette), 441.67) / 441.67);
      weightSum += w;
    }
    palScore = weightSum ? sum / weightSum : 0;
  }
  const brightnessA = a.stats ? a.stats.brightness : 50;
  const brightnessB = b.stats ? b.stats.brightness : 50;
  const brightScore = 1 - Math.abs(brightnessA - brightnessB) / 100;
  return clamp(Math.round(100 * (0.45 * histScore + 0.35 * palScore + 0.2 * brightScore)), 0, 100);
}

export function searchLibrary(images, queryText, paletteColors = null) {
  const parsed = parseQuery(queryText);
  const paletteActive = Array.isArray(paletteColors) && paletteColors.length > 0;
  const results = [];
  for (const image of images || []) {
    if (!matchesQuery(image, parsed)) continue;
    let score = 0;
    if (paletteActive) {
      score = paletteSimilarity(image, paletteColors);
    } else if (parsed.colors.length) {
      score = Math.round(queryRelevance(image, parsed) * 100);
    }
    results.push({ image, score });
  }
  results.sort((a, b) => {
    if (paletteActive || parsed.colors.length) {
      if (b.score !== a.score) return b.score - a.score;
    }
    return (b.image.addedAt || 0) - (a.image.addedAt || 0);
  });
  return { parsed, paletteActive, results };
}

export function nearestLookalikes(target, images, limit = 5) {
  return (images || [])
    .filter((img) => img.id !== target.id)
    .map((img) => ({ image: img, score: imageSimilarity(target, img) }))
    .sort((a, b) => b.score - a.score || (b.image.addedAt || 0) - (a.image.addedAt || 0))
    .slice(0, limit);
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function contactSheetLayout(count, opts = {}) {
  const width = opts.width || 1240;
  const pad = opts.pad || 40;
  const gap = opts.gap || 20;
  const thumbH = opts.thumbH || 168;
  const infoH = opts.infoH || 92;
  const headerH = opts.headerH || 118;
  const footerH = opts.footerH || 54;
  const n = Math.max(1, count || 0);
  const cols = opts.cols || (n >= 9 ? 4 : n >= 4 ? 3 : n >= 2 ? 2 : 1);
  const rows = Math.ceil(n / cols);
  const cardW = (width - pad * 2 - gap * (cols - 1)) / cols;
  const cardH = thumbH + infoH;
  const height = Math.round(headerH + rows * cardH + (rows - 1) * gap + pad + footerH);
  const cells = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    cells.push({
      x: pad + col * (cardW + gap),
      y: headerH + row * (cardH + gap),
      w: cardW,
      h: cardH,
      thumbH,
      infoH,
    });
  }
  return { width, height, cols, rows, pad, gap, headerH, footerH, thumbH, infoH, cells };
}
