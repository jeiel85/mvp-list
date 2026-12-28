import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultScene, sanitizeScene, createObject } from './logic.js';
import { renderScene, createRenderJob, QUALITY } from './render.js';

const W = 128;
const H = 160;
const base = defaultScene();

function makeScene(objects, lighting = {}, camera = {}) {
  return sanitizeScene({
    ...base,
    objects,
    lighting: { ...base.lighting, ...lighting },
    camera: { ...base.camera, ...camera },
  });
}

const lum = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
const spread = (d, i) => Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
const pixel = (img, x, y) => {
  const i = (y * img.width + x) * 4;
  return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]];
};
function countDiff(a, b, threshold = 12) {
  let n = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const d = Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]);
    if (d > threshold) n++;
  }
  return n;
}

const planeRaw = { type: 'plane', pos: { x: 0, y: 0, z: 0 }, size: { x: 18, y: 0.02, z: 18 }, color: '#ece7df', material: 'matte', name: '바닥' };
const shadowPlane = createObject('plane', 'g', planeRaw);
const shadowBox = createObject('box', 'b', { pos: { x: -0.3, y: 0.7, z: 0 }, size: { x: 1.5, y: 1.4, z: 1.0 }, rotY: 22 });

test('renderScene returns RGBA bytes of the requested size and is deterministic', () => {
  const a = renderScene(base, 96, 120, { aa: 1, shadowSamples: 2 });
  const b = renderScene(base, 96, 120, { aa: 1, shadowSamples: 2 });
  assert.equal(a.width, 96);
  assert.equal(a.height, 120);
  assert.ok(a.data instanceof Uint8ClampedArray);
  assert.equal(a.data.length, 96 * 120 * 4);
  assert.deepEqual(a.data, b.data);
  for (let i = 3; i < a.data.length; i += 4) assert.equal(a.data[i], 255);
});

test('an empty scene paints the chosen background color', () => {
  const light = renderScene(makeScene([], { bgColor: '#f2efe9' }), 64, 80, { aa: 1, shadowSamples: 1 });
  const dark = renderScene(makeScene([], { bgColor: '#101820' }), 64, 80, { aa: 1, shadowSamples: 1 });
  for (let y = 0; y < 80; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      const lp = pixel(light, x, y);
      const dp = pixel(dark, x, y);
      assert.ok(lp[0] > 200 && lp[1] > 200 && lp[2] > 200, 'light background stays light');
      assert.ok(lum(dp, 0) < 90, 'dark background stays dark');
      assert.ok(dp[2] > dp[0], 'dark background keeps its blue tint');
    }
  }
  assert.ok(lum(pixel(light, 2, 2), 0) > lum(pixel(dark, 2, 2), 0) + 150);
});

test('the default scene renders the orange box, blue cylinder and yellow sphere', () => {
  const img = renderScene(base, W, H, { aa: 1, shadowSamples: 2 });
  let red = 0, blue = 0, yellow = 0, saturated = 0;
  for (let i = 0; i < img.data.length; i += 4) {
    const r = img.data[i], g = img.data[i + 1], b = img.data[i + 2];
    if (Math.max(r, g, b) - Math.min(r, g, b) > 40) saturated++;
    if (r > g + 50 && r > b + 50) red++;
    if (b > r + 30) blue++;
    if (r > 150 && g > 110 && b < 110) yellow++;
  }
  assert.ok(red > 500, `red box pixels: ${red}`);
  assert.ok(blue > 300, `blue cylinder pixels: ${blue}`);
  assert.ok(yellow > 80, `yellow sphere pixels: ${yellow}`);
  assert.ok(saturated > 1000, `saturated pixels: ${saturated}`);
});

