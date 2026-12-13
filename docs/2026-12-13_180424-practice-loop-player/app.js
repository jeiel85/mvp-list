import {
  MAX_PRESETS,
  addPreset,
  findTrack,
  formatBytes,
  formatTime,
  loopLength,
  normalizeLoop,
  normalizeTrack,
  peaksFromChannels,
  removePreset,
  replaceTrack,
  sanitizeNotes,
  setLoopPoint,
  synthesizeDemo,
  encodeWav,
  trackTitleFromFilename,
  validateAudioFile,
  validateBpm,
  validatePreset,
} from "./logic.js";
import { getAudio, loadShelf, putAudio, removeAudio, saveShelf } from "./store.js";
import { createWaveform } from "./waveform.js";
import { createPlayer } from "./audio.js";

const $ = (id) => document.getElementById(id);

const els = {
  importBtn: $("import-btn"),
  demoBtn: $("demo-btn"),
  fileInput: $("file-input"),
  shelfStatus: $("shelf-status"),
  trackList: $("track-list"),
  shelfEmpty: $("shelf-empty"),
  shelfCount: $("shelf-count"),
  playerSection: $("player"),
  nowPlaying: $("now-playing"),
  waveform: $("waveform"),
  waveEmpty: $("wave-empty"),
  timeCurrent: $("time-current"),
  loopReadout: $("loop-readout"),
  timeTotal: $("time-total"),
  seek: $("seek"),
  playBtn: $("play-btn"),
  playLabel: $("play-label"),
  iconPlay: document.querySelector(".icon-play"),
  iconPause: document.querySelector(".icon-pause"),
  backBtn: $("back-btn"),
  loopBtn: $("loop-btn"),
  setA: $("set-a"),
  setB: $("set-b"),
  playerStatus: $("player-status"),
  speed: $("speed"),
  speedOutput: $("speed-output"),
  speedReset: $("speed-reset"),
  countToggle: $("count-toggle"),
  bpm: $("bpm"),
  bpmError: $("bpm-error"),
  presetForm: $("preset-form"),
  presetName: $("preset-name"),
  presetError: $("preset-error"),
  presetList: $("preset-list"),
  presetEmpty: $("preset-empty"),
  presetCount: $("preset-count"),
  notes: $("notes"),
  noteStatus: $("note-status"),
  deleteTrack: $("delete-track"),
};

const state = {
  tracks: loadShelf(),
  currentId: null,
  current: null,
  audioUrl: null,
  loading: false,
  seekDragging: false,
  saveTimer: 0,
  noteTimer: 0,
  loadToken: 0,
};

let shelfStatusTimer = 0;
let playerStatusTimer = 0;

function setShelfStatus(text, isError = false) {
  clearTimeout(shelfStatusTimer);
  els.shelfStatus.textContent = text;
  els.shelfStatus.classList.toggle("is-error", Boolean(isError));
  if (text && !isError) {
    shelfStatusTimer = setTimeout(() => { els.shelfStatus.textContent = ""; }, 6000);
  }
}

function setPlayerStatus(text, isError = false) {
  clearTimeout(playerStatusTimer);
  els.playerStatus.textContent = text;
  els.playerStatus.classList.toggle("is-error", Boolean(isError));
  if (text && !isError) {
    playerStatusTimer = setTimeout(() => { els.playerStatus.textContent = ""; }, 5000);
  }
}

function makeId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function scheduleSave(delay = 250) {
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(() => {
    if (!saveShelf(state.tracks)) {
      setShelfStatus("브라우저 저장 공간이 부족해 변경 내용을 저장하지 못했어요.", true);
    }
  }, delay);
}

function flushSave() {
  clearTimeout(state.saveTimer);
  state.saveTimer = 0;
  if (!saveShelf(state.tracks)) {
    setShelfStatus("브라우저 저장 공간이 부족해 변경 내용을 저장하지 못했어요.", true);
  }
}

function updateCurrent(patch, options = {}) {
  if (!state.current) return null;
  const merged = normalizeTrack({ ...state.current, ...patch });
  if (!merged) return null;
  state.tracks = replaceTrack(state.tracks, merged);
  state.current = findTrack(state.tracks, merged.id);
  if (options.syncSpeed && state.current) player.setSpeed(state.current.speed);
  if (options.persist !== false) scheduleSave(options.delay ?? 250);
  return state.current;
}

