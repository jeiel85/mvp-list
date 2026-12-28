import test from "node:test";
import assert from "node:assert/strict";
import {
  BASE_SIZE,
  DEFAULT_CONFIG,
  SWEEP_CYCLE_MS,
  arcPath,
  buildGaugeSVG,
  clamp,
  coerceConfig,
  escapeXml,
  exportFileName,
  formatValue,
  gaugeGeometry,
  initialValue,
  polar,
  sweepValue,
  templateConfigs,
  validateConfig,
  valuePatch,
  valueToAngle,
} from "./gauge.js";

const cfg = (over = {}) => ({ ...DEFAULT_CONFIG, ...over });

test("default config is valid and complete", () => {
  const res = validateConfig(DEFAULT_CONFIG);
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.equal(Object.keys(DEFAULT_CONFIG).length, 35);
});

test("validateConfig rejects bad ranges, types and colors with Korean messages", () => {
  assert.equal(validateConfig(cfg({ min: 100, max: 100 })).errors.max, "최댓값은 최솟값보다 커야 합니다.");
  assert.equal(validateConfig(cfg({ min: 200, max: 100 })).ok, false);
  assert.equal(validateConfig(cfg({ sweep: 10 })).ok, false);
  assert.equal(validateConfig(cfg({ sweep: 360 })).ok, false);
  assert.equal(validateConfig(cfg({ sweep: 350 })).ok, true);
  assert.equal(validateConfig(cfg({ majorCount: 2.5 })).ok, false);
  assert.equal(validateConfig(cfg({ minorPerMajor: -1 })).ok, false);
  assert.equal(validateConfig(cfg({ labelEvery: 9 })).errors.labelEvery, "숫자 표시 간격은 큰 눈금 수 이하여야 합니다.");
  assert.equal(validateConfig(cfg({ labelEvery: 0 })).ok, true);
  assert.equal(validateConfig(cfg({ decimals: 4 })).ok, false);
  assert.equal(validateConfig(cfg({ unit: "가나다라마바사아자차카타파" })).ok, false);
  assert.equal(validateConfig(cfg({ needleColor: "red" })).errors.needleColor, "색상은 #RRGGBB 형식이어야 합니다.");
  assert.equal(validateConfig(cfg({ bgColor: "#fff" })).ok, false);
  assert.equal(validateConfig(cfg({ startAngle: 361 })).ok, false);
  assert.equal(validateConfig(cfg({ readoutSize: NaN })).ok, false);
  assert.equal(validateConfig(null).ok, false);
});

test("coerceConfig repairs partial, broken or hostile stored data", () => {
  const merged = coerceConfig({ min: -40, max: 260, unit: "mph", bogus: 1 });
  assert.equal(merged.min, -40);
  assert.equal(merged.max, 260);
  assert.equal(merged.unit, "mph");
  assert.equal("bogus" in merged, false);
  assert.equal(validateConfig(merged).ok, true);

  const inverted = coerceConfig({ min: 300, max: 10 });
  assert.equal(validateConfig(inverted).ok, true);
  assert.ok(inverted.max > inverted.min);

  const broken = coerceConfig({ sweep: 9999, majorCount: 1, labelEvery: 50, needleColor: "blue", showValueArc: "yes" });
  assert.equal(validateConfig(broken).ok, true);
  assert.equal(broken.sweep, DEFAULT_CONFIG.sweep);
  assert.equal(broken.majorCount, DEFAULT_CONFIG.majorCount);
  assert.equal(broken.needleColor, DEFAULT_CONFIG.needleColor);
  assert.equal(broken.showValueArc, true);

  for (const weird of [undefined, null, 42, "x", [], { min: "a" }, { labelEvery: 30, majorCount: 3 }]) {
    const c = coerceConfig(weird);
    assert.equal(validateConfig(c).ok, true, JSON.stringify(weird));
  }
});

test("formatValue handles decimals and negative zero", () => {
  assert.equal(formatValue(64, 0), "64");
  assert.equal(formatValue(0.2, 1), "0.2");
  assert.equal(formatValue(-0.0001, 2), "0.00");
  assert.equal(formatValue(-1, 1), "-1.0");
  assert.equal(formatValue(8000, 0), "8000");
  assert.equal(formatValue(NaN, 0), "0");
  assert.equal(formatValue(123.456, 9), "123.456");
});

test("polar and arcPath follow 0deg = top, clockwise positive", () => {
  assert.deepEqual(polar(100, 100, 50, 0), [100, 50]);
  assert.deepEqual(polar(100, 100, 50, 90), [150, 100]);
  assert.deepEqual(polar(100, 100, 50, 180), [100, 150]);
  assert.deepEqual(polar(100, 100, 50, -90), [50, 100]);
  assert.equal(arcPath(100, 100, 50, 0, 0), "");
  assert.equal(arcPath(100, 100, 50, 30, 30.01), "");
  assert.match(arcPath(100, 100, 50, -135, 135), /^M .+ A 50 50 0 1 1 /);
  assert.match(arcPath(100, 100, 50, -135, 0), / A 50 50 0 0 1 /);
});

