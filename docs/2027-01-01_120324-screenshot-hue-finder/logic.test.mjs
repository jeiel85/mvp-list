import test from "node:test";
import assert from "node:assert/strict";
import {
  hexToRgb, rgbToHex, parseColorToken, parseQuery, classifyOrientation,
  analyzePixels, matchesQuery, searchLibrary, paletteSimilarity,
  nearestLookalikes, contactSheetLayout, formatBytes, imageSimilarity,
  brightnessLevel, moodLevel, parseColorName,
} from "./logic.js";

function solidImage(rgb, width, height, extra = {}) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    rgba[i * 4] = rgb[0];
    rgba[i * 4 + 1] = rgb[1];
    rgba[i * 4 + 2] = rgb[2];
    rgba[i * 4 + 3] = 255;
  }
  const analysis = analyzePixels(rgba, width, height);
  return { id: extra.id || "img", name: extra.name || "test", width, height, addedAt: extra.addedAt || 0, ...analysis };
}

function splitImage(leftRgb, rightRgb, width = 40, height = 40) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const rgb = x < width / 2 ? leftRgb : rightRgb;
      const o = (y * width + x) * 4;
      rgba[o] = rgb[0]; rgba[o + 1] = rgb[1]; rgba[o + 2] = rgb[2]; rgba[o + 3] = 255;
    }
  }
  return analyzePixels(rgba, width, height);
}

test("hex parsing accepts 3 and 6 digits and rejects junk", () => {
  assert.deepEqual(hexToRgb("#fff"), { r: 255, g: 255, b: 255 });
  assert.deepEqual(hexToRgb("1e88e5"), { r: 30, g: 136, b: 229 });
  assert.equal(hexToRgb("#12"), null);
  assert.equal(hexToRgb("zzzzzz"), null);
  assert.equal(rgbToHex(300, -4, 16), "#ff0010");
});

test("color names work in Korean and English", () => {
  assert.equal(parseColorName("파랑").hex, "#1e88e5");
  assert.equal(parseColorToken("blue").hex, "#1e88e5");
  assert.equal(parseColorToken("#ff8a00").hex, "#ff8a00");
  assert.equal(parseColorToken("notacolor"), null);
});

test("query parser splits include and exclude tokens", () => {
  const parsed = parseQuery("파랑 wide -dark #ff0000 -tall");
  assert.equal(parsed.colors.length, 2);
  assert.equal(parsed.excludeColors.length, 0);
  assert.deepEqual(parsed.wantOrientation, ["wide"]);
  assert.deepEqual(parsed.excludeOrientation, ["tall"]);
  assert.deepEqual(parsed.excludeBrightness, ["dark"]);
  assert.deepEqual(parsed.unknown, []);
  assert.deepEqual(parseQuery("blue -#ff0000").excludeColors.map((c) => c.hex), ["#ff0000"]);
});

test("query parser reports unknown words and deduplicates", () => {
  const parsed = parseQuery("hello blah hello wide");
  assert.deepEqual(parsed.unknown, ["hello", "blah"]);
  assert.deepEqual(parsed.wantOrientation, ["wide"]);
});

test("orientation classification uses aspect ratio thresholds", () => {
  assert.equal(classifyOrientation(1920, 1080), "wide");
  assert.equal(classifyOrientation(1080, 1920), "tall");
  assert.equal(classifyOrientation(1000, 1000), "square");
  assert.equal(classifyOrientation(1100, 1000), "square");
});

test("analyzePixels finds brightness, colorfulness and palette", () => {
  const black = analyzePixels(new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255]), 2, 1);
  assert.equal(black.stats.brightness, 0);
  assert.equal(black.stats.colorfulness, 0);
  assert.equal(black.palette[0].hex, "#000000");
  assert.equal(brightnessLevel(black.stats.brightness), "dark");

  const red = analyzePixels(new Uint8ClampedArray([255, 0, 0, 255]), 1, 1);
  assert.equal(red.palette[0].hex, "#ff0000");
  assert.ok(red.stats.colorfulness > 90);
  assert.equal(moodLevel(red.stats.colorfulness), "vivid");
  assert.equal(brightnessLevel(250), "light");
  assert.equal(brightnessLevel(50), "mid");
});

test("analyzePixels builds a normalized histogram and merges two-color images", () => {
  const split = splitImage([255, 0, 0], [0, 0, 255], 20, 10);
  assert.equal(split.palette.length, 2);
  assert.ok(Math.abs(split.palette[0].weight - 0.5) < 0.001);
  const sum = split.histogram.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9);
});

test("analyzePixels ignores fully transparent pixels", () => {
  const data = new Uint8ClampedArray([0, 0, 0, 0, 255, 255, 255, 255]);
  const res = analyzePixels(data, 2, 1);
  assert.equal(res.palette[0].hex, "#ffffff");
  assert.equal(res.stats.brightness, 100);
});

