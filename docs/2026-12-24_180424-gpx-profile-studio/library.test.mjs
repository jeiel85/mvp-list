import test from "node:test";
import assert from "node:assert/strict";
import {
  LIBRARY_LIMIT,
  compactPoints,
  validateName,
  validateLibrary,
  saveRoute,
  removeRoute,
  compareRows,
} from "./library.js";

function points(count, start = 0) {
  return Array.from({ length: count }, (_, i) => ({
    lat: 37.5 + (start + i) * 0.00001,
    lon: 127 + (start + i) * 0.00001,
    ele: 100 + i,
  }));
}

test("compactPoints rounds values, drops junk and caps length while keeping both ends", () => {
  const raw = [
    { lat: 37.123456789, lon: 127.987654321, ele: 123.456 },
    { lat: 37.1235, lon: 127.9876, ele: 130 },
    { lat: 37.124, lon: 127.988, ele: 140 },
    { lat: "x", lon: 0, ele: 1 },
    { lat: 95, lon: 0, ele: 1 },
    { lat: 37.125, lon: 127.989, ele: null },
  ];
  const out = compactPoints(raw, 3);
  assert.equal(out.length, 3);
  assert.deepEqual(out[0], { lat: 37.123457, lon: 127.987654, ele: 123.5 });
  assert.equal(out[2].lat, 37.124);
  const big = compactPoints(points(3500));
  assert.equal(big.length, 3000);
  assert.equal(big[0].lat, points(3500)[0].lat);
  assert.equal(big[2999].lat, points(3500)[3499].lat);
  assert.deepEqual(compactPoints(null), []);
});

test("validateName trims, collapses whitespace and enforces a 1-50 character limit", () => {
  assert.deepEqual(validateName("  주말   능선  "), { ok: true, name: "주말 능선" });
  assert.equal(validateName("   ").ok, false);
  assert.match(validateName("").error, /입력/);
  assert.equal(validateName("가".repeat(50)).ok, true);
  const long = validateName("가".repeat(51));
  assert.equal(long.ok, false);
  assert.match(long.error, /50자/);
});

test("saveRoute adds new routes to the front and updates routes with the same name", () => {
  const a = saveRoute([], { name: "능선 A", source: "GPX", points: points(10), now: 1000 });
  assert.equal(a.ok, true);
  assert.equal(a.updated, false);
  assert.equal(a.library.length, 1);
  assert.equal(a.entry.name, "능선 A");
  assert.equal(a.entry.createdAt, 1000);
  assert.equal(a.entry.points.length, 10);

  const b = saveRoute(a.library, { name: "계곡 B", source: "TCX", points: points(5, 100), now: 2000 });
  assert.equal(b.ok, true);
  assert.equal(b.library.length, 2);
  assert.equal(b.library[0].name, "계곡 B");
  assert.notEqual(a.entry.id, b.entry.id);

  const again = saveRoute(b.library, {
    name: "  능선 A ",
    source: "GPX",
    points: points(8, 50),
    now: 3000,
  });
  assert.equal(again.ok, true);
  assert.equal(again.updated, true);
  assert.equal(again.library.length, 2);
  assert.equal(again.entry.id, a.entry.id);
  assert.equal(again.entry.createdAt, 1000);
  assert.equal(again.entry.updatedAt, 3000);
  assert.equal(again.entry.points.length, 8);
  assert.equal(again.library[1].name, "능선 A");
});

test("saveRoute validates the name, points and the library limit", () => {
  const noName = saveRoute([], { name: "  ", points: points(5), now: 1 });
  assert.equal(noName.ok, false);
  assert.match(noName.error, /이름/);
  const noPoints = saveRoute([], { name: "x", points: [{ lat: 1, lon: 1, ele: 1 }], now: 1 });
  assert.equal(noPoints.ok, false);
  assert.match(noPoints.error, /부족/);

  let lib = [];
  for (let i = 0; i < LIBRARY_LIMIT; i++) {
    const res = saveRoute(lib, { name: `경로 ${i}`, points: points(3, i), now: 100 + i });
    assert.equal(res.ok, true);
    lib = res.library;
  }
  assert.equal(lib.length, LIBRARY_LIMIT);
  const full = saveRoute(lib, { name: "새 경로", points: points(3), now: 999 });
  assert.equal(full.ok, false);
  assert.match(full.error, /최대 12개/);
  const update = saveRoute(lib, { name: "경로 0", points: points(4, 7), now: 999 });
  assert.equal(update.ok, true);
  assert.equal(update.library.length, LIBRARY_LIMIT);
});

test("removeRoute removes only the matching id", () => {
  const a = saveRoute([], { name: "A", points: points(3), now: 1 });
  const b = saveRoute(a.library, { name: "B", points: points(3), now: 2 });
  const left = removeRoute(b.library, a.entry.id);
  assert.equal(left.length, 1);
  assert.equal(left[0].name, "B");
  assert.equal(removeRoute(b.library, "nope").length, 2);
  assert.deepEqual(removeRoute(null, "x"), []);
});

test("validateLibrary survives corrupt data and caps the number of routes", () => {
  assert.deepEqual(validateLibrary(null), []);
  assert.deepEqual(validateLibrary("nope"), []);
  const now = 5000;
  const raw = [
    null,
    { name: "", points: points(3) },
    { name: "좋은 경로", points: points(4), source: "TCX", createdAt: 10 },
    { name: "점 부족", points: [{ lat: 1, lon: 1, ele: 1 }] },
    { id: "dup", name: "중복 1", points: points(2) },
    { id: "dup", name: "중복 2", points: points(2) },
  ];
  const out = validateLibrary(raw, now);
  assert.equal(out.length, 3);
  assert.equal(out[0].name, "좋은 경로");
  assert.equal(out[0].source, "TCX");
  assert.equal(out[0].createdAt, 10);
  assert.equal(out[0].updatedAt, 10);
  assert.equal(out[0].id, "r-legacy-0");
  assert.equal(out[1].id, "dup");
  assert.notEqual(out[2].id, out[1].id);
  const many = Array.from({ length: 20 }, (_, i) => ({ name: `경로 ${i}`, points: points(2, i) }));
  assert.equal(validateLibrary(many, now).length, LIBRARY_LIMIT);
});

test("compareRows returns B minus A for every metric and handles missing values", () => {
  const a = {
    totalDistM: 5000,
    ascentM: 300,
    descentM: 280,
    minEle: 400,
    maxEle: 700,
    steepGrade: 12,
    steepGain: 36,
    climbs: 1,
    estimateMin: 90,
  };
  const b = {
    totalDistM: 6200,
    ascentM: 450,
    descentM: 420,
    minEle: 350,
    maxEle: 790,
    steepGrade: null,
    steepGain: null,
    climbs: 2,
    estimateMin: 130,
  };
  const rows = compareRows(a, b);
  assert.deepEqual(
    rows.map((r) => r.key),
    ["dist", "ascent", "descent", "minEle", "maxEle", "steepGrade", "steepGain", "climbs", "time"]
  );
  const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));
  assert.equal(byKey.dist.diff, 1200);
  assert.equal(byKey.ascent.diff, 150);
  assert.equal(byKey.minEle.diff, -50);
  assert.equal(byKey.climbs.diff, 1);
  assert.equal(byKey.steepGrade.a, 12);
  assert.equal(byKey.steepGrade.b, null);
  assert.equal(byKey.steepGrade.diff, null);
  assert.ok(rows.every((r) => typeof r.label === "string" && r.label.length > 0));
});
