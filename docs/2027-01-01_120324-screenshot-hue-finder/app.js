import {
  rgbToHex, hexToRgb, searchLibrary, nearestLookalikes, formatBytes, classifyOrientation,
} from "./logic.js";
import * as store from "./storage.js";
import { analyzeFile, buildRecordFromSource, isImageFile, approxBytesFromDataUrl } from "./analysis.js";
import { createSampleCanvases } from "./samples.js";
import { renderContactSheet } from "./export.js";

const MAX_SKETCH = 5;
const MAX_EXPORT = 60;
const ORIENT_LABEL = { wide: "가로", tall: "세로", square: "정사각" };
const $ = (id) => document.getElementById(id);

const els = {
  shelfStat: $("shelfStat"),
  queryForm: $("queryForm"),
  queryInput: $("queryInput"),
  clearQueryBtn: $("clearQueryBtn"),
  queryError: $("queryError"),
  palettePanel: $("palettePanel"),
  paletteCount: $("paletteCount"),
  pickColor: $("pickColor"),
  addPaletteBtn: $("addPaletteBtn"),
  paletteSearchBtn: $("paletteSearchBtn"),
  paletteClearBtn: $("paletteClearBtn"),
  paletteChips: $("paletteChips"),
  importBtn: $("importBtn"),
  folderBtn: $("folderBtn"),
  sampleBtn: $("sampleBtn"),
  exportBtn: $("exportBtn"),
  clearLibBtn: $("clearLibBtn"),
  fileInput: $("fileInput"),
  folderInput: $("folderInput"),
  emptyImportBtn: $("emptyImportBtn"),
  emptySampleBtn: $("emptySampleBtn"),
  importStatus: $("importStatus"),
  resultsSection: $("resultsSection"),
  resultsTitle: $("resultsTitle"),
  resultsMeta: $("resultsMeta"),
  emptyState: $("emptyState"),
  noResults: $("noResults"),
  noResultsText: $("noResultsText"),
  resetFiltersBtn: $("resetFiltersBtn"),
  resultGrid: $("resultGrid"),
  detailView: $("detailView"),
  dropOverlay: $("dropOverlay"),
  toast: $("toast"),
};

const state = {
  items: [],
  loading: true,
  query: "",
  paletteColors: [],
  paletteActive: false,
  view: "grid",
  detailId: null,
  pickMode: false,
  importing: false,
  parsed: { unknown: [], colors: [] },
  results: [],
};

