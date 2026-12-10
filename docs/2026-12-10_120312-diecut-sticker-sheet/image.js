// 사진 파일과 데이터 URL을 캔버스로 바꾸는 작은 도우미.
import { pickBackgroundColor } from "./art.js";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGE_SIDE = 1000;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("사진을 읽지 못했어요. 다른 파일을 골라 주세요."));
    img.src = src;
  });
}

export function downscaleToCanvas(source) {
  const iw = source.width || source.naturalWidth || 1;
  const ih = source.height || source.naturalHeight || 1;
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(iw, ih));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(iw * scale));
  canvas.height = Math.max(1, Math.round(ih * scale));
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

export async function loadFileAsCanvas(file) {
  if (!file || !file.type || !file.type.startsWith("image/")) {
    throw new Error("사진 파일(JPG, PNG, WEBP)만 넣을 수 있어요.");
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("10MB 이하 사진을 골라 주세요.");
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    return downscaleToCanvas(img);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function canvasFromDataUrl(dataUrl) {
  const img = await loadImage(dataUrl);
  return downscaleToCanvas(img);
}

export function readBackgroundColor(canvas) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return { r: 255, g: 255, b: 255 };
  try {
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    return pickBackgroundColor(data, canvas.width, canvas.height);
  } catch {
    return { r: 255, g: 255, b: 255 };
  }
}
