import test from "node:test";
import assert from "node:assert/strict";
import {
  CapsuleCryptoError,
  decryptBytes,
  deriveKey,
  encryptBytes,
  randomBytes,
  sealBytes,
  openCapsule,
} from "./crypto.js";
import { composeCapsule, parseCapsule } from "./logic.js";

const PASSPHRASE = "correct horse battery staple";

async function sealSample() {
  const bytes = new TextEncoder().encode("계약서 본문입니다. 서명: 김프리랜서");
  const sealed = await sealBytes({
    bytes,
    passphrase: PASSPHRASE,
    filename: "계약서 최종.pdf",
    mime: "application/pdf",
    now: "2026-12-10T12:00:00.000Z",
  });
  return { bytes, sealed };
}

test("seal and open a capsule end to end", async () => {
  const { bytes, sealed } = await sealSample();
  assert.equal(sealed.header.size, bytes.length);
  assert.equal(sealed.header.filename, "계약서 최종.pdf");
  assert.equal(sealed.header.iterations, 210_000);
  const text = composeCapsule(sealed.headerRaw, sealed.cipherBytes);
  const parsed = parseCapsule(text);
  assert.equal(parsed.ok, true);
  const opened = await openCapsule({
    header: parsed.header,
    headerRaw: parsed.headerRaw,
    cipherBytes: parsed.cipherBytes,
    passphrase: PASSPHRASE,
  });
  assert.deepEqual(opened.bytes, bytes);
  assert.equal(opened.filename, "계약서 최종.pdf");
  assert.equal(opened.mime, "application/pdf");
});

test("wrong passphrase fails with a clear typed error", async () => {
  const { sealed } = await sealSample();
  await assert.rejects(
    openCapsule({
      header: sealed.header,
      headerRaw: sealed.headerRaw,
      cipherBytes: sealed.cipherBytes,
      passphrase: "wrong password",
    }),
    (error) => {
      assert.ok(error instanceof CapsuleCryptoError);
      assert.equal(error.code, "WRONG_PASSPHRASE");
      assert.match(error.message, /암호가 올바르지 않거나/);
      return true;
    },
  );
});

test("tampered header metadata fails authentication", async () => {
  const { sealed } = await sealSample();
  const tamperedHeader = { ...sealed.header, filename: "다른이름.pdf" };
  const tamperedRaw = JSON.stringify(tamperedHeader);
  await assert.rejects(
    openCapsule({
      header: tamperedHeader,
      headerRaw: tamperedRaw,
      cipherBytes: sealed.cipherBytes,
      passphrase: PASSPHRASE,
    }),
    (error) => error instanceof CapsuleCryptoError && error.code === "WRONG_PASSPHRASE",
  );
});

test("tampered ciphertext fails authentication", async () => {
  const { sealed } = await sealSample();
  const broken = new Uint8Array(sealed.cipherBytes);
  broken[0] ^= 0xff;
  await assert.rejects(
    openCapsule({
      header: sealed.header,
      headerRaw: sealed.headerRaw,
      cipherBytes: broken,
      passphrase: PASSPHRASE,
    }),
    (error) => error instanceof CapsuleCryptoError && error.code === "WRONG_PASSPHRASE",
  );
});

test("low-level AES-GCM helpers round-trip with AAD", async () => {
  const key = await deriveKey("unit-test-pass", randomBytes(16), 10_000);
  const iv = randomBytes(12);
  const aad = new TextEncoder().encode("metadata");
  const plain = new Uint8Array([1, 2, 3, 4, 5, 250, 251, 252]);
  const cipher = await encryptBytes(key, iv, plain, aad);
  assert.notDeepEqual(cipher, plain);
  const back = await decryptBytes(key, iv, cipher, aad);
  assert.deepEqual(back, plain);
  await assert.rejects(decryptBytes(key, iv, cipher, new TextEncoder().encode("other")));
});

test("randomBytes returns the requested non-zero length", () => {
  const bytes = randomBytes(32);
  assert.equal(bytes.length, 32);
  assert.ok(bytes.some((byte) => byte !== 0));
});
