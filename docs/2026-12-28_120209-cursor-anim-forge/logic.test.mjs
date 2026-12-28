import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PALETTE, SIZES, MAX_FRAMES, MIN_DURATION, MAX_DURATION, DEFAULT_DURATION,
  createBlankFrame, encodeFrame, decodeFrame, paintLine, linePoints, pixelsEqual,
  clampHotspot, clampDuration, totalDuration, frameIndexAt,
  addBlankFrame, duplicateFrame, deleteFrame, moveFrame, updateFrameDuration,
  scaleFrame, frameToRgba, serializeProject, deserializeProject, inBounds,
} from './logic.js';

const sampleFrame = (size = 32) => ({ pixels: createBlankFrame(size), duration: 100 });

test('palette has 16 nibble entries with transparent at 0', () => {
  assert.equal(PALETTE.length, 16);
  PALETTE.forEach((entry, i) => {
    assert.equal(entry.index, i);
    assert.equal(entry.rgb.length, 3);
    for (const channel of entry.rgb) assert.ok(channel >= 0 && channel <= 255);
  });
  assert.equal(PALETTE[0].transparent, true);
  assert.deepEqual(SIZES, [32, 48]);
});

test('frame encoding round-trips every palette index', () => {
  const pixels = new Uint8Array(32 * 32);
  for (let i = 0; i < pixels.length; i++) pixels[i] = i % 16;
  const text = encodeFrame(pixels);
  assert.equal(text.length, 1024);
  assert.equal(text[0], '.');
  assert.ok(pixelsEqual(decodeFrame(text, 32), pixels));
  const decoded48 = decodeFrame(encodeFrame(new Uint8Array(48 * 48).fill(15)), 48);
  assert.equal(decoded48[2303], 15);
});

test('frame decoding rejects wrong length, bad characters and bad sizes', () => {
  assert.throws(() => decodeFrame('...', 32), /1024자/);
  assert.throws(() => decodeFrame('z'.repeat(1024), 32), /알 수 없는 문자/);
  assert.throws(() => decodeFrame('.'.repeat(1024), 31), /지원하지 않는 크기/);
  assert.throws(() => encodeFrame([0, 16]), /팔레트 범위/);
  assert.throws(() => encodeFrame([0, 1.5]), /팔레트 범위/);
  assert.throws(() => createBlankFrame(64), /지원하지 않는 크기/);
});

test('linePoints walks horizontal, vertical and diagonal lines inclusively', () => {
  assert.deepEqual(linePoints(0, 0, 3, 0), [[0, 0], [1, 0], [2, 0], [3, 0]]);
  assert.deepEqual(linePoints(2, 2, 2, 0), [[2, 2], [2, 1], [2, 0]]);
  assert.deepEqual(linePoints(0, 0, 3, 3), [[0, 0], [1, 1], [2, 2], [3, 3]]);
  assert.deepEqual(linePoints(4, 4, 4, 4), [[4, 4]]);
});

test('paintLine paints, mirrors and never mutates the input', () => {
  const blank = createBlankFrame(32);
  const painted = paintLine(blank, 0, 0, 5, 0, 3, false, 32);
  assert.equal(painted[0], 3);
  assert.equal(painted[5], 3);
  assert.equal(painted[6], 0);
  assert.equal(blank[0], 0);
  const mirrored = paintLine(blank, 0, 2, 0, 2, 3, true, 32);
  assert.equal(mirrored[2 * 32], 3);
  assert.equal(mirrored[2 * 32 + 31], 3);
  const center = paintLine(blank, 15, 5, 15, 5, 5, true, 32);
  assert.equal(center[5 * 32 + 15], 5);
  assert.equal(center[5 * 32 + 16], 5);
  assert.equal(center[5 * 32 + 14], 0);
  const clipped = paintLine(blank, -5, 0, 2, 0, 1, false, 32);
  assert.equal(clipped[0], 1);
  assert.equal(clipped[2], 1);
  assert.throws(() => paintLine(blank, 0, 0, 0, 0, 16, false, 32), /색상 값/);
  assert.throws(() => paintLine(blank, 0, 0, 0, 0, 1, false, 31), /길이/);
  assert.equal(inBounds(31, 31, 32), true);
  assert.equal(inBounds(32, 0, 32), false);
  assert.equal(inBounds(-1, 0, 32), false);
  assert.equal(inBounds(0.5, 0, 32), false);
});

