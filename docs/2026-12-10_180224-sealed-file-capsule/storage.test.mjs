import test from "node:test";
import assert from "node:assert/strict";
import { HISTORY_KEY, readHistory, writeHistory, clearHistoryStore } from "./storage.js";

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
    dump(key) {
      return map.get(key);
    },
  };
}

const entry = {
  id: "id-1",
  filename: "계약서.pdf",
  size: 1234,
  capsuleSize: 1800,
  createdAt: "2026-12-10T12:00:00.000Z",
};

test("readHistory returns an empty list when nothing is stored", () => {
  const result = readHistory(fakeStorage());
  assert.equal(result.ok, true);
  assert.deepEqual(result.entries, []);
});

test("writeHistory and readHistory round-trip entries", () => {
  const storage = fakeStorage();
  assert.equal(writeHistory([entry], storage).ok, true);
  const result = readHistory(storage);
  assert.equal(result.entries.length, 1);
  assert.equal(result.entries[0].filename, "계약서.pdf");
  assert.equal(result.entries[0].size, 1234);
});

test("readHistory recovers from corrupt JSON", () => {
  const storage = fakeStorage({ [HISTORY_KEY]: "{broken" });
  const result = readHistory(storage);
  assert.equal(result.ok, false);
  assert.deepEqual(result.entries, []);
  assert.match(result.error, /손상/);
});

test("writeHistory reports quota failures instead of throwing", () => {
  const storage = fakeStorage();
  storage.setItem = () => {
    throw new Error("QuotaExceeded");
  };
  const result = writeHistory([entry], storage);
  assert.equal(result.ok, false);
  assert.match(result.error, /저장하지 못했습니다/);
});

test("missing storage never throws", () => {
  assert.equal(readHistory(null).ok, false);
  assert.equal(writeHistory([entry], null).ok, false);
  assert.equal(clearHistoryStore(null).ok, false);
});

test("clearHistoryStore removes stored entries", () => {
  const storage = fakeStorage();
  writeHistory([entry], storage);
  assert.equal(clearHistoryStore(storage).ok, true);
  assert.equal(storage.dump(HISTORY_KEY), undefined);
  assert.deepEqual(readHistory(storage).entries, []);
});
