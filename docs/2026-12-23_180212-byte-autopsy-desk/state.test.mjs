import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addBookmark, removeBookmark, createSession, parseSessions, serializeSessions,
  upsertSession, removeSession, findSession, buildReportModel, formatBytes,
  formatDateTime, MAX_BOOKMARKS, MAX_SESSIONS,
} from './state.js';

test('formatBytes and formatDateTime', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(1023), '1023 B');
  assert.equal(formatBytes(1024), '1.0 KB');
  assert.equal(formatBytes(15400), '15 KB');
  assert.equal(formatBytes(5 * 1024 * 1024), '5.00 MB');
  assert.equal(formatDateTime(0).length, 16);
  assert.equal(formatDateTime('nope'), '—');
});

test('addBookmark validates ranges and prevents duplicates', () => {
  const bad = addBookmark([], { offset: -1, length: 4 }, 100);
  assert.equal(bad.ok, false);
  assert.equal(addBookmark([], { offset: 0, length: 0 }, 100).ok, false);
  assert.equal(addBookmark([], { offset: 0, length: 1.5 }, 100).ok, false);
  assert.equal(addBookmark([], { offset: 100, length: 1 }, 100).ok, false);
  assert.equal(addBookmark([], { offset: 95, length: 10 }, 100).ok, false);
  assert.equal(addBookmark([], { offset: 0, length: 4 }, 0).ok, false);

  const first = addBookmark([], { offset: 20, length: 8, label: '  두 번째   구간 ', preview: 'AA BB' }, 100, 1234);
  assert.equal(first.ok, true);
  assert.equal(first.bookmark.id, 'bm-1');
  assert.equal(first.bookmark.label, '두 번째 구간');
  assert.equal(first.bookmark.createdAt, 1234);
  assert.equal(first.bookmark.preview, 'AA BB');

  const dup = addBookmark(first.list, { offset: 20, length: 8 }, 100);
  assert.equal(dup.ok, false);
  assert.match(dup.error, /이미 북마크/);

  const second = addBookmark(first.list, { offset: 4, length: 2 }, 100);
  assert.equal(second.ok, true);
  assert.equal(second.bookmark.id, 'bm-2');
  assert.equal(second.bookmark.label, '구간 0x00000004');
  assert.deepEqual(second.list.map((b) => b.offset), [4, 20]);
});

test('addBookmark enforces the maximum count', () => {
  let list = [];
  for (let i = 0; i < MAX_BOOKMARKS; i++) {
    const res = addBookmark(list, { offset: i, length: 1 }, 1000);
    assert.equal(res.ok, true);
    list = res.list;
  }
  const over = addBookmark(list, { offset: 500, length: 1 }, 1000);
  assert.equal(over.ok, false);
  assert.match(over.error, /최대/);
});

test('removeBookmark returns a new list without the id', () => {
  const list = [{ id: 'bm-1', offset: 0, length: 1 }, { id: 'bm-2', offset: 5, length: 1 }];
  const next = removeBookmark(list, 'bm-1');
  assert.equal(next.length, 1);
  assert.equal(next[0].id, 'bm-2');
  assert.equal(list.length, 2);
  assert.deepEqual(removeBookmark(null, 'x'), []);
});

test('createSession builds a stable id and clones/cleans bookmarks', () => {
  const s1 = createSession({
    name: 'dump.bin', size: 100, analyzedSize: 100, fingerprint: '100:aa:bb',
    bookmarks: [
      { id: 'bm-1', offset: 10, length: 4, label: '헤더', preview: '00 01', createdAt: 5 },
      { id: 'x', offset: -3, length: 2 },
      null,
    ],
    notes: '메모 내용',
  }, 999);
  const s2 = createSession({ name: 'other', size: 1, analyzedSize: 1, fingerprint: '100:aa:bb', bookmarks: [], notes: '' }, 1);
  assert.equal(s1.id, s2.id);
  assert.equal(s1.bookmarks.length, 1);
  assert.equal(s1.bookmarks[0].label, '헤더');
  assert.equal(s1.savedAt, 999);
  assert.equal(s1.notes, '메모 내용');
  const big = createSession({ name: 'x'.repeat(500), size: 1, fingerprint: 'f', notes: 'n'.repeat(9000) }, 2);
  assert.equal(big.name.length, 120);
  assert.equal(big.notes.length, 4000);
});

