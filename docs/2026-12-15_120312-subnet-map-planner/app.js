import {
  MAX_ALLOCATIONS,
  analyzePlan,
  colorForIndex,
  formatIpv4,
  hostInfo,
  parseCidr,
  suggestPrefix,
  validateAllocation,
} from "./logic.js";
import {
  buildGrid,
  defaultDepth,
  examplePlan,
  exportFileName,
  maxDepth,
  parsePlan,
  planToJson,
  planToText,
} from "./plan.js";

const STORAGE_KEY = "subnet-map-planner/v1";
const DEFAULT_PARENT = "192.168.0.0/16";
const DEFAULT_TITLE = "홈랩 네트워크";

const $ = (id) => document.getElementById(id);

const els = {
  saveState: $("saveState"),
  planTitle: $("planTitle"),
  parentForm: $("parentForm"),
  parentInput: $("parentInput"),
  parentError: $("parentError"),
  mapMeta: $("mapMeta"),
  zoomOut: $("zoomOut"),
  zoomLabel: $("zoomLabel"),
  zoomIn: $("zoomIn"),
  grid: $("grid"),
  gridCaption: $("gridCaption"),
  selectedInfo: $("selectedInfo"),
  selectedCidr: $("selectedCidr"),
  selectedMeta: $("selectedMeta"),
  fillFromCell: $("fillFromCell"),
  mapEmpty: $("mapEmpty"),
  exampleBtn: $("exampleBtn"),
  legend: $("legend"),
  allocationForm: $("allocationForm"),
  allocName: $("allocName"),
  allocNameError: $("allocNameError"),
  allocIp: $("allocIp"),
  allocIpError: $("allocIpError"),
  allocPrefix: $("allocPrefix"),
  allocPrefixError: $("allocPrefixError"),
  allocCapacity: $("allocCapacity"),
  allocGeneral: $("allocGeneral"),
  formStatus: $("formStatus"),
  warningPanel: $("warningPanel"),
  warningList: $("warningList"),
  allocCount: $("allocCount"),
  allocationList: $("allocationList"),
  listEmpty: $("listEmpty"),
  saveBtn: $("saveBtn"),
  exportJsonBtn: $("exportJsonBtn"),
  exportTextBtn: $("exportTextBtn"),
  resetBtn: $("resetBtn"),
  savedAt: $("savedAt"),
  exportDialog: $("exportDialog"),
  exportDialogHint: $("exportDialogHint"),
  exportOutput: $("exportOutput"),
  dialogClose: $("dialogClose"),
  copyBtn: $("copyBtn"),
  downloadBtn: $("downloadBtn"),
  copyState: $("copyState"),
  toast: $("toast"),
};

const initialParent = parseCidr(DEFAULT_PARENT);
const state = {
  title: DEFAULT_TITLE,
  parent: initialParent.cidr,
  allocations: [],
  depth: defaultDepth(initialParent.prefix),
  selected: null,
  form: {
    name: "",
    ip: "",
    prefix: suggestPrefix(initialParent.prefix),
  },
  lastSavedAt: null,
};

let currentGrid = null;
let currentAnalysis = null;
let toastTimer = null;
let saveTimer = null;
let exportPayload = { text: "", filename: "subnet-plan.json", isJson: true };

function getParent() {
  const parsed = parseCidr(state.parent);
  return parsed.ok ? parsed : parseCidr(DEFAULT_PARENT);
}

