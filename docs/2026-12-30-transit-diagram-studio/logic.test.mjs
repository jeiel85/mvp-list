import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from './logic.js';

const city = () => L.createProject({ id: 'p1', template: 'city', now: 10 });
const campus = () => L.createProject({ id: 'p2', template: 'campus', now: 10 });
const blank = () => L.createProject({ id: 'p3', template: 'blank', now: 10 });

test('snap rounds to the 24-unit grid', () => {
  assert.equal(L.GRID, 24);
  assert.equal(L.snap(0), 0);
  assert.equal(L.snap(11), 0);
  assert.equal(L.snap(13), 24);
  assert.equal(L.snap(-13), -24);
  assert.deepEqual(L.snapPoint({ x: 25, y: -13 }), { x: 24, y: -24 });
  assert.deepEqual(L.snapPoint({ x: -11, y: 11 }), { x: 0, y: 0 });
});

test('validateName trims, rejects empty, and enforces max length', () => {
  assert.deepEqual(L.validateName('  정문  ', { label: '역 이름' }), { ok: true, value: '정문', error: '' });
  const empty = L.validateName('   ', { label: '역 이름' });
  assert.equal(empty.ok, false);
  assert.match(empty.error, /역 이름/);
  const long = L.validateName('가'.repeat(31), { label: '역 이름', max: 30 });
  assert.equal(long.ok, false);
  assert.match(long.error, /30자/);
  assert.equal(L.validateName('', { label: '지도 제목', max: 60, required: false }).ok, true);
});

test('makeId picks the smallest unused suffix', () => {
  assert.equal(L.makeId('s', []), 's1');
  assert.equal(L.makeId('s', ['s1', 's2']), 's3');
  assert.equal(L.makeId('s', ['s2']), 's1');
});

test('blank template starts with one empty line and no stations', () => {
  const p = blank();
  assert.equal(p.stations.length, 0);
  assert.equal(p.lines.length, 1);
  assert.equal(p.lines[0].stationIds.length, 0);
  assert.equal(p.name, '새 노선도');
});

test('campus template has valid references and grid-aligned coordinates', () => {
  const p = campus();
  assert.equal(p.name, '캠퍼스 안내도');
  assert.equal(p.stations.length, 8);
  assert.equal(p.lines.length, 2);
  const ids = new Set(p.stations.map((s) => s.id));
  for (const st of p.stations) {
    assert.equal(st.x % L.GRID, 0);
    assert.equal(st.y % L.GRID, 0);
  }
  for (const line of p.lines) {
    assert.ok(line.stationIds.length > 1);
    for (const id of line.stationIds) assert.ok(ids.has(id), `missing ${id}`);
  }
  const shared = p.lines[0].stationIds.filter((id) => p.lines[1].stationIds.includes(id));
  assert.ok(shared.length >= 2);
});

test('city template has three lines with interchanges', () => {
  const p = city();
  assert.equal(p.lines.length, 3);
  assert.equal(p.stations.length, 11);
  const central = p.stations.find((s) => s.name === '중앙역');
  assert.ok(L.isInterchange(central, p.lines));
  const terminal = p.stations.find((s) => s.name === '종합터미널');
  assert.equal(L.isInterchange(terminal, p.lines), false);
  const ids = new Set(p.stations.map((s) => s.id));
  for (const line of p.lines) {
    for (const id of line.stationIds) assert.ok(ids.has(id));
  }
});

test('octilinearPoints routes at 45 degrees then straight', () => {
  assert.deepEqual(L.octilinearPoints({ x: 0, y: 0 }, { x: 96, y: 0 }), [{ x: 0, y: 0 }, { x: 96, y: 0 }]);
  assert.deepEqual(L.octilinearPoints({ x: 0, y: 0 }, { x: 0, y: 72 }), [{ x: 0, y: 0 }, { x: 0, y: 72 }]);
  assert.deepEqual(L.octilinearPoints({ x: 0, y: 0 }, { x: 48, y: 48 }), [{ x: 0, y: 0 }, { x: 48, y: 48 }]);
  assert.deepEqual(L.octilinearPoints({ x: 0, y: 0 }, { x: 144, y: 96 }), [
    { x: 0, y: 0 }, { x: 96, y: 96 }, { x: 144, y: 96 },
  ]);
  assert.deepEqual(L.octilinearPoints({ x: 144, y: 96 }, { x: 0, y: 0 }), [
    { x: 144, y: 96 }, { x: 48, y: 0 }, { x: 0, y: 0 },
  ]);
});

