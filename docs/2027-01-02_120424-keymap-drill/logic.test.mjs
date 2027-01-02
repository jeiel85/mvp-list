import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_LEVEL, LEVEL_INTERVALS,
  keyFromCode, chordFromEvent, normalizeKeyToken, normalizeChord, parseChord,
  normalizeForPlatform, matchKey,
  resolveChord, formatKeys, hintFor,
  nextProgress, deckStats, buildQueue,
  createSession, currentItemId, isSessionDone, answerSession, summarizeSession,
  answerRetryIds,
  dateKey, updateStreak, currentStreak, formatDuration,
  newId, validateCustomDeck, validateSingleItem,
} from './logic.js';

test('keyFromCode maps letters, digits, symbols, function and special keys', () => {
  assert.equal(keyFromCode('KeyP'), 'P');
  assert.equal(keyFromCode('Digit1'), '1');
  assert.equal(keyFromCode('Slash'), '/');
  assert.equal(keyFromCode('Backslash'), '\\');
  assert.equal(keyFromCode('BracketLeft'), '[');
  assert.equal(keyFromCode('Backquote'), '`');
  assert.equal(keyFromCode('Equal'), '=');
  assert.equal(keyFromCode('Period'), '.');
  assert.equal(keyFromCode('F12'), 'F12');
  assert.equal(keyFromCode('Space'), 'Space');
  assert.equal(keyFromCode('ArrowUp'), 'Up');
  assert.equal(keyFromCode('Escape'), 'Esc');
  assert.equal(keyFromCode('ShiftLeft'), null);
  assert.equal(keyFromCode('MetaRight'), null);
  assert.equal(keyFromCode('Numpad1'), null);
  assert.equal(keyFromCode(undefined), null);
});

test('chordFromEvent uses platform-aware Mod and canonical modifier order', () => {
  const ev = (code, mods = {}) => ({ code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods });
  assert.equal(chordFromEvent(ev('KeyP', { metaKey: true }), 'mac'), 'Mod+P');
  assert.equal(chordFromEvent(ev('KeyP', { ctrlKey: true }), 'win'), 'Mod+P');
  assert.equal(chordFromEvent(ev('KeyP', { ctrlKey: true }), 'mac'), 'Ctrl+P');
  assert.equal(chordFromEvent(ev('KeyP', { metaKey: true }), 'win'), 'Meta+P');
  assert.equal(chordFromEvent(ev('Digit1', { shiftKey: true }), 'win'), 'Shift+1');
  assert.equal(chordFromEvent(ev('Slash', { ctrlKey: true, shiftKey: true }), 'win'), 'Mod+Shift+/');
  assert.equal(chordFromEvent(ev('KeyP', { ctrlKey: true, altKey: true, shiftKey: true }), 'win'), 'Mod+Alt+Shift+P');
  assert.equal(chordFromEvent(ev('KeyP', { metaKey: true, ctrlKey: true, altKey: true }), 'mac'), 'Mod+Ctrl+Alt+P');
  assert.equal(chordFromEvent(ev('ShiftLeft', { shiftKey: true }), 'win'), null);
  assert.equal(chordFromEvent(ev('Numpad1'), 'win'), null);
});

test('normalizeChord accepts friendly aliases and rejects garbage', () => {
  assert.equal(normalizeChord('mod+shift+p'), 'Mod+Shift+P');
  assert.equal(normalizeChord('Shift+Mod+P'), 'Mod+Shift+P');
  assert.equal(normalizeChord('cmd+s'), 'Mod+S');
  assert.equal(normalizeChord('option+up'), 'Alt+Up');
  assert.equal(normalizeChord('Control + Shift + esc'), 'Ctrl+Shift+Esc');
  assert.equal(normalizeChord('Ctrl+`'), 'Ctrl+`');
  assert.equal(normalizeChord('Mod+\\'), 'Mod+\\');
  assert.equal(normalizeChord('mod+.'), 'Mod+.');
  assert.equal(normalizeChord('F3'), 'F3');
  assert.equal(normalizeChord('  '), null);
  assert.equal(normalizeChord('Mod+'), null);
  assert.equal(normalizeChord('Mod++'), null);
  assert.equal(normalizeChord('P+Q'), null);
  assert.equal(normalizeChord('Shift'), null);
  assert.equal(normalizeChord('Mod+Mod+P'), null);
  assert.equal(normalizeChord('Hyper+P'), null);
  assert.equal(normalizeChord(null), null);
  assert.equal(normalizeKeyToken('a'), 'A');
  assert.equal(normalizeKeyToken('slash'), null);
});

test('parseChord returns modifiers and key', () => {
  assert.deepEqual(parseChord('Mod+Shift+P'), { mods: ['Mod', 'Shift'], key: 'P' });
  assert.deepEqual(parseChord('F12'), { mods: [], key: 'F12' });
  assert.equal(parseChord('nope'), null);
});

