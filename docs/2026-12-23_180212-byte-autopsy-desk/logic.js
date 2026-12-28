// 바이트 해부대 — 순수 로직 모듈 (DOM, 네트워크, 저장소 접근 없음)

const encoder = new TextEncoder();

export const MAX_ANALYZE_BYTES = 16 * 1024 * 1024;
export const EMBED_SCAN_BYTES = 2 * 1024 * 1024;
export const MAX_EMBED_MATCHES = 64;
export const MAX_SEARCH_MATCHES = 5000;

// 내장 시그니처. carve:false 인 항목은 임베드(내부) 스캔에서 제외한다.
export const SIGNATURES = [
  { id: 'png', name: 'PNG 이미지', category: '이미지', hex: '89504E470D0A1A0A', exts: ['png'], note: '8바이트 PNG 서명' },
  { id: 'jpg', name: 'JPEG 이미지', category: '이미지', hex: 'FFD8FF', exts: ['jpg', 'jpeg', 'jpe', 'jfif'], note: 'SOI 마커로 시작' },
  { id: 'gif', name: 'GIF 이미지', category: '이미지', hex: '47494638', exts: ['gif'], note: 'GIF87a / GIF89a' },
  { id: 'bmp', name: 'BMP 이미지', category: '이미지', hex: '424D', exts: ['bmp'], note: '"BM" 2바이트', carve: false },
  { id: 'ico', name: 'ICO 아이콘', category: '이미지', hex: '00000100', exts: ['ico'], note: '아이콘 디렉터리', carve: false },
  { id: 'pdf', name: 'PDF 문서', category: '문서', hex: '255044462D', exts: ['pdf'], note: '"%PDF-"' },
  { id: 'zip', name: 'ZIP 아카이브', category: '아카이브', hex: '504B0304', exts: ['zip', 'docx', 'xlsx', 'pptx', 'odt', 'jar', 'apk', 'epub', 'whl'], note: '로컬 파일 헤더 PK\\x03\\x04' },
  { id: 'zip-eocd', name: 'ZIP 중앙 디렉터리 끝', category: '아카이브', hex: '504B0506', exts: [], note: 'EOCD 레코드 PK\\x05\\x06' },
  { id: 'gzip', name: 'GZIP 압축', category: '아카이브', hex: '1F8B08', exts: ['gz', 'tgz'], note: '1F 8B 08' },
  { id: '7z', name: '7-Zip 아카이브', category: '아카이브', hex: '377ABCAF271C', exts: ['7z'], note: '7z 서명' },
  { id: 'rar', name: 'RAR 아카이브', category: '아카이브', hex: '526172211A07', exts: ['rar'], note: 'RAR4 / RAR5 공통 머리' },
  { id: 'elf', name: 'ELF 실행 파일', category: '실행', hex: '7F454C46', exts: ['elf', 'so', 'o'], note: '리눅스 실행·오브젝트' },
  { id: 'mz', name: 'MZ (DOS/PE 실행 파일)', category: '실행', hex: '4D5A', exts: ['exe', 'dll', 'sys', 'scr', 'ocx'], note: '"MZ" 머리 (PE는 내부에 PE\\0\\0)' , carve: false },
  { id: 'wasm', name: 'WebAssembly 모듈', category: '실행', hex: '0061736D', exts: ['wasm'], note: '\\0asm 버전 1' },
  { id: 'sqlite', name: 'SQLite 데이터베이스', category: '데이터', hex: '53514C69746520666F726D6174203300', exts: ['sqlite', 'sqlite3', 'db'], note: '"SQLite format 3\\0"' },
  { id: 'cafebabe', name: 'Java 클래스 / Mach-O 유니버설', category: '실행', hex: 'CAFEBABE', exts: ['class'], note: '두 형식이 같은 매직을 씀' },
  { id: 'macho64', name: 'Mach-O 64비트', category: '실행', hex: 'CFFAEDFE', exts: ['macho', 'dylib'], note: '리틀 엔디언 Mach-O' },
  { id: 'macho32', name: 'Mach-O 32비트', category: '실행', hex: 'CEFAEDFE', exts: ['macho', 'dylib'], note: '리틀 엔디언 Mach-O' },
  { id: 'riff', name: 'RIFF 컨테이너', category: '미디어', hex: '52494646', exts: ['wav', 'avi', 'webp'], note: 'WAV / AVI / WebP' },
  { id: 'ogg', name: 'Ogg 미디어', category: '미디어', hex: '4F676753', exts: ['ogg', 'oga', 'ogv', 'opus'], note: '"OggS"' },
  { id: 'flac', name: 'FLAC 오디오', category: '미디어', hex: '664C6143', exts: ['flac'], note: '"fLaC"' },
  { id: 'id3', name: 'MP3 (ID3 태그)', category: '미디어', hex: '494433', exts: ['mp3'], note: '"ID3"' },
  { id: 'ebml', name: 'EBML (WebM / Matroska)', category: '미디어', hex: '1A45DFA3', exts: ['webm', 'mkv', 'mka'], note: 'EBML 머리' },
  { id: 'woff', name: 'WOFF 폰트', category: '폰트', hex: '774F4646', exts: ['woff'], note: '"wOFF"' },
  { id: 'woff2', name: 'WOFF2 폰트', category: '폰트', hex: '774F4632', exts: ['woff2'], note: '"wOF2"' },
  { id: 'zstd', name: 'Zstandard 압축', category: '아카이브', hex: '28B52FFD', exts: ['zst'], note: 'Zstd 프레임 매직' },
  { id: 'lz4', name: 'LZ4 프레임', category: '아카이브', hex: '04224D18', exts: ['lz4'], note: 'LZ4 프레임 매직' },
  { id: 'pcap', name: 'PCAP 캡처', category: '네트워크', hex: 'D4C3B2A1', exts: ['pcap'], note: '고전 PCAP (리틀 엔디언)' },
  { id: 'pcapng', name: 'PCAPNG 캡처', category: '네트워크', hex: '0A0D0D0A', exts: ['pcapng'], note: '블록 섹션 헤더' },
  { id: 'tar', name: 'TAR 아카이브', category: '아카이브', hex: '7573746172', offset: 257, exts: ['tar'], note: '257바이트 위치의 "ustar"', carve: false },
  { id: 'utf8bom', name: 'UTF-8 BOM 텍스트', category: '텍스트', hex: 'EFBBBF', exts: ['txt', 'csv', 'json', 'md', 'html', 'css', 'js'], note: 'BOM EF BB BF', carve: false },
  { id: 'utf16le', name: 'UTF-16 LE BOM 텍스트', category: '텍스트', hex: 'FFFE', exts: ['txt'], note: 'BOM FF FE', carve: false },
  { id: 'utf16be', name: 'UTF-16 BE BOM 텍스트', category: '텍스트', hex: 'FEFF', exts: ['txt'], note: 'BOM FE FF', carve: false },
];

