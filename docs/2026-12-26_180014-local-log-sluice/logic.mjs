export const LEVELS = ['ERROR', 'WARN', 'INFO', 'DEBUG', 'TRACE', 'OTHER'];
export const LEVEL_LABELS = {
  ALL: '전체 등급', ERROR: 'ERROR', WARN: 'WARN', INFO: 'INFO',
  DEBUG: 'DEBUG', TRACE: 'TRACE', OTHER: '기타',
};
export const FORMATS = [
  { id: 'iso', name: 'ISO 8601 / 날짜-시간' },
  { id: 'nginx', name: 'Nginx·Apache 접근 로그' },
  { id: 'syslog', name: 'Syslog (연도 없음)' },
  { id: 'epoch_ms', name: 'Epoch 밀리초 (13자리)' },
  { id: 'epoch_s', name: 'Epoch 초 (10자리)' },
  { id: 'json', name: 'JSON 타임스탬프 필드' },
];
export const FORMAT_NAME = { none: '감지 안 됨' };
for (const f of FORMATS) FORMAT_NAME[f.id] = f.name;

export const MAX_INDEX_BYTES = 48 * 1024 * 1024;
export const MAX_INDEX_LINES = 120000;
export const MAX_PRESETS = 20;
export const COPY_LINE_LIMIT = 2000;

const MONTHS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
const ISO_RE = /(\d{4})[-/](\d{2})[-/](\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:[.,](\d{1,9}))?(?:\s?(Z|[+-]\d{2}:?\d{2}))?/;
const NGINX_RE = /(\d{2})\/([A-Za-z]{3})\/(\d{4}):(\d{2}):(\d{2}):(\d{2})(?:\s*([+-]\d{4}))?/;
const SYSLOG_RE = /^(?:<\d+>)?([A-Z][a-z]{2})\s+(\d{1,2})\s+(\d{2}):(\d{2}):(\d{2})\b/;
const EPOCH_S_RE = /^\s*\[?(\d{10})(?:[.,](\d{1,6}))?\]?(?=$|[\s,;\]])/;
const EPOCH_MS_RE = /^\s*\[?(\d{13})\]?(?=$|[\s,;\]])/;

const JSON_TS_KEYS = ['timestamp', 'time', 'ts', '@timestamp', 'datetime', 'date'];
const JSON_LEVEL_KEYS = ['level', 'severity', 'lvl', 'loglevel', 'log_level'];
const JSON_MSG_KEYS = ['msg', 'message', 'event', 'error', 'err'];

const LEVEL_RE = /\b(FATAL|CRITICAL|EMERG|ALERT|ERROR|ERR|WARN(?:ING)?|NOTICE|INFO|DEBUG|TRACE|VERBOSE)\b/i;

function roundMs(value) {
  return Math.floor(value);
}

function validUtc(y, mo, d, h, mi, s) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h < 0 || h > 23 || mi < 0 || mi > 59 || s < 0 || s > 59) return null;
  const ms = Date.UTC(y, mo - 1, d, h, mi, s);
  const dt = new Date(ms);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return ms;
}

function offsetMinutes(tz) {
  if (!tz || tz === 'Z') return 0;
  const sign = tz[0] === '-' ? -1 : 1;
  const digits = tz.slice(1).replace(':', '');
  const hh = Number(digits.slice(0, 2));
  const mm = Number(digits.slice(2, 4));
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh > 23 || mm > 59) return 0;
  return sign * (hh * 60 + mm);
}

function fracMs(frac) {
  if (!frac) return 0;
  return Number(frac.slice(0, 3).padEnd(3, '0'));
}

function isoFromMatch(m) {
  const base = validUtc(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6]);
  if (base === null) return null;
  return roundMs(base + fracMs(m[7]) - offsetMinutes(m[8]) * 60000);
}

function nginxFromMatch(m) {
  const mon = MONTHS[m[2].toLowerCase()];
  if (!mon) return null;
  const base = validUtc(+m[3], mon, +m[1], +m[4], +m[5], +m[6]);
  if (base === null) return null;
  return roundMs(base - offsetMinutes(m[7] || '+0000') * 60000);
}

function syslogFromMatch(m) {
  const mon = MONTHS[m[1].toLowerCase()];
  if (!mon) return null;
  return validUtc(2000, mon, +m[2], +m[3], +m[4], +m[5]);
}

