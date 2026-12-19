import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MB, MAX_FILES, PRESETS, clamp, extOf, formatBytes, parseSizeInput,
  sanitizeSettings, resolveSettings, classifyFile, unsupportedMessage,
  chooseImageOutputMime, outputName, scaleDimensions, savingsPercent,
  fileKey, createItem, mergeIncoming, summarize,
} from './logic.js';

test('clamp keeps values inside the range', () => {
  assert.equal(clamp(5, 30, 100), 30);
  assert.equal(clamp(150, 30, 100), 100);
  assert.equal(clamp('82', 30, 100), 82);
  assert.equal(clamp('nope', 30, 100), 30);
});

test('extOf handles normal, missing and dotted names', () => {
  assert.equal(extOf('photo.JPG'), 'jpg');
  assert.equal(extOf('archive.tar.gz'), 'gz');
  assert.equal(extOf('README'), '');
  assert.equal(extOf('.gitignore'), '');
  assert.equal(extOf('trailing.'), '');
  assert.equal(extOf(''), '');
  assert.equal(extOf(null), '');
});

test('formatBytes renders readable Korean-friendly units', () => {
  assert.equal(formatBytes(0), '0B');
  assert.equal(formatBytes(512), '512B');
  assert.equal(formatBytes(1024), '1KB');
  assert.equal(formatBytes(1536), '1.5KB');
  assert.equal(formatBytes(5 * MB), '5MB');
  assert.equal(formatBytes(12.34 * MB), '12.3MB');
  assert.equal(formatBytes(120 * MB), '120MB');
  assert.equal(formatBytes(1024 * MB), '1GB');
  assert.equal(formatBytes(-1), '—');
  assert.equal(formatBytes('x'), '—');
});

test('parseSizeInput accepts MB, KB and plain numbers', () => {
  assert.deepEqual(parseSizeInput('5'), { ok: true, bytes: 5 * MB, mb: 5 });
  assert.equal(parseSizeInput('5mb').bytes, 5 * MB);
  assert.equal(parseSizeInput(' 5 MB ').bytes, 5 * MB);
  assert.equal(parseSizeInput('800 KB').bytes, 800 * 1024);
  assert.equal(parseSizeInput('1.5').bytes, Math.round(1.5 * MB));
  assert.equal(parseSizeInput('500kb').ok, true);
  assert.equal(parseSizeInput('0.1MB').bytes, Math.round(0.1 * MB));
});

test('parseSizeInput rejects empty, non-numeric and out-of-range input', () => {
  assert.equal(parseSizeInput('').ok, false);
  assert.equal(parseSizeInput('   ').ok, false);
  assert.match(parseSizeInput('').error, /입력/);
  for (const bad of ['abc', '5MB!!', '-3', '1e3', '5 TB', '']) {
    assert.equal(parseSizeInput(bad).ok, false, bad);
  }
  assert.equal(parseSizeInput('10KB').ok, false);
  assert.match(parseSizeInput('10KB').error, /50KB/);
  assert.equal(parseSizeInput('0').ok, false);
  assert.equal(parseSizeInput('501MB').ok, false);
  assert.match(parseSizeInput('501MB').error, /500MB/);
  assert.equal(parseSizeInput('500MB').ok, true);
});

test('sanitizeSettings falls back to defaults and clamps sliders', () => {
  assert.deepEqual(sanitizeSettings(null), { presetId: 'web2', quality: 82, scale: 100, customInput: '' });
  assert.deepEqual(sanitizeSettings({ presetId: 'nope', quality: 5, scale: 900, customInput: 12 }), {
    presetId: 'web2', quality: 30, scale: 100, customInput: '',
  });
  assert.equal(sanitizeSettings({ quality: 999 }).quality, 100);
  assert.equal(sanitizeSettings({ scale: 1 }).scale, 20);
  assert.equal(sanitizeSettings({ presetId: 'custom', customInput: 'x'.repeat(80) }).customInput.length, 24);
  assert.equal(sanitizeSettings({ presetId: 'none' }).presetId, 'none');
  assert.equal(sanitizeSettings({ quality: '77' }).quality, 77);
});

test('resolveSettings maps presets and custom input to bytes', () => {
  const web = resolveSettings({ presetId: 'web2' });
  assert.equal(web.targetBytes, 2 * MB);
  assert.equal(web.targetLabel, '2MB');
  assert.equal(web.error, null);
  const none = resolveSettings({ presetId: 'none' });
  assert.equal(none.targetBytes, null);
  assert.equal(none.error, null);
  const custom = resolveSettings({ presetId: 'custom', customInput: '800KB' });
  assert.equal(custom.targetBytes, 800 * 1024);
  assert.equal(custom.targetLabel, '800KB');
  assert.equal(custom.error, null);
  const bad = resolveSettings({ presetId: 'custom', customInput: '' });
  assert.equal(bad.targetBytes, null);
  assert.match(bad.error, /입력/);
  assert.equal(PRESETS.every((p) => p.id && p.label && 'bytes' in p), true);
});

