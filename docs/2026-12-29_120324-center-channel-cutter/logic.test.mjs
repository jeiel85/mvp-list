import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS, EQ_BANDS, LIMITS, SETTING_KEYS, biquadCoeffs, clamp, computePeaks, createEqChain, dbToGain,
  encodeWav, formatTime, peakLevel, processStereo, sameSettings, sanitizeSettings, wavFileName,
} from './logic.js';

const SR = 48000;

function sine(freq, sr, seconds, amp = 0.2, phase = 0) {
  const n = Math.round(sr * seconds);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = amp * Math.sin((2 * Math.PI * freq * i) / sr + phase);
  return out;
}

function rms(arr, from = 0, to = arr.length) {
  let sum = 0;
  for (let i = from; i < to; i++) sum += arr[i] * arr[i];
  return Math.sqrt(sum / Math.max(1, to - from));
}

function maxDiff(a, b, from = 0, to = Math.min(a.length, b.length)) {
  let worst = 0;
  for (let i = from; i < to; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]));
  return worst;
}

// 순수 톤 하나를 넣고 EQ 후 steady-state RMS 비율을 잰다.
function eqRatio(freq, eq, sr = SR) {
  const seconds = 0.5;
  const n = Math.round(sr * seconds);
  const tone = sine(freq, sr, seconds, 0.15);
  const { left } = processStereo(tone, tone, sr, { ...DEFAULT_SETTINGS, ...eq });
  const from = Math.round(n * 0.7);
  return rms(left, from, n) / rms(tone, from, n);
}

// 가운데(center)와 사이드(side) 성분을 따로 담은 스테레오 신호.
function midSideFixture(sr = SR, seconds = 1) {
  const center = sine(220, sr, seconds, 0.25);
  const side = sine(660, sr, seconds, 0.2);
  const left = new Float32Array(center.length);
  const right = new Float32Array(center.length);
  for (let i = 0; i < center.length; i++) {
    left[i] = center[i] + side[i];
    right[i] = center[i] - side[i];
  }
  return { center, side, left, right };
}

function midOf(out) {
  const res = new Float32Array(out.left.length);
  for (let i = 0; i < res.length; i++) res[i] = (out.left[i] + out.right[i]) / 2;
  return res;
}

function sideOf(out) {
  const res = new Float32Array(out.left.length);
  for (let i = 0; i < res.length; i++) res[i] = (out.left[i] - out.right[i]) / 2;
  return res;
}

test('sanitizeSettings: 잘못된 입력도 안전한 기본값으로 바꾼다', () => {
  assert.deepEqual(sanitizeSettings(null), { ...DEFAULT_SETTINGS });
  assert.deepEqual(sanitizeSettings('nope'), { ...DEFAULT_SETTINGS });
  assert.deepEqual(sanitizeSettings({ centerDb: 'abc', lowDb: NaN }), { ...DEFAULT_SETTINGS });
  assert.deepEqual(sanitizeSettings({ centerDb: -999, sideDb: 999, outDb: 4.26 }), {
    ...DEFAULT_SETTINGS, centerDb: -40, sideDb: 12, outDb: 4.3,
  });
  assert.deepEqual(sanitizeSettings({ extra: 1, highDb: '6' }), { ...DEFAULT_SETTINGS, highDb: 6 });
});

test('설정 범위와 기본값, sameSettings', () => {
  assert.equal(SETTING_KEYS.length, 6);
  assert.deepEqual([...LIMITS.centerDb], [-40, 12]);
  assert.deepEqual([...LIMITS.outDb], [-12, 12]);
  assert.equal(sameSettings({ centerDb: -40 }, { centerDb: -40, sideDb: 0 }), true);
  assert.equal(sameSettings({ centerDb: -40 }, { centerDb: -39.5 }), false);
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp('abc', 2, 3), 2);
  assert.ok(Math.abs(dbToGain(6) - 1.995262) < 1e-5);
  assert.equal(dbToGain(0), 1);
  assert.ok(Math.abs(dbToGain(-6) - 0.501187) < 1e-5);
});

test('기본 설정은 원음을 그대로 통과시키고 입력 배열을 재사용하지 않는다', () => {
  const left = sine(330, SR, 0.2, 0.3);
  const right = sine(550, SR, 0.2, 0.4);
  const out = processStereo(left, right, SR, DEFAULT_SETTINGS);
  assert.equal(out.left.length, left.length);
  assert.notEqual(out.left, left);
  assert.notEqual(out.right, right);
  assert.ok(maxDiff(out.left, left) < 1e-6);
  assert.ok(maxDiff(out.right, right) < 1e-6);
});

