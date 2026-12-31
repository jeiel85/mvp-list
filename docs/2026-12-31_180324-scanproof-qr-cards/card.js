// Pure card design logic: palettes, layout, SVG rendering, scan-confidence scoring.
import { SAMPLE_FIELDS, TYPE_IDS, defaultFields } from './logic.js';
import { maxPayloadBytes } from './qr.js';

export const PALETTES = [
  { id: 'ivory', name: '아이보리', bg: '#FBF6EC', fg: '#201A17', muted: '#6B5B4B', accent: '#C2410C', qrDark: '#14100D', qrLight: '#FFFFFF' },
  { id: 'night', name: '밤색', bg: '#11161C', fg: '#F7F3EA', muted: '#B9C2CC', accent: '#F4B740', qrDark: '#0B0F14', qrLight: '#FFFFFF' },
  { id: 'mint', name: '민트', bg: '#ECF6F1', fg: '#0F2A25', muted: '#45665E', accent: '#0E7C66', qrDark: '#06231E', qrLight: '#FFFFFF' },
  { id: 'rose', name: '장밋빛', bg: '#FCF1F3', fg: '#37101F', muted: '#7A4A5A', accent: '#BE123C', qrDark: '#2A0A15', qrLight: '#FFFFFF' },
  { id: 'cobalt', name: '코발트', bg: '#EEF1FB', fg: '#111A3E', muted: '#4D5878', accent: '#4338CA', qrDark: '#0E1637', qrLight: '#FFFFFF' },
  { id: 'pastel', name: '파스텔', bg: '#F6F1F7', fg: '#2E2438', muted: '#655770', accent: '#8B5CF6', qrDark: '#6B7280', qrLight: '#FFFFFF' },
  { id: 'fog', name: '안개', bg: '#F4F4F4', fg: '#525252', muted: '#666666', accent: '#9CA3AF', qrDark: '#9AA1AA', qrLight: '#FFFFFF' },
];

export const SIZE_PRESETS = [
  { id: 'card', label: '명함 90×54mm', widthMm: 90, heightMm: 54, qrSizeMm: 28 },
  { id: 'mini', label: '미니 카드 74×105mm', widthMm: 74, heightMm: 105, qrSizeMm: 38 },
  { id: 'square', label: '스퀘어 70×70mm', widthMm: 70, heightMm: 70, qrSizeMm: 32 },
  { id: 'postcard', label: '엽서 105×148mm', widthMm: 105, heightMm: 148, qrSizeMm: 56 },
  { id: 'table', label: '테이블 카드 100×140mm', widthMm: 100, heightMm: 140, qrSizeMm: 54 },
];

export const LIMITS = { minW: 50, maxW: 210, minH: 30, maxH: 297, minQr: 14, maxQr: 150, minQuiet: 0, maxQuiet: 8 };
export const MIN_MODULE_MM = 0.4;
export const GOOD_MODULE_MM = 0.6;
export const MIN_CONTRAST = 4.5;
export const GOOD_CONTRAST = 7;
export const MIN_QUIET = 4;

export function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

function round(n, digits = 3) {
  const k = 10 ** digits;
  return Math.round(n * k) / k;
}

export function getPalette(id) {
  return PALETTES.find((p) => p.id === id) || PALETTES[0];
}

export function createDefaultCard() {
  return {
    id: 'draft',
    createdAt: null,
    updatedAt: null,
    type: 'wifi',
    fields: { ...SAMPLE_FIELDS.wifi },
    title: '무료 와이파이',
    subtitle: '카메라로 스캔해 바로 연결하세요',
    footer: '비밀번호: welcome2026',
    widthMm: 90,
    heightMm: 54,
    qrSizeMm: 28,
    ecc: 'M',
    quietZone: 4,
    palette: 'ivory',
    safeZone: false,
    cutGuides: true,
  };
}

