import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PRESETS, MAX_INDEX_BYTES,
  parseTimestamp, parseTimestampValue, parseLine, parseJsonObject,
  detectFormat, normalizeLevel, levelFromText,
  defaultFilters, normalizeFilters, compileRegex, validateFilters,
  matchesFilter, filterEntries, computeLevelCounts,
  buildHistogram, splitIncrementalLines, looksBinary,
  formatBytes, formatCount, formatTimestamp, formatRowTime, formatClock,
  msToInputValue, inputValueToMs, indexNotice,
  buildExportText, buildCopyText,
  sanitizePreset, parsePresets, serializePresets, buildPreset, upsertPreset, removePreset,
  sampleLogLines, FORMATS,
} from './logic.mjs';

const utc = (y, mo, d, h, mi, s, ms = 0) => Date.UTC(y, mo - 1, d, h, mi, s, ms);

test('ISO 타임스탬프를 UTC로 파싱한다', () => {
  assert.equal(parseTimestamp('2026-12-26T18:00:14Z INFO started', 'iso'), utc(2026, 12, 26, 18, 0, 14));
  assert.equal(parseTimestamp('2026-12-26 18:00:14,250 WARN x', 'iso'), utc(2026, 12, 26, 18, 0, 14, 250));
  assert.equal(parseTimestamp('2026-12-26T18:00:00.5Z', 'iso'), utc(2026, 12, 26, 18, 0, 0, 500));
  assert.equal(parseTimestamp('[2026-12-26 18:00:14] ERROR x', 'iso'), utc(2026, 12, 26, 18, 0, 14));
  assert.equal(parseTimestamp('2026-12-26T18:00:14+09:00 INFO', 'iso'), utc(2026, 12, 26, 9, 0, 14));
  assert.equal(parseTimestamp('2026-12-26T18:00:14+0900', 'iso'), utc(2026, 12, 26, 9, 0, 14));
  assert.equal(parseTimestamp('no timestamp here', 'iso'), null);
  assert.equal(parseTimestamp('2026-13-40 18:00:14', 'iso'), null);
});

test('Nginx 접근 로그 시각을 파싱한다', () => {
  const line = '127.0.0.1 - - [26/Dec/2026:09:00:01 +0900] "GET / HTTP/1.1" 200 12';
  assert.equal(parseTimestamp(line, 'nginx'), utc(2026, 12, 26, 0, 0, 1));
  assert.equal(parseTimestamp('26/Feb/2026:09:00:01 +0000', 'nginx'), utc(2026, 2, 26, 9, 0, 1));
  assert.equal(parseTimestamp('xx/Dec/2026:09:00:01 +0000', 'nginx'), null);
});

test('Syslog 시각은 2000년 기준으로 파싱한다', () => {
  assert.equal(parseTimestamp('Dec 26 09:00:01 host app[1]: hello', 'syslog'), utc(2000, 12, 26, 9, 0, 1));
  assert.equal(parseTimestamp('<34>Dec  5 09:00:01 host', 'syslog'), utc(2000, 12, 5, 9, 0, 1));
  assert.equal(parseTimestamp('Dec 26 25:00:01 host', 'syslog'), null);
  assert.equal(parseTimestamp('Xxx 26 09:00:01 host', 'syslog'), null);
});

test('Epoch 초·밀리초를 파싱한다', () => {
  assert.equal(parseTimestamp('1798275600 INFO hello', 'epoch_s'), 1798275600000);
  assert.equal(parseTimestamp('[1798275600.250] INFO hello', 'epoch_s'), 1798275600250);
  assert.equal(parseTimestamp('1798275600123 WARN slow', 'epoch_ms'), 1798275600123);
  assert.equal(parseTimestamp('12345 not epoch', 'epoch_ms'), null);
  assert.equal(parseTimestamp('req=1798275600 trace', 'epoch_s'), null);
});

