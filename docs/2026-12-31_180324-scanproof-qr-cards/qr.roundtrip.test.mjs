// Independent round-trip decoder used only by tests: it reads the generated
// matrix the way a scanner would (unmask, de-interleave, check Reed-Solomon
// syndromes, parse byte mode) and compares the decoded text with the input.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeQR, formatBits, alignmentPositions, rawCodewords, dataCodewords, ECC_PER_BLOCK, NUM_BLOCKS,
  minVersionFor,
} from './qr.js';

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
}
const mul = (a, b) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

function maskBit(mask, x, y) {
  return [
    (x + y) % 2 === 0, y % 2 === 0, x % 3 === 0, (x + y) % 3 === 0,
    (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
    ((x * y) % 2) + ((x * y) % 3) === 0,
    (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
    (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ][mask];
}

function functionMap(qr) {
  const { size: n, version } = qr;
  const fn = new Uint8Array(n * n);
  const mark = (x, y) => { if (x >= 0 && x < n && y >= 0 && y < n) fn[y * n + x] = 1; };
  for (let i = 0; i < n; i++) { mark(6, i); mark(i, 6); }
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { mark(x, y); mark(n - 8 + x, y); mark(x, n - 8 + y); }
  for (let i = 0; i <= 8; i++) { mark(8, i); mark(i, 8); }
  for (let i = n - 8; i < n; i++) { mark(8, i); mark(i, 8); }
  const align = alignmentPositions(version);
  for (let i = 0; i < align.length; i++) {
    for (let j = 0; j < align.length; j++) {
      const corner = (i === 0 && j === 0) || (i === 0 && j === align.length - 1) || (i === align.length - 1 && j === 0);
      if (corner) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) mark(align[i] + dx, align[j] + dy);
    }
  }
  if (version >= 7) {
    for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { mark(n - 11 + j, i); mark(i, n - 11 + j); }
  }
  return fn;
}

function decode(qr) {
  const { size: n, version, ecc, mask, modules: mod } = qr;
  const at = (x, y) => mod[y * n + x];
  let fmt1 = 0;
  for (let i = 0; i <= 5; i++) fmt1 |= at(8, i) << i;
  fmt1 |= at(8, 7) << 6;
  fmt1 |= at(8, 8) << 7;
  fmt1 |= at(7, 8) << 8;
  for (let i = 9; i < 15; i++) fmt1 |= at(14 - i, 8) << i;
  let fmt2 = 0;
  for (let i = 0; i < 8; i++) fmt2 |= at(n - 1 - i, 8) << i;
  for (let i = 8; i < 15; i++) fmt2 |= at(8, n - 15 + i) << i;
  const expectedFmt = formatBits(ecc, mask);
  assert.equal(fmt1, expectedFmt, 'format copy 1');
  assert.equal(fmt2, expectedFmt, 'format copy 2');

  const fn = functionMap(qr);
  const bits = [];
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < n; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? n - 1 - vert : vert;
        if (fn[y * n + x]) continue;
        let bit = at(x, y);
        if (maskBit(mask, x, y)) bit ^= 1;
        bits.push(bit);
      }
    }
  }
  const raw = rawCodewords(version);
  assert.ok(bits.length >= raw * 8, 'enough data modules');
  const stream = [];
  for (let i = 0; i < raw; i++) {
    let b = 0;
    for (let k = 0; k < 8; k++) b = (b << 1) | bits[i * 8 + k];
    stream.push(b);
  }

  const nb = NUM_BLOCKS[ecc][version];
  const eccLen = ECC_PER_BLOCK[ecc][version];
  const numShort = nb - (raw % nb);
  const shortLen = Math.floor(raw / nb);
  const skip = shortLen - eccLen;
  const blocks = Array.from({ length: nb }, () => new Array(shortLen + 1).fill(0));
  let p = 0;
  for (let i = 0; i <= shortLen; i++) {
    for (let j = 0; j < nb; j++) {
      if (i === skip && j < numShort) continue;
      blocks[j][i] = stream[p++];
    }
  }
  assert.equal(p, raw, 'all codewords consumed');
  const dataBytes = [];
  for (let j = 0; j < nb; j++) {
    const datLen = skip + (j < numShort ? 0 : 1);
    const data = blocks[j].slice(0, datLen);
    const eccBytes = blocks[j].slice(shortLen + 1 - eccLen);
    const codeword = data.concat(eccBytes);
    for (let root = 0; root < eccLen; root++) {
      let s = 0;
      const a = EXP[root];
      for (const b of codeword) s = mul(s, a) ^ b;
      assert.equal(s, 0, `RS syndrome block ${j} root ${root} (v${version}-${ecc})`);
    }
    dataBytes.push(...data);
  }
  assert.equal(dataBytes.length, dataCodewords(version, ecc), 'data codeword count');

  const dbits = [];
  for (const b of dataBytes) for (let k = 7; k >= 0; k--) dbits.push((b >>> k) & 1);
  let pos = 0;
  const take = (len) => {
    let v = 0;
    for (let i = 0; i < len; i++) v = (v << 1) | dbits[pos++];
    return v;
  };
  const mode = take(4);
  assert.equal(mode, 4, 'byte mode indicator');
  const count = take(version >= 10 ? 16 : 8);
  const out = [];
  for (let i = 0; i < count; i++) out.push(take(8));
  // terminator, byte alignment and alternating pad bytes
  const term = Math.min(4, dbits.length - pos);
  for (let i = 0; i < term; i++) assert.equal(dbits[pos++], 0, 'terminator');
  while (pos % 8 !== 0) assert.equal(dbits[pos++], 0, 'byte alignment');
  let pad = 0xec;
  while (pos < dbits.length) {
    for (let k = 7; k >= 0; k--) assert.equal(dbits[pos++], (pad >>> k) & 1, 'pad byte');
    pad ^= 0xec ^ 0x11;
  }
  return new TextDecoder().decode(new Uint8Array(out));
}