export function normalizeCard(raw, fallbackId = 'imported') {
  if (!raw || typeof raw !== 'object') return null;
  const base = createDefaultCard();
  const type = TYPE_IDS.includes(raw.type) ? raw.type : 'wifi';
  const fields = { ...defaultFields(type), ...(raw.fields && typeof raw.fields === 'object' ? raw.fields : {}) };
  const num = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? clamp(Number(v), lo, hi) : d);
  const text = (v, d, max) => (typeof v === 'string' ? v.slice(0, max) : d);
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 80) : fallbackId,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : null,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : null,
    type,
    fields,
    title: text(raw.title, base.title, 60).trim(),
    subtitle: text(raw.subtitle, base.subtitle, 90),
    footer: text(raw.footer, base.footer, 90),
    widthMm: num(raw.widthMm, LIMITS.minW, LIMITS.maxW, base.widthMm),
    heightMm: num(raw.heightMm, LIMITS.minH, LIMITS.maxH, base.heightMm),
    qrSizeMm: num(raw.qrSizeMm, LIMITS.minQr, LIMITS.maxQr, base.qrSizeMm),
    ecc: ['L', 'M', 'Q', 'H'].includes(raw.ecc) ? raw.ecc : 'M',
    quietZone: Math.round(num(raw.quietZone, LIMITS.minQuiet, LIMITS.maxQuiet, base.quietZone)),
    palette: PALETTES.some((p) => p.id === raw.palette) ? raw.palette : 'ivory',
    safeZone: Boolean(raw.safeZone),
    cutGuides: raw.cutGuides === undefined ? true : Boolean(raw.cutGuides),
  };
}