export function parseJsonObject(line) {
  const s = String(line ?? '').trim();
  if (!s.startsWith('{') || !s.endsWith('}')) return null;
  try {
    const obj = JSON.parse(s);
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : null;
  } catch {
    return null;
  }
}

function firstKey(obj, keys) {
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') return obj[k];
  }
  return undefined;
}

export function parseTimestampValue(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const a = Math.abs(value);
    if (a >= 1e14) return Math.floor(value / 1000);
    if (a >= 1e11) return Math.floor(value);
    if (a >= 1e8) return Math.floor(value * 1000);
    return null;
  }
  if (typeof value !== 'string') return null;
  const s = value.trim();
  if (!s) return null;
  if (/^\d{10}([.,]\d+)?$/.test(s)) return Math.floor(Number(s.replace(',', '.')) * 1000);
  if (/^\d{13}$/.test(s)) return Number(s);
  const iso = ISO_RE.exec(s);
  if (iso) return isoFromMatch(iso);
  const ng = NGINX_RE.exec(s);
  if (ng) return nginxFromMatch(ng);
  const parsed = Date.parse(s);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseTimestamp(line, formatId) {
  const raw = String(line ?? '');
  if (!raw || !formatId || formatId === 'none') return null;
  switch (formatId) {
    case 'iso': {
      const m = ISO_RE.exec(raw);
      return m ? isoFromMatch(m) : null;
    }
    case 'nginx': {
      const m = NGINX_RE.exec(raw);
      return m ? nginxFromMatch(m) : null;
    }
    case 'syslog': {
      const m = SYSLOG_RE.exec(raw);
      return m ? syslogFromMatch(m) : null;
    }
    case 'epoch_s': {
      const m = EPOCH_S_RE.exec(raw);
      return m ? Math.floor(Number(m[1] + '.' + (m[2] || '0')) * 1000) : null;
    }
    case 'epoch_ms': {
      const m = EPOCH_MS_RE.exec(raw);
      return m ? Number(m[1]) : null;
    }
    case 'json': {
      const obj = parseJsonObject(raw);
      return obj ? parseTimestampValue(firstKey(obj, JSON_TS_KEYS)) : null;
    }
    default:
      return null;
  }
}

export function normalizeLevel(token) {
  const t = String(token ?? '').trim().toUpperCase();
  if (!t) return 'OTHER';
  if (t === 'WARN' || t === 'WARNING') return 'WARN';
  if (t === 'ERROR' || t === 'ERR' || t === 'FATAL' || t === 'CRITICAL' || t === 'EMERG' || t === 'ALERT') return 'ERROR';
  if (t === 'INFO' || t === 'NOTICE') return 'INFO';
  if (t === 'DEBUG') return 'DEBUG';
  if (t === 'TRACE' || t === 'VERBOSE') return 'TRACE';
  if (/^\d+$/.test(t)) {
    const n = Number(t);
    if (n >= 50) return 'ERROR';
    if (n >= 40) return 'WARN';
    if (n >= 30) return 'INFO';
    if (n >= 20) return 'DEBUG';
    return 'TRACE';
  }
  return 'OTHER';
}

export function levelFromText(line) {
  const m = LEVEL_RE.exec(String(line ?? ''));
  return m ? normalizeLevel(m[1]) : 'OTHER';
}

export function parseLine(line, index, formatId) {
  const raw = String(line ?? '').replace(/\r$/, '');
  let ts = null;
  let level = 'OTHER';
  let msg = raw;
  const obj = formatId === 'json' ? parseJsonObject(raw) : null;
  if (obj && formatId === 'json') {
    ts = parseTimestampValue(firstKey(obj, JSON_TS_KEYS));
    const lv = firstKey(obj, JSON_LEVEL_KEYS);
    level = lv !== undefined ? normalizeLevel(lv) : levelFromText(raw);
    const mv = firstKey(obj, JSON_MSG_KEYS);
    if (typeof mv === 'string') msg = mv;
    else if (mv !== undefined) msg = JSON.stringify(mv);
  } else {
    ts = parseTimestamp(raw, formatId);
    level = levelFromText(raw);
  }
  return { no: index + 1, raw, ts, level, msg };
}

