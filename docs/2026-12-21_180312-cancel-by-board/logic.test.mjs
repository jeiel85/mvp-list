import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FREE_ITEM_LIMIT,
  LEAD_OPTIONS,
  DEFAULT_CHECKLIST,
  parseLocalDateTime,
  toDateTimeLocalValue,
  formatKoreanDateTime,
  formatWon,
  validateItem,
  createItem,
  updateItem,
  parseChecklistText,
  toggleChecklist,
  progressOf,
  markCancelled,
  restoreItem,
  activeItems,
  archiveItems,
  sortedActive,
  itemStatus,
  formatRemaining,
  formatCountdown,
  summarize,
  canAddItem,
  freeSlotsLeft,
} from './logic.js';

const NOW = new Date(2026, 11, 21, 12, 0, 0);

function validInput(overrides = {}) {
  return {
    name: '구름 노트',
    chargeAt: '2026-12-25T09:30',
    price: '9900',
    cycle: 'monthly',
    leadMinutes: '1440',
    email: 'me@example.com',
    cancelUrl: 'https://example.com/cancel',
    checklistText: '해지 페이지 찾기\n해지 요청 보내기',
    ...overrides,
  };
}

test('parseLocalDateTime accepts valid values and rejects impossible dates', () => {
  const d = parseLocalDateTime('2026-12-25T09:30');
  assert.equal(d.getFullYear(), 2026);
  assert.equal(d.getMonth(), 11);
  assert.equal(d.getDate(), 25);
  assert.equal(d.getHours(), 9);
  assert.equal(d.getMinutes(), 30);
  assert.equal(parseLocalDateTime('2026-02-31T10:00'), null);
  assert.equal(parseLocalDateTime('2026-13-01T10:00'), null);
  assert.equal(parseLocalDateTime('2026-12-25 09:30'), null);
  assert.equal(parseLocalDateTime(''), null);
  assert.equal(parseLocalDateTime('not-a-date'), null);
});

test('toDateTimeLocalValue round-trips with parseLocalDateTime', () => {
  const value = '2026-01-05T07:05';
  const round = toDateTimeLocalValue(parseLocalDateTime(value));
  assert.equal(round, value);
  assert.equal(toDateTimeLocalValue('nope'), '');
});

test('formatKoreanDateTime and formatWon render Korean text', () => {
  assert.equal(formatKoreanDateTime(new Date(2026, 11, 23, 15, 5)), '2026년 12월 23일 (수) 오후 3:05');
  assert.equal(formatKoreanDateTime(new Date(2026, 0, 1, 0, 0)), '2026년 1월 1일 (목) 오전 12:00');
  assert.equal(formatWon(12900), '12,900원');
  assert.equal(formatWon(0), '0원');
});

test('validateItem collects clear errors for every bad field', () => {
  const res = validateItem(
    { name: '  ', chargeAt: '2026-02-31T09:00', price: '-5', cycle: 'weekly', leadMinutes: '15', email: 'nope', cancelUrl: 'ftp://x' },
    { now: NOW },
  );
  assert.equal(res.ok, false);
  for (const key of ['name', 'chargeAt', 'price', 'cycle', 'leadMinutes', 'email', 'cancelUrl']) {
    assert.equal(typeof res.errors[key], 'string', `missing error for ${key}`);
  }
});

test('validateItem rejects empty and non-numeric price but allows zero', () => {
  assert.equal(validateItem(validInput({ price: '' }), { now: NOW }).errors.price.length > 0, true);
  assert.equal(validateItem(validInput({ price: 'abc' }), { now: NOW }).errors.price.length > 0, true);
  assert.equal(validateItem(validInput({ price: '12.5' }), { now: NOW }).errors.price.length > 0, true);
  assert.equal(validateItem(validInput({ price: '0' }), { now: NOW }).ok, true);
  assert.equal(validateItem(validInput({ price: '1,000' }), { now: NOW }).value.price, 1000);
});

test('validateItem accepts valid input and normalizes fields', () => {
  const res = validateItem(validInput({ name: '  구름 노트  ', email: '' }), { now: NOW });
  assert.equal(res.ok, true);
  assert.deepEqual(res.errors, {});
  assert.equal(res.value.name, '구름 노트');
  assert.equal(res.value.price, 9900);
  assert.equal(res.value.leadMinutes, 1440);
  assert.equal(res.value.chargeAt.getTime(), new Date(2026, 11, 25, 9, 30).getTime());
});

