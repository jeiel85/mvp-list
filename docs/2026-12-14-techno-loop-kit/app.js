import {
  BARS_PER_LOOP,
  LANES,
  LANE_LABELS,
  NOTE_LABELS,
  NOTE_OPTIONS,
  STEPS_PER_BAR,
  clearBar,
  cloneKit,
  deserializeKit,
  normalizeKit,
  parseBpm,
  rerollKit,
  sanitizeSlotName,
  serializeKit,
  setBarNote,
  setLaneVolume,
  toggleLaneMute,
  toggleStep,
} from "./logic.js";
import { PRESETS } from "./presets.js";
import { LoopPlayer, renderKitToWav } from "./audio.js";

const SLOTS_KEY = "techno-loop-kit:slots:v1";
const SLOT_LIMIT = 12;

const el = {
  play: document.getElementById("play-btn"),
  stop: document.getElementById("stop-btn"),
  bpm: document.getElementById("bpm-input"),
  randomize: document.getElementById("randomize-btn"),
  export: document.getElementById("export-btn"),
  playStatus: document.getElementById("play-status"),
  status: document.getElementById("status"),
  presetList: document.getElementById("preset-list"),
  barList: document.getElementById("bar-list"),
  copyBar: document.getElementById("copy-bar"),
  pasteBar: document.getElementById("paste-bar"),
  clearBar: document.getElementById("clear-bar"),
  mixer: document.getElementById("mixer"),
  grid: document.getElementById("grid"),
  bassNote: document.getElementById("bass-note"),
  saveForm: document.getElementById("save-form"),
  slotName: document.getElementById("slot-name"),
  slotList: document.getElementById("slot-list"),
  slotEmpty: document.getElementById("slot-empty"),
};

const state = {
  kit: cloneKit(PRESETS[0].kit),
  presetId: PRESETS[0].id,
  selectedBar: 0,
  playing: false,
  playBar: 0,
  playStep: -1,
  playingCells: [],
  clipboard: null,
  slots: [],
  exporting: false,
};

const barButtons = [];
const presetButtons = new Map();
const stepButtons = new Map();
const mixerControls = new Map();
let lastPlayStatus = "";

