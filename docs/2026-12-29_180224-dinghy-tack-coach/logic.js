// 딩기 태킹 연습장 — 순수 로직 모듈 (DOM/캔버스 없음)
export const DEG = Math.PI / 180;
export const WORLD_HALF = 30;
export const BOUND = 26.5;
export const HULL_KN = 5.6;
export const KNOT_MS = 0.514444;
export const NO_GO_DEG = 28;
export const TRIM_MAX = 88;
export const GOOD_TOLERANCE = 8;
export const TRIM_SPAN = 30;
export const MAX_TURN_RATE = 62;
export const TRIM_RATE = 62;
export const ACCEL_KN_S = 1.9;
export const DECEL_KN_S = 2.8;
export const MARK_RADIUS = 3.8;
export const STORAGE_KEY = 'dinghy-tack-coach-v1';

export function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

export function wrapDeg(deg) {
  const d = ((((deg + 180) % 360) + 360) % 360) - 180;
  return d === -180 ? 180 : d;
}

export function angleDiffDeg(a, b) {
  return wrapDeg(a - b);
}

export function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

export function trueWindAngle(windFrom, heading) {
  return Math.abs(wrapDeg(windFrom - heading));
}

// +1: 바람이 우현(오른쪽)에서 불어옴, -1: 좌현(왼쪽)에서 불어옴, 0: 정면/정후방
export function windSideOf(windFrom, heading) {
  const s = wrapDeg(windFrom - heading);
  return s > 0 ? 1 : s < 0 ? -1 : 0;
}

