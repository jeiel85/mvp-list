import test from 'node:test';
import assert from 'node:assert/strict';
import {
  wrapDeg, angleDiffDeg, trueWindAngle, windSideOf, polarSpeedKn, pointsOfSail,
  optimalTrim, sailFeedback, createBoat, stepBoat, createDrillState, stepDrill,
  formatTime, parseProgress, serializeProgress, recordTime, clearRecords,
  updateTutorial, resetTutorial, defaultProgress, getDrill, DRILLS, TUTORIAL_STEPS,
  HULL_KN, TRIM_MAX, DEG, BOUND,
} from './logic.js';

const WIND_N = 0;
const step = (n, fn) => { for (let i = 0; i < n; i++) fn(i); };

test('wrapDeg 는 각도를 (-180, 180] 로 정규화한다', () => {
  assert.equal(wrapDeg(370), 10);
  assert.equal(wrapDeg(-190), 170);
  assert.equal(wrapDeg(180), 180);
  assert.equal(wrapDeg(-180), 180);
  assert.equal(wrapDeg(0), 0);
  assert.equal(angleDiffDeg(10, 350), 20);
});

test('풍향각과 바람 방향(좌현/우현)을 계산한다', () => {
  assert.equal(trueWindAngle(WIND_N, 90), 90);
  assert.equal(trueWindAngle(WIND_N, 270), 90);
  assert.equal(trueWindAngle(WIND_N, 180), 180);
  assert.equal(trueWindAngle(WIND_N, 40), 40);
  assert.equal(windSideOf(WIND_N, 40), -1);
  assert.equal(windSideOf(WIND_N, 320), 1);
  assert.equal(windSideOf(WIND_N, 0), 0);
});

test('노고존에서는 속도가 0이고 빔 리치에서 가장 빠르다', () => {
  assert.equal(polarSpeedKn(0), 0);
  assert.equal(polarSpeedKn(27.9), 0);
  assert.equal(polarSpeedKn(28), 0);
  assert.equal(polarSpeedKn(100), HULL_KN);
  assert.ok(polarSpeedKn(45) > 3);
  assert.ok(polarSpeedKn(180) < polarSpeedKn(140));
  assert.ok(polarSpeedKn(180) > 2.5);
  assert.equal(polarSpeedKn(900), polarSpeedKn(180));
});

test('포인트 오브 세일 구간이 경계값에서 맞다', () => {
  assert.equal(pointsOfSail(10).id, 'no-go');
  assert.equal(pointsOfSail(28).id, 'close-hauled');
  assert.equal(pointsOfSail(55).id, 'close-reach');
  assert.equal(pointsOfSail(80).id, 'beam-reach');
  assert.equal(pointsOfSail(110).id, 'broad-reach');
  assert.equal(pointsOfSail(150).id, 'run');
  assert.equal(pointsOfSail(180).name, '런');
});

test('이상적인 트림 각도는 풍향각이 커질수록 커진다', () => {
  assert.equal(optimalTrim(0), 8);
  assert.equal(optimalTrim(180), 88);
  assert.ok(Math.abs(optimalTrim(90) - 49.5) < 1e-9);
  let prev = -1;
  for (let t = 0; t <= 180; t += 5) {
    const cur = optimalTrim(t);
    assert.ok(cur >= prev, `twa ${t} 에서 트림이 줄어듦`);
    prev = cur;
  }
});

test('돛 피드백: 좋음 / 펄럭임 / 실속 / 노고존', () => {
  const good = sailFeedback(90, 50);
  assert.equal(good.status, 'good');
  assert.equal(good.efficiency, 1);

  const luff = sailFeedback(90, 70);
  assert.equal(luff.status, 'luffing');
  assert.ok(luff.error > 0);
  assert.ok(luff.efficiency > 0.5 && luff.efficiency < 0.7);
  assert.match(luff.hint, /당기/);

  const stall = sailFeedback(90, 19.5);
  assert.equal(stall.status, 'stalling');
  assert.ok(stall.error < 0);
  assert.ok(stall.efficiency > 0.2 && stall.efficiency < 0.35);
  assert.match(stall.hint, /펴/);

  const dead = sailFeedback(90, TRIM_MAX);
  assert.equal(dead.status, 'luffing');
  assert.equal(dead.efficiency, 0);

  const nogo = sailFeedback(12, 8);
  assert.equal(nogo.status, 'no-go');
  assert.equal(nogo.efficiency, 0);
});

