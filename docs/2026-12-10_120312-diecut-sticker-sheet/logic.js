// 스티커 시트 공방 — DOM과 무관한 순수 계산 모듈.
// 브라우저(app.js)와 node 테스트(logic.test.mjs)가 함께 사용한다.

export const PAPER = {
  a4: { id: "a4", label: "A4 (210 × 297 mm)", widthMm: 210, heightMm: 297 },
  letter: { id: "letter", label: "Letter (216 × 279 mm)", widthMm: 215.9, heightMm: 279.4 },
};

export const SHAPES = ["circle", "rounded", "star", "heart", "custom"];

export const DEFAULT_SETTINGS = {
  paper: "a4",
  shape: "circle",
  stickerMm: 50,
  spacingMm: 4,
  borderMm: 3,
  count: 6,
  rotationDeg: 0,
  jitterDeg: 6,
  tolerance: 40,
  bgOn: false,
  cutLines: true,
};

export function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

export function paperDimensions(id) {
  return PAPER[id] || PAPER.a4;
}

export function mmToPx(mm, dpi = 300) {
  return Math.round((num(mm, 0) / 25.4) * num(dpi, 300));
}

export function sheetPixelSize(paperId, dpi = 300) {
  const paper = paperDimensions(paperId);
  return { width: mmToPx(paper.widthMm, dpi), height: mmToPx(paper.heightMm, dpi) };
}

export function mulberry32(seed) {
  let a = Math.floor(num(seed, 1)) >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A4/Letter 한 장에 스티커를 격자로 자동 배치한다.
export function computeLayout(options = {}) {
  const o = options && typeof options === "object" ? options : {};
  const paper = paperDimensions(o.paper);
  const sizeMm = clamp(num(o.stickerSizeMm, 50), 20, 200);
  const spacingMm = clamp(num(o.spacingMm, 4), 0, 40);
  const marginMm = clamp(num(o.marginMm, 8), 0, 30);
  const cell = sizeMm + spacingMm;
  const usableW = Math.max(sizeMm, paper.widthMm - marginMm * 2);
  const usableH = Math.max(sizeMm, paper.heightMm - marginMm * 2);
  const cols = Math.max(1, Math.floor((usableW + spacingMm) / cell));
  const rows = Math.max(1, Math.floor((usableH + spacingMm) / cell));
  const capacity = cols * rows;
  const requested = Math.round(clamp(num(o.count, 6), 1, 60));
  const count = Math.min(requested, capacity);
  const gridW = cols * cell - spacingMm;
  const gridH = rows * cell - spacingMm;
  const startX = (paper.widthMm - gridW) / 2;
  const startY = (paper.heightMm - gridH) / 2;
  const baseRotation = clamp(num(o.rotationDeg, 0), -180, 180);
  const jitter = clamp(num(o.jitterDeg, 0), 0, 45);
  const rand = mulberry32(num(o.seed, 1));
  const stickers = [];
  for (let i = 0; i < count; i += 1) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const shake = jitter > 0 ? (rand() * 2 - 1) * jitter : 0;
    stickers.push({
      xMm: round1(startX + col * cell + sizeMm / 2),
      yMm: round1(startY + row * cell + sizeMm / 2),
      sizeMm: round1(sizeMm),
      rotationDeg: round1(((baseRotation + shake) % 360 + 360) % 360),
    });
  }
  return {
    paper,
    cols,
    rows,
    capacity,
    requested,
    count,
    sizeMm: round1(sizeMm),
    spacingMm: round1(spacingMm),
    marginMm,
    gridW: round1(gridW),
    gridH: round1(gridH),
    stickers,
  };
}

