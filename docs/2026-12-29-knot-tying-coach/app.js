import {
  KNOTS,
  CATEGORIES,
  SCENARIOS,
  QUIZ_LIMIT_SEC,
  categoryLabel,
  difficultyLabel,
  getKnot,
  filterKnots,
  recommend,
  buildQuiz,
  pickQuizKnot,
  nextExpected,
  isQuizComplete,
  formatTime,
  scoreQuiz,
  emptyProgress,
  loadProgress,
  saveProgress,
  toggleMastery,
  isMastered,
  recordQuizResult,
  setLastKnot,
  progressSummary,
  cardSheet,
  quizEntry,
} from "./logic.js";
import { renderKnotSvg } from "./diagrams.js";

const appEl = document.getElementById("app");
const navButtons = Array.from(document.querySelectorAll(".nav-btn"));

const state = {
  view: "learn",
  category: "all",
  query: "",
  knotId: null,
  step: 0,
  playing: false,
  playTimer: null,
  guideId: null,
  quiz: null,
  quizTimer: null,
  storageOk: true,
};

let progress = emptyProgress();

function getStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function loadInitialProgress() {
  const storage = getStorage();
  if (!storage) {
    state.storageOk = false;
    return emptyProgress();
  }
  return loadProgress(storage);
}

function persist() {
  const storage = getStorage();
  if (!storage) {
    state.storageOk = false;
    return;
  }
  state.storageOk = saveProgress(storage, progress);
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

const ICONS = {
  link: '<path d="M13 7a5 5 0 0 1 7 7l-2 2M11 17a5 5 0 0 1-7-7l2-2M9 15l6-6"/>',
  post: '<path d="M12 3v18M5 7h14M7 7c0 3 2 4 5 4s5-1 5-4"/>',
  ring: '<circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4"/>',
  boat: '<path d="M3 15h18l-3 5H6l-3-5ZM12 4v11M12 6l6 5H12"/>',
  loop: '<path d="M8 16c-3 0-8-1-5-5 2-3 5 0 7 2 2-2 5-5 7-2 3 4-2 5-5 5-1 0-3 1-4 3"/>',
  stopper: '<path d="M4 12h16M15 8c3 0 5 2 5 4s-2 4-5 4-4-2-4-4 1-4 4-4Z"/>',
  tension: '<path d="M4 6v12M20 6v12M4 10h16M4 14h16"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  book: '<path d="M4 5c3-1 5-1 8 1 3-2 5-2 8-1v13c-3-1-5-1-8 1-3-2-5-2-8-1V5ZM12 6v13"/>',
};

function icon(name, className = "icon") {
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name] || ""}</svg>`;
}

function focusAfter(selector) {
  const el = appEl.querySelector(selector);
  if (!el || typeof el.focus !== "function") return;
  try {
    el.focus({ preventScroll: true });
  } catch {
    el.focus();
  }
}

function stopPlayback() {
  if (state.playTimer) {
    clearInterval(state.playTimer);
    state.playTimer = null;
  }
  state.playing = false;
}

function stopQuizTimer() {
  if (state.quizTimer) {
    clearInterval(state.quizTimer);
    state.quizTimer = null;
  }
}

function setView(view) {
  stopPlayback();
  if (state.view === "quiz" || view === "quiz") {
    stopQuizTimer();
    state.quiz = null;
  }
  state.view = view;
  render();
  window.scrollTo(0, 0);
}

function render() {
  const views = {
    learn: renderLearn,
    knot: renderKnot,
    guide: renderGuide,
    quiz: renderQuiz,
    cards: renderCards,
  };
  const view = views[state.view] ? state.view : "learn";
  appEl.innerHTML = views[view]();
  for (const btn of navButtons) {
    if (btn.dataset.view === state.view) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  }
}

function progressMeter(masteredCount, total) {
  const percent = total ? Math.round((masteredCount / total) * 100) : 0;
  return `<div class="meter" role="progressbar" aria-label="익힌 매듭" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${masteredCount}"><span style="width:${percent}%"></span></div>`;
}

function categoryBadge(category) {
  return `<span class="badge badge-teal">${esc(categoryLabel(category))}</span>`;
}

