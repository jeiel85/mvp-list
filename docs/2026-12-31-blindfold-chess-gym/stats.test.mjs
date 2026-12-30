import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultStats, normalizeStats, recordAttempt, recordSession, accuracyPercent,
  computeStreak, recentDays, dateKey, formatSessionDate,
} from './stats.js';

const day = (iso) => new Date(`${iso}T12:00:00`);

test('dateKey uses local calendar date', () => {
  assert.equal(dateKey(new Date(2026, 0, 5, 23, 30)), '2026-01-05');
  assert.equal(dateKey(day('2026-03-09')), '2026-03-09');
});

test('recordAttempt is immutable and updates accuracy', () => {
  const start = defaultStats();
  const one = recordAttempt(start, day('2026-03-01'), true);
  assert.equal(start.totalAttempts, 0);
  assert.equal(one.totalAttempts, 1);
  assert.equal(one.totalCorrect, 1);
  const two = recordAttempt(one, day('2026-03-01'), false);
  assert.equal(two.days['2026-03-01'].attempts, 2);
  assert.equal(two.days['2026-03-01'].correct, 1);
  assert.equal(accuracyPercent(two), 50);
  assert.equal(accuracyPercent(defaultStats()), null);
  assert.equal(one.days['2026-03-01'].sessions, 0);
});

test('recordSession adds history at the front and caps it', () => {
  let stats = defaultStats();
  for (let i = 0; i < 35; i += 1) {
    stats = recordSession(stats, new Date(2026, 2, 1, 10, i), {
      mode: 'replay', title: `훈련 ${i}`, detail: '완주', result: '완료', moves: 7, accuracy: 80,
    });
  }
  assert.equal(stats.history.length, 30);
  assert.equal(stats.history[0].title, '훈련 34');
  assert.equal(stats.days['2026-03-01'].sessions, 35);
  assert.equal(formatSessionDate(stats.history[0].date).length, 11);
  const withPlay = recordSession(stats, day('2026-03-02'), { mode: 'play', title: '대국', moves: 20, accuracy: null });
  assert.equal(withPlay.history[0].accuracy, null);
  assert.equal(withPlay.history[0].mode, 'play');
});

test('streak counts consecutive active days ending today or yesterday', () => {
  let stats = defaultStats();
  stats = recordAttempt(stats, day('2026-03-01'), true);
  stats = recordAttempt(stats, day('2026-03-02'), true);
  stats = recordAttempt(stats, day('2026-03-03'), true);
  const today = day('2026-03-03');
  assert.equal(computeStreak(stats, today), 3);
  assert.equal(computeStreak(stats, day('2026-03-04')), 3);
  assert.equal(computeStreak(stats, day('2026-03-05')), 0);
  const withGap = recordAttempt(stats, day('2026-03-05'), true);
  assert.equal(computeStreak(withGap, day('2026-03-05')), 1);
});

test('a session alone keeps a day active for the streak', () => {
  const stats = recordSession(defaultStats(), day('2026-03-10'), { mode: 'replay', title: '기보', moves: 7 });
  assert.equal(computeStreak(stats, day('2026-03-10')), 1);
  assert.equal(recentDays(stats, day('2026-03-10'), 7).at(-1).active, true);
});

test('recentDays returns a chronological seven-day window', () => {
  let stats = recordAttempt(defaultStats(), day('2026-03-09'), true);
  stats = recordAttempt(stats, day('2026-03-10'), false);
  const days = recentDays(stats, day('2026-03-10'));
  assert.equal(days.length, 7);
  assert.equal(days[0].key, '2026-03-04');
  assert.equal(days[6].key, '2026-03-10');
  assert.equal(days[6].isToday, true);
  assert.equal(days[5].active, true);
  assert.equal(days[6].active, true);
  assert.equal(days[4].active, false);
  assert.equal(days[6].attempts, 1);
});

test('normalizeStats rejects garbage and clamps values', () => {
  assert.deepEqual(normalizeStats(null), defaultStats());
  assert.deepEqual(normalizeStats('nope'), defaultStats());
  const cleaned = normalizeStats({
    days: { '2026-03-01': { attempts: -5, correct: 99, sessions: '2' }, bad: { attempts: 10 } },
    history: [{ date: 'not-a-date' }, { date: '2026-03-01T00:00:00Z', mode: 'weird', moves: -3, accuracy: 200 }],
    totalAttempts: 4, totalCorrect: 9,
  });
  assert.equal(cleaned.days['2026-03-01'].attempts, 0);
  assert.equal(cleaned.days['2026-03-01'].sessions, 2);
  assert.equal(cleaned.days.bad, undefined);
  assert.equal(cleaned.history.length, 1);
  assert.equal(cleaned.history[0].mode, 'play');
  assert.equal(cleaned.history[0].accuracy, 100);
  assert.equal(cleaned.totalCorrect, 4);
});
