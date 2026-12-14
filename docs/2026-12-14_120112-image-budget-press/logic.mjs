// Pure helpers for the image size matcher. No DOM, no storage.

export const FORMATS = [
  { mime: "image/jpeg", ext: "jpg", label: "JPEG", lossy: true },
  { mime: "image/webp", ext: "webp", label: "WebP", lossy: true },
  { mime: "image/png", ext: "png", label: "PNG", lossy: false },
];

export const DEFAULT_PRESETS = [
  { id: "blog", name: "블로그 120KB / 1200px", targetKb: 120, maxWidth: 1200, format: "image/jpeg" },
  { id: "thumb", name: "썸네일 40KB / 600px", targetKb: 40, maxWidth: 600, format: "image/jpeg" },
  { id: "shop", name: "쇼핑 상세 200KB / 1600px", targetKb: 200, maxWidth: 1600, format: "image/webp" },
];

export const MIN_QUALITY = 0.25;
export const MAX_QUALITY = 0.95;
export const MIN_SCALE = 0.08;

export function formatByMime(mime) {
  return FORMATS.find((f) => f.mime === mime) || FORMATS[0];
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${Math.round(bytes)}B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)}KB`;
  const mb = kb / 1024;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)}MB`;
}

export function parseTargetKb(value) {
  const raw = String(value ?? "").trim().replace(/,/g, "");
  if (!raw) return { ok: false, error: "목표 용량을 KB 단위로 입력해 주세요." };
  const n = Number(raw);
  if (!Number.isFinite(n)) return { ok: false, error: "목표 용량은 숫자로 입력해 주세요." };
  if (n <= 0) return { ok: false, error: "목표 용량은 0보다 커야 해요." };
  if (n < 1) return { ok: false, error: "목표 용량은 1KB 이상으로 입력해 주세요." };
  if (n > 20000) return { ok: false, error: "목표 용량은 20,000KB 이하로 입력해 주세요." };
  return { ok: true, value: n };
}

export function parseMaxWidth(value) {
  const raw = String(value ?? "").trim().replace(/,/g, "");
  if (!raw || raw === "0") return { ok: true, value: null };
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 40 || n > 8000) {
    return { ok: false, error: "최대 가로는 40~8000px 사이 정수이거나 비워 두세요." };
  }
  return { ok: true, value: n };
}

export function validateSettings({ targetKb, maxWidth, format } = {}) {
  const target = parseTargetKb(targetKb);
  const width = parseMaxWidth(maxWidth);
  const errors = [];
  const warnings = [];
  if (!target.ok) errors.push(target.error);
  if (!width.ok) errors.push(width.error);
  if (!FORMATS.some((f) => f.mime === format)) errors.push("출력 형식을 선택해 주세요.");
  if (target.ok && target.value < 10) warnings.push("10KB보다 작으면 화질이 크게 떨어질 수 있어요.");
  if (target.ok && target.value > 5000) warnings.push("5,000KB보다 크면 압축 효과가 거의 없을 수 있어요.");
  if (width.ok && width.value && width.value < 200) warnings.push("가로 200px보다 작으면 글자가 읽기 어려울 수 있어요.");
  return {
    ok: errors.length === 0,
    errors,
    warnings,
    targetKb: target.ok ? target.value : null,
    maxWidth: width.ok ? width.value : null,
  };
}

export function fitDimensions(width, height, maxWidth) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: 0, height: 0, scaled: false, scale: 1 };
  }
  const w = Math.round(width);
  const h = Math.round(height);
  if (!maxWidth || w <= maxWidth) return { width: w, height: h, scaled: false, scale: 1 };
  const scale = maxWidth / w;
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
    scaled: true,
    scale,
  };
}

// Binary-search the highest encoding quality whose blob still fits the target.
// `encode(quality)` must resolve to a Blob-like { size }. Kept DOM-free so the
// search itself can be unit tested with a fake encoder.
export async function searchQuality({
  targetBytes,
  encode,
  minQuality = MIN_QUALITY,
  maxQuality = MAX_QUALITY,
  maxSteps = 8,
  tolerance = 0.015,
}) {
  if (!(targetBytes > 0)) throw new TypeError("targetBytes must be positive");
  if (typeof encode !== "function") throw new TypeError("encode must be a function");
  let lo = minQuality;
  let hi = maxQuality;
  let best = null;
  let smallest = null;
  let attempts = 0;
  for (let i = 0; i < maxSteps; i++) {
    const quality = (lo + hi) / 2;
    const blob = await encode(quality);
    attempts++;
    if (!blob || !Number.isFinite(blob.size)) break;
    const candidate = { blob, quality, size: blob.size };
    if (!smallest || candidate.size < smallest.size) smallest = candidate;
    if (candidate.size <= targetBytes) {
      if (!best || candidate.quality > best.quality) best = candidate;
      lo = quality;
    } else {
      hi = quality;
    }
    if (hi - lo <= tolerance) break;
  }
  return {
    chosen: best || smallest,
    exact: Boolean(best),
    attempts,
  };
}

export function nextScale(scale, currentBytes, targetBytes, minScale = MIN_SCALE) {
  if (!(scale > 0)) return minScale;
  if (!(currentBytes > targetBytes) || !(targetBytes > 0)) return scale;
  const ratio = Math.sqrt(targetBytes / currentBytes) * 0.97;
  return Math.max(minScale, Math.min(scale, scale * ratio));
}

export function savingsPercent(beforeBytes, afterBytes) {
  if (!(beforeBytes > 0) || !Number.isFinite(afterBytes)) return 0;
  return Math.round((1 - afterBytes / beforeBytes) * 100);
}

export function sanitizeBaseName(fileName) {
  const raw = String(fileName ?? "");
  const withoutExt = raw.replace(/^(.+)\.[^./\\]+$/, "$1");
  const cleaned = withoutExt
    .normalize("NFC")
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 60)
    .replace(/^[-.]+|[-.]+$/g, "");
  return cleaned || "image";
}

export function outputFileName(fileName, mime, width, height) {
  const base = sanitizeBaseName(fileName);
  const fmt = formatByMime(mime);
  const dims = width > 0 && height > 0 ? `-${width}x${height}` : "";
  return `${base}${dims}.${fmt.ext}`;
}

export function uniqueFileName(name, usedNames) {
  const used = new Set(usedNames || []);
  if (!used.has(name)) return name;
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  let n = 2;
  let candidate = `${base}-${n}${ext}`;
  while (used.has(candidate)) {
    n++;
    candidate = `${base}-${n}${ext}`;
  }
  return candidate;
}

export function validatePreset(input = {}) {
  const name = String(input.name ?? "").trim();
  const errors = [];
  if (name.length < 2) errors.push("프리셋 이름을 2자 이상 입력해 주세요.");
  if (name.length > 40) errors.push("프리셋 이름은 40자 이하로 입력해 주세요.");
  const settings = validateSettings(input);
  errors.push(...settings.errors);
  return { ok: errors.length === 0, errors, settings, name };
}

export function parsePresetStore(raw) {
  if (raw == null) return null;
  try {
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return null;
    return data
      .filter((item) => item && typeof item.id === "string" && item.id.length > 0 && validatePreset(item).ok)
      .map((item) => ({
        id: item.id,
        name: String(item.name).trim(),
        targetKb: Number(item.targetKb),
        maxWidth: parseMaxWidth(item.maxWidth).value,
        format: item.format,
      }));
  } catch {
    return null;
  }
}