test('linePathD draws one continuous path per line and handles empty lines', () => {
  const p = blank();
  assert.equal(L.linePathD(p, p.lines[0]), '');
  const withStations = L.addLine(L.addLine(p), { name: '2호선', color: '#dc2626' });
  const l1 = withStations.lines[0];
  const a = L.addStation(withStations, { x: 0, y: 0, name: 'A', lineId: l1.id });
  const b = L.addStation(a, { x: 96, y: 48, name: 'B', lineId: l1.id });
  const c = L.addStation(b, { x: 192, y: 48, name: 'C', lineId: l1.id });
  const d = L.linePathD(c, c.lines[0]);
  assert.match(d, /^M 0 0 L 48 48 L 96 48 L 192 48$/);
  assert.equal(d.split('M ').length - 1, 1);
});

test('addStation snaps to grid, names automatically, and appends to a line', () => {
  const p = blank();
  const one = L.addStation(p, { x: 35, y: 13, lineId: p.lines[0].id });
  assert.equal(one.stations.length, 1);
  assert.deepEqual({ x: one.stations[0].x, y: one.stations[0].y }, { x: 24, y: 24 });
  assert.equal(one.stations[0].name, '역 1');
  assert.deepEqual(one.lines[0].stationIds, [one.stations[0].id]);
  const two = L.addStation(one, { x: -20, y: 0, name: '  광장  ', lineId: p.lines[0].id });
  assert.equal(two.stations[1].name, '광장');
  assert.deepEqual(two.lines[0].stationIds, [one.stations[0].id, two.stations[1].id]);
  const three = L.addStation(two, { x: 0, y: 0 });
  assert.equal(three.stations[2].name, '역 3');
  assert.equal(three.lines[0].stationIds.length, 2);
});

test('moveStation snaps and rejects non-finite coordinates', () => {
  const p = blank();
  const one = L.addStation(p, { x: 24, y: 48, name: 'A' });
  const id = one.stations[0].id;
  const moved = L.moveStation(one, id, 100, -49);
  assert.deepEqual({ x: moved.stations[0].x, y: moved.stations[0].y }, { x: 96, y: -48 });
  assert.equal(L.moveStation(one, id, NaN, 0), one);
  assert.equal(L.moveStation(one, 'nope', 10, 10), one);
  assert.equal(one.stations[0].x, 24);
});

test('renameStation ignores empty names and trims valid ones', () => {
  const p = blank();
  const one = L.addStation(p, { x: 0, y: 0, name: 'A' });
  const id = one.stations[0].id;
  assert.equal(L.renameStation(one, id, '   '), one);
  assert.equal(L.renameStation(one, id, '가'.repeat(31)), one);
  const renamed = L.renameStation(one, id, '  시청  ');
  assert.equal(renamed.stations[0].name, '시청');
});

test('interchange is forced by flag or by belonging to two lines', () => {
  const p = city();
  const central = p.stations.find((s) => s.name === '중앙역');
  assert.equal(L.isInterchange(central, p.lines), true);
  const terminal = p.stations.find((s) => s.name === '종합터미널');
  const forced = L.setInterchange(p, terminal.id, true);
  assert.equal(forced.stations.find((s) => s.id === terminal.id).interchange, true);
  assert.equal(L.isInterchange(forced.stations.find((s) => s.id === terminal.id), forced.lines), true);
  const off = L.setInterchange(forced, central.id, false);
  assert.equal(L.isInterchange(off.stations.find((s) => s.id === central.id), off.lines), true);
});

test('removeStation removes it from every line and leaves source untouched', () => {
  const p = city();
  const before = JSON.stringify(p);
  const central = p.stations.find((s) => s.name === '중앙역');
  const next = L.removeStation(p, central.id);
  assert.equal(next.stations.length, p.stations.length - 1);
  for (const line of next.lines) assert.equal(line.stationIds.includes(central.id), false);
  assert.equal(JSON.stringify(p), before);
  assert.equal(L.removeStation(p, 'missing'), p);
});

