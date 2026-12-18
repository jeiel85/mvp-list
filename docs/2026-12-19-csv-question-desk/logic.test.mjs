import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCSV, detectDelimiter, parseNumber, parseDate, inferType, buildTable, formatNumber, formatCell, escapeHTML,
} from './csv.js';
import {
  defaultQuery, runQuery, validateQuery, resultToCSV, describeQuery, findColumn,
} from './query.js';

test('parseCSV handles quotes, escaped quotes, newlines and CRLF', () => {
  const text = '\uFEFF이름,메모\r\n"김,철수","줄1\n줄2"\r\n"인용 ""강조""",일반\r\n';
  const rows = parseCSV(text);
  assert.deepEqual(rows, [
    ['이름', '메모'],
    ['김,철수', '줄1\n줄2'],
    ['인용 "강조"', '일반'],
  ]);
});

test('parseCSV skips blank lines and keeps trailing empty fields', () => {
  const rows = parseCSV('a,b,c\n1,2,\n\n3,4,5\n');
  assert.deepEqual(rows, [['a', 'b', 'c'], ['1', '2', ''], ['3', '4', '5']]);
});

test('detectDelimiter picks semicolon and tab over comma', () => {
  assert.equal(detectDelimiter('이름;나이;도시\n가;1;서울\n나;2;부산'), ';');
  assert.equal(detectDelimiter('이름\t나이\n가\t1\n나\t2'), '\t');
  assert.equal(detectDelimiter('a,b\n1,2'), ',');
});

test('buildTable infers number, date and text columns', () => {
  const table = buildTable('날짜,지역,매출,비고\n2026-11-01,서울,"1,200",좋음\n2026-11-02,부산,300,\n');
  assert.equal(table.rowCount, 2);
  assert.deepEqual(table.columns.map((c) => [c.name, c.type]), [
    ['날짜', 'date'], ['지역', 'text'], ['매출', 'number'], ['비고', 'text'],
  ]);
  assert.deepEqual(table.rows[0], ['2026-11-01', '서울', '1,200', '좋음']);
});

test('buildTable generates headers when the first row is data', () => {
  const table = buildTable('2026-01-01,100\n2026-01-02,200\n');
  assert.deepEqual(table.columns.map((c) => c.name), ['열 1', '열 2']);
  assert.deepEqual(table.columns.map((c) => c.type), ['date', 'number']);
  assert.equal(table.rowCount, 2);
});

test('buildTable fills empty and duplicate headers and pads ragged rows', () => {
  const table = buildTable('이름,,이름\n가,1\n나,2,3,4\n');
  assert.deepEqual(table.columns.map((c) => c.name), ['이름', '열 2', '이름 (2)', '열 4']);
  assert.deepEqual(table.rows[1], ['나', '2', '3', '4']);
  assert.deepEqual(table.rows[0], ['가', '1', '', '']);
});

test('buildTable rejects empty files and header-only files', () => {
  assert.throws(() => buildTable(''), /CSV에 내용이 없습니다/);
  assert.throws(() => buildTable('이름,나이\n'), /데이터 행이 없습니다/);
});

test('parseNumber and parseDate accept realistic formats', () => {
  assert.equal(parseNumber('1,234.5'), 1234.5);
  assert.equal(parseNumber('₩28,000'), 28000);
  assert.equal(parseNumber('-3.5'), -3.5);
  assert.equal(parseNumber('12%'), 12);
  assert.ok(Number.isNaN(parseNumber('12개')));
  assert.ok(Number.isNaN(parseNumber('')));
  assert.equal(parseDate('2026-11-01'), Date.UTC(2026, 10, 1));
  assert.equal(parseDate('2026/1/5 09:30'), Date.UTC(2026, 0, 5, 9, 30));
  assert.ok(Number.isNaN(parseDate('2026-02-30')));
  assert.ok(Number.isNaN(parseDate('어제')));
});

test('inferType falls back to text when values are mixed', () => {
  assert.equal(inferType(['1', '', '2.5']), 'number');
  assert.equal(inferType(['2026-01-01', '2026-02-02']), 'date');
  assert.equal(inferType(['1', '둘']), 'text');
  assert.equal(inferType(['', ' ']), 'text');
});