export function hexToBytes(hex) {
  const clean = String(hex).replace(/\s+/g, '');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function bytesToHex(bytes, sep = ' ') {
  const parts = [];
  for (let i = 0; i < bytes.length; i++) parts.push(bytes[i].toString(16).padStart(2, '0').toUpperCase());
  return parts.join(sep);
}

export function toHex(n, width = 8) {
  return (n >>> 0).toString(16).toUpperCase().padStart(width, '0');
}

function bytesEqualAt(bytes, offset, sig, startIndex = 0) {
  if (offset < 0 || offset + sig.length > bytes.length) return false;
  for (let i = 0; i < sig.length; i++) if (bytes[offset + i] !== sig[i]) return false;
  return true;
}

const COMPILED = SIGNATURES.map((sig) => ({ sig, bytes: hexToBytes(sig.hex), offset: sig.offset || 0 }));

// 파일 머리(시그니처에 정의된 위치)에서 일치하는 시그니처들
export function detectHeader(bytes, signatures = COMPILED) {
  const hits = [];
  for (const entry of signatures) {
    const { sig, bytes: pattern, offset } = entry.sig ? entry : { sig: entry, bytes: hexToBytes(entry.hex), offset: entry.offset || 0 };
    if (bytesEqualAt(bytes, offset, pattern)) hits.push({ sig, offset });
  }
  return hits;
}

// 파일 내부(임베드)에 숨은 시그니처 스캔. 앞 EMBED_SCAN_BYTES(기본 2MB)만 훑는다.
export function findEmbeddedSignatures(bytes, signatures = COMPILED, { limit = MAX_EMBED_MATCHES, maxScan = EMBED_SCAN_BYTES } = {}) {
  const scanLen = Math.min(bytes.length, maxScan);
  const byFirst = new Map();
  for (const entry of signatures) {
    const { sig, bytes: pattern } = entry.sig ? entry : { sig: entry, bytes: hexToBytes(entry.hex) };
    if ((sig.offset || 0) !== 0 || sig.carve === false || !pattern.length) continue;
    if (!byFirst.has(pattern[0])) byFirst.set(pattern[0], []);
    byFirst.get(pattern[0]).push({ sig, pattern });
  }
  const matches = [];
  for (let i = 0; i < scanLen && matches.length < limit; i++) {
    const cands = byFirst.get(bytes[i]);
    if (!cands) continue;
    for (const { sig, pattern } of cands) {
      if (i + pattern.length > bytes.length) continue;
      let ok = true;
      for (let j = 1; j < pattern.length; j++) if (bytes[i + j] !== pattern[j]) { ok = false; break; }
      if (ok) {
        matches.push({ offset: i, sig });
        if (matches.length >= limit) break;
      }
    }
  }
  return matches;
}

export function guessExtension(name) {
  const base = String(name || '').toLowerCase();
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot + 1).replace(/[^a-z0-9]/g, '');
}

