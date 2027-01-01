import { analyzePixels, classifyOrientation } from "./logic.js";

const MAX_PREVIEW = 720;
const MAX_ANALYSIS = 96;
const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i;

export function newId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `shot-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function approxBytesFromDataUrl(dataUrl) {
  if (typeof dataUrl !== "string") return 0;
  const comma = dataUrl.indexOf(",");
  const body = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const padding = body.endsWith("==") ? 2 : body.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((body.length * 3) / 4) - padding);
}

export function isImageFile(file) {
  if (!file) return false;
  if (typeof file.type === "string" && file.type.startsWith("image/")) return true;
  return typeof file.name === "string" && IMAGE_EXT.test(file.name);
}

export function buildRecordFromSource(source, meta = {}) {
  const width = meta.width || source.naturalWidth || source.width;
  const height = meta.height || source.naturalHeight || source.height;
  if (!width || !height) throw new Error("bad-dimensions");

  const previewScale = Math.min(1, MAX_PREVIEW / Math.max(width, height));
  const pw = Math.max(1, Math.round(width * previewScale));
  const ph = Math.max(1, Math.round(height * previewScale));
  const previewCanvas = document.createElement("canvas");
  previewCanvas.width = pw;
  previewCanvas.height = ph;
  const pctx = previewCanvas.getContext("2d");
  if (!pctx) throw new Error("no-2d-context");
  pctx.fillStyle = "#ffffff";
  pctx.fillRect(0, 0, pw, ph);
  pctx.imageSmoothingEnabled = true;
  pctx.imageSmoothingQuality = "high";
  pctx.drawImage(source, 0, 0, pw, ph);
  const preview = previewCanvas.toDataURL("image/jpeg", 0.82);
  if (!preview || preview === "data:,") throw new Error("preview-failed");

  const analysisScale = Math.min(1, MAX_ANALYSIS / Math.max(pw, ph));
  const aw = Math.max(1, Math.round(pw * analysisScale));
  const ah = Math.max(1, Math.round(ph * analysisScale));
  const analysisCanvas = document.createElement("canvas");
  analysisCanvas.width = aw;
  analysisCanvas.height = ah;
  const actx = analysisCanvas.getContext("2d", { willReadFrequently: true });
  if (!actx) throw new Error("no-analysis-context");
  actx.fillStyle = "#ffffff";
  actx.fillRect(0, 0, aw, ah);
  actx.drawImage(previewCanvas, 0, 0, aw, ah);
  const pixels = actx.getImageData(0, 0, aw, ah).data;
  const analysis = analyzePixels(pixels, aw, ah);

  return {
    id: newId(),
    name: (meta.name || "이름 없는 컷").slice(0, 160),
    width,
    height,
    mime: meta.mime || "image/jpeg",
    size: typeof meta.size === "number" && meta.size > 0 ? meta.size : approxBytesFromDataUrl(preview),
    addedAt: typeof meta.addedAt === "number" ? meta.addedAt : Date.now(),
    preview,
    palette: analysis.palette,
    histogram: analysis.histogram,
    stats: analysis.stats,
    orientation: classifyOrientation(width, height),
  };
}

export function analyzeFile(file) {
  return new Promise((resolve, reject) => {
    let url;
    try {
      url = URL.createObjectURL(file);
    } catch {
      reject(new Error("object-url-failed"));
      return;
    }
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      try {
        const record = buildRecordFromSource(img, {
          name: file.name,
          mime: file.type || "image/jpeg",
          size: file.size,
          width: img.naturalWidth,
          height: img.naturalHeight,
        });
        resolve(record);
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("decode-failed"));
    };
    img.src = url;
  });
}