test('JSON 타임스탬프 필드를 파싱한다', () => {
  assert.equal(parseTimestamp('{"ts":"2026-12-26T09:00:00Z","msg":"a"}', 'json'), utc(2026, 12, 26, 9, 0, 0));
  assert.equal(parseTimestamp('{"time":1798275600000,"msg":"a"}', 'json'), 1798275600000);
  assert.equal(parseTimestamp('{"@timestamp":"2026-12-26T09:00:00.123Z"}', 'json'), utc(2026, 12, 26, 9, 0, 0, 123));
  assert.equal(parseTimestamp('{"msg":"no time"}', 'json'), null);
  assert.equal(parseTimestamp('plain text', 'json'), null);
  assert.equal(parseJsonObject('[1,2]'), null);
  assert.equal(parseJsonObject('{broken'), null);
  assert.equal(parseTimestampValue(1798275600), 1798275600000);
  assert.equal(parseTimestampValue('1798275600'), 1798275600000);
  assert.equal(parseTimestampValue('1798275600123'), 1798275600123);
  assert.equal(parseTimestampValue(true), null);
});

test('형식 자동 감지가 대표 로그를 구분한다', () => {
  const isoLines = Array.from({ length: 10 }, (_, i) => `2026-12-26 09:00:0${i % 10} INFO line ${i}`);
  assert.equal(detectFormat(isoLines).id, 'iso');
  assert.equal(detectFormat(['127.0.0.1 - - [26/Dec/2026:09:00:01 +0000] "GET /" 200 1']).id, 'nginx');
  assert.equal(detectFormat(['Dec 26 09:00:01 host app: hi', 'Dec 26 09:00:02 host app: yo']).id, 'syslog');
  assert.equal(detectFormat(['1798275600 INFO a', '1798275601 INFO b']).id, 'epoch_s');
  assert.equal(detectFormat(['1798275600123 INFO a', '1798275600124 INFO b']).id, 'epoch_ms');
  assert.equal(detectFormat(['{"ts":"2026-12-26T09:00:00Z","level":"info","msg":"ok"}']).id, 'json');
  assert.equal(detectFormat(['INFO plain one', 'WARN plain two']).id, 'none');
  assert.equal(detectFormat([]).id, 'none');
  assert.equal(detectFormat(null).id, 'none');
  const mixed = [...isoLines, ...Array.from({ length: 10 }, () => 'stack trace without time')];
  assert.equal(detectFormat(mixed).id, 'iso');
});

test('등급 문자열을 정규화한다', () => {
  assert.equal(normalizeLevel('warning'), 'WARN');
  assert.equal(normalizeLevel('err'), 'ERROR');
  assert.equal(normalizeLevel('CRITICAL'), 'ERROR');
  assert.equal(normalizeLevel('notice'), 'INFO');
  assert.equal(normalizeLevel('trace'), 'TRACE');
  assert.equal(normalizeLevel('banana'), 'OTHER');
  assert.equal(normalizeLevel(''), 'OTHER');
  assert.equal(normalizeLevel(50), 'ERROR');
  assert.equal(normalizeLevel(30), 'INFO');
  assert.equal(levelFromText('2026-12-26 09:00:00 WARN disk almost full'), 'WARN');
  assert.equal(levelFromText('2026-12-26 09:00:00 request ok'), 'OTHER');
  assert.equal(levelFromText('2026-12-26 09:00:00 ERROR then INFO'), 'ERROR');
});

