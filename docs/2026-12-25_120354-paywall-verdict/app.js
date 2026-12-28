import {
  validateExperiment, evaluateExperiment, validatePlan, planSample, VERDICT_META, MODE_LABELS,
} from './logic.js';
import {
  formatKRW, formatSignedKRW, formatPct, formatPValue, formatDateTime, formatNumber,
  historyToCSV, historyToJSON,
} from './format.js';
import {
  loadState, saveState, addHistory, removeHistory, createEntry, normalizeEntry,
} from './store.js';

const $ = (id) => document.getElementById(id);
const EXP_FIELDS = ['aVisitors', 'aConversions', 'aPrice', 'bVisitors', 'bConversions', 'bPrice', 'dailyVisitors'];
const PLAN_ERR = {
  baselineRate: 'baselineRate-err', mde: 'mde-err', dailyTraffic: 'dailyTrafficP-err',
  confidence: 'confidence-err', power: 'power-err',
};
const SAMPLE = {
  mode: 'visitors', aVisitors: '1240', aConversions: '47', aPrice: '5900',
  bVisitors: '1215', bConversions: '66', bPrice: '6900', dailyVisitors: '300',
  note: '예시: 월 5,900원 vs 프리미엄 6,900원',
};

let state = loadState();

function persist() {
  return saveState({ history: state.history, last: state.last, planner: state.planner, view: 'verdict' });
}

function announce(msg) { $('sr-status').textContent = msg; }

