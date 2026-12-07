import test from "node:test";
import assert from "node:assert/strict";

import {
  KEYS,
  RANGES,
  keyAccidental,
  midiFor,
  chooseClef,
  noteName,
  noteY,
  ledgerYs,
  ledgerCount,
  keySignatureSymbols,
  buildCandidates,
  generateSequence,
  validateDuration,
  computeAccuracy,
  scoreGrade,
  todayKey,
  computeStreak,
  normalizeHistory,
  parseHistory,
  recordSession,
  computeBest,
  countSessionsOn,
  formatSettings,
  midiForKeyCode,
  keyboardKeys,
  pitchName,
} from "./logic.js";

test("MIDI spelling matches standard piano pitches", () => {
  assert.equal(midiFor("C", 0, 4), 60);
  assert.equal(midiFor("A", 0, 4), 69);
  assert.equal(midiFor("F", 1, 4), 66);
  assert.equal(midiFor("B", -1, 3), 58);
  assert.equal(noteName({ letter: "F", accidental: 1, octave: 4 }), "F♯4");
  assert.equal(noteName({ letter: "B", accidental: -1, octave: 3 }), "B♭3");
});

test("key signatures assign the expected accidentals", () => {
  assert.equal(keyAccidental("C", "F"), 0);
  assert.equal(keyAccidental("G", "F"), 1);
  assert.equal(keyAccidental("G", "C"), 0);
  assert.equal(keyAccidental("Eb", "B"), -1);
  assert.equal(keyAccidental("Eb", "A"), -1);
  assert.equal(keyAccidental("Eb", "D"), 0);
  assert.equal(keySignatureSymbols("D", "treble").length, 2);
  assert.equal(keySignatureSymbols("Eb", "bass").length, 3);
});

test("clefs follow middle C", () => {
  assert.equal(chooseClef(59), "bass");
  assert.equal(chooseClef(60), "treble");
  assert.equal(chooseClef(83), "treble");
});

test("staff geometry puts notes on the right lines and spaces", () => {
  assert.equal(noteY({ letter: "E", octave: 4, clef: "treble" }), 60);
  assert.equal(noteY({ letter: "C", octave: 4, clef: "treble" }), 70);
  assert.equal(noteY({ letter: "F", octave: 5, clef: "treble" }), 20);
  assert.equal(noteY({ letter: "G", octave: 2, clef: "bass" }), 120);
  assert.equal(noteY({ letter: "A", octave: 3, clef: "bass" }), 80);
});

test("ledger lines only appear outside the staff", () => {
  assert.deepEqual(ledgerYs({ letter: "D", octave: 4, clef: "treble" }), []);
  assert.deepEqual(ledgerYs({ letter: "C", octave: 4, clef: "treble" }), [70]);
  assert.deepEqual(ledgerYs({ letter: "B", octave: 5, clef: "treble" }), [10]);
  assert.deepEqual(ledgerYs({ letter: "C", octave: 2, clef: "bass" }), [130, 140]);
  assert.equal(ledgerCount({ letter: "C", octave: 4, clef: "treble" }), 1);
});

test("candidate pool respects range, key and ledger setting", () => {
  const easy = buildCandidates({ range: "middle", key: "C", ledger: false });
  assert.ok(easy.length > 0);
  assert.ok(easy.every((n) => n.midi >= 60 && n.midi <= 72));
  assert.ok(easy.every((n) => ledgerCount(n) === 0));

  const wide = buildCandidates({ range: "high", key: "C", ledger: true });
  assert.ok(wide.some((n) => ledgerCount(n) > 0));
  assert.ok(wide.some((n) => n.midi === 83));

  const gMajor = buildCandidates({ range: "high", key: "G", ledger: true });
  assert.ok(gMajor.some((n) => n.letter === "F" && n.accidental === 1));
  assert.ok(gMajor.every((n) => n.letter !== "F" || n.accidental === 1));
  assert.equal(KEYS.G.sharps.length, 1);
  assert.equal(RANGES.low.base, 48);
});

test("generated sequences avoid immediate repeats and stay in range", () => {
  const seq = generateSequence({ range: "high", key: "F", ledger: true }, 80, () => 0.5);
  assert.equal(seq.length, 80);
  assert.ok(seq.every((n) => n.midi >= 60 && n.midi <= 83));
  for (let i = 1; i < seq.length; i++) {
    assert.notEqual(seq[i].midi, seq[i - 1].midi);
  }
});

