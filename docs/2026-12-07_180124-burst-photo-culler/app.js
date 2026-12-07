// App shell: file intake, canvas analysis, state, persistence, and events.
import { readCaptureTime } from "./exif.js";
import {
  DEFAULT_GAP_MS,
  GAP_OPTIONS,
  KEEP,
  REJECT,
  countDecisions,
  groupBursts,
  makePhotoId,
  suggestBurst,
  toCsv,
} from "./logic.js";
import { SAMPLE_SPECS, analyzeSource, buildSamplePhoto, decodeFile } from "./images.js";
import { buildBurstsHtml, visiblePhotos } from "./render.js";
import { STORAGE_KEY, deserializeSession, persistSession } from "./storage.js";

const $ = (selector) => document.querySelector(selector);
const el = {
  dropzone: $("#dropzone"),
  pickButton: $("#pick-button"),
  sampleButton: $("#sample-button"),
  fileInput: $("#file-input"),
  progress: $("#progress"),
  importMessage: $("#import-message"),
  workspace: $("#workspace"),
  bursts: $("#bursts"),
  gapSelect: $("#gap-select"),
  exportButton: $("#export-button"),
  clearButton: $("#clear-button"),
  toast: $("#toast"),
  stats: {
    photos: $("#stat-photos"),
    bursts: $("#stat-bursts"),
    keep: $("#stat-keep"),
    reject: $("#stat-reject"),
    pending: $("#stat-pending"),
  },
};

const state = {
  photos: [],
  decisions: {},
  gapMs: DEFAULT_GAP_MS,
  filter: "all",
  selectedId: null,
  busy: false,
  storageWarned: false,
};

let toastTimer = 0;

function toast(message, warn = false) {
  el.toast.textContent = message;
  el.toast.classList.toggle("is-warn", warn);
  el.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.hidden = true;
  }, 3400);
}

function notifyImport(message) {
  el.importMessage.textContent = message || "";
  el.importMessage.hidden = !message;
}

function save() {
  let mode = "failed";
  try {
    mode = persistSession(localStorage, state);
  } catch {
    mode = "failed";
  }
  if (mode === "failed") {
    toast("브라우저 저장 공간이 부족해 변경 내용을 저장하지 못했습니다.", true);
  } else if (mode === "meta" && !state.storageWarned) {
    state.storageWarned = true;
    toast("저장 공간이 부족해 미리보기 없이 목록과 결정만 저장했습니다.", true);
  }
}

function restore() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    raw = null;
  }
  const session = deserializeSession(raw);
  if (!session) return;
  state.photos = session.photos;
  state.decisions = session.decisions;
  state.gapMs = session.gapMs;
  if (state.photos.length) {
    setTimeout(() => toast(`이전 작업 ${state.photos.length}장을 복원했습니다.`), 400);
  }
}

function currentGroups() {
  return groupBursts(state.photos, state.gapMs);
}

function currentVisible() {
  return visiblePhotos(currentGroups(), state.filter, state.decisions);
}

function findCard(id) {
  return [...el.bursts.querySelectorAll("[data-photo-id]")].find(
    (node) => node.dataset.photoId === id
  );
}