/* ── Tabs ─────────────────────────────────────────────────── */
const tabs = [...document.querySelectorAll('[role="tab"]')];
function showView(name) {
  tabs.forEach((tab) => {
    const on = tab.dataset.view === name;
    tab.setAttribute('aria-selected', on ? 'true' : 'false');
    tab.tabIndex = on ? 0 : -1;
    $('view-' + tab.dataset.view).hidden = !on;
  });
  if (name === 'history') renderHistory();
}
tabs.forEach((tab, idx) => {
  tab.addEventListener('click', () => showView(tab.dataset.view));
  tab.addEventListener('keydown', (e) => {
    let next = null;
    if (e.key === 'ArrowRight') next = (idx + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    if (next === null) return;
    e.preventDefault();
    tabs[next].focus();
    showView(tabs[next].dataset.view);
  });
});

/* ── Experiment form ──────────────────────────────────────── */
function applyMode() {
  const mode = $('mode').value === 'trials' ? 'trials' : 'visitors';
  const L = MODE_LABELS[mode];
  document.querySelectorAll('[data-count]').forEach((el) => { el.textContent = L[el.dataset.count]; });
  $('aVisitors').placeholder = mode === 'trials' ? '예: 480' : '예: 1240';
  $('bVisitors').placeholder = mode === 'trials' ? '예: 460' : '예: 1215';
  $('aConversions').placeholder = mode === 'trials' ? '예: 38' : '예: 47';
  $('bConversions').placeholder = mode === 'trials' ? '예: 61' : '예: 66';
  $('mode-hint').textContent = mode === 'trials'
    ? '체험을 시작한 사람 중 몇 명이 유료로 전환됐는지 입력하는 모드예요.'
    : '방문자 중 몇 명이 결제했는지 입력하는 모드예요.';
}

function readExperimentForm() {
  const raw = { mode: $('mode').value, note: $('note').value.trim().slice(0, 120) };
  EXP_FIELDS.forEach((k) => { raw[k] = $(k).value; });
  return raw;
}

function fillExperimentForm(raw) {
  if (!raw || typeof raw !== 'object') return;
  $('mode').value = raw.mode === 'trials' ? 'trials' : 'visitors';
  EXP_FIELDS.forEach((k) => {
    $(k).value = raw[k] === undefined || raw[k] === null ? '' : String(raw[k]).slice(0, 40);
  });
  $('note').value = typeof raw.note === 'string' ? raw.note.slice(0, 120) : '';
  applyMode();
}

function setExperimentErrors(errors) {
  EXP_FIELDS.forEach((k) => {
    const msg = errors[k] || '';
    $(k + '-err').textContent = msg;
    $(k).setAttribute('aria-invalid', msg ? 'true' : 'false');
  });
  $('form-err').textContent = errors.form || '';
}

function signedPct(frac) {
  return `${frac > 0 ? '+' : ''}${(frac * 100).toFixed(1)}%`;
}

function showResultEmpty() {
  $('result-empty').hidden = false;
  $('result-body').hidden = true;
  $('result-card').classList.remove('tone-ship', 'tone-hold', 'tone-rollback');
  $('r-saved').textContent = '';
}

function renderResult(result, savedText) {
  const meta = VERDICT_META[result.verdict];
  const card = $('result-card');
  card.classList.remove('tone-ship', 'tone-hold', 'tone-rollback');
  card.classList.add('tone-' + meta.tone);
  $('result-empty').hidden = true;
  $('result-body').hidden = false;
  $('verdict-badge').textContent = meta.ko;
  $('verdict-en').textContent = meta.en;
  const L = MODE_LABELS[result.mode];
  $('verdict-summary').textContent = `전환율 ${formatPct(result.a.rate)} → ${formatPct(result.b.rate)} · 결제 금액 ${formatKRW(result.a.price)} → ${formatKRW(result.b.price)}`;

  const refNote = result.sufficient ? '' : ' · 표본 부족, 참고용';
  $('r-prob').textContent = formatPct(result.probB);
  $('r-prob-sub').textContent = result.sufficient ? '95% 이상이면 배포, 5% 이하면 되돌리기' : '표본 부족 · 참고용 수치예요';
  $('r-lift').textContent = formatSignedKRW(result.liftPer1000);
  $('r-lift-sub').textContent = `방문자당 ${formatSignedKRW(result.diff)} · ${result.relativeLift === null ? 'A 매출 0원' : `A 대비 ${signedPct(result.relativeLift)}`}`;
  $('r-p').textContent = formatPValue(result.pValue);
  $('r-p-sub').textContent = (result.pValue < 0.05 ? '0.05 미만 · 우연으로 보기 어려워요' : '0.05 이상 · 우연일 수 있어요') + refNote;
  $('r-reason').textContent = result.reason;
  $('r-guidance').textContent = result.guidance || '';

  $('t-a-rate').textContent = formatPct(result.a.rate);
  $('t-b-rate').textContent = formatPct(result.b.rate);
  $('t-a-rpv').textContent = formatKRW(result.a.revenuePerVisitor);
  $('t-b-rpv').textContent = formatKRW(result.b.revenuePerVisitor);
  $('t-a-rp1000').textContent = formatKRW(result.a.revenuePer1000);
  $('t-b-rp1000').textContent = formatKRW(result.b.revenuePer1000);
  $('t-diff').textContent = `${formatSignedKRW(result.liftPer1000)} (1,000명당)`;

  const w = result.waiting;
  const ref = result.sufficient ? '' : '표본이 적어 참고용 추정이에요. ';
  $('w-perday').textContent = formatKRW(w.upsidePerDay);
  $('w-perday-note').textContent = ref + (w.upsidePerDay > 0
    ? `B가 정말 이긴다면 하루에 ${formatKRW(w.upsidePerDay)}, 한 달에 ${formatKRW(w.upsidePerMonth)}을 놓쳐요.`
    : 'B의 방문자당 매출이 A보다 높지 않아 기다리면서 놓치는 매출은 없어요.');
  $('w-rollback').textContent = formatKRW(w.rollbackLossPerMonthMax);
  $('w-rollback-note').textContent = ref + (w.rollbackLossPerMonthMax > 0
    ? `B가 이길 확률 ${formatPct(result.probB)}를 반영한 기대 손실은 한 달 ${formatKRW(w.rollbackLossPerMonthExpected)}이에요. 승자를 잘못 되돌리면 이만큼을 잃어요.`
    : 'B가 A보다 나을 가능성이 낮아 되돌려도 놓칠 매출이 거의 없어요.');
  $('r-saved').textContent = savedText || '';
}

$('mode').addEventListener('change', () => {
  applyMode();
  setExperimentErrors({});
});

$('exp-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const raw = readExperimentForm();
  const { ok, errors, value } = validateExperiment(raw);
  setExperimentErrors(ok ? {} : { ...errors, form: '입력값을 확인해 주세요. 표시된 칸을 고치면 돼요.' });
  if (!ok) {
    const first = EXP_FIELDS.find((k) => errors[k]);
    if (first) $(first).focus();
    return;
  }
  const result = evaluateExperiment(value);
  const entry = createEntry(raw, value, result);
  state.history = addHistory(state.history, entry);
  state.last = { raw };
  const saved = persist();
  renderResult(result, saved
    ? '이 판정을 기록에 저장했어요.'
    : '브라우저 저장 공간이 막혀 있어 기록을 저장하지 못했어요. 이 화면에서는 결과를 계속 볼 수 있어요.');
  renderHistory();
  $('result-card').scrollIntoView({ block: 'start' });
  $('result-body').focus({ preventScroll: true });
  announce(`판정 결과: ${result.verdictLabel}. 기록에 저장했어요.`);
});

