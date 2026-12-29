import * as L from './logic.js';
import { drawScene } from './render.js';

const $ = (id) => document.getElementById(id);
const canvas = $('canvas');
const ctx = canvas.getContext('2d');
const CALM = typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const el = {
  hudSpeed: $('hudSpeed'), hudTimer: $('hudTimer'), hudTimerLabel: $('hudTimerLabel'),
  hudTwa: $('hudTwa'), hudPoint: $('hudPoint'), hudPointChip: $('hudPointChip'),
  hudMarkChip: $('hudMarkChip'), hudMark: $('hudMark'),
  cue: $('cue'), trimPanel: document.querySelector('.trim-panel'), trimStatus: $('trimStatus'),
  trimBand: $('trimBand'), trimFill: $('trimFill'), trimMarker: $('trimMarker'),
  trimReadout: $('trimReadout'), trimGauge: $('trimGauge'),
  btnPrimary: $('btnPrimary'), btnReset: $('btnReset'),
  modeBtns: Array.from(document.querySelectorAll('.mode-btn')),
  padBtns: Array.from(document.querySelectorAll('.pad-btn')),
  drillBadge: $('drillBadge'), drillState: $('drillState'), drillTitle: $('drillTitle'),
  drillGoal: $('drillGoal'), drillStats: $('drillStats'), statBest: $('statBest'),
  statTacks: $('statTacks'), statGybes: $('statGybes'), drillTips: $('drillTips'),
  tutorialList: $('tutorialList'), tutorialBadge: $('tutorialBadge'), btnTutorialReset: $('btnTutorialReset'),
  recordList: $('recordList'), btnClearRecords: $('btnClearRecords'),
};

const TONE = { good: 'good', luffing: 'warn', stalling: 'bad', 'no-go': 'bad' };
const TRIM_LABEL = { good: '좋아요', luffing: '펄럭임', stalling: '실속', 'no-go': '노고존' };
const STATE_LABEL = { ready: '출발 대기', running: '항해 중', paused: '일시정지', finished: '완주' };
const FREE_TIPS = [
  '노고존(붉은 부채꼴)에 들어가면 배가 멈춰요. 키를 꺾어 빠져나오세요.',
  '돛 트림 게이지의 초록 구간에 바늘을 맞추면 가장 빨라요.',
  '뱃머리가 바람을 가로지르면 태킹, 바람이 등 뒤로 넘어가면 자이빙이에요.',
];

function readProgress() {
  try {
    return L.parseProgress(window.localStorage.getItem(L.STORAGE_KEY));
  } catch {
    return L.defaultProgress();
  }
}

function makeFree() {
  return {
    boat: L.createBoat({ ...L.FREE_SETUP.start, windFrom: L.FREE_SETUP.windFrom }),
    paused: false, turn: 0, goodTime: 0, wake: [], elapsed: 0,
  };
}

function makeDrill(def) {
  return { ...L.createDrillState(def), wake: [] };
}

const state = {
  mode: 'free',
  free: makeFree(),
  drills: {},
  progress: readProgress(),
  lastStatus: null,
  cueText: '',
  cueTone: 'info',
  clearArmed: false,
  clearTimer: 0,
};
for (const def of L.DRILLS) state.drills[def.id] = makeDrill(def);

const view = { size: 320, dpr: 1 };

function saveProgress() {
  try {
    window.localStorage.setItem(L.STORAGE_KEY, L.serializeProgress(state.progress));
  } catch {
    // 저장소를 쓸 수 없어도 연습은 계속된다
  }
}

function setCue(text, tone = 'info') {
  if (state.cueText === text && state.cueTone === tone) return;
  state.cueText = text;
  state.cueTone = tone;
  el.cue.textContent = text;
  el.cue.dataset.tone = tone;
}

function currentDef() {
  return state.mode === 'free' ? L.FREE_SETUP : L.getDrill(state.mode);
}

function currentSim() {
  return state.mode === 'free' ? state.free : state.drills[state.mode];
}

function isActive() {
  if (state.mode === 'free') return !state.free.paused;
  const d = state.drills[state.mode];
  return d.phase === 'running' && !d.paused;
}

function sampleWake(sim) {
  const b = sim.boat;
  if (b.speed < 0.25) return;
  const w = sim.wake;
  const last = w[w.length - 1];
  if (last && L.distance(last.x, last.y, b.x, b.y) < 0.55) return;
  w.push({ x: b.x, y: b.y });
  if (w.length > 52) w.shift();
}