test('each primitive (box, cylinder, sphere, plane) is visible on its own', () => {
  const empty = renderScene(makeScene([]), W, H, { aa: 1, shadowSamples: 1 });
  const defaults = {
    box: {},
    cylinder: {},
    sphere: {},
    plane: { ...planeRaw },
  };
  const minPixels = { box: 300, cylinder: 300, sphere: 200, plane: 1000 };
  for (const type of ['box', 'cylinder', 'sphere', 'plane']) {
    const obj = createObject(type, type + '-1', defaults[type]);
    const img = renderScene(makeScene([obj]), W, H, { aa: 1, shadowSamples: 1 });
    const visible = countDiff(img, empty, 30);
    assert.ok(visible > minPixels[type], `${type} should cover visible pixels, got ${visible}`);
  }
});

test('moving, scaling, rotating and recoloring objects changes the picture', () => {
  const q = { aa: 1, shadowSamples: 1 };
  const a = renderScene(makeScene([createObject('box', 'b', { pos: { x: 0, y: 0.6, z: 0 }, rotY: 0 })]), W, H, q);
  const rotated = renderScene(makeScene([createObject('box', 'b', { pos: { x: 0, y: 0.6, z: 0 }, rotY: 35 })]), W, H, q);
  const moved = renderScene(makeScene([createObject('box', 'b', { pos: { x: 1.2, y: 0.6, z: 0 }, rotY: 0 })]), W, H, q);
  const scaled = renderScene(makeScene([createObject('box', 'b', { pos: { x: 0, y: 0.9, z: 0 }, size: { x: 0.7, y: 0.9, z: 0.7 } })]), W, H, q);
  const recolored = renderScene(makeScene([createObject('box', 'b', { pos: { x: 0, y: 0.6, z: 0 }, color: '#3c8a5a' })]), W, H, q);
  assert.ok(countDiff(a, rotated) > 200);
  assert.ok(countDiff(a, moved) > 400);
  assert.ok(countDiff(a, scaled) > 200);
  assert.ok(countDiff(a, recolored) > 400);
});

test('the box casts a soft shadow onto the ground plane', () => {
  const q = { aa: 1, shadowSamples: 4 };
  const ref = renderScene(makeScene([shadowPlane], { softness: 0 }), W, H, q);
  const hard = renderScene(makeScene([shadowPlane, shadowBox], { softness: 0 }), W, H, q);
  const soft = renderScene(makeScene([shadowPlane, shadowBox], { softness: 1 }), W, H, q);
  let shadowedFloor = 0, softened = 0;
  for (let i = 0; i < ref.data.length; i += 4) {
    const refLum = lum(ref.data, i);
    const hardLum = lum(hard.data, i);
    const softLum = lum(soft.data, i);
    const dh = refLum - hardLum;
    const ds = refLum - softLum;
    if (dh > 50 && spread(hard.data, i) < 30) shadowedFloor++;
    if (dh > 50 && spread(hard.data, i) < 30 && ds > 8 && ds < dh - 8) softened++;
  }
  assert.ok(shadowedFloor > 200, `hard shadow floor pixels: ${shadowedFloor}`);
  assert.ok(softened > 15, `pixels brightened by softening the light: ${softened}`);
  assert.ok(countDiff(hard, soft) > 100);
});

test('matte, glossy and metal materials look different and metal reflects the studio', () => {
  const q = { aa: 1, shadowSamples: 2 };
  const render = (material) => renderScene(
    makeScene([createObject('sphere', 's', { pos: { x: 0, y: 0.6, z: 0 }, size: { x: 1.2 }, color: '#d9c9a3', material })]),
    W, H, q,
  );
  const matte = render('matte');
  const glossy = render('glossy');
  const metal = render('metal');
  assert.ok(countDiff(matte, glossy, 20) > 50, 'matte vs glossy differ');
  assert.ok(countDiff(matte, metal, 20) > 200, 'matte vs metal differ');
  assert.ok(countDiff(glossy, metal, 20) > 200, 'glossy vs metal differ');
  const maxLum = (img) => {
    let max = 0;
    for (let i = 0; i < img.data.length; i += 4) max = Math.max(max, lum(img.data, i));
    return max;
  };
  assert.ok(maxLum(metal) > 180, 'metal has bright reflections');
  assert.ok(maxLum(glossy) > 180, 'glossy has bright highlights');
});

