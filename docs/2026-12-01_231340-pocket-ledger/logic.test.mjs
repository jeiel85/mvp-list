import test from "node:test";
import assert from "node:assert/strict";

import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  categoriesFor,
  formatWon,
  parseAmount,
  isValidDateString,
  todayKey,
  monthOf,
  monthLabel,
  formatDateKo,
  validateEntry,
  makeEntry,
  addEntry,
  updateEntry,
  removeEntry,
  filterEntries,
  summarize,
  balanceOf,
  availableMonths,
  categoryTotals,
  entriesToCsv,
  parseStoredEntries,
  serializeEntries,
} from "./logic.js";

const expense = (overrides = {}) => ({
  type: "expense",
  amount: "8000",
  category: "식비",
  date: "2026-12-01",
  memo: "점심",
  ...overrides,
});

const income = (overrides = {}) => ({
  type: "income",
  amount: "3000000",
  category: "급여",
  date: "2026-12-01",
  memo: "월급",
  ...overrides,
});

const entry = (id, overrides = {}) => {
  const base = overrides.type === "income" ? income(overrides) : expense(overrides);
  const result = makeEntry(base, id, overrides.createdAt || 0);
  assert.equal(result.ok, true);
  return result.entry;
};

test("카테고리 목록은 구분별로 다르고 원본을 바꾸지 않는다", () => {
  assert.deepEqual(categoriesFor("expense"), EXPENSE_CATEGORIES);
  assert.deepEqual(categoriesFor("income"), INCOME_CATEGORIES);
  assert.notEqual(categoriesFor("expense"), EXPENSE_CATEGORIES);
  assert.ok(EXPENSE_CATEGORIES.includes("식비"));
  assert.ok(INCOME_CATEGORIES.includes("급여"));
});

test("formatWon은 세 자리 쉼표와 원 단위를 붙인다", () => {
  assert.equal(formatWon(0), "0원");
  assert.equal(formatWon(8000), "8,000원");
  assert.equal(formatWon(1234567), "1,234,567원");
  assert.equal(formatWon(-4500), "-4,500원");
  assert.equal(formatWon("12000"), "12,000원");
  assert.equal(formatWon(NaN), "0원");
});

test("parseAmount는 쉼표와 공백을 허용하고 잘못된 값을 거절한다", () => {
  assert.deepEqual(parseAmount("12,000"), { ok: true, value: 12000 });
  assert.deepEqual(parseAmount(" 8 000 "), { ok: true, value: 8000 });
  assert.equal(parseAmount("").ok, false);
  assert.equal(parseAmount("0").ok, false);
  assert.equal(parseAmount("-100").ok, false);
  assert.equal(parseAmount("12.5").ok, false);
  assert.equal(parseAmount("abc").ok, false);
  assert.match(parseAmount("").error, /금액/);
});

test("isValidDateString은 실제 달력 날짜만 통과시킨다", () => {
  assert.equal(isValidDateString("2026-12-01"), true);
  assert.equal(isValidDateString("2024-02-29"), true);
  assert.equal(isValidDateString("2026-02-29"), false);
  assert.equal(isValidDateString("2026-13-01"), false);
  assert.equal(isValidDateString("2026-12-32"), false);
  assert.equal(isValidDateString("2026-1-1"), false);
  assert.equal(isValidDateString(""), false);
});

test("todayKey와 monthOf, monthLabel이 날짜를 다룬다", () => {
  assert.equal(todayKey(new Date(2026, 11, 1, 23, 30)), "2026-12-01");
  assert.equal(monthOf("2026-12-01"), "2026-12");
  assert.equal(monthLabel("2026-12"), "2026년 12월");
  assert.equal(monthLabel("all"), "전체 기간");
});

test("formatDateKo는 요일을 붙인다", () => {
  assert.equal(formatDateKo("2026-12-01"), "2026. 12. 1. (화)");
  assert.equal(formatDateKo("2026-12-06"), "2026. 12. 6. (일)");
  assert.equal(formatDateKo("bad"), "bad");
});

