import { nightInfo, outlook, tzOffsetFor } from './astro.js';
import {
  QUICK_LOCATIONS, STORAGE_KEY, validateLocation, makeLocation, safeParseLocations,
  upsertLocation, removeLocation, parseIsoDate, toIsoDate, addDays, formatDateKo,
  scoreGrade, buildPlan, bestWindowLabel, moonSummary,
} from './logic.js';
import {
  quickMarkup, savedMarkup, timelineMarkup, statMarkup, planSubtitle, outlookMarkup,
} from './ui.js';

const $ = (id) => document.getElementById(id);
const els = {
  quick: $('quick-locations'), form: $('location-form'), name: $('loc-name'),
  lat: $('loc-lat'), lon: $('loc-lon'), formStatus: $('form-status'),
  nameError: $('name-error'), latError: $('lat-error'), lonError: $('lon-error'),
  current: $('current-loc'), saved: $('saved-list'), geo: $('geo-btn'),
  date: $('date-input'), dateStatus: $('date-status'), prev: $('prev-day'),
  next: $('next-day'), today: $('today-btn'), resultDate: $('result-date'),
  resultPlace: $('result-place'), scoreNum: $('score-num'), scoreGrade: $('score-grade'),
  scoreHint: $('score-hint'), scoreWrap: document.querySelector('.score-wrap'),
  ring: $('ring-value'), timeline: $('timeline'), statGrid: $('stat-grid'),
  best: $('best-window'), bestSub: $('best-sub'), moonLine: $('moon-line'),
  warn: $('warn-line'), outlook: $('outlook-list'), plan: $('plan-text'),
  copy: $('copy-btn'), copyStatus: $('copy-status'),
};

const state = { locations: [], current: null, date: null, tz: 0, info: null, nights: [], plan: '' };
const RING = 2 * Math.PI * 50;

function todayParts() {
  const now = new Date();
  return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
}

function loadLocations() {
  try {
    return safeParseLocations(localStorage.getItem(STORAGE_KEY));
  } catch {
    return [];
  }
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.locations));
  } catch {
    setStatus('저장 공간을 쓸 수 없어 이번 세션에만 유지됩니다.', true);
  }
}

function setStatus(message, isError = false) {
  els.formStatus.textContent = message;
  els.formStatus.classList.toggle('is-error', isError);
}

function setFieldErrors(errors = {}) {
  const map = [
    ['name', els.nameError, els.name],
    ['lat', els.latError, els.lat],
    ['lon', els.lonError, els.lon],
  ];
  for (const [key, errorEl, input] of map) {
    const message = errors[key] || '';
    errorEl.textContent = message;
    input.setAttribute('aria-invalid', message ? 'true' : 'false');
  }
}

function sameCoords(a, b) {
  return a && b && Math.abs(a.lat - b.lat) < 1e-6 && Math.abs(a.lon - b.lon) < 1e-6;
}

function syncForm(loc) {
  if (!loc) return;
  els.name.value = loc.name;
  els.lat.value = String(loc.lat);
  els.lon.value = String(loc.lon);
}

function renderAll() {
  if (!state.date) return;
  const loc = state.current;
  els.current.textContent = `${loc.name} · 위도 ${loc.lat}, 경도 ${loc.lon}`;
  els.quick.innerHTML = quickMarkup(QUICK_LOCATIONS, loc);
  els.saved.innerHTML = savedMarkup(state.locations, loc);
  els.date.value = toIsoDate(state.date.y, state.date.m, state.date.d);

  state.tz = tzOffsetFor(state.date.y, state.date.m, state.date.d);
  const calcTz = Math.round((loc.lon / 15) * 60);
  state.info = nightInfo(state.date.y, state.date.m, state.date.d, loc.lat, loc.lon, state.tz, calcTz);
  state.nights = outlook(state.date.y, state.date.m, state.date.d, loc.lat, loc.lon, state.tz, 7, calcTz);
  state.plan = buildPlan(state.info, loc, state.tz);
  renderResult();
  renderOutlook();
  renderPlan();
}

