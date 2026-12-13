import test from "node:test";
import assert from "node:assert/strict";
import {
  addPreset,
  beatSchedule,
  clamp,
  clampSpeed,
  computeRewind,
  countInSeconds,
  encodeWav,
  findTrack,
  formatBytes,
  formatTime,
  loopLength,
  normalizeLoop,
  normalizePeaks,
  normalizeTrack,
  peaksFromChannels,
  percentToRate,
  removePreset,
  replaceTrack,
  sanitizeNotes,
  setLoopPoint,
  stepSpeed,
  synthesizeDemo,
  trackTitleFromFilename,
  validateAudioFile,
  validateBpm,
  validatePreset,
  wrapPosition,
} from "./logic.js";

const close = (actual, expected, epsilon = 1e-9) => {
  assert.ok(Math.abs(actual - expected) < epsilon, `${actual} != ${expected}`);
};

test("clamp keeps values inside bounds", () => {
  assert.equal(clamp(-5, 0, 10), 0);
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(15, 0, 10), 10);
  assert.equal(clamp("x", 3, 10), 3);
});

test("formatTime renders mm:ss.tenths", () => {
  assert.equal(formatTime(0), "0:00.0");
  assert.equal(formatTime(61.24), "1:01.2");
  assert.equal(formatTime(59.99), "0:59.9");
  assert.equal(formatTime(-3), "0:00.0");
  assert.equal(formatTime(125.05, false), "2:05");
});

test("formatBytes switches units", () => {
  assert.equal(formatBytes(900), "900B");
  assert.equal(formatBytes(2048), "2KB");
  assert.equal(formatBytes(3.5 * 1024 * 1024), "3.5MB");
});

test("trackTitleFromFilename strips path and extension", () => {
  assert.equal(trackTitleFromFilename("/music/My Song.mp3"), "My Song");
  assert.equal(trackTitleFromFilename("bassline.wav"), "bassline");
  assert.equal(trackTitleFromFilename(".mp3"), "이름 없는 곡");
  assert.equal(trackTitleFromFilename(""), "이름 없는 곡");
});

test("validateAudioFile accepts audio types and rejects others", () => {
  assert.equal(validateAudioFile({ name: "a.mp3", type: "audio/mpeg", size: 1000 }).ok, true);
  assert.equal(validateAudioFile({ name: "a.m4a", type: "", size: 1000 }).ok, true);
  assert.equal(validateAudioFile({ name: "a.exe", type: "application/x-msdownload", size: 1000 }).ok, false);
  assert.equal(validateAudioFile({ name: "a.wav", type: "audio/wav", size: 0 }).ok, false);
  assert.equal(validateAudioFile(null).ok, false);
  assert.match(validateAudioFile({ name: "big.mp3", type: "audio/mpeg", size: 61 * 1024 * 1024 }).error, /60MB/);
});

test("normalizeLoop clamps and enforces the minimum gap", () => {
  const same = normalizeLoop(10, 10, 100);
  close(same.a, 10);
  close(same.b, 10.25);
  const nearEnd = normalizeLoop(99.9, 100, 100);
  close(nearEnd.a, 99.75);
  close(nearEnd.b, 100);
  const reversed = normalizeLoop(50, 40, 100);
  close(reversed.a, 50);
  close(reversed.b, 50.25);
  assert.deepEqual(normalizeLoop(1, 2, 0), { a: 0, b: 0 });
  const tiny = normalizeLoop(0, 0, 0.1);
  close(tiny.a, 0);
  close(tiny.b, 0.1);
});

test("setLoopPoint moves one marker without crossing the other", () => {
  const movedA = setLoopPoint("a", 80, { a: 10, b: 20 }, 100);
  close(movedA.a, 19.75);
  close(movedA.b, 20);
  const movedB = setLoopPoint("b", 2, { a: 10, b: 20 }, 100);
  close(movedB.a, 10);
  close(movedB.b, 10.25);
  const plain = setLoopPoint("b", 40, { a: 10, b: 20 }, 100);
  close(plain.a, 10);
  close(plain.b, 40);
});

test("loopLength never returns a negative value", () => {
  close(loopLength({ a: 3, b: 9 }), 6);
  assert.equal(loopLength({ a: 9, b: 3 }), 0);
  assert.equal(loopLength({}), 0);
});

test("speed helpers clamp to 50-125 percent", () => {
  assert.equal(clampSpeed(20), 50);
  assert.equal(clampSpeed(200), 125);
  assert.equal(clampSpeed(71.6), 72);
  assert.equal(stepSpeed(120, 10), 125);
  assert.equal(stepSpeed(55, -10), 50);
  assert.equal(percentToRate(80), 0.8);
});

test("wrapPosition loops overshoot back into the range", () => {
  assert.equal(wrapPosition(11, { a: 10, b: 20 }, true), 11);
  assert.equal(wrapPosition(20, { a: 10, b: 20 }, true), 10);
  assert.equal(wrapPosition(25, { a: 10, b: 20 }, true), 15);
  assert.equal(wrapPosition(25, { a: 10, b: 20 }, false), 25);
  assert.equal(wrapPosition(5, { a: 10, b: 10 }, true), 10);
});

test("computeRewind rewinds three seconds but respects loop start", () => {
  close(computeRewind(10, 3, { a: 4, b: 20 }, true), 7);
  close(computeRewind(5, 3, { a: 4, b: 20 }, true), 4);
  close(computeRewind(2, 3, { a: 4, b: 20 }, false), 0);
  close(computeRewind(30, 3, { a: 4, b: 20 }, true), 20);
});

