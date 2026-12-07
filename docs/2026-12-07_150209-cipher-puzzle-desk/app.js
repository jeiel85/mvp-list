import {
  caesar,
  vigenere,
  rotorCipher,
  normalizeOffsets,
  traceCipher,
  checkAnswer,
  toDateKey,
  pickDaily,
  currentStreak,
  sanitizeState,
  emptyState,
  solvePuzzle,
  solveDaily,
  decryptPuzzle,
} from "./logic.js";
import { PUZZLES, CIPHER_LABELS } from "./puzzles.js";

const STORAGE_KEY = "cipher-desk-v1";
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const ui = { cipher: "caesar", view: "workbench" };

function getToday() {
  return toDateKey(new Date());
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? sanitizeState(JSON.parse(raw)) : emptyState();
  } catch {
    return emptyState();
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* 저장 공간을 쓸 수 없어도 이번 세션은 계속 동작합니다. */
  }
}

let state = loadState();

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderHeader() {
  const streak = currentStreak(state.streak, getToday());
  const node = $("#headerStreakValue");
  if (node) node.textContent = String(streak);
}

function switchView(name) {
  ui.view = name;
  for (const tab of $$(".tab-btn")) {
    const active = tab.dataset.view === name;
    tab.classList.toggle("is-active", active);
    if (active) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  for (const view of $$(".view")) {
    const active = view.id === "view-" + name;
    view.hidden = !active;
    view.classList.toggle("is-active", active);
  }
  if (name === "puzzles") renderPuzzles();
  if (name === "daily") renderDaily();
  if (name === "records") renderRecords();
  renderHeader();
  window.scrollTo(0, 0);
}

function readConfig() {
  const shift = Math.min(25, Math.max(0, Number($("#caesarShift").value) || 0));
  const key = $("#vigenereKey").value;
  const offsets = normalizeOffsets([
    Number($("#rotor0").value) || 0,
    Number($("#rotor1").value) || 0,
    Number($("#rotor2").value) || 0,
  ]);
  return { mode: $("#modeSelect").value, shift, key, offsets };
}

function traceNote(step) {
  if (step.rotors) return "로터 " + step.rotors.join(" · ");
  if (step.note) return step.note;
  return "";
}

function renderTrace(steps) {
  const list = $("#traceList");
  if (!steps.length) {
    list.innerHTML = '<p class="trace-empty">변환할 영문자가 없습니다. 문장을 입력해 보세요.</p>';
    return;
  }
  list.innerHTML = steps
    .map(
      (step) =>
        '<div class="trace-row">' +
        `<span class="trace-letter">${escapeHtml(step.input)}</span>` +
        `<span class="trace-letter"><span class="trace-arrow">→</span> ${escapeHtml(step.output)}</span>` +
        `<span class="trace-note">${escapeHtml(traceNote(step))}</span>` +
        "</div>"
    )
    .join("");
}

function renderWorkbench() {
  const config = readConfig();
  const text = $("#textInput").value;
  const errorNode = $("#workbenchError");
  const outputNode = $("#outputText");
  errorNode.hidden = true;
  let output = "";
  try {
    if (ui.cipher === "caesar") output = caesar(text, config.shift, config.mode);
    else if (ui.cipher === "vigenere") output = vigenere(text, config.key, config.mode);
    else output = rotorCipher(text, config.offsets);
  } catch (error) {
    errorNode.textContent = error.message || "입력을 확인해 주세요.";
    errorNode.hidden = false;
  }
  outputNode.textContent = output || (text.trim() ? "…" : "결과가 여기에 나타납니다.");
  $("#copyStatus").textContent = "";
  try {
    const trace = traceCipher(ui.cipher, text, config, 12);
    renderTrace(trace.steps);
  } catch {
    renderTrace([]);
  }
  $("#rotorNote").hidden = ui.cipher !== "rotor";
  $("#shiftValue").textContent = String(config.shift);
}

function legacyCopy(text) {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } finally {
    area.remove();
  }
  if (!ok) throw new Error("copy failed");
}

async function copyResult() {
  const text = $("#outputText").textContent.trim();
  const status = $("#copyStatus");
  if (!text || text === "…" || text === "결과가 여기에 나타납니다.") {
    status.textContent = "복사할 결과가 없습니다.";
    return;
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      legacyCopy(text);
    }
    status.textContent = "결과를 클립보드에 복사했습니다.";
  } catch {
    try {
      legacyCopy(text);
      status.textContent = "결과를 클립보드에 복사했습니다.";
    } catch {
      status.textContent = "복사하지 못했습니다. 결과를 직접 선택해 주세요.";
    }
  }
}

