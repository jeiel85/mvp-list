import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULTS, LIMITS, buildNet, validateDimensions, parseNumber, foldNet, projectFolded,
  computeTiles, normalizePreset, upsertPreset, removePreset, validatePresetName,
  classifyEdges, MAX_PRESETS, PRINT, round,
} from './logic.js';

const base = { length: 100, width: 80, height: 35, thickness: 2 };

function range(points, axis) {
  const vals = points.map((p) => p[axis]);
  return [Math.min(...vals), Math.max(...vals)];
}

test('parseNumber handles trimmed numbers, decimal commas and empty strings', () => {
  assert.equal(parseNumber(' 12.5 '), 12.5);
  assert.equal(parseNumber('12,5'), 12.5);
  assert.equal(parseNumber(42), 42);
  assert.ok(Number.isNaN(parseNumber('')));
  assert.ok(Number.isNaN(parseNumber('abc')));
  assert.ok(Number.isNaN(parseNumber(null)));
});

test('validateDimensions accepts defaults and returns numeric values', () => {
  const res = validateDimensions({
    length: String(DEFAULTS.length),
    width: String(DEFAULTS.width),
    height: String(DEFAULTS.height),
    thickness: String(DEFAULTS.thickness),
  });
  assert.equal(res.ok, true);
  assert.deepEqual(res.errors, {});
  assert.deepEqual(res.values, {
    length: DEFAULTS.length, width: DEFAULTS.width, height: DEFAULTS.height, thickness: DEFAULTS.thickness,
  });
});

test('validateDimensions reports Korean errors for missing, non-numeric and out-of-range values', () => {
  const res = validateDimensions({ length: '', width: 'abc', height: '5', thickness: '99' });
  assert.equal(res.ok, false);
  assert.equal(res.values, null);
  assert.deepEqual(Object.keys(res.errors).sort(), ['height', 'length', 'thickness', 'width']);
  assert.match(res.errors.length, /숫자/);
  assert.match(res.errors.width, /숫자/);
  assert.match(res.errors.height, new RegExp(`${LIMITS.height.min}~${LIMITS.height.max}`));
  assert.match(res.errors.thickness, /0\.2~6/);
});

test('validateDimensions rejects Infinity and does not mutate input', () => {
  const raw = { length: '100', width: '80', height: '35', thickness: '2' };
  assert.equal(validateDimensions(raw).ok, true);
  assert.deepEqual(raw, { length: '100', width: '80', height: '35', thickness: '2' });
  const res = validateDimensions({ ...raw, length: Infinity });
  assert.equal(res.ok, false);
  assert.match(res.errors.length, /유한/);
});

test('tuck-top mailer net contains walls, glue tab, lids and tuck flaps', () => {
  const net = buildNet('mailer', base);
  const ids = net.faces.map((f) => f.id);
  for (const id of ['front', 'left', 'right', 'back', 'glue', 'lid-top', 'tuck-top', 'lid-bottom', 'tuck-bottom']) {
    assert.ok(ids.includes(id), `missing face ${id}`);
  }
  assert.equal(net.style, 'mailer');
  assert.equal(net.faces.filter((f) => f.kind === 'tab').length, 1);
  assert.ok(net.faces.filter((f) => f.kind === 'dust').length === 4);
  assert.ok(net.cuts.length > 10);
  assert.ok(net.folds.length > 5);
  assert.ok(net.bounds.width > 0 && net.bounds.height > 0);
  assert.equal(net.faces.length, 13);
});

test('mailer outer size and flaps respond to material thickness', () => {
  const thin = buildNet('mailer', { ...base, thickness: 1 });
  const thick = buildNet('mailer', { ...base, thickness: 4 });
  assert.equal(thin.outer.length, 102);
  assert.equal(thick.outer.length, 108);
  assert.equal(thick.outer.width, 88);
  assert.equal(thick.outer.height, 43);
  assert.ok(thick.keyDims.glueWidth > thin.keyDims.glueWidth);
  assert.ok(thick.keyDims.tuckDepth > thin.keyDims.tuckDepth);
  assert.ok(thick.bounds.width > thin.bounds.width);
});

