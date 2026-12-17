import test from 'node:test';
import assert from 'node:assert/strict';
import logic from './logic.js';

const {
  COLS, ROWS, CELL_AREA_M2, TOTAL_TICKS, RAIN_TICKS, RAIN_PRESETS,
  createYard, applyBrush, gridsEqual, yardToSnapshot, normalizeSnapshot,
  snapshotToYard, effectiveElevation, createSim, stepSimulation,
  simulateStorm, waterSummary, compareSummaries, parseLayouts,
  serializeLayouts, upsertLayout, removeLayout, formatLiters,
  formatSignedLiters, formatPercent, formatDateTime, MAX_LAYOUTS
} = logic;

function filledYard(type) {
  const yard = createYard();
  yard.objects = yard.objects.map(() => type);
  return yard;
}

test('createYard builds a 24x16 yard with dry water and no objects', () => {
  const yard = createYard();
  assert.equal(yard.cols, 24);
  assert.equal(yard.rows, 16);
  assert.equal(yard.elev.length, 384);
  assert.equal(yard.objects.length, 384);
  assert.equal(yard.water.length, 384);
  assert.ok(yard.water.every((value) => value === 0));
  assert.ok(yard.objects.every((value) => value === null));
  assert.ok(yard.elev.every((value) => Number.isFinite(value) && value >= 0 && value <= 120));
  const min = Math.min(...yard.elev);
  const max = Math.max(...yard.elev);
  assert.ok(max - min > 8, '기본 지형에는 완만한 높낮이 차이가 있어야 한다');
});

test('effectiveElevation applies each structure height rule', () => {
  assert.equal(effectiveElevation(40, 'berm'), 49);
  assert.equal(effectiveElevation(40, 'swale'), 33);
  assert.equal(effectiveElevation(40, 'rainGarden'), 36);
  assert.equal(effectiveElevation(40, 'hard'), 40);
  assert.equal(effectiveElevation(40, null), 40);
  assert.equal(effectiveElevation(40, 'unknown'), 40);
});

test('raise brush lifts nearby cells, clamps at maximum, and clears water', () => {
  const yard = createYard();
  yard.water = yard.water.map(() => 5);
  const before = yard.elev[8 * COLS + 12];
  const corner = yard.elev[0];
  const next = applyBrush(yard, { x: 12, y: 8, tool: 'raise', size: 'medium' });
  const at = next.elev[8 * COLS + 12];
  assert.ok(at > before);
  assert.equal(next.elev[0], corner);
  assert.ok(next.water.every((value) => value === 0));
  assert.equal(yard.water[8 * COLS + 12], 5, '원본 상태를 변형하지 않는다');
  let current = next;
  for (let i = 0; i < 80; i += 1) {
    current = applyBrush(current, { x: 12, y: 8, tool: 'raise', size: 'large' });
  }
  assert.ok(current.elev.every((value) => value <= 120));
  assert.equal(current.elev[8 * COLS + 12], 120);
});

test('lower brush digs down and clamps at zero', () => {
  let yard = createYard();
  const before = yard.elev[8 * COLS + 12];
  const next = applyBrush(yard, { x: 12, y: 8, tool: 'lower', size: 'small' });
  assert.ok(next.elev[8 * COLS + 12] < before);
  for (let i = 0; i < 160; i += 1) {
    yard = applyBrush(yard, { x: 12, y: 8, tool: 'lower', size: 'large' });
  }
  assert.ok(yard.elev.every((value) => value >= 0));
  assert.equal(yard.elev[8 * COLS + 12], 0);
});

test('smooth brush pulls a spike toward its neighbors', () => {
  const yard = createYard();
  yard.elev[8 * COLS + 12] = 110;
  const meanBefore = yard.elev.reduce((sum, value) => sum + value, 0) / yard.elev.length;
  const next = applyBrush(yard, { x: 12, y: 8, tool: 'smooth', size: 'medium' });
  assert.ok(next.elev[8 * COLS + 12] < 110);
  assert.ok(next.elev[8 * COLS + 12] > yard.elev[8 * COLS + 11] - 5);
  const meanAfter = next.elev.reduce((sum, value) => sum + value, 0) / next.elev.length;
  assert.ok(meanAfter < meanBefore);
});