test('frame list operations are pure and enforce limits', () => {
  const base = [sampleFrame()];
  const added = addBlankFrame(base, 0, 32, 250);
  assert.equal(base.length, 1);
  assert.equal(added.length, 2);
  assert.equal(added[1].duration, 250);
  assert.equal(added[1].pixels.length, 1024);

  const source = { pixels: paintLine(createBlankFrame(32), 1, 1, 1, 1, 9, false, 32), duration: 80 };
  const duped = duplicateFrame([source], 0);
  assert.equal(duped.length, 2);
  assert.notEqual(duped[1].pixels, source.pixels);
  assert.ok(pixelsEqual(duped[1].pixels, source.pixels));
  assert.equal(duped[1].duration, 80);

  assert.throws(() => deleteFrame(base, 0), /하나뿐/);
  const two = [sampleFrame(), sampleFrame()];
  const deleted = deleteFrame(two, 0);
  assert.equal(two.length, 2);
  assert.equal(deleted.length, 1);

  const three = [
    { pixels: createBlankFrame(32), duration: 30 },
    { pixels: createBlankFrame(32), duration: 40 },
    { pixels: createBlankFrame(32), duration: 50 },
  ];
  const moved = moveFrame(three, 0, 2);
  assert.deepEqual(moved.map((f) => f.duration), [40, 50, 30]);
  assert.deepEqual(three.map((f) => f.duration), [30, 40, 50]);
  assert.equal(moved[2], three[0]);
  assert.throws(() => moveFrame(three, 0, 5), /없는 프레임/);
  assert.throws(() => addBlankFrame(three, -1, 32), /없는 프레임/);
  assert.throws(() => duplicateFrame(three, 9), /없는 프레임/);

  let many = [sampleFrame()];
  for (let i = 1; i < MAX_FRAMES; i++) many = addBlankFrame(many, many.length - 1, 32);
  assert.equal(many.length, MAX_FRAMES);
  assert.throws(() => addBlankFrame(many, 0, 32), /최대 16개/);
  assert.throws(() => duplicateFrame(many, 0), /최대 16개/);
});

test('duration helpers clamp, compute totals and pick the active frame', () => {
  assert.equal(clampDuration(5), MIN_DURATION);
  assert.equal(clampDuration(99999), MAX_DURATION);
  assert.equal(clampDuration('250'), 250);
  assert.equal(clampDuration('nope'), DEFAULT_DURATION);
  assert.equal(clampDuration(NaN), DEFAULT_DURATION);
  assert.equal(clampDuration(119.6), 120);

  const frames = [
    { pixels: new Uint8Array(0), duration: 100 },
    { pixels: new Uint8Array(0), duration: 200 },
    { pixels: new Uint8Array(0), duration: 300 },
  ];
  assert.equal(totalDuration(frames), 600);
  assert.equal(frameIndexAt(frames, 0), 0);
  assert.equal(frameIndexAt(frames, 99), 0);
  assert.equal(frameIndexAt(frames, 100), 1);
  assert.equal(frameIndexAt(frames, 299), 1);
  assert.equal(frameIndexAt(frames, 300), 2);
  assert.equal(frameIndexAt(frames, 599), 2);
  assert.equal(frameIndexAt(frames, 600), 0);
  assert.equal(frameIndexAt(frames, 650), 0);
  assert.equal(frameIndexAt(frames, 750), 1);
  assert.equal(frameIndexAt(frames, -50), 0);
  assert.equal(frameIndexAt(frames, NaN), 0);
  assert.equal(frameIndexAt([], 10), 0);

  const updated = updateFrameDuration(frames, 1, 99999);
  assert.equal(updated[1].duration, MAX_DURATION);
  assert.equal(frames[1].duration, 200);
  assert.equal(updated[0], frames[0]);
  assert.throws(() => updateFrameDuration(frames, 3, 100), /없는 프레임/);
});

test('clampHotspot keeps coordinates inside the canvas', () => {
  assert.deepEqual(clampHotspot(-5, 99, 32), { x: 0, y: 31 });
  assert.deepEqual(clampHotspot(10.9, '12', 48), { x: 10, y: 12 });
  assert.deepEqual(clampHotspot(NaN, undefined, 32), { x: 0, y: 0 });
  assert.deepEqual(clampHotspot(0, 0, 32), { x: 0, y: 0 });
});

