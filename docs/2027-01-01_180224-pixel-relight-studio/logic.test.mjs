import test from 'node:test';
import assert from 'node:assert/strict';
import {
  animateLight, applyHeightBrush, clamp, estimateHeightMap, fitSize, hexToRgb, renderScene,
  rgbToHex, sheetSize,
} from './logic.js';
import {
  ANIM_IDS, PRESETS, applyPreset, base64ToBytes, bytesToBase64, createLight, createScene,
  parseScene, serializeScene,
} from './scene.js';

function flatSprite(width, height, rgba = [128, 128, 128, 255]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) data.set(rgba, i * 4);
  return data;
}

function smallScene(width = 6, height = 4) {
  const scene = createScene(flatSprite(width, height), width, height, { x: 3, y: 2 });
  scene.lights[0].radius = 12;
  return scene;
}

test('fitSize caps the longest side and keeps aspect ratio', () => {
  assert.deepEqual(fitSize(80, 40), { width: 64, height: 32 });
  assert.deepEqual(fitSize(10, 10), { width: 10, height: 10 });
  assert.deepEqual(fitSize(50, 100), { width: 32, height: 64 });
});

test('hex colors parse and serialize', () => {
  assert.deepEqual(hexToRgb('#ff8000'), { r: 255, g: 128, b: 0 });
  assert.equal(rgbToHex(255, 128, 0), '#ff8000');
  assert.equal(hexToRgb('red'), null);
  assert.equal(hexToRgb(null), null);
});

test('estimateHeightMap ignores transparent pixels and ranks brightness', () => {
  const w = 3;
  const h = 2;
  const sprite = new Uint8ClampedArray(w * h * 4);
  sprite.set([255, 255, 255, 255], 0);
  sprite.set([120, 120, 120, 255], 4);
  sprite.set([10, 10, 10, 255], 8);
  sprite.set([255, 255, 255, 0], 12);
  sprite.set([200, 200, 200, 255], 16);
  sprite.set([30, 30, 30, 255], 20);
  const map = estimateHeightMap(sprite, w, h);
  assert.equal(map.length, 6);
  assert.equal(map[3], 0);
  assert.ok(map[0] > map[1]);
  assert.ok(map[1] > map[2]);
  assert.ok(map[4] > map[5]);
  for (const v of map) assert.ok(v >= 0 && v <= 1);
});

test('applyHeightBrush raises, lowers, clamps and skips transparent pixels', () => {
  const w = 5;
  const h = 1;
  const base = new Float32Array([0.5, 0.5, 0.5, 0.5, 0.5]);
  const sprite = flatSprite(w, h);
  sprite[3 * 4 + 3] = 0;
  const up = applyHeightBrush(base, w, h, 2.5, 0.5, 2.5, 0.3, sprite);
  assert.equal(base[2], 0.5, 'input map must not be mutated');
  assert.ok(up[2] > 0.7);
  assert.ok(up[1] > 0.5 && up[1] < up[2]);
  assert.ok(up[4] > 0.5, 'radius 2.5 reaches x=4 center');
  assert.equal(up[3], 0.5, 'transparent pixel keeps its height');
  const down = applyHeightBrush(base, w, h, 2.5, 0.5, 2.5, -0.9, sprite);
  assert.equal(down[2], 0);
  const high = applyHeightBrush(new Float32Array([1, 1, 1]), 3, 1, 1.5, 0.5, 3, 0.5);
  assert.ok(high[1] <= 1);
});

test('animateLight is deterministic and modes actually change over frames', () => {
  const light = createLight(2, 40, 40, { anim: 'none' });
  assert.deepEqual(animateLight(light, 3, 8), {
    x: light.x, y: light.y, radius: light.radius, intensity: light.intensity,
  });
  const pulse = { ...light, anim: 'pulse' };
  const p0 = animateLight(pulse, 0, 8);
  const p2 = animateLight(pulse, 2, 8);
  assert.notEqual(p0.radius, p2.radius);
  assert.deepEqual(p0, animateLight(pulse, 0, 8));
  const flicker = { ...light, anim: 'flicker' };
  const values = Array.from({ length: 8 }, (_, f) => animateLight(flicker, f, 8).intensity);
  assert.ok(Math.max(...values) - Math.min(...values) > 0.05);
  assert.ok(Math.min(...values) > 0);
  const sway = { ...light, anim: 'sway' };
  assert.ok(Math.abs(animateLight(sway, 0, 8).x - light.x) > 1);
  const bolt = { ...light, anim: 'bolt' };
  const bvals = Array.from({ length: 16 }, (_, f) => animateLight(bolt, f, 16).intensity);
  assert.ok(Math.max(...bvals) > Math.min(...bvals) * 2);
});

