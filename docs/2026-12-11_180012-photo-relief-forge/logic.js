// Pure geometry, tone and validation helpers for 부조판 공방.
// This module must stay free of DOM and browser APIs so it can be tested in Node.

export const RIM_HEIGHT = 1.2;

export const DEFAULTS = Object.freeze({
  width: 120,
  height: 90,
  baseThickness: 2,
  reliefDepth: 3,
  borderPct: 9,
  borderStyle: "bevel",
  brightness: 0,
  contrast: 110,
  invert: false,
  exportQuality: 144,
});

export const LIMITS = Object.freeze({
  width: { min: 20, max: 300 },
  height: { min: 20, max: 300 },
  baseThickness: { min: 0.6, max: 6 },
  reliefDepth: { min: 0.4, max: 10 },
  borderPct: { min: 3, max: 24 },
  brightness: { min: -100, max: 100 },
  contrast: { min: 50, max: 200 },
});

export const EXPORT_QUALITIES = Object.freeze([96, 144, 200]);

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function clamp01(value) {
  return clamp(value, 0, 1);
}

function toFinite(value, fallback) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function computeGrid(widthMm, heightMm, maxCells = 52) {
  const width = toFinite(widthMm, 120);
  const height = toFinite(heightMm, 90);
  const max = Math.max(8, Math.round(toFinite(maxCells, 52)));
  if (width <= 0 || height <= 0) return { gw: max, gh: max };
  if (width >= height) {
    return { gw: max, gh: Math.max(2, Math.round((max * height) / width)) };
  }
  return { gw: Math.max(2, Math.round((max * width) / height)), gh: max };
}

export function grayFromRgba(rgba) {
  const count = Math.floor(rgba.length / 4);
  const out = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const o = i * 4;
    out[i] = (rgba[o] * 0.2126 + rgba[o + 1] * 0.7152 + rgba[o + 2] * 0.0722) / 255;
  }
  return out;
}

export function applyTone(gray, options = {}) {
  const brightness = toFinite(options.brightness, 0);
  const contrast = toFinite(options.contrast, 100);
  const invert = Boolean(options.invert);
  const boost = (brightness / 100) * 0.5;
  const factor = Math.max(0, contrast) / 100;
  const out = new Float32Array(gray.length);
  for (let i = 0; i < gray.length; i += 1) {
    let value = (gray[i] - 0.5) * factor + 0.5 + boost;
    value = clamp01(value);
    out[i] = invert ? 1 - value : value;
  }
  return out;
}

export function coverCrop(sourceWidth, sourceHeight, targetAspect) {
  if (!(sourceWidth > 0 && sourceHeight > 0 && targetAspect > 0)) {
    return { sx: 0, sy: 0, sw: 0, sh: 0 };
  }
  const sourceAspect = sourceWidth / sourceHeight;
  if (sourceAspect > targetAspect) {
    const sw = sourceHeight * targetAspect;
    return { sx: (sourceWidth - sw) / 2, sy: 0, sw, sh: sourceHeight };
  }
  const sh = sourceWidth / targetAspect;
  return { sx: 0, sy: (sourceHeight - sh) / 2, sw: sourceWidth, sh };
}

// Height of the top surface in millimetres at one grid point.
function topHeightAt(x, y, width, height, margin, settings, value) {
  const inBorder =
    x < margin || x > width - margin || y < margin || y > height - margin;
  if (inBorder && settings.borderStyle === "flat") {
    return settings.baseThickness + settings.reliefDepth + RIM_HEIGHT;
  }
  if (inBorder && settings.borderStyle === "bevel") {
    const distance = Math.min(x, width - x, y, height - y);
    const t = clamp01(distance / margin);
    return settings.baseThickness + (1 - t) * (settings.reliefDepth + RIM_HEIGHT);
  }
  return settings.baseThickness + settings.reliefDepth * clamp01(value);
}

