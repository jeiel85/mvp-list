import test from "node:test";
import assert from "node:assert/strict";
import {
  emptyState,
  normalizeState,
  readStore,
  writeStore,
  addDataset,
  addTemplate,
  removeById,
  normalizeState as normalize,
  MAX_DATASETS,
  storageKey,
} from "./storage.js";

function fakeStorage(initial = null) {
  let value = initial;
  return {
    getItem: () => value,
    setItem: (_key, next) => {
      value = next;
    },
    dump: () => value,
  };
}

const dataset = (name, n = 1) => ({
  id: `id-${name}`,
  name,
  savedAt: 1,
  headers: ["지역", "매출"],
  rows: Array.from({ length: n }, (_, i) => ["서울", String(i)]),
});

test("empty state has the expected shape", () => {
  assert.deepEqual(emptyState(), { version: 1, datasets: [], templates: [], settings: {} });
});

test("normalizeState drops malformed entries and caps lists", () => {
  const state = normalize({
    datasets: [dataset("a"), { bad: true }, null],
    templates: [{ id: "t1", name: "템플릿", config: { agg: "sum" } }, { name: "no id" }],
    settings: { accent: "#123456" },
  });
  assert.equal(state.datasets.length, 1);
  assert.equal(state.datasets[0].name, "a");
  assert.equal(state.templates.length, 1);
  assert.equal(state.templates[0].id, "t1");
  assert.equal(state.settings.accent, "#123456");
  assert.equal(normalize(null).datasets.length, 0);
});

test("readStore tolerates missing, broken and foreign JSON", () => {
  assert.deepEqual(readStore(fakeStorage(null)), emptyState());
  assert.deepEqual(readStore(fakeStorage("{nope")), emptyState());
  assert.deepEqual(readStore(fakeStorage('"string"')), emptyState());
});

test("writeStore round-trips through a storage object", () => {
  const storage = fakeStorage();
  const state = emptyState();
  state.settings = { title: "리포트" };
  assert.equal(writeStore(storage, state).ok, true);
  assert.equal(storageKey(), "onepage-report:v1");
  const loaded = readStore(storage);
  assert.equal(loaded.settings.title, "리포트");
});

test("writeStore reports quota failures without throwing", () => {
  const storage = {
    getItem: () => null,
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
  };
  const result = writeStore(storage, emptyState());
  assert.equal(result.ok, false);
  assert.match(result.error, /저장 공간/);
});

test("addDataset puts the newest item first and de-duplicates by name", () => {
  let list = [];
  list = addDataset(list, dataset("a"), 10);
  list = addDataset(list, dataset("b"), 20);
  list = addDataset(list, dataset("a"), 30);
  assert.deepEqual(list.map((d) => d.name), ["a", "b"]);
  assert.equal(list[0].savedAt, 30);
  for (let i = 0; i < 6; i++) list = addDataset(list, dataset(`x${i}`), 40 + i);
  assert.equal(list.length, MAX_DATASETS);
});

test("addTemplate replaces same-named templates and removeById removes", () => {
  let list = [];
  list = addTemplate(list, { id: "1", name: "월간", config: {} }, 1);
  list = addTemplate(list, { id: "2", name: "주간", config: {} }, 2);
  list = addTemplate(list, { id: "3", name: "월간", config: {} }, 3);
  assert.deepEqual(list.map((t) => t.id), ["3", "2"]);
  assert.deepEqual(removeById(list, "2").map((t) => t.id), ["3"]);
  assert.deepEqual(removeById(list, "missing").length, 2);
});

test("normalizeState keeps only the expected dataset fields", () => {
  const state = normalize({
    datasets: [{ ...dataset("a"), extra: "drop me" }],
    templates: [],
    settings: {},
  });
  assert.equal(state.datasets[0].extra, undefined);
  assert.equal(state.datasets[0].headers[0], "지역");
});