test("validateEntry는 필수값과 카테고리 일치를 검사한다", () => {
  const good = validateEntry(expense());
  assert.equal(good.ok, true);
  assert.deepEqual(good.value, {
    type: "expense",
    amount: 8000,
    category: "식비",
    date: "2026-12-01",
    memo: "점심",
  });

  const bad = validateEntry({
    type: "expense",
    amount: "",
    category: "급여",
    date: "2026-02-30",
    memo: "x".repeat(61),
  });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.amount);
  assert.ok(bad.errors.category);
  assert.ok(bad.errors.date);
  assert.ok(bad.errors.memo);
});

test("makeEntry는 id와 생성 시각을 붙이고 실패 시 errors를 돌려준다", () => {
  const ok = makeEntry(income(), "abc", 123);
  assert.equal(ok.ok, true);
  assert.equal(ok.entry.id, "abc");
  assert.equal(ok.entry.amount, 3000000);
  assert.equal(ok.entry.createdAt, 123);

  const bad = makeEntry(income({ amount: "0" }), "abc", 123);
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.amount);
});

test("addEntry는 날짜 내림차순으로 정렬한다", () => {
  const a = entry("a", { date: "2026-11-20", createdAt: 1 });
  const b = entry("b", { date: "2026-12-01", createdAt: 2 });
  const c = entry("c", { date: "2026-12-01", createdAt: 3 });
  const result = addEntry([a], b);
  assert.deepEqual(result.map((item) => item.id), ["b", "a"]);
  const result2 = addEntry(result, c);
  assert.deepEqual(result2.map((item) => item.id), ["c", "b", "a"]);
});

