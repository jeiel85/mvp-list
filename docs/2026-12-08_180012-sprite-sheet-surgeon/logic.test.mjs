import test from "node:test";
import assert from "node:assert/strict";
import {
  computeFrameRects,
  findTrimBounds,
  computeAnchorOffset,
  anchorToPivot,
  planAlignment,
  sampleCornerColor,
  hexToRgb,
  rgbToHex,
  removeBackground,
  buildPalette,
  mapToPalette,
  composeFrame,
  buildFrameMetadata,
  validateSlice,
  parsePositiveInt,
  parseNumber,
} from "./logic.js";

function makePixels(width, height) {
  return new Uint8ClampedArray(width * height * 4);
}

function setPixel(pixels, width, x, y, [r, g, b, a]) {
  const i = (y * width + x) * 4;
  pixels[i] = r;
  pixels[i + 1] = g;
  pixels[i + 2] = b;
  pixels[i + 3] = a;
}

function getPixel(pixels, width, x, y) {
  const i = (y * width + x) * 4;
  return [pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3]];
}

test("computeFrameRects splits a sheet into row-major cells", () => {
  const rects = computeFrameRects(10, 6, 2, 3);
  assert.equal(rects.length, 6);
  assert.deepEqual(rects[0], { index: 0, row: 0, col: 0, x: 0, y: 0, w: 3, h: 3 });
  assert.deepEqual(rects[2], { index: 2, row: 0, col: 2, x: 6, y: 0, w: 4, h: 3 });
  assert.deepEqual(rects[5], { index: 5, row: 1, col: 2, x: 6, y: 3, w: 4, h: 3 });
});

test("computeFrameRects clamps bad input instead of producing empty cells", () => {
  const rects = computeFrameRects(8, 8, 0, -5);
  assert.equal(rects.length, 1);
  assert.equal(rects[0].w, 8);
  assert.equal(rects[0].h, 8);
});

test("findTrimBounds finds the opaque box and ignores transparent margins", () => {
  const w = 4;
  const h = 4;
  const pixels = makePixels(w, h);
  setPixel(pixels, w, 1, 1, [200, 10, 10, 255]);
  setPixel(pixels, w, 2, 2, [10, 200, 10, 255]);
  assert.deepEqual(findTrimBounds(pixels, w, h), { x: 1, y: 1, w: 2, h: 2 });
});

test("findTrimBounds returns null for a fully transparent frame", () => {
  assert.equal(findTrimBounds(makePixels(5, 5), 5, 5), null);
});

test("findTrimBounds respects the alpha threshold", () => {
  const w = 2;
  const pixels = makePixels(w, 1);
  setPixel(pixels, w, 0, 0, [255, 255, 255, 4]);
  assert.equal(findTrimBounds(pixels, w, 1, 8), null);
});

test("computeAnchorOffset aligns frames to the shared anchor", () => {
  assert.deepEqual(computeAnchorOffset(6, 8, 10, 12, "bottom-center"), { x: 2, y: 4 });
  assert.deepEqual(computeAnchorOffset(6, 8, 10, 12, "top-left"), { x: 0, y: 0 });
  assert.deepEqual(computeAnchorOffset(6, 8, 10, 12, "center"), { x: 2, y: 2 });
});

test("anchorToPivot maps anchor names to normalized pivot points", () => {
  assert.deepEqual(anchorToPivot("bottom-center"), { x: 0.5, y: 1 });
  assert.deepEqual(anchorToPivot("top-right"), { x: 1, y: 0 });
  assert.deepEqual(anchorToPivot("center"), { x: 0.5, y: 0.5 });
});

test("planAlignment finds max cell size and per-frame offsets", () => {
  const plan = planAlignment([{ w: 10, h: 8 }, { w: 6, h: 12 }], "bottom-center");
  assert.equal(plan.cellW, 10);
  assert.equal(plan.cellH, 12);
  assert.deepEqual(plan.offsets[0], { x: 0, y: 4 });
  assert.deepEqual(plan.offsets[1], { x: 2, y: 0 });
});

test("planAlignment handles empty frames", () => {
  const plan = planAlignment([null, { w: 4, h: 4 }], "center");
  assert.deepEqual(plan.offsets[0], { x: 0, y: 0 });
  assert.equal(plan.cellW, 4);
});

test("sampleCornerColor averages the four corners", () => {
  const w = 2;
  const h = 2;
  const pixels = makePixels(w, h);
  setPixel(pixels, w, 0, 0, [255, 0, 0, 255]);
  setPixel(pixels, w, 1, 0, [0, 0, 0, 255]);
  setPixel(pixels, w, 0, 1, [0, 255, 0, 255]);
  setPixel(pixels, w, 1, 1, [0, 0, 255, 255]);
  assert.deepEqual(sampleCornerColor(pixels, w, h), { r: 64, g: 64, b: 64, a: 255 });
});

test("hex conversion round-trips", () => {
  assert.deepEqual(hexToRgb("#ff8000"), { r: 255, g: 128, b: 0 });
  assert.equal(rgbToHex({ r: 255, g: 128, b: 0 }), "#ff8000");
  assert.deepEqual(hexToRgb("nope"), { r: 0, g: 0, b: 0 });
});

