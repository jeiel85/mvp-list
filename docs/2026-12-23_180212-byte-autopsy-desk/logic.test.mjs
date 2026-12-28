import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SIGNATURES, hexToBytes, bytesToHex, toHex, detectHeader, findEmbeddedSignatures,
  extensionVerdict, guessExtension, limitBytes, fingerprint, shortFingerprint,
  shannonEntropy, classifyEntropy, entropyProfile, summarizeEntropy, entropyColor,
  frequencyColor, byteFrequency, topBytes, describeSelection, extractStrings,
  parseSearchQuery, findMatches, parseOffsetInput, createSampleBytes, toAscii,
} from './logic.js';

test('hex helpers round-trip', () => {
  assert.deepEqual([...hexToBytes('89 50 4e 47')], [0x89, 0x50, 0x4e, 0x47]);
  assert.equal(bytesToHex(new Uint8Array([0, 255, 16])), '00 FF 10');
  assert.equal(toHex(0x1a0), '000001A0');
  assert.equal(toHex(26, 4), '001A');
});

test('sample starts with PNG and header detection works with compiled and raw signatures', () => {
  const bytes = createSampleBytes();
  assert.deepEqual([...bytes.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const compiled = detectHeader(bytes);
  assert.ok(compiled.some((h) => h.sig.id === 'png'));
  const raw = detectHeader(bytes, SIGNATURES);
  assert.ok(raw.some((h) => h.sig.id === 'png'));
});

test('TAR signature is checked at offset 257 only', () => {
  const tar = new Uint8Array(600);
  tar.set(hexToBytes('7573746172'), 257);
  assert.ok(detectHeader(tar).some((h) => h.sig.id === 'tar'));
  const notTar = new Uint8Array(600);
  notTar.set(hexToBytes('7573746172'), 0);
  assert.ok(!detectHeader(notTar).some((h) => h.sig.id === 'tar'));
});

test('extensionVerdict reports match, mismatch and unknown', () => {
  const pngHits = detectHeader(createSampleBytes());
  const match = extensionVerdict('png', pngHits);
  assert.equal(match.status, 'match');
  const mismatch = extensionVerdict('zip', pngHits.filter((h) => h.sig.id === 'png'));
  assert.equal(mismatch.status, 'mismatch');
  assert.match(mismatch.detail, /위장/);
  assert.equal(extensionVerdict('', []).status, 'unknown');
  assert.equal(extensionVerdict('txt', []).status, 'unknown');
  assert.equal(guessExtension('C:\\tmp\\Report.PDF'), 'pdf');
  assert.equal(guessExtension('README'), '');
  assert.equal(guessExtension('.hidden'), '');
});

test('embedded signature scan finds planted signatures and skips non-carved ones', () => {
  const buf = new Uint8Array(4096);
  buf.set(hexToBytes('4d5a9000'), 10);
  buf.set(hexToBytes('255044462d312e37'), 100);
  buf.set(hexToBytes('504b0304'), 500);
  buf.set(hexToBytes('89504e470d0a1a0a'), 1000);
  const hits = findEmbeddedSignatures(buf);
  const ids = hits.map((h) => h.sig.id);
  assert.ok(ids.includes('pdf'));
  assert.ok(ids.includes('zip'));
  assert.ok(ids.includes('png'));
  assert.ok(!ids.includes('mz'));
  assert.equal(hits.find((h) => h.sig.id === 'pdf').offset, 100);
  assert.equal(findEmbeddedSignatures(buf, SIGNATURES, { limit: 1 }).length, 1);
  assert.equal(findEmbeddedSignatures(buf, SIGNATURES, { maxScan: 200 }).length, 1);
});

test('sample contains PNG, PDF, ZIP and ZIP EOCD signatures', () => {
  const hits = findEmbeddedSignatures(createSampleBytes());
  const ids = hits.map((h) => h.sig.id);
  for (const id of ['png', 'pdf', 'zip', 'zip-eocd']) assert.ok(ids.includes(id), id);
  for (let i = 1; i < hits.length; i++) assert.ok(hits[i].offset >= hits[i - 1].offset);
});

test('limitBytes truncates without mutating input', () => {
  const src = new Uint8Array(100).fill(7);
  const same = limitBytes(src, 200);
  assert.equal(same.truncated, false);
  assert.equal(same.originalSize, 100);
  const cut = limitBytes(src, 40);
  assert.equal(cut.truncated, true);
  assert.equal(cut.originalSize, 100);
  assert.equal(cut.bytes.length, 40);
  assert.equal(src.length, 100);
});

test('fingerprint changes with content and size', () => {
  const a = new Uint8Array(64).fill(1);
  const b = new Uint8Array(64).fill(1);
  b[30] = 2;
  const c = new Uint8Array(65).fill(1);
  assert.equal(fingerprint(a), fingerprint(a));
  assert.notEqual(fingerprint(a), fingerprint(b));
  assert.notEqual(fingerprint(a), fingerprint(c));
  assert.match(fingerprint(a), /^64:/);
  assert.equal(shortFingerprint(fingerprint(a)).length, 16);
  assert.equal(shortFingerprint(''), '—');
});

test('shannonEntropy extremes', () => {
  assert.equal(shannonEntropy(new Uint8Array(0)), 0);
  assert.equal(shannonEntropy(new Uint8Array(100)), 0);
  const all = new Uint8Array(256);
  for (let i = 0; i < 256; i++) all[i] = i;
  assert.ok(Math.abs(shannonEntropy(all) - 8) < 1e-9);
  const half = new Uint8Array([0, 1, 0, 1, 0, 1, 0, 1]);
  assert.ok(Math.abs(shannonEntropy(half) - 1) < 1e-9);
  assert.equal(shannonEntropy(half, 4, 8), 1);
  assert.equal(shannonEntropy(half, 5, 5), 0);
});

test('classifyEntropy boundaries', () => {
  assert.equal(classifyEntropy(0).key, 'zero');
  assert.equal(classifyEntropy(1.19).key, 'zero');
  assert.equal(classifyEntropy(1.2).key, 'low');
  assert.equal(classifyEntropy(4.9).key, 'low');
  assert.equal(classifyEntropy(5).key, 'mid');
  assert.equal(classifyEntropy(7.2).key, 'high');
  assert.equal(classifyEntropy(8).key, 'high');
});

test('entropyProfile covers the file and sample has high and padding blocks', () => {
  assert.deepEqual(entropyProfile(new Uint8Array(0)).blocks, []);
  const bytes = createSampleBytes();
  const profile = entropyProfile(bytes);
  assert.ok(profile.blockSize >= 64);
  assert.ok(profile.blocks.length > 1 && profile.blocks.length <= 161);
  let pos = 0;
  for (const b of profile.blocks) {
    assert.equal(b.offset, pos);
    assert.ok(b.length > 0);
    assert.ok(b.entropy >= 0 && b.entropy <= 8);
    pos += b.length;
  }
  assert.equal(pos, bytes.length);
  assert.ok(profile.max > 7.2);
  assert.ok(profile.blocks.some((b) => b.key === 'high'));
  assert.ok(profile.blocks.some((b) => b.key === 'zero'));
  assert.ok(profile.avg > 0 && profile.avg < 8);
});

test('summarizeEntropy finds merged high and padding regions', () => {
  const bytes = createSampleBytes();
  const summary = summarizeEntropy(entropyProfile(bytes));
  assert.ok(summary.highRegions.length >= 1);
  assert.ok(summary.padRegions.length >= 1);
  assert.ok(summary.highRegions[0].length >= 5000);
  assert.ok(summary.highRegions[0].offset > 0);
  assert.ok(summary.padRegions[0].length >= 1000);
  assert.ok(summary.highRatio > 0 && summary.highRatio < 1);
  assert.ok(summary.padRatio > 0 && summary.padRatio < 1);
  // merge consecutive blocks into one region
  const profile = { blockSize: 100, avg: 7, max: 8, blocks: [0, 100, 200].map((o) => ({ offset: o, length: 100, entropy: 8, key: 'high', label: '' })) };
  const merged = summarizeEntropy(profile);
  assert.equal(merged.highRegions.length, 1);
  assert.equal(merged.highRegions[0].length, 300);
});

test('entropy and frequency colors are valid hex for the full range', () => {
  for (const e of [0, 1, 4, 6, 7.2, 8, 100, -5, NaN]) assert.match(entropyColor(e), /^#[0-9a-f]{6}$/);
  for (const r of [0, 0.33, 0.66, 1, 2, NaN]) assert.match(frequencyColor(r), /^#[0-9a-f]{6}$/);
  assert.notEqual(entropyColor(0), entropyColor(8));
});

test('byteFrequency and topBytes count correctly', () => {
  const bytes = new Uint8Array([0x41, 0x41, 0x42, 0x43, 0x41]);
  const freq = byteFrequency(bytes);
  assert.equal(freq.total, 5);
  assert.equal(freq.max, 3);
  assert.equal(freq.counts[0x41], 3);
  const top = topBytes(freq, 2);
  assert.equal(top.length, 2);
  assert.equal(top[0].byte, 0x41);
  assert.ok(Math.abs(top[0].ratio - 0.6) < 1e-9);
  assert.equal(top[1].byte, 0x42);
  assert.equal(top[1].count, 1);
});

test('describeSelection formats bytes and numbers', () => {
  const bytes = new Uint8Array([0x41, 0x42, 0x43, 0x44, 0x00]);
  const one = describeSelection(bytes, 0, 1);
  assert.equal(one.hex, '41');
  assert.equal(one.ascii, 'A');
  assert.equal(one.u8, 65);
  assert.equal(one.i8, 65);
  assert.equal(one.u16, null);
  const four = describeSelection(bytes, 0, 4);
  assert.equal(four.hex, '41 42 43 44');
  assert.equal(four.u16, 0x4241);
  assert.equal(four.u32, 0x44434241);
  assert.ok(Math.abs(four.f32 - 781.0352172851562) < 1e-6);
  const neg = describeSelection(bytes, 4, 99);
  assert.equal(neg.length, 1);
  assert.equal(neg.u8, 0);
  const big = describeSelection(new Uint8Array(200).fill(0x41), 10, 150);
  assert.equal(big.shown, 64);
  assert.equal(big.length, 150);
  assert.equal(describeSelection(new Uint8Array(0), 0, 1), null);
  assert.equal(toAscii(new Uint8Array([0x41, 0x00, 0x7f, 0x20])), 'A.. ');
});

test('extractStrings finds printable runs with offsets and enforces limits', () => {
  const bytes = new Uint8Array([0x00, 0x41, 0x42, 0x43, 0x44, 0x00, 0x45, 0x46, 0x00, 0x47, 0x48, 0x49, 0x4a, 0x4b, 0x4c]);
  const res = extractStrings(bytes, { minLength: 4 });
  assert.equal(res.total, 2);
  assert.equal(res.truncated, false);
  assert.deepEqual(res.items[0], { offset: 1, length: 4, text: 'ABCD' });
  assert.deepEqual(res.items[1], { offset: 9, length: 6, text: 'GHIJKL' });
  const limited = extractStrings(bytes, { minLength: 3, limit: 1 });
  assert.equal(limited.items.length, 1);
  assert.equal(limited.total, 2);
  assert.equal(limited.truncated, true);
  const sample = extractStrings(createSampleBytes());
  assert.ok(sample.items.some((s) => s.text.includes('Byte Autopsy sample')));
  assert.ok(sample.items.some((s) => s.text.includes('%PDF-1.4')));
});

test('extractStrings caps very long runs without losing their true length', () => {
  const long = new Uint8Array(9000).fill(0x41);
  long[5000] = 0x0a;
  const res = extractStrings(long, { minLength: 4, maxTextLength: 100 });
  assert.equal(res.total, 2);
  assert.equal(res.items[0].offset, 0);
  assert.equal(res.items[0].length, 5000);
  assert.equal(res.items[0].text.length, 101);
  assert.ok(res.items[0].text.endsWith('…'));
  assert.equal(res.items[1].offset, 5001);
  assert.equal(res.items[1].length, 3999);
  const capped = extractStrings(long, { minLength: 4, maxTextLength: 100, limit: 1 });
  assert.equal(capped.items.length, 1);
  assert.equal(capped.total, 2);
  assert.equal(capped.truncated, true);
});

test('parseSearchQuery validates text and hex input', () => {
  const text = parseSearchQuery('해부', 'text');
  assert.equal(text.ok, true);
  assert.deepEqual([...text.bytes], [...new TextEncoder().encode('해부')]);
  assert.equal(parseSearchQuery('', 'text').ok, false);
  assert.equal(parseSearchQuery('x'.repeat(257), 'text').ok, false);

  const hex = parseSearchQuery('0x89 50 ?? 47', 'hex');
  assert.equal(hex.ok, true);
  assert.deepEqual([...hex.bytes], [0x89, 0x50, 0x00, 0x47]);
  assert.deepEqual([...hex.mask], [1, 1, 0, 1]);

  assert.equal(parseSearchQuery('', 'hex').ok, false);
  assert.equal(parseSearchQuery('ABC', 'hex').ok, false);
  assert.equal(parseSearchQuery('ZZ', 'hex').ok, false);
  assert.equal(parseSearchQuery('?? ??', 'hex').ok, false);
  assert.match(parseSearchQuery('4D 5', 'hex').error, /2자리/);
  assert.equal(parseSearchQuery('AB'.repeat(513), 'hex').ok, false);
});

test('findMatches handles text, wildcards, overlap and result limits', () => {
  const bytes = createSampleBytes();
  const textQ = parseSearchQuery('%PDF-', 'text');
  const textHits = findMatches(bytes, textQ.bytes, textQ.mask);
  assert.equal(textHits.total, 1);
  assert.equal(bytesToHex(bytes.subarray(textHits.offsets[0], textHits.offsets[0] + 5)), '25 50 44 46 2D');

  const pngQ = parseSearchQuery('89 50 4E 47', 'hex');
  const pngHits = findMatches(bytes, pngQ.bytes, pngQ.mask);
  assert.equal(pngHits.offsets[0], 0);

  const wildQ = parseSearchQuery('25 ?? 44 46', 'hex');
  assert.ok(findMatches(bytes, wildQ.bytes, wildQ.mask).offsets.includes(textHits.offsets[0]));

  const overlapBytes = new Uint8Array([0xaa, 0xaa, 0xaa, 0xaa]);
  const ov = findMatches(overlapBytes, new Uint8Array([0xaa, 0xaa]));
  assert.deepEqual(ov.offsets, [0, 1, 2]);
  assert.equal(ov.total, 3);

  const limited = findMatches(overlapBytes, new Uint8Array([0xaa, 0xaa]), null, 2);
  assert.deepEqual(limited.offsets, [0, 1]);
  assert.equal(limited.total, 3);
  assert.equal(limited.truncated, true);

  assert.equal(findMatches(bytes, new Uint8Array(0)).total, 0);
  assert.equal(findMatches(bytes, new Uint8Array(20000)).total, 0);
  assert.equal(findMatches(new Uint8Array([1]), new Uint8Array([2])).total, 0);
});

test('parseOffsetInput accepts decimal, 0x hex, bare hex and h suffix', () => {
  assert.deepEqual(parseOffsetInput('256', 1000), { ok: true, offset: 256 });
  assert.deepEqual(parseOffsetInput('0x1a0', 1000), { ok: true, offset: 0x1a0 });
  assert.deepEqual(parseOffsetInput('1A0', 1000), { ok: true, offset: 0x1a0 });
  assert.deepEqual(parseOffsetInput('ffh', 1000), { ok: true, offset: 255 });
  assert.deepEqual(parseOffsetInput('1_024', 2000), { ok: true, offset: 1024 });
  assert.deepEqual(parseOffsetInput('0', 10), { ok: true, offset: 0 });
  assert.equal(parseOffsetInput('', 1000).ok, false);
  assert.equal(parseOffsetInput('xyz', 1000).ok, false);
  assert.equal(parseOffsetInput('-1', 1000).ok, false);
  assert.equal(parseOffsetInput('1000', 1000).ok, false);
  assert.equal(parseOffsetInput('5', 0).ok, false);
  assert.match(parseOffsetInput('5000', 1000).error, /범위/);
});

test('sample is deterministic and large enough for visualization', () => {
  const a = createSampleBytes();
  const b = createSampleBytes();
  assert.equal(a.length, b.length);
  assert.ok(a.length > 14000);
  assert.deepEqual([...a.subarray(0, 64)], [...b.subarray(0, 64)]);
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) assert.fail(`byte ${i} differs`);
});