test('upsertSession replaces same fingerprint and caps the list', () => {
  let list = [];
  for (let i = 0; i < MAX_SESSIONS + 5; i++) {
    list = upsertSession(list, createSession({ name: `f${i}.bin`, size: 10, analyzedSize: 10, fingerprint: `fp-${i}`, bookmarks: [], notes: '' }, i));
  }
  assert.equal(list.length, MAX_SESSIONS);
  assert.equal(list[0].name, `f${MAX_SESSIONS + 4}.bin`);
  const updated = createSession({ name: 'f-new.bin', size: 10, analyzedSize: 10, fingerprint: `fp-${MAX_SESSIONS + 4}`, bookmarks: [], notes: '바뀜' }, 777);
  const replaced = upsertSession(list, updated);
  assert.equal(replaced.length, MAX_SESSIONS);
  assert.equal(replaced[0].notes, '바뀜');
  assert.equal(replaced.filter((s) => s.fingerprint === updated.fingerprint).length, 1);
});

test('serialize/parse sessions round-trips and survives garbage', () => {
  const list = [
    createSession({ name: 'a.bin', size: 50, analyzedSize: 50, fingerprint: '50:aa:bb', bookmarks: [{ offset: 3, length: 2, label: '구간' }], notes: 'hi' }, 100),
  ];
  const raw = serializeSessions(list);
  assert.deepEqual(parseSessions(raw), list);
  assert.deepEqual(parseSessions('not json'), []);
  assert.deepEqual(parseSessions(''), []);
  assert.deepEqual(parseSessions('{"version":1,"sessions":[{"id":1},{"id":"ok","name":"n","fingerprint":"f","bookmarks":[]}]}').map((s) => s.id), ['ok']);
  assert.deepEqual(parseSessions(null), []);
  const legacy = JSON.stringify([list[0]]);
  assert.equal(parseSessions(legacy).length, 1);
  const withBadBookmarks = JSON.stringify({ sessions: [{ id: 's1', name: 'n', fingerprint: 'f', size: 10, bookmarks: [{ offset: 99, length: 1 }, { offset: 1, length: 1 }], notes: 5 }] });
  const parsed = parseSessions(withBadBookmarks);
  assert.equal(parsed[0].bookmarks.length, 1);
  assert.equal(parsed[0].bookmarks[0].offset, 1);
  assert.equal(parsed[0].notes, '5');
});

test('findSession and removeSession', () => {
  const a = createSession({ name: 'a', size: 1, fingerprint: 'fp-a', bookmarks: [] }, 1);
  const b = createSession({ name: 'b', size: 1, fingerprint: 'fp-b', bookmarks: [] }, 2);
  const list = [a, b];
  assert.equal(findSession(list, 'fp-b').name, 'b');
  assert.equal(findSession(list, 'missing'), null);
  assert.equal(findSession(null, 'fp-a'), null);
  const removed = removeSession(list, a.id);
  assert.deepEqual(removed.map((s) => s.name), ['b']);
  assert.equal(list.length, 2);
  assert.deepEqual(removeSession(undefined, 'x'), []);
});

test('buildReportModel assembles meta and sections', () => {
  const model = buildReportModel({
    name: 'sample.bin',
    sizeText: '15 KB',
    analyzedText: '15 KB 전체',
    fingerprintShort: 'ABCDEF0123456789',
    headerText: 'PNG 이미지',
    verdictLabel: '확장자와 헤더 일치',
    verdictDetail: '.bin 확장자와 머리 시그니처가 맞습니다.',
    embedded: [{ offset: 100, name: 'PDF 문서', note: '"%PDF-"' }],
    entropy: { avg: 5.1, max: 7.95, highRatio: 0.6, padRatio: 0.1, highRegions: [{ offset: 4096, length: 9000 }], padRegions: [{ offset: 2048, length: 2048 }] },
    stringTotal: 12,
    bookmarks: [{ offset: 16, length: 8, label: 'IHDR', preview: '00 00 00 0D' }],
    notes: '첫 줄\n둘째 줄',
  });
  assert.equal(model.title, 'sample.bin 해부 리포트');
  assert.equal(model.meta.length, 6);
  assert.equal(model.meta[0][1], 'sample.bin');
  assert.equal(model.sections.length, 6);
  assert.match(model.sections[1].lines[0], /평균 5.10/);
  assert.ok(model.sections[1].lines.some((l) => l.includes('0x00001000')));
  assert.equal(model.sections[2].rows.length, 1);
  assert.equal(model.sections[2].rows[0][1], 'PDF 문서');
  assert.equal(model.sections[4].rows.length, 1);
  assert.deepEqual(model.sections[5].lines, ['첫 줄', '둘째 줄']);

  const empty = buildReportModel({ name: '', embedded: [], bookmarks: [], notes: '' });
  assert.ok(empty.title.includes('파일'));
  assert.ok(empty.sections[2].lines[0].includes('찾지 못했습니다'));
  assert.deepEqual(empty.sections[5].lines, ['메모 없음']);
  assert.equal(empty.meta[0][1], '(이름 없음)');
});
