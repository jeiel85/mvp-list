import { RECIPES, CATEGORIES, EASINGS, getRecipe } from './recipes.js';
import {
  LIMITS, defaultSettings, normalizeSettings, isDefaultSettings, buildCss, buildJs,
  validateQuery, filterRecipes, parseBookmarks, serializeBookmarks, toggleBookmark,
  cloneDemoVars, copySucceededMessage,
} from './logic.js';

const STORAGE_KEY = 'motion-bench:bookmarks:v1';
const $ = (id) => document.getElementById(id);

const el = {
  search: $('search-input'), searchMsg: $('search-msg'), chips: $('category-chips'),
  bookmarkFilter: $('bookmark-filter'), bookmarkCount: $('bookmark-count'),
  resultCount: $('result-count'), gallery: $('gallery'), empty: $('empty-state'),
  emptyTitle: $('empty-title'), emptyDesc: $('empty-desc'), emptyReset: $('empty-reset'),
  tuner: $('tuner'), tunerCat: $('tuner-cat'), tunerTitle: $('tuner-title'), tunerDesc: $('tuner-desc'),
  tunerStage: $('tuner-stage'), tunerClose: $('tuner-close'), replayBtn: $('replay-btn'),
  tunerBookmark: $('tuner-bookmark'), durationRange: $('duration-range'), durationOut: $('duration-out'),
  delayRange: $('delay-range'), delayOut: $('delay-out'), springControl: $('spring-control'),
  springRange: $('spring-range'), springOut: $('spring-out'), easingControl: $('easing-control'),
  easingSelect: $('easing-select'), resetBtn: $('reset-btn'), tabCss: $('tab-css'), tabJs: $('tab-js'),
  codeLabel: $('code-label'), code: $('snippet-code'), copyBtn: $('copy-btn'),
  clearBookmarks: $('clear-bookmarks'), status: $('status'),
};

const state = {
  query: '',
  category: 'all',
  bookmarksOnly: false,
  bookmarks: [],
  activeId: null,
  settings: null,
  tab: 'css',
};

let statusTimer = null;
let replayTimer = null;
let copyTimer = null;

function categoryLabel(id) {
  const found = CATEGORIES.find((c) => c.id === id);
  return found ? found.label : id;
}

function loadBookmarks() {
  try {
    return parseBookmarks(window.localStorage.getItem(STORAGE_KEY), RECIPES.map((r) => r.id));
  } catch {
    return [];
  }
}

function saveBookmarks() {
  try {
    window.localStorage.setItem(STORAGE_KEY, serializeBookmarks(state.bookmarks));
    return true;
  } catch {
    return false;
  }
}

function showStatus(message) {
  el.status.textContent = message;
  el.status.classList.add('show');
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => el.status.classList.remove('show'), 2400);
}

function playStage(stage) {
  if (!stage) return;
  stage.classList.remove('is-playing');
  void stage.offsetWidth;
  stage.classList.add('is-playing');
}

function applyStageVars(stage, recipe, settings) {
  const vars = cloneDemoVars(recipe, settings);
  for (const [key, value] of Object.entries(vars)) stage.style.setProperty(key, value);
}

function activeRecipe() {
  return state.activeId ? getRecipe(state.activeId) : null;
}

/* ---------- 칩 / 개수 ---------- */
function buildChips() {
  const items = [{ id: 'all', label: '전체', count: RECIPES.length }].concat(
    CATEGORIES.map((c) => ({
      id: c.id,
      label: c.label,
      count: RECIPES.filter((r) => r.category === c.id).length,
    })),
  );
  el.chips.innerHTML = items
    .map(
      (c) =>
        `<button type="button" class="chip" data-cat="${c.id}" aria-pressed="${c.id === state.category}">${c.label} <span class="count">${c.count}</span></button>`,
    )
    .join('');
}

