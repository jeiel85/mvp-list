import { buildTable, formatNumber, parseNumber, parseDate, escapeHTML } from './csv.js';
import {
  defaultQuery, runQuery, resultToCSV, describeQuery, findColumn,
  FILTER_OPS, AGG_FNS, opInfo, aggInfo,
} from './query.js';
import { buildChartSpec, renderChartSVG } from './chart.js';
import { SAMPLES, SAMPLE_LIST } from './samples.js';

const STORAGE_KEY = 'table-question-desk.v1';
const MAX_FILE_BYTES = 3 * 1024 * 1024;
const MAX_TABLE_ROWS = 200;

const state = {
  view: 'home',
  dataset: null,
  saved: [],
  chartType: 'auto',
  metricKey: 'auto',
  toastTimer: null,
};

const $ = (id) => document.getElementById(id);

function newId() {
  return 'ds-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
}

function typeLabel(type) {
  if (type === 'number') return '숫자';
  if (type === 'date') return '날짜';
  return '글자';
}

function loadStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { datasets: [] };
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.datasets)) return { datasets: [] };
    return {
      datasets: data.datasets.filter(
        (d) => d && typeof d.name === 'string' && typeof d.csvText === 'string' && typeof d.id === 'string'
      ),
    };
  } catch {
    return { datasets: [] };
  }
}

function saveStore(datasets) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, datasets }));
    return true;
  } catch {
    return false;
  }
}

function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 2800);
}

function setNotice(message, ok = false) {
  const el = $('notice');
  if (!message) {
    el.hidden = true;
    el.textContent = '';
    return;
  }
  el.textContent = message;
  el.className = 'notice' + (ok ? ' is-ok' : '');
  el.hidden = false;
}

