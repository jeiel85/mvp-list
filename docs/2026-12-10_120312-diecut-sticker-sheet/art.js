// 스티커 시트 공방 — 모양·색 계산. 캔버스 없이 순수 함수로만 구성한다.

function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function fitOutline(points) {
  if (!Array.isArray(points) || points.length < 3) return [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p[0]);
    maxX = Math.max(maxX, p[0]);
    minY = Math.min(minY, p[1]);
    maxY = Math.max(maxY, p[1]);
  }
  const span = Math.max(maxX - minX, maxY - minY, 1e-6);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return points.map((p) => [(p[0] - cx) / span, (p[1] - cy) / span]);
}

// 좌표계: 중심 (0,0), 크기 약 -0.5..0.5, y축은 아래로 증가.
export function shapeOutline(kind, customPoints = []) {
  if (kind === "custom") {
    const normalized = normalizePoints(customPoints);
    if (normalized) return normalized;
    return shapeOutline("circle");
  }
  if (kind === "rounded") {
    const pts = [];
    const n = 72;
    const exponent = 5;
    for (let i = 0; i < n; i += 1) {
      const t = (i / n) * Math.PI * 2;
      const c = Math.cos(t);
      const s = Math.sin(t);
      const x = 0.5 * Math.sign(c) * Math.abs(c) ** (2 / exponent);
      const y = 0.5 * Math.sign(s) * Math.abs(s) ** (2 / exponent);
      pts.push([x, y]);
    }
    return pts;
  }
  if (kind === "star") {
    const pts = [];
    for (let i = 0; i < 10; i += 1) {
      const r = i % 2 === 0 ? 0.5 : 0.21;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    return pts;
  }
  if (kind === "heart") {
    const raw = [];
    const n = 80;
    for (let i = 0; i < n; i += 1) {
      const t = (i / n) * Math.PI * 2;
      const x = 16 * Math.sin(t) ** 3;
      const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      raw.push([x, y]);
    }
    return fitOutline(raw);
  }
  const pts = [];
  const n = 72;
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    pts.push([Math.cos(a) * 0.5, Math.sin(a) * 0.5]);
  }
  return pts;
}

export function normalizePoints(points) {
  if (!Array.isArray(points)) return null;
  const clean = points
    .filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
    .map((p) => [Number(p[0]), Number(p[1])]);
  if (clean.length < 3) return null;
  const fitted = fitOutline(clean);
  return fitted.length >= 3 ? fitted : null;
}

export function simplifyPoints(points, minDist = 3) {
  if (!Array.isArray(points)) return [];
  const dist = Math.max(0, num(minDist, 3));
  const out = [];
  for (const p of points) {
    if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) >= dist) {
      out.push([p[0], p[1]]);
    }
  }
  return out;
}

export function scaleOutline(outline, factor) {
  const f = clamp(factor, 0, 1);
  return outline.map(([x, y]) => [x * f, y * f]);
}

export function hexToRgb(hex) {
  if (typeof hex !== "string") return null;
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  };
}

export function rgbToHex(color) {
  if (!color || typeof color !== "object") return "#ffffff";
  const c = (v) => Math.round(clamp(num(v, 255), 0, 255)).toString(16).padStart(2, "0");
  return `#${c(color.r)}${c(color.g)}${c(color.b)}`;
}

export function colorDistance(a, b) {
  if (!a || !b) return Infinity;
  return Math.hypot(num(a.r, 0) - num(b.r, 0), num(a.g, 0) - num(b.g, 0), num(a.b, 0) - num(b.b, 0));
}

// RGBA 픽셀 배열을 복사한 뒤 배경색과 가까운 픽셀의 알파를 0으로 만든다.
export function removeBackgroundPixels(input, target, tolerance = 40) {
  if (!input || typeof input.length !== "number") {
    return { data: new Uint8ClampedArray(0), removed: 0 };
  }
  const data = new Uint8ClampedArray(input);
  const t = clamp(num(tolerance, 40), 0, 255);
  const color = target && typeof target === "object" ? target : { r: 255, g: 255, b: 255 };
  let removed = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const dr = data[i] - num(color.r, 255);
    const dg = data[i + 1] - num(color.g, 255);
    const db = data[i + 2] - num(color.b, 255);
    if (Math.sqrt(dr * dr + dg * dg + db * db) <= t) {
      data[i + 3] = 0;
      removed += 1;
    }
  }
  return { data, removed };
}

// 사진 네 모서리 픽셀을 평균 내 배경색 후보를 고른다.
export function pickBackgroundColor(data, width, height) {
  const w = Math.floor(num(width, 0));
  const h = Math.floor(num(height, 0));
  if (!data || w < 1 || h < 1 || data.length < w * h * 4) {
    return { r: 255, g: 255, b: 255 };
  }
  const points = [
    [0, 0],
    [w - 1, 0],
    [0, h - 1],
    [w - 1, h - 1],
  ];
  let r = 0;
  let g = 0;
  let b = 0;
  for (const [x, y] of points) {
    const i = (y * w + x) * 4;
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
  }
  const n = points.length;
  return { r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n) };
}
