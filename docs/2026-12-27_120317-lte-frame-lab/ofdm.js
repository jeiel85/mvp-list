// 변조(QPSK/16QAM/64QAM) 비트-심볼 사상, FFT, OFDM 심볼 계산을 담당하는 순수 함수 모음.
import {
  NUM_RBS, SUBCARRIERS_PER_RB, channelIdAt,
} from './logic.js';

export const TONE_COUNT = NUM_RBS * SUBCARRIERS_PER_RB; // 300
export const FFT_SIZE = 512;

export const MOD_SCHEMES = Object.freeze({
  QPSK: Object.freeze({
    id: 'QPSK', bitsPerSymbol: 2, norm: Math.SQRT1_2,
    desc: '위상 4가지(90° 간격). 한 심볼에 2비트, 잡음에 가장 강합니다.',
  }),
  '16QAM': Object.freeze({
    id: '16QAM', bitsPerSymbol: 4, norm: 1 / Math.sqrt(10),
    desc: '진폭·위상 16가지. 한 심볼에 4비트, QPSK보다 빠르지만 잡음에 민감합니다.',
  }),
  '64QAM': Object.freeze({
    id: '64QAM', bitsPerSymbol: 6, norm: 1 / Math.sqrt(42),
    desc: '진폭·위상 64가지. 한 심볼에 6비트, 가장 빠르지만 셀 경계에서는 오류가 쉽습니다.',
  }),
});

export function getScheme(modId) {
  const scheme = MOD_SCHEMES[modId];
  if (!scheme) throw new Error(`지원하지 않는 변조 방식입니다: ${modId}`);
  return scheme;
}

export function validateBits(bits, modId) {
  const scheme = getScheme(modId);
  if (typeof bits !== 'string' || bits.length === 0) {
    return { ok: false, error: '변조할 비트를 입력해 주세요.' };
  }
  if (!/^[01]+$/.test(bits)) {
    return { ok: false, error: '0과 1만 입력할 수 있습니다.' };
  }
  if (bits.length !== scheme.bitsPerSymbol) {
    return {
      ok: false,
      error: `${modId}는 ${scheme.bitsPerSymbol}비트가 필요합니다. 지금은 ${bits.length}비트입니다.`,
    };
  }
  return { ok: true, error: '' };
}

// 3GPP TS 36.211 7.1.3의 비트 사상 규칙을 따른다.
// 짝수 번째 비트 b0,b2,b4가 I(동상), 홀수 번째 b1,b3,b5가 Q(직교)를 정한다.
export function bitsToSymbol(bits, modId) {
  const scheme = getScheme(modId);
  const checked = validateBits(bits, modId);
  if (!checked.ok) throw new Error(checked.error);
  const b = (i) => bits.charCodeAt(i) - 48;
  let i;
  let q;
  if (modId === 'QPSK') {
    i = (1 - 2 * b(0)) * scheme.norm;
    q = (1 - 2 * b(1)) * scheme.norm;
  } else if (modId === '16QAM') {
    i = (1 - 2 * b(0)) * (2 - (1 - 2 * b(2))) * scheme.norm;
    q = (1 - 2 * b(1)) * (2 - (1 - 2 * b(3))) * scheme.norm;
  } else {
    i = (1 - 2 * b(0)) * (4 - (1 - 2 * b(2)) * (2 - (1 - 2 * b(4)))) * scheme.norm;
    q = (1 - 2 * b(1)) * (4 - (1 - 2 * b(3)) * (2 - (1 - 2 * b(5)))) * scheme.norm;
  }
  return {
    bits,
    index: parseInt(bits, 2),
    i,
    q,
    amplitude: Math.hypot(i, q),
    phaseDeg: (Math.atan2(q, i) * 180) / Math.PI,
  };
}

export function symbolToBits(index, modId) {
  const scheme = getScheme(modId);
  const count = 2 ** scheme.bitsPerSymbol;
  if (!Number.isInteger(index) || index < 0 || index >= count) {
    throw new RangeError(`심볼 인덱스는 0~${count - 1} 사이의 정수여야 합니다.`);
  }
  return index.toString(2).padStart(scheme.bitsPerSymbol, '0');
}

export function constellation(modId) {
  const scheme = getScheme(modId);
  const count = 2 ** scheme.bitsPerSymbol;
  const points = [];
  for (let index = 0; index < count; index++) {
    points.push(bitsToSymbol(symbolToBits(index, modId), modId));
  }
  return points;
}