test('object placement and eraser change only structure cells', () => {
  const yard = createYard();
  const placed = applyBrush(yard, { x: 12, y: 8, tool: 'swale', size: 'medium' });
  const centerIndex = 8 * COLS + 12;
  assert.equal(placed.objects[centerIndex], 'swale');
  assert.equal(placed.objects[0], null);
  assert.deepEqual(placed.elev, yard.elev);
  assert.ok(placed.objects.filter(Boolean).length >= 1);
  const erased = applyBrush(placed, { x: 12, y: 8, tool: 'erase', size: 'large' });
  assert.ok(erased.objects.every((value) => value === null));
  assert.deepEqual(erased.elev, yard.elev);
  assert.ok(gridsEqual(erased, yard));
});

test('invalid tool or out-of-range coordinate returns an equal copy', () => {
  const yard = createYard();
  yard.water[5] = 3;
  const badTool = applyBrush(yard, { x: 3, y: 3, tool: 'vortex', size: 'medium' });
  const badCoord = applyBrush(yard, { x: 99, y: 3, tool: 'raise', size: 'medium' });
  assert.ok(gridsEqual(badTool, yard));
  assert.ok(gridsEqual(badCoord, yard));
  assert.equal(badTool.water[5], 3);
  assert.equal(badCoord.water[5], 3);
  assert.notEqual(badTool, yard);
});

test('simulation conserves water mass and keeps values finite', () => {
  for (const key of ['light', 'medium', 'storm']) {
    const result = simulateStorm(createYard(), key);
    const s = result.summary;
    const parts = s.surfaceL + s.infiltratedL + s.runoffL;
    assert.ok(Math.abs(parts - s.rainL) < 0.01, key + ' 물수지 합이 총 강우량과 맞아야 한다');
    assert.ok(Math.abs(s.rainL - RAIN_PRESETS[key].mm * COLS * ROWS * CELL_AREA_M2) < 0.01);
    assert.ok(s.retainedL >= 0 && s.runoffL >= 0 && s.infiltratedL >= 0 && s.surfaceL >= 0);
    assert.ok(s.retentionPct >= 0 && s.retentionPct <= 100);
    assert.ok(Math.abs(s.retentionPct + s.runoffPct - 100) < 0.001);
    assert.ok(result.yard.water.every((value) => Number.isFinite(value) && value >= 0));
  }
});

test('simulation stops after TOTAL_TICKS and rain stops after RAIN_TICKS', () => {
  const yard = createYard();
  let state = { yard, sim: createSim() };
  for (let i = 0; i < RAIN_TICKS; i += 1) {
    state = stepSimulation(state.yard, state.sim, 'medium');
  }
  const rainAtRainEnd = state.sim.rainMm;
  assert.ok(Math.abs(rainAtRainEnd - RAIN_PRESETS.medium.mm) < 0.001);
  for (let i = RAIN_TICKS; i < TOTAL_TICKS; i += 1) {
    state = stepSimulation(state.yard, state.sim, 'medium');
  }
  assert.equal(state.sim.tick, TOTAL_TICKS);
  assert.equal(state.sim.done, true);
  assert.equal(state.sim.rainMm, rainAtRainEnd);
  const afterDone = stepSimulation(state.yard, state.sim, 'medium');
  assert.equal(afterDone.sim, state.sim);
  assert.equal(afterDone.yard, state.yard);
});

test('single steps add rain only during the rainy phase', () => {
  const yard = createYard();
  const first = stepSimulation(yard, createSim(), 'storm');
  assert.equal(first.sim.tick, 1);
  assert.ok(Math.abs(first.sim.rainMm - RAIN_PRESETS.storm.mm / RAIN_TICKS) < 1e-9);
  assert.equal(first.sim.done, false);
  assert.equal(yard.water.every((value) => value === 0), true);
});