test('parseLine이 원문·시각·등급·메시지를 만든다', () => {
  const e = parseLine('2026-12-26 09:00:00 ERROR [api] timeout req=1', 4, 'iso');
  assert.deepEqual(e, {
    no: 5,
    raw: '2026-12-26 09:00:00 ERROR [api] timeout req=1',
    ts: utc(2026, 12, 26, 9, 0, 0),
    level: 'ERROR',
    msg: '2026-12-26 09:00:00 ERROR [api] timeout req=1',
  });
  const j = parseLine('{"ts":"2026-12-26T09:00:00Z","level":"warn","msg":"slow query","db":"orders"}', 0, 'json');
  assert.equal(j.ts, utc(2026, 12, 26, 9, 0, 0));
  assert.equal(j.level, 'WARN');
  assert.equal(j.msg, 'slow query');
  assert.equal(j.no, 1);
  const pino = parseLine('{"level":50,"time":1798275600000,"msg":"boom"}', 1, 'json');
  assert.equal(pino.level, 'ERROR');
  assert.equal(pino.ts, 1798275600000);
  const broken = parseLine('{not json} ERROR x', 2, 'json');
  assert.equal(broken.level, 'ERROR');
  assert.equal(broken.ts, null);
  const noLevel = parseLine('2026-12-26 09:00:00 just text', 0, 'iso');
  assert.equal(noLevel.level, 'OTHER');
  const noneFmt = parseLine('plain line', 0, 'none');
  assert.equal(noneFmt.ts, null);
});

test('compileRegex와 validateFilters가 잘못된 입력을 알려준다', () => {
  const ok = compileRegex('timeout|refused', true);
  assert.equal(ok.ok, true);
  assert.equal(ok.regex.test('connection REFUSED'), false);
  assert.equal(ok.regex.test('connection refused'), true);
  const empty = compileRegex('');
  assert.equal(empty.ok, true);
  assert.equal(empty.regex, null);
  const bad = compileRegex('(unclosed');
  assert.equal(bad.ok, false);
  assert.equal(bad.regex, null);
  assert.ok(bad.error.includes('정규식'));
  assert.equal(validateFilters(defaultFilters()).length, 0);
  assert.equal(validateFilters({ ...defaultFilters(), useRegex: true, query: '[' }).length, 1);
  assert.equal(validateFilters({ ...defaultFilters(), from: 200, to: 100 }).length, 1);
  assert.equal(validateFilters({ ...defaultFilters(), from: 100, to: 200 }).length, 0);
});

test('normalizeFilters가 안전한 기본값을 채운다', () => {
  const f = normalizeFilters({ level: 'NOPE', from: NaN, to: '123', query: 5, useRegex: 1 });
  assert.deepEqual(f, { level: 'ALL', from: null, to: null, query: '5', useRegex: true, caseSensitive: false });
  assert.deepEqual(normalizeFilters(null), defaultFilters());
});

function fixture() {
  const raw = [
    '2026-12-26 09:00:00 INFO started service',
    '2026-12-26 09:10:00 WARN slow query table=orders',
    '2026-12-26 09:20:00 ERROR upstream timeout host=db',
    '2026-12-26 09:30:00 INFO request ok status=200',
    '2026-12-26 09:40:00 ERROR connection refused host=redis',
    'missing timestamp line with timeout',
  ];
  return raw.map((line, i) => parseLine(line, i, 'iso'));
}

test('필터: 등급·텍스트·대소문자·정규식', () => {
  const entries = fixture();
  assert.equal(filterEntries(entries, { level: 'ERROR' }).length, 2);
  assert.equal(filterEntries(entries, { level: 'OTHER' }).length, 1);
  assert.equal(filterEntries(entries, { query: 'timeout' }).length, 2);
  assert.equal(filterEntries(entries, { query: 'TIMEOUT' }).length, 2);
  assert.equal(filterEntries(entries, { query: 'TIMEOUT', caseSensitive: true }).length, 0);
  assert.equal(filterEntries(entries, { query: '  refused  ' }).length, 1);
  assert.equal(filterEntries(entries, { query: 'timeout', level: 'ERROR' }).length, 1);
  assert.equal(filterEntries(entries, { query: 'timeout', level: 'WARN' }).length, 0);
  assert.equal(filterEntries(entries, { useRegex: true, query: 'status=\\d+' }).length, 1);
  assert.equal(filterEntries(entries, { useRegex: true, query: 'host=(db|redis)' }).length, 2);
  assert.equal(filterEntries(entries, { useRegex: true, query: 'timeout', caseSensitive: true }).length, 2);
  assert.equal(filterEntries(entries, { useRegex: true, query: '(unclosed' }).length, 6);
});