test("updateEntry는 기존 기록을 검증 후 바꾸고 정렬을 유지한다", () => {
  const a = entry("a", { date: "2026-11-20" });
  const b = entry("b", { date: "2026-12-01" });
  const result = updateEntry([a, b], "a", {
    type: "expense",
    amount: "15000",
    category: "교통",
    date: "2026-12-02",
    memo: "택시",
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.entries.map((item) => item.id), ["a", "b"]);
  assert.equal(result.entry.amount, 15000);
  assert.equal(result.entry.category, "교통");
  assert.equal(result.entry.createdAt, a.createdAt);

  const missing = updateEntry([a], "zzz", expense());
  assert.equal(missing.ok, false);
  assert.ok(missing.errors.form);

  const invalid = updateEntry([a], "a", expense({ amount: "" }));
  assert.equal(invalid.ok, false);
  assert.ok(invalid.errors.amount);
});

test("removeEntry는 해당 id만 지운다", () => {
  const entries = [entry("a"), entry("b"), entry("c")];
  assert.deepEqual(removeEntry(entries, "b").map((item) => item.id), ["a", "c"]);
  assert.equal(removeEntry(entries, "zzz").length, 3);
  assert.equal(entries.length, 3);
});

test("filterEntries는 월, 카테고리, 구분으로 거른다", () => {
  const entries = [
    entry("a", { date: "2026-11-30" }),
    entry("b", { date: "2026-12-01" }),
    entry("c", { date: "2026-12-02", category: "교통" }),
    entry("d", { type: "income", date: "2026-12-01" }),
  ];
  assert.deepEqual(
    filterEntries(entries, { month: "2026-12" }).map((item) => item.id),
    ["c", "d", "b"],
  );
  assert.deepEqual(
    filterEntries(entries, { month: "2026-12", category: "교통" }).map((item) => item.id),
    ["c"],
  );
  assert.deepEqual(
    filterEntries(entries, { month: "2026-12", type: "income" }).map((item) => item.id),
    ["d"],
  );
  assert.deepEqual(
    filterEntries(entries, { month: "all", category: "all", type: "expense" }).map((item) => item.id),
    ["c", "b", "a"],
  );
});

test("summarize와 balanceOf는 수입, 지출, 순액을 계산한다", () => {
  const entries = [
    entry("a", { amount: "8000" }),
    entry("b", { type: "income", amount: "3000000" }),
    entry("c", { amount: "2000", category: "교통" }),
  ];
  assert.deepEqual(summarize(entries), {
    income: 3000000,
    expense: 10000,
    net: 2990000,
    count: 3,
  });
  assert.equal(balanceOf(entries), 2990000);
  assert.deepEqual(summarize([]), { income: 0, expense: 0, net: 0, count: 0 });
});

test("availableMonths는 중복 없이 최신 월부터 돌려준다", () => {
  const entries = [
    entry("a", { date: "2026-11-01" }),
    entry("b", { date: "2026-12-01" }),
    entry("c", { date: "2026-11-20" }),
    entry("d", { date: "2025-01-05" }),
  ];
  assert.deepEqual(availableMonths(entries), ["2026-12", "2026-11", "2025-01"]);
  assert.deepEqual(availableMonths([]), []);
});

test("categoryTotals는 구분과 카테고리별 합계를 큰 순서로 준다", () => {
  const entries = [
    entry("a", { amount: "8000" }),
    entry("b", { amount: "2000" }),
    entry("c", { amount: "5000", category: "교통" }),
    entry("d", { type: "income", amount: "3000000" }),
  ];
  assert.deepEqual(categoryTotals(entries), [
    { type: "income", category: "급여", amount: 3000000, count: 1 },
    { type: "expense", category: "식비", amount: 10000, count: 2 },
    { type: "expense", category: "교통", amount: 5000, count: 1 },
  ]);
});

test("entriesToCsv는 헤더, 한글 구분, 따옴표 이스케이프를 처리한다", () => {
  const entries = [
    entry("a", { memo: '김밥, "특"', date: "2026-12-01" }),
    entry("b", { type: "income", amount: "3000000", date: "2026-12-02" }),
  ];
  const csv = entriesToCsv(entries);
  const lines = csv.replace(/^\ufeff/, "").split("\r\n");
  assert.equal(lines[0], "날짜,구분,카테고리,금액,메모");
  assert.equal(lines[1], '2026-12-02,수입,급여,3000000,월급');
  assert.equal(lines[2], '2026-12-01,지출,식비,8000,"김밥, ""특"""');
});

test("parseStoredEntries는 깨진 데이터와 잘못된 기록을 걸러낸다", () => {
  assert.deepEqual(parseStoredEntries(""), []);
  assert.deepEqual(parseStoredEntries("not json"), []);
  assert.deepEqual(parseStoredEntries("{}"), []);

  const raw = JSON.stringify([
    { id: "a", type: "expense", amount: 8000, category: "식비", date: "2026-12-01", memo: "점심", createdAt: 1 },
    { id: "", type: "expense", amount: 8000, category: "식비", date: "2026-12-01" },
    { id: "b", type: "sideways", amount: 8000, category: "식비", date: "2026-12-01" },
    { id: "c", type: "expense", amount: -1, category: "식비", date: "2026-12-01" },
    { id: "d", type: "expense", amount: 8000, category: "식비", date: "2026-02-30" },
    { id: "e", type: "income", amount: "5000", category: "용돈", date: "2026-12-02", memo: 3 },
  ]);
  const parsed = parseStoredEntries(raw);
  assert.deepEqual(parsed.map((item) => item.id), ["e", "a"]);
  assert.equal(parsed[0].memo, "");
  assert.equal(parsed[1].amount, 8000);
});

test("serializeEntries와 parseStoredEntries는 왕복한다", () => {
  const entries = [entry("a", { createdAt: 7 }), entry("b", { type: "income", createdAt: 8 })];
  const parsed = parseStoredEntries(serializeEntries(entries));
  assert.deepEqual(parsed, [entries[1], entries[0]]);
  assert.equal(parsed.length, 2);
});
