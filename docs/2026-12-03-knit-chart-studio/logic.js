import { isHangulSyllable } from "./hangul.js";

export const LIMITS = {
  textMax: 24,
  colsMin: 16,
  colsMax: 120,
  letterMin: 6,
  letterMax: 32,
  paletteMin: 2,
  paletteMax: 6,
};

export const GAUGES = [
  { id: "lace", name: "가는 실 · 10cm에 28코/36단", stitches: 28, rows: 36 },
  { id: "dk", name: "중간 굵기 · 10cm에 22코/30단", stitches: 22, rows: 30 },
  { id: "worsted", name: "울 혼방 · 10cm에 20코/26단", stitches: 20, rows: 26 },
  { id: "bulky", name: "굵은 실 · 10cm에 14코/20단", stitches: 14, rows: 20 },
];

export const CROSS_COUNTS = [11, 14, 16, 18];

export function crossCountGauge(count) {
  const safe = clampInt(count, 6, 32, 14);
  const per10 = (safe / 2.54) * 10;
  return {
    id: `aida-${safe}`,
    name: `${safe}카운트 아이다 · 1인치에 ${safe}코`,
    stitches: per10,
    rows: per10,
    count: safe,
    kind: "cross",
  };
}

export const CROSS_GAUGES = CROSS_COUNTS.map((count) => crossCountGauge(count));

export function resolveGauge(options = {}) {
  const mode = options.mode === "cross" ? "cross" : "knit";
  const custom = options.custom || {};
  if (options.gaugeId === "custom") {
    if (mode === "cross") {
      const count = clampInt(custom.count, 6, 32, 14);
      return { ...crossCountGauge(count), id: "custom", name: `직접 입력 · ${count}카운트` };
    }
    const stitches = clampInt(custom.stitches, 4, 80, 22);
    const rows = clampInt(custom.rows, 4, 80, 30);
    return {
      id: "custom",
      name: `직접 입력 · 10cm에 ${stitches}코/${rows}단`,
      stitches,
      rows,
      kind: "knit",
    };
  }
  const list = mode === "cross" ? CROSS_GAUGES : GAUGES;
  const found = list.find((gauge) => gauge.id === options.gaugeId);
  if (found) return found;
  return mode === "cross" ? CROSS_GAUGES[1] : GAUGES[1];
}

export const PALETTE_PRESETS = [
  {
    id: "forest",
    name: "숲",
    colors: [
      { hex: "#f3ead8", name: "아이보리" },
      { hex: "#3e5f4a", name: "이끼" },
      { hex: "#7f9a6f", name: "세이지" },
      { hex: "#c38154", name: "도토리" },
    ],
  },
  {
    id: "sunset",
    name: "노을",
    colors: [
      { hex: "#fdf1e3", name: "크림" },
      { hex: "#b5483f", name: "적갈" },
      { hex: "#e08357", name: "살구" },
      { hex: "#3f5060", name: "먹청" },
    ],
  },
  {
    id: "ocean",
    name: "바다",
    colors: [
      { hex: "#f2f5f4", name: "거품" },
      { hex: "#1f5f73", name: "심해" },
      { hex: "#4f97a8", name: "파도" },
      { hex: "#d3a65a", name: "모래" },
    ],
  },
  {
    id: "ink",
    name: "먹",
    colors: [
      { hex: "#f7f4ec", name: "한지" },
      { hex: "#24211d", name: "먹" },
    ],
  },
];

export function clampInt(value, min, max, fallback) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function isSupportedChar(char) {
  const code = char.codePointAt(0);
  return isHangulSyllable(char) || (code >= 0x20 && code <= 0x7e);
}

export function validateText(raw) {
  const text = String(raw ?? "").replace(/\s+/g, " ").trim();
  const chars = Array.from(text);
  if (chars.length === 0) {
    return { ok: false, text: "", message: "문구를 입력해 주세요." };
  }
  if (chars.length > LIMITS.textMax) {
    return {
      ok: false,
      text,
      message: `문구는 ${LIMITS.textMax}자 이내로 입력해 주세요. (지금 ${chars.length}자)`,
    };
  }
  const unsupported = chars.find((char) => !isSupportedChar(char));
  if (unsupported) {
    return {
      ok: false,
      text,
      message: `지원하지 않는 글자 ‘${unsupported}’가 있어요. 한글, 영문, 숫자, 기본 문장부호만 넣어 주세요.`,
    };
  }
  return { ok: true, text, message: "" };
}