function onFreeStep(sim, ev, dt) {
  const fb = ev.feedback;
  sim.turn += Math.abs(ev.turnDelta || 0);
  if (fb.status === 'good' && sim.boat.speed > 0.2) sim.goodTime += dt;
  sampleWake(sim);

  const prev = state.progress;
  const next = L.updateTutorial(prev, {
    turn: sim.turn, goodTime: sim.goodTime, tacked: ev.tacked, speed: sim.boat.speed,
  });
  let justCompleted = false;
  if (next !== prev) {
    const wasAll = L.TUTORIAL_STEPS.every((s) => prev.tutorial[s.id]);
    const isAll = L.TUTORIAL_STEPS.every((s) => next.tutorial[s.id]);
    state.progress = next;
    saveProgress();
    renderTutorial();
    justCompleted = !wasAll && isAll;
  }

  if (justCompleted) {
    setCue('첫 항해 안내 완료! 이제 풍상·리치·풍하 드릴에 도전해 보세요.', 'good');
  } else if (ev.tacked) {
    setCue('태킹 성공! 반대쪽 돛으로 바람을 받아보세요.', 'good');
  } else if (ev.gybed) {
    setCue('자이빙 성공! 돛을 다시 맞춰 보세요.', 'good');
  } else if (ev.boundary) {
    setCue('코스 경계예요. 안쪽으로 키를 돌리세요.', 'warn');
  } else if (fb.status !== state.lastStatus) {
    setCue(`${fb.message}. ${fb.hint}.`, TONE[fb.status]);
  }
  state.lastStatus = fb.status;
}

function onDrillStep(def, sim, ev) {
  sampleWake(sim);
  const fb = ev.feedback;
  if (ev.finished) {
    const ms = sim.finishedAt * 1000;
    const rec = L.recordTime(state.progress, def.id, ms);
    if (rec.isBest) {
      state.progress = rec.progress;
      saveProgress();
      renderRecords();
    }
    const note = rec.isBest
      ? (rec.previous == null ? ' · 첫 기록!' : ' · 베스트 갱신!')
      : ` · 베스트 ${L.formatTime(rec.previous)}`;
    setCue(`완주! 기록 ${L.formatTime(ms)}${note}`, 'good');
    state.lastStatus = fb.status;
    return;
  }
  if (ev.markPassed && def.marks[sim.nextMark]) {
    const nextMark = def.marks[sim.nextMark];
    const dist = Math.round(L.distance(sim.boat.x, sim.boat.y, nextMark.x, nextMark.y));
    setCue(`마크 ${ev.markIndex + 1} 통과! 다음 마크까지 ${dist}m, 풍향각을 보며 돛을 다시 맞추세요.`, 'good');
  } else if (ev.tacked) {
    setCue('태킹 성공! 반대쪽 돛으로 바람을 받아보세요.', 'good');
  } else if (ev.gybed) {
    setCue('자이빙 성공! 돛을 다시 펴서 브로드 리치를 유지하세요.', 'good');
  } else if (ev.boundary) {
    setCue('코스 경계예요. 안쪽으로 키를 돌리세요.', 'warn');
  } else if (fb.status !== state.lastStatus) {
    setCue(`${fb.message}. ${fb.hint}.`, TONE[fb.status]);
  }
  state.lastStatus = fb.status;
}

function advance(dt, input) {
  if (state.mode === 'free') {
    const sim = state.free;
    if (sim.paused) return;
    const res = L.stepBoat(sim.boat, input, dt);
    sim.boat = res.boat;
    sim.elapsed += dt;
    onFreeStep(sim, res.events, dt);
    return;
  }
  const def = L.getDrill(state.mode);
  const sim = state.drills[state.mode];
  if (sim.phase !== 'running' || sim.paused) return;
  const res = L.stepDrill(def, sim, input, dt);
  state.drills[state.mode] = res.state;
  if (res.events.ticked) onDrillStep(def, res.state, res.events);
}

// ---------- 정적 목록 렌더링 ----------

function renderTutorial() {
  el.tutorialList.textContent = '';
  for (const step of L.TUTORIAL_STEPS) {
    const done = Boolean(state.progress.tutorial[step.id]);
    const li = document.createElement('li');
    li.dataset.done = String(done);
    li.setAttribute('aria-label', `${step.label} — ${done ? '완료' : '미완료'}`);
    const box = document.createElement('span');
    box.className = 'box';
    box.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.textContent = step.label;
    li.append(box, label);
    el.tutorialList.appendChild(li);
  }
  el.tutorialBadge.hidden = !state.progress.tutorialDone;
}