function interp(points, x) {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    if (x <= x1) {
      const [x0, y0] = points[i - 1];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return points[points.length - 1][1];
}

// 풍향각(0~180)별 최대 속도 비율 (0~1). 노고존(<28°)은 0, 빔 리치 부근 최고, 런에서 감소.
const POLAR = [
  [0, 0], [28, 0], [36, 0.5], [45, 0.64], [60, 0.8], [80, 0.93],
  [95, 1], [110, 1], [125, 0.95], [140, 0.88], [155, 0.74], [170, 0.62], [180, 0.56],
];

// 풍향각별 이상적인 돛 트림 각도(선수 방향 0°, 펴진 방향으로 증가)
const TRIM_CURVE = [
  [0, 8], [28, 8], [55, 22], [80, 42], [100, 57], [125, 71], [150, 82], [180, 88],
];

const SAIL_NAMES = [
  { id: 'no-go', name: '노고존' },
  { id: 'close-hauled', name: '클로즈홀드' },
  { id: 'close-reach', name: '클로즈 리치' },
  { id: 'beam-reach', name: '빔 리치' },
  { id: 'broad-reach', name: '브로드 리치' },
  { id: 'run', name: '런' },
];

export function polarRatio(twa) {
  return interp(POLAR, clamp(twa, 0, 180));
}

export function polarSpeedKn(twa) {
  return twa < NO_GO_DEG ? 0 : polarRatio(twa) * HULL_KN;
}

export function optimalTrim(twa) {
  return interp(TRIM_CURVE, clamp(twa, 0, 180));
}

export function pointsOfSail(twa) {
  const t = clamp(twa, 0, 180);
  if (t < NO_GO_DEG) return SAIL_NAMES[0];
  if (t < 55) return SAIL_NAMES[1];
  if (t < 80) return SAIL_NAMES[2];
  if (t < 110) return SAIL_NAMES[3];
  if (t < 150) return SAIL_NAMES[4];
  return SAIL_NAMES[5];
}

// 돛 조정 피드백: error = trim - optimal
// error > 0 이면 돛이 너무 펴져 펄럭임(luffing), error < 0 이면 너무 당겨져 실속(stalling)
export function sailFeedback(twa, trim) {
  const optimal = optimalTrim(twa);
  if (twa < NO_GO_DEG) {
    return {
      status: 'no-go', efficiency: 0, error: 0, optimal,
      message: '노고존 — 바람을 정면으로 맞고 있어요',
      hint: '키를 꺾어 바람과 45° 이상 각도를 만드세요',
    };
  }
  const error = trim - optimal;
  const absErr = Math.abs(error);
  if (absErr <= GOOD_TOLERANCE) {
    return {
      status: 'good', efficiency: 1, error, optimal,
      message: '돛이 바람을 알맞게 받고 있어요',
      hint: '이 트림을 유지하세요',
    };
  }
  const efficiency = 1 - clamp((absErr - GOOD_TOLERANCE) / TRIM_SPAN, 0, 1);
  if (error > 0) {
    return {
      status: 'luffing', efficiency, error, optimal,
      message: '펄럭임 — 돛이 바람에서 벗어났어요',
      hint: '돛을 당기세요 (↑)',
    };
  }
  return {
    status: 'stalling', efficiency, error, optimal,
    message: '실속 — 돛을 너무 세게 당겼어요',
    hint: '돛을 펴세요 (↓)',
  };
}

export function createBoat({ x, y, heading, windFrom, trim }) {
  const twa = trueWindAngle(windFrom, heading);
  const side = windSideOf(windFrom, heading);
  return {
    x, y, heading: wrapDeg(heading), speed: 0,
    trim: trim === undefined ? Math.round(optimalTrim(twa)) : clamp(trim, 0, TRIM_MAX),
    windSide: side === 0 ? 1 : side, windFrom,
  };
}

// 한 프레임 전진. input: { steer: -1..1 (음수 좌현/반시계), trim: -1..1 (음수 당김, 양수 펴기) }
export function stepBoat(boat, input, dt, env = {}) {
  const windFrom = env.windFrom ?? boat.windFrom ?? 0;
  const steer = clamp(input.steer || 0, -1, 1);
  const trimInput = clamp(input.trim || 0, -1, 1);
  const d = clamp(dt, 0, 0.1);
  let { x, y, heading, speed, trim, windSide } = boat;

  const turnFactor = 0.35 + 0.65 * Math.min(1, speed / 4.2);
  const turnDelta = steer * MAX_TURN_RATE * turnFactor * d;
  heading = wrapDeg(heading + turnDelta);
  trim = clamp(trim + trimInput * TRIM_RATE * d, 0, TRIM_MAX);

  const signed = wrapDeg(windFrom - heading);
  const twa = Math.abs(signed);
  const side = signed > 0 ? 1 : signed < 0 ? -1 : 0;
  const events = { tacked: false, gybed: false, boundary: false, turnDelta, twa };
  if (side !== 0 && side !== windSide) {
    if (twa < 90) events.tacked = true;
    else events.gybed = true;
    windSide = side;
  }

  const feedback = sailFeedback(twa, trim);
  const target = polarSpeedKn(twa) * feedback.efficiency;
  if (target > speed) speed = Math.min(target, speed + ACCEL_KN_S * d);
  else speed = Math.max(target, speed - DECEL_KN_S * d);

  const dist = speed * KNOT_MS * d;
  x += Math.sin(heading * DEG) * dist;
  y -= Math.cos(heading * DEG) * dist;
  if (x < -BOUND || x > BOUND || y < -BOUND || y > BOUND) {
    x = clamp(x, -BOUND, BOUND);
    y = clamp(y, -BOUND, BOUND);
    events.boundary = true;
  }

  return {
    boat: { ...boat, x, y, heading, speed, trim, windSide, windFrom },
    events: { ...events, feedback },
  };
}

export const FREE_SETUP = {
  id: 'free', name: '자유 연습', windFrom: 0,
  start: { x: 0, y: 3, heading: 90 }, marks: [],
};

export const DRILLS = [
  {
    id: 'windward', name: '풍상 비트', short: '풍상',
    goal: '풍상 마크까지 바람을 거슬러 올라가세요. 정면 노고존은 지날 수 없어 태킹이 필요해요.',
    tips: ['마크는 바람이 불어오는 북쪽에 있어요.', '바람과 40~50° 각도를 유지하면 가장 빠르게 올라가요.', '노고존에 들어가면 망설이지 말고 태킹하세요.'],
    windFrom: 0,
    start: { x: 0, y: 18, heading: 40 },
    marks: [{ x: 0, y: -12, r: 3.8, label: '1' }],
  },
  {
    id: 'reach', name: '빔·브로드 리치', short: '리치',
    goal: '마크 1을 빔 리치로, 이어서 마크 2를 브로드 리치로 통과하세요. 구간마다 돛을 다시 펴야 해요.',
    tips: ['빔 리치(90°)에서는 돛을 절반쯤 펴요.', '브로드 리치(135°)로 내려가면 돛을 더 활짝 펴요.', '트림 게이지의 초록 구간에 바늘을 맞추세요.'],
    windFrom: 0,
    start: { x: -18, y: -8, heading: 90 },
    marks: [{ x: 8, y: -8, r: 3.8, label: '1' }, { x: 22, y: 6, r: 4.2, label: '2' }],
  },
  {
    id: 'run', name: '풍하 런', short: '풍하',
    goal: '바람을 등지고 풍하 마크까지 내려가세요. 자이빙으로 브로드 리치를 만들면 더 빨라요.',
    tips: ['런(180°)에서는 돛을 끝까지 펴요.', '곧장 내려가면 느려요. 자이빙으로 140~150° 브로드 리치를 만들어 보세요.', '바람이 등 뒤로 넘어가는 순간이 자이빙이에요.'],
    windFrom: 0,
    start: { x: 0, y: -22, heading: 180 },
    marks: [{ x: 0, y: 16, r: 4.2, label: '1' }],
  },
];

export const RECORD_IDS = ['windward', 'reach', 'run'];

export function getDrill(id) {
  return DRILLS.find((d) => d.id === id) || null;
}

export function createDrillState(def) {
  return {
    phase: 'ready', paused: false, elapsed: 0, nextMark: 0, marksPassed: 0,
    tacks: 0, gybes: 0, finishedAt: null,
    boat: createBoat({ ...def.start, windFrom: def.windFrom }),
  };
}

export function stepDrill(def, state, input, dt) {
  if (state.phase !== 'running' || state.paused) {
    return { state, events: { ticked: false } };
  }
  const d = clamp(dt, 0, 0.1);
  const { boat, events: bev } = stepBoat(state.boat, input, d, { windFrom: def.windFrom });
  const next = {
    ...state, boat,
    tacks: state.tacks + (bev.tacked ? 1 : 0),
    gybes: state.gybes + (bev.gybed ? 1 : 0),
    elapsed: state.elapsed + d,
  };
  const events = {
    ticked: true, tacked: bev.tacked, gybed: bev.gybed, boundary: bev.boundary,
    twa: bev.twa, feedback: bev.feedback, markPassed: false, markIndex: -1, finished: false,
  };
  const mark = def.marks[next.nextMark];
  if (mark) {
    const r = mark.r ?? MARK_RADIUS;
    if (distance(boat.x, boat.y, mark.x, mark.y) <= r) {
      events.markPassed = true;
      events.markIndex = next.nextMark;
      next.nextMark += 1;
      next.marksPassed = next.nextMark;
      if (next.nextMark >= def.marks.length) {
        next.phase = 'finished';
        next.finishedAt = next.elapsed;
        events.finished = true;
      }
    }
  }
  return { state: next, events };
}

export function formatTime(ms) {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return '—';
  const totalSec = ms / 1000;
  if (totalSec < 60) return `${totalSec.toFixed(1)}초`;
  const m = Math.floor(totalSec / 60);
  const s = totalSec - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

export const TUTORIAL_STEPS = [
  { id: 'steer', label: '키 조작 — 30° 이상 회전하기' },
  { id: 'trim', label: '돛 트림 — "좋아요" 1초 유지하기' },
  { id: 'tack', label: '태킹 — 바람을 가로질러 방향 바꾸기' },
  { id: 'speed', label: '가속 — 3.0노트 이상 내기' },
];

export function defaultProgress() {
  return {
    version: 1, best: {},
    tutorial: { steer: false, trim: false, tack: false, speed: false },
    tutorialDone: false,
  };
}

export function parseProgress(raw) {
  const out = defaultProgress();
  if (typeof raw !== 'string' || raw === '') return out;
  let data;
  try { data = JSON.parse(raw); } catch { return out; }
  if (!data || typeof data !== 'object') return out;
  if (data.best && typeof data.best === 'object') {
    for (const id of RECORD_IDS) {
      const v = data.best[id];
      if (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 6 * 3600 * 1000) {
        out.best[id] = Math.round(v);
      }
    }
  }
  if (data.tutorial && typeof data.tutorial === 'object') {
    for (const step of TUTORIAL_STEPS) out.tutorial[step.id] = data.tutorial[step.id] === true;
  }
  out.tutorialDone = data.tutorialDone === true && TUTORIAL_STEPS.every((s) => out.tutorial[s.id]);
  return out;
}

export function serializeProgress(progress) {
  return JSON.stringify({
    version: 1, best: progress.best, tutorial: progress.tutorial, tutorialDone: progress.tutorialDone,
  });
}

export function recordTime(progress, drillId, ms) {
  if (!RECORD_IDS.includes(drillId) || !Number.isFinite(ms) || ms <= 0) {
    return { progress, isBest: false, previous: null };
  }
  const prev = progress.best[drillId];
  const rounded = Math.round(ms);
  if (typeof prev === 'number' && prev <= rounded) {
    return { progress, isBest: false, previous: prev };
  }
  const next = { ...progress, best: { ...progress.best, [drillId]: rounded } };
  return { progress: next, isBest: true, previous: prev ?? null };
}

export function clearRecords(progress) {
  return { ...progress, best: {} };
}

// input: { turn, goodTime, tacked, speed } — free 모드에서 누적된 값
export function updateTutorial(progress, input) {
  const t = { ...progress.tutorial };
  if ((input.turn || 0) >= 30) t.steer = true;
  if ((input.goodTime || 0) >= 1) t.trim = true;
  if (input.tacked) t.tack = true;
  if ((input.speed || 0) >= 3.0) t.speed = true;
  const changed = TUTORIAL_STEPS.some((s) => t[s.id] !== progress.tutorial[s.id]);
  if (!changed) return progress;
  const done = TUTORIAL_STEPS.every((s) => t[s.id]);
  return { ...progress, tutorial: t, tutorialDone: progress.tutorialDone || done };
}

export function resetTutorial(progress) {
  return {
    ...progress,
    tutorial: { steer: false, trim: false, tack: false, speed: false },
  };
}