test("BPM validation and beat schedule", () => {
  assert.equal(validateBpm(96).ok, true);
  assert.equal(validateBpm("abc").ok, false);
  const bad = validateBpm(999);
  assert.equal(bad.ok, false);
  assert.equal(bad.bpm, 240);
  assert.deepEqual(beatSchedule(120, 4), [0, 0.5, 1, 1.5]);
  close(countInSeconds(120, 4), 2);
  close(countInSeconds(60, 4), 4);
});

test("validatePreset checks name and loop length", () => {
  assert.equal(validatePreset("  ", { a: 0, b: 2 }).ok, false);
  assert.equal(validatePreset("후렴", { a: 0, b: 0.1 }).ok, false);
  const good = validatePreset("  후렴   1절 ", { a: 0, b: 2 });
  assert.equal(good.ok, true);
  assert.equal(good.name, "후렴 1절");
  assert.equal(validatePreset("가".repeat(31), { a: 0, b: 2 }).ok, false);
});

test("addPreset and removePreset are immutable", () => {
  const base = [{ id: "a", name: "one" }];
  const added = addPreset(base, { id: "b", name: "two" });
  assert.equal(base.length, 1);
  assert.deepEqual(added.map((p) => p.id), ["b", "a"]);
  assert.deepEqual(removePreset(added, "b").map((p) => p.id), ["a"]);
  const limited = addPreset(base, { id: "c" }, 1);
  assert.deepEqual(limited.map((p) => p.id), ["c"]);
});

test("sanitizeNotes limits length and normalizes newlines", () => {
  assert.equal(sanitizeNotes("a\r\nb"), "a\nb");
  assert.equal(sanitizeNotes(null), "");
  assert.equal(sanitizeNotes("x".repeat(9000)).length, 8000);
});

test("normalizePeaks rejects flat or malformed data", () => {
  assert.equal(normalizePeaks([0, 0, 0, 0, 0, 0, 0, 0]), null);
  assert.equal(normalizePeaks("nope"), null);
  assert.deepEqual(normalizePeaks([0, 0.5, 2, -1, 0, 0, 0, 0]), [0, 0.5, 1, 0, 0, 0, 0, 0]);
});

test("peaksFromChannels merges channels and normalizes", () => {
  const left = new Float32Array([0, 1, 0, -1]);
  const right = new Float32Array([0.5, 0, 0.25, 0]);
  const peaks = peaksFromChannels([left, right], 2);
  assert.equal(peaks.length, 2);
  assert.deepEqual(peaks, [1, 1]);
  assert.deepEqual(peaksFromChannels([], 4), [0, 0, 0, 0]);
});

test("encodeWav writes a valid 16-bit mono header", () => {
  const samples = new Float32Array([0, 1, -1, 0.5]);
  const wav = encodeWav(samples, 8000);
  assert.equal(wav.length, 44 + 8);
  const ascii = (start, end) => String.fromCharCode(...wav.slice(start, end));
  assert.equal(ascii(0, 4), "RIFF");
  assert.equal(ascii(8, 12), "WAVE");
  assert.equal(ascii(12, 16), "fmt ");
  assert.equal(ascii(36, 40), "data");
  const view = new DataView(wav.buffer);
  assert.equal(view.getUint32(4, true), 36 + 8);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint32(24, true), 8000);
  assert.equal(view.getUint32(40, true), 8);
  assert.equal(view.getInt16(46, true), 32767);
  assert.equal(view.getInt16(48, true), -32768);
});

test("synthesizeDemo creates an audible, bounded buffer", () => {
  const samples = synthesizeDemo({ sampleRate: 8000, bpm: 120, bars: 1 });
  assert.equal(samples.length, 16000);
  let max = 0;
  for (const v of samples) max = Math.max(max, Math.abs(v));
  assert.ok(max > 0.01);
  assert.ok(max <= 0.881);
});

test("normalizeTrack fills defaults and drops bad presets", () => {
  assert.equal(normalizeTrack(null), null);
  assert.equal(normalizeTrack({ name: "no id" }), null);
  const track = normalizeTrack({
    id: " t1 ",
    name: "  ",
    duration: 30,
    a: 5,
    b: 4,
    speed: 10,
    bpm: 999,
    countIn: false,
    notes: "x".repeat(9000),
    presets: [
      { id: "p1", name: "구간", a: 1, b: 3 },
      { id: "p2", name: "", a: 1, b: 3 },
      { id: "p3", name: "짧음", a: 1, b: 1.05 },
      null,
    ],
    peaks: [0, 0, 0, 0, 0, 0, 0, 0],
  });
  assert.equal(track.id, "t1");
  assert.equal(track.name, "이름 없는 곡");
  assert.equal(track.a, 5);
  assert.equal(track.b, 5.25);
  assert.equal(track.speed, 50);
  assert.equal(track.bpm, 240);
  assert.equal(track.countIn, false);
  assert.equal(track.notes.length, 8000);
  assert.equal(track.peaks, null);
  assert.deepEqual(track.presets.map((p) => p.id), ["p1"]);
});

test("replaceTrack and findTrack work on lists", () => {
  const tracks = [{ id: "a", name: "A", duration: 10 }, { id: "b", name: "B", duration: 10 }];
  const updated = replaceTrack(tracks, { id: "b", name: "B2", duration: 10 });
  assert.equal(updated.length, 2);
  assert.equal(findTrack(updated, "b").name, "B2");
  assert.equal(findTrack(updated, "zzz"), null);
  assert.equal(replaceTrack(tracks, { id: "" }).length, 2);
});
