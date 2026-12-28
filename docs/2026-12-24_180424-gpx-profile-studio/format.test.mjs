import test from "node:test";
import assert from "node:assert/strict";
import {
  formatInt,
  formatKm,
  formatDistance,
  formatEle,
  formatGrade,
  formatDuration,
  formatPace,
  formatKmRange,
  formatDate,
  formatMetric,
  formatDiff,
} from "./format.js";

test("number and distance formatters", () => {
  assert.equal(formatInt(1234567), "1,234,567");
  assert.equal(formatInt(-1200), "-1,200");
  assert.equal(formatInt(NaN), "–");
  assert.equal(formatDistance(850), "850 m");
  assert.equal(formatDistance(1234.5), "1.23 km");
  assert.equal(formatKm(5593.7), "5.59 km");
  assert.equal(formatKm(500, 1), "0.5 km");
  assert.equal(formatEle(1234.6), "1,235 m");
  assert.equal(formatEle(null), "–");
});

test("grade formatter signs values and avoids -0.0%", () => {
  assert.equal(formatGrade(7.84), "+7.8%");
  assert.equal(formatGrade(-3.21), "-3.2%");
  assert.equal(formatGrade(-0.01), "0.0%");
  assert.equal(formatGrade(4.2, { signed: false }), "4.2%");
  assert.equal(formatGrade(Infinity), "–");
});

test("duration and pace formatters round sensibly", () => {
  assert.equal(formatDuration(0), "0분");
  assert.equal(formatDuration(45.4), "45분");
  assert.equal(formatDuration(59.6), "1시간");
  assert.equal(formatDuration(75), "1시간 15분");
  assert.equal(formatDuration(125), "2시간 5분");
  assert.equal(formatDuration(NaN), "–");
  assert.equal(formatPace(5), "12.0분/km");
  assert.equal(formatPace(4.5), "13.3분/km");
  assert.equal(formatPace(0), "–");
});

test("range, date and comparison formatters", () => {
  assert.equal(formatKmRange(0, 1000), "0–1 km");
  assert.equal(formatKmRange(1000, 2000), "1–2 km");
  assert.equal(formatKmRange(5000, 5594), "5–5.6 km");
  assert.equal(formatKmRange(0, 500), "0–0.5 km");
  assert.equal(formatKmRange(999.9, 2000), "1–2 km");
  const ts = new Date(2026, 11, 24, 9, 30).getTime();
  assert.equal(formatDate(ts), "2026. 12. 24.");
  assert.equal(formatDate("nope"), "–");
});

test("metric and diff formatters cover every comparison row", () => {
  assert.equal(formatMetric("dist", 5593.7), "5.59 km");
  assert.equal(formatMetric("ascent", 379.8), "380 m");
  assert.equal(formatMetric("steepGrade", 16.83), "+16.8%");
  assert.equal(formatMetric("climbs", 2), "2개");
  assert.equal(formatMetric("time", 112.5), "1시간 53분");
  assert.equal(formatMetric("dist", null), "–");
  assert.equal(formatDiff("dist", 1234), "+1.23 km");
  assert.equal(formatDiff("dist", -800), "-0.80 km");
  assert.equal(formatDiff("ascent", 95.4), "+95 m");
  assert.equal(formatDiff("ascent", -0.2), "0");
  assert.equal(formatDiff("steepGrade", 1.23), "+1.2%p");
  assert.equal(formatDiff("climbs", -2), "-2개");
  assert.equal(formatDiff("climbs", 0), "0개");
  assert.equal(formatDiff("time", 75), "+1시간 15분");
  assert.equal(formatDiff("time", -12), "-12분");
  assert.equal(formatDiff("time", 0), "0분");
  assert.equal(formatDiff("time", null), "–");
});
