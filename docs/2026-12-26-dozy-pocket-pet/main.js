import {
  STORAGE_KEY,
  createDefaultState,
  loadState,
  serializeState,
  advance,
  feed,
  pat,
  toggleSleep,
  derivePose,
  poseLabel,
  getBubbleText,
  rename,
  setSetting,
  describeNeeds,
} from "./logic.js";
import { createAudioEngine } from "./audio.js";
import { createPetRenderer } from "./render.js";

const $ = (id) => document.getElementById(id);

const app = $("app");
const bubbleEl = $("bubble");
const canvas = $("petCanvas");
const gateBtn = $("gateBtn");
const gateRing = $("gateRing");
const btnSnack = $("btnSnack");
const btnPat = $("btnPat");
const btnSleep = $("btnSleep");
const dialog = $("settingsDialog");
const closeBtn = $("closeSettings");
const nameInput = $("nameInput");
const nameError = $("nameError");
const nameStatus = $("nameStatus");
const saveNameBtn = $("saveName");
const soundToggle = $("soundToggle");
const calmToggle = $("calmToggle");
const needList = $("needList");
const resetBtn = $("resetBtn");
const resetStatus = $("resetStatus");
const liveState = $("liveState");

const RING_LENGTH = 2 * Math.PI * 21;
const HOLD_MS = 1500;

const prefersReduced = (() => {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
})();

const audio = createAudioEngine();
const renderer = createPetRenderer(canvas);

function readStored() {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStored(value) {
  try {
    window.localStorage.setItem(STORAGE_KEY, serializeState(value));
  } catch {
    // 저장소를 쓸 수 없어도 이번 방문 동안은 그대로 동작한다.
  }
}

function clearStored() {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 무시
  }
}

let state = loadState(readStored(), Date.now(), { calm: prefersReduced });
let lastSavedAt = Date.now();
let announceTimer = 0;

audio.setMuted(!state.settings.sound);
audio.setCalm(state.settings.calm);

function persist() {
  writeStored(state);
  lastSavedAt = Date.now();
}

function announce(text) {
  window.clearTimeout(announceTimer);
  liveState.textContent = "";
  announceTimer = window.setTimeout(() => {
    liveState.textContent = text;
  }, 30);
}

function updateNeeds() {
  const items = describeNeeds(state);
  if (needList.children.length !== items.length) {
    needList.textContent = "";
    for (const item of items) {
      const row = document.createElement("div");
      row.className = "need-row";
      row.dataset.key = item.key;
      const label = document.createElement("span");
      label.className = "need-row__label";
      label.textContent = item.label;
      const bar = document.createElement("div");
      bar.className = "need-row__bar";
      bar.setAttribute("aria-hidden", "true");
      bar.appendChild(document.createElement("span"));
      const value = document.createElement("span");
      value.className = "need-row__value";
      row.append(label, bar, value);
      needList.appendChild(row);
    }
  }
  items.forEach((item, index) => {
    const row = needList.children[index];
    const fill = row.querySelector(".need-row__bar > span");
    const value = row.querySelector(".need-row__value");
    if (fill) fill.style.width = `${item.percent}%`;
    if (value) value.textContent = `${item.percent}% · ${item.word}`;
  });
}

function syncUI(now = Date.now()) {
  const pose = derivePose(state, now);
  const bubbleText = getBubbleText(state, now);
  app.classList.toggle("is-night", pose === "sleeping");
  app.classList.toggle("is-calm", Boolean(state.settings.calm));
  if (bubbleEl.textContent !== bubbleText) bubbleEl.textContent = bubbleText;
  const aria = `${poseLabel(pose)} 주머니펫 ${state.name}`;
  if (canvas.getAttribute("aria-label") !== aria) canvas.setAttribute("aria-label", aria);
  const sleepLabel = state.sleeping ? "깨우기" : "재우기";
  if (btnSleep.getAttribute("aria-label") !== sleepLabel) {
    btnSleep.setAttribute("aria-label", sleepLabel);
    btnSleep.setAttribute("title", sleepLabel);
  }
  btnSleep.classList.toggle("is-sleeping", state.sleeping);
  return pose;
}