test('createBoat 는 초기 트림과 바람 방향을 세팅한다', () => {
  const b = createBoat({ x: 0, y: 0, heading: 90, windFrom: WIND_N });
  assert.equal(b.trim, 50);
  assert.equal(b.speed, 0);
  assert.equal(b.windSide, -1);
  assert.equal(b.windFrom, 0);
});

test('빔 리치에서 트림을 맞추면 가속하고 동쪽으로 움직인다', () => {
  let boat = createBoat({ x: 0, y: 0, heading: 90, windFrom: WIND_N });
  step(80, () => {
    const r = stepBoat(boat, { steer: 0, trim: 0 }, 0.05);
    boat = r.boat;
    assert.equal(r.events.tacked, false);
    assert.equal(r.events.gybed, false);
  });
  const max = polarSpeedKn(90);
  assert.ok(max > 5.4 && max <= HULL_KN + 1e-9);
  assert.ok(Math.abs(boat.speed - max) < 1e-6, `speed=${boat.speed} max=${max}`);
  assert.ok(boat.x > 6, `x=${boat.x}`);
  assert.ok(Math.abs(boat.y) < 1e-6);
  assert.ok(Math.abs(boat.trim - 50) < 1e-9);
});

test('돛을 너무 펴면 목표 속도가 줄고 실제 속도도 낮아진다', () => {
  let clean = createBoat({ x: 0, y: 0, heading: 90, windFrom: WIND_N });
  let eased = { ...createBoat({ x: 0, y: 0, heading: 90, windFrom: WIND_N }), trim: 70 };
  step(120, () => {
    clean = stepBoat(clean, { steer: 0, trim: 0 }, 0.05).boat;
    const r = stepBoat(eased, { steer: 0, trim: 0 }, 0.05);
    eased = r.boat;
  });
  assert.ok(eased.speed < clean.speed * 0.7, `eased=${eased.speed} clean=${clean.speed}`);
  assert.ok(Math.abs(eased.speed - polarSpeedKn(90) * (1 - 12.5 / 30)) < 0.05);
  assert.equal(sailFeedback(90, eased.trim).status, 'luffing');
});

test('노고존에서는 속도가 줄어 0 이 되고 배가 멈춘다', () => {
  let boat = { ...createBoat({ x: 0, y: 5, heading: 0, windFrom: WIND_N }), speed: 4 };
  const startX = boat.x;
  const startY = boat.y;
  step(100, () => { boat = stepBoat(boat, { steer: 0, trim: 0 }, 0.05).boat; });
  assert.equal(boat.speed, 0);
  assert.ok(boat.y < startY, '관성으로 북쪽(앞쪽)으로 조금 미끄러져야 함');
  assert.ok(startY - boat.y < 3);
  step(20, () => { boat = stepBoat(boat, { steer: 0, trim: 0 }, 0.05).boat; });
  assert.ok(Math.abs(boat.x - startX) < 1e-9);
  const last = stepBoat(boat, { trim: 0, steer: 0 }, 0.05);
  assert.equal(last.events.feedback.status, 'no-go');
});

test('바람을 가로질러 좌현으로 넘어가면 태킹을 한 번 감지한다', () => {
  let boat = createBoat({ x: 0, y: 0, heading: 40, windFrom: WIND_N });
  let tacks = 0;
  let gybes = 0;
  for (let i = 0; i < 400 && boat.heading > -38; i++) {
    const r = stepBoat(boat, { steer: -1, trim: 0 }, 0.05);
    boat = r.boat;
    if (r.events.tacked) tacks++;
    if (r.events.gybed) gybes++;
  }
  assert.ok(boat.heading <= -38, `heading=${boat.heading}`);
  assert.equal(tacks, 1);
  assert.equal(gybes, 0);
  assert.equal(boat.windSide, 1);
  assert.ok(trueWindAngle(WIND_N, boat.heading) < 50);
});

test('바람이 등 뒤로 넘어가면 자이빙을 한 번 감지한다', () => {
  let boat = createBoat({ x: 0, y: 0, heading: 140, windFrom: WIND_N });
  let tacks = 0;
  let gybes = 0;
  let turned = 0;
  for (let i = 0; i < 400 && turned < 80; i++) {
    const r = stepBoat(boat, { steer: 1, trim: 0 }, 0.05);
    boat = r.boat;
    turned += r.events.turnDelta;
    if (r.events.tacked) tacks++;
    if (r.events.gybed) gybes++;
  }
  assert.ok(turned >= 80, `turned=${turned}`);
  assert.ok(Math.abs(wrapDeg(boat.heading - (-140))) < 5, `heading=${boat.heading}`);
  assert.equal(gybes, 1);
  assert.equal(tacks, 0);
  assert.equal(boat.windSide, 1);
});

