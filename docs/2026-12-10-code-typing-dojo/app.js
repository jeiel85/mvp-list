import { SNIPPETS, LANGUAGE_LABELS } from "./snippets.mjs";
import {
  applyKey,
  applySession,
  charStatuses,
  computeStats,
  countSymbols,
  createTypingState,
  emptyRecords,
  filterSnippets,
  formatDuration,
  localDateString,
  sanitizeRecords,
  symbolGlyph,
  symbolLabel,
  topMisses,
  validateCustomSnippet,
} from "./logic.mjs";

const STORAGE_KEY = "code-typing-dojo.records.v1";
const VIEWS = ["home", "practice", "result"];

const els = {
  viewHome: document.getElementById("view-home"),
  viewPractice: document.getElementById("view-practice"),
  viewResult: document.getElementById("view-result"),
  headerStreak: document.getElementById("header-streak"),
  statBestWpm: document.getElementById("stat-best-wpm"),
  statStreak: document.getElementById("stat-streak"),
  statSessions: document.getElementById("stat-sessions"),
  tabLibrary: document.getElementById("tab-library"),
  tabCustom: document.getElementById("tab-custom"),
  panelLibrary: document.getElementById("panel-library"),
  panelCustom: document.getElementById("panel-custom"),
  snippetGrid: document.getElementById("snippet-grid"),
  libraryEmpty: document.getElementById("library-empty"),
  customTitle: document.getElementById("custom-title"),
  customCode: document.getElementById("custom-code"),
  titleError: document.getElementById("title-error"),
  codeError: document.getElementById("code-error"),
  customCount: document.getElementById("custom-count"),
  missList: document.getElementById("miss-list"),
  missEmpty: document.getElementById("miss-empty"),
  recentWrap: document.getElementById("recent-wrap"),
  recentList: document.getElementById("recent-list"),
  practiceTitle: document.getElementById("practice-title"),
  practiceMeta: document.getElementById("practice-meta"),
  liveWpm: document.getElementById("live-wpm"),
  liveAccuracy: document.getElementById("live-accuracy"),
  liveErrors: document.getElementById("live-errors"),
  liveProgress: document.getElementById("live-progress"),
  progressFill: document.getElementById("progress-fill"),
  codeWrap: document.getElementById("code-wrap"),
  codeDisplay: document.getElementById("code-display"),
  typingInput: document.getElementById("typing-input"),
  practiceHint: document.getElementById("practice-hint"),
  resultSnippet: document.getElementById("result-snippet"),
  resultWpm: document.getElementById("result-wpm"),
  resultAccuracy: document.getElementById("result-accuracy"),
  resultErrors: document.getElementById("result-errors"),
  resultTime: document.getElementById("result-time"),
  resultMisses: document.getElementById("result-misses"),
  resultMissEmpty: document.getElementById("result-miss-empty"),
  nextSnippetButton: document.getElementById("next-snippet-button"),
  toast: document.getElementById("toast"),
};

const state = {
  view: "home",
  mode: "library",
  lang: "all",
  snippet: null,
  source: "library",
  typing: null,
  codeSpans: [],
  records: loadRecords(),
  timer: null,
  resultTimer: null,
  toastTimer: null,
  lastResult: null,
};

function loadRecords() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? sanitizeRecords(JSON.parse(raw)) : emptyRecords();
  } catch {
    return emptyRecords();
  }
}

function saveRecords() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.records));
  } catch {
    showToast("저장 공간을 쓸 수 없어 이번 기록은 임시로만 남아요.");
  }
}