export function extensionVerdict(ext, headerHits) {
  const hits = headerHits || [];
  if (!ext) {
    return { status: 'unknown', label: '확장자 없음', detail: '파일 이름에 확장자가 없어 시그니처만으로 판단했습니다.' };
  }
  if (!hits.length) {
    return { status: 'unknown', label: '헤더 미확인', detail: `.${ext} 확장자이지만 내장 시그니처와 일치하는 머리가 없습니다.` };
  }
  const exts = new Set();
  for (const h of hits) for (const e of h.sig.exts || []) exts.add(e);
  if (exts.size === 0 || exts.has(ext)) {
    return { status: 'match', label: '확장자와 헤더 일치', detail: `.${ext} 확장자와 머리 시그니처가 맞습니다.` };
  }
  return { status: 'mismatch', label: '확장자와 헤더 불일치', detail: `.${ext} 확장자인데 실제 머리는 '${hits[0].sig.name}'입니다. 위장 파일일 수 있습니다.` };
}

export function limitBytes(bytes, max = MAX_ANALYZE_BYTES) {
  const originalSize = bytes.length;
  if (originalSize <= max) return { bytes, truncated: false, originalSize };
  return { bytes: bytes.subarray(0, max), truncated: true, originalSize };
}

// 같은 파일인지 구분하기 위한 짧은 지문: 크기 + 앞 24바이트 + 뒤 12바이트
export function fingerprint(bytes, totalSize = bytes.length) {
  const head = bytes.subarray(0, 24);
  const midStart = Math.max(0, Math.floor(bytes.length / 2) - 8);
  const middle = bytes.subarray(midStart, midStart + 16);
  const tail = bytes.length > 12 ? bytes.subarray(bytes.length - 12) : new Uint8Array(0);
  return `${totalSize}:${bytesToHex(head, '')}:${bytesToHex(middle, '')}:${bytesToHex(tail, '')}`;
}

export function shortFingerprint(fp) {
  const hash = String(fp).split(':').slice(1).join('');
  return hash ? hash.slice(0, 16).toUpperCase() : '—';
}

// ---------- 엔트로피 / 빈도 ----------

const ENTROPY_STOPS = [
  [0.0, [30, 41, 66]],
  [0.25, [32, 96, 120]],
  [0.5, [38, 166, 154]],
  [0.72, [216, 195, 74]],
  [0.88, [240, 138, 60]],
  [1.0, [229, 72, 77]],
];

const FREQ_STOPS = [
  [0.0, [20, 26, 41]],
  [0.35, [29, 90, 120]],
  [0.7, [47, 168, 160]],
  [1.0, [242, 209, 107]],
];

