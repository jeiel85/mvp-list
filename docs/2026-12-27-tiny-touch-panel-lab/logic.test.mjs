import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from './logic.js';

const rectDevice = () => ({ w: 320, h: 240, shape: 'rect', grid: 8, bg: '#0b0f14' });
const roundDevice = () => ({ w: 240, h: 240, shape: 'round', grid: 8, bg: '#0b0f14' });

test('contrast ratio follows WCAG and normalizes hex colors', () => {
  assert.equal(Math.round(L.contrastRatio('#000000', '#ffffff')), 21);
  assert.equal(L.contrastRatio('#1d4ed8', '#1d4ed8'), 1);
  assert.equal(L.normalizeHex('#ABC'), '#aabbcc');
  assert.equal(L.normalizeHex('rgb(0,0,0)', '#000000'), '#000000');
  assert.equal(L.contrastRatio('nope', '#fff'), 0);
  assert.ok(L.contrastRatio('#e8eef5', '#111821') > 4.5);
});

test('text width estimates Hangul wider than Latin and scales with font size', () => {
  assert.equal(L.estimateTextWidth('', 16), 0);
  assert.ok(L.estimateTextWidth('온도', 16) > L.estimateTextWidth('ab', 16));
  assert.equal(L.estimateTextWidth('온도', 32), L.estimateTextWidth('온도', 16) * 2);
});

test('snap, clamp and clampWidget keep widgets on the grid inside the screen', () => {
  assert.equal(L.snap(13, 8), 16);
  assert.equal(L.snap(-3, 8), 0);
  assert.equal(L.clamp(10, 16, 100), 16);
  assert.equal(L.clamp(150, 0, 120), 120);
  const w = L.clampWidget({ id: 'a', type: 'button', x: 310, y: -12, w: 300, h: 20 }, rectDevice(), 8);
  assert.ok(w.x >= 0 && w.y >= 0 && w.x + w.w <= 320 && w.y + w.h <= 240);
  assert.equal(w.x % 8, 0);
  assert.deepEqual({ x: w.x, y: w.y, w: w.w, h: w.h }, { x: 16, y: 0, w: 304, h: 24 });
});

test('createWidget applies type defaults and sanitizes values', () => {
  const t = L.createWidget('toggle', { id: 'x', value: 1 });
  assert.equal(t.value, true);
  assert.equal(t.fg, L.WIDGET_DEFAULTS.toggle.fg);
  assert.equal(L.createWidget('slider', { value: 150 }).value, 100);
  assert.equal(L.createWidget('sensor', { value: 'bad' }).value, 0);
  assert.equal(L.createWidget('label', { bg: 'not-a-color' }).bg, L.WIDGET_DEFAULTS.label.bg);
  assert.throws(() => L.createWidget('hologram'), /알 수 없는 위젯/);
});

test('addWidget generates unique ids and places widgets without overlap', () => {
  let widgets = [];
  widgets = L.addWidget(widgets, 'toggle', rectDevice(), 8);
  widgets = L.addWidget(widgets, 'button', rectDevice(), 8);
  widgets = L.addWidget(widgets, 'slider', rectDevice(), 8);
  assert.deepEqual(widgets.map((w) => w.id), ['toggle-1', 'button-1', 'slider-1']);
  assert.equal(new Set(widgets.map((w) => w.id)).size, 3);
  for (let i = 0; i < widgets.length; i += 1) {
    assert.ok(L.insideDevice(widgets[i], rectDevice()));
    for (let j = i + 1; j < widgets.length; j += 1) {
      assert.equal(L.rectsOverlap(widgets[i], widgets[j]), false);
    }
  }
});

test('addWidget finds a spot fully inside a round screen', () => {
  const widgets = L.addWidget([], 'toggle', roundDevice(), 8);
  assert.equal(widgets.length, 1);
  assert.ok(L.insideDevice(widgets[0], roundDevice()));
  assert.equal(L.lintWidgets(widgets, roundDevice()).length, 0);
});

