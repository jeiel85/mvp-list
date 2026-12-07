import test from "node:test";
import assert from "node:assert/strict";
import {
  caesar,
  vigenere,
  sanitizeKey,
  rotorCipher,
  normalizeOffsets,
  traceCipher,
  normalizeAnswer,
  checkAnswer,
  decryptPuzzle,
  toDateKey,
  shiftDateKey,
  pickDaily,
  emptyStreak,
  recordDaily,
  currentStreak,
  emptyState,
  sanitizeState,
  solvePuzzle,
  solveDaily,
} from "./logic.js";
import { PUZZLES } from "./puzzles.js";

test("caesar shifts letters and preserves case and punctuation", () => {
  assert.equal(caesar("Hello, World!", 3), "Khoor, Zruog!");
  assert.equal(caesar("Khoor, Zruog!", 3, "decrypt"), "Hello, World!");
  assert.equal(caesar("abc", 0), "abc");
  assert.equal(caesar("abc", 29), "def");
  assert.equal(caesar("abc", -1), "zab");
});

test("caesar round-trips every shift", () => {
  const text = "The quick brown fox jumps over 13 lazy dogs.";
  for (let shift = 0; shift < 26; shift += 1) {
    assert.equal(caesar(caesar(text, shift), shift, "decrypt"), text);
  }
});

test("vigenere encrypts and decrypts with a cleaned key", () => {
  assert.equal(vigenere("ATTACK AT DAWN", "LEMON"), "LXFOPV EF RNHR");
  assert.equal(vigenere("LXFOPV EF RNHR", "LEMON", "decrypt"), "ATTACK AT DAWN");
  assert.equal(sanitizeKey(" m00n-2 "), "MN");
  assert.throws(() => vigenere("abc", ""), /열쇠/);
  assert.throws(() => vigenere("abc", "1234"), /열쇠/);
});

test("vigenere only advances the key on letters", () => {
  assert.equal(vigenere("a b", "BC"), "b d");
  assert.equal(vigenere("a b", "BC", "decrypt"), "z z");
});

test("rotor cipher is reciprocal and deterministic", () => {
  const offsets = [12, 1, 20];
  const plain = "cipher desk";
  const encrypted = rotorCipher(plain, offsets);
  assert.equal(encrypted, "wdhgsi nvxq");
  assert.equal(rotorCipher(encrypted, offsets), plain);
  assert.equal(rotorCipher(plain, offsets), encrypted);
  assert.notEqual(rotorCipher(plain, [0, 0, 0]), encrypted);
});

test("rotor normalizes offsets and steps the right rotor first", () => {
  assert.deepEqual(normalizeOffsets([3, 7, 11]), [3, 7, 11]);
  assert.deepEqual(normalizeOffsets([-1, 27, 0]), [25, 1, 0]);
  const run = traceCipher("rotor", "ab", { offsets: [0, 0, 0] }, 2);
  assert.equal(run.steps.length, 2);
  assert.deepEqual(run.steps[0].rotors, [0, 0, 1]);
  assert.deepEqual(run.steps[1].rotors, [0, 0, 2]);
  const carry = traceCipher("rotor", "ab", { offsets: [0, 0, 25] }, 2);
  assert.deepEqual(carry.steps[0].rotors, [0, 1, 0]);
});

test("trace explains each cipher step", () => {
  const c = traceCipher("caesar", "abc", { shift: 3 }, 2);
  assert.deepEqual(c.steps.map((s) => [s.input, s.output]), [["A", "D"], ["B", "E"]]);
  const v = traceCipher("vigenere", "abc", { key: "BC" }, 3);
  assert.deepEqual(v.steps.map((s) => [s.input, s.output]), [["A", "B"], ["B", "D"], ["C", "D"]]);
  const r = traceCipher("rotor", "abc", { offsets: [3, 7, 11] }, 3);
  assert.equal(r.steps.length, 3);
  assert.ok(r.steps[0].rotors.length === 3);
});

