import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULTS,
  RIM_HEIGHT,
  applyTone,
  buildBinaryStl,
  buildPlaqueMesh,
  clamp,
  computeGrid,
  coverCrop,
  formatSettingsSummary,
  grayFromRgba,
  normalizeSettings,
  validatePresetName,
  validateSettings,
} from "./logic.js";

function close(actual, expected, epsilon = 1e-5) {
  assert.ok(
    Math.abs(actual - expected) <= epsilon,
    `expected ${actual} to be within ${epsilon} of ${expected}`,
  );
}

function makeMesh(extra = {}) {
  const gw = extra.gw ?? 2;
  const gh = extra.gh ?? 2;
  const values = new Float32Array((gw + 1) * (gh + 1));
  if (extra.values) values.set(extra.values);
  return buildPlaqueMesh({
    width: 120,
    height: 90,
    baseThickness: 2,
    reliefDepth: 3,
    borderPct: 9,
    borderStyle: "bevel",
    gw,
    gh,
    values,
    ...extra,
  });
}

function edgeCounts(mesh) {
  const counts = new Map();
  const { indices } = mesh;
  for (let t = 0; t < mesh.triangleCount; t += 1) {
    const tri = [indices[t * 3], indices[t * 3 + 1], indices[t * 3 + 2]];
    for (let k = 0; k < 3; k += 1) {
      const a = tri[k];
      const b = tri[(k + 1) % 3];
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  }
  return counts;
}

test("clamp keeps values inside a range", () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-3, 0, 10), 0);
  assert.equal(clamp(42, 0, 10), 10);
});

test("computeGrid keeps the plaque aspect ratio", () => {
  const wide = computeGrid(120, 90, 50);
  assert.equal(wide.gw, 50);
  assert.ok(wide.gh >= 37 && wide.gh <= 38);
  const tall = computeGrid(60, 120, 40);
  assert.equal(tall.gh, 40);
  assert.equal(tall.gw, 20);
  assert.deepEqual(computeGrid(100, 100, 30), { gw: 30, gh: 30 });
});

test("grayFromRgba uses perceptual luma and ignores alpha", () => {
  const gray = grayFromRgba(
    new Uint8ClampedArray([255, 0, 0, 10, 0, 255, 0, 10, 0, 0, 255, 10]),
  );
  close(gray[0], 0.2126);
  close(gray[1], 0.7152);
  close(gray[2], 0.0722);
});

test("applyTone neutral settings are a no-op", () => {
  const input = new Float32Array([0, 0.25, 0.5, 0.75, 1]);
  const out = applyTone(input, { brightness: 0, contrast: 100, invert: false });
  for (let i = 0; i < input.length; i += 1) close(out[i], input[i]);
});

test("applyTone brightens, inverts and clamps", () => {
  const input = new Float32Array([0, 0.25, 0.5, 0.75, 1]);
  const bright = applyTone(input, { brightness: 100, contrast: 100 });
  close(bright[0], 0.5);
  close(bright[1], 0.75);
  close(bright[2], 1);
  const inverted = applyTone(input, { brightness: 0, contrast: 100, invert: true });
  close(inverted[0], 1);
  close(inverted[4], 0);
  const punched = applyTone(input, { brightness: 0, contrast: 200 });
  close(punched[0], 0);
  close(punched[1], 0);
  close(punched[2], 0.5);
  close(punched[3], 1);
  close(punched[4], 1);
});

test("applyTone does not mutate the input", () => {
  const input = new Float32Array([0.2, 0.8]);
  const copy = Float32Array.from(input);
  applyTone(input, { brightness: 50, contrast: 150, invert: true });
  assert.deepEqual(Array.from(input), Array.from(copy));
});

test("coverCrop centres a cover crop for wide and tall photos", () => {
  assert.deepEqual(coverCrop(400, 200, 1), { sx: 100, sy: 0, sw: 200, sh: 200 });
  const tall = coverCrop(200, 400, 1);
  close(tall.sx, 0);
  close(tall.sy, 100);
  close(tall.sw, 200);
  close(tall.sh, 200);
  assert.deepEqual(coverCrop(0, 10, 1), { sx: 0, sy: 0, sw: 0, sh: 0 });
});

test("validateSettings accepts defaults and rejects bad values", () => {
  assert.equal(validateSettings({ ...DEFAULTS }).ok, true);
  const tooSmall = validateSettings({ ...DEFAULTS, width: 19 });
  assert.equal(tooSmall.ok, false);
  assert.match(tooSmall.errors.width, /20/);
  assert.equal(validateSettings({ ...DEFAULTS, width: "abc" }).ok, false);
  assert.equal(validateSettings({ ...DEFAULTS, borderStyle: "round" }).ok, false);
  assert.equal(validateSettings({ ...DEFAULTS, exportQuality: 999 }).ok, false);
});

test("normalizeSettings clamps and coerces without throwing", () => {
  const out = normalizeSettings({
    width: 999,
    height: 0,
    brightness: 200,
    contrast: 20,
    invert: "yes",
    borderStyle: "round",
    exportQuality: 123,
  });
  assert.equal(out.width, 300);
  assert.equal(out.height, 20);
  assert.equal(out.brightness, 100);
  assert.equal(out.contrast, 50);
  assert.equal(out.invert, true);
  assert.equal(out.borderStyle, "bevel");
  assert.equal(out.exportQuality, DEFAULTS.exportQuality);
});

