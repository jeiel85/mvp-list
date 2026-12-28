import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TEMPLATES, getTemplate, instantiateTemplate, outlinePixels, starPixels, ringPixels,
} from './templates.js';
import { encodeFrame, MAX_FRAMES, MIN_DURATION, MAX_DURATION, PALETTE } from './logic.js';

test('built-in templates are well formed 32px cursors', () => {
  assert.equal(TEMPLATES.length, 5);
  assert.equal(new Set(TEMPLATES.map((t) => t.id)).size, 5);
  assert.equal(new Set(TEMPLATES.map((t) => t.name)).size, 5);
  for (const template of TEMPLATES) {
    assert.ok(template.name.length > 0);
    assert.ok(template.note.length > 0);
    assert.ok(template.frames.length >= 1 && template.frames.length <= MAX_FRAMES);
    const [hx, hy] = template.hotspot16;
    assert.ok(hx >= 0 && hx < 16 && hy >= 0 && hy < 16);
    for (const frame of template.frames) {
      assert.equal(frame.pixels.length, 32 * 32);
      assert.ok(frame.duration >= MIN_DURATION && frame.duration <= MAX_DURATION);
      assert.equal(encodeFrame(frame.pixels).length, 1024);
      let opaque = 0;
      for (const value of frame.pixels) {
        assert.ok(value >= 0 && value < PALETTE.length);
        if (value !== 0) opaque++;
      }
      assert.ok(opaque > 20, `${template.id} should contain visible pixels`);
      assert.ok(opaque < 900, `${template.id} should leave transparent area`);
    }
  }
});

test('each template keeps its own silhouette and animation frames differ', () => {
  const encodings = TEMPLATES.map((t) => encodeFrame(t.frames[0].pixels));
  assert.equal(new Set(encodings).size, TEMPLATES.length);

  const star = getTemplate('star');
  assert.equal(star.frames.length, 2);
  assert.notEqual(encodeFrame(star.frames[0].pixels), encodeFrame(star.frames[1].pixels));
  const count = (frame) => frame.pixels.reduce((n, v) => n + (v !== 0 ? 1 : 0), 0);
  assert.ok(count(star.frames[0]) > count(star.frames[1]));

  const ring = getTemplate('ring');
  assert.equal(ring.frames.length, 8);
  const ringShapes = ring.frames.map((f) => encodeFrame(f.pixels));
  assert.equal(new Set(ringShapes).size, 8);
  assert.equal(getTemplate('missing'), null);
});

test('templates keep transparent space at the edges and draw an ink outline', () => {
  for (const template of TEMPLATES) {
    const pixels = template.frames[0].pixels;
    assert.equal(pixels[31], 0, `${template.id} top-right corner`);
    let ink = 0;
    for (const value of pixels) if (value === 2) ink++;
    assert.ok(ink > 0, `${template.id} should have an outline`);
    const transparent = pixels.reduce((n, v) => n + (v === 0 ? 1 : 0), 0);
    assert.ok(transparent > 200, `${template.id} should keep a transparent background`);
  }
});

test('instantiateTemplate scales frames and hotspot to 32 and 48', () => {
  const heart = getTemplate('heart');
  const at32 = instantiateTemplate(heart, 32);
  assert.equal(at32.size, 32);
  assert.equal(at32.name, heart.name);
  assert.equal(at32.frames.length, 1);
  assert.equal(at32.frames[0].pixels.length, 1024);
  assert.equal(at32.frames[0].pixels[0], heart.frames[0].pixels[0]);
  assert.deepEqual(at32.hotspot, { x: 14, y: 14 });

  const at48 = instantiateTemplate(heart, 48);
  assert.equal(at48.size, 48);
  assert.equal(at48.frames[0].pixels.length, 2304);
  assert.deepEqual(at48.hotspot, { x: 21, y: 21 });
  assert.equal(at48.frames[0].duration, 140);

  const paw48 = instantiateTemplate(getTemplate('paw'), 48);
  assert.deepEqual(paw48.hotspot, { x: 21, y: 30 });
  assert.ok(paw48.hotspot.y < 48);

  const star48 = instantiateTemplate(getTemplate('star'), 48);
  assert.equal(star48.frames.length, 2);
  assert.throws(() => instantiateTemplate(heart, 64), /지원하지 않는 크기/);
});

test('outlinePixels wraps a single fill pixel without touching the fill', () => {
  const size = 5;
  const pixels = new Uint8Array(size * size);
  pixels[2 * size + 2] = 5;
  const outlined = outlinePixels(pixels, size);
  assert.equal(outlined[2 * size + 2], 5);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      assert.equal(outlined[(2 + dy) * size + (2 + dx)], 2);
    }
  }
  assert.equal(outlined[0], 0);
  assert.equal(pixels[2 * size + 3], 0, 'input must not be mutated');
  assert.equal(outlined.filter((v) => v !== 0).length, 9);
});

test('star and ring generators stay inside the 16px tile', () => {
  for (const [outer, inner] of [[6.9, 2.9], [5.8, 2.4]]) {
    const star = starPixels(outer, inner);
    assert.equal(star.length, 256);
    assert.ok(star.some((v) => v === 5));
    assert.ok(star.some((v) => v === 2));
    assert.equal(star.some((v) => v === 1), true, 'has a bright centre');
  }
  for (let step = 0; step < 8; step++) {
    const ring = ringPixels(step);
    assert.equal(ring.length, 256);
    const filled = ring.reduce((n, v) => n + (v !== 0 ? 1 : 0), 0);
    assert.ok(filled > 30 && filled < 200);
  }
});