test('classifyFile detects images by MIME or extension', () => {
  assert.equal(classifyFile({ name: 'a.jpg', type: 'image/jpeg' }).kind, 'image');
  assert.equal(classifyFile({ name: 'a.png', type: '' }).kind, 'image');
  assert.equal(classifyFile({ name: 'a.webp', type: 'application/octet-stream' }).kind, 'image');
  assert.equal(classifyFile({ name: 'a.bmp', type: '' }).ext, 'bmp');
  const png = classifyFile({ name: 'a.png', type: '' });
  assert.equal(png.label, 'PNG 이미지');
  assert.equal(png.reason, null);
});

test('classifyFile detects text, JSON, CSV and SVG as gzip targets', () => {
  for (const f of [
    { name: 'memo.txt', type: 'text/plain' },
    { name: 'data.json', type: 'application/json' },
    { name: 'rows.csv', type: '' },
    { name: 'logo.svg', type: 'image/svg+xml' },
    { name: 'feed.xml', type: 'application/xml' },
    { name: 'notes.md', type: 'application/octet-stream' },
    { name: 'noext', type: 'text/plain' },
  ]) {
    assert.equal(classifyFile(f).kind, 'text', f.name);
  }
  const svg = classifyFile({ name: 'logo.svg', type: 'image/svg+xml' });
  assert.equal(svg.label, 'SVG 텍스트');
  const csv = classifyFile({ name: 'rows.csv', type: 'text/csv' });
  assert.equal(csv.label, 'CSV 텍스트');
});

test('classifyFile explains unsupported files with a reason', () => {
  const cases = [
    [{ name: 'loop.gif', type: 'image/gif' }, 'gif'],
    [{ name: 'clip.mp4', type: 'video/mp4' }, 'video'],
    [{ name: 'song.mp3', type: 'audio/mpeg' }, 'audio'],
    [{ name: 'pack.zip', type: 'application/zip' }, 'archive'],
    [{ name: 'resume.pdf', type: 'application/pdf' }, 'document'],
    [{ name: 'report.hwp', type: 'application/octet-stream' }, 'document'],
    [{ name: 'photo.HEIC', type: 'image/heic' }, 'photo'],
    [{ name: 'blob.bin', type: 'application/octet-stream' }, 'unknown'],
    [{ name: 'README', type: '' }, 'unknown'],
  ];
  for (const [file, reason] of cases) {
    const info = classifyFile(file);
    assert.equal(info.kind, 'unsupported', file.name);
    assert.equal(info.reason, reason, file.name);
    assert.ok(info.label.length > 0);
  }
  assert.equal(classifyFile({ name: 'clip.mov', type: '' }).reason, 'video');
});

test('unsupportedMessage returns clear Korean guidance per reason', () => {
  const reasons = ['gif', 'photo', 'video', 'audio', 'archive', 'document', 'unknown'];
  const messages = reasons.map(unsupportedMessage);
  assert.equal(new Set(messages).size, reasons.length);
  assert.match(unsupportedMessage('gif'), /GIF/);
  assert.match(unsupportedMessage('unknown'), /줄일 수 없/);
  assert.match(unsupportedMessage('document'), /문서/);
  assert.equal(unsupportedMessage('weird'), unsupportedMessage('unknown'));
});

test('chooseImageOutputMime keeps JPEG and converts others to WebP when possible', () => {
  assert.equal(chooseImageOutputMime('image/jpeg', 'jpg', true), 'image/jpeg');
  assert.equal(chooseImageOutputMime('image/jpeg', 'jpg', false), 'image/jpeg');
  assert.equal(chooseImageOutputMime('', 'jpeg', true), 'image/jpeg');
  assert.equal(chooseImageOutputMime('image/png', 'png', true), 'image/webp');
  assert.equal(chooseImageOutputMime('image/webp', 'webp', true), 'image/webp');
  assert.equal(chooseImageOutputMime('image/bmp', 'bmp', true), 'image/webp');
  assert.equal(chooseImageOutputMime('image/png', 'png', false), 'image/jpeg');
  assert.equal(chooseImageOutputMime('image/png', 'png', false), 'image/jpeg');
});

test('outputName adds a clear suffix and the right extension', () => {
  assert.equal(outputName('photo.jpeg', 'image', 'image/jpeg'), 'photo-맞춤.jpg');
  assert.equal(outputName('logo.png', 'image', 'image/webp'), 'logo-맞춤.webp');
  assert.equal(outputName('scan.final.png', 'image', 'image/png'), 'scan.final-맞춤.png');
  assert.equal(outputName('shot', 'image', 'image/jpeg'), 'shot-맞춤.jpg');
  assert.equal(outputName('memo.txt', 'text', 'application/gzip'), 'memo.txt.gz');
  assert.equal(outputName('data.json', 'text', 'application/gzip'), 'data.json.gz');
  assert.equal(outputName('paper.pdf', 'unsupported', null), 'paper.pdf');
});