test('formatting helpers produce readable output', () => {
  assert.equal(formatNumber(1234567.891), '1,234,567.89');
  assert.equal(formatNumber(-1234.5), '-1,234.5');
  assert.equal(formatNumber(0), '0');
  assert.equal(formatNumber(null), '–');
  assert.equal(formatCell('', 'number'), '–');
  assert.equal(formatCell(null, 'number'), '–');
  assert.equal(escapeHTML('<a href="x">&</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
});

const SALES = `날짜,지역,채널,제품,수량,단가,매출
2026-11-01,서울,온라인,원두,3,1000,3000
2026-11-02,부산,매장,원두,2,1000,2000
2026-11-03,서울,매장,머그컵,5,500,2500
2026-11-04,부산,온라인,머그컵,4,500,2000
2026-11-05,,매장,원두,1,1000,1000`;

test('defaultQuery groups by first text column and picks a meaningful number', () => {
  const table = buildTable(SALES);
  const q = defaultQuery(table);
  assert.equal(q.groupBy, '지역');
  assert.deepEqual(q.aggregates, [{ fn: 'sum', column: '매출' }]);
  assert.deepEqual(q.filters, []);
  const survey = buildTable('연령대,만족도\n20대,4\n30대,5\n');
  assert.deepEqual(defaultQuery(survey).aggregates, [{ fn: 'avg', column: '만족도' }]);
  const plain = buildTable('이름,값\n가,10\n나,20\n');
  assert.deepEqual(defaultQuery(plain).aggregates, [{ fn: 'sum', column: '값' }]);
});

test('runQuery groups, sums and sorts groups', () => {
  const table = buildTable(SALES);
  const result = runQuery(table, {
    groupBy: '지역',
    filters: [],
    aggregates: [{ fn: 'sum', column: '매출' }, { fn: 'count', column: '' }, { fn: 'avg', column: '수량' }],
  });
  assert.deepEqual(result.columns.map((c) => c.label), ['지역', '매출 합계', '행 수', '수량 평균']);
  assert.equal(result.filteredRows, 5);
  assert.equal(result.groupCount, 3);
  assert.deepEqual(result.rows[0], { g: '부산', a0: 4000, a1: 2, a2: 3 });
  assert.deepEqual(result.rows[1], { g: '서울', a0: 5500, a1: 2, a2: 4 });
  assert.deepEqual(result.rows[2], { g: '', a0: 1000, a1: 1, a2: 1 });
});

test('runQuery filters by text, number, date and empty operators', () => {
  const table = buildTable(SALES);
  const base = { groupBy: '', aggregates: [{ fn: 'count', column: '' }] };
  const count = (filters) => runQuery(table, { ...base, filters }).rows[0].a0;
  assert.equal(count([{ column: '지역', op: 'eq', value: '서울' }]), 2);
  assert.equal(count([{ column: '지역', op: 'neq', value: '서울' }]), 3);
  assert.equal(count([{ column: '채널', op: 'contains', value: '온라' }]), 2);
  assert.equal(count([{ column: '매출', op: 'gt', value: '2400' }]), 2);
  assert.equal(count([{ column: '매출', op: 'gte', value: '2500' }]), 2);
  assert.equal(count([{ column: '매출', op: 'lt', value: '2500' }]), 3);
  assert.equal(count([{ column: '매출', op: 'lte', value: '2500' }]), 4);
  assert.equal(count([{ column: '날짜', op: 'gte', value: '2026-11-04' }]), 2);
  assert.equal(count([{ column: '날짜', op: 'lt', value: '2026-11-03' }]), 2);
  assert.equal(count([{ column: '지역', op: 'empty', value: '' }]), 1);
  assert.equal(count([{ column: '지역', op: 'notEmpty', value: '' }]), 4);
  assert.equal(count([
    { column: '지역', op: 'eq', value: '서울' },
    { column: '채널', op: 'eq', value: '온라인' },
  ]), 1);
});

test('runQuery returns a single row without group-by and aggregates min/max', () => {
  const table = buildTable(SALES);
  const result = runQuery(table, {
    groupBy: '',
    filters: [],
    aggregates: [
      { fn: 'min', column: '날짜' },
      { fn: 'max', column: '매출' },
      { fn: 'sum', column: '매출' },
    ],
  });
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].a0, '2026-11-01');
  assert.equal(result.rows[0].a1, 3000);
  assert.equal(result.rows[0].a2, 10500);
  assert.equal(result.hasGroup, false);
  assert.equal(result.columns[0].label, '날짜 최소');
  assert.equal(result.columns[0].type, 'date');
});

