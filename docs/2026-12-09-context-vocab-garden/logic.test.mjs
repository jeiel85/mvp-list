import test from "node:test";
import assert from "node:assert/strict";
import {
  BOX_INTERVALS,
  MAX_BOX,
  addDaysISO,
  createCard,
  csvCell,
  deleteCard,
  dueCards,
  dueCount,
  filterCards,
  findCardById,
  findCardByWord,
  formatDateKo,
  gradeCard,
  isDue,
  makeCloze,
  nextDue,
  normalizeWord,
  parseArticle,
  splitSentences,
  toCSV,
  todayISO,
  tokenizeSentence,
  updateMeaning,
  validateArticleText,
  validateMeaning,
  wordKey,
} from "./logic.js";

const day = (iso) => new Date(`${iso}T12:00:00`);

test("todayISO uses local calendar date", () => {
  assert.equal(todayISO(new Date(2026, 11, 9, 23, 59)), "2026-12-09");
  assert.equal(todayISO(new Date(2026, 0, 1, 0, 1)), "2026-01-01");
});

test("addDaysISO crosses months, years and leap days", () => {
  assert.equal(addDaysISO("2026-12-31", 1), "2027-01-01");
  assert.equal(addDaysISO("2026-02-28", 1), "2026-03-01");
  assert.equal(addDaysISO("2024-02-28", 1), "2024-02-29");
  assert.equal(addDaysISO("2026-03-01", -1), "2026-02-28");
  assert.throws(() => addDaysISO("nope", 1));
});

test("formatDateKo renders a Korean-friendly date", () => {
  assert.equal(formatDateKo("2026-12-09"), "2026. 12. 9.");
  assert.equal(formatDateKo(""), "");
});

test("normalizeWord and wordKey trim and case-fold", () => {
  assert.equal(normalizeWord("  Take   Off "), "Take Off");
  assert.equal(wordKey("  Take   Off "), "take off");
  assert.equal(normalizeWord(null), "");
});

test("splitSentences keeps terminal punctuation and trims", () => {
  assert.deepEqual(splitSentences("Hello world. How are you? Fine!"), [
    "Hello world.",
    "How are you?",
    "Fine!",
  ]);
  assert.deepEqual(splitSentences("오늘은 좋다. 내일도 좋다!"), [
    "오늘은 좋다.",
    "내일도 좋다!",
  ]);
  assert.deepEqual(splitSentences("   "), []);
});

test("splitSentences keeps abbreviations, initials and decimals intact", () => {
  assert.deepEqual(splitSentences("The U.S. economy grew. Dr. Kim left."), [
    "The U.S. economy grew.",
    "Dr. Kim left.",
  ]);
  assert.deepEqual(splitSentences("It rose 3.5 percent. Then it fell."), [
    "It rose 3.5 percent.",
    "Then it fell.",
  ]);
  assert.deepEqual(splitSentences("J. K. Rowling wrote it. We read it."), [
    "J. K. Rowling wrote it.",
    "We read it.",
  ]);
});

test("parseArticle groups sentences by blank-line paragraphs", () => {
  const paragraphs = parseArticle("One. Two.\n\nThree! Four?\n\n\n");
  assert.equal(paragraphs.length, 2);
  assert.deepEqual(paragraphs[0].sentences, ["One.", "Two."]);
  assert.deepEqual(paragraphs[1].sentences, ["Three!", "Four?"]);
  assert.deepEqual(parseArticle(""), []);
});

test("tokenizeSentence marks words and preserves the original string", () => {
  const tokens = tokenizeSentence("Hello, world! Don't stop.");
  assert.equal(tokens.map((t) => t.text).join(""), "Hello, world! Don't stop.");
  assert.deepEqual(
    tokens.filter((t) => t.isWord).map((t) => t.text),
    ["Hello", "world", "Don't", "stop"]
  );
});

test("tokenizeSentence handles hyphens and Korean words", () => {
  const tokens = tokenizeSentence("state-of-the-art 기술, 정말 좋다.");
  assert.deepEqual(
    tokens.filter((t) => t.isWord).map((t) => t.text),
    ["state-of-the-art", "기술", "정말", "좋다"]
  );
});

test("validateArticleText reports empty, too long and valid input", () => {
  assert.match(validateArticleText(""), /붙여넣어/);
  assert.match(validateArticleText("   "), /붙여넣어/);
  assert.equal(validateArticleText("Hello world."), "");
  assert.match(validateArticleText("word. ".repeat(4000)), /너무 길어요/);
});

test("validateMeaning limits length", () => {
  assert.equal(validateMeaning("뜻"), "");
  assert.match(validateMeaning("가".repeat(201)), /200자/);
});

