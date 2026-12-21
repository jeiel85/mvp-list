import test from 'node:test';
import assert from 'node:assert/strict';
import { createItem, markCancelled, toggleChecklist } from './logic.js';
import { serializeBackup, parseBackup, normalizeState, normalizeStoredItem } from './backup.js';

const NOW = new Date(2026, 11, 21, 12, 0, 0);

function sampleItems() {
  const a = createItem(
    {
      name: '구름 노트',
      chargeAt: '2026-12-25T09:30',
      price: '9900',
      cycle: 'monthly',
      leadMinutes: '1440',
      email: 'me@example.com',
      cancelUrl: 'https://example.com/cancel',
      checklistText: '해지 페이지 찾기\n해지 요청 보내기',
    },
    { now: NOW, id: 'it_a' },
  ).item;
  const b = createItem(
    {
      name: '별빛 음악',
      chargeAt: '2027-01-03T18:00',
      price: '7900',
      cycle: 'yearly',
      leadMinutes: '10080',
      email: '',
      cancelUrl: '',
      checklistText: '앱 메뉴에서 해지',
    },
    { now: NOW, id: 'it_b' },
  ).item;
  return [toggleChecklist(a, 0), markCancelled(b, new Date(2026, 11, 20, 8, 0))];
}

test('serializeBackup writes app id, version, pro flag and items', () => {
  const items = sampleItems();
  const parsed = JSON.parse(serializeBackup({ pro: true, items }, NOW));
  assert.equal(parsed.app, 'cancel-by-board');
  assert.equal(parsed.version, 1);
  assert.equal(parsed.exportedAt, NOW.toISOString());
  assert.equal(parsed.pro, true);
  assert.equal(parsed.items.length, 2);
});

test('serializeBackup to parseBackup round-trips items, checklist state and archive', () => {
  const items = sampleItems();
  const text = serializeBackup({ pro: true, items }, NOW);
  const res = parseBackup(text);
  assert.equal(res.ok, true);
  assert.equal(res.error, '');
  assert.equal(res.pro, true);
  assert.equal(res.skipped, 0);
  assert.equal(res.items.length, 2);
  const a = res.items.find((x) => x.id === 'it_a');
  assert.equal(a.name, '구름 노트');
  assert.equal(a.price, 9900);
  assert.equal(a.chargeAt, new Date(2026, 11, 25, 9, 30).toISOString());
  assert.deepEqual(a.checklist, [
    { id: 'c1', text: '해지 페이지 찾기', done: true },
    { id: 'c2', text: '해지 요청 보내기', done: false },
  ]);
  const b = res.items.find((x) => x.id === 'it_b');
  assert.equal(b.status, 'cancelled');
  assert.equal(b.cancelledAt, new Date(2026, 11, 20, 8, 0).toISOString());
  assert.equal(res.items.filter((x) => x.status === 'active').length, 1);
});

test('parseBackup rejects broken JSON and unrelated files with Korean messages', () => {
  const broken = parseBackup('{not json');
  assert.equal(broken.ok, false);
  assert.match(broken.error, /JSON/);
  const wrong = parseBackup(JSON.stringify({ app: 'other-app', items: [] }));
  assert.equal(wrong.ok, false);
  assert.match(wrong.error, /백업 파일/);
  assert.equal(parseBackup('[]').ok, false);
  assert.equal(parseBackup('null').ok, false);
});

test('parseBackup keeps valid items and skips malformed or duplicate ones', () => {
  const text = JSON.stringify({
    app: 'cancel-by-board',
    items: [
      null,
      { id: 'no-name', name: '', chargeAt: '2026-12-25T09:30', price: 100, cycle: 'monthly', leadMinutes: 1440 },
      { id: 'bad-date', name: 'X', chargeAt: 'not-a-date', price: 100, cycle: 'monthly', leadMinutes: 1440 },
      { id: 'ok', name: '좋은 항목', chargeAt: '2026-12-25T09:30:00.000Z', price: 100, cycle: 'monthly', leadMinutes: 1440 },
      { id: 'ok', name: '중복', chargeAt: '2026-12-26T09:30:00.000Z', price: 100, cycle: 'monthly', leadMinutes: 1440 },
    ],
  });
  const res = parseBackup(text);
  assert.equal(res.ok, true);
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].name, '좋은 항목');
  assert.equal(res.skipped, 4);
});

test('normalizeStoredItem accepts string checklist entries and falls back on unknown cycle', () => {
  const item = normalizeStoredItem({
    id: 'x1',
    name: '테스트',
    chargeAt: '2026-12-25T09:30:00.000Z',
    price: 0,
    cycle: 'weird',
    leadMinutes: 10080,
    checklist: ['첫째', { text: '둘째', done: true }],
  });
  assert.ok(item);
  assert.equal(item.cycle, 'monthly');
  assert.equal(item.checklist.length, 2);
  assert.equal(item.checklist[1].done, true);
  assert.equal(item.status, 'active');
});

test('normalizeState tolerates empty or corrupt values', () => {
  assert.deepEqual(normalizeState(null), { pro: false, items: [] });
  assert.deepEqual(normalizeState({ pro: 1, items: 'x' }), { pro: true, items: [] });
  assert.equal(normalizeStoredItem({}), null);
});