test('createItem builds a complete active item with checklist and ISO date', () => {
  const res = createItem(validInput(), { now: NOW, id: 'it_1' });
  assert.equal(res.ok, true);
  const item = res.item;
  assert.equal(item.id, 'it_1');
  assert.equal(item.status, 'active');
  assert.equal(item.cancelledAt, null);
  assert.equal(item.chargeAt, new Date(2026, 11, 25, 9, 30).toISOString());
  assert.equal(item.createdAt, NOW.toISOString());
  assert.deepEqual(item.checklist, [
    { id: 'c1', text: '해지 페이지 찾기', done: false },
    { id: 'c2', text: '해지 요청 보내기', done: false },
  ]);
});

test('createItem returns the same errors as validateItem and no item', () => {
  const res = createItem(validInput({ name: '' }), { now: NOW, id: 'it_x' });
  assert.equal(res.ok, false);
  assert.equal(res.item, undefined);
  assert.match(res.errors.name, /이름/);
});

test('parseChecklistText keeps done state for unchanged lines and drops blanks', () => {
  const prev = [
    { id: 'c1', text: 'A', done: true },
    { id: 'c2', text: 'B', done: false },
  ];
  const next = parseChecklistText('A\n\n  C  \nB', prev);
  assert.deepEqual(next, [
    { id: 'c1', text: 'A', done: true },
    { id: 'c2', text: 'C', done: false },
    { id: 'c3', text: 'B', done: false },
  ]);
});

test('toggleChecklist toggles one entry immutably and progressOf counts done', () => {
  const item = createItem(validInput(), { now: NOW, id: 'it_1' }).item;
  const toggled = toggleChecklist(item, 1);
  assert.equal(toggled.checklist[1].done, true);
  assert.equal(item.checklist[1].done, false);
  assert.deepEqual(progressOf(toggled), { done: 1, total: 2 });
  const guard = toggleChecklist(item, 99);
  assert.deepEqual(progressOf(guard), { done: 0, total: 2 });
});

test('updateItem edits fields, preserves checklist progress and rejects unknown ids', () => {
  const item = toggleChecklist(createItem(validInput(), { now: NOW, id: 'it_1' }).item, 0);
  const res = updateItem([item], 'it_1', validInput({ name: '구름 노트 플러스', checklistText: '해지 페이지 찾기\n새 할 일' }), { now: NOW });
  assert.equal(res.ok, true);
  assert.equal(res.items[0].name, '구름 노트 플러스');
  assert.equal(res.items[0].id, 'it_1');
  assert.equal(res.items[0].checklist[0].done, true);
  assert.equal(res.items[0].checklist[1].text, '새 할 일');
  assert.equal(res.items[0].checklist[1].done, false);
  const missing = updateItem([item], 'nope', validInput(), { now: NOW });
  assert.equal(missing.ok, false);
  assert.equal(typeof missing.errors.form, 'string');
});

test('itemStatus and formatCountdown follow overdue, soon, later, cancelled', () => {
  const base = createItem(validInput({ chargeAt: '2026-12-22T12:00', leadMinutes: '1440' }), { now: NOW, id: 'a' }).item;
  assert.equal(itemStatus(base, NOW), 'soon');
  assert.equal(formatCountdown(base, NOW), '1일 후');
  assert.equal(itemStatus(base, new Date(2026, 11, 21, 11, 0)), 'later');
  assert.equal(formatCountdown(base, new Date(2026, 11, 21, 11, 0)), '1일 1시간 후');
  assert.equal(itemStatus(base, new Date(2026, 11, 22, 12, 0)), 'overdue');
  assert.equal(formatCountdown(base, new Date(2026, 11, 22, 15, 0)), '3시간 지남');
  assert.equal(itemStatus(markCancelled(base, NOW), NOW), 'cancelled');
  assert.equal(formatCountdown(markCancelled(base, NOW), NOW), '해지 완료');
});

test('formatRemaining handles minutes, hours, days and tiny gaps', () => {
  assert.equal(formatRemaining(0), '1분 미만');
  assert.equal(formatRemaining(30 * 1000), '1분 미만');
  assert.equal(formatRemaining(45 * 60000), '45분');
  assert.equal(formatRemaining(125 * 60000), '2시간 5분');
  assert.equal(formatRemaining(25 * 3600000), '1일 1시간');
  assert.equal(formatRemaining(48 * 3600000), '2일');
});