test('정후방에서 출발하면 좌현으로 꺾을 때만 자이빙이 감지된다', () => {
  let port = createBoat({ x: 0, y: 0, heading: 180, windFrom: WIND_N });
  assert.equal(port.windSide, 1);
  let gybes = 0;
  let tacks = 0;
  for (let i = 0; i < 20; i++) {
    const r = stepBoat(port, { steer: -1, trim: 0 }, 0.05);
    port = r.boat;
    if (r.events.gybed) gybes++;
    if (r.events.tacked) tacks++;
  }
  assert.equal(gybes, 1);
  assert.equal(tacks, 0);
  assert.ok(port.heading < 180 && port.heading > 140, `heading=${port.heading}`);

  let starboard = createBoat({ x: 0, y: 0, heading: 180, windFrom: WIND_N });
  let gybes2 = 0;
  for (let i = 0; i < 20; i++) {
    const r = stepBoat(starboard, { steer: 1, trim: 0 }, 0.05);
    starboard = r.boat;
    if (r.events.gybed) gybes2++;
  }
  assert.equal(gybes2, 0, '돛이 이미 펴진 쪽으로 꺾으면 자이빙이 아니다');
  const turnedStar = wrapDeg(starboard.heading - 180);
  assert.ok(turnedStar > 0 && turnedStar < 40, `turned=${turnedStar}`);
});

test('코스 경계를 넘으면 안쪽으로 고정되고 boundary 이벤트가 난다', () => {
  const boat = { ...createBoat({ x: 0, y: 0, heading: 90, windFrom: WIND_N }), x: BOUND - 0.2, speed: 4.5 };
  const r = stepBoat(boat, { steer: 0, trim: 0 }, 0.1);
  assert.equal(r.events.boundary, true);
  assert.equal(r.boat.x, BOUND);
  assert.ok(r.boat.y <= 0, '동쪽으로만 움직여야 함');
  const inner = stepBoat({ ...r.boat, x: -10, y: 0, speed: 4.5 }, { steer: 0, trim: 0 }, 0.05);
  assert.equal(inner.events.boundary, false);
  assert.ok(inner.boat.x > -10);
});

test('트림 입력은 범위 안에서 움직이고 키 입력은 배를 회전시킨다', () => {
  const b = createBoat({ x: 0, y: 0, heading: 90, windFrom: WIND_N, trim: 50 });
  let r = stepBoat(b, { steer: 0, trim: 1 }, 0.05);
  assert.ok(Math.abs(r.boat.trim - 53.1) < 1e-9);
  assert.ok(r.boat.heading === 90);
  r = stepBoat(b, { steer: 1, trim: -1 }, 0.05);
  assert.ok(r.boat.heading > 90, '우현 키는 시계 방향으로 회전');
  assert.ok(r.boat.trim < 50);
  let t = { ...b, trim: 0 };
  t = stepBoat(t, { steer: 0, trim: -1 }, 0.05).boat;
  assert.equal(t.trim, 0);
  let u = { ...b, trim: TRIM_MAX };
  u = stepBoat(u, { steer: 0, trim: 1 }, 0.05).boat;
  assert.equal(u.trim, TRIM_MAX);
});

test('드릴은 ready 상태에서 멈춰 있고 running 이면 시간이 흐른다', () => {
  const def = getDrill('windward');
  let state = createDrillState(def);
  const before = { ...state, boat: { ...state.boat } };
  const frozen = stepDrill(def, state, { steer: 1, trim: 1 }, 0.05);
  assert.equal(frozen.events.ticked, false);
  assert.equal(frozen.state.phase, 'ready');
  assert.deepEqual(frozen.state.boat, before.boat);
  assert.equal(frozen.state.elapsed, 0);

  state.phase = 'running';
  const r = stepDrill(def, state, { steer: 0, trim: 0 }, 0.05);
  assert.equal(r.events.ticked, true);
  assert.ok(Math.abs(r.state.elapsed - 0.05) < 1e-9);
  assert.ok(r.state.boat.speed > 0);
});

