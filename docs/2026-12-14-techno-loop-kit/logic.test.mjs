import test from "node:test";
import assert from "node:assert/strict";

import {
  BARS_PER_LOOP,
  LANES,
  NOTE_OPTIONS,
  STEPS_PER_BAR,
  clearBar,
  cloneKit,
  copyBar,
  createEmptyKit,
  createRng,
  deserializeKit,
  encodeWav,
  generateKit,
  midiToFreq,
  normalizeKit,
  parseBpm,
  rerollKit,
  sanitizeSlotName,
  serializeKit,
  setBarNote,
  setLaneVolume,
  setStep,
  stepSeconds,
  toggleLaneMute,
  toggleStep,
} from "./logic.js";
import { PRESETS } from "./presets.js";

function countOn(kit, lane) {
  return kit.lanes[lane].steps.flat().filter(Boolean).length;
}

test("createEmptyKit has 8 bars of 16 silent steps for four lanes", () => {
  const kit = createEmptyKit();
  assert.equal(kit.bpm, 128);
  assert.equal(kit.bassNotes.length, BARS_PER_LOOP);
  for (const lane of LANES) {
    assert.equal(kit.lanes[lane].steps.length, BARS_PER_LOOP);
    for (const row of kit.lanes[lane].steps) {
      assert.equal(row.length, STEPS_PER_BAR);
      assert.ok(row.every((value) => value === false));
    }
  }
});

test("setStep is immutable and toggleStep flips a step", () => {
  const kit = createEmptyKit();
  const next = setStep(kit, "kick", 2, 5, true);
  assert.equal(kit.lanes.kick.steps[2][5], false);
  assert.equal(next.lanes.kick.steps[2][5], true);
  assert.equal(toggleStep(next, "kick", 2, 5).lanes.kick.steps[2][5], false);
  assert.throws(() => setStep(kit, "cowbell", 0, 0, true), RangeError);
  assert.throws(() => setStep(kit, "kick", 8, 0, true), RangeError);
  assert.throws(() => setStep(kit, "kick", 0, 16, true), RangeError);
});

test("clearBar clears only one bar and copyBar copies steps and note", () => {
  let kit = createEmptyKit();
  kit = setStep(kit, "kick", 0, 0, true);
  kit = setStep(kit, "kick", 1, 3, true);
  kit = setBarNote(kit, 1, 33);

  const cleared = clearBar(kit, 0);
  assert.equal(cleared.lanes.kick.steps[0].some(Boolean), false);
  assert.equal(cleared.lanes.kick.steps[1][3], true);

  const copied = copyBar(kit, 1, 2);
  assert.deepEqual(copied.lanes.kick.steps[2], kit.lanes.kick.steps[1]);
  assert.equal(copied.bassNotes[2], 33);
  assert.equal(kit.lanes.kick.steps[2][3], false);
});

test("lane volume clamps and mute toggles without mutating", () => {
  const kit = createEmptyKit();
  assert.equal(setLaneVolume(kit, "hat", 2).lanes.hat.volume, 1);
  assert.equal(setLaneVolume(kit, "hat", -1).lanes.hat.volume, 0);
  assert.equal(setLaneVolume(kit, "hat", 0.456).lanes.hat.volume, 0.46);
  assert.equal(kit.lanes.hat.volume, 0.4);
  const muted = toggleLaneMute(kit, "hat");
  assert.equal(muted.lanes.hat.muted, true);
  assert.equal(kit.lanes.hat.muted, false);
});

test("parseBpm accepts integers in range and explains errors", () => {
  assert.deepEqual(parseBpm("128"), { ok: true, value: 128 });
  assert.equal(parseBpm("").ok, false);
  assert.equal(parseBpm("abc").ok, false);
  assert.equal(parseBpm("128.5").ok, false);
  assert.match(parseBpm("20").error, /60/);
  assert.match(parseBpm("300").error, /200/);
});

test("sanitizeSlotName trims whitespace and enforces limits", () => {
  assert.deepEqual(sanitizeSlotName("  새벽   드라이브 "), {
    ok: true,
    name: "새벽 드라이브",
  });
  assert.equal(sanitizeSlotName("   ").ok, false);
  assert.equal(sanitizeSlotName("가".repeat(25)).ok, false);
  assert.equal(sanitizeSlotName("가".repeat(24)).ok, true);
});

test("serialize and deserialize round-trip a kit", () => {
  let kit = createEmptyKit();
  kit = setStep(kit, "bass", 4, 7, true);
  kit = setLaneVolume(kit, "bass", 0.31);
  kit.name = "테스트 키트";
  const text = serializeKit(kit);
  const result = deserializeKit(text);
  assert.equal(result.ok, true);
  assert.deepEqual(result.kit, normalizeKit(kit));
  assert.equal(result.kit.lanes.bass.steps[4][7], true);
});

test("deserialize rejects broken data and accepts a raw kit", () => {
  assert.equal(deserializeKit("{not json").ok, false);
  assert.equal(deserializeKit("{}").ok, false);
  assert.equal(deserializeKit(JSON.stringify({ version: 1, kit: { bpm: 128 } })).ok, false);
  const raw = createEmptyKit();
  const result = deserializeKit(JSON.stringify(raw));
  assert.equal(result.ok, true);
  assert.equal(result.kit.bpm, 128);
  assert.equal(normalizeKit({ lanes: {} }), null);
});