test('stronger rain presets produce more total rain and runoff', () => {
  const light = simulateStorm(createYard(), 'light').summary;
  const medium = simulateStorm(createYard(), 'medium').summary;
  const storm = simulateStorm(createYard(), 'storm').summary;
  assert.ok(light.rainL < medium.rainL && medium.rainL < storm.rainL);
  assert.ok(light.runoffL < medium.runoffL && medium.runoffL < storm.runoffL);
});

test('structures change infiltration and runoff in the expected direction', () => {
  const base = simulateStorm(createYard(), 'storm').summary;
  const hard = simulateStorm(filledYard('hard'), 'storm').summary;
  const swale = simulateStorm(filledYard('swale'), 'storm').summary;
  const garden = simulateStorm(filledYard('rainGarden'), 'storm').summary;
  assert.ok(hard.runoffL > base.runoffL);
  assert.equal(hard.infiltratedL, 0);
  assert.ok(swale.runoffL < base.runoffL);
  assert.ok(garden.runoffL < base.runoffL);
  assert.ok(garden.infiltratedL > base.infiltratedL);
  assert.ok(garden.runoffL < hard.runoffL);
  assert.ok(garden.retentionPct > hard.retentionPct);
});

test('a berm changes where water ends up compared with flat placement', () => {
  const open = createYard();
  const walled = createYard();
  for (let y = 0; y < ROWS; y += 1) {
    walled.objects[y * COLS + 12] = 'berm';
  }
  const a = simulateStorm(open, 'medium');
  const b = simulateStorm(walled, 'medium');
  assert.ok(a.yard.water.some((value, index) => Math.abs(value - b.yard.water[index]) > 0.01));
  assert.ok(b.summary.rainL > 0);
});

test('waterSummary and compareSummaries handle dry and wet states', () => {
  const yard = createYard();
  const dry = waterSummary(yard, createSim(), 'medium');
  assert.equal(dry.simulated, false);
  assert.equal(dry.rainL, 0);
  assert.equal(dry.retentionPct, 0);
  const result = simulateStorm(yard, 'medium');
  const before = result.summary;
  const current = { ...before, runoffL: before.runoffL - 100, retainedL: before.retainedL + 100, retentionPct: before.retentionPct + 5 };
  const cmp = compareSummaries(before, current);
  assert.equal(cmp.runoffDeltaL, -100);
  assert.equal(cmp.retainedDeltaL, 100);
  assert.equal(cmp.retentionDeltaPct, 5);
  assert.equal(compareSummaries(before, before).runoffDeltaL, 0);
});

test('simulateStorm is deterministic and leaves the input yard untouched', () => {
  const yard = createYard();
  const snapshot = JSON.stringify(yard);
  const a = simulateStorm(yard, 'storm');
  const b = simulateStorm(yard, 'storm');
  assert.deepEqual(a.summary, b.summary);
  assert.deepEqual(a.yard.water, b.yard.water);
  assert.equal(JSON.stringify(yard), snapshot);
  assert.ok(a.yard.water.some((value) => value > 0));
});

test('snapshots round-trip and reject malformed data', () => {
  const yard = applyBrush(createYard(), { x: 5, y: 5, tool: 'rainGarden', size: 'medium' });
  const snapshot = yardToSnapshot(yard);
  assert.equal(snapshot.water, undefined);
  const restored = snapshotToYard(snapshot);
  assert.ok(gridsEqual(restored, yard));
  assert.ok(restored.water.every((value) => value === 0));
  assert.equal(normalizeSnapshot(null), null);
  assert.equal(normalizeSnapshot({ cols: 2, rows: 2, elev: [1, 2], objects: [null, null] }), null);
  assert.equal(normalizeSnapshot({ ...snapshot, objects: snapshot.objects.map(() => 'lava') }), null);
  const badElev = snapshot.elev.slice();
  badElev[3] = Number.NaN;
  assert.equal(normalizeSnapshot({ ...snapshot, elev: badElev }), null);
  const outOfRange = snapshot.elev.slice();
  outOfRange[0] = 9999;
  const clamped = normalizeSnapshot({ ...snapshot, elev: outOfRange });
  assert.equal(clamped.elev[0], 120);
});

