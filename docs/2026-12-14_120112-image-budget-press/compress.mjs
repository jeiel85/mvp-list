// Browser-only canvas pipeline. All work happens in this tab; nothing is sent.

import { fitDimensions, formatByMime, nextScale, searchQuality } from "./logic.mjs";

const LOAD_ERROR = "이미지를 읽지 못했어요. JPEG·PNG·WebP 사진인지 확인해 주세요.";
const MAX_PIXELS = 80_000_000;

async function loadBitmap(source) {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(source);
    } catch {
      // fall through to <img> decoding
    }
  }
  const url = URL.createObjectURL(source);
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error(LOAD_ERROR));
      img.src = url;
    });
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function drawScaled(bitmap, width, height, mime) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("이 브라우저에서는 캔버스를 사용할 수 없어요.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  if (mime === "image/jpeg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  return canvas;
}

function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(
        (blob) => {
          if (!blob) reject(new Error("변환 결과를 만들지 못했어요."));
          else resolve(blob);
        },
        mime,
        quality
      );
    } catch {
      reject(new Error("이 브라우저는 선택한 형식으로 저장하지 못해요."));
    }
  });
}

function assertBlobType(blob, fmt) {
  if (blob.type && blob.type !== fmt.mime) {
    throw new Error(`이 브라우저는 ${fmt.label} 저장을 지원하지 않아요. JPEG를 선택해 주세요.`);
  }
}

function closeBitmap(bitmap) {
  if (bitmap && typeof bitmap.close === "function") {
    try {
      bitmap.close();
    } catch {
      // ignore
    }
  }
}

/**
 * Compress one File/Blob to the requested target using canvas encoding.
 * Lossy formats search quality first, then shrink dimensions if needed.
 * PNG (lossless) only shrinks dimensions.
 */
export async function compressImage(file, settings, onProgress = () => {}) {
  const fmt = formatByMime(settings.format);
  const requestedBytes = Math.max(1, Math.round(Number(settings.targetKb) * 1024));
  const targetBytes = file.size > 0 ? Math.min(requestedBytes, file.size) : requestedBytes;
  let bitmap;
  try {
    bitmap = await loadBitmap(file);
    const originalWidth = bitmap.width;
    const originalHeight = bitmap.height;
    if (!originalWidth || !originalHeight) throw new Error(LOAD_ERROR);
    if (originalWidth * originalHeight > MAX_PIXELS) {
      throw new Error("사진이 너무 커요. 최대 가로를 4000px 이하로 지정해 주세요.");
    }

    const base = fitDimensions(originalWidth, originalHeight, settings.maxWidth);
    if (file.type === fmt.mime && !base.scaled && file.size <= requestedBytes) {
      return {
        blob: file,
        width: base.width,
        height: base.height,
        originalWidth,
        originalHeight,
        originalBytes: file.size,
        targetKb: settings.targetKb,
        mime: fmt.mime,
        quality: null,
        hitTarget: true,
        passthrough: true,
        capped: false,
      };
    }
    let width = base.width;
    let height = base.height;
    let chosen = null;

    if (!fmt.lossy) {
      for (let round = 0; round < 6; round++) {
        onProgress(`PNG 크기를 맞추는 중… ${width}×${height}`);
        const canvas = drawScaled(bitmap, width, height, fmt.mime);
        const blob = await canvasToBlob(canvas, fmt.mime);
        assertBlobType(blob, fmt);
        chosen = { blob, quality: null, size: blob.size, width, height };
        if (blob.size <= targetBytes) break;
        const scale = nextScale(width / base.width, blob.size, targetBytes);
        const nextW = Math.max(1, Math.round(base.width * scale));
        const nextH = Math.max(1, Math.round(base.height * scale));
        if (nextW === width && nextH === height) break;
        width = nextW;
        height = nextH;
      }
    } else {
      let scale = 1;
      for (let round = 0; round < 4; round++) {
        width = Math.max(1, Math.round(base.width * scale));
        height = Math.max(1, Math.round(base.height * scale));
        onProgress(`화질과 크기를 맞추는 중… ${width}×${height}`);
        const canvas = drawScaled(bitmap, width, height, fmt.mime);
        const searched = await searchQuality({
          targetBytes,
          maxSteps: 7,
          encode: async (quality) => {
            const blob = await canvasToBlob(canvas, fmt.mime, quality);
            assertBlobType(blob, fmt);
            return blob;
          },
        });
        if (searched.chosen) {
          chosen = { ...searched.chosen, width, height };
          if (searched.exact) break;
        }
        const currentSize = searched.chosen ? searched.chosen.size : 0;
        const next = nextScale(scale, currentSize, targetBytes);
        if (next >= scale - 0.001) break;
        scale = next;
        if (width <= 2 || height <= 2) break;
      }
    }

    if (!chosen) throw new Error("압축 결과를 만들지 못했어요.");
    return {
      blob: chosen.blob,
      width: chosen.width,
      height: chosen.height,
      originalWidth,
      originalHeight,
      originalBytes: file.size,
      targetKb: settings.targetKb,
      mime: fmt.mime,
      quality: chosen.quality,
      hitTarget: chosen.blob.size <= targetBytes,
      passthrough: false,
      capped: targetBytes < requestedBytes,
    };
  } finally {
    closeBitmap(bitmap);
  }
}

