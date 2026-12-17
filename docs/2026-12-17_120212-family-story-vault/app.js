import { DECKS, findDeck } from "./questions.js";
import {
  formatDuration,
  formatKoreanDate,
  validateNote,
  questionStep,
  answeredQuestionIds,
  sortEntriesDesc
} from "./logic.js";
import { getAllEntries, putEntry, makeId } from "./store.js";
import { initLibrary, renderLibrary } from "./library.js";
import { initPrint, renderPrint } from "./print.js";

const state = {
  entries: [],
  deckId: DECKS[0].id,
  qIndex: Object.fromEntries(DECKS.map((deck) => [deck.id, 0]))
};

const el = (id) => document.getElementById(id);
const deckPicker = el("deckPicker");
const themeLabel = el("themeLabel");
const questionText = el("questionText");
const deckIntro = el("deckIntro");
const questionCounter = el("questionCounter");
const answeredLabel = el("answeredLabel");
const timerEl = el("timer");
const recStatus = el("recStatus");
const recDot = el("recDot");
const recBtn = el("recBtn");
const pauseBtn = el("pauseBtn");
const stopBtn = el("stopBtn");
const noteInput = el("noteInput");
const noteCount = el("noteCount");
const lastSaved = el("lastSaved");
const lastSavedText = el("lastSavedText");
const tabCount = el("tabCount");

let toastTimer = null;
let recording = null;

function showToast(message) {
  const toast = el("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 3200);
}

function currentDeck() {
  return findDeck(state.deckId);
}

function currentQuestion() {
  const deck = currentDeck();
  const index = state.qIndex[deck.id] || 0;
  return { deck, question: deck.questions[index], index };
}

function renderDeckPicker() {
  const answered = answeredQuestionIds(state.entries);
  deckPicker.textContent = "";
  for (const deck of DECKS) {
    const count = deck.questions.filter((q) => answered.has(q.id)).length;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "deck-chip";
    button.dataset.deckId = deck.id;
    button.setAttribute("aria-pressed", String(deck.id === state.deckId));
    button.textContent = `${deck.label} ${count}/${deck.questions.length}`;
    button.addEventListener("click", () => {
      if (recording) {
        showToast("녹음을 마친 뒤 질문을 바꿀 수 있습니다.");
        return;
      }
      state.deckId = deck.id;
      renderDeckPicker();
      renderQuestion();
    });
    deckPicker.append(button);
  }
}

function renderQuestion() {
  const { deck, question, index } = currentQuestion();
  themeLabel.textContent = deck.label;
  questionText.textContent = question.text;
  deckIntro.textContent = deck.intro;
  questionCounter.textContent = `${index + 1} / ${deck.questions.length}`;
  const answers = state.entries.filter((entry) => entry.questionId === question.id).length;
  answeredLabel.textContent = answers > 0 ? `답변 ${answers}개 저장됨` : "아직 답변 없음";
}

function renderTabCount() {
  tabCount.textContent = String(state.entries.length);
}

function renderAll() {
  renderTabCount();
  renderDeckPicker();
  renderQuestion();
  renderLibrary(state.entries);
  renderPrint(state.entries);
}

async function refreshData() {
  try {
    state.entries = sortEntriesDesc(await getAllEntries());
    renderAll();
  } catch (error) {
    showToast(error.message || "기록을 불러오지 못했습니다.");
  }
}

function switchTab(name) {
  for (const tab of document.querySelectorAll("[role=tab]")) {
    const selected = tab.dataset.tab === name;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
  }
  for (const panel of document.querySelectorAll(".panel")) {
    panel.hidden = panel.id !== `panel-${name}`;
  }
  if (name === "library") renderLibrary(state.entries);
  if (name === "print") renderPrint(state.entries);
  window.scrollTo(0, 0);
  const selectedTab = document.getElementById(`tab-${name}`);
  if (selectedTab) selectedTab.focus({ preventScroll: true });
}

function bindTabs() {
  const tabs = [...document.querySelectorAll("[role=tab]")];
  tabs.forEach((tab) => {
    tab.addEventListener("click", () => switchTab(tab.dataset.tab));
    tab.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      event.preventDefault();
      const index = tabs.indexOf(tab);
      const next = event.key === "ArrowRight"
        ? (index + 1) % tabs.length
        : (index - 1 + tabs.length) % tabs.length;
      tabs[next].focus();
      switchTab(tabs[next].dataset.tab);
    });
  });
}