test('addWidget picks the least-overlapping spot when the page is crowded', () => {
  const device = { w: 160, h: 120, shape: 'rect', grid: 8, bg: '#0b0f14' };
  let widgets = [
    L.createWidget('button', { id: 'a', x: 0, y: 0, w: 160, h: 64, text: '하나' }),
    L.createWidget('button', { id: 'b', x: 0, y: 64, w: 160, h: 32, text: '둘' }),
  ];
  widgets = L.addWidget(widgets, 'toggle', device, 8);
  const added = widgets[widgets.length - 1];
  assert.equal(added.y, 72);
  assert.ok(L.insideDevice(added, device));
  assert.equal(L.overlapArea(added, widgets[1]), 136 * 24);
  assert.equal(L.overlapArea({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 }), 0);
  assert.equal(L.overlapArea({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 }), 25);
});

test('updateWidget clamps geometry but never changes id or type', () => {
  const widgets = [L.createWidget('button', { id: 'b-1', x: 8, y: 8, w: 120, h: 48 })];
  const moved = L.updateWidget(widgets, 'b-1', { x: 999, y: -50, type: 'label', id: 'hack' }, rectDevice(), 8);
  assert.equal(moved[0].id, 'b-1');
  assert.equal(moved[0].type, 'button');
  assert.equal(moved[0].x + moved[0].w, 320);
  assert.equal(moved[0].y, 0);
  assert.equal(L.updateWidget(widgets, 'missing', { x: 0 }, rectDevice(), 8), widgets);
});

test('removeWidget, duplicateWidget and moveWidget behave predictably', () => {
  let widgets = [
    L.createWidget('toggle', { id: 'a', x: 8, y: 8, w: 120, h: 48 }),
    L.createWidget('button', { id: 'b', x: 160, y: 8, w: 120, h: 48 }),
  ];
  assert.deepEqual(L.removeWidget(widgets, 'a').map((w) => w.id), ['b']);
  const duped = L.duplicateWidget(widgets, 'a', rectDevice(), 8);
  assert.equal(duped.length, 3);
  assert.equal(duped[2].id, 'toggle-1');
  assert.ok(L.insideDevice(duped[2], rectDevice()));
  assert.equal(L.rectsOverlap(duped[0], duped[2]), false);
  assert.deepEqual(L.moveWidget(widgets, 'a', 'forward').map((w) => w.id), ['b', 'a']);
  assert.deepEqual(L.moveWidget(widgets, 'a', 'backward').map((w) => w.id), ['a', 'b']);
  assert.deepEqual(L.moveWidget(widgets, 'b', 'forward').map((w) => w.id), ['a', 'b']);
  assert.equal(L.moveWidget(widgets, 'missing', 'forward'), widgets);
});

test('fitWidgetInDevice pulls an oversized widget back inside', () => {
  const widgets = [{ ...L.createWidget('button', { id: 'b', x: 280, y: 200, w: 120, h: 80 }) }];
  const fitted = L.fitWidgetInDevice(widgets, 'b', rectDevice());
  assert.equal(fitted[0].x, 280);
  assert.equal(fitted[0].w, 40);
  assert.equal(fitted[0].h, 40);
  assert.equal(L.fitWidgetInDevice(fitted, 'missing', rectDevice()), fitted);
});

test('project and page operations create, rename and remove pages safely', () => {
  let project = L.createProject();
  assert.equal(project.pages.length, 1);
  assert.match(project.pages[0].id, /^page-/);
  project = L.addPage(project);
  project = L.addPage(project);
  assert.deepEqual(project.pages.map((p) => p.name), ['페이지 1', '페이지 2', '페이지 3']);
  assert.equal(new Set(project.pages.map((p) => p.id)).size, 3);
  project = L.renamePage(project, project.pages[1].id, '  거실  ');
  assert.equal(project.pages[1].name, '거실');
  const unchanged = L.renamePage(project, project.pages[1].id, '   ');
  assert.equal(unchanged.pages[1].name, '거실');
  project = L.removePage(project, project.pages[0].id);
  assert.equal(project.pages.length, 2);
  project = L.removePage(project, project.pages[0].id);
  assert.equal(project.pages.length, 1);
  assert.equal(L.removePage(project, project.pages[0].id), project);
  assert.equal(L.getPage(project, 'nope').id, project.pages[0].id);
});