function makeEl(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function boot() {
  let stored = null;
  try {
    stored = await store.loadAll();
  } catch {
    stored = null;
  }
  if (Array.isArray(stored)) {
    state.items = stored.filter((rec) => rec && rec.id && rec.preview && Array.isArray(rec.palette));
  }
  state.loading = false;
  renderPalette();
  refresh();
  if (stored === null) {
    showToast("브라우저 저장소를 사용할 수 없어 이번 세션에만 보관합니다.");
  }
}

function refresh() {
  const paletteColors = state.paletteActive ? state.paletteColors : null;
  const found = searchLibrary(state.items, state.query, paletteColors);
  state.parsed = found.parsed;
  state.results = found.results;
  renderQueryFeedback();
  renderShelfStat();
  const inDetail = state.view === "detail" && state.items.some((it) => it.id === state.detailId);
  if (inDetail) {
    els.resultsSection.hidden = true;
    els.detailView.hidden = false;
    renderDetail();
  } else {
    if (state.view === "detail") {
      state.view = "grid";
      state.detailId = null;
      state.pickMode = false;
    }
    els.resultsSection.hidden = false;
    els.detailView.hidden = true;
    els.detailView.replaceChildren();
    renderResults();
  }
}

function renderQueryFeedback() {
  const unknown = state.parsed.unknown || [];
  els.queryError.hidden = unknown.length === 0;
  els.queryError.textContent = unknown.length
    ? `알 수 없는 검색어: ${unknown.join(", ")} — 색 이름·#헥스, dark/light, wide/tall/square, vivid/muted, -제외 토큰을 확인해 주세요.`
    : "";
  els.clearQueryBtn.hidden = els.queryInput.value.length === 0;
}

function renderShelfStat() {
  if (state.loading) {
    els.shelfStat.textContent = "서랍을 여는 중…";
    return;
  }
  els.shelfStat.textContent = state.items.length
    ? `서랍 ${state.items.length}장`
    : "서랍 비어 있음";
}

function describeFilters() {
  const parts = [];
  const q = state.query.trim();
  if (q) parts.push(`‘${q}’`);
  if (state.paletteActive) parts.push(`팔레트 ${state.paletteColors.length}색`);
  return parts.join(" + ");
}

function renderResults() {
  const total = state.items.length;
  const results = state.results;
  const hasFilter = state.query.trim() !== "" || state.paletteActive;
  els.resultsTitle.textContent = hasFilter ? "수색 결과" : "수색대 서랍";

  if (state.loading) {
    els.resultsMeta.textContent = "서랍을 여는 중…";
  } else if (!total) {
    els.resultsMeta.textContent = "아직 정리된 컷이 없습니다.";
  } else if (hasFilter) {
    els.resultsMeta.textContent = `${total}장 중 ${results.length}장을 찾았습니다${state.paletteActive ? " · 팔레트 유사도 순" : ""}`;
  } else {
    els.resultsMeta.textContent = `총 ${total}장 · 최근에 넣은 순`;
  }

  els.emptyState.hidden = !(!state.loading && total === 0);
  els.noResults.hidden = !(total > 0 && results.length === 0);
  if (total > 0 && results.length === 0) {
    const filters = describeFilters();
    els.noResultsText.textContent = filters
      ? `${filters} 조건에 맞는 컷이 없습니다. 색 범위나 제외 토큰을 조금 넓혀 보세요.`
      : "조건에 맞는 컷이 없습니다. 검색 조건을 바꿔 보세요.";
  }
  els.resultGrid.replaceChildren();
  els.resultGrid.hidden = results.length === 0;
  for (const result of results) {
    els.resultGrid.append(createCard(result.image, result.score));
  }
}

function createCard(image, score) {
  const card = makeEl("button", "shot-card");
  card.type = "button";
  card.setAttribute("aria-label", `${image.name}, ${image.width}×${image.height}, 상세 보기`);

  const thumb = makeEl("div", "shot-thumb");
  const img = document.createElement("img");
  img.src = image.preview;
  img.alt = "";
  img.loading = "lazy";
  img.decoding = "async";
  thumb.append(img);
  const orient = image.orientation || classifyOrientation(image.width, image.height);
  thumb.append(makeEl("span", "orient-badge", ORIENT_LABEL[orient] || "정사각"));
  if (state.paletteActive) {
    thumb.append(makeEl("span", "score-badge", `유사 ${score}%`));
  }

  const body = makeEl("div", "shot-body");
  body.append(makeEl("p", "shot-name", image.name));
  const stats = image.stats || { brightness: 0 };
  body.append(makeEl("p", "shot-meta", `${image.width}×${image.height} · 밝기 ${Math.round(stats.brightness || 0)}`));
  const strip = makeEl("div", "palette-strip");
  strip.setAttribute("aria-hidden", "true");
  for (const swatch of (image.palette || []).slice(0, 5)) {
    const dot = makeEl("span");
    dot.style.backgroundColor = swatch.hex;
    strip.append(dot);
  }
  body.append(strip);
  card.append(thumb, body);
  card.addEventListener("click", () => openDetail(image.id));
  return card;
}

function renderPalette() {
  const colors = state.paletteColors;
  els.paletteChips.replaceChildren();
  if (!colors.length) {
    els.paletteChips.append(makeEl("span", "chips-empty", "아직 담은 색이 없습니다. 색을 골라 담아 보세요."));
  }
  colors.forEach((color, index) => {
    const chip = makeEl("button", "palette-chip");
    chip.type = "button";
    chip.setAttribute("aria-label", `${color.hex} 팔레트에서 빼기`);
    const dot = makeEl("span", "dot");
    dot.style.backgroundColor = color.hex;
    chip.append(dot, makeEl("span", "", color.hex), makeEl("span", "remove", "×"));
    chip.addEventListener("click", () => removePaletteColor(index));
    els.paletteChips.append(chip);
  });
  els.paletteCount.textContent = `${colors.length}색`;
  els.paletteSearchBtn.disabled = colors.length === 0;
  els.paletteSearchBtn.textContent = state.paletteActive ? "팔레트 검색 끄기" : "이 팔레트로 찾기";
  els.paletteSearchBtn.setAttribute("aria-pressed", String(state.paletteActive));
  els.paletteSearchBtn.classList.toggle("btn-primary", !state.paletteActive);
  els.paletteClearBtn.hidden = colors.length === 0;
}

function scrollToDetail() {
  try {
    els.detailView.scrollIntoView({ block: "start" });
  } catch {
    try { window.scrollTo(0, 0); } catch { /* noop */ }
  }
}

function focusDetailBack() {
  const back = els.detailView.querySelector(".detail-top .btn");
  if (back && typeof back.focus === "function") {
    try { back.focus({ preventScroll: true }); } catch { /* noop */ }
  }
}

function openDetail(id) {
  state.view = "detail";
  state.detailId = id;
  state.pickMode = false;
  refresh();
  scrollToDetail();
  focusDetailBack();
}

function goBack() {
  state.view = "grid";
  state.detailId = null;
  state.pickMode = false;
  refresh();
  try { els.resultsSection.scrollIntoView({ block: "start" }); } catch { /* noop */ }
  try {
    els.resultsTitle.tabIndex = -1;
    els.resultsTitle.focus({ preventScroll: true });
  } catch { /* noop */ }
}

function mimeLabel(mime) {
  if (!mime) return "이미지";
  const part = String(mime).split("/").pop() || "이미지";
  if (part === "jpeg") return "JPG";
  if (part === "svg+xml") return "SVG";
  return part.toUpperCase();
}

function statRow(label, value, fillClass) {
  const row = makeEl("div", "stat-row");
  row.append(makeEl("span", "label", label));
  const bar = makeEl("div", "stat-bar");
  const fill = makeEl("i", fillClass);
  fill.style.width = `${Math.max(0, Math.min(100, Math.round(value)))}%`;
  bar.append(fill);
  row.append(bar, makeEl("span", "value", `${Math.round(value)}`));
  return row;
}

function renderDetail() {
  const item = state.items.find((it) => it.id === state.detailId);
  if (!item) return;
  els.detailView.replaceChildren();

  const top = makeEl("div", "detail-top");
  const back = makeEl("button", "btn btn-small", "← 수색 결과로");
  back.type = "button";
  back.addEventListener("click", goBack);
  const del = makeEl("button", "btn btn-small btn-quiet", "이 컷 서랍에서 빼기");
  del.type = "button";
  del.addEventListener("click", () => deleteItem(item.id));
  top.append(back, del);

  const title = makeEl("h2", "detail-title", item.name);
  title.id = "detailName";
  const orient = item.orientation || classifyOrientation(item.width, item.height);
  const addedDate = item.addedAt ? new Date(item.addedAt).toLocaleDateString("ko-KR") : "-";
  const meta = makeEl(
    "p",
    "detail-meta",
    `${item.width}×${item.height} · ${mimeLabel(item.mime)} · ${formatBytes(item.size)} · ${addedDate} 추가`
  );

  const grid = makeEl("div", "detail-grid");

  const figure = makeEl("figure", "detail-figure");
  if (state.pickMode) figure.classList.add("picking");
  const canvas = document.createElement("canvas");
  canvas.id = "sampleCanvas";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `${item.name} 미리보기. 색 따기를 켜고 누르면 그 지점의 색을 팔레트에 담습니다.`);
  canvas.textContent = "이미지 미리보기를 표시할 수 없습니다.";
  const hint = makeEl(
    "p",
    "pick-hint",
    state.pickMode
      ? "이미지를 눌러 그 지점의 색을 팔레트에 담으세요. 팔레트 검색이 함께 켜집니다."
      : "‘이미지에서 색 따기’를 켜고 이미지를 누르면 그 지점의 색을 뽑아 팔레트에 담을 수 있어요."
  );
  hint.id = "pickHint";
  figure.append(canvas, hint);

  const img = new Image();
  img.onload = () => {
    canvas.width = img.naturalWidth || 640;
    canvas.height = img.naturalHeight || 400;
    const cctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!cctx) return;
    cctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    canvas.dataset.ready = "1";
  };
  img.onerror = () => {
    hint.textContent = "미리보기를 불러오지 못했습니다. 파일을 다시 넣어 보세요.";
  };
  img.src = item.preview;

  canvas.addEventListener("click", (event) => {
    if (!state.pickMode) return;
    if (canvas.dataset.ready !== "1" || !canvas.width || !canvas.height) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(0, Math.min(canvas.width - 1, Math.floor(((event.clientX - rect.left) / rect.width) * canvas.width)));
    const y = Math.max(0, Math.min(canvas.height - 1, Math.floor(((event.clientY - rect.top) / rect.height) * canvas.height)));
    try {
      const ctx = canvas.getContext("2d");
      const data = ctx.getImageData(x, y, 1, 1).data;
      addSampledColor(rgbToHex(data[0], data[1], data[2]));
    } catch {
      showToast("이 이미지에서는 색을 뽑을 수 없습니다.");
    }
  });

  const info = makeEl("div", "detail-info");
  const actions = makeEl("div", "detail-actions");
  const pickBtn = makeEl("button", "btn btn-small", state.pickMode ? "색 따기 그만두기" : "이미지에서 색 따기");
  pickBtn.type = "button";
  pickBtn.id = "pickFromImageBtn";
  pickBtn.setAttribute("aria-pressed", String(state.pickMode));
  if (state.pickMode) pickBtn.classList.add("btn-primary");
  pickBtn.addEventListener("click", () => {
    state.pickMode = !state.pickMode;
    renderDetail();
  });
  const usePaletteBtn = makeEl("button", "btn btn-small btn-primary", "이 컷 팔레트로 찾기");
  usePaletteBtn.type = "button";
  usePaletteBtn.id = "usePaletteBtn";
  usePaletteBtn.addEventListener("click", () => {
    const colors = (item.palette || []).slice(0, 4).map((s) => ({ r: s.r, g: s.g, b: s.b, hex: s.hex }));
    if (!colors.length) {
      showToast("이 컷에서 팔레트를 뽑지 못했습니다.");
      return;
    }
    state.paletteColors = colors;
    state.paletteActive = true;
    els.palettePanel.open = true;
    renderPalette();
    showToast("이 컷의 대표 색으로 비슷한 컷을 찾습니다.");
    goBack();
  });
  actions.append(pickBtn, usePaletteBtn);
  info.append(actions);

  const palSection = makeEl("section", "detail-section");
  palSection.append(
    makeEl("h3", "", "팔레트"),
    makeEl("p", "hint", "색을 누르면 헥스 코드가 복사됩니다.")
  );
  const swatchGrid = makeEl("div", "swatch-grid");
  for (const sw of item.palette || []) {
    const swatchBtn = makeEl("button", "swatch-btn");
    swatchBtn.type = "button";
    swatchBtn.setAttribute("aria-label", `${sw.hex} 복사`);
    const dot = makeEl("span", "swatch-dot");
    dot.style.backgroundColor = sw.hex;
    swatchBtn.append(dot, makeEl("span", "", sw.hex), makeEl("span", "copy-label", "복사"));
    swatchBtn.addEventListener("click", async () => {
      const ok = await copyToClipboard(sw.hex);
      showToast(ok ? `${sw.hex} 복사됨` : `${sw.hex} — 길게 눌러 복사해 주세요`);
    });
    swatchGrid.append(swatchBtn);
  }
  if (!swatchGrid.childElementCount) {
    swatchGrid.append(makeEl("p", "look-empty", "추출된 팔레트가 없습니다."));
  }
  palSection.append(swatchGrid);
  info.append(palSection);

  const stats = item.stats || { brightness: 0, colorfulness: 0 };
  const statsSection = makeEl("section", "detail-section");
  statsSection.append(makeEl("h3", "", "색 통계"));
  statsSection.append(statRow("밝기", stats.brightness || 0, "brightness"));
  statsSection.append(statRow("색감", stats.colorfulness || 0, "colorfulness"));
  const facts = makeEl("div", "fact-grid");
  const factData = [
    ["크기", `${item.width}×${item.height}`],
    ["비율", ORIENT_LABEL[orient] || "정사각"],
    ["형식·용량", `${mimeLabel(item.mime)} · ${formatBytes(item.size)}`],
    ["넣은 날", addedDate],
  ];
  for (const [key, value] of factData) {
    const fact = makeEl("div", "fact");
    fact.append(makeEl("span", "k", key), makeEl("span", "v", value));
    facts.append(fact);
  }
  statsSection.append(facts);
  info.append(statsSection);

  const lookSection = makeEl("section", "detail-section");
  lookSection.append(makeEl("h3", "", "닮은 컷"));
  const looks = nearestLookalikes(item, state.items, 5);
  if (!looks.length) {
    lookSection.append(makeEl("p", "look-empty", "다른 컷을 더 넣으면 팔레트와 밝기가 닮은 컷을 추천해 드려요."));
  } else {
    const list = makeEl("div", "look-list");
    for (const look of looks) {
      const card = makeEl("button", "look-card");
      card.type = "button";
      card.setAttribute("aria-label", `${look.image.name}, 유사도 ${look.score}%, 상세 보기`);
      const thumb = document.createElement("img");
      thumb.src = look.image.preview;
      thumb.alt = "";
      thumb.loading = "lazy";
      card.append(
        thumb,
        makeEl("span", "look-name", look.image.name),
        makeEl("span", "look-score", `${look.score}%`)
      );
      card.addEventListener("click", () => {
        state.detailId = look.image.id;
        state.pickMode = false;
        refresh();
        scrollToDetail();
        focusDetailBack();
      });
      list.append(card);
    }
    lookSection.append(list);
  }
  info.append(lookSection);

  grid.append(figure, info);
  els.detailView.append(top, title, meta, grid);
}