test("answer checking ignores case, spaces and punctuation", () => {
  assert.equal(normalizeAnswer("  First-Light! "), "firstlight");
  assert.equal(checkAnswer("First Light", "first light"), true);
  assert.equal(checkAnswer("firstlight", ["north star", "first light"]), true);
  assert.equal(checkAnswer("", "first light"), false);
  assert.equal(checkAnswer("second light", "first light"), false);
});

test("every puzzle decrypts to its accepted answer", () => {
  assert.ok(PUZZLES.length >= 6);
  const ids = new Set();
  for (const puzzle of PUZZLES) {
    assert.ok(!ids.has(puzzle.id), "duplicate id " + puzzle.id);
    ids.add(puzzle.id);
    assert.ok(["caesar", "vigenere", "rotor"].includes(puzzle.cipher));
    assert.equal(puzzle.hints.length, 3);
    assert.ok(puzzle.ciphertext.length > 0);
    assert.match(puzzle.ciphertext, /^[A-Z ]+$/);
    const plain = decryptPuzzle(puzzle);
    assert.equal(normalizeAnswer(plain), normalizeAnswer(puzzle.answer), puzzle.id);
    assert.equal(checkAnswer(plain, puzzle.answer), true);
  }
});

test("date keys shift across months and years", () => {
  assert.equal(toDateKey(new Date(2026, 11, 7)), "2026-12-07");
  assert.equal(shiftDateKey("2026-12-07", -1), "2026-12-06");
  assert.equal(shiftDateKey("2026-03-01", -1), "2026-02-28");
  assert.equal(shiftDateKey("2026-12-31", 1), "2027-01-01");
  assert.equal(shiftDateKey("2024-03-01", -1), "2024-02-29");
});

test("daily pick is stable for the same date and valid", () => {
  const a = pickDaily(PUZZLES, "2026-12-07");
  const b = pickDaily(PUZZLES, "2026-12-07");
  assert.equal(a.id, b.id);
  assert.ok(PUZZLES.includes(a));
  assert.equal(pickDaily([], "2026-12-07"), null);
});

test("streak grows on consecutive days and resets after a gap", () => {
  let streak = emptyStreak();
  streak = recordDaily(streak, "2026-12-05");
  assert.equal(streak.current, 1);
  assert.equal(currentStreak(streak, "2026-12-05"), 1);
  assert.equal(currentStreak(streak, "2026-12-06"), 1);
  assert.equal(currentStreak(streak, "2026-12-07"), 0);
  streak = recordDaily(streak, "2026-12-06");
  assert.equal(streak.current, 2);
  assert.equal(streak.best, 2);
  streak = recordDaily(streak, "2026-12-08");
  assert.equal(streak.current, 1);
  assert.equal(streak.best, 2);
  streak = recordDaily(streak, "2026-12-08");
  assert.equal(streak.current, 1);
  assert.equal(streak.history.filter((d) => d === "2026-12-08").length, 1);
});

test("state sanitizer rejects junk and state reducers are idempotent", () => {
  const dirty = {
    puzzles: { a: { solvedAt: "2026-12-01" }, b: "nope" },
    streak: { lastDate: "2026-12-01", current: "3", best: -2, history: ["2026-12-01", 4] },
    daily: { date: "2026-12-01", solved: "yes" },
  };
  const state = sanitizeState(dirty);
  assert.deepEqual(state.puzzles, { a: { solvedAt: "2026-12-01" } });
  assert.equal(state.streak.current, 3);
  assert.equal(state.streak.best, 0);
  assert.deepEqual(state.streak.history, ["2026-12-01"]);
  assert.equal(state.daily.solved, false);
  assert.deepEqual(sanitizeState(null), emptyState());
});

test("solving a puzzle and the daily challenge updates state once", () => {
  const state = emptyState();
  const solved = solvePuzzle(state, "lighthouse", "2026-12-07");
  assert.equal(solved.puzzles.lighthouse.solvedAt, "2026-12-07");
  assert.equal(solvePuzzle(solved, "lighthouse", "2026-12-08"), solved);
  const daily = solveDaily(solved, "2026-12-07", "lighthouse");
  assert.equal(daily.daily.solved, true);
  assert.equal(daily.streak.current, 1);
  assert.equal(solveDaily(daily, "2026-12-07", "lighthouse"), daily);
});
