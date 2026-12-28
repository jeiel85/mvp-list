import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_NAME_LENGTH,
  STORAGE_KEY,
  deletePreset,
  duplicatePreset,
  getPreset,
  nextPresetId,
  normalizeName,
  parsePresets,
  savePreset,
  serializePresets,
} from "./presets.js";
import { DEFAULT_CONFIG, coerceConfig, validateConfig } from "./gauge.js";

const cfg = (over = {}) => ({ ...DEFAULT_CONFIG, ...over });

test("parsePresets survives broken or hostile storage", () => {
  assert.deepEqual(parsePresets("not json"), []);
  assert.deepEqual(parsePresets(""), []);
  assert.deepEqual(parsePresets("{}"), []);
  assert.deepEqual(parsePresets("null"), []);
  assert.deepEqual(parsePresets("42"), []);
  const list = parsePresets(
    JSON.stringify([
      null,
      "x",
      { id: 1, name: "숫자 아이디" },
      { id: "a", name: "   " },
      { id: "b", name: "  내   게이지  ", config: { min: 0, max: 100, unit: "%" } },
      { id: "b", name: "중복 아이디" },
      { id: "c", name: "깨진 설정", config: { max: -5, min: 10, sweep: 9999, needleColor: "red" }, savedAt: "bad" },
    ])
  );
  assert.equal(list.length, 2);
  assert.equal(list[0].id, "b");
  assert.equal(list[0].name, "내 게이지");
  assert.equal(list[0].config.max, 100);
  assert.equal(list[0].config.unit, "%");
  assert.equal(validateConfig(list[0].config).ok, true);
  assert.equal(list[1].id, "c");
  assert.equal(list[1].savedAt, 0);
  assert.equal(validateConfig(list[1].config).ok, true);
});

test("serializePresets round-trips through parsePresets", () => {
  const now = 1767000000000;
  const saved = savePreset([], "  속도계   A ", cfg({ unit: "mph", max: 200 }), now);
  assert.equal(saved.ok, true);
  const json = serializePresets(saved.list);
  const back = parsePresets(json);
  assert.equal(back.length, 1);
  assert.equal(back[0].name, "속도계 A");
  assert.equal(back[0].savedAt, now);
  assert.deepEqual(back[0].config, saved.preset.config);
  assert.deepEqual(parsePresets(serializePresets(null)), []);
  assert.equal(serializePresets(undefined), "[]");
});

test("savePreset validates names and overwrites same-name presets", () => {
  const now = 1000;
  assert.equal(savePreset([], "", cfg(), now).ok, false);
  assert.equal(savePreset([], "   ", cfg(), now).ok, false);
  assert.equal(savePreset([], "가".repeat(MAX_NAME_LENGTH + 1), cfg(), now).ok, false);
  const long = savePreset([], "가".repeat(MAX_NAME_LENGTH), cfg(), now);
  assert.equal(long.ok, true);
  assert.equal(long.preset.id, nextPresetId([], now));

  const first = savePreset([], "  내   차  ", cfg(), 1000);
  assert.equal(first.preset.name, "내 차");
  assert.equal(first.overwrote, false);
  const second = savePreset(first.list, "다른 것", cfg({ max: 200 }), 1001);
  assert.equal(second.list.length, 2);
  assert.notEqual(second.preset.id, first.preset.id);
  const third = savePreset(second.list, "내 차", cfg({ max: 300 }), 1002);
  assert.equal(third.ok, true);
  assert.equal(third.overwrote, true);
  assert.equal(third.list.length, 2);
  assert.equal(third.preset.id, first.preset.id);
  assert.equal(third.preset.savedAt, 1002);
  assert.equal(getPreset(third.list, first.preset.id).config.max, 300);
  assert.equal(getPreset(third.list, second.preset.id).config.max, 200);
  assert.equal(savePreset(null, "x", cfg(), 1).list.length, 1);
});