function syncWave() {
  const track = state.current;
  if (!track) return;
  els.waveEmpty.hidden = Boolean(track.peaks);
  wave.setData({
    peaks: track.peaks,
    duration: track.duration,
    a: track.a,
    b: track.b,
    current: player.getCurrentTime(),
    loopOn: track.loopOn !== false,
  });
}

function renderTimes() {
  const track = state.current;
  if (!track) return;
  els.timeTotal.textContent = formatTime(track.duration);
  els.loopReadout.textContent = `A ${formatTime(track.a)} · B ${formatTime(track.b)} · ${formatTime(loopLength({ a: track.a, b: track.b }))}`;
  els.seek.max = String(track.duration || 0);
  els.timeCurrent.textContent = formatTime(player.getCurrentTime());
}

function updatePlayUI(playing) {
  els.playBtn.setAttribute("aria-pressed", playing ? "true" : "false");
  els.playLabel.textContent = playing ? "일시정지" : "재생";
  els.iconPlay.hidden = playing;
  els.iconPause.hidden = !playing;
}

function handleTick(time) {
  if (!state.current) return;
  els.timeCurrent.textContent = formatTime(time);
  if (!state.seekDragging) els.seek.value = String(Math.min(time, state.current.duration || 0));
  wave.setPlayhead(time);
}

function handlePlayState(playing) {
  updatePlayUI(playing);
  if (playing) setPlayerStatus("");
}

function handleCountIn(active) {
  if (active) {
    els.playBtn.setAttribute("aria-pressed", "true");
    els.playLabel.textContent = "카운트인…";
    els.iconPlay.hidden = true;
    els.iconPause.hidden = false;
    setPlayerStatus("카운트인 4박 뒤에 반복 구간이 시작됩니다.");
  } else if (!state.playing) {
    updatePlayUI(false);
    setPlayerStatus("");
  }
}

function handleReady(duration) {
  const track = state.current;
  if (!track || !Number.isFinite(duration) || duration <= 0) return;
  if (Math.abs(duration - track.duration) > 0.05) {
    const loop = normalizeLoop(track.a, track.b, duration);
    updateCurrent({ duration, a: loop.a, b: loop.b });
    renderPresets();
    renderTimes();
    syncWave();
  }
}

function handleSeek(time) {
  if (!state.current) return;
  player.seek(time);
  els.seek.value = String(time);
  els.timeCurrent.textContent = formatTime(time);
}

function handleMarker(which, time) {
  if (!state.current) return;
  const loop = setLoopPoint(which, time, state.current, state.current.duration);
  updateCurrent({ a: loop.a, b: loop.b }, { persist: false });
  renderTimes();
  syncWave();
  scheduleSave(350);
}

function handleMarkerCommit() {
  flushSave();
  player.syncLoop();
}

const wave = createWaveform(els.waveform, {
  onSeek: handleSeek,
  onMarker: handleMarker,
  onMarkerCommit: handleMarkerCommit,
});

const player = createPlayer({
  getTrack: () => state.current,
  onTick: handleTick,
  onPlayState: handlePlayState,
  onMessage: (message, isError) => setPlayerStatus(message, isError),
  onCountIn: handleCountIn,
  onReady: handleReady,
});

function renderShelf() {
  const tracks = state.tracks;
  els.trackList.textContent = "";
  els.shelfEmpty.hidden = tracks.length > 0;
  els.shelfCount.textContent = tracks.length ? `${tracks.length}곡 저장됨` : "";

  for (const track of tracks) {
    const item = document.createElement("li");
    item.className = "track-item";
    if (track.id === state.currentId) item.classList.add("is-current");

    const main = document.createElement("div");
    main.className = "track-main";
    const title = document.createElement("div");
    title.className = "track-title";
    title.textContent = track.name;
    const meta = document.createElement("div");
    meta.className = "track-meta";
    const parts = [formatTime(track.duration), formatBytes(track.size)];
    if (track.presets.length) parts.push(`프리셋 ${track.presets.length}개`);
    meta.textContent = parts.join(" · ");
    main.append(title, meta);

    const actions = document.createElement("div");
    actions.className = "track-actions";
    const open = document.createElement("button");
    open.type = "button";
    open.className = "btn btn-small";
    open.textContent = track.id === state.currentId ? "열림" : "열기";
    open.dataset.action = "open";
    open.dataset.id = track.id;
    open.setAttribute("aria-label", `${track.name} 열기`);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn btn-small btn-danger";
    remove.textContent = "삭제";
    remove.dataset.action = "delete";
    remove.dataset.id = track.id;
    remove.setAttribute("aria-label", `${track.name} 삭제`);
    actions.append(open, remove);

    item.append(main, actions);
    els.trackList.append(item);
  }
}

