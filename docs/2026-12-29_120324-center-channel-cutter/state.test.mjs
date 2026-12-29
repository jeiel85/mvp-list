import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, sanitizeSettings, sameSettings } from './logic.js';
import {
  MAX_PRESETS, MIN_LOOP_SECONDS, NAME_MAX, PREVIEW_SECONDS, QUICK_PRESETS, STORAGE_KEYS, buildExportPlan,
  describeSettings, formatDb, isValidLicense, issueLicense, normalizeLicense, normalizeLoop, playbackPosition, removePreset,
  resolveStartPosition, upsertPreset, validateStoredPresets,
} from './state.js';

const loop = (start, end) => ({ start, end, valid: true });
const settingsWith = (patch) => ({ ...DEFAULT_SETTINGS, ...patch });

test('빠른 프리셋은 모두 유효한 설정이고 서로 다른 이름/ID를 가진다', () => {
  assert.equal(QUICK_PRESETS.length, 4);
  assert.equal(new Set(QUICK_PRESETS.map((p) => p.id)).size, 4);
  assert.equal(new Set(QUICK_PRESETS.map((p) => p.name)).size, 4);
  for (const preset of QUICK_PRESETS) {
    assert.ok(preset.name.length > 0 && preset.hint.length > 0);
    assert.ok(sameSettings(preset.settings, sanitizeSettings(preset.settings)), preset.id);
    for (const value of Object.values(preset.settings)) assert.ok(Number.isFinite(value));
  }
  const remove = QUICK_PRESETS.find((p) => p.id === 'remove-vocal');
  assert.equal(remove.settings.centerDb, -40);
  assert.equal(remove.settings.sideDb, 0);
  const flat = QUICK_PRESETS.find((p) => p.id === 'flat');
  assert.ok(sameSettings(flat.settings, DEFAULT_SETTINGS));
  assert.notEqual(QUICK_PRESETS, undefined);
  assert.ok(STORAGE_KEYS.presets.startsWith('ccc.'));
});

test('formatDb / describeSettings: 사람이 읽는 요약 문자열', () => {
  assert.equal(formatDb(0), '0 dB');
  assert.equal(formatDb(6), '+6 dB');
  assert.equal(formatDb(-40), '-40 dB');
  assert.equal(formatDb(2.5), '+2.5 dB');
  assert.equal(formatDb(-0.04), '0 dB');
  assert.equal(formatDb('abc'), '0 dB');
  assert.equal(describeSettings(DEFAULT_SETTINGS), '가운데 0 dB · 사이드 0 dB');
  assert.equal(
    describeSettings(settingsWith({ centerDb: -40, midDb: 2, outDb: -3, sideDb: 1.5 })),
    '가운데 -40 dB · 사이드 +1.5 dB · EQ 중 +2 dB · 출력 -3 dB',
  );
  const full = describeSettings(settingsWith({ lowDb: 3, midDb: -2, highDb: 1 }));
  assert.ok(full.includes('EQ 저 +3 dB 중 -2 dB 고 +1 dB'));
  assert.ok(describeSettings(null).startsWith('가운데 0 dB'));
});

test('validateStoredPresets: 망가진 저장값을 걸러내고 정리한다', () => {
  assert.deepEqual(validateStoredPresets(null), []);
  assert.deepEqual(validateStoredPresets('oops'), []);
  assert.deepEqual(validateStoredPresets({}), []);
  const dirty = [
    null, 42, 'x', {}, { id: 'a' }, { name: 'no id' }, { id: 'b', name: '   ' },
    { id: 'ok', name: '  내   연습곡  ', settings: { centerDb: -999, bad: 1 } },
    { id: 'ok', name: '중복 아이디', settings: {} },
    { id: 'ok2', name: '내 연습곡', settings: { sideDb: 3 } },
    { id: 'ok3', name: 'ㄱ'.repeat(80), settings: 'nope' },
  ];
  const list = validateStoredPresets(dirty);
  assert.equal(list.length, 2);
  assert.deepEqual(list[0], { id: 'ok', name: '내 연습곡', settings: { ...DEFAULT_SETTINGS, centerDb: -40 } });
  assert.equal(list[1].id, 'ok3');
  assert.equal(list[1].name.length, NAME_MAX);
  assert.deepEqual(list[1].settings, DEFAULT_SETTINGS);
});