test("validatePresetName trims and rejects empty or long names", () => {
  assert.equal(validatePresetName("").ok, false);
  assert.equal(validatePresetName("   ").ok, false);
  assert.equal(validatePresetName("a".repeat(25)).ok, false);
  assert.equal(validatePresetName("bad\u0007name").ok, false);
  const ok = validatePresetName("  기념 액자  ");
  assert.equal(ok.ok, true);
  assert.equal(ok.name, "기념 액자");
});

test("formatSettingsSummary mentions size, depth and border", () => {
  const text = formatSettingsSummary({
    ...DEFAULTS,
    width: 120,
    height: 90,
    reliefDepth: 3,
    borderStyle: "flat",
  });
  assert.match(text, /120×90mm/);
  assert.match(text, /깊이 3mm/);
  assert.match(text, /평평한 테두리/);
});

test("buildPlaqueMesh has the expected vertex and triangle counts", () => {
  const mesh = makeMesh({ gw: 2, gh: 2 });
  assert.equal(mesh.vertexCount, 18);
  assert.equal(mesh.triangleCount, 32);
  assert.equal(mesh.positions.length, 18 * 3);
  assert.equal(mesh.indices.length, 32 * 3);
  assert.equal(mesh.maxHeight, 2 + 3 + RIM_HEIGHT);
});

test("every mesh edge is shared by exactly two triangles", () => {
  for (const borderStyle of ["flat", "bevel"]) {
    const mesh = makeMesh({ gw: 3, gh: 2, borderStyle });
    const counts = edgeCounts(mesh);
    for (const [edge, count] of counts) {
      assert.equal(count, 2, `edge ${edge} appears ${count} times (${borderStyle})`);
    }
  }
});

test("outward triangle winding gives the mesh positive volume", () => {
  const values = Float32Array.from({ length: 20 }, (_, i) => ((i * 37) % 11) / 10);
  const mesh = makeMesh({ gw: 4, gh: 3, values });
  let volume = 0;
  for (let t = 0; t < mesh.triangleCount; t += 1) {
    const [a, b, c] = [0, 1, 2].map((k) => mesh.indices[t * 3 + k] * 3);
    const [ax, ay, az] = mesh.positions.slice(a, a + 3);
    const [bx, by, bz] = mesh.positions.slice(b, b + 3);
    const [cx, cy, cz] = mesh.positions.slice(c, c + 3);
    volume += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
  }
  assert.ok(volume > 0, `expected positive volume, got ${volume}`);
});

test("mesh bounds match the requested plaque and sit on z=0", () => {
  const mesh = makeMesh({ gw: 3, gh: 2 });
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < mesh.vertexCount; i += 1) {
    const x = mesh.positions[i * 3];
    const y = mesh.positions[i * 3 + 1];
    const z = mesh.positions[i * 3 + 2];
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  close(minX, 0);
  close(maxX, 120);
  close(minY, 0);
  close(maxY, 90);
  close(minZ, 0);
  close(maxZ, mesh.maxHeight);
});

test("flat border is higher than a bevel near the image edge", () => {
  const flat = makeMesh({
    width: 100,
    height: 100,
    gw: 4,
    gh: 4,
    borderPct: 30,
    borderStyle: "flat",
  });
  const bevel = makeMesh({
    width: 100,
    height: 100,
    gw: 4,
    gh: 4,
    borderPct: 30,
    borderStyle: "bevel",
  });
  const nx = 5;
  const index = 2 * nx + 1;
  const flatZ = flat.positions[index * 3 + 2];
  const bevelZ = bevel.positions[index * 3 + 2];
  assert.ok(flatZ > bevelZ, `${flatZ} should be higher than ${bevelZ}`);
  close(flatZ, 2 + 3 + RIM_HEIGHT);
  close(bevelZ, 2 + (1 - 25 / 30) * (3 + RIM_HEIGHT));
});

test("heightmap values drive the relief depth", () => {
  const values = new Float32Array(9);
  values.fill(1);
  const mesh = makeMesh({ gw: 2, gh: 2, borderPct: 3, values });
  let highestImage = 0;
  const nx = 3;
  for (let j = 1; j <= 1; j += 1) {
    for (let i = 1; i <= 1; i += 1) {
      highestImage = Math.max(highestImage, mesh.positions[(j * nx + i) * 3 + 2]);
    }
  }
  close(highestImage, 5);
});

test("buildBinaryStl writes a valid binary header and triangle list", () => {
  const mesh = makeMesh({ gw: 2, gh: 2 });
  const bytes = buildBinaryStl(mesh);
  assert.equal(bytes.byteLength, 84 + 50 * mesh.triangleCount);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.equal(view.getUint32(80, true), mesh.triangleCount);
  let offset = 84;
  for (let t = 0; t < mesh.triangleCount; t += 1) {
    const nx = view.getFloat32(offset, true);
    const ny = view.getFloat32(offset + 4, true);
    const nz = view.getFloat32(offset + 8, true);
    close(Math.hypot(nx, ny, nz), 1, 1e-4);
    for (let v = 0; v < 3; v += 1) {
      for (let k = 0; k < 3; k += 1) {
        assert.ok(Number.isFinite(view.getFloat32(offset + 12 + v * 12 + k * 4, true)));
      }
    }
    assert.equal(view.getUint16(offset + 48, true), 0);
    offset += 50;
  }
  assert.equal(offset, bytes.byteLength);
});