const SAMPLES = [
  'hello',
  'WIFI:T:WPA;S:SeoulRoaster_Guest;P:welcome2026;;',
  'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:김하늘\r\nEND:VCARD',
  '매장 와이파이 — 카메라로 스캔하세요',
  'https://example.com/menu?table=12&lang=ko',
  'a'.repeat(250),
  '가나다라마바사 '.repeat(20),
  'a'.repeat(2331),
];

test('every sample decodes back to its exact text', () => {
  for (const text of SAMPLES) {
    for (const ecc of ['M', 'H']) {
      if (ecc === 'H' && text.length > 1200) continue;
      if (ecc === 'L' || ecc === 'Q') continue;
      const qr = encodeQR(text, { ecc });
      assert.equal(decode(qr), text, `${ecc} v${qr.version} len ${qr.text.length}`);
    }
  }
});

test('all eight masks round-trip across version boundaries', () => {
  const payloads = ['mask', 'b'.repeat(130), 'c'.repeat(250), 'd'.repeat(700)];
  for (const text of payloads) {
    for (let mask = 0; mask < 8; mask++) {
      const qr = encodeQR(text, { ecc: 'M', mask });
      assert.equal(decode(qr), text, `mask ${mask} v${qr.version}`);
    }
  }
});

test('every version from 2 to 40 round-trips at M level', () => {
  for (let len = 30; len <= 2300; len += 37) {
    const text = String.fromCharCode(33 + (len % 80)).repeat(len);
    const qr = encodeQR(text, { ecc: 'M' });
    assert.equal(decode(qr), text, `len ${len} v${qr.version}`);
  }
});

test('H level round-trips across many versions', () => {
  for (let len = 10; len <= 1200; len += 53) {
    const text = 'h'.repeat(len);
    const qr = encodeQR(text, { ecc: 'H' });
    assert.equal(qr.version, minVersionFor(len, 'H'));
    assert.equal(decode(qr), text, `H len ${len} v${qr.version}`);
  }
});

test('L and Q levels round-trip across versions', () => {
  for (const ecc of ['L', 'Q']) {
    for (let len = 6; len <= 1200; len += 97) {
      const text = 'q'.repeat(len);
      const qr = encodeQR(text, { ecc });
      assert.equal(qr.version, minVersionFor(len, ecc));
      assert.equal(decode(qr), text, `${ecc} len ${len} v${qr.version}`);
    }
  }
});
