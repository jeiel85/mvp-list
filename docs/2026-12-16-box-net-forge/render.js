// Pure SVG string builders (no DOM access) for screen preview, export and print.
import { PRINT } from './logic.js';

const FACE_COLORS = {
  wall: '#e4bf8c',
  lid: '#edd4ab',
  bottom: '#e8c594',
  dust: '#d7ae7b',
  tab: '#c99864',
  tuck: '#e8c99b',
};

const CUT = '#3a2e28';
const FOLD = '#2d6f95';
const PAPER = '#fffaf2';

export function esc(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function fmt(n, digits = 1) {
  const s = Number(n).toFixed(digits);
  return s.replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
}

function shadeColor(hex, factor) {
  const num = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((num >> 16) & 255) * factor));
  const g = Math.min(255, Math.round(((num >> 8) & 255) * factor));
  const b = Math.min(255, Math.round((num & 255) * factor));
  return `rgb(${r},${g},${b})`;
}

function polyPoints(points) {
  return points.map(([x, y]) => `${fmt(x, 2)},${fmt(y, 2)}`).join(' ');
}

function faceLabelSvg(net, fontSize) {
  const out = [];
  for (const f of net.faces) {
    if (!f.label) continue;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let sx = 0;
    let sy = 0;
    for (const [x, y] of f.points) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
      sx += x;
      sy += y;
    }
    const w = maxX - minX;
    const h = maxY - minY;
    if (w < fontSize * 2.3 || h < fontSize * 1.35) continue;
    const cx = sx / f.points.length;
    const cy = sy / f.points.length;
    out.push(`<text x="${fmt(cx, 2)}" y="${fmt(cy + fontSize * 0.35, 2)}" text-anchor="middle" font-size="${fmt(fontSize, 2)}" fill="#5a4432" opacity="0.82">${esc(f.label)}</text>`);
  }
  return out.join('');
}

function linesSvg(lines, stroke, width, dash) {
  const dashAttr = dash ? ` stroke-dasharray="${dash}"` : '';
  return lines
    .map(([a, b]) => `<line x1="${fmt(a[0], 2)}" y1="${fmt(a[1], 2)}" x2="${fmt(b[0], 2)}" y2="${fmt(b[1], 2)}" stroke="${stroke}" stroke-width="${fmt(width, 2)}" stroke-linecap="round"${dashAttr}/>`)
    .join('');
}

function dimensionSvg(net, fSize, lineScale) {
  const { width: w, height: h } = net.bounds;
  const sw = 0.35 * lineScale;
  const font = fSize * 0.82;
  const y = h + 9;
  const x = w + 12;
  return `
    <g class="dimensions" stroke="#7d6e60" stroke-width="${fmt(sw, 2)}" fill="none">
      <line x1="0" y1="${fmt(h + 3, 2)}" x2="0" y2="${fmt(y + 3, 2)}"/>
      <line x1="${fmt(w, 2)}" y1="${fmt(h + 3, 2)}" x2="${fmt(w, 2)}" y2="${fmt(y + 3, 2)}"/>
      <line x1="0" y1="${fmt(y, 2)}" x2="${fmt(w, 2)}" y2="${fmt(y, 2)}"/>
      <line x1="${fmt(w + 3, 2)}" y1="0" x2="${fmt(x + 3, 2)}" y2="0"/>
      <line x1="${fmt(w + 3, 2)}" y1="${fmt(h, 2)}" x2="${fmt(x + 3, 2)}" y2="${fmt(h, 2)}"/>
      <line x1="${fmt(x, 2)}" y1="0" x2="${fmt(x, 2)}" y2="${fmt(h, 2)}"/>
      <rect x="${fmt(w / 2 - font * 3.4, 2)}" y="${fmt(y - font * 0.95, 2)}" width="${fmt(font * 6.8, 2)}" height="${fmt(font * 1.25, 2)}" fill="${PAPER}" stroke="none"/>
      <rect x="${fmt(x - font * 0.75, 2)}" y="${fmt(h / 2 - font * 3.2, 2)}" width="${fmt(font * 1.5, 2)}" height="${fmt(font * 6.4, 2)}" fill="${PAPER}" stroke="none"/>
    </g>
    <g fill="#6c5c4e" font-size="${fmt(font, 2)}" text-anchor="middle">
      <text x="${fmt(w / 2, 2)}" y="${fmt(y + font * 0.32, 2)}">${fmt(w, 1)}mm</text>
      <text x="${fmt(x, 2)}" y="${fmt(h / 2, 2)}" transform="rotate(90 ${fmt(x, 2)} ${fmt(h / 2, 2)})">${fmt(h, 1)}mm</text>
    </g>`;
}