function renderPresets() {
  const track = state.current;
  const presets = track?.presets || [];
  els.presetList.textContent = "";
  els.presetEmpty.hidden = presets.length > 0;
  els.presetCount.textContent = presets.length ? `${presets.length} / ${MAX_PRESETS}` : "";
  for (const preset of presets) {
    const item = document.createElement("li");
    item.className = "preset-item";
    const main = document.createElement("div");
    main.className = "preset-main";
    const name = document.createElement("div");
    name.className = "preset-name";
    name.textContent = preset.name;
    const range = document.createElement("div");
    range.className = "preset-range";
    range.textContent = `A ${formatTime(preset.a)} · B ${formatTime(preset.b)} · ${formatTime(loopLength(preset))}`;
    main.append(name, range);
    const actions = document.createElement("div");
    actions.className = "preset-actions";
    const apply = document.createElement("button");
    apply.type = "button";
    apply.className = "btn btn-small";
    apply.textContent = "적용";
    apply.dataset.presetAction = "apply";
    apply.dataset.id = preset.id;
    apply.setAttribute("aria-label", `프리셋 ${preset.name} 적용`);
    const del = document.createElement("button");
    del.type = "button";
    del.className = "btn btn-small btn-danger";
    del.textContent = "삭제";
    del.dataset.presetAction = "remove";
    del.dataset.id = preset.id;
    del.setAttribute("aria-label", `프리셋 ${preset.name} 삭제`);
    actions.append(apply, del);
    item.append(main, actions);
    els.presetList.append(item);
  }
}

function renderAll(track, options = {}) {
  if (!track) return;
  els.nowPlaying.textContent = `“${track.name}”`;
  els.speed.value = String(track.speed);
  els.speedOutput.textContent = `${track.speed}%`;
  els.countToggle.checked = track.countIn !== false;
  if (document.activeElement !== els.bpm) els.bpm.value = String(track.bpm);
  els.bpm.classList.remove("is-invalid");
  els.bpmError.textContent = "";
  els.loopBtn.setAttribute("aria-pressed", track.loopOn === false ? "false" : "true");
  if (!options.keepNotes && document.activeElement !== els.notes) els.notes.value = track.notes || "";
  els.noteStatus.textContent = "";
  els.presetName.value = "";
  els.presetError.textContent = "";
  renderPresets();
  renderTimes();
  syncWave();
  updatePlayUI(false);
  els.waveEmpty.hidden = Boolean(track.peaks);
}

function clearCurrent() {
  player.unload();
  state.loadToken += 1;
  if (state.audioUrl) {
    URL.revokeObjectURL(state.audioUrl);
    state.audioUrl = null;
  }
  state.currentId = null;
  state.current = null;
  els.playerSection.hidden = true;
  els.nowPlaying.textContent = "";
  setPlayerStatus("");
}

function flushNotes() {
  clearTimeout(state.noteTimer);
  state.noteTimer = 0;
  if (!state.current) return;
  const value = sanitizeNotes(els.notes.value);
  if (value !== state.current.notes) {
    updateCurrent({ notes: value });
    els.noteStatus.textContent = "저장됨";
  }
}

async function decodeAudioFile(arrayBuffer) {
  const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Ctor) throw new Error("이 브라우저는 오디오 해석을 지원하지 않습니다.");
  const ctx = new Ctor();
  try {
    return await ctx.decodeAudioData(arrayBuffer);
  } catch {
    throw new Error("오디오를 해석하지 못했어요. 지원되는 파일인지 확인해 주세요.");
  } finally {
    ctx.close?.().catch(() => {});
  }
}

function channelsOf(audioBuffer, limit = 2) {
  const count = Math.min(limit, audioBuffer.numberOfChannels || 1);
  return Array.from({ length: count }, (_, i) => audioBuffer.getChannelData(i));
}

