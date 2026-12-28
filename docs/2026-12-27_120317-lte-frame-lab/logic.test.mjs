import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NUM_SUBFRAMES, SYMBOLS_PER_SUBFRAME, NUM_RBS, TOTAL_CELLS,
  RES_PER_SUBFRAME, RES_PER_FRAME, CHANNELS, MODULATIONS, PRESETS,
  cellIndex, createEmptyGrid, channelIdAt, setCell, paintRect, gridStats,
  buildPreset, encodeGrid, decodeGrid, validateSaveName, createSaveEntry,
  parseSaves, upsertSave, removeSave, formatCount, formatPercent,
  channelCode, getChannel,
} from './logic.js';

test('격자 상수와 빈 격자', () => {
  assert.equal(TOTAL_CELLS, 3500);
  assert.equal(RES_PER_SUBFRAME, 4200);
  assert.equal(RES_PER_FRAME, 42000);
  assert.equal(NUM_SUBFRAMES, 10);
  assert.equal(SYMBOLS_PER_SUBFRAME, 14);
  assert.equal(NUM_RBS, 25);
  const grid = createEmptyGrid();
  assert.equal(grid.length, TOTAL_CELLS);
  const stats = gridStats(grid);
  assert.equal(stats.allocatedRE, 0);
  assert.equal(stats.utilization, 0);
  assert.equal(stats.byChannel.pdcch.cells, 0);
  assert.equal(cellIndex(9, 13, 24), 3499);
  assert.throws(() => cellIndex(10, 0, 0), RangeError);
  assert.throws(() => cellIndex(0, 14, 0), RangeError);
  assert.throws(() => cellIndex(0, 0, 25), RangeError);
});

test('셀 칠하기, 지우기, 채널 조회', () => {
  let grid = createEmptyGrid();
  assert.equal(channelIdAt(grid, 0, 0, 0), null);
  grid = setCell(grid, 2, 5, 10, 'pdcch');
  assert.equal(channelIdAt(grid, 2, 5, 10), 'pdcch');
  assert.equal(channelIdAt(grid, 0, 0, 0), null);
  grid = setCell(grid, 2, 5, 10, 'erase');
  assert.equal(channelIdAt(grid, 2, 5, 10), null);
  assert.equal(channelIdAt(grid, -1, 0, 0), null);
  assert.throws(() => setCell(grid, 0, 0, 0, 'nope'), /알 수 없는 채널/);
  assert.equal(channelCode('erase'), 0);
  assert.equal(getChannel('pbch').name, 'PBCH');
  assert.equal(getChannel('nope'), null);
});

test('paintRect는 순수하고 범위 밖을 잘라낸다', () => {
  const base = createEmptyGrid();
  const painted = paintRect(base, 1, 4, 2, 20, 23, 'pdsch');
  assert.equal(gridStats(base).allocatedCells, 0, '원본은 바뀌지 않는다');
  assert.equal(gridStats(painted, 1).allocatedCells, 12);
  assert.equal(channelIdAt(painted, 1, 2, 20), 'pdsch');
  assert.equal(channelIdAt(painted, 1, 4, 23), 'pdsch');
  const clipped = paintRect(base, 1, -5, 2, 22, 99, 'sync');
  assert.equal(gridStats(clipped, 1).allocatedCells, 3 * 3);
  assert.equal(gridStats(paintRect(base, 99, 0, 0, 0, 0, 'sync')).allocatedCells, 0);
});

