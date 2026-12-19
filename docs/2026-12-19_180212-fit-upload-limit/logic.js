export const MB = 1024 * 1024;
export const MAX_FILES = 30;
export const MIN_TARGET = 50 * 1024;
export const MAX_TARGET = 500 * MB;

export const PRESETS = [
  { id: 'web2', label: '웹 업로드 2MB', short: '2MB', bytes: 2 * MB },
  { id: 'job5', label: '입사 지원 5MB', short: '5MB', bytes: 5 * MB },
  { id: 'mail10', label: '이메일 10MB', short: '10MB', bytes: 10 * MB },
  { id: 'task20', label: '과제 제출 20MB', short: '20MB', bytes: 20 * MB },
  { id: 'none', label: '제한 없음', short: '없음', bytes: null },
];

export const DEFAULT_SETTINGS = {
  presetId: 'web2',
  quality: 82,
  scale: 100,
  customInput: '',
};

export function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function extOf(name) {
  const base = String(name || '').toLowerCase();
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot + 1);
}

export function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n < 1024) return `${Math.round(n)}B`;
  const units = ['KB', 'MB', 'GB'];
  let value = n;
  let i = -1;
  do {
    value /= 1024;
    i++;
  } while (value >= 1024 && i < units.length - 1);
  const rounded = value >= 100 ? Math.round(value) : value >= 10 ? Math.round(value * 10) / 10 : Math.round(value * 100) / 100;
  return `${rounded}${units[i]}`;
}

export function parseSizeInput(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return { ok: false, error: '목표 용량을 입력해 주세요.' };
  const compact = raw.replace(/[\s,]/g, '').toLowerCase();
  const m = compact.match(/^(\d+(?:\.\d+)?)(mb|kb|gb)?$/);
  if (!m) return { ok: false, error: '숫자로 입력해 주세요. 예: 3 또는 500KB' };
  const value = Number(m[1]);
  const unit = m[2] || 'mb';
  const mult = unit === 'kb' ? 1024 : unit === 'gb' ? 1024 * MB : MB;
  const bytes = Math.round(value * mult);
  if (!Number.isFinite(value) || bytes < MIN_TARGET) {
    return { ok: false, error: '목표 용량은 50KB 이상이어야 해요.' };
  }
  if (bytes > MAX_TARGET) {
    return { ok: false, error: '목표 용량은 500MB 이하로 입력해 주세요.' };
  }
  return { ok: true, bytes, mb: bytes / MB };
}

export function sanitizeSettings(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const ids = new Set([...PRESETS.map((p) => p.id), 'custom']);
  return {
    presetId: ids.has(r.presetId) ? r.presetId : DEFAULT_SETTINGS.presetId,
    quality: Math.round(clamp(r.quality ?? DEFAULT_SETTINGS.quality, 30, 100)),
    scale: Math.round(clamp(r.scale ?? DEFAULT_SETTINGS.scale, 20, 100)),
    customInput: typeof r.customInput === 'string' ? r.customInput.slice(0, 24) : '',
  };
}

export function resolveSettings(raw) {
  const clean = sanitizeSettings(raw);
  if (clean.presetId === 'custom') {
    const parsed = parseSizeInput(clean.customInput);
    if (!parsed.ok) {
      return { ...clean, targetBytes: null, targetLabel: null, error: parsed.error };
    }
    return { ...clean, targetBytes: parsed.bytes, targetLabel: formatBytes(parsed.bytes), error: null };
  }
  const preset = PRESETS.find((p) => p.id === clean.presetId) || PRESETS[0];
  return {
    ...clean,
    targetBytes: preset.bytes,
    targetLabel: preset.bytes == null ? null : formatBytes(preset.bytes),
    error: null,
  };
}