async function storeAndOpen({ blob, name, type }) {
  const audioBuffer = await decodeAudioFile(await blob.arrayBuffer());
  const duration = Number(audioBuffer.duration) || 0;
  if (!(duration > 0.2)) throw new Error("재생할 수 있을 만큼 긴 오디오가 아닙니다.");
  const peaks = peaksFromChannels(channelsOf(audioBuffer), 480);
  const id = makeId();
  const initialEnd = Math.min(duration, 12);
  const track = normalizeTrack({
    id,
    name: trackTitleFromFilename(name),
    duration,
    size: blob.size,
    type,
    createdAt: Date.now(),
    a: 0,
    b: initialEnd < 4 ? duration : initialEnd,
    speed: 100,
    countIn: true,
    bpm: 96,
    presets: [],
    notes: "",
    peaks,
  });
  await putAudio(id, blob);
  const next = [track, ...state.tracks];
  if (!saveShelf(next)) {
    await removeAudio(id).catch(() => {});
    throw new Error("브라우저 저장 공간이 부족해 곡을 저장하지 못했어요.");
  }
  state.tracks = next;
  renderShelf();
  await selectTrack(id);
  return track;
}

async function importFile(file) {
  if (state.loading) return;
  const validation = validateAudioFile(file);
  if (!validation.ok) {
    setShelfStatus(validation.error, true);
    return;
  }
  state.loading = true;
  els.importBtn.disabled = true;
  els.demoBtn.disabled = true;
  const name = trackTitleFromFilename(file.name);
  setShelfStatus(`“${name}” 불러오는 중…`);
  try {
    const track = await storeAndOpen({ blob: file, name: file.name, type: file.type || "" });
    setShelfStatus(`“${track.name}”을(를) 선반에 추가했어요.`);
  } catch (error) {
    setShelfStatus(error.message || "파일을 추가하지 못했어요.", true);
  } finally {
    state.loading = false;
    els.importBtn.disabled = false;
    els.demoBtn.disabled = false;
  }
}

async function addDemo() {
  if (state.loading) return;
  state.loading = true;
  els.importBtn.disabled = true;
  els.demoBtn.disabled = true;
  setShelfStatus("연습용 데모 곡을 만드는 중…");
  try {
    const samples = synthesizeDemo({ sampleRate: 22050, bpm: 96, bars: 4 });
    const wav = encodeWav(samples, 22050);
    const blob = new Blob([wav], { type: "audio/wav" });
    const track = await storeAndOpen({ blob, name: "데모 연습곡.wav", type: "audio/wav" });
    setShelfStatus(`“${track.name}”을(를) 추가했어요. 파형을 끌어 구간을 바꿔 보세요.`);
  } catch (error) {
    setShelfStatus(error.message || "데모 곡을 만들지 못했어요.", true);
  } finally {
    state.loading = false;
    els.importBtn.disabled = false;
    els.demoBtn.disabled = false;
  }
}

async function selectTrack(id, options = {}) {
  const track = findTrack(state.tracks, id);
  if (!track) return;
  if (state.currentId === id && state.audioUrl) {
    flushNotes();
    renderAll(findTrack(state.tracks, id) || track, { keepNotes: true });
    return;
  }
  flushNotes();
  player.unload();
  if (state.audioUrl) {
    URL.revokeObjectURL(state.audioUrl);
    state.audioUrl = null;
  }
  state.currentId = id;
  state.current = track;
  const token = ++state.loadToken;
  els.playerSection.hidden = false;
  if (options.scroll !== false) {
    els.playerSection.scrollIntoView?.({ block: "start", behavior: "smooth" });
  }
  renderShelf();
  renderAll(track);
  setPlayerStatus("오디오를 준비하는 중…");
  try {
    const blob = await getAudio(id);
    if (state.loadToken !== token || state.currentId !== id) return;
    if (!blob) throw new Error("저장된 오디오 파일을 찾지 못했어요. 선반에서 삭제한 뒤 다시 추가해 주세요.");
    if (state.audioUrl) URL.revokeObjectURL(state.audioUrl);
    state.audioUrl = URL.createObjectURL(blob);
    player.setSource(state.audioUrl, track.a);
    setPlayerStatus("");
    if (!track.peaks) {
      const audioBuffer = await decodeAudioFile(await blob.arrayBuffer());
      if (state.loadToken !== token) return;
      const peaks = peaksFromChannels(channelsOf(audioBuffer), 480);
      const updated = updateCurrent({ peaks, duration: audioBuffer.duration });
      if (updated) renderAll(updated, { keepNotes: true });
    }
  } catch (error) {
    if (state.loadToken === token) {
      setPlayerStatus(error.message || "오디오를 열지 못했어요.", true);
    }
  }
}