async function copyToClipboard(text) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through to legacy copy */ }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "0";
    area.style.left = "-9999px";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return Boolean(ok);
  } catch {
    return false;
  }
}

function addPaletteColor(hex, activate) {
  const rgb = hexToRgb(hex);
  if (!rgb) return "invalid";
  const normalized = rgbToHex(rgb.r, rgb.g, rgb.b);
  if (state.paletteColors.some((c) => c.hex === normalized)) {
    if (activate) state.paletteActive = true;
    return "duplicate";
  }
  if (state.paletteColors.length >= MAX_SKETCH) return "full";
  state.paletteColors.push({ r: rgb.r, g: rgb.g, b: rgb.b, hex: normalized });
  if (activate) state.paletteActive = true;
  return "added";
}

function addPaletteFromInput() {
  const hex = els.pickColor.value;
  const result = addPaletteColor(hex, false);
  if (result === "full") {
    showToast(`팔레트는 최대 ${MAX_SKETCH}색까지 담을 수 있어요.`);
    return;
  }
  if (result === "duplicate") {
    showToast("이미 팔레트에 있는 색입니다.");
    return;
  }
  if (result === "invalid") {
    showToast("색을 읽지 못했습니다. 색상 선택기를 다시 눌러 주세요.");
    return;
  }
  renderPalette();
  if (state.paletteActive && state.view === "grid") refresh();
  showToast(`${hex} 색을 팔레트에 담았습니다.`);
}

