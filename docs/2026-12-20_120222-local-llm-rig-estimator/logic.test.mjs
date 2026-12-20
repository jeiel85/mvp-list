import test from 'node:test';
import assert from 'node:assert/strict';
import {
  QUANTS, KV_QUANTS, MODELS, GPUS, DEFAULT_CONFIG, DISCLAIMER,
  estimate, validateConfig, resolveModel, resolveGpu, formatGB, formatSpeedRange,
  encodeState, decodeState, buildShareUrl, makeSlot, buildExportObject, buildExportText,
  cloneConfig, slotLabel, round,
} from './logic.js';

const cfg = (over = {}) => ({ ...cloneConfig(DEFAULT_CONFIG), ...over });
const customModel = (over = {}) => cfg({ modelPreset: 'custom', customModel: { name: '테스트', totalB: 14, activeB: 14, layers: 40, kvHeads: 8, headDim: 128, ...over } });
const customGpu = (over = {}) => cfg({ gpuPreset: 'custom', customGpu: { name: '테스트 GPU', vramGB: 24, bandwidth: 900, ...over } });

test('quant tables are ordered from largest to smallest', () => {
  for (let i = 1; i < QUANTS.length; i++) assert.ok(QUANTS[i].bytes < QUANTS[i - 1].bytes);
  assert.ok(KV_QUANTS[0].bytes > KV_QUANTS[1].bytes);
  assert.ok(MODELS.length >= 10 && GPUS.length >= 8);
  assert.ok(MODELS.some((m) => m.activeB < m.totalB), 'has MoE preset');
  assert.ok(MODELS.some((m) => m.activeB === m.totalB), 'has dense preset');
});

test('default config is valid', () => {
  assert.deepEqual(validateConfig(cfg()).errors, []);
});

test('dense Llama 8B Q4_K_M on RTX 3090 fits with hand-checked arithmetic', () => {
  const r = estimate(cfg({ modelPreset: 'llama-3.1-8b', quant: 'q4_k_m', context: 8192, batch: 1, gpuPreset: 'rtx-3090-24', efficiency: 0.55 }));
  assert.ok(Math.abs(r.weightsGB - 8.03 * 0.585) < 1e-9);
  assert.ok(Math.abs(r.weightsGB - 4.69755) < 1e-6);
  assert.equal(r.kvPerTokenBytes, 2 * 32 * 1024 * 2);
  assert.ok(Math.abs(r.kvGB - (r.kvPerTokenBytes * 8192) / 1e9) < 1e-12);
  assert.ok(Math.abs(r.totalGB - (r.weightsGB + r.kvGB + r.overheadGB)) < 1e-9);
  assert.equal(r.mode, 'full');
  assert.equal(r.fitsVRAM, true);
  assert.equal(r.verdict.level, 'good');
  const expectedHigh = (936 * 0.55 * 1e9) / (r.weightsGB * 1e9 + r.kvPerTokenBytes);
  assert.ok(Math.abs(r.speed.high - expectedHigh) < 1e-6);
  assert.ok(r.speed.low < r.speed.high);
});

test('MoE uses active parameters for speed but all parameters for weights', () => {
  const r = estimate(cfg({ modelPreset: 'qwen3-30b-a3b', quant: 'q4_k_m', context: 8192 }));
  assert.equal(r.isMoE, true);
  assert.ok(Math.abs(r.weightsGB - 30.5 * 0.585) < 1e-9);
  assert.ok(Math.abs(r.activeWeightsGB - 3.3 * 0.585) < 1e-9);
  const dense = estimate(cfg({ modelPreset: 'qwen2.5-32b', quant: 'q4_k_m', context: 8192 }));
  assert.ok(r.speed.high > dense.speed.high * 3, 'MoE should be much faster per token');
});

test('higher quantization level needs less memory', () => {
  const a = estimate(cfg({ quant: 'fp16' }));
  const b = estimate(cfg({ quant: 'q8_0' }));
  const c = estimate(cfg({ quant: 'q4_k_m' }));
  const d = estimate(cfg({ quant: 'q2_k' }));
  assert.ok(a.totalGB > b.totalGB && b.totalGB > c.totalGB && c.totalGB > d.totalGB);
});

test('context length and batch size scale KV cache linearly', () => {
  const base = estimate(cfg({ context: 4096, batch: 1 }));
  const long = estimate(cfg({ context: 8192, batch: 1 }));
  const batched = estimate(cfg({ context: 4096, batch: 2 }));
  assert.ok(Math.abs(long.kvGB - base.kvGB * 2) < 1e-9);
  assert.ok(Math.abs(batched.kvGB - base.kvGB * 2) < 1e-9);
  assert.ok(long.totalGB > base.totalGB);
});

