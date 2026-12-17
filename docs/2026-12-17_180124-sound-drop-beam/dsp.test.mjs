import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeMessage, createStreamDecoder, decodeSamples } from './dsp.js';
import { durationForBytes, MAX_PAYLOAD_BYTES } from './logic.js';

function makeNoise(length, amplitude, seed = 123456789) {
  let state = seed >>> 0;
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    state = (1664525 * state + 1013904223) >>> 0;
    out[i] = ((state / 0xffffffff) * 2 - 1) * amplitude;
  }
  return out;
}

test('encodeMessage builds a waveform with the expected length and duration', () => {
  const text = '안녕 소리';
  const sampleRate = 48000;
  const msg = encodeMessage(text, sampleRate);
  assert.equal(msg.sampleRate, sampleRate);
  assert.equal(msg.byteLength, 13);
  assert.equal(msg.durationSec, durationForBytes(msg.byteLength));
  assert.ok(Math.abs(msg.samples.length - msg.durationSec * sampleRate) <= 1);
  assert.equal(msg.samples.length, msg.totalSymbols * msg.symbolSamples);
  let peak = 0;
  for (const sample of msg.samples) peak = Math.max(peak, Math.abs(sample));
  assert.ok(peak > 0.4 && peak <= 0.601);
});

test('encodeMessage rejects text outside the payload limits', () => {
  assert.throws(() => encodeMessage('', 48000), RangeError);
  assert.throws(() => encodeMessage('a'.repeat(MAX_PAYLOAD_BYTES + 1), 48000), RangeError);
  assert.throws(() => encodeMessage('hello', 100), RangeError);
});

test('loopback decodes ASCII, Korean, emoji and URLs at 44100 and 48000 Hz', () => {
  const samples = [
    'a',
    'hello world',
    '와이파이: 우리집_5G / 비밀번호: 1234-abcd',
    'https://example.com/notes?q=소리&n=1',
    '😀 이모지도 되나요?',
    'line1\nline2\ttab',
  ];
  for (const sampleRate of [44100, 48000]) {
    for (const text of samples) {
      const msg = encodeMessage(text, sampleRate);
      const result = decodeSamples(msg.samples, sampleRate);
      assert.equal(result.ok, true, `failed at ${sampleRate} for ${text}`);
      assert.equal(result.text, text);
      assert.equal(result.error, null);
      assert.equal(result.results.length, 1);
    }
  }
});

test('loopback handles the maximum 200-byte payload', () => {
  const text = 'x'.repeat(MAX_PAYLOAD_BYTES);
  const msg = encodeMessage(text, 48000);
  const result = decodeSamples(msg.samples, 48000);
  assert.equal(result.ok, true);
  assert.equal(result.text, text);
  assert.equal(result.results[0].byteLength, MAX_PAYLOAD_BYTES);
});

test('streaming decoder handles chunks split at arbitrary boundaries', () => {
  const sampleRate = 48000;
  const text = '조각조각 들어와도 괜찮아요 1234567890';
  const msg = encodeMessage(text, sampleRate);
  for (const chunkSize of [257, 1024, 4096, 7777]) {
    const decoder = createStreamDecoder(sampleRate);
    const events = [];
    for (let i = 0; i < msg.samples.length; i += chunkSize) {
      events.push(...decoder.push(msg.samples.subarray(i, Math.min(msg.samples.length, i + chunkSize))));
    }
    events.push(...decoder.finish());
    const results = events.filter((event) => event.type === 'result');
    assert.equal(results.length, 1, `chunk size ${chunkSize}`);
    assert.equal(results[0].text, text);
    assert.equal(results[0].byteLength, msg.byteLength);
    assert.deepEqual(events.filter((event) => event.type === 'error'), []);
  }
});