function knotCardHtml(knot) {
  const done = isMastered(progress, knot.id);
  const entry = quizEntry(progress, knot.id);
  return `<button type="button" class="knot-card" data-action="open-knot" data-knot="${knot.id}">
    <span class="knot-card-top">
      <span>
        <span class="card-name">${esc(knot.name)}</span>
        <span class="en">${esc(knot.en)}</span>
      </span>
      ${done ? '<span class="badge badge-green">익힘 완료</span>' : `<span class="badge">${esc(difficultyLabel(knot.difficulty))}</span>`}
    </span>
    <span class="card-desc">${esc(knot.tagline)}</span>
    <span class="row">
      ${categoryBadge(knot.category)}
      <span class="muted small">${knot.steps.length}단계</span>
      ${entry && entry.bestScore > 0 ? `<span class="badge badge-amber">퀴즈 최고 ${entry.bestScore}점</span>` : ""}
    </span>
  </button>`;
}

function knotListHtml(knots) {
  if (!knots.length) {
    return `<div class="empty">
      <svg class="empty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M8 11h6"/></svg>
      <h3 class="section-title">검색 결과가 없어요</h3>
      <p class="muted small">다른 이름이나 상황으로 찾아보거나, 검색어를 지워 보세요.</p>
      <button type="button" class="btn btn-sm" data-action="clear-search">검색 지우기</button>
    </div>`;
  }
  return `<div class="knot-grid">${knots.map(knotCardHtml).join("")}</div>`;
}

function renderLearn() {
  const summary = progressSummary(progress);
  const knots = filterKnots({ category: state.category, query: state.query });
  const chips = CATEGORIES.map(
    (cat) =>
      `<button type="button" class="chip" data-action="filter" data-category="${cat.id}" aria-pressed="${state.category === cat.id}">${esc(cat.label)}</button>`,
  ).join("");
  return `
    <section class="panel stack">
      <p class="eyebrow">오늘의 연습</p>
      <h1 class="page-title">매듭 12종을 손에 익히세요</h1>
      <p class="lead">단계 그림을 넘기며 익히고, 상황별 추천으로 맞는 매듭을 찾고, 기억력 퀴즈로 확인하세요.</p>
      <div class="stack" style="gap:6px">
        <div class="row" style="justify-content:space-between">
          <span class="small muted">익힌 매듭</span>
          <strong class="small">${summary.masteredCount} / ${summary.total}</strong>
        </div>
        ${progressMeter(summary.masteredCount, summary.total)}
      </div>
      ${state.storageOk ? "" : '<p class="notice notice-warn">이 브라우저에서는 기록 저장이 막혀 있어요. 학습은 계속할 수 있지만 기록은 남지 않습니다.</p>'}
    </section>

    <section class="stack" aria-label="매듭 찾기">
      <div class="search-box">
        <label for="knot-search">매듭 검색</label>
        <input id="knot-search" type="search" inputmode="search" autocomplete="off" placeholder="예: 보라인, 고리, 텐트" value="${esc(state.query)}" aria-describedby="list-count">
      </div>
      <div class="chips" role="group" aria-label="분류 거르기">${chips}</div>
      <p id="list-count" class="small muted" aria-live="polite">${knots.length}개 매듭</p>
      <div id="knot-list">${knotListHtml(knots)}</div>
    </section>`;
}

function updateKnotList() {
  const list = document.getElementById("knot-list");
  const count = document.getElementById("list-count");
  if (!list || !count) return;
  const knots = filterKnots({ category: state.category, query: state.query });
  list.innerHTML = knotListHtml(knots);
  count.textContent = `${knots.length}개 매듭`;
}