function makeId() {
  return `a-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function rgba(hex, alpha) {
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function formatNumber(value) {
  return Number(value).toLocaleString("ko-KR");
}

function formatWhen(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  try {
    return date.toLocaleString("ko-KR", {
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ");
  }
}

function toast(message) {
  if (!els.toast) return;
  els.toast.textContent = message;
  els.toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    els.toast.hidden = true;
  }, 3200);
}

function renderSavedAt() {
  const text = state.lastSavedAt ? formatWhen(state.lastSavedAt) : null;
  els.savedAt.textContent = text || "아직 저장되지 않음";
}

function snapshot() {
  return {
    title: state.title,
    parent: state.parent,
    allocations: state.allocations,
    depth: state.depth,
    lastSavedAt: state.lastSavedAt ? state.lastSavedAt.toISOString() : null,
  };
}

function persist({ quiet = true } = {}) {
  try {
    const now = new Date();
    state.lastSavedAt = now;
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...snapshot(), lastSavedAt: now.toISOString() }),
    );
    els.saveState.textContent = "자동 저장됨";
    renderSavedAt();
    return true;
  } catch {
    els.saveState.textContent = "브라우저 저장을 사용할 수 없음";
    if (quiet) toast("브라우저 저장 공간을 쓸 수 없습니다. JSON 내보내기로 백업하세요.");
    return false;
  }
}

function scheduleSave() {
  els.saveState.textContent = "저장 대기 중…";
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    persist();
  }, 450);
}

function restore() {
  let raw = null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    els.saveState.textContent = "브라우저 저장을 사용할 수 없음";
    return false;
  }
  if (!raw) return false;

  let data = null;
  try {
    data = JSON.parse(raw);
  } catch {
    return false;
  }
  const parsed = parsePlan(data);
  if (!parsed.ok) return false;

  state.title = parsed.plan.title;
  state.parent = parsed.plan.parent;
  state.allocations = parsed.plan.allocations;
  state.depth = parsed.plan.depth;
  state.form.prefix = suggestPrefix(getParent().prefix);
  const savedAt = typeof data.lastSavedAt === "string" ? new Date(data.lastSavedAt) : null;
  state.lastSavedAt = savedAt && !Number.isNaN(savedAt.getTime()) ? savedAt : null;
  return true;
}

function setFieldError(input, errorEl, message) {
  if (message) {
    errorEl.textContent = message;
    errorEl.hidden = false;
    input.setAttribute("aria-invalid", "true");
  } else {
    errorEl.textContent = "";
    errorEl.hidden = true;
    input.removeAttribute("aria-invalid");
  }
}

function clearAllocationErrors() {
  setFieldError(els.allocName, els.allocNameError, "");
  setFieldError(els.allocIp, els.allocIpError, "");
  setFieldError(els.allocPrefix, els.allocPrefixError, "");
  els.allocGeneral.textContent = "";
  els.allocGeneral.hidden = true;
}

function updateCapacity() {
  const prefix = Number(els.allocPrefix.value);
  if (!Number.isInteger(prefix)) {
    els.allocCapacity.textContent = "";
    return;
  }
  const info = hostInfo(prefix);
  els.allocCapacity.textContent =
    `/${prefix} · 주소 ${formatNumber(info.total)}개 · 사용 가능 ${formatNumber(info.usable)}개` +
    (info.note ? ` (${info.note})` : "");
}

function rebuildPrefixOptions(parent, preferred) {
  const fallback = suggestPrefix(parent.prefix);
  const requested = Number(preferred);
  const chosen =
    Number.isInteger(requested) && requested >= parent.prefix && requested <= 32
      ? requested
      : fallback;
  const options = [];
  for (let prefix = parent.prefix; prefix <= 32; prefix += 1) {
    const option = document.createElement("option");
    option.value = String(prefix);
    option.textContent = `/${prefix} · ${formatNumber(hostInfo(prefix).usable)}개`;
    options.push(option);
  }
  els.allocPrefix.replaceChildren(...options);
  els.allocPrefix.value = String(chosen);
  state.form.prefix = chosen;
  updateCapacity();
}

function syncSettings() {
  els.planTitle.value = state.title;
  els.parentInput.value = state.parent;
  setFieldError(els.parentInput, els.parentError, "");
  els.allocName.value = state.form.name;
  els.allocIp.value = state.form.ip;
  rebuildPrefixOptions(getParent(), state.form.prefix);
  clearAllocationErrors();
  renderSavedAt();
}

function syncFormPrefix() {
  rebuildPrefixOptions(getParent(), state.form.prefix);
}

function applyParent(rawValue) {
  const parsed = parseCidr(rawValue);
  if (!parsed.ok) {
    setFieldError(els.parentInput, els.parentError, parsed.error);
    els.parentInput.focus();
    return false;
  }
  setFieldError(els.parentInput, els.parentError, "");
  state.parent = parsed.cidr;
  els.parentInput.value = parsed.cidr;
  state.depth = Math.min(state.depth, maxDepth(parsed.prefix));
  state.selected = null;
  if (
    !Number.isInteger(state.form.prefix) ||
    state.form.prefix < parsed.prefix ||
    state.form.prefix > 32
  ) {
    state.form.prefix = suggestPrefix(parsed.prefix);
  }
  syncFormPrefix();
  persist();
  renderAll();
  if (parsed.normalized) {
    toast(`호스트 비트를 정리해 ${parsed.cidr} 로 적용했습니다.`);
  } else {
    toast(`상위 대역을 ${parsed.cidr} 로 적용했습니다.`);
  }
  return true;
}

function handleAllocationSubmit(event) {
  event.preventDefault();
  clearAllocationErrors();
  const parent = getParent();

  if (state.allocations.length >= MAX_ALLOCATIONS) {
    els.allocGeneral.textContent = `서브넷은 ${MAX_ALLOCATIONS}개까지 추가할 수 있습니다.`;
    els.allocGeneral.hidden = false;
    return;
  }

  const result = validateAllocation({
    parent,
    name: els.allocName.value,
    ip: els.allocIp.value,
    prefix: els.allocPrefix.value,
    allocations: state.allocations,
  });

  if (!result.ok) {
    setFieldError(els.allocName, els.allocNameError, result.errors.name || "");
    setFieldError(els.allocIp, els.allocIpError, result.errors.ip || "");
    setFieldError(els.allocPrefix, els.allocPrefixError, result.errors.prefix || "");
    els.formStatus.textContent = "입력값을 확인하세요.";
    if (result.errors.name) els.allocName.focus();
    else if (result.errors.ip) els.allocIp.focus();
    else if (result.errors.prefix) els.allocPrefix.focus();
    return;
  }

  state.form.name = result.allocation.name;
  state.form.ip = formatIpv4(result.allocation.start);
  state.form.prefix = result.allocation.prefix;
  const added = {
    id: makeId(),
    name: result.allocation.name,
    start: result.allocation.start,
    prefix: result.allocation.prefix,
  };
  state.allocations.push(added);
  state.selected = null;

  const analysis = analyzePlan(parent, state.allocations);
  const item = analysis.items.find((entry) => entry.id === added.id);
  const conflicted = item && item.overlappingIds.length > 0;

  els.allocName.value = "";
  state.form.name = "";
  clearAllocationErrors();
  persist();
  renderAll();
  els.formStatus.textContent = `${added.name} 서브넷을 추가했습니다.`;
  if (conflicted) {
    toast(`«${added.name}» ${result.allocation.cidr} 를 추가했습니다. 기존 대역과 겹칩니다.`);
  } else {
    toast(`«${added.name}» ${result.allocation.cidr} 를 추가했습니다.`);
  }
}

function removeAllocation(id) {
  const target = state.allocations.find((allocation) => allocation.id === id);
  if (!target) return;
  state.allocations = state.allocations.filter((allocation) => allocation.id !== id);
  persist();
  renderAll();
  toast(`«${target.name}» 서브넷을 삭제했습니다.`);
}

function loadExamplePlan() {
  const plan = examplePlan();
  state.title = plan.title;
  state.parent = plan.parent;
  state.allocations = plan.allocations;
  state.depth = plan.depth;
  state.selected = null;
  state.form.name = "";
  state.form.ip = "";
  state.form.prefix = suggestPrefix(getParent().prefix);
  syncSettings();
  persist();
  renderAll();
  toast("홈랩 예시 계획을 불러왔습니다. 자유롭게 고쳐 보세요.");
}

function resetPlan() {
  const confirmed = window.confirm(
    "모든 서브넷과 계획 이름을 지우고 기본 상태로 돌아갈까요? 이 브라우저에 저장된 계획도 함께 지워집니다.",
  );
  if (!confirmed) return;

  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage can be unavailable; the in-memory reset still works.
  }
  const base = parseCidr(DEFAULT_PARENT);
  state.title = DEFAULT_TITLE;
  state.parent = base.cidr;
  state.allocations = [];
  state.depth = defaultDepth(base.prefix);
  state.selected = null;
  state.form = { name: "", ip: "", prefix: suggestPrefix(base.prefix) };
  state.lastSavedAt = null;
  window.clearTimeout(saveTimer);
  saveTimer = null;
  els.saveState.textContent = "변경하면 자동 저장됩니다";
  syncSettings();
  renderAll();
  toast("계획을 초기화했습니다.");
}

function renderAll() {
  const parent = getParent();
  const analysis = analyzePlan(parent, state.allocations);
  currentAnalysis = analysis;
  renderGrid(parent, analysis);
  renderAllocations(analysis);
  renderWarnings(analysis);
  els.allocCount.textContent = `${analysis.items.length}개`;
}

function makeBadge(text) {
  const badge = document.createElement("span");
  badge.className = "badge badge-warn";
  badge.textContent = text;
  return badge;
}

function renderGrid(parent, analysis) {
  const grid = buildGrid(parent, state.depth, state.allocations, analysis.conflictIds);
  currentGrid = grid;
  state.depth = grid.depth;
  if (state.selected !== null && (state.selected < 0 || state.selected >= grid.count)) {
    state.selected = null;
  }

  els.grid.style.setProperty("--cols", String(grid.cols));
  els.grid.dataset.dense = grid.count > 64 ? "true" : "false";
  const tabbable = state.selected === null ? 0 : state.selected;
  const fragment = document.createDocumentFragment();

  for (const cell of grid.cells) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "cell";
    button.dataset.index = String(cell.index);
    button.textContent = cell.label;
    button.tabIndex = cell.index === tabbable ? 0 : -1;

    const names = cell.covers.map((cover) => cover.name).join(", ");
    button.title = `${cell.cidr} · ${names || "빈 칸"}`;
    button.setAttribute(
      "aria-label",
      `${cell.cidr}, ${names || "빈 칸"}${cell.conflict ? ", 충돌 있음" : ""}`,
    );
    if (state.selected === cell.index) button.setAttribute("aria-current", "true");

    const main = cell.covers[0];
    if (main) {
      const color = colorForIndex(main.index).hex;
      button.classList.add("has-cover");
      if (main.ratio >= 0.999) {
        button.style.background = rgba(color, 0.32);
        button.style.borderColor = rgba(color, 0.82);
      } else {
        button.style.background =
          `repeating-linear-gradient(135deg, ${rgba(color, 0.48)} 0 5px, ${rgba(color, 0.07)} 5px 10px)`;
        button.style.borderColor = rgba(color, 0.62);
      }
    }
    if (cell.conflict) button.classList.add("conflict");
    button.addEventListener("click", () => selectCell(cell.index));
    fragment.append(button);
  }
  els.grid.replaceChildren(fragment);

  els.mapMeta.textContent = `${parent.cidr} · 주소 ${formatNumber(parent.size)}개`;
  els.zoomLabel.textContent = `/${grid.cellPrefix} · ${grid.count}칸`;
  els.zoomOut.disabled = grid.depth <= 0;
  els.zoomIn.disabled = grid.depth >= grid.maxDepth;

  if (analysis.hasConflicts) {
    els.gridCaption.textContent = `경고 ${analysis.warnings.length}건. 빨간 테두리 칸은 겹치거나 상위 대역을 벗어난 곳입니다.`;
  } else if (state.allocations.length > 0) {
    const scrollHint = grid.cols >= 16 ? " 옆으로 밀어 전체 칸을 볼 수 있습니다." : "";
    els.gridCaption.textContent =
      `겹침 없음. 줄무늬 칸은 서브넷이 일부만 걸친 칸입니다.${scrollHint}`;
  } else {
    els.gridCaption.textContent = "지도 칸을 누르면 주소를 확인할 수 있습니다.";
  }

  const selectedCell = state.selected === null ? null : grid.cells[state.selected];
  if (!selectedCell) {
    els.selectedInfo.hidden = true;
  } else {
    els.selectedInfo.hidden = false;
    els.selectedCidr.textContent = selectedCell.cidr;
    const covers = selectedCell.covers.map((cover) => {
      const share = Math.round(cover.ratio * 100);
      return `${cover.name}${share >= 100 ? "" : ` ${share}%`}`;
    });
    const size = hostInfo(grid.cellPrefix).total;
    els.selectedMeta.textContent =
      `${covers.length ? `배치: ${covers.join(", ")}` : "배치 없음"} · 이 칸 주소 ${formatNumber(size)}개` +
      (selectedCell.conflict ? " · 충돌 표시" : "");
  }

  els.mapEmpty.hidden = state.allocations.length > 0;

  if (state.allocations.length === 0) {
    els.legend.hidden = true;
    els.legend.replaceChildren();
  } else {
    els.legend.hidden = false;
    const items = state.allocations.map((allocation, index) => {
      const item = document.createElement("span");
      item.className = "legend-item";
      const swatch = document.createElement("span");
      swatch.className = "legend-swatch";
      swatch.style.setProperty("--c", colorForIndex(index).hex);
      swatch.setAttribute("aria-hidden", "true");
      item.append(swatch, document.createTextNode(allocation.name));
      return item;
    });
    els.legend.replaceChildren(...items);
  }
}

function renderAllocations(analysis) {
  const cards = analysis.items.map((item) => {
    const card = document.createElement("article");
    card.className = "alloc-card";
    card.style.setProperty("--c", colorForIndex(item.index).hex);
    const conflicted = item.outOfRange || item.overlappingIds.length > 0;
    if (conflicted) card.classList.add("is-conflict");

    const bar = document.createElement("span");
    bar.className = "alloc-bar";
    bar.setAttribute("aria-hidden", "true");

    const main = document.createElement("div");
    main.className = "alloc-main";
    const name = document.createElement("p");
    name.className = "alloc-name";
    name.append(document.createTextNode(item.name));
    if (item.overlappingIds.length > 0) name.append(makeBadge("겹침"));
    if (item.outOfRange) name.append(makeBadge("범위 밖"));

    const meta = document.createElement("p");
    meta.className = "alloc-meta";
    meta.textContent =
      `${item.cidr} · 사용 가능 ${formatNumber(item.usable)}개` +
      (item.hostNote ? ` (${item.hostNote})` : "");

    const range = document.createElement("p");
    range.className = "alloc-range";
    range.textContent = `${formatIpv4(item.start)} – ${formatIpv4(item.end)}`;

    main.append(name, meta, range);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "icon-btn alloc-del";
    remove.dataset.id = item.id;
    remove.textContent = "×";
    remove.title = `${item.name} 삭제`;
    remove.setAttribute("aria-label", `${item.name} 서브넷 삭제`);

    card.append(bar, main, remove);
    return card;
  });
  els.allocationList.replaceChildren(...cards);
  els.listEmpty.hidden = analysis.items.length > 0;
}

function renderWarnings(analysis) {
  if (!analysis.hasConflicts) {
    els.warningPanel.hidden = true;
    els.warningList.replaceChildren();
    return;
  }
  const items = analysis.warnings.map((warning) => {
    const li = document.createElement("li");
    li.textContent = warning.message;
    return li;
  });
  els.warningList.replaceChildren(...items);
  els.warningPanel.hidden = false;
}

function selectCell(index, { focus = true } = {}) {
  if (!currentGrid || !currentGrid.cells[index]) return;
  state.selected = index;
  renderGrid(getParent(), currentAnalysis);
  if (focus) {
    const button = els.grid.querySelector(`.cell[data-index="${index}"]`);
    if (button) button.focus();
  }
}

function handleGridKeydown(event) {
  const target = event.target instanceof Element ? event.target.closest(".cell") : null;
  if (!target || !currentGrid) return;
  const index = Number(target.dataset.index);
  if (!Number.isInteger(index)) return;
  const cols = currentGrid.cols;
  const count = currentGrid.count;
  let next = null;

  if (event.key === "ArrowRight" && index % cols < cols - 1) next = index + 1;
  else if (event.key === "ArrowLeft" && index % cols > 0) next = index - 1;
  else if (event.key === "ArrowDown") next = index + cols;
  else if (event.key === "ArrowUp") next = index - cols;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = count - 1;

  if (next === null) return;
  event.preventDefault();
  if (next < 0 || next >= count || next === index) return;
  selectCell(next);
}

function changeDepth(delta) {
  const parent = getParent();
  const next = Math.max(0, Math.min(state.depth + delta, maxDepth(parent.prefix)));
  if (next === state.depth) return;
  state.depth = next;
  state.selected = null;
  renderAll();
}

function fillFromSelectedCell() {
  if (!currentGrid || state.selected === null) {
    toast("먼저 지도에서 칸을 선택하세요.");
    return;
  }
  const cell = currentGrid.cells[state.selected];
  if (!cell) return;
  const parent = getParent();
  const prefix = Math.max(parent.prefix, Math.min(32, currentGrid.cellPrefix));
  els.allocIp.value = formatIpv4(cell.network);
  state.form.ip = els.allocIp.value;
  state.form.prefix = prefix;
  rebuildPrefixOptions(parent, prefix);
  setFieldError(els.allocIp, els.allocIpError, "");
  setFieldError(els.allocPrefix, els.allocPrefixError, "");
  els.allocName.focus();
  toast(`시작 주소를 ${cell.cidr} 로 채웠습니다. 이제 이름을 붙여 주세요.`);
}

function buildExportPlan() {
  return {
    title: state.title.trim() || "내 네트워크",
    parent: state.parent,
    allocations: state.allocations,
  };
}

function openExport(format) {
  try {
    const plan = buildExportPlan();
    const isJson = format === "json";
    exportPayload = {
      text: isJson ? JSON.stringify(planToJson(plan), null, 2) : planToText(plan),
      filename: exportFileName(plan.title, isJson ? "json" : "txt"),
      isJson,
    };
    els.exportOutput.value = exportPayload.text;
    els.exportDialogHint.textContent = isJson
      ? "JSON 백업입니다. 파일로 저장해 두면 나중에 같은 계획을 다시 만들 수 있습니다."
      : "문서나 위키에 붙여 넣기 좋은 주소 표입니다.";
    els.copyState.textContent = "";
    if (!els.exportDialog.open) els.exportDialog.showModal();
  } catch {
    toast("내보낼 내용을 만들지 못했습니다. 입력값을 확인하세요.");
  }
}

async function copyExport() {
  const text = els.exportOutput.value;
  try {
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== "function") {
      throw new Error("clipboard unavailable");
    }
    await navigator.clipboard.writeText(text);
    els.copyState.textContent = "클립보드에 복사했습니다.";
  } catch {
    els.exportOutput.focus();
    els.exportOutput.select();
    els.copyState.textContent = "자동 복사가 막혔습니다. 선택된 내용을 직접 복사하세요.";
  }
}

function downloadExport() {
  try {
    const type = exportPayload.isJson ? "application/json" : "text/plain";
    const blob = new Blob([exportPayload.text], { type: `${type};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = exportPayload.filename;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    els.copyState.textContent = `${exportPayload.filename} 파일로 저장을 시작했습니다.`;
  } catch {
    els.copyState.textContent = "파일 저장을 시작하지 못했습니다.";
  }
}

