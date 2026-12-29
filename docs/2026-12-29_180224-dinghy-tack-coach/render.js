// 캔버스 렌더링 — 상태를 바꾸지 않고 화면만 그린다.
import { WORLD_HALF, DEG, NO_GO_DEG, TRIM_MAX } from './logic.js';

const TAU = Math.PI * 2;
const FONT = 'system-ui, -apple-system, "Segoe UI", "Noto Sans KR", sans-serif';

function makeMap(size) {
  const S = size / (WORLD_HALF * 2);
  const cx = size / 2;
  const cy = size / 2;
  return { S, cx, cy, X: (x) => cx + x * S, Y: (y) => cy + y * S };
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawBackground(ctx, m, size) {
  const g = ctx.createLinearGradient(0, 0, size, size);
  g.addColorStop(0, '#0a2036');
  g.addColorStop(0.55, '#0d2c46');
  g.addColorStop(1, '#12405d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(180,225,255,0.11)';
  for (let gy = -24; gy <= 24; gy += 6) {
    for (let gx = -24; gx <= 24; gx += 6) {
      ctx.beginPath();
      ctx.arc(m.X(gx), m.Y(gy), 1, 0, TAU);
      ctx.fill();
    }
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 6]);
  rr(ctx, m.X(-26.6), m.Y(-26.6), 53.2 * m.S, 53.2 * m.S, 14);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawWind(ctx, m, v) {
  const t = v.calm ? 0 : v.time;
  ctx.strokeStyle = 'rgba(150,215,255,0.17)';
  ctx.lineWidth = 1.4;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const gx = -23 + i * 9.2 + Math.sin(t * 0.6 + i * 1.7) * 1.1;
    const gy = ((t * 7 + i * 11.3) % 52) - 26;
    ctx.beginPath();
    ctx.moveTo(m.X(gx), m.Y(gy));
    ctx.lineTo(m.X(gx), m.Y(gy + 3.2));
    ctx.stroke();
  }
  const ax = m.X(0);
  const top = m.Y(-27.2);
  const tip = m.Y(-22.8);
  ctx.strokeStyle = '#a9dcff';
  ctx.fillStyle = '#a9dcff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(ax, top);
  ctx.lineTo(ax, tip);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(ax, tip + 4);
  ctx.lineTo(ax - 4.5, tip - 3.5);
  ctx.lineTo(ax + 4.5, tip - 3.5);
  ctx.closePath();
  ctx.fill();
  ctx.font = `600 11px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(190,228,255,0.9)';
  ctx.fillText('바람', ax - 9, (top + tip) / 2);
  ctx.textAlign = 'left';
}

function drawNoGo(ctx, m, v) {
  const b = v.boat;
  const bx = m.X(b.x);
  const by = m.Y(b.y);
  const r = 9.2 * m.S;
  const a0 = (v.windFrom - NO_GO_DEG - 90) * DEG;
  const a1 = (v.windFrom + NO_GO_DEG - 90) * DEG;
  const hot = v.feedback && v.feedback.status === 'no-go';
  ctx.beginPath();
  ctx.moveTo(bx, by);
  ctx.arc(bx, by, r, a0, a1);
  ctx.closePath();
  ctx.fillStyle = hot ? 'rgba(255,107,107,0.24)' : 'rgba(255,107,107,0.11)';
  ctx.fill();
  ctx.strokeStyle = hot ? 'rgba(255,150,135,0.8)' : 'rgba(255,140,125,0.4)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(bx, by);
  ctx.lineTo(bx + Math.cos(a0) * r, by + Math.sin(a0) * r);
  ctx.moveTo(bx, by);
  ctx.lineTo(bx + Math.cos(a1) * r, by + Math.sin(a1) * r);
  ctx.stroke();
  ctx.setLineDash([]);
  const mid = (v.windFrom - 90) * DEG;
  const lx = bx + Math.cos(mid) * r * 0.62;
  const ly = by + Math.sin(mid) * r * 0.62;
  ctx.font = `700 ${hot ? 12 : 11}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = hot ? 'rgba(255,196,186,0.98)' : 'rgba(255,170,160,0.72)';
  ctx.fillText('노고존', lx, ly);
}

function drawMarks(ctx, m, v) {
  if (!v.drill) return;
  const b = v.boat;
  const next = v.marks[v.nextMark];
  if (next && v.nextMark !== undefined) {
    ctx.strokeStyle = 'rgba(255,209,102,0.30)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    ctx.moveTo(m.X(b.x), m.Y(b.y));
    ctx.lineTo(m.X(next.x), m.Y(next.y));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  v.marks.forEach((mk, i) => {
    const x = m.X(mk.x);
    const y = m.Y(mk.y);
    const r = (mk.r || 3.8) * m.S;
    const isNext = i === v.nextMark;
    const passed = i < v.nextMark;
    let color = 'rgba(232,244,255,0.5)';
    if (passed) color = 'rgba(127,227,212,0.45)';
    if (isNext) color = '#ffd166';
    if (isNext) {
      const pulse = v.calm ? 0 : Math.sin(v.time * 4) * 0.16 + 0.16;
      ctx.beginPath();
      ctx.arc(x, y, r + 2 + pulse * 8, 0, TAU);
      ctx.strokeStyle = `rgba(255,209,102,${(0.28 - pulse * 0.6).toFixed(3)})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.strokeStyle = color;
    ctx.lineWidth = isNext ? 2.2 : 1.4;
    ctx.setLineDash(passed || isNext ? [] : [4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    const buoyR = isNext ? 7 : 5.5;
    ctx.beginPath();
    ctx.arc(x, y, buoyR, 0, TAU);
    ctx.fillStyle = isNext ? '#ffd166' : passed ? 'rgba(127,227,212,0.75)' : 'rgba(220,236,250,0.7)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(6,22,36,0.85)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#081c2e';
    ctx.font = `800 ${isNext ? 10 : 9}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(passed ? '✓' : (mk.label || String(i + 1)), x, y + 0.5);
  });
}

function drawWake(ctx, m, wake) {
  if (!wake || wake.length < 2) return;
  ctx.lineCap = 'round';
  for (let i = 1; i < wake.length; i++) {
    const a = wake[i - 1];
    const b = wake[i];
    const k = i / wake.length;
    ctx.strokeStyle = `rgba(205,238,255,${(k * 0.38).toFixed(3)})`;
    ctx.lineWidth = 1 + k * 2.4;
    ctx.beginPath();
    ctx.moveTo(m.X(a.x), m.Y(a.y));
    ctx.lineTo(m.X(b.x), m.Y(b.y));
    ctx.stroke();
  }
}

function drawBoat(ctx, m, v) {
  const b = v.boat;
  const fb = v.feedback;
  const status = fb ? fb.status : 'good';
  const px = m.X(b.x);
  const py = m.Y(b.y);
  const t = v.calm ? 0 : v.time;
  const flutter = status === 'luffing' || status === 'no-go' ? Math.sin(t * 21) : 0;

  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(b.heading * DEG);
  ctx.scale(m.S, m.S);

  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(0.25, 0.55, 1.15, 2.9, 0, 0, TAU);
  ctx.fill();

  // 선체
  const hull = () => {
    ctx.beginPath();
    ctx.moveTo(0, -2.9);
    ctx.bezierCurveTo(0.95, -1.7, 1.05, 0.7, 0.82, 2.5);
    ctx.lineTo(-0.82, 2.5);
    ctx.bezierCurveTo(-1.05, 0.7, -0.95, -1.7, 0, -2.9);
    ctx.closePath();
  };
  hull();
  ctx.fillStyle = '#f5f1e6';
  ctx.fill();
  ctx.strokeStyle = '#06192a';
  ctx.lineWidth = 0.2;
  ctx.stroke();

  // 데크와 콕핏
  ctx.fillStyle = '#cddde6';
  ctx.beginPath();
  ctx.ellipse(0, 0.15, 0.56, 1.75, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#123650';
  ctx.beginPath();
  ctx.ellipse(0, 0.85, 0.4, 0.78, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,209,102,0.9)';
  ctx.beginPath();
  ctx.arc(0, -1.55, 0.16, 0, TAU);
  ctx.fill();

  // 돛: 바람이 부는 쪽의 반대편(바람이 아래로 지나가는 쪽)으로 펴진다
  const pivotX = 0;
  const pivotY = -0.55;
  const L = 3.35;
  const rot = b.windSide * b.trim * DEG;
  const dx = -Math.sin(rot);
  const dy = Math.cos(rot);
  const nx = b.windSide * -Math.cos(rot);
  const ny = b.windSide * -Math.sin(rot);
  const wobble = flutter * 0.34;
  const clewX = pivotX + dx * L + nx * (flutter * 0.1);
  const clewY = pivotY + dy * L + ny * (flutter * 0.1);
  const midX = pivotX + dx * L * 0.5;
  const midY = pivotY + dy * L * 0.5;
  const belly = L * (0.09 + 0.2 * (b.trim / TRIM_MAX)) + (status === 'stalling' ? 0.34 : 0);
  const c1x = midX + nx * (belly + wobble);
  const c1y = midY + ny * (belly + wobble);
  const c2x = midX + nx * (belly * 0.28 + wobble * 0.5);
  const c2y = midY + ny * (belly * 0.28 + wobble * 0.5);

  let sailColor = '#7fe3d4';
  if (status === 'luffing') sailColor = '#ffd166';
  if (status === 'stalling') sailColor = '#ff8a75';
  if (status === 'no-go') sailColor = '#ff7b6b';

  ctx.strokeStyle = 'rgba(6,25,42,0.9)';
  ctx.lineWidth = 0.15;
  ctx.beginPath();
  ctx.moveTo(pivotX, pivotY);
  ctx.lineTo(clewX, clewY);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(pivotX, pivotY);
  ctx.quadraticCurveTo(c1x, c1y, clewX, clewY);
  ctx.quadraticCurveTo(c2x, c2y, pivotX, pivotY);
  ctx.closePath();
  ctx.fillStyle = status === 'good' ? 'rgba(127,227,212,0.34)' : status === 'luffing' ? 'rgba(255,209,102,0.30)' : 'rgba(255,123,107,0.32)';
  ctx.fill();
  ctx.strokeStyle = sailColor;
  ctx.lineWidth = 0.2;
  ctx.stroke();

  if (status === 'luffing' || status === 'no-go') {
    ctx.strokeStyle = 'rgba(255,235,180,0.85)';
    ctx.lineWidth = 0.11;
    for (let i = 1; i <= 2; i++) {
      const k = 0.35 + i * 0.22;
      const sx = pivotX + (clewX - pivotX) * k;
      const sy = pivotY + (clewY - pivotY) * k;
      const w = Math.sin(t * 24 + i * 1.9) * 0.32;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + nx * w, sy + ny * w);
      ctx.stroke();
    }
  }

  ctx.fillStyle = '#eef6ff';
  ctx.strokeStyle = '#06192a';
  ctx.lineWidth = 0.14;
  ctx.beginPath();
  ctx.arc(pivotX, pivotY, 0.26, 0, TAU);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawOverlay(ctx, m, size, overlay) {
  if (!overlay) return;
  const w = Math.min(size - 28, 310);
  const h = 70;
  const x = m.cx - w / 2;
  const y = m.cy - h / 2;
  ctx.fillStyle = 'rgba(5,19,32,0.86)';
  rr(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = overlay.tone === 'good' ? 'rgba(127,227,212,0.6)' : 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = overlay.tone === 'good' ? '#9df0e3' : '#f2f8fd';
  ctx.font = `800 19px ${FONT}`;
  ctx.fillText(overlay.title, m.cx, y + 26);
  ctx.fillStyle = 'rgba(222,238,250,0.86)';
  ctx.font = `500 12px ${FONT}`;
  ctx.fillText(overlay.sub, m.cx, y + 50);
  ctx.textAlign = 'left';
}

export function drawScene(ctx, size, dpr, v) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  const m = makeMap(size);
  drawBackground(ctx, m, size);
  drawWind(ctx, m, v);
  drawNoGo(ctx, m, v);
  if (v.drill) drawMarks(ctx, m, v);
  drawWake(ctx, m, v.wake);
  drawBoat(ctx, m, v);
  drawOverlay(ctx, m, size, v.overlay);
}