function readStorage(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function setStatus(message, isError = false) {
  el.status.textContent = message;
  el.status.classList.toggle("is-error", Boolean(isError));
}

function makeId() {
  try {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") {
      return globalThis.crypto.randomUUID();
    }
  } catch {
    /* fall through */
  }
  return `slot-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function loadSlots() {
  const raw = readStorage(SLOTS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (slot) =>
          slot &&
          typeof slot.id === "string" &&
          typeof slot.name === "string" &&
          slot.kit &&
          typeof slot.kit === "object",
      )
      .slice(0, SLOT_LIMIT);
  } catch {
    return [];
  }
}

function activePresetId() {
  return state.presetId;
}

function updatePresetButtons() {
  for (const [id, button] of presetButtons) {
    const active = id === activePresetId();
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  }
}

function updatePlayStatus() {
  const mode = state.playing
    ? `재생 중 · ${state.playBar + 1}마디 · ${state.kit.bpm} BPM`
    : `정지됨 · ${state.selectedBar + 1}마디 편집 중`;
  if (mode !== lastPlayStatus) {
    el.playStatus.textContent = mode;
    lastPlayStatus = mode;
  }
}

function updateBarButtons() {
  barButtons.forEach((button, index) => {
    const current = index === state.selectedBar;
    button.classList.toggle("is-current", current);
    button.setAttribute("aria-pressed", String(current));
    button.classList.toggle("is-playing", state.playing && index === state.playBar);
  });
}

function clearPlayingCells() {
  for (const cell of state.playingCells) cell.classList.remove("is-playing");
  state.playingCells = [];
}

function updatePlayingCells() {
  clearPlayingCells();
  if (!state.playing || state.playStep < 0) return;
  for (const lane of LANES) {
    const button = stepButtons.get(lane)?.[state.playStep];
    if (button) {
      button.classList.add("is-playing");
      state.playingCells.push(button);
    }
  }
}

function updateGrid() {
  for (const lane of LANES) {
    const steps = state.kit.lanes[lane].steps[state.selectedBar];
    for (let step = 0; step < STEPS_PER_BAR; step += 1) {
      const button = stepButtons.get(lane)?.[step];
      if (!button) continue;
      button.classList.toggle("is-on", Boolean(steps[step]));
      button.setAttribute("aria-pressed", String(Boolean(steps[step])));
      button.setAttribute(
        "aria-label",
        `${LANE_LABELS[lane]} ${state.selectedBar + 1}마디 ${step + 1}스텝`,
      );
    }
  }
}

function updateMixer() {
  for (const lane of LANES) {
    const controls = mixerControls.get(lane);
    if (!controls) continue;
    const config = state.kit.lanes[lane];
    controls.slider.value = String(Math.round(config.volume * 100));
    controls.mute.classList.toggle("is-muted", config.muted);
    controls.mute.setAttribute("aria-pressed", String(config.muted));
    controls.mute.setAttribute("aria-label", `${LANE_LABELS[lane]} 음소거`);
    controls.mute.textContent = config.muted ? "소리 끔" : "음소거";
  }
}

function updateBassNote() {
  const note = state.kit.bassNotes[state.selectedBar];
  el.bassNote.value = String(note);
  el.bassNote.setAttribute(
    "aria-label",
    `${state.selectedBar + 1}마디 베이스 음 ${NOTE_LABELS[note] ?? "E1"}`,
  );
}

function updateBpmInput() {
  el.bpm.value = String(state.kit.bpm);
}

function syncAll() {
  updateBpmInput();
  updatePresetButtons();
  updateBarButtons();
  updateMixer();
  updateGrid();
  updateBassNote();
  updatePlayStatus();
}

function selectBar(index) {
  state.selectedBar = ((index % BARS_PER_LOOP) + BARS_PER_LOOP) % BARS_PER_LOOP;
  updateBarButtons();
  updateGrid();
  updateBassNote();
  updatePlayStatus();
}

function selectPreset(id) {
  const preset = PRESETS.find((item) => item.id === id);
  if (!preset) return;
  player.stop();
  state.kit = cloneKit(preset.kit);
  state.presetId = preset.id;
  state.selectedBar = 0;
  state.clipboard = null;
  syncAll();
  setStatus(`"${preset.name}" 프리셋을 불러왔습니다.`);
}

function buildPresets() {
  el.presetList.innerHTML = "";
  for (const preset of PRESETS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn preset-btn";
    button.dataset.preset = preset.id;
    button.setAttribute("aria-pressed", "false");
    const name = document.createElement("span");
    name.className = "preset-name";
    name.textContent = preset.name;
    const hint = document.createElement("span");
    hint.className = "preset-hint";
    hint.textContent = preset.hint;
    button.append(name, hint);
    button.addEventListener("click", () => selectPreset(preset.id));
    presetButtons.set(preset.id, button);
    el.presetList.append(button);
  }
}

function buildBars() {
  el.barList.innerHTML = "";
  for (let index = 0; index < BARS_PER_LOOP; index += 1) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "bar-btn";
    button.textContent = `${index + 1}`;
    button.setAttribute("aria-label", `${index + 1}마디 편집`);
    button.addEventListener("click", () => selectBar(index));
    barButtons.push(button);
    el.barList.append(button);
  }
}

function buildMixer() {
  el.mixer.innerHTML = "";
  for (const lane of LANES) {
    const card = document.createElement("div");
    card.className = "mixer-card";
    const name = document.createElement("span");
    name.className = "mixer-name";
    name.textContent = LANE_LABELS[lane];
    const mute = document.createElement("button");
    mute.type = "button";
    mute.className = "mute-btn";
    mute.addEventListener("click", () => {
      state.kit = toggleLaneMute(state.kit, lane);
      state.presetId = null;
      updateMixer();
      updatePresetButtons();
    });
    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = "0";
    slider.max = "100";
    slider.step = "1";
    slider.setAttribute("aria-label", `${LANE_LABELS[lane]} 볼륨`);
    slider.addEventListener("input", () => {
      state.kit = setLaneVolume(state.kit, lane, Number(slider.value) / 100);
      state.presetId = null;
      updatePresetButtons();
    });
    card.append(name, mute, slider);
    mixerControls.set(lane, { mute, slider });
    el.mixer.append(card);
  }
}

function buildGrid() {
  el.grid.innerHTML = "";
  for (const lane of LANES) {
    const row = document.createElement("div");
    row.className = "grid-row";
    row.dataset.lane = lane;
    const label = document.createElement("div");
    label.className = "lane-name";
    label.textContent = LANE_LABELS[lane];
    row.append(label);
    const buttons = [];
    for (let step = 0; step < STEPS_PER_BAR; step += 1) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "step";
      if (step % 4 === 0) button.classList.add("beat-start");
      button.dataset.lane = lane;
      button.dataset.step = String(step);
      button.setAttribute("aria-pressed", "false");
      row.append(button);
      buttons.push(button);
    }
    stepButtons.set(lane, buttons);
    el.grid.append(row);
  }
  el.grid.addEventListener("click", (event) => {
    const button = event.target.closest("button.step");
    if (!button) return;
    const lane = button.dataset.lane;
    const step = Number(button.dataset.step);
    if (!LANES.includes(lane) || !Number.isInteger(step)) return;
    state.kit = toggleStep(state.kit, lane, state.selectedBar, step);
    state.presetId = null;
    updateGrid();
    updatePresetButtons();
  });
}

function buildBassNotes() {
  el.bassNote.innerHTML = "";
  for (const note of NOTE_OPTIONS) {
    const option = document.createElement("option");
    option.value = String(note);
    option.textContent = `${NOTE_LABELS[note]} (${note})`;
    el.bassNote.append(option);
  }
  el.bassNote.addEventListener("change", () => {
    state.kit = setBarNote(state.kit, state.selectedBar, Number(el.bassNote.value));
    state.presetId = null;
    updateBassNote();
    updatePresetButtons();
  });
}

function commitBpm() {
  const result = parseBpm(el.bpm.value);
  if (!result.ok) {
    el.bpm.classList.add("is-invalid");
    el.bpm.setAttribute("aria-invalid", "true");
    setStatus(result.error, true);
    return false;
  }
  el.bpm.classList.remove("is-invalid");
  el.bpm.removeAttribute("aria-invalid");
  state.kit = { ...state.kit, bpm: result.value };
  el.bpm.value = String(result.value);
  updatePlayStatus();
  setStatus(`BPM을 ${result.value}으로 설정했습니다.`);
  return true;
}

const player = new LoopPlayer({
  getKit: () => state.kit,
  onStep: (bar, step) => {
    state.playBar = bar;
    state.playStep = step;
    updatePlayingCells();
    updateBarButtons();
    updatePlayStatus();
  },
  onStateChange: (playing) => {
    state.playing = playing;
    el.play.setAttribute("aria-pressed", String(playing));
    el.play.textContent = playing ? "재생 중" : "재생";
    if (!playing) {
      state.playStep = -1;
      state.playBar = 0;
      clearPlayingCells();
    }
    updateBarButtons();
    updatePlayStatus();
  },
});

async function handlePlay() {
  if (state.playing) {
    player.stop();
    setStatus("정지했습니다.");
    return;
  }
  try {
    await player.start();
    setStatus("재생을 시작했습니다. 스텝을 고치면 바로 반영됩니다.");
  } catch (error) {
    setStatus(error?.message || "재생을 시작할 수 없습니다.", true);
  }
}

function handleStop() {
  player.stop();
  setStatus("정지했습니다.");
}

function handleRandomize() {
  state.kit = rerollKit(state.kit, (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0);
  state.presetId = null;
  syncAll();
  setStatus("새 8마디 패턴을 만들었습니다. 마음에 들 때까지 다시 눌러 보세요.");
}

function downloadWav(buffer) {
  const blob = new Blob([buffer], { type: "audio/wav" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `techno-loop-${state.kit.bpm}bpm.wav`;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function handleExport() {
  if (state.exporting) return;
  state.exporting = true;
  el.export.disabled = true;
  setStatus("8마디 WAV를 만드는 중입니다. 잠시만 기다려 주세요.");
  try {
    const wav = await renderKitToWav(state.kit);
    downloadWav(wav);
    setStatus("WAV 파일을 만들었습니다. 다운로드 폴더를 확인하세요.");
  } catch (error) {
    setStatus(error?.message || "WAV 파일을 만들지 못했습니다.", true);
  } finally {
    state.exporting = false;
    el.export.disabled = false;
  }
}

function handleCopyBar() {
  const steps = {};
  for (const lane of LANES) {
    steps[lane] = [...state.kit.lanes[lane].steps[state.selectedBar]];
  }
  state.clipboard = { steps, note: state.kit.bassNotes[state.selectedBar] };
  setStatus(`${state.selectedBar + 1}마디를 복사했습니다. 다른 마디를 고른 뒤 붙여넣으세요.`);
}

function handlePasteBar() {
  if (!state.clipboard) {
    setStatus("먼저 마디를 복사해 주세요.", true);
    return;
  }
  const next = cloneKit(state.kit);
  for (const lane of LANES) {
    next.lanes[lane].steps[state.selectedBar] = [...state.clipboard.steps[lane]];
  }
  next.bassNotes[state.selectedBar] = state.clipboard.note;
  state.kit = next;
  state.presetId = null;
  updateGrid();
  updateBassNote();
  updatePresetButtons();
  setStatus(`${state.selectedBar + 1}마디에 붙여넣었습니다.`);
}

function handleClearBar() {
  state.kit = clearBar(state.kit, state.selectedBar);
  state.presetId = null;
  updateGrid();
  updatePresetButtons();
  setStatus(`${state.selectedBar + 1}마디를 비웠습니다.`);
}

function persistSlots() {
  return writeStorage(SLOTS_KEY, JSON.stringify(state.slots));
}

function formatSlotTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "저장 시각 알 수 없음";
  try {
    return date.toLocaleString("ko-KR", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "저장됨";
  }
}

function renderSlots() {
  el.slotList.innerHTML = "";
  el.slotEmpty.hidden = state.slots.length > 0;
  for (const slot of state.slots) {
    const item = document.createElement("li");
    item.className = "slot-item";

    const info = document.createElement("div");
    info.className = "slot-info";
    const name = document.createElement("span");
    name.className = "slot-name";
    name.textContent = slot.name;
    const meta = document.createElement("span");
    meta.className = "slot-meta";
    const bpm = Number(slot.kit?.bpm);
    meta.textContent = `${Number.isFinite(bpm) ? bpm : "?"} BPM · ${formatSlotTime(slot.savedAt)}`;
    info.append(name, meta);

    const actions = document.createElement("div");
    actions.className = "slot-actions";
    const load = document.createElement("button");
    load.type = "button";
    load.className = "btn";
    load.textContent = "불러오기";
    load.setAttribute("aria-label", `${slot.name} 키트 불러오기`);
    load.addEventListener("click", () => handleLoadSlot(slot.id));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn btn-danger";
    remove.textContent = "삭제";
    remove.setAttribute("aria-label", `${slot.name} 키트 삭제`);
    remove.addEventListener("click", () => handleDeleteSlot(slot.id));
    actions.append(load, remove);

    item.append(info, actions);
    el.slotList.append(item);
  }
}

function handleSave(event) {
  if (event) event.preventDefault();
  const result = sanitizeSlotName(el.slotName.value);
  if (!result.ok) {
    el.slotName.classList.add("is-invalid");
    el.slotName.setAttribute("aria-invalid", "true");
    setStatus(result.error, true);
    el.slotName.focus();
    return;
  }
  el.slotName.classList.remove("is-invalid");
  el.slotName.removeAttribute("aria-invalid");

  let kit;
  try {
    kit = normalizeKit(state.kit);
    serializeKit(kit);
  } catch {
    setStatus("현재 키트를 저장할 수 없습니다.", true);
    return;
  }

  const existingIndex = state.slots.findIndex((slot) => slot.name === result.name);
  const record = {
    id: existingIndex >= 0 ? state.slots[existingIndex].id : makeId(),
    name: result.name,
    savedAt: Date.now(),
    kit,
  };
  if (existingIndex >= 0) state.slots.splice(existingIndex, 1);
  state.slots.unshift(record);
  state.slots = state.slots.slice(0, SLOT_LIMIT);
  renderSlots();
  el.slotName.value = "";
  const stored = persistSlots();
  if (stored) {
    setStatus(`"${result.name}" 키트를 저장했습니다.`);
  } else {
    setStatus(
      `"${result.name}" 키트를 만들었지만 브라우저 저장소가 막혀 이번 세션에만 보관됩니다.`,
      true,
    );
  }
}

function handleLoadSlot(id) {
  const slot = state.slots.find((item) => item.id === id);
  if (!slot) {
    setStatus("저장된 키트를 찾지 못했습니다.", true);
    return;
  }
  const kit = normalizeKit(slot.kit);
  if (!kit) {
    setStatus("저장된 키트 데이터를 읽을 수 없습니다.", true);
    return;
  }
  player.stop();
  state.kit = cloneKit(kit);
  state.selectedBar = 0;
  state.presetId = null;
  state.clipboard = null;
  syncAll();
  setStatus(`"${slot.name}" 키트를 불러왔습니다.`);
}

function handleDeleteSlot(id) {
  const slot = state.slots.find((item) => item.id === id);
  state.slots = state.slots.filter((item) => item.id !== id);
  renderSlots();
  persistSlots();
  setStatus(slot ? `"${slot.name}" 키트를 삭제했습니다.` : "키트를 삭제했습니다.");
}

function isInteractiveTarget(target) {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest("input, select, textarea, button, a, [contenteditable='true']"),
  );
}

function handleKeydown(event) {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (isInteractiveTarget(event.target)) return;
  if (event.code === "Space") {
    event.preventDefault();
    if (state.playing) handleStop();
    else handlePlay();
  } else if (event.key === "r" || event.key === "R") {
    event.preventDefault();
    handleRandomize();
  } else if (event.key === "e" || event.key === "E") {
    event.preventDefault();
    handleExport();
  } else if (/^[1-8]$/.test(event.key)) {
    selectBar(Number(event.key) - 1);
  } else if (event.key === "ArrowLeft") {
    event.preventDefault();
    selectBar(state.selectedBar - 1);
  } else if (event.key === "ArrowRight") {
    event.preventDefault();
    selectBar(state.selectedBar + 1);
  }
}

el.play.addEventListener("click", handlePlay);
el.stop.addEventListener("click", handleStop);
el.randomize.addEventListener("click", handleRandomize);
el.export.addEventListener("click", handleExport);
el.bpm.addEventListener("change", commitBpm);
el.bpm.addEventListener("input", () => {
  el.bpm.classList.remove("is-invalid");
  el.bpm.removeAttribute("aria-invalid");
});
el.copyBar.addEventListener("click", handleCopyBar);
el.pasteBar.addEventListener("click", handlePasteBar);
el.clearBar.addEventListener("click", handleClearBar);
el.saveForm.addEventListener("submit", handleSave);
el.slotName.addEventListener("input", () => {
  el.slotName.classList.remove("is-invalid");
  el.slotName.removeAttribute("aria-invalid");
});
document.addEventListener("keydown", handleKeydown);

state.slots = loadSlots();
buildPresets();
buildBars();
buildMixer();
buildGrid();
buildBassNotes();
renderSlots();
el.play.setAttribute("aria-pressed", "false");
syncAll();