function bindQuestionNav() {
  el("prevQuestion").addEventListener("click", () => {
    if (recording) return showToast("녹음을 마친 뒤 질문을 바꿀 수 있습니다.");
    const deck = currentDeck();
    state.qIndex[deck.id] = questionStep(state.qIndex[deck.id] || 0, deck.questions.length, -1);
    renderQuestion();
  });
  el("nextQuestion").addEventListener("click", () => {
    if (recording) return showToast("녹음을 마친 뒤 질문을 바꿀 수 있습니다.");
    const deck = currentDeck();
    state.qIndex[deck.id] = questionStep(state.qIndex[deck.id] || 0, deck.questions.length, 1);
    renderQuestion();
  });
}

function setRecordingUi(active, paused = false) {
  recBtn.hidden = active;
  pauseBtn.hidden = !active;
  stopBtn.hidden = !active;
  recDot.hidden = !active || paused;
  pauseBtn.textContent = paused ? "계속 녹음" : "일시정지";
  if (!active) recDot.hidden = true;
}

function elapsedMs() {
  if (!recording) return 0;
  const base = recording.paused
    ? recording.pausedAt - recording.startedAt
    : Date.now() - recording.startedAt;
  return Math.max(0, base - recording.pausedTotal);
}

function updateTimer() {
  timerEl.textContent = formatDuration(elapsedMs());
}

function stopTracks() {
  if (recording && recording.stream) {
    for (const track of recording.stream.getTracks()) track.stop();
  }
}

function recorderErrorMessage(error) {
  const name = error && error.name;
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "마이크 권한이 거부되었습니다. 주소창의 권한 설정을 확인해 주세요.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "사용할 수 있는 마이크를 찾지 못했습니다.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "마이크를 다른 앱이 사용 중인 것 같습니다.";
  }
  return "녹음을 시작하지 못했습니다. 마이크 연결을 확인해 주세요.";
}

function pickMimeType() {
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus"
  ];
  const recorder = globalThis.MediaRecorder;
  if (!recorder || typeof recorder.isTypeSupported !== "function") return "";
  return candidates.find((type) => recorder.isTypeSupported(type)) || "";
}

async function startRecording() {
  if (recording) return;
  if (
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== "function" ||
    typeof globalThis.MediaRecorder !== "function"
  ) {
    recStatus.textContent = "이 환경에서는 녹음을 지원하지 않습니다. HTTPS나 localhost에서 열거나 메모로 남겨 주세요.";
    recStatus.className = "rec-status error";
    return;
  }

  recBtn.disabled = true;
  recStatus.textContent = "마이크를 준비하는 중입니다…";
  recStatus.className = "rec-status";
  const { deck, question } = currentQuestion();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mimeType = pickMimeType();
    const recorder = mimeType
      ? new MediaRecorder(stream, { mimeType })
      : new MediaRecorder(stream);
    const chunks = [];
    recording = {
      recorder,
      stream,
      chunks,
      mimeType: mimeType || recorder.mimeType || "audio/webm",
      startedAt: Date.now(),
      pausedAt: 0,
      pausedTotal: 0,
      paused: false,
      timerId: 0,
      deckId: deck.id,
      themeLabel: deck.label,
      questionId: question.id,
      questionText: question.text
    };
    recorder.addEventListener("dataavailable", (event) => {
      if (event.data && event.data.size > 0) chunks.push(event.data);
    });
    recorder.addEventListener("error", () => {
      recStatus.textContent = "녹음 중 문제가 생겼습니다. 다시 시도해 주세요.";
      recStatus.className = "rec-status error";
    });
    recorder.addEventListener("stop", finalizeRecording);
    recorder.start(250);
    timerEl.textContent = "0:00";
    recStatus.textContent = "녹음 중입니다. 천천히 이야기해 주세요.";
    recStatus.className = "rec-status";
    setRecordingUi(true, false);
    recording.timerId = setInterval(updateTimer, 250);
  } catch (error) {
    recording = null;
    setRecordingUi(false);
    timerEl.textContent = "0:00";
    if (stream) for (const track of stream.getTracks()) track.stop();
    recStatus.textContent = recorderErrorMessage(error);
    recStatus.className = "rec-status error";
  } finally {
    recBtn.disabled = false;
  }
}

