// Canvas drawing for the preview chart. No external libraries.
import { niceScale, formatCompact } from "./format.js";

export const FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';

export function hexToRgba(hex, alpha) {
  const safe = /^#[0-9a-f]{6}$/i.test(hex) ? hex : "#0f766e";
  const r = parseInt(safe.slice(1, 3), 16);
  const g = parseInt(safe.slice(3, 5), 16);
  const b = parseInt(safe.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function readableInk(hex) {
  const safe = /^#[0-9a-f]{6}$/i.test(hex) ? hex : "#0f766e";
  const r = parseInt(safe.slice(1, 3), 16);
  const g = parseInt(safe.slice(3, 5), 16);
  const b = parseInt(safe.slice(5, 7), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62 ? "#17302c" : "#ffffff";
}

export function fitText(ctx, text, maxWidth) {
  const value = String(text ?? "");
  if (ctx.measureText(value).width <= maxWidth) return value;
  let cut = value;
  while (cut.length > 1 && ctx.measureText(cut + "…").width > maxWidth) cut = cut.slice(0, -1);
  return cut + "…";
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function drawPlaceholder(ctx, x, y, w, h, message, compact = false) {
  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "#e7e5e0";
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 5]);
  roundRect(ctx, x + 1, y + 1, w - 2, h - 2, 14);
  ctx.stroke();
  ctx.setLineDash([]);
  const cx = x + w / 2;
  const cy = y + h / 2;
  const scale = compact ? 0.8 : 1;
  const barW = 12 * scale;
  const gap = 8 * scale;
  const baseY = cy - 8 * scale;
  const heights = [18, 30, 24, 40].map((v) => v * scale);
  ctx.fillStyle = "#cfd8d3";
  const totalW = heights.length * barW + (heights.length - 1) * gap;
  heights.forEach((barH, i) => {
    const bx = cx - totalW / 2 + i * (barW + gap);
    roundRect(ctx, bx, baseY - barH, barW, barH, 3 * scale);
    ctx.fill();
  });
  ctx.fillStyle = "#5f6b66";
  ctx.font = `${compact ? 14 : 15}px ${FONT_STACK}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(message, cx, baseY + 18 * scale, w - 40);
  ctx.restore();
}

export function drawChartIn(ctx, area, pivot, config) {
  const { x, y, w, h } = area;
  const accent = config.accent || "#0f766e";
  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(x, y, w, h);
  if (!pivot || !pivot.groups.length) {
    drawPlaceholder(ctx, x, y, w, h, "데이터를 불러오면 차트가 나타납니다");
    ctx.restore();
    return;
  }

  const small = w < 520;
  const padL = small ? 48 : 62;
  const padR = 14;
  const padT = 16;
  const padB = small ? 62 : 54;
  const plotX = x + padL;
  const plotY = y + padT;
  const plotW = Math.max(10, w - padL - padR);
  const plotH = Math.max(10, h - padT - padB);
  const values = pivot.groups.map((g) => (g.value == null ? 0 : g.value));
  const scale = niceScale(Math.min(0, ...values), Math.max(0, ...values), 5);
  const yFor = (v) => plotY + plotH - ((v - scale.min) / (scale.max - scale.min || 1)) * plotH;
  const zeroY = yFor(0);

  ctx.font = `11px ${FONT_STACK}`;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  scale.ticks.forEach((tick) => {
    const ty = yFor(tick);
    ctx.strokeStyle = tick === 0 ? "#c9cec9" : "#ecebe6";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plotX, Math.round(ty) + 0.5);
    ctx.lineTo(plotX + plotW, Math.round(ty) + 0.5);
    ctx.stroke();
    ctx.fillStyle = "#6b7280";
    ctx.fillText(formatCompact(tick), plotX - 8, ty);
  });

  const n = pivot.groups.length;
  const slot = plotW / n;
  ctx.save();
  ctx.beginPath();
  ctx.rect(plotX - 2, plotY - 8, plotW + 4, plotH + 16);
  ctx.clip();

  if (config.chartType === "line") {
    const points = pivot.groups.map((g, i) => ({
      cx: plotX + slot * i + slot / 2,
      cy: yFor(g.value == null ? 0 : g.value),
    }));
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.cx, p.cy) : ctx.lineTo(p.cx, p.cy)));
    ctx.lineTo(points[points.length - 1].cx, zeroY);
    ctx.lineTo(points[0].cx, zeroY);
    ctx.closePath();
    ctx.fillStyle = hexToRgba(accent, 0.1);
    ctx.fill();
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.cx, p.cy) : ctx.lineTo(p.cx, p.cy)));
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = "round";
    ctx.stroke();
    points.forEach((p) => {
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, 4, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.stroke();
    });
  } else {
    const barW = Math.min(58, slot * 0.62);
    pivot.groups.forEach((g, i) => {
      const value = g.value == null ? 0 : g.value;
      const bx = plotX + slot * i + (slot - barW) / 2;
      const vy = yFor(value);
      const top = Math.min(vy, zeroY);
      const barH = Math.max(1, Math.abs(zeroY - vy));
      const grad = ctx.createLinearGradient(0, top, 0, top + barH);
      grad.addColorStop(0, accent);
      grad.addColorStop(1, hexToRgba(accent, 0.72));
      ctx.fillStyle = grad;
      roundRect(ctx, bx, top, barW, barH, Math.min(6, barW / 2, barH / 2));
      ctx.fill();
      if (slot >= 36 && n <= 12) {
        ctx.font = `600 ${small ? 10 : 11}px ${FONT_STACK}`;
        ctx.fillStyle = "#374151";
        ctx.textAlign = "center";
        ctx.textBaseline = value >= 0 ? "bottom" : "top";
        ctx.fillText(formatCompact(value), bx + barW / 2, value >= 0 ? top - 6 : top + barH + 6);
      }
    });
  }
  ctx.restore();

  const labels = pivot.labels;
  let maxLabelW = 0;
  ctx.font = `11px ${FONT_STACK}`;
  labels.forEach((label) => {
    maxLabelW = Math.max(maxLabelW, ctx.measureText(label).width);
  });
  const rotate = n > 6 || maxLabelW > slot - 6;
  ctx.fillStyle = "#4b5563";
  ctx.font = `11px ${FONT_STACK}`;
  if (rotate) {
    ctx.textAlign = "right";
    ctx.textBaseline = "top";
    labels.forEach((label, i) => {
      const lx = plotX + slot * i + slot / 2 + 5;
      ctx.save();
      ctx.translate(lx, plotY + plotH + 10);
      ctx.rotate(-Math.PI / 5);
      ctx.fillText(fitText(ctx, label, 88), 0, 0);
      ctx.restore();
    });
  } else {
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    labels.forEach((label, i) => {
      ctx.fillText(fitText(ctx, label, slot - 6), plotX + slot * i + slot / 2, plotY + plotH + 10);
    });
  }
  ctx.restore();
}

export function drawChart(canvas, pivot, config) {
  if (!canvas) return;
  const cssW = canvas.clientWidth || 600;
  const cssH = canvas.clientHeight || 320;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.max(1, Math.round(cssW * dpr));
  canvas.height = Math.max(1, Math.round(cssH * dpr));
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  drawChartIn(ctx, { x: 0, y: 0, w: cssW, h: cssH }, pivot, config);
  if (pivot && pivot.groups.length) {
    canvas.setAttribute(
      "aria-label",
      `${pivot.groupLabel}별 ${pivot.valueLabel} ${config.chartType === "line" ? "선" : "막대"} 차트, ${pivot.groupCount}개 그룹`,
    );
  } else {
    canvas.setAttribute("aria-label", "아직 데이터가 없습니다");
  }
}