function removePaletteColor(index) {
  state.paletteColors.splice(index, 1);
  if (!state.paletteColors.length) state.paletteActive = false;
  renderPalette();
  if (state.view === "grid") refresh();
}

function togglePaletteSearch() {
  if (!state.paletteColors.length) {
    showToast("먼저 팔레트에 색을 담아 주세요.");
    return;
  }
  state.paletteActive = !state.paletteActive;
  if (state.paletteActive) {
    els.palettePanel.open = true;
    if (state.view === "detail") {
      state.view = "grid";
      state.detailId = null;
      state.pickMode = false;
    }
  }
  renderPalette();
  refresh();
  showToast(state.paletteActive ? "팔레트 유사도 순으로 결과를 정렬했습니다." : "팔레트 검색을 껐습니다.");
}

function clearPalette() {
  state.paletteColors = [];
  state.paletteActive = false;
  renderPalette();
  refresh();
  showToast("팔레트를 비웠습니다.");
}

function addSampledColor(hex) {
  const result = addPaletteColor(hex, true);
  if (result === "full") {
    showToast(`팔레트는 최대 ${MAX_SKETCH}색까지 담을 수 있어요.`);
    return;
  }
  if (result === "invalid") {
    showToast("이 지점의 색을 읽지 못했습니다.");
    return;
  }
  els.palettePanel.open = true;
  renderPalette();
  if (result === "duplicate") {
    showToast(`${hex} — 이미 담긴 색입니다. 팔레트 검색을 켰어요.`);
  } else {
    showToast(`${hex} 색을 담았습니다. 뒤로 가면 팔레트 유사도 순으로 보여요.`);
  }
}

