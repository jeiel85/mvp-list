import {
  createDefaultState, toISODate, formatClockParts, formatDateLabel,
  dimLevel, pixelShiftAt, sortCountdowns, daysUntil, formatCountdown,
  countdownTone, formatDateShort, choreProgress, addChore, toggleChore,
  removeChore, clearDoneChores, setMeal, setHouseholdName, setNote,
  addCountdown, removeCountdown, serializeState, parseImportedState,
  normalizeState, MEAL_SLOTS, MEAL_LABELS, MAX_PHOTOS,
} from "./logic.js";

const STORAGE_KEY = "salimpan-dashboard-v1";
const $ = (selector, root = document) => root.querySelector(selector);

const ui = {
  setup: false,
  photoIndex: 0,
  shiftIndex: 0,
  resetArmed: false,
  resetTimer: null,
  toastTimer: null,
  slideshowTimer: null,
  noteTimer: null,
};

let state = loadState();
let lastDateKey = toISODate(new Date());

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    return normalizeState(JSON.parse(raw));
  } catch {
    return createDefaultState();
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

function commit(nextState) {
  state = nextState;
  if (!saveState()) {
    toast("저장 공간이 부족해요. 사진 수를 줄여 주세요.", true);
    return false;
  }
  return true;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setText(selector, value) {
  const node = $(selector);
  if (node) node.textContent = value;
}

function setError(selector, message) {
  const node = $(selector);
  if (node) node.textContent = message;
}

function toast(message, isError = false) {
  const node = $("#toast");
  if (!node) return;
  node.textContent = message;
  node.classList.toggle("is-error", isError);
  node.classList.add("is-visible");
  clearTimeout(ui.toastTimer);
  ui.toastTimer = setTimeout(() => node.classList.remove("is-visible"), 3200);
}

function renderClock() {
  const now = new Date();
  const clock = formatClockParts(now);
  setText("#clockPeriod", clock.period);
  setText("#clockHour", String(clock.hour));
  setText("#clockMinute", clock.minute);
  setText("#clockDate", formatDateLabel(now));
  setText("#mealDateBadge", `${now.getMonth() + 1}월 ${now.getDate()}일`);
  const dateKey = toISODate(now);
  if (dateKey !== lastDateKey) {
    lastDateKey = dateKey;
    renderCountdowns();
  }
}

function applyDim() {
  const overlay = $("#dimOverlay");
  if (!overlay) return;
  const now = new Date();
  const hour = now.getHours() + now.getMinutes() / 60;
  const level = state.settings.nightDim ? dimLevel(hour) : 0;
  overlay.style.opacity = String(level);
  const button = $("#dimButton");
  if (button) button.setAttribute("aria-pressed", String(state.settings.nightDim));
}

function applyShift() {
  const layer = $("#shiftLayer");
  if (!layer) return;
  const point = state.settings.pixelShift ? pixelShiftAt(ui.shiftIndex) : { x: 0, y: 0 };
  layer.style.transform = `translate(${point.x}px, ${point.y}px)`;
}

function renderHousehold() {
  setText("#householdName", state.householdName);
  const input = $("#householdInput");
  if (input && document.activeElement !== input) input.value = state.householdName;
  document.title = `${state.householdName} · 벽걸이 살림판`;
}

function renderMeals() {
  const list = $("#mealList");
  if (!list) return;
  list.replaceChildren();

  if (ui.setup) {
    for (const slot of MEAL_SLOTS) {
      const row = el("div", "meal-edit-row");
      const label = el("label", "meal-label", MEAL_LABELS[slot]);
      label.htmlFor = `meal-${slot}`;
      const input = document.createElement("input");
      input.id = `meal-${slot}`;
      input.value = state.meals[slot] || "";
      input.maxLength = 200;
      input.placeholder = `${MEAL_LABELS[slot]} 메뉴`;
      input.dataset.mealSlot = slot;
      row.append(label, input);
      list.append(row);
    }
    return;
  }

  const filled = MEAL_SLOTS.some((slot) => state.meals[slot]);
  if (!filled) {
    list.append(el("p", "empty-state", "오늘 식단이 아직 비어 있어요. 설정에서 아침·점심·저녁을 적어 보세요."));
    return;
  }
  for (const slot of MEAL_SLOTS) {
    const row = el("div", "meal-row");
    row.append(el("span", "meal-label", MEAL_LABELS[slot]));
    const value = state.meals[slot] || "아직 없음";
    row.append(el("span", state.meals[slot] ? "meal-value" : "meal-value is-empty", value));
    list.append(row);
  }
}

function renderChores() {
  const list = $("#choreList");
  if (!list) return;
  list.replaceChildren();
  const progress = choreProgress(state.chores);
  setText("#choreProgress", progress.total ? `${progress.label} 완료` : "0/0");
  const bar = $("#choreBar");
  if (bar) bar.style.width = `${progress.percent}%`;

  if (!state.chores.length) {
    list.append(el("li", "empty-state", "오늘 할 집안일이 없어요. 설정에서 하나씩 추가해 보세요."));
    return;
  }

  for (const chore of state.chores) {
    const item = el("li", chore.done ? "chore-item is-done" : "chore-item");
    const label = el("label", "chore-main");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "chore-check";
    checkbox.checked = chore.done;
    checkbox.dataset.choreId = String(chore.id);
    checkbox.setAttribute("aria-label", `${chore.text} 완료 표시`);
    label.append(checkbox, el("span", "chore-text", chore.text));
    item.append(label);
    if (chore.assignee) item.append(el("span", "assignee", chore.assignee));
    if (ui.setup) {
      const remove = el("button", "remove-button", "×");
      remove.type = "button";
      remove.dataset.action = "remove-chore";
      remove.dataset.id = String(chore.id);
      remove.setAttribute("aria-label", `${chore.text} 삭제`);
      item.append(remove);
    }
    list.append(item);
  }
}

function renderCountdowns() {
  const list = $("#countdownList");
  if (!list) return;
  list.replaceChildren();
  const today = toISODate(new Date());
  const items = sortCountdowns(state.countdowns, today);
  setText("#countdownCount", items.length ? `${items.length}개` : "없음");

  if (!items.length) {
    list.append(el("li", "empty-state", "다가오는 기념일이나 약속을 추가해 보세요."));
    return;
  }

  for (const item of items) {
    const days = daysUntil(item.date, today);
    const row = el("li", "countdown-item");
    const copy = el("div", "countdown-copy");
    copy.append(el("span", "countdown-title", item.title));
    copy.append(el("span", "countdown-date", formatDateShort(item.date)));
    const badge = el("span", "dday", formatCountdown(days));
    badge.dataset.tone = countdownTone(days);
    row.append(copy, badge);
    if (ui.setup) {
      const remove = el("button", "remove-button", "×");
      remove.type = "button";
      remove.dataset.action = "remove-countdown";
      remove.dataset.id = String(item.id);
      remove.setAttribute("aria-label", `${item.title} 삭제`);
      row.append(remove);
    }
    list.append(row);
  }
}

function renderNote() {
  const display = $("#noteText");
  if (!display) return;
  display.textContent = state.note || "아직 가족 메모가 없어요. 설정에서 오늘의 메모를 남겨 보세요.";
  display.classList.toggle("is-empty", !state.note);
  const input = $("#noteInput");
  if (input && document.activeElement !== input) input.value = state.note;
  setText("#noteLength", String(state.note.length));
  setText("#noteCount", state.note ? `${state.note.length}자` : "비어 있음");
}

function currentPhoto() {
  if (!state.photos.length) return null;
  const index = ((ui.photoIndex % state.photos.length) + state.photos.length) % state.photos.length;
  return { src: state.photos[index], index };
}

function buildPhotoFallback() {
  const box = el("div", "photo-fallback");
  box.innerHTML = `
    <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <rect x="5" y="9" width="38" height="30" rx="5" fill="none" stroke="currentColor" stroke-width="3"></rect>
      <circle cx="17" cy="20" r="4" fill="currentColor"></circle>
      <path d="M9 34l10-9 7 6 5-4 8 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"></path>
    </svg>
    <strong>사진을 아직 넣지 않았어요</strong>
    <span>설정에서 기기 사진을 고르면 슬라이드쇼가 시작돼요.</span>`;
  return box;
}

function renderPhotos() {
  const stage = $("#photoStage");
  if (!stage) return;
  stage.replaceChildren();
  const count = state.photos.length;
  setText("#photoCount", `${count}장`);
  const current = currentPhoto();

  if (current) {
    const img = document.createElement("img");
    img.src = current.src;
    img.alt = `가족 사진 ${current.index + 1}`;
    img.decoding = "async";
    stage.append(img);
  } else {
    stage.append(buildPhotoFallback());
  }

  const dots = $("#photoDots");
  if (dots) {
    dots.replaceChildren();
    state.photos.forEach((_, index) => {
      dots.append(el("span", current && index === current.index ? "photo-dot is-current" : "photo-dot"));
    });
  }

  const prev = $('[data-action="photo-prev"]');
  const next = $('[data-action="photo-next"]');
  if (prev) prev.disabled = count < 2;
  if (next) next.disabled = count < 2;
}

function renderPhotoManager() {
  const wrap = $("#photoManage");
  if (!wrap) return;
  wrap.replaceChildren();
  if (!state.photos.length) {
    wrap.append(el("p", "field-hint", "아직 추가한 사진이 없어요."));
    return;
  }
  state.photos.forEach((src, index) => {
    const thumb = el("div", "thumb");
    const img = document.createElement("img");
    img.src = src;
    img.alt = `저장된 사진 ${index + 1}`;
    const remove = el("button", "thumb-remove", "×");
    remove.type = "button";
    remove.dataset.action = "remove-photo";
    remove.dataset.id = String(index);
    remove.setAttribute("aria-label", `사진 ${index + 1} 삭제`);
    thumb.append(img, remove);
    wrap.append(thumb);
  });
}

function renderSettings() {
  const dim = $("#nightDimToggle");
  if (dim) dim.checked = state.settings.nightDim;
  const shift = $("#pixelShiftToggle");
  if (shift) shift.checked = state.settings.pixelShift;
  const select = $("#slideshowSeconds");
  if (select) select.value = String(state.settings.slideshowSeconds);
}

function renderAll() {
  document.body.classList.toggle("is-setup", ui.setup);
  const setupPanel = $("#setupPanel");
  const main = $("#main");
  if (setupPanel && main) {
    if (ui.setup) main.prepend(setupPanel);
    else main.append(setupPanel);
    setupPanel.hidden = !ui.setup;
  }
  const setupButton = $("#setupButton");
  if (setupButton) {
    setupButton.textContent = ui.setup ? "설정 닫기" : "설정";
    setupButton.setAttribute("aria-expanded", String(ui.setup));
    setupButton.classList.toggle("is-active", ui.setup);
  }
  renderHousehold();
  renderMeals();
  renderChores();
  renderCountdowns();
  renderNote();
  renderPhotos();
  renderPhotoManager();
  renderSettings();
  renderClock();
  applyDim();
  applyShift();
}

function toggleSetup() {
  ui.setup = !ui.setup;
  if (!ui.setup) {
    clearTimeout(ui.noteTimer);
    commit(state);
  } else {
    toast("설정 모드예요. 식단·집안일·메모를 바로 고칠 수 있어요.");
  }
  renderAll();
}

function toggleDim() {
  state = { ...state, settings: { ...state.settings, nightDim: !state.settings.nightDim } };
  commit(state);
  renderSettings();
  applyDim();
  toast(state.settings.nightDim ? "밤 자동 어둡게를 켰어요." : "밤 자동 어둡게를 껐어요.");
}

function restartSlideshow() {
  clearInterval(ui.slideshowTimer);
  ui.slideshowTimer = null;
  if (state.photos.length < 2) return;
  ui.slideshowTimer = setInterval(() => {
    if (!document.hidden) movePhoto(1);
  }, state.settings.slideshowSeconds * 1000);
}

function movePhoto(delta) {
  if (state.photos.length < 2) return;
  ui.photoIndex = ((ui.photoIndex + delta) % state.photos.length + state.photos.length) % state.photos.length;
  renderPhotos();
  restartSlideshow();
}

function saveHousehold() {
  const input = $("#householdInput");
  if (!input) return;
  const result = setHouseholdName(state, input.value);
  if (!result.ok) {
    setError("#householdError", result.error);
    input.setAttribute("aria-invalid", "true");
    input.focus();
    return;
  }
  setError("#householdError", "");
  input.removeAttribute("aria-invalid");
  commit(result.state);
  renderHousehold();
  toast("가족 이름을 저장했어요.");
}

function handleAddChore() {
  const textInput = $("#choreText");
  const assigneeInput = $("#choreAssignee");
  if (!textInput) return;
  const result = addChore(state, textInput.value, assigneeInput ? assigneeInput.value : "");
  if (!result.ok) {
    setError("#choreError", result.error);
    textInput.setAttribute("aria-invalid", "true");
    textInput.focus();
    return;
  }
  setError("#choreError", "");
  textInput.removeAttribute("aria-invalid");
  commit(result.state);
  textInput.value = "";
  if (assigneeInput) assigneeInput.value = "";
  renderChores();
  textInput.focus();
  toast("집안일을 추가했어요.");
}

function handleAddCountdown() {
  const titleInput = $("#countdownTitle");
  const dateInput = $("#countdownDate");
  if (!titleInput) return;
  const result = addCountdown(state, titleInput.value, dateInput ? dateInput.value : "");
  if (!result.ok) {
    setError("#countdownError", result.error);
    titleInput.setAttribute("aria-invalid", "true");
    titleInput.focus();
    return;
  }
  setError("#countdownError", "");
  titleInput.removeAttribute("aria-invalid");
  commit(result.state);
  titleInput.value = "";
  if (dateInput) dateInput.value = "";
  renderCountdowns();
  titleInput.focus();
  toast("디데이를 추가했어요.");
}

function compressImage(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      try {
        const maxSide = 1000;
        const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
        const width = Math.max(1, Math.round(image.naturalWidth * scale));
        const height = Math.max(1, Math.round(image.naturalHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("canvas unavailable");
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, width, height);
        context.drawImage(image, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.68);
        URL.revokeObjectURL(objectUrl);
        resolve(dataUrl);
      } catch (error) {
        URL.revokeObjectURL(objectUrl);
        reject(error);
      }
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("image load failed"));
    };
    image.src = objectUrl;
  });
}

