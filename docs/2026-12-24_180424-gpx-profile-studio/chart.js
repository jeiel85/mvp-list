import { gradeBand } from "./geo.js";

export const CHART = { L: 44, R: 14, T: 24, B: 38 };

const n = (v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : 0);

function niceStep(raw) {
  if (!(raw > 0)) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / pow;
  const nice = m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10;
  return nice * pow;
}

export function downsamplePoints(points, maxSegments = 320) {
  const len = points.length;
  if (len <= maxSegments + 1) return points.slice();
  const stride = Math.ceil((len - 1) / maxSegments);
  const out = [];
  for (let i = 0; i < len - 1; i += stride) out.push(points[i]);
  out.push(points[len - 1]);
  return out;
}

export function chartDistAtX(profile, svgX, svgWidth) {
  const plotW = Math.max(1, svgWidth - CHART.L - CHART.R);
  const ratio = Math.min(1, Math.max(0, (svgX - CHART.L) / plotW));
  return ratio * profile.totalDistM;
}

function axisDistLabel(d, total) {
  if (total < 1000) return `${Math.round(d)} m`;
  const km = d / 1000;
  return km >= 10 ? km.toFixed(0) : km.toFixed(1);
}

export function renderChartSvg(profile, { width = 640, highlight = null, hover = null } = {}) {
  const W = Math.max(280, Math.round(width));
  const H = Math.round(Math.min(320, Math.max(210, W * 0.5)));
  const { L, R, T, B } = CHART;
  const total = profile.totalDistM;
  const pts = downsamplePoints(profile.points);
  const plotW = W - L - R;
  const plotH = H - T - B;
  const baseY = T + plotH;

  let minE = Infinity;
  let maxE = -Infinity;
  for (const p of pts) {
    if (p.eleSmooth < minE) minE = p.eleSmooth;
    if (p.eleSmooth > maxE) maxE = p.eleSmooth;
  }
  if (!Number.isFinite(minE)) {
    minE = 0;
    maxE = 1;
  }
  if (maxE - minE < 20) {
    const c = (minE + maxE) / 2;
    minE = c - 10;
    maxE = c + 10;
  }
  const pad = Math.max(10, (maxE - minE) * 0.1);
  const lo = Math.floor((minE - pad) / 20) * 20;
  const hi = Math.ceil((maxE + pad) / 20) * 20;
  const xOf = (d) => L + (Math.min(Math.max(d, 0), total) / total) * plotW;
  const yOf = (e) => T + ((hi - e) / (hi - lo)) * plotH;

  const parts = [];
  parts.push(
    `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" tabindex="0" aria-label="고도 단면 그래프. 좌우 화살표로 거리를 이동하고 Enter로 구간을 선택할 수 있어요.">`
  );
  parts.push(
    `<defs><linearGradient id="elevFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#14532d" stop-opacity="0.26"/><stop offset="100%" stop-color="#14532d" stop-opacity="0.03"/></linearGradient></defs>`
  );
  parts.push(`<text x="2" y="14" font-size="11" fill="#5c6775">고도 (m)</text>`);
  parts.push(
    `<text x="${W - R}" y="${H - 4}" font-size="11" fill="#5c6775" text-anchor="end">${
      total < 1000 ? "거리 (m)" : "거리 (km)"
    }</text>`
  );

  const yStep = niceStep((hi - lo) / 4);
  for (let t = Math.ceil(lo / yStep) * yStep; t <= hi + 1e-6; t += yStep) {
    const y = n(yOf(t));
    parts.push(
      `<line x1="${L}" y1="${y}" x2="${W - R}" y2="${y}" stroke="#e4e8ee" stroke-width="1"/>`
    );
    parts.push(
      `<text x="${L - 7}" y="${n(y + 4)}" font-size="11" fill="#5c6775" text-anchor="end">${Math.round(
        t
      ).toLocaleString("ko-KR")}</text>`
    );
  }
  for (let q = 0; q <= 4; q++) {
    const d = (total * q) / 4;
    const x = n(xOf(d));
    parts.push(
      `<line x1="${x}" y1="${baseY}" x2="${x}" y2="${baseY + 4}" stroke="#9aa4b2" stroke-width="1"/>`
    );
    parts.push(
      `<text x="${x}" y="${H - 16}" font-size="11" fill="#5c6775" text-anchor="${
        q === 0 ? "start" : q === 4 ? "end" : "middle"
      }">${axisDistLabel(d, total)}</text>`
    );
  }

  const area =
    pts
      .map((p, i) => `${i === 0 ? "M" : "L"}${n(xOf(p.distM))},${n(yOf(p.eleSmooth))}`)
      .join(" ") + ` L${n(xOf(total))},${n(baseY)} L${n(xOf(0))},${n(baseY)} Z`;
  parts.push(`<path d="${area}" fill="url(#elevFill)"/>`);

  if (highlight && Number.isFinite(highlight.startM) && Number.isFinite(highlight.endM)) {
    const hx1 = xOf(highlight.startM);
    const hx2 = xOf(highlight.endM);
    parts.push(
      `<rect x="${n(hx1)}" y="${T}" width="${n(Math.max(2, hx2 - hx1))}" height="${plotH}" fill="#f59e0b" fill-opacity="0.2"/>`
    );
    parts.push(
      `<line x1="${n(hx1)}" y1="${T}" x2="${n(hx1)}" y2="${baseY}" stroke="#b45309" stroke-width="1.2" stroke-dasharray="4 4"/>`
    );
    parts.push(
      `<line x1="${n(hx2)}" y1="${T}" x2="${n(hx2)}" y2="${baseY}" stroke="#b45309" stroke-width="1.2" stroke-dasharray="4 4"/>`
    );
  }

  parts.push(`<path d="${pts.map((p, i) => `${i === 0 ? "M" : "L"}${n(xOf(p.distM))},${n(yOf(p.eleSmooth))}`).join(" ")}" fill="none" stroke="#c9d2dc" stroke-width="1"/>`);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dist = b.distM - a.distM;
    if (dist <= 0) continue;
    const grade = ((b.eleSmooth - a.eleSmooth) / dist) * 100;
    const band = gradeBand(grade);
    parts.push(
      `<line x1="${n(xOf(a.distM))}" y1="${n(yOf(a.eleSmooth))}" x2="${n(xOf(b.distM))}" y2="${n(
        yOf(b.eleSmooth)
      )}" stroke="${band.color}" stroke-width="3" stroke-linecap="round"/>`
    );
  }

  parts.push(
    `<line x1="${L}" y1="${baseY}" x2="${W - R}" y2="${baseY}" stroke="#9aa4b2" stroke-width="1"/>`
  );

  if (hover && Number.isFinite(hover.distM) && Number.isFinite(hover.ele)) {
    const hx = n(xOf(hover.distM));
    const hy = n(yOf(hover.ele));
    parts.push(
      `<line x1="${hx}" y1="${T}" x2="${hx}" y2="${baseY}" stroke="#1c2530" stroke-width="1.2" stroke-dasharray="3 3"/>`
    );
    parts.push(`<circle cx="${hx}" cy="${hy}" r="5" fill="#ffffff" stroke="#1c2530" stroke-width="2"/>`);
  }
  parts.push("</svg>");
  return parts.join("");
}