test('renderScene with no lights and zero ambient stays dark, transparent stays transparent', () => {
  const w = 2;
  const h = 2;
  const sprite = flatSprite(w, h, [200, 100, 50, 255]);
  sprite.set([255, 255, 255, 0], 12);
  const scene = {
    width: w, height: h, sprite, heightMap: new Float32Array(4), lights: [],
    ambient: { color: '#ffffff', intensity: 0 }, quant: { levels: 16, dither: false },
  };
  const out = renderScene(scene);
  assert.deepEqual([...out.slice(0, 4)], [0, 0, 0, 255]);
  assert.deepEqual([...out.slice(12, 16)], [0, 0, 0, 0]);
  scene.ambient.intensity = 1;
  const lit = renderScene(scene);
  assert.ok(Math.abs(lit[0] - 200) <= 5);
  assert.equal(lit[3], 255);
});

test('a point light brightens pixels near it more than far pixels', () => {
  const w = 9;
  const h = 1;
  const sprite = flatSprite(w, h, [150, 150, 150, 255]);
  const scene = {
    width: w, height: h, sprite, heightMap: new Float32Array(w),
    lights: [createLight(1, w, h, { x: 4.5, y: 0.5, color: '#ffffff', intensity: 2, radius: 8, elevation: 12, anim: 'none' })],
    activeLightId: 1, ambient: { color: '#000000', intensity: 0 }, quant: { levels: 32, dither: false },
  };
  const out = renderScene(scene);
  const lum = (x) => out[x * 4] + out[x * 4 + 1] + out[x * 4 + 2];
  assert.ok(lum(4) > lum(1));
  assert.ok(lum(4) > lum(8));
  assert.ok(lum(4) > 0);
});

test('a tall wall casts a hard pixel shadow toward the light', () => {
  const w = 8;
  const h = 1;
  const sprite = flatSprite(w, h, [160, 160, 160, 255]);
  const light = createLight(1, w, h, {
    x: 6.5, y: 0.5, color: '#ffffff', intensity: 2, radius: 20, elevation: 4, anim: 'none',
  });
  const scene = {
    width: w, height: h, sprite, heightMap: new Float32Array(w), lights: [light],
    activeLightId: 1, ambient: { color: '#000000', intensity: 0 }, quant: { levels: 32, dither: false },
  };
  const open = renderScene(scene);
  const wallMap = new Float32Array(w);
  wallMap[4] = 1;
  const shadowed = renderScene({ ...scene, heightMap: wallMap });
  assert.ok(open[2 * 4] > 20, 'pixel should be lit without the wall');
  assert.ok(shadowed[2 * 4] < open[2 * 4], 'wall must darken the pixel behind it');
  assert.equal(shadowed[2 * 4 + 3], 255);
});

test('animation only moves the targeted light and changes output', () => {
  const scene = smallScene(8, 4);
  scene.lights[0].anim = 'pulse';
  scene.lights[0].radius = 10;
  const animated = renderScene(scene, 2, scene.lights[0].id);
  const base = renderScene(scene, 0, null);
  const other = renderScene(scene, 2, 999);
  assert.notDeepEqual([...animated], [...base]);
  assert.deepEqual([...base], [...other]);
});

test('quantization limits channel levels and dithering adds a pattern', () => {
  const w = 16;
  const h = 16;
  const sprite = flatSprite(w, h);
  for (let i = 0; i < w * h; i++) {
    const v = Math.round((i % 16) * 16);
    sprite.set([v, 255 - v, 120, 255], i * 4);
  }
  const base = {
    width: w, height: h, sprite, heightMap: new Float32Array(w * h), lights: [],
    ambient: { color: '#ffffff', intensity: 1 }, quant: { levels: 4, dither: false, ditherStrength: 0.4 },
  };
  const plain = renderScene(base);
  const allowed = new Set([0, 85, 170, 255]);
  for (let i = 0; i < w * h; i++) {
    assert.ok(allowed.has(plain[i * 4]));
    assert.ok(allowed.has(plain[i * 4 + 1]));
  }
  const dithered = renderScene({ ...base, quant: { ...base.quant, dither: true } });
  assert.notDeepEqual([...plain.slice(0, 64)], [...dithered.slice(0, 64)]);
  for (let i = 0; i < w * h; i++) assert.ok(allowed.has(dithered[i * 4]));
});

test('scene JSON round-trips sprite, heights, lights and settings', () => {
  const scene = createScene(flatSprite(4, 3, [10, 20, 30, 255]), 4, 3, { x: 2, y: 1 });
  scene.heightMap.set([0.1, 0.2, 0.3, 0.4, 0, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 0.25]);
  scene.lights[0].color = '#33ccff';
  scene.lights[0].anim = 'sway';
  scene.ambient = { color: '#101020', intensity: 0.25 };
  scene.quant = { levels: 6, dither: false, ditherStrength: 0.5 };
  scene.anim = { frames: 6, fps: 10 };
  const json = serializeScene(scene);
  assert.equal(json.app, 'pixel-relight-studio');
  const parsed = parseScene(JSON.stringify(json));
  assert.equal(parsed.ok, true);
  const s = parsed.scene;
  assert.equal(s.width, 4);
  assert.equal(s.height, 3);
  assert.deepEqual([...s.sprite.slice(0, 8)], [10, 20, 30, 255, 10, 20, 30, 255]);
  for (let i = 0; i < 12; i++) assert.ok(Math.abs(s.heightMap[i] - scene.heightMap[i]) < 0.0011);
  assert.equal(s.lights.length, 1);
  assert.equal(s.lights[0].color, '#33ccff');
  assert.equal(s.lights[0].anim, 'sway');
  assert.equal(s.activeLightId, scene.lights[0].id);
  assert.equal(s.ambient.color, '#101020');
  assert.equal(s.quant.levels, 6);
  assert.equal(s.quant.dither, false);
  assert.equal(s.anim.frames, 6);
  assert.equal(s.anim.fps, 10);
});