function focusCard(id) {
  const card = id ? findCard(id) : null;
  if (!card) return;
  card.focus({ preventScroll: true });
  card.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function render() {
  const groups = currentGroups();
  const counts = countDecisions(state.photos, state.decisions);
  const hasPhotos = state.photos.length > 0;
  document.body.classList.toggle("has-photos", hasPhotos);
  el.pickButton.textContent = hasPhotos ? "사진 더 추가" : "사진 선택";
  el.workspace.hidden = !hasPhotos;
  el.stats.photos.textContent = state.photos.length;
  el.stats.bursts.textContent = groups.length;
  el.stats.keep.textContent = counts.keep;
  el.stats.reject.textContent = counts.reject;
  el.stats.pending.textContent = counts.pending;
  el.gapSelect.value = String(state.gapMs);
  el.exportButton.disabled = state.photos.length === 0;
  el.clearButton.disabled = state.photos.length === 0;
  document.querySelectorAll("[data-filter]").forEach((button) => {
    const active = button.dataset.filter === state.filter;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  if (!state.photos.length) {
    state.selectedId = null;
    el.bursts.innerHTML = "";
    el.bursts.hidden = true;
    return;
  }
  el.bursts.hidden = false;
  const visible = currentVisible();
  if (state.selectedId && !visible.some((photo) => photo.id === state.selectedId)) {
    state.selectedId = null;
  }
  el.bursts.innerHTML = buildBurstsHtml(groups, {
    decisions: state.decisions,
    filter: state.filter,
    selectedId: state.selectedId,
  });
}

function decide(id, value, { advance = false } = {}) {
  if (!id) return;
  const list = currentVisible();
  const index = list.findIndex((photo) => photo.id === id);
  if (state.decisions[id] === value) delete state.decisions[id];
  else state.decisions[id] = value;
  let focusId = id;
  if (advance) {
    const next = index >= 0 ? list[index + 1] || list[index - 1] : null;
    focusId = next ? next.id : null;
  }
  state.selectedId = focusId;
  save();
  render();
  if (focusId) focusCard(focusId);
}

function applyBest(burstIndex) {
  const group = currentGroups()[burstIndex];
  if (!group) return;
  const suggestion = suggestBurst(group, state.decisions);
  Object.assign(state.decisions, suggestion.decisions);
  state.selectedId = suggestion.bestId;
  save();
  render();
  focusCard(suggestion.bestId);
  toast(`베스트 컷 1장 유지, 나머지 ${group.length - 1}장 제외로 표시했습니다.`);
}

const IMAGE_NAME = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif|tiff?)$/i;

function isImageFile(file) {
  return Boolean((file.type && file.type.startsWith("image/")) || IMAGE_NAME.test(file.name));
}

function setBusy(busy, text = "") {
  state.busy = busy;
  el.progress.hidden = !busy;
  if (text) el.progress.textContent = text;
  el.pickButton.disabled = busy;
  el.sampleButton.disabled = busy;
}

async function handleFiles(fileList) {
  if (state.busy) {
    toast("아직 사진을 분석하고 있습니다. 잠시만 기다려 주세요.");
    return;
  }
  const files = Array.from(fileList || []);
  if (!files.length) {
    notifyImport("사진 파일을 선택해 주세요.");
    return;
  }
  const imageFiles = files.filter(isImageFile);
  const invalid = files.filter((file) => !isImageFile(file));
  if (!imageFiles.length) {
    notifyImport(`사진 파일이 아닙니다: ${invalid.slice(0, 3).map((f) => f.name).join(", ")}`);
    toast("JPG, PNG, WebP 같은 사진 파일을 선택해 주세요.", true);
    return;
  }

  notifyImport("");
  setBusy(true, `사진 ${imageFiles.length}장을 분석하는 중…`);
  const known = new Set(state.photos.map((photo) => photo.id));
  const added = [];
  const skipped = [];
  const failed = [];

  for (let i = 0; i < imageFiles.length; i++) {
    const file = imageFiles[i];
    el.progress.textContent = `사진 ${i + 1}/${imageFiles.length} 분석 중 · ${file.name}`;
    if (i % 3 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    const id = makePhotoId({ name: file.name, size: file.size, lastModified: file.lastModified });
    if (known.has(id)) {
      skipped.push(file.name);
      continue;
    }
    try {
      let exifTime = null;
      try {
        exifTime = readCaptureTime(await file.arrayBuffer());
      } catch {
        exifTime = null;
      }
      const decoded = await decodeFile(file);
      let analysis;
      try {
        analysis = analyzeSource(decoded.source);
      } finally {
        decoded.cleanup();
      }
      added.push({
        id,
        name: file.name,
        takenAt: exifTime == null ? file.lastModified : exifTime,
        lastModified: file.lastModified,
        size: file.size,
        ...analysis,
      });
      known.add(id);
    } catch {
      failed.push(file.name);
    }
  }

  state.photos = [...state.photos, ...added];
  if (!state.selectedId && added.length) state.selectedId = added[0].id;
  setBusy(false);
  save();
  render();

  const parts = [];
  if (added.length) parts.push(`${added.length}장 추가`);
  if (skipped.length) parts.push(`${skipped.length}장 중복`);
  if (failed.length) parts.push(`${failed.length}장 읽기 실패`);
  if (invalid.length) parts.push(`${invalid.length}장 사진 아님`);
  toast(parts.join(" · ") || "추가된 사진이 없습니다.", failed.length > 0 || invalid.length > 0);

  if (failed.length) {
    notifyImport(
      `읽을 수 없는 파일: ${failed.slice(0, 3).join(", ")}${failed.length > 3 ? " 외" : ""}`
    );
  } else if (invalid.length) {
    notifyImport(`사진 파일이 아닙니다: ${invalid.slice(0, 3).map((f) => f.name).join(", ")}`);
  } else if (!added.length && skipped.length) {
    notifyImport("이미 추가된 사진입니다.");
  }
}

async function addSamples() {
  if (state.busy) {
    toast("사진을 분석하는 중입니다. 잠시만 기다려 주세요.");
    return;
  }
  notifyImport("");
  setBusy(true, "샘플 사진을 만드는 중…");
  await new Promise((resolve) => setTimeout(resolve, 0));
  try {
    const known = new Set(state.photos.map((photo) => photo.id));
    const added = [];
    for (let i = 0; i < SAMPLE_SPECS.length; i++) {
      el.progress.textContent = `샘플 사진 ${i + 1}/${SAMPLE_SPECS.length} 만드는 중…`;
      await new Promise((resolve) => setTimeout(resolve, 0));
      const photo = buildSamplePhoto(SAMPLE_SPECS[i], i);
      if (known.has(photo.id)) continue;
      known.add(photo.id);
      added.push(photo);
    }
    if (!added.length) {
      toast("샘플 사진이 이미 추가되어 있습니다.");
      return;
    }
    state.photos = [...state.photos, ...added];
    if (!state.selectedId) state.selectedId = added[0].id;
    save();
    render();
    toast(`샘플 사진 ${added.length}장을 추가했습니다. K/X 키로 빠르게 골라 보세요.`);
  } catch {
    toast("샘플 사진을 만들지 못했습니다. 브라우저를 새로고침해 주세요.", true);
  } finally {
    setBusy(false);
    render();
  }
}

function exportCsv() {
  if (!state.photos.length) {
    toast("내보낼 사진이 없습니다.");
    return;
  }
  try {
    const blob = new Blob(["\ufeff", toCsv(state.photos, state.decisions)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `burst-culling-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast(`CSV를 내보냈습니다. (${state.photos.length}행)`);
  } catch {
    toast("CSV 파일을 만들지 못했습니다.", true);
  }
}

function clearAll() {
  if (!state.photos.length) return;
  if (!window.confirm("추가한 사진과 모든 유지/제외 결정을 지울까요? 되돌릴 수 없습니다.")) {
    return;
  }
  state.photos = [];
  state.decisions = {};
  state.selectedId = null;
  state.filter = "all";
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  notifyImport("");
  render();
  toast("작업대를 비웠습니다.");
}

function selectFilter(filter) {
  state.filter = ["all", "pending", "keep", "reject"].includes(filter) ? filter : "all";
  state.selectedId = null;
  render();
}

function onBurstsClick(event) {
  const actionButton = event.target.closest("[data-action]");
  if (actionButton) {
    const action = actionButton.dataset.action;
    if (action === "keep" || action === "reject") {
      decide(actionButton.dataset.id, action === "keep" ? KEEP : REJECT);
      return;
    }
    if (action === "best") {
      applyBest(Number(actionButton.dataset.burst));
      return;
    }
  }
  const card = event.target.closest("[data-photo-id]");
  if (card) {
    state.selectedId = card.dataset.photoId;
    render();
    focusCard(state.selectedId);
  }
}

function onKeyDown(event) {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
  const tag = (event.target.tagName || "").toLowerCase();
  if (tag === "input" || tag === "select" || tag === "textarea" || event.target.isContentEditable) {
    return;
  }
  const list = currentVisible();
  if (!list.length) return;
  const key = event.key.toLowerCase();
  const index = list.findIndex((photo) => photo.id === state.selectedId);

  if (key === "arrowright" || key === "arrowdown") {
    event.preventDefault();
    const next = list[index < 0 ? 0 : (index + 1) % list.length];
    state.selectedId = next.id;
    render();
    focusCard(next.id);
  } else if (key === "arrowleft" || key === "arrowup") {
    event.preventDefault();
    const prev = list[index <= 0 ? list.length - 1 : index - 1];
    state.selectedId = prev.id;
    render();
    focusCard(prev.id);
  } else if (key === "k" || key === "x") {
    event.preventDefault();
    const id = state.selectedId || list[0].id;
    if (!state.selectedId) {
      state.selectedId = id;
      render();
    }
    decide(id, key === "k" ? KEEP : REJECT, { advance: true });
  } else if (key === "b") {
    event.preventDefault();
    const groups = currentGroups();
    let groupIndex = groups.findIndex((group) =>
      group.some((photo) => photo.id === state.selectedId)
    );
    if (groupIndex < 0) {
      groupIndex = groups.findIndex((group) =>
        group.some((photo) => photo.id === list[0].id)
      );
    }
    if (groupIndex >= 0) applyBest(groupIndex);
  } else if (key === "escape") {
    state.selectedId = null;
    render();
  }
}

el.pickButton.addEventListener("click", () => el.fileInput.click());
el.fileInput.addEventListener("change", () => {
  const files = Array.from(el.fileInput.files || []);
  el.fileInput.value = "";
  handleFiles(files);
});
el.sampleButton.addEventListener("click", addSamples);
el.gapSelect.addEventListener("change", () => {
  state.gapMs = GAP_OPTIONS.includes(Number(el.gapSelect.value))
    ? Number(el.gapSelect.value)
    : DEFAULT_GAP_MS;
  state.selectedId = null;
  save();
  render();
});
el.exportButton.addEventListener("click", exportCsv);
el.clearButton.addEventListener("click", clearAll);
el.bursts.addEventListener("click", onBurstsClick);
document.querySelectorAll("[data-filter]").forEach((button) => {
  button.addEventListener("click", () => selectFilter(button.dataset.filter));
});
document.addEventListener("keydown", onKeyDown);

["dragenter", "dragover"].forEach((type) => {
  el.dropzone.addEventListener(type, (event) => {
    event.preventDefault();
    el.dropzone.classList.add("is-dragging");
  });
});
["dragleave", "drop"].forEach((type) => {
  el.dropzone.addEventListener(type, (event) => {
    event.preventDefault();
    el.dropzone.classList.remove("is-dragging");
  });
});
el.dropzone.addEventListener("drop", (event) => {
  if (event.dataTransfer && event.dataTransfer.files.length) {
    handleFiles(event.dataTransfer.files);
  }
});
window.addEventListener("dragover", (event) => event.preventDefault());
window.addEventListener("drop", (event) => {
  if (el.dropzone.contains(event.target)) return;
  event.preventDefault();
  if (event.dataTransfer && event.dataTransfer.files.length) {
    handleFiles(event.dataTransfer.files);
  }
});

restore();
render();