function renderRecords() {
  el.recordList.textContent = '';
  const rows = L.DRILLS.filter((def) => state.progress.best[def.id] != null);
  if (rows.length === 0) {
    const li = document.createElement('li');
    li.dataset.empty = 'true';
    li.textContent = '아직 기록이 없어요. 드릴을 완주하면 여기에 저장돼요.';
    el.recordList.appendChild(li);
    return;
  }
  for (const def of rows) {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = def.name;
    const best = document.createElement('strong');
    best.textContent = L.formatTime(state.progress.best[def.id]);
    li.append(name, best);
    el.recordList.appendChild(li);
  }
}

function renderModeCard() {
  const def = currentDef();
  el.drillBadge.textContent = state.mode === 'free' ? '자유 연습' : `${def.short} 드릴`;
  el.drillTitle.textContent = def.name;
  el.drillGoal.textContent = state.mode === 'free'
    ? '바람과 마음껏 씨름하며 키와 돛을 자유롭게 움직여 보세요. 오른쪽 안내를 하나씩 해내면 첫 항해 안내가 완료돼요.'
    : def.goal;
  el.drillTips.textContent = '';
  const tips = state.mode === 'free' ? FREE_TIPS : def.tips;
  for (const text of tips) {
    const li = document.createElement('li');
    li.textContent = text;
    el.drillTips.appendChild(li);
  }
  el.drillStats.hidden = state.mode === 'free';
}

// ---------- 매 프레임 DOM/캔버스 갱신 ----------

const lastText = new WeakMap();
const lastAttr = new WeakMap();
const lastData = new WeakMap();

function put(node, text) {
  if (lastText.get(node) === text) return;
  lastText.set(node, text);
  node.textContent = text;
}

function setAttr(node, name, value) {
  let m = lastAttr.get(node);
  if (!m) { m = {}; lastAttr.set(node, m); }
  if (m[name] === value) return;
  m[name] = value;
  node.setAttribute(name, value);
}

function setData(node, key, value) {
  let m = lastData.get(node);
  if (!m) { m = {}; lastData.set(node, m); }
  if (m[key] === value) return;
  m[key] = value;
  node.dataset[key] = value;
}

function overlayFor(stage, sim, def) {
  if (stage === 'paused') return { title: '일시정지', sub: "'계속'을 누르면 이어서 항해해요", tone: 'info' };
  if (stage === 'ready') return { title: def.name, sub: "'출발'을 누르면 시간이 시작돼요", tone: 'info' };
  if (stage === 'finished') {
    const ms = sim.finishedAt * 1000;
    const best = state.progress.best[def.id];
    const isBestNow = best != null && Math.abs(best - ms) <= 1;
    return { title: '완주!', sub: `기록 ${L.formatTime(ms)}${isBestNow ? ' · 베스트!' : ''}`, tone: 'good' };
  }
  return null;
}

