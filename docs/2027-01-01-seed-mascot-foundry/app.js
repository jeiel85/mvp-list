// UI wiring for 씨앗 마스코트 공방.
import {
  BODY_PARTS, DEFAULT_SEED, PALETTE_LABELS, PART_NAMES, VARIANTS,
  changeSeed, cleanSeed, createState, decodeState, encodeState, randomSeed,
  rerollAll, rerollPart, setPaletteColor, setPart, toggleLock,
} from "./logic.js";
import { GRID, IDLE_FRAMES } from "./render.js";
import {
  addItem, cleanName, readGallery, removeItem, renameItem, renderGallery,
  writeGallery, itemState,
} from "./gallery.js";
import {
  downloadBlob, drawGridToCanvas, renderPngBlob, renderSheetBlob, safeFileName,
} from "./exporter.js";

const THEME_KEY = "seed-mascot-foundry:theme";
const PART_LABELS = { head: "머리", eyes: "눈", ears: "귀·뿔", body: "몸", palette: "팔레트" };
const PART_PARTICLE = { head: "를", eyes: "을", ears: "을", body: "을", palette: "를" };

const $ = (id) => document.getElementById(id);
const stage = $("stage");
const preview = $("preview");
const previewCtx = preview.getContext("2d");
const seedForm = $("seedForm");
const seedInput = $("seedInput");
const seedError = $("seedError");
const seedSummary = $("seedSummary");
const themeBtn = $("themeBtn");
const pngSize = $("pngSize");
const galleryList = $("galleryList");
const galleryEmpty = $("galleryEmpty");
const toastEl = $("toast");

let state = decodeState(location.hash) || createState(DEFAULT_SEED);
let theme = "dark";
try {
  if (localStorage.getItem(THEME_KEY) === "light") theme = "light";
} catch { /* storage unavailable */ }
let galleryItems = readGallery();
let animFrame = 0;
let animTimer = 0;
let toastTimer = 0;

const partSelects = {};
const lockButtons = {};
const rerollButtons = {};
const paletteInputs = [];

function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2600);
}

function showSeedError(message) {
  if (message) {
    seedError.textContent = message;
    seedError.hidden = false;
    seedInput.setAttribute("aria-invalid", "true");
  } else {
    seedError.textContent = "";
    seedError.hidden = true;
    seedInput.removeAttribute("aria-invalid");
  }
}

function syncHash() {
  try {
    history.replaceState(null, "", "#" + encodeState(state));
  } catch { /* history may be locked (file://) */ }
}

function drawPreview() {
  previewCtx.clearRect(0, 0, preview.width, preview.height);
  drawGridToCanvas(previewCtx, state, animFrame, preview.width / GRID);
}

function updateSummary() {
  const p = state.parts;
  const names = [VARIANTS.head[p.head], VARIANTS.eyes[p.eyes], VARIANTS.ears[p.ears], VARIANTS.body[p.body]];
  seedSummary.textContent = "";
  const strong = document.createElement("strong");
  strong.textContent = state.seed;
  seedSummary.append("씨앗: ", strong, " · " + names.join(" / "));
  preview.setAttribute(
    "aria-label",
    `씨앗 '${state.seed}'로 만든 픽셀 마스코트 미리보기: ${names.join(", ")}`,
  );
}

function renderAll() {
  seedInput.value = state.seed;
  for (const part of BODY_PARTS) partSelects[part].value = String(state.parts[part]);
  paletteInputs.forEach((input, i) => { input.value = state.palette[i]; });
  for (const part of PART_NAMES) {
    const btn = lockButtons[part];
    const locked = !!state.locks[part];
    btn.setAttribute("aria-pressed", String(locked));
    btn.textContent = locked ? "잠김" : "잠금";
    btn.setAttribute("aria-label", `${PART_LABELS[part]} 잠금 ${locked ? "해제" : "설정"}`);
  }
  updateSummary();
  syncHash();
  drawPreview();
}

function renderSoft() {
  updateSummary();
  syncHash();
  drawPreview();
}

function apply(next) {
  if (!next) return;
  state = next;
  animFrame = 0;
  renderAll();
}

function buildControls() {
  for (const part of BODY_PARTS) {
    const select = document.querySelector(`[data-part-select="${part}"]`);
    VARIANTS[part].forEach((label, i) => {
      const opt = document.createElement("option");
      opt.value = String(i);
      opt.textContent = label;
      select.append(opt);
    });
    partSelects[part] = select;
    select.addEventListener("change", () => {
      apply(setPart(state, part, Number(select.value)));
    });
  }

  document.querySelectorAll("[data-lock]").forEach((btn) => {
    const part = btn.dataset.lock;
    lockButtons[part] = btn;
    btn.addEventListener("click", () => apply(toggleLock(state, part)));
  });

  document.querySelectorAll("[data-reroll]").forEach((btn) => {
    const part = btn.dataset.reroll;
    rerollButtons[part] = btn;
    btn.addEventListener("click", () => {
      apply(rerollPart(state, part));
      toast(`${PART_LABELS[part]}${PART_PARTICLE[part]} 새로 섞었어요.`);
    });
  });

  const paletteHost = $("paletteInputs");
  PALETTE_LABELS.forEach((label, i) => {
    const wrap = document.createElement("label");
    wrap.className = "swatch";
    const input = document.createElement("input");
    input.type = "color";
    input.value = state.palette[i];
    input.setAttribute("aria-label", `${label} 색상`);
    const span = document.createElement("span");
    span.textContent = label;
    wrap.append(input, span);
    paletteHost.append(wrap);
    input.addEventListener("input", () => {
      state = setPaletteColor(state, i, input.value);
      renderSoft();
    });
    paletteInputs.push(input);
  });
}

