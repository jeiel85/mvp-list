import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, reducer, measurePoints, formatLength } from './logic.js';

function fresh(saved) {
  return createInitialState(saved);
}

function calibrateA4(state) {
  let s = reducer(state, { type: 'SET_MODE', mode: 'calibrate' });
  s = reducer(s, { type: 'POINT', point: [0, 0] });
  s = reducer(s, { type: 'POINT', point: [300, 0] });
  return s;
}

test('초기 상태와 저장된 단위', () => {
  const s = fresh();
  assert.equal(s.unit, 'cm');
  assert.equal(s.mode, 'pan');
  assert.equal(s.refPresetId, 'a4');
  assert.equal(s.planePresetId, 'a4');
  assert.deepEqual(s.measurements, []);
  assert.equal(s.calibration, null);
  assert.equal(s.perspective, null);
  assert.equal(fresh({ unit: 'in' }).unit, 'in');
  assert.equal(fresh({ unit: 'px' }).unit, 'cm');
});

test('단위를 바꾸면 직접 입력 칸 글자도 환산되고 메시지는 지워진다', () => {
  let s = fresh();
  s = reducer(s, { type: 'POINT', point: [1, 1] });
  s = reducer(s, { type: 'SET_REF_PRESET', id: 'custom' });
  s = reducer(s, { type: 'SET_REF_CUSTOM', text: '30' });
  s = reducer(s, { type: 'SET_PLANE_PRESET', id: 'custom' });
  s = reducer(s, { type: 'SET_PLANE_FIELD', field: 'w', text: '20' });
  s = reducer(s, { type: 'SET_PLANE_FIELD', field: 'h', text: '10' });
  s = { ...s, message: { tone: 'ok', text: 'x' } };
  s = reducer(s, { type: 'SET_UNIT', unit: 'in' });
  assert.equal(s.unit, 'in');
  assert.equal(s.refCustomText, '11.81');
  assert.equal(s.planeWText, '7.87');
  assert.equal(s.planeHText, '3.94');
  assert.equal(s.message, null);
  const same = reducer(s, { type: 'SET_UNIT', unit: 'in' });
  assert.equal(same, s);
  assert.equal(reducer(s, { type: 'SET_UNIT', unit: 'km' }), s);
});

test('기준 물건을 바꾸면 기존 축척은 해제된다', () => {
  let s = calibrateA4(fresh());
  assert.ok(s.calibration);
  s = reducer(s, { type: 'SET_REF_EDGE', edge: 'short' });
  assert.equal(s.calibration, null);
  assert.equal(s.pending.length, 0);
  assert.equal(s.message.tone, 'info');
  let s2 = calibrateA4(fresh());
  s2 = reducer(s2, { type: 'SET_REF_PRESET', id: 'coin500' });
  assert.equal(s2.calibration, null);
  assert.equal(s2.refPresetId, 'coin500');
  assert.equal(reducer(s2, { type: 'SET_REF_PRESET', id: 'nope' }), s2);
  let s3 = calibrateA4(fresh());
  s3 = reducer(s3, { type: 'SET_REF_CUSTOM', text: '30' });
  assert.equal(s3.calibration, null);
  assert.equal(s3.refCustomText, '30');
});

test('원근 기준면을 바꾸면 원근 보정이 해제된다', () => {
  const H = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  let s = { ...fresh(), perspective: { quad: [[0, 0], [10, 0], [10, 10], [0, 10]], h: H }, pending: [[1, 1]] };
  assert.equal(reducer(s, { type: 'SWAP_PLANE' }).perspective, null);
  s = { ...fresh(), perspective: { quad: [[0, 0], [10, 0], [10, 10], [0, 10]], h: H } };
  assert.equal(reducer(s, { type: 'SET_PLANE_PRESET', id: 'card' }).perspective, null);
  assert.equal(reducer(s, { type: 'SET_PLANE_FIELD', field: 'w', text: '5' }).perspective, null);
  const custom = reducer(fresh(), { type: 'SET_PLANE_PRESET', id: 'custom' });
  assert.equal(custom.planePresetId, 'custom');
});