test('markCancelled, restoreItem, archiveItems and activeItems manage archive', () => {
  const a = createItem(validInput({ name: 'A' }), { now: NOW, id: 'a' }).item;
  const b = createItem(validInput({ name: 'B' }), { now: NOW, id: 'b' }).item;
  const cancelledA = markCancelled(a, new Date(2026, 11, 21, 10, 0));
  const cancelledB = markCancelled(b, new Date(2026, 11, 22, 10, 0));
  const items = [cancelledA, cancelledB];
  assert.equal(cancelledA.status, 'cancelled');
  assert.equal(cancelledA.cancelledAt, new Date(2026, 11, 21, 10, 0).toISOString());
  assert.deepEqual(activeItems(items), []);
  assert.deepEqual(archiveItems(items).map((x) => x.id), ['b', 'a']);
  const restored = restoreItem(cancelledA);
  assert.equal(restored.status, 'active');
  assert.equal(restored.cancelledAt, null);
  assert.equal(a.status, 'active');
});

test('sortedActive sorts by charge time and excludes cancelled items', () => {
  const late = createItem(validInput({ name: '늦음', chargeAt: '2026-12-30T09:00' }), { now: NOW, id: 'late' }).item;
  const early = createItem(validInput({ name: '빠름', chargeAt: '2026-12-22T09:00' }), { now: NOW, id: 'early' }).item;
  const middle = createItem(validInput({ name: '중간', chargeAt: '2026-12-25T09:00' }), { now: NOW, id: 'mid' }).item;
  const gone = markCancelled(createItem(validInput({ name: '해지', chargeAt: '2026-12-21T13:00' }), { now: NOW, id: 'gone' }).item, NOW);
  assert.deepEqual(sortedActive([late, gone, middle, early]).map((x) => x.id), ['early', 'mid', 'late']);
});

test('summarize computes upcoming, overdue, yearly totals and counts', () => {
  const trial = createItem(validInput({ name: '체험', cycle: 'trial', price: '5000', chargeAt: '2026-12-22T12:00', leadMinutes: '1440' }), { now: NOW, id: 'trial' }).item;
  const monthly = createItem(validInput({ name: '월간', cycle: 'monthly', price: '10000', chargeAt: '2027-01-10T12:00', leadMinutes: '10080' }), { now: NOW, id: 'monthly' }).item;
  const yearly = createItem(validInput({ name: '연간', cycle: 'yearly', price: '120000', chargeAt: '2027-06-01T12:00', leadMinutes: '10080' }), { now: NOW, id: 'yearly' }).item;
  const overdue = createItem(validInput({ name: '지남', cycle: 'monthly', price: '7000', chargeAt: '2026-12-20T12:00', leadMinutes: '1440' }), { now: NOW, id: 'overdue' }).item;
  const gone = markCancelled(createItem(validInput({ name: '해지됨', price: '99999', cycle: 'monthly', chargeAt: '2026-12-22T12:00' }), { now: NOW, id: 'gone' }).item, NOW);
  const s = summarize([monthly, trial, yearly, overdue, gone], NOW);
  assert.equal(s.activeCount, 4);
  assert.equal(s.overdueCount, 1);
  assert.equal(s.soonCount, 1);
  assert.equal(s.upcomingTotal, 5000 + 10000 + 120000);
  assert.equal(s.overdueTotal, 7000);
  assert.equal(s.yearlyTotal, 5000 + 120000 + 120000 + 7000 * 12);
  assert.equal(s.monthlyEquivalent, 10000 + 10000 + 7000);
  assert.equal(s.next.id, 'overdue');
  assert.equal(s.nextStatus, 'overdue');
  const empty = summarize([], NOW);
  assert.equal(empty.next, null);
  assert.equal(empty.yearlyTotal, 0);
});

test('canAddItem enforces the free limit and Pro lifts it', () => {
  const items = Array.from({ length: FREE_ITEM_LIMIT }, (_, i) =>
    createItem(validInput({ name: `S${i}`, chargeAt: `2026-12-2${5 + i}T09:00` }), { now: NOW, id: `s${i}` }).item,
  );
  assert.equal(canAddItem(items, false), false);
  assert.equal(freeSlotsLeft(items, false), 0);
  assert.equal(canAddItem(items, true), true);
  assert.equal(freeSlotsLeft(items, true), Infinity);
  const withArchive = [...items, markCancelled(createItem(validInput({ name: 'old', chargeAt: '2026-12-22T09:00' }), { now: NOW, id: 'old' }).item, NOW)];
  assert.equal(activeItems(withArchive).length, FREE_ITEM_LIMIT);
  assert.equal(canAddItem(withArchive.slice(0, 2), false), true);
});

test('defaults are well formed', () => {
  assert.equal(DEFAULT_CHECKLIST.length, 4);
  assert.equal(LEAD_OPTIONS.every((o) => o.minutes > 0 && typeof o.label === 'string'), true);
});
