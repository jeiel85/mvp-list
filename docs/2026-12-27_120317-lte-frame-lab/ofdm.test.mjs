import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyGrid, paintRect } from './logic.js';
import {
  MOD_SCHEMES, FFT_SIZE, TONE_COUNT, bitsToSymbol, symbolToBits,
  validateBits, constellation, modulateBits, pseudoBits, fft, ofdmSymbol,
} from './ofdm.js';

const near = (actual, expected, eps = 1e-9) => {
  assert.ok(Math.abs(actual - expected) <= eps, `${actual} !== ${expected}`);
};
const S2 = Math.SQRT1_2;

test('비트 검증 메시지', () => {
  assert.equal(validateBits('00', 'QPSK').ok, true);
  assert.match(validateBits('', 'QPSK').error, /입력/);
  assert.match(validateBits('0', 'QPSK').error, /2비트/);
  assert.match(validateBits('01', '16QAM').error, /4비트/);
  assert.match(validateBits('000000', '16QAM').error, /4비트/);
  assert.match(validateBits('2', 'QPSK').error, /0과 1/);
  assert.match(validateBits('0000x0', '64QAM').error, /0과 1/);
  assert.equal(validateBits('101010', '64QAM').ok, true);
});

test('QPSK 비트-심볼 사상', () => {
  const cases = [
    ['00', S2, S2],
    ['01', S2, -S2],
    ['10', -S2, S2],
    ['11', -S2, -S2],
  ];
  for (const [bits, i, q] of cases) {
    const point = bitsToSymbol(bits, 'QPSK');
    near(point.i, i);
    near(point.q, q);
    assert.equal(point.bits, bits);
    assert.equal(point.index, parseInt(bits, 2));
    near(point.amplitude, 1);
  }
  near(bitsToSymbol('00', 'QPSK').phaseDeg, 45);
  near(bitsToSymbol('01', 'QPSK').phaseDeg, -45);
  assert.throws(() => bitsToSymbol('0', 'QPSK'), /2비트/);
});

test('16QAM 사상과 정규화', () => {
  const n = 1 / Math.sqrt(10);
  near(bitsToSymbol('0000', '16QAM').i, n);
  near(bitsToSymbol('0000', '16QAM').q, n);
  near(bitsToSymbol('0010', '16QAM').i, 3 * n);
  near(bitsToSymbol('0010', '16QAM').q, n);
  near(bitsToSymbol('1000', '16QAM').i, -n);
  near(bitsToSymbol('1000', '16QAM').q, n);
  near(bitsToSymbol('1111', '16QAM').i, -3 * n);
  near(bitsToSymbol('1111', '16QAM').q, -3 * n);
  const points = constellation('16QAM');
  assert.equal(points.length, 16);
  assert.equal(new Set(points.map((p) => `${p.i.toFixed(9)},${p.q.toFixed(9)}`)).size, 16);
  const levels = new Set(points.map((p) => Math.abs(p.i).toFixed(6)));
  assert.deepEqual([...levels].sort(), [1, 3].map((v) => (v * n).toFixed(6)).sort());
});

test('64QAM 사상과 정규화', () => {
  const n = 1 / Math.sqrt(42);
  const inner = bitsToSymbol('000000', '64QAM');
  near(inner.i, 3 * n);
  near(inner.q, 3 * n);
  near(bitsToSymbol('000010', '64QAM').i, n);
  near(bitsToSymbol('000010', '64QAM').q, 3 * n);
  const mixed = bitsToSymbol('010101', '64QAM');
  near(mixed.i, 3 * n);
  near(mixed.q, -7 * n);
  const worst = bitsToSymbol('111111', '64QAM');
  near(worst.i, -7 * n);
  near(worst.q, -7 * n);
  const points = constellation('64QAM');
  assert.equal(points.length, 64);
  assert.equal(new Set(points.map((p) => `${p.i.toFixed(9)},${p.q.toFixed(9)}`)).size, 64);
  const levels = new Set(points.map((p) => Math.abs(p.i).toFixed(6)));
  assert.equal(levels.size, 4);
  near(Math.max(...points.map((p) => p.amplitude)), 7 * n * Math.SQRT2);
});

