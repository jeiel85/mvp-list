import {
  CsvImportError,
  computeRecap,
  decodeCsvBuffer,
  getYearOptions,
  importCsv,
} from "./logic.js";
import { buildSlides } from "./slides.js";
import { createActions } from "./actions.js";
import { sampleCsv } from "./sample.js";

const STORAGE_KEY = "reading-recap:v1";
const MAX_BYTES = 5 * 1024 * 1024;
const $ = (id) => document.getElementById(id);

const dom = {
  uploadView: $("upload-view"),
  recapView: $("recap-view"),
  dropzone: $("dropzone"),
  fileInput: $("file-input"),
  fileStatus: $("file-status"),
  sampleBtn: $("sample-btn"),
  helpToggle: $("help-toggle"),
  helpPanel: $("help-panel"),
  resetBtn: $("reset-btn"),
  yearSelect: $("year-select"),
  sourceBadge: $("source-badge"),
  slides: $("slides"),
  dots: $("dots"),
  prevBtn: $("prev-btn"),
  nextBtn: $("next-btn"),
  slideStatus: $("slide-status"),
  exportBtn: $("export-btn"),
  copyBtn: $("copy-btn"),
  toast: $("toast"),
  canvas: $("poster-canvas"),
};

const state = { source: null, books: [], year: null, slide: 0, slides: [], summary: null };
let toastTimer = 0;
let dragDepth = 0;

const actions = createActions({
  state,
  dom,
  toast,
  saveState,
  showUploadView,
  storageKey: STORAGE_KEY,
});

function toast(message, kind = "info") {
  dom.toast.textContent = message;
  dom.toast.dataset.kind = kind;
  dom.toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { dom.toast.hidden = true; }, 4800);
}

function setFileStatus(message, kind = "info") {
  if (!message) {
    dom.fileStatus.hidden = true;
    dom.fileStatus.textContent = "";
    return;
  }
  dom.fileStatus.textContent = message;
  dom.fileStatus.className = kind === "error" ? "status status-error" : "status";
  dom.fileStatus.hidden = false;
}

function loadStored() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.books) || !data.books.length) return null;
    const books = data.books.filter((book) => book && typeof book.title === "string");
    if (!books.length) return null;
    return {
      source: data.source === "storygraph" ? "storygraph" : "goodreads",
      books,
      year: Number(data.year) || null,
    };
  } catch {
    return null;
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      source: state.source,
      books: state.books,
      year: Number(state.year),
    }));
    return true;
  } catch {
    return false;
  }
}

function showUploadView() {
  dom.uploadView.hidden = false;
  dom.recapView.hidden = true;
  dom.fileStatus.hidden = true;
  dom.slides.innerHTML = "";
  dom.dots.innerHTML = "";
  state.slides = [];
  state.slide = 0;
  state.summary = null;
}

function renderYearOptions(years) {
  dom.yearSelect.innerHTML = years.map((year) => (
    `<option value="${year}"${Number(state.year) === year ? " selected" : ""}>${year}년</option>`
  )).join("");
}

function renderStory() {
  const summary = computeRecap(state.books, Number(state.year));
  const slides = buildSlides(summary);
  state.summary = summary;
  state.slides = slides;
  state.slide = 0;
  dom.slides.innerHTML = slides.map((slide, index) => (
    `<article class="slide${index === 0 ? " is-active" : ""}" data-index="${index}" aria-hidden="${index === 0 ? "false" : "true"}">${slide.html}</article>`
  )).join("");
  dom.dots.innerHTML = slides.map((slide, index) => (
    `<button type="button" class="dot" data-index="${index}" aria-label="${index + 1}장: ${slide.label}"${index === 0 ? ' aria-current="step"' : ""}></button>`
  )).join("");
  if (dom.yearSelect.value !== String(state.year)) dom.yearSelect.value = String(state.year);
  dom.prevBtn.disabled = true;
  dom.nextBtn.disabled = slides.length <= 1;
  dom.slideStatus.textContent = `${summary.year}년 읽기 결산, 1장 ${slides[0].label}`;
}

function goToSlide(index) {
  if (!state.slides.length) return;
  const target = Math.max(0, Math.min(state.slides.length - 1, Number(index) || 0));
  state.slide = target;
  [...dom.slides.children].forEach((slide, i) => {
    const active = i === target;
    slide.classList.toggle("is-active", active);
    slide.setAttribute("aria-hidden", active ? "false" : "true");
  });
  [...dom.dots.children].forEach((dot, i) => {
    if (i === target) dot.setAttribute("aria-current", "step");
    else dot.removeAttribute("aria-current");
  });
  dom.prevBtn.disabled = target === 0;
  dom.nextBtn.disabled = target === state.slides.length - 1;
  dom.slideStatus.textContent = `${target + 1}장 / ${state.slides.length}장, ${state.slides[target].label}`;
}