test('직접 입력 기준면에서 가로·세로 바꾸기는 글자만 맞바꾼다', () => {
  let s = fresh();
  s = reducer(s, { type: 'SET_PLANE_PRESET', id: 'custom' });
  s = reducer(s, { type: 'SET_PLANE_FIELD', field: 'w', text: '40' });
  s = reducer(s, { type: 'SET_PLANE_FIELD', field: 'h', text: '20' });
  s = reducer(s, { type: 'SWAP_PLANE' });
  assert.equal(s.planeWText, '20');
  assert.equal(s.planeHText, '40');
  assert.equal(s.planeSwapped, false);
  const preset = reducer(fresh(), { type: 'SWAP_PLANE' });
  assert.equal(preset.planeSwapped, true);
  assert.equal(preset.planeWText, '');
});

test('모드 전환은 대기 중인 점을 지우고 허용된 모드만 받는다', () => {
  let s = reducer(fresh(), { type: 'SET_MODE', mode: 'calibrate' });
  s = reducer(s, { type: 'POINT', point: [5, 5] });
  assert.deepEqual(s.pending, [[5, 5]]);
  s = reducer(s, { type: 'SET_MODE', mode: 'perspective' });
  assert.equal(s.mode, 'perspective');
  assert.deepEqual(s.pending, []);
  assert.equal(reducer(s, { type: 'SET_MODE', mode: 'fly' }), s);
  const measuring = reducer(fresh(), { type: 'SET_MODE', mode: 'measure' });
  assert.equal(measuring.mode, 'measure');
  assert.equal(measuring.message.tone, 'info');
});

test('기준 자를 두 점 찍으면 축척이 정해지고 측정 모드로 넘어간다', () => {
  let s = reducer(fresh(), { type: 'SET_MODE', mode: 'calibrate' });
  s = reducer(s, { type: 'POINT', point: [10, 10] });
  assert.equal(s.calibration, null);
  assert.equal(s.pending.length, 1);
  s = reducer(s, { type: 'POINT', point: [610, 10] });
  assert.ok(s.calibration);
  assert.equal(s.calibration.knownMm, 297);
  assert.ok(Math.abs(s.calibration.mmPerPx - 297 / 600) < 1e-12);
  assert.equal(s.mode, 'measure');
  assert.deepEqual(s.pending, []);
  assert.equal(s.message.tone, 'ok');
  assert.match(s.message.text, /A4 용지 긴 변 29\.7 cm/);
});

test('기준점이 겹치면 축척을 만들지 않고 오류를 알린다', () => {
  let s = reducer(fresh(), { type: 'SET_MODE', mode: 'calibrate' });
  s = reducer(s, { type: 'POINT', point: [10, 10] });
  s = reducer(s, { type: 'POINT', point: [11, 11] });
  assert.equal(s.calibration, null);
  assert.deepEqual(s.pending, []);
  assert.equal(s.message.tone, 'error');
});

test('직접 입력 기준이 비었으면 축척을 만들지 않는다', () => {
  let s = reducer(fresh(), { type: 'SET_REF_PRESET', id: 'custom' });
  s = reducer(s, { type: 'SET_MODE', mode: 'calibrate' });
  s = reducer(s, { type: 'POINT', point: [0, 0] });
  s = reducer(s, { type: 'POINT', point: [200, 0] });
  assert.equal(s.calibration, null);
  assert.equal(s.message.tone, 'error');
  assert.equal(s.mode, 'calibrate');
});

test('길이 재기는 두 점마다 측정을 추가하고 삭제할 수 있다', () => {
  let s = calibrateA4(fresh());
  s = reducer(s, { type: 'POINT', point: [0, 0] });
  assert.equal(s.measurements.length, 0);
  assert.equal(s.pending.length, 1);
  s = reducer(s, { type: 'POINT', point: [0, 400] });
  assert.equal(s.measurements.length, 1);
  assert.equal(s.measurements[0].id, 1);
  assert.equal(s.nextId, 2);
  assert.equal(s.mode, 'measure');
  assert.match(s.message.text, /길이 1 · 39\.6 cm/);
  const m = measurePoints(s, s.measurements[0].p1, s.measurements[0].p2);
  assert.ok(Math.abs(m.mm - 396) < 1e-9);
  s = reducer(s, { type: 'POINT', point: [0, 0] });
  s = reducer(s, { type: 'POINT', point: [600, 0] });
  assert.equal(s.measurements.length, 2);
  assert.equal(s.measurements[1].id, 2);
  const removed = reducer(s, { type: 'REMOVE_MEASUREMENT', id: 1 });
  assert.equal(removed.measurements.length, 1);
  assert.equal(removed.measurements[0].id, 2);
  assert.equal(reducer(removed, { type: 'REMOVE_MEASUREMENT', id: 99 }), removed);
  const next = reducer(removed, { type: 'POINT', point: [0, 0] });
  const done = reducer(next, { type: 'POINT', point: [100, 0] });
  assert.equal(done.measurements[1].id, 3);
});

