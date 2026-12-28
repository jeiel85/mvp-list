// Canvas rendering for the editor stage and the exported PNG mockup.
import { chartSeries, clamp, hexToRgba, widgetTextLayout } from './logic.js';

const FONT = '"Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';

export function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function glyph(ctx, part, text, color, weight = 500) {
  if (!part || text === undefined || text === null || text === '') return;
  ctx.font = `${weight} ${part.fontSize}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = part.align === 'center' ? 'center' : part.align === 'right' ? 'right' : 'left';
  const x = part.align === 'center' ? part.x + part.w / 2 : part.align === 'right' ? part.x + part.w : part.x;
  ctx.fillText(String(text), x, part.y + part.h / 2);
}

function drawGauge(ctx, view, layout, accent, pressedId) {
  const { w, h } = view;
  const labelH = layout.labelH || 18;
  const cx = w / 2;
  const top = labelH + 8;
  const cy = top + (h - labelH - 16) / 2;
  const radius = Math.max(10, Math.min(w / 2 - 12, (h - labelH - 16) / 2 - 6));
  const start = Math.PI * 0.75;
  const end = Math.PI * 2.25;
  const ratio = clamp(Number(view.value) || 0, 0, 100) / 100;
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(6, radius * 0.22);
  ctx.strokeStyle = '#243244';
  ctx.beginPath();
  ctx.arc(cx, cy, radius, start, end);
  ctx.stroke();
  if (ratio > 0) {
    ctx.strokeStyle = accent;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, start, start + (end - start) * ratio);
    ctx.stroke();
  }
  glyph(ctx, layout.main, view.text, view.fg, 500);
  glyph(ctx, layout.value, layout.value?.text, accent, 700);
}

function drawChart(ctx, view, layout, accent) {
  const { w, h } = view;
  const plot = { x: 10, y: layout.plotY, w: w - 20, h: h - layout.plotY - 10 };
  if (plot.h < 6 || plot.w < 6) return;
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 1;
  for (let i = 1; i <= 2; i += 1) {
    const y = plot.y + (plot.h * i) / 3;
    ctx.beginPath();
    ctx.moveTo(plot.x, y);
    ctx.lineTo(plot.x + plot.w, y);
    ctx.stroke();
  }
  const series = chartSeries(view);
  const px = (i) => plot.x + (plot.w * i) / (series.length - 1);
  const py = (v) => plot.y + plot.h - (clamp(v, 0, 100) / 100) * plot.h;
  ctx.beginPath();
  series.forEach((v, i) => (i === 0 ? ctx.moveTo(px(i), py(v)) : ctx.lineTo(px(i), py(v))));
  ctx.lineTo(px(series.length - 1), plot.y + plot.h);
  ctx.lineTo(px(0), plot.y + plot.h);
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, plot.y, 0, plot.y + plot.h);
  grad.addColorStop(0, hexToRgba(accent, 0.34));
  grad.addColorStop(1, hexToRgba(accent, 0.02));
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.beginPath();
  series.forEach((v, i) => (i === 0 ? ctx.moveTo(px(i), py(v)) : ctx.lineTo(px(i), py(v))));
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.stroke();
  const last = series.length - 1;
  ctx.beginPath();
  ctx.arc(px(last), py(series[last]), 3, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();
  glyph(ctx, layout.main, view.text, view.fg, 500);
  glyph(ctx, layout.value, layout.value?.text, accent, 600);
}

function drawWidget(ctx, widget, opts) {
  const hasOverride = opts.previewValues && Object.prototype.hasOwnProperty.call(opts.previewValues, widget.id);
  const view = hasOverride ? { ...widget, value: opts.previewValues[widget.id] } : widget;
  const { w, h, fg, bg, accent } = view;
  const layout = widgetTextLayout(view);
  const radius = view.type === 'button' ? 12 : view.type === 'label' ? 8 : 14;
  const pressed = opts.pressedId === widget.id;

  ctx.save();
  roundRectPath(ctx, widget.x, widget.y, w, h, radius);
  ctx.clip();
  ctx.translate(widget.x, widget.y);

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  if (view.type === 'button') {
    ctx.fillStyle = pressed ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.06)';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.9;
    ctx.fillRect(0, h - 3, w, 3);
    ctx.globalAlpha = 1;
  } else if (view.type !== 'label') {
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    roundRectPath(ctx, 0.5, 0.5, w - 1, h - 1, radius);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.stroke();
  }

  if (view.type === 'label') {
    glyph(ctx, layout.main, view.text, fg, 600);
  } else if (view.type === 'button') {
    glyph(ctx, layout.main, view.text, fg, 600);
  } else if (view.type === 'toggle') {
    const on = Boolean(view.value);
    glyph(ctx, layout.main, view.text, fg, 500);
    const trackW = 40;
    const tx = w - 12 - trackW;
    const ty = (h - 24) / 2;
    roundRectPath(ctx, tx, ty, trackW, 24, 12);
    ctx.fillStyle = on ? accent : '#334155';
    ctx.fill();
    const kx = on ? tx + trackW - 12 : tx + 12;
    ctx.beginPath();
    ctx.arc(kx, ty + 12, 9, 0, Math.PI * 2);
    ctx.fillStyle = on ? '#ffffff' : '#cbd5e1';
    ctx.fill();
  } else if (view.type === 'sensor') {
    glyph(ctx, layout.main, view.text, hexToRgba(fg, 0.72), 500);
    glyph(ctx, layout.value, layout.value?.text, accent, 700);
  } else if (view.type === 'slider') {
    glyph(ctx, layout.main, view.text, fg, 500);
    glyph(ctx, layout.value, layout.value?.text, accent, 600);
    const ratio = clamp(Number(view.value) || 0, 0, 100) / 100;
    const track = layout.track;
    const ty = track.y + 1;
    const th = 8;
    roundRectPath(ctx, track.x, ty, track.w, th, th / 2);
    ctx.fillStyle = '#334155';
    ctx.fill();
    if (ratio > 0) {
      roundRectPath(ctx, track.x, ty, Math.max(th, track.w * ratio), th, th / 2);
      ctx.fillStyle = accent;
      ctx.fill();
    }
    const kx = clamp(track.x + track.w * ratio, track.x + 8, track.x + track.w - 8);
    ctx.beginPath();
    ctx.arc(kx, ty + th / 2, 8.5, 0, Math.PI * 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = accent;
    ctx.stroke();
  } else if (view.type === 'gauge') {
    drawGauge(ctx, view, layout, accent, opts.pressedId);
  } else if (view.type === 'chart') {
    drawChart(ctx, view, layout, accent);
  }
  ctx.restore();
}

export function drawScreen(ctx, project, page, opts = {}) {
  const device = project.device;
  const { w, h, shape, bg } = device;
  ctx.save();
  ctx.beginPath();
  if (shape === 'round') ctx.arc(w / 2, h / 2, Math.min(w, h) / 2, 0, Math.PI * 2);
  else ctx.rect(0, 0, w, h);
  ctx.clip();
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  if (opts.showGrid) {
    const g = device.grid || 8;
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    for (let y = g; y < h; y += g) {
      for (let x = g; x < w; x += g) {
        ctx.beginPath();
        ctx.arc(x, y, 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  for (const widget of page.widgets) drawWidget(ctx, widget, opts);

  if (opts.showLint && Array.isArray(opts.lintIssues)) {
    const marks = new Map();
    for (const issue of opts.lintIssues) {
      for (const id of issue.widgetIds || []) {
        if (!marks.has(id) || issue.severity === 'error') marks.set(id, issue.severity);
      }
    }
    for (const widget of page.widgets) {
      const sev = marks.get(widget.id);
      if (!sev) continue;
      const color = sev === 'error' ? '#f87171' : '#fbbf24';
      roundRectPath(ctx, widget.x + 1, widget.y + 1, widget.w - 2, widget.h - 2, 8);
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.setLineDash([]);
      const bx = clamp(widget.x + widget.w - 9, 10, w - 10);
      const by = clamp(widget.y + 9, 10, h - 10);
      ctx.beginPath();
      ctx.arc(bx, by, 9, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.fillStyle = '#0b1220';
      ctx.font = `800 13px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', bx, by + 0.5);
    }
  }

  const selected = opts.selectedId ? page.widgets.find((x) => x.id === opts.selectedId) : null;
  if (selected) {
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#38bdf8';
    roundRectPath(ctx, selected.x - 1, selected.y - 1, selected.w + 2, selected.h + 2, 9);
    ctx.stroke();
    const hx = selected.x + selected.w;
    const hy = selected.y + selected.h;
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    roundRectPath(ctx, hx - 7, hy - 7, 14, 14, 4);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

export function renderMockupCanvas(project, page, opts = {}) {
  const device = project.device;
  const { w, h, shape } = device;
  const scale = opts.scale || 2;
  const pad = 36;
  const bezel = 20;
  const captionH = 76;
  const W = w + (pad + bezel) * 2;
  const H = h + (pad + bezel) * 2 + captionH;
  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);

  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#121d31');
  bgGrad.addColorStop(1, '#0a1120');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  const sx = pad + bezel;
  const sy = pad + bezel;
  const round = shape === 'round';

  ctx.save();
  if (round) {
    ctx.beginPath();
    ctx.arc(sx + w / 2, sy + h / 2, Math.min(w, h) / 2 + bezel, 0, Math.PI * 2);
  } else {
    roundRectPath(ctx, sx - bezel, sy - bezel, w + bezel * 2, h + bezel * 2, 26);
  }
  ctx.fillStyle = '#1e293b';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#3b4a61';
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  if (round) ctx.arc(sx + w / 2, sy + h / 2, Math.min(w, h) / 2, 0, Math.PI * 2);
  else roundRectPath(ctx, sx, sy, w, h, 8);
  ctx.clip();
  ctx.translate(sx, sy);
  drawScreen(ctx, project, page, { previewValues: opts.previewValues || {}, showGrid: false, showLint: false });
  ctx.restore();

  const baseY = sy + h + bezel + 30;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f1f5f9';
  ctx.font = `700 17px ${FONT}`;
  ctx.fillText(page.name || '페이지', pad + 4, baseY);
  ctx.fillStyle = '#94a3b8';
  ctx.font = `500 13px ${FONT}`;
  const shapeText = round ? '원형' : '사각형';
  ctx.fillText(`${w} × ${h} · ${shapeText} · 격자 ${device.grid}px`, pad + 4, baseY + 23);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#7c8ba1';
  ctx.font = `600 13px ${FONT}`;
  ctx.fillText('미니 패널 설계실', W - pad - 4, baseY + 23);
  ctx.textAlign = 'left';

  return canvas;
}