function wireWorkbench() {
  for (const button of $$("[data-cipher]")) {
    button.addEventListener("click", () => {
      ui.cipher = button.dataset.cipher;
      for (const item of $$("[data-cipher]")) {
        const active = item === button;
        item.classList.toggle("is-active", active);
        item.setAttribute("aria-pressed", active ? "true" : "false");
      }
      for (const pane of $$("[data-key-pane]")) {
        pane.hidden = pane.dataset.keyPane !== ui.cipher;
      }
      renderWorkbench();
    });
  }
  for (const tab of $$(".tab-btn")) {
    tab.addEventListener("click", () => switchView(tab.dataset.view));
  }
  for (const input of [$("#textInput"), $("#vigenereKey"), $("#modeSelect"), $("#rotor0"), $("#rotor1"), $("#rotor2")]) {
    input.addEventListener("input", renderWorkbench);
    input.addEventListener("change", renderWorkbench);
  }
  for (const id of ["#rotor0", "#rotor1", "#rotor2"]) {
    $(id).addEventListener("change", () => {
      const input = $(id);
      const value = Number(input.value);
      input.value = String(Math.min(25, Math.max(0, Number.isFinite(value) ? Math.floor(value) : 0)));
      renderWorkbench();
    });
  }
  $("#caesarShift").addEventListener("input", renderWorkbench);
  $("#exampleBtn").addEventListener("click", () => {
    const samples = { caesar: "THE QUICK BROWN FOX", vigenere: "ATTACK AT DAWN", rotor: "HIDDEN SIGNAL" };
    $("#textInput").value = samples[ui.cipher];
    renderWorkbench();
    $("#textInput").focus();
  });
  $("#clearBtn").addEventListener("click", () => {
    $("#textInput").value = "";
    renderWorkbench();
    $("#textInput").focus();
  });
  $("#copyBtn").addEventListener("click", () => {
    copyResult();
  });
}

const LEVEL_LABELS = { 1: "입문", 2: "보통", 3: "고급" };

function formatDateKo(dateKey) {
  const [year, month, day] = String(dateKey).split("-");
  return `${year}년 ${Number(month)}월 ${Number(day)}일`;
}

function puzzleSolved(id) {
  return Boolean(state.puzzles[id] && state.puzzles[id].solvedAt);
}

function updatePuzzleProgress() {
  const count = PUZZLES.filter((puzzle) => puzzleSolved(puzzle.id)).length;
  const node = $("#puzzleProgress");
  if (node) node.textContent = `${count} / ${PUZZLES.length} 해결`;
}

function hintMarkup(puzzle) {
  return (
    '<div class="hint-area"><div class="hint-buttons">' +
    puzzle.hints
      .map((_, index) => `<button class="hint-btn" type="button" data-hint="${index}">힌트 ${index + 1}</button>`)
      .join("") +
    '</div><ul class="hint-list">' +
    puzzle.hints
      .map((hint, index) => `<li data-hint-item="${index}" hidden>${escapeHtml(hint)}</li>`)
      .join("") +
    "</ul></div>"
  );
}

function puzzleCard(puzzle, index) {
  const solved = puzzleSolved(puzzle.id);
  const label = CIPHER_LABELS[puzzle.cipher];
  return (
    `<article class="panel puzzle-card${solved ? " is-solved" : ""}" data-puzzle-id="${puzzle.id}">` +
    '<div class="puzzle-top"><div>' +
    `<span class="puzzle-index">NO. ${String(index + 1).padStart(2, "0")}</span>` +
    `<h3 class="puzzle-title">${escapeHtml(puzzle.title)}</h3></div>` +
    '<div class="puzzle-badges">' +
    `<span class="badge badge-cipher">${escapeHtml(label)}</span>` +
    `<span class="badge">난이도 ${LEVEL_LABELS[puzzle.difficulty]}</span>` +
    (solved ? '<span class="badge badge-solved">해결</span>' : "") +
    "</div></div>" +
    `<p class="puzzle-theme">${escapeHtml(puzzle.theme)}</p>` +
    `<div class="cipher-box"><span class="mini-label">암호문 · ${escapeHtml(label)}</span>` +
    `<p class="cipher-code">${escapeHtml(puzzle.ciphertext)}</p></div>` +
    hintMarkup(puzzle) +
    '<div class="inline-actions">' +
    `<button class="btn btn-quiet btn-small" type="button" data-load-puzzle="${puzzle.id}">작업대로 보내기</button>` +
    "</div>" +
    `<form class="answer-form" data-answer-form="${puzzle.id}" novalidate>` +
    `<label class="field-label" for="answer-${puzzle.id}">정답 입력 (영문)</label>` +
    `<input class="text-input" id="answer-${puzzle.id}" type="text" autocomplete="off" spellcheck="false" placeholder="해독한 문장을 입력">` +
    '<button class="btn" type="submit">확인</button>' +
    `<p class="answer-feedback${solved ? " ok" : ""}" data-feedback="${puzzle.id}" role="status" aria-live="polite">${solved ? "해결 완료 · 다시 확인할 수 있습니다." : ""}</p>` +
    "</form></article>"
  );
}

