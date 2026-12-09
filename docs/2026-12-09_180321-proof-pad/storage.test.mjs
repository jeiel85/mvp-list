import test from "node:test";
import assert from "node:assert/strict";
import {
  encodeState, decodeState, stateToHash, stateFromHash,
} from "./storage.js";

const sample = {
  tab: "proof",
  formula: "p → (q ∧ ¬r)",
  goal: "q",
  proof: [
    { id: "1", depth: 0, formula: "p → q", rule: "premise", refs: [] },
  ],
  memo: "한글도 깨지지 않아야 합니다 ✓",
};

test("상태를 인코딩했다가 그대로 복원한다", () => {
  const encoded = encodeState(sample);
  assert.match(encoded, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodeState(encoded), sample);
});

test("URL 해시 왕복이 된다", () => {
  const hash = stateToHash(sample);
  assert.ok(hash.startsWith("#s="));
  assert.deepEqual(stateFromHash(hash), sample);
  assert.deepEqual(stateFromHash(`#other=1&s=${encodeState(sample)}`), sample);
});

test("해시가 없거나 망가졌으면 null을 준다", () => {
  assert.equal(stateFromHash(""), null);
  assert.equal(stateFromHash("#top"), null);
  assert.equal(stateFromHash("#s=%%%"), null);
  assert.equal(decodeState("not*base64"), null);
  assert.equal(decodeState(""), null);
  assert.equal(decodeState(null), null);
});

test("JSON 객체가 아니면 null을 주고, 배열은 그대로 읽는다", () => {
  assert.equal(decodeState(encodeState("hello")), null);
  assert.deepEqual(decodeState(encodeState([1, 2, 3])), [1, 2, 3]);
});
