import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CATEGORIES, PARTS, MODELS, STORAGE_KEY, MAX_QTY,
  clampQty, emptyInventory, normalizeInventory, setQty, adjustQty, addParts,
  sampleInventory, totalOwned, categoryOwned, partName, categoryName,
  calcMatch, rankModels, sortRanked, checklistRows, fillMissing, inventoryRows,
  printModelData, printInventoryData, clampStep, stepShapesThrough,
  normalizeBuilt, markBuilt, unmarkBuilt, isBuilt, builtCount, builtEntries,
  todayISO, formatDateKo, summaryStats, normalizeState, serializeState, parseState,
} from './logic.js';

const modelById = (id) => MODELS.find((m) => m.id === id);

test('catalog covers all five required part categories with unique ids', () => {
  assert.deepEqual(CATEGORIES.map((c) => c.id), ['block', 'beam', 'pin', 'gear', 'wheel']);
  assert.equal(new Set(PARTS.map((p) => p.id)).size, PARTS.length);
  for (const part of PARTS) {
    assert.ok(CATEGORIES.some((c) => c.id === part.category), `unknown category for ${part.id}`);
    assert.ok(part.name.length > 0);
  }
});

test('model library has at least 12 original models with valid parts and steps', () => {
  assert.ok(MODELS.length >= 12);
  assert.equal(new Set(MODELS.map((m) => m.id)).size, MODELS.length);
  const partIds = new Set(PARTS.map((p) => p.id));
  for (const model of MODELS) {
    assert.ok(model.name && model.blurb, `${model.id} needs Korean name and blurb`);
    assert.ok(model.steps.length >= 2, `${model.id} needs multiple steps`);
    for (const [partId, qty] of Object.entries(model.parts)) {
      assert.ok(partIds.has(partId), `${model.id} uses unknown part ${partId}`);
      assert.ok(Number.isInteger(qty) && qty > 0);
    }
    for (const step of model.steps) {
      assert.ok(step.title && step.tip);
      assert.ok(Array.isArray(step.shapes) && step.shapes.length > 0);
      for (const shape of step.shapes) {
        assert.ok(['beam', 'block', 'pin', 'gear', 'wheel'].includes(shape.t));
        assert.ok(Number.isFinite(shape.x) && Number.isFinite(shape.y));
      }
    }
  }
});

test('clampQty keeps quantities as bounded non-negative integers', () => {
  assert.equal(clampQty('7'), 7);
  assert.equal(clampQty(3.9), 3);
  assert.equal(clampQty(-5), 0);
  assert.equal(clampQty('abc'), 0);
  assert.equal(clampQty(undefined), 0);
  assert.equal(clampQty(Number.POSITIVE_INFINITY), 0);
  assert.equal(clampQty(99999), MAX_QTY);
});

test('normalizeInventory drops unknown parts and repairs bad values', () => {
  const inv = normalizeInventory({ b2x2: '4', gear8: -2, bogus: 10, pin: 'x' });
  assert.equal(inv.b2x2, 4);
  assert.equal(inv.gear8, 0);
  assert.equal(inv.pin, 0);
  assert.equal('bogus' in inv, false);
  assert.deepEqual(normalizeInventory(null), emptyInventory());
});

test('setQty and adjustQty are pure and never mutate the input', () => {
  const base = emptyInventory();
  const next = setQty(base, 'beam5', 3);
  assert.equal(base.beam5, 0);
  assert.equal(next.beam5, 3);
  assert.equal(adjustQty(next, 'beam5', -5).beam5, 0);
  assert.equal(adjustQty(next, 'beam5', 2).beam5, 5);
  assert.equal(setQty(next, 'nope', 5).beam5, 3);
  const added = addParts(next, { beam5: 2, wheelS: 1, nope: 9 });
  assert.equal(added.beam5, 5);
  assert.equal(added.wheelS, 1);
  assert.equal(next.beam5, 3);
});

test('inventory totals and category totals add up', () => {
  const inv = addParts(emptyInventory(), { b2x2: 2, b2x4: 1, beam5: 3, pin: 4, gear8: 1, wheelS: 2 });
  assert.equal(totalOwned(inv), 13);
  const byCat = categoryOwned(inv);
  assert.equal(byCat.block, 3);
  assert.equal(byCat.beam, 3);
  assert.equal(byCat.pin, 4);
  assert.equal(byCat.gear, 1);
  assert.equal(byCat.wheel, 2);
  assert.equal(partName('pinLong'), '롱 핀');
  assert.equal(categoryName('gear'), '기어');
});

