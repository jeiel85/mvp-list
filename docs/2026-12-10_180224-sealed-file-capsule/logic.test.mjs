import test from "node:test";
import assert from "node:assert/strict";
import {
  CAPSULE_MAGIC,
  HISTORY_LIMIT,
  addHistoryEntry,
  base64ToBytes,
  bytesToBase64,
  composeCapsule,
  createCapsuleHeader,
  decryptedFilename,
  escapeHtml,
  formatBytes,
  formatKoreanDate,
  htmlCapsuleFilename,
  makeHistoryEntry,
  normalizeHistory,
  parseCapsule,
  passphraseStrength,
  removeHistoryEntry,
  sanitizeFilename,
  sealedFilename,
  validateCapsuleHeader,
  validateFileForSeal,
  validatePassphrase,
} from "./logic.js";

const salt = bytesToBase64(new Uint8Array(16));
const iv = bytesToBase64(new Uint8Array(12).fill(7));

function makeHeader(overrides = {}) {
  return createCapsuleHeader({
    filename: "계약서 최종.pdf",
    mime: "application/pdf",
    size: 2048,
    salt,
    iv,
    createdAt: "2026-12-10T12:00:00.000Z",
    ...overrides,
  });
}

test("base64 helpers round-trip binary data", () => {
  const bytes = new Uint8Array([0, 1, 2, 127, 128, 254, 255]);
  const encoded = bytesToBase64(bytes);
  assert.deepEqual(base64ToBytes(encoded), bytes);
  assert.deepEqual(base64ToBytes(encoded.replace(/=+$/, "")), bytes);
  assert.deepEqual(base64ToBytes(""), new Uint8Array(0));
});

test("base64 rejects malformed input", () => {
  assert.throws(() => base64ToBytes("not base64!"), /형식/);
  assert.throws(() => base64ToBytes("A"), /길이/);
  assert.throws(() => base64ToBytes(123), TypeError);
});

test("validatePassphrase enforces length, whitespace and confirmation", () => {
  assert.equal(validatePassphrase("").ok, false);
  assert.equal(validatePassphrase("        ").ok, false);
  assert.equal(validatePassphrase("short").ok, false);
  assert.equal(validatePassphrase("longenough", "longenough").ok, true);
  assert.equal(validatePassphrase("longenough", "different").ok, false);
  assert.equal(validatePassphrase("longenough", "").ok, false);
  assert.equal(validatePassphrase("x".repeat(1025)).ok, false);
});

test("passphraseStrength grows with length and variety", () => {
  assert.equal(passphraseStrength("").label, "입력 전");
  assert.ok(passphraseStrength("short").score <= 1);
  const strong = passphraseStrength("Abcdefgh123!@#xyz");
  assert.equal(strong.score, 4);
  assert.equal(strong.label, "아주 좋음");
});

test("formatBytes formats Korean-friendly units", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(1023), "1023 B");
  assert.equal(formatBytes(1024), "1.0 KB");
  assert.equal(formatBytes(1536), "1.5 KB");
  assert.equal(formatBytes(1024 * 1024), "1.0 MB");
  assert.equal(formatBytes(-1), "—");
  assert.equal(formatBytes(NaN), "—");
});

test("sanitizeFilename strips paths and unsafe characters", () => {
  assert.equal(sanitizeFilename("../../etc/passwd"), "passwd");
  assert.equal(sanitizeFilename("a<b>c:d?.pdf"), "a_b_c_d_.pdf");
  assert.equal(sanitizeFilename("   "), "sealed-file");
  assert.equal(sanitizeFilename("."), "sealed-file");
  assert.equal(sanitizeFilename("보고서.pdf"), "보고서.pdf");
});

test("download filenames keep a useful extension", () => {
  assert.equal(sealedFilename("보고서.pdf"), "보고서.pdf.seal");
  assert.equal(htmlCapsuleFilename("보고서.pdf"), "보고서.pdf.capsule.html");
  assert.equal(decryptedFilename(makeHeader()), "계약서 최종.pdf");
  assert.equal(decryptedFilename({ filename: "" }), "decrypted-file");
});

test("validateFileForSeal checks presence and size", () => {
  assert.equal(validateFileForSeal(null).ok, false);
  assert.equal(validateFileForSeal({ name: "a.txt", size: 10 }).ok, true);
  assert.equal(validateFileForSeal({ name: "big.bin", size: 60 * 1024 * 1024 }).ok, false);
  assert.equal(validateFileForSeal({ name: "empty.txt", size: 0 }).ok, true);
});

