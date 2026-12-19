import { chooseImageOutputMime, extOf, scaleDimensions, clamp } from './logic.js';

export function canEncodeWebp() {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    return canvas.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    return false;
  }
}

async function decodeImage(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => {
          if (typeof bitmap.close === 'function') bitmap.close();
        },
      };
    } catch {
      // fall through to the <img> decoder
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode'));
      el.src = url;
    });
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      close: () => URL.revokeObjectURL(url),
    };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('이미지를 열지 못했어요. 파일이 손상되었거나 지원하지 않는 형식일 수 있어요.');
  }
}

function encodeCanvas(source, width, height, mime, quality) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('브라우저가 이미지 캔버스를 지원하지 않아요.'));
  if (mime === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('이미지를 저장하지 못했어요. 파일이 너무 크거나 손상되었을 수 있어요.'));
    }, mime, quality);
  });
}

export async function fitImage(file, opts = {}) {
  const targetBytes = Number.isFinite(opts.targetBytes) && opts.targetBytes > 0 ? opts.targetBytes : null;
  const requestedQuality = clamp(opts.quality ?? 0.82, 0.3, 1);
  const requestedScale = clamp(opts.scale ?? 1, 0.2, 1);
  const supportsWebp = opts.supportsWebp !== false;
  const mime = chooseImageOutputMime(file.type, extOf(file.name), supportsWebp);

  const decoded = await decodeImage(file);
  try {
    const { width: W, height: H } = decoded;
    if (!W || !H) throw new Error('이미지 크기를 읽지 못했어요.');

    const encode = async (scale, quality) => {
      const dims = scaleDimensions(W, H, scale, { maxDim: 4096 });
      const blob = await encodeCanvas(decoded.source, dims.width, dims.height, mime, quality);
      return { blob, width: dims.width, height: dims.height, quality, scale };
    };

    let best = await encode(requestedScale, requestedQuality);
    let autoFit = false;
    let fitQuality = requestedQuality;
    let fitScale = requestedScale;

    if (targetBytes != null && best.blob.size > targetBytes) {
      autoFit = true;
      let smallest = best;
      let scale = requestedScale;
      let found = null;
      for (let round = 0; round < 9; round++) {
        const floor = await encode(scale, 0.24);
        if (floor.blob.size < smallest.blob.size) smallest = floor;
        if (floor.blob.size <= targetBytes) {
          let lo = 0.24;
          let hi = requestedQuality;
          let chosen = floor;
          for (let i = 0; i < 5; i++) {
            const mid = (lo + hi) / 2;
            const trial = await encode(scale, mid);
            if (trial.blob.size <= targetBytes) {
              chosen = trial;
              lo = mid;
            } else {
              hi = mid;
              if (trial.blob.size < smallest.blob.size) smallest = trial;
            }
          }
          found = chosen;
          break;
        }
        if (scale <= 0.1) break;
        scale = Math.max(0.08, scale * 0.72);
      }
      if (found) {
        best = found;
        fitScale = found.scale;
        fitQuality = found.quality;
      } else {
        best = smallest;
        fitScale = smallest.scale;
        fitQuality = smallest.quality;
      }
    }

    return {
      blob: best.blob,
      width: best.width,
      height: best.height,
      mime: best.blob.type || mime,
      qualityUsed: fitQuality,
      scaleUsed: fitScale,
      autoFit,
    };
  } finally {
    decoded.close();
  }
}

export async function gzipFile(file) {
  if (typeof CompressionStream !== 'function') {
    throw new Error('이 브라우저는 gzip 압축을 지원하지 않아요. 최신 브라우저에서 열어 주세요.');
  }
  const stream = file.stream().pipeThrough(new CompressionStream('gzip'));
  const buffer = await new Response(stream).arrayBuffer();
  return new Blob([buffer], { type: 'application/gzip' });
}