export function emptyBitmap(rows, cols) {
  return Array.from({ length: Math.max(0, rows) }, () =>
    Array(Math.max(0, cols)).fill(0),
  );
}

export function cropBitmap(bitmap) {
  if (!Array.isArray(bitmap) || bitmap.length === 0) return [];
  let top = bitmap.length;
  let bottom = -1;
  let left = Infinity;
  let right = -1;
  for (let y = 0; y < bitmap.length; y++) {
    const row = bitmap[y] || [];
    for (let x = 0; x < row.length; x++) {
      if (row[x]) {
        if (y < top) top = y;
        if (y > bottom) bottom = y;
        if (x < left) left = x;
        if (x > right) right = x;
      }
    }
  }
  if (bottom < 0) return [];
  const out = [];
  for (let y = top; y <= bottom; y++) {
    out.push((bitmap[y] || []).slice(left, right + 1).map((v) => (v ? 1 : 0)));
  }
  return out;
}

export function scaleBitmap(bitmap, targetW, targetH) {
  const h = bitmap.length;
  const w = h ? bitmap[0].length : 0;
  const tw = clampInt(targetW, 1, 500, 1);
  const th = clampInt(targetH, 1, 500, 1);
  if (!w || !h) return [];
  const out = emptyBitmap(th, tw);
  for (let y = 0; y < th; y++) {
    const sy = Math.min(h - 1, Math.floor((y * h) / th));
    for (let x = 0; x < tw; x++) {
      const sx = Math.min(w - 1, Math.floor((x * w) / tw));
      out[y][x] = bitmap[sy][sx] ? 1 : 0;
    }
  }
  return out;
}

export function resampleBitmap(bitmap, targetW, targetH, threshold = 0.3) {
  const h = bitmap.length;
  const w = h ? bitmap[0].length : 0;
  const tw = clampInt(targetW, 1, 500, 1);
  const th = clampInt(targetH, 1, 500, 1);
  if (!w || !h) return [];
  const out = emptyBitmap(th, tw);
  for (let y = 0; y < th; y++) {
    const sy0 = Math.floor((y * h) / th);
    const sy1 = Math.max(sy0 + 1, Math.ceil(((y + 1) * h) / th));
    for (let x = 0; x < tw; x++) {
      const sx0 = Math.floor((x * w) / tw);
      const sx1 = Math.max(sx0 + 1, Math.ceil(((x + 1) * w) / tw));
      let ink = 0;
      let total = 0;
      for (let sy = sy0; sy < sy1 && sy < h; sy++) {
        for (let sx = sx0; sx < sx1 && sx < w; sx++) {
          total += 1;
          if (bitmap[sy][sx]) ink += 1;
        }
      }
      out[y][x] = total > 0 && ink / total >= threshold ? 1 : 0;
    }
  }
  return out;
}

export function layoutChart(bitmap, options = {}) {
  const cols = clampInt(options.cols, LIMITS.colsMin, LIMITS.colsMax, 48);
  const letterHeight = clampInt(
    options.letterHeight,
    LIMITS.letterMin,
    LIMITS.letterMax,
    12,
  );
  const padding = clampInt(options.padding ?? 2, 0, 6, 2);
  const cropped = cropBitmap(bitmap);
  if (!cropped.length) {
    return {
      ok: false,
      cells: [],
      rows: 0,
      cols,
      motifW: 0,
      motifH: 0,
      message: "글자를 도안으로 바꾸지 못했어요. 다른 문구를 써 보세요.",
    };
  }
  const sourceW = cropped[0].length;
  const sourceH = cropped.length;
  const maxW = Math.max(1, cols - padding * 2);
  let motifH = letterHeight;
  let motifW = Math.max(1, Math.round((sourceW * letterHeight) / sourceH));
  if (motifW > maxW) {
    motifW = maxW;
    motifH = Math.max(1, Math.round((sourceH * maxW) / sourceW));
  }
  const scaled = resampleBitmap(cropped, motifW, motifH, 0.24);
  const rows = motifH + padding * 2;
  const cells = emptyBitmap(rows, cols);
  const x0 = Math.floor((cols - motifW) / 2);
  for (let y = 0; y < motifH; y++) {
    for (let x = 0; x < motifW; x++) {
      cells[y + padding][x + x0] = scaled[y][x];
    }
  }
  return {
    ok: true,
    cells,
    rows,
    cols,
    motifW,
    motifH,
    x: x0,
    y: padding,
    message: "",
  };
}