test('세 변조의 평균 심볼 전력은 1이다', () => {
  for (const id of Object.keys(MOD_SCHEMES)) {
    const points = constellation(id);
    assert.equal(points.length, 2 ** MOD_SCHEMES[id].bitsPerSymbol);
    const meanPower = points.reduce((sum, p) => sum + p.i * p.i + p.q * p.q, 0) / points.length;
    near(meanPower, 1, 1e-9);
  }
  assert.equal(constellation('QPSK').length, 4);
});

test('심볼 인덱스와 비트 문자열 왕복', () => {
  for (const id of Object.keys(MOD_SCHEMES)) {
    const scheme = MOD_SCHEMES[id];
    for (const point of constellation(id)) {
      assert.equal(symbolToBits(point.index, id), point.bits);
      assert.equal(bitsToSymbol(symbolToBits(point.index, id), id).index, point.index);
    }
    assert.throws(() => symbolToBits(2 ** scheme.bitsPerSymbol, id), RangeError);
    assert.throws(() => symbolToBits(-1, id), RangeError);
    assert.throws(() => symbolToBits(1.5, id), RangeError);
  }
  assert.throws(() => symbolToBits(0, '8PSK'), /지원하지 않는/);
  assert.throws(() => bitsToSymbol('00', '8PSK'), /지원하지 않는/);
});

test('연속 비트열 변조', () => {
  const symbols = modulateBits('00011011', 'QPSK');
  assert.equal(symbols.length, 4);
  assert.deepEqual(symbols.map((s) => s.bits), ['00', '01', '10', '11']);
  assert.equal(modulateBits('00000000', '16QAM').length, 2);
  assert.equal(modulateBits('0'.repeat(12), '64QAM').length, 2);
  assert.throws(() => modulateBits('000', 'QPSK'), /배수/);
  assert.throws(() => modulateBits('', 'QPSK'), /비트열/);
  assert.throws(() => modulateBits('00x0', 'QPSK'), /0과 1/);
});

test('의사 난수 비트는 결정적이다', () => {
  const a = pseudoBits(1234, 24);
  const b = pseudoBits(1234, 24);
  const c = pseudoBits(5678, 24);
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.equal(a.length, 24);
  assert.match(a, /^[01]+$/);
});

test('FFT 기본 성질과 왕복', () => {
  const impulseRe = new Float64Array(8);
  const impulseIm = new Float64Array(8);
  impulseRe[0] = 1;
  fft(impulseRe, impulseIm, false);
  for (let i = 0; i < 8; i++) {
    near(impulseRe[i], 1);
    near(impulseIm[i], 0);
  }
  const N = 16;
  const re = Float64Array.from({ length: N }, (_, i) => Math.sin(i * 0.7) + (i % 3) * 0.25);
  const im = Float64Array.from({ length: N }, (_, i) => Math.cos(i * 0.3) - (i % 2) * 0.5);
  const origRe = Float64Array.from(re);
  const origIm = Float64Array.from(im);
  fft(re, im, false);
  fft(re, im, true);
  for (let i = 0; i < N; i++) {
    near(re[i], origRe[i], 1e-9);
    near(im[i], origIm[i], 1e-9);
  }
  assert.throws(() => fft(new Float64Array(3), new Float64Array(3), false), /거듭제곱/);
  assert.throws(() => fft(new Float64Array(4), new Float64Array(5), false), /거듭제곱/);
});

