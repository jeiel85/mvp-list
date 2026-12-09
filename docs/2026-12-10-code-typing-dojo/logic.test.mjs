import test from "node:test";
import assert from "node:assert/strict";
import {
  applyKey,
  applySession,
  charStatuses,
  computeStats,
  countCorrect,
  countSymbols,
  createTypingState,
  daysBetween,
  emptyRecords,
  filterSnippets,
  formatDuration,
  localDateString,
  mergeMisses,
  nextStreak,
  normalizeCode,
  sanitizeRecords,
  symbolGlyph,
  symbolLabel,
  topMisses,
  validateCustomSnippet,
} from "./logic.mjs";
import { SNIPPETS } from "./snippets.mjs";

test("normalizeCode converts line endings, tabs and trailing blanks", () => {
  const input = "\r\n\tconst a = 1;  \r\n\t\treturn a;\r\n\r\n";
  assert.equal(normalizeCode(input), "  const a = 1;\n    return a;");
  assert.equal(normalizeCode(null), "");
});

test("validateCustomSnippet rejects empty, short and oversized code", () => {
  const empty = validateCustomSnippet("", "");
  assert.equal(empty.ok, false);
  assert.match(empty.errors.code, /입력/);

  const short = validateCustomSnippet("t", "abc");
  assert.equal(short.ok, false);
  assert.match(short.errors.code, /12자/);

  const fine = validateCustomSnippet("  내 함수  ", "const a = 1;");
  assert.equal(fine.ok, true);
  assert.equal(fine.title, "내 함수");
  assert.equal(fine.code, "const a = 1;");

  const defaultTitle = validateCustomSnippet("   ", "const a = 1;");
  assert.equal(defaultTitle.title, "내 스니펫");
  assert.equal(defaultTitle.ok, true);
});

test("validateCustomSnippet rejects long title, huge code and too many lines", () => {
  const longTitle = validateCustomSnippet("가".repeat(41), "const a = 1;");
  assert.equal(longTitle.ok, false);
  assert.match(longTitle.errors.title, /40자/);

  const huge = validateCustomSnippet("t", "const a = 1;\n".repeat(400));
  assert.equal(huge.ok, false);
  assert.match(huge.errors.code, /4,000자/);

  const lines = validateCustomSnippet("t", Array.from({ length: 61 }, () => "x = 1").join("\n"));
  assert.equal(lines.ok, false);
  assert.match(lines.errors.code, /60줄/);
});

test("charStatuses marks correct, wrong and pending characters", () => {
  assert.deepEqual(charStatuses("abcd", "abxd"), ["correct", "correct", "wrong", "correct"]);
  assert.deepEqual(charStatuses("abcd", "ab"), ["correct", "correct", "pending", "pending"]);
  assert.deepEqual(charStatuses("abc", ""), ["pending", "pending", "pending"]);
});

test("countCorrect only counts matching positions", () => {
  assert.equal(countCorrect("abxd", "abcd"), 3);
  assert.equal(countCorrect("ab", "abcd"), 2);
  assert.equal(countCorrect("", "abcd"), 0);
});

test("applyKey tracks misses, backspace and completion", () => {
  const target = "ab\n  cd";
  let state = createTypingState();

  state = applyKey(state, "a", target, 1000);
  assert.equal(state.typed, "a");
  assert.equal(state.startedAt, 1000);

  state = applyKey(state, "x", target, 2000);
  assert.equal(state.typed, "ax");
  assert.equal(state.errors, 1);
  assert.equal(state.keystrokes, 2);
  assert.deepEqual(state.misses, { b: 1 });

  state = applyKey(state, "Backspace", target, 3000);
  assert.equal(state.typed, "a");
  assert.equal(state.errors, 1);
  assert.equal(state.keystrokes, 2);

  state = applyKey(state, "b", target, 4000);
  state = applyKey(state, "Enter", target, 5000);
  assert.equal(state.typed, "ab\n  ", "newline auto-indents the next line");

  state = applyKey(state, "c", target, 6000);
  state = applyKey(state, "d", target, 7000);
  assert.equal(state.typed, target);
  assert.equal(state.completedAt, 7000);
  assert.equal(state.keystrokes, 6);
  assert.equal(state.errors, 1);

  const frozen = applyKey(state, "e", target, 8000);
  assert.equal(frozen, state, "input after completion is ignored");
});

test("Tab is left to automatic indentation", () => {
  const target = "  x";
  const state = applyKey(createTypingState(), "Tab", target, 10);
  assert.equal(state.typed, "  ", "leading indentation is prefilled");
  assert.equal(state.keystrokes, 0);
});

