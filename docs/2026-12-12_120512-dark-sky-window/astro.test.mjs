import test from 'node:test';
import assert from 'node:assert/strict';
import {
  nightInfo, outlook, sunAltitude, moonAltitude, moonIllumination,
  findCrossings, localToJd, jdToLocalParts, tzOffsetFor,
} from './astro.js';

const SEOUL = { lat: 37.5665, lon: 126.978, tz: 540 };
const minutesBetween = (a, b) => Math.abs((b - a) * 24 * 60);
const clock = (jd, tz) => {
  const p = jdToLocalParts(jd, tz);
  return p.h * 60 + p.min;
};

test('서울 하지의 일몰/일출이 알려진 값과 20분 이내로 맞는다', () => {
  const n = nightInfo(2026, 6, 21, SEOUL.lat, SEOUL.lon, SEOUL.tz);
  assert.equal(clock(n.sunsetJd, SEOUL.tz), 19 * 60 + 56);
  assert.ok(minutesBetween(n.sunsetJd, localToJd(2026, 6, 21, 19, 56, SEOUL.tz)) < 20);
  assert.ok(minutesBetween(n.sunriseJd, localToJd(2026, 6, 22, 5, 11, SEOUL.tz)) < 20);
});

test('일몰 → 박명 종료 → 박명 시작 → 일출 순서가 맞는다', () => {
  const n = nightInfo(2026, 12, 12, SEOUL.lat, SEOUL.lon, SEOUL.tz);
  assert.ok(n.sunsetJd < n.duskJd);
  assert.ok(n.duskJd < n.dawnJd);
  assert.ok(n.dawnJd < n.sunriseJd);
  assert.ok(n.startJd < n.endJd);
});

test('적도 춘분의 낮 길이가 약 12시간이다', () => {
  const n = nightInfo(2026, 3, 20, 0, 0, 0);
  const dayHours = (n.sunriseJd - n.sunsetJd) * 24;
  assert.ok(dayHours > 11.7 && dayHours < 12.3, `dayHours=${dayHours}`);
});

test('한 달 동안 달 조명이 0과 1 사이를 오가고 삭/망이 나타난다', () => {
  const values = [];
  for (let d = 1; d <= 31; d++) {
    values.push(moonIllumination(localToJd(2026, 12, d, 12, 0, 0)).fraction);
  }
  assert.ok(Math.min(...values) < 0.06);
  assert.ok(Math.max(...values) > 0.94);
  for (const v of values) assert.ok(v >= 0 && v <= 1);
});

test('박명 크로싱 탐색이 선형 함수의 교차점을 정확히 찾는다', () => {
  const start = 100;
  const fn = (t) => t - 105;
  const found = findCrossings(fn, start, 110, 0, 1);
  assert.equal(found.length, 1);
  assert.equal(found[0].type, 'up');
  assert.ok(Math.abs(found[0].jd - 105) < 1e-6);
});

test('여러 위도/날짜에서 점수와 구간이 유효하다', () => {
  const cases = [
    [2026, 1, 15, 64.1, -21.9, 0],
    [2026, 7, 15, 64.1, -21.9, 0],
    [2026, 6, 21, 69.65, 18.96, 60],
    [2026, 9, 23, -33.9, 151.2, 600],
  ];
  for (const [y, m, d, lat, lon, tz] of cases) {
    const n = nightInfo(y, m, d, lat, lon, tz);
    assert.ok(Number.isFinite(n.score) && n.score >= 0 && n.score <= 100);
    assert.ok(n.segments.length > 0);
    assert.ok(Math.abs(n.segments[0].startJd - n.startJd) < 1e-6);
    assert.ok(Math.abs(n.segments.at(-1).endJd - n.endJd) < 1e-6);
    for (const s of n.segments) assert.ok(s.endJd >= s.startJd);
  }
});

test('백야에서는 어두운 창이 없고 점수가 0이다', () => {
  const n = nightInfo(2026, 6, 21, 69.65, 18.96, 60);
  assert.equal(n.hasDark, false);
  assert.equal(n.score, 0);
  assert.equal(n.best, null);
  assert.equal(n.duskJd, null);
});

test('7박 전망은 7개이고 날짜가 하루씩 이어진다', () => {
  const list = outlook(2026, 12, 30, SEOUL.lat, SEOUL.lon, SEOUL.tz, 7);
  assert.equal(list.length, 7);
  const dates = list.map((n) => `${n.date.y}-${String(n.date.m).padStart(2, '0')}-${String(n.date.d).padStart(2, '0')}`);
  assert.deepEqual(dates, [
    '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02',
    '2027-01-03', '2027-01-04', '2027-01-05',
  ]);
});

test('태양 고도는 정오에 양수, 자정에 음수다', () => {
  const noon = localToJd(2026, 5, 1, 12, 0, SEOUL.tz);
  const midnight = localToJd(2026, 5, 2, 0, 0, SEOUL.tz);
  assert.ok(sunAltitude(noon, SEOUL.lat, SEOUL.lon) > 0);
  assert.ok(sunAltitude(midnight, SEOUL.lat, SEOUL.lon) < 0);
});

test('달 고도와 시간대 오프셋이 유한한 값을 준다', () => {
  const jd = localToJd(2026, 12, 12, 22, 0, SEOUL.tz);
  const alt = moonAltitude(jd, SEOUL.lat, SEOUL.lon);
  assert.ok(Number.isFinite(alt) && alt >= -90 && alt <= 90);
  const tz = tzOffsetFor(2026, 12, 12);
  assert.ok(Number.isFinite(tz));
});

test('보름 무렵의 밤은 삭 무렵보다 점수가 낮다', () => {
  const full = nightInfo(2026, 12, 23, SEOUL.lat, SEOUL.lon, SEOUL.tz);
  const dark = nightInfo(2026, 12, 12, SEOUL.lat, SEOUL.lon, SEOUL.tz);
  assert.ok(full.moonIllum > 0.9);
  assert.ok(dark.moonIllum < 0.2);
  assert.ok(full.score < dark.score, `full=${full.score} dark=${dark.score}`);
});

test('기기 시간대가 달라도 선택한 날짜는 관측지의 밤을 뜻한다', () => {
  const seoulLonTz = Math.round((126.978 / 15) * 60);
  const n = nightInfo(2026, 12, 12, SEOUL.lat, SEOUL.lon, -300, seoulLonTz);
  const utc = new Date((n.sunsetJd - 2440587.5) * 86400000);
  assert.equal(utc.getUTCFullYear(), 2026);
  assert.equal(utc.getUTCMonth() + 1, 12);
  assert.equal(utc.getUTCDate(), 12);
  assert.ok(utc.getUTCHours() >= 7 && utc.getUTCHours() <= 9);
  assert.ok(n.startJd < n.endJd);
});
