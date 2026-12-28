import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allTags,
  createId,
  createSnippet,
  duplicateSnippet,
  extractVariables,
  filterSnippets,
  missingVariables,
  normalizeTags,
  removeSnippet,
  renderTemplate,
  templateParts,
  updateSnippet,
  validateSnippet,
  LIMITS,
} from './logic.js';

test('renderTemplate: 채운 값은 바꾸고 빈 값은 자리표시자를 남긴다', () => {
  const body = '안녕하세요 {{고객명}}님, {{ 주문번호 }} 건입니다. {{고객명}}님 감사합니다.';
  assert.equal(
    renderTemplate(body, { 고객명: '지민', 주문번호: 'A-102' }),
    '안녕하세요 지민님, A-102 건입니다. 지민님 감사합니다.',
  );
  assert.equal(renderTemplate(body, { 고객명: '  ' }), '안녕하세요 {{고객명}}님, {{ 주문번호 }} 건입니다. {{고객명}}님 감사합니다.');
  assert.equal(renderTemplate('빈칸 없음', {}), '빈칸 없음');
  assert.equal(renderTemplate('{{x}}', { x: '{{x}}' }), '{{x}}');
});

test('templateParts: 값/빈칸 조각을 순서대로 돌려준다', () => {
  const parts = templateParts('A {{x}} B {{y}}', { x: '1' });
  assert.deepEqual(parts, [
    { type: 'text', text: 'A ' },
    { type: 'value', text: '1', name: 'x' },
    { type: 'text', text: ' B ' },
    { type: 'missing', text: '{{y}}', name: 'y' },
  ]);
});

test('extractVariables: 처음 나온 순서대로 중복 없이 뽑는다', () => {
  assert.deepEqual(extractVariables('{{고객명}} / {{ 주문번호 }} / {{고객명}} / {{  }}'), ['고객명', '주문번호']);
  assert.deepEqual(extractVariables('빈칸 없는 답장'), []);
  assert.deepEqual(extractVariables('{{a}} {{b}} {{a}} {{c}}'), ['a', 'b', 'c']);
});

test('missingVariables: 비어 있거나 공백뿐인 빈칸을 알려준다', () => {
  const body = '{{a}} {{b}} {{c}}';
  assert.deepEqual(missingVariables(body, { a: '값', b: '   ' }), ['b', 'c']);
  assert.deepEqual(missingVariables(body, { a: '1', b: '2', c: '3' }), []);
  assert.deepEqual(missingVariables(body), ['a', 'b', 'c']);
});

test('normalizeTags: 쉼표·줄바꿈·# 제거, 중복 제거, 개수와 길이 제한', () => {
  assert.deepEqual(normalizeTags('#배송, 배송 ,교환\n환불'), ['배송', '교환', '환불']);
  assert.deepEqual(normalizeTags(['  사이즈  ', '사이즈', '교환']), ['사이즈', '교환']);
  assert.deepEqual(normalizeTags(''), []);
  assert.deepEqual(normalizeTags(null), []);
  assert.deepEqual(normalizeTags('a,b,c,d,e,f,g,h'), ['a', 'b', 'c', 'd', 'e', 'f']);
  assert.equal(normalizeTags(['가'.repeat(30)])[0].length, LIMITS.tagLength);
  assert.deepEqual(normalizeTags(['배송', '배송', '교환', '환불']), ['배송', '교환', '환불']);
});

test('allTags: 답장 순서대로 태그를 한 번씩만 모은다', () => {
  const snippets = [
    { tags: ['배송', '지연'] },
    { tags: ['교환', '배송'] },
    { tags: [] },
  ];
  assert.deepEqual(allTags(snippets), ['배송', '지연', '교환']);
  assert.deepEqual(allTags([]), []);
});

const SAMPLES = [
  { id: '1', title: '배송 지연 안내', body: '고객명님 조금만 기다려 주세요', tags: ['배송', '지연'] },
  { id: '2', title: 'Size Exchange', body: '교환 접수 도와드릴게요', tags: ['교환', '사이즈'] },
  { id: '3', title: '환불 처리', body: '영업일 기준 3일 안에 돌려드려요', tags: ['환불'] },
];

test('filterSnippets: 검색어는 제목·본문·태그를 대상으로 AND 조건', () => {
  assert.deepEqual(filterSnippets(SAMPLES, { query: '배송' }).map((s) => s.id), ['1']);
  assert.deepEqual(filterSnippets(SAMPLES, { query: '교환 접수' }).map((s) => s.id), ['2']);
  assert.deepEqual(filterSnippets(SAMPLES, { query: 'size' }).map((s) => s.id), ['2']);
  assert.deepEqual(filterSnippets(SAMPLES, { query: '배송 환불' }).map((s) => s.id), []);
  assert.deepEqual(filterSnippets(SAMPLES, { query: '지연' }).map((s) => s.id), ['1']);
  assert.deepEqual(filterSnippets(SAMPLES, { query: '  ' }).map((s) => s.id), ['1', '2', '3']);
});