test('line membership can be toggled, and station order can be changed', () => {
  const p = blank();
  const withLine = L.addLine(p, { name: '2호선' });
  const l1 = withLine.lines[0];
  let next = L.addStation(withLine, { x: 0, y: 0, name: 'A', lineId: l1.id });
  next = L.addStation(next, { x: 96, y: 0, name: 'B', lineId: l1.id });
  next = L.addStation(next, { x: 192, y: 0, name: 'C', lineId: l1.id });
  const [a, b, c] = next.stations.map((s) => s.id);
  const l2 = next.lines[1].id;
  const added = L.toggleStationInLine(next, l2, b, true);
  assert.deepEqual(added.lines[1].stationIds, [b]);
  assert.equal(L.addStationToLine(added, l2, b), added);
  const removed = L.toggleStationInLine(added, l2, b, false);
  assert.deepEqual(removed.lines[1].stationIds, []);
  const moved = L.moveStationInLine(next, l1.id, 2, -1);
  assert.deepEqual(moved.lines[0].stationIds, [a, c, b]);
  assert.equal(L.moveStationInLine(next, l1.id, 0, -1), next);
  assert.equal(L.moveStationInLine(next, l1.id, 2, 1), next);
});

test('addLine uses palette colors and removeLine keeps at least one line', () => {
  const p = blank();
  const two = L.addLine(p);
  assert.equal(two.lines.length, 2);
  assert.equal(two.lines[1].name, '노선 2');
  assert.equal(two.lines[1].color, L.PALETTE[1]);
  assert.equal(two.lines[1].width, L.DEFAULT_WIDTH);
  const three = L.addLine(two, { name: '공항선', color: '#ABCDEF', width: 99 });
  assert.equal(three.lines[2].color, '#abcdef');
  assert.equal(three.lines[2].width, L.MAX_WIDTH);
  assert.equal(L.removeLine(p, p.lines[0].id), p);
  const removed = L.removeLine(three, three.lines[1].id);
  assert.equal(removed.lines.length, 2);
});

test('updateLine validates name, color and width', () => {
  const p = blank();
  const id = p.lines[0].id;
  assert.equal(L.updateLine(p, id, { name: ' ' }), p);
  assert.equal(L.updateLine(p, id, { color: 'red' }), p);
  const ok = L.updateLine(p, id, { name: '  순환선 ', color: '#AABBCC', width: 100 });
  assert.equal(ok.lines[0].name, '순환선');
  assert.equal(ok.lines[0].color, '#aabbcc');
  assert.equal(ok.lines[0].width, L.MAX_WIDTH);
  const narrow = L.updateLine(ok, id, { width: -5 });
  assert.equal(narrow.lines[0].width, L.MIN_WIDTH);
});

test('projectBounds covers all stations and has a fallback for empty maps', () => {
  assert.deepEqual(L.projectBounds(blank()), { minX: 0, minY: 0, maxX: 960, maxY: 640 });
  const p = campus();
  const b = L.projectBounds(p);
  assert.equal(b.minX, 120);
  assert.equal(b.maxX, 888);
  assert.equal(b.minY, 192);
  assert.equal(b.maxY, 480);
});

test('export layout reacts to title, legend and credit options', () => {
  const p = city();
  const full = L.buildExportLayout(p, { showTitle: true, showLegend: true, showCredit: true });
  assert.ok(full.title && full.title.text === '작은 도시 노선도');
  assert.ok(full.legend && full.legend.rows === 3);
  assert.ok(full.credit);
  const bare = L.buildExportLayout(p, { showTitle: false, showLegend: false, showCredit: false });
  assert.equal(bare.title, null);
  assert.equal(bare.legend, null);
  assert.equal(bare.credit, null);
  assert.ok(bare.viewBox.h < full.viewBox.h);
  const emptyTitled = L.createProject({ template: 'blank', now: 0 });
  assert.equal(L.buildExportLayout(emptyTitled).title.text, '새 노선도');
});

