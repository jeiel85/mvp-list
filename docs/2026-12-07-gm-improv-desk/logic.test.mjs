import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_TABLES,
  KINDS,
  countCustomFields,
  formatCardText,
  generateCard,
  hashSeed,
  mulberry32,
  parseCustomJson,
  randomSeed,
  rerollField,
  resolveTables,
  serializeCustom,
  validateCustomData,
  validateTags,
} from "./logic.js";

test("hashSeed is stable and differs for different text", () => {
  assert.equal(hashSeed("abc"), hashSeed("abc"));
  assert.notEqual(hashSeed("abc"), hashSeed("abd"));
  assert.equal(hashSeed(""), 2166136261);
});

test("mulberry32 returns repeatable numbers in range", () => {
  const a = mulberry32(42);
  const b = mulberry32(42);
  for (let i = 0; i < 8; i += 1) {
    const value = a();
    assert.equal(value, b());
    assert.ok(value >= 0 && value < 1);
  }
});

test("same seed produces the same card", () => {
  const first = generateCard("npc", "seed-1");
  const second = generateCard("npc", "seed-1");
  assert.deepEqual(first, second);
  assert.equal(first.title, second.title);
});

test("different seeds usually produce different cards", () => {
  const first = generateCard("location", "alpha");
  const second = generateCard("location", "bravo");
  assert.notDeepEqual(
    first.fields.map((field) => field.value),
    second.fields.map((field) => field.value),
  );
});

test("all kinds produce their labeled fields and a title", () => {
  for (const kind of Object.keys(KINDS)) {
    const card = generateCard(kind, "tester");
    assert.equal(card.kind, kind);
    assert.equal(card.fields.length, Object.keys(DEFAULT_TABLES[kind]).length);
    assert.ok(card.title.length > 0);
    assert.ok(card.fields.every((field) => field.label && field.value));
  }
});

test("rerollField is deterministic and increments only its nonce", () => {
  const card = generateCard("npc", "steady");
  const once = rerollField(card, "secret");
  const again = rerollField(card, "secret");
  assert.deepEqual(once, again);
  assert.equal(once.nonces.secret, 1);
  assert.equal(card.nonces.secret, 0);
  assert.equal(once.fields.find((f) => f.key === "role").value, card.fields.find((f) => f.key === "role").value);
});

test("rerollField leaves unknown keys untouched", () => {
  const card = generateCard("hook", "steady");
  assert.equal(rerollField(card, "not-a-field"), card);
});

test("resolveTables applies a valid override without losing defaults", () => {
  const custom = { tables: { npc: { role: ["테스트 역할"] } } };
  const tables = resolveTables(custom);
  assert.deepEqual(tables.npc.role.entries, ["테스트 역할"]);
  assert.deepEqual(tables.npc.name.entries, DEFAULT_TABLES.npc.name.entries);
  const card = generateCard("npc", "x", custom);
  assert.equal(card.fields.find((f) => f.key === "role").value, "테스트 역할");
});

test("resolveTables ignores malformed overrides", () => {
  const tables = resolveTables({ tables: { npc: { role: [] }, unknown: { a: ["b"] } } });
  assert.deepEqual(tables.npc.role.entries, DEFAULT_TABLES.npc.role.entries);
  assert.equal(tables.unknown, undefined);
});

test("validateTags splits, dedupes and limits tags", () => {
  assert.deepEqual(validateTags("항구, 밤 #항구  습지").tags, ["항구", "밤", "습지"]);
  assert.deepEqual(validateTags("").tags, []);
  const tooMany = validateTags("a b c d e f");
  assert.equal(tooMany.ok, false);
  assert.equal(tooMany.tags.length, 5);
  assert.ok(tooMany.error.length > 0);
  const tooLong = validateTags("가".repeat(21));
  assert.equal(tooLong.ok, false);
});

test("validateCustomData accepts a valid table pack", () => {
  const result = validateCustomData({ tables: { npc: { role: [" 새 역할 "] } } });
  assert.equal(result.ok, true);
  assert.deepEqual(result.value.tables.npc.role, ["새 역할"]);
  assert.equal(countCustomFields(result.value), 1);
});

test("validateCustomData reports useful errors", () => {
  assert.equal(validateCustomData(null).ok, false);
  assert.equal(validateCustomData({}).ok, false);
  const bad = validateCustomData({
    tables: { nope: {}, npc: { role: [], missing: ["x"] }, location: { name: [""] } },
  });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length >= 4);
  assert.ok(bad.errors.some((error) => error.includes("알 수 없는")));
});

test("parseCustomJson handles broken JSON without throwing", () => {
  const broken = parseCustomJson("{oops");
  assert.equal(broken.ok, false);
  assert.match(broken.errors[0], /JSON/);
  const valid = parseCustomJson('{"tables":{"hook":{"twist":["새 반전"]}}}');
  assert.equal(valid.ok, true);
});

test("serializeCustom round-trips through parseCustomJson", () => {
  const custom = { tables: { location: { mood: ["고요하다", "시끄럽다"] } } };
  const parsed = parseCustomJson(serializeCustom(custom));
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.value.tables.location.mood, ["고요하다", "시끄럽다"]);
});

test("formatCardText includes title, every field and seed", () => {
  const card = generateCard("hook", "copy-me");
  const text = formatCardText(card);
  assert.ok(text.includes(card.title));
  assert.ok(text.includes("시드: copy-me"));
  for (const field of card.fields) {
    assert.ok(text.includes(`${field.label}: ${field.value}`));
  }
  assert.equal(formatCardText(null), "");
});

test("randomSeed returns a short non-empty string", () => {
  const seed = randomSeed();
  assert.equal(typeof seed, "string");
  assert.ok(seed.length > 0);
  assert.ok(!/\s/.test(seed));
});
