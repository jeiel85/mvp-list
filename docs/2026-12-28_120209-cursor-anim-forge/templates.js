import { indexForChar, scaleFrame, clampHotspot, isSupportedSize } from './logic.js';

const ART_SIZE = 16;

const ARROW = [
  '................',
  '.1..............',
  '.11.............',
  '.111............',
  '.1111...........',
  '.11111..........',
  '.111111.........',
  '.1111111........',
  '.11111111.......',
  '.111111111......',
  '.1111111111.....',
  '.11111111111....',
  '.1111111........',
  '.111111.........',
  '.11.............',
  '................',
];

const HEART = [
  '................',
  '...3333..3333...',
  '..333333333333..',
  '..311333333333..',
  '..311333333333..',
  '...3333333333...',
  '....33333333....',
  '.....333333.....',
  '......3333......',
  '.......33.......',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
];

const PAW = [
  '................',
  '....33....33....',
  '...3333..3333...',
  '...3333..3333...',
  '....33....33....',
  '................',
  '...3333333333...',
  '..333333333333..',
  '..333333333333..',
  '..333333333333..',
  '...3333333333...',
  '....33333333....',
  '.....333333.....',
  '......3333......',
  '.......33.......',
  '................',
];

function artPixels(rows) {
  if (rows.length !== ART_SIZE || rows.some((row) => row.length !== ART_SIZE)) {
    throw new Error('템플릿 도트는 16×16이어야 해요.');
  }
  const pixels = new Uint8Array(ART_SIZE * ART_SIZE);
  rows.forEach((row, y) => {
    for (let x = 0; x < ART_SIZE; x++) {
      const value = indexForChar(row[x]);
      if (value < 0) throw new Error('템플릿에 알 수 없는 문자가 있어요.');
      pixels[y * ART_SIZE + x] = value;
    }
  });
  return pixels;
}

export function outlinePixels(pixels, size, outlineColor = 2) {
  const out = pixels.slice();
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (pixels[y * size + x] !== 0) continue;
      let touchesFill = false;
      for (let dy = -1; dy <= 1 && !touchesFill; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
          if (pixels[ny * size + nx] !== 0) {
            touchesFill = true;
            break;
          }
        }
      }
      if (touchesFill) out[y * size + x] = outlineColor;
    }
  }
  return out;
}

function art16(rows) {
  return outlinePixels(artPixels(rows), ART_SIZE);
}

function to32(pixels16) {
  return scaleFrame(pixels16, ART_SIZE, 32);
}

function insidePolygon(px, py, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const crosses = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

export function starPixels(outer, inner, size = ART_SIZE) {
  const cx = size / 2 - 0.5;
  const cy = size / 2 + 0.4;
  const polygon = [];
  for (let k = 0; k < 10; k++) {
    const angle = -Math.PI / 2 + (k * Math.PI) / 5;
    const radius = k % 2 === 0 ? outer : inner;
    polygon.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius]);
  }
  const pixels = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      if (insidePolygon(x + 0.5, y + 0.5, polygon)) {
        pixels[y * size + x] = dx * dx + dy * dy < 1.3 ? 1 : 5;
      }
    }
  }
  return outlinePixels(pixels, size);
}

export function ringPixels(step, size = ART_SIZE) {
  const pixels = new Uint8Array(size * size);
  const cx = size / 2;
  const cy = size / 2;
  const orbit = 4.6;
  const dotRadius = 1.45;
  const trail = [5, 6, 3, 11, 12, 15, 15, 15];
  for (let k = 0; k < 8; k++) {
    const angle = -Math.PI / 2 + (k * Math.PI) / 4;
    const ox = cx + Math.cos(angle) * orbit;
    const oy = cy + Math.sin(angle) * orbit;
    const color = trail[(k - step + 8) % 8];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x + 0.5 - ox;
        const dy = y + 0.5 - oy;
        if (dx * dx + dy * dy <= dotRadius * dotRadius) pixels[y * size + x] = color;
      }
    }
  }
  return outlinePixels(pixels, size);
}

const STAR_FRAMES = [
  { pixels: to32(starPixels(6.9, 2.9)), duration: 180 },
  { pixels: to32(starPixels(5.8, 2.4)), duration: 180 },
];

const RING_FRAMES = Array.from({ length: 8 }, (_, step) => ({
  pixels: to32(ringPixels(step)),
  duration: 70,
}));

export const TEMPLATES = [
  {
    id: 'arrow',
    name: '기본 화살표',
    note: '무난한 흰색 포인터',
    hotspot16: [1, 1],
    frames: [{ pixels: to32(art16(ARROW)), duration: 120 }],
  },
  {
    id: 'heart',
    name: '하트 포인터',
    note: '분홍 하트, 1프레임',
    hotspot16: [7, 7],
    frames: [{ pixels: to32(art16(HEART)), duration: 140 }],
  },
  {
    id: 'paw',
    name: '고양이 발바닥',
    note: '발바닥 모양 포인터',
    hotspot16: [7, 10],
    frames: [{ pixels: to32(art16(PAW)), duration: 120 }],
  },
  {
    id: 'star',
    name: '반짝 별',
    note: '작아졌다 커지는 별',
    hotspot16: [7, 7],
    frames: STAR_FRAMES,
  },
  {
    id: 'ring',
    name: '로딩 링',
    note: '8프레임 회전 로딩',
    hotspot16: [7, 7],
    frames: RING_FRAMES,
  },
];

export function getTemplate(id) {
  return TEMPLATES.find((template) => template.id === id) ?? null;
}

export function instantiateTemplate(template, size) {
  if (!isSupportedSize(size)) throw new Error('지원하지 않는 크기예요.');
  const scale = size / ART_SIZE;
  const hotspot = clampHotspot(
    Math.round(template.hotspot16[0] * scale),
    Math.round(template.hotspot16[1] * scale),
    size,
  );
  return {
    name: template.name,
    size,
    hotspot,
    frames: template.frames.map((frame) => ({
      pixels: scaleFrame(frame.pixels, 32, size),
      duration: frame.duration,
    })),
  };
}
