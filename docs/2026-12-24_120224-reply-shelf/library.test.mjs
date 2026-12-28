import test from 'node:test';
import assert from 'node:assert/strict';
import { STARTER_PACK } from './starter.js';
import {
  STORAGE_KEY,
  LIMITS,
  exportFilename,
  exportLibrary,
  installStarterPack,
  loadLibrary,
  mergeImported,
  missingStarterCount,
  parseImport,
  saveLibrary,
} from './logic.js';

function counter(prefix = 'id') {
  let n = 0;
  return () => `${prefix}-${++n}`;
}

function memoryStorage(initial) {
  const map = new Map();
  if (initial !== undefined) map.set(STORAGE_KEY, initial);
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    dump: () => map,
  };
}

test('기본 답장 팩: 5개 상황을 모두 덮고 빈칸이 들어 있다', () => {
  assert.equal(STARTER_PACK.length, 5);
  const keys = STARTER_PACK.map((t) => t.starterKey);
  assert.deepEqual(keys, ['shipping-delay', 'size-exchange', 'return-request', 'refund-status', 'restock-alert']);
  const allText = STARTER_PACK.map((t) => `${t.title} ${t.body}`).join('\n');
  for (const word of ['배송', '교환', '반품', '환불', '재입고']) assert.ok(allText.includes(word), word);
  for (const tpl of STARTER_PACK) {
    assert.ok(tpl.title.length <= LIMITS.title);
    assert.ok(tpl.body.length <= LIMITS.body);
    assert.ok(tpl.tags.length >= 1);
    assert.ok(/\{\{[^{}]+\}\}/.test(tpl.body), tpl.title);
  }
});

test('installStarterPack: 없는 기본 답장만 앞에 추가한다', () => {
  const result = installStarterPack([{ id: 'mine', title: '내 답장', body: '내용', tags: [] }], {
    now: 'T1',
    idFn: counter('pack'),
  });
  assert.equal(result.added, 5);
  assert.equal(result.snippets.length, 6);
  assert.deepEqual(result.snippets.map((s) => s.starterKey).filter(Boolean), STARTER_PACK.map((t) => t.starterKey));
  assert.equal(result.snippets[5].id, 'mine');
  for (const s of result.snippets.slice(0, 5)) {
    assert.equal(s.createdAt, 'T1');
    assert.equal(s.updatedAt, 'T1');
    assert.match(s.id, /^pack-/);
  }

  const again = installStarterPack(result.snippets, { now: 'T2', idFn: counter('again') });
  assert.equal(again.added, 0);
  assert.equal(again.snippets.length, 6);
  assert.deepEqual(again.snippets, result.snippets);
});

test('installStarterPack: 하나를 지우면 그 항목만 다시 채운다', () => {
  const installed = installStarterPack([], { now: 'T1', idFn: counter() });
  const edited = installed.snippets.map((s) => (s.starterKey === 'refund-status' ? { ...s, title: '내 말투로 고친 환불' } : s));
  const withoutReturn = edited.filter((s) => s.starterKey !== 'return-request');
  assert.equal(missingStarterCount(withoutReturn), 1);

  const refilled = installStarterPack(withoutReturn, { now: 'T2', idFn: counter('new') });
  assert.equal(refilled.added, 1);
  assert.equal(refilled.snippets.length, 5);
  assert.equal(refilled.snippets[0].starterKey, 'return-request');
  assert.ok(refilled.snippets.some((s) => s.title === '내 말투로 고친 환불'));
  assert.equal(missingStarterCount(refilled.snippets), 0);
});

test('missingStarterCount: 빈 목록은 5, 사용자 답장만 있으면 그대로 5', () => {
  assert.equal(missingStarterCount([]), 5);
  assert.equal(missingStarterCount([{ id: 'x', starterKey: 'unknown' }]), 5);
  assert.equal(missingStarterCount(undefined), 5);
});

