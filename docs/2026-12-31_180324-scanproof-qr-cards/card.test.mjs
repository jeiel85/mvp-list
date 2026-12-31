import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeQR } from './qr.js';
import { buildPayload } from './logic.js';
import {
  PALETTES, SIZE_PRESETS, createDefaultCard, normalizeCard, getPalette, contrastRatio,
  relativeLuminance, wrapText, textWidth, computeLayout, assessCard, buildCardSvg,
  buildCardContent, escapeXml, clamp,
} from './card.js';

function defaultQr(card = createDefaultCard()) {
  return encodeQR(buildPayload(card.type, card.fields), { ecc: card.ecc });
}

test('contrast ratio math matches WCAG reference values', () => {
  assert.equal(contrastRatio('#000000', '#FFFFFF'), 21);
  assert.equal(contrastRatio('#FFFFFF', '#000000'), 21);
  assert.equal(contrastRatio('#FFFFFF', '#FFFFFF'), 1);
  assert.ok(Math.abs(contrastRatio('#777777', '#FFFFFF') - 4.48) < 0.02);
  assert.equal(relativeLuminance('#FFFFFF'), 1);
  assert.equal(relativeLuminance('#000000'), 0);
});

test('palettes have readable text and a mix of QR contrast levels', () => {
  assert.ok(PALETTES.length >= 5);
  for (const p of PALETTES) {
    assert.ok(contrastRatio(p.fg, p.bg) >= 4.5, `${p.id} text contrast`);
  }
  assert.ok(contrastRatio(getPalette('ivory').qrDark, getPalette('ivory').qrLight) >= 7);
  const pastel = contrastRatio(getPalette('pastel').qrDark, getPalette('pastel').qrLight);
  assert.ok(pastel >= 4.5 && pastel < 7, `pastel ${pastel}`);
  assert.ok(contrastRatio(getPalette('fog').qrDark, getPalette('fog').qrLight) < 4.5);
});

test('default card is scannable with no warnings', () => {
  const card = createDefaultCard();
  const qr = defaultQr(card);
  const a = assessCard(card, qr);
  assert.equal(a.level, 'good');
  assert.equal(a.score, 100);
  assert.equal(a.warnings.length, 0);
  assert.ok(a.moduleMm >= 0.6);
  assert.ok(a.contrast >= 7);
  assert.equal(a.quietZone, 4);
  assert.ok(a.distanceM > 0.5);
  for (const c of a.checks) assert.equal(c.status, 'good', c.id);
});

test('assessment warns when modules are too small and fails low contrast', () => {
  const base = createDefaultCard();
  const dense = { ...base, type: 'text', fields: { text: 'a'.repeat(250) } };
  const qr = defaultQr(dense);
  const a = assessCard(dense, qr);
  assert.ok(qr.version >= 10);
  assert.equal(a.moduleMm < 0.6, true);
  assert.equal(a.checks.find((c) => c.id === 'module').status, 'warn');
  assert.equal(a.level, 'warn');
  assert.ok(a.warnings.some((w) => w.includes('모듈')));

  const fog = { ...base, palette: 'fog' };
  const b = assessCard(fog, defaultQr(fog));
  assert.equal(b.checks.find((c) => c.id === 'contrast').status, 'bad');
  assert.equal(b.level, 'bad');
  assert.ok(b.warnings.some((w) => w.includes('대비')));

  const pastel = { ...base, palette: 'pastel' };
  const c = assessCard(pastel, defaultQr(pastel));
  assert.equal(c.checks.find((x) => x.id === 'contrast').status, 'warn');
  assert.equal(c.level, 'warn');
});

test('quiet zone below four modules is flagged', () => {
  const card = createDefaultCard();
  const qr = defaultQr(card);
  const two = assessCard({ ...card, quietZone: 2 }, qr);
  assert.equal(two.checks.find((c) => c.id === 'quiet').status, 'warn');
  assert.equal(two.quietZone, 2);
  const zero = assessCard({ ...card, quietZone: 0 }, qr);
  assert.equal(zero.checks.find((c) => c.id === 'quiet').status, 'bad');
  assert.equal(zero.level, 'bad');
});

test('QR size clamped to fit the card', () => {
  const card = { ...createDefaultCard(), qrSizeMm: 150 };
  const L = computeLayout(card, defaultQr(card));
  assert.ok(L.qrSize < 90 && L.qrSize > 20);
  assert.ok(L.panel.x >= 0 && L.panel.y >= 0);
  assert.ok(L.panel.x + L.panel.size <= L.W + 0.001);
  assert.ok(L.panel.y + L.panel.size <= L.H + 0.001);
  const tiny = { ...card, qrSizeMm: 3 };
  assert.ok(computeLayout(tiny, defaultQr(tiny)).qrSize >= 8);
});

