import { parseNumber, parseDate } from './csv.js';

export const FILTER_OPS = [
  { value: 'eq', label: '같음 (=)', needsValue: true },
  { value: 'neq', label: '다름 (≠)', needsValue: true },
  { value: 'contains', label: '포함', needsValue: true },
  { value: 'gt', label: '초과 (>)', needsValue: true },
  { value: 'gte', label: '이상 (≥)', needsValue: true },
  { value: 'lt', label: '미만 (<)', needsValue: true },
  { value: 'lte', label: '이하 (≤)', needsValue: true },
  { value: 'empty', label: '비어 있음', needsValue: false },
  { value: 'notEmpty', label: '비어 있지 않음', needsValue: false },
];

export const AGG_FNS = [
  { value: 'count', label: '개수', needsColumn: false },
  { value: 'sum', label: '합계', needsColumn: true, numericOnly: true },
  { value: 'avg', label: '평균', needsColumn: true, numericOnly: true },
  { value: 'min', label: '최소', needsColumn: true },
  { value: 'max', label: '최대', needsColumn: true },
];

export function opInfo(op) {
  return FILTER_OPS.find((o) => o.value === op) || null;
}

export function aggInfo(fn) {
  return AGG_FNS.find((a) => a.value === fn) || null;
}

export function findColumn(table, name) {
  return table.columns.find((c) => c.name === name) || null;
}

function pickNumericColumn(table) {
  const nums = table.columns.filter((c) => c.type === 'number');
  if (!nums.length) return null;
  const preferred = [/매출|금액|총액|합계|수익|비용|예산/, /만족|점수|추천|비율|률/, /단가|가격/];
  for (const pattern of preferred) {
    const hit = nums.find((c) => pattern.test(c.name));
    if (hit) return hit;
  }
  return nums[nums.length - 1];
}

export function defaultQuery(table) {
  const textCol = table.columns.find((c) => c.type === 'text');
  const dateCol = table.columns.find((c) => c.type === 'date');
  const numCol = pickNumericColumn(table);
  const group = textCol || dateCol || table.columns[0] || null;
  let aggregates;
  if (numCol) {
    const fn = /만족|점수|추천|비율|률|평균/.test(numCol.name) ? 'avg' : 'sum';
    aggregates = [{ fn, column: numCol.name }];
  } else {
    aggregates = [{ fn: 'count', column: '' }];
  }
  return { groupBy: group ? group.name : '', filters: [], aggregates };
}

function compareText(a, b) {
  return a.localeCompare(b, 'ko');
}

function matchesFilter(row, filter, column) {
  const raw = String(row[column.index] ?? '').trim();
  const op = opInfo(filter.op)?.value || 'eq';
  if (op === 'empty') return raw === '';
  if (op === 'notEmpty') return raw !== '';
  const target = String(filter.value ?? '').trim();

  if (op === 'contains') return raw.toLowerCase().includes(target.toLowerCase());
  if (column.type === 'date') {
    const a = parseDate(raw);
    const b = parseDate(target);
    if (op === 'eq') return a === b;
    if (op === 'neq') return a !== b;
    if (op === 'gt') return a > b;
    if (op === 'gte') return a >= b;
    if (op === 'lt') return a < b;
    if (op === 'lte') return a <= b;
  }
  if (column.type === 'number') {
    const a = parseNumber(raw);
    const b = parseNumber(target);
    if (op === 'eq') return a === b;
    if (op === 'neq') return a !== b;
    if (op === 'gt') return a > b;
    if (op === 'gte') return a >= b;
    if (op === 'lt') return a < b;
    if (op === 'lte') return a <= b;
  }
  const cmp = compareText(raw.toLowerCase(), target.toLowerCase());
  if (op === 'eq') return cmp === 0;
  if (op === 'neq') return cmp !== 0;
  if (op === 'gt') return cmp > 0;
  if (op === 'gte') return cmp >= 0;
  if (op === 'lt') return cmp < 0;
  if (op === 'lte') return cmp <= 0;
  return true;
}