export function renderFlatNetSvg(net, options = {}) {
  const screen = options.mode !== 'print';
  const legend = options.legend !== false;
  const w = net.bounds.width;
  const h = net.bounds.height;
  const padX = screen ? 27 : 15;
  const padTop = screen ? 14 : 9;
  const padBottom = legend ? (screen ? 44 : 20) : (screen ? 18 : 16);
  const vbX = -padX;
  const vbY = -padTop;
  const vbW = w + padX * 2;
  const vbH = h + padTop + padBottom;
  const labelSize = screen
    ? Math.min(20, Math.max(11, Math.min(w, h) * 0.058))
    : 4;
  const cutW = screen ? 1.8 : 0.32;
  const foldW = screen ? 1.4 : 0.3;
  const dash = screen ? '6 4' : '2.4 1.7';
  const lineScale = screen ? 2.2 : 1;
  const dimFont = screen ? Math.min(14, Math.max(9, Math.min(w, h) * 0.042)) : 3.2;

  const fills = net.faces
    .map((f) => `<polygon points="${polyPoints(f.points)}" fill="${FACE_COLORS[f.kind] || FACE_COLORS.wall}"/>`)
    .join('');
  const labels = faceLabelSvg(net, labelSize);
  const folds = linesSvg(net.folds, FOLD, foldW, dash);
  const cuts = linesSvg(net.cuts, CUT, cutW, null);
  const legendSvg = legend
    ? `<g class="legend" font-size="${fmt(screen ? 10 : 3.2, 2)}" fill="#51443a">
        <line x1="0" y1="${fmt(h + 25, 2)}" x2="16" y2="${fmt(h + 25, 2)}" stroke="${CUT}" stroke-width="${fmt(cutW, 2)}" stroke-linecap="round"/>
        <text x="20" y="${fmt(h + 25 + (screen ? 3.5 : 1.1), 2)}">실선 = 자르기</text>
        <line x1="${fmt(screen ? 86 : 38, 2)}" y1="${fmt(h + 25, 2)}" x2="${fmt(screen ? 102 : 54, 2)}" y2="${fmt(h + 25, 2)}" stroke="${FOLD}" stroke-width="${fmt(foldW, 2)}" stroke-dasharray="${dash}" stroke-linecap="round"/>
        <text x="${fmt(screen ? 106 : 58, 2)}" y="${fmt(h + 25 + (screen ? 3.5 : 1.1), 2)}">파선 = 접기</text>
      </g>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${fmt(vbX, 2)} ${fmt(vbY, 2)} ${fmt(vbW, 2)} ${fmt(vbH, 2)}" role="img" aria-label="${esc(net.styleName)} 전개도, 가로 ${fmt(w, 1)}mm 세로 ${fmt(h, 1)}mm">
    <rect x="${fmt(vbX, 2)}" y="${fmt(vbY, 2)}" width="${fmt(vbW, 2)}" height="${fmt(vbH, 2)}" fill="${PAPER}"/>
    <g class="panels">${fills}</g>
    <g class="labels" font-family="system-ui, -apple-system, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif">${labels}</g>
    <g class="fold-lines">${folds}</g>
    <g class="cut-lines">${cuts}</g>
    ${dimensionSvg(net, dimFont, lineScale)}
    ${legendSvg}
  </svg>`;
}