test('layout storage parsing is defensive and round-trips', () => {
  const snapshot = yardToSnapshot(createYard());
  const record = { name: '앞마당', savedAt: '2026-12-18T09:00:00.000Z', snapshot };
  const list = [record];
  const parsed = parseLayouts(serializeLayouts(list));
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].name, '앞마당');
  assert.deepEqual(parsed[0].snapshot, snapshot);
  assert.deepEqual(parseLayouts('not json'), []);
  assert.deepEqual(parseLayouts('{"name":"x"}'), []);
  assert.deepEqual(parseLayouts(null), []);
  assert.deepEqual(parseLayouts(JSON.stringify([{ name: '', snapshot }, { name: 'ok', snapshot: { bad: true } }])), []);
  const duplicates = parseLayouts(JSON.stringify([record, { ...record, name: '앞마당' }]));
  assert.equal(duplicates.length, 1);
});

test('upsertLayout validates names, overwrites duplicates, and caps the list', () => {
  const snapshot = yardToSnapshot(createYard());
  const blank = upsertLayout([], '   ', snapshot, '2026-01-01T00:00:00.000Z');
  assert.ok(blank.error);
  assert.equal(blank.layouts.length, 0);
  const tooLong = upsertLayout([], '가'.repeat(25), snapshot, '2026-01-01T00:00:00.000Z');
  assert.ok(tooLong.error);
  const first = upsertLayout([], '  텃밭  ', snapshot, '2026-01-01T00:00:00.000Z');
  assert.equal(first.action, 'created');
  assert.equal(first.record.name, '텃밭');
  assert.equal(first.layouts[0].name, '텃밭');
  const second = upsertLayout(first.layouts, '앞마당', snapshot, '2026-01-02T00:00:00.000Z');
  assert.equal(second.layouts.length, 2);
  assert.equal(second.layouts[0].name, '앞마당');
  const updated = upsertLayout(second.layouts, '텃밭', snapshot, '2026-01-03T00:00:00.000Z');
  assert.equal(updated.action, 'updated');
  assert.equal(updated.layouts.length, 2);
  assert.equal(updated.layouts[0].name, '텃밭');
  assert.equal(updated.layouts[0].savedAt, '2026-01-03T00:00:00.000Z');
  let list = [];
  for (let i = 0; i < MAX_LAYOUTS + 3; i += 1) {
    list = upsertLayout(list, '마당 ' + i, snapshot, '2026-01-0' + ((i % 9) + 1) + 'T00:00:00.000Z').layouts;
  }
  assert.equal(list.length, MAX_LAYOUTS);
  assert.equal(list[0].name, '마당 ' + (MAX_LAYOUTS + 2));
  assert.ok(!list.some((item) => item.name === '마당 0'));
  const removed = removeLayout(list, '마당 ' + (MAX_LAYOUTS + 2));
  assert.equal(removed.length, MAX_LAYOUTS - 1);
  assert.ok(!removed.some((item) => item.name === '마당 ' + (MAX_LAYOUTS + 2)));
  assert.equal(removeLayout(removed, '없는 마당').length, removed.length);
});

test('format helpers produce readable Korean-friendly output', () => {
  assert.equal(formatLiters(0), '0 L');
  assert.equal(formatLiters(1234.4), '1,234 L');
  assert.equal(formatLiters(-520), '-520 L');
  assert.equal(formatSignedLiters(120), '+120 L');
  assert.equal(formatSignedLiters(-50), '-50 L');
  assert.equal(formatSignedLiters(0), '0 L');
  assert.equal(formatPercent(58.4), '58%');
  assert.equal(formatPercent(Number.NaN), '0%');
  assert.equal(formatDateTime(''), '저장 시각 없음');
  assert.equal(formatDateTime('not-a-date'), '저장 시각 없음');
  assert.ok(formatDateTime('2026-12-18T09:05:00').includes('12월 18일'));
});
