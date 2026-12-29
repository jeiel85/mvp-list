// state.js — 설정/프리셋/루프/재생 위치/내보내기 계획/오프라인 코드를 다루는 순수 함수 모음.
// 브라우저 저장소(localStorage)나 DOM에는 직접 접근하지 않는다.
import { DEFAULT_SETTINGS, clamp, sanitizeSettings } from './logic.js';

export const STORAGE_KEYS = Object.freeze({
  settings: 'ccc.settings.v1',
  presets: 'ccc.presets.v1',
  license: 'ccc.license.v1',
});

export const PREVIEW_SECONDS = 30;
export const MIN_LOOP_SECONDS = 0.5;
export const MAX_PRESETS = 12;
export const NAME_MAX = 24;

// 빠른 설정 칩. 모두 기본 설정에서 출발해 한두 값만 바꾼 연습용 조합이다.
export const QUICK_PRESETS = Object.freeze([
  Object.freeze({ id: 'remove-vocal', name: '보컬 제거', hint: '가운데 −40 dB', settings: Object.freeze({ ...DEFAULT_SETTINGS, centerDb: -40 }) }),
  Object.freeze({ id: 'lead-focus', name: '보컬 강조', hint: '가운데 +8 · 사이드 −12 dB', settings: Object.freeze({ ...DEFAULT_SETTINGS, centerDb: 8, sideDb: -12, midDb: 1 }) }),
  Object.freeze({ id: 'band-track', name: '반주 강조', hint: '가운데 −10 · 사이드 +4 dB', settings: Object.freeze({ ...DEFAULT_SETTINGS, centerDb: -10, sideDb: 4, lowDb: 1, highDb: 1 }) }),
  Object.freeze({ id: 'flat', name: '원음 그대로', hint: '모든 값 0 dB', settings: Object.freeze({ ...DEFAULT_SETTINGS }) }),
]);

export function formatDb(value) {
  const n = Math.round((Number.isFinite(Number(value)) ? Number(value) : 0) * 10) / 10;
  const text = Number.isInteger(n) ? String(n) : n.toFixed(1);
  return `${n > 0 ? '+' : ''}${text} dB`;
}

export function describeSettings(raw) {
  const s = sanitizeSettings(raw);
  const parts = [`가운데 ${formatDb(s.centerDb)}`, `사이드 ${formatDb(s.sideDb)}`];
  const eq = [['저', s.lowDb], ['중', s.midDb], ['고', s.highDb]]
    .filter(([, v]) => v !== 0)
    .map(([label, v]) => `${label} ${formatDb(v)}`);
  if (eq.length) parts.push(`EQ ${eq.join(' ')}`);
  if (s.outDb !== 0) parts.push(`출력 ${formatDb(s.outDb)}`);
  return parts.join(' · ');
}

function cleanName(name) {
  return String(name == null ? '' : name).replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
}

// localStorage에서 읽은(JSON.parse된) 값을 안전한 프리셋 배열로 바꾼다.
export function validateStoredPresets(value) {
  if (!Array.isArray(value)) return [];
  const list = [];
  const ids = new Set();
  const names = new Set();
  for (const item of value) {
    if (list.length >= MAX_PRESETS) break;
    if (!item || typeof item !== 'object') continue;
    const name = cleanName(item.name);
    const id = typeof item.id === 'string' ? item.id.trim().slice(0, 64) : '';
    if (!name || !id || ids.has(id) || names.has(name)) continue;
    ids.add(id);
    names.add(name);
    list.push({ id, name, settings: sanitizeSettings(item.settings) });
  }
  return list;
}

/**
 * 프리셋 저장. 같은 이름이 있으면 그 프리셋을 새 설정으로 덮어쓴다.
 * 반환: { ok, list, preset?, replaced?, error?: 'name' | 'full' }
 */
export function upsertPreset(list, { id, name, settings }) {
  const clean = cleanName(name);
  const current = Array.isArray(list) ? list : [];
  if (!clean) return { ok: false, error: 'name', list: current };
  const safe = sanitizeSettings(settings);
  const index = current.findIndex((p) => p.name === clean);
  if (index >= 0) {
    const preset = { ...current[index], settings: safe };
    const next = current.slice();
    next[index] = preset;
    return { ok: true, list: next, preset, replaced: true };
  }
  const safeId = typeof id === 'string' && id.trim() ? id.trim().slice(0, 64) : `p-${current.length + 1}`;
  if (current.some((p) => p.id === safeId)) return { ok: false, error: 'id', list: current };
  if (current.length >= MAX_PRESETS) return { ok: false, error: 'full', list: current };
  const preset = { id: safeId, name: clean, settings: safe };
  return { ok: true, list: [...current, preset], preset, replaced: false };
}

export function removePreset(list, id) {
  if (!Array.isArray(list)) return [];
  return list.filter((p) => p.id !== id);
}

/**
 * 루프 구간을 검증한다. start/end는 초 단위이며 둘 다 있어야 유효하다.
 * 반환: { start, end, valid, reason } — reason은 '' | 'missing' | 'short'
 */