export function buildPlaqueMesh(options) {
  const width = Math.max(0.1, toFinite(options.width, 120));
  const height = Math.max(0.1, toFinite(options.height, 90));
  const baseThickness = Math.max(0, toFinite(options.baseThickness, 2));
  const reliefDepth = Math.max(0, toFinite(options.reliefDepth, 3));
  const borderPct = clamp(toFinite(options.borderPct, 9), 0, 45);
  const borderStyle = options.borderStyle === "flat" ? "flat" : "bevel";
  const gw = Math.max(1, Math.round(toFinite(options.gw, 8)));
  const gh = Math.max(1, Math.round(toFinite(options.gh, 8)));
  const values = options.values;
  const nx = gw + 1;
  const ny = gh + 1;
  const n = nx * ny;
  const margin = Math.min(
    width / 2 - 0.5,
    height / 2 - 0.5,
    (Math.min(width, height) * borderPct) / 100,
  );
  const settings = { baseThickness, reliefDepth, borderStyle };

  const positions = new Float32Array(n * 2 * 3);
  for (let j = 0; j < ny; j += 1) {
    const y = (height * j) / gh;
    for (let i = 0; i < nx; i += 1) {
      const x = (width * i) / gw;
      const value = values ? values[j * nx + i] : 0;
      const z = topHeightAt(x, y, width, height, margin, settings, value);
      const top = (j * nx + i) * 3;
      const bottom = (n + j * nx + i) * 3;
      positions[top] = x;
      positions[top + 1] = y;
      positions[top + 2] = z;
      positions[bottom] = x;
      positions[bottom + 1] = y;
      positions[bottom + 2] = 0;
    }
  }

  const indices = [];
  for (let j = 0; j < gh; j += 1) {
    for (let i = 0; i < gw; i += 1) {
      const a = j * nx + i;
      const b = a + 1;
      const d = a + nx;
      const c = d + 1;
      indices.push(a, b, c, a, c, d);
      const ba = a + n;
      const bb = b + n;
      const bd = d + n;
      const bc = c + n;
      indices.push(ba, bc, bb, ba, bd, bc);
    }
  }

  const perimeter = [];
  for (let i = 0; i <= gw; i += 1) perimeter.push([i, 0]);
  for (let j = 1; j <= gh; j += 1) perimeter.push([gw, j]);
  for (let i = gw - 1; i >= 0; i -= 1) perimeter.push([i, gh]);
  for (let j = gh - 1; j >= 1; j -= 1) perimeter.push([0, j]);
  for (let k = 0; k < perimeter.length; k += 1) {
    const [i1, j1] = perimeter[k];
    const [i2, j2] = perimeter[(k + 1) % perimeter.length];
    const p1 = j1 * nx + i1;
    const p2 = j2 * nx + i2;
    const p1b = p1 + n;
    const p2b = p2 + n;
    indices.push(p1, p2b, p2, p1, p1b, p2b);
  }

  const maxHeight = baseThickness + reliefDepth + RIM_HEIGHT;
  return {
    positions,
    indices: Uint32Array.from(indices),
    vertexCount: n * 2,
    triangleCount: indices.length / 3,
    width,
    height,
    baseThickness,
    reliefDepth,
    maxHeight,
    margin,
    borderStyle,
  };
}

function triangleNormal(positions, ia, ib, ic) {
  const ax = positions[ia * 3];
  const ay = positions[ia * 3 + 1];
  const az = positions[ia * 3 + 2];
  const ux = positions[ib * 3] - ax;
  const uy = positions[ib * 3 + 1] - ay;
  const uz = positions[ib * 3 + 2] - az;
  const vx = positions[ic * 3] - ax;
  const vy = positions[ic * 3 + 1] - ay;
  const vz = positions[ic * 3 + 2] - az;
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const length = Math.hypot(nx, ny, nz);
  if (length === 0) return [0, 0, 0];
  return [nx / length, ny / length, nz / length];
}

