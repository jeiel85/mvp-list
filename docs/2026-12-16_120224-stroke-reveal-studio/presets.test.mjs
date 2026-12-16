import test from "node:test";
import assert from "node:assert/strict";
import {
  parsePresets, removePreset, serializePresets, upsertPreset, validatePresetName,
} from "./logic.js";

test("validatePresetName trims and rejects empty or long names", () => {
  assert.deepEqual(validatePresetName("  내   로고 "), { ok: true, name: "내 로고" });
  assert.equal(validatePresetName("   ").ok, false);
  assert.equal(validatePresetName("가".repeat(41)).ok, false);
});

test("upsertPreset replaces a preset with the same name", () => {
  const first = upsertPreset([], { id: "a", name: "빠른 선", settings: { duration: 500 } });
  const second = upsertPreset(first, { id: "b", name: "빠른 선", settings: { duration: 900 } });
  assert.equal(second.length, 1);
  assert.equal(second[0].id, "b");
  assert.equal(second[0].settings.duration, 900);
});

test("upsertPreset keeps the newest first and respects the limit", () => {
  let list = [];
  for (let i = 0; i < 5; i++) {
    list = upsertPreset(list, { id: String(i), name: `p${i}`, settings: {} }, 3);
  }
  assert.equal(list.length, 3);
  assert.deepEqual(list.map((p) => p.name), ["p4", "p3", "p2"]);
});

test("removePreset removes only the matching id", () => {
  const list = [{ id: "a" }, { id: "b" }];
  assert.deepEqual(removePreset(list, "a"), [{ id: "b" }]);
});

test("parsePresets is forgiving of broken storage", () => {
  assert.deepEqual(parsePresets("not json"), []);
  assert.deepEqual(parsePresets('{"a":1}'), []);
  const parsed = parsePresets(JSON.stringify([
    { id: "a", name: "좋은 선", settings: { duration: 5000, easing: "easeInOut" } },
    { name: 42 },
    null,
  ]));
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].settings.duration, 5000);
  assert.equal(parsed[0].settings.easing, "easeInOut");
});

test("serializePresets round-trips through parsePresets", () => {
  const list = [{ id: "a", name: "선", settings: { duration: 700, stagger: 20 }, createdAt: 1 }];
  const parsed = parsePresets(serializePresets(list));
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].name, "선");
  assert.equal(parsed[0].settings.duration, 700);
});
