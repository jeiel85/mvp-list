// Canvas helpers: decode local files, compute a sharpness score, make small
// JPEG thumbnails for localStorage, and generate offline sample photos.
import { laplacianVariance, makePhotoId } from "./logic.js";

function drawScaled(source, maxSide) {
  const sw = source.width || source.naturalWidth || 1;
  const sh = source.height || source.naturalHeight || 1;
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const width = Math.max(1, Math.round(sw * scale));
  const height = Math.max(1, Math.round(sh * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("canvas unavailable");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, width, height);
  return { canvas, ctx, width, height };
}

export function analyzeSource(source) {
  const big = drawScaled(source, 360);
  const pixels = big.ctx.getImageData(0, 0, big.width, big.height).data;
  const gray = new Uint8Array(big.width * big.height);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = (pixels[p] * 299 + pixels[p + 1] * 587 + pixels[p + 2] * 114) / 1000;
  }
  const sharpness = laplacianVariance(gray, big.width, big.height);
  const thumb = drawScaled(source, 240).canvas.toDataURL("image/jpeg", 0.62);
  return {
    sharpness,
    thumb,
    width: source.width || source.naturalWidth || 0,
    height: source.height || source.naturalHeight || 0,
  };
}

function loadHtmlImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("이미지를 읽을 수 없습니다."));
    img.src = url;
  });
}

export async function decodeFile(file) {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return { source: bitmap, cleanup: () => bitmap.close && bitmap.close() };
    } catch {
      // fall through to <img>
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await loadHtmlImage(url);
    return { source: img, cleanup: () => URL.revokeObjectURL(url) };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

const SAMPLE_BASE = new Date(2025, 4, 17, 15, 30, 0, 0).getTime();

function seeded(seed) {
  let value = seed % 2147483647;
  if (value <= 0) value += 2147483646;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

function sampleCanvas({ seed, blur, tint, burst }) {
  const width = 640;
  const height = 480;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const rand = seeded(seed);

  const sky = ctx.createLinearGradient(0, 0, 0, height);
  if (burst === 0) {
    sky.addColorStop(0, "#f3c98d");
    sky.addColorStop(0.55, "#d9895f");
    sky.addColorStop(1, "#5d4b4a");
  } else {
    sky.addColorStop(0, "#bfd4d8");
    sky.addColorStop(0.6, "#82a2a8");
    sky.addColorStop(1, "#3f5457");
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "#fff3cf";
  ctx.beginPath();
  ctx.arc(150 + tint * 60, 150, 54, 0, Math.PI * 2);
  ctx.fill();

  ctx.filter = `blur(${blur}px)`;

  ctx.fillStyle = burst === 0 ? "#5a4547" : "#33484b";
  ctx.beginPath();
  ctx.moveTo(0, 340);
  ctx.lineTo(140, 205 + tint * 18);
  ctx.lineTo(300, 345);
  ctx.lineTo(455, 220 - tint * 14);
  ctx.lineTo(640, 355);
  ctx.lineTo(640, 480);
  ctx.lineTo(0, 480);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = burst === 0 ? "#2f292c" : "#1f3033";
  ctx.beginPath();
  ctx.moveTo(0, 420);
  ctx.lineTo(200, 355 + tint * 10);
  ctx.lineTo(430, 430);
  ctx.lineTo(640, 370);
  ctx.lineTo(640, 480);
  ctx.lineTo(0, 480);
  ctx.closePath();
  ctx.fill();

  for (let i = 0; i < 70; i++) {
    const x = rand() * width;
    const y = 240 + rand() * 210;
    const len = 6 + rand() * 26;
    ctx.strokeStyle = rand() > 0.5 ? "rgba(255,240,200,0.55)" : "rgba(255,220,160,0.3)";
    ctx.lineWidth = 1 + rand() * 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len * 0.35, y - len);
    ctx.stroke();
  }

  ctx.filter = "none";
  ctx.fillStyle = "rgba(20,16,16,0.5)";
  ctx.fillRect(0, 0, width, height * 0.06);
  ctx.fillRect(0, height * 0.94, width, height * 0.06);
  return canvas;
}

export const SAMPLE_SPECS = [
  { burst: 0, offset: 0, blur: 2.6, tint: 0, seed: 11 },
  { burst: 0, offset: 350, blur: 0.2, tint: 1, seed: 12 },
  { burst: 0, offset: 800, blur: 1.2, tint: 2, seed: 13 },
  { burst: 0, offset: 1400, blur: 2.1, tint: 3, seed: 14 },
  { burst: 1, offset: 12000, blur: 1.8, tint: 1, seed: 21 },
  { burst: 1, offset: 12450, blur: 0.1, tint: 2, seed: 22 },
  { burst: 1, offset: 12900, blur: 2.4, tint: 3, seed: 23 },
];

export function buildSamplePhoto(spec, index) {
  const name = `sample-${spec.burst === 0 ? "a" : "b"}-${index + 1}.jpg`;
  const lastModified = SAMPLE_BASE + spec.offset;
  const canvas = sampleCanvas(spec);
  const analysis = analyzeSource(canvas);
  return {
    id: makePhotoId({ name, size: 640 * 480, lastModified }),
    name,
    takenAt: lastModified,
    lastModified,
    size: 640 * 480,
    ...analysis,
  };
}
