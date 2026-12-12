import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateLocation, makeLocation, safeParseLocations, upsertLocation,
  removeLocation, parseIsoDate, addDays, formatDateKo, formatClock,
  formatDuration, scoreGrade, buildPlan, moonSummary, toIsoDate,
} from './logic.js';
import { nightInfo, localToJd } from './astro.js';

test('빈 관측지 입력은 필드별 오류를 낸다', () => {
  const r = validateLocation({ name: '', lat: '', lon: '' });
  assert.equal(r.ok, false);
  assert.ok(r.errors.name);
  assert.ok(r.errors.lat);
  assert.ok(r.errors.lon);
  assert.equal(r.value, null);
});

test('범위를 벗어난 위도/경도를 거부한다', () => {
  const r = validateLocation({ name: '테스트', lat: '91', lon: '181' });
  assert.equal(r.ok, false);
  assert.match(r.errors.lat, /위도/);
  assert.match(r.errors.lon, /경도/);
});

test('숫자가 아닌 좌표를 거부한다', () => {
  const r = validateLocation({ name: '테스트', lat: '북쪽', lon: '동쪽' });
  assert.equal(r.ok, false);
  assert.ok(r.errors.lat);
  assert.ok(r.errors.lon);
});

test('올바른 입력은 다듬어서 통과한다', () => {
  const r = validateLocation({ name: '  소백산  ', lat: '36.957', lon: '128.479' });
  assert.equal(r.ok, true);
  assert.equal(r.value.name, '소백산');
  assert.equal(r.value.lat, 36.957);
  assert.equal(r.value.lon, 128.479);
});

test('저장된 관측지 JSON을 안전하게 읽는다', () => {
  assert.deepEqual(safeParseLocations('not json'), []);
  assert.deepEqual(safeParseLocations('null'), []);
  const raw = JSON.stringify([
    { id: 'a', name: '영월', lat: 37.18, lon: 128.46 },
    { name: '깨진 값', lat: 'x', lon: 1 },
    null,
  ]);
  const parsed = safeParseLocations(raw);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].name, '영월');
});

test('같은 좌표는 새로 추가하지 않고 이름만 갱신한다', () => {
  const a = makeLocation('서울', 37.5665, 126.978, 'a');
  const b = makeLocation('서울시', 37.5665, 126.978, 'b');
  const list = upsertLocation([a], b);
  assert.equal(list.length, 1);
  assert.equal(list[0].name, '서울시');
  assert.equal(list[0].id, 'a');
});

test('관측지 추가는 최대 개수를 지키고 삭제가 동작한다', () => {
  let list = [];
  for (let i = 0; i < 15; i++) {
    list = upsertLocation(list, makeLocation(`곳${i}`, 30 + i, 120 + i, `id${i}`), 12);
  }
  assert.equal(list.length, 12);
  assert.equal(list[0].name, '곳14');
  const removed = removeLocation(list, 'id14');
  assert.equal(removed.length, 11);
  assert.ok(!removed.some((x) => x.id === 'id14'));
});

test('ISO 날짜 파싱은 존재하지 않는 날짜를 거부한다', () => {
  assert.deepEqual(parseIsoDate('2026-12-12'), { y: 2026, m: 12, d: 12 });
  assert.equal(parseIsoDate('2026-02-30'), null);
  assert.equal(parseIsoDate('2025-02-29'), null);
  assert.deepEqual(parseIsoDate('2024-02-29'), { y: 2024, m: 2, d: 29 });
  assert.equal(parseIsoDate('12/12/2026'), null);
  assert.equal(toIsoDate(2026, 1, 5), '2026-01-05');
});

test('날짜 더하기가 월/연도 경계를 넘는다', () => {
  assert.deepEqual(addDays(2026, 12, 31, 1), { y: 2027, m: 1, d: 1 });
  assert.deepEqual(addDays(2026, 3, 1, -1), { y: 2026, m: 2, d: 28 });
  assert.deepEqual(addDays(2024, 3, 1, -1), { y: 2024, m: 2, d: 29 });
});

test('한국어 날짜/시각/기간 형식이 맞다', () => {
  assert.equal(formatDateKo(2026, 12, 12), '12월 12일 (토)');
  const jd = localToJd(2026, 12, 12, 17, 13, 540);
  assert.equal(formatClock(jd, 540), '17:13');
  assert.equal(formatClock(null, 540), '—');
  assert.equal(formatDuration(5.5), '5시간 30분');
  assert.equal(formatDuration(0.5), '30분');
});

test('점수 등급 경계가 일관적이다', () => {
  assert.equal(scoreGrade(80).label, '최상');
  assert.equal(scoreGrade(79).label, '좋음');
  assert.equal(scoreGrade(60).label, '좋음');
  assert.equal(scoreGrade(40).label, '보통');
  assert.equal(scoreGrade(20).label, '아쉬움');
  assert.equal(scoreGrade(0).label, '나쁨');
});

test('관측 계획 텍스트에 핵심 정보가 들어간다', () => {
  const info = nightInfo(2026, 12, 12, 37.5665, 126.978, 540);
  const loc = { name: '서울', lat: 37.5665, lon: 126.978 };
  const text = buildPlan(info, loc, 540);
  assert.match(text, /관측지: 서울/);
  assert.match(text, /12월 12일/);
  assert.match(text, /일몰/);
  assert.match(text, /추천 관측창/);
  assert.match(text, /근사치/);
  assert.match(text, /조명/);
});

test('달 상태 문장은 달이 지는 경우를 설명한다', () => {
  const info = nightInfo(2026, 12, 12, 37.5665, 126.978, 540);
  const text = moonSummary(info);
  assert.ok(typeof text === 'string' && text.length > 0);
  assert.match(text, /달/);
});

test('달이 밤새 떠 있는 경우와 지평선 아래인 경우를 구분한다', () => {
  const base = { moonIllum: 0.9, moonriseJd: null, moonsetJd: null, tzMin: 540, hasDark: true };
  assert.match(moonSummary({ ...base, moonUpDuringNight: true }), /내내/);
  assert.match(moonSummary({ ...base, moonUpDuringNight: false }), /지평선 아래/);
  assert.match(moonSummary({ ...base, moonUpDuringNight: false, moonIllum: 0.01 }), /삭/);
});