test('빈 격자의 OFDM 심볼은 모두 0이다', () => {
  const grid = createEmptyGrid();
  const out = ofdmSymbol(grid, 0, 3, 'QPSK');
  assert.equal(out.size, FFT_SIZE);
  assert.equal(TONE_COUNT, 300);
  assert.equal(out.allocatedSubcarriers, 0);
  assert.equal(out.allocatedBits, 0);
  assert.equal(out.utilization, 0);
  assert.ok(out.time.every((v) => v === 0));
  assert.ok(out.spectrum.every((v) => v === 0));
  assert.ok(out.occupancy.every((v) => v === null));
  assert.equal(out.symbol, 3);
  assert.equal(out.modId, 'QPSK');
});

test('한 RB만 할당한 OFDM 심볼의 스펙트럼과 에너지', () => {
  const grid = paintRect(createEmptyGrid(), 0, 2, 2, 0, 0, 'pdcch');
  const out = ofdmSymbol(grid, 0, 2, 'QPSK');
  assert.equal(out.allocatedSubcarriers, 12);
  assert.equal(out.allocatedBits, 24);
  assert.equal(out.utilization, 12 / 300);
  near(out.peak, Math.max(...out.time.map(Math.abs)));
  for (let sc = 0; sc < TONE_COUNT; sc++) {
    if (sc < 12) {
      assert.equal(out.occupancy[sc], 'pdcch');
      near(out.spectrum[sc], 1, 1e-9);
    } else {
      assert.equal(out.occupancy[sc], null);
      near(out.spectrum[sc], 0, 1e-9);
    }
  }
  const energy = out.envelope.reduce((sum, v) => sum + v * v, 0);
  near(energy, 12 / FFT_SIZE, 1e-9);
  const again = ofdmSymbol(grid, 0, 2, 'QPSK');
  assert.deepEqual(Array.from(out.time), Array.from(again.time));
  assert.deepEqual(Array.from(out.spectrum), Array.from(again.spectrum));
  const otherColumn = ofdmSymbol(grid, 0, 3, 'QPSK');
  assert.equal(otherColumn.allocatedSubcarriers, 0);
});

test('다른 RB와 변조에서는 다른 파형이 나온다', () => {
  const base = createEmptyGrid();
  const rb0 = ofdmSymbol(paintRect(base, 1, 0, 0, 0, 0, 'pdsch'), 1, 0, '16QAM');
  const rb5 = ofdmSymbol(paintRect(base, 1, 0, 0, 5, 5, 'pdsch'), 1, 0, '16QAM');
  assert.equal(rb0.allocatedBits, 48);
  assert.equal(rb0.allocatedSubcarriers, 12);
  assert.notDeepEqual(Array.from(rb0.time), Array.from(rb5.time));
  assert.equal(rb5.occupancy[60], 'pdsch');
  assert.equal(rb0.occupancy[60], null);
  for (let sc = 60; sc < 72; sc++) {
    assert.ok(rb0.spectrum[sc] < 1e-9);
    assert.ok(rb5.spectrum[sc] > 0.3 && rb5.spectrum[sc] < 1.5);
  }
  const qam64 = ofdmSymbol(paintRect(base, 1, 0, 0, 0, 0, 'pdsch'), 1, 0, '64QAM');
  assert.equal(qam64.allocatedBits, 72);
  for (let sc = 0; sc < 12; sc++) {
    assert.ok(qam64.spectrum[sc] > 0.2 && qam64.spectrum[sc] < 1.53);
  }
  const interferenceGrid = paintRect(base, 1, 0, 0, 0, 0, 'interference');
  const pdcchGrid = paintRect(base, 1, 0, 0, 0, 0, 'pdcch');
  const interference = ofdmSymbol(interferenceGrid, 1, 0, 'QPSK');
  const pdcch = ofdmSymbol(pdcchGrid, 1, 0, 'QPSK');
  assert.equal(interference.occupancy[0], 'interference');
  assert.notDeepEqual(Array.from(interference.time), Array.from(pdcch.time));
  assert.equal(interference.allocatedSubcarriers, 12);
});
