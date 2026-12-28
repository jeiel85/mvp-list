// 캔버스 그리기 도우미: 자원 격자, 성상도, OFDM 파형/스펙트럼, PNG 내보내기.
import {
  CHANNELS, getChannel, channelIdAt, NUM_SUBFRAMES, SYMBOLS_PER_SUBFRAME,
  NUM_RBS, RES_PER_FRAME, formatCount, formatPercent,
} from './logic.js';
import { constellation, getScheme } from './ofdm.js';

export const COLORS = Object.freeze({
  bg: '#0c1424',
  panel: '#101a2d',
  cell: '#162136',
  text: '#e8eef8',
  muted: '#8fa2c0',
  axis: 'rgba(160, 180, 210, 0.28)',
  grid: 'rgba(160, 180, 210, 0.12)',
  accent: '#5cc8ff',
  accentWarm: '#ffd166',
});

const FONT = 'system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
const MONO = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace';
const CHANNEL_COLORS = new Map(CHANNELS.map((c) => [c.id, c.color]));

export function prepareCanvas(canvas, cssW, cssH) {
  const dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  canvas.style.height = `${cssH}px`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

export function roundedRect(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function drawGrid(canvas, grid, subframe, options = {}) {
  const { cursor = null, showCursor = false } = options;
  const cssW = Math.max(260, Math.round(canvas.clientWidth || 320));
  const padLeft = 26;
  const padTop = 18;
  const padRight = 3;
  const padBottom = 3;
  const cellW = (cssW - padLeft - padRight) / SYMBOLS_PER_SUBFRAME;
  const cellH = Math.max(10, Math.min(26, cellW));
  const cssH = padTop + cellH * NUM_RBS + padBottom;
  const ctx = prepareCanvas(canvas, cssW, cssH);
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, cssW, cssH);

  ctx.font = `10px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let sym = 0; sym < SYMBOLS_PER_SUBFRAME; sym++) {
    const active = cursor && cursor.symbol === sym;
    ctx.fillStyle = active ? COLORS.text : COLORS.muted;
    ctx.fillText(String(sym), padLeft + (sym + 0.5) * cellW, padTop / 2);
  }
  ctx.textAlign = 'right';
  ctx.font = `9px ${FONT}`;
  for (let rb = 0; rb < NUM_RBS; rb++) {
    if (rb % 5 !== 0 && rb !== NUM_RBS - 1) continue;
    ctx.fillStyle = COLORS.muted;
    ctx.fillText(String(rb), padLeft - 5, padTop + (rb + 0.5) * cellH);
  }
  const gapX = cellW > 12 ? 0.8 : 0.5;
  const gapY = cellH > 10 ? 0.8 : 0.5;
  const radius = Math.min(3, cellW * 0.2, cellH * 0.3);
  for (let rb = 0; rb < NUM_RBS; rb++) {
    for (let sym = 0; sym < SYMBOLS_PER_SUBFRAME; sym++) {
      const channelId = channelIdAt(grid, subframe, sym, rb);
      const x = padLeft + sym * cellW;
      const y = padTop + rb * cellH;
      ctx.fillStyle = channelId ? CHANNEL_COLORS.get(channelId) : COLORS.cell;
      roundedRect(ctx, x + gapX, y + gapY, cellW - gapX * 2, cellH - gapY * 2, radius);
      ctx.fill();
    }
  }
  const layout = { cssW, cssH, padLeft, padTop, cellW, cellH };
  if (showCursor && cursor && cursor.subframe === subframe) {
    const x = padLeft + cursor.symbol * cellW;
    const y = padTop + cursor.rb * cellH;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    roundedRect(ctx, x + 1, y + 1, cellW - 2, cellH - 2, Math.min(4, cellW * 0.25));
    ctx.stroke();
  }
  return layout;
}

export function cellAtPoint(layout, offsetX, offsetY) {
  if (!layout) return null;
  const symbol = Math.floor((offsetX - layout.padLeft) / layout.cellW);
  const rb = Math.floor((offsetY - layout.padTop) / layout.cellH);
  if (symbol < 0 || symbol >= SYMBOLS_PER_SUBFRAME || rb < 0 || rb >= NUM_RBS) return null;
  return { symbol, rb };
}

const AXIS_LIMIT = 1.7;

function constellationMetrics(canvas) {
  const size = Math.max(220, Math.round(canvas.clientWidth || 300));
  const pad = 24;
  return { size, pad, inner: size - pad * 2, limit: AXIS_LIMIT };
}

function toPx(m, i, q) {
  return [
    m.pad + ((i + m.limit) / (2 * m.limit)) * m.inner,
    m.pad + ((m.limit - q) / (2 * m.limit)) * m.inner,
  ];
}

export function pickConstellationPoint(canvas, clientX, clientY, modId) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width) return null;
  const m = constellationMetrics(canvas);
  const scale = m.size / rect.width;
  const x = (clientX - rect.left) * scale;
  const y = (clientY - rect.top) * scale;
  let best = null;
  let bestDistance = Infinity;
  for (const point of constellation(modId)) {
    const [px, py] = toPx(m, point.i, point.q);
    const d = Math.hypot(px - x, py - y);
    if (d < bestDistance) { bestDistance = d; best = point; }
  }
  return best && bestDistance <= 24 ? best.bits : null;
}

export function drawConstellation(canvas, modId, activeBits = null) {
  const m = constellationMetrics(canvas);
  const ctx = prepareCanvas(canvas, m.size, m.size);
  ctx.fillStyle = COLORS.panel;
  ctx.fillRect(0, 0, m.size, m.size);

  ctx.strokeStyle = COLORS.grid;
  ctx.lineWidth = 1;
  for (const tick of [-1, -0.5, 0.5, 1]) {
    const [gx] = toPx(m, tick, 0);
    const [, gy] = toPx(m, 0, tick);
    ctx.beginPath(); ctx.moveTo(gx, m.pad); ctx.lineTo(gx, m.size - m.pad); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(m.pad, gy); ctx.lineTo(m.size - m.pad, gy); ctx.stroke();
  }
  ctx.strokeStyle = COLORS.axis;
  ctx.lineWidth = 1.2;
  const [x0, y0] = toPx(m, -m.limit, 0);
  const [x1, y1] = toPx(m, m.limit, 0);
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  const [vx0, vy0] = toPx(m, 0, -m.limit);
  const [vx1, vy1] = toPx(m, 0, m.limit);
  ctx.beginPath(); ctx.moveTo(vx0, vy0); ctx.lineTo(vx1, vy1); ctx.stroke();
  const [ux, uy] = toPx(m, 0, 0);
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = 'rgba(92, 200, 255, 0.3)';
  ctx.beginPath();
  ctx.arc(ux, uy, toPx(m, 1, 0)[0] - ux, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.font = `10px ${FONT}`;
  ctx.fillStyle = COLORS.muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('I (동상)', m.size / 2, m.size - 9);
  ctx.save();
  ctx.translate(11, m.size / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('Q (직교)', 0, 0);
  ctx.restore();
  for (const tick of [-1, 1]) {
    const [tx, ty] = toPx(m, tick, 0);
    ctx.fillText(String(tick), tx, ty + 10);
    const [qx, qy] = toPx(m, 0, tick);
    ctx.fillText(String(tick), qx - 10, qy);
  }

  const scheme = getScheme(modId);
  const radius = scheme.bitsPerSymbol === 2 ? 7 : scheme.bitsPerSymbol === 4 ? 5 : 3.4;
  const points = constellation(modId);
  let activePoint = null;
  for (const point of points) {
    const [px, py] = toPx(m, point.i, point.q);
    const isActive = activeBits === point.bits;
    if (isActive) activePoint = point;
    ctx.beginPath();
    ctx.arc(px, py, isActive ? radius + 2.5 : radius, 0, Math.PI * 2);
    ctx.fillStyle = isActive ? COLORS.accentWarm : COLORS.accent;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = isActive ? '#1a1206' : 'rgba(8, 16, 30, 0.85)';
    ctx.stroke();
  }
  if (activePoint) {
    const [px, py] = toPx(m, activePoint.i, activePoint.q);
    ctx.beginPath();
    ctx.arc(px, py, radius + 6.5, 0, Math.PI * 2);
    ctx.strokeStyle = COLORS.accentWarm;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    const label = activePoint.bits;
    ctx.font = `bold 12px ${MONO}`;
    const textW = ctx.measureText(label).width;
    const boxW = textW + 12;
    const boxH = 22;
    let bx = px + 14;
    if (bx + boxW > m.size - 4) bx = px - 14 - boxW;
    const by = Math.max(4, Math.min(m.size - boxH - 4, py - boxH - 10));
    ctx.fillStyle = 'rgba(10, 18, 32, 0.92)';
    roundedRect(ctx, bx, by, boxW, boxH, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = COLORS.accentWarm;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, bx + boxW / 2, by + boxH / 2 + 0.5);
  }
  return { ...m, points, radius };
}

function emptyChart(ctx, cssW, cssH, message) {
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, cssW, cssH);
  ctx.fillStyle = COLORS.muted;
  ctx.font = `13px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(message, cssW / 2, cssH / 2);
  ctx.font = `11px ${FONT}`;
  ctx.fillText('격자에서 심볼을 칠하거나 프리셋을 골라 보세요.', cssW / 2, cssH / 2 + 20);
}

function chartFrame(ctx, cssW, cssH) {
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, cssW, cssH);
  const left = 36;
  const right = 10;
  const top = 16;
  const bottom = 22;
  const plotW = cssW - left - right;
  const plotH = cssH - top - bottom;
  ctx.strokeStyle = COLORS.grid;
  ctx.lineWidth = 1;
  for (const f of [0, 0.5, 1]) {
    const y = top + plotH * f;
    ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(left + plotW, y); ctx.stroke();
  }
  ctx.strokeStyle = COLORS.axis;
  ctx.beginPath(); ctx.moveTo(left, top); ctx.lineTo(left, top + plotH); ctx.lineTo(left + plotW, top + plotH); ctx.stroke();
  return { left, right, top, bottom, plotW, plotH };
}

