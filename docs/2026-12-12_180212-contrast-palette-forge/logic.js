// Pure color and palette logic for 대비 팔레트 공방.
// No DOM, no storage: everything here is deterministic and testable.

export const TOKENS = [
  { key: "background", label: "배경", role: "페이지 배경" },
  { key: "surface", label: "표면", role: "카드·입력창" },
  { key: "surfaceRaised", label: "떠 있는 표면", role: "모달·메뉴" },
  { key: "text", label: "본문 글자", role: "주요 텍스트" },
  { key: "textMuted", label: "보조 글자", role: "설명 텍스트" },
  { key: "border", label: "테두리", role: "구분선·윤곽" },
  { key: "primary", label: "기본색", role: "브랜드·버튼" },
  { key: "onPrimary", label: "기본색 위 글자", role: "버튼 라벨" },
  { key: "success", label: "성공", role: "완료 상태" },
  { key: "warning", label: "주의", role: "경고 상태" },
  { key: "danger", label: "위험", role: "오류 상태" },
  { key: "focus", label: "포커스", role: "키보드 포커스 링" },
];

export const CONTRAST_PAIRS = [
  { fg: "text", bg: "background", label: "본문 / 배경" },
  { fg: "textMuted", bg: "surface", label: "보조 글자 / 표면" },
  { fg: "onPrimary", bg: "primary", label: "버튼 글자 / 기본색" },
  { fg: "primary", bg: "background", label: "기본색 / 배경" },
  { fg: "success", bg: "surface", label: "성공 / 표면" },
  { fg: "warning", bg: "surface", label: "주의 / 표면" },
  { fg: "danger", bg: "surface", label: "위험 / 표면" },
  { fg: "focus", bg: "background", label: "포커스 / 배경" },
];

export const BRAND_PRESETS = [
  { name: "인디고", value: "#4f46e5" },
  { name: "바다", value: "#0e7490" },
  { name: "숲", value: "#15803d" },
  { name: "석류", value: "#be123c" },
  { name: "호박", value: "#b45309" },
  { name: "보라", value: "#7e22ce" },
];

export const STORAGE_KEY = "contrast-forge:saved:v1";
export const MAX_SAVED = 20;

const MODES = ["light", "dark"];

export function parseHex(input) {
  if (typeof input !== "string") return null;
  let s = input.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(s)) {
    s = s.split("").map((c) => c + c).join("");
  }
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
  return {
    r: parseInt(s.slice(0, 2), 16),
    g: parseInt(s.slice(2, 4), 16),
    b: parseInt(s.slice(4, 6), 16),
  };
}

const clamp255 = (n) => Math.max(0, Math.min(255, Math.round(n)));

export function rgbToHex({ r, g, b }) {
  return (
    "#" +
    [r, g, b]
      .map((n) => clamp255(n).toString(16).padStart(2, "0"))
      .join("")
  );
}

export function normalizeHex(input) {
  const rgb = parseHex(input);
  return rgb ? rgbToHex(rgb) : null;
}

export function validateHex(input) {
  if (typeof input !== "string" || input.trim() === "") {
    return { ok: false, error: "색상 코드를 입력해 주세요. 예: #4f46e5" };
  }
  const value = normalizeHex(input);
  if (!value) {
    return {
      ok: false,
      error: "6자리 16진수 색상 코드가 아닙니다. 예: #4f46e5",
    };
  }
  return { ok: true, value };
}