test('runQuery handles empty input and avg over no numeric values', () => {
  const table = buildTable('지역,점수\n서울,10\n부산,20\n');
  const none = runQuery(table, {
    groupBy: '지역',
    filters: [{ column: '지역', op: 'eq', value: '대구' }],
    aggregates: [{ fn: 'sum', column: '점수' }],
  });
  assert.equal(none.rows.length, 0);
  assert.equal(none.filteredRows, 0);

  const table2 = buildTable('지역,점수\n서울,10\n부산,\n');
  assert.equal(table2.columns.find((c) => c.name === '점수').type, 'number');
  const avg = runQuery(table2, {
    groupBy: '지역',
    filters: [],
    aggregates: [{ fn: 'avg', column: '점수' }, { fn: 'sum', column: '점수' }],
  });
  const busan = avg.rows.find((r) => r.g === '부산');
  assert.equal(busan.a0, null);
  assert.equal(busan.a1, 0);

  const table3 = buildTable('지역,점수\n서울,\n부산,\n');
  assert.equal(table3.columns.find((c) => c.name === '점수').type, 'text');
  assert.throws(() => runQuery(table3, { groupBy: '', filters: [], aggregates: [{ fn: 'avg', column: '점수' }] }), /숫자가 아니라/);
});

test('runQuery labels duplicate aggregates uniquely and defaults to count', () => {
  const table = buildTable(SALES);
  const dup = runQuery(table, {
    groupBy: '지역',
    filters: [],
    aggregates: [{ fn: 'sum', column: '매출' }, { fn: 'sum', column: '매출' }],
  });
  assert.deepEqual(dup.columns.map((c) => c.label), ['지역', '매출 합계', '매출 합계 2']);
  const dflt = runQuery(table, { groupBy: '지역', filters: [], aggregates: [] });
  assert.deepEqual(dflt.columns.map((c) => c.label), ['지역', '행 수']);
});

test('validateQuery reports clear Korean errors', () => {
  const table = buildTable(SALES);
  const errors = validateQuery(table, {
    groupBy: '없는열',
    filters: [
      { column: '지역', op: 'eq', value: '  ' },
      { column: '매출', op: 'gt', value: '많이' },
      { column: '날짜', op: 'gte', value: '11/01' },
    ],
    aggregates: [{ fn: 'avg', column: '제품' }, { fn: 'sum', column: '' }],
  });
  assert.ok(errors.some((e) => e.includes('그룹 열')));
  assert.ok(errors.some((e) => e.includes('값을 입력해 주세요')));
  assert.ok(errors.some((e) => e.includes('숫자를 입력해 주세요')));
  assert.ok(errors.some((e) => e.includes('2026-11-01 형식')));
  assert.ok(errors.some((e) => e.includes('숫자가 아니라')));
  assert.ok(errors.some((e) => e.includes('집계할 열을 선택')));
  assert.throws(() => runQuery(table, { groupBy: '', filters: [{ column: '매출', op: 'gt', value: 'x' }], aggregates: [] }), /숫자를 입력해 주세요/);
});

test('resultToCSV writes BOM, headers, quoting and numbers', () => {
  const table = buildTable(SALES);
  const result = runQuery(table, {
    groupBy: '지역',
    filters: [],
    aggregates: [{ fn: 'sum', column: '매출' }],
  });
  const csv = resultToCSV(result);
  assert.ok(csv.startsWith('\uFEFF지역,매출 합계\r\n'));
  assert.ok(csv.includes('부산,4000\r\n'));
  assert.ok(csv.includes('서울,5500\r\n'));
  const tricky = resultToCSV({
    columns: [{ key: 'a', label: '메모, "인용"', type: 'text', role: 'agg' }],
    rows: [{ a: '줄1\n줄2' }],
  });
  assert.ok(tricky.includes('"메모, ""인용"""'));
  assert.ok(tricky.includes('"줄1\n줄2"'));
});

test('describeQuery explains the question in Korean', () => {
  const table = buildTable(SALES);
  const q = {
    groupBy: '지역',
    filters: [{ column: '매출', op: 'gte', value: '2000' }, { column: '지역', op: 'notEmpty', value: '' }],
    aggregates: [{ fn: 'sum', column: '매출' }, { fn: 'count', column: '' }],
  };
  const lines = describeQuery(table, q);
  assert.deepEqual(lines, [
    '그룹: 지역',
    '필터: 매출 이상 (≥) "2000"',
    '필터: 지역 비어 있지 않음',
    '집계: 합계(매출)',
    '집계: 개수',
  ]);
  assert.equal(findColumn(table, '매출').type, 'number');
});