test("applyKey ignores extra characters once the target is full", () => {
  const target = "ab";
  let state = createTypingState();
  state = applyKey(state, "a", target, 1);
  state = applyKey(state, "b", target, 2);
  const after = applyKey(state, "c", target, 3);
  assert.equal(after, state);
});

test("applyKey does not complete a target with a wrong final character", () => {
  const target = "ab";
  let state = createTypingState();
  state = applyKey(state, "a", target, 1);
  state = applyKey(state, "x", target, 2);
  assert.equal(state.typed, "ax");
  assert.equal(state.completedAt, null);
  assert.deepEqual(state.misses, { b: 1 });
});

test("computeStats calculates WPM, accuracy, progress and finished flag", () => {
  const target = "abcdefghij";
  const state = {
    typed: target,
    keystrokes: 10,
    errors: 1,
    misses: {},
    startedAt: 0,
    completedAt: 60000,
  };
  const stats = computeStats(state, target, 999999);
  assert.equal(stats.started, true);
  assert.equal(stats.finished, true);
  assert.equal(stats.wpm, 2);
  assert.equal(stats.accuracy, 90);
  assert.equal(stats.errors, 1);
  assert.equal(stats.elapsedMs, 60000);
  assert.equal(stats.progress, 1);
  assert.equal(stats.typedChars, 10);
  assert.equal(stats.totalChars, 10);
});

test("computeStats uses a three second floor so short bursts stay believable", () => {
  const target = "abcdefghij";
  const state = {
    typed: target,
    keystrokes: 10,
    errors: 0,
    misses: {},
    startedAt: 0,
    completedAt: 1000,
  };
  const stats = computeStats(state, target, 2000);
  assert.equal(stats.elapsedMs, 1000, "reported time is untouched");
  assert.equal(stats.wpm, 40, "10 chars in 3s is 40 WPM");
});

test("computeStats handles a practice that has not started yet", () => {
  const stats = computeStats(createTypingState(), "abc", 12345);
  assert.equal(stats.started, false);
  assert.equal(stats.wpm, 0);
  assert.equal(stats.accuracy, 100);
  assert.equal(stats.elapsedMs, 0);
  assert.equal(stats.progress, 0);
});

test("formatDuration rounds to whole seconds", () => {
  assert.equal(formatDuration(0), "0:00");
  assert.equal(formatDuration(800), "0:01");
  assert.equal(formatDuration(65000), "1:05");
  assert.equal(formatDuration(3599000), "59:59");
});

test("topMisses sorts by count then character and respects the limit", () => {
  const result = topMisses({ a: 1, "{": 3, "}": 3, "(": 2 }, 3);
  assert.deepEqual(result, [
    { char: "{", count: 3 },
    { char: "}", count: 3 },
    { char: "(", count: 2 },
  ]);
  assert.equal(topMisses({}, 5).length, 0);
});

test("symbol helpers label whitespace clearly", () => {
  assert.equal(symbolGlyph(" "), "␣");
  assert.equal(symbolGlyph("\n"), "⏎");
  assert.equal(symbolLabel(" "), "스페이스");
  assert.equal(symbolLabel("\n"), "줄바꿈");
  assert.equal(symbolGlyph("}"), "}");
  assert.equal(symbolLabel("}"), "}");
});

test("countSymbols counts punctuation but not letters, digits or spaces", () => {
  assert.equal(countSymbols("const {a} = (1);"), 6);
  assert.equal(countSymbols("한글 abc 123"), 0);
});

test("filterSnippets filters by language", () => {
  const all = filterSnippets(SNIPPETS, "all");
  assert.equal(all.length, SNIPPETS.length);
  const python = filterSnippets(SNIPPETS, "python");
  assert.ok(python.length > 0);
  assert.ok(python.every((snippet) => snippet.lang === "python"));
  assert.deepEqual(filterSnippets(null, "all"), []);
});

test("daysBetween and nextStreak handle same, next and missing days", () => {
  assert.equal(daysBetween("2026-12-09", "2026-12-10"), 1);
  assert.equal(daysBetween("2026-11-30", "2026-12-01"), 1);
  assert.equal(daysBetween("bad", "2026-12-10"), null);
  assert.equal(nextStreak(null, "2026-12-10", 0), 1);
  assert.equal(nextStreak("2026-12-10", "2026-12-10", 3), 3);
  assert.equal(nextStreak("2026-12-09", "2026-12-10", 3), 4);
  assert.equal(nextStreak("2026-12-08", "2026-12-10", 3), 1);
  assert.equal(nextStreak("2026-12-09", "2026-12-10", 0), 1);
});