function channelToLinear(c) {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(input) {
  const rgb = typeof input === "string" ? parseHex(input) : input;
  if (!rgb) return 0;
  return (
    0.2126 * channelToLinear(rgb.r) +
    0.7152 * channelToLinear(rgb.g) +
    0.0722 * channelToLinear(rgb.b)
  );
}

export function contrastRatio(a, b) {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

export function contrastGrade(ratio) {
  if (!Number.isFinite(ratio) || ratio <= 0) {
    return { grade: "미달", level: "fail", ok: false };
  }
  if (ratio >= 7) return { grade: "AAA", level: "aaa", ok: true };
  if (ratio >= 4.5) return { grade: "AA", level: "aa", ok: true };
  if (ratio >= 3) return { grade: "AA 큰 글자", level: "large", ok: true };
  return { grade: "미달", level: "fail", ok: false };
}

export function mix(a, b, t) {
  const ca = parseHex(a);
  const cb = parseHex(b);
  if (!ca || !cb) return null;
  const f = Math.max(0, Math.min(1, Number(t) || 0));
  return rgbToHex({
    r: ca.r + (cb.r - ca.r) * f,
    g: ca.g + (cb.g - ca.g) * f,
    b: ca.b + (cb.b - ca.b) * f,
  });
}

// delta -50..50: negative darkens, positive lightens.
export function shiftColor(hex, delta) {
  const base = normalizeHex(hex);
  if (!base) return null;
  const d = Math.max(-50, Math.min(50, Number(delta) || 0));
  if (d === 0) return base;
  return d < 0
    ? mix(base, "#000000", (-d / 100) * 0.8)
    : mix(base, "#ffffff", (d / 100) * 0.8);
}

export function chooseOnColor(bg) {
  const white = contrastRatio("#ffffff", bg);
  const ink = contrastRatio("#0b0d10", bg);
  return white >= ink ? "#ffffff" : "#0b0d10";
}

export function ensureContrast(fg, bg, target) {
  const start = normalizeHex(fg);
  const back = normalizeHex(bg);
  if (!start || !back) return start;
  let current = start;
  for (let i = 0; i < 80; i++) {
    if (contrastRatio(current, back) >= target) return current;
    const darker = mix(current, "#000000", 0.06);
    const lighter = mix(current, "#ffffff", 0.06);
    current =
      contrastRatio(darker, back) >= contrastRatio(lighter, back)
        ? darker
        : lighter;
  }
  return current;
}

function makeMode(base, mode) {
  if (mode === "light") {
    const background = mix(base, "#ffffff", 0.95);
    const surface = mix(base, "#ffffff", 0.985);
    const raised = "#ffffff";
    const primary = ensureContrast(base, background, 3);
    return {
      background,
      surface,
      surfaceRaised: raised,
      text: ensureContrast(mix(base, "#0b0d10", 0.9), background, 7),
      textMuted: ensureContrast(mix(base, "#0b0d10", 0.62), surface, 4.5),
      border: mix(base, "#ffffff", 0.72),
      primary,
      onPrimary: ensureContrast(chooseOnColor(primary), primary, 4.5),
      success: ensureContrast("#0b7a4b", surface, 4.5),
      warning: ensureContrast("#9a5b00", surface, 4.5),
      danger: ensureContrast("#c0202f", surface, 4.5),
      focus: ensureContrast(primary, background, 3),
    };
  }
  const background = mix(base, "#0b0d10", 0.9);
  const surface = mix(base, "#0b0d10", 0.82);
  const raised = mix(base, "#0b0d10", 0.72);
  const primary = mix(base, "#ffffff", 0.35);
  return {
    background,
    surface,
    surfaceRaised: raised,
    text: ensureContrast(mix(base, "#ffffff", 0.92), background, 7),
    textMuted: ensureContrast(mix(base, "#ffffff", 0.68), surface, 4.5),
    border: mix(base, "#ffffff", 0.3),
    primary,
    onPrimary: ensureContrast(chooseOnColor(primary), primary, 4.5),
    success: ensureContrast("#34d399", surface, 4.5),
    warning: ensureContrast("#fbbf24", surface, 4.5),
    danger: ensureContrast("#f87171", surface, 4.5),
    focus: ensureContrast(primary, background, 3),
  };
}

export function generatePalette(brand) {
  const base = normalizeHex(brand) || "#4f46e5";
  return { light: makeMode(base, "light"), dark: makeMode(base, "dark") };
}

export function applyOverrides(palette, overrides = {}) {
  const out = {};
  for (const mode of MODES) {
    out[mode] = { ...(palette[mode] || {}) };
    const modeOverrides = overrides[mode] || {};
    for (const [key, delta] of Object.entries(modeOverrides)) {
      if (out[mode][key] && Number.isFinite(delta) && delta !== 0) {
        out[mode][key] = shiftColor(out[mode][key], delta) || out[mode][key];
      }
    }
  }
  return out;
}

export function tokenContrasts(tokens, pairs = CONTRAST_PAIRS) {
  return pairs
    .filter((p) => tokens && tokens[p.fg] && tokens[p.bg])
    .map((p) => {
      const ratio = contrastRatio(tokens[p.fg], tokens[p.bg]);
      return { ...p, ratio, ...contrastGrade(ratio) };
    });
}

export function pairsForToken(tokenKey, tokens) {
  return tokenContrasts(tokens).filter(
    (p) => p.fg === tokenKey || p.bg === tokenKey,
  );
}

export function exportCSS(palette, name = "나의 팔레트") {
  const safeName = String(name).replace(/\*\//g, "").replace(/\s+/g, " ").trim();
  const lines = [`/* ${safeName || "나의 팔레트"} — 대비 팔레트 공방 */`, ":root {"];
  for (const t of TOKENS) {
    lines.push(`  --color-${t.key}: ${palette.light[t.key]};`);
  }
  lines.push("}", "", '[data-theme="dark"] {');
  for (const t of TOKENS) {
    lines.push(`  --color-${t.key}: ${palette.dark[t.key]};`);
  }
  lines.push("}", "");
  return lines.join("\n");
}

export function exportJSON(palette, name = "나의 팔레트") {
  return JSON.stringify(
    {
      name: String(name).trim() || "나의 팔레트",
      generator: "대비 팔레트 공방",
      modes: {
        light: { ...palette.light },
        dark: { ...palette.dark },
      },
    },
    null,
    2,
  );
}

export function parseSavedPalettes(raw) {
  let list = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  const result = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== "object") continue;
    const name = typeof item.name === "string" ? item.name.trim() : "";
    const brand = normalizeHex(item.brand);
    if (!name || !brand) continue;
    const light = sanitizeMode(item.light);
    const dark = sanitizeMode(item.dark);
    if (!light || !dark) continue;
    result.push({
      id: typeof item.id === "string" && item.id ? item.id : `saved-${i}`,
      name: name.slice(0, 40),
      brand,
      createdAt: typeof item.createdAt === "string" ? item.createdAt : "",
      light,
      dark,
    });
  }
  return result;
}

function sanitizeMode(mode) {
  if (!mode || typeof mode !== "object") return null;
  const out = {};
  for (const t of TOKENS) {
    const value = normalizeHex(mode[t.key]);
    if (!value) return null;
    out[t.key] = value;
  }
  return out;
}

const CVD_MATRICES = {
  protanopia: [
    [0.567, 0.433, 0],
    [0.558, 0.442, 0],
    [0, 0.242, 0.758],
  ],
  deuteranopia: [
    [0.625, 0.375, 0],
    [0.7, 0.3, 0],
    [0, 0.3, 0.7],
  ],
  tritanopia: [
    [0.95, 0.05, 0],
    [0, 0.433, 0.567],
    [0, 0.475, 0.525],
  ],
};

export function simulateColorblind(hex, type = "deuteranopia") {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  if (type === "none") return rgbToHex(rgb);
  if (type === "achromatopsia") {
    const y = 0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b;
    return rgbToHex({ r: y, g: y, b: y });
  }
  const m = CVD_MATRICES[type] || CVD_MATRICES.deuteranopia;
  return rgbToHex({
    r: m[0][0] * rgb.r + m[0][1] * rgb.g + m[0][2] * rgb.b,
    g: m[1][0] * rgb.r + m[1][1] * rgb.g + m[1][2] * rgb.b,
    b: m[2][0] * rgb.r + m[2][1] * rgb.g + m[2][2] * rgb.b,
  });
}

export function hslToHex(h, s, l) {
  const hue = ((Number(h) % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, Number(s))) / 100;
  const lit = Math.max(0, Math.min(100, Number(l))) / 100;
  const c = (1 - Math.abs(2 * lit - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lit - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return rgbToHex({ r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 });
}