test('validateDevice accepts presets and explains invalid input in Korean', () => {
  const ok = L.validateDevice({ w: 320, h: 240, shape: 'rect', grid: 8, bg: '#0B0F14' });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.device, { w: 320, h: 240, shape: 'rect', grid: 8, bg: '#0b0f14' });
  assert.equal(L.validateDevice({ w: 64, h: 800, shape: 'round', grid: 32 }).ok, true);
  for (const bad of [
    { w: 63, h: 240, grid: 8 },
    { w: 320, h: 801, grid: 8 },
    { w: 320.5, h: 240, grid: 8 },
    { w: 320, h: 240, grid: 3 },
    { w: 320, h: 240, grid: 64 },
  ]) {
    const res = L.validateDevice(bad);
    assert.equal(res.ok, false);
    assert.ok(res.errors.length > 0);
    assert.match(res.errors[0], /사이 정수여야 해요/);
  }
  assert.equal(L.validateDevice({ w: 201, h: 240, grid: 8, shape: 'weird', bg: 'x' }).device.shape, 'rect');
  assert.equal(L.validateDevice({ w: 201, h: 240, grid: 8, bg: 'x' }).device.bg, L.DEFAULT_BG);
});

test('applyDevice clamps and snaps widgets, and leaves the project alone when invalid', () => {
  let project = L.createProject(rectDevice());
  project.pages[0].widgets = [L.createWidget('button', { id: 'b', x: 200, y: 160, w: 112, h: 64 })];
  const shrunk = L.applyDevice(project, { w: 200, h: 160 });
  assert.equal(shrunk.ok, true);
  const w = shrunk.project.pages[0].widgets[0];
  assert.ok(w.x + w.w <= 200 && w.y + w.h <= 160);
  assert.equal(w.x % 8, 0);
  const bad = L.applyDevice(project, { w: 10 });
  assert.equal(bad.ok, false);
  assert.equal(bad.project, project);
  assert.equal(project.pages[0].widgets[0].x, 200);
  const round = L.applyDevice(project, { w: 240, h: 240, shape: 'round', grid: 16 });
  assert.equal(round.ok, true);
  assert.equal(round.project.device.shape, 'round');
  assert.equal(round.project.pages[0].widgets[0].x % 16, 0);
});

test('formatValue and widgetTextLayout describe what the renderer draws', () => {
  assert.equal(L.formatValue(L.createWidget('sensor', { value: 23.5, unit: '°C' })), '23.5°C');
  assert.equal(L.formatValue(L.createWidget('sensor', { value: 23, unit: '°C' })), '23°C');
  assert.equal(L.formatValue(L.createWidget('slider', { value: 60, unit: '%' })), '60%');
  assert.equal(L.formatValue(L.createWidget('gauge', { value: 155, unit: '%' })), '100%');
  assert.equal(L.formatValue(L.createWidget('toggle', { value: true })), '켜짐');
  const series = L.chartSeries({ id: 'chart-1' });
  assert.equal(series.length, 12);
  assert.ok(series.every((v) => v >= 0 && v <= 100));
  assert.deepEqual(L.chartSeries({ id: 'chart-1' }), series);
  assert.notDeepEqual(L.chartSeries({ id: 'chart-2' }), series);

  const slider = L.createWidget('slider', { id: 's', x: 8, y: 8, w: 200, h: 60, value: 40, unit: '%' });
  const layout = L.widgetTextLayout(slider);
  assert.ok(layout.track.w > 0);
  assert.equal(layout.value.text, '40%');
  assert.equal(layout.main.fontSize, slider.fontSize);
  const sensor = L.widgetTextLayout(L.createWidget('sensor', { id: 'x', value: 23.5, unit: '°C' }));
  assert.equal(sensor.main.fontSize * 2, sensor.value.fontSize);
  assert.equal(sensor.value.text, '23.5°C');
});

