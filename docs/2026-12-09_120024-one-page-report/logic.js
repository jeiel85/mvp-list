// Pure data logic for 리포트 한 장. No DOM, no storage access.
export const AGGREGATES = {
  sum: { label: "합계", needsValue: true, numeric: true },
  avg: { label: "평균", needsValue: true, numeric: true },
  count: { label: "건수", needsValue: false, numeric: false },
  min: { label: "최솟값", needsValue: true, numeric: true },
  max: { label: "최댓값", needsValue: true, numeric: true },
};

export const SORTS = {
  value_desc: "값 큰 순",
  value_asc: "값 작은 순",
  name: "이름순",
  original: "원본 순서",
};

export const EMPTY_LABEL = "(빈 값)";

export function getDelimiter(text) {
  const sample = text.slice(0, 4000).split(/\r?\n/).slice(0, 5).join("\n");
  for (const d of [",", ";", "\t"]) {
    let count = 0;
    let inQuotes = false;
    for (let i = 0; i < sample.length; i++) {
      const ch = sample[i];
      if (ch === '"') {
        if (inQuotes && sample[i + 1] === '"') i++;
        else inQuotes = !inQuotes;
      } else if (ch === d && !inQuotes) count++;
    }
    if (count > 0) return d;
  }
  return ",";
}