test("duration validation rejects bad input with clear messages", () => {
  assert.deepEqual(validateDuration("60"), { ok: true, value: 60 });
  assert.equal(validateDuration("").ok, false);
  assert.match(validateDuration("abc").message, /숫자/);
  assert.match(validateDuration("5").message, /15초/);
  assert.match(validateDuration("999").message, /180초/);
});

test("accuracy and grades are computed from attempts", () => {
  assert.equal(computeAccuracy(0, 0), 0);
  assert.equal(computeAccuracy(20, 0), 100);
  assert.equal(computeAccuracy(3, 1), 75);
  assert.equal(computeAccuracy(2, 3), 40);
  assert.match(scoreGrade(100), /빠르/);
  assert.match(scoreGrade(0), /천천히/);
});

test("streaks count consecutive practice days", () => {
  assert.equal(computeStreak([], "2026-12-01"), 0);
  assert.equal(computeStreak(["2026-12-01", "2026-11-30", "2026-11-29"], "2026-12-01"), 3);
  assert.equal(computeStreak(["2026-11-30", "2026-11-29"], "2026-12-01"), 2);
  assert.equal(computeStreak(["2026-11-28"], "2026-12-01"), 0);
  assert.equal(computeStreak(["2026-12-01", "2026-11-28"], "2026-12-01"), 1);
});

test("history parsing survives bad data", () => {
  assert.equal(parseHistory("not json").sessions.length, 0);
  assert.equal(parseHistory("").sessions.length, 0);
  const parsed = parseHistory(JSON.stringify({ sessions: [{ date: "2026-12-01", accuracy: 80, correct: 8, wrong: 2 }, null] }));
  assert.equal(parsed.sessions.length, 1);
});

test("recording a session updates history, best and streak", () => {
  const today = "2026-12-01";
  let history = parseHistory("");
  history = recordSession(history, { date: today, accuracy: 70, correct: 14, wrong: 6 }, today);
  history = recordSession(history, { date: "2026-11-30", accuracy: 90, correct: 18, wrong: 2 }, today);
  assert.equal(history.sessions.length, 2);
  assert.equal(history.best.accuracy, 90);
  assert.equal(history.streak, 2);
  assert.equal(computeBest([]), null);
  const keptBest = normalizeHistory({
    sessions: [],
    best: { date: "2025-01-01", accuracy: 99, correct: 99, wrong: 1 },
  });
  assert.equal(keptBest.best.accuracy, 99);
  const afterRoll = recordSession(keptBest, { date: today, accuracy: 50, correct: 5, wrong: 5 }, today);
  assert.equal(afterRoll.best.accuracy, 99);
  assert.equal(todayKey(new Date(2026, 11, 1)), "2026-12-01");
});

test("today practice count only includes sessions from the given date", () => {
  const sessions = [
    { date: "2026-12-01", accuracy: 80 },
    { date: "2026-12-01", accuracy: 60 },
    { date: "2026-11-30", accuracy: 90 },
    { date: "2026-12-01", accuracy: 70 },
  ];
  assert.equal(countSessionsOn(sessions, "2026-12-01"), 3);
  assert.equal(countSessionsOn(sessions, "2026-11-30"), 1);
  assert.equal(countSessionsOn(sessions, "2026-12-02"), 0);
  assert.equal(countSessionsOn([], "2026-12-01"), 0);
  assert.equal(countSessionsOn(null, "2026-12-01"), 0);
});

test("keyboard mapping covers two octaves", () => {
  assert.equal(midiForKeyCode("KeyZ", 60), 60);
  assert.equal(midiForKeyCode("KeyM", 60), 71);
  assert.equal(midiForKeyCode("KeyQ", 60), 72);
  assert.equal(midiForKeyCode("KeyU", 60), 83);
  assert.equal(midiForKeyCode("Space", 60), null);

  const { keys, whiteCount } = keyboardKeys(60, 2);
  assert.equal(keys.length, 24);
  assert.equal(whiteCount, 14);
  assert.equal(keys[0].isBlack, false);
  assert.equal(keys[0].whiteIndex, 0);
  assert.equal(keys[1].isBlack, true);
  assert.equal(keys[1].whiteCountBefore, 1);
  assert.equal(keys[23].name, "B5");
  assert.equal(pitchName(60), "C4");
  assert.equal(pitchName(61), "C♯4");
  assert.equal(pitchName(70, "flat"), "B♭4");
  const flatKeys = keyboardKeys(60, 2, "flat");
  assert.equal(flatKeys.keys[1].name, "D♭4");
  assert.equal(formatSettings({ range: "middle", key: "Eb", ledger: false }), "가운데 · 내림마장조 · 덧줄 음 제외");
});