test('scaleFrame resamples nearest-neighbour and returns copies for equal sizes', () => {
  const small = createBlankFrame(32);
  small[0] = 3;
  small[31 * 32 + 31] = 5;
  const big = scaleFrame(small, 32, 48);
  assert.equal(big.length, 48 * 48);
  assert.equal(big[0], 3);
  assert.equal(big[1], 0);
  assert.equal(big[1 * 48], 0);
  assert.equal(big[2], 0);
  assert.equal(big[47 * 48 + 45], 0);
  assert.equal(big[47 * 48 + 46], 5);
  assert.equal(big[47 * 48 + 47], 5);
  const back = scaleFrame(big, 48, 32);
  assert.equal(back[0], 3);
  assert.equal(back[31 * 32 + 31], 5);

  const copy = scaleFrame(small, 32, 32);
  assert.notEqual(copy, small);
  assert.ok(pixelsEqual(copy, small));
  assert.throws(() => scaleFrame(small, 31, 32), /길이/);
  assert.throws(() => scaleFrame(small, 32, 0), /크기/);
});

test('frameToRgba expands palette colours with full alpha', () => {
  const pixels = new Uint8Array(32 * 32);
  pixels[5] = 3;
  pixels[6] = 15;
  const rgba = frameToRgba(pixels);
  assert.equal(rgba.length, 1024 * 4);
  assert.deepEqual(Array.from(rgba.subarray(0, 4)), [0, 0, 0, 0]);
  assert.deepEqual(Array.from(rgba.subarray(20, 24)), [255, 93, 143, 255]);
  assert.deepEqual(Array.from(rgba.subarray(24, 28)), PALETTE[15].rgb.concat(255));
});

test('project serialization round-trips through JSON', () => {
  const pixels = paintLine(createBlankFrame(32), 2, 3, 2, 3, 7, false, 32);
  const project = {
    name: '민트 화살표',
    size: 32,
    hotspot: { x: 3, y: 4 },
    frames: [{ pixels, duration: 130 }, { pixels: createBlankFrame(32), duration: 70 }],
  };
  const stored = serializeProject(project);
  assert.equal(stored.v, 1);
  assert.equal(stored.frames[0].data.length, 1024);
  assert.equal(stored.hotspot.x, 3);
  const restored = deserializeProject(JSON.parse(JSON.stringify(stored)));
  assert.equal(restored.name, '민트 화살표');
  assert.equal(restored.size, 32);
  assert.deepEqual(restored.hotspot, { x: 3, y: 4 });
  assert.equal(restored.frames.length, 2);
  assert.ok(pixelsEqual(restored.frames[0].pixels, pixels));
  assert.equal(restored.frames[0].duration, 130);
  assert.equal(restored.frames[1].duration, 70);
  const longName = serializeProject({ ...project, name: '가'.repeat(50) });
  assert.equal(longName.name.length, 30);
});

test('deserializeProject rejects corrupt data and normalizes ranges', () => {
  const good = serializeProject({ name: 'x', size: 32, hotspot: { x: 1, y: 1 }, frames: [sampleFrame()] });
  assert.throws(() => deserializeProject(null), /올바르지/);
  assert.throws(() => deserializeProject({ ...good, size: 64 }), /캔버스 크기/);
  assert.throws(() => deserializeProject({ ...good, frames: [] }), /프레임이 없어요/);
  assert.throws(() => deserializeProject({ ...good, frames: Array.from({ length: 17 }, () => good.frames[0]) }), /최대 16개/);
  assert.throws(() => deserializeProject({ ...good, frames: [{ data: '..', duration: 100 }] }), /1024자/);
  assert.throws(() => deserializeProject({ ...good, frames: [{ data: good.frames[0].data, duration: 'fast' }] }), /표시 시간/);
  const dirty = deserializeProject({ ...good, name: 123, hotspot: { x: 99, y: -3 }, frames: [{ data: good.frames[0].data, duration: 1 }] });
  assert.equal(dirty.name, '');
  assert.deepEqual(dirty.hotspot, { x: 31, y: 0 });
  assert.equal(dirty.frames[0].duration, MIN_DURATION);
});