test("createCard builds a normalized first-box card", () => {
  const card = createCard({
    id: "c1",
    word: "  Context ",
    sentence: " We need context. ",
    meaning: "  문맥  ",
    now: day("2026-12-09"),
  });
  assert.equal(card.id, "c1");
  assert.equal(card.word, "Context");
  assert.equal(card.key, "context");
  assert.equal(card.sentence, "We need context.");
  assert.equal(card.meaning, "문맥");
  assert.equal(card.added, "2026-12-09");
  assert.equal(card.box, 1);
  assert.equal(card.due, "2026-12-09");
  assert.throws(() => createCard({ word: "", sentence: "x", id: "c" }));
  assert.throws(() => createCard({ word: "x", sentence: " ", id: "c" }));
});

test("finders find cards by word key or id", () => {
  const card = createCard({ id: "c1", word: "Context", sentence: "A context.", now: day("2026-12-09") });
  assert.equal(findCardByWord([card], "context").id, "c1");
  assert.equal(findCardByWord([card], "missing"), null);
  assert.equal(findCardById([card], "c1").id, "c1");
  assert.equal(findCardById([card], "nope"), null);
});

test("updateMeaning and deleteCard do not mutate the original array", () => {
  const card = createCard({ id: "c1", word: "Context", sentence: "A context.", now: day("2026-12-09") });
  const cards = [card];
  const updated = updateMeaning(cards, "c1", "  문맥  ");
  assert.equal(updated[0].meaning, "문맥");
  assert.equal(cards[0].meaning, "");
  assert.deepEqual(deleteCard(cards, "c1"), []);
  assert.equal(cards.length, 1);
});

test("dueCards sorts by due date and counts today's queue", () => {
  const cards = [
    { id: "b", word: "b", due: "2026-12-10", added: "2026-12-08" },
    { id: "a", word: "a", due: "2026-12-09", added: "2026-12-09" },
    { id: "c", word: "c", due: "2026-12-09", added: "2026-12-07" },
  ];
  assert.deepEqual(dueCards(cards, "2026-12-09").map((c) => c.id), ["c", "a"]);
  assert.equal(dueCount(cards, "2026-12-09"), 2);
  assert.equal(isDue(cards[0], "2026-12-09"), false);
  assert.equal(nextDue(cards, "2026-12-09"), "2026-12-10");
  assert.equal(nextDue(cards, "2026-12-11"), null);
});

test("gradeCard promotes good cards and caps the box", () => {
  const base = { id: "c", word: "x", box: 1, due: "2026-12-09" };
  const good1 = gradeCard(base, "good", "2026-12-09");
  assert.equal(good1.box, 2);
  assert.equal(good1.due, "2026-12-10");
  const top = gradeCard({ ...base, box: MAX_BOX }, "good", "2026-12-09");
  assert.equal(top.box, MAX_BOX);
  assert.equal(top.due, addDaysISO("2026-12-09", BOX_INTERVALS[MAX_BOX]));
  const again = gradeCard({ ...base, box: 4 }, "again", "2026-12-09");
  assert.equal(again.box, 1);
  assert.equal(again.due, "2026-12-09");
  assert.throws(() => gradeCard(base, "meh"));
});

test("filterCards searches word, meaning and sentence", () => {
  const cards = [
    { id: "1", word: "Context", meaning: "문맥", sentence: "Read the context." },
    { id: "2", word: "Garden", meaning: "정원", sentence: "A small garden." },
  ];
  assert.equal(filterCards(cards, "").length, 2);
  assert.equal(filterCards(cards, "정원")[0].id, "2");
  assert.equal(filterCards(cards, "READ")[0].id, "1");
  assert.equal(filterCards(cards, "nothing").length, 0);
});

test("makeCloze blanks whole words only, case-insensitively", () => {
  assert.deepEqual(makeCloze("Art and art, but not article.", "art"), {
    text: "____ and ____, but not article.",
    blanks: 2,
  });
  assert.deepEqual(makeCloze("Use the context.", "context"), {
    text: "Use the ____.",
    blanks: 1,
  });
  assert.equal(makeCloze("No match here.", "").blanks, 0);
});

test("csvCell and toCSV quote dangerous fields", () => {
  assert.equal(csvCell("plain"), "plain");
  assert.equal(csvCell('He said "hi", ok'), '"He said ""hi"", ok"');
  assert.equal(csvCell("two\nlines"), '"two\nlines"');
  const csv = toCSV([
    {
      word: "context",
      meaning: "문맥, 맥락",
      sentence: 'He said "context".',
      added: "2026-12-09",
      box: 2,
      due: "2026-12-10",
    },
  ]);
  const lines = csv.split("\r\n");
  assert.equal(lines[0], "word,meaning,sentence,added,box,due");
  assert.equal(lines[1], 'context,"문맥, 맥락","He said ""context"".",2026-12-09,2,2026-12-10');
});
