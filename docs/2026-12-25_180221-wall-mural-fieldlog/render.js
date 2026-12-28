// 벽화 현장기록 — 캔버스 그리기 (사진 위 패널 영역, 내보내기 이미지, 비교 슬라이더)
import { clamp01, sourceCropForCover } from './logic.js';

export const PANEL_COLORS = ['#ffcf4a', '#ff7a6b', '#4fd1c5', '#b794f6', '#7ad67a', '#ff9bd2', '#6fb3ff', '#ffa94d'];
const FONT = 'system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';

export function panelColor(index) {
  return PANEL_COLORS[index % PANEL_COLORS.length];
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function fitText(ctx, text, maxWidth) {
  const str = String(text || '');
  if (!str || ctx.measureText(str).width <= maxWidth) return str;
  const chars = [...str];
  let out = '…';
  for (let n = chars.length - 1; n > 0; n -= 1) {
    const candidate = chars.slice(0, n).join('') + '…';
    if (ctx.measureText(candidate).width <= maxWidth) { out = candidate; break; }
  }
  return out;
}

function metaLine(panel) {
  const artist = String(panel.artist || '').trim();
  const year = String(panel.year || '').trim();
  const parts = [];
  if (artist) parts.push(artist);
  if (/^\d{4}$/.test(year)) parts.push(`${year}년`);
  return parts.join(' · ');
}

function drawChip(ctx, lines, W, H, anchorX, tagY, maxWidth) {
  if (!lines.length) return;
  const padX = Math.max(5, W * 0.007);
  const padY = Math.max(4, W * 0.006);
  const gap = Math.max(2, W * 0.003);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  let chipW = 0;
  let chipH = padY * 2;
  for (const line of lines) {
    ctx.font = `${line.weight} ${line.size}px ${FONT}`;
    const w = Math.min(maxWidth, ctx.measureText(line.text).width);
    line.measured = w;
    chipW = Math.max(chipW, w);
    chipH += Math.abs(line.size) + gap;
  }
  chipH -= gap;
  chipW += padX * 2;
  const x = Math.max(4, Math.min(anchorX, W - chipW - 4));
  const y = Math.max(4, Math.min(tagY, H - chipH - 4));
  ctx.fillStyle = 'rgba(255,255,255,0.93)';
  roundRect(ctx, x, y, chipW, chipH, Math.max(4, W * 0.008));
  ctx.fill();
  let cursorY = y + padY;
  for (const line of lines) {
    ctx.font = `${line.weight} ${line.size}px ${FONT}`;
    ctx.fillStyle = line.color || '#151a22';
    ctx.fillText(line.text, x + padX, cursorY, maxWidth);
    cursorY += Math.abs(line.size) + gap;
  }
}

function drawPanel(ctx, panel, index, W, H, { selected = false, exportMode = false } = {}) {
  const px = panel.x * W;
  const py = panel.y * H;
  const pw = panel.w * W;
  const ph = panel.h * H;
  const color = panelColor(index);
  const lineW = Math.max(2, W * (exportMode ? 0.005 : 0.0045));

  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = selected ? 0.28 : exportMode ? 0.16 : 0.18;
  ctx.fillRect(px, py, pw, ph);
  ctx.globalAlpha = selected ? 1 : 0.95;
  ctx.lineWidth = selected ? lineW + 4 : lineW + 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.strokeRect(px, py, pw, ph);
  ctx.lineWidth = selected ? lineW + 1.5 : lineW;
  ctx.strokeStyle = color;
  ctx.strokeRect(px, py, pw, ph);
  ctx.restore();

  const r = Math.max(12, Math.min(32, W * 0.028));
  const cx = Math.min(W - r - 3, Math.max(r + 3, px + r + 5));
  const cy = Math.min(H - r - 3, Math.max(r + 3, py + r + 5));
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = Math.max(2, r * 0.14);
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.fillStyle = '#12161c';
  ctx.font = `800 ${Math.round(r * 1.2)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(index + 1), cx, cy + r * 0.06);
  ctx.restore();

  const lines = [];
  const label = String(panel.label || '').trim();
  const fs = Math.max(13, Math.min(30, W * 0.03));
  if (label) lines.push({ text: label, size: fs, weight: 700 });
  if (exportMode) {
    const meta = metaLine(panel);
    if (meta) lines.push({ text: meta, size: Math.round(fs * 0.8), weight: 600, color: '#3b4452' });
  }
  const maxTextWidth = Math.max(40, W - (cx + r + 24));
  if (lines.length) {
    const prepared = lines.map((line) => {
      ctx.font = `${line.weight} ${line.size}px ${FONT}`;
      return { ...line, text: fitText(ctx, line.text, maxTextWidth) };
    });
    drawChip(ctx, prepared, W, H, cx + r + Math.max(4, W * 0.005), cy - r, maxTextWidth + 4);
  }
}

function stageSize(canvas, img) {
  const rect = canvas.getBoundingClientRect();
  const cssW = rect.width > 0 ? rect.width : 600;
  const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
  const ratio = img.naturalHeight / img.naturalWidth || 0.7;
  const W = Math.max(320, Math.min(1600, Math.round(cssW * dpr)));
  return { W, H: Math.max(1, Math.round(W * ratio)) };
}

export function drawStage(canvas, img, panels, selectedId, draft) {
  if (!canvas || !img || !img.naturalWidth) return;
  const { W, H } = stageSize(canvas, img);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(img, 0, 0, W, H);
  (panels || []).forEach((panel, i) => drawPanel(ctx, panel, i, W, H, { selected: panel.id === selectedId }));
  if (draft) {
    const px = draft.x * W;
    const py = draft.y * H;
    const pw = draft.w * W;
    const ph = draft.h * H;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(px, py, pw, ph);
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = Math.max(2, W * 0.004);
    ctx.strokeStyle = '#ffffff';
    ctx.strokeRect(px, py, pw, ph);
    ctx.restore();
  }
}

export function drawAnnotated(canvas, img, panels) {
  if (!canvas || !img || !img.naturalWidth) return false;
  const W = Math.min(1600, img.naturalWidth);
  const H = Math.max(1, Math.round((W * img.naturalHeight) / img.naturalWidth));
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(img, 0, 0, W, H);
  (panels || []).forEach((panel, i) => drawPanel(ctx, panel, i, W, H, { exportMode: true }));
  return true;
}

export function drawCompare(canvas, imgA, imgB, percent) {
  if (!canvas || !imgA || !imgA.naturalWidth || !imgB || !imgB.naturalWidth) return;
  const rect = canvas.getBoundingClientRect();
  const cssW = rect.width > 0 ? rect.width : 600;
  const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
  const W = Math.max(320, Math.min(1400, Math.round(cssW * dpr)));
  const H = Math.max(1, Math.round((W * imgA.naturalHeight) / imgA.naturalWidth));
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  const cropA = sourceCropForCover(imgA.naturalWidth, imgA.naturalHeight, W, H);
  ctx.drawImage(imgA, cropA.sx, cropA.sy, cropA.sw, cropA.sh, 0, 0, W, H);
  const pct = clamp01((Number(percent) || 0) / 100);
  const split = Math.round(W * pct);
  if (split < W) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(split, 0, W - split, H);
    ctx.clip();
    const cropB = sourceCropForCover(imgB.naturalWidth, imgB.naturalHeight, W, H);
    ctx.drawImage(imgB, cropB.sx, cropB.sy, cropB.sw, cropB.sh, 0, 0, W, H);
    ctx.restore();
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(split - 3, 0, 6, H);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(split - 1.5, 0, 3, H);
    const knobR = Math.max(12, Math.min(22, W * 0.02));
    ctx.beginPath();
    ctx.arc(split, H / 2, knobR, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.fillStyle = '#1a1f27';
    ctx.font = `700 ${Math.round(knobR * 0.9)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('↔', split, H / 2 + 1);
    ctx.restore();
  }
}
