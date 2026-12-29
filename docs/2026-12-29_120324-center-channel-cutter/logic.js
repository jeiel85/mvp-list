// logic.js — 오디오 처리(DSP), WAV 인코딩, 파형/시간 표시를 담당하는 순수 함수 모음.
// DOM, Web Audio API, 저장소를 전혀 쓰지 않으므로 node:test에서 그대로 검증한다.

export const SETTING_KEYS = Object.freeze(['centerDb', 'sideDb', 'outDb', 'lowDb', 'midDb', 'highDb']);

export const LIMITS = Object.freeze({
  centerDb: Object.freeze([-40, 12]),
  sideDb: Object.freeze([-40, 12]),
  outDb: Object.freeze([-12, 12]),
  lowDb: Object.freeze([-12, 12]),
  midDb: Object.freeze([-12, 12]),
  highDb: Object.freeze([-12, 12]),
});

export const DEFAULT_SETTINGS = Object.freeze({
  centerDb: 0,
  sideDb: 0,
  outDb: 0,
  lowDb: 0,
  midDb: 0,
  highDb: 0,
});

// 3밴드 EQ: 저역 셸프 200Hz, 중역 피킹 1kHz, 고역 셸프 4kHz.
export const EQ_BANDS = Object.freeze([
  Object.freeze({ key: 'lowDb', type: 'lowshelf', freq: 200, q: Math.SQRT1_2 }),
  Object.freeze({ key: 'midDb', type: 'peaking', freq: 1000, q: 1 }),
  Object.freeze({ key: 'highDb', type: 'highshelf', freq: 4000, q: Math.SQRT1_2 }),
]);

export function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return n < min ? min : n > max ? max : n;
}

export function dbToGain(db) {
  const n = Number(db);
  return Math.pow(10, (Number.isFinite(n) ? n : 0) / 20);
}

// 저장소나 입력에서 온 값이 이상해도 항상 쓸 수 있는 설정 객체로 바꾼다.
export function sanitizeSettings(raw) {
  const clean = { ...DEFAULT_SETTINGS };
  if (!raw || typeof raw !== 'object') return clean;
  for (const key of SETTING_KEYS) {
    const n = Number(raw[key]);
    if (!Number.isFinite(n)) continue;
    const [min, max] = LIMITS[key];
    clean[key] = Math.round(clamp(n, min, max) * 10) / 10;
  }
  return clean;
}

export function sameSettings(a, b) {
  const x = sanitizeSettings(a);
  const y = sanitizeSettings(b);
  return SETTING_KEYS.every((key) => x[key] === y[key]);
}

