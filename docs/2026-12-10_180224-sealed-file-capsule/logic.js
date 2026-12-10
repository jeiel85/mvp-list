export const CAPSULE_MAGIC = "SEALED-FILE-CAPSULE/1";
export const CAPSULE_FORMAT = "sealed-file-capsule";
export const CAPSULE_VERSION = 1;
export const KDF_ITERATIONS = 210_000;
export const SALT_BYTES = 16;
export const IV_BYTES = 12;
export const MIN_PASSPHRASE_LENGTH = 8;
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const HISTORY_LIMIT = 20;

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;
const UNSAFE_NAME_CHARS = /[<>:"|?*\\/\u0000-\u001f\u007f]/g;

export function bytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(value) {
  if (typeof value !== "string") throw new TypeError("base64 문자열이 필요합니다.");
  const clean = value.replace(/\s+/g, "");
  if (clean.length === 0) return new Uint8Array(0);
  const withoutPadding = clean.replace(/=+$/, "");
  if (!/^[A-Za-z0-9+/]*$/.test(withoutPadding)) {
    throw new Error("base64 형식이 올바르지 않습니다.");
  }
  if (withoutPadding.length % 4 === 1) {
    throw new Error("base64 길이가 올바르지 않습니다.");
  }
  const padded = withoutPadding + "=".repeat((4 - (withoutPadding.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

export function validatePassphrase(passphrase, confirmation = null) {
  if (typeof passphrase !== "string" || passphrase.length === 0) {
    return { ok: false, message: "암호를 입력해 주세요." };
  }
  if (passphrase.trim().length === 0) {
    return { ok: false, message: "공백만으로는 암호를 만들 수 없습니다." };
  }
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
    return {
      ok: false,
      message: `암호는 ${MIN_PASSPHRASE_LENGTH}자 이상이어야 합니다. 지금은 ${passphrase.length}자입니다.`,
    };
  }
  if (passphrase.length > 1024) {
    return { ok: false, message: "암호는 1024자 이하로 입력해 주세요." };
  }
  if (confirmation !== null && passphrase !== confirmation) {
    return { ok: false, message: "암호 확인이 일치하지 않습니다. 두 칸에 같은 암호를 입력해 주세요." };
  }
  return { ok: true, message: "사용할 수 있는 암호입니다." };
}

export function passphraseStrength(passphrase) {
  const value = typeof passphrase === "string" ? passphrase : "";
  if (!value) return { score: 0, label: "입력 전", percent: 0 };
  let score = 0;
  if (value.length >= 8) score += 1;
  if (value.length >= 12) score += 1;
  if (value.length >= 16) score += 1;
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(value)).length;
  if (classes >= 3) score += 1;
  if (value.length < MIN_PASSPHRASE_LENGTH) score = Math.min(score, 1);
  score = Math.max(0, Math.min(4, score));
  const labels = ["매우 약함", "약함", "보통", "좋음", "아주 좋음"];
  return { score, label: labels[score], percent: (score / 4) * 100 };
}

export function formatBytes(value) {
  if (!Number.isFinite(value) || value < 0) return "—";
  if (value < 1024) return `${Math.round(value)} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let number = value;
  let unit = -1;
  do {
    number /= 1024;
    unit += 1;
  } while (number >= 1024 && unit < units.length - 1);
  return `${number >= 10 ? number.toFixed(0) : number.toFixed(1)} ${units[unit]}`;
}

export function cleanFilename(value) {
  if (typeof value !== "string") return "";
  return value.replace(CONTROL_CHARS, "").trim().slice(0, 512);
}

export function sanitizeFilename(value, fallback = "sealed-file") {
  const cleaned = cleanFilename(value);
  if (!cleaned) return fallback;
  const base = cleaned.replace(/\\/g, "/").split("/").filter(Boolean).pop() || "";
  const safe = base.replace(UNSAFE_NAME_CHARS, "_").replace(/^\.+/, "").trim();
  return (safe || fallback).slice(0, 180);
}

export function sealedFilename(name) {
  return `${sanitizeFilename(name)}.seal`;
}

export function htmlCapsuleFilename(name) {
  return `${sanitizeFilename(name)}.capsule.html`;
}

export function decryptedFilename(header) {
  const name = header && typeof header.filename === "string" ? header.filename : "";
  return sanitizeFilename(name, "decrypted-file");
}

export function validateFileForSeal(file) {
  if (!file || typeof file.name !== "string") {
    return { ok: false, message: "먼저 봉인할 파일을 선택해 주세요." };
  }
  if (!Number.isFinite(file.size) || file.size < 0) {
    return { ok: false, message: "파일 크기를 읽을 수 없습니다. 다른 파일을 선택해 주세요." };
  }
  if (file.size > MAX_FILE_BYTES) {
    return {
      ok: false,
      message: `한 번에 봉인할 수 있는 크기는 ${formatBytes(MAX_FILE_BYTES)}까지입니다. 파일을 나누어 주세요.`,
    };
  }
  return { ok: true, message: "" };
}

export function createCapsuleHeader({
  filename,
  mime = "application/octet-stream",
  size = 0,
  salt,
  iv,
  iterations = KDF_ITERATIONS,
  createdAt = new Date().toISOString(),
}) {
  return {
    format: CAPSULE_FORMAT,
    version: CAPSULE_VERSION,
    kdf: "PBKDF2",
    hash: "SHA-256",
    iterations,
    cipher: "AES-GCM",
    keyLength: 256,
    filename: cleanFilename(filename) || "sealed-file",
    mime: typeof mime === "string" ? mime.slice(0, 255) : "application/octet-stream",
    size: Number.isFinite(size) && size >= 0 ? Math.floor(size) : 0,
    createdAt: new Date(createdAt).toISOString(),
    salt,
    iv,
  };
}

function safeBase64Length(value) {
  try {
    return base64ToBytes(value).length;
  } catch {
    return -1;
  }
}

export function validateCapsuleHeader(header) {
  if (!header || typeof header !== "object" || Array.isArray(header)) {
    return { ok: false, error: "캡슐 헤더가 올바르지 않습니다." };
  }
  if (header.format !== CAPSULE_FORMAT) {
    return { ok: false, error: "봉인 파일 캡슐 형식이 아닙니다." };
  }
  if (header.version !== CAPSULE_VERSION) {
    return { ok: false, error: "지원하지 않는 캡슐 버전입니다." };
  }
  if (header.kdf !== "PBKDF2" || header.hash !== "SHA-256" || header.cipher !== "AES-GCM" || header.keyLength !== 256) {
    return { ok: false, error: "지원하지 않는 암호화 방식입니다." };
  }
  const iterations = header.iterations;
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 2_000_000) {
    return { ok: false, error: "캡슐의 암호 반복 횟수가 안전 범위를 벗어났습니다." };
  }
  if (typeof header.filename !== "string" || cleanFilename(header.filename).length === 0) {
    return { ok: false, error: "캡슐에 파일 이름이 없습니다." };
  }
  if (header.filename.length > 512) {
    return { ok: false, error: "캡슐의 파일 이름이 너무 깁니다." };
  }
  if (typeof header.mime !== "string" || header.mime.length > 255) {
    return { ok: false, error: "캡슐의 파일 형식 정보가 올바르지 않습니다." };
  }
  if (!Number.isInteger(header.size) || header.size < 0 || !Number.isSafeInteger(header.size)) {
    return { ok: false, error: "캡슐의 파일 크기 정보가 올바르지 않습니다." };
  }
  if (typeof header.createdAt !== "string" || Number.isNaN(Date.parse(header.createdAt))) {
    return { ok: false, error: "캡슐 생성 시간이 올바르지 않습니다." };
  }
  if (safeBase64Length(header.salt) !== SALT_BYTES) {
    return { ok: false, error: "캡슐의 salt 값이 손상되었습니다." };
  }
  if (safeBase64Length(header.iv) !== IV_BYTES) {
    return { ok: false, error: "캡슐의 IV 값이 손상되었습니다." };
  }
  return { ok: true, error: "" };
}

export function composeCapsule(header, cipherBytes) {
  let headerRaw;
  let parsed;
  if (typeof header === "string") {
    headerRaw = header;
    try {
      parsed = JSON.parse(headerRaw);
    } catch {
      throw new Error("캡슐 헤더를 읽을 수 없습니다.");
    }
  } else {
    parsed = header;
    try {
      headerRaw = JSON.stringify(header);
    } catch {
      throw new Error("캡슐 헤더를 만들 수 없습니다.");
    }
  }
  const check = validateCapsuleHeader(parsed);
  if (!check.ok) throw new Error(check.error);
  if (!(cipherBytes instanceof Uint8Array) || cipherBytes.length === 0) {
    throw new Error("캡슐에 암호문이 없습니다.");
  }
  return `${CAPSULE_MAGIC}\n${headerRaw}\n${bytesToBase64(cipherBytes)}`;
}

export function parseCapsule(text) {
  if (typeof text !== "string" || text.trim().length === 0) {
    return { ok: false, error: "캡슐 파일이 비어 있습니다." };
  }
  const normalized = text.replace(/\r\n/g, "\n");
  const firstBreak = normalized.indexOf("\n");
  if (firstBreak === -1) {
    return { ok: false, error: "봉인 파일 캡슐 형식이 아닙니다." };
  }
  if (normalized.slice(0, firstBreak) !== CAPSULE_MAGIC) {
    return { ok: false, error: "봉인 파일 캡슐이 아닙니다. .seal 파일을 선택해 주세요." };
  }
  const secondBreak = normalized.indexOf("\n", firstBreak + 1);
  if (secondBreak === -1) {
    return { ok: false, error: "캡슐 헤더가 잘렸습니다. 파일을 다시 받아 주세요." };
  }
  const headerRaw = normalized.slice(firstBreak + 1, secondBreak);
  const cipherText = normalized.slice(secondBreak + 1).replace(/\s+/g, "");
  if (!cipherText) {
    return { ok: false, error: "캡슐에 암호문이 없습니다." };
  }
  let header;
  try {
    header = JSON.parse(headerRaw);
  } catch {
    return { ok: false, error: "캡슐 헤더를 읽을 수 없습니다. 파일이 손상되었을 수 있습니다." };
  }
  const check = validateCapsuleHeader(header);
  if (!check.ok) return { ok: false, error: check.error };
  let cipherBytes;
  try {
    cipherBytes = base64ToBytes(cipherText);
  } catch {
    return { ok: false, error: "캡슐의 암호문이 손상되었습니다." };
  }
  if (cipherBytes.length < 16) {
    return { ok: false, error: "캡슐의 암호문이 너무 짧습니다." };
  }
  return { ok: true, header, headerRaw, cipherBytes };
}

export function makeHistoryEntry(input) {
  if (!input || typeof input !== "object") return null;
  const id = typeof input.id === "string" ? input.id.slice(0, 80) : "";
  const filename = cleanFilename(input.filename);
  const size = Number(input.size);
  const createdAt = typeof input.createdAt === "string" ? input.createdAt : "";
  if (!id || !filename || !Number.isFinite(size) || size < 0 || Number.isNaN(Date.parse(createdAt))) {
    return null;
  }
  const capsuleSize = Number(input.capsuleSize);
  return {
    id,
    filename,
    size: Math.floor(size),
    capsuleSize: Number.isFinite(capsuleSize) && capsuleSize >= 0 ? Math.floor(capsuleSize) : null,
    createdAt,
  };
}

export function normalizeHistory(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const out = [];
  for (const item of value) {
    const entry = makeHistoryEntry(item);
    if (!entry || seen.has(entry.id)) continue;
    seen.add(entry.id);
    out.push(entry);
    if (out.length >= HISTORY_LIMIT) break;
  }
  return out;
}

export function addHistoryEntry(list, entry, limit = HISTORY_LIMIT) {
  const current = normalizeHistory(list);
  const clean = makeHistoryEntry(entry);
  if (!clean) return current;
  return [clean, ...current.filter((item) => item.id !== clean.id)].slice(0, limit);
}

export function removeHistoryEntry(list, id) {
  return normalizeHistory(list).filter((item) => item.id !== id);
}

export function formatKoreanDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "날짜 없음";
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function escapeHtml(value) {
  const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(value).replace(/[&<>"']/g, (ch) => map[ch]);
}
