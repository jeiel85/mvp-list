import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PARAMS,
  PALETTES,
  PRESETS,
  advance,
  clamp,
  createField,
  displayParams,
  duotoneRGB,
  getPalette,
  hashSeed,
  hexToRgb,
  makeRecipe,
  mulberry32,
  normalizeParams,
  parseRecipeStore,
  randomParams,
  serializeRecipeStore,
  smoothstep,
  stepSimulation,
  validateRecipeName,
} from "./logic.js";

test("normalizeParams keeps a valid parameter set", () => {
  const p = normalizeParams(DEFAULT_PARAMS);
  assert.equal(p.feed, DEFAULT_PARAMS.feed);
  assert.equal(p.kill, DEFAULT_PARAMS.kill);
  assert.equal(p.scale, 128);
  assert.equal(p.palette, "bone");
  assert.equal(p.seed, 1337);
});

test("normalizeParams clamps ranges and snaps scale to the 16px grid", () => {
  const p = normalizeParams({ feed: 99, kill: -5, scale: 333, palette: "nope", seed: "42" });
  assert.equal(p.feed, 0.12);
  assert.equal(p.kill, 0.03);
  assert.equal(p.scale, 192);
  assert.equal(p.palette, "bone");
  assert.equal(p.seed, 42);
  const low = normalizeParams({ scale: 1 });
  assert.equal(low.scale, 64);
});

test("clamp and smoothstep stay in range", () => {
  assert.equal(clamp(-3, 0, 1), 0);
  assert.equal(clamp(9, 0, 1), 1);
  assert.equal(clamp("x", 2, 5), 2);
  assert.equal(smoothstep(-1), 0);
  assert.equal(smoothstep(2), 1);
  assert.ok(Math.abs(smoothstep(0.5) - 0.5) < 1e-12);
});

test("hashSeed and mulberry32 are deterministic and bounded", () => {
  assert.equal(hashSeed("abc"), hashSeed("abc"));
  assert.notEqual(hashSeed("abc"), hashSeed("abd"));
  const a = mulberry32(7);
  const b = mulberry32(7);
  for (let i = 0; i < 25; i++) {
    const value = a();
    assert.equal(value, b());
    assert.ok(value >= 0 && value < 1);
  }
});

test("createField builds matching buffers with seeded reactions", () => {
  const field = createField(64, 99);
  assert.equal(field.size, 64);
  assert.equal(field.a.length, 64 * 64);
  assert.equal(field.b.length, 64 * 64);
  const seeded = field.b.reduce((sum, v) => sum + (v > 0.5 ? 1 : 0), 0);
  assert.ok(seeded > 10, "expected seeded B cells");
  const twin = createField(64, 99);
  assert.deepEqual(Array.from(field.b), Array.from(twin.b));
});

test("one simulation step is finite, bounded and changes the field", () => {
  const field = createField(64, 3);
  const before = Array.from(field.b);
  stepSimulation(field, normalizeParams(DEFAULT_PARAMS));
  const after = Array.from(field.b);
  assert.notDeepEqual(before, after);
  for (let i = 0; i < after.length; i++) {
    assert.ok(Number.isFinite(after[i]));
    assert.ok(after[i] >= 0 && after[i] <= 1);
  }
});

test("simulation wraps around edges seamlessly", () => {
  const n = 40;
  const make = (shift) => {
    const f = {
      size: n,
      a: new Float32Array(n * n).fill(0.9),
      b: new Float32Array(n * n).fill(0.1),
      a2: new Float32Array(n * n),
      b2: new Float32Array(n * n),
    };
    for (let x = 0; x < n; x++) {
      const sx = (x + shift) % n;
      for (let y = 0; y < n; y++) f.b[y * n + sx] = 0.8;
    }
    return f;
  };
  const params = normalizeParams({ feed: 0.04, kill: 0.06 });
  const base = make(0);
  const shifted = make(5);
  stepSimulation(base, params);
  stepSimulation(shifted, params);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const expected = base.b[y * n + x];
      const actual = shifted.b[y * n + ((x + 5) % n)];
      assert.ok(Math.abs(expected - actual) < 1e-7, `wrap mismatch at ${x},${y}`);
    }
  }
});