function showToast(message) {
  if (state.toastTimer) clearTimeout(state.toastTimer);
  els.toast.textContent = message;
  els.toast.hidden = false;
  state.toastTimer = setTimeout(() => {
    els.toast.hidden = true;
    state.toastTimer = null;
  }, 2600);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function setView(name) {
  for (const view of VIEWS) {
    els[`view${view[0].toUpperCase()}${view.slice(1)}`].hidden = view !== name;
  }
  state.view = name;
  window.scrollTo({ top: 0, left: 0, behavior: "auto" });
}

function clearTimers() {
  if (state.timer) clearInterval(state.timer);
  if (state.resultTimer) clearTimeout(state.resultTimer);
  state.timer = null;
  state.resultTimer = null;
}

function syncTabs() {
  const custom = state.mode === "custom";
  els.tabLibrary.classList.toggle("is-active", !custom);
  els.tabCustom.classList.toggle("is-active", custom);
  els.tabLibrary.setAttribute("aria-pressed", String(!custom));
  els.tabCustom.setAttribute("aria-pressed", String(custom));
  els.panelLibrary.hidden = custom;
  els.panelCustom.hidden = !custom;
}

function syncFilters() {
  for (const button of document.querySelectorAll("[data-action='filter']")) {
    const active = button.dataset.lang === state.lang;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  }
}

function renderHeader() {
  const records = state.records;
  els.headerStreak.textContent = `${records.streak}일 연속`;
  els.statBestWpm.textContent = String(records.bestWpm);
  els.statStreak.textContent = `${records.streak}일`;
  els.statSessions.textContent = String(records.totalSessions);
}

function renderSnippetGrid() {
  const list = filterSnippets(SNIPPETS, state.lang);
  els.snippetGrid.replaceChildren();
  for (const snippet of list) {
    const card = el("article", "snippet-card");
    const top = el("div", "snippet-card-top");
    top.append(
      el("span", "pill pill-lang", LANGUAGE_LABELS[snippet.lang] || snippet.lang),
      el("span", "pill pill-level", snippet.level),
    );
    const title = el("h3", null, snippet.title);
    const lineCount = snippet.code.split("\n").length;
    const meta = el("p", "card-meta", `${lineCount}줄 · 기호 ${countSymbols(snippet.code)}개`);
    const start = el("button", "primary-button", "연습 시작");
    start.type = "button";
    start.dataset.action = "start-snippet";
    start.dataset.id = snippet.id;
    start.setAttribute("aria-label", `${snippet.title} 연습 시작`);
    card.append(top, title, meta, start);
    els.snippetGrid.append(card);
  }
  els.libraryEmpty.hidden = list.length > 0;
}

function fillMissList(listEl, items) {
  listEl.replaceChildren();
  for (const item of items) {
    const label = symbolLabel(item.char);
    const li = el("li", "miss-chip");
    li.append(
      el("span", "miss-glyph", symbolGlyph(item.char)),
      el("span", "miss-name", label === item.char ? "글자" : label),
      el("span", "miss-count", `${item.count}회`),
    );
    listEl.append(li);
  }
}

function renderRecords() {
  const missed = topMisses(state.records.misses, 8);
  fillMissList(els.missList, missed);
  els.missEmpty.hidden = missed.length > 0;

  const recent = state.records.recent;
  els.recentList.replaceChildren();
  els.recentWrap.hidden = recent.length === 0;
  for (const entry of recent) {
    const li = el("li", "recent-item");
    li.append(
      el("span", null, `${entry.title} · 정확도 ${entry.accuracy}%`),
      el("span", null, `${entry.wpm} WPM`),
    );
    els.recentList.append(li);
  }
}

function renderAll() {
  syncTabs();
  syncFilters();
  renderHeader();
  renderSnippetGrid();
  renderRecords();
}

function setMode(mode) {
  state.mode = mode === "custom" ? "custom" : "library";
  syncTabs();
}

function setFilter(lang) {
  state.lang = ["all", "javascript", "python"].includes(lang) ? lang : "all";
  syncFilters();
  renderSnippetGrid();
}

function findSnippet(id) {
  return SNIPPETS.find((snippet) => snippet.id === id) || null;
}

function focusTyping() {
  if (state.view !== "practice") return;
  try {
    els.typingInput.focus({ preventScroll: true });
  } catch {
    els.typingInput.focus();
  }
}

function startSnippetById(id) {
  const snippet = findSnippet(id);
  if (!snippet) {
    showToast("스니펫을 찾지 못했어요. 목록에서 다시 골라 주세요.");
    return;
  }
  startPractice(snippet, "library");
}

function startCustom() {
  const result = validateCustomSnippet(els.customTitle.value, els.customCode.value);
  els.titleError.textContent = result.errors.title || "";
  els.codeError.textContent = result.errors.code || "";
  if (!result.ok) {
    if (result.errors.title) els.customTitle.focus();
    else els.customCode.focus();
    return;
  }
  const snippet = {
    id: "custom",
    title: result.title,
    lang: "custom",
    level: "내 코드",
    code: result.code,
  };
  startPractice(snippet, "custom");
}

function buildCodeDisplay(target) {
  els.codeDisplay.replaceChildren();
  const fragment = document.createDocumentFragment();
  state.codeSpans = [];
  for (let i = 0; i < target.length; i += 1) {
    const span = document.createElement("span");
    span.className = "ch pending";
    span.textContent = target[i];
    fragment.append(span);
    state.codeSpans.push(span);
  }
  els.codeDisplay.append(fragment);
}

function scrollCurrentIntoView() {
  const index = Math.min(state.typing.typed.length, state.codeSpans.length - 1);
  const span = state.codeSpans[index];
  if (!span) return;
  if (els.codeDisplay.scrollHeight <= els.codeDisplay.clientHeight + 4) return;
  if (typeof span.scrollIntoView === "function") {
    span.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}

function paintCode() {
  if (!state.typing || !state.snippet) return;
  const statuses = charStatuses(state.snippet.code, state.typing.typed);
  const cursor = state.typing.typed.length;
  for (let i = 0; i < state.codeSpans.length; i += 1) {
    const classes = ["ch", statuses[i]];
    if (i === cursor && cursor < statuses.length) classes.push("current");
    state.codeSpans[i].className = classes.join(" ");
  }
  scrollCurrentIntoView();
}

function updatePracticeStats(now) {
  if (!state.typing || !state.snippet) return;
  const stats = computeStats(state.typing, state.snippet.code, now);
  const percent = Math.round(stats.progress * 100);
  els.liveWpm.textContent = String(Math.min(999, stats.wpm));
  els.liveAccuracy.textContent = `${stats.accuracy}%`;
  els.liveErrors.textContent = String(stats.errors);
  els.liveProgress.textContent = `${percent}%`;
  els.progressFill.style.width = `${percent}%`;

  if (stats.finished) {
    els.practiceHint.textContent = "완료! 결과를 계산하고 있어요.";
  } else if (!stats.started) {
    els.practiceHint.textContent = "화면을 누르거나 그냥 타이핑을 시작하세요. 첫 글자부터 시간이 측정돼요.";
  } else if (stats.typedChars >= stats.totalChars) {
    els.practiceHint.textContent = "오타가 남아 있어요. 백스페이스로 고쳐 주세요.";
  } else {
    els.practiceHint.textContent = "";
  }
}

function handleTypedKey(key) {
  if (state.view !== "practice" || !state.typing || !state.snippet) return;
  const before = state.typing;
  const now = Date.now();
  const next = applyKey(before, key, state.snippet.code, now);
  if (next === before) return;
  state.typing = next;
  paintCode();
  updatePracticeStats(now);
  if (next.completedAt) completePractice(now);
}

function completePractice(now) {
  if (!state.typing || !state.snippet) return;
  clearTimers();
  const stats = computeStats(state.typing, state.snippet.code, now);
  const session = {
    wpm: stats.wpm,
    accuracy: stats.accuracy,
    errors: stats.errors,
    title: state.snippet.title,
    lang: state.snippet.lang,
    at: new Date(now).toISOString(),
    misses: state.typing.misses,
  };
  state.records = applySession(state.records, session, localDateString(new Date(now)));
  saveRecords();
  state.lastResult = {
    stats,
    session,
    snippet: state.snippet,
    source: state.source,
  };
  renderHeader();
  renderRecords();
  state.resultTimer = setTimeout(renderResult, 500);
}

function renderResult() {
  state.resultTimer = null;
  const result = state.lastResult;
  if (!result) return;
  const { stats, session, snippet } = result;
  els.resultSnippet.textContent = `${snippet.title} · ${LANGUAGE_LABELS[snippet.lang] || "내 코드"}`;
  els.resultWpm.textContent = String(Math.min(999, stats.wpm));
  els.resultAccuracy.textContent = `${stats.accuracy}%`;
  els.resultErrors.textContent = String(stats.errors);
  els.resultTime.textContent = formatDuration(stats.elapsedMs);
  const missed = topMisses(session.misses, 10);
  fillMissList(els.resultMisses, missed);
  els.resultMissEmpty.hidden = missed.length > 0;
  els.nextSnippetButton.hidden = result.source !== "library";
  setView("result");
  const primary = els.viewResult.querySelector("[data-action='restart-snippet']");
  if (primary) primary.focus({ preventScroll: true });
}

function startPractice(snippet, source) {
  if (!snippet || typeof snippet.code !== "string" || snippet.code.length === 0) {
    showToast("연습할 코드를 불러오지 못했어요.");
    return;
  }
  clearTimers();
  state.snippet = snippet;
  state.source = source;
  state.typing = createTypingState();
  state.lastResult = null;
  const lineCount = snippet.code.split("\n").length;
  const symbolCount = countSymbols(snippet.code);
  els.practiceTitle.textContent = snippet.title;
  els.practiceMeta.textContent = `${LANGUAGE_LABELS[snippet.lang] || "내 코드"} · ${lineCount}줄 · 기호 ${symbolCount}개`;
  buildCodeDisplay(snippet.code);
  paintCode();
  updatePracticeStats(Date.now());
  els.typingInput.value = "";
  setView("practice");
  focusTyping();
  state.timer = setInterval(() => updatePracticeStats(Date.now()), 250);
}

function goHome() {
  clearTimers();
  state.lastResult = null;
  renderAll();
  setView("home");
  syncTabs();
}

function restartCurrent() {
  if (!state.snippet) {
    goHome();
    return;
  }
  startPractice(state.snippet, state.source);
}

function nextSnippet() {
  const pool = filterSnippets(SNIPPETS, state.lang);
  const list = pool.length > 0 ? pool : SNIPPETS;
  const index = state.snippet ? list.findIndex((snippet) => snippet.id === state.snippet.id) : -1;
  const next = list[(index + 1 + list.length) % list.length];
  if (!next) {
    goHome();
    return;
  }
  startPractice(next, "library");
}

function resetRecords() {
  const ok = window.confirm("저장된 최고 기록과 오타 통계를 모두 지울까요? 되돌릴 수 없어요.");
  if (!ok) return;
  state.records = emptyRecords();
  saveRecords();
  renderHeader();
  renderRecords();
  showToast("기록을 지웠어요.");
}

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  switch (button.dataset.action) {
    case "mode":
      setMode(button.dataset.mode);
      break;
    case "filter":
      setFilter(button.dataset.lang);
      break;
    case "start-snippet":
      startSnippetById(button.dataset.id);
      break;
    case "start-custom":
      startCustom();
      break;
    case "back-home":
      goHome();
      break;
    case "restart-snippet":
      restartCurrent();
      break;
    case "next-snippet":
      nextSnippet();
      break;
    case "reset-records":
      resetRecords();
      break;
    default:
      break;
  }
});

