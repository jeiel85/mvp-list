import { PALETTE, frameToRgba, clampDuration, clampHotspot, isSupportedSize, MAX_FRAMES } from './logic.js';

const ascii = (text) => Array.from(text, (ch) => ch.charCodeAt(0));
const u16 = (n) => [n & 255, (n >>> 8) & 255];
const u32 = (n) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const u32be = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

function concatBytes(parts) {
  let total = 0;
  for (const part of parts) total += part.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function checkFrame(pixels, size) {
  if (!isSupportedSize(size) && !(Number.isInteger(size) && size > 0 && size < 256)) {
    throw new Error('커서 크기는 1~255픽셀이어야 해요.');
  }
  if (!pixels || pixels.length !== size * size) throw new Error('프레임 데이터 길이가 맞지 않아요.');
}

function paletteEntry(value, palette) {
  if (value === 0) return null;
  const entry = palette[value];
  if (!entry) throw new Error('팔레트에 없는 색상이에요.');
  return entry;
}

export function encodeCur(pixels, size, hotspot, palette = PALETTE) {
  checkFrame(pixels, size);
  const hs = clampHotspot(hotspot?.x, hotspot?.y, size);
  const xor = [];
  const and = [];
  const rowBytes = Math.ceil(size / 32) * 4;

  for (let y = size - 1; y >= 0; y--) {
    for (let x = 0; x < size; x++) {
      const entry = paletteEntry(pixels[y * size + x], palette);
      if (entry) xor.push(entry.rgb[2], entry.rgb[1], entry.rgb[0], 255);
      else xor.push(0, 0, 0, 0);
    }
    const bits = new Array(rowBytes).fill(0);
    for (let x = 0; x < size; x++) {
      if (pixels[y * size + x] === 0) bits[x >> 3] |= 0x80 >> (x & 7);
    }
    and.push(...bits);
  }

  const imageSize = 40 + xor.length + and.length;
  const header = [
    ...u32(40),
    ...u32(size),
    ...u32(size * 2),
    ...u16(1),
    ...u16(32),
    ...u32(0),
    ...u32(xor.length + and.length),
    ...u32(0),
    ...u32(0),
    ...u32(0),
    ...u32(0),
  ];

  const directory = [...u16(0), ...u16(2), ...u16(1)];
  const entry = [
    size >= 256 ? 0 : size,
    size >= 256 ? 0 : size,
    0,
    0,
    ...u16(hs.x),
    ...u16(hs.y),
    ...u32(imageSize),
    ...u32(22),
  ];

  return concatBytes([Uint8Array.from(directory), Uint8Array.from(entry), Uint8Array.from(header), Uint8Array.from(xor), Uint8Array.from(and)]);
}

export function msToJiffies(ms) {
  return Math.min(65535, Math.max(1, Math.round((clampDuration(ms) * 60) / 1000)));
}

function riffChunk(id, data) {
  const pad = data.length % 2 === 1 ? [0] : [];
  return Uint8Array.from([...ascii(id), ...u32(data.length), ...data, ...pad]);
}

export function encodeAni(frames, size, hotspot, palette = PALETTE) {
  if (!Array.isArray(frames) || frames.length === 0) throw new Error('내보낼 프레임이 없어요.');
  if (frames.length > MAX_FRAMES) throw new Error(`프레임은 최대 ${MAX_FRAMES}개까지 내보낼 수 있어요.`);

  const iconChunks = frames.map((frame) => {
    const cur = encodeCur(frame.pixels, size, hotspot, palette);
    return riffChunk('icon', Array.from(cur));
  });

  const anih = [
    ...u32(36),
    ...u32(frames.length),
    ...u32(frames.length),
    ...u32(size),
    ...u32(size),
    ...u32(32),
    ...u32(1),
    ...u32(10),
    ...u32(1),
  ];
  const rate = frames.flatMap((frame) => u32(msToJiffies(frame.duration)));

  const anihChunk = riffChunk('anih', anih);
  const rateChunk = riffChunk('rate', rate);
  const listPayload = [...ascii('fram'), ...iconChunks.flatMap((chunk) => Array.from(chunk))];
  const listChunk = riffChunk('LIST', listPayload);

  const body = concatBytes([Uint8Array.from(ascii('ACON')), anihChunk, rateChunk, listChunk]);
  return concatBytes([Uint8Array.from(ascii('RIFF')), Uint8Array.from(u32(body.length)), body]);
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes, start = 0, end = bytes.length) {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function adler32(bytes) {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

export function zlibStore(raw) {
  const src = raw instanceof Uint8Array ? raw : Uint8Array.from(raw);
  const out = [0x78, 0x01];
  let offset = 0;
  do {
    const len = Math.min(65535, src.length - offset);
    const isFinal = offset + len >= src.length;
    out.push(isFinal ? 1 : 0, len & 255, (len >>> 8) & 255, (~len) & 255, ((~len) >>> 8) & 255);
    for (let i = 0; i < len; i++) out.push(src[offset + i]);
    offset += len;
  } while (offset < src.length);
  const checksum = adler32(src);
  out.push((checksum >>> 24) & 255, (checksum >>> 16) & 255, (checksum >>> 8) & 255, checksum & 255);
  return Uint8Array.from(out);
}

function pngChunk(type, data) {
  const body = Uint8Array.from([...ascii(type), ...data]);
  return concatBytes([Uint8Array.from(u32be(data.length)), body, Uint8Array.from(u32be(crc32(body)))]);
}

export function encodePng(width, height, rgba) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new Error('PNG 크기가 올바르지 않아요.');
  }
  const px = rgba instanceof Uint8Array ? rgba : Uint8Array.from(rgba);
  if (px.length !== width * height * 4) throw new Error('RGBA 데이터 길이가 크기와 맞지 않아요.');

  const stride = width * 4;
  const raw = new Uint8Array(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    const target = y * (stride + 1);
    raw[target] = 0;
    raw.set(px.subarray(y * stride, (y + 1) * stride), target + 1);
  }

  const signature = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = [...u32be(width), ...u32be(height), 8, 6, 0, 0, 0];
  const idat = Array.from(zlibStore(raw));
  return concatBytes([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', []),
  ]);
}

export function buildSpriteSheet(frames, size, palette = PALETTE) {
  if (!Array.isArray(frames) || frames.length === 0) throw new Error('내보낼 프레임이 없어요.');
  const width = size * frames.length;
  const height = size;
  const rgba = new Uint8Array(width * height * 4);
  frames.forEach((frame, index) => {
    if (frame.pixels.length !== size * size) throw new Error('프레임 데이터 길이가 맞지 않아요.');
    const px = frameToRgba(frame.pixels, palette);
    for (let y = 0; y < size; y++) {
      const target = (y * width + index * size) * 4;
      rgba.set(px.subarray(y * size * 4, (y + 1) * size * 4), target);
    }
  });
  return { width, height, rgba };
}

export function encodeSpriteSheet(frames, size, palette = PALETTE) {
  const { width, height, rgba } = buildSpriteSheet(frames, size, palette);
  return encodePng(width, height, rgba);
}
