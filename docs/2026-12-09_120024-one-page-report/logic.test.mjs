import test from "node:test";
import assert from "node:assert/strict";
import {
  parseCSV,
  parseNumber,
  parseDate,
  detectColumnType,
  detectColumnTypes,
  matchesFilter,
  buildPivot,
  validateConfig,
  computeSummary,
  EMPTY_LABEL,
} from "./logic.js";

test("CSV: quoted commas, escaped quotes and newlines survive", () => {
  const csv = '이름,메모,금액\r\n"김, 민수","그는 ""최고""라고 말했다",1200\r\n이영희,"여러\r\n줄",3400\r\n';
  const data = parseCSV(csv);
  assert.deepEqual(data.headers, ["이름", "메모", "금액"]);
  assert.equal(data.rows.length, 2);
  assert.deepEqual(data.rows[0], ["김, 민수", '그는 "최고"라고 말했다', "1200"]);
  assert.deepEqual(data.rows[1], ["이영희", "여러\r\n줄", "3400"]);
});

test("CSV: detects semicolon and tab delimiters", () => {
  assert.deepEqual(parseCSV("a;b\n1;2\n").headers, ["a", "b"]);
  assert.deepEqual(parseCSV("a\tb\n1\t2\n").rows, [["1", "2"]]);
});

test("CSV: removes BOM, de-duplicates headers and pads ragged rows", () => {
  const data = parseCSV("\uFEFF지역,지역,값\n서울,강남,10\n부산,해운대\n");
  assert.deepEqual(data.headers, ["지역", "지역 (2)", "값"]);
  assert.deepEqual(data.rows[1], ["부산", "해운대", ""]);
});

test("CSV: rejects empty input, single-line input and unclosed quotes", () => {
  assert.throws(() => parseCSV("   "), /비어/);
  assert.throws(() => parseCSV("a,b,c"), /머리글/);
  assert.throws(() => parseCSV('a,b\n"열림,2\n'), /따옴표/);
});

test("parseNumber handles separators, currency, percent and negatives", () => {
  assert.equal(parseNumber("1,234"), 1234);
  assert.equal(parseNumber("₩ 12,500"), 12500);
  assert.equal(parseNumber("(3,200)"), -3200);
  assert.equal(parseNumber("12.5%"), 12.5);
  assert.equal(parseNumber("-0.5"), -0.5);
  assert.equal(parseNumber(""), null);
  assert.equal(parseNumber("12개"), null);
  assert.equal(parseNumber(null), null);
  assert.equal(parseNumber(Infinity), null);
});

test("parseDate accepts common Korean and ISO-like dates", () => {
  const a = parseDate("2026-03-05");
  assert.equal(parseDate("2026/3/5"), a);
  assert.equal(parseDate("2026.03.05"), a);
  assert.equal(parseDate("2026년 3월 5일"), a);
  assert.equal(parseDate("2026-03"), Date.UTC(2026, 2, 1));
  assert.equal(parseDate("2026-13-01"), null);
  assert.equal(parseDate("2026-02-31"), null);
  assert.equal(parseDate("오늘"), null);
});

test("column type detection needs a strong majority", () => {
  assert.equal(detectColumnType(["1", "2", "3", ""]), "number");
  assert.equal(detectColumnType(["1", "2", "abc", "abc"]), "text");
  assert.equal(detectColumnType(["2026-01-01", "2026-02-01", ""]), "date");
  assert.equal(detectColumnType([]), "text");
  const data = { headers: ["날짜", "채널", "매출"], rows: [["2026-01-01", "검색", "100"]] };
  assert.deepEqual(detectColumnTypes(data), ["date", "text", "number"]);
});

test("matchesFilter covers text and numeric operators", () => {
  assert.equal(matchesFilter("검색광고", "text", { column: "x", op: "contains", value: "검색" }), true);
  assert.equal(matchesFilter("검색광고", "text", { column: "x", op: "not_contains", value: "소셜" }), true);
  assert.equal(matchesFilter("검색광고", "text", { column: "x", op: "eq", value: "검색광고" }), true);
  assert.equal(matchesFilter("검색광고", "text", { column: "x", op: "neq", value: "검색광고" }), false);
  assert.equal(matchesFilter("1,200", "number", { column: "x", op: "gt", value: "1000" }), true);
  assert.equal(matchesFilter("900", "number", { column: "x", op: "gte", value: "900" }), true);
  assert.equal(matchesFilter("900", "number", { column: "x", op: "lt", value: "1000" }), true);
  assert.equal(matchesFilter("", "text", { column: "x", op: "empty", value: "" }), true);
  assert.equal(matchesFilter("값", "text", { column: "x", op: "not_empty", value: "" }), true);
  assert.equal(matchesFilter("값", "text", { column: "x", op: "gt", value: "" }), false);
  assert.equal(matchesFilter("값", "text", null), true);
});