function renderUI(ts) {
  const def = currentDef();
  const sim = currentSim();
  const b = sim.boat;
  let stage;
  if (state.mode === 'free') stage = sim.paused ? 'paused' : 'free';
  else if (sim.phase === 'finished') stage = 'finished';
  else if (sim.phase === 'ready') stage = 'ready';
  else stage = sim.paused ? 'paused' : 'running';

  const twa = L.trueWindAngle(def.windFrom, b.heading);
  const pos = L.pointsOfSail(twa);
  const fb = L.sailFeedback(twa, b.trim);
  const opt = L.optimalTrim(twa);

  put(el.hudSpeed, b.speed.toFixed(1));
  put(el.hudTimer, L.formatTime(sim.elapsed * 1000));
  put(el.hudTimerLabel, state.mode === 'free' ? '연습 시간' : '시간');
  put(el.hudTwa, `${Math.round(twa)}°`);
  put(el.hudPoint, pos.name);
  setData(el.hudPointChip, 'status', fb.status);

  const nextMark = state.mode === 'free' ? null : def.marks[sim.nextMark];
  if (nextMark) {
    if (el.hudMarkChip.hidden) el.hudMarkChip.hidden = false;
    put(el.hudMark, `${Math.max(0, Math.round(L.distance(b.x, b.y, nextMark.x, nextMark.y)))}m`);
  } else if (!el.hudMarkChip.hidden) {
    el.hudMarkChip.hidden = true;
  }

  const pct = (v) => `${((v / L.TRIM_MAX) * 100).toFixed(2)}%`;
  const bandLo = Math.max(0, opt - L.GOOD_TOLERANCE);
  const bandHi = Math.min(L.TRIM_MAX, opt + L.GOOD_TOLERANCE);
  el.trimBand.style.left = pct(bandLo);
  el.trimBand.style.width = pct(bandHi - bandLo);
  el.trimFill.style.width = pct(b.trim);
  el.trimMarker.style.left = pct(b.trim);
  setData(el.trimPanel, 'status', fb.status);
  put(el.trimStatus, TRIM_LABEL[fb.status]);
  put(el.trimReadout, `트림 ${Math.round(b.trim)}° · 최적 ${Math.round(opt)}°`);
  setAttr(el.trimGauge, 'aria-label',
    `돛 트림 게이지. 현재 ${Math.round(b.trim)}도, 최적 ${Math.round(opt)}도, 상태 ${TRIM_LABEL[fb.status]}`);

  let primaryLabel;
  let secondaryLabel;
  let pillText;
  let pillState;
  if (state.mode === 'free') {
    primaryLabel = sim.paused ? '계속' : '일시정지';
    secondaryLabel = '위치 초기화';
    pillText = sim.paused ? '일시정지' : '자유 항해';
    pillState = sim.paused ? 'paused' : 'running';
  } else {
    pillText = STATE_LABEL[stage];
    pillState = stage;
    if (stage === 'ready') { primaryLabel = '출발'; secondaryLabel = '처음으로'; }
    else if (stage === 'running') { primaryLabel = '일시정지'; secondaryLabel = '처음으로'; }
    else if (stage === 'paused') { primaryLabel = '계속'; secondaryLabel = '처음으로'; }
    else { primaryLabel = '다시 도전'; secondaryLabel = '처음으로'; }
  }
  put(el.btnPrimary, primaryLabel);
  put(el.btnReset, secondaryLabel);
  put(el.drillState, pillText);
  setData(el.drillState, 'state', pillState);

  if (state.mode !== 'free') {
    const best = state.progress.best[def.id];
    put(el.statBest, best == null ? '—' : L.formatTime(best));
    put(el.statTacks, String(sim.tacks));
    put(el.statGybes, String(sim.gybes));
  }

  if (ctx) {
    drawScene(ctx, view.size, view.dpr, {
      boat: b, windFrom: def.windFrom, marks: def.marks, nextMark: sim.nextMark,
      drill: state.mode !== 'free', wake: sim.wake, time: ts / 1000, calm: CALM,
      feedback: fb, overlay: overlayFor(stage, sim, def),
    });
  }
}

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  const cssSize = rect.width > 0 ? rect.width : 320;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const px = Math.max(240, Math.round(cssSize * dpr));
  if (canvas.width !== px || canvas.height !== px) {
    canvas.width = px;
    canvas.height = px;
  }
  view.size = cssSize;
  view.dpr = px / cssSize;
}

// ---------- 입력 ----------

const keys = new Set();
const held = { port: false, starboard: false, trimIn: false, trimOut: false };
const ACTION_INPUT = {
  port: { steer: -1, trim: 0 },
  starboard: { steer: 1, trim: 0 },
  trimIn: { steer: 0, trim: -1 },
  trimOut: { steer: 0, trim: 1 },
};
const KEY_ACTION = {
  ArrowLeft: 'port', KeyA: 'port', ArrowRight: 'starboard', KeyD: 'starboard',
  ArrowUp: 'trimIn', KeyW: 'trimIn', ArrowDown: 'trimOut', KeyS: 'trimOut',
};

function readInput() {
  const left = held.port || keys.has('ArrowLeft') || keys.has('KeyA');
  const right = held.starboard || keys.has('ArrowRight') || keys.has('KeyD');
  const trimIn = held.trimIn || keys.has('ArrowUp') || keys.has('KeyW');
  const trimOut = held.trimOut || keys.has('ArrowDown') || keys.has('KeyS');
  return { steer: (right ? 1 : 0) - (left ? 1 : 0), trim: (trimOut ? 1 : 0) - (trimIn ? 1 : 0) };
}

