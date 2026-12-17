export const MAX_PAYLOAD_BYTES = 200;
export const MAX_HISTORY_ITEMS = 20;
export const SYMBOL_SECONDS = 0.05;
export const PREAMBLE_SYMBOLS = 6;
export const END_SYMBOLS = 2;
export const SYNC_INDEX = 16;
export const SYNC_FREQ = 900;
export const DATA_BASE_FREQ = 1400;
export const TONE_SPACING = 180;
export const TONE_COUNT = 16;

export const ANALYSIS_TONES = Object.freeze(
  Array.from({ length: TONE_COUNT }, (_, i) => DATA_BASE_FREQ + TONE_SPACING * i).concat(SYNC_FREQ)
);

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

export function encodeUtf8(text) {
  return encoder.encode(String(text));
}

export function decodeUtf8(bytes) {
  return decoder.decode(bytes);
}

export function byteLengthOf(text) {
  return typeof text === 'string' ? encodeUtf8(text).length : 0;
}

export function toneFrequency(symbolIndex) {
  if (symbolIndex === SYNC_INDEX) return SYNC_FREQ;
  return DATA_BASE_FREQ + TONE_SPACING * symbolIndex;
}

export function crc16(bytes) {
  let crc = 0xffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i] << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc & 0xffff;
}

export function symbolCountForBytes(bytes) {
  return PREAMBLE_SYMBOLS + 2 * (1 + bytes + 2) + END_SYMBOLS;
}

export function durationForBytes(bytes, symbolSeconds = SYMBOL_SECONDS) {
  return symbolCountForBytes(bytes) * symbolSeconds;
}

export function validateText(text) {
  if (typeof text !== 'string' || text.trim().length === 0) {
    return { ok: false, code: 'empty', message: '보낼 내용을 입력해 주세요.' };
  }
  const bytes = byteLengthOf(text);
  if (bytes > MAX_PAYLOAD_BYTES) {
    return {
      ok: false,
      code: 'too-long',
      bytes,
      message: `내용이 너무 길어요. ${bytes}바이트 중 ${MAX_PAYLOAD_BYTES}바이트까지만 보낼 수 있어요.`,
    };
  }
  return { ok: true, code: null, message: '', bytes };
}

export function capacityInfo(text) {
  const bytes = byteLengthOf(text);
  const ratio = Math.min(1, bytes / MAX_PAYLOAD_BYTES);
  return {
    bytes,
    max: MAX_PAYLOAD_BYTES,
    ratio,
    remaining: Math.max(0, MAX_PAYLOAD_BYTES - bytes),
    over: bytes > MAX_PAYLOAD_BYTES,
    durationSec: durationForBytes(Math.min(bytes, MAX_PAYLOAD_BYTES)),
  };
}

export function buildFrame(text) {
  const payload = encodeUtf8(text);
  if (payload.length === 0 || payload.length > MAX_PAYLOAD_BYTES) {
    throw new RangeError('payload must be between 1 and 200 bytes');
  }
  const frame = new Uint8Array(payload.length + 3);
  frame[0] = payload.length;
  frame.set(payload, 1);
  const crc = crc16(frame.subarray(0, payload.length + 1));
  frame[payload.length + 1] = (crc >> 8) & 0xff;
  frame[payload.length + 2] = crc & 0xff;
  const nibbles = [];
  for (let i = 0; i < frame.length; i++) {
    nibbles.push(frame[i] >> 4, frame[i] & 0x0f);
  }
  return { frame, nibbles, byteLength: payload.length };
}

export function bytesFromNibbles(nibbles) {
  const bytes = new Uint8Array(Math.floor(nibbles.length / 2));
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = ((nibbles[2 * i] & 0x0f) << 4) | (nibbles[2 * i + 1] & 0x0f);
  }
  return bytes;
}