export function colorName(color, index) {
  if (color && typeof color.name === "string" && color.name.trim()) {
    return color.name.trim();
  }
  return index === 0 ? "배경" : `색 ${index + 1}`;
}

export function colorize(cells, colors) {
  const palette = Array.isArray(colors) && colors.length >= 2
    ? colors
    : PALETTE_PRESETS[0].colors.slice(0, 2);
  const rows = cells.length;
  const cols = rows ? cells[0].length : 0;
  const bands = Math.max(1, palette.length - 1);
  let minRow = rows;
  let maxRow = -1;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (cells[y][x]) {
        if (y < minRow) minRow = y;
        if (y > maxRow) maxRow = y;
      }
    }
  }
  const span = maxRow >= minRow ? maxRow - minRow + 1 : 1;
  const out = emptyBitmap(rows, cols);
  const counts = Array(palette.length).fill(0);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      let index = 0;
      if (cells[y][x]) {
        const band = Math.min(
          bands - 1,
          Math.floor(((y - minRow) * bands) / span),
        );
        index = 1 + Math.max(0, band);
      }
      out[y][x] = index;
      counts[index] += 1;
    }
  }
  return { cells: out, counts, rows, cols };
}

export function rowRuns(row) {
  const runs = [];
  for (const value of row) {
    const colorIndex = Number.isInteger(value) ? value : 0;
    const last = runs[runs.length - 1];
    if (last && last.colorIndex === colorIndex) last.length += 1;
    else runs.push({ colorIndex, length: 1 });
  }
  return runs;
}

export function buildInstructions(cells, colors, mode = "knit") {
  if (!cells.length) return [];
  const rows = cells.length;
  const result = [];
  for (let step = 0; step < rows; step++) {
    const sourceRow = mode === "knit" ? rows - 1 - step : step;
    const row = mode === "knit" ? [...cells[sourceRow]].reverse() : cells[sourceRow];
    const runs = rowRuns(row);
    const parts = runs.map(
      (run) =>
        `${run.length}코 ${colorName(colors[run.colorIndex], run.colorIndex)}`,
    );
    result.push({
      row: step + 1,
      runs,
      text: `${step + 1}단: ${parts.join(" · ")}`,
    });
  }
  return result;
}

export function round1(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 10) / 10;
}