test('streaming decoder emits sync, lock and progress events before the result', () => {
  const sampleRate = 44100;
  const msg = encodeMessage('진행률 이벤트 확인', sampleRate);
  const decoder = createStreamDecoder(sampleRate);
  const events = decoder.push(msg.samples).concat(decoder.finish());
  const types = events.map((event) => event.type);
  const resultIndex = types.indexOf('result');
  assert.ok(resultIndex > 0);
  assert.ok(types.slice(0, resultIndex).includes('sync'));
  assert.ok(types.slice(0, resultIndex).includes('locked'));
  const progress = events.filter((event) => event.type === 'progress');
  assert.ok(progress.length >= 10);
  assert.equal(progress[progress.length - 1].done, progress[progress.length - 1].total);
  const lastBeforeResult = events.slice(0, resultIndex).filter((event) => event.type === 'progress').pop();
  assert.ok(lastBeforeResult.done >= lastBeforeResult.total - 2);
  assert.equal(events[resultIndex].durationSec, durationForBytes(msg.byteLength));
});

test('decoder copes with quiet signals, mild noise and leading silence', () => {
  const sampleRate = 48000;
  const text = '조용해도 들려요? 소리 쪽지 123';
  const msg = encodeMessage(text, sampleRate);
  const lead = Math.round(sampleRate * 0.7);
  const noise = makeNoise(lead + msg.samples.length, 0.01, 42);
  const mixed = new Float32Array(lead + msg.samples.length);
  for (let i = 0; i < mixed.length; i++) mixed[i] = noise[i];
  for (let i = 0; i < msg.samples.length; i++) mixed[lead + i] += msg.samples[i] * 0.12;
  const result = decodeSamples(mixed, sampleRate);
  assert.equal(result.ok, true);
  assert.equal(result.text, text);
});

test('a corrupted data symbol is rejected by the checksum', () => {
  const sampleRate = 48000;
  const text = '체크섬으로 잡아내요';
  const msg = encodeMessage(text, sampleRate);
  const corrupted = new Float32Array(msg.samples);
  const T = msg.symbolSamples;
  const symbolIndex = 9;
  const freq = 1400 + 180 * 15;
  for (let n = 0; n < T; n++) {
    corrupted[symbolIndex * T + n] = 0.5 * Math.sin((2 * Math.PI * freq * n) / sampleRate);
  }
  const result = decodeSamples(corrupted, sampleRate);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'checksum');
  assert.match(result.error.message, /체크섬/);
  assert.equal(result.results.length, 0);
});

test('a frame cut off mid-transfer fails with a truncated error', () => {
  const sampleRate = 48000;
  const msg = encodeMessage('끝까지 들어야 해요', sampleRate);
  const partial = msg.samples.subarray(0, Math.floor(msg.samples.length * 0.65));
  const result = decodeSamples(partial, sampleRate);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'truncated');
});

test('a frame cut off before the length nibbles fails cleanly', () => {
  const sampleRate = 48000;
  const msg = encodeMessage('동기만 있고 데이터는 없음', sampleRate);
  const partial = msg.samples.subarray(0, msg.symbolSamples * 7);
  const result = decodeSamples(partial, sampleRate);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'truncated');
  assert.equal(result.text, null);
});

test('random noise alone reports no-sync', () => {
  const noise = makeNoise(48000 * 2, 0.25, 7);
  const result = decodeSamples(noise, 48000);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'no-sync');
});

test('silence alone reports no-sync', () => {
  const result = decodeSamples(new Float32Array(48000), 48000);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'no-sync');
});

test('two frames back to back both decode', () => {
  const sampleRate = 44100;
  const first = encodeMessage('첫 번째 쪽지', sampleRate);
  const second = encodeMessage('second note 🎵', sampleRate);
  const combined = new Float32Array(first.samples.length + second.samples.length);
  combined.set(first.samples, 0);
  combined.set(second.samples, first.samples.length);
  const result = decodeSamples(combined, sampleRate);
  assert.equal(result.ok, true);
  assert.deepEqual(result.results.map((event) => event.text), ['첫 번째 쪽지', 'second note 🎵']);
  assert.equal(result.error, null);
});

test('decoder rejects invalid sample rates', () => {
  assert.throws(() => createStreamDecoder(0), RangeError);
  assert.throws(() => createStreamDecoder(7999), RangeError);
});