test("removeBackground clears only pixels within tolerance", () => {
  const w = 2;
  const pixels = makePixels(w, 1);
  setPixel(pixels, w, 0, 0, [250, 5, 5, 255]);
  setPixel(pixels, w, 1, 0, [0, 200, 0, 255]);
  const out = removeBackground(pixels, w, 1, { r: 255, g: 0, b: 0 }, 20);
  assert.equal(getPixel(out, w, 0, 0)[3], 0);
  assert.equal(getPixel(out, w, 1, 0)[3], 255);
  assert.equal(getPixel(pixels, w, 0, 0)[3], 255, "input is not mutated");
});

test("removeBackground with tolerance zero only removes an exact match", () => {
  const w = 2;
  const pixels = makePixels(w, 1);
  setPixel(pixels, w, 0, 0, [255, 0, 0, 255]);
  setPixel(pixels, w, 1, 0, [254, 0, 0, 255]);
  const out = removeBackground(pixels, w, 1, { r: 255, g: 0, b: 0 }, 0);
  assert.equal(getPixel(out, w, 0, 0)[3], 0);
  assert.equal(getPixel(out, w, 1, 0)[3], 255);
});

test("buildPalette sorts by frequency and respects maxColors", () => {
  const w = 4;
  const pixels = makePixels(w, 1);
  setPixel(pixels, w, 0, 0, [255, 0, 0, 255]);
  setPixel(pixels, w, 1, 0, [255, 0, 0, 255]);
  setPixel(pixels, w, 2, 0, [0, 0, 255, 255]);
  setPixel(pixels, w, 3, 0, [0, 0, 0, 0]);
  const palette = buildPalette(pixels, 2);
  assert.equal(palette.length, 2);
  assert.deepEqual({ r: palette[0].r, g: palette[0].g, b: palette[0].b }, { r: 255, g: 0, b: 0 });
  assert.equal(palette[0].count, 2);
  assert.deepEqual({ r: palette[1].r, g: palette[1].g, b: palette[1].b }, { r: 0, g: 0, b: 255 });
});

test("mapToPalette snaps close colors and leaves far colors alone", () => {
  const w = 2;
  const pixels = makePixels(w, 1);
  setPixel(pixels, w, 0, 0, [250, 8, 8, 255]);
  setPixel(pixels, w, 1, 0, [0, 255, 0, 255]);
  const palette = [{ r: 255, g: 0, b: 0 }];
  const out = mapToPalette(pixels, palette, 40);
  assert.deepEqual(getPixel(out, w, 0, 0), [255, 0, 0, 255]);
  assert.deepEqual(getPixel(out, w, 1, 0), [0, 255, 0, 255]);
});

test("mapToPalette returns a copy when the palette is empty", () => {
  const w = 1;
  const pixels = makePixels(w, 1);
  setPixel(pixels, w, 0, 0, [1, 2, 3, 255]);
  const out = mapToPalette(pixels, [], 50);
  assert.notEqual(out, pixels);
  assert.deepEqual(getPixel(out, w, 0, 0), [1, 2, 3, 255]);
});

test("composeFrame copies the trimmed area into an aligned cell", () => {
  const sw = 4;
  const pixels = makePixels(sw, 2);
  setPixel(pixels, sw, 1, 0, [10, 20, 30, 255]);
  setPixel(pixels, sw, 2, 0, [40, 50, 60, 255]);
  const out = composeFrame(
    pixels, sw,
    { x: 1, y: 0, w: 2, h: 2 },
    { x: 0, y: 0, w: 2, h: 1 },
    { x: 0, y: 1 },
    2, 3
  );
  assert.deepEqual(getPixel(out, 2, 0, 1), [10, 20, 30, 255]);
  assert.deepEqual(getPixel(out, 2, 1, 1), [40, 50, 60, 255]);
  assert.deepEqual(getPixel(out, 2, 0, 0), [0, 0, 0, 0]);
});

test("buildFrameMetadata produces a stable frame list", () => {
  const meta = buildFrameMetadata({
    imageName: "hero.png",
    sheetWidth: 32, sheetHeight: 16, rows: 1, cols: 2,
    cellWidth: 16, cellHeight: 16, fps: 12, anchor: "bottom-center",
    generatedAt: "2026-01-01T00:00:00.000Z",
    frames: [
      { x: 0, y: 0, w: 16, h: 16, source: { x: 2, y: 1, w: 12, h: 14 }, pivot: { x: 0.5, y: 1 } },
    ],
  });
  assert.equal(meta.meta.image, "hero.png");
  assert.equal(meta.meta.sheet.cellWidth, 16);
  assert.equal(meta.frames.length, 1);
  assert.equal(meta.frames[0].name, "frame_00");
  assert.deepEqual(meta.frames[0].source, { x: 2, y: 1, w: 12, h: 14 });
});

test("validateSlice reports clear errors and accepts normal settings", () => {
  assert.deepEqual(validateSlice(64, 64, 4, 4), []);
  assert.ok(validateSlice(64, 64, 0, 4).length > 0);
  assert.ok(validateSlice(64, 64, 4, 999).length > 0);
  assert.ok(validateSlice(10, 10, 8, 8).length > 0);
});

test("parsePositiveInt and parseNumber clamp and fall back", () => {
  assert.equal(parsePositiveInt("8", 4), 8);
  assert.equal(parsePositiveInt("abc", 4), 4);
  assert.equal(parsePositiveInt("99", 4, 1, 32), 32);
  assert.equal(parseNumber("0.4", 12, 1, 60), 1);
  assert.equal(parseNumber("", 12, 1, 60), 12);
});