export function sanitizeSettings(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  return {
    paper: PAPER[s.paper] ? s.paper : DEFAULT_SETTINGS.paper,
    shape: SHAPES.includes(s.shape) ? s.shape : DEFAULT_SETTINGS.shape,
    stickerMm: Math.round(clamp(num(s.stickerMm, DEFAULT_SETTINGS.stickerMm), 25, 90)),
    spacingMm: Math.round(clamp(num(s.spacingMm, DEFAULT_SETTINGS.spacingMm), 0, 20)),
    borderMm: Math.round(clamp(num(s.borderMm, DEFAULT_SETTINGS.borderMm), 0, 12)),
    count: Math.round(clamp(num(s.count, DEFAULT_SETTINGS.count), 1, 30)),
    rotationDeg: Math.round(clamp(num(s.rotationDeg, 0), -180, 180)),
    jitterDeg: Math.round(clamp(num(s.jitterDeg, DEFAULT_SETTINGS.jitterDeg), 0, 45)),
    tolerance: Math.round(clamp(num(s.tolerance, DEFAULT_SETTINGS.tolerance), 0, 150)),
    bgOn: Boolean(s.bgOn),
    cutLines: s.cutLines !== false,
  };
}

export function validateProjectName(name) {
  if (typeof name !== "string" || name.trim().length === 0) {
    return { ok: false, error: "프로젝트 이름을 입력해 주세요." };
  }
  const value = name.trim();
  if (value.length > 40) {
    return { ok: false, error: "이름은 40자 이내로 적어 주세요." };
  }
  return { ok: true, value };
}

function sanitizeColor(color) {
  if (!color || typeof color !== "object") return { r: 255, g: 255, b: 255 };
  return {
    r: Math.round(clamp(num(color.r, 255), 0, 255)),
    g: Math.round(clamp(num(color.g, 255), 0, 255)),
    b: Math.round(clamp(num(color.b, 255), 0, 255)),
  };
}

function sanitizePoints(points) {
  if (!Array.isArray(points)) return [];
  const out = [];
  for (const p of points.slice(0, 600)) {
    if (Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) {
      out.push([clamp(p[0], -0.7, 0.7), clamp(p[1], -0.7, 0.7)]);
    }
  }
  return out;
}

export function makeProjectRecord(input = {}) {
  const nameCheck = validateProjectName(input.name);
  if (!nameCheck.ok) return { ok: false, error: nameCheck.error };
  const image = input.imageDataUrl;
  if (typeof image !== "string" || !image.startsWith("data:image/")) {
    return { ok: false, error: "먼저 사진을 넣어 주세요." };
  }
  const createdAt = Number.isFinite(input.createdAt) ? input.createdAt : Date.now();
  const id =
    typeof input.id === "string" && input.id.length > 0
      ? input.id
      : `sheet-${createdAt}-${nameCheck.value.length}`;
  return {
    ok: true,
    project: {
      version: 1,
      id,
      name: nameCheck.value,
      imageDataUrl: image,
      settings: sanitizeSettings(input.settings),
      bgColor: sanitizeColor(input.bgColor),
      customPoints: input.settings && input.settings.shape === "custom" ? sanitizePoints(input.customPoints) : [],
      createdAt,
    },
  };
}

export function parseProjectRecord(raw) {
  let data = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch {
      return { ok: false, error: "저장된 시트를 읽지 못했어요." };
    }
  }
  if (!data || typeof data !== "object") {
    return { ok: false, error: "저장된 시트 형식이 올바르지 않아요." };
  }
  const nameCheck = validateProjectName(data.name);
  if (!nameCheck.ok) return { ok: false, error: nameCheck.error };
  if (typeof data.imageDataUrl !== "string" || !data.imageDataUrl.startsWith("data:image/")) {
    return { ok: false, error: "저장된 사진 데이터가 없어요." };
  }
  return {
    ok: true,
    project: {
      version: 1,
      id: typeof data.id === "string" ? data.id : `sheet-${nameCheck.value.length}`,
      name: nameCheck.value,
      imageDataUrl: data.imageDataUrl,
      settings: sanitizeSettings(data.settings),
      bgColor: sanitizeColor(data.bgColor),
      customPoints: sanitizePoints(data.customPoints),
      createdAt: Number.isFinite(data.createdAt) ? data.createdAt : 0,
    },
  };
}

export function formatFileName(name, paperId = "a4") {
  const base =
    String(name || "스티커-시트")
      .trim()
      .replace(/[\\/:*?"<>|]+/g, "")
      .replace(/\s+/g, "-")
      .slice(0, 40) || "스티커-시트";
  const paper = PAPER[paperId] ? paperId : "a4";
  return `${base}-${paper}-300dpi.png`;
}