test('validateStoredPresets: 저장 개수 상한을 지킨다', () => {
  const many = Array.from({ length: MAX_PRESETS + 5 }, (_, i) => ({ id: `id-${i}`, name: `곡 ${i}`, settings: {} }));
  const list = validateStoredPresets(many);
  assert.equal(list.length, MAX_PRESETS);
  assert.equal(list[0].id, 'id-0');
});

test('upsertPreset: 이름 검증, 추가, 이름 정리, 설정 정제', () => {
  for (const bad of ['', '   ', null, undefined, '\n\t']) {
    const res = upsertPreset([], { id: 'x', name: bad, settings: {} });
    assert.equal(res.ok, false);
    assert.equal(res.error, 'name');
    assert.deepEqual(res.list, []);
  }
  const before = [];
  const res = upsertPreset(before, { id: 'p1', name: '  내   키 반주 ', settings: { centerDb: -20.04, lowDb: 50 } });
  assert.equal(res.ok, true);
  assert.equal(res.replaced, false);
  assert.equal(before.length, 0, '원본 배열을 바꾸지 않는다');
  assert.equal(res.preset.id, 'p1');
  assert.equal(res.preset.name, '내 키 반주');
  assert.equal(res.preset.settings.centerDb, -20);
  assert.equal(res.preset.settings.lowDb, 12);
  assert.equal(res.list.length, 1);
  assert.equal(res.list[0], res.preset);
  const auto = upsertPreset([], { name: '자동 아이디', settings: {} });
  assert.equal(auto.ok, true);
  assert.equal(auto.preset.id, 'p-1');
  const longName = upsertPreset([], { id: 'l', name: '가'.repeat(60), settings: {} });
  assert.equal(longName.preset.name.length, NAME_MAX);
});

test('upsertPreset: 같은 이름은 덮어쓰고, 상한에서는 새 이름만 거절한다', () => {
  let list = [];
  for (let i = 0; i < MAX_PRESETS; i++) {
    const res = upsertPreset(list, { id: `id-${i}`, name: `프리셋 ${i}`, settings: { centerDb: i } });
    assert.equal(res.ok, true);
    list = res.list;
  }
  const full = upsertPreset(list, { id: 'new', name: '하나 더', settings: {} });
  assert.equal(full.ok, false);
  assert.equal(full.error, 'full');
  assert.equal(full.list.length, MAX_PRESETS);

  const replaced = upsertPreset(list, { id: 'different-id', name: '프리셋 3', settings: { sideDb: -5 } });
  assert.equal(replaced.ok, true);
  assert.equal(replaced.replaced, true);
  assert.equal(replaced.list.length, MAX_PRESETS);
  assert.equal(replaced.preset.id, 'id-3');
  assert.equal(replaced.preset.settings.sideDb, -5);
  assert.equal(replaced.list[3].settings.sideDb, -5);
  assert.equal(list[3].settings.sideDb, 0, '원본은 그대로');
  const duplicateId = upsertPreset(replaced.list, { id: 'id-3', name: '새 이름', settings: {} });
  assert.equal(duplicateId.ok, false);
  assert.equal(duplicateId.error, 'id');
});

test('removePreset: 아이디로 삭제하고 없는 아이디는 무시한다', () => {
  const list = [
    { id: 'a', name: 'A', settings: DEFAULT_SETTINGS },
    { id: 'b', name: 'B', settings: DEFAULT_SETTINGS },
  ];
  const next = removePreset(list, 'a');
  assert.deepEqual(next.map((p) => p.id), ['b']);
  assert.equal(list.length, 2);
  assert.equal(removePreset(list, 'zzz').length, 2);
  assert.deepEqual(removePreset(null, 'a'), []);
});