test("savePreset coerces its config and never mutates the input list", () => {
  const list = [];
  const res = savePreset(list, "테스트", { ...DEFAULT_CONFIG, sweep: 9999, needleColor: "blue" }, 5);
  assert.equal(res.ok, true);
  assert.equal(validateConfig(res.preset.config).ok, true);
  assert.equal(list.length, 0);
  res.preset.config.max = 999;
  assert.equal(DEFAULT_CONFIG.max, 160);
});

test("nextPresetId avoids collisions for identical timestamps", () => {
  const ids = new Set();
  let list = [];
  for (let i = 0; i < 5; i++) {
    const res = savePreset(list, `게이지 ${i}`, cfg(), 1234567890);
    assert.equal(res.ok, true);
    assert.equal(ids.has(res.preset.id), false);
    ids.add(res.preset.id);
    list = res.list;
  }
  assert.equal(list.length, 5);
  assert.equal(list[0].id, nextPresetId([], 1234567890));
  assert.equal(list[1].id, `${nextPresetId([], 1234567890)}-2`);
});

test("duplicatePreset creates unique copy names and independent configs", () => {
  const a = savePreset([], "속도계", cfg(), 10);
  const b = duplicatePreset(a.list, a.preset.id, 11);
  assert.equal(b.ok, true);
  assert.equal(b.preset.name, "속도계 (복사본)");
  assert.notEqual(b.preset.id, a.preset.id);
  assert.notEqual(b.preset.config, a.preset.config);
  b.preset.config.max = 42;
  assert.equal(getPreset(b.list, a.preset.id).config.max, 160);

  const c = duplicatePreset(b.list, a.preset.id, 12);
  assert.equal(c.preset.name, "속도계 (복사본 2)");
  assert.equal(c.list.length, 3);
  assert.equal(new Set(c.list.map((p) => p.id)).size, 3);
  assert.equal(new Set(c.list.map((p) => p.name)).size, 3);

  const missing = duplicatePreset(c.list, "nope", 13);
  assert.equal(missing.ok, false);
  assert.match(missing.error, /복제/);
  assert.equal(missing.list, c.list);
  assert.equal(duplicatePreset(null, "x", 1).ok, false);
});

test("duplicatePreset keeps generated names within the length limit", () => {
  const longName = "가".repeat(MAX_NAME_LENGTH);
  const a = savePreset([], longName, cfg(), 10);
  const b = duplicatePreset(a.list, a.preset.id, 11);
  const c = duplicatePreset(b.list, a.preset.id, 12);
  assert.ok(b.preset.name.length <= MAX_NAME_LENGTH);
  assert.ok(c.preset.name.length <= MAX_NAME_LENGTH);
  assert.notEqual(b.preset.name, c.preset.name);
  for (const p of c.list) assert.equal(validateConfig(p.config).ok, true);
});

test("deletePreset removes only the chosen preset", () => {
  let list = savePreset([], "하나", cfg(), 1).list;
  list = savePreset(list, "둘", cfg(), 2).list;
  list = savePreset(list, "셋", cfg(), 3).list;
  const victim = list[1];
  const res = deletePreset(list, victim.id);
  assert.equal(res.ok, true);
  assert.equal(res.list.length, 2);
  assert.equal(getPreset(res.list, victim.id), null);
  assert.deepEqual(res.list.map((p) => p.name), ["하나", "셋"]);
  assert.equal(list.length, 3, "input list must not be mutated");
  assert.equal(deletePreset(res.list, victim.id).ok, false);
  assert.equal(deletePreset(null, "x").ok, false);
  assert.equal(deletePreset(res.list, undefined).ok, false);
});

test("getPreset and normalizeName are defensive", () => {
  assert.equal(getPreset(null, "a"), null);
  assert.equal(getPreset(undefined, "a"), null);
  assert.equal(getPreset([], "a"), null);
  assert.equal(normalizeName(undefined), "");
  assert.equal(normalizeName(null), "");
  assert.equal(normalizeName("  a \n\t b  "), "a b");
  const coerced = coerceConfig({});
  assert.equal(validateConfig(coerced).ok, true);
  assert.equal(typeof STORAGE_KEY, "string");
});