test('longer focal length enlarges the subject and key light direction changes shading', () => {
  const q = { aa: 1, shadowSamples: 1 };
  const empty = renderScene(makeScene([], {}, { focal: 50 }), W, H, q);
  const box = createObject('box', 'b', { pos: { x: 0, y: 0.6, z: 0 } });
  const wide = renderScene(makeScene([box], {}, { focal: 35 }), W, H, q);
  const tele = renderScene(makeScene([box], {}, { focal: 85 }), W, H, q);
  const widePx = countDiff(wide, empty, 24);
  const telePx = countDiff(tele, empty, 24);
  assert.ok(telePx > widePx * 2, `tele ${telePx} should be much larger than wide ${widePx}`);

  const left = renderScene(makeScene([shadowPlane, shadowBox], { keyAngle: -40 }), W, H, { aa: 1, shadowSamples: 2 });
  const right = renderScene(makeScene([shadowPlane, shadowBox], { keyAngle: 40 }), W, H, { aa: 1, shadowSamples: 2 });
  assert.ok(countDiff(left, right) > 1500, 'light from the other side changes the shot');
  const noRim = renderScene(makeScene([shadowPlane, shadowBox], { rim: 0 }), W, H, { aa: 1, shadowSamples: 2 });
  const strongRim = renderScene(makeScene([shadowPlane, shadowBox], { rim: 1 }), W, H, { aa: 1, shadowSamples: 2 });
  assert.ok(countDiff(noRim, strongRim) > 100, 'rim light affects the picture');
});

test('distant floor fades into the background (no hard horizon)', () => {
  const empty = renderScene(makeScene([]), W, H, { aa: 1, shadowSamples: 1 });
  const big = renderScene(makeScene([{ ...planeRaw, size: { x: 30, z: 30 } }]), W, H, { aa: 1, shadowSamples: 1 });
  for (const y of [2, 6, 12]) {
    const a = pixel(empty, W / 2, y);
    const b = pixel(big, W / 2, y);
    for (let c = 0; c < 3; c++) assert.ok(Math.abs(a[c] - b[c]) <= 6, `row ${y} channel ${c}: ${a[c]} vs ${b[c]}`);
  }
  const small = renderScene(makeScene([{ ...planeRaw, size: { x: 4, z: 4 } }]), W, H, { aa: 1, shadowSamples: 1 });
  assert.ok(countDiff(big, small) > 500, 'plane size visibly changes the floor');
});

test('chunked rendering produces exactly the same pixels as renderScene', () => {
  const quality = { aa: 1, shadowSamples: 2 };
  const full = renderScene(base, 80, 100, quality);
  const job = createRenderJob(base, 80, 100, quality);
  const data = new Uint8ClampedArray(80 * 100 * 4);
  for (let y = 0; y < 100; y += 7) job.renderRows(y, y + 7, data);
  assert.deepEqual(data, full.data);
  const tiny = createRenderJob(base, 1, 1, quality);
  assert.ok(tiny.width >= 8 && tiny.height >= 8);
  const rowData = new Uint8ClampedArray(tiny.width * tiny.height * 4);
  tiny.renderRow(0, rowData);
  assert.equal(rowData[3], 255);
});

test('quality presets: refinement adds shadow samples and export adds anti-aliasing', () => {
  assert.ok(QUALITY.previewRefine.shadowSamples > QUALITY.preview.shadowSamples);
  assert.equal(QUALITY.export1x.aa, 2);
  const fast = renderScene(base, 96, 120, { aa: 1, shadowSamples: 1 });
  const aa = renderScene(base, 96, 120, { aa: 2, shadowSamples: 1 });
  assert.ok(countDiff(fast, aa, 6) > 100, 'anti-aliasing changes edge pixels');
  const exported = renderScene(base, 144, 180, QUALITY.export1x);
  assert.equal(exported.width, 144);
  assert.equal(exported.height, 180);
  assert.equal(exported.data.length, 144 * 180 * 4);
  let bright = 0;
  for (let i = 0; i < exported.data.length; i += 4) if (lum(exported.data, i) > 120) bright++;
  assert.ok(bright > 144 * 180 * 0.4);
});