test('exportLibrary: 버전과 시각, 답장 필드를 담은 JSON을 만든다', () => {
  const snippets = [
    {
      id: 'a',
      title: '배송 지연',
      body: '{{고객명}}님',
      tags: ['배송'],
      starterKey: 'shipping-delay',
      createdAt: 'T1',
      updatedAt: 'T2',
      secret: 'not-exported',
    },
    { id: 'b', title: '내 답장', body: '내용', tags: [], createdAt: 'T3', updatedAt: 'T3' },
  ];
  const text = exportLibrary(snippets, new Date('2026-12-24T03:00:00.000Z'));
  const data = JSON.parse(text);
  assert.equal(data.app, 'reply-shelf');
  assert.equal(data.version, 1);
  assert.equal(data.exportedAt, '2026-12-24T03:00:00.000Z');
  assert.equal(data.snippets.length, 2);
  assert.deepEqual(data.snippets[0], {
    id: 'a',
    title: '배송 지연',
    body: '{{고객명}}님',
    tags: ['배송'],
    createdAt: 'T1',
    updatedAt: 'T2',
    starterKey: 'shipping-delay',
  });
  assert.equal('starterKey' in data.snippets[1], false);
  assert.equal('secret' in data.snippets[0], false);
  assert.equal(JSON.parse(exportLibrary([], new Date(0))).snippets.length, 0);
});

test('exportLibrary → parseImport 왕복: 제목·내용·태그가 그대로 돌아온다', () => {
  const samples = [
    { id: 'a', title: '사이즈 교환', body: '안녕하세요 {{고객명}}님', tags: ['교환', '사이즈'], createdAt: 'T1', updatedAt: 'T1' },
    { id: 'b', title: '재입고', body: '{{상품명}} 입고돼요', tags: ['재입고'], createdAt: 'T2', updatedAt: 'T2' },
  ];
  const text = exportLibrary(samples);
  const parsed = parseImport(text);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.skipped, 0);
  assert.deepEqual(parsed.snippets, [
    { title: '사이즈 교환', body: '안녕하세요 {{고객명}}님', tags: ['교환', '사이즈'] },
    { title: '재입고', body: '{{상품명}} 입고돼요', tags: ['재입고'] },
  ]);
});

test('parseImport: 배열만 있는 JSON도 받고, 잘못된 항목은 건너뛴다', () => {
  const parsed = parseImport(JSON.stringify([
    { title: ' 좋은 답장 ', body: ' 내용 ', tags: ['태그', 3, null] },
    { title: '', body: '내용 없음 제목' },
    { title: '제목만' },
    '문자열',
    null,
    { title: 42, body: '숫자 제목' },
  ]));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.skipped, 5);
  assert.deepEqual(parsed.snippets, [{ title: '좋은 답장', body: '내용', tags: ['태그'] }]);
});

test('parseImport: 잘못된 입력에는 이유를 담은 오류를 돌려준다', () => {
  assert.equal(parseImport('').ok, false);
  assert.equal(parseImport('   ').ok, false);
  assert.equal(parseImport(null).ok, false);
  assert.equal(parseImport('{not json').ok, false);
  assert.equal(parseImport('{"foo": 1}').ok, false);
  assert.equal(parseImport('[]').ok, false);
  assert.equal(parseImport('{"snippets": []}').ok, false);
  assert.equal(parseImport('[{"title": "", "body": ""}]').ok, false);
  assert.match(parseImport('{bad').error, /JSON/);
  assert.match(parseImport('{"foo": 1}').error, /snippets/);
});

test('parseImport: 제목·내용 길이 제한을 넘는 항목은 거부한다', () => {
  const longTitle = parseImport(JSON.stringify([{ title: '가'.repeat(LIMITS.title + 1), body: '내용' }]));
  assert.equal(longTitle.ok, false);
  const longBody = parseImport(JSON.stringify([{ title: '제목', body: '가'.repeat(LIMITS.body + 1) }]));
  assert.equal(longBody.ok, false);
  const tooMany = Array.from({ length: LIMITS.snippets + 2 }, (_, i) => ({ title: `답장 ${i}`, body: '내용' }));
  const parsed = parseImport(JSON.stringify({ snippets: tooMany }));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.snippets.length, LIMITS.snippets);
  assert.equal(parsed.skipped, 2);
});