function renderKnot() {
  const knot = getKnot(state.knotId);
  if (!knot) {
    return `<section class="panel stack">
      <h1 class="page-title">매듭을 찾을 수 없어요</h1>
      <p class="lead">목록으로 돌아가 다시 골라 주세요.</p>
      <button type="button" class="btn btn-primary back-btn" data-action="go" data-view="learn">학습 목록으로</button>
    </section>`;
  }
  const total = knot.steps.length;
  const stepIndex = Math.max(0, Math.min(total - 1, state.step));
  const step = knot.steps[stepIndex];
  const done = isMastered(progress, knot.id);
  const entry = quizEntry(progress, knot.id);
  const dots = knot.steps
    .map((_, i) => `<span class="step-dot ${i === stepIndex ? "is-on" : i < stepIndex ? "is-done" : ""}"></span>`)
    .join("");
  const stepList = knot.steps
    .map(
      (item, i) => `<li>
        <button type="button" class="step-list-item step-list-btn ${i === stepIndex ? "is-current" : i < stepIndex ? "is-done" : ""}" data-action="step-go" data-step="${i}" aria-current="${i === stepIndex ? "step" : "false"}">
          <span class="step-num">${i + 1}</span>
          <span>${esc(item.title)}</span>
        </button>
      </li>`,
    )
    .join("");

  return `
    <button type="button" class="btn btn-sm btn-ghost back-btn" data-action="go" data-view="learn">← 학습 목록</button>
    <section class="detail-head">
      <div class="row">${categoryBadge(knot.category)}<span class="badge">${esc(difficultyLabel(knot.difficulty))}</span>${done ? '<span class="badge badge-green">익힘 완료</span>' : ""}</div>
      <h1 class="detail-title">${esc(knot.name)}</h1>
      <p class="small muted">${esc(knot.en)} · ${total}단계</p>
      <p class="lead">${esc(knot.tagline)}</p>
    </section>

    <div class="detail-layout">
      <div class="stack">
        <div class="diagram-panel">
          ${renderKnotSvg(knot.id, stepIndex, { animate: true, label: `${knot.name} ${stepIndex + 1}단계 그림: ${step.title}` })}
          <div class="diagram-caption">
            <span>${stepIndex + 1} / ${total}단계</span>
            <span class="step-dots" aria-hidden="true">${dots}</span>
          </div>
        </div>

        <div class="panel player">
          <div class="step-card">
            <h2 class="section-title">${stepIndex + 1}. ${esc(step.title)}</h2>
            <p>${esc(step.text)}</p>
          </div>
          <div class="player-controls">
            <button type="button" class="btn btn-sm" data-action="step-prev" ${stepIndex === 0 ? "disabled" : ""}>← 이전</button>
            <button type="button" class="btn btn-sm ${state.playing ? "btn-amber" : "btn-primary"}" data-action="play-toggle" aria-pressed="${state.playing}">${state.playing ? "일시정지" : "▶ 자동 재생"}</button>
            <button type="button" class="btn btn-sm" data-action="step-next" ${stepIndex >= total - 1 ? "disabled" : ""}>다음 →</button>
          </div>
          <p class="small muted">키보드 ← → 로도 단계를 넘길 수 있어요.</p>
        </div>
      </div>

      <div class="stack">
        <section class="panel stack" aria-label="전체 단계">
          <h2 class="section-title">전체 단계</h2>
          <ol class="step-list">${stepList}</ol>
        </section>

        <section class="panel stack">
          <div>
            <h2 class="section-title">언제 쓰나요?</h2>
            <p class="small">${esc(knot.when)}</p>
          </div>
          <p class="notice notice-warn"><strong>주의:</strong> ${esc(knot.caution)}</p>
          ${entry && entry.bestScore > 0 ? `<p class="small muted">퀴즈 최고 기록 ${entry.bestScore}점 · ${entry.attempts}회 도전</p>` : ""}
          <div class="row">
            <button type="button" class="btn btn-sm ${done ? "btn-primary" : ""}" data-action="toggle-mastered" data-knot="${knot.id}" aria-pressed="${done}">${done ? "✓ 익힘 완료 됨" : "익힘 완료로 표시"}</button>
            <button type="button" class="btn btn-sm btn-amber" data-action="start-quiz" data-knot="${knot.id}">이 매듭 퀴즈 풀기</button>
          </div>
          ${done ? '<p class="small muted">포켓 카드에 이 매듭이 포함됩니다.</p>' : ""}
        </section>
      </div>
    </div>`;
}