function applyTheme() {
  const dark = theme === "dark";
  stage.dataset.theme = theme;
  themeBtn.textContent = `배경: ${dark ? "어두움" : "밝음"}`;
  themeBtn.setAttribute("aria-pressed", String(dark));
  themeBtn.setAttribute("aria-label", dark ? "미리보기 배경을 밝게 바꾸기" : "미리보기 배경을 어둡게 바꾸기");
}

function startAnimation() {
  clearInterval(animTimer);
  let reduce = false;
  try {
    reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch { reduce = false; }
  if (reduce) {
    animFrame = 0;
    drawPreview();
    return;
  }
  animTimer = setInterval(() => {
    animFrame = (animFrame + 1) % IDLE_FRAMES;
    drawPreview();
  }, 420);
}

async function exportPng() {
  const size = Number(pngSize.value) || 256;
  const blob = await renderPngBlob(state, size);
  if (!blob) {
    toast("이미지를 만들지 못했어요. 다시 시도해 주세요.");
    return;
  }
  downloadBlob(blob, `mascot-${safeFileName(state.seed)}-${size}.png`);
  toast(`${size}×${size} 투명 PNG를 내보냈어요.`);
}

async function exportSheet() {
  const blob = await renderSheetBlob(state);
  if (!blob) {
    toast("이미지를 만들지 못했어요. 다시 시도해 주세요.");
    return;
  }
  downloadBlob(blob, `mascot-${safeFileName(state.seed)}-sheet.png`);
  toast("4컷 스프라이트 시트(320×80)를 내보냈어요.");
}

async function shareLink() {
  syncHash();
  const url = location.href;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(url);
      toast("공유 링크를 복사했어요.");
      return;
    }
  } catch { /* fall through to manual copy hint */ }
  toast("주소창의 링크를 복사해 주세요. 씨앗과 설정이 링크에 담겨 있어요.");
}

function renderGalleryUI() {
  renderGallery({
    listEl: galleryList,
    emptyEl: galleryEmpty,
    items: galleryItems,
    onLoad: (item) => {
      const next = itemState(item);
      if (!next) {
        toast("이 항목은 불러올 수 없어요.");
        return;
      }
      showSeedError("");
      apply(next);
      toast(`‘${item.name}’ 불러왔어요.`);
    },
    onRename: (item) => {
      let input = null;
      try { input = window.prompt("새 이름을 입력하세요 (최대 30자)", item.name); } catch { input = null; }
      if (input == null) return;
      const clean = cleanName(input);
      if (!clean) {
        toast("이름을 입력해 주세요.");
        return;
      }
      galleryItems = renameItem(galleryItems, item.id, clean);
      if (!writeGallery(galleryItems)) toast("저장 공간에 쓰지 못했어요.");
      renderGalleryUI();
      toast("이름을 바꿨어요.");
    },
    onDelete: (item) => {
      let ok = false;
      try { ok = window.confirm(`‘${item.name}’ 삭제할까요?`); } catch { ok = false; }
      if (!ok) return;
      galleryItems = removeItem(galleryItems, item.id);
      if (!writeGallery(galleryItems)) toast("저장 공간에 쓰지 못했어요.");
      renderGalleryUI();
      toast("갤러리에서 삭제했어요.");
    },
  });
}

function bindEvents() {
  seedForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const value = cleanSeed(seedInput.value);
    if (!value) {
      showSeedError("씨앗 문장을 입력해 주세요.");
      seedInput.focus();
      return;
    }
    showSeedError("");
    const next = changeSeed(state, value);
    if (!next) {
      showSeedError("씨앗 문장을 입력해 주세요.");
      return;
    }
    apply(next);
    toast(`‘${value}’ 씨앗으로 만들었어요.`);
  });

  seedInput.addEventListener("input", () => {
    if (seedError.hidden === false) showSeedError("");
  });

  $("randomSeedBtn").addEventListener("click", () => {
    showSeedError("");
    const seed = randomSeed();
    const next = changeSeed(state, seed);
    apply(next);
    toast(`새 씨앗을 뽑았어요: ${seed}`);
  });

  $("rerollAllBtn").addEventListener("click", () => {
    apply(rerollAll(state));
    toast("잠기지 않은 부품을 모두 섞었어요.");
  });

  themeBtn.addEventListener("click", () => {
    theme = theme === "dark" ? "light" : "dark";
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* ignore */ }
    applyTheme();
  });

  $("pngBtn").addEventListener("click", () => { exportPng(); });
  $("sheetBtn").addEventListener("click", () => { exportSheet(); });
  $("shareBtn").addEventListener("click", () => { shareLink(); });

  $("saveBtn").addEventListener("click", () => {
    const nameInput = $("saveName");
    const nextItems = addItem(galleryItems, state, nameInput.value);
    galleryItems = nextItems;
    const ok = writeGallery(galleryItems);
    renderGalleryUI();
    if (!ok) {
      toast("저장 공간을 쓸 수 없어요. 브라우저 저장이 막혀 있을 수 있어요.");
      return;
    }
    nameInput.value = "";
    toast(`갤러리에 저장했어요: ${nextItems[0].name}`);
  });

  window.addEventListener("hashchange", () => {
    const next = decodeState(location.hash);
    if (!next) return;
    showSeedError("");
    apply(next);
  });
}

buildControls();
applyTheme();
renderGalleryUI();
bindEvents();
renderAll();
startAnimation();