$('btn-sample').addEventListener('click', () => {
  fillExperimentForm(SAMPLE);
  setExperimentErrors({});
  $('aVisitors').focus();
  announce('예시 데이터를 채웠어요. 판정하기를 눌러 보세요.');
});

$('btn-reset').addEventListener('click', () => {
  const mode = $('mode').value;
  fillExperimentForm({ mode });
  EXP_FIELDS.forEach((k) => { $(k).value = ''; });
  setExperimentErrors({});
  showResultEmpty();
  state.last = null;
  persist();
  $('aVisitors').focus();
  announce('입력한 내용과 마지막 결과를 비웠어요.');
});

/* ── Planner ──────────────────────────────────────────────── */
function readPlanForm() {
  return {
    baselineRate: $('baselineRate').value, mde: $('mde').value,
    dailyTraffic: $('dailyTrafficP').value, confidence: $('confidence').value, power: $('power').value,
  };
}

function fillPlanForm(raw) {
  if (!raw || typeof raw !== 'object') return;
  const set = (id, v, allowed) => {
    if (v === undefined || v === null) return;
    if (!allowed || allowed.includes(String(v))) $(id).value = String(v);
  };
  set('baselineRate', raw.baselineRate);
  set('mde', raw.mde);
  set('dailyTrafficP', raw.dailyTraffic);
  set('confidence', raw.confidence, ['0.9', '0.95', '0.99']);
  set('power', raw.power, ['0.8', '0.9']);
}

function setPlanErrors(errors) {
  Object.entries(PLAN_ERR).forEach(([key, id]) => {
    const msg = errors[key] || '';
    $(id).textContent = msg;
    const input = $(key === 'dailyTraffic' ? 'dailyTrafficP' : key);
    input.setAttribute('aria-invalid', msg ? 'true' : 'false');
  });
  $('plan-form-err').textContent = errors.form || '';
}

function renderPlan(plan, scroll = true) {
  $('planner-empty').hidden = true;
  $('planner-body').hidden = false;
  const confPct = Math.round(plan.confidence * 100);
  const powerPct = Math.round(plan.power * 100);
  $('plan-summary').textContent = `하루 ${formatNumber(plan.dailyTraffic)}명이면 약 ${formatNumber(plan.days)}일(약 ${plan.weeks.toFixed(1)}주)을 모아야 해요.`;
  $('plan-n').textContent = `${formatNumber(plan.nPerVariant)}명`;
  $('plan-n-sub').textContent = `전환 약 ${formatNumber(plan.expectedConversionsBaseline)}건(기준 전환율 기준)`;
  $('plan-total').textContent = `${formatNumber(plan.total)}명`;
  $('plan-days').textContent = `${formatNumber(plan.days)}일`;
  $('plan-weeks').textContent = `약 ${formatNumber(plan.weeks, 1)}주`;
  $('plan-explain').textContent = `기준 전환율 ${plan.baselineRate}%가 ${(plan.p2 * 100).toFixed(1)}%까지 오르는 차이(상대 +${plan.mde}%)를 신뢰수준 ${confPct}%·검정력 ${powerPct}%로 잡아내려면 요금제당 ${formatNumber(plan.nPerVariant)}명, 모두 ${formatNumber(plan.total)}명이 필요해요. 이때 B 쪽 기대 전환은 약 ${formatNumber(plan.expectedConversionsUplifted)}건이에요.`;
  $('plan-note').textContent = plan.days > 180
    ? '예상 기간이 6개월을 넘어요. 하루 방문자를 늘리거나, 더 큰 상승폭(예: +50%)을 노리거나, 금액이 큰 연간 결제처럼 방문자당 매출 변동이 큰 지표로 실험해 보세요.'
    : plan.days > 60
      ? '두 달 이상 걸리는 계획이에요. 실험 기간 동안 다른 가격·페이월 변경은 섞지 말고 같은 조건을 유지하세요.'
      : '두 달 안에 판정할 수 있는 규모예요. 실험을 시작하기 전에 오늘 날짜와 목표 표본을 기록해 두세요.';
  if (scroll) {
    $('planner-card').scrollIntoView({ block: 'start' });
    $('planner-body').focus({ preventScroll: true });
  }
}

