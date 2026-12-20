import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatLength, formatInput, parseLengthInput, convertText, fromUnit, toUnit,
  computeCalibration, computeHomography, applyHomography, isConvexQuad,
  measurePoints, distance, referenceLength, planeSize, createInitialState,
  fitScale, viewOrigin, zoomAt, clampView, MAX_MM,
} from './logic.js';

function approx(actual, expected, eps = 1e-6, note = '') {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `${note} expected ${expected}, got ${actual}`,
  );
}

test('길이 표시는 cm와 inch로 변환된다', () => {
  assert.equal(formatLength(297, 'cm'), '29.7 cm');
  assert.equal(formatLength(254, 'in'), '10.0 in');
  assert.equal(formatLength(12.7, 'in'), '0.5 in');
  assert.equal(formatLength(0, 'cm'), '0.0 cm');
  assert.equal(formatLength(NaN, 'cm'), '—');
});

test('입력값 변환은 불필요한 0을 없앤다', () => {
  assert.equal(formatInput(300, 'cm'), '30');
  assert.equal(formatInput(254, 'in'), '10');
  assert.equal(formatInput(25.4, 'in'), '1');
  assert.equal(formatInput(123, 'cm'), '12.3');
  assert.equal(formatInput(NaN, 'cm'), '');
});

test('사용자 길이 입력을 검증하고 mm로 바꾼다', () => {
  assert.deepEqual(parseLengthInput('30', 'cm'), { ok: true, mm: 300 });
  assert.deepEqual(parseLengthInput(' 30,5 ', 'cm'), { ok: true, mm: 305 });
  assert.equal(parseLengthInput('12', 'in').ok, true);
  approx(parseLengthInput('12', 'in').mm, 304.8, 1e-9);
  assert.deepEqual(parseLengthInput('.5', 'cm'), { ok: true, mm: 5 });
  for (const bad of ['', '   ', 'abc', '-5', '0', '0.0', '1e3', '12cm', 'Infinity']) {
    const r = parseLengthInput(bad, 'cm');
    assert.equal(r.ok, false, `should reject "${bad}"`);
    assert.ok(r.error.length > 0);
  }
  assert.equal(parseLengthInput(String(MAX_MM / 10 + 1), 'cm').ok, false);
  assert.equal(parseLengthInput(String(MAX_MM / 10), 'cm').ok, true);
});

test('단위를 바꾸면 입력 중인 글자도 환산된다', () => {
  assert.equal(convertText('30', 'cm', 'in'), '11.81');
  assert.equal(convertText('12', 'in', 'cm'), '30.48');
  assert.equal(convertText('abc', 'cm', 'in'), 'abc');
  assert.equal(convertText('', 'cm', 'in'), '');
  approx(fromUnit(toUnit(297, 'in'), 'in'), 297, 1e-9);
});

test('기준 프리셋별 실제 길이를 고른다', () => {
  let s = createInitialState();
  assert.deepEqual(referenceLength(s), { ok: true, mm: 297, label: 'A4 용지 긴 변' });
  s = { ...s, refEdge: 'short' };
  assert.equal(referenceLength(s).mm, 210);
  s = { ...s, refPresetId: 'card' };
  assert.equal(referenceLength(s).mm, 54);
  s = { ...s, refPresetId: 'coin500' };
  assert.deepEqual(referenceLength(s), { ok: true, mm: 26.5, label: '500원 동전 지름' });
  s = { ...s, refPresetId: 'coin100' };
  assert.equal(referenceLength(s).mm, 23);
  s = { ...s, refPresetId: 'custom', refCustomText: '' };
  assert.equal(referenceLength(s).ok, false);
  s = { ...s, refCustomText: '25' };
  assert.deepEqual(referenceLength(s), { ok: true, mm: 250, label: '직접 입력 기준' });
  s = { ...s, unit: 'in', refCustomText: '10' };
  assert.equal(referenceLength(s).mm, 254);
});