function promptStart() {
  if (state.mode === 'free') {
    setCue("일시정지 상태예요. '계속'을 누르면 조작할 수 있어요.", 'info');
    return;
  }
  const d = state.drills[state.mode];
  if (d.phase === 'ready') setCue("먼저 '출발'을 눌러 주세요. 출발하면 시간이 흐릅니다.", 'info');
  else if (d.phase === 'finished') setCue("완주했어요! '다시 도전'을 눌러 새 기록에 도전해 보세요.", 'good');
  else setCue("일시정지 상태예요. '계속'을 누르면 조작할 수 있어요.", 'info');
}

// 키보드/보조기기에서 버튼을 눌렀을 때(click detail 0) 짧게 한 번 조작한다
function nudge(action) {
  if (!isActive()) { promptStart(); return; }
  const input = ACTION_INPUT[action];
  if (!input) return;
  advance(0.1, input);
  advance(0.1, input);
}

function bindHold(btn, action) {
  let downAt = 0;
  const release = () => {
    if (!held[action]) return;
    held[action] = false;
    btn.classList.remove('is-held');
  };
  const down = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    downAt = window.performance.now();
    held[action] = true;
    btn.classList.add('is-held');
    try { btn.setPointerCapture(e.pointerId); } catch { /* 합성 이벤트 */ }
    if (!isActive()) promptStart();
  };
  // 짧게 톡 누른 경우에도 한 번에 알아볼 수 있게 조작 한 스텝을 적용한다
  const up = (e) => {
    if (!held[action]) return;
    release();
    if (e.type === 'pointerup' && window.performance.now() - downAt < 190) nudge(action);
  };
  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', release);
  btn.addEventListener('lostpointercapture', release);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  btn.addEventListener('click', (e) => {
    if (e.detail === 0) nudge(action);
  });
}

function releaseAll() {
  keys.clear();
  for (const key of Object.keys(held)) held[key] = false;
  for (const btn of el.padBtns) btn.classList.remove('is-held');
}

function onKeyDown(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  const tag = t && t.tagName ? t.tagName : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;

  const action = KEY_ACTION[e.code];
  if (action) {
    keys.add(e.code);
    e.preventDefault();
    if (!isActive() && !e.repeat) promptStart();
    return;
  }
  if (e.code === 'Space') {
    if (tag === 'BUTTON' && t.classList.contains('pad-btn')) return;
    e.preventDefault();
    if (!e.repeat) onPrimary();
    return;
  }
  if (e.code === 'KeyR') {
    e.preventDefault();
    if (!e.repeat) resetCurrent(false);
  }
}

function onActivate(btn, handler) {
  btn.addEventListener('click', (e) => {
    if (e.detail > 0 && typeof btn.blur === 'function') btn.blur();
    handler(e);
  });
}

// ---------- 동작 ----------

function setMode(mode) {
  if (mode !== 'free' && !L.getDrill(mode)) return;
  if (mode === state.mode) return;
  if (state.mode === 'free') {
    if (!state.free.paused) state.free.paused = true;
  } else {
    const prev = state.drills[state.mode];
    if (prev.phase === 'running' && !prev.paused) prev.paused = true;
  }
  disarmClear();
  state.mode = mode;
  state.lastStatus = null;
  for (const btn of el.modeBtns) btn.setAttribute('aria-pressed', String(btn.dataset.mode === mode));
  renderModeCard();
  if (mode === 'free') {
    const sim = state.free;
    setCue(sim.paused
      ? "일시정지 상태예요. '계속'을 누르면 이어서 항해해요."
      : '자유 연습 — 키로 방향을 돌리고 돛을 맞춰 속도를 올려 보세요.', 'info');
    return;
  }
  const def = L.getDrill(mode);
  const d = state.drills[mode];
  if (d.phase === 'ready') setCue(`${def.name} — '출발'을 누르면 시간이 시작돼요. ${def.tips[0]}`, 'info');
  else if (d.phase === 'finished') setCue(`완주 기록 ${L.formatTime(d.finishedAt * 1000)}. '다시 도전'을 눌러 더 빠르게 도전해 보세요.`, 'good');
  else if (d.paused) setCue("일시정지 상태예요. '계속'을 누르면 이어서 항해해요.", 'info');
  else setCue(`${def.name} 항해 중!`, 'info');
}

