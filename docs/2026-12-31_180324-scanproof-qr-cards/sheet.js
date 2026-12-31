// Pure A4 print-sheet builder and library import/export helpers.
import { buildCardContent } from './card.js';
import { normalizeCard } from './card.js';

export const A4 = { width: 210, height: 297, margin: 6, gap: 3 };

export function buildSheetPlan(card, copies) {
  const W = Number(card.widthMm) || 90;
  const H = Number(card.heightMm) || 54;
  const cols = Math.max(1, Math.floor((A4.width - 2 * A4.margin + A4.gap) / (W + A4.gap)));
  const rows = Math.max(1, Math.floor((A4.height - 2 * A4.margin + A4.gap) / (H + A4.gap)));
  const capacity = cols * rows;
  const requested = Math.max(1, Math.round(Number(copies) || 1));
  const used = Math.min(requested, capacity);
  const gridW = cols * W + (cols - 1) * A4.gap;
  const gridH = rows * H + (rows - 1) * A4.gap;
  const offsetX = (A4.width - gridW) / 2;
  const offsetY = (A4.height - gridH) / 2;
  const items = [];
  for (let i = 0; i < used; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    items.push({ x: offsetX + col * (W + A4.gap), y: offsetY + row * (H + A4.gap) });
  }
  return { width: W, height: H, cols, rows, capacity, requested, used, clamped: used < requested, items };
}

export function buildSheetSvg(card, qr, options = {}) {
  const copies = options.copies ?? 4;
  const cutGuides = options.cutGuides !== false;
  const plan = buildSheetPlan(card, copies);
  const inner = buildCardContent(card, qr, { layout: options.layout });
  const out = [];
  out.push(`<rect x="0" y="0" width="${A4.width}" height="${A4.height}" fill="#FFFFFF"/>`);
  for (const item of plan.items) {
    out.push(
      `<svg x="${item.x}" y="${item.y}" width="${plan.width}" height="${plan.height}" viewBox="0 0 ${plan.width} ${plan.height}">${inner}</svg>`
    );
    if (cutGuides) {
      out.push(buildCropMarks(item.x, item.y, plan.width, plan.height));
    }
  }
  out.push(
    `<text x="${A4.width / 2}" y="${A4.height - 4}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="2.6" fill="#6B7280">A4 인쇄 시트 · ${plan.used}장 · 실제 크기(100%)로 인쇄하세요</text>`
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${A4.width}mm" height="${A4.height}mm" viewBox="0 0 ${A4.width} ${A4.height}">${out.join('')}</svg>`;
}

function buildCropMarks(x, y, w, h) {
  const len = 3;
  const gap = 1.2;
  const stroke = 'stroke="#8A94A3" stroke-width="0.2"';
  const seg = (x1, y1, x2, y2) => `<line x1="${r(x1)}" y1="${r(y1)}" x2="${r(x2)}" y2="${r(y2)}" ${stroke}/>`;
  return [
    seg(x - gap - len, y, x - gap, y), seg(x, y - gap - len, x, y - gap),
    seg(x + w + gap, y, x + w + gap + len, y), seg(x + w, y - gap - len, x + w, y - gap),
    seg(x - gap - len, y + h, x - gap, y + h), seg(x, y + h + gap, x, y + h + gap + len),
    seg(x + w + gap, y + h, x + w + gap + len, y + h), seg(x + w, y + h + gap, x + w, y + h + gap + len),
  ].join('');
}

function r(n) {
  return Math.round(n * 1000) / 1000;
}

export function parseLibraryJson(text) {
  let data;
  try {
    data = JSON.parse(String(text ?? ''));
  } catch {
    return { ok: false, cards: [], error: 'JSON 파일을 읽을 수 없습니다. 내보낸 파일인지 확인하세요.' };
  }
  const arr = Array.isArray(data) ? data : data && Array.isArray(data.cards) ? data.cards : null;
  if (!arr) {
    return { ok: false, cards: [], error: '카드 목록(배열) 형식이 아닙니다.' };
  }
  const cards = [];
  for (const raw of arr) {
    const card = normalizeCard(raw, '');
    if (card) cards.push(card);
  }
  if (!cards.length) {
    return { ok: false, cards: [], error: '가져올 수 있는 카드가 없습니다.' };
  }
  return { ok: true, cards, error: '' };
}

export function serializeLibrary(cards, exportedAt = Date.now()) {
  return JSON.stringify(
    { app: 'scanproof-qr-cards', version: 1, exportedAt: new Date(exportedAt).toISOString(), cards },
    null,
    2
  );
}

export function safeFileName(name) {
  const cleaned = String(name || '')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'qr-card';
}