export function describeError(code) {
  switch (code) {
    case 'checksum':
      return '체크섬이 맞지 않아요. 소리가 끊기거나 잡음이 섞였을 수 있어요. 다시 시도해 주세요.';
    case 'bad-signal':
      return '잡음 때문에 내용을 알아볼 수 없어요. 기기를 가까이 두고 다시 시도해 주세요.';
    case 'truncated':
      return '수신이 중간에 끊겼어요. 끝까지 듣고 다시 시도해 주세요.';
    case 'no-sync':
      return '시작 동기 신호를 찾지 못했어요. 보내는 기기 가까이에서 다시 시도해 주세요.';
    case 'encoding':
      return '글자 인코딩을 해석하지 못했어요. 다시 시도해 주세요.';
    case 'empty':
      return '보낼 내용을 입력해 주세요.';
    case 'too-long':
      return `내용이 너무 길어요. ${MAX_PAYLOAD_BYTES}바이트까지만 보낼 수 있어요.`;
    default:
      return '알 수 없는 오류가 났어요. 다시 시도해 주세요.';
  }
}

export function micErrorMessage(name) {
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return '마이크 권한이 거부됐어요. 브라우저의 사이트 권한에서 마이크를 허용해 주세요.';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return '마이크를 찾지 못했어요. 기기에 마이크가 연결되어 있는지 확인해 주세요.';
    case 'NotReadableError':
      return '다른 앱이 마이크를 쓰고 있어요. 그 앱을 닫고 다시 시도해 주세요.';
    case 'NotSupportedError':
      return '이 브라우저에서는 마이크 입력을 지원하지 않아요.';
    default:
      return '마이크를 열지 못했어요. 잠시 후 다시 시도해 주세요.';
  }
}

export function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0.0초';
  if (seconds < 60) return `${seconds.toFixed(1)}초`;
  const total = Math.round(seconds);
  const min = Math.floor(total / 60);
  const sec = total % 60;
  return `${min}분 ${sec}초`;
}

export function sanitizeEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  if (entry.direction !== 'sent' && entry.direction !== 'received') return null;
  if (typeof entry.text !== 'string' || entry.text.length === 0) return null;
  if (byteLengthOf(entry.text) > MAX_PAYLOAD_BYTES) return null;
  const at = Number.isFinite(entry.at) ? entry.at : 0;
  const id = typeof entry.id === 'string' && entry.id ? entry.id : `${at}-${entry.direction}`;
  return { id, direction: entry.direction, text: entry.text, at };
}

export function addHistory(list, entry, limit = MAX_HISTORY_ITEMS) {
  const base = Array.isArray(list) ? list.map(sanitizeEntry).filter(Boolean) : [];
  const clean = sanitizeEntry(entry);
  if (!clean) return base;
  const withoutSame = base.filter((item) => item.id !== clean.id);
  return [clean, ...withoutSame].slice(0, limit);
}

export function removeHistory(list, id) {
  if (!Array.isArray(list)) return [];
  return list.map(sanitizeEntry).filter(Boolean).filter((item) => item.id !== id);
}

export function parseHistory(raw) {
  if (typeof raw !== 'string' || raw.length === 0) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(sanitizeEntry).filter(Boolean).slice(0, MAX_HISTORY_ITEMS);
  } catch {
    return [];
  }
}

export function serializeHistory(list) {
  const clean = Array.isArray(list) ? list.map(sanitizeEntry).filter(Boolean) : [];
  return JSON.stringify(clean.slice(0, MAX_HISTORY_ITEMS));
}

export function formatRelativeTime(at, now = Date.now()) {
  const diff = Math.max(0, now - at);
  if (diff < 60000) return '방금 전';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}분 전`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}시간 전`;
  const date = new Date(at);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${date.getMonth() + 1}월 ${date.getDate()}일 ${hh}:${mm}`;
}

export function makeHistoryId(direction, at, salt = 0) {
  return `${direction}-${at}-${salt}`;
}