test('mergeImported: 새 id로 앞에 추가하고 정원을 넘으면 자른다', () => {
  const existing = [{ id: 'old', title: '기존', body: '내용', tags: [] }];
  const imported = [
    { title: '가져온 1', body: '내용 1', tags: ['a'], starterKey: 'shipping-delay' },
    { title: '가져온 2', body: '내용 2', tags: [] },
  ];
  const result = mergeImported(existing, imported, { now: 'T9', idFn: counter('imp') });
  assert.equal(result.added, 2);
  assert.equal(result.dropped, 0);
  assert.deepEqual(result.snippets.map((s) => s.id), ['imp-1', 'imp-2', 'old']);
  assert.equal(result.snippets[0].title, '가져온 1');
  assert.equal(result.snippets[0].createdAt, 'T9');
  assert.equal(result.snippets[0].updatedAt, 'T9');
  assert.equal('starterKey' in result.snippets[0], false);
  assert.equal(result.snippets[2], existing[0]);

  const full = Array.from({ length: LIMITS.snippets - 1 }, (_, i) => ({ id: `e${i}`, title: 't', body: 'b', tags: [] }));
  const limited = mergeImported(full, imported, { now: 'T9', idFn: counter('x') });
  assert.equal(limited.added, 1);
  assert.equal(limited.dropped, 1);
  assert.equal(limited.snippets.length, LIMITS.snippets);
});

test('exportFilename: 날짜로 파일 이름을 만든다', () => {
  assert.equal(exportFilename(new Date(2026, 11, 24, 12)), '답장-선반-20261224.json');
  assert.equal(exportFilename(new Date(2027, 0, 5, 9)), '답장-선반-20270105.json');
});

test('saveLibrary/loadLibrary: 저장한 답장을 그대로 다시 읽는다', () => {
  const storage = memoryStorage();
  assert.deepEqual(loadLibrary(storage), []);
  const snippets = [
    { id: 'a', title: '배송 지연', body: '{{고객명}}님', tags: ['배송'], starterKey: 'shipping-delay', createdAt: 'T1', updatedAt: 'T1' },
    { id: 'b', title: '내 답장', body: '내용', tags: ['내'], createdAt: 'T2', updatedAt: 'T3' },
  ];
  assert.equal(saveLibrary(storage, snippets), true);
  assert.equal(storage.dump().has(STORAGE_KEY), true);
  assert.deepEqual(loadLibrary(storage), snippets);
});

test('loadLibrary: 깨진 저장소, 잘못된 항목, 중복 id를 견뎌낸다', () => {
  assert.deepEqual(loadLibrary(memoryStorage('{broken')), []);
  assert.deepEqual(loadLibrary(memoryStorage('null')), []);
  assert.deepEqual(loadLibrary(memoryStorage('{"snippets": "nope"}')), []);
  assert.deepEqual(loadLibrary({ getItem() { throw new Error('denied'); } }), []);
  assert.deepEqual(loadLibrary({ getItem: () => null }), []);

  const raw = JSON.stringify({
    snippets: [
      { id: 'ok', title: '제목', body: '내용', tags: ['태그'], starterKey: 'restock-alert', createdAt: 'T1' },
      { id: 'bad', title: '', body: '' },
      { title: 'id 없음', body: '내용' },
      { id: 'ok', title: '중복 id', body: '내용' },
      { id: 'num', title: '숫자', body: '내용', starterKey: 123, tags: '쉼표,태그' },
    ],
  });
  const loaded = loadLibrary(memoryStorage(raw));
  assert.deepEqual(loaded, [
    { id: 'ok', title: '제목', body: '내용', tags: ['태그'], createdAt: 'T1', updatedAt: 'T1', starterKey: 'restock-alert' },
    { id: 'restored-2', title: 'id 없음', body: '내용', tags: [], createdAt: '1970-01-01T00:00:00.000Z', updatedAt: '1970-01-01T00:00:00.000Z' },
    { id: 'num', title: '숫자', body: '내용', tags: ['쉼표', '태그'], createdAt: '1970-01-01T00:00:00.000Z', updatedAt: '1970-01-01T00:00:00.000Z' },
  ]);
});

test('saveLibrary: 저장소가 가득 차면 false를 돌려주고 던지지 않는다', () => {
  const storage = { setItem() { throw new Error('QuotaExceeded'); } };
  assert.equal(saveLibrary(storage, [{ id: 'a', title: 't', body: 'b', tags: [] }]), false);
});