function renderPuzzles() {
  const list = $("#puzzleList");
  if (!list) return;
  list.innerHTML = PUZZLES.map((puzzle, index) => puzzleCard(puzzle, index)).join("");
  updatePuzzleProgress();
}

function dailyHintFor(puzzle) {
  return hintMarkup(puzzle);
}

function renderDaily() {
  const container = $("#dailyPanel");
  if (!container) return;
  const today = getToday();
  const puzzle = pickDaily(PUZZLES, today);
  if (!puzzle) {
    container.innerHTML = '<div class="panel daily-empty">오늘의 암호문을 준비하지 못했습니다.</div>';
    return;
  }
  const streak = currentStreak(state.streak, today);
  const solved = state.daily.date === today && state.daily.solved;
  const label = CIPHER_LABELS[puzzle.cipher];
  if (solved) {
    container.innerHTML =
      '<article class="panel daily-card">' +
      `<div class="daily-date"><span>${formatDateKo(today)}</span><span class="badge badge-solved">오늘 완료</span></div>` +
      `<h3>${escapeHtml(puzzle.title)} · 해결</h3>` +
      `<p class="puzzle-theme">오늘의 암호문을 풀었습니다. 연속 ${streak}일째 기록 중입니다.</p>` +
      `<div class="daily-cipher">${escapeHtml(decryptPuzzle(puzzle))}</div>` +
      `<p class="field-help">해독문 · ${escapeHtml(puzzle.answer)}</p>` +
      '<div class="inline-actions">' +
      '<button class="btn" type="button" data-go="puzzles">퍼즐 서재로</button>' +
      '<button class="btn btn-quiet" type="button" data-go="workbench">작업대 열기</button>' +
      "</div></article>";
    return;
  }
  container.innerHTML =
    '<article class="panel daily-card">' +
    `<div class="daily-date"><span>${formatDateKo(today)}</span><span>연속 ${streak}일 · 최고 ${state.streak.best}일</span></div>` +
    `<h3>${escapeHtml(puzzle.title)}</h3>` +
    `<p class="puzzle-theme">${escapeHtml(puzzle.theme)}</p>` +
    `<div class="daily-cipher">${escapeHtml(puzzle.ciphertext)}</div>` +
    `<p class="field-help">암호 방식: ${escapeHtml(label)} · 난이도 ${LEVEL_LABELS[puzzle.difficulty]}</p>` +
    dailyHintFor(puzzle) +
    '<div class="inline-actions">' +
    `<button class="btn btn-quiet btn-small" type="button" data-load-puzzle="${puzzle.id}">작업대에서 풀기</button>` +
    "</div>" +
    `<form class="answer-form" data-answer-form="${puzzle.id}" data-daily-form="1" novalidate>` +
    '<label class="field-label" for="daily-answer">오늘의 정답 입력 (영문)</label>' +
    '<input class="text-input" id="daily-answer" type="text" autocomplete="off" spellcheck="false" placeholder="해독한 문장을 입력">' +
    '<button class="btn" type="submit">확인</button>' +
    '<p class="answer-feedback" data-feedback="daily" role="status" aria-live="polite"></p>' +
    "</form></article>";
}

function renderRecords() {
  const today = getToday();
  const solved = PUZZLES.filter((puzzle) => puzzleSolved(puzzle.id));
  const streak = currentStreak(state.streak, today);
  const stats = $("#statsGrid");
  if (stats) {
    stats.innerHTML =
      `<div class="stat-card"><span class="stat-value">${solved.length}/${PUZZLES.length}</span><span class="stat-label">해결한 퍼즐</span></div>` +
      `<div class="stat-card"><span class="stat-value">${streak}</span><span class="stat-label">현재 연속 일수</span></div>` +
      `<div class="stat-card"><span class="stat-value">${state.streak.best}</span><span class="stat-label">최고 연속 일수</span></div>`;
  }
  const history = Array.isArray(state.streak.history) ? state.streak.history.slice(-14).reverse() : [];
  const historyNode = $("#historyList");
  if (historyNode) {
    historyNode.innerHTML = history.length
      ? history
          .map(
            (dateKey) =>
              `<div class="history-item"><span>${formatDateKo(dateKey)}</span><span class="mono">오늘의 암호문 해결</span></div>`
          )
          .join("")
      : '<div class="empty-state">아직 해독 기록이 없습니다. 오늘의 암호문부터 시작해 보세요.</div>';
  }
  const confirm = $("#resetConfirm");
  if (confirm) confirm.hidden = true;
}