test('축척 없이 측정하면 추가하지 않고 안내한다', () => {
  let s = reducer(fresh(), { type: 'SET_MODE', mode: 'measure' });
  s = reducer(s, { type: 'POINT', point: [0, 0] });
  s = reducer(s, { type: 'POINT', point: [100, 0] });
  assert.equal(s.measurements.length, 0);
  assert.equal(s.message.tone, 'error');
  assert.match(s.message.text, /기준/);
  assert.deepEqual(s.pending, []);
});

test('너무 가까운 두 점은 측정으로 추가되지 않는다', () => {
  let s = calibrateA4(fresh());
  s = reducer(s, { type: 'POINT', point: [20, 20] });
  s = reducer(s, { type: 'POINT', point: [21, 21] });
  assert.equal(s.measurements.length, 0);
  assert.equal(s.nextId, 1);
  assert.equal(s.message.tone, 'error');
});

test('네 모서리를 찍으면 원근 보정이 켜지고 그 면의 길이를 잰다', () => {
  let s = fresh();
  s = reducer(s, { type: 'SET_PLANE_PRESET', id: 'custom' });
  s = reducer(s, { type: 'SET_PLANE_FIELD', field: 'w', text: '40' });
  s = reducer(s, { type: 'SET_PLANE_FIELD', field: 'h', text: '20' });
  s = reducer(s, { type: 'SET_MODE', mode: 'perspective' });
  const quad = [[0, 0], [800, 0], [800, 300], [0, 300]];
  for (let i = 0; i < 3; i += 1) {
    s = reducer(s, { type: 'POINT', point: quad[i] });
    assert.equal(s.perspective, null);
    assert.equal(s.pending.length, i + 1);
  }
  s = reducer(s, { type: 'POINT', point: quad[3] });
  assert.ok(s.perspective);
  assert.equal(s.perspective.widthMm, 400);
  assert.equal(s.perspective.heightMm, 200);
  assert.equal(s.mode, 'measure');
  assert.equal(s.message.tone, 'ok');
  s = reducer(s, { type: 'POINT', point: [0, 0] });
  s = reducer(s, { type: 'POINT', point: [800, 0] });
  assert.equal(s.measurements.length, 1);
  assert.match(s.message.text, /길이 1 · 40\.0 cm/);
  s = reducer(s, { type: 'POINT', point: [400, 0] });
  s = reducer(s, { type: 'POINT', point: [400, 150] });
  const m = measurePoints(s, s.measurements[1].p1, s.measurements[1].p2);
  assert.ok(Math.abs(m.mm - 100) < 1e-6);
});

test('원근 보정은 엇갈린 모서리를 거부하고 해제할 수 있다', () => {
  let s = reducer(fresh(), { type: 'SET_MODE', mode: 'perspective' });
  for (const p of [[0, 0], [200, 100], [0, 100], [200, 0]]) {
    s = reducer(s, { type: 'POINT', point: p });
  }
  assert.equal(s.perspective, null);
  assert.equal(s.message.tone, 'error');
  assert.equal(s.mode, 'perspective');
  assert.deepEqual(s.pending, []);
  const cleared = reducer(fresh(), { type: 'CLEAR_PERSPECTIVE' });
  assert.equal(cleared.message.tone, 'info');
  const withH = { ...fresh(), perspective: { h: [1, 0, 0, 0, 1, 0, 0, 0, 1] } };
  assert.equal(reducer(withH, { type: 'CLEAR_PERSPECTIVE' }).perspective, null);
});