function renderGuide() {
  const selected = state.guideId ? recommend(state.guideId) : null;
  const scenarioButtons = SCENARIOS.map(
    (scenario) => `<button type="button" class="scenario-btn" data-action="guide-select" data-scenario="${scenario.id}" aria-pressed="${state.guideId === scenario.id}">
      <span class="scenario-emoji">${icon(scenario.icon)}</span>
      <span>${esc(scenario.text)}</span>
    </button>`,
  ).join("");

  let resultHtml = `<div class="empty">
    <svg class="empty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16v13H4zM4 10h16M9 10v9"/><path d="M12 3v3"/></svg>
    <h2 class="section-title">상황을 하나 골라 주세요</h2>
    <p class="muted small">지금 하려는 일과 가장 비슷한 상황을 고르면, 맞는 매듭과 이유를 알려 드려요.</p>
  </div>`;

  if (selected) {
    const { scenario, primaryKnot, alternates } = selected;
    const primaryDone = isMastered(progress, primaryKnot.id);
    const altHtml = alternates.length
      ? `<div class="stack" style="gap:8px">
          <h3 class="small muted">다른 선택지</h3>
          ${alternates
            .map(
              (alt) => `<div class="reco-knot">
                <div class="row" style="justify-content:space-between">
                  <strong>${esc(alt.knot.name)}</strong>
                  <button type="button" class="btn btn-sm" data-action="open-knot" data-knot="${alt.knot.id}">보기</button>
                </div>
                <p class="small muted">${esc(alt.reason)}</p>
              </div>`,
            )
            .join("")}
        </div>`
      : "";
    resultHtml = `<section class="panel stack" aria-live="polite">
      <p class="eyebrow">추천 결과</p>
      <h2 class="section-title">${esc(scenario.text)}</h2>
      <div class="reco-card">
        <div class="reco-knot">
          <div class="row" style="justify-content:space-between">
            <strong style="font-size:1.15rem">${esc(primaryKnot.name)} ${primaryDone ? '<span class="badge badge-green">익힘 완료</span>' : ""}</strong>
            <button type="button" class="btn btn-sm btn-primary" data-action="open-knot" data-knot="${primaryKnot.id}">단계별로 배우기</button>
          </div>
          <p class="small muted">${esc(primaryKnot.en)} · ${esc(categoryLabel(primaryKnot.category))}</p>
          <p class="small">${esc(scenario.reason)}</p>
          <p class="small muted">${esc(primaryKnot.tagline)}</p>
        </div>
        <div class="notice notice-warn">${esc(scenario.warning)}</div>
        ${altHtml}
      </div>
      <p class="small muted">매듭은 상황에 따라 더 나은 선택이 달라질 수 있어요. 실제 하중이 걸리는 일에는 전문가의 지도를 받으세요.</p>
    </section>`;
  }

  return `
    <section class="panel stack">
      <p class="eyebrow">상황별 가이드</p>
      <h1 class="page-title">어떤 매듭을 써야 할까요?</h1>
      <p class="lead">지금 하려는 일을 고르면 맞는 매듭을 추천하고, 왜 그 매듭이 맞는지 알려 드려요.</p>
    </section>
    <section class="stack" aria-label="상황 목록">
      <h2 class="section-title">지금 상황은?</h2>
      <div class="scenario-list">${scenarioButtons}</div>
    </section>
    ${resultHtml}`;
}

function startQuiz(knotId) {
  stopQuizTimer();
  const knot = knotId ? getKnot(knotId) : pickQuizKnot(Math.random, KNOTS);
  if (!knot) return;
  const quiz = buildQuiz(knot.id, Math.random);
  if (!quiz) return;
  state.quiz = {
    ...quiz,
    placed: [],
    mistakes: 0,
    startedAt: Date.now(),
    wrongIndex: null,
    feedback: "",
    finished: false,
    result: null,
    elapsedSec: 0,
  };
  state.view = "quiz";
  startQuizTimer();
  render();
  window.scrollTo(0, 0);
  focusAfter('[data-action="quiz-choice"]:not(:disabled)');
}

function startQuizTimer() {
  stopQuizTimer();
  state.quizTimer = setInterval(tickQuiz, 250);
}

function tickQuiz() {
  const q = state.quiz;
  if (!q || q.finished) {
    stopQuizTimer();
    return;
  }
  const remaining = QUIZ_LIMIT_SEC - (Date.now() - q.startedAt) / 1000;
  if (remaining <= 0) {
    finishQuiz(false);
    return;
  }
  const timerEl = document.getElementById("quiz-timer");
  if (timerEl) {
    timerEl.textContent = formatTime(Math.ceil(remaining));
    timerEl.classList.toggle("is-low", remaining <= 15);
  }
  const fill = document.getElementById("quiz-meter-fill");
  if (fill) fill.style.width = `${Math.max(0, Math.min(100, (remaining / QUIZ_LIMIT_SEC) * 100))}%`;
}