test('PBCH 프리셋 구성', () => {
  const { grid, modulation } = buildPreset('pbch');
  assert.equal(modulation, 'QPSK');
  const sf0 = gridStats(grid, 0);
  assert.equal(sf0.byChannel.sync.cells, 12);
  assert.equal(sf0.byChannel.sync.re, 144);
  assert.equal(sf0.byChannel.pbch.cells, 24);
  assert.equal(sf0.byChannel.pbch.re, 288);
  assert.equal(sf0.allocatedRE, 432);
  const sf5 = gridStats(grid, 5);
  assert.equal(sf5.byChannel.sync.cells, 12);
  assert.equal(sf5.byChannel.pbch.cells, 0);
  const frame = gridStats(grid);
  assert.equal(frame.allocatedRE, 576);
  assert.equal(frame.byChannel.sync.re, 288);
  assert.equal(frame.byChannel.pbch.re, 288);
  assert.equal(frame.byChannel.pdsch.re, 0);
  assert.ok(Math.abs(frame.utilization - 576 / 42000) < 1e-12);
  assert.equal(channelIdAt(grid, 0, 7, 10), 'pbch');
  assert.equal(channelIdAt(grid, 0, 5, 15), 'sync');
  assert.equal(channelIdAt(grid, 1, 0, 0), null);
});

test('PDCCH, PDSCH, 셀 경계 프리셋 구성', () => {
  const pdcch = gridStats(buildPreset('pdcch').grid);
  assert.equal(pdcch.byChannel.pdcch.cells, 10 * 3 * 25);
  assert.equal(pdcch.allocatedRE, 9000);
  assert.ok(Math.abs(pdcch.utilization - 3 / 14) < 1e-12);

  const pdschBuild = buildPreset('pdsch');
  assert.equal(pdschBuild.modulation, '16QAM');
  const pdsch = gridStats(pdschBuild.grid);
  assert.equal(pdsch.utilization, 1);
  assert.equal(pdsch.byChannel.pdcch.cells, 10 * 2 * 25);
  assert.equal(pdsch.byChannel.pdsch.cells, 10 * 12 * 25);

  const cellEdgeBuild = buildPreset('cell-edge');
  assert.equal(cellEdgeBuild.modulation, 'QPSK');
  const edge = gridStats(cellEdgeBuild.grid);
  assert.equal(edge.utilization, 1);
  assert.equal(edge.byChannel.pdcch.cells, 750);
  assert.equal(edge.byChannel.pdsch.cells, 10 * 11 * 6);
  assert.equal(edge.byChannel.interference.cells, 10 * 11 * 19);
  assert.equal(channelIdAt(cellEdgeBuild.grid, 3, 4, 1), 'pdsch');
  assert.equal(channelIdAt(cellEdgeBuild.grid, 3, 4, 12), 'interference');
  assert.equal(channelIdAt(cellEdgeBuild.grid, 3, 4, 23), 'pdsch');
  assert.equal(channelIdAt(cellEdgeBuild.grid, 3, 2, 12), 'pdcch');
});

test('프리셋 목록은 4개이고 모두 만들 수 있다', () => {
  assert.deepEqual(PRESETS.map((p) => p.id), ['pbch', 'pdcch', 'pdsch', 'cell-edge']);
  for (const preset of PRESETS) {
    assert.ok(CHANNELS.length >= 1);
    assert.ok(MODULATIONS.includes(preset.modulation));
    const { grid, modulation, presetId, focusSymbol } = buildPreset(preset.id);
    assert.equal(presetId, preset.id);
    assert.equal(modulation, preset.modulation);
    assert.equal(focusSymbol, preset.focusSymbol);
    assert.ok(Number.isInteger(focusSymbol) && focusSymbol >= 0 && focusSymbol < SYMBOLS_PER_SUBFRAME);
    assert.ok(gridStats(grid).allocatedRE > 0);
    const columnHasCell = Array.from({ length: NUM_RBS }, (_, rb) => channelIdAt(grid, 0, focusSymbol, rb)).some(Boolean);
    assert.equal(columnHasCell, true, `${preset.id}의 미리보기 심볼이 비어 있으면 안 된다`);
  }
  assert.throws(() => buildPreset('unknown'), /알 수 없는 프리셋/);
});

