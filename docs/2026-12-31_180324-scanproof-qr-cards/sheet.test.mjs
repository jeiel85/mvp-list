import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeQR } from './qr.js';
import { buildPayload } from './logic.js';
import { createDefaultCard } from './card.js';
import {
  buildSheetPlan, buildSheetSvg, parseLibraryJson, serializeLibrary, safeFileName, A4,
} from './sheet.js';

function defaultQr(card = createDefaultCard()) {
  return encodeQR(buildPayload(card.type, card.fields), { ecc: card.ecc });
}

test('A4 sheet plan fits cards in a grid and clamps copy count', () => {
  const card = createDefaultCard();
  const plan = buildSheetPlan(card, 4);
  assert.equal(plan.cols, 2);
  assert.equal(plan.rows, 5);
  assert.equal(plan.capacity, 10);
  assert.equal(plan.used, 4);
  assert.equal(plan.clamped, false);
  assert.equal(plan.items.length, 4);
  for (const it of plan.items) {
    assert.ok(it.x >= A4.margin - 0.01 && it.y >= A4.margin - 0.01);
    assert.ok(it.x + 90 <= A4.width - A4.margin + 0.01);
    assert.ok(it.y + 54 <= A4.height - A4.margin + 0.01);
  }
  const over = buildSheetPlan(card, 99);
  assert.equal(over.used, 10);
  assert.equal(over.clamped, true);
  const none = buildSheetPlan(card, 0);
  assert.equal(none.used, 1);
});

test('sheet capacities vary by card size', () => {
  const base = createDefaultCard();
  const cap = (w, h) => buildSheetPlan({ ...base, widthMm: w, heightMm: h }, 1).capacity;
  assert.equal(cap(74, 105), 4);
  assert.equal(cap(70, 70), 6);
  assert.equal(cap(105, 148), 1);
  assert.equal(cap(100, 140), 2);
});

test('sheet SVG embeds each copy and draws crop marks', () => {
  const card = createDefaultCard();
  const qr = defaultQr(card);
  const svg = buildSheetSvg(card, qr, { copies: 4, cutGuides: true });
  assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 210 297">'));
  assert.equal((svg.match(/<svg x="/g) || []).length, 4);
  assert.equal((svg.match(/<line /g) || []).length, 32);
  assert.ok(svg.includes('무료 와이파이'));
  assert.ok(svg.includes('4장'));
  const noGuides = buildSheetSvg(card, qr, { copies: 2, cutGuides: false });
  assert.equal((noGuides.match(/<line /g) || []).length, 0);
  assert.equal((noGuides.match(/<svg x="/g) || []).length, 2);
  const clamped = buildSheetSvg(card, qr, { copies: 50 });
  assert.equal((clamped.match(/<svg x="/g) || []).length, 10);
});

test('library export/import round-trips cards', () => {
  const a = { ...createDefaultCard(), id: 'a', title: '카드 A', palette: 'night', createdAt: 1000, updatedAt: 2000 };
  const b = { ...createDefaultCard(), id: 'b', type: 'url', fields: { url: 'example.com' }, title: '카드 B' };
  const json = serializeLibrary([a, b], Date.UTC(2026, 11, 31));
  assert.ok(json.includes('"app": "scanproof-qr-cards"'));
  assert.ok(json.includes('2026-12-31T00:00:00.000Z'));
  const parsed = parseLibraryJson(json);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.error, '');
  assert.equal(parsed.cards.length, 2);
  assert.equal(parsed.cards[0].id, 'a');
  assert.equal(parsed.cards[0].palette, 'night');
  assert.equal(parsed.cards[0].createdAt, 1000);
  assert.equal(parsed.cards[1].type, 'url');
  assert.equal(parsed.cards[1].fields.url, 'example.com');
  assert.equal('email' in parsed.cards[1].fields, false);
});

test('library import accepts plain arrays and filters invalid entries', () => {
  const raw = JSON.stringify([null, 5, 'x', { type: 'text', fields: { text: 'hi' }, title: '메모' }]);
  const parsed = parseLibraryJson(raw);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.cards.length, 1);
  assert.equal(parsed.cards[0].title, '메모');
  assert.equal(parsed.cards[0].id, '');
});

test('library import rejects broken data with Korean messages', () => {
  assert.equal(parseLibraryJson('{not json').ok, false);
  assert.match(parseLibraryJson('{not json').error, /JSON/);
  assert.equal(parseLibraryJson('{"cards": 5}').ok, false);
  assert.match(parseLibraryJson('{"cards": 5}').error, /배열/);
  assert.equal(parseLibraryJson('[]').ok, false);
  assert.match(parseLibraryJson('[]').error, /가져올 수 있는/);
  assert.equal(parseLibraryJson('').ok, false);
});

test('safeFileName strips path characters and keeps a fallback', () => {
  assert.equal(safeFileName('매장 와이파이'), '매장-와이파이');
  assert.equal(safeFileName('a/b:c*d?"e"'), 'a-b-c-d-e');
  assert.equal(safeFileName('   '), 'qr-card');
  assert.equal(safeFileName('x'.repeat(80)).length, 48);
});