export function round2(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

export function estimateYarn(cells, colors, gauge, mode = "knit", options = {}) {
  const rows = Array.isArray(cells) ? cells.length : 0;
  const cols = rows ? cells[0].length : 0;
  const palette = Array.isArray(colors) ? colors : [];
  const safeGauge = gauge && gauge.stitches > 0 && gauge.rows > 0
    ? gauge
    : GAUGES[1];
  const strands = clampInt(options.strands ?? 2, 1, 3, 2);
  const allowance = clampInt(options.allowance ?? 0, 0, 50, 0);
  let cmPerStitch;
  if (mode === "cross") {
    const count = safeGauge.count > 0
      ? safeGauge.count
      : (safeGauge.stitches / 10) * 2.54;
    const cellCm = 2.54 / Math.max(1, count);
    cmPerStitch = 2 * Math.SQRT2 * cellCm * 1.15 * strands;
  } else {
    cmPerStitch = 4 * (10 / safeGauge.stitches);
  }
  const counts = palette.map(() => 0);
  for (const row of cells) {
    for (const value of row) {
      if (counts[value] === undefined) counts[value] = 0;
      counts[value] += 1;
    }
  }
  const totalStitches = rows * cols;
  const factor = 1 + allowance / 100;
  return {
    cmPerStitch: round2(cmPerStitch),
    counts,
    perColorMeters: counts.map((n) => round2((n * cmPerStitch * factor) / 100)),
    totalMeters: round2((totalStitches * cmPerStitch * factor) / 100),
    baseTotalMeters: round2((totalStitches * cmPerStitch) / 100),
    allowancePercent: allowance,
    strands,
  };
}

export function computeStats(cells, colors, gauge) {
  const rows = cells.length;
  const cols = rows ? cells[0].length : 0;
  const safeGauge = gauge && gauge.stitches > 0 && gauge.rows > 0
    ? gauge
    : GAUGES[1];
  const counts = (colors || []).map(() => 0);
  for (const row of cells) {
    for (const value of row) {
      if (counts[value] === undefined) counts[value] = 0;
      counts[value] += 1;
    }
  }
  return {
    rows,
    cols,
    totalStitches: rows * cols,
    counts,
    widthCm: round1((cols / safeGauge.stitches) * 10),
    heightCm: round1((rows / safeGauge.rows) * 10),
  };
}

export function createProject(state, id, nowIso) {
  const mode = state.mode === "cross" ? "cross" : "knit";
  const custom = state.customGauge || state.custom || {};
  const knownGauge = mode === "cross"
    ? CROSS_GAUGES.some((g) => g.id === state.gaugeId)
    : GAUGES.some((g) => g.id === state.gaugeId);
  const gaugeId = state.gaugeId === "custom" || knownGauge
    ? state.gaugeId
    : mode === "cross"
      ? "aida-14"
      : "dk";
  return {
    id: String(id),
    name: String(state.name || "").trim() || String(state.text || "").trim(),
    savedAt: String(nowIso),
    text: String(state.text || ""),
    cols: clampInt(state.cols, LIMITS.colsMin, LIMITS.colsMax, 48),
    letterHeight: clampInt(
      state.letterHeight,
      LIMITS.letterMin,
      LIMITS.letterMax,
      12,
    ),
    mode,
    gaugeId,
    strands: clampInt(state.strands, 1, 3, 2),
    allowance: clampInt(state.allowance, 10, 20, 10),
    customGauge: {
      stitches: clampInt(custom.stitches, 4, 80, 22),
      rows: clampInt(custom.rows, 4, 80, 30),
      count: clampInt(custom.count, 6, 32, 14),
    },
    palette: (Array.isArray(state.palette) ? state.palette : []).map((c) => ({
      hex: String(c.hex || "#000000"),
      name: String(c.name || ""),
    })),
  };
}

export function projectGaugeLabel(project) {
  if (!project) return "";
  const mode = project.mode === "cross" ? "cross" : "knit";
  const gauge = resolveGauge({
    mode,
    gaugeId: project.gaugeId,
    custom: project.customGauge || {},
  });
  if (mode === "cross") {
    const strands = clampInt(project.strands, 1, 3, 2);
    return `${gauge.name} · ${strands}가닥`;
  }
  return gauge.name;
}

export function addProject(list, project, limit = 24) {
  const clean = (Array.isArray(list) ? list : []).filter(
    (p) => p && typeof p.id === "string",
  );
  return [project, ...clean.filter((p) => p.id !== project.id)].slice(
    0,
    Math.max(1, limit),
  );
}

export function removeProject(list, id) {
  return (Array.isArray(list) ? list : []).filter((p) => p && p.id !== id);
}

export function parseProjects(raw) {
  if (typeof raw !== "string" || !raw) return [];
  try {
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data
      .filter(
        (p) =>
          p &&
          typeof p.id === "string" &&
          typeof p.text === "string" &&
          typeof p.name === "string" &&
          Array.isArray(p.palette) &&
          p.palette.length >= 2,
      )
      .slice(0, 24);
  } catch {
    return [];
  }
}
