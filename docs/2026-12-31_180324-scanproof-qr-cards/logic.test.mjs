import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWifiPayload, buildVcardPayload, buildPayload, normalizeUrl, validateFields,
  defaultFields, byteLength, TYPE_IDS, SAMPLE_FIELDS,
} from './logic.js';

test('every content type has defaults and a sample', () => {
  assert.deepEqual(TYPE_IDS, ['wifi', 'vcard', 'url', 'text']);
  for (const t of TYPE_IDS) {
    assert.equal(typeof defaultFields(t), 'object');
    assert.ok(validateFields(t, SAMPLE_FIELDS[t], 'M').ok, `sample ${t}`);
  }
});

test('WPA wifi payload is standards-shaped', () => {
  const p = buildWifiPayload({ ssid: 'CafeGuest', password: 'pass1234', auth: 'WPA', hidden: false });
  assert.equal(p, 'WIFI:T:WPA;S:CafeGuest;P:pass1234;;');
});

test('open wifi has no password field and hidden adds H:true', () => {
  assert.equal(buildWifiPayload({ ssid: 'Open', auth: 'nopass' }), 'WIFI:T:nopass;S:Open;;');
  assert.equal(buildWifiPayload({ ssid: 'Cafe', password: '12345678', auth: 'WPA', hidden: true }),
    'WIFI:T:WPA;S:Cafe;P:12345678;H:true;;');
  assert.ok(buildWifiPayload({ ssid: 'Old', password: 'abcde', auth: 'WEP' }).startsWith('WIFI:T:WEP;S:Old;P:abcde;'));
});

test('wifi special characters are escaped', () => {
  const p = buildWifiPayload({ ssid: 'A;B,C:D"E\\F', password: 'p;a,s:s"w\\d', auth: 'WPA' });
  assert.equal(p, 'WIFI:T:WPA;S:A\\;B\\,C\\:D\\"E\\\\F;P:p\\;a\\,s\\:s\\"w\\\\d;;');
});

test('vCard payload has required lines and skips empty optional fields', () => {
  const p = buildVcardPayload({ name: '김하늘', org: '', title: '대표', phone: '010-1234-5678', email: '', url: '', note: '' });
  const lines = p.split('\r\n');
  assert.equal(lines[0], 'BEGIN:VCARD');
  assert.equal(lines[1], 'VERSION:3.0');
  assert.ok(lines.includes('FN:김하늘'));
  assert.ok(lines.includes('N:김하늘;;;;'));
  assert.ok(lines.includes('TITLE:대표'));
  assert.ok(lines.includes('TEL;TYPE=CELL:010-1234-5678'));
  assert.equal(lines.at(-1), 'END:VCARD');
  assert.ok(!p.includes('ORG:'));
  assert.ok(!p.includes('EMAIL:'));
  assert.ok(!p.includes('\n\n'));
});

test('vCard values are escaped', () => {
  const p = buildVcardPayload({ name: 'A; B, C\\D', note: 'line1\nline2' });
  assert.ok(p.includes('FN:A\\; B\\, C\\\\D'));
  assert.ok(p.includes('NOTE:line1\\nline2'));
});

test('URLs are normalized to http(s) or rejected', () => {
  assert.equal(normalizeUrl('example.com'), 'https://example.com/');
  assert.equal(normalizeUrl('https://example.com/menu'), 'https://example.com/menu');
  assert.equal(normalizeUrl('  http://localhost:3000/x '), 'http://localhost:3000/x');
  assert.equal(normalizeUrl('javascript:alert(1)'), '');
  assert.equal(normalizeUrl('ftp://example.com'), '');
  assert.equal(normalizeUrl('has space.com'), '');
  assert.equal(normalizeUrl('not a url'), '');
  assert.equal(normalizeUrl(''), '');
});

test('wifi validation reports field errors in Korean', () => {
  const empty = validateFields('wifi', { ssid: '', password: '', auth: 'WPA' });
  assert.equal(empty.ok, false);
  assert.match(empty.errors.ssid, /SSID/);
  assert.match(empty.errors.password, /비밀번호/);
  assert.equal(empty.payload, '');
  const short = validateFields('wifi', { ssid: 'Cafe', password: '1234', auth: 'WPA' });
  assert.equal(short.ok, false);
  assert.match(short.errors.password, /8자 이상/);
  const open = validateFields('wifi', { ssid: 'Cafe', password: '', auth: 'nopass' });
  assert.equal(open.ok, true);
  assert.equal(open.payload, 'WIFI:T:nopass;S:Cafe;;');
});

test('WEP odd length produces a warning, not an error', () => {
  const r = validateFields('wifi', { ssid: 'OldRouter', password: 'abcde', auth: 'WEP' }, 'M');
  assert.equal(r.ok, true);
  assert.equal(r.warnings.length, 0);
  const odd = validateFields('wifi', { ssid: 'OldRouter', password: 'abcdefg', auth: 'WEP' }, 'M');
  assert.equal(odd.ok, true);
  assert.match(odd.warnings[0], /WEP/);
});

test('vcard, url and text validation', () => {
  assert.match(validateFields('vcard', { name: '' }).errors.name, /이름/);
  assert.match(validateFields('vcard', { name: 'A', email: 'bad' }).errors.email, /이메일/);
  assert.match(validateFields('vcard', { name: 'A', phone: 'abc' }).errors.phone, /전화번호/);
  assert.equal(validateFields('vcard', { name: 'A', email: 'a@b.co', phone: '+82 10-1234-5678' }).ok, true);
  assert.match(validateFields('url', { url: '' }).errors.url, /웹 주소/);
  assert.match(validateFields('url', { url: 'javascript:alert(1)' }).errors.url, /올바른 주소/);
  const okUrl = validateFields('url', { url: 'example.com/menu' });
  assert.equal(okUrl.ok, true);
  assert.equal(okUrl.payload, 'https://example.com/menu');
  assert.match(validateFields('text', { text: '   ' }).errors.text, /문구/);
  assert.equal(validateFields('text', { text: '안녕하세요' }).payload, '안녕하세요');
});

test('byte counting uses UTF-8 and enforces EC-level capacity', () => {
  assert.equal(byteLength('가'), 3);
  const short = validateFields('text', { text: '가'.repeat(7) }, 'H');
  assert.equal(short.bytes, 21);
  assert.equal(short.ok, true);
  assert.equal(short.version, 3);
  const long = validateFields('text', { text: 'a'.repeat(3000) }, 'M');
  assert.equal(long.ok, false);
  assert.match(long.errors.payload, /너무 깁니다/);
  const m = validateFields('text', { text: 'a'.repeat(300) }, 'M');
  assert.equal(m.ok, true);
  assert.ok(m.version <= 13, '300 bytes fit at version 13 or lower with M');
  const h = validateFields('text', { text: 'a'.repeat(300) }, 'H');
  assert.equal(h.ok, true);
  assert.ok(h.version > m.version, 'H needs a larger version than M');
});

test('buildPayload dispatches by type', () => {
  assert.equal(buildPayload('text', { text: ' hi ' }), 'hi');
  assert.equal(buildPayload('url', { url: 'example.com' }), 'https://example.com/');
  assert.match(buildPayload('vcard', { name: 'A' }), /^BEGIN:VCARD/);
  assert.match(buildPayload('wifi', { ssid: 'S', password: '12345678', auth: 'WPA' }), /^WIFI:T:WPA/);
});