test('격자 인코딩/디코딩 왕복과 오류 처리', () => {
  const { grid } = buildPreset('cell-edge');
  const text = encodeGrid(grid);
  assert.equal(text.length, TOTAL_CELLS);
  assert.deepEqual(decodeGrid(text), grid);
  assert.throws(() => decodeGrid(text.slice(1)), /올바르지/);
  assert.throws(() => decodeGrid('6'.repeat(TOTAL_CELLS)), /올바르지/);
  assert.throws(() => decodeGrid(null), /올바르지/);
  assert.throws(() => encodeGrid(new Uint8Array(5)), /크기/);
});

test('저장 이름 검증', () => {
  assert.equal(validateSaveName('').ok, false);
  assert.equal(validateSaveName('   ').ok, false);
  assert.match(validateSaveName('').error, /이름을 입력/);
  const spaced = validateSaveName('  내   프레임  ');
  assert.equal(spaced.ok, true);
  assert.equal(spaced.name, '내 프레임');
  assert.equal(validateSaveName('가'.repeat(24)).ok, true);
  assert.equal(validateSaveName('가'.repeat(25)).ok, false);
  assert.match(validateSaveName('가'.repeat(25)).error, /24자 이하/);
});

test('저장 항목 생성, 직렬화, 덮어쓰기, 삭제', () => {
  const { grid } = buildPreset('pdsch');
  const entry = createSaveEntry({ name: '내 프레임', grid, modulation: '16QAM', now: 1000, id: 'a' });
  assert.equal(entry.name, '내 프레임');
  assert.equal(entry.grid, encodeGrid(grid));
  assert.equal(entry.modulation, '16QAM');
  assert.equal(entry.savedAt, 1000);
  assert.throws(() => createSaveEntry({ name: ' ', grid, modulation: 'QPSK', now: 1 }), /이름/);
  assert.throws(() => createSaveEntry({ name: 'x', grid, modulation: '8PSK', now: 1 }), /변조/);
  assert.throws(() => createSaveEntry({ name: 'x', grid: '000', modulation: 'QPSK', now: 1 }), /올바르지/);

  const fromText = createSaveEntry({ name: '복사본', grid: entry.grid, modulation: 'QPSK', now: 2000, id: 'b' });
  assert.deepEqual(decodeGrid(fromText.grid), grid);

  const parsed = parseSaves(JSON.stringify([entry, fromText]));
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed[0], entry);

  assert.deepEqual(parseSaves('not json'), []);
  assert.deepEqual(parseSaves('{}'), []);
  assert.equal(parseSaves(JSON.stringify([null, { name: '' }, { ...entry, grid: 'x' }, { ...entry, modulation: 'X' }])).length, 0);

  let saves = upsertSave([], entry);
  saves = upsertSave(saves, fromText);
  assert.deepEqual(saves.map((s) => s.id), ['b', 'a']);
  const replacement = createSaveEntry({ name: '내 프레임', grid: createEmptyGrid(), modulation: 'QPSK', now: 3000, id: 'c' });
  saves = upsertSave(saves, replacement);
  assert.deepEqual(saves.map((s) => s.id), ['c', 'b']);
  assert.equal(decodeGrid(saves[0].grid).every((v) => v === 0), true);
  assert.deepEqual(removeSave(saves, 'c').map((s) => s.id), ['b']);

  let many = [];
  for (let i = 0; i < 25; i++) {
    many = upsertSave(many, createSaveEntry({ name: `저장 ${i}`, grid, modulation: 'QPSK', now: i, id: `i${i}` }));
  }
  assert.equal(many.length, 20);
  assert.equal(many[0].name, '저장 24');
});

test('표시용 숫자와 퍼센트 서식', () => {
  assert.equal(formatCount(4200), '4,200');
  assert.equal(formatCount(0), '0');
  assert.equal(formatCount(1234567), '1,234,567');
  assert.equal(formatPercent(0), '0.0%');
  assert.equal(formatPercent(1), '100.0%');
  assert.equal(formatPercent(432 / 4200), '10.3%');
  assert.equal(formatPercent(2, 1), '100.0%');
});