function syncChips() {
  for (const btn of el.chips.querySelectorAll('[data-cat]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.cat === state.category));
  }
  el.bookmarkFilter.setAttribute('aria-pressed', String(state.bookmarksOnly));
  el.bookmarkCount.textContent = String(state.bookmarks.length);
}

/* ---------- 갤러리 ---------- */
function cardHtml(recipe) {
  const marked = state.bookmarks.includes(recipe.id);
  return `
    <article class="card" data-card="${recipe.id}">
      <div class="stage mini" data-recipe="${recipe.id}" aria-hidden="true">${recipe.demo}</div>
      <div class="card-body">
        <div class="card-top">
          <span class="cat" data-cat="${recipe.category}">${categoryLabel(recipe.category)}</span>
          <button type="button" class="bookmark-btn" data-bookmark="${recipe.id}" aria-pressed="${marked}" aria-label="${recipe.name} 북마크 ${marked ? '해제' : '추가'}">${marked ? '★' : '☆'}</button>
        </div>
        <h3>${recipe.name}</h3>
        <p>${recipe.summary}</p>
        <div class="card-tags">${recipe.tags.map((t) => `<span class="tag">${t}</span>`).join('')}</div>
        <div class="card-actions">
          <button type="button" class="btn ghost" data-open="${recipe.id}">조절하기</button>
        </div>
      </div>
    </article>`;
}

function renderGallery() {
  const filtered = filterRecipes(RECIPES, state);
  el.gallery.innerHTML = filtered.map(cardHtml).join('');
  el.resultCount.textContent = `전체 ${RECIPES.length}개 · ${filtered.length}개 표시`;
  const isEmpty = filtered.length === 0;
  el.empty.hidden = !isEmpty;
  if (isEmpty) {
    if (state.query) {
      el.emptyTitle.textContent = `‘${state.query}’에 맞는 레시피가 없어요.`;
      el.emptyDesc.textContent = '다른 검색어를 입력하거나 필터를 초기화해 보세요.';
    } else if (state.bookmarksOnly) {
      el.emptyTitle.textContent = '아직 북마크한 레시피가 없어요.';
      el.emptyDesc.textContent = '카드의 별 아이콘을 눌러 마음에 드는 모션을 모아 보세요.';
    } else {
      el.emptyTitle.textContent = '조건에 맞는 레시피가 없어요.';
      el.emptyDesc.textContent = '검색어를 바꾸거나 필터를 초기화해 보세요.';
    }
  }
  syncChips();

  const cards = el.gallery.querySelectorAll('.card');
  cards.forEach((card, index) => {
    const stage = card.querySelector('.stage.mini');
    applyStageVars(stage, getRecipe(card.dataset.card), {});
    card.addEventListener('mouseenter', () => playStage(stage));
    card.addEventListener('focusin', () => playStage(stage));
    setTimeout(() => {
      if (stage.isConnected) playStage(stage);
    }, 50 * index);
  });
}

/* ---------- 조절대 ---------- */
function syncTunerControls(recipe, settings) {
  el.durationRange.min = String(LIMITS.duration.min);
  el.durationRange.max = String(LIMITS.duration.max);
  el.durationRange.value = String(settings.duration);
  el.durationOut.textContent = `${settings.duration}ms`;

  el.delayRange.min = String(LIMITS.delay.min);
  el.delayRange.max = String(LIMITS.delay.max);
  el.delayRange.value = String(settings.delay);
  el.delayOut.textContent = `${settings.delay}ms`;

  el.springRange.value = String(settings.spring);
  el.springOut.textContent = String(settings.spring);

  if (EASINGS.some((e) => e.id === settings.easing)) el.easingSelect.value = settings.easing;

  const isSpring = recipe.mode === 'spring';
  el.springControl.hidden = !isSpring;
  el.easingControl.hidden = isSpring;
}

function syncTunerBookmark(recipe) {
  const marked = state.bookmarks.includes(recipe.id);
  el.tunerBookmark.setAttribute('aria-pressed', String(marked));
  el.tunerBookmark.classList.toggle('bookmarked', marked);
  el.tunerBookmark.textContent = marked ? '★ 북마크됨' : '☆ 북마크';
}

function renderSnippet() {
  const recipe = activeRecipe();
  if (!recipe) return;
  const isCss = state.tab === 'css';
  el.code.textContent = isCss ? buildCss(recipe, state.settings) : buildJs(recipe, state.settings);
  el.codeLabel.textContent = isCss ? 'CSS 코드' : 'JavaScript 코드';
  el.tabCss.setAttribute('aria-pressed', String(isCss));
  el.tabJs.setAttribute('aria-pressed', String(!isCss));
}

function updateTunerLive(replay) {
  const recipe = activeRecipe();
  if (!recipe) return;
  syncTunerControls(recipe, state.settings);
  applyStageVars(el.tunerStage, recipe, state.settings);
  renderSnippet();
  if (replay) playStage(el.tunerStage);
}

function scheduleReplay() {
  clearTimeout(replayTimer);
  replayTimer = setTimeout(() => {
    if (state.activeId) playStage(el.tunerStage);
  }, 180);
}

function openTuner(id) {
  const recipe = getRecipe(id);
  if (!recipe) return;
  state.activeId = id;
  state.settings = defaultSettings(recipe);
  state.tab = 'css';
  el.tunerCat.textContent = categoryLabel(recipe.category);
  el.tunerCat.dataset.cat = recipe.category;
  el.tunerTitle.textContent = recipe.name;
  el.tunerDesc.textContent = recipe.summary;
  el.tunerStage.dataset.recipe = recipe.id;
  el.tunerStage.innerHTML = recipe.demo;
  syncTunerBookmark(recipe);
  updateTunerLive(false);
  el.tuner.hidden = false;
  el.tuner.focus({ preventScroll: true });
  el.tuner.scrollIntoView({ block: 'start', behavior: 'auto' });
  requestAnimationFrame(() => playStage(el.tunerStage));
}

function closeTuner() {
  if (el.tuner.hidden) return;
  const id = state.activeId;
  el.tuner.hidden = true;
  el.tunerStage.classList.remove('is-playing');
  state.activeId = null;
  state.settings = null;
  clearTimeout(replayTimer);
  const opener = id && el.gallery.querySelector(`[data-open="${id}"]`);
  if (opener) opener.focus();
}

/* ---------- 북마크 ---------- */
function changeBookmark(id) {
  const recipe = getRecipe(id);
  if (!recipe) return;
  const wasMarked = state.bookmarks.includes(id);
  state.bookmarks = toggleBookmark(state.bookmarks, id);
  const saved = saveBookmarks();
  renderGallery();
  if (state.activeId === id) syncTunerBookmark(recipe);
  if (wasMarked) {
    showStatus(`${recipe.name} 북마크를 해제했어요.`);
  } else if (saved) {
    showStatus(`${recipe.name} 북마크를 저장했어요.`);
  } else {
    showStatus('이 브라우저에서는 북마크를 저장할 수 없어요. 이번 화면에서만 유지돼요.');
  }
}

/* ---------- 복사 ---------- */
async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* 아래 대체 방법으로 시도 */
    }
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