test('findOverflow catches text that cannot fit and passes text that fits', () => {
  const narrow = L.createWidget('label', { id: 'l', x: 8, y: 8, w: 40, h: 28, text: '아주 긴 라벨 글자', fontSize: 16 });
  const problem = L.findOverflow(narrow);
  assert.ok(problem);
  assert.equal(problem.part, 'main');
  const wide = L.createWidget('label', { id: 'l', x: 8, y: 8, w: 240, h: 40, text: '라벨', fontSize: 16 });
  assert.equal(L.findOverflow(wide), null);
  const bigFont = L.createWidget('button', { id: 'b', x: 8, y: 8, w: 100, h: 44, text: '버튼', fontSize: 70 });
  assert.ok(L.findOverflow(bigFont));
});

test('lint flags tiny touch targets, overlap, low contrast and out-of-bounds widgets', () => {
  const device = rectDevice();
  const tiny = L.createWidget('button', { id: 'tiny', x: 8, y: 8, w: 40, h: 40, text: '작음' });
  let issues = L.lintWidgets([tiny], device);
  assert.ok(issues.some((i) => i.code === 'touch' && i.widgetIds[0] === 'tiny'));
  assert.ok(issues.some((i) => i.code === 'overlap') === false);

  const big = L.createWidget('button', { id: 'big', x: 8, y: 8, w: 120, h: 48, text: '큼' });
  assert.equal(L.lintWidgets([big], device).filter((i) => i.code === 'touch').length, 0);
  const labelSmall = L.createWidget('label', { id: 'lab', x: 8, y: 8, w: 60, h: 20, text: '작' });
  assert.equal(L.lintWidgets([labelSmall], device).filter((i) => i.code === 'touch').length, 0);

  const a = L.createWidget('button', { id: 'a', x: 8, y: 8, w: 120, h: 48, text: '하나' });
  const b = L.createWidget('button', { id: 'b', x: 80, y: 24, w: 120, h: 48, text: '둘' });
  issues = L.lintWidgets([a, b], device);
  const overlap = issues.find((i) => i.code === 'overlap');
  assert.ok(overlap);
  assert.deepEqual(overlap.widgetIds, ['a', 'b']);
  assert.equal(overlap.severity, 'warn');
  const touching = L.createWidget('button', { id: 'c', x: 128, y: 8, w: 120, h: 48, text: '셋' });
  assert.equal(L.lintWidgets([a, touching], device).filter((i) => i.code === 'overlap').length, 0);

  const lowContrast = L.createWidget('button', { id: 'low', x: 8, y: 8, w: 120, h: 48, text: '흐림', fg: '#777777', bg: '#888888' });
  assert.ok(L.lintWidgets([lowContrast], device).some((i) => i.code === 'contrast'));
  const lowAccent = L.createWidget('sensor', { id: 'acc', x: 8, y: 8, w: 136, h: 88, text: '온도', accent: '#1a2a3a' });
  assert.ok(L.lintWidgets([lowAccent], device).some((i) => i.code === 'contrast' && i.key.includes(':accent')));

  const outside = L.createWidget('label', { id: 'out', x: 300, y: 8, w: 100, h: 28, text: '밖' });
  assert.ok(L.lintWidgets([outside], device).some((i) => i.code === 'bounds'));

  const smallFont = L.createWidget('label', { id: 'f', x: 8, y: 8, w: 100, h: 20, text: '작', fontSize: 8 });
  const fontIssue = L.lintWidgets([smallFont], device).find((i) => i.code === 'font');
  assert.ok(fontIssue);
  assert.equal(fontIssue.severity, 'warn');
});

test('round screens flag widgets whose corners fall outside the circle', () => {
  const device = roundDevice();
  const corner = L.createWidget('button', { id: 'c', x: 8, y: 8, w: 112, h: 48, text: '모서리' });
  assert.ok(L.lintWidgets([corner], device).some((i) => i.code === 'bounds'));
  const center = L.createWidget('button', { id: 'm', x: 64, y: 96, w: 112, h: 48, text: '가운데' });
  const issues = L.lintWidgets([center], device);
  assert.equal(issues.length, 0);
});