test("applySession updates bests, streak, sessions and recent history", () => {
  const first = applySession(emptyRecords(), {
    wpm: 40,
    accuracy: 92,
    errors: 2,
    title: "첫 판",
    lang: "javascript",
    at: "2026-12-10T09:00:00.000Z",
    misses: { "{": 2, "}": 1 },
  }, "2026-12-10");
  assert.equal(first.bestWpm, 40);
  assert.equal(first.streak, 1);
  assert.equal(first.totalSessions, 1);
  assert.equal(first.lastPracticeDate, "2026-12-10");
  assert.deepEqual(first.misses, { "{": 2, "}": 1 });
  assert.equal(first.recent.length, 1);

  const sameDay = applySession(first, {
    wpm: 30,
    accuracy: 100,
    errors: 0,
    title: "둘째 판",
    lang: "python",
    misses: { "(": 3 },
  }, "2026-12-10");
  assert.equal(sameDay.bestWpm, 40, "lower WPM does not replace the best");
  assert.equal(sameDay.bestAccuracy, 100);
  assert.equal(sameDay.streak, 1, "same day keeps the streak");
  assert.equal(sameDay.totalSessions, 2);
  assert.equal(sameDay.misses["("], 3);
  assert.equal(sameDay.misses["{"], 2);

  const nextDay = applySession(sameDay, {
    wpm: 55,
    accuracy: 95,
    errors: 1,
    title: "셋째 판",
    lang: "python",
  }, "2026-12-11");
  assert.equal(nextDay.bestWpm, 55);
  assert.equal(nextDay.streak, 2);
  assert.equal(nextDay.recent[0].wpm, 55);
});

test("applySession caps recent history at six entries", () => {
  let records = emptyRecords();
  for (let i = 0; i < 9; i += 1) {
    records = applySession(records, {
      wpm: i,
      accuracy: 90,
      errors: 0,
      title: `판 ${i}`,
      lang: "javascript",
    }, "2026-12-10");
  }
  assert.equal(records.recent.length, 6);
  assert.equal(records.recent[0].wpm, 8);
  assert.equal(records.totalSessions, 9);
});

test("sanitizeRecords turns garbage into a safe shape", () => {
  assert.deepEqual(sanitizeRecords(null), emptyRecords());
  const cleaned = sanitizeRecords({
    bestWpm: 9999,
    bestAccuracy: -5,
    totalSessions: "12",
    streak: "3",
    lastPracticeDate: "2026-12-10T00:00:00Z",
    misses: { "{": 4, "": 2, "abcde": 1, "}": -1 },
    recent: [{ wpm: "50", accuracy: "101", errors: -2, title: "x" }, null, 3],
  });
  assert.equal(cleaned.bestWpm, 999);
  assert.equal(cleaned.bestAccuracy, 0);
  assert.equal(cleaned.totalSessions, 12);
  assert.equal(cleaned.streak, 3);
  assert.equal(cleaned.lastPracticeDate, "2026-12-10");
  assert.deepEqual(cleaned.misses, { "{": 4 });
  assert.equal(cleaned.recent.length, 1);
  assert.equal(cleaned.recent[0].wpm, 50);
  assert.equal(cleaned.recent[0].accuracy, 100);
  assert.equal(cleaned.recent[0].errors, 0);
});

test("mergeMisses adds counts and ignores invalid entries", () => {
  assert.deepEqual(mergeMisses({ "{": 2 }, { "{": 3, "}": 1, bad: 0 }), { "{": 5, "}": 1 });
  assert.deepEqual(mergeMisses({}, null), {});
});

test("localDateString uses the local calendar date", () => {
  const date = new Date(2026, 11, 5, 23, 30);
  assert.equal(localDateString(date), "2026-12-05");
});

test("built-in snippet library is valid and symbol-heavy", () => {
  const ids = new Set();
  const languages = new Set();
  for (const snippet of SNIPPETS) {
    assert.ok(snippet.id.length > 0);
    assert.equal(ids.has(snippet.id), false, `duplicate id ${snippet.id}`);
    ids.add(snippet.id);
    languages.add(snippet.lang);
    assert.ok(snippet.title.length > 0);
    assert.ok(["쉬움", "보통", "어려움"].includes(snippet.level));
    assert.equal(normalizeCode(snippet.code), snippet.code, `${snippet.id} should be normalized`);
    assert.ok(snippet.code.length >= 12);
    assert.ok(countSymbols(snippet.code) >= 3, `${snippet.id} should exercise symbols`);
  }
  assert.ok(languages.has("javascript"));
  assert.ok(languages.has("python"));
  assert.ok(SNIPPETS.length >= 10);
});