async function importFiles(fileList) {
  if (state.importing) {
    showToast("이미 처리 중입니다. 잠시만 기다려 주세요.");
    return;
  }
  const all = Array.from(fileList || []);
  if (!all.length) return;
  const files = all.filter(isImageFile);
  const skipped = all.length - files.length;
  if (!files.length) {
    showToast("이미지 파일이 없습니다. PNG·JPG·WebP 파일을 골라 주세요.");
    return;
  }
  state.importing = true;
  els.importStatus.textContent = `0/${files.length}장 분석 중…`;
  try {
    let done = 0;
    let failed = 0;
    const records = [];
    for (const file of files) {
      try {
        records.push(await analyzeFile(file));
      } catch {
        failed++;
      }
      done++;
      els.importStatus.textContent = `${done}/${files.length}장 분석 중…`;
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    if (!records.length) {
      const msg = "이미지를 열지 못했습니다. 지원되는 형식(PNG·JPG·WebP)인지 확인해 주세요.";
      els.importStatus.textContent = msg;
      showToast("추가한 이미지가 없습니다.");
      return;
    }
    const base = Date.now();
    records.forEach((rec, index) => { rec.addedAt = base - index; });
    const saved = await store.saveMany(records);
    state.items.push(...records);
    state.view = "grid";
    state.detailId = null;
    state.pickMode = false;
    refresh();
    const parts = [`${records.length}장을 서랍에 넣었습니다`];
    if (failed) parts.push(`${failed}장은 열지 못함`);
    if (skipped) parts.push(`${skipped}장은 이미지가 아니라 건너뜀`);
    if (!saved) parts.push("브라우저 저장 실패 — 이번 세션에만 보관");
    els.importStatus.textContent = parts.join(" · ");
    showToast(`${records.length}장 추가 완료`);
  } catch {
    els.importStatus.textContent = "이미지를 가져오는 중 문제가 생겼습니다.";
    showToast("이미지를 가져오지 못했습니다.");
  } finally {
    state.importing = false;
  }
}

async function addSamples() {
  if (state.importing) {
    showToast("이미 처리 중입니다. 잠시만 기다려 주세요.");
    return;
  }
  state.importing = true;
  els.importStatus.textContent = "샘플 12장을 만들고 분석하는 중…";
  try {
    const specs = createSampleCanvases();
    const base = Date.now();
    const records = specs.map((spec, index) => buildRecordFromSource(spec.canvas, {
      name: spec.name,
      mime: "image/jpeg",
      width: spec.canvas.width,
      height: spec.canvas.height,
      addedAt: base - index,
    }));
    for (const rec of records) rec.size = approxBytesFromDataUrl(rec.preview);
    const saved = await store.saveMany(records);
    state.items.push(...records);
    state.view = "grid";
    state.detailId = null;
    state.pickMode = false;
    refresh();
    const msg = saved
      ? "샘플 12장을 서랍에 넣었습니다. 검색어를 쳐 보거나 팔레트를 담아 보세요."
      : "샘플 12장을 만들었습니다. 브라우저 저장소를 쓸 수 없어 이번 세션에만 보관됩니다.";
    els.importStatus.textContent = msg;
    showToast("샘플 12장을 서랍에 넣었습니다.");
  } catch {
    els.importStatus.textContent = "샘플을 만들지 못했습니다.";
    showToast("샘플을 만들지 못했습니다.");
  } finally {
    state.importing = false;
  }
}

async function deleteItem(id) {
  const item = state.items.find((it) => it.id === id);
  if (!item) return;
  if (!window.confirm(`‘${item.name}’ 컷을 서랍에서 뺄까요?`)) return;
  state.items = state.items.filter((it) => it.id !== id);
  if (state.detailId === id) {
    state.view = "grid";
    state.detailId = null;
    state.pickMode = false;
  }
  refresh();
  const ok = await store.deleteRecord(id);
  showToast(ok ? "컷을 서랍에서 뺐습니다." : "화면에서는 뺐지만 저장소에서는 지우지 못했습니다.");
}

async function clearLibrary() {
  if (state.importing) {
    showToast("가져오는 중입니다. 잠시만 기다려 주세요.");
    return;
  }
  if (!state.items.length) {
    showToast("서랍이 이미 비어 있습니다.");
    return;
  }
  const count = state.items.length;
  if (!window.confirm(`서랍의 스크린샷 ${count}장과 색인을 모두 지울까요? 되돌릴 수 없습니다.`)) return;
  state.items = [];
  state.results = [];
  state.view = "grid";
  state.detailId = null;
  state.pickMode = false;
  const ok = await store.clearAll();
  refresh();
  showToast(ok ? `서랍을 비웠습니다 (${count}장).` : "화면에서는 비웠지만 저장소를 지우지 못했습니다.");
}

async function handleExport() {
  if (state.importing) {
    showToast("가져오는 중입니다. 잠시만 기다려 주세요.");
    return;
  }
  if (!state.results.length) {
    showToast(state.items.length ? "조건에 맞는 결과가 없습니다. 검색 조건을 넓혀 보세요." : "서랍이 비어 있습니다. 먼저 이미지를 넣어 주세요.");
    return;
  }
  const list = state.results.slice(0, MAX_EXPORT).map((result) => result.image);
  els.exportBtn.disabled = true;
  try {
    const blob = await renderContactSheet({
      items: list,
      query: state.query.trim(),
      paletteActive: state.paletteActive,
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
    anchor.href = url;
    anchor.download = `contact-sheet-${stamp}.png`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    if (state.results.length > list.length) {
      showToast(`결과 ${state.results.length}장 중 앞의 ${list.length}장만 콘택트시트에 담았습니다.`);
    } else {
      showToast(`콘택트시트 PNG 저장을 시작했습니다 (${list.length}장).`);
    }
  } catch {
    showToast("콘택트시트를 만들지 못했습니다.");
  } finally {
    els.exportBtn.disabled = false;
  }
}

function resetFilters() {
  state.query = "";
  els.queryInput.value = "";
  state.paletteColors = [];
  state.paletteActive = false;
  state.view = "grid";
  state.detailId = null;
  state.pickMode = false;
  renderPalette();
  refresh();
  showToast("검색 조건을 초기화했습니다.");
}

function setQuery(value) {
  const text = value || "";
  state.query = text;
  els.queryInput.value = text;
}

let dragDepth = 0;
function dragHasFiles(event) {
  const dt = event.dataTransfer;
  if (!dt) return false;
  return Array.from(dt.types || []).includes("Files");
}

function bindEvents() {
  els.queryInput.addEventListener("input", () => {
    state.query = els.queryInput.value;
    refresh();
  });
  els.queryForm.addEventListener("submit", (event) => {
    event.preventDefault();
    els.queryInput.blur();
  });
  els.clearQueryBtn.addEventListener("click", () => {
    setQuery("");
    refresh();
    els.queryInput.focus();
  });
  document.querySelectorAll(".example-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      setQuery(chip.dataset.query || "");
      if (state.view === "detail") {
        state.view = "grid";
        state.detailId = null;
        state.pickMode = false;
      }
      refresh();
      els.queryInput.focus();
    });
  });

  els.importBtn.addEventListener("click", () => els.fileInput.click());
  els.emptyImportBtn.addEventListener("click", () => els.fileInput.click());
  els.folderBtn.addEventListener("click", () => els.folderInput.click());
  els.fileInput.addEventListener("change", () => {
    const files = Array.from(els.fileInput.files || []);
    els.fileInput.value = "";
    importFiles(files);
  });
  els.folderInput.addEventListener("change", () => {
    const files = Array.from(els.folderInput.files || []);
    try { els.folderInput.value = ""; } catch { /* noop */ }
    importFiles(files);
  });

  els.sampleBtn.addEventListener("click", addSamples);
  els.emptySampleBtn.addEventListener("click", addSamples);
  els.exportBtn.addEventListener("click", handleExport);
  els.clearLibBtn.addEventListener("click", clearLibrary);
  els.resetFiltersBtn.addEventListener("click", resetFilters);

  els.addPaletteBtn.addEventListener("click", addPaletteFromInput);
  els.paletteSearchBtn.addEventListener("click", togglePaletteSearch);
  els.paletteClearBtn.addEventListener("click", clearPalette);

  window.addEventListener("dragenter", (event) => {
    if (!dragHasFiles(event)) return;
    event.preventDefault();
    dragDepth++;
    els.dropOverlay.hidden = false;
  });
  window.addEventListener("dragover", (event) => {
    if (!dragHasFiles(event)) return;
    event.preventDefault();
    try { event.dataTransfer.dropEffect = "copy"; } catch { /* noop */ }
    els.dropOverlay.hidden = false;
  });
  window.addEventListener("dragleave", (event) => {
    if (event.relatedTarget === null) {
      dragDepth = 0;
      els.dropOverlay.hidden = true;
      return;
    }
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) els.dropOverlay.hidden = true;
  });
  window.addEventListener("drop", (event) => {
    if (!dragHasFiles(event)) return;
    event.preventDefault();
    dragDepth = 0;
    els.dropOverlay.hidden = true;
    const files = event.dataTransfer ? event.dataTransfer.files : null;
    if (files && files.length) importFiles(files);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && state.view === "detail") {
      goBack();
    }
  });
}

let toastTimer = 0;
function showToast(message) {
  if (!els.toast) return;
  els.toast.textContent = message;
  els.toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove("show"), 2800);
}

bindEvents();
boot();

