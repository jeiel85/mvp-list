// 작업 공간을 URL 해시나 localStorage에 넣기 위한 순수 직렬화 함수.

function bytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function encodeState(value) {
  const json = JSON.stringify(value);
  const bytes = new TextEncoder().encode(json);
  return bytesToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeState(encoded) {
  if (typeof encoded !== "string" || !encoded) return null;
  try {
    const padded = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const full = padded + "=".repeat((4 - (padded.length % 4)) % 4);
    const bytes = base64ToBytes(full);
    const json = new TextDecoder().decode(bytes);
    const value = JSON.parse(json);
    return value && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

export function stateToHash(value) {
  return `#s=${encodeState(value)}`;
}

export function stateFromHash(hash) {
  const raw = String(hash || "");
  const match = raw.match(/[#&]s=([^&]+)/);
  return match ? decodeState(match[1]) : null;
}