test('summarizeLint counts errors, warnings and codes', () => {
  const device = rectDevice();
  const tiny = L.createWidget('button', { id: 'tiny', x: 8, y: 8, w: 40, h: 40, text: '작음' });
  const label = L.createWidget('label', { id: 'lab', x: 32, y: 24, w: 80, h: 24, text: '겹침' });
  const issues = L.lintWidgets([tiny, label], device);
  const summary = L.summarizeLint(issues);
  assert.equal(summary.total, issues.length);
  assert.ok(summary.byCode.touch >= 1);
  assert.ok(summary.byCode.overlap >= 1);
  assert.equal(summary.errors + summary.warnings, summary.total);
  assert.deepEqual(L.summarizeLint([]), { total: 0, errors: 0, warnings: 0, byCode: {} });
});

test('normalizeProject round-trips a saved project and fills safe defaults', () => {
  let project = L.createProject();
  project = L.applyDevice(project, { w: 480, h: 320, grid: 8 }).project;
  project.pages[0].widgets = L.addWidget(project.pages[0].widgets, 'toggle', project.device, 8);
  const parsed = L.parseProjectJSON(L.serializeProject(project));
  assert.deepEqual(parsed, project);

  const loose = L.normalizeProject({
    device: { w: 320, h: 240, grid: 8 },
    pages: [{ name: '', widgets: [{ type: 'button', id: 'dup', x: 900, y: 900, w: 999, h: 999 }, { type: 'button', id: 'dup' }] }],
  });
  assert.equal(loose.pages[0].name, '페이지 1');
  assert.equal(loose.pages[0].widgets.length, 2);
  assert.notEqual(loose.pages[0].widgets[0].id, loose.pages[0].widgets[1].id);
  const first = loose.pages[0].widgets[0];
  assert.ok(first.x + first.w <= 320 && first.y + first.h <= 240);
  assert.equal(first.fg, L.WIDGET_DEFAULTS.button.fg);
  assert.equal(L.normalizeProject({ pages: [{ widgets: [] }] }).device.w, 320);
  const messy = L.normalizeProject({
    pages: [{ widgets: [{ type: 'sensor', value: 'abc', fontSize: 500, fg: '#zzz', w: 10, h: 10 }] }],
  });
  const sensor = messy.pages[0].widgets[0];
  assert.equal(sensor.value, 0);
  assert.equal(sensor.fontSize, L.MAX_FONT_SIZE);
  assert.equal(sensor.w, L.MIN_WIDGET);
  assert.equal(sensor.fg, L.WIDGET_DEFAULTS.sensor.fg);
});

test('parseProjectJSON rejects malformed input with helpful Korean messages', () => {
  assert.throws(() => L.parseProjectJSON('   '), /붙여넣어 주세요/);
  assert.throws(() => L.parseProjectJSON('{oops'), /JSON 문법/);
  assert.throws(() => L.parseProjectJSON('[]'), /프로젝트 JSON 형식/);
  assert.throws(() => L.normalizeProject({ pages: [] }), /페이지가 하나 이상/);
  assert.throws(() => L.normalizeProject({ device: { w: 10, h: 240, grid: 8 }, pages: [{}] }), /가로 크기/);
  assert.throws(() => L.normalizeProject({ pages: [{ widgets: [{ type: 'hologram' }] }] }), /알 수 없는 위젯/);
  assert.throws(() => L.normalizeProject({ pages: [{ widgets: ['nope'] }] }), /위젯 데이터/);
});

test('projectHasContent, matchPreset and deviceCaption describe project state', () => {
  let project = L.createProject();
  assert.equal(L.projectHasContent(project), false);
  project.pages[0].widgets = L.addWidget([], 'label', project.device, 8);
  assert.equal(L.projectHasContent(project), true);
  assert.equal(L.matchPreset(rectDevice()), 'panel-320x240');
  assert.equal(L.matchPreset(roundDevice()), 'panel-240x240-round');
  assert.equal(L.matchPreset({ ...rectDevice(), w: 333 }), 'custom');
  assert.equal(L.deviceCaption(rectDevice()), '320 × 240 · 사각형 · 격자 8px');
  assert.equal(L.deviceCaption(roundDevice()), '240 × 240 · 원형 · 격자 8px');
  assert.equal(L.newId('page', ['page-1', 'page-2']), 'page-3');
});
