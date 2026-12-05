import {
  DEFAULT_SETTINGS,
  KEYS,
  RANGES,
  computeAccuracy,
  computeBest,
  computeStreak,
  countSessionsOn,
  emptyHistory,
  formatSettings,
  generateSequence,
  keyboardKeys,
  midiForKeyCode,
  parseHistory,
  pitchName,
  recordSession,
  scoreGrade,
  todayKey,
  validateDuration,
} from "./logic.js";
import { renderStaff } from "./staff.js";
import { getSoundEnabled, playMidi, primeAudio, setSoundEnabled } from "./audio.js";

const STORAGE_KEY = "bopyo-run.history.v1";
const PREVIEW = 4;
const $ = (id) => document.getElementById(id);

const dom = {
  practice: $("practice"),
  timeValue: $("timeValue"),
  accuracyValue: $("accuracyValue"),
  comboValue: $("comboValue"),
  staff: $("staff"),
  feedback: $("feedback"),
  progressLabel: $("progressLabel"),
  soundToggle: $("soundToggle"),
  keyboard: $("keyboard"),
  todayCount: $("todayCount"),
  startBtn: $("startBtn"),
  stopBtn: $("stopBtn"),
  errorBox: $("errorBox"),
  settingsForm: $("settingsForm"),
  rangeSelect: $("rangeSelect"),
  keySelect: $("keySelect"),
  ledgerCheck: $("ledgerCheck"),
  durationInput: $("durationInput"),
  durationHint: $("durationHint"),
  applyBtn: $("applyBtn"),
  streakValue: $("streakValue"),
  bestValue: $("bestValue"),
  bestMeta: $("bestMeta"),
  emptyRecords: $("emptyRecords"),
  historyList: $("historyList"),
  clearBtn: $("clearBtn"),
  result: $("result"),
  resultAccuracy: $("resultAccuracy"),
  resultGrade: $("resultGrade"),
  resultCorrect: $("resultCorrect"),
  resultWrong: $("resultWrong"),
  resultCombo: $("resultCombo"),
  resultNote: $("resultNote"),
  retryBtn: $("retryBtn"),
};

const state = {
  settings: { ...DEFAULT_SETTINGS },
  mode: "idle",
  sequence: [],
  index: 0,
  correct: 0,
  wrong: 0,
  combo: 0,
  maxCombo: 0,
  duration: DEFAULT_SETTINGS.duration,
  endsAt: 0,
  timerId: null,
  history: emptyHistory(),
  sound: getSoundEnabled(),
};

function setFeedback(text, tone) {
  dom.feedback.textContent = text;
  dom.feedback.className = "feedback" + (tone ? ` is-${tone}` : "");
}

function showError(message) {
  dom.errorBox.textContent = message;
  dom.errorBox.hidden = false;
}

function hideError() {
  dom.errorBox.hidden = true;
  dom.errorBox.textContent = "";
}

function setSoundButton() {
  dom.soundToggle.textContent = state.sound ? "소리 켜짐" : "소리 꺼짐";
  dom.soundToggle.setAttribute("aria-pressed", String(state.sound));
  setSoundEnabled(state.sound);
}

function fillSelect(select, entries, current) {
  select.replaceChildren();
  for (const [value, label] of entries) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    select.append(option);
  }
  select.value = current;
}

function populateSettings() {
  fillSelect(
    dom.rangeSelect,
    Object.entries(RANGES).map(([id, range]) => [id, range.labelKo]),
    state.settings.range
  );
  fillSelect(
    dom.keySelect,
    Object.entries(KEYS).map(([id, key]) => [id, key.labelKo]),
    state.settings.key
  );
  dom.ledgerCheck.checked = state.settings.ledger;
  dom.durationInput.value = String(state.settings.duration);
}