function renderResult() {
  const info = state.info;
  const grade = scoreGrade(info.score);
  els.resultDate.textContent = `${info.date.y}년 ${formatDateKo(info.date.y, info.date.m, info.date.d)} 밤`;
  els.resultPlace.textContent = `${state.current.name} · 위도 ${state.current.lat}, 경도 ${state.current.lon} · 기기 시간대`;
  els.scoreNum.textContent = String(info.score);
  els.scoreGrade.textContent = `100점 만점 · ${grade.label}`;
  els.scoreHint.textContent = grade.hint;
  els.scoreWrap.dataset.tone = grade.tone;
  els.ring.style.strokeDashoffset = String(RING * (1 - info.score / 100));
  els.ring.setAttribute('aria-label', `밤하늘 품질 점수 ${info.score}점, ${grade.label}`);
  els.timeline.innerHTML = timelineMarkup(info);
  els.statGrid.innerHTML = statMarkup(info);
  els.best.textContent = bestWindowLabel(info);
  els.bestSub.textContent = planSubtitle(info);
  els.moonLine.textContent = `${info.moonPhase} · 조명 ${Math.round(info.moonIllum * 100)}%. ${moonSummary(info)}`;

  let warning = '';
  if (!info.hasDark) {
    warning = '이 위도와 날짜에는 태양이 −18° 아래로 내려가지 않아 완전한 천문 어둠이 없습니다. 더 어두운 계절이나 낮은 위도를 골라 보세요.';
  } else if (!info.bestMoonFree) {
    warning = '어두운 시간에 달이 떠 있습니다. 달이 지는 시각 이후나 달이 뜨기 전을 노리세요.';
  } else if (info.darkHours < 2) {
    warning = '완전한 어둠이 2시간 미만으로 짧습니다. 관측 계획을 짧게 잡으세요.';
  }
  els.warn.hidden = !warning;
  els.warn.textContent = warning;
}

function renderOutlook() {
  els.outlook.innerHTML = outlookMarkup(state.nights, state.date);
}

function renderPlan() {
  els.plan.textContent = state.plan;
}

function applyLocation(loc, message = '') {
  state.current = loc;
  syncForm(loc);
  setFieldErrors({});
  renderAll();
  setStatus(message);
}

function saveLocation(event) {
  event.preventDefault();
  const result = validateLocation({ name: els.name.value, lat: els.lat.value, lon: els.lon.value });
  setFieldErrors(result.errors);
  if (!result.ok) {
    setStatus('입력한 값을 다시 확인해 주세요.', true);
    const first = result.errors.name ? els.name : result.errors.lat ? els.lat : els.lon;
    first.focus();
    return;
  }
  const existing = state.locations.find((item) => sameCoords(item, result.value));
  const loc = makeLocation(result.value.name, result.value.lat, result.value.lon, existing?.id);
  state.locations = upsertLocation(state.locations, loc);
  persist();
  const saved = state.locations.find((item) => sameCoords(item, loc)) || loc;
  state.current = saved;
  syncForm(saved);
  renderAll();
  setStatus(`“${saved.name}”을 저장했습니다. 다음에 이 브라우저에서 다시 고를 수 있습니다.`);
}

function useGeolocation() {
  if (!navigator.geolocation) {
    setStatus('이 브라우저에서는 위치 기능을 쓸 수 없습니다. 위도와 경도를 직접 입력해 주세요.', true);
    return;
  }
  els.geo.disabled = true;
  setStatus('현재 위치를 확인하는 중…');
  const fail = () => {
    els.geo.disabled = false;
    setStatus('위치를 가져오지 못했습니다. 브라우저 권한을 확인하거나 좌표를 직접 입력해 주세요.', true);
  };
  try {
    navigator.geolocation.getCurrentPosition((pos) => {
      els.geo.disabled = false;
      const loc = makeLocation('내 위치', pos.coords.latitude, pos.coords.longitude);
      applyLocation(loc, '현재 위치를 불러왔습니다. 저장하려면 “관측지 저장”을 누르세요.');
    }, fail, { timeout: 8000, maximumAge: 60000, enableHighAccuracy: false });
  } catch {
    fail();
  }
}