export function validateQuery(table, query) {
  const errors = [];
  const q = query || {};
  if (q.groupBy) {
    if (!findColumn(table, q.groupBy)) errors.push(`그룹 열 "${q.groupBy}"을(를) 찾을 수 없습니다.`);
  }
  (q.filters || []).forEach((f, i) => {
    const label = `${i + 1}번 필터`;
    const col = findColumn(table, f.column);
    const info = opInfo(f.op);
    if (!col) {
      errors.push(`${label}: 열을 선택해 주세요.`);
      return;
    }
    if (!info) {
      errors.push(`${label}: 조건을 선택해 주세요.`);
      return;
    }
    if (!info.needsValue) return;
    const val = String(f.value ?? '').trim();
    if (!val) {
      errors.push(`${label}(${col.name}): 값을 입력해 주세요.`);
      return;
    }
    if (['gt', 'gte', 'lt', 'lte', 'eq', 'neq'].includes(f.op)) {
      if (col.type === 'number' && Number.isNaN(parseNumber(val))) {
        errors.push(`${label}(${col.name}): 숫자를 입력해 주세요.`);
      }
      if (col.type === 'date' && Number.isNaN(parseDate(val))) {
        errors.push(`${label}(${col.name}): 날짜는 2026-11-01 형식으로 입력해 주세요.`);
      }
    }
  });
  (q.aggregates || []).forEach((a, i) => {
    const label = `${i + 1}번 집계`;
    const info = aggInfo(a.fn);
    if (!info) {
      errors.push(`${label}: 집계 방법을 선택해 주세요.`);
      return;
    }
    if (!info.needsColumn) return;
    const col = findColumn(table, a.column);
    if (!col) {
      errors.push(`${label}: 집계할 열을 선택해 주세요.`);
      return;
    }
    if (info.numericOnly && col.type !== 'number') {
      errors.push(`${label}: "${col.name}" 열은 숫자가 아니라 ${info.label}을(를) 계산할 수 없습니다.`);
    }
  });
  return errors;
}

function cleanNumber(n) {
  return Math.round(n * 1e6) / 1e6;
}

function computeAgg(fn, column, rows) {
  if (fn === 'count') return rows.length;
  const values = rows.map((r) => String(r[column.index] ?? '').trim()).filter((v) => v !== '');
  if (fn === 'sum' || fn === 'avg') {
    const nums = values.map(parseNumber).filter((n) => !Number.isNaN(n));
    const total = nums.reduce((a, b) => a + b, 0);
    if (fn === 'sum') return cleanNumber(total);
    return nums.length ? cleanNumber(total / nums.length) : null;
  }
  if (!values.length) return null;
  if (column.type === 'number') {
    const nums = values.map(parseNumber).filter((n) => !Number.isNaN(n));
    if (!nums.length) return null;
    return fn === 'min' ? Math.min(...nums) : Math.max(...nums);
  }
  if (column.type === 'date') {
    let best = values[0];
    let bestMs = parseDate(best);
    for (const v of values.slice(1)) {
      const ms = parseDate(v);
      if (fn === 'min' ? ms < bestMs : ms > bestMs) {
        best = v;
        bestMs = ms;
      }
    }
    return best;
  }
  return values.reduce((best, v) => {
    const c = compareText(v, best);
    return (fn === 'min' ? c < 0 : c > 0) ? v : best;
  });
}

function aggregateLabel(fn, column, used) {
  let label;
  if (fn === 'count') label = '행 수';
  else if (fn === 'sum') label = `${column.name} 합계`;
  else if (fn === 'avg') label = `${column.name} 평균`;
  else if (fn === 'min') label = `${column.name} 최소`;
  else label = `${column.name} 최대`;
  const n = (used.get(label) || 0) + 1;
  used.set(label, n);
  return n > 1 ? `${label} ${n}` : label;
}

function compareGroup(a, b, type) {
  if (type === 'number') return parseNumber(a) - parseNumber(b);
  if (type === 'date') return parseDate(a) - parseDate(b);
  return compareText(a, b);
}