test('filterSnippets: 태그 필터와 검색어를 함께 적용한다', () => {
  assert.deepEqual(filterSnippets(SAMPLES, { tag: '배송' }).map((s) => s.id), ['1']);
  assert.deepEqual(filterSnippets(SAMPLES, { tag: '전체' }).map((s) => s.id), ['1', '2', '3']);
  assert.deepEqual(filterSnippets(SAMPLES, { tag: '사이즈', query: '교환' }).map((s) => s.id), ['2']);
  assert.deepEqual(filterSnippets(SAMPLES, { tag: '사이즈', query: '환불' }).map((s) => s.id), []);
  assert.deepEqual(filterSnippets(SAMPLES, { tag: '없는태그' }), []);
  assert.deepEqual(filterSnippets(undefined, {}), []);
});

test('validateSnippet: 제목과 내용을 검증하고 정리된 값을 돌려준다', () => {
  const empty = validateSnippet({ title: '  ', body: '\n' });
  assert.equal(empty.ok, false);
  assert.ok(empty.errors.title);
  assert.ok(empty.errors.body);

  const valid = validateSnippet({
    title: '  배송   지연   안내 ',
    body: '  안녕하세요\r\n{{고객명}}님  ',
    tags: '#배송, 지연',
  });
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.value, { title: '배송 지연 안내', body: '안녕하세요\n{{고객명}}님', tags: ['배송', '지연'] });

  assert.equal(validateSnippet({ title: '가'.repeat(LIMITS.title + 1), body: '내용' }).errors.title.length > 0, true);
  assert.equal(validateSnippet({ title: '제목', body: '가'.repeat(LIMITS.body + 1) }).errors.body.length > 0, true);
  assert.equal(validateSnippet({ title: 123, body: '내용' }).ok, false);
  assert.equal(validateSnippet({ title: '제목', body: ['내용'] }).ok, false);
  assert.equal(validateSnippet(null).ok, false);
});

test('createSnippet: 검증된 값으로 새 답장을 만든다', () => {
  const value = validateSnippet({ title: '제목', body: '내용 {{x}}', tags: ['태그'] }).value;
  const snippet = createSnippet(value, { id: 'new-1', now: '2026-12-24T00:00:00.000Z' });
  assert.deepEqual(snippet, {
    id: 'new-1',
    title: '제목',
    body: '내용 {{x}}',
    tags: ['태그'],
    createdAt: '2026-12-24T00:00:00.000Z',
    updatedAt: '2026-12-24T00:00:00.000Z',
  });
});

test('updateSnippet: 내용을 고치고 createdAt과 starterKey는 유지한다', () => {
  const before = [
    { id: 'a', title: '옛 제목', body: '옛 내용', tags: ['옛'], starterKey: 'shipping-delay', createdAt: 'T1', updatedAt: 'T1' },
    { id: 'b', title: '다른 답장', body: '그대로', tags: [], createdAt: 'T0', updatedAt: 'T0' },
  ];
  const result = updateSnippet(before, 'a', { title: '새 제목', body: '새 내용', tags: '배송, 지연' }, { now: 'T2' });
  assert.equal(result.ok, true);
  assert.equal(result.snippets[0].title, '새 제목');
  assert.equal(result.snippets[0].body, '새 내용');
  assert.deepEqual(result.snippets[0].tags, ['배송', '지연']);
  assert.equal(result.snippets[0].createdAt, 'T1');
  assert.equal(result.snippets[0].updatedAt, 'T2');
  assert.equal(result.snippets[0].starterKey, 'shipping-delay');
  assert.equal(result.snippets[1], before[1]);
  assert.notEqual(result.snippets, before);

  const invalid = updateSnippet(before, 'a', { title: '', body: '' }, { now: 'T2' });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.snippets, before);

  const missing = updateSnippet(before, 'zzz', { title: '제목', body: '내용' }, { now: 'T2' });
  assert.equal(missing.ok, false);
  assert.ok(missing.errors.form);
});

test('duplicateSnippet: 복사본을 만들고 기본 팩 표시는 떼어낸다', () => {
  const source = {
    id: 'orig',
    title: '배송 지연 안내',
    body: '{{고객명}}님',
    tags: ['배송'],
    starterKey: 'shipping-delay',
    createdAt: 'T1',
    updatedAt: 'T1',
  };
  const copy = duplicateSnippet(source, { id: 'copy-1', now: 'T2' });
  assert.equal(copy.id, 'copy-1');
  assert.equal(copy.title, '배송 지연 안내 복사본');
  assert.equal(copy.body, source.body);
  assert.deepEqual(copy.tags, ['배송']);
  assert.notEqual(copy.tags, source.tags);
  assert.equal(copy.starterKey, undefined);
  assert.equal(copy.createdAt, 'T2');
  assert.equal(copy.updatedAt, 'T2');

  const long = duplicateSnippet({ title: '가'.repeat(LIMITS.title), body: 'b', tags: [] }, { id: 'c', now: 'T3' });
  assert.ok(long.title.length <= LIMITS.title);
  assert.ok(long.title.endsWith(' 복사본'));
});

test('removeSnippet: id가 같은 항목만 지운다', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(removeSnippet(list, 'b').map((s) => s.id), ['a', 'c']);
  assert.deepEqual(removeSnippet(list, 'zzz').map((s) => s.id), ['a', 'b', 'c']);
  assert.deepEqual(removeSnippet(undefined, 'a'), []);
});

test('createId: 비어 있지 않은 서로 다른 문자열을 만든다', () => {
  const ids = new Set(Array.from({ length: 50 }, () => createId()));
  assert.equal(ids.size, 50);
  for (const id of ids) assert.equal(typeof id, 'string');
});
