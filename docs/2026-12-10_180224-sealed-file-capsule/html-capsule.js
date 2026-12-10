import { bytesToBase64, validateCapsuleHeader } from "./logic.js";

function escapeForJsonScript(text) {
  return text.replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

export function buildHtmlCapsule({ headerRaw, cipherBytes }) {
  let header;
  try {
    header = JSON.parse(headerRaw);
  } catch {
    throw new Error("HTML 캡슐을 만들 헤더를 읽을 수 없습니다.");
  }
  const check = validateCapsuleHeader(header);
  if (!check.ok) throw new Error(check.error);
  if (!(cipherBytes instanceof Uint8Array) || cipherBytes.length < 16) {
    throw new Error("HTML 캡슐에 담을 암호문이 올바르지 않습니다.");
  }
  const payload = JSON.stringify({
    headerRaw,
    ciphertext: bytesToBase64(cipherBytes),
  });
  const encodedPayload = escapeForJsonScript(payload);

  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>봉인된 파일 캡슐</title>
<style>
:root{color-scheme:light;--ink:#18212e;--muted:#5c6675;--paper:#f3efe6;--card:#fffdf8;--line:#d8d0c2;--wax:#a93b2c;--wax-dark:#85291d}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:radial-gradient(circle at top,#fffaf0,var(--paper) 55%);color:var(--ink);font-family:ui-sans-serif,system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif}
main{width:min(100%,520px);background:var(--card);border:1px solid var(--line);border-radius:24px;padding:clamp(22px,5vw,38px);box-shadow:0 24px 60px rgba(38,28,16,.14)}
.eyebrow{margin:0 0 10px;font-size:.72rem;letter-spacing:.18em;font-weight:700;color:var(--wax)}
h1{margin:0 0 8px;font-size:clamp(1.6rem,5vw,2.1rem);letter-spacing:-.03em}
.lead{margin:0 0 20px;color:var(--muted);line-height:1.65;font-size:.95rem}
.file{border:1px dashed var(--line);border-radius:16px;padding:14px 16px;margin:0 0 20px;background:#fbf7ef;overflow-wrap:anywhere}
.file strong{display:block;font-size:1rem;margin-bottom:4px}
.file span{color:var(--muted);font-size:.82rem}
label{display:block;font-weight:700;margin-bottom:8px;font-size:.9rem}
input{width:100%;min-height:50px;border:1px solid var(--line);border-radius:12px;padding:12px 14px;font:inherit;font-size:16px;background:#fff}
input:focus-visible,button:focus-visible{outline:3px solid rgba(169,59,44,.35);outline-offset:2px}
button{width:100%;min-height:52px;margin-top:14px;border:0;border-radius:12px;background:var(--wax);color:#fff;font:inherit;font-weight:800;font-size:1rem;cursor:pointer}
button:hover{background:var(--wax-dark)}
button:disabled{opacity:.65;cursor:wait}
.status{min-height:1.4em;margin:14px 0 0;font-size:.9rem;color:var(--muted);line-height:1.5}
.status.error{color:var(--wax-dark);font-weight:700}
.hint{margin:18px 0 0;padding-top:16px;border-top:1px solid var(--line);color:var(--muted);font-size:.8rem;line-height:1.6}
</style>
</head>
<body>
<main>
  <p class="eyebrow">SEALED FILE CAPSULE</p>
  <h1>봉인된 파일</h1>
  <p class="lead">암호를 입력하면 이 브라우저 안에서 파일이 복호화됩니다. 암호와 파일은 어디에도 전송되지 않습니다.</p>
  <div class="file"><strong id="file-name">봉인된 파일</strong><span id="file-meta"></span></div>
  <form id="open-form" novalidate>
    <label for="passphrase">캡슐 암호</label>
    <input id="passphrase" type="password" autocomplete="current-password" required>
    <button id="open-button" type="submit">캡슐 열기</button>
  </form>
  <p class="status" id="status" role="status" aria-live="polite"></p>
  <p class="hint">이 HTML 파일 하나에 암호문이 들어 있습니다. 인터넷 연결 없이 열 수 있으며, 암호를 잊으면 복구할 수 없습니다.</p>
</main>
<script type="application/json" id="capsule-data">${encodedPayload}</script>
<script>
(function () {
  "use strict";
  var payload = JSON.parse(document.getElementById("capsule-data").textContent);
  var header = JSON.parse(payload.headerRaw);
  var form = document.getElementById("open-form");
  var input = document.getElementById("passphrase");
  var button = document.getElementById("open-button");
  var status = document.getElementById("status");
  var fileNameNode = document.getElementById("file-name");
  var metaNode = document.getElementById("file-meta");
  function toBytes(base64) {
    var binary = atob(base64.replace(/\\s+/g, ""));
    var out = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
    return out;
  }
  function safeName(name) {
    return String(name || "decrypted-file").replace(/[\\\\/:*?"<>|]/g, "_");
  }
  function setStatus(message, isError) {
    status.textContent = message;
    status.className = isError ? "status error" : "status";
  }
  fileNameNode.textContent = header.filename;
  metaNode.textContent = (header.mime || "파일") + " · " + Number(header.size || 0).toLocaleString("ko-KR") + " bytes";
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var phrase = input.value;
    if (!phrase) {
      setStatus("암호를 입력해 주세요.", true);
      input.focus();
      return;
    }
    if (!window.crypto || !window.crypto.subtle) {
      setStatus("이 브라우저에서는 Web Crypto를 사용할 수 없습니다.", true);
      return;
    }
    button.disabled = true;
    button.textContent = "여는 중…";
    setStatus("암호를 확인하는 중입니다…", false);
    var encoder = new TextEncoder();
    var subtle = window.crypto.subtle;
    subtle.importKey("raw", encoder.encode(phrase), "PBKDF2", false, ["deriveKey"])
      .then(function (material) {
        return subtle.deriveKey(
          { name: "PBKDF2", salt: toBytes(header.salt), iterations: header.iterations, hash: "SHA-256" },
          material,
          { name: "AES-GCM", length: 256 },
          false,
          ["decrypt"]
        );
      })
      .then(function (key) {
        return subtle.decrypt(
          {
            name: "AES-GCM",
            iv: toBytes(header.iv),
            tagLength: 128,
            additionalData: encoder.encode(payload.headerRaw)
          },
          key,
          toBytes(payload.ciphertext)
        );
      })
      .then(function (plain) {
        var blob = new Blob([plain], { type: header.mime || "application/octet-stream" });
        var url = URL.createObjectURL(blob);
        var link = document.createElement("a");
        link.href = url;
        link.download = safeName(header.filename);
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
        setStatus("복호화했습니다. 내려받은 파일을 확인해 주세요.", false);
      })
      .catch(function () {
        setStatus("암호가 올바르지 않거나 캡슐이 손상되었습니다.", true);
      })
      .then(function () {
        button.disabled = false;
        button.textContent = "캡슐 열기";
      });
  });
})();
</script>
</body>
</html>
`;
}

export function extractHtmlCapsulePayload(html) {
  if (typeof html !== "string") return null;
  const marker = 'id="capsule-data">';
  const start = html.indexOf(marker);
  if (start === -1) return null;
  const from = start + marker.length;
  const end = html.indexOf("</script>", from);
  if (end === -1) return null;
  try {
    return JSON.parse(html.slice(from, end));
  } catch {
    return null;
  }
}