test('all size presets keep panel, text and footer inside the card', () => {
  const base = createDefaultCard();
  for (const sz of SIZE_PRESETS) {
    const card = { ...base, widthMm: sz.widthMm, heightMm: sz.heightMm, qrSizeMm: sz.qrSizeMm };
    const qr = defaultQr(card);
    const L = computeLayout(card, qr);
    assert.ok(L.panel.x >= 0 && L.panel.y >= 0, `${sz.id} panel origin`);
    assert.ok(L.panel.x + L.panel.size <= L.W + 0.01, `${sz.id} panel width`);
    assert.ok(L.panel.y + L.panel.size <= L.H + 0.01, `${sz.id} panel height`);
    for (const block of [L.title, L.subtitle, L.footer]) {
      for (const line of block.lines) {
        assert.ok(line.x >= 0 && line.x < L.W, `${sz.id} line x`);
        assert.ok(line.y > 0 && line.y < L.H, `${sz.id} line y`);
      }
    }
    assert.equal(L.landscape, sz.id === 'card');
    const a = assessCard(card, qr);
    assert.equal(a.level, 'good', `${sz.id} assessment`);
  }
});

test('title wrapping shrinks and truncates instead of overflowing', () => {
  const card = { ...createDefaultCard(), title: '가'.repeat(60) };
  const L = computeLayout(card, defaultQr(card));
  assert.ok(L.title.lines.length <= 2);
  assert.ok(L.title.lines.at(-1).text.endsWith('…'));
  for (const line of L.title.lines) {
    assert.ok(textWidth(line.text, L.title.size) <= L.W - 2 * L.pad + 1, 'title line fits');
  }
  assert.ok(L.title.size < 5.67, 'font shrank');
});

test('wrapText wraps Korean, keeps short text intact and adds ellipsis', () => {
  assert.deepEqual(wrapText('짧은 제목', 100, 5, 2).lines, ['짧은 제목']);
  assert.deepEqual(wrapText('', 100, 5, 2).lines, []);
  const wrapped = wrapText('가나다라마바사아자차카타파하', 30, 5, 2);
  assert.equal(wrapped.lines.length, 2);
  assert.equal(wrapped.truncated, true);
  assert.ok(wrapped.lines[1].endsWith('…'));
  const latin = wrapText('hello world from scanproof', 30, 5, 2);
  assert.equal(latin.lines.length, 2);
  assert.ok(latin.lines[0].startsWith('hello'));
});

test('SVG output is self-contained, escaped and structurally valid', () => {
  const card = { ...createDefaultCard(), title: '<script>alert(1)</script>', subtitle: 'A & B', safeZone: true };
  const qr = defaultQr(card);
  const svg = buildCardSvg(card, qr, { safeZone: true, label: '카드 미리보기' });
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.ok(svg.includes('viewBox="0 0 90 54"'));
  assert.ok(svg.includes('width="90mm" height="54mm"'));
  assert.ok(svg.includes('role="img"'));
  assert.ok(!svg.includes('<script>'));
  assert.ok(svg.includes('&lt;script&gt;'));
  assert.ok(svg.includes('A &amp; B'));
  assert.ok(svg.includes('stroke-dasharray'));
  assert.ok(svg.includes('<path d="M'));
  assert.ok(svg.includes('fill="#14100D"'));
  const plain = buildCardSvg(card, qr);
  assert.ok(!plain.includes('stroke-dasharray'));
  assert.equal((svg.match(/<svg/g) || []).length, 1);
});

test('pixel-sized SVG for PNG export keeps mm viewBox', () => {
  const card = createDefaultCard();
  const svg = buildCardSvg(card, defaultQr(card), { pxPerMm: 12 });
  assert.ok(svg.includes('width="1080" height="648"'));
  assert.ok(svg.includes('viewBox="0 0 90 54"'));
});

test('buildCardContent renders quiet-zone panel behind QR and all text lines', () => {
  const card = createDefaultCard();
  const qr = defaultQr(card);
  const L = computeLayout(card, qr);
  const content = buildCardContent(card, qr, { layout: L });
  assert.ok(content.includes(`fill="${L.palette.qrLight}"`));
  assert.ok(content.includes('무료 와이파이'));
  assert.ok(content.includes('비밀번호: welcome2026'));
  assert.ok(L.panel.size > L.qrSize, 'panel includes quiet zone');
  const qzMm = (L.qrSize / qr.size) * 4;
  assert.ok(Math.abs(L.panel.size - (L.qrSize + 2 * qzMm)) < 0.01);
});

test('normalizeCard repairs imported data safely', () => {
  const n = normalizeCard({
    type: 'vcard', fields: { name: '김하늘', phone: '010' }, title: ' 연락처 ',
    widthMm: '999', heightMm: -5, qrSizeMm: 'x', ecc: 'Z', quietZone: 99, palette: 'nope', safeZone: 1,
  }, 'fallback');
  assert.equal(n.type, 'vcard');
  assert.equal(n.title, '연락처');
  assert.ok(n.fields.name === '김하늘' && n.fields.email === '');
  assert.equal(n.widthMm, 210);
  assert.equal(n.heightMm, 30);
  assert.equal(n.qrSizeMm, 28);
  assert.equal(n.ecc, 'M');
  assert.equal(n.quietZone, 8);
  assert.equal(n.palette, 'ivory');
  assert.equal(n.safeZone, true);
  assert.equal(n.id, 'fallback');
  assert.equal(normalizeCard(null), null);
  assert.equal(normalizeCard('x'), null);
});

test('escapeXml and clamp helpers', () => {
  assert.equal(escapeXml(`<&>"'`), '&lt;&amp;&gt;&quot;&#39;');
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp(-1, 0, 3), 0);
});