export function normalizeLoop(start, end, duration) {
  const dur = Number(duration);
  const s = start == null ? NaN : Number(start);
  const e = end == null ? NaN : Number(end);
  if (!Number.isFinite(dur) || dur <= 0 || !Number.isFinite(s) || !Number.isFinite(e)) {
    return { start: 0, end: 0, valid: false, reason: 'missing' };
  }
  const cs = clamp(s, 0, dur);
  const ce = clamp(e, 0, dur);
  if (ce - cs < MIN_LOOP_SECONDS) return { start: cs, end: ce, valid: false, reason: 'short' };
  return { start: cs, end: ce, valid: true, reason: '' };
}

// 루프가 켜져 있을 때 재생/탐색을 시작할 위치. 구간 밖이면 구간 시작으로 보낸다.
export function resolveStartPosition(position, loop, duration) {
  const dur = Math.max(0, Number(duration) || 0);
  const pos = clamp(position, 0, dur);
  if (!loop || !loop.valid) return pos;
  if (pos < loop.start || pos >= loop.end) return clamp(loop.start, 0, dur);
  return pos;
}

/**
 * 재생 시작 위치(startPos)에서 elapsed초가 지난 뒤의 위치.
 * 루프가 유효하면 구간 길이로 나머지 연산을 해서 구간 안을 맴돈다.
 */
export function playbackPosition({ startPos = 0, elapsed = 0, loop = null, duration = 0 } = {}) {
  const dur = Math.max(0, Number(duration) || 0);
  const elapsedSafe = Math.max(0, Number(elapsed) || 0);
  const start = clamp(startPos, 0, dur);
  if (loop && loop.valid) {
    const len = loop.end - loop.start;
    if (!(len > 0)) return clamp(start, 0, dur);
    if (start >= loop.start && start < loop.end) {
      return loop.start + ((start - loop.start + elapsedSafe) % len);
    }
    return loop.start + (elapsedSafe % len);
  }
  return Math.min(dur, start + elapsedSafe);
}

/**
 * WAV 내보내기 구간을 정한다. loop에는 "켜져 있는 유효한 루프 구간"만 넘긴다.
 * - 잠금 해제: 루프가 있으면 그 구간 전체, 없으면 곡 전체 길이
 * - 무료: 30초 이하 곡은 전체, 그보다 길면 최대 30초 미리보기
 *   (루프가 있으면 그 시작점부터, 없으면 현재 위치부터. 끝에 너무 가까우면 30초 창을 뒤로 민다)
 */
export function buildExportPlan({ duration, unlocked = false, loop = null, position = 0 } = {}) {
  const dur = Number(duration);
  if (!Number.isFinite(dur) || dur <= 0) {
    return { ok: false, error: 'empty', start: 0, end: 0, limited: false, seconds: 0 };
  }
  const hasLoop = !!(loop && loop.valid);
  if (unlocked) {
    if (!hasLoop) return { ok: true, start: 0, end: dur, limited: false, seconds: dur };
    const start = clamp(loop.start, 0, dur);
    const end = clamp(loop.end, start, dur);
    return { ok: true, start, end, limited: false, seconds: end - start };
  }
  if (dur <= PREVIEW_SECONDS) return { ok: true, start: 0, end: dur, limited: false, seconds: dur };
  let start = hasLoop ? clamp(loop.start, 0, dur) : clamp(Number(position) || 0, 0, dur);
  if (!hasLoop && start > dur - PREVIEW_SECONDS) start = Math.max(0, dur - PREVIEW_SECONDS);
  const end = Math.min(dur, start + PREVIEW_SECONDS);
  return { ok: true, start, end, limited: true, seconds: end - start };
}

// ---------------------------------------------------------------------------
// 오프라인 데모용 이용 코드 (CCC-XXXX-XXXX). 실제 결제 검증이 아니라 화면 흐름 시연용이다.
// ---------------------------------------------------------------------------
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_PREFIX = 'CCC';
const CODE_SALT = 'ccc-demo-v1:';

export function normalizeLicense(input) {
  return String(input == null ? '' : input).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function fnv1a(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function hashChars(text, count) {
  let out = '';
  for (let i = 0; out.length < count; i++) {
    const h = fnv1a(`${CODE_SALT}${text}:${i}`);
    out += CODE_ALPHABET[h % CODE_ALPHABET.length];
    out += CODE_ALPHABET[(h >>> 9) % CODE_ALPHABET.length];
  }
  return out.slice(0, count);
}

function licenseChecksum(seed) {
  return hashChars(`check:${seed}`, 4);
}

// 시드 문구로 데모 코드를 발급한다. (README·화면 안내에 체험 코드를 넣을 때 사용)
export function issueLicense(seedText) {
  const seed = hashChars(String(seedText == null ? '' : seedText), 4);
  return `${CODE_PREFIX}-${seed}-${licenseChecksum(seed)}`;
}

export function isValidLicense(input) {
  const norm = normalizeLicense(input);
  if (norm.length !== 11 || !norm.startsWith(CODE_PREFIX)) return false;
  const body = norm.slice(CODE_PREFIX.length);
  const seed = body.slice(0, 4);
  const check = body.slice(4);
  for (const ch of body) if (!CODE_ALPHABET.includes(ch)) return false;
  return licenseChecksum(seed) === check;
}