async function handlePhotoFiles(event) {
  const input = event.target;
  const files = Array.from(input.files || []);
  input.value = "";
  if (!files.length) return;

  const room = MAX_PHOTOS - state.photos.length;
  if (room <= 0) {
    toast(`사진은 ${MAX_PHOTOS}장까지 넣을 수 있어요.`, true);
    return;
  }

  toast("사진을 준비하는 중이에요…");
  const added = [];
  for (const file of files.slice(0, room)) {
    if (!file.type.startsWith("image/")) {
      toast("이미지 파일만 넣을 수 있어요.", true);
      continue;
    }
    if (file.size > 15 * 1024 * 1024) {
      toast("15MB보다 큰 사진은 넣을 수 없어요.", true);
      continue;
    }
    try {
      added.push(await compressImage(file));
    } catch {
      toast("사진을 읽지 못했어요.", true);
    }
  }
  if (!added.length) return;

  const previousPhotos = state.photos;
  const nextPhotos = [...previousPhotos, ...added].slice(0, MAX_PHOTOS);
  state = { ...state, photos: nextPhotos };
  if (!saveState()) {
    state = { ...state, photos: previousPhotos };
    saveState();
    toast("저장 공간이 부족해요. 사진 수를 줄여 주세요.", true);
  } else {
    ui.photoIndex = nextPhotos.length - 1;
    toast(`사진 ${added.length}장을 추가했어요.`);
  }
  renderPhotos();
  renderPhotoManager();
  restartSlideshow();
}