test('가운데 제거(center -40 dB): 미드 성분은 사라지고 사이드 성분은 남는다', () => {
  const f = midSideFixture();
  const out = processStereo(f.left, f.right, SR, { ...DEFAULT_SETTINGS, centerDb: -40 });
  const midOut = midOf(out);
  const sideOut = sideOf(out);
  assert.ok(rms(sideOut) > rms(f.side) * 0.99 && rms(sideOut) < rms(f.side) * 1.01);
  assert.ok(rms(midOut) < rms(f.center) * 0.02);
  // 입력의 미드 성분과 출력 미드가 반대 위상이 아니어야 한다(위상 반전 없음).
  let dot = 0;
  for (let i = 0; i < midOut.length; i++) dot += midOut[i] * f.center[i];
  assert.ok(dot > 0);
});

test('가운데 강조(center +6, side -40): 미드가 약 2배, 사이드는 거의 사라진다', () => {
  const f = midSideFixture();
  const out = processStereo(f.left, f.right, SR, { ...DEFAULT_SETTINGS, centerDb: 6, sideDb: -40 });
  const gain = dbToGain(6);
  const ratio = rms(midOf(out)) / rms(f.center);
  assert.ok(Math.abs(ratio - gain) < 0.01, `ratio=${ratio}`);
  assert.ok(rms(sideOf(out)) < rms(f.side) * 0.02);
});

test('사이드 강조(side +6, center -40): 반주 성분만 2배로 남는다', () => {
  const f = midSideFixture();
  const out = processStereo(f.left, f.right, SR, { ...DEFAULT_SETTINGS, centerDb: -40, sideDb: 6 });
  const ratio = rms(sideOf(out)) / rms(f.side);
  assert.ok(Math.abs(ratio - dbToGain(6)) < 0.01, `ratio=${ratio}`);
  assert.ok(rms(midOf(out)) < rms(f.center) * 0.02);
});

test('출력 게인은 실제 레벨을 바꾸고 0 dBFS에서 클리핑한다', () => {
  const left = sine(440, SR, 0.2, 0.1);
  const right = sine(880, SR, 0.2, 0.1);
  const boosted = processStereo(left, right, SR, { ...DEFAULT_SETTINGS, outDb: 6 });
  assert.ok(Math.abs(rms(boosted.left) / rms(left) - dbToGain(6)) < 0.005);
  const hot = processStereo(new Float32Array([0.9, -0.9, 0.2]), new Float32Array([0.9, -0.9, -0.2]), SR, { ...DEFAULT_SETTINGS, outDb: 12 });
  assert.equal(hot.left[0], 1);
  assert.equal(hot.left[1], -1);
  assert.ok(Math.abs(hot.left[2] - 0.2 * dbToGain(12)) < 1e-6);
  const sineHot = processStereo(sine(100, SR, 0.2, 0.9), sine(100, SR, 0.2, 0.9), SR, { ...DEFAULT_SETTINGS, outDb: 12 });
  for (const v of sineHot.left) assert.ok(v >= -1 && v <= 1);
  assert.ok(peakLevel(computePeaks(sineHot.left, sineHot.right, 64)) === 1);
});

test('3밴드 EQ: 저역 셸프는 저음을, 고역 셸프는 고음을, 피킹은 1kHz를 키운다', () => {
  assert.ok(eqRatio(60, { lowDb: 12 }) > 3.0, 'low shelf boost at 60Hz');
  assert.ok(eqRatio(6000, { lowDb: 12 }) < 1.05, 'low shelf leaves 6kHz alone');
  assert.ok(eqRatio(60, { lowDb: -12 }) < 0.34, 'low shelf cut at 60Hz');
  assert.ok(eqRatio(10000, { highDb: 12 }) > 3.0, 'high shelf boost at 10kHz');
  assert.ok(eqRatio(100, { highDb: 12 }) < 1.05, 'high shelf leaves 100Hz alone');
  assert.ok(eqRatio(1000, { midDb: 12 }) > 3.0, 'peaking boost at 1kHz');
  assert.ok(eqRatio(8000, { midDb: 12 }) < 1.15, 'peaking leaves 8kHz alone');
  assert.ok(eqRatio(1000, { midDb: -12 }) < 0.34, 'peaking cut at 1kHz');
});

