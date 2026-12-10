import {
  KDF_ITERATIONS,
  SALT_BYTES,
  IV_BYTES,
  createCapsuleHeader,
  base64ToBytes,
  bytesToBase64,
} from "./logic.js";

export class CapsuleCryptoError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "CapsuleCryptoError";
    this.code = code;
  }
}

function getCrypto() {
  const value = globalThis.crypto;
  if (!value || !value.subtle) {
    throw new CapsuleCryptoError(
      "NO_WEBCRYPTO",
      "이 브라우저에서는 Web Crypto를 사용할 수 없습니다. 최신 브라우저에서 다시 시도해 주세요.",
    );
  }
  return value;
}

function encode(text) {
  return new TextEncoder().encode(text);
}

export function randomBytes(length) {
  const bytes = new Uint8Array(length);
  getCrypto().getRandomValues(bytes);
  return bytes;
}

export async function deriveKey(passphrase, saltBytes, iterations = KDF_ITERATIONS) {
  const subtle = getCrypto().subtle;
  const material = await subtle.importKey("raw", encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return subtle.deriveKey(
    { name: "PBKDF2", salt: saltBytes, iterations, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptBytes(key, iv, plainBytes, additionalData) {
  const subtle = getCrypto().subtle;
  const cipher = await subtle.encrypt(
    { name: "AES-GCM", iv, additionalData, tagLength: 128 },
    key,
    plainBytes,
  );
  return new Uint8Array(cipher);
}

export async function decryptBytes(key, iv, cipherBytes, additionalData) {
  const subtle = getCrypto().subtle;
  const plain = await subtle.decrypt(
    { name: "AES-GCM", iv, additionalData, tagLength: 128 },
    key,
    cipherBytes,
  );
  return new Uint8Array(plain);
}

export async function sealBytes({
  bytes,
  passphrase,
  filename,
  mime = "application/octet-stream",
  now = new Date(),
}) {
  if (!(bytes instanceof Uint8Array)) {
    throw new CapsuleCryptoError("BAD_INPUT", "봉인할 파일 데이터가 올바르지 않습니다.");
  }
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const header = createCapsuleHeader({
    filename,
    mime,
    size: bytes.length,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    iterations: KDF_ITERATIONS,
    createdAt: now,
  });
  const headerRaw = JSON.stringify(header);
  const key = await deriveKey(passphrase, salt, header.iterations);
  const cipherBytes = await encryptBytes(key, iv, bytes, encode(headerRaw));
  return { header, headerRaw, cipherBytes };
}

export async function openCapsule({ header, headerRaw, cipherBytes, passphrase }) {
  let salt;
  let iv;
  try {
    salt = base64ToBytes(header.salt);
    iv = base64ToBytes(header.iv);
  } catch {
    throw new CapsuleCryptoError("BAD_HEADER", "캡슐 헤더의 암호화 정보가 손상되었습니다.");
  }
  try {
    const key = await deriveKey(passphrase, salt, header.iterations);
    const plain = await decryptBytes(key, iv, cipherBytes, encode(headerRaw));
    return { bytes: plain, filename: header.filename, mime: header.mime };
  } catch (error) {
    if (error instanceof CapsuleCryptoError) throw error;
    throw new CapsuleCryptoError(
      "WRONG_PASSPHRASE",
      "암호가 올바르지 않거나 캡슐이 손상되었습니다. 암호를 확인한 뒤 다시 시도해 주세요.",
    );
  }
}