export function detectFormat(sampleLines) {
  const lines = (Array.isArray(sampleLines) ? sampleLines : [])
    .map((s) => String(s ?? ''))
    .filter((s) => s.trim() !== '')
    .slice(0, 200);
  if (!lines.length) return { id: 'none', name: FORMAT_NAME.none, matched: 0, sampled: 0 };
  const order = ['json', 'iso', 'nginx', 'syslog', 'epoch_ms', 'epoch_s'];
  let bestId = 'none';
  let bestCount = 0;
  for (const id of order) {
    let count = 0;
    for (const line of lines) if (parseTimestamp(line, id) !== null) count++;
    if (count > bestCount) {
      bestId = id;
      bestCount = count;
    }
  }
  const need = Math.max(1, Math.ceil(lines.length * 0.3));
  if (bestCount < need) return { id: 'none', name: FORMAT_NAME.none, matched: bestCount, sampled: lines.length };
  return { id: bestId, name: FORMAT_NAME[bestId], matched: bestCount, sampled: lines.length };
}

export function defaultFilters() {
  return { level: 'ALL', from: null, to: null, query: '', useRegex: false, caseSensitive: false };
}

function finiteOrNull(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export function normalizeFilters(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const level = LEVELS.includes(r.level) ? r.level : 'ALL';
  return {
    level,
    from: finiteOrNull(r.from),
    to: finiteOrNull(r.to),
    query: String(r.query ?? '').slice(0, 500),
    useRegex: !!r.useRegex,
    caseSensitive: !!r.caseSensitive,
  };
}

export function compileRegex(pattern, caseSensitive = false) {
  const src = String(pattern ?? '');
  if (src === '') return { ok: true, regex: null, error: '' };
  try {
    return { ok: true, regex: new RegExp(src, caseSensitive ? '' : 'i'), error: '' };
  } catch (err) {
    return { ok: false, regex: null, error: '정규식 문법 오류: ' + String(err && err.message ? err.message : err) };
  }
}

export function validateFilters(raw) {
  const f = normalizeFilters(raw);
  const errors = [];
  if (f.useRegex) {
    const r = compileRegex(f.query, f.caseSensitive);
    if (!r.ok) errors.push(r.error);
  }
  if (f.from !== null && f.to !== null && f.from > f.to) {
    errors.push('시작 시간이 끝 시간보다 늦습니다. 시간 범위를 무시하고 표시합니다.');
  }
  return errors;
}

function textMatches(raw, f) {
  if (f.useRegex) {
    if (f.query === '') return true;
    const c = compileRegex(f.query, f.caseSensitive);
    if (!c.ok || !c.regex) return true;
    return c.regex.test(raw);
  }
  const needle = f.query.trim();
  if (!needle) return true;
  return f.caseSensitive ? raw.includes(needle) : raw.toLowerCase().includes(needle.toLowerCase());
}

export function matchesFilter(entry, rawFilters) {
  if (!entry) return false;
  const f = normalizeFilters(rawFilters);
  if (f.level !== 'ALL' && entry.level !== f.level) return false;
  const hasFrom = f.from !== null;
  const hasTo = f.to !== null;
  const inverted = hasFrom && hasTo && f.from > f.to;
  if ((hasFrom || hasTo) && !inverted) {
    if (!Number.isFinite(entry.ts)) return false;
    if (hasFrom && entry.ts < f.from) return false;
    if (hasTo && entry.ts > f.to) return false;
  }
  return textMatches(String(entry.raw ?? ''), f);
}

export function filterEntries(entries, rawFilters) {
  const f = normalizeFilters(rawFilters);
  const out = [];
  if (!Array.isArray(entries)) return out;
  for (let i = 0; i < entries.length; i++) {
    if (matchesFilter(entries[i], f)) out.push(i);
  }
  return out;
}

export function computeLevelCounts(entries, indices) {
  const counts = { ERROR: 0, WARN: 0, INFO: 0, DEBUG: 0, TRACE: 0, OTHER: 0 };
  const list = Array.isArray(indices) ? indices : entries.map((_, i) => i);
  for (const i of list) {
    const e = entries[i];
    if (e && counts[e.level] !== undefined) counts[e.level]++;
  }
  return counts;
}

export function buildHistogram(entries, indices, bucketCount = 36) {
  const timed = [];
  const list = Array.isArray(indices) ? indices : [];
  for (const i of list) {
    const e = entries[i];
    if (e && Number.isFinite(e.ts)) timed.push(e.ts);
  }
  if (!timed.length) {
    return { hasTime: false, min: null, max: null, maxCount: 0, total: 0, buckets: [] };
  }
  let min = timed[0];
  let max = timed[0];
  for (const t of timed) {
    if (t < min) min = t;
    if (t > max) max = t;
  }
  if (min === max) {
    return {
      hasTime: true, min, max, maxCount: timed.length, total: timed.length,
      buckets: [{ start: min, end: max, count: timed.length }],
    };
  }
  const wanted = Math.max(1, Math.min(120, Math.floor(Number(bucketCount)) || 36));
  const size = Math.max(1, Math.ceil((max - min + 1) / wanted));
  const count = Math.ceil((max - min + 1) / size);
  const buckets = [];
  for (let b = 0; b < count; b++) {
    buckets.push({ start: min + b * size, end: Math.min(max, min + (b + 1) * size - 1), count: 0 });
  }
  for (const t of timed) {
    let idx = Math.floor((t - min) / size);
    if (idx < 0) idx = 0;
    if (idx >= buckets.length) idx = buckets.length - 1;
    buckets[idx].count++;
  }
  let maxCount = 0;
  for (const b of buckets) if (b.count > maxCount) maxCount = b.count;
  return { hasTime: true, min, max, maxCount, total: timed.length, buckets };
}

export function splitIncrementalLines(remainder, chunkText) {
  const text = String(remainder ?? '') + String(chunkText ?? '');
  const parts = text.split(/\r?\n/);
  const nextRemainder = parts.pop();
  return { lines: parts, remainder: nextRemainder };
}

export function looksBinary(text) {
  const sample = String(text ?? '').slice(0, 4000);
  if (!sample) return false;
  let bad = 0;
  for (let i = 0; i < sample.length; i++) {
    const code = sample.charCodeAt(i);
    if (code === 0 || code === 0xfffd) bad++;
  }
  return bad / sample.length > 0.02;
}

export function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return '0 B';
  if (n < 1024) return `${Math.round(n)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u++;
  }
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[u]}`;
}