$('plan-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const raw = readPlanForm();
  const { ok, errors, value } = validatePlan(raw);
  setPlanErrors(ok ? {} : { ...errors, form: '입력값을 확인해 주세요. 표시된 칸을 고치면 돼요.' });
  if (!ok) {
    const firstKey = Object.keys(PLAN_ERR).find((k) => errors[k]);
    if (firstKey) $(firstKey === 'dailyTraffic' ? 'dailyTrafficP' : firstKey).focus();
    return;
  }
  const plan = planSample(value);
  state.planner = raw;
  persist();
  renderPlan(plan);
  announce(`계획 계산 완료: 요금제당 ${formatNumber(plan.nPerVariant)}명, 약 ${formatNumber(plan.days)}일.`);
});

$('btn-plan-pull').addEventListener('click', () => {
  const { ok, value } = validateExperiment(readExperimentForm());
  if (!ok) {
    setPlanErrors({ baselineRate: '판정 화면의 실험 숫자를 먼저 올바르게 입력해 주세요.' });
    $('baselineRate').focus();
    return;
  }
  if (value.aConversions === 0) {
    setPlanErrors({ baselineRate: 'A의 결제가 0건이라 기준 전환율을 계산할 수 없어요. 기준 전환율을 직접 입력해 주세요.' });
    $('baselineRate').focus();
    return;
  }
  const rate = (value.aConversions / value.aVisitors) * 100;
  fillPlanForm({
    baselineRate: rate.toFixed(2).replace(/\.?0+$/, ''), mde: $('mde').value || '20',
    dailyTraffic: value.dailyVisitors, confidence: '0.95', power: '0.8',
  });
  setPlanErrors({});
  $('baselineRate').focus();
  announce('현재 실험의 A 전환율과 하루 방문자 수를 불러왔어요.');
});

/* ── History ──────────────────────────────────────────────── */
function renderEntry(entry, index) {
  const e = normalizeEntry(entry);
  const meta = VERDICT_META[e.verdict] || { ko: String(e.verdict || '기록'), tone: 'hold' };
  const art = document.createElement('article');
  art.className = `entry tone-${meta.tone}`;
  art.dataset.id = e.id;

  const head = document.createElement('div');
  head.className = 'entry-head';
  const badge = document.createElement('span');
  badge.className = 'badge';
  badge.textContent = meta.ko;
  const time = document.createElement('time');
  time.className = 'entry-time';
  time.dateTime = e.savedAt;
  time.textContent = formatDateTime(e.savedAt);
  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'entry-delete';
  del.textContent = '삭제';
  del.setAttribute('aria-label', `${formatDateTime(e.savedAt)} 기록 삭제`);
  del.addEventListener('click', () => {
    state.history = removeHistory(state.history, e.id);
    persist();
    renderHistory();
    $('history-status').textContent = '기록을 삭제했어요.';
    announce('기록을 삭제했어요.');
  });
  head.append(badge, time, del);

  const L = MODE_LABELS[e.mode];
  const i = e.input;
  const metrics = document.createElement('p');
  metrics.className = 'entry-metrics';
  metrics.append(
    Object.assign(document.createElement('strong'), {
      textContent: `전환율 A ${formatPct(i.aConversions / i.aVisitors)} · B ${formatPct(i.bConversions / i.bVisitors)}`,
    }),
    document.createElement('br'),
    document.createTextNode(`A ${formatNumber(i.aVisitors)}명 / ${formatNumber(i.aConversions)}${L.conversionShort} / ${formatKRW(i.aPrice)} · B ${formatNumber(i.bVisitors)}명 / ${formatNumber(i.bConversions)}${L.conversionShort} / ${formatKRW(i.bPrice)}`),
    document.createElement('br'),
    document.createTextNode(`B 승리 확률 ${formatPct(e.probB)} · 1,000명당 ${formatSignedKRW(e.liftPer1000)} · p-value ${formatPValue(e.pValue)}`),
  );

  const noteRow = document.createElement('div');
  noteRow.className = 'entry-note-row';
  const label = document.createElement('label');
  label.htmlFor = `entry-note-${index}`;
  label.textContent = '메모';
  const input = document.createElement('input');
  input.type = 'text';
  input.id = `entry-note-${index}`;
  input.maxLength = 120;
  input.placeholder = '이 실험에 대한 메모 (예: 가격만 바꿈)';
  input.value = e.note;
  input.addEventListener('change', () => {
    const next = input.value.trim().slice(0, 120);
    input.value = next;
    state.history = state.history.map((h) => (h.id === e.id ? { ...h, note: next } : h));
    persist();
    $('history-status').textContent = next ? '메모를 저장했어요.' : '메모를 지웠어요.';
  });
  noteRow.append(label, input);

  art.append(head, metrics, noteRow);
  return art;
}

