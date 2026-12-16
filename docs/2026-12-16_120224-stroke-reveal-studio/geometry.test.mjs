import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeSvg, estimateElementLength, estimatePathLength,
  extractDrawables, sanitizeSvg,
} from "./logic.js";

const SAMPLE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">
  <g fill="none" stroke="#1f6f5c" stroke-width="10">
    <path d="M52 168 C52 92 108 44 188 44"/>
    <path d="M64 180 L168 76"/>
  </g>
  <circle cx="188" cy="44" r="13" fill="#e2723d"/>
</svg>`;

test("path length: straight line and H/V", () => {
  assert.equal(estimatePathLength("M0 0 L10 0"), 10);
  assert.equal(estimatePathLength("M0 0 H10 V10"), 20);
  assert.equal(estimatePathLength("M2 3 h4 v5"), 9);
});

test("path length: close command returns to start", () => {
  assert.equal(estimatePathLength("M0 0 L10 0 L10 10 Z"), 20 + Math.hypot(10, 10));
});

test("path length: curve is longer than its chord", () => {
  const curved = estimatePathLength("M0 0 C0 10 10 10 10 0");
  assert.ok(curved > 10, `expected > 10, got ${curved}`);
  assert.ok(curved < 25, `expected < 25, got ${curved}`);
});

test("path length: arc approximates a half circle", () => {
  const length = estimatePathLength("M10 0 A10 10 0 0 1 -10 0");
  assert.ok(Math.abs(length - Math.PI * 10) < 0.5, `got ${length}`);
});

test("path length: malformed input is safe", () => {
  assert.equal(estimatePathLength(""), 0);
  assert.equal(estimatePathLength("M0 0 L"), 0);
  assert.equal(estimatePathLength("garbage"), 0);
});

test("element lengths: circle, rect and polygon", () => {
  assert.ok(Math.abs(estimateElementLength("circle", { r: "5" }) - Math.PI * 10) < 1e-9);
  assert.equal(estimateElementLength("rect", { width: "20", height: "10" }), 60);
  assert.equal(estimateElementLength("polygon", { points: "0,0 10,0 10,10" }), 20 + Math.hypot(10, 10));
});

test("extractDrawables inherits stroke and fill from a group", () => {
  const drawables = extractDrawables(SAMPLE);
  assert.equal(drawables.length, 3);
  assert.equal(drawables[0].hasStroke, true);
  assert.equal(drawables[0].hasFill, false);
  assert.equal(drawables[2].hasStroke, false);
  assert.equal(drawables[2].hasFill, true);
});

test("extractDrawables handles style attributes and none overrides", () => {
  const drawables = extractDrawables(
    `<svg><g stroke="red" style="fill: blue"><path d="M0 0 L1 1" fill="none"/></g></svg>`,
  );
  assert.equal(drawables[0].hasStroke, true);
  assert.equal(drawables[0].hasFill, false);
});

test("sanitizeSvg removes scripts, handlers and external references", () => {
  const dirty = `<svg onload="alert(1)"><script>alert(2)</script><image href="https://x.test/a.png"/><path d="M0 0 L1 1" pathLength="9" style="fill:url(http://x.test/p)"/></svg>`;
  const clean = sanitizeSvg(dirty);
  assert.ok(!/script/i.test(clean));
  assert.ok(!/onload/i.test(clean));
  assert.ok(!/image/i.test(clean));
  assert.ok(!/https?:/i.test(clean));
  assert.ok(!/pathLength/i.test(clean));
});

test("analyzeSvg reports a usable summary", () => {
  const result = analyzeSvg(SAMPLE);
  assert.equal(result.ok, true);
  assert.equal(result.strokeCount, 2);
  assert.equal(result.fillCount, 1);
  assert.equal(result.viewBox, "0 0 240 240");
  assert.ok(result.totalLength > 300);
});

test("analyzeSvg explains invalid input in Korean", () => {
  assert.equal(analyzeSvg("").ok, false);
  assert.match(analyzeSvg("<div></div>").error, /svg/i);
  assert.match(analyzeSvg("<svg><path d='M0 0'/>").error, /닫는/);
  assert.match(analyzeSvg("<svg></svg>").error, /도형/);
  assert.match(analyzeSvg("<svg><path d='M0 0 L1 1' fill='red'/></svg>").error, /stroke/);
});