function bumpBubble() {
  bubbleEl.classList.remove("is-bump");
  void bubbleEl.offsetWidth;
  bubbleEl.classList.add("is-bump");
  window.setTimeout(() => bubbleEl.classList.remove("is-bump"), 320);
}

function pulseButton(button) {
  button.classList.remove("is-tapped");
  void button.offsetWidth;
  button.classList.add("is-tapped");
  window.setTimeout(() => button.classList.remove("is-tapped"), 340);
}

function tick() {
  const now = Date.now();
  state = advance(state, now);
  syncUI(now);
  if (dialog.open) updateNeeds();
  if (now - lastSavedAt > 15000) persist();
}

function handleCare(kind) {
  const now = Date.now();
  audio.unlock();
  const button = kind === "snack" ? btnSnack : kind === "pat" ? btnPat : btnSleep;
  if (kind === "snack") state = feed(state, now);
  else if (kind === "pat") state = pat(state, now);
  else state = toggleSleep(state, now);
  persist();
  syncUI(now);
  if (kind === "snack") audio.play("snack");
  else if (kind === "pat") audio.play("pat");
  else audio.play(state.sleeping ? "sleep" : "wake");
  pulseButton(button);
  bumpBubble();
  if (dialog.open) updateNeeds();
}

btnSnack.addEventListener("click", () => handleCare("snack"));
btnPat.addEventListener("click", () => handleCare("pat"));
btnSleep.addEventListener("click", () => handleCare("sleep"));

document.addEventListener("pointerdown", () => audio.unlock(), { once: true, passive: true });

// --- 부모님 게이트: 길게 누르기 ---
let holding = false;
let holdStart = 0;
let holdRaf = 0;
let holdTimer = 0;

function setRing(progress) {
  const clamped = Math.max(0, Math.min(1, progress));
  gateRing.style.strokeDashoffset = String(RING_LENGTH * (1 - clamped));
}

function endHold() {
  if (!holding) return;
  holding = false;
  window.clearTimeout(holdTimer);
  window.cancelAnimationFrame(holdRaf);
  gateBtn.classList.remove("is-holding");
  setRing(0);
}

function beginHold() {
  if (holding) return;
  holding = true;
  holdStart = performance.now();
  gateBtn.classList.add("is-holding");
  setRing(0);
  const step = (ts) => {
    if (!holding) return;
    const progress = Math.min(1, (ts - holdStart) / HOLD_MS);
    setRing(progress);
    if (progress < 1) holdRaf = window.requestAnimationFrame(step);
  };
  holdRaf = window.requestAnimationFrame(step);
  holdTimer = window.setTimeout(() => {
    endHold();
    openSettings();
  }, HOLD_MS);
}

gateBtn.addEventListener("pointerdown", (event) => {
  if (event.button !== undefined && event.button !== 0) return;
  audio.unlock();
  try {
    gateBtn.setPointerCapture(event.pointerId);
  } catch {
    // 일부 환경에서는 캡처를 지원하지 않을 수 있다.
  }
  beginHold();
});
gateBtn.addEventListener("pointerup", endHold);
gateBtn.addEventListener("pointercancel", endHold);
gateBtn.addEventListener("lostpointercapture", endHold);
gateBtn.addEventListener("contextmenu", (event) => event.preventDefault());
gateBtn.addEventListener("keydown", (event) => {
  if (event.key !== " " && event.key !== "Enter") return;
  event.preventDefault();
  if (event.repeat) return;
  audio.unlock();
  beginHold();
});
gateBtn.addEventListener("keyup", (event) => {
  if (event.key !== " " && event.key !== "Enter") return;
  event.preventDefault();
  endHold();
});
gateBtn.addEventListener("blur", endHold);

// --- 부모님 설정 ---
let resetArmed = false;
let resetTimer = 0;

function disarmReset() {
  resetArmed = false;
  window.clearTimeout(resetTimer);
  resetBtn.classList.remove("is-armed");
  resetBtn.textContent = "모두 지우고 처음으로";
}