function chooseQuizChoice(index) {
  const q = state.quiz;
  if (!q || q.finished) return;
  const item = q.items[index];
  if (!item || q.placed.includes(item.stepIndex)) return;
  const expected = nextExpected(q, q.placed);
  if (item.stepIndex === expected) {
    q.placed.push(item.stepIndex);
    q.wrongIndex = null;
    if (isQuizComplete(q, q.placed)) {
      q.feedback = "";
      finishQuiz(true);
      return;
    }
    q.feedback = `좋아요! ${q.placed.length}단계를 맞혔어요. 다음 단계를 고르세요.`;
  } else {
    q.mistakes += 1;
    q.wrongIndex = index;
    q.feedback = `순서가 아니에요. ${q.placed.length + 1}번째 단계를 다시 골라 보세요.`;
  }
  render();
  const nextBtn = appEl.querySelector('[data-action="quiz-choice"]:not(:disabled)');
  if (nextBtn) nextBtn.focus();
}

function finishQuiz(completed) {
  const q = state.quiz;
  if (!q || q.finished) return;
  q.finished = true;
  stopQuizTimer();
  const elapsedSec = completed
    ? Math.max(0, Math.round((Date.now() - q.startedAt) / 1000))
    : QUIZ_LIMIT_SEC;
  const result = scoreQuiz({
    stepCount: q.answerKey.length,
    elapsedSec,
    mistakes: q.mistakes,
    completed,
  });
  q.elapsedSec = elapsedSec;
  q.result = { ...result, completed };
  progress = recordQuizResult(progress, q.knotId, {
    ...result,
    elapsedSec,
    at: new Date().toISOString(),
  });
  persist();
  render();
  focusAfter(".quiz-result-title");
}

function renderQuizIntro() {
  const summary = progressSummary(progress);
  const randomBtn = `<button type="button" class="btn btn-primary btn-block" data-action="start-quiz">무작위 매듭으로 시작하기</button>`;
  const picks = KNOTS.map((knot) => {
    const entry = quizEntry(progress, knot.id);
    const record = entry && entry.bestScore > 0 ? `최고 ${entry.bestScore}점` : "아직 기록 없음";
    return `<button type="button" class="knot-card" data-action="start-quiz" data-knot="${knot.id}">
      <span class="knot-card-top">
        <span><span class="card-name">${esc(knot.name)}</span><span class="en">${esc(categoryLabel(knot.category))}</span></span>
        <span class="badge ${entry && entry.passedOnce ? "badge-green" : ""}">${entry && entry.passedOnce ? "통과" : record}</span>
      </span>
      <span class="card-desc">${knot.steps.length}단계 · ${esc(record)}</span>
    </button>`;
  }).join("");

  return `
    <section class="panel stack">
      <p class="eyebrow">기억력 퀴즈</p>
      <h1 class="page-title">단계 순서를 기억하나요?</h1>
      <p class="lead">매듭의 단계를 뒤섞어 보여 드려요. ①번부터 올바른 순서대로 고르면 됩니다.</p>
      <ul class="stack small" style="gap:4px">
        <li>· 제한 시간은 ${formatTime(QUIZ_LIMIT_SEC)}이고, 틀릴 때마다 80점씩 감점됩니다.</li>
        <li>· 60% 이상이면 통과! 통과한 매듭은 자동으로 익힘 완료가 됩니다.</li>
        <li>· 점수와 도전 횟수는 이 브라우저에만 저장됩니다.</li>
      </ul>
      <div class="stat-grid">
        <div class="stat"><b>${summary.masteredCount}/${summary.total}</b><span>익힌 매듭</span></div>
        <div class="stat"><b>${summary.attempts}</b><span>퀴즈 도전</span></div>
        <div class="stat"><b>${summary.bestScore}</b><span>최고 점수</span></div>
      </div>
      ${randomBtn}
    </section>
    <section class="stack">
      <h2 class="section-title">매듭을 골라서 도전하기</h2>
      <div class="knot-grid">${picks}</div>
    </section>`;
}