export function formatCount(n) {
  return String(Math.max(0, Math.floor(Number(n) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function formatTimestamp(ts) {
  if (!Number.isFinite(ts)) return '—';
  const d = new Date(ts);
  const p = (v, w = 2) => String(v).padStart(w, '0');
  const ms = d.getUTCMilliseconds();
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}${ms ? '.' + p(ms, 3) : ''}`;
}

export function formatRowTime(ts) {
  if (!Number.isFinite(ts)) return '—';
  const d = new Date(ts);
  const p = (v, w = 2) => String(v).padStart(w, '0');
  const ms = d.getUTCMilliseconds();
  return `${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}${ms ? '.' + p(ms, 3) : ''}`;
}

export function formatClock(ts) {
  if (!Number.isFinite(ts)) return '';
  const d = new Date(ts);
  const p = (v, w = 2) => String(v).padStart(w, '0');
  return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

export function msToInputValue(ms) {
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  const p = (v, w = 2) => String(v).padStart(w, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}

export function inputValueToMs(value, endOfSecond = false) {
  const s = String(value ?? '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (!m) return null;
  const base = validUtc(+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] || 0));
  if (base === null) return null;
  return base + (endOfSecond ? 999 : 0);
}

export function indexNotice({ fileSize, indexedLines, truncated, maxBytes = MAX_INDEX_BYTES }) {
  if (!truncated) return '';
  const shown = formatBytes(Math.min(Math.max(0, Number(fileSize) || 0), maxBytes));
  return `파일이 커서 앞 ${shown}에서 ${formatCount(indexedLines)}줄까지만 인덱싱했습니다. 나머지 구간은 검색·분포·내보내기에 포함되지 않습니다.`;
}

export function buildExportText(lines, indices) {
  const src = Array.isArray(lines) ? lines : [];
  const list = Array.isArray(indices) ? indices : [];
  const out = [];
  for (const i of list) {
    if (i >= 0 && i < src.length) out.push(String(src[i]).replace(/\r$/, ''));
  }
  return out.length ? out.join('\n') + '\n' : '';
}

export function buildCopyText(lines, indices, limit = COPY_LINE_LIMIT) {
  const src = Array.isArray(lines) ? lines : [];
  const list = Array.isArray(indices) ? indices : [];
  const max = Math.max(0, Math.floor(Number(limit) || 0));
  const used = list.slice(0, max);
  const text = buildExportText(src, used).replace(/\n$/, '');
  let truncated = used.length < list.length;
  let out = text;
  if (out.length > 200000) {
    out = out.slice(0, 200000);
    truncated = true;
  }
  return { text: out, truncated, count: used.length, total: list.length };
}

export function sanitizePreset(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 40) : '';
  if (!name) return null;
  const formatId = raw.formatId === 'auto' || FORMATS.some((f) => f.id === raw.formatId) ? raw.formatId : 'auto';
  const f = normalizeFilters(raw.filters || {});
  return {
    version: 1,
    name,
    formatId,
    filters: {
      level: f.level, from: f.from, to: f.to, query: f.query,
      useRegex: f.useRegex, caseSensitive: f.caseSensitive,
    },
  };
}

export function parsePresets(raw) {
  if (typeof raw !== 'string' || !raw) return [];
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const seen = new Set();
  const out = [];
  for (const item of data) {
    const p = sanitizePreset(item);
    if (!p || seen.has(p.name)) continue;
    seen.add(p.name);
    out.push(p);
    if (out.length >= MAX_PRESETS) break;
  }
  return out;
}

export function serializePresets(list) {
  return JSON.stringify((Array.isArray(list) ? list : []).map(sanitizePreset).filter(Boolean).slice(0, MAX_PRESETS));
}

export function buildPreset({ name, filters, formatId = 'auto', existing = [] }) {
  const f = normalizeFilters(filters);
  let nm = String(name ?? '').trim().slice(0, 40);
  if (!nm) {
    const names = new Set((Array.isArray(existing) ? existing : []).map((p) => p && p.name));
    let n = 1;
    while (names.has(`프리셋 ${n}`)) n++;
    nm = `프리셋 ${n}`;
  }
  return sanitizePreset({ name: nm, formatId, filters: f });
}

export function upsertPreset(list, preset) {
  const clean = sanitizePreset(preset);
  if (!clean) return Array.isArray(list) ? list.slice() : [];
  const copy = (Array.isArray(list) ? list : []).filter((p) => p && p.name !== clean.name);
  copy.push(clean);
  while (copy.length > MAX_PRESETS) copy.shift();
  return copy;
}

export function removePreset(list, name) {
  return (Array.isArray(list) ? list : []).filter((p) => p && p.name !== name);
}

export function sampleLogLines() {
  const services = ['api-gateway', 'order-service', 'payment-worker', 'auth-service', 'search-api'];
  const messages = [
    'request completed method=GET path=/api/orders status=200 duration=42ms',
    'cache miss key=product:4821 ttl=300s',
    'request completed method=POST path=/api/checkout status=201 duration=118ms',
    'upstream timeout host=inventory-svc:8080 after 3000ms',
    'retry scheduled attempt=2 job=sync-inventory',
    'connection refused host=redis-cache:6379 retrying in 250ms',
    'request completed method=GET path=/api/search status=200 duration=87ms',
    'slow query detected table=orders duration=1840ms',
    'payment failed order_id=ORD-1042 reason=card_declined',
    'request completed method=GET path=/api/orders status=500 duration=3005ms',
    'healthcheck ok dependencies=db,cache,queue',
    'token refreshed user=u-8821 expires_in=3600',
    'circuit breaker open target=inventory-svc failures=5',
    'request completed method=GET path=/api/products status=200 duration=31ms',
    'background job finished queue=emails processed=18',
  ];
  const lines = [];
  const start = Date.UTC(2026, 11, 26, 9, 0, 0);
  const errorMsgs = new Set([3, 5, 8, 9]);
  const warnMsgs = new Set([4, 7, 12]);
  for (let i = 0; i < 90; i++) {
    const ts = start + i * 75000 + (i % 7) * 13;
    const svc = services[i % services.length];
    const mi = (i * 7 + Math.floor(i / 5)) % messages.length;
    let level = 'INFO';
    if (errorMsgs.has(mi)) level = 'ERROR';
    else if (warnMsgs.has(mi)) level = 'WARN';
    else if (i % 6 === 0) level = 'DEBUG';
    const iso = new Date(ts).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '');
    lines.push(`${iso} ${level.padEnd(5)} [${svc}] ${messages[mi]} req=${(1000 + i * 7).toString(16)}`);
  }
  return lines;
}