const IMAGE_MIMES = {
  'image/jpeg': ['JPEG 이미지', 'jpg'],
  'image/png': ['PNG 이미지', 'png'],
  'image/webp': ['WebP 이미지', 'webp'],
  'image/bmp': ['BMP 이미지', 'bmp'],
};
const IMAGE_EXTS = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', bmp: 'image/bmp' };
const TEXT_APP_TYPES = new Set([
  'application/json', 'application/xml', 'application/javascript', 'application/x-yaml',
  'application/yaml', 'application/x-sh', 'application/sql', 'application/toml',
]);
const TEXT_EXTS = new Set([
  'txt', 'text', 'md', 'markdown', 'csv', 'tsv', 'json', 'jsonl', 'svg', 'xml', 'log',
  'yaml', 'yml', 'html', 'htm', 'css', 'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'ini',
  'cfg', 'conf', 'toml', 'sql', 'py', 'java', 'c', 'h', 'cpp', 'srt', 'vtt',
]);
const VIDEO_EXTS = new Set(['mp4', 'mov', 'avi', 'mkv', 'webm', 'm4v', 'wmv', 'flv']);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a', 'wma']);
const ARCHIVE_EXTS = new Set(['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'alz', 'egg']);
const DOC_EXTS = new Set(['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'hwp', 'hwpx', 'odt', 'rtf', 'epub']);

export function unsupportedMessage(reason) {
  switch (reason) {
    case 'gif':
      return 'GIF는 움직임이 사라져 이 버전에서는 줄이지 않아요. 원본 그대로 내려받을 수 있어요.';
    case 'photo':
      return 'HEIC 같은 일부 사진 형식은 브라우저가 열지 못해요. JPG로 바꾼 뒤 다시 시도해 주세요.';
    case 'video':
      return '동영상은 브라우저 안에서 줄이지 못해요. 원본 그대로 내려받을 수 있어요.';
    case 'audio':
      return '오디오 파일은 지원하지 않아요. 원본 그대로 내려받을 수 있어요.';
    case 'archive':
      return '압축 파일은 지원하지 않아요. 원본 그대로 내려받을 수 있어요.';
    case 'document':
      return 'PDF·오피스·한글 문서는 지원하지 않아요. 사진은 JPG·PNG·WebP로, 글은 TXT·JSON·SVG로 넣어 주세요.';
    default:
      return '이 파일 형식은 줄일 수 없어요. JPG·PNG·WebP·BMP 이미지나 TXT·JSON·SVG·CSV 같은 텍스트 파일을 넣어 주세요.';
  }
}

function unsupportedReason(type, ext) {
  if (type.startsWith('video/') || VIDEO_EXTS.has(ext)) return 'video';
  if (type.startsWith('audio/') || AUDIO_EXTS.has(ext)) return 'audio';
  if (type === 'image/heic' || type === 'image/heif' || ext === 'heic' || ext === 'heif') return 'photo';
  if (ARCHIVE_EXTS.has(ext) || ['application/zip', 'application/x-zip-compressed', 'application/x-rar-compressed', 'application/x-7z-compressed', 'application/gzip', 'application/x-tar'].includes(type)) return 'archive';
  if (DOC_EXTS.has(ext) || type === 'application/pdf') return 'document';
  return 'unknown';
}

function textLabel(type, ext) {
  if (type === 'application/json' || ext === 'json' || ext === 'jsonl') return 'JSON 텍스트';
  if (type === 'image/svg+xml' || ext === 'svg') return 'SVG 텍스트';
  if (type === 'application/xml' || ext === 'xml') return 'XML 텍스트';
  if (ext === 'csv' || ext === 'tsv') return 'CSV 텍스트';
  if (ext === 'md' || ext === 'markdown') return '마크다운 텍스트';
  return '텍스트';
}

export function classifyFile(file) {
  const name = String(file && file.name ? file.name : '');
  const type = String(file && file.type ? file.type : '').toLowerCase().split(';')[0].trim();
  const ext = extOf(name);
  const generic = !type || type === 'application/octet-stream';

  if (type === 'image/gif' || ext === 'gif') {
    return { kind: 'unsupported', reason: 'gif', label: 'GIF', ext: 'gif' };
  }
  if (IMAGE_MIMES[type]) {
    return { kind: 'image', reason: null, label: IMAGE_MIMES[type][0], ext: IMAGE_MIMES[type][1], type };
  }
  if (IMAGE_EXTS[ext] && (generic || type.startsWith('image/'))) {
    const mime = IMAGE_EXTS[ext];
    return { kind: 'image', reason: null, label: IMAGE_MIMES[mime][0], ext: IMAGE_MIMES[mime][1], type: mime };
  }
  if (type === 'image/svg+xml' || (ext === 'svg' && (generic || type.startsWith('text/') || type === 'application/xml'))) {
    return { kind: 'text', reason: null, label: 'SVG 텍스트', ext: 'svg' };
  }
  if (type.startsWith('text/') || TEXT_APP_TYPES.has(type) || TEXT_EXTS.has(ext)) {
    return { kind: 'text', reason: null, label: textLabel(type, ext), ext };
  }
  const reason = unsupportedReason(type, ext);
  const label = reason === 'video' ? '동영상' : reason === 'audio' ? '오디오' : reason === 'archive' ? '압축 파일'
    : reason === 'document' ? '문서' : reason === 'photo' ? 'HEIC 사진' : (ext ? `${ext.toUpperCase()} 파일` : '알 수 없는 형식');
  return { kind: 'unsupported', reason, label, ext };
}

export function chooseImageOutputMime(inputType, ext, supportsWebp = true) {
  const t = String(inputType || '').toLowerCase();
  const e = String(ext || '').toLowerCase();
  const isJpeg = t === 'image/jpeg' || ((!t || t === 'application/octet-stream') && (e === 'jpg' || e === 'jpeg'));
  if (isJpeg) return 'image/jpeg';
  if (supportsWebp) return 'image/webp';
  return 'image/jpeg';
}

export function outputName(name, kind, mime) {
  const original = String(name || 'file');
  if (kind === 'text') return `${original}.gz`;
  if (kind === 'image') {
    const exts = { 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/png': 'png' };
    const ext = exts[String(mime || '').toLowerCase()] || 'jpg';
    const base = original.replace(/\.[^./\\]+$/, '') || 'image';
    return `${base}-맞춤.${ext}`;
  }
  return original;
}

export function scaleDimensions(width, height, scale, { maxDim = 4096 } = {}) {
  const sw = Math.max(1, Number(width) || 1);
  const sh = Math.max(1, Number(height) || 1);
  const cap = Math.min(1, maxDim / Math.max(sw, sh));
  const baseW = Math.max(1, Math.round(sw * cap));
  const baseH = Math.max(1, Math.round(sh * cap));
  const s = clamp(scale, 0.01, 1);
  return {
    width: Math.max(1, Math.round(baseW * s)),
    height: Math.max(1, Math.round(baseH * s)),
  };
}

export function savingsPercent(before, after) {
  const b = Number(before);
  const a = Number(after);
  if (!Number.isFinite(b) || !Number.isFinite(a) || b <= 0) return 0;
  return Math.round(((b - a) / b) * 1000) / 10;
}

export function fileKey(file) {
  return `${file.name || ''}::${file.size || 0}`;
}

export function createItem(file) {
  const info = classifyFile(file);
  const unsupported = info.kind === 'unsupported';
  return {
    id: file.id,
    key: fileKey(file),
    name: String(file.name || '이름 없는 파일'),
    size: Number(file.size) || 0,
    type: String(file.type || ''),
    lastModified: Number(file.lastModified) || 0,
    kind: info.kind,
    label: info.label,
    reason: info.reason,
    ext: info.ext,
    status: unsupported ? 'unsupported' : 'pending',
    message: unsupported ? unsupportedMessage(info.reason) : '',
    error: null,
    resultBlob: null,
    resultBytes: unsupported ? Number(file.size) || 0 : null,
    resultName: unsupported ? String(file.name || 'file') : null,
    resultMime: null,
    meta: null,
    jobToken: 0,
  };
}

export function mergeIncoming(existing, incoming, { maxFiles = MAX_FILES } = {}) {
  const keys = new Set(existing.map((item) => item.key || fileKey(item)));
  const accepted = [];
  const rejected = [];
  for (const file of incoming) {
    const key = fileKey(file);
    if (keys.has(key)) {
      rejected.push({ name: file.name, reason: 'duplicate' });
      continue;
    }
    if (existing.length + accepted.length >= maxFiles) {
      rejected.push({ name: file.name, reason: 'limit' });
      continue;
    }
    keys.add(key);
    accepted.push(createItem(file));
  }
  return { accepted, rejected };
}

export function summarize(items, targetBytes = null) {
  const target = Number.isFinite(targetBytes) && targetBytes > 0 ? targetBytes : null;
  const total = items.length;
  let originalBytes = 0;
  let resultBytes = 0;
  let ready = 0;
  let pending = 0;
  let met = 0;
  let over = 0;
  let unsupported = 0;
  let failed = 0;
  let applicable = 0;
  for (const item of items) {
    const size = Number(item.size) || 0;
    originalBytes += size;
    if (item.status === 'done' || item.status === 'over' || item.status === 'warn') {
      ready++;
      resultBytes += Number.isFinite(item.resultBytes) ? item.resultBytes : size;
      if (target != null) {
        applicable++;
        if (item.status === 'over') over++;
        else met++;
      }
    } else if (item.status === 'unsupported') {
      unsupported++;
      resultBytes += size;
    } else if (item.status === 'error') {
      failed++;
      resultBytes += size;
    } else {
      pending++;
    }
  }
  const savedBytes = originalBytes - resultBytes;
  return {
    total,
    originalBytes,
    resultBytes,
    savedBytes,
    savedPercent: savingsPercent(originalBytes, resultBytes),
    ready,
    pending,
    met,
    over,
    unsupported,
    failed,
    applicable,
    allDone: total > 0 && pending === 0,
  };
}