function renderQuizPlay() {
  const q = state.quiz;
  const knot = getKnot(q.knotId);
  if (!knot) return renderQuizIntro();
  const remaining = Math.max(0, QUIZ_LIMIT_SEC - (Date.now() - q.startedAt) / 1000);
  const placedItems = q.placed
    .map((stepIndex) => q.items.find((item) => item.stepIndex === stepIndex))
    .filter(Boolean);
  const placedHtml = placedItems.length
    ? `<ol class="quiz-placed">${placedItems
        .map((item, i) => `<li><span class="step-num">${i + 1}</span><span>${esc(item.title)}</span></li>`)
        .join("")}</ol>`
    : '<p class="small muted">아직 고른 단계가 없어요. 1번째 단계부터 골라 보세요.</p>';

  const poolHtml = q.items
    .map((item, index) => {
      const used = q.placed.includes(item.stepIndex);
      const wrong = q.wrongIndex === index;
      return `<button type="button" class="quiz-choice ${wrong ? "is-wrong" : ""}" data-action="quiz-choice" data-index="${index}" ${used ? "disabled" : ""}>
        <span class="step-num">${used ? "✓" : "?"}</span>
        <span>${esc(item.title)}</span>
      </button>`;
    })
    .join("");

  const feedback = q.feedback
    ? `<p class="notice ${q.wrongIndex === null ? "notice-info" : "notice-danger"}" role="status">${esc(q.feedback)}</p>`
    : "";

  return `
    <section class="panel stack">
      <div class="quiz-head">
        <div>
          <p class="eyebrow">단계 순서 맞추기</p>
          <h1 class="page-title">${esc(knot.name)}</h1>
        </div>
        <div style="text-align:right">
          <span id="quiz-timer" class="timer ${remaining <= 15 ? "is-low" : ""}" role="timer" aria-label="남은 시간">${formatTime(Math.ceil(remaining))}</span>
          <p class="small muted">남은 시간</p>
        </div>
      </div>
      <div class="meter" aria-hidden="true"><span id="quiz-meter-fill" style="width:${Math.max(0, Math.min(100, (remaining / QUIZ_LIMIT_SEC) * 100))}%"></span></div>
      <p class="small muted">${knot.steps.length}단계 중 ${q.placed.length}단계 완료 · 실수 ${q.mistakes}회</p>
    </section>

    <div class="detail-layout">
      <section class="panel stack" aria-label="지금까지 맞힌 순서">
        <h2 class="section-title">내가 고른 순서</h2>
        ${placedHtml}
        ${feedback}
      </section>
      <section class="panel stack" aria-label="단계 고르기">
        <h2 class="section-title">다음에 올 단계는?</h2>
        <div class="quiz-pool">${poolHtml}</div>
        <button type="button" class="btn btn-sm btn-ghost" data-action="quiz-quit">그만하기</button>
      </section>
    </div>`;
}

function renderQuizResult() {
  const q = state.quiz;
  const knot = getKnot(q.knotId);
  const result = q.result || { points: 0, percent: 0, stars: 0, passed: false, completed: false };
  const entry = quizEntry(progress, q.knotId);
  const stars = "★".repeat(result.stars) + "☆".repeat(3 - result.stars);
  const heading = !result.completed
    ? "시간이 다 됐어요"
    : result.passed
      ? "통과했어요!"
      : "조금만 더 연습해요";
  const message = !result.completed
    ? "제한 시간 안에 모든 단계를 맞추지 못했어요. 단계를 다시 보고 도전해 보세요."
    : result.passed
      ? "이 매듭을 익힘 완료로 표시했어요. 포켓 카드에서도 볼 수 있습니다."
      : "통과 기준은 60%예요. 단계 그림을 다시 보고 천천히 도전해 보세요.";
  const order = knot
    ? `<ol class="step-list">${knot.steps
        .map(
          (step, i) => `<li class="step-list-item is-done"><span class="step-num">${i + 1}</span><span><strong>${esc(step.title)}</strong><br><span class="small muted">${esc(step.text)}</span></span></li>`,
        )
        .join("")}</ol>`
    : "";

  return `
    <section class="panel stack">
      <p class="eyebrow">${esc(knot ? knot.name : "")} 퀴즈 결과</p>
      <h1 class="page-title quiz-result-title" tabindex="-1">${heading}</h1>
      <p class="lead">${message}</p>
      <div class="row" style="justify-content:space-between;align-items:flex-end">
        <div>
          <p class="small muted">점수</p>
          <p class="result-score">${result.percent}%</p>
        </div>
        <p class="stars" aria-label="별 ${result.stars}개 (3개 만점)">${stars}</p>
      </div>
      <div class="stat-grid">
        <div class="stat"><b>${result.points}</b><span>점수(1000점 만점)</span></div>
        <div class="stat"><b>${formatTime(q.elapsedSec)}</b><span>걸린 시간</span></div>
        <div class="stat"><b>${q.mistakes}회</b><span>실수</span></div>
      </div>
      ${entry ? `<p class="small muted">${esc(knot ? knot.name : "")} 최고 ${entry.bestScore}점 · ${entry.attempts}회 도전${entry.bestTime > 0 ? ` · 최단 ${formatTime(entry.bestTime)}` : ""}</p>` : ""}
      <div class="row">
        <button type="button" class="btn btn-primary" data-action="start-quiz" data-knot="${q.knotId}">다시 도전</button>
        <button type="button" class="btn" data-action="quiz-intro">다른 매듭 도전</button>
        ${knot ? `<button type="button" class="btn" data-action="open-knot" data-knot="${knot.id}">단계 그림 보기</button>` : ""}
      </div>
    </section>
    <section class="panel stack">
      <h2 class="section-title">올바른 순서</h2>
      ${order}
    </section>`;
}

