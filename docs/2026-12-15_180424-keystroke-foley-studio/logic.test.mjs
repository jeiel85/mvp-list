import test from "node:test";
import assert from "node:assert/strict";
import {
  clamp,
  sanitizeProfile,
  scriptToKeystrokes,
  waveformPeaks,
  previewPeaks,
  encodeWav,
  formatDuration,
  wavByteSize,
  sanitizePreset,
  parsePresets,
  mulberry32,
  PROFILES,
  DEFAULT_PROFILE,
} from "./logic.js";

test("clamp keeps values inside bounds and rejects NaN", () => {
  assert.equal(clamp(5, 0, 1), 1);
  assert.equal(clamp(-2, 0, 1), 0);
  assert.equal(clamp(0.4, 0, 1), 0.4);
  assert.equal(clamp("nope", 0.2, 1), 0.2);
});

test("sanitizeProfile fills defaults and clamps sliders", () => {
  const p = sanitizeProfile({ tone: 3, noise: -1, gain: "x", name: "  내 스위치 " });
  assert.equal(p.tone, 1);
  assert.equal(p.noise, 0);
  assert.equal(p.gain, DEFAULT_PROFILE.gain);
  assert.equal(p.name, "내 스위치");
  assert.equal(p.decay, DEFAULT_PROFILE.decay);
});

test("there are at least four distinct switch profiles", () => {
  assert.ok(PROFILES.length >= 4);
  const ids = new Set(PROFILES.map((p) => p.id));
  assert.equal(ids.size, PROFILES.length);
  for (const p of PROFILES) {
    assert.ok(p.name.length > 0);
    assert.ok(p.tone >= 0 && p.tone <= 1);
    assert.ok(p.noise >= 0 && p.noise <= 1);
    assert.ok(p.gain >= 0 && p.gain <= 1);
  }
});

test("seeded random is deterministic", () => {
  const a = mulberry32(42);
  const b = mulberry32(42);
  for (let i = 0; i < 5; i++) assert.equal(a(), b());
});

test("scriptToKeystrokes is deterministic for the same seed", () => {
  const opts = { cpm: 420, seed: 99, profile: PROFILES[1] };
  const a = scriptToKeystrokes("안녕하세요, 타건 테스트입니다.", opts);
  const b = scriptToKeystrokes("안녕하세요, 타건 테스트입니다.", opts);
  assert.deepEqual(a.events, b.events);
  assert.equal(a.events.length, 17);
  assert.ok(a.duration > 0);
});

test("keystroke times increase and stay within duration", () => {
  const { events, duration } = scriptToKeystrokes("abcdefghij", {
    cpm: 300,
    seed: 7,
    profile: PROFILES[0],
  });
  assert.equal(events.length, 10);
  for (let i = 1; i < events.length; i++) {
    assert.ok(events[i].time > events[i - 1].time);
  }
  assert.ok(duration > events[events.length - 1].time / 1000);
  for (const e of events) {
    assert.ok(e.velocity >= 0.35 && e.velocity <= 1.15);
    assert.ok(e.pitch > 0.8 && e.pitch < 1.2);
  }
});

test("newlines create pauses without keystroke events", () => {
  const opts = { cpm: 600, seed: 3, profile: PROFILES[0] };
  const flat = scriptToKeystrokes("ab", opts);
  const lines = scriptToKeystrokes("a\nb", opts);
  assert.equal(flat.events.length, 2);
  assert.equal(lines.events.length, 2);
  assert.ok(lines.duration > flat.duration);
});

test("punctuation adds a pause after the key", () => {
  const opts = { cpm: 600, seed: 5, profile: PROFILES[0] };
  const plain = scriptToKeystrokes("abc", opts);
  const punct = scriptToKeystrokes("a.b", opts);
  assert.equal(punct.events.length, 3);
  assert.ok(punct.duration > plain.duration);
});

test("empty or whitespace script yields no events", () => {
  const empty = scriptToKeystrokes("", { profile: PROFILES[0] });
  assert.equal(empty.events.length, 0);
  assert.equal(empty.duration, 0);
  const newline = scriptToKeystrokes("\n\n", { profile: PROFILES[0] });
  assert.equal(newline.events.length, 0);
});