function resetCurrent(autostart) {
  disarmClear();
  state.lastStatus = null;
  if (state.mode === 'free') {
    state.free = makeFree();
    setCue('배를 출발 위치로 되돌렸어요. 첫 항해 안내 체크는 그대로예요.', 'info');
    return;
  }
  const def = L.getDrill(state.mode);
  const fresh = makeDrill(def);
  if (autostart) {
    fresh.phase = 'running';
    fresh.paused = false;
  }
  state.drills[state.mode] = fresh;
  setCue(autostart
    ? `다시 도전! ${def.tips[0]}`
    : `${def.name} 코스를 처음 상태로 되돌렸어요. '출발'을 누르면 시작해요.`, 'info');
}

function onPrimary() {
  disarmClear();
  if (state.mode === 'free') {
    state.free.paused = !state.free.paused;
    setCue(state.free.paused
      ? "일시정지했어요. '계속'을 누르면 이어서 항해해요."
      : '다시 출항! 키와 돛을 움직여 보세요.', 'info');
    return;
  }
  const def = L.getDrill(state.mode);
  const d = state.drills[state.mode];
  if (d.phase === 'ready') {
    d.phase = 'running';
    d.paused = false;
    state.lastStatus = null;
    setCue(`출발! ${def.tips[0]}`, 'good');
  } else if (d.phase === 'running' && d.paused) {
    d.paused = false;
    setCue('계속 항해! 남은 마크를 향해 가세요.', 'info');
  } else if (d.phase === 'running') {
    d.paused = true;
    setCue("일시정지했어요. '계속'을 누르면 이어서 항해해요.", 'info');
  } else if (d.phase === 'finished') {
    resetCurrent(true);
  }
}

function onTutorialReset() {
  disarmClear();
  state.progress = L.resetTutorial(state.progress);
  saveProgress();
  renderTutorial();
  if (state.mode === 'free') {
    state.free.turn = 0;
    state.free.goodTime = 0;
  }
  setCue(state.mode === 'free'
    ? '첫 항해 안내를 처음부터 다시 시작해요. 체크리스트를 하나씩 해내 보세요.'
    : "첫 항해 안내를 다시 시작해요. '자유 연습'에서 체크리스트를 해내 보세요.", 'info');
}

function disarmClear() {
  if (!state.clearArmed) return;
  state.clearArmed = false;
  window.clearTimeout(state.clearTimer);
  el.btnClearRecords.dataset.armed = 'false';
  el.btnClearRecords.textContent = '기록 지우기';
}

function onClearRecords() {
  if (!state.clearArmed) {
    if (Object.keys(state.progress.best).length === 0) {
      setCue('지울 베스트 기록이 아직 없어요. 드릴을 완주하면 기록이 쌓여요.', 'info');
      return;
    }
    state.clearArmed = true;
    el.btnClearRecords.dataset.armed = 'true';
    el.btnClearRecords.textContent = '한 번 더 누르면 지워져요';
    window.clearTimeout(state.clearTimer);
    state.clearTimer = window.setTimeout(disarmClear, 4000);
    setCue("베스트 기록을 지우려면 버튼을 한 번 더 눌러 주세요. 첫 항해 안내는 그대로 남아요.", 'warn');
    return;
  }
  disarmClear();
  state.progress = L.clearRecords(state.progress);
  saveProgress();
  renderRecords();
  setCue('베스트 기록을 모두 지웠어요. 첫 항해 안내는 그대로예요.', 'info');
}

// ---------- 시작 ----------

let lastTs = null;

function frame(ts) {
  if (lastTs == null) lastTs = ts;
  const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
  lastTs = ts;
  if (dt > 0) advance(dt, readInput());
  renderUI(ts);
  window.requestAnimationFrame(frame);
}

function init() {
  renderModeCard();
  renderTutorial();
  renderRecords();
  for (const btn of el.modeBtns) onActivate(btn, () => setMode(btn.dataset.mode));
  for (const btn of el.padBtns) bindHold(btn, btn.dataset.action);
  onActivate(el.btnPrimary, onPrimary);
  onActivate(el.btnReset, () => resetCurrent(false));
  onActivate(el.btnTutorialReset, onTutorialReset);
  onActivate(el.btnClearRecords, onClearRecords);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => {
    lastTs = null;
    releaseAll();
  });
  if ('ResizeObserver' in window) new ResizeObserver(resizeCanvas).observe(canvas);
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();
  setCue('자유 연습 — 키로 방향을 돌리고 돛을 맞춰 속도를 올려 보세요.', 'info');
  window.requestAnimationFrame(frame);
}

init();