export function drawWaveform(canvas, result) {
  const cssW = Math.max(260, Math.round(canvas.clientWidth || 320));
  const cssH = 172;
  const ctx = prepareCanvas(canvas, cssW, cssH);
  const f = chartFrame(ctx, cssW, cssH);
  const midY = f.top + f.plotH / 2;
  ctx.strokeStyle = COLORS.axis;
  ctx.beginPath(); ctx.moveTo(f.left, midY); ctx.lineTo(f.left + f.plotW, midY); ctx.stroke();
  ctx.font = `9px ${MONO}`;
  ctx.fillStyle = COLORS.muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('0', f.left, f.top + f.plotH + 6);
  ctx.fillText('256', f.left + f.plotW / 2, f.top + f.plotH + 6);
  ctx.fillText('511', f.left + f.plotW, f.top + f.plotH + 6);
  ctx.save();
  ctx.translate(9, midY);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('진폭 (I)', 0, 0);
  ctx.restore();
  if (!result || result.allocatedSubcarriers === 0) {
    emptyChart(ctx, cssW, cssH, '이 OFDM 심볼에는 할당된 자원이 없습니다.');
    return;
  }
  const scale = (f.plotH / 2 - 6) / (result.peak || 1);
  const xAt = (n) => f.left + (n / (result.size - 1)) * f.plotW;
  const yAt = (v) => midY - v * scale;
  ctx.beginPath();
  for (let n = 0; n < result.size; n++) {
    const x = xAt(n);
    const y = yAt(result.time[n]);
    if (n === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.lineTo(xAt(result.size - 1), midY);
  ctx.lineTo(xAt(0), midY);
  ctx.closePath();
  ctx.fillStyle = 'rgba(92, 200, 255, 0.14)';
  ctx.fill();
  ctx.beginPath();
  for (let n = 0; n < result.size; n++) {
    const x = xAt(n);
    const y = yAt(result.time[n]);
    if (n === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = COLORS.accent;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.font = `10px ${MONO}`;
  ctx.fillStyle = COLORS.muted;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillText(`+${result.peak.toFixed(2)}`, f.left - 4, f.top);
  ctx.textBaseline = 'bottom';
  ctx.fillText(`-${result.peak.toFixed(2)}`, f.left - 4, f.top + f.plotH);
}

export function drawSpectrum(canvas, result) {
  const cssW = Math.max(260, Math.round(canvas.clientWidth || 320));
  const cssH = 172;
  const ctx = prepareCanvas(canvas, cssW, cssH);
  const f = chartFrame(ctx, cssW, cssH);
  const baseY = f.top + f.plotH;
  ctx.font = `9px ${MONO}`;
  ctx.fillStyle = COLORS.muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('0', f.left, baseY + 6);
  ctx.fillText('149', f.left + f.plotW / 2, baseY + 6);
  ctx.fillText('299', f.left + f.plotW, baseY + 6);
  ctx.save();
  ctx.translate(9, f.top + f.plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('상대 진폭', 0, 0);
  ctx.restore();
  if (!result || result.allocatedSubcarriers === 0) {
    emptyChart(ctx, cssW, cssH, '이 OFDM 심볼에는 할당된 자원이 없습니다.');
    return;
  }
  const maxVal = Math.max(...result.spectrum, 1e-9);
  const count = result.spectrum.length;
  const barW = f.plotW / count;
  const gap = barW > 2.4 ? 1 : 0.3;
  ctx.font = `9px ${MONO}`;
  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.muted;
  ctx.fillText('1.0', f.left - 4, f.top - 1);
  ctx.fillText('0.5', f.left - 4, f.top + f.plotH / 2 - 4);
  for (let sc = 0; sc < count; sc++) {
    const value = result.spectrum[sc];
    const h = (value / maxVal) * (f.plotH - 2);
    const channelId = result.occupancy[sc];
    ctx.fillStyle = channelId ? CHANNEL_COLORS.get(channelId) : 'rgba(120, 140, 170, 0.28)';
    const x = f.left + sc * barW + gap / 2;
    const w = Math.max(0.6, barW - gap);
    ctx.fillRect(x, baseY - Math.max(h, value > 0 ? 1 : 0), w, Math.max(h, value > 0 ? 1 : 0));
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  for (let sc = 60; sc < count; sc += 60) {
    const x = f.left + sc * barW;
    ctx.beginPath(); ctx.moveTo(x, f.top); ctx.lineTo(x, baseY); ctx.stroke();
  }
}

export function createExportCanvas({ grid, modulation, stats, when = new Date() }) {
  const W = 1360;
  const H = 560;
  const canvas = document.createElement('canvas');
  const dpr = 2;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = COLORS.accent;
  ctx.fillRect(0, 0, W, 6);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = COLORS.text;
  ctx.font = `bold 25px ${FONT}`;
  ctx.fillText('셀룰러 프레임 실험실 — LTE 하향링크 무선 프레임', 48, 50);
  ctx.fillStyle = COLORS.muted;
  ctx.font = `13px ${FONT}`;
  ctx.fillText(`10 ms 프레임 · 10 서브프레임 × 14 OFDM 심볼 × 25 RB(5 MHz, 300 부반송파) · 1칸 = 12 RE · 변조 ${modulation}`, 48, 78);

  const plotX = 48;
  const plotY = 128;
  const colW = 6;
  const rowH = 12;
  const sfW = SYMBOLS_PER_SUBFRAME * colW;
  const gap = 10;
  const plotW = NUM_SUBFRAMES * sfW + (NUM_SUBFRAMES - 1) * gap;
  const plotH = NUM_RBS * rowH;
  for (let sf = 0; sf < NUM_SUBFRAMES; sf++) {
    const sx = plotX + sf * (sfW + gap);
    for (let sym = 0; sym < SYMBOLS_PER_SUBFRAME; sym++) {
      for (let rb = 0; rb < NUM_RBS; rb++) {
        const id = channelIdAt(grid, sf, sym, rb);
        ctx.fillStyle = id ? CHANNEL_COLORS.get(id) : '#141f33';
        ctx.fillRect(sx + sym * colW + 0.35, plotY + rb * rowH + 0.35, colW - 0.7, rowH - 0.7);
      }
    }
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(sx - 0.5, plotY - 0.5, sfW + 1, plotH + 1);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.beginPath();
    ctx.moveTo(sx + 7 * colW, plotY);
    ctx.lineTo(sx + 7 * colW, plotY + plotH);
    ctx.stroke();
    ctx.fillStyle = COLORS.muted;
    ctx.font = `11px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText(`SF ${sf}`, sx + sfW / 2, plotY + plotH + 20);
  }
  ctx.textAlign = 'right';
  ctx.font = `10px ${MONO}`;
  ctx.fillStyle = COLORS.muted;
  for (let rb = 0; rb < NUM_RBS; rb += 4) {
    ctx.fillText(String(rb), plotX - 8, plotY + rb * rowH + 10);
  }
  ctx.fillText('24', plotX - 8, plotY + (NUM_RBS - 1) * rowH + 10);
  ctx.textAlign = 'left';
  ctx.fillText('RB ↓ / OFDM 심볼 0~13 →', plotX, plotY - 10);

  const lx = plotX + plotW + 42;
  const lw = W - lx - 44;
  ctx.fillStyle = COLORS.text;
  ctx.font = `bold 16px ${FONT}`;
  ctx.fillText('채널별 자원 요소', lx, plotY + 14);
  let ly = plotY + 52;
  for (const ch of CHANNELS) {
    const info = stats.byChannel[ch.id];
    ctx.fillStyle = ch.color;
    roundedRect(ctx, lx, ly - 13, 16, 16, 4);
    ctx.fill();
    ctx.fillStyle = COLORS.text;
    ctx.font = `bold 14px ${FONT}`;
    ctx.fillText(`${ch.name} · ${ch.role}`, lx + 26, ly);
    ctx.fillStyle = COLORS.muted;
    ctx.font = `12px ${MONO}`;
    ctx.fillText(`${formatCount(info.re)} RE (${formatCount(info.cells)}칸)`, lx + 26, ly + 18);
    ly += 46;
  }
  const uy = ly + 12;
  ctx.fillStyle = COLORS.text;
  ctx.font = `bold 15px ${FONT}`;
  ctx.fillText('프레임 활용률', lx, uy);
  ctx.fillStyle = COLORS.accent;
  ctx.font = `bold 30px ${FONT}`;
  ctx.fillText(formatPercent(stats.utilization), lx, uy + 38);
  ctx.fillStyle = COLORS.muted;
  ctx.font = `12px ${MONO}`;
  ctx.fillText(`${formatCount(stats.allocatedRE)} / ${formatCount(RES_PER_FRAME)} RE`, lx, uy + 58);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  roundedRect(ctx, lx, uy + 70, lw, 9, 4);
  ctx.fill();
  ctx.fillStyle = COLORS.accent;
  roundedRect(ctx, lx, uy + 70, Math.max(3, lw * stats.utilization), 9, 4);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.muted;
  ctx.font = `11px ${FONT}`;
  const stamp = `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, '0')}-${String(when.getDate()).padStart(2, '0')}`;
  ctx.fillText(`셀룰러 프레임 실험실 · 브라우저에서 생성 · ${stamp}`, 48, H - 20);
  return canvas;
}
