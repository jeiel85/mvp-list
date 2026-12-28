import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRESETS, byteLength, formatNumber, optimizePathData, optimizeSvg, roundNumbersInString,
} from './logic.js';
import {
  HISTORY_LIMIT, addHistory, estimateGzipBytes, formatBytes, formatWhen, parseHistory,
  removeHistory, safeFilename, savedPercent, suggestName, validateSvg,
} from './util.js';

const CRUFTY = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Created with VectorTool -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="24" height="24" viewBox="0 0 24 24" inkscape:version="1.2">
  <metadata><rdf>stuff</rdf></metadata>
  <title>Heart Icon</title>
  <desc>a heart</desc>
  <defs>
    <linearGradient id="usedGrad"><stop offset="0" stop-color="#ff0000"/></linearGradient>
    <linearGradient id="unusedGrad"><stop offset="0" stop-color="#00ff00"/></linearGradient>
    <clipPath id="unusedClip"><rect width="4" height="4"/></clipPath>
  </defs>
  <sodipodi:namedview pagecolor="#ffffff" />
  <g inkscape:label="Layer 1" fill="none">
    <path d="M 12.0000 21.0000 L 3.0000 12.0000 L 12.0000 3.0000 Z" fill="url(#usedGrad)" stroke="#000000" stroke-width="1" opacity="1"/>
    <rect x="1.234" y="2.345" width="3.456" height="4.567" fill="#000000" stroke="none"/>
  </g>
  <g></g>
