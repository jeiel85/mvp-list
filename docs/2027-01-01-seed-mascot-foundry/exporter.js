// Canvas PNG export helpers (browser-side, no network).
import { GRID, IDLE_FRAMES, renderPixels } from "./render.js";

export const SHEET_CELL = 80;

export function drawGridToCanvas(ctx, state, frame, scale, offsetX = 0, offsetY = 0) {
  const px = renderPixels(state, frame);
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const i = (y * GRID + x) * 4;
      if (!px[i + 3]) continue;
      ctx.fillStyle = `rgb(${px[i]},${px[i + 1]},${px[i + 2]})`;
      ctx.fillRect(offsetX + x * scale, offsetY + y * scale, scale, scale);
    }
  }
}

export function safeFileName(text) {
  const base = String(text).replace(/[^0-9A-Za-z가-힣]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24);
  return base || "mascot";
}

function canvasToBlob(canvas) {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob || null), "image/png");
    } catch {
      resolve(null);
    }
  });
}

export function renderPngBlob(state, size) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);
  drawGridToCanvas(ctx, state, 0, size / GRID);
  return canvasToBlob(canvas);
}

export function renderSheetBlob(state, cell = SHEET_CELL) {
  const canvas = document.createElement("canvas");
  canvas.width = cell * IDLE_FRAMES;
  canvas.height = cell;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);
  for (let f = 0; f < IDLE_FRAMES; f++) {
    drawGridToCanvas(ctx, state, f, cell / GRID, f * cell, 0);
  }
  return canvasToBlob(canvas);
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
