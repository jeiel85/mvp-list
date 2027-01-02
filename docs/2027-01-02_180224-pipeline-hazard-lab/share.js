// URL-hash sharing helpers. Pure and runnable in both browser and Node.

export function encodeShare(payload) {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeShare(token) {
  try {
    if (typeof token !== "string" || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
    let b64 = token.replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (!data || data.v !== 1 || typeof data.p !== "string") return null;
    if (data.p.length > 20000) return null;
    return {
      program: data.p,
      mode: data.m === "ooo" ? "ooo" : "inorder",
      forwarding: data.f !== false,
      stalls: data.s !== false,
    };
  } catch {
    return null;
  }
}

export function makeShareHash(program, config) {
  const token = encodeShare({
    v: 1,
    p: program,
    m: config.mode,
    f: config.forwarding !== false,
    s: config.stalls !== false,
  });
  return "#p=" + token;
}

export function parseShareHash(hash) {
  if (typeof hash !== "string") return null;
  const m = /^#p=(.+)$/.exec(hash);
  if (!m) return null;
  return decodeShare(m[1]);
}

export function buildExportJson(program, config) {
  return JSON.stringify(
    {
      app: "pipeline-hazard-lab",
      version: 1,
      exportedAt: new Date().toISOString(),
      program,
      mode: config.mode,
      forwarding: config.forwarding !== false,
      stalls: config.stalls !== false,
    },
    null,
    2
  );
}