test('normalizeForPlatform folds Ctrl into Mod on Windows only', () => {
  assert.equal(normalizeForPlatform('ctrl+g', 'win'), 'Mod+G');
  assert.equal(normalizeForPlatform('Mod+Ctrl+G', 'win'), 'Mod+G');
  assert.equal(normalizeForPlatform('Ctrl+Shift+G', 'win'), 'Mod+Shift+G');
  assert.equal(normalizeForPlatform('Meta+G', 'win'), 'Meta+G');
  assert.equal(normalizeForPlatform('Ctrl+G', 'mac'), 'Ctrl+G');
  assert.equal(normalizeForPlatform('Mod+G', 'mac'), 'Mod+G');
  assert.equal(normalizeForPlatform('nope', 'win'), null);
});

test('matchKey makes explicit Ctrl and Mod equal on Windows', () => {
  const ctrlG = chordFromEvent({ code: 'KeyG', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false }, 'win');
  assert.equal(ctrlG, 'Mod+G');
  assert.equal(matchKey(ctrlG, 'win'), matchKey('Ctrl+G', 'win'));
  assert.notEqual(matchKey('Mod+G', 'mac'), matchKey('Ctrl+G', 'mac'));
  assert.equal(matchKey('Mod+Shift+P', 'mac'), 'Mod+Shift+P');
  assert.equal(matchKey('nope', 'win'), 'nope');
});

test('resolveChord honours platform overrides and falls back to keys', () => {
  const item = { keys: 'Mod+G' };
  assert.equal(resolveChord(item, 'mac'), 'Mod+G');
  assert.equal(resolveChord(item, 'win'), 'Mod+G');
  const mac = { keys: 'Ctrl+G', macKeys: 'Mod+G' };
  assert.equal(resolveChord(mac, 'mac'), 'Mod+G');
  assert.equal(resolveChord(mac, 'win'), 'Ctrl+G');
  const win = { keys: 'Ctrl+H', winKeys: 'Mod+H' };
  assert.equal(resolveChord(win, 'win'), 'Mod+H');
  assert.equal(resolveChord({ keys: 'mod+s' }, 'win'), 'Mod+S');
});

test('formatKeys renders mac symbols and windows labels', () => {
  assert.deepEqual(formatKeys('Mod+Shift+P', 'mac'), ['⌘', '⇧', 'P']);
  assert.deepEqual(formatKeys('Mod+Shift+P', 'win'), ['Ctrl', 'Shift', 'P']);
  assert.deepEqual(formatKeys('Ctrl+Alt+\\', 'mac'), ['⌃', '⌥', '\\']);
  assert.deepEqual(formatKeys('Alt+Up', 'win'), ['Alt', '↑']);
  assert.deepEqual(formatKeys('Shift+1', 'mac'), ['⇧', '1']);
  assert.deepEqual(formatKeys('garbage', 'win'), []);
});

test('hintFor describes shape without leaking full chord', () => {
  const item = { keys: 'Mod+Shift+P' };
  const hint = hintFor(item, 'win');
  assert.match(hint, /보조키 2개/);
  assert.match(hint, /Ctrl/);
  assert.ok(!hint.includes('P'));
  assert.match(hintFor({ keys: 'V' }, 'mac'), /보조키 없이/);
  assert.equal(hintFor({ keys: 'Mod+S', hint: '저장!' }, 'win'), '저장!');
  assert.match(hintFor({ keys: 'bad+bad' }, 'win'), /힌트를 만들 수 없는/);
});

test('nextProgress levels up, schedules and drops on a miss', () => {
  const t = 1_000_000;
  const first = nextProgress(undefined, true, t);
  assert.equal(first.level, 1);
  assert.equal(first.seen, 1);
  assert.equal(first.correct, 1);
  assert.equal(first.wrong, 0);
  assert.equal(first.dueAt, t + LEVEL_INTERVALS[1]);

  const second = nextProgress(first, true, t + 10);
  assert.equal(second.level, 2);
  assert.equal(second.dueAt, t + 10 + LEVEL_INTERVALS[2]);
  assert.equal(first.level, 1, 'input record must not be mutated');

  const missed = nextProgress(second, false, t + 20);
  assert.equal(missed.level, 1);
  assert.equal(missed.wrong, 1);
  assert.equal(missed.dueAt, t + 20);

  const fromZero = nextProgress(undefined, false, t);
  assert.equal(fromZero.level, 0);
  assert.equal(fromZero.dueAt, t);
  assert.equal(fromZero.seen, 1);

  let rec = { level: MAX_LEVEL, seen: 9, correct: 9, wrong: 0, dueAt: 0, lastSeenAt: 0 };
  rec = nextProgress(rec, true, t);
  assert.equal(rec.level, MAX_LEVEL);
  assert.equal(rec.dueAt, t + LEVEL_INTERVALS[MAX_LEVEL]);
  assert.equal(rec.wrong, 0);
});