/** Draw a local sample image (no network) so people can try the tool at once. */
export async function makeSampleFile(index = 1) {
  const canvas = document.createElement("canvas");
  canvas.width = 1400;
  canvas.height = 900;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("샘플 이미지를 만들 수 없어요.");
  const palettes = [
    ["#0f766e", "#f59e0b", "#fef3c7", "#1f2937"],
    ["#1d4ed8", "#be185d", "#fce7f3", "#111827"],
  ];
  const [a, b, pale, dark] = palettes[(index - 1) % palettes.length];
  const gradient = ctx.createLinearGradient(0, 0, 1400, 900);
  gradient.addColorStop(0, a);
  gradient.addColorStop(1, b);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1400, 900);

  let seed = 987654321 + index * 137;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 55; i++) {
    ctx.beginPath();
    const radius = 30 + rand() * 180;
    ctx.arc(rand() * 1400, rand() * 900, radius, 0, Math.PI * 2);
    ctx.fillStyle = i % 2
      ? `rgba(255,255,255,${0.05 + rand() * 0.13})`
      : `rgba(20,20,30,${0.04 + rand() * 0.13})`;
    ctx.fill();
  }

  ctx.fillStyle = "rgba(255,255,255,0.94)";
  ctx.fillRect(90, 140, 1220, 620);
  ctx.fillStyle = pale;
  ctx.fillRect(90, 140, 1220, 118);
  ctx.fillStyle = dark;
  ctx.font = '700 54px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  ctx.fillText(`샘플 사진 ${index}`, 140, 218);
  ctx.font = '400 30px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  ctx.fillStyle = "#334155";
  ctx.fillText("이미지 용량 맞춤소 미리보기", 140, 322);
  ctx.fillStyle = "#94a3b8";
  for (let row = 0; row < 7; row++) {
    ctx.fillRect(140, 372 + row * 48, 700 + (row % 3) * 150, 16);
  }
  for (let chip = 0; chip < 4; chip++) {
    ctx.fillStyle = ["#0f766e", "#d94f27", "#eab308", "#1d4ed8"][chip];
    ctx.beginPath();
    ctx.arc(1040, 650 - chip * 0, 0, 0, 0);
    ctx.fillRect(1000 + chip * 60, 600, 44, 44);
  }

  const blob = await canvasToBlob(canvas, "image/jpeg", 0.92);
  if (blob.type && blob.type !== "image/jpeg") throw new Error("샘플을 JPEG로 만들지 못했어요.");
  return new File([blob], `sample-${index}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
}