test('마크를 순서대로 통과해야 완주하며 완주 후에는 멈춘다', () => {
  const def = getDrill('reach');
  let state = createDrillState(def);
  assert.equal(state.nextMark, 0);
  state.phase = 'running';
  state.boat = { ...state.boat, x: def.marks[1].x, y: def.marks[1].y };
  let r = stepDrill(def, state, { steer: 0, trim: 0 }, 0.05);
  assert.equal(r.events.markPassed, false, '2번 마크를 먼저 지나도 통과가 아니다');
  assert.equal(r.state.nextMark, 0);

  state = { ...r.state, boat: { ...r.state.boat, x: def.marks[0].x, y: def.marks[0].y } };
  r = stepDrill(def, state, { steer: 0, trim: 0 }, 0.05);
  assert.equal(r.events.markPassed, true);
  assert.equal(r.events.markIndex, 0);
  assert.equal(r.state.nextMark, 1);
  assert.equal(r.state.phase, 'running');
  assert.equal(r.events.finished, false);

  state = { ...r.state, boat: { ...r.state.boat, x: def.marks[1].x, y: def.marks[1].y } };
  r = stepDrill(def, state, { steer: 0, trim: 0 }, 0.05);
  assert.equal(r.events.finished, true);
  assert.equal(r.state.phase, 'finished');
  assert.equal(r.state.finishedAt, r.state.elapsed);
  assert.equal(r.state.marksPassed, 2);

  const done = stepDrill(def, r.state, { steer: 1, trim: 1 }, 0.05);
  assert.equal(done.events.ticked, false);
  assert.equal(done.state.elapsed, r.state.elapsed);
});

test('풍상 드릴은 마크에 닿으면 완주하고 태킹 수도 누적된다', () => {
  const def = getDrill('windward');
  let state = createDrillState(def);
  state.phase = 'running';
  let tacks = 0;
  for (let i = 0; i < 400 && state.boat.heading > -38; i++) {
    const r = stepDrill(def, state, { steer: -1, trim: 0 }, 0.05);
    state = r.state;
    if (r.events.tacked) tacks++;
  }
  assert.ok(state.tacks >= 1);
  assert.equal(tacks, state.tacks);
  state = { ...state, boat: { ...state.boat, x: def.marks[0].x, y: def.marks[0].y } };
  const r = stepDrill(def, state, { steer: 0, trim: 0 }, 0.05);
  assert.equal(r.events.finished, true);
  assert.ok(r.state.finishedAt > 0);
});

test('완주 시간은 사람이 읽기 쉬운 형식으로 표시된다', () => {
  assert.equal(formatTime(0), '0.0초');
  assert.equal(formatTime(23456), '23.5초');
  assert.equal(formatTime(60000), '1:00.0');
  assert.equal(formatTime(61234), '1:01.2');
  assert.equal(formatTime(754321), '12:34.3');
  assert.equal(formatTime(null), '—');
  assert.equal(formatTime(undefined), '—');
  assert.equal(formatTime(-5), '—');
  assert.equal(formatTime(NaN), '—');
});

test('진행도 저장: 깨진 값과 잘못된 필드를 안전하게 걸러낸다', () => {
  const base = defaultProgress();
  assert.deepEqual(parseProgress(null), base);
  assert.deepEqual(parseProgress(''), base);
  assert.deepEqual(parseProgress('{not json'), base);
  assert.deepEqual(parseProgress('42'), base);
  assert.deepEqual(parseProgress('{"best":"nope","tutorial":7}'), base);

  const parsed = parseProgress(JSON.stringify({
    best: { windward: 23456.7, reach: -10, run: 'fast', extra: 500 },
    tutorial: { steer: true, trim: 'yes', tack: true, speed: true },
    tutorialDone: true,
  }));
  assert.equal(parsed.best.windward, 23457);
  assert.equal(parsed.best.reach, undefined);
  assert.equal(parsed.best.run, undefined);
  assert.equal(parsed.best.extra, undefined);
  assert.deepEqual(parsed.tutorial, { steer: true, trim: false, tack: true, speed: true });
  assert.equal(parsed.tutorialDone, false, '모든 단계를 마치지 않았으면 완료가 아니다');

  const all = parseProgress(JSON.stringify({
    best: {}, tutorialDone: true,
    tutorial: { steer: true, trim: true, tack: true, speed: true },
  }));
  assert.equal(all.tutorialDone, true);
});