const DATA = {
  headers: ["지역", "매출", "방문"],
  rows: [
    ["서울", "1,000", "5"],
    ["부산", "500", "3"],
    ["서울", "300", "2"],
    ["", "100", "1"],
    ["대구", "x", "4"],
  ],
};

test("pivot: sum groups rows and sorts by value desc", () => {
  const pivot = buildPivot(DATA, {
    groupBy: "지역",
    valueCol: "매출",
    agg: "sum",
    sort: "value_desc",
    filter: null,
  });
  assert.deepEqual(pivot.labels, ["서울", "부산", EMPTY_LABEL, "대구"]);
  assert.deepEqual(pivot.values, [1300, 500, 100, 0]);
  assert.equal(pivot.groups[0].count, 2);
  assert.equal(pivot.total, 1900);
  assert.equal(pivot.usedRows, 5);
  assert.equal(pivot.valueLabel, "매출 합계");
});

test("pivot: avg, count, min and max", () => {
  const avg = buildPivot(DATA, { groupBy: "지역", valueCol: "매출", agg: "avg", sort: "name", filter: null });
  assert.equal(avg.groups.find((g) => g.label === "서울").value, 650);
  const count = buildPivot(DATA, { groupBy: "지역", valueCol: "", agg: "count", sort: "original", filter: null });
  assert.deepEqual(count.labels, ["서울", "부산", EMPTY_LABEL, "대구"]);
  assert.deepEqual(count.values, [2, 1, 1, 1]);
  assert.equal(count.total, 5);
  assert.equal(count.valueHeader, "건수");
  const min = buildPivot(DATA, { groupBy: "지역", valueCol: "매출", agg: "min", sort: "value_asc", filter: null });
  assert.deepEqual(min.values, [null, 100, 300, 500]);
  const max = buildPivot(DATA, { groupBy: "지역", valueCol: "매출", agg: "max", sort: "value_desc", filter: null });
  assert.deepEqual(max.values, [1000, 500, 100, null]);
});

test("pivot: filter limits rows before aggregation", () => {
  const pivot = buildPivot(DATA, {
    groupBy: "지역",
    valueCol: "매출",
    agg: "sum",
    sort: "value_desc",
    filter: { column: "지역", op: "eq", value: "서울" },
  });
  assert.deepEqual(pivot.labels, ["서울"]);
  assert.equal(pivot.values[0], 1300);
  assert.equal(pivot.usedRows, 2);
  assert.equal(pivot.total, 1300);
});

test("pivot: numeric filter keeps matching rows", () => {
  const pivot = buildPivot(DATA, {
    groupBy: "지역",
    valueCol: "매출",
    agg: "count",
    sort: "name",
    filter: { column: "매출", op: "gte", value: "500" },
  });
  assert.deepEqual(pivot.labels, ["부산", "서울"]);
  assert.equal(pivot.usedRows, 2);
});

test("pivot: validation messages are specific", () => {
  const base = { groupBy: "지역", valueCol: "매출", agg: "sum", sort: "value_desc", filter: null };
  assert.match(validateConfig(DATA, { ...base, groupBy: "없음" }), /그룹 기준/);
  assert.match(validateConfig(DATA, { ...base, valueCol: "" }), /값 열/);
  assert.match(validateConfig(DATA, { ...base, valueCol: "지역" }), /숫자 열/);
  assert.match(
    validateConfig(DATA, { ...base, filter: { column: "지역", op: "contains", value: " " } }),
    /필터 값/,
  );
  assert.equal(validateConfig(DATA, base), null);
  assert.throws(() => buildPivot(DATA, { ...base, agg: "nope" }), /집계 방식/);
});

test("summary reports totals and per-group average", () => {
  const pivot = buildPivot(DATA, { groupBy: "지역", valueCol: "매출", agg: "sum", sort: "value_desc", filter: null });
  const summary = computeSummary(pivot);
  assert.equal(summary.total, 1900);
  assert.equal(summary.groupCount, 4);
  assert.equal(summary.rowCount, 5);
  assert.equal(summary.average, 475);
});