test('필터: 시간 범위와 뒤집힌 범위', () => {
  const entries = fixture();
  const from = utc(2026, 12, 26, 9, 10, 0);
  const to = utc(2026, 12, 26, 9, 30, 0);
  const res = filterEntries(entries, { from, to });
  assert.deepEqual(res, [1, 2, 3]);
  assert.deepEqual(filterEntries(entries, { from, to: utc(2026, 12, 26, 9, 10, 0) }), [1]);
  assert.deepEqual(filterEntries(entries, { from: utc(2026, 12, 26, 0, 0, 0) }).includes(5), false);
  const inverted = filterEntries(entries, { from: to, to: from });
  assert.equal(inverted.length, 6);
  assert.equal(matchesFilter(entries[2], { query: 'host=db', from, to }), true);
  assert.equal(matchesFilter(entries[2], { from: to, to: from }), true);
  assert.equal(matchesFilter(null), false);
});

test('등급별 개수를 센다', () => {
  const entries = fixture();
  const counts = computeLevelCounts(entries, [0, 1, 2, 4]);
  assert.equal(counts.INFO, 1);
  assert.equal(counts.WARN, 1);
  assert.equal(counts.ERROR, 2);
  assert.equal(counts.DEBUG, 0);
  assert.equal(counts.OTHER, 0);
  assert.equal(computeLevelCounts(entries).OTHER, 1);
});

test('히스토그램은 일치 줄을 시간 버킷으로 묶는다', () => {
  const entries = fixture();
  const h = buildHistogram(entries, [0, 1, 2, 3, 4], 10);
  assert.equal(h.hasTime, true);
  assert.equal(h.total, 5);
  assert.equal(h.min, utc(2026, 12, 26, 9, 0, 0));
  assert.equal(h.max, utc(2026, 12, 26, 9, 40, 0));
  const sum = h.buckets.reduce((a, b) => a + b.count, 0);
  assert.equal(sum, 5);
  assert.equal(Math.max(...h.buckets.map((b) => b.count)), h.maxCount);
  assert.ok(h.buckets.length <= 10);
  assert.ok(h.buckets[0].start <= h.buckets[0].end);
  const onlyNoTime = buildHistogram(entries, [5], 10);
  assert.equal(onlyNoTime.hasTime, false);
  assert.deepEqual(onlyNoTime.buckets, []);
  const one = buildHistogram([{ ts: 1000 }], [0], 10);
  assert.equal(one.buckets.length, 1);
  assert.equal(one.buckets[0].count, 1);
  assert.equal(one.maxCount, 1);
  const empty = buildHistogram([], [], 10);
  assert.equal(empty.hasTime, false);
});

test('청크 경계에서 줄을 이어 붙인다', () => {
  let rem = '';
  const lines = [];
  const chunks = ['first line\nsec', 'ond line\r\nthird', ' line\nfourth partial'];
  for (const c of chunks) {
    const r = splitIncrementalLines(rem, c);
    lines.push(...r.lines);
    rem = r.remainder;
  }
  assert.deepEqual(lines, ['first line', 'second line', 'third line']);
  assert.equal(rem, 'fourth partial');
  const cr = splitIncrementalLines('abc\r', '\ndef\n');
  assert.deepEqual(cr.lines, ['abc', 'def']);
  assert.equal(cr.remainder, '');
  const cr2 = splitIncrementalLines('abc\r', '\ndef');
  assert.deepEqual(cr2.lines, ['abc']);
  assert.equal(cr2.remainder, 'def');
  const only = splitIncrementalLines('', 'a\nb\n');
  assert.deepEqual(only.lines, ['a', 'b']);
  assert.equal(only.remainder, '');
});