async function deleteTrackById(id) {
  const track = findTrack(state.tracks, id);
  if (!track) return;
  const skipping = state.currentId === id ? " 열려 있는 곡입니다." : "";
  if (!globalThis.confirm(`“${track.name}”을(를) 선반에서 삭제할까요?${skipping}\n저장된 프리셋과 연습 노트도 함께 사라집니다.`)) return;
  try {
    await removeAudio(id);
  } catch {
    setShelfStatus("오디오 파일을 지우지 못했지만 목록에서는 제거합니다.", true);
  }
  state.tracks = state.tracks.filter((t) => t.id !== id);
  if (state.currentId === id) clearCurrent();
  const saved = saveShelf(state.tracks);
  renderShelf();
  setShelfStatus(saved ? `“${track.name}”을(를) 삭제했어요.` : "목록을 저장하지 못했어요.", !saved);
}

function setSpeed(percent, options = {}) {
  if (!state.current) return null;
  const next = updateCurrent({ speed: percent }, { persist: false, syncSpeed: true });
  if (!next) return null;
  els.speed.value = String(next.speed);
  els.speedOutput.textContent = `${next.speed}%`;
  if (options.persist !== false) scheduleSave(options.delay ?? 300);
  return next;
}

function setMarker(which) {
  if (!state.current) return;
  const time = player.getCurrentTime();
  const loop = setLoopPoint(which, time, state.current, state.current.duration);
  updateCurrent({ a: loop.a, b: loop.b });
  renderTimes();
  syncWave();
  const point = which === "a" ? loop.a : loop.b;
  setPlayerStatus(`${which.toUpperCase()} 지점을 ${formatTime(point)}로 설정했어요.`);
}

function toggleLoop() {
  if (!state.current) return;
  const next = updateCurrent({ loopOn: state.current.loopOn === false });
  if (!next) return;
  els.loopBtn.setAttribute("aria-pressed", next.loopOn ? "true" : "false");
  syncWave();
  if (next.loopOn && player.isPlaying()) player.syncLoop();
  setPlayerStatus(next.loopOn ? "A–B 구간 반복을 켰어요." : "구간 반복을 껐어요.");
}

function savePreset() {
  if (!state.current) return;
  const loop = { a: state.current.a, b: state.current.b };
  const result = validatePreset(els.presetName.value, loop);
  if (!result.ok) {
    els.presetError.textContent = result.error;
    els.presetName.focus();
    return;
  }
  if (state.current.presets.length >= MAX_PRESETS) {
    els.presetError.textContent = `프리셋은 ${MAX_PRESETS}개까지 저장할 수 있어요. 하나를 지운 뒤 다시 시도해 주세요.`;
    return;
  }
  if (state.current.presets.some((preset) => preset.name === result.name)) {
    els.presetError.textContent = "같은 이름의 프리셋이 이미 있어요. 다른 이름을 써 주세요.";
    els.presetName.focus();
    return;
  }
  const preset = {
    id: makeId(),
    name: result.name,
    a: state.current.a,
    b: state.current.b,
    createdAt: Date.now(),
  };
  updateCurrent({ presets: addPreset(state.current.presets, preset) });
  renderPresets();
  els.presetName.value = "";
  els.presetError.textContent = "";
  els.presetName.focus();
  setPlayerStatus(`“${preset.name}” 구간을 저장했어요.`);
}

function applyPreset(id) {
  const preset = state.current?.presets.find((item) => item.id === id);
  if (!preset) return;
  updateCurrent({ a: preset.a, b: preset.b, loopOn: true });
  els.loopBtn.setAttribute("aria-pressed", "true");
  renderTimes();
  syncWave();
  player.seek(preset.a);
  els.seek.value = String(preset.a);
  setPlayerStatus(`“${preset.name}” 구간으로 이동했어요.`);
}

function removePresetById(id) {
  if (!state.current) return;
  updateCurrent({ presets: removePreset(state.current.presets, id) });
  renderPresets();
  setPlayerStatus("프리셋을 삭제했어요.");
}

function applyBpmFromInput(commit) {
  if (!state.current) return;
  const result = validateBpm(els.bpm.value);
  els.bpm.classList.toggle("is-invalid", !result.ok);
  els.bpmError.textContent = result.ok ? "" : result.error;
  if (!result.ok) {
    if (commit) {
      els.bpm.value = String(state.current.bpm);
      els.bpm.classList.remove("is-invalid");
      els.bpmError.textContent = "저장된 BPM으로 되돌렸어요.";
    }
    return;
  }
  if (result.bpm !== state.current.bpm) {
    updateCurrent({ bpm: result.bpm }, { persist: false });
    scheduleSave(commit ? 0 : 500);
  }
}