function mixColor(stops, t) {
  const x = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));
  let a = stops[0];
  let b = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i++) {
    if (x >= stops[i][0] && x <= stops[i + 1][0]) { a = stops[i]; b = stops[i + 1]; break; }
  }
  const span = b[0] - a[0] || 1;
  const k = (x - a[0]) / span;
  const c = a[1].map((v, i) => Math.round(v + (b[1][i] - v) * k));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}

export function entropyColor(entropy) {
  return mixColor(ENTROPY_STOPS, (Number(entropy) || 0) / 8);
}

export function frequencyColor(ratio) {
  return mixColor(FREQ_STOPS, Number(ratio) || 0);
}

export function shannonEntropy(bytes, start = 0, end = bytes.length) {
  const from = Math.max(0, start);
  const to = Math.min(bytes.length, end);
  const n = to - from;
  if (n <= 0) return 0;
  const counts = new Uint32Array(256);
  for (let i = from; i < to; i++) counts[bytes[i]]++;
  let h = 0;
  for (let i = 0; i < 256; i++) {
    const c = counts[i];
    if (!c) continue;
    const p = c / n;
    h -= p * Math.log2(p);
  }
  return h;
}

export function classifyEntropy(entropy) {
  if (entropy >= 7.2) return { key: 'high', label: '압축·암호화 의심' };
  if (entropy >= 5.0) return { key: 'mid', label: '코드·혼합 데이터' };
  if (entropy >= 1.2) return { key: 'low', label: '텍스트·구조 데이터' };
  return { key: 'zero', label: '여백·패딩' };
}

export function entropyProfile(bytes, maxBlocks = 128, minBlockSize = 512) {
  const n = bytes.length;
  if (!n) return { blockSize: 0, blocks: [], avg: 0, max: 0 };
  let blockSize = Math.ceil(n / maxBlocks);
  blockSize = Math.max(minBlockSize, Math.ceil(blockSize / 16) * 16);
  const blocks = [];
  let weighted = 0;
  let weight = 0;
  let max = 0;
  for (let off = 0; off < n; off += blockSize) {
    const end = Math.min(n, off + blockSize);
    const e = shannonEntropy(bytes, off, end);
    const c = classifyEntropy(e);
    const len = end - off;
    blocks.push({ offset: off, length: len, entropy: e, key: c.key, label: c.label });
    weighted += e * len;
    weight += len;
    if (e > max) max = e;
  }
  return { blockSize, blocks, avg: weight ? weighted / weight : 0, max };
}

function mergeRegions(blocks, predicate) {
  const regions = [];
  let cur = null;
  for (const b of blocks) {
    if (predicate(b)) {
      if (cur) { cur.end = b.offset + b.length; }
      else cur = { start: b.offset, end: b.offset + b.length };
    } else if (cur) {
      regions.push({ offset: cur.start, length: cur.end - cur.start });
      cur = null;
    }
  }
  if (cur) regions.push({ offset: cur.start, length: cur.end - cur.start });
  return regions;
}

export function summarizeEntropy(profile) {
  const blocks = profile.blocks || [];
  const total = blocks.reduce((s, b) => s + b.length, 0);
  const highRegions = mergeRegions(blocks, (b) => b.key === 'high').sort((a, b) => b.length - a.length).slice(0, 4);
  const padRegions = mergeRegions(blocks, (b) => b.key === 'zero').sort((a, b) => b.length - a.length).slice(0, 4);
  const sumLen = (rs) => rs.reduce((s, r) => s + r.length, 0);
  return {
    avg: profile.avg || 0,
    max: profile.max || 0,
    blockSize: profile.blockSize || 0,
    highRegions,
    padRegions,
    highRatio: total ? sumLen(highRegions) / total : 0,
    padRatio: total ? sumLen(padRegions) / total : 0,
  };
}

export function byteFrequency(bytes) {
  const counts = new Uint32Array(256);
  for (let i = 0; i < bytes.length; i++) counts[bytes[i]]++;
  let max = 0;
  for (let i = 0; i < 256; i++) if (counts[i] > max) max = counts[i];
  return { counts, max, total: bytes.length };
}

