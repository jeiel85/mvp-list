export const ANCHORS = [
  "top-left", "top-center", "top-right",
  "center-left", "center", "center-right",
  "bottom-left", "bottom-center", "bottom-right",
];

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function parsePositiveInt(value, fallback, min = 1, max = 64) {
  const n = Number.parseInt(String(value).trim(), 10);
  if (!Number.isFinite(n)) return fallback;
  return clamp(n, min, max);
}

export function parseNumber(value, fallback, min, max) {
  const n = Number.parseFloat(String(value).trim());
  if (!Number.isFinite(n)) return fallback;
  return clamp(n, min, max);
}

export function computeFrameRects(sheetWidth, sheetHeight, rows, cols) {
  const r = clamp(Math.floor(rows) || 1, 1, 64);
  const c = clamp(Math.floor(cols) || 1, 1, 64);
  const w = Math.max(1, Math.floor(sheetWidth));
  const h = Math.max(1, Math.floor(sheetHeight));
  const rects = [];
  for (let row = 0; row < r; row++) {
    const y0 = Math.floor((row * h) / r);
    const y1 = Math.floor(((row + 1) * h) / r);
    for (let col = 0; col < c; col++) {
      const x0 = Math.floor((col * w) / c);
      const x1 = Math.floor(((col + 1) * w) / c);
      if (x1 > x0 && y1 > y0) {
        rects.push({
          index: rects.length,
          row,
          col,
          x: x0,
          y: y0,
          w: x1 - x0,
          h: y1 - y0,
        });
      }
    }
  }
  return rects;
}

export function findTrimBounds(pixels, width, height, alphaThreshold = 8) {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = pixels[(y * width + x) * 4 + 3];
      if (alpha > alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

function anchorParts(anchor) {
  const parts = String(anchor).split("-");
  const vertical = parts.length > 1 ? parts[0] : "center";
  const horizontal = parts.length > 1 ? parts[1] : parts[0];
  return { vertical, horizontal };
}

export function computeAnchorOffset(frameW, frameH, cellW, cellH, anchor) {
  const { vertical, horizontal } = anchorParts(anchor);
  let x = 0;
  let y = 0;
  if (horizontal === "center") x = (cellW - frameW) / 2;
  if (horizontal === "right") x = cellW - frameW;
  if (vertical === "middle" || vertical === "center") y = (cellH - frameH) / 2;
  if (vertical === "bottom") y = cellH - frameH;
  return { x: Math.round(x), y: Math.round(y) };
}

export function anchorToPivot(anchor) {
  const { vertical, horizontal } = anchorParts(anchor);
  const px = horizontal === "left" ? 0 : horizontal === "right" ? 1 : 0.5;
  const py = vertical === "top" ? 0 : vertical === "bottom" ? 1 : 0.5;
  return { x: px, y: py };
}

export function planAlignment(boundsList, anchor) {
  const widths = boundsList.map((b) => (b ? b.w : 1));
  const heights = boundsList.map((b) => (b ? b.h : 1));
  const cellW = Math.max(1, ...widths);
  const cellH = Math.max(1, ...heights);
  const offsets = boundsList.map((b) =>
    b ? computeAnchorOffset(b.w, b.h, cellW, cellH, anchor) : { x: 0, y: 0 }
  );
  return { cellW, cellH, offsets };
}

export function sampleCornerColor(pixels, width, height) {
  const points = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1],
  ];
  let r = 0;
  let g = 0;
  let b = 0;
  let a = 0;
  for (const [x, y] of points) {
    const i = (y * width + x) * 4;
    r += pixels[i];
    g += pixels[i + 1];
    b += pixels[i + 2];
    a += pixels[i + 3];
  }
  return {
    r: Math.round(r / points.length),
    g: Math.round(g / points.length),
    b: Math.round(b / points.length),
    a: Math.round(a / points.length),
  };
}