test('바이너리 느낌의 텍스트를 감지한다', () => {
  assert.equal(looksBinary('2026-12-26 INFO normal log\n'), false);
  assert.equal(looksBinary(''), false);
  assert.equal(looksBinary('\u0000\u0000\u0000binary'), true);
  assert.equal(looksBinary('ok ' + '\ufffd'.repeat(10)), true);
});

test('표시용 포매팅', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(5 * 1024 ** 3), '5.0 GB');
  assert.equal(formatBytes(-5), '0 B');
  assert.equal(formatBytes(MAX_INDEX_BYTES), '48.0 MB');
  assert.equal(formatCount(1234567), '1,234,567');
  assert.equal(formatCount(0), '0');
  const ts = utc(2026, 12, 26, 18, 5, 9, 42);
  assert.equal(formatTimestamp(ts), '2026-12-26 18:05:09.042');
  assert.equal(formatTimestamp(utc(2026, 12, 26, 18, 0, 0)), '2026-12-26 18:00:00');
  assert.equal(formatTimestamp(null), '—');
  assert.equal(formatRowTime(ts), '12-26 18:05:09.042');
  assert.equal(formatRowTime(null), '—');
  assert.equal(formatClock(ts), '18:05');
  assert.equal(formatClock(NaN), '');
});

test('datetime-local 입력값은 UTC로 왕복한다', () => {
  const ts = utc(2026, 12, 26, 18, 5, 9);
  assert.equal(msToInputValue(ts), '2026-12-26T18:05:09');
  assert.equal(inputValueToMs('2026-12-26T18:05:09'), ts);
  assert.equal(inputValueToMs('2026-12-26T18:05:09', true), ts + 999);
  assert.equal(inputValueToMs('2026-12-26T18:05'), utc(2026, 12, 26, 18, 5, 0));
  assert.equal(inputValueToMs(''), null);
  assert.equal(inputValueToMs('not a date'), null);
  assert.equal(inputValueToMs('2026-02-30T00:00:00'), null);
  assert.equal(inputValueToMs('2026-12-26 18:05:09'), null);
  assert.equal(msToInputValue(null), '');
});

test('큰 파일 안내 문구를 만든다', () => {
  assert.equal(indexNotice({ fileSize: 100, indexedLines: 10, truncated: false }), '');
  const msg = indexNotice({ fileSize: 5 * 1024 ** 3, indexedLines: 120000, truncated: true });
  assert.ok(msg.includes('48.0 MB'));
  assert.ok(msg.includes('120,000줄'));
  assert.ok(msg.includes('인덱싱'));
});

test('내보내기와 복사용 텍스트를 만든다', () => {
  const lines = ['a', 'b', 'c', 'd', 'e'];
  assert.equal(buildExportText(lines, [0, 2, 4]), 'a\nc\ne\n');
  assert.equal(buildExportText(lines, []), '');
  assert.equal(buildExportText(lines, [99, -1]), '');
  const full = buildCopyText(lines, [4, 3, 0]);
  assert.deepEqual(full, { text: 'e\nd\na', truncated: false, count: 3, total: 3 });
  const cut = buildCopyText(lines, [0, 1, 2, 3, 4], 3);
  assert.equal(cut.truncated, true);
  assert.equal(cut.count, 3);
  assert.equal(cut.total, 5);
  assert.equal(cut.text, 'a\nb\nc');
  assert.equal(buildCopyText([], [], 10).text, '');
});

