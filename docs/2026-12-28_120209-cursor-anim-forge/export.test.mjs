import test from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeCur, encodeAni, msToJiffies, encodePng, encodeSpriteSheet, buildSpriteSheet,
  zlibStore, crc32, adler32,
} from './export.js';
import { createBlankFrame, paintLine, PALETTE } from './logic.js';

const ascii = (bytes, start, len) => String.fromCharCode(...bytes.slice(start, start + len));
const u16 = (bytes, o) => bytes[o] | (bytes[o + 1] << 8);
const u32 = (bytes, o) => (bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16) | (bytes[o + 3] << 24)) >>> 0;
const u32be = (bytes, o) => ((bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0;

function inflateStored(z) {
  assert.equal(z[0], 0x78);
  assert.equal(z[1], 0x01);
  let o = 2;
  let final = false;
  const parts = [];
  while (!final) {
    const header = z[o++];
    final = (header & 1) === 1;
    assert.equal((header >> 1) & 3, 0);
    const len = z[o] | (z[o + 1] << 8);
    const nlen = z[o + 2] | (z[o + 3] << 8);
    o += 4;
    assert.equal(len ^ 0xffff, nlen);
    for (const b of z.slice(o, o + len)) parts.push(b);
    o += len;
  }
  const raw = Uint8Array.from(parts);
  assert.equal(u32be(z, o), adler32(raw));
  assert.equal(o + 4, z.length);
  return raw;
}

function parsePng(png) {
  assert.deepEqual(Array.from(png.slice(0, 8)), [137, 80, 78, 71, 13, 10, 26, 10]);
  const chunks = [];
  let o = 8;
  while (o < png.length) {
    const len = u32be(png, o);
    const type = ascii(png, o + 4, 4);
    const typeAndData = png.slice(o + 4, o + 8 + len);
    assert.equal(u32be(png, o + 8 + len), crc32(typeAndData));
    chunks.push({ type, data: png.slice(o + 8, o + 8 + len) });
    o += 12 + len;
  }
  assert.equal(o, png.length);
  return chunks;
}

test('encodeCur writes a Windows cursor container with hotspot and 32-bit DIB', () => {
  let pixels = createBlankFrame(32);
  pixels = paintLine(pixels, 0, 0, 0, 0, 1, false, 32);
  pixels = paintLine(pixels, 5, 10, 5, 10, 3, false, 32);
  const cur = encodeCur(pixels, 32, { x: 5, y: 10 });
  assert.equal(cur.length, 22 + 40 + 4096 + 128);

  assert.equal(u16(cur, 0), 0);
  assert.equal(u16(cur, 2), 2);
  assert.equal(u16(cur, 4), 1);
  assert.equal(cur[6], 32);
  assert.equal(cur[7], 32);
  assert.equal(cur[8], 0);
  assert.equal(cur[9], 0);
  assert.equal(u16(cur, 10), 5);
  assert.equal(u16(cur, 12), 10);
  assert.equal(u32(cur, 14), cur.length - 22);
  assert.equal(u32(cur, 18), 22);

  assert.equal(u32(cur, 22), 40);
  assert.equal(u32(cur, 26), 32);
  assert.equal(u32(cur, 30), 64);
  assert.equal(u16(cur, 34), 1);
  assert.equal(u16(cur, 36), 32);
  assert.equal(u32(cur, 38), 0);
  assert.equal(u32(cur, 42), 4096 + 128);
  assert.equal(u32(cur, 50), 0);

  const xor = 62;
  assert.deepEqual(Array.from(cur.slice(xor + 31 * 128, xor + 31 * 128 + 4)), [255, 255, 255, 255]);
  assert.deepEqual(Array.from(cur.slice(xor + 30 * 128, xor + 30 * 128 + 4)), [0, 0, 0, 0]);
  const bgra = PALETTE[3].rgb.slice().reverse().concat(255);
  assert.deepEqual(Array.from(cur.slice(xor + 21 * 128 + 20, xor + 21 * 128 + 24)), bgra);

  const and = xor + 4096;
  assert.equal(cur[and + 21 * 4], 0xfb);
  assert.equal(cur[and + 31 * 4], 0x7f);
  assert.equal(cur[and + 30 * 4], 0xff);
});

test('encodeCur supports 48px frames and clamps the hotspot', () => {
  const pixels = createBlankFrame(48);
  const cur = encodeCur(pixels, 48, { x: 99, y: -4 });
  assert.equal(cur.length, 22 + 40 + 9216 + 384);
  assert.equal(cur[6], 48);
  assert.equal(cur[7], 48);
  assert.equal(u16(cur, 10), 47);
  assert.equal(u16(cur, 12), 0);
  assert.equal(u32(cur, 30), 96);
  assert.equal(u32(cur, 42), 9216 + 384);
  assert.equal(cur[62 + 3], 0);
  assert.equal(cur[62 + 9216], 0xff);
  assert.throws(() => encodeCur(createBlankFrame(32), 48, { x: 0, y: 0 }), /길이/);
  assert.throws(() => encodeCur(null, 32, { x: 0, y: 0 }), /길이/);
});

test('msToJiffies converts milliseconds to 1/60s units', () => {
  assert.equal(msToJiffies(20), 1);
  assert.equal(msToJiffies(100), 6);
  assert.equal(msToJiffies(1000), 60);
  assert.equal(msToJiffies(5000), 300);
  assert.equal(msToJiffies(0), 1);
  assert.equal(msToJiffies(NaN), 7);
});

test('encodeAni writes RIFF ACON with anih, rate and one icon chunk per frame', () => {
  const f0 = paintLine(createBlankFrame(32), 1, 1, 1, 1, 1, false, 32);
  const f1 = paintLine(createBlankFrame(32), 2, 2, 2, 2, 3, false, 32);
  const frames = [{ pixels: f0, duration: 100 }, { pixels: f1, duration: 200 }];
  const hotspot = { x: 2, y: 3 };
  const ani = encodeAni(frames, 32, hotspot);

  assert.equal(ascii(ani, 0, 4), 'RIFF');
  assert.equal(u32(ani, 4), ani.length - 8);
  assert.equal(ascii(ani, 8, 4), 'ACON');

  assert.equal(ascii(ani, 12, 4), 'anih');
  assert.equal(u32(ani, 16), 36);
  assert.equal(u32(ani, 20), 36);
  assert.equal(u32(ani, 24), 2);
  assert.equal(u32(ani, 28), 2);
  assert.equal(u32(ani, 32), 32);
  assert.equal(u32(ani, 36), 32);
  assert.equal(u32(ani, 40), 32);
  assert.equal(u32(ani, 44), 1);
  assert.equal(u32(ani, 48), 10);
  assert.equal(u32(ani, 52), 1);

  assert.equal(ascii(ani, 56, 4), 'rate');
  assert.equal(u32(ani, 60), 8);
  assert.equal(u32(ani, 64), 6);
  assert.equal(u32(ani, 68), 12);

  assert.equal(ascii(ani, 72, 4), 'LIST');
  const listSize = u32(ani, 76);
  assert.equal(listSize, 4 + 2 * (8 + encodeCur(f0, 32, hotspot).length));
  assert.equal(ani.length, 80 + listSize);
  assert.equal(ascii(ani, 80, 4), 'fram');

  const cur0 = encodeCur(f0, 32, hotspot);
  assert.equal(ascii(ani, 84, 4), 'icon');
  assert.equal(u32(ani, 88), cur0.length);
  assert.deepEqual(Array.from(ani.slice(92, 92 + cur0.length)), Array.from(cur0));
  const second = 92 + cur0.length;
  const cur1 = encodeCur(f1, 32, hotspot);
  assert.equal(ascii(ani, second, 4), 'icon');
  assert.equal(u32(ani, second + 4), cur1.length);
  assert.deepEqual(Array.from(ani.slice(second + 8, second + 8 + cur1.length)), Array.from(cur1));
  assert.equal(second + 8 + cur1.length, ani.length);

  assert.throws(() => encodeAni([], 32, hotspot), /프레임이 없어요/);
});

test('zlibStore emits valid stored deflate blocks for large inputs', () => {
  const raw = new Uint8Array(70000);
  for (let i = 0; i < raw.length; i++) raw[i] = (i * 31) & 255;
  const z = zlibStore(raw);
  assert.ok(z.length > raw.length);
  assert.ok(inflateStored(z).every((b, i) => b === raw[i]));
  const empty = zlibStore(new Uint8Array(0));
  assert.equal(empty.length, 2 + 5 + 4);
  assert.equal(inflateStored(empty).length, 0);
});

test('encodePng writes a valid RGBA PNG that decompresses to the source pixels', () => {
  const rgba = Uint8Array.from([255, 0, 0, 255, 0, 0, 0, 0]);
  const png = encodePng(2, 1, rgba);
  const chunks = parsePng(png);
  assert.deepEqual(chunks.map((c) => c.type), ['IHDR', 'IDAT', 'IEND']);
  assert.equal(u32be(chunks[0].data, 0), 2);
  assert.equal(u32be(chunks[0].data, 4), 1);
  assert.deepEqual(Array.from(chunks[0].data.slice(8)), [8, 6, 0, 0, 0]);
  assert.equal(chunks[2].data.length, 0);
  const raw = inflateStored(chunks[1].data);
  assert.deepEqual(Array.from(raw), [0, 255, 0, 0, 255, 0, 0, 0, 0]);
  assert.throws(() => encodePng(0, 1, rgba), /크기/);
  assert.throws(() => encodePng(2, 1, Uint8Array.from([1, 2, 3])), /RGBA/);
});

test('sprite sheet lays frames out horizontally with transparent gaps preserved', () => {
  const f0 = paintLine(createBlankFrame(32), 0, 0, 0, 0, 1, false, 32);
  const f1 = paintLine(createBlankFrame(32), 1, 1, 1, 1, 3, false, 32);
  const sheet = buildSpriteSheet([{ pixels: f0 }, { pixels: f1 }], 32);
  assert.equal(sheet.width, 64);
  assert.equal(sheet.height, 32);
  assert.equal(sheet.rgba.length, 64 * 32 * 4);
  assert.deepEqual(Array.from(sheet.rgba.slice(0, 4)), [255, 255, 255, 255]);
  assert.deepEqual(Array.from(sheet.rgba.slice((1 * 64 + 1) * 4, (1 * 64 + 1) * 4 + 4)), [0, 0, 0, 0]);
  assert.deepEqual(Array.from(sheet.rgba.slice((1 * 64 + 33) * 4, (1 * 64 + 33) * 4 + 4)), [255, 93, 143, 255]);
  assert.deepEqual(Array.from(sheet.rgba.slice((0 * 64 + 32) * 4, (0 * 64 + 32) * 4 + 4)), [0, 0, 0, 0]);

  const png = encodeSpriteSheet([{ pixels: f0 }, { pixels: f1 }], 32);
  const chunks = parsePng(png);
  assert.equal(u32be(chunks[0].data, 0), 64);
  assert.equal(u32be(chunks[0].data, 4), 32);
  assert.throws(() => encodeSpriteSheet([], 32), /프레임이 없어요/);
  assert.throws(() => buildSpriteSheet([{ pixels: createBlankFrame(48) }], 32), /길이/);
});