test('normalizeLoop: 두 점이 있어야 하고 최소 길이와 곡 길이를 지킨다', () => {
  assert.equal(MIN_LOOP_SECONDS, 0.5);
  assert.deepEqual(normalizeLoop(null, null, 100), { start: 0, end: 0, valid: false, reason: 'missing' });
  assert.deepEqual(normalizeLoop(10, null, 100), { start: 0, end: 0, valid: false, reason: 'missing' });
  assert.deepEqual(normalizeLoop(undefined, 20, 100), { start: 0, end: 0, valid: false, reason: 'missing' });
  assert.deepEqual(normalizeLoop(10, 20, 0), { start: 0, end: 0, valid: false, reason: 'missing' });
  assert.deepEqual(normalizeLoop(10, 20, 100), { start: 10, end: 20, valid: true, reason: '' });
  assert.deepEqual(normalizeLoop(10, 10.3, 100), { start: 10, end: 10.3, valid: false, reason: 'short' });
  assert.deepEqual(normalizeLoop(20, 10, 100), { start: 20, end: 10, valid: false, reason: 'short' });
  assert.deepEqual(normalizeLoop(-5, 500, 100), { start: 0, end: 100, valid: true, reason: '' });
  assert.deepEqual(normalizeLoop('5', '9', '60'), { start: 5, end: 9, valid: true, reason: '' });
});

test('resolveStartPosition: 루프 밖에서 시작하면 구간 시작으로 들어간다', () => {
  const lp = loop(2, 4);
  assert.equal(resolveStartPosition(3, lp, 10), 3);
  assert.equal(resolveStartPosition(2, lp, 10), 2);
  assert.equal(resolveStartPosition(1.99, lp, 10), 2);
  assert.equal(resolveStartPosition(4, lp, 10), 2);
  assert.equal(resolveStartPosition(9, lp, 10), 2);
  assert.equal(resolveStartPosition(0, lp, 10), 2);
  assert.equal(resolveStartPosition(7, { valid: false, start: 2, end: 4 }, 10), 7);
  assert.equal(resolveStartPosition(7, null, 10), 7);
  assert.equal(resolveStartPosition(-3, null, 10), 0);
  assert.equal(resolveStartPosition(99, null, 10), 10);
  assert.equal(resolveStartPosition(5, lp, 0), 0);
});

test('playbackPosition: 루프가 없으면 선형으로 늘고 끝에서 멈춘다', () => {
  assert.equal(playbackPosition({ startPos: 10, elapsed: 5, duration: 100 }), 15);
  assert.equal(playbackPosition({ startPos: 10, elapsed: 0, duration: 100 }), 10);
  assert.equal(playbackPosition({ startPos: 95, elapsed: 10, duration: 100 }), 100);
  assert.equal(playbackPosition({ startPos: 150, elapsed: 1, duration: 100 }), 100);
  assert.equal(playbackPosition({ startPos: 10, elapsed: -5, duration: 100 }), 10);
  assert.equal(playbackPosition({ startPos: 10, elapsed: 5, duration: 100, loop: { valid: false } }), 15);
  assert.equal(playbackPosition(), 0);
});

test('playbackPosition: 루프 안에서는 구간 길이로 감싸고, 밖에서 시작하면 구간 안으로 넣는다', () => {
  const lp = loop(2, 4);
  assert.equal(playbackPosition({ startPos: 2, elapsed: 0, loop: lp, duration: 100 }), 2);
  assert.equal(playbackPosition({ startPos: 2, elapsed: 1.5, loop: lp, duration: 100 }), 3.5);
  assert.ok(Math.abs(playbackPosition({ startPos: 2, elapsed: 2, loop: lp, duration: 100 }) - 2) < 1e-12);
  assert.ok(Math.abs(playbackPosition({ startPos: 2, elapsed: 5, loop: lp, duration: 100 }) - 3) < 1e-12);
  assert.ok(Math.abs(playbackPosition({ startPos: 3.5, elapsed: 1, loop: lp, duration: 100 }) - 2.5) < 1e-12);
  assert.ok(Math.abs(playbackPosition({ startPos: 0, elapsed: 5, loop: lp, duration: 100 }) - 3) < 1e-12);
  assert.equal(playbackPosition({ startPos: 4, elapsed: 0, loop: lp, duration: 100 }), 2);
  assert.equal(playbackPosition({ startPos: 2, elapsed: 1, loop: loop(3, 3), duration: 100 }), 2);
});