function readForm() {
  const duration = validateDuration(dom.durationInput.value);
  if (!duration.ok) return { ok: false, message: duration.message };
  const range = RANGES[dom.rangeSelect.value] ? dom.rangeSelect.value : "middle";
  const key = KEYS[dom.keySelect.value] ? dom.keySelect.value : "C";
  return {
    ok: true,
    settings: {
      range,
      key,
      ledger: dom.ledgerCheck.checked,
      duration: duration.value,
    },
  };
}

function setFormDisabled(disabled) {
  for (const node of [
    dom.rangeSelect,
    dom.keySelect,
    dom.ledgerCheck,
    dom.durationInput,
    dom.applyBtn,
  ]) {
    node.disabled = disabled;
  }
}

function loadHistory() {
  try {
    state.history = parseHistory(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    state.history = emptyHistory();
  }
}

function saveHistory() {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ sessions: state.history.sessions, best: state.history.best })
    );
  } catch {
    // Private mode or a full quota should never stop the practice.
  }
}

function renderHistory() {
  const today = todayKey();
  const todayCount = countSessionsOn(state.history.sessions, today);
  const streak = computeStreak(state.history.sessions.map((s) => s.date), today);
  const best = state.history.best || computeBest(state.history.sessions);
  dom.todayCount.textContent = `오늘 연습 ${todayCount}회`;
  dom.streakValue.textContent = `${streak}일`;
  dom.bestValue.textContent = best ? `${best.accuracy}%` : "—";
  dom.bestMeta.textContent = best
    ? `${best.date} · ${best.correct}개 정답 / ${best.wrong}개 오답`
    : "";
  dom.emptyRecords.hidden = state.history.sessions.length > 0;
  dom.clearBtn.disabled = state.history.sessions.length === 0;
  dom.historyList.replaceChildren();

  for (const session of state.history.sessions.slice(0, 5)) {
    const li = document.createElement("li");
    const when = document.createElement("span");
    when.className = "when";
    when.textContent = session.date.slice(5).replace("-", ".");
    const right = document.createElement("span");
    const score = document.createElement("span");
    score.className = "score";
    score.textContent = `${session.accuracy}%`;
    const detail = document.createElement("span");
    detail.className = "detail";
    detail.textContent = ` · ${session.correct}정답 ${session.wrong}오답`;
    right.append(score, detail);
    li.append(when, right);
    dom.historyList.append(li);
  }
}

function buildKeyboard() {
  const range = RANGES[state.settings.range] || RANGES.middle;
  const keyDef = KEYS[state.settings.key] || KEYS.C;
  const prefer = keyDef.flats.length ? "flat" : "sharp";
  const { keys, whiteCount } = keyboardKeys(range.base, 2, prefer);
  dom.keyboard.replaceChildren();

  for (const key of keys) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `key ${key.isBlack ? "key-black" : "key-white"}`;
    button.dataset.midi = String(key.midi);
    button.setAttribute(
      "aria-label",
      `${key.name} 건반${key.label ? `, 컴퓨터 키 ${key.label}` : ""}`
    );
    if (key.isBlack) {
      button.style.left = `${(key.whiteCountBefore / whiteCount) * 100}%`;
    }
    const name = document.createElement("span");
    name.className = "key-name";
    name.textContent = key.name;
    button.append(name);
    if (key.label) {
      const shortcut = document.createElement("span");
      shortcut.className = "key-shortcut";
      shortcut.textContent = key.label;
      button.append(shortcut);
    }
    button.addEventListener("click", () => handlePress(key.midi));
    dom.keyboard.append(button);
  }
}

function updateHud() {
  const remaining =
    state.mode === "running"
      ? Math.max(0, Math.ceil((state.endsAt - Date.now()) / 1000))
      : state.mode === "done"
        ? 0
        : state.duration;
  dom.timeValue.textContent = String(remaining);
  const attempts = state.correct + state.wrong;
  dom.accuracyValue.textContent = attempts
    ? String(computeAccuracy(state.correct, state.wrong))
    : "—";
  dom.comboValue.textContent = String(state.combo);
}

