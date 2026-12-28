import test from "node:test";
import assert from "node:assert/strict";
import { CHART, downsamplePoints, chartDistAtX, renderChartSvg } from "./chart.js";
import { buildProfile, demoPoints, GRADE_BANDS } from "./geo.js";

function flatProfile() {
  const raw = [];
  for (let i = 0; i <= 20; i++) raw.push({ lat: (i * 50) / 111195, lon: 0, ele: 500 });
  return buildProfile(raw);
}

test("downsamplePoints preserves both ends and caps the number of segments", () => {
  const pts = Array.from({ length: 1000 }, (_, i) => ({ distM: i }));
  const out = downsamplePoints(pts, 320);
  assert.ok(out.length <= 321);
  assert.equal(out[0], pts[0]);
  assert.equal(out[out.length - 1], pts[999]);
  assert.equal(downsamplePoints(pts, 2000).length, 1000);
  assert.deepEqual(downsamplePoints([], 10), []);
});

test("chartDistAtX maps the plot area between the chart margins", () => {
  const profile = { totalDistM: 5000 };
  assert.equal(chartDistAtX(profile, CHART.L, 640), 0);
  assert.equal(chartDistAtX(profile, 640 - CHART.R, 640), 5000);
  assert.equal(chartDistAtX(profile, 0, 640), 0);
  assert.equal(chartDistAtX(profile, 9999, 640), 5000);
  assert.equal(chartDistAtX(profile, (CHART.L + 640 - CHART.R) / 2, 640), 2500);
});

test("renderChartSvg draws a clean SVG with grade band colors and no NaN values", () => {
  const profile = buildProfile(demoPoints());
  const svg = renderChartSvg(profile, { width: 640 });
  assert.ok(svg.startsWith("<svg"));
  assert.ok(svg.endsWith("</svg>"));
  assert.ok(svg.includes('viewBox="0 0 640 320"'));
  assert.ok(!/NaN|undefined|Infinity/.test(svg), "chart output contains invalid numbers");
  assert.ok(svg.includes("고도 (m)"));
  assert.ok(svg.includes("거리 (km)"));
  for (const band of GRADE_BANDS) {
    if (band.id === "down") continue;
    assert.ok(svg.includes(`stroke="${band.color}"`), `missing band ${band.id}`);
  }
  assert.ok(svg.includes('fill="url(#elevFill)"'));
  assert.ok(svg.includes('tabindex="0"'));
  assert.ok(!svg.includes('fill-opacity="0.2"') && !svg.includes("<circle"));
});

test("renderChartSvg marks highlighted ranges and hover points, and scales to narrow widths", () => {
  const profile = buildProfile(demoPoints());
  const svg = renderChartSvg(profile, {
    width: 311,
    highlight: { startM: 1000, endM: 2000 },
    hover: { distM: 1500, ele: 600 },
  });
  assert.ok(svg.includes('viewBox="0 0 311 210"'));
  assert.ok(svg.includes('fill-opacity="0.2"'));
  assert.ok(svg.includes("<circle"));
  assert.ok(svg.includes("거리 (km)"));
  const flat = flatProfile();
  const flatSvg = renderChartSvg(flat, { width: 400 });
  assert.ok(flatSvg.includes("<svg") && !/NaN|undefined|Infinity/.test(flatSvg));
  assert.ok(flatSvg.includes("거리 (m)"));
  assert.ok(renderChartSvg(profile, { width: 10 }).includes('viewBox="0 0 280 210"'));
});