test('KV cache quantization reduces cache size', () => {
  const f16 = estimate(cfg({ kvQuant: 'f16', context: 32768 }));
  const q8 = estimate(cfg({ kvQuant: 'q8_0', context: 32768 }));
  assert.ok(Math.abs(q8.kvGB - f16.kvGB / 2) < 1e-9);
  assert.ok(q8.totalGB < f16.totalGB);
});

test('70B dense on 24GB spills to RAM, 16GB RAM makes it impossible', () => {
  const ok = estimate(cfg({ modelPreset: 'llama-3.3-70b', quant: 'q4_k_m', vram: 24, gpuPreset: 'rtx-3090-24', ramGB: 64 }));
  assert.equal(ok.mode, 'offload');
  assert.equal(ok.verdict.level, 'warn');
  assert.ok(ok.overflowGB > 0);
  assert.ok(ok.speed.high > 0 && ok.speed.high < 936 * 0.55 / (70.6 * 0.585), 'offload is slower');
  const bad = estimate(cfg({ modelPreset: 'llama-3.3-70b', quant: 'q4_k_m', gpuPreset: 'rtx-3090-24', ramGB: 16 }));
  assert.equal(bad.mode, 'impossible');
  assert.equal(bad.verdict.level, 'bad');
  assert.equal(bad.speed.high, 0);
  assert.equal(bad.speed.low, 0);
  assert.equal(formatSpeedRange(bad.speed), '실행 불가');
});

test('tight fit on VRAM is flagged, and borderline overflow needs RAM offload', () => {
  const tight = estimate(customModel({ totalB: 39, activeB: 39, layers: 4, kvHeads: 1, headDim: 8 }));
  assert.equal(tight.mode, 'full');
  assert.equal(tight.verdict.level, 'warn');
  assert.equal(tight.verdict.label, '빠듯하게 적재');
  assert.ok(tight.headroomGB > 0 && tight.headroomGB < 1.5);
  const spill = estimate(cfg({ modelPreset: 'llama-3.1-8b', quant: 'fp16', context: 16384, gpuPreset: 'rtx-4060ti-16', ramGB: 32 }));
  assert.equal(spill.mode, 'offload');
  assert.ok(spill.speed.high > 0);
  const custom = estimate(customModel({ totalB: 20, activeB: 20, layers: 40, kvHeads: 8, headDim: 128 }));
  assert.equal(custom.mode, 'full');
});

test('custom GPU and custom model are resolved and validated', () => {
  const c = customModel({ totalB: 20, activeB: 4, name: '내 모델' });
  assert.equal(resolveModel(c).name, '내 모델');
  assert.deepEqual(validateConfig(c).errors, []);
  const g = customGpu({ vramGB: 48, bandwidth: 1200 });
  assert.equal(resolveGpu(g).vramGB, 48);
  assert.deepEqual(validateConfig(g).errors, []);
  assert.equal(estimate(g).vramGB, 48);
  assert.equal(estimate(customGpu({})).mode, 'full');
});

test('validation rejects bad inputs with field-tagged Korean messages', () => {
  const fields = (c) => validateConfig(c).errors.map((e) => e.field);
  assert.ok(fields(cfg({ context: 0 })).includes('context'));
  assert.ok(fields(cfg({ context: 5000000 })).includes('context'));
  assert.ok(fields(cfg({ batch: 0 })).includes('batch'));
  assert.ok(fields(cfg({ batch: 2.5 })).includes('batch'));
  assert.ok(fields(cfg({ ramGB: 0 })).includes('ramGB'));
  assert.ok(fields(cfg({ efficiency: 0.99 })).includes('efficiency'));
  assert.ok(fields(cfg({ efficiency: Number.NaN })).includes('efficiency'));
  assert.ok(fields(cfg({ quant: 'nope' })).includes('quant'));
  assert.ok(fields(cfg({ kvQuant: 'nope' })).includes('kvQuant'));
  assert.ok(fields(cfg({ modelPreset: 'nope' })).includes('modelPreset'));
  assert.ok(fields(cfg({ gpuPreset: 'nope' })).includes('gpuPreset'));
  assert.ok(fields(customModel({ totalB: 0 })).includes('totalB'));
  assert.ok(fields(customModel({ totalB: 10, activeB: 12 })).includes('activeB'));
  assert.ok(fields(customModel({ layers: 0 })).includes('layers'));
  assert.ok(fields(customModel({ layers: 3.5 })).includes('layers'));
  assert.ok(fields(customModel({ kvHeads: 0 })).includes('kvHeads'));
  assert.ok(fields(customModel({ headDim: 2 })).includes('headDim'));
  assert.ok(fields(customGpu({ vramGB: 0 })).includes('vramGB'));
  assert.ok(fields(customGpu({ bandwidth: 1 })).includes('bandwidth'));
  const err = validateConfig(cfg({ context: -1 })).errors[0];
  assert.match(err.message, /컨텍스트/);
  assert.equal(validateConfig(cfg({ context: NaN })).ok, false);
});