function updateProgress() {
  if (state.mode === "running") {
    dom.progressLabel.textContent = `현재 ${state.index + 1}번째 음`;
  } else if (state.mode === "done") {
    dom.progressLabel.textContent = `${state.correct}개 정답 기록`;
  } else {
    dom.progressLabel.textContent = "0 / 0 음";
  }
}

function renderBoard() {
  renderStaff(dom.staff, {
    sequence: state.sequence,
    index: state.index,
    settings: state.settings,
    mode: state.mode,
  });
}

function appendMoreNotes() {
  if (state.index < state.sequence.length - PREVIEW) return;
  state.sequence.push(...generateSequence(state.settings, 200));
}

function handlePress(midi) {
  playMidi(midi);
  if (state.mode !== "running") {
    if (state.mode === "idle") {
      setFeedback(`${pitchName(midi)} 소리 · 연습 시작을 누르면 채점해요.`);
    }
    return;
  }

  const current = state.sequence[state.index];
  if (!current) {
    finishSprint("done");
    return;
  }

  if (midi === current.midi) {
    state.correct++;
    state.combo++;
    state.maxCombo = Math.max(state.maxCombo, state.combo);
    state.index++;
    appendMoreNotes();
    setFeedback(state.combo > 1 ? `정답! ${state.combo}콤보` : "정답!", "good");
    updateHud();
    updateProgress();
    renderBoard();
  } else {
    state.wrong++;
    state.combo = 0;
    setFeedback("다시! 화면의 음을 천천히 읽어 보세요.", "wrong");
    updateHud();
  }
}

function tick() {
  if (state.mode !== "running") return;
  updateHud();
  if (state.endsAt - Date.now() <= 0) finishSprint("time");
}

function startSprint() {
  primeAudio();
  const form = readForm();
  if (!form.ok) {
    showError(form.message);
    setFeedback(form.message, "wrong");
    dom.durationInput.focus();
    return;
  }
  hideError();
  state.settings = form.settings;
  state.duration = form.settings.duration;
  state.sequence = generateSequence(state.settings, 300);
  if (!state.sequence.length) {
    showError("이 설정으로는 출제할 음이 없어요. 음역이나 덧줄 설정을 바꿔 주세요.");
    return;
  }
  state.mode = "running";
  state.index = 0;
  state.correct = 0;
  state.wrong = 0;
  state.combo = 0;
  state.maxCombo = 0;
  state.endsAt = Date.now() + state.duration * 1000;
  dom.result.hidden = true;
  dom.startBtn.hidden = true;
  dom.stopBtn.hidden = false;
  clearInterval(state.timerId);
  state.timerId = window.setInterval(tick, 200);
  setFormDisabled(true);
  buildKeyboard();
  setFeedback("첫 음을 읽고 건반을 눌러 주세요.");
  updateHud();
  updateProgress();
  renderBoard();
}