export function runQuery(table, query) {
  const errors = validateQuery(table, query);
  if (errors.length) throw new Error(errors.join(' '));
  const q = query || {};
  const filters = q.filters || [];
  const aggs = q.aggregates && q.aggregates.length ? q.aggregates : [{ fn: 'count', column: '' }];
  const groupCol = q.groupBy ? findColumn(table, q.groupBy) : null;

  const filterCols = filters.map((f) => findColumn(table, f.column));
  const filtered = table.rows.filter((row) =>
    filters.every((f, i) => matchesFilter(row, f, filterCols[i]))
  );

  const usedLabels = new Map();
  const columns = [];
  if (groupCol) {
    columns.push({ key: 'g', label: groupCol.name, type: groupCol.type, role: 'group' });
  }
  aggs.forEach((a, i) => {
    const col = aggInfo(a.fn).needsColumn ? findColumn(table, a.column) : null;
    const type = (a.fn === 'min' || a.fn === 'max') && col && col.type === 'date' ? 'date' : 'number';
    columns.push({
      key: `a${i}`,
      label: aggregateLabel(a.fn, col, usedLabels),
      type,
      role: 'agg',
      fn: a.fn,
    });
  });

  const groups = new Map();
  if (groupCol) {
    for (const row of filtered) {
      const raw = String(row[groupCol.index] ?? '').trim();
      const key = raw === '' ? '\u0000' : raw;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
  } else {
    groups.set('', filtered);
  }

  let keys = [...groups.keys()];
  if (groupCol) {
    keys.sort((a, b) => {
      if (a === '\u0000') return 1;
      if (b === '\u0000') return -1;
      return compareGroup(a, b, groupCol.type);
    });
  }

  const rows = keys.map((key) => {
    const groupRows = groups.get(key);
    const out = {};
    if (groupCol) out.g = key === '\u0000' ? '' : key;
    aggs.forEach((a, i) => {
      const col = aggInfo(a.fn).needsColumn ? findColumn(table, a.column) : null;
      out[`a${i}`] = computeAgg(a.fn, col, groupRows);
    });
    return out;
  });

  return {
    columns,
    rows,
    totalRows: table.rowCount,
    filteredRows: filtered.length,
    hasGroup: Boolean(groupCol),
    groupCount: groupCol ? rows.length : 1,
  };
}

function csvEscape(value) {
  const s = value == null ? '' : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function resultToCSV(result) {
  const header = result.columns.map((c) => csvEscape(c.label)).join(',');
  const lines = result.rows.map((row) =>
    result.columns
      .map((c) => {
        const v = row[c.key];
        if (v == null) return '';
        if (typeof v === 'number') return csvEscape(cleanNumber(v));
        return csvEscape(v);
      })
      .join(',')
  );
  return '\uFEFF' + [header, ...lines].join('\r\n') + '\r\n';
}

export function describeQuery(table, query) {
  const lines = [];
  const groupCol = query.groupBy ? findColumn(table, query.groupBy) : null;
  lines.push(groupCol ? `그룹: ${groupCol.name}` : '그룹: 없음 (전체를 한 줄로 요약)');
  const filters = query.filters || [];
  if (!filters.length) lines.push('필터: 없음');
  filters.forEach((f) => {
    const col = findColumn(table, f.column);
    const info = opInfo(f.op);
    if (!col || !info) return;
    const val = info.needsValue ? ` "${String(f.value ?? '').trim()}"` : '';
    lines.push(`필터: ${col.name} ${info.label}${val}`);
  });
  const aggs = query.aggregates && query.aggregates.length ? query.aggregates : [{ fn: 'count', column: '' }];
  aggs.forEach((a) => {
    const info = aggInfo(a.fn);
    if (!info) return;
    const col = info.needsColumn ? findColumn(table, a.column) : null;
    lines.push(`집계: ${info.label}${col ? `(${col.name})` : ''}`);
  });
  return lines;
}
