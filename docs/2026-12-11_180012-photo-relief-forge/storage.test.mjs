import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS } from "./logic.js";
import {
  MAX_PRESETS,
  PRESET_KEY,
  loadPresets,
  persistPresets,
  removePreset,
  upsertPreset,
} from "./storage.js";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => {
      map.set(key, String(value));
    },
    removeItem: (key) => {
      map.delete(key);
    },
    dump: () => map,
  };
}

test("upsertPreset adds new presets at the front", () => {
  const first = upsertPreset([], "하나", { ...DEFAULTS });
  assert.equal(first.presets.length, 1);
  assert.equal(first.presets[0].name, "하나");
  assert.equal(first.overwritten, false);
  const second = upsertPreset(first.presets, "둘", { ...DEFAULTS, width: 150 });
  assert.deepEqual(
    second.presets.map((p) => p.name),
    ["둘", "하나"],
  );
  assert.equal(second.presets[0].settings.width, 150);
});

test("upsertPreset overwrites the same name without duplicating", () => {
  let list = upsertPreset([], "액자", { ...DEFAULTS }).presets;
  const result = upsertPreset(list, "액자", { ...DEFAULTS, reliefDepth: 5 });
  assert.equal(result.overwritten, true);
  assert.equal(result.presets.length, 1);
  assert.equal(result.presets[0].settings.reliefDepth, 5);
  assert.equal(result.presets[0].name, "액자");
});

test("upsertPreset keeps a sane maximum and normalizes settings", () => {
  let list = [];
  for (let i = 0; i < MAX_PRESETS + 5; i += 1) {
    list = upsertPreset(list, `p${i}`, { ...DEFAULTS, width: 999 }).presets;
  }
  assert.equal(list.length, MAX_PRESETS);
  assert.equal(list[0].name, `p${MAX_PRESETS + 4}`);
  assert.equal(list[0].settings.width, 300);
});

test("removePreset drops only the matching name", () => {
  const list = [
    { name: "a", settings: { ...DEFAULTS } },
    { name: "b", settings: { ...DEFAULTS } },
  ];
  assert.deepEqual(
    removePreset(list, "a").map((p) => p.name),
    ["b"],
  );
  assert.equal(removePreset(list, "missing").length, 2);
});

test("persistPresets and loadPresets round-trip through storage", () => {
  const storage = memoryStorage();
  const list = [
    {
      name: "기념",
      settings: { ...DEFAULTS, width: 80, borderStyle: "flat" },
      savedAt: "2026-12-11T00:00:00.000Z",
    },
  ];
  assert.equal(persistPresets(list, storage).ok, true);
  assert.ok(storage.dump().get(PRESET_KEY));
  const loaded = loadPresets(storage);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].name, "기념");
  assert.equal(loaded[0].settings.width, 80);
  assert.equal(loaded[0].settings.borderStyle, "flat");
});

test("loadPresets survives broken or hostile stored data", () => {
  const storage = memoryStorage();
  storage.setItem(PRESET_KEY, "{not json");
  assert.deepEqual(loadPresets(storage), []);
  storage.setItem(PRESET_KEY, JSON.stringify({ nope: true }));
  assert.deepEqual(loadPresets(storage), []);
  storage.setItem(
    PRESET_KEY,
    JSON.stringify([{ name: "ok", settings: DEFAULTS }, null, { name: 5 }]),
  );
  const loaded = loadPresets(storage);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].name, "ok");
});

test("persistPresets reports a friendly error when storage throws", () => {
  const storage = {
    setItem() {
      throw new Error("quota");
    },
  };
  const result = persistPresets([], storage);
  assert.equal(result.ok, false);
  assert.match(result.error, /저장/);
});
