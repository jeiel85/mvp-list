import test from "node:test";
import assert from "node:assert/strict";
import {
  analyze,
  applyMatches,
  cleanText,
  countWords,
  deleteRuleById,
  findMatches,
  gradeFor,
  nextRuleId,
  scoreFrom,
  tidy,
  upsertRule,
  validateRule,
} from "./logic.js";

test("countWords handles empty and repeated whitespace", () => {
  assert.equal(countWords(""), 0);
  assert.equal(countWords("   \n\t "), 0);
  assert.equal(countWords("  하나 둘\n셋  "), 3);
  assert.equal(countWords("hello, world"), 2);
});

test("analyze returns an empty result for blank text", () => {
  const result = analyze("   ");
  assert.equal(result.score, 0);
  assert.equal(result.words, 0);
  assert.deepEqual(result.matches, []);
  assert.equal(result.grade.tone, "empty");
});

test("analyze finds built-in slop and reports a score", () => {
  const result = analyze("In today's fast-paced world, we must leverage robust tools.");
  assert.ok(result.score > 0);
  assert.ok(result.matches.length >= 3);
  assert.equal(result.counts.cliche, 1);
  assert.equal(result.counts.buzz, 2);
  assert.ok(result.matches.every((match) => match.start >= 0 && match.end > match.start));
});

test("English matches are case-insensitive", () => {
  const result = analyze("We LEVERAGE this Robust plan.");
  const phrases = result.matches.map((match) => match.phrase);
  assert.deepEqual(phrases, ["LEVERAGE", "Robust"]);
});

test("disabled categories do not affect matches or score", () => {
  const text = "It is somewhat robust.";
  const all = analyze(text);
  const buzzOnly = analyze(text, undefined, ["buzz"]);
  assert.equal(all.matches.length, 2);
  assert.equal(buzzOnly.matches.length, 1);
  assert.equal(buzzOnly.matches[0].category, "buzz");
  assert.ok(buzzOnly.score < all.score);
});

test("overlapping candidates keep the longest phrase once", () => {
  const rules = [
    { id: "long", category: "cliche", phrase: "unlock the power of", replacement: "use", weight: 2 },
    { id: "short", category: "buzz", phrase: "power", replacement: "force", weight: 1 },
  ];
  const matches = findMatches("We unlock the power of words.", rules, ["cliche", "buzz"]);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].ruleId, "long");
});

test("repeated occurrences are all reported", () => {
  const matches = findMatches("leverage and leverage again", undefined, ["buzz"]);
  assert.equal(matches.length, 2);
  assert.deepEqual(matches.map((match) => match.start), [0, 13]);
});

test("applyMatches replaces in reverse order without shifting offsets", () => {
  const text = "We leverage robust tools.";
  const result = analyze(text, undefined, ["buzz"]);
  assert.equal(applyMatches(text, result.matches), "We use strong tools.");
});

test("cleanText tidies spaces after Korean replacements", () => {
  const text = "또한 이것은 매우 중요하다.";
  const result = analyze(text);
  assert.equal(cleanText(text, result.matches), "그리고 이것은 중요하다.");
});

test("tidy keeps line breaks and fixes punctuation spacing", () => {
  assert.equal(tidy("  Hello   world ,  again. \n  next  "), "Hello world, again.\nnext");
});

test("score is capped at 100", () => {
  const text = "leverage ".repeat(200);
  assert.equal(analyze(text, undefined, ["buzz"]).score, 100);
});

test("scoreFrom is zero without weighted matches", () => {
  assert.equal(scoreFrom(0, 50), 0);
  assert.equal(scoreFrom(4, 50), 23);
  assert.equal(scoreFrom(2, 0), 27);
});

test("gradeFor covers every boundary", () => {
  assert.equal(gradeFor(0).tone, "empty");
  assert.equal(gradeFor(19).label, "깔끔해요");
  assert.equal(gradeFor(20).label, "조금 기계적");
  assert.equal(gradeFor(39).label, "조금 기계적");
  assert.equal(gradeFor(40).label, "손볼 곳이 많아요");
  assert.equal(gradeFor(60).label, "슬롭이 많아요");
  assert.equal(gradeFor(80).label, "AI 티가 강해요");
});

test("validateRule reports missing and invalid fields", () => {
  const result = validateRule({ phrase: "", category: "nope", weight: 9 }, []);
  assert.equal(result.ok, false);
  assert.equal(result.errors.length, 3);
});

test("validateRule rejects duplicate phrases, even with different case", () => {
  const rules = [{ id: "a", phrase: "Leverage", category: "buzz", replacement: "use", weight: 2 }];
  const result = validateRule({ phrase: " leverage ", category: "cliche", weight: 1 }, rules);
  assert.equal(result.ok, false);
  assert.match(result.errors.join(" "), /이미/);
});

test("upsertRule adds a custom rule and edits it in place", () => {
  const added = upsertRule([], { phrase: "매우", replacement: "", category: "filler", weight: 1 });
  assert.equal(added.ok, true);
  assert.equal(added.rule.id, "custom-1");
  assert.equal(added.rules.length, 1);
  const edited = upsertRule(added.rules, { phrase: "매우", replacement: "아주", category: "filler", weight: 2 }, "custom-1");
  assert.equal(edited.ok, true);
  assert.equal(edited.rules.length, 1);
  assert.equal(edited.rule.replacement, "아주");
  assert.equal(edited.rule.weight, 2);
});

test("upsertRule refuses a duplicate and deleteRuleById removes one", () => {
  const first = upsertRule([], { phrase: "또한", replacement: "", category: "connector", weight: 1 });
  const second = upsertRule(first.rules, { phrase: "또한", replacement: "", category: "filler", weight: 1 });
  assert.equal(second.ok, false);
  assert.equal(deleteRuleById(first.rules, "custom-1").length, 0);
});

test("nextRuleId increments the highest custom number", () => {
  assert.equal(nextRuleId([]), "custom-1");
  assert.equal(nextRuleId([{ id: "custom-2" }, { id: "custom-9" }, { id: "builtin-4" }]), "custom-10");
});
