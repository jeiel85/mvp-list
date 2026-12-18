import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTable } from './csv.js';
import { defaultQuery, runQuery } from './query.js';
import { buildChartSpec, renderChartSVG, compactNumber } from './chart.js';
import { SAMPLES, SAMPLE_LIST } from './samples.js';

const DAILY = `날짜,매출
2026-11-03,300
2026-11-01,100
2026-11-02,200`;

const REGIONS = `지역,매출
서울,500
부산,300
서울,200
대구,450
광주,150
제주,50
인천,120
울산,80
세종,40
강원,60
충북,70
충남,90
전북,110
전남,130
경북,140
경남,160
춘천,30
`;

test('compactNumber shortens large Korean numbers', () => {
  assert.equal(compactNumber(500), '500');
  assert.equal(compactNumber(1500), '1,500');
  assert.equal(compactNumber(12000), '1.2만');
  assert.equal(compactNumber(120000000), '1.2억');
  assert.equal(compactNumber(1500000000000), '1.5조');
  assert.equal(compactNumber(NaN), '');
});

test('buildChartSpec auto-selects a bar chart for text groups and sorts descending', () => {
  const table = buildTable(REGIONS);
  const result = runQuery(table, defaultQuery(table));
  const spec = buildChartSpec(result, {});
  assert.equal(spec.type, 'bar');
  assert.equal(spec.metricLabel, '매출 합계');
  assert.equal(spec.points.length, 15);
  assert.equal(spec.truncated, true);
  assert.equal(spec.points[0].label, '서울');
  assert.equal(spec.points[0].value, 700);
  assert.equal(spec.empty, null);
  assert.ok(!spec.points.some((p) => p.label === '춘천'));
  assert.equal(spec.points[spec.points.length - 1].label, '세종');
});

test('buildChartSpec auto-selects a line chart for date groups in date order', () => {
  const table = buildTable(DAILY);
  const query = { groupBy: '날짜', filters: [], aggregates: [{ fn: 'sum', column: '매출' }] };
  const spec = buildChartSpec(runQuery(table, query), {});
  assert.equal(spec.type, 'line');
  assert.deepEqual(spec.points, [
    { label: '2026-11-01', value: 100 },
    { label: '2026-11-02', value: 200 },
    { label: '2026-11-03', value: 300 },
  ]);
});

test('buildChartSpec explains when no chart can be drawn', () => {
  const table = buildTable(DAILY);
  const noGroup = buildChartSpec(runQuery(table, { groupBy: '', filters: [], aggregates: [] }), {});
  assert.equal(noGroup.points.length, 0);
  assert.match(noGroup.empty, /그룹 열/);

  const textOnly = buildChartSpec(
    runQuery(table, { groupBy: '날짜', filters: [], aggregates: [{ fn: 'min', column: '날짜' }] }),
    {}
  );
  assert.match(textOnly.empty, /숫자 집계/);

  const empty = buildChartSpec(
    runQuery(table, { groupBy: '날짜', filters: [{ column: '날짜', op: 'gt', value: '2030-01-01' }], aggregates: [] }),
    {}
  );
  assert.match(empty.empty, /차트를 그릴 수 없습니다/);
});

test('buildChartSpec lets the caller pick series and chart type', () => {
  const table = buildTable(REGIONS);
  const result = runQuery(table, {
    groupBy: '지역',
    filters: [],
    aggregates: [{ fn: 'sum', column: '매출' }, { fn: 'count', column: '' }],
  });
  const spec = buildChartSpec(result, { metricKey: 'a1', type: 'line' });
  assert.equal(spec.type, 'line');
  assert.equal(spec.metricLabel, '행 수');
  assert.equal(spec.points.length, 16);
  assert.equal(spec.truncated, false);
});

test('renderChartSVG draws accessible bars and line points with escaped labels', () => {
  const barSpec = {
    type: 'bar',
    metricLabel: '매출 합계',
    groupLabel: '지역',
    points: [{ label: '<서울>', value: 700 }, { label: '부산', value: 300 }],
  };
  const bar = renderChartSVG(barSpec);
  assert.match(bar, /^<svg class="chart-svg"/);
  assert.match(bar, /role="img"/);
  assert.match(bar, /&lt;서울&gt;: 700/);
  assert.ok(!bar.includes('<서울>'));
  assert.equal((bar.match(/class="chart-bar/g) || []).length, 2);

  const lineSpec = {
    type: 'line',
    metricLabel: '매출',
    groupLabel: '날짜',
    points: [{ label: '2026-11-01', value: 100 }, { label: '2026-11-02', value: 200 }],
  };
  const line = renderChartSVG(lineSpec);
  assert.match(line, /class="chart-line"/);
  assert.equal((line.match(/class="chart-dot"/g) || []).length, 2);
  assert.equal(renderChartSVG({ points: [] }), '');
});

test('renderChartSVG handles negative values and a single point', () => {
  const neg = renderChartSVG({
    type: 'bar',
    metricLabel: '손익',
    groupLabel: '월',
    points: [{ label: '1월', value: -50 }, { label: '2월', value: 120 }],
  });
  assert.match(neg, /chart-bar-neg/);
  assert.match(neg, /-50/);
  const one = renderChartSVG({
    type: 'line',
    metricLabel: '매출',
    groupLabel: '날짜',
    points: [{ label: '2026-11-01', value: 0 }],
  });
  assert.equal((one.match(/class="chart-dot"/g) || []).length, 1);
});

test('sample list ids resolve to sample datasets', () => {
  assert.deepEqual(SAMPLE_LIST.map((s) => s.id), ['sales', 'survey']);
  for (const s of SAMPLE_LIST) {
    assert.ok(SAMPLES[s.id], `missing sample ${s.id}`);
    assert.ok(s.name && s.description);
  }
});

test('sample datasets parse and run with the default question', () => {
  const sales = buildTable(SAMPLES.sales.csv);
  assert.equal(sales.rowCount, 24);
  assert.deepEqual(sales.columns.map((c) => c.type), ['date', 'text', 'text', 'text', 'number', 'number', 'number']);
  const salesResult = runQuery(sales, defaultQuery(sales));
  assert.equal(salesResult.groupCount, 5);
  const total = salesResult.rows.reduce((sum, row) => sum + row.a0, 0);
  assert.equal(total, 1751000);
  const spec = buildChartSpec(salesResult, {});
  assert.equal(spec.type, 'bar');
  assert.equal(spec.points.length, 5);

  const survey = buildTable(SAMPLES.survey.csv);
  assert.equal(survey.rowCount, 20);
  assert.deepEqual(survey.columns.find((c) => c.name === '만족도').type, 'number');
  const avg = runQuery(survey, {
    groupBy: '연령대',
    filters: [],
    aggregates: [{ fn: 'avg', column: '만족도' }],
  });
  assert.equal(avg.rows.length, 4);
  assert.equal(avg.filteredRows, 20);
});