function saveNow() {
  window.clearTimeout(saveTimer);
  saveTimer = null;
  if (persist({ quiet: false })) {
    toast("브라우저에 저장했습니다. 다음에 열면 자동으로 복원됩니다.");
  }
}

function bindEvents() {
  els.parentForm.addEventListener("submit", (event) => {
    event.preventDefault();
    applyParent(els.parentInput.value);
  });
  els.parentInput.addEventListener("input", () => {
    setFieldError(els.parentInput, els.parentError, "");
  });
  els.zoomOut.addEventListener("click", () => changeDepth(-1));
  els.zoomIn.addEventListener("click", () => changeDepth(1));
  els.grid.addEventListener("keydown", handleGridKeydown);
  els.exampleBtn.addEventListener("click", loadExamplePlan);
  els.allocationForm.addEventListener("submit", handleAllocationSubmit);

  els.allocName.addEventListener("input", () => {
    state.form.name = els.allocName.value;
    if (!els.allocNameError.hidden) setFieldError(els.allocName, els.allocNameError, "");
  });
  els.allocIp.addEventListener("input", () => {
    state.form.ip = els.allocIp.value;
    if (!els.allocIpError.hidden) setFieldError(els.allocIp, els.allocIpError, "");
  });
  els.allocPrefix.addEventListener("change", () => {
    state.form.prefix = Number(els.allocPrefix.value);
    updateCapacity();
    setFieldError(els.allocPrefix, els.allocPrefixError, "");
  });

  els.allocationList.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target.closest("button[data-id]") : null;
    if (target) removeAllocation(target.dataset.id);
  });

  els.fillFromCell.addEventListener("click", fillFromSelectedCell);
  els.saveBtn.addEventListener("click", saveNow);
  els.exportJsonBtn.addEventListener("click", () => openExport("json"));
  els.exportTextBtn.addEventListener("click", () => openExport("text"));
  els.resetBtn.addEventListener("click", resetPlan);

  els.dialogClose.addEventListener("click", () => els.exportDialog.close());
  els.copyBtn.addEventListener("click", () => {
    void copyExport();
  });
  els.downloadBtn.addEventListener("click", downloadExport);
  els.exportDialog.addEventListener("click", (event) => {
    if (event.target === els.exportDialog) els.exportDialog.close();
  });

  els.planTitle.addEventListener("input", () => {
    state.title = els.planTitle.value.slice(0, 40);
    scheduleSave();
  });
  els.planTitle.addEventListener("change", () => {
    if (saveTimer) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
      persist();
    }
  });

  window.addEventListener("pagehide", () => {
    if (saveTimer) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
      persist();
    }
  });
}

function init() {
  bindEvents();
  const restored = restore();
  syncSettings();
  renderAll();
  renderSavedAt();
  if (state.lastSavedAt) els.saveState.textContent = "자동 저장됨";
  if (restored) toast("브라우저에 저장된 계획을 불러왔습니다.");
}

init();
