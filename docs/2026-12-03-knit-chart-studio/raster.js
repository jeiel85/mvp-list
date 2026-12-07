import { drawHangul, isHangulSyllable } from "./hangul.js";

const ASCII_FONT =
  '700 72px "DejaVu Sans", "Liberation Sans", Arial, sans-serif';

const MONO_STACK =
  '500 11px "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';

export function rasterizeText(text) {
  const source = String(text ?? "").trim();
  if (!source) return [];
  const chars = Array.from(source);
  const size = 96;
  const pad = 16;
  const probe = document.createElement("canvas").getContext("2d");
  const items = [];
  let totalWidth = pad * 2;
  for (const char of chars) {
    if (char === " ") {
      items.push({ char, width: size * 0.4, type: "space" });
      totalWidth += size * 0.4;
    } else if (isHangulSyllable(char)) {
      items.push({ char, width: size, type: "hangul" });
      totalWidth += size;
    } else {
      let width = size * 0.55;
      if (probe) {
        probe.font = ASCII_FONT;
        width = Math.max(size * 0.3, probe.measureText(char).width);
      }
      items.push({ char, width: width + size * 0.08, type: "ascii" });
      totalWidth += width + size * 0.08;
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(32, Math.ceil(totalWidth));
  canvas.height = size + pad * 2;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [];
  ctx.fillStyle = "#000000";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  let cursor = pad;
  for (const item of items) {
    if (item.type === "hangul") {
      drawHangul(ctx, item.char, cursor, pad, size);
    } else if (item.type === "ascii") {
      ctx.font = ASCII_FONT;
      ctx.fillText(item.char, cursor + size * 0.03, pad + size * 0.52);
    }
    cursor += item.width;
  }

  const width = canvas.width;
  const height = canvas.height;
  const data = ctx.getImageData(0, 0, width, height).data;
  const bitmap = [];
  for (let y = 0; y < height; y++) {
    const row = [];
    for (let x = 0; x < width; x++) {
      const alpha = data[(y * width + x) * 4 + 3];
      row.push(alpha >= 96 ? 1 : 0);
    }
    bitmap.push(row);
  }
  return bitmap;
}

function fillCell(ctx, x, y, size, hex) {
  ctx.fillStyle = hex || "#eeeeee";
  ctx.fillRect(x, y, size, size);
}

export function drawChart(canvas, cells, colors, options = {}) {
  if (!canvas) return null;
  const rows = cells.length;
  const cols = rows ? cells[0].length : 0;
  const cell = Math.max(4, Math.min(48, Number(options.cell) || 16));
  const mode = options.mode === "cross" ? "cross" : "knit";
  const numbering = options.numbering !== false;
  const left = numbering ? 34 : 10;
  const top = 10;
  const right = 10;
  const bottom = numbering ? 26 : 10;
  const palette = Array.isArray(colors) && colors.length ? colors : [{ hex: "#ffffff" }];

  canvas.width = Math.max(1, cols * cell + left + right);
  canvas.height = Math.max(1, rows * cell + top + bottom);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const color = palette[cells[y][x]] || palette[0];
      fillCell(ctx, left + x * cell, top + y * cell, cell, color.hex);
    }
  }

  if (cell >= 7) {
    ctx.lineWidth = 1;
    for (let x = 0; x <= cols; x++) {
      ctx.strokeStyle = x % 5 === 0 ? "rgba(35,28,20,0.34)" : "rgba(35,28,20,0.12)";
      const px = left + x * cell + 0.5;
      ctx.beginPath();
      ctx.moveTo(px, top);
      ctx.lineTo(px, top + rows * cell);
      ctx.stroke();
    }
    for (let y = 0; y <= rows; y++) {
      ctx.strokeStyle = y % 5 === 0 ? "rgba(35,28,20,0.34)" : "rgba(35,28,20,0.12)";
      const py = top + y * cell + 0.5;
      ctx.beginPath();
      ctx.moveTo(left, py);
      ctx.lineTo(left + cols * cell, py);
      ctx.stroke();
    }
  }

  if (numbering) {
    ctx.font = MONO_STACK;
    ctx.fillStyle = "#6b6155";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let y = 0; y < rows; y++) {
      const logical = mode === "knit" ? rows - y : y + 1;
      if (logical === 1 || logical % 5 === 0) {
        ctx.fillText(String(logical), left - 6, top + y * cell + cell / 2);
      }
    }
    ctx.textAlign = "left";
    for (let x = 0; x < cols; x++) {
      const logical = mode === "knit" ? cols - x : x + 1;
      if (logical === 1 || logical % 5 === 0) {
        ctx.fillText(String(logical), left + x * cell + 1, top + rows * cell + 15);
      }
    }
  }

  return canvas;
}

export function exportChartDataUrl(cells, colors, mode) {
  const canvas = document.createElement("canvas");
  drawChart(canvas, cells, colors, { cell: 30, mode, numbering: true });
  return canvas.toDataURL("image/png");
}
