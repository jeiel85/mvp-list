// 예시 diff: 여러 위험 신호(대형, 생성 파일, 바이너리, 테스트 없음, 삭제)를 한 번에 보여 준다.

function hunk(oldStart, newStart, lines) {
  const oldLines = lines.filter((l) => !l.startsWith("+")).length;
  const newLines = lines.filter((l) => !l.startsWith("-")).length;
  return [`@@ -${oldStart},${oldLines} +${newStart},${newLines} @@`, ...lines].join("\n");
}

function buildSample() {
  const scopeRows = Array.from(
    { length: 250 },
    (_, i) => `+  ["scope:${String(i + 1).padStart(3, "0")}", ${(i % 7) + 1}, ${i % 2 === 0}],`
  );
  const sessionHunk = hunk(1, 1, [
    '+import { randomBytes } from "node:crypto";',
    '+import { db } from "../db.js";',
    "+import { audit } from \"../audit.js\";",
    "",
    "-const SESSION_TTL_MS = 60 * 60 * 1000;",
    "+const SESSION_TTL_MS = 15 * 60 * 1000;",
    "+const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;",
    "",
    "-export function createSession(userId) {",
    "-  const token = randomBytes(24).toString(\"hex\");",
    "-  db.sessions.set(token, { userId, expiresAt: Date.now() + SESSION_TTL_MS });",
    "-  return token;",
    "+export function createSession(userId, meta = {}) {",
    "+  const token = randomBytes(32).toString(\"hex\");",
    "+  const scope = buildScope(userId, meta);",
    "+  const record = { userId, scope, createdAt: Date.now(), expiresAt: Date.now() + SESSION_TTL_MS };",
    "+  db.sessions.set(token, record);",
    "+  audit(\"session.created\", { userId, scopes: scope.length });",
    "+  return { token, expiresAt: record.expiresAt, refreshExpiresAt: Date.now() + REFRESH_TTL_MS };",
    "+}",
    "+",
    "+function buildScope(userId, meta) {",
    "+  const rows = SCOPE_TABLE.filter(([name]) => !meta.disabled?.includes(name));",
    "+  if (!rows.length) throw new Error(\"no scope for \" + userId);",
    "+  return rows;",
    "+}",
    "+",
    "+export const SCOPE_TABLE = [",
    ...scopeRows,
    "+];",
    " }",
  ]);

  const clientHunkA = hunk(12, 12, [
    " export async function chargeCustomer(order, options = {}) {",
    "-  const res = await fetch(\"/pay/charge\", { method: \"POST\", body: JSON.stringify(order) });",
    "-  return res.json();",
    "+  const idempotencyKey = options.idempotencyKey || crypto.randomUUID();",
    "+  const res = await fetch(\"/v2/payments/charge\", {",
    "+    method: \"POST\",",
    "+    headers: { \"content-type\": \"application/json\", \"idempotency-key\": idempotencyKey },",
    "+    body: JSON.stringify({ order, currency: options.currency || \"KRW\" }),",
    "+  });",
    "+  if (!res.ok) throw new PaymentError(res.status, await res.text());",
    "+  return res.json();",
    " }",
  ]);
  const clientHunkB = hunk(40, 46, [
    "-export function refund(paymentId, amount) {",
    "-  return fetch(`/pay/refund/${paymentId}?amount=${amount}`);",
    "-}",
    "+export async function refund(paymentId, amount, reason) {",
    "+  if (!paymentId) throw new TypeError(\"paymentId is required\");",
    "+  if (!Number.isInteger(amount) || amount <= 0) throw new RangeError(\"amount must be a positive integer\");",
    "+  const res = await fetch(`/v2/payments/${encodeURIComponent(paymentId)}/refund`, {",
    "+    method: \"POST\",",
    "+    headers: { \"content-type\": \"application/json\" },",
    "+    body: JSON.stringify({ amount, reason: reason || \"requested_by_agent\" }),",
    "+  });",
    "+  if (!res.ok) throw new PaymentError(res.status, await res.text());",
    "+  return res.json();",
    "+}",
  ]);

  const lockRows = Array.from(
    { length: 180 },
    (_, i) => `+    "pkg-${String(i + 1).padStart(3, "0")}": { "version": "1.${i}.0", "integrity": "sha512-${"x".repeat(16)}" },`
  );
  const lockHunk = hunk(1, 1, [' {', '   "lockfileVersion": 3,', '   "packages": {', ...lockRows, '   }', ' }']);

  const legacyHunk = hunk(1, 1, Array.from({ length: 44 }, (_, i) => `-export const legacyTokenPart${i + 1} = "${"t".repeat(12)}";`));

  const docHunk = hunk(1, 1, [
    " # 인증 흐름",
    "",
    "-세션 토큰은 24시간 동안 유효합니다.",
    "+세션 토큰은 15분 동안 유효하며, 리프레시 토큰으로 7일까지 갱신할 수 있습니다.",
    "+결제 API는 v2 엔드포인트와 멱등성 키를 사용합니다.",
  ]);

  return [
    "diff --git a/src/auth/session.js b/src/auth/session.js",
    "index 3f2a1b0..9c4d2ef 100644",
    "--- a/src/auth/session.js",
    "+++ b/src/auth/session.js",
    sessionHunk,
    "",
    "diff --git a/src/api/payment-client.js b/src/api/payment-client.js",
    "index 11aa3c2..77bb9d1 100644",
    "--- a/src/api/payment-client.js",
    "+++ b/src/api/payment-client.js",
    clientHunkA,
    clientHunkB,
    "",
    "diff --git a/src/legacy/token.js b/src/legacy/token.js",
    "deleted file mode 100644",
    "index 4c1d9aa..0000000",
    "--- a/src/legacy/token.js",
    "+++ /dev/null",
    legacyHunk,
    "",
    "diff --git a/package-lock.json b/package-lock.json",
    "index 9a8b7c6..1b2c3d4 100644",
    "--- a/package-lock.json",
    "+++ b/package-lock.json",
    lockHunk,
    "",
    "diff --git a/dist/app.min.js b/dist/app.min.js",
    "index 5e6f7a8..8b9c0d1 100644",
    "--- a/dist/app.min.js",
    "+++ b/dist/app.min.js",
    "@@ -1,2 +1,2 @@",
    "-!function(e){\"use strict\";var t=e.session.get();window.__APP__={session:t};}(window);",
    "+!function(e){\"use strict\";var t=e.session.get(),n=e.session.refresh(t);window.__APP__={session:t,refresh:n};}(window);",
    "",
    "diff --git a/assets/logo.png b/assets/logo.png",
    "index 2b3c4d5..6e7f8a9 100644",
    "Binary files a/assets/logo.png and b/assets/logo.png differ",
    "",
    "diff --git a/docs/auth.md b/docs/auth.md",
    "index 7d8e9f0..1a2b3c4 100644",
    "--- a/docs/auth.md",
    "+++ b/docs/auth.md",
    docHunk,
    "",
  ].join("\n");
}

export const SAMPLE_DIFF = buildSample();
export const SAMPLE_TITLE = "결제·인증 세션 변경 (예시)";