function wireEvents() {
  els.importBtn.addEventListener("click", () => els.fileInput.click());
  els.fileInput.addEventListener("change", () => {
    const file = els.fileInput.files?.[0];
    els.fileInput.value = "";
    if (file) importFile(file);
  });
  els.demoBtn.addEventListener("click", addDemo);

  els.trackList.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    if (button.dataset.action === "open") {
      selectTrack(button.dataset.id);
    } else if (button.dataset.action === "delete") {
      deleteTrackById(button.dataset.id);
    }
  });

  els.playBtn.addEventListener("click", () => {
    player.toggle().catch(() => {
      setPlayerStatus("재생을 시작하지 못했어요. 잠시 뒤 다시 시도해 주세요.", true);
    });
  });

  els.backBtn.addEventListener("click", () => {
    if (!state.current) {
      setPlayerStatus("먼저 연습할 곡을 골라 주세요.", true);
      return;
    }
    const target = player.rewind(3);
    if (target === null) return;
    els.seek.value = String(target);
    els.timeCurrent.textContent = formatTime(target);
    setPlayerStatus("3초 되감았어요.");
  });

  els.loopBtn.addEventListener("click", toggleLoop);
  els.setA.addEventListener("click", () => setMarker("a"));
  els.setB.addEventListener("click", () => setMarker("b"));

  els.seek.addEventListener("pointerdown", () => { state.seekDragging = true; });
  els.seek.addEventListener("pointerup", () => { state.seekDragging = false; });
  els.seek.addEventListener("pointercancel", () => { state.seekDragging = false; });
  els.seek.addEventListener("input", () => {
    if (!state.current) return;
    const time = Number(els.seek.value) || 0;
    player.seek(time);
    els.timeCurrent.textContent = formatTime(time);
    wave.setPlayhead(time);
  });

  els.speed.addEventListener("input", () => {
    if (!state.current) return;
    setSpeed(Number(els.speed.value), { persist: false });
    scheduleSave(400);
  });
  els.speed.addEventListener("change", () => {
    if (state.current) scheduleSave(0);
  });
  els.speedReset.addEventListener("click", () => {
    if (!state.current) return;
    setSpeed(100);
    flushSave();
    setPlayerStatus("속도를 100%로 되돌렸어요.");
  });

  els.countToggle.addEventListener("change", () => {
    if (!state.current) return;
    updateCurrent({ countIn: els.countToggle.checked });
    setPlayerStatus(els.countToggle.checked ? "카운트인을 켰어요." : "카운트인을 껐어요.");
  });
  els.bpm.addEventListener("input", () => applyBpmFromInput(false));
  els.bpm.addEventListener("change", () => applyBpmFromInput(true));

  els.presetForm.addEventListener("submit", (event) => {
    event.preventDefault();
    savePreset();
  });
  els.presetList.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-preset-action]");
    if (!button) return;
    if (button.dataset.presetAction === "apply") applyPreset(button.dataset.id);
    else if (button.dataset.presetAction === "remove") removePresetById(button.dataset.id);
  });

  els.notes.addEventListener("input", () => {
    if (!state.current) return;
    els.noteStatus.textContent = "저장 중…";
    clearTimeout(state.noteTimer);
    state.noteTimer = setTimeout(() => {
      if (!state.current) return;
      updateCurrent({ notes: sanitizeNotes(els.notes.value) });
      els.noteStatus.textContent = "저장됨";
    }, 600);
  });
  els.notes.addEventListener("blur", flushNotes);

  els.deleteTrack.addEventListener("click", () => {
    if (state.current) deleteTrackById(state.current.id);
  });

  document.addEventListener("keydown", (event) => {
    if (event.code !== "Space" || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    const tag = event.target?.tagName;
    if (["INPUT", "TEXTAREA", "BUTTON", "SUMMARY", "SELECT", "A"].includes(tag)) return;
    if (!state.current) return;
    event.preventDefault();
    player.toggle().catch(() => {
      setPlayerStatus("재생을 시작하지 못했어요. 잠시 뒤 다시 시도해 주세요.", true);
    });
  });
}

function init() {
  wireEvents();
  renderShelf();
  updatePlayUI(false);
  if (state.tracks.length > 0) {
    selectTrack(state.tracks[0].id, { scroll: false }).catch(() => {
      setShelfStatus("저장된 곡을 여는 중 문제가 생겼어요.", true);
    });
  } else {
    els.playerSection.hidden = true;
  }
  window.addEventListener("pagehide", () => {
    flushNotes();
    flushSave();
  });
}

init();