export function topBytes(freq, limit = 6) {
  const out = [];
  for (let i = 0; i < 256; i++) if (freq.counts[i] > 0) out.push({ byte: i, count: freq.counts[i] });
  out.sort((a, b) => b.count - a.count || a.byte - b.byte);
  return out.slice(0, limit).map((x) => ({ ...x, ratio: freq.total ? x.count / freq.total : 0 }));
}

export function toAscii(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) {
    const c = bytes[i];
    s += c >= 0x20 && c <= 0x7e ? String.fromCharCode(c) : '.';
  }
  return s;
}

export function describeSelection(bytes, offset, length, maxBytes = 64) {
  if (!bytes || !bytes.length) return null;
  const start = Math.max(0, Math.min(bytes.length - 1, offset | 0));
  const len = Math.max(1, Math.min(bytes.length - start, length | 0));
  const shown = Math.min(len, maxBytes);
  const head = bytes.subarray(start, start + shown);
  const result = {
    offset: start, length: len, shown,
    hex: bytesToHex(head, ' '), ascii: toAscii(head),
    u8: bytes[start], i8: bytes[start] > 127 ? bytes[start] - 256 : bytes[start],
    u16: null, i16: null, u32: null, i32: null, f32: null,
  };
  const dv = new DataView(bytes.buffer, bytes.byteOffset + start, len);
  if (len >= 2) { result.u16 = dv.getUint16(0, true); result.i16 = dv.getInt16(0, true); }
  if (len >= 4) { result.u32 = dv.getUint32(0, true); result.i32 = dv.getInt32(0, true); result.f32 = dv.getFloat32(0, true); }
  return result;
}

// ---------- 문자열 추출 ----------

export function extractStrings(bytes, { minLength = 4, limit = 4000, maxTextLength = 4000 } = {}) {
  const items = [];
  let total = 0;
  let start = -1;
  let runLength = 0;
  let codes = [];
  const flush = () => {
    if (runLength >= minLength) {
      total++;
      if (items.length < limit) {
        let text = '';
        for (let i = 0; i < codes.length; i += 4096) text += String.fromCharCode(...codes.slice(i, i + 4096));
        if (runLength > codes.length) text += '…';
        items.push({ offset: start, length: runLength, text });
      }
    }
    codes = [];
    runLength = 0;
    start = -1;
  };
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b >= 0x20 && b <= 0x7e) {
      if (start < 0) start = i;
      runLength++;
      if (codes.length < maxTextLength) codes.push(b);
    } else {
      flush();
    }
  }
  flush();
  return { items, total, truncated: total > items.length };
}

// ---------- 검색 ----------

export function parseSearchQuery(query, mode = 'text') {
  const raw = String(query == null ? '' : query);
  if (mode === 'text') {
    if (!raw.length) return { ok: false, error: '검색할 텍스트를 입력하세요.' };
    if (raw.length > 256) return { ok: false, error: '텍스트 검색어는 256자 이하로 입력하세요.' };
    return { ok: true, bytes: encoder.encode(raw), mask: null };
  }
  let clean = raw.trim().replace(/^0x/i, '').replace(/[\s,]+/g, '');
  if (!clean) return { ok: false, error: 'HEX 검색어를 입력하세요. 예: 89 50 4E 47' };
  if (!/^[0-9a-fA-F?]+$/.test(clean)) return { ok: false, error: 'HEX 검색어에는 0-9, A-F, ?만 쓸 수 있습니다.' };
  if (clean.length % 2 !== 0) return { ok: false, error: 'HEX 검색어는 바이트당 2자리여야 합니다. 예: 4D 5A' };
  const byteCount = clean.length / 2;
  if (byteCount > 512) return { ok: false, error: 'HEX 검색어는 512바이트 이하로 입력하세요.' };
  const bytes = new Uint8Array(byteCount);
  const mask = new Uint8Array(byteCount);
  let fixed = 0;
  for (let i = 0; i < byteCount; i++) {
    const pair = clean.slice(i * 2, i * 2 + 2);
    if (pair === '??') { bytes[i] = 0; mask[i] = 0; }
    else { bytes[i] = parseInt(pair, 16); mask[i] = 1; fixed++; }
  }
  if (!fixed) return { ok: false, error: '와일드카드(??)만으로는 검색할 수 없습니다. 바이트를 하나 이상 지정하세요.' };
  return { ok: true, bytes, mask };
}