export function modulateBits(bits, modId) {
  const scheme = getScheme(modId);
  if (typeof bits !== 'string' || bits.length === 0 || !/^[01]+$/.test(bits)) {
    throw new Error('0과 1로 된 비트열을 입력해 주세요.');
  }
  if (bits.length % scheme.bitsPerSymbol !== 0) {
    throw new Error(`${modId}는 비트 수가 ${scheme.bitsPerSymbol}의 배수여야 합니다.`);
  }
  const out = [];
  for (let pos = 0; pos < bits.length; pos += scheme.bitsPerSymbol) {
    out.push(bitsToSymbol(bits.slice(pos, pos + scheme.bitsPerSymbol), modId));
  }
  return out;
}

// 자원 요소마다 다른 비트열을 만들기 위한 결정적 난수(같은 입력 → 같은 파형).
export function pseudoBits(seed, count) {
  let state = (seed >>> 0) || 1;
  let out = '';
  for (let k = 0; k < count; k++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    out += ((state >>> 16) & 1) === 1 ? '1' : '0';
  }
  return out;
}

function seedFor(subframe, symbol, rb, tone, channelId) {
  let h = 2166136261 ^ Math.imul(subframe + 1, 0x9e3779b1);
  h = Math.imul(h ^ (symbol + 1), 16777619);
  h = Math.imul(h ^ (rb + 1), 16777619);
  h = Math.imul(h ^ (tone + 1), 16777619);
  h = Math.imul(h ^ channelId.charCodeAt(0), 16777619);
  return h >>> 0;
}

// 제자리(in-place) radix-2 FFT. inverse=true이면 IFFT(1/N 정규화 포함).
export function fft(re, im, inverse = false) {
  const n = re.length;
  if (n !== im.length || n === 0 || (n & (n - 1)) !== 0) {
    throw new Error('FFT 크기는 0이 아닌 2의 거듭제곱이어야 합니다.');
  }
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = ((inverse ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(angle);
    const wi = Math.sin(angle);
    const half = len >> 1;
    for (let start = 0; start < n; start += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < half; k++) {
        const a = start + k;
        const b = a + half;
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
        const nextCr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nextCr;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }
  return { re, im };
}

// 현재 격자의 (subframe, symbol) 열을 실제 OFDM 심볼 하나로 합성한다.
// 부반송파 k(0~299)는 FFT bin k+1에 싣고, DC(bin 0)는 비운다.
export function ofdmSymbol(grid, subframe, symbol, modId) {
  const scheme = getScheme(modId);
  const re = new Float64Array(FFT_SIZE);
  const im = new Float64Array(FFT_SIZE);
  const occupancy = new Array(TONE_COUNT).fill(null);
  let allocatedSubcarriers = 0;
  let allocatedBits = 0;
  for (let rb = 0; rb < NUM_RBS; rb++) {
    const channelId = channelIdAt(grid, subframe, symbol, rb);
    if (!channelId) continue;
    for (let tone = 0; tone < SUBCARRIERS_PER_RB; tone++) {
      const sc = rb * SUBCARRIERS_PER_RB + tone;
      const bits = pseudoBits(seedFor(subframe, symbol, rb, tone, channelId), scheme.bitsPerSymbol);
      const point = bitsToSymbol(bits, modId);
      re[sc + 1] = point.i;
      im[sc + 1] = point.q;
      occupancy[sc] = channelId;
      allocatedSubcarriers++;
      allocatedBits += scheme.bitsPerSymbol;
    }
  }
  fft(re, im, true);
  const time = Float64Array.from(re);
  const envelope = new Float64Array(FFT_SIZE);
  let peak = 0;
  for (let n = 0; n < FFT_SIZE; n++) {
    envelope[n] = Math.hypot(re[n], im[n]);
    if (Math.abs(time[n]) > peak) peak = Math.abs(time[n]);
  }
  const fre = Float64Array.from(re);
  const fim = Float64Array.from(im);
  fft(fre, fim, false);
  const spectrum = new Float64Array(TONE_COUNT);
  for (let sc = 0; sc < TONE_COUNT; sc++) {
    spectrum[sc] = Math.hypot(fre[sc + 1], fim[sc + 1]);
  }
  return {
    size: FFT_SIZE,
    modId,
    subframe,
    symbol,
    time,
    envelope,
    peak,
    spectrum,
    occupancy,
    allocatedSubcarriers,
    totalSubcarriers: TONE_COUNT,
    allocatedBits,
    utilization: allocatedSubcarriers / TONE_COUNT,
  };
}
