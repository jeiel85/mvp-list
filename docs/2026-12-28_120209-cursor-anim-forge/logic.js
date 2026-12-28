export const SIZES = [32, 48];
export const MAX_FRAMES = 16;
export const MIN_DURATION = 20;
export const MAX_DURATION = 5000;
export const DEFAULT_DURATION = 120;
export const MAX_NAME_LENGTH = 30;

export const PALETTE = [
  { index: 0, name: '투명', hex: '#000000', rgb: [0, 0, 0], transparent: true },
  { index: 1, name: '흰색', hex: '#ffffff', rgb: [255, 255, 255] },
  { index: 2, name: '먹색', hex: '#232136', rgb: [35, 33, 54] },
  { index: 3, name: '분홍', hex: '#ff5d8f', rgb: [255, 93, 143] },
  { index: 4, name: '연분홍', hex: '#ffc2d1', rgb: [255, 194, 209] },
  { index: 5, name: '노랑', hex: '#ffd166', rgb: [255, 209, 102] },
  { index: 6, name: '주황', hex: '#ff9f1c', rgb: [255, 159, 28] },
  { index: 7, name: '하늘', hex: '#7bdff2', rgb: [123, 223, 242] },
  { index: 8, name: '파랑', hex: '#3b82f6', rgb: [59, 130, 246] },
  { index: 9, name: '초록', hex: '#8ac926', rgb: [138, 201, 38] },
  { index: 10, name: '민트', hex: '#2ec4b6', rgb: [46, 196, 182] },
  { index: 11, name: '보라', hex: '#8b5cf6', rgb: [139, 92, 246] },
  { index: 12, name: '라벤더', hex: '#c4b5fd', rgb: [196, 181, 253] },
  { index: 13, name: '갈색', hex: '#a9714b', rgb: [169, 113, 75] },
  { index: 14, name: '진갈색', hex: '#6b4226', rgb: [107, 66, 38] },
  { index: 15, name: '회색', hex: '#9ca3af', rgb: [156, 163, 175] },
];

const DIGITS = '0123456789abcdef';

export function charForIndex(index) {
  return index === 0 ? '.' : DIGITS[index];
}

export function indexForChar(ch) {
  if (ch === '.' || ch === '0') return 0;
  return DIGITS.indexOf(ch);
}

export function isSupportedSize(size) {
  return SIZES.includes(size);
}

export function createBlankFrame(size) {
  if (!isSupportedSize(size)) throw new Error('지원하지 않는 크기예요. 32×32 또는 48×48만 만들 수 있어요.');
  return new Uint8Array(size * size);
}

export function encodeFrame(pixels) {
  let out = '';
  for (const value of pixels) {
    if (!Number.isInteger(value) || value < 0 || value > 15) {
      throw new Error('픽셀 값이 팔레트 범위를 벗어났어요.');
    }
    out += charForIndex(value);
  }
  return out;
}

export function decodeFrame(text, size) {
  if (!isSupportedSize(size)) throw new Error('지원하지 않는 크기예요. 32×32 또는 48×48만 만들 수 있어요.');
  if (typeof text !== 'string' || text.length !== size * size) {
    throw new Error(`프레임 데이터는 ${size * size}자여야 해요.`);
  }
  const out = new Uint8Array(size * size);
  for (let i = 0; i < text.length; i++) {
    const value = indexForChar(text[i]);
    if (value < 0) throw new Error('프레임 데이터에 알 수 없는 문자가 들어 있어요.');
    out[i] = value;
  }
  return out;
}

export function inBounds(x, y, size) {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < size && y < size;
}

export function linePoints(x0, y0, x1, y1) {
  const points = [];
  let x = Math.round(x0);
  let y = Math.round(y0);
  const tx = Math.round(x1);
  const ty = Math.round(y1);
  const dx = Math.abs(tx - x);
  const dy = -Math.abs(ty - y);
  const sx = x < tx ? 1 : -1;
  const sy = y < ty ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    points.push([x, y]);
    if (x === tx && y === ty) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
  return points;
}

export function paintLine(pixels, x0, y0, x1, y1, color, mirror, size) {
  if (!Number.isInteger(color) || color < 0 || color > 15) {
    throw new Error('색상 값이 올바르지 않아요.');
  }
  if (pixels.length !== size * size) throw new Error('프레임 데이터 길이가 맞지 않아요.');
  const out = pixels instanceof Uint8Array ? pixels.slice() : Uint8Array.from(pixels);
  for (const [x, y] of linePoints(x0, y0, x1, y1)) {
    if (!inBounds(x, y, size)) continue;
    out[y * size + x] = color;
    if (mirror) {
      const mx = size - 1 - x;
      out[y * size + mx] = color;
    }
  }
  return out;
}

export function pixelsEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export function clampHotspot(x, y, size) {
  const max = Math.max(0, size - 1);
  const safe = (n) => (Number.isFinite(Number(n)) ? Math.trunc(Number(n)) : 0);
  return { x: Math.min(max, Math.max(0, safe(x))), y: Math.min(max, Math.max(0, safe(y))) };
}

export function clampDuration(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n)) return DEFAULT_DURATION;
  return Math.min(MAX_DURATION, Math.max(MIN_DURATION, Math.round(n)));
}

export function totalDuration(frames) {
  return frames.reduce((sum, frame) => sum + clampDuration(frame.duration), 0);
}