async function handleCopy() {
  const recipe = activeRecipe();
  if (!recipe) return;
  const kind = state.tab;
  const text = kind === 'css' ? buildCss(recipe, state.settings) : buildJs(recipe, state.settings);
  const ok = await copyText(text);
  if (ok) {
    showStatus(copySucceededMessage(kind));
    el.copyBtn.textContent = '복사됨!';
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      el.copyBtn.textContent = '복사';
    }, 1500);
  } else {
    showStatus('복사에 실패했어요. 코드 영역을 직접 선택해 복사해 주세요.');
  }
}

function resetFilters() {
  state.query = '';
  state.category = 'all';
  state.bookmarksOnly = false;
  el.search.value = '';
  el.searchMsg.textContent = '';
  renderGallery();
}

/* ---------- 이벤트 연결 ---------- */
function bindEvents() {
  el.search.addEventListener('input', () => {
    const checked = validateQuery(el.search.value);
    el.searchMsg.textContent = checked.message;
    if (!checked.ok) {
      el.search.value = checked.value;
      el.search.setSelectionRange(checked.value.length, checked.value.length);
    }
    state.query = checked.value;
    renderGallery();
  });

  el.chips.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-cat]');
    if (!btn) return;
    state.category = btn.dataset.cat;
    renderGallery();
  });

  el.bookmarkFilter.addEventListener('click', () => {
    state.bookmarksOnly = !state.bookmarksOnly;
    renderGallery();
  });

  el.gallery.addEventListener('click', (event) => {
    const mark = event.target.closest('[data-bookmark]');
    if (mark) {
      changeBookmark(mark.dataset.bookmark);
      return;
    }
    const open = event.target.closest('[data-open]');
    if (open) {
      openTuner(open.dataset.open);
      return;
    }
    const stage = event.target.closest('.stage.mini');
    const card = event.target.closest('[data-card]');
    if (stage && card) openTuner(card.dataset.card);
  });

  el.emptyReset.addEventListener('click', resetFilters);

  el.tunerClose.addEventListener('click', closeTuner);
  el.replayBtn.addEventListener('click', () => playStage(el.tunerStage));

  el.tunerBookmark.addEventListener('click', () => {
    if (state.activeId) changeBookmark(state.activeId);
  });

  el.durationRange.addEventListener('input', () => {
    const recipe = activeRecipe();
    if (!recipe) return;
    state.settings = normalizeSettings(recipe, { ...state.settings, duration: el.durationRange.value });
    updateTunerLive(true);
  });

  el.delayRange.addEventListener('input', () => {
    const recipe = activeRecipe();
    if (!recipe) return;
    state.settings = normalizeSettings(recipe, { ...state.settings, delay: el.delayRange.value });
    updateTunerLive(true);
  });

  el.springRange.addEventListener('input', () => {
    const recipe = activeRecipe();
    if (!recipe) return;
    state.settings = normalizeSettings(recipe, { ...state.settings, spring: el.springRange.value });
    updateTunerLive(true);
  });

  el.easingSelect.addEventListener('change', () => {
    const recipe = activeRecipe();
    if (!recipe) return;
    state.settings = normalizeSettings(recipe, { ...state.settings, easing: el.easingSelect.value });
    updateTunerLive(true);
  });

  el.resetBtn.addEventListener('click', () => {
    const recipe = activeRecipe();
    if (!recipe) return;
    state.settings = defaultSettings(recipe);
    updateTunerLive(true);
    showStatus(isDefaultSettings(recipe, state.settings) ? '기본값으로 되돌렸어요.' : '값을 조정했어요.');
  });

  el.tabCss.addEventListener('click', () => {
    if (!activeRecipe()) return;
    state.tab = 'css';
    renderSnippet();
  });

  el.tabJs.addEventListener('click', () => {
    if (!activeRecipe()) return;
    state.tab = 'js';
    renderSnippet();
  });

  el.copyBtn.addEventListener('click', handleCopy);

  el.clearBookmarks.addEventListener('click', () => {
    if (state.bookmarks.length === 0) {
      showStatus('지울 북마크가 없어요.');
      return;
    }
    state.bookmarks = [];
    const saved = saveBookmarks();
    renderGallery();
    if (state.activeId) {
      const recipe = getRecipe(state.activeId);
      if (recipe) syncTunerBookmark(recipe);
    }
    showStatus(saved ? '북마크를 모두 지웠어요.' : '북마크를 지웠지만 저장소에 반영하지 못했어요.');
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !el.tuner.hidden) {
      event.preventDefault();
      closeTuner();
    }
  });
}

function init() {
  for (const easing of EASINGS) {
    const option = document.createElement('option');
    option.value = easing.id;
    option.textContent = easing.label;
    el.easingSelect.appendChild(option);
  }
  el.tuner.tabIndex = -1;
  state.bookmarks = loadBookmarks();
  buildChips();
  bindEvents();
  renderGallery();
}

init();