test('lidded gift box has a base tray and a slightly larger lid', () => {
  const net = buildNet('lidded', base);
  assert.deepEqual(net.components.sort(), ['base', 'lid']);
  assert.equal(net.keyDims.clearance, 0.5);
  assert.equal(net.keyDims.lidInner.length, base.length + 2 * base.thickness + 1);
  assert.equal(net.keyDims.lidInner.width, base.width + 2 * base.thickness + 1);
  assert.equal(net.keyDims.lidHeight, round(Math.max(12, Math.min(45, base.height * 0.45))));
  assert.equal(net.outer.lidLength, base.length + 4 * base.thickness + 1);
  assert.equal(net.outer.lidWidth, base.width + 4 * base.thickness + 1);
  assert.ok(net.faces.some((f) => f.id === 'lid-bottom'));
  assert.ok(net.faces.filter((f) => f.kind === 'tab').length === 8);
  const baseFaces = net.faces.filter((f) => f.component === 'base');
  const lidFaces = net.faces.filter((f) => f.component === 'lid');
  assert.equal(baseFaces.length, 9);
  assert.equal(lidFaces.length, 9);
});

test('lidded lid wall height is clamped for very short and very tall boxes', () => {
  const short = buildNet('lidded', { ...base, height: 15 });
  assert.equal(short.keyDims.lidHeight, 12);
  const tall = buildNet('lidded', { ...base, height: 180 });
  assert.equal(tall.keyDims.lidHeight, 45);
});

test('folded mailer has expected width, height and depth at full fold', () => {
  const net = buildNet('mailer', base);
  const flat = foldNet(net, 0);
  const flatPts = flat.faces.flatMap((f) => f.points3d);
  assert.ok(flatPts.every((p) => Math.abs(p[2]) < 1e-6), 'flat net should lie on z=0');
  const stillFlat = foldNet(net, -5);
  assert.ok(stillFlat.faces.flatMap((f) => f.points3d).every((p) => Math.abs(p[2]) < 1e-6));
  const folded = foldNet(net, 1);
  const pts = folded.faces.flatMap((f) => f.points3d);
  assert.ok(pts.every((p) => p.every(Number.isFinite)));
  const [minX, maxX] = range(pts, 0);
  const [minY, maxY] = range(pts, 1);
  const [minZ, maxZ] = range(pts, 2);
  assert.ok(Math.abs((maxX - minX) - base.length) < 0.5, `width ${maxX - minX}`);
  assert.ok(Math.abs((maxZ - minZ) - base.height) < 0.5, `height ${maxZ - minZ}`);
  assert.ok(Math.abs((maxY - minY) - (base.width + 4 * base.thickness)) < 0.5, `depth ${maxY - minY}`);
  const clamped = foldNet(net, 4);
  assert.equal(clamped.progress, 1);
});

test('fold progress is continuous and moves faces out of the flat plane', () => {
  const net = buildNet('lidded', base);
  const mid = foldNet(net, 0.5);
  const pts = mid.faces.flatMap((f) => f.points3d);
  const [, maxZ] = range(pts, 2);
  assert.ok(maxZ > 1, 'half folded should lift off the plane');
  assert.ok(maxZ < base.height + 1.5, 'half folded should not be fully assembled');
  const full = foldNet(net, 1);
  const fullPts = full.faces.flatMap((f) => f.points3d);
  assert.ok(fullPts.every((p) => p.every(Number.isFinite)));
  const [, fMaxZ] = range(fullPts, 2);
  assert.ok(Math.abs(fMaxZ - (base.height + 1.5)) < 0.01);
});

