// Pure QR Code encoder (byte mode, versions 1-40, EC levels L/M/Q/H).
// No dependencies, no network. Written from the ISO/IEC 18004 specification.

export const ECC_PER_BLOCK = {
  L: [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  M: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  Q: [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  H: [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
};

export const NUM_BLOCKS = {
  L: [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  M: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  Q: [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  H: [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
};

export const EC_LEVELS = ['L', 'M', 'Q', 'H'];
export const FORMAT_BITS = { L: 1, M: 0, Q: 3, H: 2 };

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
}

function gfMul(a, b) {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGenerator(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data, gen) {
  const res = new Array(gen.length - 1).fill(0);
  for (const b of data) {
    const factor = b ^ res.shift();
    res.push(0);
    for (let i = 0; i < res.length; i++) res[i] ^= gfMul(gen[i + 1], factor);
  }
  return res;
}

function numRawDataModules(ver) {
  let result = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const numAlign = Math.floor(ver / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (ver >= 7) result -= 36;
  }
  return result;
}

export function rawCodewords(ver) {
  return Math.floor(numRawDataModules(ver) / 8);
}

export function dataCodewords(ver, ecc) {
  return rawCodewords(ver) - ECC_PER_BLOCK[ecc][ver] * NUM_BLOCKS[ecc][ver];
}

export function byteCapacity(ecc, ver) {
  const cap = dataCodewords(ver, ecc) * 8;
  const countBits = ver >= 10 ? 16 : 8;
  return Math.max(0, Math.floor((cap - 4 - countBits) / 8));
}

export function maxPayloadBytes(ecc = 'M') {
  return byteCapacity(ecc, 40);
}

export function minVersionFor(bytes, ecc) {
  for (let v = 1; v <= 40; v++) {
    if (dataCodewords(v, ecc) * 8 >= 4 + (v >= 10 ? 16 : 8) + bytes * 8) return v;
  }
  return 0;
}

export function alignmentPositions(ver) {
  if (ver === 1) return [];
  const numAlign = Math.floor(ver / 7) + 2;
  const size = ver * 4 + 17;
  const step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (numAlign * 2 - 2)) * 2;
  const result = [6];
  for (let pos = size - 7; result.length < numAlign; pos -= step) result.splice(1, 0, pos);
  return result;
}

export function formatBits(ecc, mask) {
  const data = (FORMAT_BITS[ecc] << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}

export function versionBits(ver) {
  let rem = ver;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (ver << 12) | rem;
}

function getBit(x, i) {
  return (x >>> i) & 1;
}

function appendBits(arr, val, len) {
  for (let i = len - 1; i >= 0; i--) arr.push((val >>> i) & 1);
}

function buildCodewords(bytes, version, ecc) {
  const capBits = dataCodewords(version, ecc) * 8;
  const bits = [];
  appendBits(bits, 4, 4);
  appendBits(bits, bytes.length, version >= 10 ? 16 : 8);
  for (const b of bytes) appendBits(bits, b, 8);
  for (let i = 0; i < 4 && bits.length < capBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    data.push(b);
  }
  for (let p = 0; data.length < capBits / 8; p ^= 1) data.push(p === 0 ? 0xec : 0x11);

  const numBlocks = NUM_BLOCKS[ecc][version];
  const blockEccLen = ECC_PER_BLOCK[ecc][version];
  const raw = rawCodewords(version);
  const numShort = numBlocks - (raw % numBlocks);
  const shortLen = Math.floor(raw / numBlocks);
  const blocks = [];
  let k = 0;
  for (let i = 0; i < numBlocks; i++) {
    const datLen = shortLen - blockEccLen + (i < numShort ? 0 : 1);
    const dat = data.slice(k, k + datLen);
    k += datLen;
    const block = dat.concat(rsRemainder(dat, rsGenerator(blockEccLen)));
    if (i < numShort) block.splice(datLen, 0, 0);
    blocks.push(block);
  }
  const result = [];
  const skip = shortLen - blockEccLen;
  for (let i = 0; i <= shortLen; i++) {
    for (let j = 0; j < numBlocks; j++) {
      if (i !== skip || j >= numShort) result.push(blocks[j][i]);
    }
  }
  return result;
}

function drawFinder(m, size, cx, cy) {
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || x >= size || y < 0 || y >= size) continue;
      const dist = Math.max(Math.abs(dx), Math.abs(dy));
      m.setFn(x, y, dist !== 2 && dist !== 4);
    }
  }
}

function drawAlignment(m, cx, cy) {
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      m.setFn(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
}

function drawFormat(m, ecc, mask) {
  const bits = formatBits(ecc, mask);
  const size = m.size;
  for (let i = 0; i <= 5; i++) m.setFn(8, i, getBit(bits, i));
  m.setFn(8, 7, getBit(bits, 6));
  m.setFn(8, 8, getBit(bits, 7));
  m.setFn(7, 8, getBit(bits, 8));
  for (let i = 9; i < 15; i++) m.setFn(14 - i, 8, getBit(bits, i));
  for (let i = 0; i < 8; i++) m.setFn(size - 1 - i, 8, getBit(bits, i));
  for (let i = 8; i < 15; i++) m.setFn(8, size - 15 + i, getBit(bits, i));
  m.setFn(8, size - 8, true);
}

function drawVersion(m, ver) {
  if (ver < 7) return;
  const bits = versionBits(ver);
  for (let i = 0; i < 18; i++) {
    const a = m.size - 11 + (i % 3);
    const b = Math.floor(i / 3);
    m.setFn(a, b, getBit(bits, i));
    m.setFn(b, a, getBit(bits, i));
  }
}

function maskBit(mask, x, y) {
  switch (mask) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
    case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    default: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
  }
}

function applyMask(m, mask) {
  const { size, modules, isFn } = m;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!isFn[y * size + x] && maskBit(mask, x, y)) modules[y * size + x] ^= 1;
    }
  }
}