test("matchesQuery applies colors, orientation, brightness and exclusions", () => {
  const blueWide = solidImage([30, 136, 229], 160, 90, { id: "blue-wide" });
  const redTall = solidImage([229, 57, 53], 90, 160, { id: "red-tall" });
  assert.equal(matchesQuery(blueWide, parseQuery("#1e88e5 wide")), true);
  assert.equal(matchesQuery(blueWide, parseQuery("red")), false);
  assert.equal(matchesQuery(blueWide, parseQuery("blue -dark")), true);
  assert.equal(matchesQuery(blueWide, parseQuery("-blue")), false);
  assert.equal(matchesQuery(redTall, parseQuery("red tall -blue")), true);
  assert.equal(matchesQuery(redTall, parseQuery("red wide")), false);
  assert.equal(matchesQuery(blueWide, parseQuery("mid wide")), true);
  const paleBlue = solidImage([190, 225, 255], 160, 90, { id: "pale" });
  assert.equal(matchesQuery(paleBlue, parseQuery("light wide")), true);
  assert.equal(matchesQuery(blueWide, parseQuery("light")), false);
});

test("searchLibrary ranks closer color matches first", () => {
  const pureRed = solidImage([255, 0, 0], 40, 40, { id: "pure-red", addedAt: 1 });
  const orange = solidImage([255, 140, 0], 40, 40, { id: "orange", addedAt: 2 });
  const blue = solidImage([0, 0, 255], 40, 40, { id: "blue", addedAt: 3 });
  const { results, parsed } = searchLibrary([orange, blue, pureRed], "#ff0000");
  assert.deepEqual(parsed.unknown, []);
  assert.equal(results.length, 1);
  assert.equal(results[0].image.id, "pure-red");

  const { results: ranked } = searchLibrary([orange, pureRed, blue], "red");
  assert.ok(ranked.length >= 1);
  assert.equal(ranked[0].image.id, "pure-red");
  assert.ok(ranked[0].score > 75);
});

test("searchLibrary without query sorts newest first", () => {
  const a = solidImage([10, 10, 10], 10, 10, { id: "a", addedAt: 10 });
  const b = solidImage([20, 20, 20], 10, 10, { id: "b", addedAt: 20 });
  const { results } = searchLibrary([a, b], "");
  assert.deepEqual(results.map((r) => r.image.id), ["b", "a"]);
});

test("paletteSimilarity ranks identical palette above unrelated one", () => {
  const red = solidImage([255, 0, 0], 30, 30, { id: "red" });
  const blue = solidImage([0, 0, 255], 30, 30, { id: "blue" });
  const q = [{ r: 255, g: 0, b: 0 }];
  assert.equal(paletteSimilarity(red, q), 100);
  assert.ok(paletteSimilarity(blue, q) < 10);
  const { results, paletteActive } = searchLibrary([blue, red], "", q);
  assert.equal(paletteActive, true);
  assert.equal(results[0].image.id, "red");
});

test("paletteSimilarity matches a mixed-palette sketch", () => {
  const split = splitImage([255, 0, 0], [0, 0, 255], 20, 20);
  const img = { id: "split", palette: split.palette, histogram: split.histogram, stats: split.stats };
  const darkGreen = solidImage([0, 80, 0], 20, 20, { id: "green" });
  const sketch = [{ r: 255, g: 0, b: 0 }, { r: 0, g: 0, b: 255 }];
  assert.ok(paletteSimilarity(img, sketch) > paletteSimilarity(darkGreen, sketch));
});

test("nearestLookalikes excludes self and finds similar image", () => {
  const target = solidImage([30, 136, 229], 160, 90, { id: "target", addedAt: 1 });
  const similar = solidImage([34, 140, 232], 160, 90, { id: "similar", addedAt: 2 });
  const other = solidImage([250, 230, 50], 90, 160, { id: "other", addedAt: 3 });
  const list = nearestLookalikes(target, [target, other, similar], 2);
  assert.equal(list.length, 2);
  assert.equal(list[0].image.id, "similar");
  assert.ok(list[0].score > list[1].score);
  assert.ok(imageSimilarity(similar, similar) > 95);
});

test("contactSheetLayout stays within width and grows with rows", () => {
  const one = contactSheetLayout(1);
  assert.equal(one.cols, 1);
  assert.ok(one.cells[0].x >= one.pad);
  assert.ok(one.cells[0].x + one.cells[0].w <= one.width);
  const five = contactSheetLayout(5);
  assert.equal(five.cols, 3);
  assert.equal(five.rows, 2);
  assert.equal(five.cells.length, 5);
  assert.ok(five.height > one.height);
  for (const cell of five.cells) {
    assert.ok(cell.x >= 0 && cell.x + cell.w <= five.width);
    assert.ok(cell.y + cell.h <= five.height);
  }
});

test("formatBytes renders readable sizes", () => {
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(2048), "2.0 KB");
  assert.equal(formatBytes(5 * 1024 * 1024), "5.0 MB");
  assert.equal(formatBytes(0), "0 KB");
});
