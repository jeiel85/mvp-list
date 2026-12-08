import test from "node:test";
import assert from "node:assert/strict";
import {
  GRID, generateHeights, computeStats, editHeight, terrainColor, validateSeed,
  serializeWorld, parseWorld, hashString, pickNearestVertex, projectVertex,
} from "./logic.js";

const base = { size: 0.72, roughness: 0.5 };

test("generateHeights is deterministic for the same seed and options", () => {
  const a = generateHeights("고요한 여우", base);
  const b = generateHeights("고요한 여우", base);
  assert.deepEqual(a, b);
  assert.equal(a.length, GRID * GRID);
});

test("different seeds produce different terrain", () => {
  const a = generateHeights("고요한 여우", base);
  const b = generateHeights("푸른 고래", base);
  assert.notDeepEqual(a, b);
});

test("generated heights are finite and within 0..1", () => {
  for (const seed of ["a", "푸른 고래", "12345", "  "]) {
    const heights = generateHeights(seed, base);
    assert.equal(heights.length, GRID * GRID);
    for (const h of heights) {
      assert.ok(Number.isFinite(h));
      assert.ok(h >= 0 && h <= 1);
    }
  }
});

test("a larger island has at least as much land above water", () => {
  const small = generateHeights("land test", { size: 0.5, roughness: 0.45 });
  const large = generateHeights("land test", { size: 1.05, roughness: 0.45 });
  const smallLand = computeStats(small, 0.45).land;
  const largeLand = computeStats(large, 0.45).land;
  assert.ok(largeLand > smallLand);
});

test("roughness changes the silhouette", () => {
  const calm = generateHeights("rough test", { size: 0.8, roughness: 0.05 });
  const wild = generateHeights("rough test", { size: 0.8, roughness: 0.95 });
  assert.notDeepEqual(calm, wild);
});

test("computeStats reports peak, land and percentage", () => {
  const stats = computeStats([0.1, 0.4, 0.6, 0.8], 0.5);
  assert.equal(stats.peak, 0.8);
  assert.equal(stats.land, 2);
  assert.equal(stats.total, 4);
  assert.equal(stats.landPct, 50);
});

test("editHeight raises around the target without mutating the input", () => {
  const original = new Array(GRID * GRID).fill(0.4);
  const copy = original.slice();
  const center = Math.floor(GRID * GRID / 2);
  const edited = editHeight(original, GRID, center, 0.2, 1.6);
  assert.deepEqual(original, copy);
  assert.ok(edited[center] > 0.4);
  assert.ok(edited[center + 1] > 0.4);
  assert.equal(edited[center + GRID * 2], 0.4);
});

test("editHeight clamps at 0 and 1", () => {
  const empty = new Array(GRID * GRID).fill(0);
  const full = new Array(GRID * GRID).fill(1);
  const center = Math.floor(GRID * GRID / 2);
  assert.equal(editHeight(empty, GRID, center, -0.4)[center], 0);
  assert.equal(editHeight(full, GRID, center, 0.4)[center], 1);
});

test("editHeight ignores an out-of-range index", () => {
  const heights = new Array(GRID * GRID).fill(0.5);
  assert.deepEqual(editHeight(heights, GRID, -1, 0.2), heights);
  assert.deepEqual(editHeight(heights, GRID, heights.length, 0.2), heights);
});

test("terrainColor returns valid hex colors and reacts to theme and water", () => {
  const junglePeak = terrainColor("jungle", 0.85, 0.35);
  const arcticPeak = terrainColor("arctic", 0.85, 0.35);
  const jungleSea = terrainColor("jungle", 0.1, 0.35);
  for (const color of [junglePeak, arcticPeak, jungleSea]) {
    assert.match(color, /^#[0-9a-f]{6}$/);
  }
  assert.notEqual(junglePeak, arcticPeak);
  assert.notEqual(junglePeak, jungleSea);
});

test("validateSeed accepts safe seeds and rejects bad input", () => {
  assert.deepEqual(validateSeed("고요한 여우"), { ok: true, seed: "고요한 여우" });
  assert.equal(validateSeed("abc_12-3").ok, true);
  assert.equal(validateSeed("   ").ok, false);
  assert.equal(validateSeed("").ok, false);
  assert.equal(validateSeed("a".repeat(25)).ok, false);
  assert.equal(validateSeed("hello!").ok, false);
});

test("hashString is stable and sensitive to input", () => {
  assert.equal(hashString("섬"), hashString("섬"));
  assert.notEqual(hashString("섬"), hashString("섬2"));
  assert.equal(Number.isInteger(hashString("x")), true);
});

test("world serialization round-trips through parseWorld", () => {
  const heights = generateHeights("round trip", { size: 0.8, roughness: 0.3 });
  const world = {
    seed: "round trip", size: 0.8, water: 0.31, roughness: 0.3,
    theme: "dusk", angle: -0.5, zoom: 1.2, heights,
  };
  const parsed = parseWorld(serializeWorld(world, 123456789));
  assert.ok(parsed);
  assert.equal(parsed.seed, world.seed);
  assert.equal(parsed.theme, "dusk");
  assert.equal(parsed.savedAt, 123456789);
  assert.equal(parsed.heights.length, heights.length);
  parsed.heights.forEach((h, i) => {
    assert.ok(Math.abs(h - heights[i]) < 0.00006);
  });
});

test("parseWorld rejects malformed or unsafe worlds", () => {
  assert.equal(parseWorld("not json"), null);
  assert.equal(parseWorld(JSON.stringify({ version: 99 })), null);
  const heights = new Array(GRID * GRID).fill(0.4);
  const good = {
    version: 1, seed: "ok", size: 0.7, water: 0.4, roughness: 0.5,
    theme: "jungle", angle: 0, zoom: 1, heights,
  };
  assert.ok(parseWorld(good));
  assert.equal(parseWorld({ ...good, seed: "" }), null);
  assert.equal(parseWorld({ ...good, theme: "neon" }), null);
  assert.equal(parseWorld({ ...good, heights: [1, 2, 3] }), null);
  assert.equal(parseWorld({ ...good, heights: [0.5, "x", ...heights.slice(2)] }), null);
  assert.equal(parseWorld({ ...good, size: 99 }), null);
});

test("pickNearestVertex picks within the radius and otherwise returns -1", () => {
  const points = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 50, y: 50 }];
  assert.equal(pickNearestVertex(points, 8, 1, 5), 1);
  assert.equal(pickNearestVertex(points, 40, 40, 5), -1);
  assert.equal(pickNearestVertex(points, 0, 0, 1), 0);
});

test("projectVertex maps world coordinates with iso tilt and depth", () => {
  const view = { cx: 100, cy: 100, angle: 0, scale: 2, tilt: 0.5, heightScale: 4 };
  const p = projectVertex(1, 2, 3, view);
  assert.ok(Math.abs(p.x - 102) < 1e-9);
  assert.ok(Math.abs(p.y - 87) < 1e-9);
  assert.ok(Math.abs(p.depth - 4.6) < 1e-9);
  const turned = projectVertex(1, 2, 3, { ...view, angle: Math.PI / 2 });
  assert.ok(Math.abs(turned.x - 94) < 1e-9);
  assert.ok(Math.abs(turned.y - 85) < 1e-9);
});