function renderQuiz() {
  if (!state.quiz) return renderQuizIntro();
  if (state.quiz.finished) return renderQuizResult();
  return renderQuizPlay();
}

function renderCards() {
  const sheet = cardSheet(progress);
  if (!sheet.length) {
    return `
      <section class="panel stack no-print">
        <p class="eyebrow">포켓 카드</p>
        <h1 class="page-title">포켓 카드 만들기</h1>
        <p class="lead">익힘 완료로 표시한 매듭만 주머니에 넣을 수 있는 카드로 인쇄할 수 있어요.</p>
      </section>
      <div class="empty no-print">
        <svg class="empty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h11l3 3v13H5zM8 10h8M8 14h6"/></svg>
        <h2 class="section-title">아직 익힌 매듭이 없어요</h2>
        <p class="muted small">매듭 상세 화면에서 <strong>익힘 완료</strong>를 누르거나, 퀴즈에서 60% 이상 받으면 이곳에 카드가 쌓입니다.</p>
        <div class="row" style="justify-content:center">
          <button type="button" class="btn btn-primary" data-action="go" data-view="learn">학습 시작하기</button>
          <button type="button" class="btn" data-action="go" data-view="quiz">퀴즈로 익히기</button>
        </div>
      </div>`;
  }

  const cardsHtml = sheet
    .map((knot) => {
      const lastStep = knot.steps.length - 1;
      return `<article class="pocket-card">
        <div class="pocket-card-head">
          <h3>${esc(knot.name)}</h3>
          <span class="small muted">${esc(knot.en)}</span>
        </div>
        ${renderKnotSvg(knot.id, lastStep, { animate: false, label: `${knot.name} 완성 모습` })}
        <ol class="pocket-steps">${knot.steps.map((step) => `<li><span>${esc(step.title)}</span></li>`).join("")}</ol>
        <p class="small muted">${esc(knot.when)}</p>
      </article>`;
    })
    .join("");

  return `
    <section class="panel stack no-print">
      <div class="row" style="justify-content:space-between;align-items:flex-start">
        <div>
          <p class="eyebrow">포켓 카드</p>
          <h1 class="page-title">내가 익힌 매듭 ${sheet.length}종</h1>
        </div>
        <button type="button" class="btn btn-primary" data-action="print-cards">인쇄 / PDF 저장</button>
      </div>
      <p class="lead">아래 카드를 인쇄해 반으로 접거나 잘라 주머니에 넣어 두세요. 인쇄 대화상자에서 <strong>배경 그래픽</strong>을 끄면 잉크를 아낄 수 있어요.</p>
      <p class="small muted">카드는 '익힘 완료'로 표시한 매듭만 나옵니다. 학습 목록이나 매듭 화면에서 언제든 바꿀 수 있어요.</p>
    </section>
    <h2 class="print-only print-title">매듭 연습대 · 포켓 카드</h2>
    <section class="sheet" aria-label="포켓 카드 모음">${cardsHtml}</section>`;
}

