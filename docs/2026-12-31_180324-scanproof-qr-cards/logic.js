// Pure payload building and validation for QR card content.
import { maxPayloadBytes, minVersionFor } from './qr.js';

export const TYPE_META = [
  { id: 'wifi', label: '와이파이', hint: '카메라로 찍으면 와이파이에 바로 연결됩니다.' },
  { id: 'vcard', label: '연락처', hint: '이름, 전화, 이메일을 연락처 카드로 저장합니다.' },
  { id: 'url', label: '링크', hint: '메뉴, 예약, 지도 등 웹 주소로 이동합니다.' },
  { id: 'text', label: '텍스트', hint: '짧은 안내 문구를 QR에 그대로 담습니다.' },
];

export const TYPE_IDS = TYPE_META.map((t) => t.id);

export function defaultFields(type) {
  if (type === 'wifi') return { ssid: '', password: '', auth: 'WPA', hidden: false };
  if (type === 'vcard') {
    return { name: '', org: '', title: '', phone: '', email: '', url: '', note: '' };
  }
  if (type === 'url') return { url: '' };
  return { text: '' };
}

export const SAMPLE_FIELDS = {
  wifi: { ssid: 'SeoulRoaster_Guest', password: 'welcome2026', auth: 'WPA', hidden: false },
  vcard: {
    name: '김하늘',
    org: '하늘 로스터리',
    title: '대표',
    phone: '010-1234-5678',
    email: 'hello@example.com',
    url: 'https://example.com',
    note: '원두 주문은 문자로 부탁드립니다.',
  },
  url: { url: 'https://example.com/menu' },
  text: { text: '오늘의 원두: 에티오피아 구지' },
};

const encoder = new TextEncoder();

export function byteLength(text) {
  return encoder.encode(String(text)).length;
}

function escapeWifi(value) {
  return String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/([\\;,:"])/g, '\\$1');
}

function escapeVcard(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

export function normalizeUrl(raw) {
  const s = String(raw ?? '').trim();
  if (!s || /\s/.test(s)) return '';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s)) {
    try {
      const u = new URL(s);
      return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '';
    } catch {
      return '';
    }
  }
  try {
    const u = new URL('https://' + s);
    if (u.hostname === 'localhost' || u.hostname.includes('.')) return u.href;
  } catch {
    // fall through
  }
  return '';
}

export function buildWifiPayload(fields) {
  const auth = fields.auth === 'nopass' ? 'nopass' : fields.auth === 'WEP' ? 'WEP' : 'WPA';
  let out = `WIFI:T:${auth};S:${escapeWifi(fields.ssid)};`;
  if (auth !== 'nopass') out += `P:${escapeWifi(fields.password)};`;
  if (fields.hidden) out += 'H:true;';
  return out + ';';
}

export function buildVcardPayload(fields) {
  const name = String(fields.name ?? '').trim();
  const lines = ['BEGIN:VCARD', 'VERSION:3.0', `N:${escapeVcard(name)};;;;`, `FN:${escapeVcard(name)}`];
  const optional = [
    ['ORG', fields.org],
    ['TITLE', fields.title],
    ['TEL;TYPE=CELL', fields.phone],
    ['EMAIL', fields.email],
    ['URL', fields.url],
    ['NOTE', fields.note],
  ];
  for (const [key, value] of optional) {
    const v = String(value ?? '').trim();
    if (v) lines.push(`${key}:${escapeVcard(v)}`);
  }
  lines.push('END:VCARD');
  return lines.join('\r\n');
}

export function buildPayload(type, fields) {
  if (type === 'wifi') return buildWifiPayload(fields);
  if (type === 'vcard') return buildVcardPayload(fields);
  if (type === 'url') return normalizeUrl(fields.url);
  return String(fields.text ?? '').trim();
}

export function validateFields(type, fields, ecc = 'M') {
  const errors = {};
  const warnings = [];
  const f = { ...defaultFields(type), ...(fields || {}) };

  if (type === 'wifi') {
    const ssid = String(f.ssid ?? '').trim();
    if (!ssid) errors.ssid = '와이파이 이름(SSID)을 입력하세요.';
    else if (ssid.length > 100) errors.ssid = 'SSID는 100자 이하로 입력하세요.';
    if (f.auth === 'WPA') {
      const pw = String(f.password ?? '');
      if (!pw) errors.password = 'WPA 비밀번호를 입력하세요.';
      else if (pw.length < 8) errors.password = 'WPA 비밀번호는 8자 이상이어야 합니다.';
      else if (pw.length > 63) errors.password = 'WPA 비밀번호는 63자 이하여야 합니다.';
    } else if (f.auth === 'WEP') {
      const pw = String(f.password ?? '');
      if (!pw) errors.password = 'WEP 비밀번호를 입력하세요.';
      else if (pw.length < 5) errors.password = 'WEP 비밀번호는 5자 이상이어야 합니다.';
      else if (![5, 10, 13, 16, 26].includes(pw.length)) {
        warnings.push('WEP 비밀번호는 보통 5·10·13·16·26자입니다. 실제 길이를 확인하세요.');
      }
    }
    if (/\r|\n/.test(String(f.ssid ?? ''))) warnings.push('SSID의 줄바꿈은 공백으로 바꿔 인코딩합니다.');
  } else if (type === 'vcard') {
    const name = String(f.name ?? '').trim();
    if (!name) errors.name = '이름을 입력하세요.';
    else if (name.length > 80) errors.name = '이름은 80자 이하로 입력하세요.';
    const email = String(f.email ?? '').trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.email = '이메일 형식을 확인하세요. 예: hello@example.com';
    }
    const phone = String(f.phone ?? '').trim();
    if (phone && !/^[0-9+\-().\s]{5,24}$/.test(phone)) {
      errors.phone = '전화번호는 숫자와 + - ( ) 만 사용해 5~24자로 입력하세요.';
    }
    const url = String(f.url ?? '').trim();
    if (url && !normalizeUrl(url)) errors.url = '웹 주소 형식을 확인하세요. 예: https://example.com';
  } else if (type === 'url') {
    const url = String(f.url ?? '').trim();
    if (!url) errors.url = '연결할 웹 주소를 입력하세요.';
    else if (!normalizeUrl(url)) errors.url = '올바른 주소가 아닙니다. 예: https://example.com/menu';
  } else if (type === 'text') {
    const text = String(f.text ?? '').trim();
    if (!text) errors.text = 'QR에 담을 문구를 입력하세요.';
  } else {
    errors.type = '알 수 없는 내용 유형입니다.';
  }

  let payload = '';
  let bytes = 0;
  const maxBytes = maxPayloadBytes(ecc);
  if (Object.keys(errors).length === 0) {
    payload = buildPayload(type, f);
    bytes = byteLength(payload);
    if (bytes > maxBytes) {
      errors.payload = `내용이 너무 깁니다(${bytes}바이트). ${ecc} 레벨 최대 ${maxBytes}바이트까지 담을 수 있습니다.`;
    }
  } else if (f && (type === 'wifi' || type === 'vcard' || type === 'url' || type === 'text')) {
    const partial = buildPayload(type, f);
    bytes = byteLength(partial);
  }

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    warnings,
    payload,
    bytes,
    maxBytes,
    version: bytes && bytes <= maxBytes ? minVersionFor(bytes, ecc) : 0,
  };
}

export function describeBytes(bytes) {
  if (bytes < 1024) return `${bytes}바이트`;
  return `${(bytes / 1024).toFixed(1)}KB`;
}