function removePhoto(index) {
  if (!Number.isInteger(index) || index < 0 || index >= state.photos.length) return;
  state = { ...state, photos: state.photos.filter((_, itemIndex) => itemIndex !== index) };
  commit(state);
  ui.photoIndex = 0;
  renderPhotos();
  renderPhotoManager();
  restartSlideshow();
  toast("사진을 삭제했어요.");
}

function clearPhotos() {
  if (!state.photos.length) {
    toast("삭제할 사진이 없어요.");
    return;
  }
  state = { ...state, photos: [] };
  commit(state);
  ui.photoIndex = 0;
  renderPhotos();
  renderPhotoManager();
  restartSlideshow();
  toast("사진을 모두 삭제했어요.");
}

function openPicker(selector) {
  const input = $(selector);
  if (input && input.type === "file") input.click();
}

function exportData() {
  try {
    const blob = new Blob([serializeState(state)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `살림판-백업-${toISODate(new Date())}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast("백업 파일을 내려받았어요.");
  } catch {
    toast("백업 파일을 만들지 못했어요.", true);
  }
}

function readFileText(file) {
  if (file && typeof file.text === "function") return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

async function handleImportFile(event) {
  const input = event.target;
  const file = input.files && input.files[0];
  input.value = "";
  if (!file) return;
  try {
    const result = parseImportedState(await readFileText(file));
    if (!result.ok) {
      toast(result.error, true);
      return;
    }
    state = result.state;
    ui.photoIndex = 0;
    const saved = saveState();
    renderAll();
    restartSlideshow();
    toast(saved ? "살림판 데이터를 가져왔어요." : "가져왔지만 저장 공간이 부족해 일부가 저장되지 않았어요.", !saved);
  } catch {
    toast("파일을 읽지 못했어요.", true);
  }
}

function handleReset() {
  const button = $("#resetButton");
  if (!ui.resetArmed) {
    ui.resetArmed = true;
    if (button) button.textContent = "정말 지우려면 한 번 더 누르세요";
    clearTimeout(ui.resetTimer);
    ui.resetTimer = setTimeout(() => {
      ui.resetArmed = false;
      if (button) button.textContent = "모든 데이터 지우기";
    }, 5000);
    return;
  }
  clearTimeout(ui.resetTimer);
  ui.resetArmed = false;
  if (button) button.textContent = "모든 데이터 지우기";
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* 저장소를 쓸 수 없어도 화면은 초기화한다 */
  }
  state = createDefaultState();
  ui.photoIndex = 0;
  ui.shiftIndex = 0;
  saveState();
  renderAll();
  restartSlideshow();
  toast("모든 데이터를 지웠어요.");
}

document.addEventListener("click", (event) => {
  const target = event.target instanceof Element ? event.target.closest("[data-action]") : null;
  if (!target) return;
  const action = target.dataset.action;
  const id = Number(target.dataset.id);

  switch (action) {
    case "toggle-setup":
      toggleSetup();
      break;
    case "toggle-dim":
      toggleDim();
      break;
    case "photo-prev":
      movePhoto(-1);
      break;
    case "photo-next":
      movePhoto(1);
      break;
    case "add-chore":
      handleAddChore();
      break;
    case "remove-chore":
      if (Number.isInteger(id)) {
        commit(removeChore(state, id));
        renderChores();
      }
      break;
    case "clear-done":
      if (!state.chores.some((chore) => chore.done)) {
        toast("완료한 집안일이 없어요.");
      } else {
        commit(clearDoneChores(state));
        renderChores();
        toast("완료한 집안일을 지웠어요.");
      }
      break;
    case "add-countdown":
      handleAddCountdown();
      break;
    case "remove-countdown":
      if (Number.isInteger(id)) {
        commit(removeCountdown(state, id));
        renderCountdowns();
      }
      break;
    case "save-household":
      saveHousehold();
      break;
    case "add-photo":
      openPicker("#photoInput");
      break;
    case "remove-photo":
      removePhoto(id);
      break;
    case "clear-photos":
      clearPhotos();
      break;
    case "export-data":
      exportData();
      break;
    case "import-trigger":
      openPicker("#importInput");
      break;
    case "reset-data":
      handleReset();
      break;
    default:
      break;
  }
});

document.addEventListener("change", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.matches("[data-chore-id]")) {
    commit(toggleChore(state, Number(target.dataset.choreId)));
    renderChores();
    return;
  }
  if (target.matches("[data-meal-slot]")) {
    commit(setMeal(state, target.dataset.mealSlot, target.value));
    return;
  }
  if (target.id === "nightDimToggle") {
    state = { ...state, settings: { ...state.settings, nightDim: target.checked } };
    commit(state);
    applyDim();
    return;
  }
  if (target.id === "pixelShiftToggle") {
    state = { ...state, settings: { ...state.settings, pixelShift: target.checked } };
    commit(state);
    applyShift();
    return;
  }
  if (target.id === "slideshowSeconds") {
    const seconds = Number(target.value);
    state = {
      ...state,
      settings: {
        ...state.settings,
        slideshowSeconds: Number.isFinite(seconds) && seconds > 0 ? seconds : 12,
      },
    };
    commit(state);
    restartSlideshow();
    return;
  }
  if (target.id === "photoInput") {
    handlePhotoFiles(event);
    return;
  }
  if (target.id === "importInput") {
    handleImportFile(event);
  }
});

const noteInput = $("#noteInput");
if (noteInput) {
  noteInput.addEventListener("input", () => {
    state = setNote(state, noteInput.value);
    setText("#noteLength", String(state.note.length));
    clearTimeout(ui.noteTimer);
    ui.noteTimer = setTimeout(() => commit(state), 400);
  });
}

for (const selector of ["#choreText", "#choreAssignee"]) {
  const input = $(selector);
  if (input) {
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        handleAddChore();
      }
    });
  }
}

for (const selector of ["#countdownTitle", "#countdownDate"]) {
  const input = $(selector);
  if (input) {
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        handleAddCountdown();
      }
    });
  }
}

const householdInput = $("#householdInput");
if (householdInput) {
  householdInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      saveHousehold();
    }
  });
  householdInput.addEventListener("input", () => householdInput.removeAttribute("aria-invalid"));
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    renderClock();
    applyDim();
  }
});

renderAll();
restartSlideshow();
setInterval(renderClock, 1000);
setInterval(() => {
  if (!state.settings.pixelShift) return;
  ui.shiftIndex += 1;
  applyShift();
}, 45000);
setInterval(applyDim, 60000);
