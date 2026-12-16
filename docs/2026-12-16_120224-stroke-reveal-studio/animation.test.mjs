import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SETTINGS, EASING_PRESETS, buildAnimatedSvg, buildAnimationCss,
  normalizeSettings,
} from "./logic.js";

const SAMPLE = `<svg viewBox="0 0 100 100">
  <g fill="none" stroke="#123"><path d="M0 0 L10 0"/><path d="M0 10 L10 10"/></g>
  <circle cx="50" cy="50" r="8" fill="#f60"/>
</svg>`;

test("normalizeSettings fills defaults and clamps ranges", () => {
  assert.deepEqual(normalizeSettings(), DEFAULT_SETTINGS);
  const low = normalizeSettings({ duration: -10, stagger: -5, easing: "nope" });
  assert.equal(low.duration, 200);
  assert.equal(low.stagger, 0);
  assert.equal(low.easing, DEFAULT_SETTINGS.easing);
  const high = normalizeSettings({ duration: 999999, stagger: 999999 });
  assert.equal(high.duration, 6000);
  assert.equal(high.stagger, 1500);
});

test("normalizeSettings keeps known easing keys", () => {
  for (const key of Object.keys(EASING_PRESETS)) {
    assert.equal(normalizeSettings({ easing: key }).easing, key);
  }
});

test("CSS uses duration, stagger and easing", () => {
  const drawables = [{ index: 0, hasStroke: true, hasFill: false }, { index: 1, hasStroke: true, hasFill: false }];
  const css = buildAnimationCss(drawables, { duration: 800, stagger: 250, easing: "linear" });
  assert.match(css, /sr-draw-0 800ms linear 0ms 1 normal both/);
  assert.match(css, /sr-draw-1 800ms linear 250ms 1 normal both/);
  assert.match(css, /@keyframes sr-draw-0/);
});

test("loop makes stroke animations infinite", () => {
  const css = buildAnimationCss([{ index: 0, hasStroke: true, hasFill: false }], { loop: true });
  assert.match(css, /infinite normal both/);
  assert.match(css, /62%\{stroke-dashoffset:0\}/);
});

test("fill fade is optional and respects fill-only elements", () => {
  const drawables = [{ index: 0, hasStroke: true, hasFill: true }, { index: 1, hasStroke: false, hasFill: true }];
  const on = buildAnimationCss(drawables, { fillFade: true });
  assert.match(on, /fill-opacity:0/);
  assert.match(on, /@keyframes sr-fill-1/);
  const off = buildAnimationCss(drawables, { fillFade: false });
  assert.doesNotMatch(off, /sr-fill/);
});

test("buildAnimatedSvg returns a self-contained animated SVG", () => {
  const result = buildAnimatedSvg(SAMPLE, { duration: 900, stagger: 100 });
  assert.equal(result.ok, true);
  assert.match(result.svg, /xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  assert.match(result.svg, /data-sr="0" pathLength="1"/);
  assert.match(result.svg, /<style>/);
  assert.match(result.svg, /@keyframes sr-draw-1/);
  assert.match(result.svg, /sr-fill-2/);
  assert.ok(result.svg.trim().endsWith("</svg>"));
});

test("buildAnimatedSvg strips unsafe content", () => {
  const result = buildAnimatedSvg(
    `<svg><script>alert(1)</script><path d="M0 0 L1 1" stroke="red" onload="x()"/></svg>`,
    {},
  );
  assert.equal(result.ok, true);
  assert.ok(!/script|onload/i.test(result.svg));
});

test("buildAnimatedSvg rejects a drawing with no strokes", () => {
  const result = buildAnimatedSvg(`<svg><circle cx="5" cy="5" r="4" fill="red"/></svg>`, {});
  assert.equal(result.ok, false);
  assert.match(result.error, /stroke/);
});