test('deckStats counts due, fresh, mastered and mastery percent', () => {
  const items = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }));
  const now = 1000;
  const progress = {
    b: { level: 5, seen: 5, dueAt: 5000 },
    c: { level: 2, seen: 2, dueAt: 900 },
    d: { level: 1, seen: 1, dueAt: 5000 },
  };
  assert.deepEqual(deckStats(items, progress, now), {
    total: 5, due: 1, fresh: 2, mastered: 1, mastery: 32,
  });
  assert.deepEqual(deckStats([], {}, now), { total: 0, due: 0, fresh: 0, mastered: 0, mastery: 0 });
});

test('buildQueue puts due first, then fresh, then upcoming, and respects limit', () => {
  const items = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
  const progress = {
    a: { level: 1, seen: 1, dueAt: 500 },
    b: { level: 3, seen: 3, dueAt: 999999 },
    d: { level: 1, seen: 1, dueAt: 100 },
  };
  assert.deepEqual(buildQueue(items, progress, 1000), ['d', 'a', 'c', 'b']);
  assert.deepEqual(buildQueue(items, progress, 1000, 2), ['d', 'a']);
  assert.deepEqual(buildQueue(items, progress, 1000, 0), []);
  assert.deepEqual(buildQueue([], progress, 1000), []);
  const tied = {
    x: { level: 3, seen: 3, dueAt: 50 },
    y: { level: 1, seen: 1, dueAt: 50 },
  };
  assert.deepEqual(buildQueue([{ id: 'x' }, { id: 'y' }], tied, 1000), ['y', 'x']);
});

test('session walks the queue and requeues a missed shortcut once', () => {
  let s = createSession(['a', 'b', 'c'], 100);
  assert.equal(currentItemId(s), 'a');
  assert.equal(isSessionDone(s), false);

  s = answerSession(s, false, 110);
  assert.deepEqual(s.queue, ['a', 'b', 'c', 'a']);
  assert.equal(currentItemId(s), 'b');
  assert.equal(s.attempts.a, 1);

  s = answerSession(s, false, 120);
  assert.deepEqual(s.queue, ['a', 'b', 'c', 'a', 'b']);

  s = answerSession(s, true, 130);
  assert.equal(currentItemId(s), 'a');
  s = answerSession(s, true, 140);
  assert.equal(currentItemId(s), 'b');

  const mid = summarizeSession(s, 150);
  assert.equal(mid.uniqueCount, 3);
  assert.equal(mid.firstTryCorrect, 1);
  assert.equal(mid.totalAnswers, 4);
  assert.equal(mid.correctAnswers, 2);
  assert.equal(mid.accuracy, 33);
  assert.deepEqual(mid.missed, ['a', 'b']);
  assert.equal(mid.elapsedMs, 50);

  s = answerSession(s, true, 160);
  assert.equal(isSessionDone(s), true);
  assert.equal(currentItemId(s), null);
  const done = summarizeSession(s, 200);
  assert.equal(done.totalAnswers, 5);
  assert.deepEqual(done.missed, ['a', 'b']);
  assert.deepEqual(answerRetryIds(done), ['a', 'b']);

  const same = answerSession(s, true, 210);
  assert.equal(same, s);
});

test('a second miss on the same shortcut does not requeue it again', () => {
  let s = createSession(['a'], 0);
  s = answerSession(s, false, 10);
  assert.deepEqual(s.queue, ['a', 'a']);
  assert.equal(s.requeued.a, true);
  s = answerSession(s, false, 20);
  assert.deepEqual(s.queue, ['a', 'a']);
  assert.equal(isSessionDone(s), true);
  const sum = summarizeSession(s, 30);
  assert.equal(sum.uniqueCount, 1);
  assert.equal(sum.firstTryCorrect, 0);
  assert.equal(sum.totalAnswers, 2);
  assert.equal(sum.accuracy, 0);
  assert.deepEqual(sum.missed, ['a']);
});