test("valueToAngle and needle angle clamp to the scale", () => {
  const c = cfg({ startAngle: -135, sweep: 270 });
  assert.equal(valueToAngle(c, 0), -135);
  assert.equal(valueToAngle(c, 80), 0);
  assert.equal(valueToAngle(c, 160), 135);
  assert.equal(valueToAngle(c, -50), -135);
  assert.equal(valueToAngle(c, 999), 135);
  const g1 = gaugeGeometry(c, 40);
  const g2 = gaugeGeometry(c, 120);
  assert.ok(g1.needleAngle < g2.needleAngle);
  assert.match(g1.needleTransform, /^rotate\(/);
});

test("geometry builds major and minor ticks and auto-numbered labels", () => {
  const g = gaugeGeometry(cfg({ majorCount: 8, minorPerMajor: 4, labelEvery: 1 }), 50);
  assert.equal(g.ticks.length, 33);
  assert.equal(g.ticks.filter((t) => t.major).length, 9);
  assert.equal(g.labels.length, 9);
  assert.deepEqual(g.labels.map((l) => l.text), ["0", "20", "40", "60", "80", "100", "120", "140", "160"]);
  const everyOther = gaugeGeometry(cfg({ labelEvery: 2 }), 50);
  assert.deepEqual(everyOther.labels.map((l) => l.text), ["0", "40", "80", "120", "160"]);
  const none = gaugeGeometry(cfg({ labelEvery: 0 }), 50);
  assert.equal(none.labels.length, 0);
  const majorsOnly = gaugeGeometry(cfg({ majorCount: 4, minorPerMajor: 0 }), 50);
  assert.equal(majorsOnly.ticks.length, 5);
  assert.equal(majorsOnly.ticks.every((t) => t.major), true);
  const decimal = gaugeGeometry(cfg({ min: -1, max: 2, decimals: 1, majorCount: 6 }), 0.5);
  assert.deepEqual(decimal.labels.map((l) => l.text), ["-1.0", "-0.5", "0.0", "0.5", "1.0", "1.5", "2.0"]);
});

test("value arc, warning arc and readout sizing react to value and config", () => {
  const c = cfg({ warnFrom: 128, sweep: 270 });
  const atMin = gaugeGeometry(c, 0);
  assert.equal(atMin.valueArcPath, "");
  assert.notEqual(atMin.warnArcPath, "");
  const atMax = gaugeGeometry(c, 160);
  assert.match(atMax.valueArcPath, / A .* 1 1 /);
  assert.notEqual(atMax.valueArcPath, atMax.warnArcPath);
  assert.equal(gaugeGeometry(c, 999).value, 160);
  assert.equal(gaugeGeometry(c, 999).valueText, "160");
  assert.equal(gaugeGeometry(cfg({ warnFrom: 160 }), 80).warnArcPath, "");
  assert.equal(gaugeGeometry(cfg({ warnEnabled: false }), 80).warnArcPath, "");
  assert.equal(gaugeGeometry(cfg({ warnFrom: -50 }), 80).warnArcPath, gaugeGeometry(cfg({ warnFrom: 0 }), 80).warnArcPath);
  assert.equal(gaugeGeometry(cfg({ showValueArc: false }), 80).valueArcPath, "");
  const big = gaugeGeometry(cfg({ min: -100000, max: 100000, decimals: 2 }), 100000);
  const base = gaugeGeometry(cfg({ min: -100000, max: 100000, decimals: 2, readoutSize: 100 }), 0);
  const small = gaugeGeometry(cfg({ min: -100000, max: 100000, decimals: 2, readoutSize: 100 }), 100000);
  assert.equal(big.valueText, "100000.00");
  assert.ok(small.valueFontSize < base.valueFontSize);
  assert.ok(small.valueFontSize < 100);
});

test("label font shrinks automatically for long numbers", () => {
  const normal = gaugeGeometry(cfg({ labelSize: 26 }), 0);
  assert.equal(normal.labelFontSize, 26);
  const wide = gaugeGeometry(cfg({ min: -100000, max: 100000, decimals: 2, labelSize: 26 }), 0);
  assert.ok(wide.labelFontSize < 26);
  assert.ok(wide.labelFontSize >= 26 * 0.6 - 1e-9);
  assert.equal(wide.labels[0].text, "-100000.00");
  const svg = buildGaugeSVG(cfg({ min: -100000, max: 100000, decimals: 2 }), 0);
  assert.match(svg, new RegExp(`font-size="${Math.round(wide.labelFontSize * 100) / 100}" font-weight="600"`));
});

test("valuePatch matches the geometry used by the full SVG", () => {
  const c = cfg();
  const g = gaugeGeometry(c, 77);
  const p = valuePatch(c, 77);
  assert.equal(p.valueText, g.valueText);
  assert.equal(p.needleTransform, g.needleTransform);
  assert.equal(p.valueArcPath, g.valueArcPath);
  assert.equal(p.valueFontSize, g.valueFontSize);
  assert.equal(p.value, 77);
});

test("buildGaugeSVG produces clean, scalable, escaped SVG", () => {
  const svg = buildGaugeSVG(cfg({ unit: "km/h <x>" }), 64, { size: 320 });
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 320 320" width="320" height="320"/);
  assert.match(svg, /data-role="needle"/);
  assert.match(svg, /data-role="value"/);
  assert.match(svg, /data-role="valuearc"/);
  assert.match(svg, />64<\/text>/);
  assert.match(svg, /km\/h &lt;x&gt;/);
  assert.match(svg, /aria-label="원형 계기판: 64 km\/h &lt;x&gt;"/);
  assert.ok(svg.includes("fill=\"#0f141c\""));
  assert.ok(!svg.includes("NaN"));
  assert.ok(!svg.includes("undefined"));
  assert.ok(svg.endsWith("</svg>"));

  const transparent = buildGaugeSVG(cfg(), 64, { size: 1024, transparent: true });
  assert.ok(!transparent.includes("fill=\"#0f141c\""));
  assert.match(transparent, /viewBox="0 0 1024 1024"/);

  const hidden = buildGaugeSVG(cfg({ showReadout: false, showValueArc: false, warnEnabled: false, unit: "" }), 64);
  assert.ok(!hidden.includes("data-role=\"value\""));
  assert.ok(!hidden.includes("data-role=\"valuearc\""));
  assert.ok(!hidden.includes("#ef4444"));
});

test("escapeXml escapes markup characters", () => {
  assert.equal(escapeXml(`<a href="x" title='y'>&`), "&lt;a href=&quot;x&quot; title=&apos;y&apos;&gt;&amp;");
  assert.equal(escapeXml(null), "");
});

test("templates are valid, distinct and cover common gauges", () => {
  const templates = templateConfigs();
  assert.equal(templates.length, 4);
  const keys = new Set(templates.map((t) => t.key));
  const labels = new Set(templates.map((t) => t.label));
  assert.equal(keys.size, 4);
  assert.equal(labels.size, 4);
  for (const t of templates) {
    const res = validateConfig(t.config);
    assert.equal(res.ok, true, `${t.label}: ${JSON.stringify(res.errors)}`);
    assert.equal(t.config.min < t.config.max, true);
    assert.match(buildGaugeSVG(t.config, initialValue(t.config), { size: 512 }), /^<svg /);
  }
  const speed = templates.find((t) => t.key === "speed");
  assert.notEqual(speed.config, DEFAULT_CONFIG, "template configs must be fresh copies");
});

test("initialValue sits at 40% of the range and fits decimals", () => {
  assert.equal(initialValue(DEFAULT_CONFIG), 64);
  assert.equal(initialValue(cfg({ min: -1, max: 2, decimals: 1 })), 0.2);
  assert.equal(initialValue(cfg({ min: 0, max: 8000 })), 3200);
});

test("sweepValue bounces between min and max", () => {
  const c = cfg();
  assert.equal(sweepValue(0, c), 0);
  assert.equal(sweepValue(SWEEP_CYCLE_MS / 4, c), 80);
  assert.equal(sweepValue(SWEEP_CYCLE_MS / 2, c), 160);
  assert.equal(sweepValue((SWEEP_CYCLE_MS * 3) / 4, c), 80);
  assert.equal(sweepValue(SWEEP_CYCLE_MS, c), 0);
  assert.equal(sweepValue(SWEEP_CYCLE_MS * 2.5, c), 160);
  assert.equal(sweepValue(1234, c, 2000), sweepValue(1234, c, 2000));
  const scaled = cfg({ min: -1, max: 2 });
  assert.ok(Math.abs(sweepValue(SWEEP_CYCLE_MS / 4, scaled, SWEEP_CYCLE_MS) - 0.5) < 1e-9);
  assert.equal(sweepValue(NaN, c), 0);
});

test("exportFileName keeps names filesystem-safe", () => {
  assert.equal(exportFileName("내 차 속도계", 320, "svg"), "내-차-속도계-320.svg");
  assert.equal(exportFileName("  a/b:c*d?  ", 512, "png"), "a-b-c-d-512.png");
  assert.equal(exportFileName("", 240, "svg"), "gauge-240.svg");
  assert.equal(exportFileName("...", 240, "png"), "gauge-240.png");
  assert.equal(exportFileName(null, 512, "svg"), "gauge-512.svg");
  assert.ok(exportFileName("가".repeat(80), 512, "svg").length <= 48 + 9);
});

test("clamp guards non-finite input", () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-5, 0, 10), 0);
  assert.equal(clamp(NaN, 2, 10), 2);
  assert.equal(clamp(Infinity, 2, 10), 2);
  assert.equal(BASE_SIZE, 512);
});