test('진행도 저장: 직렬화 후 다시 읽으면 같고 베스트 기록만 갱신된다', () => {
  let p = defaultProgress();
  let r = recordTime(p, 'windward', 30000);
  assert.equal(r.isBest, true);
  assert.equal(r.progress.best.windward, 30000);
  p = r.progress;

  r = recordTime(p, 'windward', 31000);
  assert.equal(r.isBest, false);
  assert.equal(r.progress, p, '더 느린 기록은 새 객체를 만들지 않는다');

  r = recordTime(p, 'windward', 27555.4);
  assert.equal(r.isBest, true);
  assert.equal(r.previous, 30000);
  assert.equal(r.progress.best.windward, 27555);
  p = r.progress;

  r = recordTime(p, 'free', 1000);
  assert.equal(r.isBest, false);
  r = recordTime(p, 'run', NaN);
  assert.equal(r.isBest, false);
  r = recordTime(p, 'run', 0);
  assert.equal(r.isBest, false);
  p = recordTime(p, 'run', 15000).progress;

  assert.deepEqual(parseProgress(serializeProgress(p)), p);

  p = { ...p, tutorial: { steer: true, trim: true, tack: true, speed: true }, tutorialDone: true };
  const cleared = clearRecords(p);
  assert.deepEqual(cleared.best, {});
  assert.equal(cleared.tutorialDone, true);
  assert.equal(cleared.tutorial.tack, true);
});

test('튜토리얼 단계는 입력에 따라 체크되고 완료는 한 번 얻으면 유지된다', () => {
  assert.equal(TUTORIAL_STEPS.length, 4);
  let p = defaultProgress();
  const same = updateTutorial(p, { turn: 10, goodTime: 0.2, speed: 1 });
  assert.equal(same, p, '아무 단계도 새로 체크되지 않으면 같은 객체');
  assert.deepEqual(p.tutorial, { steer: false, trim: false, tack: false, speed: false });

  p = updateTutorial(p, { turn: 29.9 });
  assert.equal(p.tutorial.steer, false);
  p = updateTutorial(p, { turn: 30.2 });
  assert.equal(p.tutorial.steer, true);
  p = updateTutorial(p, { turn: 40 });
  assert.equal(p.tutorial.steer, true);
  p = updateTutorial(p, { goodTime: 1.05, speed: 2.9 });
  assert.equal(p.tutorial.trim, true);
  assert.equal(p.tutorial.speed, false);
  assert.equal(p.tutorialDone, false);
  p = updateTutorial(p, { speed: 3.2 });
  assert.equal(p.tutorial.speed, true);
  assert.equal(p.tutorialDone, false);
  assert.equal(p.tutorial.tack, false);
  p = updateTutorial(p, { tacked: true });
  assert.equal(p.tutorial.tack, true);
  assert.equal(p.tutorialDone, true);

  p = resetTutorial(p);
  assert.deepEqual(p.tutorial, { steer: false, trim: false, tack: false, speed: false });
  assert.equal(p.tutorialDone, true, '재학습해도 완료 배지는 유지');
  p = updateTutorial(p, { turn: 40, goodTime: 2, speed: 4, tacked: true });
  assert.deepEqual(p.tutorial, { steer: true, trim: true, tack: true, speed: true });
  assert.equal(p.tutorialDone, true);
});

test('드릴 정의는 세 가지이며 모두 좌표와 마크가 유효하다', () => {
  assert.deepEqual(DRILLS.map((d) => d.id), ['windward', 'reach', 'run']);
  for (const def of DRILLS) {
    assert.ok(def.marks.length >= 1);
    assert.ok(def.start.x >= -26 && def.start.x <= 26);
    assert.ok(def.start.y >= -26 && def.start.y <= 26);
    const start = createBoat({ ...def.start, windFrom: def.windFrom });
    assert.ok(Math.abs(start.trim - Math.round(optimalTrim(trueWindAngle(def.windFrom, def.start.heading)))) <= 0);
    assert.ok(pointsOfSail(trueWindAngle(def.windFrom, def.start.heading)).id !== 'no-go');
    for (const m of def.marks) {
      assert.ok(Math.abs(m.x) <= 26 && Math.abs(m.y) <= 26);
      assert.ok(m.r > 0);
    }
  }
  assert.equal(getDrill('nope'), null);
  assert.ok(Math.sin(90 * DEG) > 0.999);
});
