import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, BUILTIN_PRESETS, normalizeConfig, anchorYForSize } from './logic.js';
import { renderFrame, renderSheet, mirrorPixels, blendFrames, composeFrame } from './render.js';

const alphaAt = (frame, x, y) => frame.data[(y * frame.width + x) * 4 + 3];

function alphaCount(frame) {
  let n = 0;
  for (let i = 3; i < frame.data.length; i += 4) if (frame.data[i] > 0) n++;
  return n;
}

function lowestOpaqueRow(frame, ox = 0, oy = 0, w = frame.width, h = frame.height) {
  let lowest = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (frame.data[((oy + y) * frame.width + ox + x) * 4 + 3] > 0) {
        lowest = y;
        break;
      }
    }
  }
  return lowest;
}

test('renderFrame returns a square transparent RGBA cell with a visible puppet', () => {
  for (const size of [32, 48, 64]) {
    const cfg = normalizeConfig({ ...DEFAULT_CONFIG, size });
    const frame = renderFrame(cfg, 0, 'right');
    assert.equal(frame.width, size);
    assert.equal(frame.height, size);
    assert.equal(frame.data.length, size * size * 4);
    assert.equal(frame.facing, 'right');
    for (const [x, y] of [[0, 0], [size - 1, 0], [0, size - 1], [size - 1, size - 1]]) {
      assert.equal(alphaAt(frame, x, y), 0, 'corners must be transparent');
    }
    const opaque = alphaCount(frame);
    assert.ok(opaque > size * size * 0.12, `expected a clearly visible character, got ${opaque}`);
    assert.ok(opaque < size * size * 0.7, `character should not fill the whole cell, got ${opaque}`);
  }
});

test('rendering is deterministic and the bottom margin stays transparent', () => {
  const a = renderFrame(DEFAULT_CONFIG, 2, 'right');
  const b = renderFrame(DEFAULT_CONFIG, 2, 'right');
  assert.deepEqual(a.data, b.data);
  const bottomRow = new Set();
  for (let x = 0; x < a.width; x++) bottomRow.add(alphaAt(a, x, a.height - 1));
  assert.deepEqual([...bottomRow], [0]);
  const topRow = new Set();
  for (let x = 0; x < a.width; x++) topRow.add(alphaAt(a, x, 0));
  assert.deepEqual([...topRow], [0]);
});

test('all walk frames differ so the loop actually animates', () => {
  for (const frames of [4, 8]) {
    const cfg = normalizeConfig({ ...DEFAULT_CONFIG, frames });
    const seen = new Set();
    for (let i = 0; i < frames; i++) {
      const f = renderFrame(cfg, i, 'right');
      seen.add(Buffer.from(f.data).toString('base64'));
    }
    assert.equal(seen.size, frames);
  }
});

test('left-facing frames are an exact horizontal mirror of right-facing frames', () => {
  const cfg = normalizeConfig({ ...BUILTIN_PRESETS[1].config, size: 48 });
  for (let i = 0; i < cfg.frames; i++) {
    const right = renderFrame(cfg, i, 'right');
    const left = renderFrame(cfg, i, 'left');
    assert.equal(left.facing, 'left');
    for (let y = 0; y < right.height; y++) {
      for (let x = 0; x < right.width; x++) {
        for (let c = 0; c < 4; c++) {
          const ri = (y * right.width + (right.width - 1 - x)) * 4 + c;
          const li = (y * right.width + x) * 4 + c;
          assert.equal(left.data[li], right.data[ri]);
        }
      }
    }
    assert.deepEqual(mirrorPixels(mirrorPixels(right)).data, right.data);
  }
});

test('sprite sheet has right row on top and mirrored left row below', () => {
  for (const size of [32, 64]) {
    for (const frames of [4, 8]) {
      const cfg = normalizeConfig({ ...DEFAULT_CONFIG, size, frames });
      const sheet = renderSheet(cfg);
      assert.equal(sheet.width, size * frames);
      assert.equal(sheet.height, size * 2);
      assert.equal(sheet.columns, frames);
      assert.equal(sheet.rows, 2);
      assert.equal(sheet.data.length, sheet.width * sheet.height * 4);
      for (let i = 0; i < frames; i++) {
        const right = renderFrame(cfg, i, 'right');
        const left = renderFrame(cfg, i, 'left');
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            for (let c = 0; c < 4; c++) {
              assert.equal(sheet.data[((y * sheet.width + i * size + x) * 4) + c], right.data[(y * size + x) * 4 + c]);
              assert.equal(sheet.data[(((size + y) * sheet.width + i * size + x) * 4) + c], left.data[(y * size + x) * 4 + c]);
            }
          }
        }
      }
    }
  }
});

test('every sheet cell shares the same foot anchor line', () => {
  const configs = [DEFAULT_CONFIG, ...BUILTIN_PRESETS.slice(1).map((p) => p.config)];
  for (const base of configs) {
    for (const size of [32, 48, 64]) {
      for (const frames of [4, 8]) {
        const cfg = normalizeConfig({ ...base, size, frames });
        const sheet = renderSheet(cfg);
        const expected = Math.ceil(anchorYForSize(size)) - 1;
        for (let row = 0; row < 2; row++) {
          for (let col = 0; col < frames; col++) {
            const lowest = lowestOpaqueRow(sheet, col * size, row * size, size, size);
            assert.equal(lowest, expected, `anchor mismatch at row ${row}, col ${col}, size ${size}`);
          }
        }
      }
    }
  }
});

test('blendFrames puts a translucent overlay on top of an opaque base', () => {
  const base = new Uint8ClampedArray([200, 100, 50, 255, 0, 0, 0, 0]);
  const over = new Uint8ClampedArray([0, 0, 0, 0, 255, 255, 255, 255]);
  const blended = blendFrames(base, over, 0.5);
  assert.deepEqual([...blended.slice(0, 4)], [200, 100, 50, 255]);
  assert.equal(blended[7], 128);
  assert.deepEqual([...blended.slice(4, 7)], [255, 255, 255]);
  const solid = blendFrames(new Uint8ClampedArray([0, 0, 0, 255]), new Uint8ClampedArray([255, 0, 0, 255]), 0.5);
  assert.deepEqual([...solid], [128, 0, 0, 255]);
  const ghostOnly = blendFrames(new Uint8ClampedArray([0, 0, 0, 0]), new Uint8ClampedArray([10, 20, 30, 255]), 0.25);
  assert.deepEqual([...ghostOnly], [10, 20, 30, 64]);
});

test('onion skin composes the previous frame without changing the current one', () => {
  const cfg = normalizeConfig({ ...DEFAULT_CONFIG, frames: 8 });
  const current = renderFrame(cfg, 3, 'right');
  const plain = composeFrame(cfg, 3, 'right', false);
  assert.deepEqual(plain.data, current.data);
  const onion = composeFrame(cfg, 3, 'right', true);
  assert.equal(onion.width, current.width);
  assert.ok(!Buffer.from(onion.data).equals(Buffer.from(current.data)), 'onion skin should add ghost pixels');
  for (let i = 0; i < current.data.length; i += 4) {
    if (current.data[i + 3] === 255) {
      assert.deepEqual([...onion.data.slice(i, i + 4)], [...current.data.slice(i, i + 4)]);
    }
  }
  const leftOnion = composeFrame(cfg, 0, 'left', true);
  assert.equal(leftOnion.facing, 'left');
});
