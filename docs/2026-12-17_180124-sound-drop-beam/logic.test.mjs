import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PAYLOAD_BYTES,
  MAX_HISTORY_ITEMS,
  validateText,
  capacityInfo,
  byteLengthOf,
  crc16,
  buildFrame,
  bytesFromNibbles,
  symbolCountForBytes,
  durationForBytes,
  describeError,
  micErrorMessage,
  formatDuration,
  parseHistory,
  serializeHistory,
  addHistory,
  removeHistory,
  sanitizeEntry,
  formatRelativeTime,
  makeHistoryId,
  toneFrequency,
  SYNC_FREQ,
  SYNC_INDEX,
} from './logic.js';

test('validateText rejects empty and whitespace-only input', () => {
  assert.equal(validateText('').ok, false);
  assert.equal(validateText('').code, 'empty');
  assert.equal(validateText('   \n\t ').code, 'empty');
  assert.equal(validateText(null).ok, false);
  assert.match(validateText('').message, /입력/);
});

test('validateText accepts text within 200 bytes and rejects one byte more', () => {
  const ok = validateText('안녕하세요');
  assert.equal(ok.ok, true);
  assert.equal(ok.bytes, 15);

  const exact = 'a'.repeat(MAX_PAYLOAD_BYTES);
  assert.equal(validateText(exact).ok, true);

  const over = validateText('a'.repeat(MAX_PAYLOAD_BYTES + 1));
  assert.equal(over.ok, false);
  assert.equal(over.code, 'too-long');
  assert.match(over.message, /201바이트/);

  const koreanOver = validateText('가'.repeat(67));
  assert.equal(koreanOver.code, 'too-long');
  assert.equal(koreanOver.bytes, 201);
});

test('capacityInfo reports bytes, ratio, over flag and duration', () => {
  const empty = capacityInfo('');
  assert.equal(empty.bytes, 0);
  assert.equal(empty.ratio, 0);
  assert.equal(empty.over, false);

  const half = capacityInfo('a'.repeat(100));
  assert.equal(half.remaining, 100);
  assert.equal(half.ratio, 0.5);
  assert.equal(half.durationSec, durationForBytes(100));

  const over = capacityInfo('a'.repeat(250));
  assert.equal(over.over, true);
  assert.equal(over.ratio, 1);
  assert.equal(over.remaining, 0);
});

test('byteLengthOf counts UTF-8 bytes', () => {
  assert.equal(byteLengthOf('abc'), 3);
  assert.equal(byteLengthOf('한'), 3);
  assert.equal(byteLengthOf('😀'), 4);
  assert.equal(byteLengthOf(null), 0);
});

test('crc16 matches the CRC-16/CCITT-FALSE check vector', () => {
  const bytes = new TextEncoder().encode('123456789');
  assert.equal(crc16(bytes), 0x29b1);
  assert.equal(crc16(new Uint8Array(0)), 0xffff);
});

test('buildFrame prefixes length and appends a valid big-endian CRC', () => {
  const text = 'wifi: cafe / 1234';
  const { frame, nibbles, byteLength } = buildFrame(text);
  const payload = new TextEncoder().encode(text);
  assert.equal(byteLength, payload.length);
  assert.equal(frame.length, payload.length + 3);
  assert.equal(frame[0], payload.length);
  assert.deepEqual(frame.subarray(1, 1 + payload.length), payload);
  const crc = crc16(frame.subarray(0, 1 + payload.length));
  assert.equal(frame[1 + payload.length], crc >> 8);
  assert.equal(frame[2 + payload.length], crc & 0xff);
  assert.equal(nibbles.length, frame.length * 2);
  assert.equal(nibbles[0], payload.length >> 4);
  assert.equal(nibbles[1], payload.length & 0x0f);
  assert.deepEqual(bytesFromNibbles(nibbles), frame);
});

test('buildFrame refuses empty and oversized payloads', () => {
  assert.throws(() => buildFrame(''), RangeError);
  assert.throws(() => buildFrame('a'.repeat(MAX_PAYLOAD_BYTES + 1)), RangeError);
});

test('symbolCountForBytes counts preamble, data nibbles and end sync', () => {
  assert.equal(symbolCountForBytes(1), 6 + 2 * 4 + 2);
  assert.equal(symbolCountForBytes(10), 6 + 2 * 13 + 2);
  assert.equal(durationForBytes(10), symbolCountForBytes(10) * 0.05);
});

test('toneFrequency maps data nibbles and sync index to distinct frequencies', () => {
  const freqs = new Set();
  for (let i = 0; i <= 16; i++) freqs.add(toneFrequency(i));
  assert.equal(freqs.size, 17);
  assert.equal(toneFrequency(SYNC_INDEX), SYNC_FREQ);
  assert.equal(toneFrequency(0), 1400);
  assert.equal(toneFrequency(15), 4100);
});

test('describeError returns distinct Korean messages for every code', () => {
  const codes = ['checksum', 'bad-signal', 'truncated', 'no-sync', 'encoding', 'empty', 'too-long', 'unknown'];
  const messages = codes.map((code) => describeError(code));
  for (const message of messages) {
    assert.equal(typeof message, 'string');
    assert.ok(message.length > 5);
  }
  assert.equal(new Set(messages).size, codes.length);
  assert.match(describeError('checksum'), /체크섬/);
});