test("long scripts are truncated at the character cap", () => {
  const result = scriptToKeystrokes("가".repeat(2500), {
    profile: PROFILES[0],
    cpm: 1200,
  });
  assert.equal(result.truncated, true);
  assert.equal(result.charCount, 2000);
  assert.ok(result.events.length <= 2000);
});

test("waveformPeaks returns the requested number of normalized buckets", () => {
  const samples = new Float32Array([0, 0.5, -1, 0, 0.25, -0.75, 0, 0]);
  const peaks = waveformPeaks(samples, 4);
  assert.equal(peaks.length, 4);
  assert.deepEqual(peaks, [0.5, 1, 0.75, 0]);
  const empty = waveformPeaks(null, 3);
  assert.deepEqual(empty, [0, 0, 0]);
});

test("previewPeaks is deterministic and stays in range", () => {
  const a = previewPeaks(PROFILES[2], 32, 8);
  const b = previewPeaks(PROFILES[2], 32, 8);
  assert.deepEqual(a, b);
  assert.equal(a.length, 32);
  for (const v of a) assert.ok(v >= 0 && v <= 1);
  assert.ok(Math.max(...a) > 0.9);
});

test("encodeWav writes a valid mono 16-bit header and samples", () => {
  const wav = encodeWav(new Float32Array([0, 1, -1]), 44100);
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  const ascii = (offset, len) =>
    String.fromCharCode(...wav.slice(offset, offset + len));
  assert.equal(ascii(0, 4), "RIFF");
  assert.equal(ascii(8, 4), "WAVE");
  assert.equal(ascii(12, 4), "fmt ");
  assert.equal(ascii(36, 4), "data");
  assert.equal(view.getUint16(20, true), 1);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint32(24, true), 44100);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(view.getUint32(40, true), 6);
  assert.equal(view.getUint32(4, true), 36 + 6);
  assert.equal(wav.length, 50);
  assert.equal(view.getInt16(44, true), 0);
  assert.equal(view.getInt16(46, true), 32767);
  assert.equal(view.getInt16(48, true), -32768);
});

test("encodeWav clamps out-of-range samples and handles empty input", () => {
  const empty = encodeWav(new Float32Array(0), 48000);
  assert.equal(empty.length, 44);
  const loud = encodeWav(new Float32Array([4, -4]), 48000);
  const view = new DataView(loud.buffer);
  assert.equal(view.getInt16(44, true), 32767);
  assert.equal(view.getInt16(46, true), -32768);
});

test("formatDuration formats minutes and tenths", () => {
  assert.equal(formatDuration(0), "0:00.0");
  assert.equal(formatDuration(3.44), "0:03.4");
  assert.equal(formatDuration(75.2), "1:15.2");
  assert.equal(formatDuration(-2), "0:00.0");
});

test("wavByteSize accounts for the header", () => {
  assert.equal(wavByteSize(0), 44);
  assert.equal(wavByteSize(1000), 2044);
});

test("sanitizePreset accepts valid data and rejects bad names", () => {
  const preset = sanitizePreset({
    id: "p1",
    name: "  출근용 스위치 ",
    createdAt: 123,
    profile: { tone: 0.9, noise: 0.1, gain: 0.6 },
  });
  assert.equal(preset.name, "출근용 스위치");
  assert.equal(preset.id, "p1");
  assert.equal(preset.profile.tone, 0.9);
  assert.equal(sanitizePreset({ id: "p2", name: "   " }), null);
  assert.equal(sanitizePreset({ name: "no id" }), null);
  assert.equal(sanitizePreset(null), null);
});

test("parsePresets survives corrupt storage and filters invalid entries", () => {
  assert.deepEqual(parsePresets("not json"), []);
  assert.deepEqual(parsePresets("{}"), []);
  assert.deepEqual(parsePresets("null"), []);
  const json = JSON.stringify([
    { id: "a", name: "A", profile: { gain: 0.4 } },
    { id: "b", name: "" },
    { id: "c", name: "C" },
  ]);
  const list = parsePresets(json);
  assert.equal(list.length, 2);
  assert.equal(list[0].name, "A");
  assert.equal(list[1].id, "c");
});