test('streak grows on consecutive days, survives same day repeats and resets after a gap', () => {
  const day = (y, m, d, h = 9) => new Date(y, m - 1, d, h, 0, 0);
  assert.equal(dateKey(day(2027, 1, 10)), '2027-01-10');
  assert.equal(currentStreak(null, day(2027, 1, 10)), 0);

  let s = updateStreak(null, day(2027, 1, 10));
  assert.deepEqual(s, { count: 1, lastDate: '2027-01-10' });
  s = updateStreak(s, day(2027, 1, 10, 23));
  assert.equal(s.count, 1);
  s = updateStreak(s, day(2027, 1, 11));
  assert.equal(s.count, 2);
  assert.equal(currentStreak(s, day(2027, 1, 11, 20)), 2);
  assert.equal(currentStreak(s, day(2027, 1, 12)), 2, 'yesterday still counts today');
  assert.equal(currentStreak(s, day(2027, 1, 13)), 0);

  s = updateStreak(s, day(2027, 1, 13));
  assert.equal(s.count, 1);
  s = updateStreak(s, day(2027, 1, 14));
  assert.equal(s.count, 2);

  let edge = updateStreak(null, day(2026, 12, 31));
  edge = updateStreak(edge, day(2027, 1, 1));
  assert.equal(edge.count, 2);
  let month = updateStreak(null, day(2027, 2, 28));
  month = updateStreak(month, day(2027, 3, 1));
  assert.equal(month.count, 2);
});

test('formatDuration prints Korean seconds and minutes', () => {
  assert.equal(formatDuration(0), '0초');
  assert.equal(formatDuration(42_400), '42초');
  assert.equal(formatDuration(60_000), '1분');
  assert.equal(formatDuration(83_000), '1분 23초');
  assert.equal(formatDuration(-5), '0초');
});

test('newId avoids collisions and falls back deterministically', () => {
  assert.equal(newId('item', [], () => 0), 'item-00000');
  const id = newId('item', ['item-00000'], () => 0.5);
  assert.match(id, /^item-[0-9a-z]{5}$/);
  assert.notEqual(id, 'item-00000');
  const fallback = newId('deck', ['deck-00000'], () => 0);
  assert.ok(fallback.startsWith('deck-2-'));
  assert.ok(!['deck-00000'].includes(fallback));
});

test('validateCustomDeck reports name, description and item problems', () => {
  const goodItem = { label: '저장', keys: 'Mod+S' };
  const existing = [{ id: 'd1', name: '내 덱' }];
  assert.deepEqual(validateCustomDeck({ name: '새 덱', description: '설명', items: [goodItem] }), []);
  assert.ok(validateCustomDeck({ name: '  ', items: [goodItem] }).includes('name_required'));
  assert.ok(validateCustomDeck({ name: '가'.repeat(31), items: [goodItem] }).includes('name_too_long'));
  assert.ok(validateCustomDeck({ name: '내 덱', items: [goodItem] }, existing).includes('name_duplicate'));
  assert.deepEqual(validateCustomDeck({ name: '내 덱', items: [goodItem] }, existing, 'd1'), []);
  assert.ok(validateCustomDeck({ name: '새 덱', description: '가'.repeat(81), items: [goodItem] }).includes('desc_too_long'));
  assert.ok(validateCustomDeck({ name: '새 덱', items: [] }).includes('no_items'));
  assert.ok(validateCustomDeck({ name: '새 덱', items: [] }, existing).includes('no_items'));
});

test('validateCustomDeck catches item errors and normalized duplicate chords', () => {
  assert.ok(validateCustomDeck({ name: 'x', items: [{ label: '', keys: 'Mod+S' }] }).includes('item_label_required'));
  assert.ok(validateCustomDeck({ name: 'x', items: [{ label: '가'.repeat(61), keys: 'Mod+S' }] }).includes('item_label_too_long'));
  assert.ok(validateCustomDeck({ name: 'x', items: [{ label: '저장', keys: 'Mod+' }] }).includes('item_chord_invalid'));
  const dup = validateCustomDeck({
    name: 'x',
    items: [{ label: '저장', keys: 'Mod+S' }, { label: '또 저장', keys: 'cmd+s' }],
  });
  assert.ok(dup.includes('item_chord_duplicate'));

  const many = Array.from({ length: 31 }, (_, i) => ({
    label: `항목 ${i}`,
    keys: i < 26 ? `Mod+${String.fromCharCode(65 + i)}` : `F${i - 25}`,
  }));
  const errors = validateCustomDeck({ name: 'x', items: many });
  assert.ok(errors.includes('too_many_items'));
  assert.ok(!errors.includes('item_chord_duplicate'));
});

test('validateSingleItem accepts a good item and rejects duplicates', () => {
  assert.deepEqual(validateSingleItem({ label: '저장', keys: 'Mod+S' }, []), []);
  assert.deepEqual(validateSingleItem({ label: '저장', keys: 'cmd+s' }, [{ label: '저장', keys: 'Mod+S' }]), ['item_chord_duplicate']);
  assert.deepEqual(validateSingleItem({ label: '', keys: 'Mod+S' }, []), ['item_label_required']);
  assert.deepEqual(validateSingleItem({ label: '저장', keys: 'nope' }, []), ['item_chord_invalid']);
});