test("capsule headers validate and reject unsafe fields", () => {
  const header = makeHeader();
  assert.equal(validateCapsuleHeader(header).ok, true);
  assert.equal(validateCapsuleHeader(null).ok, false);
  assert.equal(validateCapsuleHeader({ ...header, format: "other" }).ok, false);
  assert.equal(validateCapsuleHeader({ ...header, version: 9 }).ok, false);
  assert.equal(validateCapsuleHeader({ ...header, iterations: 1 }).ok, false);
  assert.equal(validateCapsuleHeader({ ...header, salt: "AAAA" }).ok, false);
  assert.equal(validateCapsuleHeader({ ...header, iv: "AAAA" }).ok, false);
  assert.equal(validateCapsuleHeader({ ...header, filename: "" }).ok, false);
  assert.equal(validateCapsuleHeader({ ...header, size: -1 }).ok, false);
});

test("composeCapsule and parseCapsule round-trip", () => {
  const header = makeHeader();
  const cipher = new Uint8Array([9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 1, 2, 3, 4, 5, 6]);
  const text = composeCapsule(header, cipher);
  assert.ok(text.startsWith(CAPSULE_MAGIC + "\n"));
  const parsed = parseCapsule(text);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.header.filename, "계약서 최종.pdf");
  assert.equal(parsed.headerRaw, JSON.stringify(header));
  assert.deepEqual(parsed.cipherBytes, cipher);
});

test("parseCapsule rejects damaged or foreign files", () => {
  const good = composeCapsule(makeHeader(), new Uint8Array(16));
  assert.equal(parseCapsule("").ok, false);
  assert.equal(parseCapsule("hello").ok, false);
  assert.equal(parseCapsule("WRONG-MAGIC\n{}\nAAAA").ok, false);
  assert.equal(parseCapsule(CAPSULE_MAGIC + "\nnot json\nAAAA").ok, false);
  assert.equal(parseCapsule(CAPSULE_MAGIC + "\n{}\nAAAA").ok, false);
  assert.equal(parseCapsule(CAPSULE_MAGIC + "\n" + JSON.stringify(makeHeader())).ok, false);
  assert.equal(parseCapsule(good.replace(/\n[^\n]*$/, "\n!!!!")).ok, false);
});

test("history entries never retain passphrases", () => {
  const entry = makeHistoryEntry({
    id: "abc",
    filename: "비밀 계약서.pdf",
    size: 1234.9,
    capsuleSize: 2000,
    createdAt: "2026-12-10T12:00:00.000Z",
    passphrase: "do-not-store",
  });
  assert.deepEqual(entry, {
    id: "abc",
    filename: "비밀 계약서.pdf",
    size: 1234,
    capsuleSize: 2000,
    createdAt: "2026-12-10T12:00:00.000Z",
  });
  assert.equal("passphrase" in entry, false);
  assert.equal(makeHistoryEntry({ id: "", filename: "a", size: 1, createdAt: "2026-12-10T12:00:00.000Z" }), null);
});

test("addHistoryEntry keeps newest first and trims to the limit", () => {
  let list = [];
  for (let i = 0; i < HISTORY_LIMIT + 5; i += 1) {
    list = addHistoryEntry(list, {
      id: `id-${i}`,
      filename: `file-${i}.txt`,
      size: i,
      createdAt: "2026-12-10T12:00:00.000Z",
    });
  }
  assert.equal(list.length, HISTORY_LIMIT);
  assert.equal(list[0].filename, `file-${HISTORY_LIMIT + 4}.txt`);
  const replaced = addHistoryEntry(list, {
    id: "id-3",
    filename: "replaced.txt",
    size: 3,
    createdAt: "2026-12-10T12:00:00.000Z",
  });
  assert.equal(replaced.filter((item) => item.id === "id-3").length, 1);
  assert.equal(replaced[0].filename, "replaced.txt");
});

test("normalizeHistory filters malformed entries and duplicates", () => {
  const list = normalizeHistory([
    { id: "a", filename: "a.txt", size: 1, createdAt: "2026-12-10T12:00:00.000Z" },
    { id: "a", filename: "dup.txt", size: 2, createdAt: "2026-12-10T12:00:00.000Z" },
    { id: "b", filename: "", size: 3, createdAt: "2026-12-10T12:00:00.000Z" },
    null,
    "nope",
  ]);
  assert.equal(list.length, 1);
  assert.equal(list[0].filename, "a.txt");
  assert.equal(removeHistoryEntry(list, "a").length, 0);
});

test("formatKoreanDate handles real and invalid dates", () => {
  assert.match(formatKoreanDate("2026-12-10T12:00:00.000Z"), /^2026\.12\.10 \d{2}:\d{2}$/);
  assert.equal(formatKoreanDate("nope"), "날짜 없음");
});

test("escapeHtml neutralizes user text", () => {
  assert.equal(
    escapeHtml('<img src=x onerror="alert(1)">'),
    "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;",
  );
});
