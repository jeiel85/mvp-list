import test from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeQR, byteCapacity, maxPayloadBytes, minVersionFor, formatBits, versionBits,
  alignmentPositions, dataCodewords, rawCodewords, EC_LEVELS,
} from './qr.js';

test('spec tables cover versions 1-40 for all EC levels', () => {
  for (const ecc of EC_LEVELS) {
    for (let v = 1; v <= 40; v++) {
      assert.ok(byteCapacity(ecc, v) > 0, `${ecc} v${v} capacity`);
      assert.ok(dataCodewords(v, ecc) < rawCodewords(v), `${ecc} v${v} ecc room`);
    }
  }
});

test('byte capacities match the QR spec', () => {
  const expected = {
    M: { 1: 14, 2: 26, 3: 42, 4: 62, 5: 84, 6: 106, 7: 122, 8: 152, 9: 180, 10: 213, 13: 331, 40: 2331 },
    H: { 1: 7, 2: 14, 3: 24, 4: 34, 5: 44, 6: 58, 7: 64, 8: 84, 9: 98, 10: 119, 15: 220, 16: 250, 40: 1273 },
    L: { 1: 17, 10: 271, 40: 2953 },
    Q: { 1: 11, 10: 151, 40: 1663 },
  };
  for (const [ecc, versions] of Object.entries(expected)) {
    for (const [v, cap] of Object.entries(versions)) {
      assert.equal(byteCapacity(ecc, Number(v)), cap, `${ecc} v${v}`);
    }
  }
});

test('format information bits match the spec', () => {
  assert.equal(formatBits('M', 0), 0x5412);
  assert.equal(formatBits('L', 0), 0x77c4);
  assert.equal(formatBits('Q', 0), 0x355f);
  for (const ecc of EC_LEVELS) {
    for (let mask = 0; mask < 8; mask++) {
      const bits = formatBits(ecc, mask);
      assert.ok(bits >= 0 && bits < 0x8000);
    }
  }
  const f = (ecc, mask) => formatBits(ecc, mask);
  assert.notEqual(f('M', 0), f('M', 1));
  assert.notEqual(f('M', 0), f('H', 0));
});

test('version information bits match the spec', () => {
  assert.equal(versionBits(7), 0x07c94);
  assert.equal(versionBits(8), 0x085bc);
  assert.equal(versionBits(10), 0x0a4d3);
  assert.equal(versionBits(40), 0x28c69);
});

test('alignment pattern positions', () => {
  assert.deepEqual(alignmentPositions(1), []);
  assert.deepEqual(alignmentPositions(2), [6, 18]);
  assert.deepEqual(alignmentPositions(7), [6, 22, 38]);
  assert.deepEqual(alignmentPositions(32), [6, 34, 60, 86, 112, 138]);
  assert.equal(alignmentPositions(40).length, 7);
  assert.equal(alignmentPositions(40).at(-1), 170);
});

test('short text picks version 1 and draws finder patterns', () => {
  const qr = encodeQR('hello', { ecc: 'M' });
  assert.equal(qr.version, 1);
  assert.equal(qr.size, 21);
  assert.equal(qr.bytes, 5);
  const at = (x, y) => qr.modules[y * qr.size + x];
  const finderRows = [
    '1111111', '1000001', '1011101', '1011101', '1011101', '1000001', '1111111',
  ];
  for (let y = 0; y < 7; y++) {
    for (let x = 0; x < 7; x++) assert.equal(at(x, y), Number(finderRows[y][x]), `TL ${x},${y}`);
    for (let x = 0; x < 7; x++) {
      assert.equal(at(qr.size - 7 + x, y), Number(finderRows[y][x]), `TR ${x},${y}`);
      assert.equal(at(x, qr.size - 7 + y), Number(finderRows[y][x]), `BL ${x},${y}`);
    }
  }
  for (let i = 0; i < 8; i++) {
    assert.equal(at(7, i), 0, 'separator around top-left');
    assert.equal(at(i, 7), 0, 'separator around top-left');
  }
  for (let i = 8; i < qr.size - 8; i++) {
    assert.equal(at(i, 6), i % 2 === 0 ? 1 : 0, 'horizontal timing');
    assert.equal(at(6, i), i % 2 === 0 ? 1 : 0, 'vertical timing');
  }
});