export function frameIndexAt(frames, elapsed) {
  if (!Array.isArray(frames) || frames.length === 0) return 0;
  const total = totalDuration(frames);
  if (total <= 0) return 0;
  const time = Number.isFinite(elapsed) && elapsed > 0 ? elapsed : 0;
  let rest = time % total;
  for (let i = 0; i < frames.length; i++) {
    const d = clampDuration(frames[i].duration);
    if (rest < d) return i;
    rest -= d;
  }
  return frames.length - 1;
}

function checkIndex(frames, index) {
  if (!Number.isInteger(index) || index < 0 || index >= frames.length) {
    throw new Error('없는 프레임이에요.');
  }
}

export function addBlankFrame(frames, afterIndex, size, duration = DEFAULT_DURATION) {
  if (frames.length >= MAX_FRAMES) throw new Error(`프레임은 최대 ${MAX_FRAMES}개까지 만들 수 있어요.`);
  checkIndex(frames, afterIndex);
  const next = frames.slice();
  next.splice(afterIndex + 1, 0, { pixels: createBlankFrame(size), duration: clampDuration(duration) });
  return next;
}

export function duplicateFrame(frames, index) {
  if (frames.length >= MAX_FRAMES) throw new Error(`프레임은 최대 ${MAX_FRAMES}개까지 만들 수 있어요.`);
  checkIndex(frames, index);
  const src = frames[index];
  const next = frames.slice();
  next.splice(index + 1, 0, { pixels: src.pixels.slice(), duration: clampDuration(src.duration) });
  return next;
}

export function deleteFrame(frames, index) {
  if (frames.length <= 1) throw new Error('프레임이 하나뿐이라 삭제할 수 없어요.');
  checkIndex(frames, index);
  const next = frames.slice();
  next.splice(index, 1);
  return next;
}

export function moveFrame(frames, from, to) {
  checkIndex(frames, from);
  checkIndex(frames, to);
  const next = frames.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function updateFrameDuration(frames, index, ms) {
  checkIndex(frames, index);
  const next = frames.slice();
  next[index] = { pixels: frames[index].pixels, duration: clampDuration(ms) };
  return next;
}

export function scaleFrame(pixels, fromSize, toSize) {
  if (!Number.isInteger(fromSize) || !Number.isInteger(toSize) || fromSize < 1 || toSize < 1) {
    throw new Error('크기 값이 올바르지 않아요.');
  }
  if (pixels.length !== fromSize * fromSize) throw new Error('프레임 데이터 길이가 맞지 않아요.');
  if (fromSize === toSize) return pixels instanceof Uint8Array ? pixels.slice() : Uint8Array.from(pixels);
  const out = new Uint8Array(toSize * toSize);
  for (let y = 0; y < toSize; y++) {
    const sy = Math.min(fromSize - 1, Math.floor(((y + 0.5) * fromSize) / toSize));
    for (let x = 0; x < toSize; x++) {
      const sx = Math.min(fromSize - 1, Math.floor(((x + 0.5) * fromSize) / toSize));
      out[y * toSize + x] = pixels[sy * fromSize + sx];
    }
  }
  return out;
}

export function frameToRgba(pixels, palette = PALETTE) {
  const out = new Uint8Array(pixels.length * 4);
  for (let i = 0; i < pixels.length; i++) {
    const value = pixels[i];
    if (value === 0) continue;
    const entry = palette[value];
    if (!entry) throw new Error('팔레트에 없는 색상이에요.');
    out[i * 4] = entry.rgb[0];
    out[i * 4 + 1] = entry.rgb[1];
    out[i * 4 + 2] = entry.rgb[2];
    out[i * 4 + 3] = 255;
  }
  return out;
}

export function serializeProject(project) {
  if (!project || !isSupportedSize(project.size)) throw new Error('프로젝트 크기가 올바르지 않아요.');
  if (!Array.isArray(project.frames) || project.frames.length === 0) throw new Error('프레임이 하나도 없어요.');
  if (project.frames.length > MAX_FRAMES) throw new Error(`프레임은 최대 ${MAX_FRAMES}개까지 저장할 수 있어요.`);
  const hotspot = clampHotspot(project.hotspot?.x, project.hotspot?.y, project.size);
  return {
    v: 1,
    name: String(project.name ?? '').slice(0, MAX_NAME_LENGTH),
    size: project.size,
    hotspot: { x: hotspot.x, y: hotspot.y },
    frames: project.frames.map((frame) => ({
      data: encodeFrame(frame.pixels),
      duration: clampDuration(frame.duration),
    })),
  };
}

export function deserializeProject(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('프로젝트 데이터가 올바르지 않아요.');
  const size = raw.size;
  if (!isSupportedSize(size)) throw new Error('지원하지 않는 캔버스 크기예요.');
  if (!Array.isArray(raw.frames) || raw.frames.length === 0) throw new Error('저장된 프레임이 없어요.');
  if (raw.frames.length > MAX_FRAMES) throw new Error(`프레임은 최대 ${MAX_FRAMES}개까지 불러올 수 있어요.`);
  const frames = raw.frames.map((frame) => {
    if (!frame || typeof frame !== 'object') throw new Error('프레임 데이터가 올바르지 않아요.');
    const pixels = decodeFrame(frame.data, size);
    if (typeof frame.duration !== 'number' || !Number.isFinite(frame.duration)) {
      throw new Error('프레임 표시 시간이 올바르지 않아요.');
    }
    return { pixels, duration: clampDuration(frame.duration) };
  });
  const hotspot = clampHotspot(raw.hotspot?.x, raw.hotspot?.y, size);
  return {
    name: typeof raw.name === 'string' ? raw.name.slice(0, MAX_NAME_LENGTH) : '',
    size,
    hotspot,
    frames,
  };
}
