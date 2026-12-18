const NUM_RE = /^[-+]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/;
const DATE_RE = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/;

export function detectDelimiter(text) {
  const lines = String(text ?? '').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim()).slice(0, 5);
  const candidates = [',', ';', '\t', '|'];
  let best = ',';
  let bestScore = 0;
  for (const d of candidates) {
    let score = 0;
    for (const line of lines) {
      let inQuotes = false;
      let count = 0;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') inQuotes = !inQuotes;
        else if (!inQuotes && ch === d) count++;
      }
      score += count;
    }
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

export function parseCSV(text, delimiter) {
  const src = String(text ?? '').replace(/^\uFEFF/, '');
  if (!delimiter) delimiter = detectDelimiter(src);
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"' && field === '') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
}

export function parseNumber(value) {
  if (typeof value === 'number') return value;
  let s = String(value ?? '').trim();
  if (!s) return NaN;
  s = s.replace(/[₩$€¥]/g, '').replace(/\s|원/g, '').replace(/%$/, '');
  if (!NUM_RE.test(s)) return NaN;
  return Number(s.replace(/,/g, ''));
}

export function parseDate(value) {
  const m = DATE_RE.exec(String(value ?? '').trim());
  if (!m) return NaN;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return NaN;
  const t = Date.UTC(y, mo - 1, d, Number(m[4] || 0), Number(m[5] || 0), Number(m[6] || 0));
  const dt = new Date(t);
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return NaN;
  return t;
}

export function inferType(values) {
  const list = values.map((v) => String(v ?? '').trim()).filter((v) => v !== '');
  if (!list.length) return 'text';
  if (list.every((v) => !Number.isNaN(parseNumber(v)))) return 'number';
  if (list.every((v) => !Number.isNaN(parseDate(v)))) return 'date';
  return 'text';
}

export function buildTable(text) {
  const rows = parseCSV(text);
  if (!rows.length) throw new Error('CSV에 내용이 없습니다.');
  const width = Math.max(...rows.map((r) => r.length));
  const first = rows[0];
  const firstLooksLikeData = first.every((cell) => {
    const s = String(cell).trim();
    return s !== '' && (!Number.isNaN(parseNumber(s)) || !Number.isNaN(parseDate(s)));
  });
  const hasHeader = !firstLooksLikeData;
  const dataRows = hasHeader ? rows.slice(1) : rows;
  if (!dataRows.length) throw new Error('머리글 말고는 데이터 행이 없습니다.');

  const names = [];
  const seen = new Map();
  for (let c = 0; c < width; c++) {
    let name = hasHeader ? String(first[c] ?? '').trim() : '';
    if (!name) name = `열 ${c + 1}`;
    const n = (seen.get(name) || 0) + 1;
    seen.set(name, n);
    if (n > 1) name = `${name} (${n})`;
    names.push(name);
  }

  const normalized = dataRows.map((r) => {
    const out = new Array(width);
    for (let c = 0; c < width; c++) out[c] = String(r[c] ?? '').trim();
    return out;
  });

  const columns = names.map((name, index) => ({
    name,
    index,
    type: inferType(normalized.map((r) => r[index])),
  }));
  return { columns, rows: normalized, rowCount: normalized.length };
}

export function formatNumber(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '–';
  const abs = Math.abs(n);
  const rounded = Math.round(abs * 100) / 100;
  const [intPart, fracPart] = String(rounded).split('.');
  const intFmt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const sign = n < 0 && rounded !== 0 ? '-' : '';
  return sign + intFmt + (fracPart ? '.' + fracPart : '');
}

export function formatCell(value, type) {
  if (value == null || value === '') return '–';
  if (type === 'number') return formatNumber(value);
  return String(value);
}

export function escapeHTML(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