test('원근 기준면 크기는 프리셋, 방향 바꾸기, 직접 입력을 지원한다', () => {
  let s = createInitialState();
  assert.deepEqual(planeSize(s), { ok: true, widthMm: 210, heightMm: 297, label: 'A4 용지 기준면' });
  s = { ...s, planeSwapped: true };
  assert.equal(planeSize(s).widthMm, 297);
  assert.equal(planeSize(s).heightMm, 210);
  s = { ...s, planePresetId: 'card', planeSwapped: false };
  assert.equal(planeSize(s).widthMm, 85.6);
  assert.equal(planeSize(s).heightMm, 54);
  s = { ...s, planePresetId: 'custom', planeWText: '40', planeHText: '20' };
  assert.deepEqual(planeSize(s), { ok: true, widthMm: 400, heightMm: 200, label: '직접 입력 기준면' });
  s = { ...s, planeHText: '' };
  assert.equal(planeSize(s).ok, false);
});

test('축척 계산은 픽셀 거리와 아는 길이로 mm/px를 구한다', () => {
  const ok = computeCalibration([0, 0], [300, 400], 250);
  assert.equal(ok.ok, true);
  approx(ok.mmPerPx, 0.5, 1e-12);
  assert.equal(ok.px, 500);
  assert.equal(computeCalibration([10, 10], [11, 10], 100).ok, false);
  assert.equal(computeCalibration([0, 0], [100, 0], 0).ok, false);
  assert.equal(computeCalibration([0, 0], [100, 0], -5).ok, false);
  assert.equal(computeCalibration([0, 0], [100, 0], MAX_MM + 1).ok, false);
  assert.equal(computeCalibration([NaN, 0], [100, 0], 100).ok, false);
});

test('직선 축척으로 두 점 사이 길이를 계산한다', () => {
  const state = { calibration: { mmPerPx: 2 }, perspective: null };
  const r = measurePoints(state, [0, 0], [3, 4]);
  assert.equal(r.ok, true);
  assert.equal(r.mm, 10);
  assert.equal(r.method, 'linear');
  assert.equal(measurePoints(state, [5, 5], [5, 6]).ok, false);
  assert.equal(measurePoints({ calibration: null, perspective: null }, [0, 0], [100, 0]).ok, false);
});

test('사각형에 대한 호모그래피가 네 모서리를 기준면으로 보낸다', () => {
  const r = computeHomography([[0, 0], [400, 0], [400, 300], [0, 300]], 200, 150);
  assert.equal(r.ok, true);
  const corners = [[[0, 0], [0, 0]], [[400, 0], [200, 0]], [[400, 300], [200, 150]], [[0, 300], [0, 150]]];
  for (const [src, dst] of corners) {
    const mapped = applyHomography(r.h, src);
    approx(mapped[0], dst[0], 1e-6);
    approx(mapped[1], dst[1], 1e-6);
  }
  const center = applyHomography(r.h, [200, 150]);
  approx(center[0], 100, 1e-6);
  approx(center[1], 75, 1e-6);
});

test('기울어진 원근 변환도 정확히 되돌린다', () => {
  const W = 210;
  const H = 297;
  const Htrue = [1.1, 0.12, 40, 0.04, 0.95, 25, 0.0005, 0.0003, 1];
  const dst = [[0, 0], [W, 0], [W, H], [0, H]];
  const src = dst.map((p) => applyHomography(Htrue, p));
  assert.equal(isConvexQuad(src), true);
  const r = computeHomography(src, W, H);
  assert.equal(r.ok, true);
  for (const p of [[0, 0], [W, H], [105, 148.5], [30, 250], [180, 45]]) {
    const img = applyHomography(Htrue, p);
    const back = applyHomography(r.h, img);
    approx(back[0], p[0], 1e-4, 'x');
    approx(back[1], p[1], 1e-4, 'y');
  }
  const state = { calibration: null, perspective: { h: r.h } };
  const a = applyHomography(Htrue, [10, 20]);
  const b = applyHomography(Htrue, [10, 220]);
  const measured = measurePoints(state, a, b);
  assert.equal(measured.ok, true);
  assert.equal(measured.method, 'perspective');
  approx(measured.mm, 200, 1e-3);
});