function loadPuzzle(puzzleId) {
  const puzzle = PUZZLES.find((item) => item.id === puzzleId);
  if (!puzzle) return;
  ui.cipher = puzzle.cipher;
  for (const button of $$("[data-cipher]")) {
    const active = button.dataset.cipher === puzzle.cipher;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", active ? "true" : "false");
  }
  for (const pane of $$("[data-key-pane]")) {
    pane.hidden = pane.dataset.keyPane !== puzzle.cipher;
  }
  if (puzzle.cipher === "caesar") $("#caesarShift").value = String(puzzle.config.shift);
  if (puzzle.cipher === "vigenere") $("#vigenereKey").value = puzzle.config.key;
  if (puzzle.cipher === "rotor") {
    puzzle.config.offsets.forEach((value, index) => {
      $(`#rotor${index}`).value = String(value);
    });
  }
  $("#modeSelect").value = "decrypt";
  $("#textInput").value = puzzle.ciphertext;
  switchView("workbench");
  renderWorkbench();
  $("#textInput").focus();
}

function handleSubmit(event) {
  const form = event.target.closest("[data-answer-form]");
  if (!form) return;
  event.preventDefault();
  const puzzle = PUZZLES.find((item) => item.id === form.dataset.answerForm);
  if (!puzzle) return;
  const input = form.querySelector("input[type=text]");
  const feedback = form.querySelector(".answer-feedback");
  const value = input ? input.value : "";
  if (!value.trim()) {
    feedback.className = "answer-feedback bad";
    feedback.textContent = "정답을 입력한 뒤 확인을 눌러 주세요.";
    return;
  }
  if (!checkAnswer(value, puzzle.answer)) {
    feedback.className = "answer-feedback bad";
    feedback.textContent = "아직 아닙니다. 열쇠와 처리 방향을 다시 확인해 보세요.";
    input.focus();
    input.select();
    return;
  }
  const daily = form.dataset.dailyForm === "1";
  if (daily) {
    state = solveDaily(state, getToday(), puzzle.id);
    saveState();
    renderDaily();
    renderPuzzles();
    renderHeader();
    updatePuzzleProgress();
    return;
  }
  const already = puzzleSolved(puzzle.id);
  state = solvePuzzle(state, puzzle.id, getToday());
  saveState();
  if (already) {
    feedback.className = "answer-feedback ok";
    feedback.textContent = "정답입니다. 이미 해결한 문제입니다.";
    return;
  }
  feedback.className = "answer-feedback ok";
  feedback.textContent = "정답입니다. 새 해독 기록을 남겼습니다.";
  const card = form.closest(".puzzle-card");
  if (card) {
    card.classList.add("is-solved");
    const badges = card.querySelector(".puzzle-badges");
    if (badges && !badges.querySelector(".badge-solved")) {
      badges.insertAdjacentHTML("beforeend", '<span class="badge badge-solved">해결</span>');
    }
  }
  updatePuzzleProgress();
  renderHeader();
}

function handleDocumentClick(event) {
  const hintButton = event.target.closest(".hint-btn[data-hint]");
  if (hintButton) {
    const scope = hintButton.closest(".puzzle-card, .daily-card");
    const item = scope ? scope.querySelector(`[data-hint-item="${hintButton.dataset.hint}"]`) : null;
    if (item) {
      item.hidden = false;
      hintButton.disabled = true;
      hintButton.textContent = `힌트 ${Number(hintButton.dataset.hint) + 1} · 열림`;
    }
    return;
  }
  const loadButton = event.target.closest("[data-load-puzzle]");
  if (loadButton) {
    loadPuzzle(loadButton.dataset.loadPuzzle);
    return;
  }
  const goButton = event.target.closest("[data-go]");
  if (goButton) switchView(goButton.dataset.go);
}

function wireRecords() {
  const reset = $("#resetBtn");
  if (reset) reset.addEventListener("click", () => { $("#resetConfirm").hidden = false; });
  const no = $("#resetNo");
  if (no) no.addEventListener("click", () => { $("#resetConfirm").hidden = true; });
  const yes = $("#resetYes");
  if (yes) {
    yes.addEventListener("click", () => {
      state = emptyState();
      saveState();
      renderHeader();
      renderPuzzles();
      renderDaily();
      renderRecords();
    });
  }
}

function init() {
  wireWorkbench();
  wireRecords();
  document.addEventListener("submit", handleSubmit);
  document.addEventListener("click", handleDocumentClick);
  renderHeader();
  renderWorkbench();
  renderPuzzles();
  renderDaily();
  renderRecords();
}

init();