test('EQ가 0인 밴드는 체인에서 빠지고, 낮은 샘플레이트에서도 계수가 유한하다', () => {
  assert.equal(createEqChain(DEFAULT_SETTINGS, SR).length, 0);
  assert.equal(createEqChain({ lowDb: 3, midDb: 0.01, highDb: -4 }, SR).length, 2);
  assert.equal(createEqChain({ lowDb: 1, midDb: 1, highDb: 1 }, SR).length, 3);
  const nyquistEdge = createEqChain({ lowDb: 6, midDb: 6, highDb: 6 }, 8000);
  for (const c of nyquistEdge) for (const v of Object.values(c)) assert.ok(Number.isFinite(v));
  const c = biquadCoeffs('peaking', 1000, 0, SR, 1);
  assert.ok(Math.abs(c.b0 - 1) < 1e-12);
  assert.ok(Math.abs(c.b1 - c.a1) < 1e-12);
  assert.ok(Math.abs(c.b2 - c.a2) < 1e-12);
  assert.deepEqual(EQ_BANDS.map((b) => b.key), ['lowDb', 'midDb', 'highDb']);
});

test('구간 처리: 앞 구간은 전체 처리 결과와 같고, 중간 구간은 프리롤 덕분에 거의 같다', () => {
  const f = midSideFixture(SR, 1.2);
  const settings = { centerDb: 3, sideDb: -2, outDb: -3, lowDb: 6, midDb: -4, highDb: 5 };
  const full = processStereo(f.left, f.right, SR, settings);
  const head = processStereo(f.left, f.right, SR, settings, { start: 0, end: 4800 });
  assert.ok(maxDiff(head.left, full.left, 0, 4800) < 1e-6);
  const from = 24000;
  const to = 48000;
  const mid = processStereo(f.left, f.right, SR, settings, { start: from, end: to });
  assert.equal(mid.left.length, to - from);
  assert.ok(maxDiff(mid.left, full.left.subarray(from, to)) < 2e-3, `left diff=${maxDiff(mid.left, full.left.subarray(from, to))}`);
  assert.ok(maxDiff(mid.right, full.right.subarray(from, to)) < 2e-3);
});

test('구간 처리: 범위 밖/역전/빈 구간은 안전하게 잘린다', () => {
  const left = new Float32Array(100).fill(0.1);
  const right = new Float32Array(100).fill(0.1);
  assert.equal(processStereo(left, right, SR, DEFAULT_SETTINGS, { start: -50, end: 5000 }).left.length, 100);
  assert.equal(processStereo(left, right, SR, DEFAULT_SETTINGS, { start: 80, end: 20 }).left.length, 0);
  assert.equal(processStereo(left, right, SR, DEFAULT_SETTINGS, { start: 50, end: 50 }).left.length, 0);
  assert.equal(processStereo(new Float32Array(0), new Float32Array(0), SR, DEFAULT_SETTINGS).left.length, 0);
  const out = { left: new Float32Array(0), right: new Float32Array(0) };
  const res = processStereo(left, right, SR, DEFAULT_SETTINGS, { start: 10, end: 10 }, out);
  assert.equal(res.left, out.left);
});

test('출력 버퍼 재사용: 길이가 같으면 넘긴 배열에 그대로 채운다', () => {
  const f = midSideFixture(SR, 0.2);
  const len = 4800;
  const out = { left: new Float32Array(len), right: new Float32Array(len) };
  const res = processStereo(f.left, f.right, SR, { ...DEFAULT_SETTINGS, centerDb: -20 }, { start: 100, end: 100 + len }, out);
  assert.equal(res.left, out.left);
  assert.equal(res.right, out.right);
  const reference = processStereo(f.left, f.right, SR, { ...DEFAULT_SETTINGS, centerDb: -20 }, { start: 100, end: 100 + len });
  assert.ok(maxDiff(res.left, reference.left) < 1e-7);
  const wrongSize = processStereo(f.left, f.right, SR, DEFAULT_SETTINGS, { start: 0, end: 10 }, out);
  assert.notEqual(wrongSize.left, out.left);
  assert.equal(wrongSize.left.length, 10);
});