test('lidded lid ends centered and above the base at full fold', () => {
  const net = buildNet('lidded', base);
  const folded = foldNet(net, 1);
  const basePts = folded.faces.filter((f) => f.component === 'base').flatMap((f) => f.points3d);
  const lidPts = folded.faces.filter((f) => f.component === 'lid').flatMap((f) => f.points3d);
  const [bMinX, bMaxX] = range(basePts, 0);
  const [bMinY, bMaxY] = range(basePts, 1);
  const [bMinZ, bMaxZ] = range(basePts, 2);
  const [lMinX, lMaxX] = range(lidPts, 0);
  const [lMinY, lMaxY] = range(lidPts, 1);
  const [lMinZ, lMaxZ] = range(lidPts, 2);
  assert.ok(Math.abs((bMinX + bMaxX) / 2) < 0.01);
  assert.ok(Math.abs((bMinY + bMaxY) / 2) < 0.01);
  assert.ok(Math.abs((lMinX + lMaxX) / 2) < 0.01);
  assert.ok(Math.abs((lMinY + lMaxY) / 2) < 0.01);
  assert.ok(Math.abs(bMinZ) < 0.01 && Math.abs(bMaxZ - base.height) < 0.01);
  assert.ok(lMaxZ > bMaxZ, 'lid should sit above the base rim');
  assert.ok(lMinX < bMinX && lMaxX > bMaxX, 'lid should wrap outside base in X');
  assert.ok(lMinY < bMinY && lMaxY > bMaxY, 'lid should wrap outside base in Y');
  assert.ok(lMinZ > 0, 'lid walls should only cover the upper part of the base');
  assert.ok(lMinZ < bMaxZ, 'lid walls should overlap the base walls');
});

test('projectFolded returns finite projected faces with shading and bounds', () => {
  for (const style of ['mailer', 'lidded']) {
    const net = buildNet(style, base);
    const proj = projectFolded(foldNet(net, 0.65), { yaw: -35, elev: 30 });
    assert.equal(proj.faces.length, net.faces.length);
    assert.ok(proj.bounds.width > 0 && proj.bounds.height > 0);
    for (const f of proj.faces) {
      assert.equal(f.points2d.length, f.points.length);
      assert.ok(f.shade >= 0.55 && f.shade <= 1);
      assert.ok(Number.isFinite(f.depth));
      for (const [x, y] of f.points2d) assert.ok(Number.isFinite(x) && Number.isFinite(y));
    }
    for (let i = 1; i < proj.faces.length; i += 1) {
      assert.ok(proj.faces[i - 1].depth >= proj.faces[i].depth, 'faces should be sorted far to near');
    }
  }
});

test('classifyEdges separates shared creases from outer cut edges', () => {
  const faces = [
    { points: [[0, 0], [10, 0], [10, 10], [0, 10]] },
    { points: [[10, 0], [20, 0], [20, 10], [10, 10]] },
  ];
  const { cuts, folds } = classifyEdges(faces);
  assert.equal(folds.length, 1);
  assert.equal(cuts.length, 6);
});

test('computeTiles fits a small net onto one centered A4 page', () => {
  const net = buildNet('mailer', { length: 40, width: 30, height: 20, thickness: 1 });
  const tiles = computeTiles(net);
  assert.equal(tiles.cols, 1);
  assert.equal(tiles.rows, 1);
  assert.equal(tiles.total, 1);
  assert.equal(tiles.needsTiling, false);
  const page = tiles.pages[0];
  assert.equal(page.offsetX + net.bounds.minX, PRINT.marginX + (PRINT.usableW - net.bounds.width) / 2);
  assert.ok(page.offsetX + net.bounds.width <= PRINT.marginX + PRINT.usableW + 1e-6);
  assert.ok(page.offsetY + net.bounds.height <= PRINT.marginTop + PRINT.usableH + 1e-6);
});