// RBJ Audio EQ Cookbook 계수. 반환값은 a0로 정규화된 biquad 계수다.
export function biquadCoeffs(type, freq, gainDb, sampleRate, q = 1) {
  const sr = Number(sampleRate) > 0 ? Number(sampleRate) : 44100;
  const safeFreq = clamp(freq, 10, sr * 0.45);
  const safeQ = clamp(q, 0.1, 20);
  const gain = Number.isFinite(Number(gainDb)) ? Number(gainDb) : 0;
  const A = Math.pow(10, gain / 40);
  const w0 = (2 * Math.PI * safeFreq) / sr;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  const alpha = sin / (2 * safeQ);
  let b0, b1, b2, a0, a1, a2;

  if (type === 'lowshelf') {
    const k = 2 * Math.sqrt(A) * alpha;
    b0 = A * ((A + 1) - (A - 1) * cos + k);
    b1 = 2 * A * ((A - 1) - (A + 1) * cos);
    b2 = A * ((A + 1) - (A - 1) * cos - k);
    a0 = (A + 1) + (A - 1) * cos + k;
    a1 = -2 * ((A - 1) + (A + 1) * cos);
    a2 = (A + 1) + (A - 1) * cos - k;
  } else if (type === 'highshelf') {
    const k = 2 * Math.sqrt(A) * alpha;
    b0 = A * ((A + 1) + (A - 1) * cos + k);
    b1 = -2 * A * ((A - 1) + (A + 1) * cos);
    b2 = A * ((A + 1) + (A - 1) * cos - k);
    a0 = (A + 1) - (A - 1) * cos + k;
    a1 = 2 * ((A - 1) - (A + 1) * cos);
    a2 = (A + 1) - (A - 1) * cos - k;
  } else {
    b0 = 1 + alpha * A;
    b1 = -2 * cos;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a1 = -2 * cos;
    a2 = 1 - alpha / A;
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

// 게인이 0인 밴드는 건너뛴다.
export function createEqChain(rawSettings, sampleRate) {
  const settings = sanitizeSettings(rawSettings);
  const sr = Number(sampleRate) > 0 ? Number(sampleRate) : 44100;
  const chain = [];
  for (const band of EQ_BANDS) {
    const gain = settings[band.key];
    if (Math.abs(gain) < 0.05) continue;
    chain.push(biquadCoeffs(band.type, band.freq, gain, sr, band.q));
  }
  return chain;
}

/**
 * 미드/사이드 밸런스 + 3밴드 EQ + 출력 게인을 한 번에 적용한다.
 * M = (L+R)/2, S = (L-R)/2, L' = cg*M + sg*S, R' = cg*M - sg*S (이후 EQ, 출력 게인, 클리핑).
 * range로 구간만 처리할 수 있고, 필터 워밍업을 위해 구간 앞 0.25초를 미리 흘려보낸다.
 * out에 같은 길이의 left/right 배열을 넘기면 그 버퍼를 재사용한다.
 */
export function processStereo(left, right, sampleRate, rawSettings, range = {}, out = null) {
  const settings = sanitizeSettings(rawSettings);
  const sr = Number(sampleRate) > 0 ? Number(sampleRate) : 44100;
  const total = Math.min(left ? left.length : 0, right ? right.length : 0);
  const start = clamp(Math.floor(Number(range.start) || 0), 0, total);
  const rawEnd = range.end == null ? total : Math.floor(Number(range.end));
  const end = clamp(Number.isFinite(rawEnd) ? rawEnd : total, start, total);
  const outLen = end - start;
  const outL = out && out.left && out.left.length === outLen ? out.left : new Float32Array(outLen);
  const outR = out && out.right && out.right.length === outLen ? out.right : new Float32Array(outLen);
  if (outLen === 0) return { left: outL, right: outR };

  const preRoll = Math.min(start, Math.max(2048, Math.round(sr * 0.25)));
  const chain = createEqChain(settings, sr);
  const filters = chain.length;
  const stateL = new Float64Array(filters * 4);
  const stateR = new Float64Array(filters * 4);
  const center = dbToGain(settings.centerDb);
  const side = dbToGain(settings.sideDb);
  const output = dbToGain(settings.outDb);

  for (let i = start - preRoll; i < end; i++) {
    const mid = (left[i] + right[i]) * 0.5;
    const diff = (left[i] - right[i]) * 0.5;
    let yl = (center * mid + side * diff) * output;
    let yr = (center * mid - side * diff) * output;
    for (let f = 0; f < filters; f++) {
      const c = chain[f];
      const o = f * 4;
      // state = [x1, x2, y1, y2] (Direct Form I)
      let x1 = stateL[o], x2 = stateL[o + 1], y1 = stateL[o + 2], y2 = stateL[o + 3];
      const nyL = c.b0 * yl + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
      stateL[o + 1] = x1; stateL[o] = yl; stateL[o + 3] = y1; stateL[o + 2] = nyL;
      yl = nyL;
      x1 = stateR[o]; x2 = stateR[o + 1]; y1 = stateR[o + 2]; y2 = stateR[o + 3];
      const nyR = c.b0 * yr + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
      stateR[o + 1] = x1; stateR[o] = yr; stateR[o + 3] = y1; stateR[o + 2] = nyR;
      yr = nyR;
    }
    if (i >= start) {
      const k = i - start;
      outL[k] = yl > 1 ? 1 : yl < -1 ? -1 : yl;
      outR[k] = yr > 1 ? 1 : yr < -1 ? -1 : yr;
    }
  }
  return { left: outL, right: outR };
}

// 파형 표시용 피크(0..1) 배열. 각 버킷은 해당 구간의 최대 |L|, |R| 값이다.
export function computePeaks(left, right, buckets = 360) {
  const total = Math.min(left ? left.length : 0, right ? right.length : 0);
  const count = Math.max(1, Math.floor(Number(buckets) || 1));
  const peaks = new Float32Array(count);
  if (total === 0) return peaks;
  for (let b = 0; b < count; b++) {
    const from = Math.floor((b * total) / count);
    const to = Math.min(total, Math.max(from + 1, Math.floor(((b + 1) * total) / count)));
    let peak = 0;
    for (let i = from; i < to; i++) {
      const a = Math.abs(left[i]);
      const c = Math.abs(right[i]);
      if (a > peak) peak = a;
      if (c > peak) peak = c;
    }
    peaks[b] = peak > 1 ? 1 : peak;
  }
  return peaks;
}

export function peakLevel(peaks) {
  let max = 0;
  if (!peaks) return max;
  for (let i = 0; i < peaks.length; i++) if (peaks[i] > max) max = peaks[i];
  return max;
}

function writeAscii(view, offset, text) {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

function toPcm16(value) {
  const v = clamp(value, -1, 1);
  return Math.round(v < 0 ? v * 32768 : v * 32767);
}

// 16-bit PCM 스테레오 RIFF/WAVE 파일 바이트를 만든다.
export function encodeWav(left, right, sampleRate) {
  const frames = Math.min(left ? left.length : 0, right ? right.length : 0);
  const sr = Math.max(1, Math.round(Number(sampleRate) || 44100));
  const channels = 2;
  const bits = 16;
  const blockAlign = channels * bits / 8;
  const dataSize = frames * blockAlign;
  const bytes = new Uint8Array(44 + dataSize);
  const view = new DataView(bytes.buffer);
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bits, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);
  let offset = 44;
  for (let i = 0; i < frames; i++) {
    view.setInt16(offset, toPcm16(left[i]), true);
    view.setInt16(offset + 2, toPcm16(right[i]), true);
    offset += 4;
  }
  return bytes;
}

export function formatTime(seconds) {
  const n = Number(seconds);
  const total = Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function wavFileName(name, limited) {
  const base = String(name == null ? '' : name)
    .replace(/\.[^.]+$/, '')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return `${base || 'practice'}${limited ? '_preview' : '_center'}.wav`;
}