test('computePeaks: 버킷 수, 최대값, 빈 입력, 클리핑 처리', () => {
  const left = new Float32Array([0.2, -0.9, 0.5, 0.1]);
  const right = new Float32Array([0.3, 0.1, -0.4, 0.05]);
  const peaks = computePeaks(left, right, 2);
  assert.equal(peaks.length, 2);
  assert.ok(Math.abs(peaks[0] - 0.9) < 1e-6);
  assert.ok(Math.abs(peaks[1] - 0.5) < 1e-6);
  assert.equal(computePeaks(new Float32Array(0), new Float32Array(0), 8).length, 8);
  assert.equal(peakLevel(computePeaks(new Float32Array(0), new Float32Array(0), 8)), 0);
  assert.equal(computePeaks(left, right, 0).length, 1);
  assert.equal(computePeaks(left, right, -3).length, 1);
  const loud = computePeaks(new Float32Array([2, -3]), new Float32Array([0, 0]), 1);
  assert.equal(loud[0], 1);
  const big = computePeaks(sine(220, SR, 1, 0.5), sine(440, SR, 1, 0.5), 360);
  assert.equal(big.length, 360);
  assert.ok(peakLevel(big) > 0.45 && peakLevel(big) <= 0.5);
});

test('encodeWav: RIFF 헤더와 16-bit PCM 스테레오 데이터', () => {
  const left = new Float32Array([0, 0.5, -0.5, 1]);
  const right = new Float32Array([-1, -0.25, 0.25, 0]);
  const bytes = encodeWav(left, right, 48000);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ascii = (o, n) => String.fromCharCode(...bytes.slice(o, o + n));
  assert.equal(bytes.length, 44 + 4 * 4);
  assert.equal(ascii(0, 4), 'RIFF');
  assert.equal(view.getUint32(4, true), 36 + 16);
  assert.equal(ascii(8, 4), 'WAVE');
  assert.equal(ascii(12, 4), 'fmt ');
  assert.equal(view.getUint32(16, true), 16);
  assert.equal(view.getUint16(20, true), 1);
  assert.equal(view.getUint16(22, true), 2);
  assert.equal(view.getUint32(24, true), 48000);
  assert.equal(view.getUint32(28, true), 48000 * 4);
  assert.equal(view.getUint16(32, true), 4);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(ascii(36, 4), 'data');
  assert.equal(view.getUint32(40, true), 16);
  const pcm = [];
  for (let i = 0; i < 4; i++) pcm.push(view.getInt16(44 + i * 4, true), view.getInt16(46 + i * 4, true));
  assert.deepEqual(pcm, [0, -32768, 16384, -8192, -16384, 8192, 32767, 0]);
});

test('encodeWav: 빈 입력과 잘못된 샘플레이트, 채널 길이 불일치', () => {
  const empty = encodeWav(new Float32Array(0), new Float32Array(0), 44100);
  assert.equal(empty.length, 44);
  assert.equal(new DataView(empty.buffer).getUint32(40, true), 0);
  const odd = encodeWav(new Float32Array([0, 0, 0]), new Float32Array([0]), 0);
  assert.equal(odd.length, 44 + 4);
  assert.equal(new DataView(odd.buffer).getUint32(24, true), 44100);
  const clipped = encodeWav(new Float32Array([5, -5]), new Float32Array([NaN, 0]), 8000);
  const view = new DataView(clipped.buffer);
  assert.equal(view.getInt16(44, true), 32767);
  assert.equal(view.getInt16(48, true), -32768);
  assert.equal(view.getInt16(50, true), 0);
});

test('formatTime: m:ss 반올림과 잘못된 값 처리', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(5), '0:05');
  assert.equal(formatTime(59.4), '0:59');
  assert.equal(formatTime(59.6), '1:00');
  assert.equal(formatTime(125), '2:05');
  assert.equal(formatTime(3600), '60:00');
  assert.equal(formatTime(-5), '0:00');
  assert.equal(formatTime(NaN), '0:00');
  assert.equal(formatTime(undefined), '0:00');
});

test('wavFileName: 확장자 제거, 금지 문자 치환, 미리보기 접미사', () => {
  assert.equal(wavFileName('My Song.mp3', false), 'My Song_center.wav');
  assert.equal(wavFileName('My Song.MP3', true), 'My Song_preview.wav');
  assert.equal(wavFileName('song.final.wav', false), 'song.final_center.wav');
  assert.equal(wavFileName('a/b:c*d?.wav', false), 'a b c d_center.wav');
  assert.equal(wavFileName('', true), 'practice_preview.wav');
  assert.equal(wavFileName(undefined, false), 'practice_center.wav');
  assert.equal(wavFileName('x'.repeat(200) + '.mp3', false).length, 60 + '_center.wav'.length);
});