async function finalizeRecording() {
  if (!recording) return;
  const session = recording;
  clearInterval(session.timerId);
  const duration = elapsedMs();
  const blob = new Blob(session.chunks, { type: session.mimeType });
  recording = null;
  setRecordingUi(false);
  stopTracks();
  timerEl.textContent = "0:00";
  recBtn.disabled = true;

  if (blob.size === 0) {
    recBtn.disabled = false;
    recStatus.textContent = "녹음된 소리가 없습니다. 조금 더 길게 녹음해 주세요.";
    recStatus.className = "rec-status error";
    return;
  }

  const note = noteInput.value.trim().slice(0, 1000);
  const entry = {
    id: makeId(),
    themeId: session.deckId,
    themeLabel: session.themeLabel,
    questionId: session.questionId,
    questionText: session.questionText,
    createdAt: new Date().toISOString(),
    durationMs: duration,
    note,
    tags: [],
    audio: blob
  };

  try {
    await putEntry(entry);
    noteInput.value = "";
    noteCount.textContent = "0 / 1000";
    recStatus.textContent = "저장되었습니다. 보관소에서 다시 들을 수 있습니다.";
    recStatus.className = "rec-status ok";
    lastSavedText.textContent = `${session.questionText} · ${formatKoreanDate(entry.createdAt)} · ${formatDuration(duration)}`;
    lastSaved.hidden = false;
    await refreshData();
  } catch (error) {
    recStatus.textContent = error.message || "녹음을 저장하지 못했습니다.";
    recStatus.className = "rec-status error";
  } finally {
    recBtn.disabled = false;
  }
}

function bindRecorder() {
  recBtn.addEventListener("click", () => {
    startRecording();
  });
  pauseBtn.addEventListener("click", () => {
    if (!recording) return;
    if (!recording.paused) {
      try {
        recording.recorder.pause();
      } catch {
        showToast("일시정지하지 못했습니다.");
        return;
      }
      recording.paused = true;
      recording.pausedAt = Date.now();
      setRecordingUi(true, true);
      recStatus.textContent = "일시정지되었습니다.";
      updateTimer();
    } else {
      try {
        recording.recorder.resume();
      } catch {
        showToast("녹음을 다시 시작하지 못했습니다.");
        return;
      }
      recording.pausedTotal += Date.now() - recording.pausedAt;
      recording.pausedAt = 0;
      recording.paused = false;
      setRecordingUi(true, false);
      recStatus.textContent = "녹음 중입니다. 천천히 이야기해 주세요.";
      updateTimer();
    }
  });
  stopBtn.addEventListener("click", () => {
    if (!recording) return;
    stopBtn.disabled = true;
    recStatus.textContent = "저장하는 중입니다…";
    try {
      recording.recorder.stop();
    } catch {
      recStatus.textContent = "녹음을 마치지 못했습니다. 다시 시도해 주세요.";
      recStatus.className = "rec-status error";
    } finally {
      stopBtn.disabled = false;
    }
  });
}

async function saveNoteOnly() {
  const result = validateNote(noteInput.value);
  if (!result.ok) {
    showToast(result.message);
    noteInput.focus();
    return;
  }
  const { deck, question } = currentQuestion();
  const entry = {
    id: makeId(),
    themeId: deck.id,
    themeLabel: deck.label,
    questionId: question.id,
    questionText: question.text,
    createdAt: new Date().toISOString(),
    durationMs: 0,
    note: result.value,
    tags: [],
    audio: null
  };
  try {
    await putEntry(entry);
    noteInput.value = "";
    noteCount.textContent = "0 / 1000";
    lastSavedText.textContent = `메모 · ${question.text} · ${formatKoreanDate(entry.createdAt)}`;
    lastSaved.hidden = false;
    showToast("메모를 보관소에 저장했습니다.");
    await refreshData();
  } catch (error) {
    showToast(error.message || "메모를 저장하지 못했습니다.");
  }
}

function bindNote() {
  noteInput.addEventListener("input", () => {
    noteCount.textContent = `${noteInput.value.length} / 1000`;
  });
  el("saveNoteBtn").addEventListener("click", saveNoteOnly);
  el("goLibrary").addEventListener("click", () => switchTab("library"));
  el("emptyGoInterview").addEventListener("click", () => switchTab("interview"));
  el("printGoInterview").addEventListener("click", () => switchTab("interview"));
}

async function boot() {
  bindTabs();
  bindQuestionNav();
  bindRecorder();
  bindNote();
  const api = {
    getEntries: () => state.entries,
    refresh: refreshData,
    showToast,
    switchTab
  };
  initLibrary(api);
  initPrint(api);
  renderDeckPicker();
  renderQuestion();
  await refreshData();
}

boot();