test('formatting helpers behave sensibly', () => {
  assert.equal(formatGB(0), '0GB');
  assert.equal(formatGB(4.69755), '4.7GB');
  assert.equal(formatGB(1.234), '1.23GB');
  assert.equal(formatGB(NaN), '—');
  assert.equal(formatSpeedRange({ low: 76.8, high: 106.7 }), '77–107 tok/s');
  assert.equal(formatSpeedRange({ low: 4.2, high: 5.8 }), '4.2–5.8 tok/s');
  assert.equal(round(1.2345, 2), 1.23);
});

test('state encode/decode round-trips config and comparison slots', () => {
  const config = customModel({ totalB: 18, activeB: 18, name: '왕큰모델' });
  config.context = 32768;
  const slot = makeSlot(cfg({ modelPreset: 'llama-3.1-8b' }), 'a1');
  const state = { config, compare: [slot] };
  const encoded = encodeState(state);
  assert.doesNotMatch(encoded, /[+/=]/);
  const back = decodeState(encoded);
  assert.deepEqual(back.config, config);
  assert.equal(back.compare.length, 1);
  assert.deepEqual(back.compare[0].config, slot.config);
  assert.equal(back.compare[0].label, slot.label);
});

test('decodeState rejects garbage, wrong versions and oversized payloads', () => {
  assert.equal(decodeState(''), null);
  assert.equal(decodeState(undefined), null);
  assert.equal(decodeState('!!!not-base64!!!'), null);
  assert.equal(decodeState('x'.repeat(9000)), null);
  const wrong = btoa(JSON.stringify({ v: 2, config: {} }));
  assert.equal(decodeState(wrong), null);
  const partial = btoa(JSON.stringify({ v: 1, config: { context: 4096 } }));
  const decoded = decodeState(partial);
  assert.equal(decoded.config.context, 4096);
  assert.equal(decoded.config.modelPreset, DEFAULT_CONFIG.modelPreset);
  assert.deepEqual(decoded.compare, []);
  assert.equal(decodeState(btoa(JSON.stringify({ v: 1, config: { context: 0 } }))), null);
  const mixed = btoa(JSON.stringify({
    v: 1,
    config: { context: 4096 },
    compare: [{ id: 'ok', config: { context: 2048 } }, { id: 'bad', config: { batch: 0 } }, { config: { gpuPreset: 'custom', customGpu: { vramGB: 0 } } }],
  }));
  const filtered = decodeState(mixed);
  assert.equal(filtered.compare.length, 1);
  assert.equal(filtered.compare[0].id, 'ok');
  assert.equal(filtered.compare[0].config.context, 2048);
});

test('buildShareUrl replaces any existing hash and caps comparison at three', () => {
  const slots = [1, 2, 3, 4].map((i) => makeSlot(cfg({ context: 1024 * i }), `s${i}`));
  const url = buildShareUrl('https://example.test/app/index.html#s=old', { config: cfg(), compare: slots });
  assert.ok(url.startsWith('https://example.test/app/index.html#s='));
  const back = decodeState(url.split('#s=')[1]);
  assert.equal(back.compare.length, 3);
  assert.equal(back.compare[2].config.context, 3072);
});

test('export object and text include disclaimer and comparison data', () => {
  const slot = makeSlot(cfg({ modelPreset: 'mixtral-8x7b', gpuPreset: 'rtx-4060ti-16' }), 'x');
  const state = { config: cfg({ modelPreset: 'llama-3.1-8b' }), compare: [slot] };
  const obj = buildExportObject(state);
  assert.equal(obj.summary.model, 'Llama 3.1 8B Instruct');
  assert.equal(obj.result.verdict, 'VRAM에 여유 있게 적재');
  assert.ok(obj.result.tokensPerSecond.high > obj.result.tokensPerSecond.low);
  assert.equal(obj.comparison.length, 1);
  assert.equal(obj.disclaimer, DISCLAIMER);
  const text = buildExportText(state);
  assert.match(text, /예상 토큰 속도: \d+–\d+ tok\/s/);
  assert.match(text, /비교 구성:/);
  assert.match(text, /이론 추정치/);
  assert.ok(text.includes('Mixtral 8x7B'));
  const slotLabelText = slotLabel(cfg({ modelPreset: 'llama-3.1-8b', quant: 'q8_0' }));
  assert.match(slotLabelText, /Llama 3\.1 8B Instruct · RTX 3090 24GB · Q8_0/);
});