test('parseScene reports clear errors for broken data', () => {
  const valid = serializeScene(createScene(flatSprite(4, 4), 4, 4));
  const bad = (mut) => {
    const copy = structuredClone(valid);
    mut(copy);
    const res = parseScene(copy);
    assert.equal(res.ok, false);
    assert.ok(typeof res.error === 'string' && res.error.length > 2);
    return res.error;
  };
  assert.match(parseScene('{not json').error, /JSON/);
  assert.match(parseScene(null).error, /객체/);
  assert.match(bad((o) => { o.app = 'other'; }), /장면 파일/);
  assert.match(bad((o) => { o.version = 99; }), /버전/);
  assert.match(bad((o) => { o.width = 500; }), /크기/);
  assert.match(bad((o) => { o.sprite = 'AAAA'; }), /스프라이트/);
  assert.match(bad((o) => { o.sprite = '!!!not-base64'; }), /손상/);
  assert.match(bad((o) => { o.heightMap = [0]; }), /높이 맵/);
  assert.match(bad((o) => { o.heightMap[0] = 2; }), /높이 맵/);
  assert.match(bad((o) => { o.lights = 'x'; }), /조명 목록/);
  assert.match(bad((o) => { o.lights[0].color = 'nope'; }), /색상/);
  assert.match(bad((o) => { o.lights[0].anim = 'wobble'; }), /애니메이션/);
  assert.match(bad((o) => { o.lights[0].intensity = null; }), /세기/);
  assert.match(bad((o) => { o.lights = Array.from({ length: 17 }, (_, i) => ({ ...valid.lights[0], id: i + 1 })); }), /최대/);
  assert.match(bad((o) => { o.ambient = { color: 'blue', intensity: 1 }; }), /주변광/);
});

test('parseScene fills defaults and clamps loose but finite values', () => {
  const base = serializeScene(createScene(flatSprite(4, 4), 4, 4));
  const loose = structuredClone(base);
  delete loose.ambient;
  delete loose.quant;
  delete loose.anim;
  loose.lights[0].intensity = 99;
  loose.lights[0].radius = 500;
  loose.lights[0].x = 9999;
  loose.lights[0].name = '  등불  ';
  const res = parseScene(loose);
  assert.equal(res.ok, true);
  assert.equal(res.scene.lights[0].intensity, 2.5);
  assert.equal(res.scene.lights[0].radius, 80);
  assert.equal(res.scene.lights[0].x, 12);
  assert.equal(res.scene.lights[0].name, '등불');
  assert.equal(res.scene.ambient.intensity, 0.62);
  assert.equal(res.scene.quant.levels, 14);
  assert.equal(res.scene.anim.frames, 8);
  const empty = structuredClone(base);
  empty.lights = [];
  const parsedEmpty = parseScene(empty);
  assert.equal(parsedEmpty.ok, true);
  assert.equal(parsedEmpty.scene.activeLightId, null);
});

test('applyPreset updates only the look fields and all preset ids are valid', () => {
  for (const preset of PRESETS) {
    assert.ok(ANIM_IDS.includes(preset.anim));
    assert.ok(hexToRgb(preset.color));
  }
  const light = createLight(3, 40, 40, { x: 12, y: 14, anim: 'none' });
  const preset = PRESETS.find((p) => p.id === 'neon');
  const applied = applyPreset(light, preset, 40, 40);
  assert.equal(applied.color, preset.color);
  assert.equal(applied.intensity, preset.intensity);
  assert.equal(applied.anim, preset.anim);
  assert.equal(applied.radius, 20);
  assert.equal(applied.x, 12);
  assert.equal(applied.name, light.name);
  assert.equal(light.anim, 'none', 'source light must not be mutated');
});

test('base64 helpers and sheet dimensions', () => {
  const bytes = new Uint8Array([0, 1, 2, 254, 255, 128]);
  assert.deepEqual([...base64ToBytes(bytesToBase64(bytes))], [...bytes]);
  assert.deepEqual(sheetSize(40, 32, 8), { width: 320, height: 32, frames: 8 });
  assert.deepEqual(sheetSize(40, 32, 0), { width: 40, height: 32, frames: 1 });
  assert.equal(clamp(5, 0, 3), 3);
});