function openKnot(knotId) {
  const knot = getKnot(knotId);
  if (!knot) return;
  stopPlayback();
  stopQuizTimer();
  state.view = "knot";
  state.knotId = knot.id;
  state.step = 0;
  progress = setLastKnot(progress, knot.id);
  persist();
  render();
  window.scrollTo(0, 0);
}

function goToStep(index, focusAction) {
  const knot = getKnot(state.knotId);
  if (!knot) return;
  stopPlayback();
  state.step = Math.max(0, Math.min(knot.steps.length - 1, index));
  render();
  if (!focusAction) return;
  if (focusAction === "step-go") {
    focusAfter(`[data-action="step-go"][data-step="${state.step}"]`);
    return;
  }
  const order = focusAction === "step-prev" ? ["step-prev", "step-next"] : ["step-next", "step-prev"];
  for (const action of order) {
    if (appEl.querySelector(`[data-action="${action}"]:not(:disabled)`)) {
      focusAfter(`[data-action="${action}"]:not(:disabled)`);
      return;
    }
  }
  focusAfter('[data-action="play-toggle"]');
}

function togglePlayback() {
  const knot = getKnot(state.knotId);
  if (!knot) return;
  if (state.playing) {
    stopPlayback();
    render();
    return;
  }
  if (state.step >= knot.steps.length - 1) state.step = 0;
  state.playing = true;
  state.playTimer = setInterval(() => {
    const current = getKnot(state.knotId);
    if (state.view !== "knot" || !current) {
      stopPlayback();
      return;
    }
    if (state.step >= current.steps.length - 1) {
      stopPlayback();
      render();
      return;
    }
    state.step += 1;
    render();
  }, 1700);
  render();
}

function toggleMasteredKnot(knotId) {
  if (!getKnot(knotId)) return;
  progress = toggleMastery(progress, knotId);
  persist();
  render();
  focusAfter(`[data-action="toggle-mastered"][data-knot="${knotId}"]`);
}

function printCards() {
  try {
    window.print();
  } catch {
    /* 인쇄를 지원하지 않는 환경에서는 아무 일도 하지 않는다 */
  }
}

document.addEventListener("click", (event) => {
  const target = event.target && event.target.closest ? event.target.closest("[data-action]") : null;
  if (!target || target.disabled) return;
  const action = target.dataset.action;
  switch (action) {
    case "go":
      setView(target.dataset.view || "learn");
      break;
    case "filter":
      stopPlayback();
      state.category = target.dataset.category || "all";
      render();
      break;
    case "clear-search": {
      state.query = "";
      updateKnotList();
      const input = document.getElementById("knot-search");
      if (input) {
        input.value = "";
        input.focus();
      }
      break;
    }
    case "open-knot":
      openKnot(target.dataset.knot);
      break;
    case "step-prev":
      goToStep(state.step - 1, "step-prev");
      break;
    case "step-next":
      goToStep(state.step + 1, "step-next");
      break;
    case "step-go":
      goToStep(Number(target.dataset.step), "step-go");
      break;
    case "play-toggle":
      togglePlayback();
      focusAfter('[data-action="play-toggle"]');
      break;
    case "toggle-mastered":
      toggleMasteredKnot(target.dataset.knot);
      break;
    case "guide-select":
      state.guideId = target.dataset.scenario || null;
      render();
      focusAfter(`[data-action="guide-select"][data-scenario="${state.guideId || ""}"]`);
      break;
    case "start-quiz":
      startQuiz(target.dataset.knot || null);
      break;
    case "quiz-choice":
      chooseQuizChoice(Number(target.dataset.index));
      break;
    case "quiz-quit":
    case "quiz-intro":
      stopQuizTimer();
      state.quiz = null;
      render();
      focusAfter('[data-action="start-quiz"]');
      break;
    case "print-cards":
      printCards();
      break;
    default:
      break;
  }
});

document.addEventListener("input", (event) => {
  const target = event.target;
  if (target && target.id === "knot-search") {
    state.query = target.value;
    updateKnotList();
  }
});

document.addEventListener("keydown", (event) => {
  if (state.view !== "knot") return;
  const tag = event.target && event.target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === "ArrowRight") {
    event.preventDefault();
    goToStep(state.step + 1, "step-go");
  } else if (event.key === "ArrowLeft") {
    event.preventDefault();
    goToStep(state.step - 1, "step-go");
  }
});

progress = loadInitialProgress();
render();
