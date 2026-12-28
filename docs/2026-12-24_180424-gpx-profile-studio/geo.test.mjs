import test from "node:test";
import assert from "node:assert/strict";
import {
  gradeBand,
  GRADE_BANDS,
  haversine,
  buildProfile,
  sampleAt,
  estimateTimeMin,
  buildSplits,
  findClimbs,
  steepestSection,
  summarize,
  demoPoints,
  buildDemoGpx,
  DEMO_NAME,
} from "./geo.js";

function straight(totalM, eleFn, stepM = 10) {
  const pts = [];
  for (let d = 0; d <= totalM + 1e-6; d += stepM) {
    pts.push({ lat: d / 111195, lon: 0, ele: eleFn(d) });
  }
  return pts;
}

test("haversine: same point is zero and 1 degree of latitude is about 111 km", () => {
  assert.equal(haversine({ lat: 0, lon: 0 }, { lat: 0, lon: 0 }), 0);
  const d = haversine({ lat: 0, lon: 0 }, { lat: 1, lon: 0 });
  assert.ok(d > 111000 && d < 111400, `got ${d}`);
  assert.ok(Math.abs(haversine({ lat: 37.5, lon: 127 }, { lat: 37.5, lon: 127.001 }) - 88.6) < 2);
});

test("gradeBand covers steep descent through steep climb at boundaries", () => {
  assert.equal(gradeBand(-15).id, "steepdown");
  assert.equal(gradeBand(-10).id, "down");
  assert.equal(gradeBand(-3).id, "flat");
  assert.equal(gradeBand(0).id, "flat");
  assert.equal(gradeBand(3).id, "up");
  assert.equal(gradeBand(10).id, "steepup");
  assert.equal(gradeBand(NaN).id, "flat");
  assert.equal(GRADE_BANDS.length, 5);
  assert.ok(GRADE_BANDS.every((b) => /^#[0-9a-f]{6}$/i.test(b.color)));
});

test("buildProfile computes distance, elevation range, gain and grade on a ramp", () => {
  const raw = [{ lat: 0, lon: 0, ele: 100 }];
  for (let i = 1; i <= 5; i++) raw.push({ lat: (i * 100) / 111195, lon: 0, ele: 100 + i * 10 });
  const p = buildProfile(raw);
  assert.equal(p.ok, true);
  assert.ok(Math.abs(p.totalDistM - 500) < 0.5);
  assert.equal(p.minEle, 100);
  assert.equal(p.maxEle, 150);
  assert.ok(p.ascentM > 43 && p.ascentM < 47, `ascent ${p.ascentM}`);
  assert.ok(p.descentM < 0.01, `descent ${p.descentM}`);
  assert.equal(p.points[0].distM, 0);
  assert.ok(Math.abs(p.points[p.points.length - 1].distM - p.totalDistM) < 1e-6);
  const midIdx = Math.floor(p.points.length / 2);
  assert.ok(p.points[midIdx].gradePct > 9 && p.points[midIdx].gradePct < 11);
  assert.equal(p.rawPointCount, 6);
});

test("buildProfile drops unusable points and reports clear errors", () => {
  const withBad = [
    { lat: 0, lon: 0, ele: 100 },
    { lat: 0.001, lon: 0, ele: "x" },
    { lat: 0.002, lon: 0, ele: 120 },
    { lat: 999, lon: 0, ele: 130 },
  ];
  const p = buildProfile(withBad);
  assert.equal(p.ok, true);
  assert.equal(p.rawPointCount, 2);
  assert.equal(buildProfile([]).ok, false);
  assert.equal(buildProfile("nope").ok, false);
  assert.match(buildProfile([{ lat: 0, lon: 0, ele: 1 }, { lat: 0.001, lon: 0 }]).error, /고도/);
  const same = buildProfile([{ lat: 1, lon: 1, ele: 10 }, { lat: 1, lon: 1, ele: 20 }]);
  assert.equal(same.ok, false);
  assert.match(same.error, /0m/);
});

test("sampleAt clamps, interpolates and uses smoothed elevation", () => {
  const p = buildProfile(straight(1000, (d) => 100 + d * 0.1));
  assert.equal(sampleAt(p, -50).distM, 0);
  assert.equal(sampleAt(p, 5000).distM, p.totalDistM);
  const a = sampleAt(p, 200);
  const b = sampleAt(p, 400);
  const mid = sampleAt(p, 300).ele;
  assert.ok(mid > Math.min(a.ele, b.ele) && mid < Math.max(a.ele, b.ele));
  assert.ok(sampleAt(p, 500).gradePct > 9 && sampleAt(p, 500).gradePct < 10.5);
});

test("estimateTimeMin adds 10 minutes per 100 m of ascent", () => {
  assert.ok(Math.abs(estimateTimeMin(10000, 0, 5) - 120) < 1e-9);
  assert.ok(Math.abs(estimateTimeMin(10000, 500, 5) - 170) < 1e-9);
  assert.ok(Math.abs(estimateTimeMin(10000, -30, 5) - 120) < 1e-9);
  assert.ok(Math.abs(estimateTimeMin(5000, 0, 10) - 30) < 1e-9);
  assert.equal(estimateTimeMin(1000, 0, 0), null);
  assert.equal(estimateTimeMin(1000, 0, NaN), null);
});

test("buildSplits makes 1 km splits with a partial final split that sum to the whole", () => {
  const ele = (d) =>
    d < 1000 ? 100 + d * 0.15 : d < 2000 ? 250 - (d - 1000) * 0.06 : 190 + (d - 2000) * 0.03;
  const p = buildProfile(straight(2500, ele));
  const splits = buildSplits(p, 4.5);
  assert.equal(splits.length, 3);
  assert.deepEqual(
    splits.map((s) => Math.round(s.distM)),
    [1000, 1000, 500]
  );
  assert.deepEqual(
    splits.map((s) => s.index),
    [1, 2, 3]
  );
  assert.ok(Math.abs(splits[0].avgGrade - 15) < 1.5, `avg ${splits[0].avgGrade}`);
  assert.ok(Math.abs(splits[1].avgGrade + 6) < 1.5, `avg ${splits[1].avgGrade}`);
  assert.ok(Math.abs(splits[2].avgGrade - 3) < 1.5, `avg ${splits[2].avgGrade}`);
  const gain = splits.reduce((s, x) => s + x.gainM, 0);
  const loss = splits.reduce((s, x) => s + x.lossM, 0);
  assert.ok(Math.abs(gain - p.ascentM) < 1.5, `gain ${gain} vs ${p.ascentM}`);
  assert.ok(Math.abs(loss - p.descentM) < 1.5, `loss ${loss} vs ${p.descentM}`);
  const time = splits.reduce((s, x) => s + x.timeMin, 0);
  assert.ok(Math.abs(time - estimateTimeMin(p.totalDistM, p.ascentM, 4.5)) < 0.3);
  assert.equal(splits[0].startM, 0);
  assert.equal(splits[2].endM, p.totalDistM);
  assert.ok(splits[1].startM === splits[0].endM && splits[2].startM === splits[1].endM);
});

test("findClimbs detects sustained climbs and ignores gentle or tiny bumps", () => {
  const ele = (d) => {
    if (d < 200) return 100;
    if (d < 1300) return 100 + (d - 200) * 0.12;
    if (d < 1700) return 232 - (d - 1300) * 0.1;
    return 192 + (d - 1700) * 0.03;
  };
  const p = buildProfile(straight(2700, ele));
  const climbs = findClimbs(p);
  assert.equal(climbs.length, 1);
  const c = climbs[0];
  assert.ok(Math.abs(c.startM - 200) < 100, `start ${c.startM}`);
  assert.ok(Math.abs(c.endM - 1300) < 80, `end ${c.endM}`);
  assert.ok(c.gainM > 110 && c.gainM < 135, `gain ${c.gainM}`);
  assert.ok(c.avgGrade > 9.5 && c.avgGrade < 12.5, `avg ${c.avgGrade}`);
  assert.equal(c.category.id, "mid");
  assert.ok(c.endM > c.startM && c.index === 1);
});

test("findClimbs finds nothing on flat or rolling terrain, and steepestSection reports the steepest 300 m", () => {
  const flat = buildProfile(straight(2000, () => 300));
  assert.deepEqual(findClimbs(flat), []);
  const steep = steepestSection(flat);
  assert.ok(Math.abs(steep.gradePct) < 0.5);
  const ramp = (d) => (d < 400 ? 100 : d < 700 ? 100 + (d - 400) * 0.2 : 160);
  const p = buildProfile(straight(1500, ramp));
  const s = steepestSection(p);
  assert.ok(s.gradePct > 16.5 && s.gradePct < 20.5, `grade ${s.gradePct}`);
  assert.ok(s.gainM > 45 && s.gainM < 62, `gain ${s.gainM}`);
  assert.ok(Math.abs(s.startM - 400) < 90, `start ${s.startM}`);
  assert.ok(Math.abs(s.endM - s.startM - 300) < 40);
  assert.equal(steepestSection({ points: [], totalDistM: 0 }), null);
});

test("summarize exposes the numbers used on the dashboard and in comparisons", () => {
  const p = buildProfile(demoPoints());
  const s = summarize(p, 4.5);
  assert.equal(s.climbs, 2);
  assert.equal(s.totalDistM, p.totalDistM);
  assert.ok(s.estimateMin > 80);
  assert.ok(s.steepGrade > 12);
  assert.ok(s.steepGain > 30);
  assert.ok(s.maxEle > s.minEle);
});

test("the built-in demo route is a complete, deterministic GPX track", () => {
  const gpx = buildDemoGpx();
  assert.ok(gpx.includes("<gpx"));
  assert.ok(gpx.includes(`<name>${DEMO_NAME}</name>`));
  assert.equal((gpx.match(/<trkpt /g) || []).length, 321);
  assert.equal(buildDemoGpx(), gpx);
  const p = buildProfile(demoPoints());
  assert.equal(p.ok, true);
  assert.ok(p.totalDistM > 5400 && p.totalDistM < 5800, `dist ${p.totalDistM}`);
  assert.ok(p.ascentM > 340 && p.ascentM < 430, `ascent ${p.ascentM}`);
  assert.ok(p.minEle >= 420 && p.minEle < 430);
  assert.ok(p.maxEle > 700 && p.maxEle < 730);
  assert.equal(p.rawPointCount, 321);
});
