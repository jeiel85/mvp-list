import test from "node:test";
import assert from "node:assert/strict";
import {
  formatDuration,
  formatKoreanDate,
  parseTags,
  sanitizeFilename,
  extensionForMime,
  questionStep,
  validateNote,
  sortEntriesDesc,
  filterEntries,
  computeStats,
  answeredQuestionIds,
  buildMetadata,
  bookletEntries,
  tagSummary
} from "./logic.js";
import { DECKS } from "./questions.js";

test("question decks have unique themes and questions", () => {
  assert.equal(DECKS.length, 4);
  const themeIds = new Set();
  const questionIds = new Set();
  for (const deck of DECKS) {
    assert.equal(deck.questions.length, 6);
    assert.ok(!themeIds.has(deck.id));
    themeIds.add(deck.id);
    for (const question of deck.questions) {
      assert.ok(question.text.length > 5);
      assert.ok(!questionIds.has(question.id));
      questionIds.add(question.id);
    }
  }
});

test("formatDuration formats minutes and seconds", () => {
  assert.equal(formatDuration(0), "0:00");
  assert.equal(formatDuration(65_000), "1:05");
  assert.equal(formatDuration(3_725_000), "1:02:05");
  assert.equal(formatDuration(-50), "0:00");
  assert.equal(formatDuration(Number.NaN), "0:00");
});

test("formatKoreanDate renders a readable Korean date", () => {
  const iso = new Date(2026, 11, 17, 9, 30).toISOString();
  assert.equal(formatKoreanDate(iso), "2026. 12. 17.");
  assert.equal(formatKoreanDate("not-a-date"), "날짜 없음");
});

test("parseTags trims, dedupes, strips hashes and limits count", () => {
  assert.deepEqual(parseTags("#가족, 어린시절, 가족 , , 여행"), ["가족", "어린시절", "여행"]);
  assert.deepEqual(parseTags("a,b,c,d,e,f,g"), ["a", "b", "c", "d", "e"]);
  assert.deepEqual(parseTags(""), []);
});

test("parseTags caps each tag length", () => {
  const [tag] = parseTags("가".repeat(50));
  assert.equal(tag.length, 20);
});

test("sanitizeFilename removes unsafe characters but keeps Korean", () => {
  assert.equal(sanitizeFilename("첫 직장/이야기: 2026?"), "첫 직장-이야기- 2026");
  assert.equal(sanitizeFilename("   "), "이야기");
  assert.equal(sanitizeFilename("..."), "이야기");
});

test("extensionForMime maps common audio types", () => {
  assert.equal(extensionForMime("audio/webm;codecs=opus"), "webm");
  assert.equal(extensionForMime("audio/mp4"), "m4a");
  assert.equal(extensionForMime("audio/ogg"), "ogg");
  assert.equal(extensionForMime(""), "webm");
});

test("questionStep wraps forward and backward", () => {
  assert.equal(questionStep(0, 6, 1), 1);
  assert.equal(questionStep(5, 6, 1), 0);
  assert.equal(questionStep(0, 6, -1), 5);
  assert.equal(questionStep(0, 0, 1), 0);
});

test("validateNote rejects empty and one-character notes", () => {
  assert.equal(validateNote("").ok, false);
  assert.equal(validateNote("  ").message, "메모를 입력해 주세요.");
  assert.equal(validateNote("가").ok, false);
});

test("validateNote accepts trimmed notes", () => {
  const result = validateNote("  어머니의 김치 이야기  ");
  assert.equal(result.ok, true);
  assert.equal(result.value, "어머니의 김치 이야기");
});

test("validateNote rejects overly long notes", () => {
  const result = validateNote("가".repeat(1001));
  assert.equal(result.ok, false);
  assert.match(result.message, /1000자/);
});

const sample = [
  {
    id: "a",
    createdAt: "2026-12-15T10:00:00.000Z",
    themeId: "family",
    themeLabel: "가족",
    questionText: "배우자와 처음 만난 날",
    note: "공원에서",
    tags: ["사랑"],
    durationMs: 5000,
    audio: { type: "audio/webm" }
  },
  {
    id: "b",
    createdAt: "2026-12-17T10:00:00.000Z",
    themeId: "work",
    themeLabel: "일과 삶",
    questionText: "첫 직장",
    note: "은행",
    tags: ["일"],
    durationMs: 7000,
    audio: null
  },
  {
    id: "c",
    createdAt: "2026-12-16T10:00:00.000Z",
    themeId: "family",
    themeLabel: "가족",
    questionText: "자녀가 태어났을 때",
    note: "",
    tags: [],
    durationMs: 3000,
    audio: { type: "audio/webm" }
  }
];

test("sortEntriesDesc orders newest first", () => {
  assert.deepEqual(sortEntriesDesc(sample).map((entry) => entry.id), ["b", "c", "a"]);
});

test("filterEntries matches question, note and tag", () => {
  assert.deepEqual(filterEntries(sample, "은행", "").map((entry) => entry.id), ["b"]);
  assert.deepEqual(filterEntries(sample, "사랑", "").map((entry) => entry.id), ["a"]);
  assert.deepEqual(filterEntries(sample, "가족", "").map((entry) => entry.id), ["c", "a"]);
});

test("filterEntries filters by theme", () => {
  assert.deepEqual(filterEntries(sample, "", "family").map((entry) => entry.id), ["c", "a"]);
  assert.deepEqual(filterEntries(sample, "은행", "family"), []);
});

test("computeStats counts recordings and duration", () => {
  assert.deepEqual(computeStats(sample), { count: 3, withAudio: 2, totalMs: 15000 });
  assert.deepEqual(computeStats([]), { count: 0, withAudio: 0, totalMs: 0 });
});

test("answeredQuestionIds collects question ids", () => {
  const ids = answeredQuestionIds([
    { questionId: "q1" },
    { questionId: "q2" },
    { questionId: "q1" },
    { questionId: null }
  ]);
  assert.deepEqual([...ids].sort(), ["q1", "q2"]);
});

test("buildMetadata strips audio blobs and keeps metadata", () => {
  const meta = buildMetadata(sample);
  assert.equal(meta.entries.length, 3);
  assert.equal(meta.entries[0].id, "b");
  assert.equal(meta.entries[0].hasAudio, false);
  assert.equal(meta.entries[1].hasAudio, true);
  assert.equal("audio" in meta.entries[1], false);
  assert.equal(typeof meta.exportedAt, "string");
});

test("bookletEntries keeps only selected entries in chronological order", () => {
  const result = bookletEntries(sample, new Set(["a", "c"]));
  assert.deepEqual(result.map((entry) => entry.id), ["a", "c"]);
});

test("tagSummary counts tags in descending order", () => {
  assert.deepEqual(tagSummary(sample), [
    { tag: "사랑", count: 1 },
    { tag: "일", count: 1 }
  ]);
});