test('프리셋 직렬화와 검증', () => {
  assert.deepEqual(parsePresets('not json'), []);
  assert.deepEqual(parsePresets('{"a":1}'), []);
  assert.deepEqual(parsePresets(null), []);
  const raw = JSON.stringify([
    { name: '  오류만  ', formatId: 'iso', filters: { level: 'ERROR', query: 'timeout', useRegex: true } },
    { name: '오류만', filters: {} },
    { name: '' },
    null,
    { name: '이상한 형식', formatId: 'wat', filters: { level: 'NOPE', from: 'x', to: 500 } },
  ]);
  const list = parsePresets(raw);
  assert.equal(list.length, 2);
  assert.equal(list[0].name, '오류만');
  assert.equal(list[0].filters.level, 'ERROR');
  assert.equal(list[0].filters.useRegex, true);
  assert.equal(list[0].formatId, 'iso');
  assert.equal(list[1].name, '이상한 형식');
  assert.equal(list[1].formatId, 'auto');
  assert.equal(list[1].filters.level, 'ALL');
  assert.equal(list[1].filters.from, null);
  assert.equal(list[1].filters.to, 500);
  assert.equal(sanitizePreset({ name: '   ' }), null);
  assert.ok(sanitizePreset({ name: 'x'.repeat(100) }).name.length <= 40);
  const round = parsePresets(serializePresets(list));
  assert.deepEqual(round, list);
  assert.deepEqual(parsePresets('[]'), []);
});

test('프리셋 이름 자동 생성·덮어쓰기·삭제', () => {
  assert.equal(buildPreset({ name: '', filters: {} }).name, '프리셋 1');
  const existing = [{ name: '프리셋 1' }, { name: '프리셋 2' }];
  assert.equal(buildPreset({ name: '', filters: {}, existing }).name, '프리셋 3');
  const custom = buildPreset({ name: '  장애 대응  ', filters: { query: 'timeout', level: 'ERROR' }, formatId: 'iso' });
  assert.equal(custom.name, '장애 대응');
  assert.equal(custom.formatId, 'iso');
  const list = upsertPreset(existing, custom);
  assert.equal(list.length, 3);
  const replaced = upsertPreset(list, { ...custom, filters: { ...custom.filters, query: 'refused' } });
  assert.equal(replaced.length, 3);
  assert.equal(replaced.find((p) => p.name === '장애 대응').filters.query, 'refused');
  let many = [];
  for (let i = 0; i < MAX_PRESETS + 5; i++) many = upsertPreset(many, { name: `p${i}`, filters: {} });
  assert.equal(many.length, MAX_PRESETS);
  assert.equal(many[0].name, 'p5');
  assert.equal(many[many.length - 1].name, `p${MAX_PRESETS + 4}`);
  assert.equal(removePreset(many, 'p5').length, MAX_PRESETS - 1);
  assert.equal(removePreset(many, '없음').length, MAX_PRESETS);
  assert.deepEqual(upsertPreset(null, null), []);
  assert.deepEqual(removePreset(null, 'x'), []);
});

test('샘플 로그는 결정적이고 자동 감지된다', () => {
  const a = sampleLogLines();
  const b = sampleLogLines();
  assert.equal(a.length, 90);
  assert.deepEqual(a, b);
  const det = detectFormat(a);
  assert.equal(det.id, 'iso');
  const entries = a.map((line, i) => parseLine(line, i, det.id));
  assert.ok(entries.every((e) => e.ts !== null));
  assert.ok(entries.some((e) => e.level === 'ERROR'));
  assert.ok(entries.some((e) => e.level === 'WARN'));
  assert.ok(entries.some((e) => e.level === 'INFO'));
  const errors = filterEntries(entries, { level: 'ERROR' });
  assert.ok(errors.length >= 5);
  const h = buildHistogram(entries, errors, 24);
  assert.equal(h.hasTime, true);
  assert.equal(h.total, errors.length);
});

test('형식 목록에는 6가지 파서가 있다', () => {
  assert.deepEqual(FORMATS.map((f) => f.id), ['iso', 'nginx', 'syslog', 'epoch_ms', 'epoch_s', 'json']);
  assert.equal(new Set(FORMATS.map((f) => f.id)).size, FORMATS.length);
});