export function parseCSV(text) {
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("CSV 내용이 비어 있습니다.");
  }
  const clean = text.replace(/^\uFEFF/, "");
  const delimiter = getDelimiter(clean);
  const records = [];
  let field = "";
  let record = [];
  let inQuotes = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      record.push(field);
      field = "";
    } else if (ch === "\n") {
      record.push(field);
      field = "";
      if (record.some((v) => v.trim() !== "")) records.push(record);
      record = [];
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (inQuotes) {
    throw new Error("따옴표가 닫히지 않은 CSV입니다. 파일을 확인해 주세요.");
  }
  record.push(field);
  if (record.some((v) => v.trim() !== "")) records.push(record);
  if (records.length < 2) {
    throw new Error("머리글과 데이터 행이 모두 있어야 합니다.");
  }
  const rawHeaders = records[0].map((h) => h.trim());
  const seen = new Map();
  const headers = rawHeaders.map((h, i) => {
    const base = h || `열 ${i + 1}`;
    const n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base} (${n})`;
  });
  const width = headers.length;
  const rows = records.slice(1).map((r) => {
    const out = r.slice(0, width).map((v) => v.trim());
    while (out.length < width) out.push("");
    return out;
  });
  return { headers, rows };
}

export function parseNumber(raw) {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s) return null;
  let negative = false;
  if (/^\(.+\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/[\s,₩$€£]/g, "").replace(/%$/, "");
  if (!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return negative ? -n : n;
}

export function parseDate(raw) {
  if (raw == null) return null;
  const s = String(raw).trim();
  let m = /^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?$/.exec(s);
  if (!m) m = /^(\d{4})년\s*(\d{1,2})월(?:\s*(\d{1,2})일)?$/.exec(s);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3] || 1);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const t = Date.UTC(year, month - 1, day);
  const d = new Date(t);
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return Number.isFinite(t) ? t : null;
}

export function detectColumnType(values) {
  const sample = values.filter((v) => v != null && String(v).trim() !== "").slice(0, 300);
  if (!sample.length) return "text";
  const dateHits = sample.filter((v) => parseDate(v) != null).length;
  if (dateHits / sample.length >= 0.75) return "date";
  const numHits = sample.filter((v) => parseNumber(v) != null).length;
  if (numHits / sample.length >= 0.75) return "number";
  return "text";
}

export function detectColumnTypes(dataset) {
  return dataset.headers.map((_, c) => detectColumnType(dataset.rows.map((r) => r[c])));
}

export function matchesFilter(raw, type, filter) {
  if (!filter || !filter.column) return true;
  const value = String(raw ?? "").trim();
  const target = String(filter.value ?? "").trim();
  const num = parseNumber(value);
  const targetNum = parseNumber(target);
  switch (filter.op) {
    case "eq":
      if (type === "number" && num != null && targetNum != null) return num === targetNum;
      return value === target;
    case "neq":
      if (type === "number" && num != null && targetNum != null) return num !== targetNum;
      return value !== target;
    case "contains":
      return value.toLocaleLowerCase("ko").includes(target.toLocaleLowerCase("ko"));
    case "not_contains":
      return !value.toLocaleLowerCase("ko").includes(target.toLocaleLowerCase("ko"));
    case "gt":
      return num != null && targetNum != null && num > targetNum;
    case "gte":
      return num != null && targetNum != null && num >= targetNum;
    case "lt":
      return num != null && targetNum != null && num < targetNum;
    case "lte":
      return num != null && targetNum != null && num <= targetNum;
    case "empty":
      return value === "";
    case "not_empty":
      return value !== "";
    default:
      return true;
  }
}

function aggregateValues(values, agg, rowCount) {
  if (agg === "count") return rowCount;
  const nums = values.filter((v) => v != null);
  if (!nums.length) return agg === "sum" ? 0 : null;
  if (agg === "sum") return nums.reduce((a, b) => a + b, 0);
  if (agg === "avg") return nums.reduce((a, b) => a + b, 0) / nums.length;
  if (agg === "min") return Math.min(...nums);
  if (agg === "max") return Math.max(...nums);
  return null;
}

export function validateConfig(dataset, config, types) {
  if (!dataset) return "CSV 데이터를 먼저 불러오세요.";
  const cols = types || detectColumnTypes(dataset);
  const gi = dataset.headers.indexOf(config.groupBy);
  const vi = dataset.headers.indexOf(config.valueCol);
  if (gi < 0) return "그룹 기준 열을 선택하세요.";
  const agg = AGGREGATES[config.agg];
  if (!agg) return "집계 방식을 선택하세요.";
  if (agg.needsValue) {
    if (vi < 0) return "값 열을 선택하세요.";
    if (agg.numeric && cols[vi] !== "number") {
      return "합계·평균·최솟값·최댓값은 숫자 열에만 쓸 수 있습니다.";
    }
  }
  if (config.filter && config.filter.column) {
    if (!dataset.headers.includes(config.filter.column)) return "필터 열을 다시 선택하세요.";
    const op = config.filter.op;
    if (!["empty", "not_empty"].includes(op) && !String(config.filter.value ?? "").trim()) {
      return "필터 값을 입력하세요.";
    }
  }
  return null;
}

export function buildPivot(dataset, config, types) {
  const error = validateConfig(dataset, config, types);
  if (error) throw new Error(error);
  const cols = types || detectColumnTypes(dataset);
  const gi = dataset.headers.indexOf(config.groupBy);
  const vi = dataset.headers.indexOf(config.valueCol);
  const agg = config.agg;
  const filter = config.filter && config.filter.column ? config.filter : null;
  const filterIndex = filter ? dataset.headers.indexOf(filter.column) : -1;
  const filterType = filterIndex >= 0 ? cols[filterIndex] : "text";
  const map = new Map();
  let usedRows = 0;
  const allNums = [];
  dataset.rows.forEach((row) => {
    if (filter && !matchesFilter(row[filterIndex], filterType, filter)) return;
    usedRows++;
    const label = String(row[gi] ?? "").trim() || EMPTY_LABEL;
    if (!map.has(label)) map.set(label, { label, nums: [], count: 0, order: map.size });
    const g = map.get(label);
    g.count++;
    if (agg !== "count") {
      const n = parseNumber(row[vi]);
      if (n != null) {
        g.nums.push(n);
        allNums.push(n);
      }
    }
  });
  let groups = [...map.values()].map((g) => ({
    label: g.label,
    value: aggregateValues(g.nums, agg, g.count),
    count: g.count,
    order: g.order,
  }));
  const sort = config.sort || "value_desc";
  const valueOf = (g) => (g.value == null ? -Infinity : g.value);
  if (sort === "value_desc") groups.sort((a, b) => valueOf(b) - valueOf(a) || a.label.localeCompare(b.label, "ko"));
  else if (sort === "value_asc") groups.sort((a, b) => valueOf(a) - valueOf(b) || a.label.localeCompare(b.label, "ko"));
  else if (sort === "name") groups.sort((a, b) => a.label.localeCompare(b.label, "ko"));
  else groups.sort((a, b) => a.order - b.order);

  const total = aggregateValues(allNums, agg, usedRows);
  const aggLabel = AGGREGATES[agg].label;
  return {
    labels: groups.map((g) => g.label),
    values: groups.map((g) => g.value),
    groups,
    total,
    usedRows,
    groupCount: groups.length,
    groupLabel: config.groupBy,
    valueLabel: agg === "count" ? "건수" : `${config.valueCol} ${aggLabel}`,
    valueHeader: agg === "count" ? "건수" : config.valueCol || "값",
    aggLabel,
    agg,
    sort,
  };
}

export function computeSummary(pivot) {
  const values = pivot.groups.map((g) => g.value).filter((v) => v != null && Number.isFinite(v));
  const average = values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  return {
    total: pivot.total,
    average,
    groupCount: pivot.groupCount,
    rowCount: pivot.usedRows,
  };
}
