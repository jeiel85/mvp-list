import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PRESETS,
  formatBytes,
  fitDimensions,
  nextScale,
  outputFileName,
  parseMaxWidth,
  parsePresetStore,
  parseTargetKb,
  sanitizeBaseName,
  savingsPercent,
  searchQuality,
  uniqueFileName,
  validatePreset,
  validateSettings,
} from "./logic.mjs";

test("formatBytes shows B, KB and MB sensibly", () => {
  assert.equal(formatBytes(0), "0B");
  assert.equal(formatBytes(1023), "1023B");
  assert.equal(formatBytes(1024), "1.0KB");
  assert.equal(formatBytes(1536), "1.5KB");
  assert.equal(formatBytes(10240), "10KB");
  assert.equal(formatBytes(1048576), "1.0MB");
  assert.equal(formatBytes(-1), "—");
});

test("parseTargetKb validates and normalizes", () => {
  assert.deepEqual(parseTargetKb(" 120 "), { ok: true, value: 120 });
  assert.deepEqual(parseTargetKb("1,200"), { ok: true, value: 1200 });
  assert.equal(parseTargetKb("1.5").value, 1.5);
  for (const bad of ["", "abc", "0", "-3", "0.5", "20001"]) {
    assert.equal(parseTargetKb(bad).ok, false, `expected ${JSON.stringify(bad)} to fail`);
  }
});

test("parseMaxWidth treats empty and zero as no limit", () => {
  assert.deepEqual(parseMaxWidth(""), { ok: true, value: null });
  assert.deepEqual(parseMaxWidth("0"), { ok: true, value: null });
  assert.deepEqual(parseMaxWidth("1200"), { ok: true, value: 1200 });
  for (const bad of ["39", "12.5", "8001", "abc"]) {
    assert.equal(parseMaxWidth(bad).ok, false, `expected ${JSON.stringify(bad)} to fail`);
  }
});

test("validateSettings reports errors and warnings", () => {
  const good = validateSettings({ targetKb: "120", maxWidth: "1200", format: "image/jpeg" });
  assert.equal(good.ok, true);
  assert.equal(good.targetKb, 120);
  assert.equal(good.maxWidth, 1200);

  const bad = validateSettings({ targetKb: "0", maxWidth: "9", format: "nope" });
  assert.equal(bad.ok, false);
  assert.equal(bad.errors.length, 3);

  assert.ok(validateSettings({ targetKb: "5", maxWidth: "", format: "image/jpeg" }).warnings.length >= 1);
});

test("fitDimensions never upscales and keeps aspect ratio", () => {
  assert.deepEqual(fitDimensions(1600, 1200, 1200), {
    width: 1200,
    height: 900,
    scaled: true,
    scale: 0.75,
  });
  assert.equal(fitDimensions(800, 1600, 1200).scaled, false);
  assert.equal(fitDimensions(800, 1600, null).width, 800);
  assert.equal(fitDimensions(800, 1600, 2000).height, 1600);
  assert.equal(fitDimensions(0, 100, 100).width, 0);
});

test("searchQuality finds a quality under the target", async () => {
  const encode = async (q) => ({ size: Math.floor(400000 * q * q) });
  const result = await searchQuality({ targetBytes: 120000, encode });
  assert.equal(result.exact, true);
  assert.ok(result.chosen.size <= 120000);
  assert.ok(result.chosen.quality > 0.4, "should pick the highest quality that fits");
  assert.ok(result.chosen.size > 100000, "should get close to the target");
  assert.ok(result.attempts <= 8);
});

test("searchQuality reports failure and the smallest attempt", async () => {
  const encode = async (q) => ({ size: 1000000 + Math.round(q * 1000) });
  const result = await searchQuality({ targetBytes: 50000, encode, maxSteps: 6 });
  assert.equal(result.exact, false);
  assert.ok(result.chosen.size > 50000);
  assert.ok(result.attempts <= 6);
});

test("searchQuality rejects bad input", async () => {
  await assert.rejects(() => searchQuality({ targetBytes: 0, encode: async () => null }), TypeError);
  await assert.rejects(() => searchQuality({ targetBytes: 10, encode: null }), TypeError);
});

test("nextScale shrinks toward the target and clamps", () => {
  const next = nextScale(1, 400000, 100000);
  assert.ok(next < 1 && next > 0.4);
  assert.equal(nextScale(0.5, 90, 100), 0.5);
  assert.equal(nextScale(1, 10000000, 1), 0.08);
});

test("savingsPercent rounds and allows honest negatives", () => {
  assert.equal(savingsPercent(1000, 250), 75);
  assert.equal(savingsPercent(1000, 1200), -20);
  assert.equal(savingsPercent(0, 100), 0);
  assert.equal(savingsPercent(1000, NaN), 0);
});

test("sanitizeBaseName keeps Korean and strips unsafe characters", () => {
  assert.equal(sanitizeBaseName("내 사진 (1).JPG"), "내-사진-(1)");
  assert.equal(sanitizeBaseName("a/b:c*?.png"), "a-b-c");
  assert.equal(sanitizeBaseName(".hidden"), "hidden");
  assert.equal(sanitizeBaseName("   "), "image");
  assert.ok(sanitizeBaseName("가".repeat(120)).length <= 60);
});

test("outputFileName uses the chosen format and dimensions", () => {
  assert.equal(outputFileName("상품 사진.jpg", "image/webp", 1200, 800), "상품-사진-1200x800.webp");
  assert.equal(outputFileName("x.png", "image/jpeg", 0, 0), "x.jpg");
});

test("uniqueFileName avoids collisions inside a batch", () => {
  assert.equal(uniqueFileName("a-1200x800.jpg", []), "a-1200x800.jpg");
  assert.equal(uniqueFileName("a-1200x800.jpg", ["a-1200x800.jpg"]), "a-1200x800-2.jpg");
  assert.equal(uniqueFileName("a.jpg", ["a.jpg", "a-2.jpg"]), "a-3.jpg");
});

test("preset validation and default presets", () => {
  for (const preset of DEFAULT_PRESETS) {
    assert.equal(validatePreset(preset).ok, true, preset.name);
  }
  assert.equal(validatePreset({ name: "x", targetKb: 100, maxWidth: "", format: "image/jpeg" }).ok, false);
});

test("parsePresetStore survives corrupt storage and filters bad rows", () => {
  assert.equal(parsePresetStore(null), null);
  assert.equal(parsePresetStore("{not json"), null);
  assert.equal(parsePresetStore('{"a":1}'), null);
  assert.deepEqual(parsePresetStore("[]"), []);
  const stored = JSON.stringify([
    { id: "mine", name: "내 프리셋", targetKb: "80", maxWidth: "", format: "image/webp" },
    { id: "bad", name: "", targetKb: 10, maxWidth: "", format: "image/jpeg" },
  ]);
  const parsed = parsePresetStore(stored);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].targetKb, 80);
  assert.equal(parsed[0].maxWidth, null);
});