export function buildBinaryStl(mesh) {
  const { positions, indices, triangleCount } = mesh;
  const buffer = new ArrayBuffer(84 + triangleCount * 50);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const header = "Bujo Relief Plaque Forge - watertight binary STL";
  for (let i = 0; i < header.length && i < 79; i += 1) {
    bytes[i] = header.charCodeAt(i);
  }
  view.setUint32(80, triangleCount, true);
  let offset = 84;
  for (let t = 0; t < triangleCount; t += 1) {
    const ia = indices[t * 3];
    const ib = indices[t * 3 + 1];
    const ic = indices[t * 3 + 2];
    const normal = triangleNormal(positions, ia, ib, ic);
    for (let k = 0; k < 3; k += 1) {
      view.setFloat32(offset, normal[k], true);
      offset += 4;
    }
    for (const vertex of [ia, ib, ic]) {
      view.setFloat32(offset, positions[vertex * 3], true);
      view.setFloat32(offset + 4, positions[vertex * 3 + 1], true);
      view.setFloat32(offset + 8, positions[vertex * 3 + 2], true);
      offset += 12;
    }
    view.setUint16(offset, 0, true);
    offset += 2;
  }
  return new Uint8Array(buffer);
}

const FIELD_LABELS = {
  width: "가로",
  height: "세로",
  baseThickness: "받침 두께",
  reliefDepth: "부조 깊이",
  borderPct: "테두리 너비",
  brightness: "밝기",
  contrast: "대비",
};

export function validateSettings(input = {}) {
  const errors = {};
  for (const [field, limit] of Object.entries(LIMITS)) {
    const raw = input[field];
    const value = typeof raw === "number" ? raw : Number(raw);
    if (!Number.isFinite(value)) {
      errors[field] = `${FIELD_LABELS[field]} 값을 입력해 주세요.`;
    } else if (value < limit.min || value > limit.max) {
      errors[field] = `${FIELD_LABELS[field]} 값은 ${limit.min}~${limit.max} 사이여야 합니다.`;
    }
  }
  if (!["flat", "bevel"].includes(input.borderStyle)) {
    errors.borderStyle = "테두리 종류를 선택해 주세요.";
  }
  if (!EXPORT_QUALITIES.includes(Number(input.exportQuality))) {
    errors.exportQuality = "내보내기 해상도를 선택해 주세요.";
  }
  return { ok: Object.keys(errors).length === 0, errors };
}

export function normalizeSettings(input = {}) {
  const merged = { ...DEFAULTS, ...input };
  const out = { ...merged };
  for (const [field, limit] of Object.entries(LIMITS)) {
    out[field] = clamp(toFinite(merged[field], DEFAULTS[field]), limit.min, limit.max);
  }
  out.borderStyle = merged.borderStyle === "flat" ? "flat" : "bevel";
  out.invert = Boolean(merged.invert);
  const quality = Number(merged.exportQuality);
  out.exportQuality = EXPORT_QUALITIES.includes(quality) ? quality : DEFAULTS.exportQuality;
  return out;
}

export function validatePresetName(name) {
  if (typeof name !== "string" || name.trim().length === 0) {
    return { ok: false, name: "", error: "프리셋 이름을 입력해 주세요." };
  }
  const trimmed = name.trim();
  if (trimmed.length > 24) {
    return { ok: false, name: "", error: "프리셋 이름은 24자 이내로 입력해 주세요." };
  }
  if (/[\u0000-\u001f]/.test(trimmed)) {
    return { ok: false, name: "", error: "프리셋 이름에 사용할 수 없는 문자가 있습니다." };
  }
  return { ok: true, name: trimmed, error: "" };
}

export function formatSettingsSummary(settings) {
  const s = normalizeSettings(settings);
  return `${Math.round(s.width)}×${Math.round(s.height)}mm · 깊이 ${s.reliefDepth}mm · ${s.borderStyle === "flat" ? "평평한 테두리" : "경사 테두리"}`;
}