export function renderFoldedSvg(projected) {
  const b = projected.bounds;
  const size = Math.max(b.width, b.height, 1);
  const pad = Math.max(5, size * 0.07);
  const stroke = Math.max(0.45, size * 0.0028);
  const polys = projected.faces
    .map((f) => {
      const base = FACE_COLORS[f.kind] || FACE_COLORS.wall;
      return `<polygon points="${polyPoints(f.points2d)}" fill="${shadeColor(base, f.shade)}" stroke="#6e5338" stroke-width="${fmt(stroke, 2)}" stroke-linejoin="round"/>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${fmt(b.minX - pad, 2)} ${fmt(b.minY - pad, 2)} ${fmt(b.width + pad * 2, 2)} ${fmt(b.height + pad * 2, 2)}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="상자가 접히는 입체 미리보기">
    ${polys}
  </svg>`;
}

function registrationMarks(P) {
  const corners = [
    [P.marginX, P.marginTop],
    [P.marginX + P.usableW, P.marginTop],
    [P.marginX, P.marginTop + P.usableH],
    [P.marginX + P.usableW, P.marginTop + P.usableH],
  ];
  return `<g class="registration" stroke="#8b7d6e" stroke-width="0.25" stroke-linecap="round">
    ${corners.map(([x, y]) => `<line x1="${fmt(x - 3.2, 2)}" y1="${fmt(y, 2)}" x2="${fmt(x + 3.2, 2)}" y2="${fmt(y, 2)}"/><line x1="${fmt(x, 2)}" y1="${fmt(y - 3.2, 2)}" x2="${fmt(x, 2)}" y2="${fmt(y + 3.2, 2)}"/>`).join('')}
  </g>`;
}

export function renderPrintPageSvg(net, tiles, page) {
  const P = PRINT;
  const clipId = `tile-clip-${page.pageNumber}`;
  const fills = net.faces
    .map((f) => `<polygon points="${polyPoints(f.points)}" fill="${FACE_COLORS[f.kind] || FACE_COLORS.wall}" opacity="0.55"/>`)
    .join('');
  const labels = faceLabelSvg(net, 3.4);
  const folds = linesSvg(net.folds, FOLD, 0.3, '2.4 1.7');
  const cuts = linesSvg(net.cuts, CUT, 0.35, null);
  const d = net.dims;
  const header = `${net.styleName} · ${fmt(d.length, 1)}×${fmt(d.width, 1)}×${fmt(d.height, 1)}mm · 두께 ${fmt(d.thickness, 1)}mm`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${P.pageW} ${P.pageH}" class="print-svg" font-family="system-ui, -apple-system, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif" role="img" aria-label="A4 인쇄 페이지 ${page.pageNumber} / ${page.total}">
    <title>${esc(net.styleName)} A4 인쇄 ${page.pageNumber}/${page.total}</title>
    <defs><clipPath id="${clipId}"><rect x="${P.marginX}" y="${P.marginTop}" width="${P.usableW}" height="${P.usableH}"/></clipPath></defs>
    <rect x="0" y="0" width="${P.pageW}" height="${P.pageH}" fill="#ffffff"/>
    <g font-size="3.2" fill="#372d26">
      <text x="${P.marginX}" y="10.5" font-weight="700">${esc(header)}</text>
      <text x="${P.marginX + P.usableW}" y="10.5" text-anchor="end">${page.pageNumber} / ${page.total} · ${esc(page.label)}</text>
    </g>
    <g clip-path="url(#${clipId})">
      <g transform="translate(${fmt(page.offsetX, 3)} ${fmt(page.offsetY, 3)})">
        <g class="panels">${fills}</g>
        <g class="labels">${labels}</g>
        <g class="fold-lines">${folds}</g>
        <g class="cut-lines">${cuts}</g>
      </g>
    </g>
    ${registrationMarks(P)}
    <g font-size="3.05" fill="#51443a">
      <line x1="${P.marginX}" y1="282.6" x2="${P.marginX + 9}" y2="282.6" stroke="${CUT}" stroke-width="0.35" stroke-linecap="round"/>
      <text x="${P.marginX + 11.5}" y="283.7">실선 = 자르기</text>
      <line x1="${P.marginX + 43}" y1="282.6" x2="${P.marginX + 52}" y2="282.6" stroke="${FOLD}" stroke-width="0.3" stroke-dasharray="2.4 1.7" stroke-linecap="round"/>
      <text x="${P.marginX + 54.5}" y="283.7">파선 = 접기</text>
      <text x="${P.marginX + 90}" y="283.7">A4 · 배율 100% · 타일 경계의 십자 표시를 맞춰 이어 붙이세요</text>
      <text x="${P.marginX}" y="290.4" opacity="0.85">접착 탭에는 얇게 풀칠하고, 접는 선을 먼저 접어 자국을 낸 뒤 자르면 깔끔합니다.</text>
    </g>
  </svg>`;
}

export function renderPrintPages(net, tiles) {
  return tiles.pages.map((page) => renderPrintPageSvg(net, tiles, page));
}

export function renderExportSvg(net) {
  const inner = renderFlatNetSvg(net, { mode: 'print', legend: true });
  const match = inner.match(/viewBox="([^"]+)"/);
  const vb = match ? match[1] : '0 0 100 100';
  const parts = vb.split(/\s+/).map(Number);
  const w = parts[2] || 100;
  const h = parts[3] || 100;
  const body = inner.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  const d = net.dims;
  const desc = `${net.styleName} 전개도. 안치수 가로 ${fmt(d.length, 1)}mm, 세로 ${fmt(d.width, 1)}mm, 높이 ${fmt(d.height, 1)}mm, 두께 ${fmt(d.thickness, 1)}mm. 실선은 자르기, 파선은 접기.`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(w, 2)}mm" height="${fmt(h, 2)}mm" viewBox="${vb}" font-family="system-ui, -apple-system, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif">
  <title>${esc(net.styleName)} 전개도</title>
  <desc>${esc(desc)}</desc>
  ${body}
</svg>
`;
}

export function exportFileName(net) {
  const d = net.dims;
  const n = (v) => fmt(v, 1).replace('.', 'p');
  return `box-net-${net.style}-${n(d.length)}x${n(d.width)}x${n(d.height)}-t${n(d.thickness)}.svg`;
}