export function hexToRgb(hex) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!match) return { r: 0, g: 0, b: 0 };
  const n = Number.parseInt(match[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex(rgb) {
  const part = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0");
  return `#${part(rgb.r)}${part(rgb.g)}${part(rgb.b)}`;
}

export function colorDistanceSq(a, b) {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return dr * dr + dg * dg + db * db;
}

export function removeBackground(pixels, width, height, color, tolerance = 24) {
  const out = new Uint8ClampedArray(pixels);
  const tol = clamp(tolerance, 0, 255);
  const limit = tol * tol;
  for (let i = 0; i < out.length; i += 4) {
    if (out[i + 3] === 0) continue;
    const px = { r: out[i], g: out[i + 1], b: out[i + 2] };
    if (colorDistanceSq(px, color) <= limit) {
      out[i + 3] = 0;
    }
  }
  return out;
}

export function buildPalette(pixels, maxColors = 16, alphaThreshold = 16) {
  const counts = new Map();
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] <= alphaThreshold) continue;
    const key = (pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2];
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, clamp(Math.floor(maxColors) || 1, 1, 256))
    .map(([key, count]) => ({
      r: (key >> 16) & 255,
      g: (key >> 8) & 255,
      b: key & 255,
      count,
    }));
}

export function mapToPalette(pixels, palette, tolerance = 48) {
  const out = new Uint8ClampedArray(pixels);
  if (!palette || palette.length === 0) return out;
  const limit = clamp(tolerance, 0, 255) ** 2;
  for (let i = 0; i < out.length; i += 4) {
    if (out[i + 3] === 0) continue;
    const px = { r: out[i], g: out[i + 1], b: out[i + 2] };
    let best = null;
    let bestDist = Infinity;
    for (const color of palette) {
      const dist = colorDistanceSq(px, color);
      if (dist < bestDist) {
        bestDist = dist;
        best = color;
      }
    }
    if (best && bestDist <= limit) {
      out[i] = best.r;
      out[i + 1] = best.g;
      out[i + 2] = best.b;
    }
  }
  return out;
}

export function composeFrame(sourcePixels, sourceWidth, frameRect, bounds, offset, outW, outH) {
  const out = new Uint8ClampedArray(outW * outH * 4);
  if (!bounds) return out;
  const srcX = frameRect.x + bounds.x;
  const srcY = frameRect.y + bounds.y;
  for (let y = 0; y < bounds.h; y++) {
    const dy = y + offset.y;
    if (dy < 0 || dy >= outH) continue;
    for (let x = 0; x < bounds.w; x++) {
      const dx = x + offset.x;
      if (dx < 0 || dx >= outW) continue;
      const si = ((srcY + y) * sourceWidth + (srcX + x)) * 4;
      const di = (dy * outW + dx) * 4;
      out[di] = sourcePixels[si];
      out[di + 1] = sourcePixels[si + 1];
      out[di + 2] = sourcePixels[si + 2];
      out[di + 3] = sourcePixels[si + 3];
    }
  }
  return out;
}

export function buildFrameMetadata(input) {
  const {
    imageName, sheetWidth, sheetHeight, rows, cols,
    cellWidth, cellHeight, fps, frames, anchor, generatedAt,
  } = input;
  return {
    meta: {
      app: "sprite-sheet-surgeon",
      version: 1,
      image: imageName || "sprite-sheet.png",
      generatedAt: generatedAt || null,
      sheet: { width: sheetWidth, height: sheetHeight, rows, cols, cellWidth, cellHeight },
      fps,
      anchor,
    },
    frames: frames.map((frame, index) => ({
      name: `frame_${String(index).padStart(2, "0")}`,
      index,
      frame: { x: frame.x, y: frame.y, w: frame.w, h: frame.h },
      source: frame.source,
      pivot: frame.pivot,
    })),
  };
}

export function validateSlice(sheetWidth, sheetHeight, rows, cols) {
  const errors = [];
  if (sheetWidth < 1 || sheetHeight < 1) errors.push("이미지 크기를 읽을 수 없습니다.");
  if (rows < 1 || rows > 64) errors.push("행은 1~64 사이여야 합니다.");
  if (cols < 1 || cols > 64) errors.push("열은 1~64 사이여야 합니다.");
  if (!errors.length) {
    const cellW = Math.floor(sheetWidth / cols);
    const cellH = Math.floor(sheetHeight / rows);
    if (cellW < 2 || cellH < 2) errors.push("한 칸이 2px보다 작습니다. 행/열을 줄여 주세요.");
  }
  return errors;
}