test('뒤집히거나 일직선인 네 점은 원근 보정에서 거부된다', () => {
  const line = computeHomography([[0, 0], [100, 10], [200, 20], [300, 30]], 210, 297);
  assert.equal(line.ok, false);
  const bowtie = computeHomography([[0, 0], [200, 100], [0, 100], [200, 0]], 210, 297);
  assert.equal(bowtie.ok, false);
  const dup = computeHomography([[0, 0], [0, 0], [200, 100], [0, 100]], 210, 297);
  assert.equal(dup.ok, false);
  assert.equal(computeHomography([[0, 0], [100, 0], [100, 100], [0, 100]], 0, 100).ok, false);
  assert.equal(computeHomography([[0, 0], [100, 0], [100, 100]], 100, 100).ok, false);
  // 오목한 사각형도 거부한다
  const concave = computeHomography([[0, 0], [200, 0], [50, 50], [0, 200]], 100, 100);
  assert.equal(concave.ok, false);
});

test('원근 보정이 있으면 직선 축척보다 우선한다', () => {
  const r = computeHomography([[0, 0], [400, 0], [400, 300], [0, 300]], 200, 150);
  const state = { calibration: { mmPerPx: 99 }, perspective: { h: r.h } };
  const m = measurePoints(state, [0, 0], [400, 0]);
  assert.equal(m.ok, true);
  assert.equal(m.method, 'perspective');
  approx(m.mm, 200, 1e-6);
});

test('화면 맞춤과 확대는 같은 이미지 지점을 붙잡는다', () => {
  const fit = fitScale(1000, 500, 375, 300);
  approx(fit, 0.375, 1e-12);
  const base = viewOrigin(1000, 500, 375, 300, { zoom: 1, tx: 0, ty: 0 });
  approx(base.ox, 0, 1e-9);
  approx(base.oy, 56.25, 1e-9);
  const anchor = { x: 110, y: 90 };
  const imgX = (anchor.x - base.ox) / base.scale;
  const imgY = (anchor.y - base.oy) / base.scale;
  const zoomed = zoomAt({ zoom: 1, tx: 0, ty: 0 }, fit, 1000, 500, 375, 300, 2, anchor.x, anchor.y);
  approx(zoomed.zoom, 2, 1e-12);
  const after = viewOrigin(1000, 500, 375, 300, zoomed);
  approx(after.ox + imgX * after.scale, anchor.x, 1e-6, 'anchor x');
  approx(after.oy + imgY * after.scale, anchor.y, 1e-6, 'anchor y');
  const capped = zoomAt({ zoom: 11, tx: 0, ty: 0 }, fit, 1000, 500, 375, 300, 4, 0, 0);
  assert.equal(capped.zoom, 12);
  const floored = zoomAt({ zoom: 0.3, tx: 0, ty: 0 }, fit, 1000, 500, 375, 300, 0.1, 0, 0);
  assert.equal(floored.zoom, 0.25);
});

test('pan 범위는 사진이 화면 밖으로 완전히 사라지지 않게 제한한다', () => {
  const fit = fitScale(1000, 500, 375, 300);
  const clamped = clampView({ zoom: 1, tx: 99999, ty: -99999 }, fit, 1000, 500, 375, 300);
  approx(clamped.tx, 375 / 2 + (1000 * fit) / 2 - 48, 1e-9);
  approx(clamped.ty, -(300 / 2 + (500 * fit) / 2 - 48), 1e-9);
  const inside = { zoom: 1, tx: 10, ty: -5 };
  assert.deepEqual(clampView(inside, fit, 1000, 500, 375, 300), inside);
  assert.ok(distance([0, 0], [3, 4]) === 5);
});