function srgbToLinear(c) {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex) {
  let h = String(hex || '').replace('#', '').trim();
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return 0;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

export function contrastRatio(hexA, hexB) {
  const a = relativeLuminance(hexA);
  const b = relativeLuminance(hexB);
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  return (hi + 0.05) / (lo + 0.05);
}

function glyphUnits(ch) {
  if (ch === ' ') return 0.3;
  const code = ch.codePointAt(0);
  const wide =
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xff00 && code <= 0xff60);
  if (wide) return 1;
  if (/[iIl1.,:;'!|]/.test(ch)) return 0.3;
  if (/[A-Z@#%&MW]/.test(ch)) return 0.68;
  return 0.56;
}

export function textWidth(str, fontSize) {
  let units = 0;
  for (const ch of String(str)) units += glyphUnits(ch);
  return units * fontSize;
}

export function wrapText(text, maxWidth, fontSize, maxLines = 2) {
  const src = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!src) return { lines: [], truncated: false };
  const lines = [];
  let line = '';
  let lineW = 0;
  const push = () => {
    lines.push(line.replace(/\s+$/, ''));
    line = '';
    lineW = 0;
  };
  for (const token of src.split(/(\s+)/)) {
    if (!token) continue;
    if (/^\s+$/.test(token)) {
      if (line) {
        line += ' ';
        lineW += 0.3 * fontSize;
      }
      continue;
    }
    const tw = textWidth(token, fontSize);
    if (lineW + tw <= maxWidth) {
      line += token;
      lineW += tw;
      continue;
    }
    if (line) push();
    for (const ch of token) {
      const cw = glyphUnits(ch) * fontSize;
      if (lineW + cw > maxWidth && line) push();
      line += ch;
      lineW += cw;
    }
  }
  if (line) push();
  let truncated = false;
  if (lines.length > maxLines) {
    lines.length = maxLines;
    truncated = true;
  }
  if (truncated) {
    let last = lines[maxLines - 1];
    while (last && textWidth(last + '…', fontSize) > maxWidth) last = last.slice(0, -1);
    lines[maxLines - 1] = last.replace(/\s+$/, '') + '…';
  }
  return { lines, truncated };
}

function fitTitle(text, maxWidth, baseSize, maxLines) {
  let size = baseSize;
  let result = wrapText(text, maxWidth, size, maxLines);
  for (let i = 0; i < 5 && result.truncated; i++) {
    size *= 0.86;
    result = wrapText(text, maxWidth, size, maxLines);
  }
  return { size, lines: result.lines };
}

function placeLines(lines, x, startTop, fontSize, lineHeight) {
  return lines.map((text, i) => ({
    text,
    x: round(x, 2),
    y: round(startTop + fontSize * 0.84 + i * fontSize * lineHeight, 2),
  }));
}

export function computeLayout(card, qr) {
  const W = Number(card.widthMm) || 90;
  const H = Number(card.heightMm) || 54;
  const palette = getPalette(card.palette);
  const pad = round(clamp(Math.min(W, H) * 0.06, 3, 8), 2);
  const landscape = W > H * 1.18;
  const qz = clamp(Math.round(Number(card.quietZone) || 0), LIMITS.minQuiet, LIMITS.maxQuiet);
  const qzFactor = 1 + (2 * qz) / qr.size;
  const accentH = 1.1;
  const titleText = String(card.title ?? '').trim();
  const subtitleText = String(card.subtitle ?? '').trim();
  const footerText = String(card.footer ?? '').trim();

  let accent;
  let titleSize;
  let titleLines;
  let subSize;
  let subLines;
  let footSize;
  let footLines;
  let placedSub = [];
  let textX;
  let cursor;
  let qrSize;
  let qx;
  let qy;

  if (landscape) {
    const maxPanelH = Math.max(6, H - 2 * pad);
    const maxQr = Math.min((W * 0.46) / qzFactor, maxPanelH / qzFactor);
    qrSize = clamp(Number(card.qrSizeMm) || 28, Math.min(8, maxQr), maxQr);
    const moduleMm = qrSize / qr.size;
    const qzMm = moduleMm * qz;
    const panelSize = qrSize + 2 * qzMm;
    const panelX = W - pad - panelSize;
    const panelY = (H - panelSize) / 2;
    qx = panelX + qzMm;
    qy = panelY + qzMm;
    const textW = Math.max(12, panelX - pad - 2.2);
    textX = pad;
    const base = clamp(H * 0.105, 2.8, 6.8);
    const fit = fitTitle(titleText, textW, base, 2);
    titleSize = fit.size;
    titleLines = fit.lines;
    subSize = clamp(titleSize * 0.5, 1.9, 3.2);
    subLines = wrapText(subtitleText, textW, subSize, 2).lines;
    footSize = clamp(titleSize * 0.45, 1.8, 2.8);
    footLines = wrapText(footerText, textW, footSize, 2).lines;
    accent = { x: round(pad, 2), y: round(pad * 0.85, 2), w: round(Math.min(9, textW * 0.28), 2), h: accentH };
    const titleTop = accent.y + accentH + 2.2;
    cursor = titleTop;
    const placedTitle = placeLines(titleLines, textX, cursor, titleSize, 1.16);
    cursor += titleLines.length * titleSize * 1.16;
    if (subLines.length) {
      cursor += 1.4;
      placedSub = placeLines(subLines, textX, cursor, subSize, 1.25);
      cursor += subLines.length * subSize * 1.25;
    } else {
      placedSub = [];
    }
    const textBottom = cursor;
    let placedFoot = [];
    if (footLines.length) {
      const baseline = Math.max(textBottom + footSize + 1.1, H - pad);
      if (baseline - footSize * 0.9 > textBottom + 0.4 && baseline <= H - pad + 0.01) {
        placedFoot = footLines.map((text, i) => ({
          text,
          x: round(textX, 2),
          y: round(baseline - (footLines.length - 1 - i) * footSize * 1.2, 2),
        }));
      }
    }
    return {
      W, H, pad, landscape, palette, qz, qrSize, moduleMm, qx: round(qx, 3), qy: round(qy, 3),
      panel: { x: round(panelX, 3), y: round(panelY, 3), size: round(panelSize, 3) },
      accent,
      title: { size: round(titleSize, 3), lines: placedTitle },
      subtitle: { size: round(subSize, 3), lines: placedSub },
      footer: { size: round(footSize, 3), lines: placedFoot },
    };
  }

  const base = clamp(Math.min(W * 0.085, H * 0.055), 3.2, 8);
  const fit = fitTitle(titleText, W - 2 * pad, base, 2);
  titleSize = fit.size;
  titleLines = fit.lines;
  subSize = clamp(titleSize * 0.5, 2.0, 3.6);
  subLines = wrapText(subtitleText, W - 2 * pad, subSize, 2).lines;
  footSize = clamp(titleSize * 0.45, 1.8, 2.8);
  footLines = wrapText(footerText, W - 2 * pad, footSize, 2).lines;
  accent = { x: round(pad, 2), y: round(pad * 0.75, 2), w: round(Math.min(11, W * 0.16), 2), h: accentH };
  const titleTop = accent.y + accentH + 2.3;
  cursor = titleTop;
  const placedTitle = placeLines(titleLines, pad, cursor, titleSize, 1.16);
  cursor += titleLines.length * titleSize * 1.16;
  placedSub = [];
  if (subLines.length) {
    cursor += 1.6;
    placedSub = placeLines(subLines, pad, cursor, subSize, 1.25);
    cursor += subLines.length * subSize * 1.25;
  }
  const headerBottom = cursor + 1.2;
  let placedFoot = [];
  let footerTop = H - pad;
  if (footLines.length) {
    const lastBaseline = H - pad;
    placedFoot = footLines.map((text, i) => ({
      text,
      x: round(pad, 2),
      y: round(lastBaseline - (footLines.length - 1 - i) * footSize * 1.2, 2),
    }));
    footerTop = lastBaseline - (footLines.length - 1) * footSize * 1.2 - footSize * 0.95;
  }
  const availTop = headerBottom;
  const availBottom = Math.max(availTop + 6, footerTop - 1.8);
  const availH = availBottom - availTop;
  const maxQr = Math.min((W - 2 * pad) / qzFactor, availH / qzFactor);
  qrSize = clamp(Number(card.qrSizeMm) || 28, Math.min(6, maxQr), maxQr);
  const moduleMm = qrSize / qr.size;
  const qzMm = moduleMm * qz;
  const panelSize = qrSize + 2 * qzMm;
  const panelX = (W - panelSize) / 2;
  const panelY = availTop + (availH - panelSize) / 2;
  qx = panelX + qzMm;
  qy = panelY + qzMm;
  return {
    W, H, pad, landscape, palette, qz, qrSize, moduleMm, qx: round(qx, 3), qy: round(qy, 3),
    panel: { x: round(panelX, 3), y: round(panelY, 3), size: round(panelSize, 3) },
    accent,
    title: { size: round(titleSize, 3), lines: placedTitle },
    subtitle: { size: round(subSize, 3), lines: placedSub },
    footer: { size: round(footSize, 3), lines: placedFoot },
  };
}

export function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const FONT = "system-ui, -apple-system, 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', sans-serif";

export function buildCardContent(card, qr, options = {}) {
  const L = options.layout || computeLayout(card, qr);
  const p = L.palette;
  const out = [];
  const W = round(L.W);
  const H = round(L.H);
  out.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="${p.bg}"/>`);
  if (options.safeZone) {
    const inset = round(L.pad * 0.5, 2);
    out.push(
      `<rect x="${inset}" y="${inset}" width="${round(L.W - inset * 2)}" height="${round(L.H - inset * 2)}" fill="none" stroke="${p.accent}" stroke-width="0.35" stroke-dasharray="1.4 1.1" rx="1"/>`
    );
  }
  out.push(
    `<rect x="${L.accent.x}" y="${L.accent.y}" width="${L.accent.w}" height="${L.accent.h}" rx="${round(L.accent.h / 2, 2)}" fill="${p.accent}"/>`
  );
  const panelRx = L.qz === 0 ? 0 : round(Math.min(2.2, L.moduleMm * 2), 2);
  out.push(
    `<rect x="${L.panel.x}" y="${L.panel.y}" width="${L.panel.size}" height="${L.panel.size}" rx="${panelRx}" fill="${p.qrLight}"/>`
  );
  const m = L.moduleMm;
  const parts = [];
  for (let y = 0; y < qr.size; y++) {
    let x = 0;
    while (x < qr.size) {
      if (!qr.modules[y * qr.size + x]) {
        x++;
        continue;
      }
      const start = x;
      while (x < qr.size && qr.modules[y * qr.size + x]) x++;
      parts.push(`M${round(L.qx + start * m, 4)} ${round(L.qy + y * m, 4)}h${round((x - start) * m, 4)}v${round(m, 4)}h-${round((x - start) * m, 4)}z`);
    }
  }
  out.push(`<path d="${parts.join('')}" fill="${p.qrDark}" shape-rendering="crispEdges"/>`);
  for (const [key, color, weight] of [['title', p.fg, 700], ['subtitle', p.muted, 500], ['footer', p.muted, 500]]) {
    const block = L[key];
    for (const line of block.lines) {
      out.push(
        `<text x="${line.x}" y="${line.y}" font-family="${FONT}" font-size="${block.size}" font-weight="${weight}" fill="${color}">${escapeXml(line.text)}</text>`
      );
    }
  }
  return out.join('');
}

export function buildCardSvg(card, qr, options = {}) {
  const L = options.layout || computeLayout(card, qr);
  const pxPerMm = options.pxPerMm;
  const dims = pxPerMm
    ? `width="${Math.round(L.W * pxPerMm)}" height="${Math.round(L.H * pxPerMm)}"`
    : `width="${round(L.W)}mm" height="${round(L.H)}mm"`;
  const label = options.label ? ` role="img" aria-label="${escapeXml(options.label)}"` : '';
  const inner = buildCardContent(card, qr, { ...options, layout: L });
  return `<svg xmlns="http://www.w3.org/2000/svg" ${dims} viewBox="0 0 ${round(L.W)} ${round(L.H)}"${label}>${inner}</svg>`;
}

function grade(value, good, warn) {
  if (value >= good) return 'good';
  if (value >= warn) return 'warn';
  return 'bad';
}

export function assessCard(card, qr) {
  const layout = computeLayout(card, qr);
  const p = layout.palette;
  const contrast = contrastRatio(p.qrDark, p.qrLight);
  const textContrast = contrastRatio(p.fg, p.bg);
  const moduleMm = layout.moduleMm;
  const qz = layout.qz;
  const maxBytes = maxPayloadBytes(qr.ecc);

  const contrastStatus = grade(contrast, GOOD_CONTRAST, MIN_CONTRAST);
  const moduleStatus = grade(moduleMm, GOOD_MODULE_MM, MIN_MODULE_MM);
  const quietStatus = grade(qz, MIN_QUIET, 2);
  const textStatus = grade(textContrast, 4.5, 3);
  const payloadStatus = qr.bytes <= maxBytes ? 'good' : 'bad';

  const checks = [
    {
      id: 'contrast', label: 'QR 대비', status: contrastStatus,
      value: `${contrast.toFixed(1)}:1`,
      detail: contrastStatus === 'good' ? '권장 7:1 이상을 넘었습니다.' : `권장 ${GOOD_CONTRAST}:1 이상이 필요합니다.`,
    },
    {
      id: 'module', label: '모듈 크기', status: moduleStatus,
      value: `${moduleMm.toFixed(2)}mm`,
      detail: moduleStatus === 'good' ? '작은 인쇄에서도 또렷한 크기입니다.' : `QR 한 칸이 ${GOOD_MODULE_MM}mm 이상이어야 안전합니다.`,
    },
    {
      id: 'quiet', label: '여백(콰이어트 존)', status: quietStatus,
      value: `${qz}모듈`,
      detail: quietStatus === 'good' ? '바깥 여백 4모듈을 확보했습니다.' : 'QR 둘레에 최소 4모듈의 빈 여백이 필요합니다.',
    },
    {
      id: 'text', label: '글자 대비', status: textStatus,
      value: `${textContrast.toFixed(1)}:1`,
      detail: textStatus === 'good' ? '제목과 배경의 대비가 충분합니다.' : '제목이 배경에 묻힐 수 있습니다.',
    },
    {
      id: 'payload', label: '내용 용량', status: payloadStatus,
      value: `${qr.bytes} / ${maxBytes}바이트`,
      detail: payloadStatus === 'good' ? `${qr.ecc} 레벨 · 버전 ${qr.version} (${qr.size}×${qr.size}모듈)` : '내용이 너무 길어 QR을 만들 수 없습니다.',
    },
  ];

  const warnings = [];
  let penalty = 0;
  for (const c of checks) {
    if (c.status === 'warn') {
      if (c.id === 'contrast') { penalty += 15; warnings.push(`QR 대비가 ${contrast.toFixed(1)}:1로 낮습니다. 더 진한 QR 색의 팔레트를 고르세요.`); }
      if (c.id === 'module') { penalty += 20; warnings.push(`QR 모듈이 ${moduleMm.toFixed(2)}mm로 작습니다. QR 크기를 키우거나 내용을 줄이세요.`); }
      if (c.id === 'quiet') { penalty += 15; warnings.push('QR 바깥 여백이 4모듈보다 좁습니다. 인쇄 후 스캔이 어려울 수 있습니다.'); }
      if (c.id === 'text') { penalty += 8; warnings.push('제목 글자 대비가 낮아 읽기 어려울 수 있습니다.'); }
    }
    if (c.status === 'bad') {
      if (c.id === 'contrast') { penalty += 35; warnings.push(`QR 대비가 ${contrast.toFixed(1)}:1밖에 안 됩니다. 이 팔레트로는 스캔이 실패할 수 있습니다.`); }
      if (c.id === 'module') { penalty += 45; warnings.push(`QR 모듈이 ${moduleMm.toFixed(2)}mm로 너무 작습니다. QR 크기를 키우세요.`); }
      if (c.id === 'quiet') { penalty += 30; warnings.push('QR 여백이 거의 없습니다. 여백을 4모듈로 늘리세요.'); }
      if (c.id === 'text') { penalty += 18; warnings.push('제목과 배경의 대비가 너무 낮습니다.'); }
      if (c.id === 'payload') { penalty += 60; warnings.push('내용이 최대 용량을 넘었습니다.'); }
    }
  }
  const score = clamp(100 - penalty, 0, 100);
  const level = checks.some((c) => c.status === 'bad') ? 'bad' : checks.some((c) => c.status === 'warn') ? 'warn' : 'good';
  const levelLabel = level === 'good' ? '스캔 성공 가능성 높음' : level === 'warn' ? '주의가 필요해요' : '스캔 실패 위험';
  const dense = qr.version <= 4 ? 1 : qr.version <= 9 ? 0.82 : qr.version <= 16 ? 0.65 : 0.5;
  const contrastFactor = clamp(contrast / GOOD_CONTRAST, 0.35, 1);
  const distanceM = Math.max(0.2, Math.round(layout.qrSize * 0.08 * dense * contrastFactor * 10) / 10);

  return {
    score, level, levelLabel, contrast, textContrast, moduleMm, quietZone: qz,
    bytes: qr.bytes, maxBytes, distanceM, checks, warnings, layout,
  };
}

export function cardLabel(card) {
  return String(card.title || '').trim() || '이름 없는 카드';
}
