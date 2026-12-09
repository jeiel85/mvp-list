import test from "node:test";
import assert from "node:assert/strict";
import { formatNumber, formatCompact, niceScale, csvEscape, pivotToCSV, defaultConfig, configFromTemplate } from "./format.js";
import { buildPivot } from "./logic.js";
import { sampleCSV } from "./sample.js";
import { parseCSV } from "./logic.js";

const DATA = {
  headers: ["지역", "매출"],
  rows: [
    ["서울", "1000"],
    ["부산", "2500"],
  ],
};

test("formatNumber keeps grouped digits and handles empty values", () => {
  assert.equal(formatNumber(1234567), "1,234,567");
  assert.equal(formatNumber(1.23456, 2), "1.23");
  assert.equal(formatNumber(null), "–");
  assert.equal(formatNumber(NaN), "–");
});

test("formatCompact uses Korean units for large numbers", () => {
  assert.equal(formatCompact(95000000), "9500만");
  assert.equal(formatCompact(138700000), "1.4억");
  assert.equal(formatCompact(-250000), "-25만");
  assert.equal(formatCompact(1500), "1,500");
  assert.equal(formatCompact(12.5), "12.5");
  assert.equal(formatCompact(undefined), "–");
});

test("niceScale always includes zero and produces ascending ticks", () => {
  const scale = niceScale(0, 138700000, 5);
  assert.equal(scale.min, 0);
  assert.ok(scale.max >= 138700000);
  assert.ok(scale.ticks.length >= 3);
  for (let i = 1; i < scale.ticks.length; i++) assert.ok(scale.ticks[i] > scale.ticks[i - 1]);
  const flat = niceScale(0, 0, 5);
  assert.equal(flat.min, 0);
  assert.ok(flat.max > 0);
  const negative = niceScale(-300, 0, 5);
  assert.ok(negative.min <= -300);
  assert.equal(negative.max, 0);
});

test("csv escaping and pivot export produce valid CSV", () => {
  assert.equal(csvEscape('a,"b"'), '"a,""b"""');
  assert.equal(csvEscape("plain"), "plain");
  const pivot = buildPivot(DATA, {
    groupBy: "지역",
    valueCol: "매출",
    agg: "sum",
    sort: "value_desc",
    filter: null,
  });
  const csv = pivotToCSV(pivot);
  const lines = csv.trimEnd().split("\r\n");
  assert.equal(lines[0], "지역,매출 합계,건수");
  assert.equal(lines[1], "부산,2500,1");
  assert.equal(lines[2], "서울,1000,1");
});

test("count CSV has a single count column instead of duplicates", () => {
  const pivot = buildPivot(DATA, {
    groupBy: "지역",
    valueCol: "",
    agg: "count",
    sort: "name",
    filter: null,
  });
  const lines = pivotToCSV(pivot).trimEnd().split("\r\n");
  assert.equal(lines[0], "지역,건수");
  assert.equal(lines[1], "부산,1");
  assert.equal(lines[2], "서울,1");
});

test("defaultConfig prefers channel and revenue columns", () => {
  const data = parseCSV(sampleCSV());
  const config = defaultConfig(data);
  assert.equal(config.groupBy, "채널");
  assert.equal(config.valueCol, "매출");
  assert.equal(config.agg, "sum");
  assert.equal(config.chartType, "bar");
  assert.equal(config.accent, "#0f766e");
});

test("defaultConfig falls back to count when no numeric columns exist", () => {
  const data = parseCSV("이름,도시\n민수,서울\n영희,부산\n");
  const config = defaultConfig(data);
  assert.equal(config.agg, "count");
  assert.equal(config.valueCol, "");
  assert.equal(config.groupBy, "이름");
});

test("configFromTemplate sanitizes unknown values", () => {
  const config = configFromTemplate({
    config: {
      groupBy: "지역",
      valueCol: "매출",
      agg: "hacked",
      sort: "weird",
      chartType: "pie",
      accent: "javascript:alert(1)",
      title: "제목",
      filter: { column: "지역", op: "eq", value: "서울" },
    },
  });
  assert.equal(config.agg, "sum");
  assert.equal(config.sort, "value_desc");
  assert.equal(config.chartType, "bar");
  assert.equal(config.accent, "#0f766e");
  assert.equal(config.title, "제목");
  assert.deepEqual(config.filter, { column: "지역", op: "eq", value: "서울" });
});