test("advance runs a bounded number of steps", () => {
  const field = createField(64, 1);
  const params = normalizeParams(DEFAULT_PARAMS);
  advance(field, params, 3);
  const afterThree = Array.from(field.b);
  const twin = createField(64, 1);
  advance(twin, params, 3);
  assert.deepEqual(afterThree, Array.from(twin.b));
  advance(field, params, -5);
  assert.deepEqual(Array.from(field.b), afterThree);
  advance(field, params, 1000);
  assert.ok(Array.from(field.b).every((v) => Number.isFinite(v) && v >= 0 && v <= 1));
});

test("hexToRgb accepts short and long hex, rejects junk", () => {
  assert.deepEqual(hexToRgb("#000"), [0, 0, 0]);
  assert.deepEqual(hexToRgb("ff8800"), [255, 136, 0]);
  assert.deepEqual(hexToRgb("#f80"), [255, 136, 0]);
  assert.deepEqual(hexToRgb("wat"), [0, 0, 0]);
});

test("palettes fall back and duotone maps both ends", () => {
  assert.equal(getPalette("missing").id, PALETTES[0].id);
  const palette = getPalette("night");
  assert.deepEqual(duotoneRGB(0, palette), hexToRgb(palette.light));
  assert.deepEqual(duotoneRGB(1, palette), hexToRgb(palette.dark));
  const mid = duotoneRGB(0.2, palette);
  assert.equal(mid.length, 3);
  assert.ok(mid.every((c) => Number.isInteger(c) && c >= 0 && c <= 255));
});

test("all presets are usable parameter pairs", () => {
  assert.ok(PRESETS.length >= 6);
  for (const preset of PRESETS) {
    const p = normalizeParams({ ...DEFAULT_PARAMS, feed: preset.feed, kill: preset.kill });
    assert.equal(p.feed, preset.feed);
    assert.equal(p.kill, preset.kill);
  }
});

test("recipe name validation reports clear messages", () => {
  assert.equal(validateRecipeName("  ").ok, false);
  assert.match(validateRecipeName("").message, /이름/);
  assert.equal(validateRecipeName("가".repeat(25)).ok, false);
  const ok = validateRecipeName("  산호 벽  ");
  assert.equal(ok.ok, true);
  assert.equal(ok.name, "산호 벽");
});

test("recipe store round-trips and rejects corrupt data", () => {
  assert.deepEqual(parseRecipeStore("not json"), []);
  assert.deepEqual(parseRecipeStore("{}"), []);
  const recipe = makeRecipe("a1", "테스트", { ...DEFAULT_PARAMS, scale: 999 }, 123);
  assert.equal(recipe.params.scale, 192);
  assert.equal(recipe.createdAt, 123);
  const raw = serializeRecipeStore([recipe, { name: "", params: {} }]);
  const parsed = parseRecipeStore(raw);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].name, "테스트");
  assert.equal(parsed[0].params.scale, 192);
});

test("randomParams always produces a valid preset-free parameter set", () => {
  const rand = mulberry32(1234);
  for (let i = 0; i < 50; i++) {
    const p = randomParams(rand);
    assert.ok(p.feed >= 0.005 && p.feed <= 0.12);
    assert.ok(p.kill >= 0.03 && p.kill <= 0.085);
    assert.ok(p.scale % 16 === 0 && p.scale >= 64 && p.scale <= 192);
    assert.ok(PALETTES.some((pal) => pal.id === p.palette));
    assert.ok(Number.isInteger(p.seed));
  }
});

test("displayParams formats values for the UI", () => {
  const shown = displayParams(normalizeParams(DEFAULT_PARAMS));
  assert.equal(shown.feed, "0.0545");
  assert.equal(shown.scale, "128px");
});
