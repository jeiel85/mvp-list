import test from "node:test";
import assert from "node:assert/strict";
import {
  STORAGE_KEY,
  deserializeSession,
  persistSession,
  serializeSession,
} from "./storage.js";

const session = {
  photos: [
    {
      id: "p_a",
      name: "a.jpg",
      takenAt: 1715000000000,
      lastModified: 1715000000000,
      size: 10,
      sharpness: 12.5,
      width: 640,
      height: 480,
      thumb: "data:image/jpeg;base64,AAAA",
    },
    {
      id: "p_b",
      name: "b.jpg",
      takenAt: 1715000000500,
      lastModified: 1715000000500,
      size: 11,
      sharpness: 44,
      width: 640,
      height: 480,
      thumb: "data:image/jpeg;base64,BBBB",
    },
  ],
  decisions: { p_a: "keep", p_b: "reject" },
  gapMs: 1000,
};

test("session round-trips through serialize/deserialize", () => {
  const restored = deserializeSession(serializeSession(session));
  assert.deepEqual(restored, session);
});

test("deserialize rejects corrupt, wrong version and empty input", () => {
  assert.equal(deserializeSession(null), null);
  assert.equal(deserializeSession(""), null);
  assert.equal(deserializeSession("{nope"), null);
  assert.equal(deserializeSession(JSON.stringify({ version: 2, photos: [] })), null);
});

test("deserialize drops unknown decisions and invalid photos", () => {
  const raw = JSON.stringify({
    version: 1,
    gapMs: 999,
    decisions: { p_a: "keep", bad: "maybe", worse: 42 },
    photos: [
      { id: "p_a", name: "a.jpg", takenAt: 100, thumb: "https://evil.test/x.jpg" },
      { id: "", name: "no-id.jpg", takenAt: 100 },
      { id: "p_c", name: "c.jpg", takenAt: "not-a-time" },
      "nonsense",
    ],
  });
  const restored = deserializeSession(raw);
  assert.deepEqual(restored.decisions, { p_a: "keep" });
  assert.deepEqual(restored.photos, [
    {
      id: "p_a",
      name: "a.jpg",
      takenAt: 100,
      lastModified: 100,
      size: 0,
      sharpness: 0,
      width: 0,
      height: 0,
      thumb: "",
    },
  ]);
  assert.equal(restored.gapMs, 2000);
});

class FakeStorage {
  constructor(limit = Infinity) {
    this.limit = limit;
    this.map = new Map();
  }
  setItem(key, value) {
    if (String(value).length > this.limit) {
      const error = new Error("QuotaExceededError");
      error.name = "QuotaExceededError";
      throw error;
    }
    this.map.set(key, String(value));
  }
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  removeItem(key) {
    this.map.delete(key);
  }
}

test("persistSession stores the full session when space allows", () => {
  const storage = new FakeStorage();
  assert.equal(persistSession(storage, session), "full");
  const restored = deserializeSession(storage.getItem(STORAGE_KEY));
  assert.deepEqual(restored, session);
});

test("persistSession keeps metadata and decisions when thumbnails do not fit", () => {
  const fullSize = serializeSession(session).length;
  const storage = new FakeStorage(fullSize - 20);
  assert.equal(persistSession(storage, session), "meta");
  const restored = deserializeSession(storage.getItem(STORAGE_KEY));
  assert.equal(restored.decisions.p_a, "keep");
  assert.equal(restored.photos.length, 2);
  assert.equal(restored.photos[0].name, "a.jpg");
  assert.equal(restored.photos[0].thumb, "");
});

test("persistSession reports failure without throwing", () => {
  const storage = new FakeStorage(5);
  assert.equal(persistSession(storage, session), "failed");
  assert.equal(storage.map.size, 0);
});
