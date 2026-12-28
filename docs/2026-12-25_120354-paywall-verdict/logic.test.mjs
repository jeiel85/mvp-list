import test from 'node:test';
import assert from 'node:assert/strict';
import {
  erf, normalCdf, parseNumber, validateExperiment, evaluateExperiment,
  validatePlan, planSample, MODE_LABELS, MIN_VISITORS_PER_VARIANT,
} from './logic.js';
import {
  formatKRW, formatSignedKRW, formatPct, formatPValue, formatDateTime,
  csvEscape, historyToCSV, historyToJSON,
} from './format.js';
import {
  loadState, saveState, addHistory, removeHistory, createEntry, normalizeEntry,
  emptyState, STORAGE_KEY,
} from './store.js';

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} !~ ${b}`);

const winningRaw = {
  mode: 'visitors', aVisitors: '1240', aConversions: '47', aPrice: '5,900',
  bVisitors: '1215', bConversions: '66', bPrice: '6,900', dailyVisitors: '300',
};

test('normalCdf and erf match known values', () => {
  close(normalCdf(0), 0.5);
  close(normalCdf(1.96), 0.975, 5e-4);
  close(normalCdf(-1.96), 0.025, 5e-4);
  close(normalCdf(2.5758), 0.995, 5e-4);
  close(erf(0), 0);
  assert.equal(normalCdf(Infinity), 1);
});

test('parseNumber accepts separators and rejects junk', () => {
  assert.equal(parseNumber(' 5,900 '), 5900);
  assert.equal(parseNumber('12.5'), 12.5);
  assert.equal(parseNumber(42), 42);
  assert.ok(Number.isNaN(parseNumber('')));
  assert.ok(Number.isNaN(parseNumber('12abc')));
  assert.ok(Number.isNaN(parseNumber('1e3')));
  assert.ok(Number.isNaN(parseNumber(null)));
});

test('validateExperiment reports per-field Korean errors', () => {
  const empty = validateExperiment({});
  assert.equal(empty.ok, false);
  for (const key of ['aVisitors', 'aConversions', 'aPrice', 'bVisitors', 'bConversions', 'bPrice', 'dailyVisitors']) {
    assert.ok(empty.errors[key], `missing error for ${key}`);
    assert.match(empty.errors[key], /입력해 주세요/);
  }
  const bad = validateExperiment({ ...winningRaw, aVisitors: '0', aConversions: '1.5', bConversions: '9999', bPrice: '-10', dailyVisitors: '2.5' });
  assert.equal(bad.ok, false);
  assert.match(bad.errors.aVisitors, /1 이상의 정수/);
  assert.match(bad.errors.aConversions, /정수/);
  assert.match(bad.errors.bConversions, /클 수 없어요/);
  assert.match(bad.errors.bPrice, /0 이상/);
  assert.match(bad.errors.dailyVisitors, /정수/);
});

test('validateExperiment accepts the sample and mode-specific labels', () => {
  const ok = validateExperiment(winningRaw);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.value, {
    mode: 'visitors', aVisitors: 1240, aConversions: 47, aPrice: 5900,
    bVisitors: 1215, bConversions: 66, bPrice: 6900, dailyVisitors: 300,
  });
  const trials = validateExperiment({ ...winningRaw, mode: 'trials', aConversions: '0', aPrice: '0' });
  assert.equal(trials.ok, true);
  assert.equal(trials.value.mode, 'trials');
  const err = validateExperiment({ ...winningRaw, mode: 'trials', bConversions: '9,999' });
  assert.match(err.errors.bConversions, /유료 전환 수는 B 체험 시작 수보다 클 수 없어요/);
  assert.equal(MODE_LABELS.trials.visitors, '체험 시작 수');
});

test('winning variant B gets SHIP with probability, lift and p-value', () => {
  const { value } = validateExperiment(winningRaw);
  const r = evaluateExperiment(value);
  assert.equal(r.verdict, 'SHIP');
  assert.equal(r.verdictLabel, '배포');
  assert.equal(r.sufficient, true);
  assert.ok(r.probB > 0.99 && r.probB < 1);
  assert.ok(Math.abs(r.liftPer1000 - 151185.8) < 1, `lift ${r.liftPer1000}`);
  assert.ok(r.pValue < 0.01);
  assert.ok(r.relativeLift > 0.6);
  assert.match(r.reason, /배포/);
  assert.match(r.reason, /151,186원/);
  assert.equal(r.remainingDays, null);
});

test('losing variant B gets ROLL_BACK with negative lift', () => {
  const { value } = validateExperiment({
    aVisitors: 1000, aConversions: 80, aPrice: 5900,
    bVisitors: 1000, bConversions: 50, bPrice: 5900, dailyVisitors: 400,
  });
  const r = evaluateExperiment(value);
  assert.equal(r.verdict, 'ROLL_BACK');
  assert.equal(r.verdictLabel, '되돌리기');
  assert.ok(r.probB < 0.01);
  assert.ok(r.liftPer1000 < 0);
  assert.match(r.reason, /되돌리세요/);
});

test('ambiguous result with enough traffic stays HOLD and estimates remaining days', () => {
  const { value } = validateExperiment({
    aVisitors: 2000, aConversions: 100, aPrice: 5000,
    bVisitors: 2000, bConversions: 110, bPrice: 5000, dailyVisitors: 500,
  });
  const r = evaluateExperiment(value);
  assert.equal(r.verdict, 'HOLD');
  assert.equal(r.sufficient, true);
  assert.ok(r.probB > 0.7 && r.probB < 0.8);
  assert.equal(r.remainingDays, 117);
  assert.match(r.guidance, /117일/);
});

test('small samples are held even when B looks much better', () => {
  const { value } = validateExperiment({
    aVisitors: 20, aConversions: 2, aPrice: 5000,
    bVisitors: 18, bConversions: 3, bPrice: 5000, dailyVisitors: 50,
  });
  const r = evaluateExperiment(value);
  assert.equal(r.verdict, 'HOLD');
  assert.equal(r.sufficient, false);
  assert.ok(r.probB > 0.5);
  assert.match(r.reason, /표본이 부족/);
  assert.match(r.reason, new RegExp(`최소 ${MIN_VISITORS_PER_VARIANT}명`));
  assert.match(r.guidance, /표본이 더 모인/);
});

test('too few total conversions is treated as insufficient', () => {
  const { value } = validateExperiment({
    aVisitors: 200, aConversions: 4, aPrice: 9900,
    bVisitors: 200, bConversions: 5, bPrice: 9900, dailyVisitors: 100,
  });
  const r = evaluateExperiment(value);
  assert.equal(r.verdict, 'HOLD');
  assert.equal(r.sufficient, false);
  assert.match(r.reason, /최소 10건/);
});

test('equal variants and both-free prices never produce SHIP', () => {
  const equal = evaluateExperiment(validateExperiment({
    aVisitors: 500, aConversions: 25, aPrice: 3000,
    bVisitors: 500, bConversions: 25, bPrice: 3000, dailyVisitors: 100,
  }).value);
  assert.equal(equal.verdict, 'HOLD');
  assert.equal(equal.probB, 0.5);
  assert.equal(equal.liftPer1000, 0);
  close(equal.pValue, 1);

  const free = evaluateExperiment(validateExperiment({
    aVisitors: 500, aConversions: 25, aPrice: 0,
    bVisitors: 500, bConversions: 100, bPrice: 0, dailyVisitors: 100,
  }).value);
  assert.equal(free.verdict, 'HOLD');
  assert.equal(free.sufficient, false);
  assert.match(free.reason, /0원/);
});

test('verdict follows revenue per visitor, not conversion rate alone', () => {
  const cheaperWorse = evaluateExperiment(validateExperiment({
    aVisitors: 2000, aConversions: 100, aPrice: 10000,
    bVisitors: 2000, bConversions: 140, bPrice: 5000, dailyVisitors: 500,
  }).value);
  assert.equal(cheaperWorse.verdict, 'ROLL_BACK');
  assert.ok(cheaperWorse.b.rate > cheaperWorse.a.rate);
  assert.ok(cheaperWorse.liftPer1000 < 0);
  assert.match(cheaperWorse.reason, /전환율.*높지만/);

  const pricierWinner = evaluateExperiment(validateExperiment({
    aVisitors: 2000, aConversions: 140, aPrice: 5000,
    bVisitors: 2000, bConversions: 100, bPrice: 10000, dailyVisitors: 500,
  }).value);
  assert.equal(pricierWinner.verdict, 'SHIP');
  assert.ok(pricierWinner.b.rate < pricierWinner.a.rate);
  assert.ok(pricierWinner.liftPer1000 > 0);
});

test('cost of waiting exposes daily upside and rollback risk', () => {
  const r = evaluateExperiment(validateExperiment(winningRaw).value);
  close(r.waiting.upsidePerDay, r.diff * 300);
  close(r.waiting.upsidePerMonth, r.diff * 300 * 30);
  close(r.waiting.rollbackLossPerMonthMax, r.diff * 300 * 30);
  close(r.waiting.rollbackLossPerMonthExpected, r.diff * 300 * 30 * r.probB);

  const loser = evaluateExperiment(validateExperiment({
    aVisitors: 1000, aConversions: 80, aPrice: 5900,
    bVisitors: 1000, bConversions: 50, bPrice: 5900, dailyVisitors: 400,
  }).value);
  assert.equal(loser.waiting.upsidePerDay, 0);
  assert.equal(loser.waiting.rollbackLossPerMonthMax, 0);
});

test('validatePlan catches bad ranges and impossible uplift', () => {
  const empty = validatePlan({});
  assert.equal(empty.ok, false);
  assert.ok(empty.errors.baselineRate && empty.errors.mde && empty.errors.dailyTraffic);
  const bad = validatePlan({ baselineRate: '0', mde: '-5', dailyTraffic: '1', confidence: '0.5', power: '0.5' });
  assert.equal(bad.ok, false);
  assert.match(bad.errors.baselineRate, /0보다 크고 100 이하/);
  assert.match(bad.errors.mde, /0보다 크고 500 이하/);
  assert.match(bad.errors.dailyTraffic, /2 이상의 정수/);
  assert.ok(bad.errors.confidence && bad.errors.power);
  const tooBig = validatePlan({ baselineRate: '80', mde: '50', dailyTraffic: '100', confidence: '0.95', power: '0.8' });
  assert.match(tooBig.errors.mde, /100%를 넘어요/);
  const ok = validatePlan({ baselineRate: '5', mde: '20', dailyTraffic: '200', confidence: '0.95', power: '0.8' });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.confidence, 0.95);
});

test('planSample computes required sample and days', () => {
  const plan = planSample({ baselineRate: 5, mde: 20, dailyTraffic: 200, confidence: 0.95, power: 0.8 });
  const expected = Math.ceil(((1.96 + 0.8416) ** 2 * (0.05 * 0.95 + 0.06 * 0.94)) / 0.01 ** 2);
  assert.equal(plan.nPerVariant, expected);
  assert.ok(plan.nPerVariant >= 8150 && plan.nPerVariant <= 8160, `n=${plan.nPerVariant}`);
  assert.equal(plan.total, expected * 2);
  assert.equal(plan.days, Math.ceil((expected * 2) / 200));
  assert.ok(plan.days > 80 && plan.days <= 82);
  close(plan.p2, 0.06);
  assert.equal(plan.expectedConversionsBaseline, Math.ceil(expected * 0.05));
  assert.equal(plan.expectedConversionsUplifted, Math.ceil(expected * 0.06));

  const stricter = planSample({ baselineRate: 5, mde: 20, dailyTraffic: 200, confidence: 0.99, power: 0.9 });
  assert.ok(stricter.nPerVariant > plan.nPerVariant);
  assert.ok(stricter.days > plan.days);
});

test('format helpers produce readable Korean money and percentages', () => {
  assert.equal(formatKRW(1234567.4), '1,234,567원');
  assert.equal(formatKRW(-5000), '-5,000원');
  assert.equal(formatSignedKRW(151185.8), '+151,186원');
  assert.equal(formatSignedKRW(-1200), '-1,200원');
  assert.equal(formatKRW(NaN), '–');
  assert.equal(formatPct(0.9634), '96.3%');
  assert.equal(formatPct(0.99999), '99.9%');
  assert.equal(formatPct(0.0001), '0.1%');
  assert.equal(formatPct(1), '100.0%');
  assert.equal(formatPct(null), '–');
  assert.equal(formatPValue(0.0004), '<0.001');
  assert.equal(formatPValue(0.0342), '0.034');
  assert.equal(csvEscape('a,b'), '"a,b"');
  assert.equal(csvEscape('he said "hi"'), '"he said ""hi"""');
  assert.notEqual(formatDateTime('2026-12-25T03:04:00Z'), '–');
  assert.equal(formatDateTime('nope'), '–');
});

test('CSV and JSON exports carry every entry and escape notes', () => {
  const now = new Date('2026-12-25T03:04:05Z');
  const raw = { ...winningRaw, note: '월 5,900원, "연" 결제\n테스트' };
  const { value } = validateExperiment(raw);
  const entry = createEntry(raw, value, evaluateExperiment(value), now);
  const csv = historyToCSV([entry]);
  assert.ok(csv.startsWith('\uFEFF저장시각,판정,'));
  assert.match(csv, /배포/);
  assert.match(csv, /"월 5,900원, ""연"" 결제\n테스트"/);
  assert.match(csv, /151186/);
  const json = JSON.parse(historyToJSON([entry], now));
  assert.equal(json.app, 'paywall-verdict');
  assert.equal(json.version, 1);
  assert.equal(json.exportedAt, now.toISOString());
  assert.equal(json.entries.length, 1);
  assert.equal(json.entries[0].input.aVisitors, 1240);

  assert.equal(historyToCSV([]).trim().split('\r\n').length, 1);
});

test('createEntry keeps inputs and verdict summary; loadState survives corrupt storage', () => {
  const now = new Date('2026-12-25T03:04:05Z');
  const { value } = validateExperiment(winningRaw);
  const result = evaluateExperiment(value);
  const entry = createEntry({ ...winningRaw, note: '  메모  ' }, value, result, now);
  assert.equal(entry.verdict, 'SHIP');
  assert.equal(entry.note, '메모');
  assert.equal(entry.savedAt, now.toISOString());
  assert.equal(entry.probB, result.probB);
  assert.equal(entry.input.aPrice, 5900);
  assert.equal(normalizeEntry(entry).input.bVisitors, 1215);
  assert.deepEqual(normalizeEntry(entry), entry);

  const mem = new Map();
  const storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v) };
  assert.deepEqual(loadState(storage), emptyState());
  assert.equal(saveState({ ...emptyState(), last: { raw: winningRaw } }, storage), true);
  assert.equal(JSON.parse(mem.get(STORAGE_KEY)).last.raw.aVisitors, '1240');
  mem.set(STORAGE_KEY, '{broken');
  assert.deepEqual(loadState(storage), emptyState());
  mem.set(STORAGE_KEY, JSON.stringify({ history: 'nope', view: 'evil' }));
  const repaired = loadState(storage);
  assert.deepEqual(repaired.history, []);
  assert.equal(repaired.view, 'verdict');
  const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.deepEqual(loadState(throwing), emptyState());
  assert.equal(saveState(emptyState(), throwing), false);
});

test('history helpers prepend, cap and remove entries', () => {
  let history = [];
  for (let i = 0; i < 5; i++) history = addHistory(history, { id: `e${i}` }, 3);
  assert.deepEqual(history.map((e) => e.id), ['e4', 'e3', 'e2']);
  assert.deepEqual(removeHistory(history, 'e3').map((e) => e.id), ['e4', 'e2']);
  assert.deepEqual(removeHistory(history, 'missing'), history);
});