test('renderMapSvg includes title, legend and optional credit', () => {
  const p = city();
  const svg = L.renderMapSvg(p, { pixelRatio: 2 });
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /viewBox="[-\d. ]+"/);
  assert.match(svg, /width="\d+"/);
  assert.match(svg, /작은 도시 노선도/);
  assert.match(svg, / stroke="#2563eb"/);
  assert.match(svg, /3호선/);
  assert.match(svg, /노선도 공방/);
  const noLegend = L.renderMapSvg(p, { showLegend: false, showCredit: false });
  assert.doesNotMatch(noLegend, /3호선/);
  assert.doesNotMatch(noLegend, /노선도 공방/);
  const pixel = L.buildExportLayout(p).viewBox.w * 2;
  assert.match(svg, new RegExp(`width="${Math.round(pixel)}"`));
});

test('renderMapSvg escapes user text in XML', () => {
  let p = blank();
  p = L.addStation(p, { x: 0, y: 0, name: 'A&B <역> "인용"', lineId: p.lines[0].id });
  p = { ...p, title: '<script>alert(1)</script>' };
  const svg = L.renderMapSvg(p);
  assert.equal(svg.includes('<script>'), false);
  assert.match(svg, /A&amp;B &lt;역&gt; &quot;인용&quot;/);
  assert.match(svg, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.equal(L.escapeXml(`'"&<>`), '&apos;&quot;&amp;&lt;&gt;');
});

test('screen rendering marks the selected station and hides grid in export', () => {
  const p = city();
  const first = p.stations[0];
  const screen = L.renderMapInner(p, { mode: 'screen', viewBox: { x: 0, y: 0, w: 960, h: 640 }, selectedStationId: first.id });
  assert.match(screen, /dot-grid/);
  assert.match(screen, /#f97316/);
  const plain = L.renderMapInner(p, { mode: 'screen', viewBox: { x: 0, y: 0, w: 960, h: 640 } });
  assert.doesNotMatch(plain, /#f97316/);
  const exported = L.renderMapInner(p, { mode: 'export', layout: L.buildExportLayout(p) });
  assert.doesNotMatch(exported, /dot-grid/);
});

test('safeFileName removes unsafe characters', () => {
  assert.equal(L.safeFileName('  캠퍼스 / 안내도: 2026?  '), '캠퍼스-안내도-2026');
  assert.equal(L.safeFileName(''), '노선도');
  assert.equal(L.safeFileName('///'), '노선도');
});

test('sanitizeProject repairs broken saved data', () => {
  const raw = {
    id: 'p9',
    name: '  저장된 지도  ',
    title: 123,
    stations: [
      { id: 'a', name: 'A', x: 25, y: 13, interchange: 1 },
      { id: 'a', name: '', x: 'oops', y: 48 },
      null,
    ],
    lines: [
      { id: 'l1', name: '1호선', color: 'blue', width: 120, stationIds: ['a', 'a', 'ghost'] },
      { id: 'l1', name: '', color: '#ff0000', width: 1, stationIds: [] },
    ],
    updatedAt: 'x',
  };
  const p = L.sanitizeProject(raw);
  assert.equal(p.stations.length, 2);
  assert.notEqual(p.stations[0].id, p.stations[1].id);
  assert.equal(p.stations[0].x, 24);
  assert.equal(p.stations[0].y, 24);
  assert.equal(p.stations[0].interchange, true);
  assert.equal(p.stations[1].name, '역 2');
  assert.equal(p.lines.length, 2);
  assert.equal(p.lines[0].color, L.PALETTE[0]);
  assert.equal(p.lines[0].width, L.MAX_WIDTH);
  assert.equal(p.lines[0].stationIds.length, 1);
  assert.notEqual(p.lines[0].id, p.lines[1].id);
  assert.equal(p.lines[1].width, L.MIN_WIDTH);
  assert.equal(p.title, '');
  assert.equal(p.name, '저장된 지도');
  assert.equal(p.updatedAt, 0);
});

test('sanitizeProject always leaves at least one line', () => {
  const p = L.sanitizeProject({ id: 'p1', name: '빈', stations: [], lines: [] });
  assert.equal(p.lines.length, 1);
  assert.equal(L.sanitizeProject(null), null);
  assert.equal(L.sanitizeProject([]), null);
});

test('sanitizeStore dedupes projects and repairs activeId', () => {
  const store = L.sanitizeStore({
    activeId: 'missing',
    projects: [{ id: 'p1', name: '첫째', stations: [], lines: [] }, { id: 'p1', name: '둘째', stations: [], lines: [] }],
  });
  assert.equal(store.projects.length, 2);
  assert.notEqual(store.projects[0].id, store.projects[1].id);
  assert.equal(store.activeId, store.projects[0].id);
  assert.equal(L.sanitizeStore({ projects: [] }), null);
  assert.equal(L.sanitizeStore({ projects: [null] }), null);
  assert.equal(L.sanitizeStore('nope'), null);
});

test('parseStore round-trips valid JSON and rejects garbage', () => {
  assert.equal(L.parseStore(''), null);
  assert.equal(L.parseStore('{oops'), null);
  assert.equal(L.parseStore('{"projects":"no"}'), null);
  const store = L.createDefaultStore(123);
  const parsed = L.parseStore(JSON.stringify(store));
  assert.deepEqual(parsed, store);
});

test('createDefaultStore contains one city project', () => {
  const store = L.createDefaultStore(5);
  assert.equal(store.version, 1);
  assert.equal(store.projects.length, 1);
  assert.equal(store.activeId, store.projects[0].id);
  assert.equal(store.projects[0].lines.length, 3);
  assert.equal(store.projects[0].name, '작은 도시 노선도');
});

test('TEMPLATES exposes blank, campus and city choices', () => {
  assert.deepEqual(L.TEMPLATES.map((t) => t.id), ['blank', 'campus', 'city']);
  for (const t of L.TEMPLATES) assert.ok(t.name && t.desc && t.projectName);
});

test('zoomView keeps the anchor fixed and clamps view width', () => {
  const view = { x: 0, y: 0, w: 960, h: 640 };
  const zoomed = L.zoomView(view, 2, { x: 100, y: 100 });
  assert.equal(zoomed.w, 480);
  assert.equal(zoomed.h, 320);
  assert.equal(zoomed.x, 50);
  assert.equal(zoomed.y, 50);
  const out = L.zoomView(view, 1000, { x: 0, y: 0 });
  assert.equal(out.w, L.MIN_VIEW_WIDTH);
  assert.equal(out.x, 0);
  const far = L.zoomView(view, 0.0001, { x: 0, y: 0 });
  assert.equal(far.w, L.MAX_VIEW_WIDTH);
  assert.equal(L.zoomView(view, NaN, null), view);
  assert.equal(L.zoomView(view, 2).w, 480);
});

test('stationMemberships lists every line containing a station', () => {
  const p = campus();
  const shared = p.stations.find((s) => s.name === '정문');
  assert.equal(L.stationMemberships(p, shared.id).length, 2);
  const only = p.stations.find((s) => s.name === '기숙사');
  assert.equal(L.stationMemberships(p, only.id).length, 1);
  assert.deepEqual(L.stationMemberships(p, 'ghost'), []);
});

test('all project mutations leave the input project unchanged', () => {
  const p = city();
  const snapshot = JSON.stringify(p);
  const line = p.lines[0];
  const sid = p.stations[0].id;
  L.addStation(p, { x: 0, y: 0, lineId: line.id });
  L.moveStation(p, sid, 480, 480);
  L.renameStation(p, sid, '바뀐역');
  L.setInterchange(p, sid, true);
  L.removeStation(p, sid);
  L.addLine(p);
  L.removeLine(p, line.id);
  L.updateLine(p, line.id, { name: '새 이름', color: '#000000', width: 12 });
  L.addStationToLine(p, p.lines[1].id, sid);
  L.removeStationFromLine(p, line.id, sid);
  L.moveStationInLine(p, line.id, 0, 1);
  L.toggleStationInLine(p, p.lines[1].id, sid, true);
  assert.equal(JSON.stringify(p), snapshot);
});