test('micErrorMessage maps permission and device errors', () => {
  assert.match(micErrorMessage('NotAllowedError'), /권한/);
  assert.match(micErrorMessage('NotFoundError'), /마이크를 찾지/);
  assert.match(micErrorMessage('NotReadableError'), /다른 앱/);
  assert.match(micErrorMessage('WeirdError'), /마이크를 열지 못했어요/);
});

test('formatDuration formats seconds and minutes', () => {
  assert.equal(formatDuration(0), '0.0초');
  assert.equal(formatDuration(0.8), '0.8초');
  assert.equal(formatDuration(59.94), '59.9초');
  assert.equal(formatDuration(61), '1분 1초');
  assert.equal(formatDuration(-3), '0.0초');
  assert.equal(formatDuration(Number.NaN), '0.0초');
});

test('parseHistory tolerates broken JSON and filters invalid entries', () => {
  assert.deepEqual(parseHistory('not json'), []);
  assert.deepEqual(parseHistory(''), []);
  assert.deepEqual(parseHistory([]), []);
  assert.deepEqual(parseHistory(null), []);
  assert.deepEqual(parseHistory('{"a":1}'), []);
  const raw = JSON.stringify([
    { id: '1', direction: 'sent', text: 'hello', at: 100 },
    { id: '2', direction: 'other', text: 'nope', at: 200 },
    { id: '3', direction: 'received', text: '', at: 300 },
    { id: '4', direction: 'received', text: '가'.repeat(100), at: 400 },
    null,
    'x',
  ]);
  const parsed = parseHistory(raw);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].id, '1');
});

test('serializeHistory round-trips through parseHistory', () => {
  const list = [
    { id: 'a', direction: 'sent', text: 'https://example.com', at: 10 },
    { id: 'b', direction: 'received', text: '비밀번호 1234', at: 20 },
  ];
  assert.deepEqual(parseHistory(serializeHistory(list)), list);
  assert.equal(serializeHistory([{ id: 'bad', direction: 'x', text: 't', at: 1 }]), '[]');
  assert.equal(serializeHistory(null), '[]');
});

test('addHistory puts newest first, keeps limit and drops invalid entries', () => {
  let list = [];
  for (let i = 0; i < MAX_HISTORY_ITEMS + 5; i++) {
    list = addHistory(list, { id: `id-${i}`, direction: 'sent', text: `note ${i}`, at: i });
  }
  assert.equal(list.length, MAX_HISTORY_ITEMS);
  assert.equal(list[0].id, `id-${MAX_HISTORY_ITEMS + 4}`);
  assert.equal(list[list.length - 1].id, 'id-5');

  const invalid = addHistory(list, { id: 'x', direction: 'bogus', text: 'no', at: 1 });
  assert.equal(invalid.length, MAX_HISTORY_ITEMS);

  const replaced = addHistory(list, { id: list[0].id, direction: 'received', text: 'updated', at: 999 }, 3);
  assert.equal(replaced.length, 3);
  assert.equal(replaced[0].text, 'updated');
  assert.equal(new Set(replaced.map((item) => item.id)).size, replaced.length);

  assert.deepEqual(addHistory(null, null), []);
});

test('removeHistory removes by id and tolerates bad input', () => {
  const list = [
    { id: 'a', direction: 'sent', text: 'a', at: 1 },
    { id: 'b', direction: 'sent', text: 'b', at: 2 },
  ];
  assert.deepEqual(removeHistory(list, 'a').map((item) => item.id), ['b']);
  assert.deepEqual(removeHistory(list, 'missing').map((item) => item.id), ['a', 'b']);
  assert.deepEqual(removeHistory(null, 'a'), []);
});

test('sanitizeEntry fills missing ids and timestamps', () => {
  const entry = sanitizeEntry({ direction: 'received', text: 'hi' });
  assert.equal(entry.id, '0-received');
  assert.equal(entry.at, 0);
  assert.deepEqual(sanitizeEntry({ direction: 'sent', text: 'x', at: 5 }), {
    id: '5-sent',
    direction: 'sent',
    text: 'x',
    at: 5,
  });
  assert.equal(sanitizeEntry('nope'), null);
});

test('formatRelativeTime describes recent and older timestamps in Korean', () => {
  const now = new Date(2026, 11, 17, 15, 30, 0).getTime();
  assert.equal(formatRelativeTime(now - 5000, now), '방금 전');
  assert.equal(formatRelativeTime(now - 5 * 60000, now), '5분 전');
  assert.equal(formatRelativeTime(now - 2 * 3600000, now), '2시간 전');
  assert.equal(formatRelativeTime(new Date(2026, 11, 10, 9, 5, 0).getTime(), now), '12월 10일 09:05');
  assert.equal(formatRelativeTime(now + 10000, now), '방금 전');
});

test('makeHistoryId includes direction and time', () => {
  assert.equal(makeHistoryId('sent', 123, 7), 'sent-123-7');
  assert.notEqual(makeHistoryId('sent', 123, 1), makeHistoryId('sent', 123, 2));
});
