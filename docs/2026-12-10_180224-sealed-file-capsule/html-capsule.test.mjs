import test from "node:test";
import assert from "node:assert/strict";
import { buildHtmlCapsule, extractHtmlCapsulePayload } from "./html-capsule.js";
import { bytesToBase64, createCapsuleHeader } from "./logic.js";

const salt = bytesToBase64(new Uint8Array(16).fill(3));
const iv = bytesToBase64(new Uint8Array(12).fill(9));

function makeHeader(filename = "계약서.pdf") {
  return createCapsuleHeader({
    filename,
    mime: "application/pdf",
    size: 12,
    salt,
    iv,
    createdAt: "2026-12-10T12:00:00.000Z",
  });
}

const cipher = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);

test("buildHtmlCapsule embeds a parseable self-contained payload", () => {
  const header = makeHeader();
  const headerRaw = JSON.stringify(header);
  const html = buildHtmlCapsule({ headerRaw, cipherBytes: cipher });
  const payload = extractHtmlCapsulePayload(html);
  assert.ok(payload);
  assert.equal(payload.headerRaw, headerRaw);
  assert.equal(payload.ciphertext, bytesToBase64(cipher));
  assert.ok(html.startsWith("<!doctype html>"));
  assert.match(html, /lang="ko"/);
  assert.match(html, /window\.crypto\.subtle/);
});

test("generated capsule has no external resources", () => {
  const html = buildHtmlCapsule({ headerRaw: JSON.stringify(makeHeader()), cipherBytes: cipher });
  assert.equal(/https?:\/\//.test(html), false);
  assert.equal(/<script\s+src=/i.test(html), false);
  assert.equal(/<link[\s>]/i.test(html), false);
  assert.equal(/@import/i.test(html), false);
});

test("buildHtmlCapsule escapes script-breaking filenames", () => {
  const filename = '</script><script>alert(1)</script>&';
  const headerRaw = JSON.stringify(makeHeader(filename));
  const html = buildHtmlCapsule({ headerRaw, cipherBytes: cipher });
  assert.equal(html.includes("</script><script>alert(1)</script>"), false);
  const payload = extractHtmlCapsulePayload(html);
  assert.ok(payload);
  assert.equal(JSON.parse(payload.headerRaw).filename, filename);
});

test("buildHtmlCapsule rejects invalid input", () => {
  const goodHeader = JSON.stringify(makeHeader());
  assert.throws(() => buildHtmlCapsule({ headerRaw: "not json", cipherBytes: cipher }), /헤더/);
  assert.throws(() => buildHtmlCapsule({ headerRaw: goodHeader, cipherBytes: new Uint8Array(4) }), /암호문/);
  assert.throws(
    () => buildHtmlCapsule({ headerRaw: JSON.stringify({ format: "wrong" }), cipherBytes: cipher }),
    /형식/,
  );
});