test('calcMatch reports buildable, partial and missing details', () => {
  const cart = modelById('mini-cart');
  const full = calcMatch(cart, addParts(sampleInventory(), { wheelS: 4 }));
  assert.equal(full.buildable, true);
  assert.deepEqual(full.missing, []);
  assert.equal(full.missingQty, 0);
  assert.equal(full.needed, 11);
  assert.equal(full.percent, 100);

  const empty = calcMatch(cart, emptyInventory());
  assert.equal(empty.buildable, false);
  assert.equal(empty.missingQty, 11);
  assert.equal(empty.percent, 0);
  assert.equal(empty.missing.length, 4);

  const partial = calcMatch(cart, addParts(emptyInventory(), { beam7: 2, pin: 4, wheelS: 1 }));
  assert.equal(partial.buildable, false);
  assert.equal(partial.missingQty, 4);
  assert.deepEqual(partial.missing, [
    { partId: 'b2x4', need: 1, have: 0, short: 1 },
    { partId: 'wheelS', need: 4, have: 1, short: 3 },
  ]);
  assert.equal(partial.percent, 64);
});

test('sample inventory makes several models buildable and ranks the closest first', () => {
  const ranked = rankModels(sampleInventory());
  assert.equal(ranked.length, MODELS.length);
  const buildable = ranked.filter((r) => r.match.buildable);
  assert.equal(buildable.length, 7);
  for (let i = 1; i < ranked.length; i += 1) {
    const prev = ranked[i - 1].match;
    const cur = ranked[i].match;
    assert.ok(prev.buildable || !cur.buildable, 'buildable models must come first');
    assert.ok(prev.missingQty <= cur.missingQty, 'missing parts must not increase');
  }
  const truck = ranked.at(-1);
  assert.equal(truck.model.id, 'mining-truck');
  assert.equal(truck.match.missingQty, 4);
  assert.deepEqual(truck.match.missing, [{ partId: 'wheelL', need: 4, have: 0, short: 4 }]);
  const nearMisses = ranked.filter((r) => !r.match.buildable && r.match.missingQty === 1);
  assert.equal(nearMisses.length, 4);
});

test('ranking with an empty drawer sorts by fewest parts needed', () => {
  const ranked = rankModels(emptyInventory());
  for (let i = 1; i < ranked.length; i += 1) {
    assert.ok(ranked[i - 1].match.needed <= ranked[i].match.needed);
  }
  assert.equal(ranked[0].model.id, 'spinning-top');
  assert.equal(ranked[0].match.needed, 4);
});

test('sortRanked supports name and parts sorting without losing items', () => {
  const ranked = rankModels(sampleInventory());
  const byName = sortRanked(ranked, 'name');
  assert.equal(byName.length, MODELS.length);
  assert.equal(byName[0].model.name.localeCompare(byName[1].model.name, 'ko') <= 0, true);
  const byParts = sortRanked(ranked, 'parts');
  for (let i = 1; i < byParts.length; i += 1) {
    assert.ok(byParts[i - 1].match.needed <= byParts[i].match.needed);
  }
  assert.deepEqual(sortRanked(ranked, 'match').map((r) => r.model.id), ranked.map((r) => r.model.id));
});

test('checklistRows and fillMissing tell you exactly what to prepare', () => {
  const cart = modelById('mini-cart');
  const inv = addParts(emptyInventory(), { beam7: 2, pin: 4, wheelS: 2 });
  const rows = checklistRows(cart, inv);
  const wheelRow = rows.find((r) => r.partId === 'wheelS');
  assert.deepEqual(wheelRow, {
    partId: 'wheelS', name: '소형 바퀴', categoryName: '바퀴', need: 4, have: 2, short: 2, ok: false,
  });
  assert.equal(rows.find((r) => r.partId === 'beam7').ok, true);
  const filled = fillMissing(inv, cart);
  assert.equal(filled.wheelS, 4);
  assert.equal(filled.b2x4, 1);
  assert.equal(inv.wheelS, 2);
  assert.equal(calcMatch(cart, filled).buildable, true);
});