test('computeTiles splits a large net into ordered A4 tiles covering the whole net', () => {
  const net = buildNet('mailer', base);
  const tiles = computeTiles(net);
  assert.ok(tiles.total > 1);
  assert.equal(tiles.total, tiles.cols * tiles.rows);
  assert.equal(tiles.pages.length, tiles.total);
  assert.equal(tiles.needsTiling, true);
  tiles.pages.forEach((p, i) => {
    assert.equal(p.pageNumber, i + 1);
    assert.equal(p.total, tiles.total);
  });
  const first = tiles.pages[0];
  const rightNeighbor = tiles.pages[1];
  assert.equal(first.col, 0);
  assert.equal(rightNeighbor.col, 1);
  assert.ok(Math.abs((first.offsetX - rightNeighbor.offsetX) - PRINT.usableW) < 1e-6);
  const last = tiles.pages[tiles.total - 1];
  assert.equal(last.row, tiles.rows - 1);
  assert.equal(last.col, tiles.cols - 1);
  const coveredW = (last.col + 1) * PRINT.usableW;
  const coveredH = (last.row + 1) * PRINT.usableH;
  assert.ok(coveredW >= net.bounds.width);
  assert.ok(coveredH >= net.bounds.height);
  assert.ok(coveredW - net.bounds.width < PRINT.usableW);
  assert.ok(coveredH - net.bounds.height < PRINT.usableH);
});

test('lidded box net tiles correctly for default dimensions', () => {
  const net = buildNet('lidded', base);
  const tiles = computeTiles(net);
  assert.equal(tiles.total, tiles.cols * tiles.rows);
  assert.ok(tiles.total >= 2);
  assert.ok(tiles.pages[0].offsetX + net.bounds.width > PRINT.marginX + PRINT.usableW);
});

test('preset name validation and normalization reject bad data', () => {
  assert.match(validatePresetName(''), /이름/);
  assert.match(validatePresetName('   '), /이름/);
  assert.match(validatePresetName('가'.repeat(31)), /30자/);
  assert.equal(validatePresetName('머그컵 포장'), '');
  assert.equal(normalizePreset(null), null);
  assert.equal(normalizePreset({ name: '', style: 'mailer', ...base }), null);
  assert.equal(normalizePreset({ name: 'x', style: 'unknown', ...base }), null);
  assert.equal(normalizePreset({ name: 'x', style: 'mailer', ...base, length: 5 }), null);
});

test('normalizePreset keeps valid data and fills id/createdAt', () => {
  const p = normalizePreset({ name: '  머그컵  ', style: 'mailer', ...base, createdAt: 123 });
  assert.equal(p.name, '머그컵');
  assert.equal(p.style, 'mailer');
  assert.equal(p.length, 100);
  assert.equal(p.createdAt, 123);
  assert.ok(typeof p.id === 'string' && p.id.length > 0);
});

test('upsertPreset adds, updates by name without duplicating, and enforces limit', () => {
  const a = normalizePreset({ id: 'a', name: '상자 A', style: 'mailer', ...base });
  const b = normalizePreset({ id: 'b', name: '상자 B', style: 'lidded', ...base });
  const added = upsertPreset([], a);
  assert.equal(added.list.length, 1);
  assert.equal(added.updated, false);
  const second = upsertPreset(added.list, b);
  assert.equal(second.list.length, 2);
  const updated = upsertPreset(second.list, { ...a, name: '상자 A', length: 120 });
  assert.equal(updated.updated, true);
  assert.equal(updated.list.length, 2);
  const same = updated.list.find((p) => p.name === '상자 A');
  assert.equal(same.id, 'a');
  assert.equal(same.length, 120);
  const full = upsertPreset(second.list, { ...a, name: '상자 C' }, 2);
  assert.equal(full.overflow, true);
  assert.equal(full.list.length, 2);
});

test('removePreset removes only the matching id and tolerates bad input', () => {
  const list = [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
  ];
  assert.deepEqual(removePreset(list, 'a').map((p) => p.id), ['b']);
  assert.deepEqual(removePreset(list, 'zzz').map((p) => p.id), ['a', 'b']);
  assert.deepEqual(removePreset(null, 'a'), []);
  assert.equal(MAX_PRESETS, 24);
});