function finishSprint(reason) {
  if (state.mode !== "running") return;
  clearInterval(state.timerId);
  state.timerId = null;
  state.mode = "done";

  const attempts = state.correct + state.wrong;
  const accuracy = computeAccuracy(state.correct, state.wrong);
  let newBest = false;

  if (attempts > 0) {
    const previousBest = computeBest(state.history.sessions);
    newBest = !previousBest || accuracy > previousBest.accuracy;
    const session = {
      date: todayKey(),
      accuracy,
      correct: state.correct,
      wrong: state.wrong,
      duration: state.duration,
      maxCombo: state.maxCombo,
      settings: {
        range: state.settings.range,
        key: state.settings.key,
        ledger: state.settings.ledger,
      },
    };
    state.history = recordSession(state.history, session, todayKey());
    saveHistory();
    renderHistory();
  }

  dom.resultAccuracy.textContent = `${accuracy}%`;
  dom.resultGrade.textContent = attempts ? scoreGrade(accuracy) : "기록이 없어요";
  dom.resultCorrect.textContent = String(state.correct);
  dom.resultWrong.textContent = String(state.wrong);
  dom.resultCombo.textContent = String(state.maxCombo);
  dom.resultNote.textContent =
    attempts === 0
      ? "시도한 음이 없어 기록을 남기지 않았어요."
      : newBest
        ? "새 최고 정확도예요. 기록 카드에서 확인해 보세요."
        : `${formatSettings(state.settings)} 설정으로 기록했어요.`;
  dom.result.hidden = false;
  dom.startBtn.hidden = false;
  dom.stopBtn.hidden = true;
  setFormDisabled(false);
  setFeedback(
    reason === "time"
      ? "시간 종료! 결과를 확인해 보세요."
      : "연습을 마쳤어요. 결과를 확인해 보세요."
  );
  updateHud();
  updateProgress();
  state.sequence = [];
  state.index = 0;
  renderBoard();
  try {
    dom.result.scrollIntoView({ behavior: "smooth", block: "nearest" });
  } catch {
    // Older browsers can ignore smooth scrolling.
  }
}

function applySettings(event) {
  if (event) event.preventDefault();
  if (state.mode === "running") {
    showError("연습 중에는 설정을 바꿀 수 없어요. 그만두기 후 다시 시도해 주세요.");
    return;
  }
  const form = readForm();
  if (!form.ok) {
    showError(form.message);
    setFeedback(form.message, "wrong");
    dom.durationInput.focus();
    return;
  }
  hideError();
  state.settings = form.settings;
  state.duration = form.settings.duration;
  state.mode = "idle";
  state.sequence = [];
  state.index = 0;
  state.correct = 0;
  state.wrong = 0;
  state.combo = 0;
  state.maxCombo = 0;
  dom.result.hidden = true;
  dom.startBtn.hidden = false;
  dom.stopBtn.hidden = true;
  setFormDisabled(false);
  buildKeyboard();
  updateHud();
  updateProgress();
  renderBoard();
  setFeedback("설정을 적용했어요. 연습 시작을 눌러 주세요.");
}

function clearRecords() {
  if (!state.history.sessions.length) return;
  if (!window.confirm("모든 연습 기록을 지울까요? 되돌릴 수 없어요.")) return;
  state.history = emptyHistory();
  saveHistory();
  renderHistory();
  setFeedback("기록을 지웠어요. 오늘부터 다시 쌓아 볼까요?");
}

function handleDurationInput() {
  const result = validateDuration(dom.durationInput.value);
  if (result.ok) {
    dom.durationHint.textContent = "15초에서 180초 사이로 입력하세요.";
    dom.durationHint.classList.remove("is-error");
  } else {
    dom.durationHint.textContent = result.message;
    dom.durationHint.classList.add("is-error");
  }
}

function handleComputerKey(event) {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target;
  if (target && (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA")) {
    return;
  }
  if (target && target.isContentEditable) return;
  const range = RANGES[state.settings.range] || RANGES.middle;
  const midi = midiForKeyCode(event.code, range.base);
  if (midi === null) return;
  event.preventDefault();
  handlePress(midi);
}

function init() {
  loadHistory();
  populateSettings();
  setSoundButton();
  buildKeyboard();
  renderHistory();
  renderBoard();
  updateHud();
  updateProgress();
  setFeedback("준비되면 연습 시작을 눌러 주세요.");

  dom.startBtn.addEventListener("click", startSprint);
  dom.stopBtn.addEventListener("click", () => finishSprint("stop"));
  dom.retryBtn.addEventListener("click", startSprint);
  dom.soundToggle.addEventListener("click", () => {
    state.sound = !state.sound;
    setSoundButton();
  });
  dom.settingsForm.addEventListener("submit", applySettings);
  dom.durationInput.addEventListener("input", handleDurationInput);
  dom.clearBtn.addEventListener("click", clearRecords);
  window.addEventListener("keydown", handleComputerKey);
}

init();