function formatWhen(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleString('ko-KR', {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function renderSamples() {
  $('sampleList').innerHTML = SAMPLE_LIST.map(
    (s) => `<button type="button" class="btn sample-btn" data-sample="${escapeHTML(s.id)}">${escapeHTML(s.name)}<span>${escapeHTML(s.description)}</span></button>`
  ).join('');
}

function renderSaved() {
  const box = $('savedList');
  if (!state.saved.length) {
    box.innerHTML = '<p class="empty-state">아직 저장한 데이터가 없습니다. CSV를 불러온 뒤 작업 화면에서 ‘저장’을 누르면 여기에 쌓입니다.</p>';
    return;
  }
  const items = [...state.saved].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  box.innerHTML = '<div class="saved-list">' + items.map((d) => `
    <div class="saved-item">
      <div class="saved-info">
        <p class="saved-name">${escapeHTML(d.name)}</p>
        <p class="saved-meta">${formatNumber(d.rowCount || 0)}행 · ${escapeHTML(formatWhen(d.createdAt))} 저장</p>
      </div>
      <div class="saved-actions">
        <button type="button" class="btn btn-small btn-soft" data-action="open-saved" data-id="${escapeHTML(d.id)}">열기</button>
        <button type="button" class="btn btn-small btn-danger" data-action="delete-saved" data-id="${escapeHTML(d.id)}" aria-label="${escapeHTML(d.name)} 삭제">삭제</button>
      </div>
    </div>`).join('') + '</div>';
}

function showView(view) {
  state.view = view;
  $('homeView').hidden = view !== 'home';
  $('workspaceView').hidden = view !== 'workspace';
  if (view === 'home') {
    state.dataset = null;
    renderSaved();
  }
  window.scrollTo(0, 0);
}

function normalizeQuery(table, raw) {
  if (!raw || typeof raw !== 'object') return null;
  const groupBy = typeof raw.groupBy === 'string' && (raw.groupBy === '' || findColumn(table, raw.groupBy))
    ? raw.groupBy : '';
  const filters = Array.isArray(raw.filters)
    ? raw.filters
      .filter((f) => f && typeof f === 'object' && findColumn(table, f.column))
      .map((f) => ({
        column: f.column,
        op: opInfo(f.op) ? f.op : 'eq',
        value: String(f.value ?? ''),
      }))
    : [];
  const aggregates = Array.isArray(raw.aggregates)
    ? raw.aggregates.map((a) => {
      if (!a || typeof a !== 'object') return null;
      const info = aggInfo(a.fn);
      if (!info) return null;
      if (!info.needsColumn) return { fn: a.fn, column: '' };
      const col = findColumn(table, a.column);
      if (!col) return null;
      if (info.numericOnly && col.type !== 'number') return null;
      return { fn: a.fn, column: a.column };
    }).filter(Boolean)
    : [];
  if (!aggregates.length) aggregates.push({ fn: 'count', column: '' });
  return { groupBy, filters, aggregates };
}

function openDataset({ name, csvText, savedId = null, query = null }) {
  let table;
  try {
    table = buildTable(csvText);
  } catch (err) {
    toast('CSV를 읽지 못했습니다: ' + err.message);
    return false;
  }
  const cleanName = String(name || '').trim() || '이름 없는 데이터';
  const ds = {
    id: savedId || newId(),
    savedId,
    name: cleanName,
    csvText,
    table,
    query: normalizeQuery(table, query) || defaultQuery(table),
  };
  state.dataset = ds;
  state.chartType = 'auto';
  state.metricKey = 'auto';
  setNotice('');
  $('dsName').value = ds.name;
  const numCount = table.columns.filter((c) => c.type === 'number').length;
  $('dsMeta').textContent = `${formatNumber(table.rowCount)}행 · ${table.columns.length}열 · 숫자 열 ${numCount}개`;
  renderGroupSelect();
  renderFilters();
  renderAggs();
  showView('workspace');
  renderResults();
  return true;
}

async function readFile(file) {
  if (!file) return;
  if (file.size > MAX_FILE_BYTES) {
    toast('파일이 너무 큽니다. 3MB 이하의 CSV를 사용해 주세요.');
    return;
  }
  if (file.name && !/\.(csv|tsv|txt)$/i.test(file.name)) {
    toast('CSV(.csv), TSV(.tsv), 텍스트(.txt) 파일만 열 수 있습니다.');
    return;
  }
  let text;
  try {
    const buffer = await file.arrayBuffer();
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      text = new TextDecoder('euc-kr').decode(buffer);
    }
  } catch {
    toast('파일을 읽지 못했습니다. 다시 시도해 주세요.');
    return;
  }
  if (!text.trim()) {
    toast('파일에 내용이 없습니다.');
    return;
  }
  openDataset({ name: file.name.replace(/\.(csv|tsv|txt)$/i, ''), csvText: text });
}

function openSample(id) {
  const sample = SAMPLES[id];
  if (!sample) return;
  openDataset({ name: sample.name, csvText: sample.csv });
}

function findSaved(id) {
  return state.saved.find((d) => d.id === id) || null;
}

function deleteSaved(id) {
  const record = findSaved(id);
  const next = state.saved.filter((d) => d.id !== id);
  if (!saveStore(next)) {
    toast('저장 공간을 비우지 못했습니다. 브라우저 저장 설정을 확인해 주세요.');
    return;
  }
  state.saved = next;
  if (state.dataset && state.dataset.savedId === id) {
    state.dataset.savedId = null;
    state.dataset.id = newId();
  }
  renderSaved();
  if (record) toast(`“${record.name}”을(를) 저장 목록에서 삭제했습니다.`);
}

function renderGroupSelect() {
  const ds = state.dataset;
  if (!ds) return;
  const opts = ['<option value="">없음 (전체를 한 줄로 요약)</option>'];
  for (const col of ds.table.columns) {
    opts.push(`<option value="${escapeHTML(col.name)}">${escapeHTML(col.name)} · ${typeLabel(col.type)}</option>`);
  }
  $('groupBy').innerHTML = opts.join('');
  $('groupBy').value = ds.query.groupBy;
}

function renderFilters() {
  const ds = state.dataset;
  if (!ds) return;
  const filters = ds.query.filters;
  $('filterCount').textContent = String(filters.length);
  $('filterEmpty').hidden = filters.length > 0;
  $('filterList').innerHTML = filters.map((f, i) => {
    const col = findColumn(ds.table, f.column) || ds.table.columns[0];
    const info = opInfo(f.op) || FILTER_OPS[0];
    const colOpts = ds.table.columns.map(
      (c) => `<option value="${escapeHTML(c.name)}"${c.name === f.column ? ' selected' : ''}>${escapeHTML(c.name)} · ${typeLabel(c.type)}</option>`
    ).join('');
    const opOpts = FILTER_OPS.map(
      (o) => `<option value="${o.value}"${o.value === f.op ? ' selected' : ''}>${escapeHTML(o.label)}</option>`
    ).join('');
    let valHtml;
    if (!info.needsValue) {
      valHtml = '<span class="q-none">값 없음</span>';
    } else {
      const ordered = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte'].includes(f.op);
      const isNum = col && col.type === 'number' && ordered;
      const isDate = col && col.type === 'date' && ordered;
      const typeAttr = isDate ? 'type="date"' : 'type="text"';
      const inputMode = isNum ? ' inputmode="decimal"' : '';
      const placeholder = isDate ? '' : isNum ? '예: 1000' : '값 입력';
      const val = escapeHTML(String(f.value ?? ''));
      valHtml = `<input class="input q-val" data-role="f-val" aria-label="${escapeHTML(col ? col.name : '')} 필터 값" ${typeAttr}${inputMode} placeholder="${placeholder}" value="${val}" autocomplete="off">`;
    }
    return `<div class="query-row" data-kind="filter" data-index="${i}">
      <select class="input q-col q-span" data-role="f-col" aria-label="${i + 1}번 필터 열">${colOpts}</select>
      <select class="input q-op" data-role="f-op" aria-label="${i + 1}번 필터 조건">${opOpts}</select>
      ${valHtml}
      <button type="button" class="icon-btn" data-action="remove-filter" data-index="${i}" aria-label="${i + 1}번 필터 삭제">✕</button>
    </div>`;
  }).join('');
}

function renderAggs() {
  const ds = state.dataset;
  if (!ds) return;
  const nums = ds.table.columns.filter((c) => c.type === 'number');
  $('aggEmpty').hidden = ds.query.aggregates.length > 0;
  $('aggList').innerHTML = ds.query.aggregates.map((a, i) => {
    const info = aggInfo(a.fn) || AGG_FNS[0];
    const fnOpts = AGG_FNS.map(
      (o) => `<option value="${o.value}"${o.value === a.fn ? ' selected' : ''}>${escapeHTML(o.label)}</option>`
    ).join('');
    let colHtml;
    if (!info.needsColumn) {
      colHtml = '<span class="q-none q-span">행 전체</span>';
    } else {
      const source = info.numericOnly ? nums : ds.table.columns;
      const colOpts = source.map(
        (c) => `<option value="${escapeHTML(c.name)}"${c.name === a.column ? ' selected' : ''}>${escapeHTML(c.name)} · ${typeLabel(c.type)}</option>`
      ).join('');
      colHtml = `<select class="input q-col q-span" data-role="a-col" aria-label="${i + 1}번 집계 열">${colOpts}</select>`;
    }
    return `<div class="query-row" data-kind="agg" data-index="${i}">
      <select class="input q-fn" data-role="a-fn" aria-label="${i + 1}번 집계 방법">${fnOpts}</select>
      ${colHtml}
      <button type="button" class="icon-btn" data-action="remove-agg" data-index="${i}" aria-label="${i + 1}번 집계 삭제">✕</button>
    </div>`;
  }).join('');
}

function cellText(column, row) {
  const value = row[column.key];
  if (column.role === 'group') return value === '' ? '(빈 값)' : String(value);
  if (column.type === 'number') return formatNumber(value);
  return value == null || value === '' ? '–' : String(value);
}

function resultTableHTML(result, className) {
  if (!result.rows.length) {
    return '<p class="empty-state">조건에 맞는 행이 없습니다. 필터 값을 바꾸거나 필터를 지워 보세요.</p>';
  }
  const shown = result.rows.slice(0, MAX_TABLE_ROWS);
  const head = result.columns.map(
    (c) => `<th scope="col" class="${c.type === 'number' ? 'num' : ''}">${escapeHTML(c.label)}</th>`
  ).join('');
  const body = shown.map((row) => '<tr>' + result.columns.map((c) => {
    const isNum = c.type === 'number';
    return `<td class="${isNum ? 'num' : ''}">${escapeHTML(cellText(c, row))}</td>`;
  }).join('') + '</tr>').join('');
  const table = `<div class="table-wrap"><table class="${className}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  if (result.rows.length > MAX_TABLE_ROWS) {
    return table + `<p class="table-note">표에는 앞의 ${MAX_TABLE_ROWS}행만 표시합니다. 전체 ${formatNumber(result.rows.length)}행은 ‘결과 CSV’로 내려받을 수 있습니다.</p>`;
  }
  return table;
}

function renderResults() {
  const ds = state.dataset;
  const box = $('resultBody');
  if (!ds) {
    box.innerHTML = '';
    return;
  }
  let result;
  try {
    result = runQuery(ds.table, ds.query);
  } catch (err) {
    box.innerHTML = `<div class="empty-state" role="status">${escapeHTML(err.message)}</div>`;
    return;
  }
  const stats = `<div class="stat-row">
    <div class="stat"><span class="stat-label">사용한 행</span><span class="stat-value">${formatNumber(result.filteredRows)} / ${formatNumber(result.totalRows)}</span><span class="stat-note">필터를 통과한 행</span></div>
    <div class="stat"><span class="stat-label">${result.hasGroup ? '그룹 수' : '결과'}</span><span class="stat-value">${result.hasGroup ? formatNumber(result.groupCount) + '개' : '전체 요약'}</span><span class="stat-note">${result.hasGroup ? escapeHTML(ds.query.groupBy) + ' 기준' : '그룹 열 없음'}</span></div>
  </div>`;

  const spec = buildChartSpec(result, { type: state.chartType, metricKey: state.metricKey });
  const numericCols = result.columns.filter((c) => c.role === 'agg' && c.type === 'number');
  let chartHtml;
  if (!spec.points.length) {
    chartHtml = `<div class="chart-block"><p class="chart-title">차트</p><div class="empty-chart">${escapeHTML(spec.empty || '표시할 차트가 없습니다.')}</div></div>`;
  } else {
    const typeLabels = { auto: '자동', bar: '막대', line: '선' };
    const typeOpts = ['auto', 'bar', 'line'].map(
      (v) => `<option value="${v}"${state.chartType === v ? ' selected' : ''}>${typeLabels[v]}</option>`
    ).join('');
    const currentMetric = numericCols.some((c) => c.key === state.metricKey) ? state.metricKey : spec.metricKey;
    const metricOpts = numericCols.map(
      (c) => `<option value="${c.key}"${c.key === currentMetric ? ' selected' : ''}>${escapeHTML(c.label)}</option>`
    ).join('');
    const typeText = spec.type === 'line' ? '선 차트' : '막대 차트';
    const truncNote = spec.truncated
      ? `<p class="chart-note">값이 ${spec.type === 'bar' ? '큰 상위 15개' : '앞의 60개'} 그룹만 표시합니다.</p>` : '';
    chartHtml = `<div class="chart-block">
      <div class="chart-head">
        <p class="chart-title">${escapeHTML(spec.metricLabel)} <span>· ${escapeHTML(spec.groupLabel)}별 ${typeText}</span></p>
        <div class="chart-controls">
          <label>차트 <select id="chartType" aria-label="차트 종류">${typeOpts}</select></label>
          <label>값 <select id="metricKey" aria-label="차트에 표시할 집계">${metricOpts}</select></label>
        </div>
      </div>
      <div class="chart-wrap">${renderChartSVG(spec)}</div>
      ${truncNote}
    </div>`;
  }
  box.innerHTML = stats + chartHtml + resultTableHTML(result, 'result-table');
}

function onWorkspaceChange(e) {
  const ds = state.dataset;
  if (!ds) return;
  const t = e.target;
  if (t.id === 'dsName') {
    ds.name = t.value.trim() || '이름 없는 데이터';
    if (!t.value.trim()) t.value = ds.name;
    return;
  }
  if (t.id === 'groupBy') {
    ds.query.groupBy = t.value;
    renderResults();
    return;
  }
  if (t.id === 'chartType') {
    state.chartType = t.value;
    renderResults();
    return;
  }
  if (t.id === 'metricKey') {
    state.metricKey = t.value;
    renderResults();
    return;
  }
  const row = t.closest('.query-row');
  if (!row) return;
  const index = Number(row.dataset.index);
  const role = t.dataset.role;
  if (row.dataset.kind === 'filter') {
    const f = ds.query.filters[index];
    if (!f) return;
    if (role === 'f-col') {
      f.column = t.value;
      const col = findColumn(ds.table, f.column);
      if (col && col.type === 'number' && f.value && Number.isNaN(parseNumber(f.value))) f.value = '';
      if (col && col.type === 'date' && f.value && Number.isNaN(parseDate(f.value))) f.value = '';
      renderFilters();
      renderResults();
    } else if (role === 'f-op') {
      f.op = t.value;
      if (!opInfo(f.op).needsValue) f.value = '';
      renderFilters();
      renderResults();
    } else if (role === 'f-val') {
      f.value = t.value;
      renderResults();
    }
  } else if (row.dataset.kind === 'agg') {
    const a = ds.query.aggregates[index];
    if (!a) return;
    if (role === 'a-fn') {
      a.fn = t.value;
      const info = aggInfo(a.fn);
      if (info && info.needsColumn) {
        const col = findColumn(ds.table, a.column);
        const ok = col && (!info.numericOnly || col.type === 'number');
        if (!ok) {
          const pool = info.numericOnly ? ds.table.columns.filter((c) => c.type === 'number') : ds.table.columns;
          a.column = pool.length ? pool[0].name : '';
        }
      } else {
        a.column = '';
      }
      renderAggs();
      renderResults();
    } else if (role === 'a-col') {
      a.column = t.value;
      renderResults();
    }
  }
}

function onWorkspaceInput(e) {
  const ds = state.dataset;
  if (!ds) return;
  const t = e.target;
  if (t.id === 'dsName') {
    ds.name = t.value;
    return;
  }
  if (t.dataset.role === 'f-val') {
    const row = t.closest('.query-row');
    if (!row) return;
    const f = ds.query.filters[Number(row.dataset.index)];
    if (!f) return;
    f.value = t.value;
    renderResults();
  }
}

function onDocumentClick(e) {
  const sampleBtn = e.target.closest('[data-sample]');
  if (sampleBtn) {
    openSample(sampleBtn.dataset.sample);
    return;
  }
  const actionBtn = e.target.closest('[data-action]');
  if (!actionBtn) return;
  const action = actionBtn.dataset.action;
  if (action === 'open-saved') {
    const rec = findSaved(actionBtn.dataset.id);
    if (!rec) {
      toast('저장한 데이터를 찾을 수 없습니다.');
      return;
    }
    openDataset({ name: rec.name, csvText: rec.csvText, savedId: rec.id, query: rec.query });
  } else if (action === 'delete-saved') {
    deleteSaved(actionBtn.dataset.id);
  } else if (action === 'remove-filter' && state.dataset) {
    state.dataset.query.filters.splice(Number(actionBtn.dataset.index), 1);
    renderFilters();
    renderResults();
  } else if (action === 'remove-agg' && state.dataset) {
    state.dataset.query.aggregates.splice(Number(actionBtn.dataset.index), 1);
    renderAggs();
    renderResults();
  }
}

function addFilter() {
  const ds = state.dataset;
  if (!ds) {
    toast('먼저 CSV를 불러와 주세요.');
    return;
  }
  if (ds.query.filters.length >= 12) {
    toast('필터는 최대 12개까지 추가할 수 있습니다.');
    return;
  }
  const col = ds.table.columns.find((c) => c.type === 'text') || ds.table.columns[0];
  ds.query.filters.push({ column: col.name, op: 'eq', value: '' });
  renderFilters();
  renderResults();
  const inputs = $('filterList').querySelectorAll('[data-role="f-val"]');
  const last = inputs[inputs.length - 1];
  if (last) last.focus();
}

function addAgg() {
  const ds = state.dataset;
  if (!ds) {
    toast('먼저 CSV를 불러와 주세요.');
    return;
  }
  if (ds.query.aggregates.length >= 6) {
    toast('집계는 최대 6개까지 추가할 수 있습니다.');
    return;
  }
  const nums = ds.table.columns.filter((c) => c.type === 'number');
  const used = new Set(ds.query.aggregates.map((a) => a.fn + ':' + a.column));
  let next = null;
  if (nums.length) {
    for (const fn of ['sum', 'avg']) {
      const col = nums.find((c) => !used.has(fn + ':' + c.name));
      if (col) {
        next = { fn, column: col.name };
        break;
      }
    }
  }
  if (!next && !used.has('count:')) next = { fn: 'count', column: '' };
  if (!next) {
    for (const fn of ['min', 'max']) {
      const col = ds.table.columns.find((c) => !used.has(fn + ':' + c.name));
      if (col) {
        next = { fn, column: col.name };
        break;
      }
    }
  }
  if (!next) next = { fn: 'count', column: '' };
  ds.query.aggregates.push(next);
  renderAggs();
  renderResults();
}

function saveCurrent() {
  const ds = state.dataset;
  if (!ds) {
    toast('먼저 CSV를 불러와 주세요.');
    return;
  }
  const name = String(ds.name || '').trim() || $('dsName').value.trim() || '이름 없는 데이터';
  ds.name = name;
  $('dsName').value = name;
  const existing = ds.savedId ? findSaved(ds.savedId) : null;
  const record = {
    id: ds.savedId || newId(),
    name,
    csvText: ds.csvText,
    query: JSON.parse(JSON.stringify(ds.query)),
    rowCount: ds.table.rowCount,
    createdAt: existing ? existing.createdAt : Date.now(),
    updatedAt: Date.now(),
  };
  const next = [record, ...state.saved.filter((d) => d.id !== record.id)];
  if (!saveStore(next)) {
    toast('브라우저 저장 공간이 부족하거나 저장이 막혀 있습니다. 더 작은 CSV로 시도해 주세요.');
    return;
  }
  state.saved = next;
  ds.savedId = record.id;
  ds.id = record.id;
  renderSaved();
  toast(`“${name}” 데이터와 질문을 저장했습니다.`);
}

function exportCSV() {
  const ds = state.dataset;
  if (!ds) {
    toast('먼저 CSV를 불러와 주세요.');
    return;
  }
  let result;
  let csv;
  try {
    result = runQuery(ds.table, ds.query);
    csv = resultToCSV(result);
  } catch (err) {
    toast(err.message);
    return;
  }
  if (!result.rows.length) {
    toast('내려받을 결과 행이 없습니다. 필터를 조정해 보세요.');
    return;
  }
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safe = (ds.name || '표').replace(/[\\/:*?"<>|]/g, '_').trim() || '표';
  a.href = url;
  a.download = `${safe}-질문결과.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  toast('결과를 CSV 파일로 내려받았습니다.');
}

function printSummary() {
  const ds = state.dataset;
  if (!ds) {
    toast('먼저 CSV를 불러와 주세요.');
    return;
  }
  let result;
  try {
    result = runQuery(ds.table, ds.query);
  } catch (err) {
    toast(err.message);
    return;
  }
  const lines = describeQuery(ds.table, ds.query);
  const tableHtml = result.rows.length
    ? resultTableHTML(result, 'print-table')
    : '<p>조건에 맞는 행이 없습니다.</p>';
  let now = '';
  try {
    now = new Date().toLocaleString('ko-KR', { dateStyle: 'long', timeStyle: 'short' });
  } catch {
    now = new Date().toLocaleString('ko-KR');
  }
  $('printArea').innerHTML = `
    <h1>${escapeHTML(ds.name)} — 질문 결과 요약</h1>
    <p class="print-meta">${escapeHTML(now)} 인쇄 · 전체 ${formatNumber(result.totalRows)}행 중 ${formatNumber(result.filteredRows)}행 사용 · ${result.hasGroup ? formatNumber(result.groupCount) + '개 그룹' : '전체 요약'}</p>
    <h2>질문</h2>
    <ul>${lines.map((l) => `<li>${escapeHTML(l)}</li>`).join('')}</ul>
    <h2>결과</h2>
    ${tableHtml}
    <p class="print-meta">표 질문 데스크 · 모든 계산은 브라우저 안에서 로컬로 처리되었습니다.</p>`;
  window.print();
}

function wire() {
  const dz = $('dropzone');
  let dragDepth = 0;
  dz.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragDepth++;
    dz.classList.add('is-over');
  });
  dz.addEventListener('dragover', (e) => e.preventDefault());
  dz.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) dz.classList.remove('is-over');
  });
  dz.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    dz.classList.remove('is-over');
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) readFile(file);
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());

  $('pickBtn').addEventListener('click', () => $('fileInput').click());
  $('fileInput').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (file) readFile(file);
  });
  $('backBtn').addEventListener('click', () => {
    setNotice('');
    showView('home');
  });
  $('saveBtn').addEventListener('click', saveCurrent);
  $('resetQueryBtn').addEventListener('click', () => {
    const ds = state.dataset;
    if (!ds) {
      toast('먼저 CSV를 불러와 주세요.');
      return;
    }
    ds.query = defaultQuery(ds.table);
    state.chartType = 'auto';
    state.metricKey = 'auto';
    renderGroupSelect();
    renderFilters();
    renderAggs();
    renderResults();
    toast('질문을 기본 상태로 되돌렸습니다.');
  });
  $('addFilterBtn').addEventListener('click', addFilter);
  $('addAggBtn').addEventListener('click', addAgg);
  $('exportCsvBtn').addEventListener('click', exportCSV);
  $('printBtn').addEventListener('click', printSummary);
  $('workspaceView').addEventListener('change', onWorkspaceChange);
  $('workspaceView').addEventListener('input', onWorkspaceInput);
  document.addEventListener('click', onDocumentClick);
}

renderSamples();
state.saved = loadStore().datasets;
renderSaved();
wire();