function fillSettingsForm() {
  nameInput.value = state.name;
  nameInput.removeAttribute("aria-invalid");
  nameError.hidden = true;
  nameError.textContent = "";
  nameStatus.textContent = "";
  resetStatus.textContent = "";
  soundToggle.setAttribute("aria-checked", String(state.settings.sound));
  calmToggle.setAttribute("aria-checked", String(state.settings.calm));
  disarmReset();
  updateNeeds();
}

function openSettings() {
  fillSettingsForm();
  if (!dialog.open) {
    if (typeof dialog.showModal === "function") {
      try {
        dialog.showModal();
      } catch {
        dialog.setAttribute("open", "");
      }
    } else {
      dialog.setAttribute("open", "");
    }
  }
  audio.play("chime");
}

function closeSettings() {
  disarmReset();
  if (dialog.open && typeof dialog.close === "function") dialog.close();
  else dialog.removeAttribute("open");
}

function handleSaveName() {
  const result = rename(state, nameInput.value, Date.now());
  if (!result.ok) {
    nameInput.setAttribute("aria-invalid", "true");
    nameError.textContent = result.error;
    nameError.hidden = false;
    nameStatus.textContent = "";
    nameInput.focus();
    return;
  }
  state = result.state;
  nameInput.value = state.name;
  nameInput.removeAttribute("aria-invalid");
  nameError.hidden = true;
  nameError.textContent = "";
  nameStatus.textContent = "새 이름을 저장했어요.";
  persist();
  syncUI();
  audio.unlock();
  audio.play("chime");
}

function handleToggle(key) {
  state = setSetting(state, key, !state.settings[key]);
  persist();
  audio.unlock();
  audio.setMuted(!state.settings.sound);
  audio.setCalm(state.settings.calm);
  soundToggle.setAttribute("aria-checked", String(state.settings.sound));
  calmToggle.setAttribute("aria-checked", String(state.settings.calm));
  syncUI();
  if (state.settings.sound) audio.play(key === "sound" ? "chime" : "toggle");
}

function handleResetClick() {
  if (!resetArmed) {
    resetArmed = true;
    resetBtn.classList.add("is-armed");
    resetBtn.textContent = "정말 지울까요? 한 번 더 누르세요";
    resetStatus.textContent = "한 번 더 누르면 이름과 기록이 모두 지워져요.";
    window.clearTimeout(resetTimer);
    resetTimer = window.setTimeout(disarmReset, 6000);
    return;
  }
  disarmReset();
  clearStored();
  state = createDefaultState(Date.now(), { calm: prefersReduced });
  audio.setMuted(!state.settings.sound);
  audio.setCalm(state.settings.calm);
  persist();
  syncUI();
  fillSettingsForm();
  resetStatus.textContent = "새 주머니펫으로 다시 시작했어요.";
  announce("새 주머니펫으로 다시 시작했어요.");
}

closeBtn.addEventListener("click", closeSettings);
dialog.addEventListener("close", disarmReset);
dialog.addEventListener("cancel", disarmReset);
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) closeSettings();
});

saveNameBtn.addEventListener("click", handleSaveName);
nameInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    handleSaveName();
  }
});
nameInput.addEventListener("input", () => {
  nameInput.removeAttribute("aria-invalid");
  nameError.hidden = true;
  nameError.textContent = "";
  nameStatus.textContent = "";
});
soundToggle.addEventListener("click", () => handleToggle("sound"));
calmToggle.addEventListener("click", () => handleToggle("calm"));
resetBtn.addEventListener("click", handleResetClick);

// --- 시간 흐름과 저장 ---
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    persist();
  } else {
    const now = Date.now();
    state = advance(state, now);
    syncUI(now);
    if (dialog.open) updateNeeds();
  }
});
window.addEventListener("pagehide", persist);
window.setInterval(tick, 500);

// --- 첫 화면과 애니메이션 ---
syncUI();
renderer.draw(state, derivePose(state, Date.now()), Date.now(), 0);

function frame(ts) {
  const now = Date.now();
  renderer.draw(state, derivePose(state, now), now, ts / 1000);
  window.requestAnimationFrame(frame);
}
window.requestAnimationFrame(frame);