function goToDate(parts, message = '') {
  state.date = parts;
  els.date.setAttribute('aria-invalid', 'false');
  els.dateStatus.textContent = message;
  els.dateStatus.classList.remove('is-error');
  renderAll();
}

function onDateChange() {
  const parts = parseIsoDate(els.date.value);
  if (!parts) {
    els.date.setAttribute('aria-invalid', 'true');
    els.dateStatus.textContent = '날짜를 다시 선택해 주세요.';
    els.dateStatus.classList.add('is-error');
    return;
  }
  goToDate(parts);
}

function fallbackCopy(text) {
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

function selectPlanText() {
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  range.selectNodeContents(els.plan);
  selection.removeAllRanges();
  selection.addRange(range);
  els.plan.focus();
}

async function copyPlan() {
  try {
    if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
    await navigator.clipboard.writeText(state.plan);
    els.copyStatus.textContent = '관측 계획을 클립보드에 복사했습니다.';
    els.copyStatus.classList.remove('is-error');
  } catch {
    if (fallbackCopy(state.plan)) {
      els.copyStatus.textContent = '관측 계획을 클립보드에 복사했습니다.';
      els.copyStatus.classList.remove('is-error');
    } else {
      selectPlanText();
      els.copyStatus.textContent = '자동 복사가 막혀 계획을 선택했습니다. Ctrl/Cmd+C로 복사해 주세요.';
      els.copyStatus.classList.add('is-error');
    }
  }
}

els.form.addEventListener('submit', saveLocation);
els.geo.addEventListener('click', useGeolocation);
els.date.addEventListener('change', onDateChange);
els.prev.addEventListener('click', () => goToDate(addDays(state.date.y, state.date.m, state.date.d, -1)));
els.next.addEventListener('click', () => goToDate(addDays(state.date.y, state.date.m, state.date.d, 1)));
els.today.addEventListener('click', () => goToDate(todayParts(), '오늘 밤으로 이동했습니다.'));
els.copy.addEventListener('click', copyPlan);

els.quick.addEventListener('click', (event) => {
  const button = event.target.closest('[data-quick]');
  if (!button) return;
  const loc = QUICK_LOCATIONS.find((item) => item.name === button.dataset.quick);
  if (loc) applyLocation(loc, `“${loc.name}”을 현재 관측지로 선택했습니다.`);
});

els.saved.addEventListener('click', (event) => {
  const del = event.target.closest('[data-del]');
  if (del) {
    const loc = state.locations.find((item) => item.id === del.dataset.del);
    state.locations = removeLocation(state.locations, del.dataset.del);
    persist();
    if (loc && sameCoords(loc, state.current)) {
      state.current = state.locations[0] || QUICK_LOCATIONS[0];
      syncForm(state.current);
    }
    renderAll();
    setStatus('관측지를 삭제했습니다.');
    return;
  }
  const pick = event.target.closest('[data-id]');
  if (!pick) return;
  const loc = state.locations.find((item) => item.id === pick.dataset.id);
  if (loc) applyLocation(loc, `“${loc.name}”을 현재 관측지로 선택했습니다.`);
});

els.outlook.addEventListener('click', (event) => {
  const button = event.target.closest('[data-date]');
  if (!button) return;
  const parts = parseIsoDate(button.dataset.date);
  if (parts) goToDate(parts, `${formatDateKo(parts.y, parts.m, parts.d)} 계획으로 이동했습니다.`);
});

state.locations = loadLocations();
state.current = state.locations[0] || QUICK_LOCATIONS[0];
state.date = todayParts();
syncForm(state.current);
renderAll();