function penaltyScore(m) {
  const { size, modules: mod } = m;
  let score = 0;
  const at = (x, y) => mod[y * size + x];
  for (let pass = 0; pass < 2; pass++) {
    for (let a = 0; a < size; a++) {
      let runColor = 0;
      let runLen = 0;
      const history = [];
      for (let b = 0; b < size; b++) {
        const c = pass === 0 ? at(b, a) : at(a, b);
        history.push(c);
        if (history.length > 11) history.shift();
        if (c === runColor) {
          runLen++;
          if (runLen === 5) score += 3;
          else if (runLen > 5) score += 1;
        } else {
          runColor = c;
          runLen = 1;
        }
        if (history.length === 11) {
          const s = history.join('');
          if (s === '00001011101' || s === '10111010000') score += 40;
        }
      }
    }
  }
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const c = at(x, y);
      if (c === at(x + 1, y) && c === at(x, y + 1) && c === at(x + 1, y + 1)) score += 3;
    }
  }
  let dark = 0;
  for (let i = 0; i < mod.length; i++) dark += mod[i];
  const total = size * size;
  const k = Math.floor(Math.abs(dark * 100 / total - 50) / 5);
  return score + k * 10;
}

function makeMatrix(size) {
  const modules = new Uint8Array(size * size);
  const isFn = new Uint8Array(size * size);
  return {
    size,
    modules,
    isFn,
    setFn(x, y, dark) {
      if (x < 0 || x >= size || y < 0 || y >= size) return;
      modules[y * size + x] = dark ? 1 : 0;
      isFn[y * size + x] = 1;
    },
  };
}

export function encodeQR(text, opts = {}) {
  const ecc = String(opts.ecc || 'M').toUpperCase();
  if (!EC_LEVELS.includes(ecc)) throw new Error('지원하지 않는 오류 정정 레벨입니다.');
  const bytes = text instanceof Uint8Array ? text : new TextEncoder().encode(String(text));
  if (bytes.length === 0) throw new Error('QR로 만들 내용이 비어 있습니다.');
  const version = minVersionFor(bytes.length, ecc);
  if (!version) {
    throw new Error(`내용이 너무 깁니다. ${ecc} 레벨 최대 ${maxPayloadBytes(ecc)}바이트까지 넣을 수 있습니다.`);
  }
  const codewords = buildCodewords(bytes, version, ecc);
  const size = version * 4 + 17;
  const m = makeMatrix(size);
  for (let i = 0; i < size; i++) {
    m.setFn(6, i, i % 2 === 0);
    m.setFn(i, 6, i % 2 === 0);
  }
  drawFinder(m, size, 3, 3);
  drawFinder(m, size, size - 4, 3);
  drawFinder(m, size, 3, size - 4);
  const align = alignmentPositions(version);
  for (let i = 0; i < align.length; i++) {
    for (let j = 0; j < align.length; j++) {
      const corner =
        (i === 0 && j === 0) ||
        (i === 0 && j === align.length - 1) ||
        (i === align.length - 1 && j === 0);
      if (!corner) drawAlignment(m, align[i], align[j]);
    }
  }
  drawFormat(m, ecc, 0);
  drawVersion(m, version);

  let bitIndex = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!m.isFn[y * size + x] && bitIndex < codewords.length * 8) {
          m.modules[y * size + x] = getBit(codewords[bitIndex >>> 3], 7 - (bitIndex & 7));
          bitIndex++;
        }
      }
    }
  }

  let bestMask = opts.mask;
  if (bestMask == null) {
    let bestPenalty = Infinity;
    for (let mask = 0; mask < 8; mask++) {
      applyMask(m, mask);
      const p = penaltyScore(m);
      if (p < bestPenalty) {
        bestPenalty = p;
        bestMask = mask;
      }
      applyMask(m, mask);
    }
  }
  applyMask(m, bestMask);
  drawFormat(m, ecc, bestMask);

  return {
    version,
    ecc,
    mask: bestMask,
    size,
    modules: m.modules,
    bytes: bytes.length,
    text: String(text),
    capacity: byteCapacity(ecc, version),
  };
}

export function qrMatrixRows(qr) {
  const rows = [];
  for (let y = 0; y < qr.size; y++) rows.push(qr.modules.subarray(y * qr.size, (y + 1) * qr.size));
  return rows;
}