test('inventoryRows groups every part under its category', () => {
  const rows = inventoryRows(sampleInventory());
  assert.equal(rows.length, 5);
  assert.equal(rows.reduce((sum, g) => sum + g.items.length, 0), PARTS.length);
  assert.equal(rows.find((g) => g.category === 'gear').items.length, 3);
});

test('print helpers produce checklist data for a model and the whole drawer', () => {
  const data = printModelData(modelById('mini-cart'), addParts(emptyInventory(), { beam7: 2, pin: 4, wheelS: 2 }));
  assert.equal(data.title, '미니 카트 부품 체크리스트');
  assert.equal(data.summary, '필요 11개 · 보유 8개 · 부족 3개');
  assert.equal(data.status, '부족한 부품 3개를 준비하세요.');
  assert.equal(data.rows.length, 4);
  const drawer = printInventoryData(sampleInventory(), '2026-12-26');
  assert.equal(drawer.title, '내 부품 서랍 체크리스트');
  assert.equal(drawer.summary, '총 37개 보유 · 2026-12-26');
  assert.equal(drawer.groups.length, 5);
});

test('step helpers accumulate shapes up to the chosen step and clamp bounds', () => {
  const model = modelById('mini-cart');
  assert.equal(clampStep(-3, 3), 0);
  assert.equal(clampStep(99, 3), 2);
  assert.equal(clampStep('1', 3), 1);
  assert.equal(clampStep(1, 0), 0);
  const first = stepShapesThrough(model, 0);
  const second = stepShapesThrough(model, 1);
  const last = stepShapesThrough(model, 99);
  assert.equal(first.length, 6);
  assert.equal(second.length, 7);
  assert.equal(last.length, 11);
  assert.equal(stepShapesThrough(model, 0)[0].c, '#e5484d');
});

test('built log marks, unmarks and normalizes entries purely', () => {
  let built = {};
  built = markBuilt(built, 'mini-cart', '2026-12-26');
  assert.equal(isBuilt(built, 'mini-cart'), true);
  assert.equal(builtCount(built), 1);
  assert.deepEqual(builtEntries(built).map((e) => e.model.id), ['mini-cart']);
  assert.equal(builtEntries(built)[0].date, '2026-12-26');
  const unknown = markBuilt(built, 'not-a-model', '2026-01-01');
  assert.deepEqual(unknown, built);
  const cleaned = normalizeBuilt({ 'mini-cart': '2026-12-26', bogus: 'x', 'gear-clocktower': 5 });
  assert.deepEqual(cleaned, { 'mini-cart': '2026-12-26' });
  assert.deepEqual(unmarkBuilt(built, 'mini-cart'), {});
  assert.equal(built['mini-cart'], '2026-12-26');
});

test('date formatting is stable', () => {
  assert.equal(todayISO(new Date(2026, 11, 26)), '2026-12-26');
  assert.equal(todayISO(new Date(2027, 0, 5)), '2027-01-05');
  assert.equal(formatDateKo('2026-12-26'), '2026. 12. 26.');
  assert.equal(formatDateKo('nonsense'), 'nonsense');
});

test('summaryStats reports owned parts, buildable count and closest models', () => {
  const built = markBuilt({}, 'spinning-top', '2026-12-26');
  const stats = summaryStats(sampleInventory(), built);
  assert.equal(stats.owned, 37);
  assert.equal(stats.buildable, 7);
  assert.equal(stats.built, 1);
  assert.equal(stats.totalModels, MODELS.length);
  assert.equal(stats.closest.length, 3);
  assert.equal(stats.closest[0].missingQty, 0);
});

test('state serialization round-trips and rejects corrupt data', () => {
  assert.equal(STORAGE_KEY, 'spare-parts-buildbook/v1');
  const state = { inventory: addParts(emptyInventory(), { beam5: 2 }), built: { 'mini-cart': '2026-12-26' } };
  const parsed = parseState(serializeState(state));
  assert.equal(parsed.inventory.beam5, 2);
  assert.equal(parsed.inventory.b2x2, 0);
  assert.deepEqual(parsed.built, { 'mini-cart': '2026-12-26' });
  assert.equal(parseState('not json'), null);
  assert.equal(parseState(''), null);
  assert.equal(parseState('[]'), null);
  assert.equal(parseState(null), null);
  const fallback = normalizeState({ inventory: { beam9: '3', junk: 1 }, built: { junk: 'x' } });
  assert.equal(fallback.inventory.beam9, 3);
  assert.deepEqual(fallback.built, {});
});