</svg>
`;

test('byteLength counts UTF-8 bytes', () => {
  assert.equal(byteLength('abc'), 3);
  assert.equal(byteLength('한'), 3);
});

test('formatNumber rounds and trims', () => {
  assert.equal(formatNumber(1.2345, 2), '1.23');
  assert.equal(formatNumber(0.5, 1), '.5');
  assert.equal(formatNumber(-0.004, 2), '0');
  assert.equal(formatNumber(-0.56, 1), '-.6');
  assert.equal(formatNumber(10, 1), '10');
  assert.equal(formatNumber(12.0, 1), '12');
});

test('roundNumbersInString handles lists', () => {
  assert.equal(roundNumbersInString('1.234 5.678 9.001', 1), '1.2 5.7 9');
  assert.equal(roundNumbersInString('translate(1.25 2.75)', 1), 'translate(1.3 2.8)');
});

test('optimizePathData compacts and joins negative numbers', () => {
  assert.equal(optimizePathData('M 10.123 20.456 L 30.789 40.001 Z', 1), 'M10.1 20.5L30.8 40Z');
  assert.equal(optimizePathData('M 10 20 l -3.45 -4.56', 1), 'M10 20l-3.5-4.6');
  assert.equal(optimizePathData('M0.5 0.5', 1), 'M.5.5');
});

test('optimizePathData preserves arc flags', () => {
  assert.equal(optimizePathData('M 0 0 a 5 5 0 0 1 10.24 0', 0), 'M0 0a5 5 0 01 10 0');
  assert.equal(optimizePathData('M0 0A5 5 0 1 0 10 10', 0), 'M0 0A5 5 0 10 10 10');
});

test('optimizePathData leaves unparseable data alone', () => {
  assert.equal(optimizePathData('M 1 2 L oops', 1), 'M 1 2 L oops');
});

test('icon preset removes cruft but keeps title and size', () => {
  const res = optimizeSvg(CRUFTY, 'icon');
  assert.ok(res.optimizedBytes < res.originalBytes);
  assert.ok(!res.svg.includes('<!--'));
  assert.ok(!res.svg.includes('<?xml'));
  assert.ok(!res.svg.includes('metadata'));
  assert.ok(!res.svg.includes('VectorTool'));
  assert.ok(!res.svg.includes('inkscape'));
  assert.ok(!res.svg.includes('sodipodi'));
  assert.ok(!res.svg.includes('unusedGrad'));
  assert.ok(!res.svg.includes('unusedClip'));
  assert.ok(res.svg.includes('usedGrad'));
  assert.ok(res.svg.includes('<title>Heart Icon</title>'));
  assert.ok(res.svg.includes('width="24"'));
  assert.ok(res.svg.includes('<g></g>'), 'empty group kept in icon preset');
  assert.ok(res.svg.includes('M12 21L3 12L12 3Z'));
  assert.ok(res.svg.includes('x="1.2"'));
  assert.ok(res.svg.includes('fill="#000000"'), 'default fill kept in icon preset');
  assert.ok(res.svg.includes('stroke="none"'));
  assert.equal(res.preset, 'icon');
});

test('illustration preset keeps two decimals', () => {
  const res = optimizeSvg(CRUFTY, 'illustration');
  assert.ok(res.svg.includes('x="1.23"'));
  assert.ok(res.svg.includes('width="3.46"'));
  assert.ok(res.svg.includes('M12 21L3 12L12 3Z'));
});

test('aggressive preset removes defaults, empty groups, title, root size', () => {
  const res = optimizeSvg(CRUFTY, 'aggressive');
  assert.ok(!res.svg.includes('<title>'));
  assert.ok(!res.svg.includes('<desc>'));
  assert.ok(!res.svg.includes('<g></g>'));
  assert.ok(!res.svg.includes('stroke="none"'));
  assert.ok(!res.svg.includes('opacity="1"'));
  assert.ok(!res.svg.includes('stroke-width="1"'));
  assert.ok(!/\swidth="24"/.test(res.svg.slice(0, 200)));
  assert.ok(!/\sheight="24"/.test(res.svg.slice(0, 200)));
  assert.ok(res.svg.includes('viewBox="0 0 24 24"'));
  assert.ok(res.svg.includes('fill="url(#usedGrad)"'));
  assert.ok(res.optimizedBytes <= optimizeSvg(CRUFTY, 'icon').optimizedBytes);
});

test('aggressive keeps root width/height when there is no viewBox', () => {
  const res = optimizeSvg('<svg width="10" height="10"><rect width="5" height="5"/></svg>', 'aggressive');
  assert.ok(res.svg.includes('width="10"'));
  assert.ok(res.svg.includes('height="10"'));
});

test('unsafe scripts and handlers are stripped in every preset', () => {
  const dirty = '<svg viewBox="0 0 10 10" onload="alert(1)"><script>alert(1)</script><a href="javascript:alert(1)"><rect width="10" height="10"/></a></svg>';
  for (const id of Object.keys(PRESETS)) {
    const res = optimizeSvg(dirty, id);
    assert.ok(!/script/i.test(res.svg), `${id} script`);
    assert.ok(!/onload/i.test(res.svg), `${id} onload`);
    assert.ok(!/javascript:/i.test(res.svg), `${id} javascript href`);
    assert.ok(res.svg.includes('<rect'));
  }
});

test('defs referenced by href or CSS are kept', () => {
  const svg = '<svg viewBox="0 0 10 10"><defs><path id="p1" d="M0 0h1"/><g id="g1"><rect width="1" height="1"/></g><g id="g2"><rect width="2" height="2"/></g><g id="dead"><rect width="3" height="3"/></g></defs><style>.a{fill:url(#g2)}</style><use href="#p1"/><use xlink:href="#g1"/></svg>';
  const res = optimizeSvg(svg, 'icon');
  assert.ok(res.svg.includes('id="p1"'));
  assert.ok(res.svg.includes('id="g1"'));
  assert.ok(res.svg.includes('id="g2"'));
  assert.ok(!res.svg.includes('id="dead"'));
});

test('defs removed entirely when nothing is left', () => {
  const svg = '<svg viewBox="0 0 4 4"><defs><rect id="x" width="1" height="1"/></defs><rect width="4" height="4"/></svg>';
  const res = optimizeSvg(svg, 'icon');
  assert.ok(!res.svg.includes('defs'));
});

test('whitespace is collapsed but text and style content is preserved', () => {
  const svg = '<svg viewBox="0 0 10 10">\n  <style>\n    .a   {  fill : red ; }\n  </style>\n  <text x="1" y="5">  Hello   world  </text>\n  <rect   width="2"   height="2" />\n</svg>';
  const res = optimizeSvg(svg, 'icon');
  assert.ok(res.svg.includes('Hello   world'));
  assert.ok(res.svg.includes('.a   {  fill : red ; }'));
  assert.ok(!/>\s+</.test(res.svg));
});

test('transforms are reported and byte counts add up', () => {
  const res = optimizeSvg(CRUFTY, 'icon');
  assert.ok(res.transforms.length >= 5);
  assert.ok(res.transforms.every((t) => typeof t.label === 'string' && t.saved > 0));
  assert.equal(res.originalBytes, byteLength(CRUFTY));
  assert.equal(res.optimizedBytes, byteLength(res.svg));
  assert.equal(res.savedBytes, res.originalBytes - res.optimizedBytes);
  assert.ok(res.savedPercent > 0);
});

test('already minimal svg reports no transforms', () => {
  const res = optimizeSvg('<svg viewBox="0 0 4 4"><rect width="4" height="4"/></svg>', 'icon');
  assert.equal(res.transforms.length, 0);
  assert.equal(res.savedBytes, 0);
});

test('unknown preset falls back to icon', () => {
  const res = optimizeSvg('<svg viewBox="0 0 4 4"><rect x="1.26" width="4" height="4"/></svg>', 'nope');
  assert.equal(res.preset, 'icon');
  assert.ok(res.svg.includes('x="1.3"'));
});

test('validateSvg accepts valid and rejects broken input', () => {
  assert.equal(validateSvg('').ok, false);
  assert.match(validateSvg('').error, /붙여넣거나/);
  assert.match(validateSvg('hello').error, /<svg/);
  assert.equal(validateSvg('<svg viewBox="0 0 1 1"><rect/></svg>').ok, true);
  assert.match(validateSvg('<svg viewBox="0 0 1 1"><rect/>').error, /닫히지/);
  assert.equal(validateSvg('<svg/>').ok, true);
  const ok = validateSvg('  <svg viewBox="0 0 1 1"><rect/></svg>  ');
  assert.equal(ok.ok, true);
  assert.equal(ok.svg.startsWith('<svg'), true);
  assert.equal(validateSvg(`<svg>${'a'.repeat(2_000_001)}</svg>`).ok, false);
});

test('estimateGzipBytes compresses repetitive markup more than random-ish markup', () => {
  const repeated = '<rect width="10" height="10"/>'.repeat(100);
  const varied = Array.from({ length: 100 }, (_, i) => `<rect x="${i * 7919 % 9973}" y="${i * 104729 % 9973}"/>`).join('');
  assert.ok(estimateGzipBytes(repeated) < repeated.length / 4);
  assert.ok(estimateGzipBytes(repeated) < estimateGzipBytes(varied));
  assert.equal(estimateGzipBytes(''), 0);
  assert.ok(estimateGzipBytes('abc') >= 20);
});

test('formatBytes and savedPercent', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatBytes(1024 * 1024 * 3), '3.00 MB');
  assert.equal(savedPercent(1000, 250), 75);
  assert.equal(savedPercent(0, 0), 0);
  assert.equal(savedPercent(300, 400), -33.3);
});

test('suggestName and safeFilename', () => {
  const now = new Date(2026, 11, 23, 9, 5);
  assert.equal(suggestName('<svg><title>My  Icon</title></svg>', now), 'My Icon');
  assert.equal(suggestName('<svg></svg>', now), 'svg-20261223-0905');
  assert.equal(safeFilename('my icon/1'), 'my-icon1.svg');
  assert.equal(safeFilename(''), 'optimized.svg');
});

test('history helpers add, limit, remove and parse', () => {
  let list = [];
  for (let i = 0; i < HISTORY_LIMIT + 2; i += 1) {
    list = addHistory(list, { id: `id${i}`, name: `n${i}`, svg: '<svg/>' });
  }
  assert.equal(list.length, HISTORY_LIMIT);
  assert.equal(list[0].id, `id${HISTORY_LIMIT + 1}`);
  const moved = addHistory(list, { ...list[list.length - 1] });
  assert.equal(moved.length, HISTORY_LIMIT);
  assert.equal(moved[0].id, `id2`);
  assert.equal(removeHistory(moved, 'id2').some((x) => x.id === 'id2'), false);

  assert.deepEqual(parseHistory(null), []);
  assert.deepEqual(parseHistory('not json'), []);
  assert.deepEqual(parseHistory('{"a":1}'), []);
  const parsed = parseHistory(JSON.stringify([
    { id: 'a', name: 'A', savedAt: 5, svg: '<svg/>', preset: 'weird', extra: 'x' },
    { id: 'b', svg: 'no svg here' },
  ]));
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].preset, 'icon');
  assert.equal(parsed[0].extra, undefined);
});

test('formatWhen returns a non-empty label for valid timestamps', () => {
  assert.ok(formatWhen(Date.now()).length > 0);
  assert.equal(formatWhen(0), '');
});