test('모두 지우기는 주석만 지우고 모드는 이동으로 돌린다', () => {
  let s = calibrateA4(fresh());
  s = reducer(s, { type: 'POINT', point: [0, 0] });
  s = reducer(s, { type: 'POINT', point: [10, 0] });
  const reset = reducer(s, { type: 'RESET_ANNOTATIONS' });
  assert.equal(reset.calibration, null);
  assert.equal(reset.perspective, null);
  assert.deepEqual(reset.measurements, []);
  assert.equal(reset.nextId, 1);
  assert.equal(reset.mode, 'pan');
  assert.equal(reset.message.tone, 'ok');
  const emptyReset = reducer(fresh(), { type: 'RESET_ANNOTATIONS' });
  assert.equal(emptyReset.message.tone, 'info');
});

test('새 사진을 불러오면 이전 주석이 모두 초기화된다', () => {
  let s = calibrateA4(fresh());
  s = reducer(s, { type: 'POINT', point: [0, 0] });
  s = reducer(s, { type: 'POINT', point: [10, 0] });
  s = reducer(s, { type: 'SET_MODE', mode: 'measure' });
  s = reducer(s, { type: 'POINT', point: [1, 1] });
  const loaded = reducer(s, { type: 'NEW_PHOTO', name: 'desk.jpg' });
  assert.equal(loaded.calibration, null);
  assert.deepEqual(loaded.measurements, []);
  assert.deepEqual(loaded.pending, []);
  assert.equal(loaded.mode, 'pan');
  assert.equal(loaded.message.tone, 'ok');
});

test('이동 모드의 점 찍기와 잘못된 액션은 상태를 바꾸지 않는다', () => {
  const s = fresh();
  assert.equal(reducer(s, { type: 'POINT', point: [10, 10] }), s);
  assert.equal(reducer(s, { type: 'POINT', point: [NaN, 10] }), s);
  assert.equal(reducer(s, null), s);
  assert.equal(reducer(s, { type: 'UNKNOWN' }), s);
  assert.equal(reducer(s, { type: 'CLEAR_PENDING' }), s);
  const pending = reducer(reducer(s, { type: 'SET_MODE', mode: 'measure' }), { type: 'POINT', point: [10, 10] });
  assert.deepEqual(reducer(pending, { type: 'CLEAR_PENDING' }).pending, []);
});

test('안내 메시지는 허용된 톤으로만 바뀐다', () => {
  const s = fresh();
  const err = reducer(s, { type: 'NOTICE', tone: 'error', text: '문제가 있어요' });
  assert.deepEqual(err.message, { tone: 'error', text: '문제가 있어요' });
  const info = reducer(s, { type: 'NOTICE', tone: 'weird', text: '참고' });
  assert.deepEqual(info.message, { tone: 'info', text: '참고' });
  assert.equal(reducer(s, { type: 'NOTICE' }).message.text, '');
  assert.equal(err.measurements.length, 0);
});

test('기준점만 찍은 상태에서 기준을 바꾸면 대기 점을 지운다', () => {
  let s = reducer(fresh(), { type: 'SET_MODE', mode: 'calibrate' });
  s = reducer(s, { type: 'POINT', point: [0, 0] });
  const changed = reducer(s, { type: 'SET_REF_EDGE', edge: 'short' });
  assert.equal(changed.calibration, null);
  assert.deepEqual(changed.pending, []);
  assert.match(changed.message.text, /기준이 바뀌었어요/);
});

test('리듀서는 이전 상태 객체를 변경하지 않는다', () => {
  const s = fresh();
  const snapshot = JSON.stringify(s);
  const s1 = reducer(s, { type: 'SET_MODE', mode: 'calibrate' });
  const s2 = reducer(s1, { type: 'POINT', point: [0, 0] });
  const s3 = reducer(s2, { type: 'POINT', point: [300, 0] });
  assert.equal(JSON.stringify(s), snapshot);
  assert.equal(s1.pending.length, 0);
  assert.equal(s2.pending.length, 1);
  assert.equal(s2.calibration, null);
  assert.ok(s3.calibration);
  assert.equal(formatLength(s3.calibration.knownMm, s3.unit), '29.7 cm');
});
