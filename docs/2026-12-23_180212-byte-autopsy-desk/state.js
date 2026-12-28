// 바이트 해부대 — 북마크·세션·리포트 모델 순수 함수 (localStorage 접근은 app.js에서)

import { toHex } from './logic.js';

export const STORAGE_KEY = 'byte-autopsy.sessions.v1';
export const MAX_SESSIONS = 20;
export const MAX_BOOKMARKS = 50;
export const MAX_NOTES = 4000;

export function formatBytes(n) {
  const v = Number(n) || 0;
  if (v < 1024) return `${v} B`;
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(v < 10240 ? 1 : 0)} KB`;
  return `${(v / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDateTime(ms) {
  const n = Number(ms);
  const d = new Date(Number.isFinite(n) ? n : NaN);
  if (Number.isNaN(d.getTime())) return '—';
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function nextBookmarkId(list) {
  let max = 0;
  for (const b of list || []) {
    const m = /^bm-(\d+)$/.exec(String(b && b.id));
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `bm-${max + 1}`;
}

export function addBookmark(list, input, total, now = 0) {
  const bookmarks = Array.isArray(list) ? list : [];
  const offset = Number(input && input.offset);
  const length = Number(input && input.length);
  if (!Number.isInteger(offset) || offset < 0) return { ok: false, error: '북마크 시작 오프셋이 올바르지 않습니다.' };
  if (!Number.isInteger(length) || length < 1) return { ok: false, error: '북마크 길이는 1바이트 이상이어야 합니다.' };
  if (!Number.isInteger(total) || offset >= total) return { ok: false, error: '북마크 시작 위치가 파일 범위를 벗어났습니다.' };
  if (offset + length > total) return { ok: false, error: '북마크 구간이 파일 끝을 넘어갑니다.' };
  if (bookmarks.length >= MAX_BOOKMARKS) return { ok: false, error: `북마크는 최대 ${MAX_BOOKMARKS}개까지 저장할 수 있습니다.` };
  if (bookmarks.some((b) => b.offset === offset && b.length === length)) {
    return { ok: false, error: '같은 구간이 이미 북마크되어 있습니다.' };
  }
  const rawLabel = String((input && input.label) || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const bookmark = {
    id: nextBookmarkId(bookmarks),
    offset,
    length,
    label: rawLabel || `구간 0x${toHex(offset)}`,
    preview: String((input && input.preview) || '').slice(0, 48),
    createdAt: Number(now) || 0,
  };
  const next = [...bookmarks, bookmark].sort((a, b) => a.offset - b.offset || a.length - b.length);
  return { ok: true, list: next, bookmark };
}

export function removeBookmark(list, id) {
  return (Array.isArray(list) ? list : []).filter((b) => b.id !== id);
}

function hashString(text) {
  let h = 0x811c9dc5;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

function cleanBookmarks(list, total) {
  const out = [];
  for (const b of Array.isArray(list) ? list : []) {
    if (!b || typeof b !== 'object') continue;
    const offset = Number(b.offset);
    const length = Number(b.length);
    if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(length) || length < 1) continue;
    out.push({
      id: String(b.id || nextBookmarkId(out)),
      offset,
      length,
      label: String(b.label || `구간 0x${toHex(offset)}`).slice(0, 40),
      preview: String(b.preview || '').slice(0, 48),
      createdAt: Number(b.createdAt) || 0,
    });
    if (out.length >= MAX_BOOKMARKS) break;
  }
  return total > 0 ? out.filter((b) => b.offset < total) : out;
}

export function createSession({ name, size, analyzedSize, fingerprint, bookmarks, notes }, now = 0) {
  const fp = String(fingerprint || '');
  const safeSize = Math.max(0, Number(size) || 0);
  return {
    id: `s-${hashString(fp)}`,
    name: String(name || '이름 없는 파일').slice(0, 120),
    size: safeSize,
    analyzedSize: Math.max(0, Number(analyzedSize) || 0),
    fingerprint: fp,
    bookmarks: cleanBookmarks(bookmarks, safeSize).map((b) => ({ ...b })),
    notes: String(notes || '').slice(0, MAX_NOTES),
    savedAt: Number(now) || 0,
  };
}

export function isValidSession(obj) {
  return !!(obj && typeof obj === 'object' && typeof obj.id === 'string' && obj.id && typeof obj.fingerprint === 'string' && obj.fingerprint && typeof obj.name === 'string' && Array.isArray(obj.bookmarks));
}

export function serializeSessions(list) {
  return JSON.stringify({ version: 1, sessions: Array.isArray(list) ? list : [] });
}

export function parseSessions(raw) {
  let data;
  try { data = JSON.parse(String(raw == null ? '' : raw)); } catch { return []; }
  const list = data && Array.isArray(data.sessions) ? data.sessions : Array.isArray(data) ? data : [];
  const out = [];
  for (const s of list) {
    if (!isValidSession(s)) continue;
    const size = Math.max(0, Number(s.size) || 0);
    out.push({
      id: s.id.slice(0, 80),
      name: s.name.slice(0, 120),
      size,
      analyzedSize: Math.max(0, Number(s.analyzedSize) || 0),
      fingerprint: s.fingerprint.slice(0, 200),
      bookmarks: cleanBookmarks(s.bookmarks, size).slice(0, MAX_BOOKMARKS),
      notes: String(s.notes || '').slice(0, MAX_NOTES),
      savedAt: Number(s.savedAt) || 0,
    });
    if (out.length >= MAX_SESSIONS) break;
  }
  return out;
}

export function upsertSession(list, session) {
  const rest = (Array.isArray(list) ? list : []).filter((s) => s.id !== session.id && s.fingerprint !== session.fingerprint);
  return [session, ...rest].slice(0, MAX_SESSIONS);
}

export function removeSession(list, id) {
  return (Array.isArray(list) ? list : []).filter((s) => s.id !== id);
}

export function findSession(list, fingerprint) {
  return (Array.isArray(list) ? list : []).find((s) => s.fingerprint === fingerprint) || null;
}

export function buildReportModel(info) {
  const meta = [
    ['파일 이름', info.name || '(이름 없음)'],
    ['원본 크기', info.sizeText || '—'],
    ['분석 범위', info.analyzedText || '—'],
    ['파일 지문', info.fingerprintShort || '—'],
    ['추정 형식', info.headerText || '미확인'],
    ['확장자 판정', info.verdictLabel || '—'],
  ];
  const sections = [];
  sections.push({
    heading: '1. 파일 정체',
    lines: [
      info.verdictDetail || '확장자 판정 정보가 없습니다.',
      info.headerText ? `머리 시그니처: ${info.headerText}` : '머리에서 일치하는 내장 시그니처를 찾지 못했습니다.',
    ],
  });

  const avg = Number(info.entropy && info.entropy.avg) || 0;
  const max = Number(info.entropy && info.entropy.max) || 0;
  const pct = (x) => `${((Number(x) || 0) * 100).toFixed(1)}%`;
  const regionLines = [];
  for (const r of (info.entropy && info.entropy.highRegions) || []) {
    regionLines.push(`고엔트로피 구간: 0x${toHex(r.offset)}부터 ${formatBytes(r.length)}`);
  }
  for (const r of (info.entropy && info.entropy.padRegions) || []) {
    regionLines.push(`여백·패딩 구간: 0x${toHex(r.offset)}부터 ${formatBytes(r.length)}`);
  }
  sections.push({
    heading: '2. 엔트로피 요약',
    lines: [
      `평균 ${avg.toFixed(2)} / 8.00, 최대 ${max.toFixed(2)} / 8.00`,
      `고엔트로피(7.2 이상) 구간 비율 ${pct(info.entropy && info.entropy.highRatio)} · 여백 구간 비율 ${pct(info.entropy && info.entropy.padRatio)}`,
      ...(regionLines.length ? regionLines : ['눈에 띄는 고엔트로피·여백 구간이 없습니다.']),
    ],
  });

  const embedded = Array.isArray(info.embedded) ? info.embedded : [];
  sections.push({
    heading: `3. 임베드 시그니처 (${embedded.length}개)`,
    lines: embedded.length ? [] : ['파일 내부에서 추가 시그니처를 찾지 못했습니다.'],
    rows: embedded.slice(0, 30).map((m) => [`0x${toHex(m.offset)}`, m.name, m.note || '']),
  });

  sections.push({
    heading: '4. 문자열',
    lines: [`ASCII 인쇄 가능 문자열 ${Number(info.stringTotal) || 0}개 발견 (4자 이상 기준)`],
  });

  const bookmarks = Array.isArray(info.bookmarks) ? info.bookmarks : [];
  sections.push({
    heading: `5. 북마크 (${bookmarks.length}개)`,
    lines: bookmarks.length ? [] : ['저장된 북마크가 없습니다.'],
    rows: bookmarks.map((b) => [`0x${toHex(b.offset)} · ${formatBytes(b.length)}`, b.label || '', b.preview || '']),
  });

  const notes = String(info.notes || '').trim();
  sections.push({
    heading: '6. 메모',
    lines: notes ? notes.split(/\r?\n/).slice(0, 40) : ['메모 없음'],
  });

  return { title: `${info.name || '파일'} 해부 리포트`, meta, sections };
}