test('format info stored in the matrix matches the chosen mask', () => {
  const qr = encodeQR('https://example.com/scan', { ecc: 'H' });
  const at = (x, y) => qr.modules[y * qr.size + x];
  let bits = 0;
  for (let i = 0; i <= 5; i++) bits |= at(8, i) << i;
  bits |= at(8, 7) << 6;
  bits |= at(8, 8) << 7;
  bits |= at(7, 8) << 8;
  for (let i = 9; i < 15; i++) bits |= at(14 - i, 8) << i;
  assert.equal(bits, formatBits('H', qr.mask));
  let copy = 0;
  for (let i = 0; i < 8; i++) copy |= at(qr.size - 1 - i, 8) << i;
  for (let i = 8; i < 15; i++) copy |= at(8, qr.size - 15 + i) << i;
  assert.equal(copy, formatBits('H', qr.mask));
  assert.equal(at(8, qr.size - 8), 1, 'dark module');
});

test('version 7+ stores version information', () => {
  const qr = encodeQR('a'.repeat(130), { ecc: 'H' });
  assert.ok(qr.version >= 7);
  const at = (x, y) => qr.modules[y * qr.size + x];
  let bits = 0;
  const expected = versionBits(qr.version);
  assert.ok(qr.version >= 7 && qr.version <= 40);
  for (let i = 0; i < 18; i++) {
    const a = qr.size - 11 + (i % 3);
    const b = Math.floor(i / 3);
    assert.equal(at(a, b), (expected >>> i) & 1, `version info ${i}`);
    assert.equal(at(b, a), (expected >>> i) & 1, `version info mirrored ${i}`);
  }
});

test('about 250 bytes fit at M and H (H needs version 16)', () => {
  const payload = 'a'.repeat(250);
  const qrM = encodeQR(payload, { ecc: 'M' });
  assert.equal(qrM.version, 11);
  assert.ok(qrM.size >= 61);
  assert.equal(qrM.bytes, 250);
  const qrH = encodeQR(payload, { ecc: 'H' });
  assert.equal(qrH.version, 16);
  assert.equal(maxPayloadBytes('M'), 2331);
  assert.equal(minVersionFor(250, 'H'), 16);
  assert.equal(minVersionFor(251, 'H'), 17);
});

test('Korean text is encoded as UTF-8 bytes', () => {
  const qr = encodeQR('매장 와이파이', { ecc: 'M' });
  assert.equal(qr.bytes, new TextEncoder().encode('매장 와이파이').length);
  assert.equal(qr.text, '매장 와이파이');
});

test('oversized and empty payloads are rejected with Korean messages', () => {
  assert.throws(() => encodeQR('a'.repeat(2400), { ecc: 'M' }), /너무 깁니다/);
  assert.throws(() => encodeQR('', { ecc: 'M' }), /비어 있습니다/);
  assert.throws(() => encodeQR('x', { ecc: 'Z' }), /오류 정정/);
  assert.doesNotThrow(() => encodeQR('a'.repeat(2331), { ecc: 'M' }));
});

test('forced mask is respected and all masks produce valid format info', () => {
  for (let mask = 0; mask < 8; mask++) {
    const qr = encodeQR('mask test', { ecc: 'Q', mask });
    assert.equal(qr.mask, mask);
    let bits = 0;
    const at = (x, y) => qr.modules[y * qr.size + x];
    for (let i = 0; i <= 5; i++) bits |= at(8, i) << i;
    bits |= at(8, 7) << 6;
    bits |= at(8, 8) << 7;
    bits |= at(7, 8) << 8;
    for (let i = 9; i < 15; i++) bits |= at(14 - i, 8) << i;
    assert.equal(bits, formatBits('Q', mask));
  }
});

test('encoding is deterministic', () => {
  const a = encodeQR('deterministic?', { ecc: 'M' });
  const b = encodeQR('deterministic?', { ecc: 'M' });
  assert.equal(a.mask, b.mask);
  assert.deepEqual([...a.modules], [...b.modules]);
});