els.typingInput.addEventListener("keydown", (event) => {
  if (event.isComposing) return;
  if (event.key === "Backspace") {
    event.preventDefault();
    handleTypedKey("Backspace");
  } else if (event.key === "Enter") {
    event.preventDefault();
    handleTypedKey("Enter");
  } else if (event.key === "Tab") {
    event.preventDefault();
  } else if (event.key === "Escape") {
    event.preventDefault();
    goHome();
  }
});

els.typingInput.addEventListener("beforeinput", (event) => {
  if (event.isComposing) return;
  const type = event.inputType || "";
  if (type === "insertText" || type === "insertLineBreak") {
    event.preventDefault();
    if (type === "insertLineBreak") {
      handleTypedKey("Enter");
    } else if (typeof event.data === "string") {
      for (const ch of event.data) {
        handleTypedKey(ch === "\n" ? "Enter" : ch);
      }
    }
  } else if (type === "deleteContentBackward") {
    event.preventDefault();
    handleTypedKey("Backspace");
  } else {
    event.preventDefault();
    if (type === "insertFromPaste" || type === "insertFromDrop") {
      showToast("붙여넣기 대신 직접 타이핑해 주세요.");
    }
  }
});

els.typingInput.addEventListener("paste", (event) => {
  event.preventDefault();
  showToast("붙여넣기 대신 직접 타이핑해 주세요.");
});

els.codeWrap.addEventListener("click", () => focusTyping());
els.codeDisplay.addEventListener("focus", () => focusTyping());

els.customCode.addEventListener("input", () => {
  els.customCount.textContent = `${els.customCode.value.length}자`;
  els.codeError.textContent = "";
});
els.customTitle.addEventListener("input", () => {
  els.titleError.textContent = "";
});

function init() {
  renderAll();
  setView("home");
}

init();