export function findMatches(bytes, pattern, mask = null, limit = MAX_SEARCH_MATCHES) {
  const offsets = [];
  const m = pattern.length;
  if (!bytes.length || !m || m > bytes.length) return { offsets, total: 0, truncated: false };
  let firstFixed = 0;
  if (mask) {
    firstFixed = -1;
    for (let i = 0; i < m; i++) if (mask[i]) { firstFixed = i; break; }
    if (firstFixed < 0) return { offsets, total: 0, truncated: false };
  }
  let total = 0;
  const last = bytes.length - m;
  for (let i = 0; i <= last; i++) {
    if (bytes[i + firstFixed] !== pattern[firstFixed]) continue;
    let ok = true;
    for (let j = 0; j < m; j++) {
      if (j === firstFixed) continue;
      if (mask && !mask[j]) continue;
      if (bytes[i + j] !== pattern[j]) { ok = false; break; }
    }
    if (ok) {
      total++;
      if (offsets.length < limit) offsets.push(i);
    }
  }
  return { offsets, total, truncated: total > offsets.length };
}

// ---------- 오프셋 입력 파싱 ----------

export function parseOffsetInput(text, total) {
  const raw = String(text == null ? '' : text).trim().replace(/_/g, '');
  if (!raw) return { ok: false, error: '이동할 오프셋을 입력하세요. 예: 1A0 또는 0x1A0' };
  let value;
  if (/^0x[0-9a-f]+$/i.test(raw)) value = parseInt(raw.slice(2), 16);
  else if (/^[0-9a-f]+h$/i.test(raw)) value = parseInt(raw.slice(0, -1), 16);
  else if (/^[0-9]+$/.test(raw)) value = parseInt(raw, 10);
  else if (/^[0-9a-fA-F]+$/.test(raw) && /[a-fA-F]/.test(raw)) value = parseInt(raw, 16);
  else return { ok: false, error: '오프셋은 10진수(예: 256) 또는 16진수(예: 0x100, 1A0)로 입력하세요.' };
  if (!Number.isFinite(value) || value < 0) return { ok: false, error: '0 이상의 오프셋을 입력하세요.' };
  if (!total || value >= total) return { ok: false, error: `오프셋이 파일 범위를 벗어났습니다. (0 ~ ${Math.max(0, total - 1).toLocaleString('ko-KR')})` };
  return { ok: true, offset: value };
}

// ---------- 샘플 파일 ----------

export function createSampleBytes() {
  const chunks = [];
  const pushText = (s) => chunks.push(encoder.encode(s));
  const pushBytes = (arr) => chunks.push(Uint8Array.from(arr));
  let seed = 0x5eed1234;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed >>> 24; };

  pushBytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  pushBytes([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x00, 0x08, 0x02, 0x00, 0x00, 0x00]);
  pushText('[Byte Autopsy sample] synthetic bytes for offline practice.\n');
  pushText('case=2026-1223 operator=night-shift note="no real user data inside"\n');

  const line = 'log 2026-12-23T18:02:12Z level=INFO module=parser state=ok message="chunk aligned"\n';
  const repeats = Math.ceil(3200 / line.length);
  for (let i = 0; i < repeats; i++) pushText(line);
  chunks.push(new Uint8Array(2048));

  pushText('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');

  const noise = new Uint8Array(9000);
  for (let i = 0; i < noise.length; i++) noise[i] = rnd();
  const zipAt = 4000;
  [0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00].forEach((b, i) => { noise[zipAt + i] = b; });
  const name = encoder.encode('secret-notes.txt');
  name.forEach((b, i) => { noise[zipAt + 30 + i] = b; });
  for (let i = 0; i < 64; i++) noise[zipAt + 46 + i] = rnd();
  chunks.push(noise);

  pushText('\nPK');
  pushBytes([0x05, 0x06]);
  pushBytes(new Array(18).fill(0));
  pushText('END OF SAMPLE\n');
  pushBytes([0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);

  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) { out.set(c, pos); pos += c.length; }
  return out;
}