function renderHistory() {
  const entries = state.history;
  const list = $('history-list');
  $('history-empty').hidden = entries.length > 0;
  $('history-tools').hidden = entries.length === 0;
  $('history-count').textContent = entries.length ? `${entries.length}개` : '';
  const tabCount = $('tab-history-count');
  tabCount.hidden = entries.length === 0;
  tabCount.textContent = String(entries.length);
  if (entries.length === 0) $('clear-confirm').hidden = true;
  list.textContent = '';
  entries.forEach((entry, index) => list.appendChild(renderEntry(entry, index)));
}

function download(filename, text, mime) {
  try {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

function todayStamp() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

$('btn-json').addEventListener('click', () => {
  if (!state.history.length) return;
  const ok = download(`paywall-verdict-${todayStamp()}.json`, historyToJSON(state.history), 'application/json');
  $('history-status').textContent = ok
    ? `JSON 파일로 내보냈어요 (${state.history.length}개).`
    : '내보내기에 실패했어요. 브라우저의 다운로드 설정을 확인해 주세요.';
});

$('btn-csv').addEventListener('click', () => {
  if (!state.history.length) return;
  const ok = download(`paywall-verdict-${todayStamp()}.csv`, historyToCSV(state.history), 'text/csv;charset=utf-8');
  $('history-status').textContent = ok
    ? `CSV 파일로 내보냈어요 (${state.history.length}개). 엑셀에서 바로 열 수 있어요.`
    : '내보내기에 실패했어요. 브라우저의 다운로드 설정을 확인해 주세요.';
});

$('btn-clear').addEventListener('click', () => {
  $('clear-confirm').hidden = false;
  $('btn-clear-yes').focus();
});

$('btn-clear-no').addEventListener('click', () => {
  $('clear-confirm').hidden = true;
  $('btn-clear').focus();
});

$('btn-clear-yes').addEventListener('click', () => {
  state.history = [];
  state.last = null;
  persist();
  renderHistory();
  $('history-status').textContent = '기록을 모두 삭제했어요.';
  announce('기록을 모두 삭제했어요.');
  $('tab-history').focus();
});

/* ── Restore & boot ───────────────────────────────────────── */
function restore() {
  applyMode();
  if (state.last && state.last.raw) {
    fillExperimentForm(state.last.raw);
    const { ok, value } = validateExperiment(state.last.raw);
    if (ok) renderResult(evaluateExperiment(value), '마지막으로 판정한 실험을 불러왔어요.');
  }
  if (state.planner) {
    fillPlanForm(state.planner);
    const { ok, errors, value } = validatePlan(state.planner);
    if (ok) renderPlan(planSample(value), false);
    else setPlanErrors(errors);
  }
  renderHistory();
  showView('verdict');
}

restore();