test('scaleDimensions respects scale, minimum size and the 4096px cap', () => {
  assert.deepEqual(scaleDimensions(800, 600, 0.5), { width: 400, height: 300 });
  assert.deepEqual(scaleDimensions(5000, 2500, 1), { width: 4096, height: 2048 });
  assert.deepEqual(scaleDimensions(100, 100, 2), { width: 100, height: 100 });
  assert.deepEqual(scaleDimensions(100, 100, 0.05), { width: 5, height: 5 });
  assert.deepEqual(scaleDimensions(1, 1, 0.2), { width: 1, height: 1 });
  assert.deepEqual(scaleDimensions(333, 777, 0.33), { width: 110, height: 256 });
  assert.deepEqual(scaleDimensions(0, 0, 1), { width: 1, height: 1 });
});

test('savingsPercent reports savings, growth and zero cases', () => {
  assert.equal(savingsPercent(1000, 400), 60);
  assert.equal(savingsPercent(1000, 1000), 0);
  assert.equal(savingsPercent(1000, 1250), -25);
  assert.equal(savingsPercent(3, 1), 66.7);
  assert.equal(savingsPercent(0, 0), 0);
  assert.equal(savingsPercent(1000, 0), 100);
});

test('createItem marks unsupported files as kept originals', () => {
  const text = createItem({ id: 'a', name: 'memo.txt', size: 120, type: 'text/plain', lastModified: 1 });
  assert.equal(text.kind, 'text');
  assert.equal(text.status, 'pending');
  assert.equal(text.resultBytes, null);
  const pdf = createItem({ id: 'b', name: 'resume.pdf', size: 900, type: 'application/pdf', lastModified: 2 });
  assert.equal(pdf.status, 'unsupported');
  assert.equal(pdf.resultBytes, 900);
  assert.equal(pdf.resultName, 'resume.pdf');
  assert.match(pdf.message, /문서/);
  assert.equal(fileKey({ name: 'a', size: 1, lastModified: 2 }), 'a::1');
  assert.equal(fileKey({ name: 'a', size: 1, lastModified: 999 }), 'a::1');
});

test('mergeIncoming rejects duplicates and enforces the file limit', () => {
  const base = { type: 'text/plain', lastModified: 5 };
  const one = { id: 'f1', name: 'a.txt', size: 10, ...base };
  const existing = [{ ...createItem(one), key: fileKey(one) }];
  const result = mergeIncoming(existing, [
    { ...one, id: 'f2' },
    { id: 'f3', ...base, name: 'a.txt', size: 11 },
    { id: 'f4', ...base, name: 'a.txt', size: 10, lastModified: 99 },
    { id: 'f5', ...base, name: 'b.txt', size: 10 },
  ]);
  assert.deepEqual(result.accepted.map((i) => i.id), ['f3', 'f5']);
  assert.deepEqual(result.rejected, [
    { name: 'a.txt', reason: 'duplicate' },
    { name: 'a.txt', reason: 'duplicate' },
  ]);
  assert.equal(result.accepted[0].status, 'pending');

  const many = Array.from({ length: 5 }, (_, i) => ({ id: `n${i}`, name: `n${i}.txt`, size: i + 1, ...base }));
  const limited = mergeIncoming([], many, { maxFiles: 3 });
  assert.equal(limited.accepted.length, 3);
  assert.equal(limited.rejected.length, 2);
  assert.equal(limited.rejected.every((r) => r.reason === 'limit'), true);
  assert.equal(MAX_FILES, 30);
});

test('summarize adds up sizes, savings and target results', () => {
  const items = [
    { size: 1000, status: 'done', resultBytes: 400, resultBlob: {} },
    { size: 2000, status: 'over', resultBytes: 2500, resultBlob: {} },
    { size: 500, status: 'unsupported', resultBytes: 500 },
    { size: 300, status: 'error', resultBytes: null },
    { size: 700, status: 'pending', resultBytes: null },
  ];
  const s = summarize(items, 2 * MB);
  assert.equal(s.total, 5);
  assert.equal(s.originalBytes, 4500);
  assert.equal(s.resultBytes, 3700);
  assert.equal(s.savedBytes, 800);
  assert.equal(s.savedPercent, 17.8);
  assert.equal(s.ready, 2);
  assert.equal(s.pending, 1);
  assert.equal(s.met, 1);
  assert.equal(s.over, 1);
  assert.equal(s.unsupported, 1);
  assert.equal(s.failed, 1);
  assert.equal(s.applicable, 2);
  assert.equal(s.allDone, false);
});

test('summarize handles empty, warning and no-target cases', () => {
  const empty = summarize([], 5 * MB);
  assert.equal(empty.total, 0);
  assert.equal(empty.allDone, false);
  assert.equal(empty.savedPercent, 0);
  assert.equal(empty.resultBytes, 0);

  const warn = summarize([{ size: 100, status: 'warn', resultBytes: 130 }], 5 * MB);
  assert.equal(warn.ready, 1);
  assert.equal(warn.met, 1);
  assert.equal(warn.over, 0);
  assert.equal(warn.savedPercent, -30);
  assert.equal(warn.allDone, true);

  const noTarget = summarize([{ size: 1000, status: 'done', resultBytes: 500 }], null);
  assert.equal(noTarget.applicable, 0);
  assert.equal(noTarget.met, 0);
  assert.equal(noTarget.savedPercent, 50);
  assert.equal(noTarget.allDone, true);
});
