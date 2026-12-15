import test from 'node:test';
import assert from 'node:assert/strict';
import { buildNet, foldNet, projectFolded, computeTiles } from './logic.js';
import {
  esc, fmt, renderFlatNetSvg, renderFoldedSvg, renderPrintPages, renderExportSvg, exportFileName,
} from './render.js';

const dims = { length: 100, width: 80, height: 35, thickness: 2 };

test('esc escapes XML special characters and fmt trims trailing zeros', () => {
  assert.equal(esc('<a & "b">'), '&lt;a &amp; &quot;b&quot;&gt;');
  assert.equal(fmt(12.5), '12.5');
  assert.equal(fmt(12), '12');
  assert.equal(fmt(12.345, 2), '12.35');
});

test('flat net SVG has panels, cut lines, fold lines, dimensions and legend', () => {
  const net = buildNet('mailer', dims);
  const svg = renderFlatNetSvg(net, { mode: 'screen', legend: false });
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /viewBox="/);
  assert.match(svg, /<g class="panels">/);
  assert.match(svg, /<g class="cut-lines">/);
  assert.match(svg, /<g class="fold-lines">/);
  assert.match(svg, /stroke-dasharray=/);
  assert.match(svg, /mm<\/text>/);
  assert.doesNotMatch(svg, /NaN|undefined/);
  assert.doesNotMatch(svg, /class="legend"/);
  const withLegend = renderFlatNetSvg(net, { mode: 'screen', legend: true });
  assert.match(withLegend, /class="legend"/);
  assert.match(withLegend, /실선 = 자르기/);
  assert.match(withLegend, /파선 = 접기/);
});

test('flat net SVG uses thicker lines and larger labels on screen than in print', () => {
  const net = buildNet('lidded', dims);
  const screen = renderFlatNetSvg(net, { mode: 'screen', legend: false });
  const print = renderFlatNetSvg(net, { mode: 'print', legend: true });
  const strokeOf = (svg) => {
    const m = svg.match(/<g class="cut-lines"><line[^>]*stroke-width="([\d.]+)"/);
    return m ? Number(m[1]) : NaN;
  };
  assert.ok(strokeOf(screen) > strokeOf(print));
  assert.match(print, /자르기/);
});

test('folded SVG contains a shaded polygon for every face in paint order', () => {
  for (const style of ['mailer', 'lidded']) {
    const net = buildNet(style, dims);
    const projected = projectFolded(foldNet(net, 0.6));
    const svg = renderFoldedSvg(projected);
    const polys = svg.match(/<polygon /g) || [];
    assert.equal(polys.length, net.faces.length);
    assert.match(svg, /fill="rgb\(/);
    assert.doesNotMatch(svg, /NaN|undefined/);
  }
});

test('print pages match tile count and each page has A4 geometry, legend and registration marks', () => {
  const net = buildNet('mailer', dims);
  const tiles = computeTiles(net);
  const pages = renderPrintPages(net, tiles);
  assert.equal(pages.length, tiles.total);
  assert.ok(tiles.total > 1);
  pages.forEach((svg, i) => {
    assert.match(svg, /viewBox="0 0 210 297"/);
    assert.match(svg, new RegExp(`id="tile-clip-${i + 1}"`));
    assert.match(svg, new RegExp(`clip-path="url\\(#tile-clip-${i + 1}\\)"`));
    assert.match(svg, new RegExp(`${i + 1} / ${tiles.total}`));
    assert.match(svg, /실선 = 자르기/);
    assert.match(svg, /파선 = 접기/);
    assert.match(svg, /class="registration"/);
    assert.match(svg, /A4/);
    assert.doesNotMatch(svg, /NaN|undefined/);
  });
  const clipIds = new Set(pages.map((svg) => (svg.match(/id="(tile-clip-\d+)"/) || [])[1]));
  assert.equal(clipIds.size, tiles.total, 'clip ids must be unique per page');
});

test('print page transforms shift each tile by one usable page area', () => {
  const net = buildNet('mailer', dims);
  const tiles = computeTiles(net);
  const pages = renderPrintPages(net, tiles);
  const translateOf = (svg) => {
    const m = svg.match(/<g transform="translate\(([-\d.]+) ([-\d.]+)\)"/);
    return m ? [Number(m[1]), Number(m[2])] : null;
  };
  const t0 = translateOf(pages[0]);
  const t1 = translateOf(pages[1]);
  assert.ok(t0 && t1);
  assert.ok(Math.abs((t0[0] - t1[0]) - 186) < 0.01);
  assert.equal(t0[1], t1[1]);
});

test('export SVG is standalone with mm size, title, description and legend', () => {
  const net = buildNet('lidded', dims);
  const svg = renderExportSvg(net);
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="[\d.]+mm" height="[\d.]+mm" viewBox="/);
  assert.match(svg, /<title>뚜껑 있는 선물 상자 전개도<\/title>/);
  assert.match(svg, /<desc>/);
  assert.match(svg, /실선 = 자르기/);
  assert.match(svg, /파선 = 접기/);
  assert.match(svg, /안치수 가로 100mm, 세로 80mm, 높이 35mm, 두께 2mm/);
  assert.match(svg, /<\/svg>\s*$/);
  assert.doesNotMatch(svg, /NaN|undefined/);
});

test('exportFileName is a safe ASCII file name with dimensions', () => {
  const net = buildNet('mailer', { length: 100.5, width: 80, height: 35, thickness: 1.5 });
  const name = exportFileName(net);
  assert.equal(name, 'box-net-mailer-100p5x80x35-t1p5.svg');
  assert.match(name, /^[a-z0-9.-]+$/);
});