test('buildExportPlan: 잠금 해제 시 전체, 무료는 30초 이하 전체 또는 최대 30초 미리보기', () => {
  assert.equal(PREVIEW_SECONDS, 30);
  assert.deepEqual(buildExportPlan({}), { ok: false, error: 'empty', start: 0, end: 0, limited: false, seconds: 0 });
  assert.equal(buildExportPlan({ duration: 0, unlocked: true }).ok, false);
  assert.equal(buildExportPlan({ duration: NaN }).ok, false);

  const whole = buildExportPlan({ duration: 200, unlocked: true, position: 50 });
  assert.deepEqual(whole, { ok: true, start: 0, end: 200, limited: false, seconds: 200 });
  const section = buildExportPlan({ duration: 200, unlocked: true, loop: loop(10, 20), position: 50 });
  assert.deepEqual(section, { ok: true, start: 10, end: 20, limited: false, seconds: 10 });
  assert.deepEqual(buildExportPlan({ duration: 8, unlocked: true, loop: loop(2, 5) }), { ok: true, start: 2, end: 5, limited: false, seconds: 3 });

  assert.deepEqual(buildExportPlan({ duration: 20 }), { ok: true, start: 0, end: 20, limited: false, seconds: 20 });
  assert.deepEqual(buildExportPlan({ duration: 30, position: 25 }), { ok: true, start: 0, end: 30, limited: false, seconds: 30 });

  assert.deepEqual(buildExportPlan({ duration: 60, position: 0 }), { ok: true, start: 0, end: 30, limited: true, seconds: 30 });
  assert.deepEqual(buildExportPlan({ duration: 60, position: 10.5 }), { ok: true, start: 10.5, end: 40.5, limited: true, seconds: 30 });
  assert.deepEqual(buildExportPlan({ duration: 60, position: 55 }), { ok: true, start: 30, end: 60, limited: true, seconds: 30 });
  assert.deepEqual(buildExportPlan({ duration: 60, position: 40 }), { ok: true, start: 30, end: 60, limited: true, seconds: 30 });
  assert.deepEqual(buildExportPlan({ duration: 60, position: NaN }), { ok: true, start: 0, end: 30, limited: true, seconds: 30 });

  assert.deepEqual(buildExportPlan({ duration: 60, position: 55, loop: loop(10, 14) }), { ok: true, start: 10, end: 40, limited: true, seconds: 30 });
  assert.deepEqual(buildExportPlan({ duration: 60, position: 0, loop: loop(50, 55) }), { ok: true, start: 50, end: 60, limited: true, seconds: 10 });
  assert.deepEqual(buildExportPlan({ duration: 60, position: 12, loop: { valid: false, reason: 'short' } }), { ok: true, start: 12, end: 42, limited: true, seconds: 30 });
});

test('오프라인 이용 코드: 발급/검증/정규화', () => {
  const demo = issueLicense('center-channel-cutter-demo');
  assert.match(demo, /^CCC-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(/[IO01]/.test(demo.slice(4)), false, '헷갈리는 문자는 쓰지 않는다');
  assert.equal(isValidLicense(demo), true);
  assert.equal(isValidLicense(` ${demo.toLowerCase().replace(/-/g, ' ')} `), true);
  assert.equal(isValidLicense(issueLicense('another seed')), true);
  assert.notEqual(issueLicense('seed-a'), issueLicense('seed-b'));
  assert.equal(isValidLicense(''), false);
  assert.equal(isValidLicense(null), false);
  assert.equal(isValidLicense('CCC'), false);
  assert.equal(isValidLicense(demo + 'X'), false);
  assert.equal(isValidLicense(demo.replace('CCC', 'CCD')), false);
  assert.equal(isValidLicense(`${demo.slice(0, 10)}${demo[10] === 'A' ? 'B' : 'A'}`), false);
  assert.equal(isValidLicense('CCC-IIII-IIII'), false);
  assert.equal(normalizeLicense(' cc-12 ab '), 'CC12AB');
  assert.equal(normalizeLicense(undefined), '');
});