function openRecap({ imported = null, storageFailed = false, restored = false } = {}) {
  const years = getYearOptions(state.books);
  if (!years.length) {
    showUploadView();
    setFileStatus("완독 날짜가 있는 책을 찾지 못했어요. CSV의 날짜 열을 확인해 주세요.", "error");
    return;
  }
  if (!years.includes(Number(state.year))) state.year = years[0];
  renderYearOptions(years);
  renderStory();
  dom.uploadView.hidden = true;
  dom.recapView.hidden = false;
  dom.sourceBadge.textContent = state.source === "storygraph" ? "스토리그래프 CSV" : "굿리즈 CSV";
  setFileStatus("");

  const notes = [];
  if (restored) notes.push("지난번에 보던 기록을 불러왔어요.");
  if (imported) {
    notes.push(`책 ${imported.books.length}권을 불러왔어요.`);
    if (imported.skipped) notes.push(`제목이 없는 ${imported.skipped}권은 건너뛰었어요.`);
    if (imported.undatedRead) notes.push(`완독 날짜가 없는 ${imported.undatedRead}권은 연도 결산에서 빠졌어요.`);
  }
  if (storageFailed) notes.push("브라우저 저장 공간이 부족해 이번 세션에서만 볼 수 있어요.");
  if (notes.length) toast(notes.join(" "), storageFailed ? "error" : "info");
}

async function handleFiles(files) {
  const file = files && files[0];
  if (!file) return;
  const csvLike = /\.csv$/i.test(file.name)
    || ["text/csv", "text/comma-separated-values", "application/vnd.ms-excel"].includes(file.type);
  if (!csvLike) {
    setFileStatus("CSV 파일(.csv)만 올릴 수 있어요. 내보내기 파일을 확인해 주세요.", "error");
    return;
  }
  if (file.size > MAX_BYTES) {
    setFileStatus("파일이 너무 커요. 5MB 이하의 CSV를 올려 주세요.", "error");
    return;
  }
  setFileStatus(`‘${file.name}’을 읽는 중…`);
  try {
    const buffer = await file.arrayBuffer();
    const result = importCsv(decodeCsvBuffer(buffer));
    state.source = result.source;
    state.books = result.books;
    state.year = getYearOptions(result.books)[0] ?? null;
    const saved = saveState();
    openRecap({ imported: result, storageFailed: !saved });
  } catch (error) {
    if (error instanceof CsvImportError) setFileStatus(error.message, "error");
    else setFileStatus("파일을 읽는 중 문제가 생겼어요. 다른 CSV로 다시 시도해 주세요.", "error");
  }
}

function loadSample() {
  try {
    const result = importCsv(sampleCsv);
    state.source = result.source;
    state.books = result.books;
    state.year = getYearOptions(result.books)[0] ?? null;
    const saved = saveState();
    openRecap({ imported: result, storageFailed: !saved });
  } catch {
    setFileStatus("샘플을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.", "error");
  }
}

function bindEvents() {
  dom.fileInput.addEventListener("change", () => {
    handleFiles(dom.fileInput.files);
    dom.fileInput.value = "";
  });

  dom.dropzone.addEventListener("dragenter", (event) => {
    event.preventDefault();
    dragDepth++;
    dom.dropzone.classList.add("is-dragging");
  });
  dom.dropzone.addEventListener("dragover", (event) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  });
  dom.dropzone.addEventListener("dragleave", (event) => {
    event.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dom.dropzone.classList.remove("is-dragging");
  });
  dom.dropzone.addEventListener("drop", (event) => {
    event.preventDefault();
    dragDepth = 0;
    dom.dropzone.classList.remove("is-dragging");
    const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    if (file) handleFiles([file]);
  });

  dom.sampleBtn.addEventListener("click", loadSample);
  dom.helpToggle.addEventListener("click", () => {
    const expanded = dom.helpToggle.getAttribute("aria-expanded") === "true";
    dom.helpToggle.setAttribute("aria-expanded", String(!expanded));
    dom.helpToggle.textContent = expanded ? "CSV 준비 방법" : "CSV 준비 방법 닫기";
    dom.helpPanel.hidden = expanded;
  });

  dom.resetBtn.addEventListener("click", actions.resetApp);
  dom.yearSelect.addEventListener("change", () => {
    state.year = Number(dom.yearSelect.value);
    saveState();
    renderStory();
    toast(`${state.year}년 결산으로 바꿨어요.`);
  });
  dom.prevBtn.addEventListener("click", () => goToSlide(state.slide - 1));
  dom.nextBtn.addEventListener("click", () => goToSlide(state.slide + 1));
  dom.dots.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-index]");
    if (button) goToSlide(Number(button.dataset.index));
  });
  dom.exportBtn.addEventListener("click", actions.exportPoster);
  dom.copyBtn.addEventListener("click", actions.copySummary);

  document.addEventListener("keydown", (event) => {
    if (dom.recapView.hidden || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const tag = event.target && event.target.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      goToSlide(state.slide - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      goToSlide(state.slide + 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      goToSlide(0);
    } else if (event.key === "End") {
      event.preventDefault();
      goToSlide(state.slides.length - 1);
    }
  });
}

function init() {
  bindEvents();
  const saved = loadStored();
  if (saved) {
    state.source = saved.source;
    state.books = saved.books;
    state.year = saved.year;
    openRecap({ restored: true });
  } else {
    showUploadView();
  }
}

init();