test("midiToFreq and stepSeconds use standard formulas", () => {
  assert.ok(Math.abs(midiToFreq(69) - 440) < 1e-9);
  assert.ok(Math.abs(midiToFreq(60) - 261.6255653) < 1e-6);
  assert.equal(stepSeconds(120), 0.125);
  assert.equal(stepSeconds(10), stepSeconds(60));
  assert.equal(stepSeconds(9999), stepSeconds(200));
});

test("encodeWav writes a valid 16-bit PCM header and interleaves channels", () => {
  const left = [-1, 0, 1, 2];
  const right = [0, 0.5, -0.5, -2];
  const buffer = encodeWav([left, right], 8000);
  const view = new DataView(buffer);
  const text = (offset, length) =>
    Array.from({ length }, (_, i) => String.fromCharCode(view.getUint8(offset + i))).join("");

  assert.equal(buffer.byteLength, 44 + 4 * 2 * 2);
  assert.equal(text(0, 4), "RIFF");
  assert.equal(text(8, 4), "WAVE");
  assert.equal(text(12, 4), "fmt ");
  assert.equal(view.getUint16(20, true), 1);
  assert.equal(view.getUint16(22, true), 2);
  assert.equal(view.getUint32(24, true), 8000);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(text(36, 4), "data");
  assert.equal(view.getUint32(40, true), 16);
  assert.equal(view.getInt16(44, true), -32768);
  assert.equal(view.getInt16(46, true), 0);
  assert.equal(view.getInt16(48, true), 0);
  assert.equal(view.getInt16(50, true), 16384);
  assert.equal(view.getInt16(54, true), -16384);
  assert.equal(view.getInt16(56, true), 32767);
});

test("createRng is deterministic and generateKit is a pure function of seed", () => {
  const a = Array.from({ length: 5 }, createRng(42));
  const b = Array.from({ length: 5 }, createRng(42));
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, Array.from({ length: 5 }, createRng(43)));

  const kitA = generateKit(1234, { bpm: 140 });
  const kitB = generateKit(1234, { bpm: 140 });
  assert.deepEqual(kitA, kitB);
  assert.equal(kitA.bpm, 140);
});

test("generated patterns are valid and musically grounded", () => {
  for (let seed = 1; seed <= 20; seed += 1) {
    const kit = generateKit(seed);
    assert.ok(normalizeKit(kit), `seed ${seed} should normalize`);
    for (let bar = 0; bar < BARS_PER_LOOP; bar += 1) {
      assert.ok(kit.lanes.kick.steps[bar].some(Boolean), `seed ${seed} bar ${bar} kick`);
      assert.ok(kit.lanes.bass.steps[bar].some(Boolean), `seed ${seed} bar ${bar} bass`);
      assert.ok(NOTE_OPTIONS.includes(kit.bassNotes[bar]));
    }
    for (const lane of LANES) {
      for (const row of kit.lanes[lane].steps) {
        assert.ok(row.every((value) => typeof value === "boolean"));
      }
      assert.ok(countOn(kit, lane) > 0);
    }
  }
});

test("rerollKit keeps bpm, name, volumes, and mute settings", () => {
  let kit = createEmptyKit();
  kit.bpm = 141;
  kit.name = "내 루프";
  kit = setLaneVolume(kit, "kick", 0.33);
  kit = toggleLaneMute(kit, "hat");
  const next = rerollKit(kit, 77);
  assert.equal(next.bpm, 141);
  assert.equal(next.name, "내 루프");
  assert.equal(next.lanes.kick.volume, 0.33);
  assert.equal(next.lanes.hat.muted, true);
  assert.notDeepEqual(next.lanes.kick.steps, kit.lanes.kick.steps);
});

test("all four presets are unique, normalized, and fully shaped", () => {
  assert.equal(PRESETS.length, 4);
  assert.equal(new Set(PRESETS.map((preset) => preset.id)).size, 4);
  assert.equal(new Set(PRESETS.map((preset) => preset.name)).size, 4);
  for (const preset of PRESETS) {
    const kit = normalizeKit(preset.kit);
    assert.ok(kit, preset.id);
    assert.ok(kit.bpm >= 60 && kit.bpm <= 200);
    for (const lane of LANES) {
      assert.equal(kit.lanes[lane].steps.length, BARS_PER_LOOP);
      assert.ok(countOn(kit, lane) > 0, `${preset.id} ${lane} should have notes`);
    }
    assert.equal(kit.bassNotes.length, BARS_PER_LOOP);
  }
});

test("cloneKit produces an independent deep copy", () => {
  const kit = createEmptyKit();
  const copy = cloneKit(kit);
  copy.lanes.kick.steps[0][0] = true;
  copy.bassNotes[0] = 43;
  assert.equal(kit.lanes.kick.steps[0][0], false);
  assert.equal(kit.bassNotes[0], 28);
});
