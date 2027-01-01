import * as L from "./logic.js";
import { $, h } from "./dom.js";
import * as R from "./render.js";

const PRINT_SIZE_KEY = "studio-year-wall:print-size";
const MIN_DAY_PX = 2.6;

const refs = {
  wall: $("wall"),
  monthsEl: $("wallMonths"),
  dayBgEl: $("dayBg"),
  bodyEl: $("wallBody"),
  projectLanesEl: $("projectLanes"),
  vacationLanesEl: $("vacationLanes"),
  projectCountEl: $("projectCount"),
  vacationCountEl: $("vacationCount"),
};

let state = loadState();
let editingId = null;
let selectedId = null;
let printSize = loadPrintSize();
let noticeTimer = null;
let liveTimer = null;
let resizeRaf = null;
let drag = null;
let createDrag = null;

function todayISO() {
  const now = new Date();
  return L.toISO(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

function reducedMotion() {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function loadState() {
  const fallbackYear = new Date().getFullYear();
  try {
    const raw = localStorage.getItem(L.STORAGE_KEY);
    if (!raw) return L.createEmptyState(fallbackYear);
    const parsed = L.parseImport(raw);
    if (parsed.ok) return parsed.state;
  } catch {
    /* storage may be unavailable; start empty */
  }
  return L.createEmptyState(fallbackYear);
}

function saveState() {
  try {
    localStorage.setItem(L.STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    showNotice("브라우저 저장소에 저장하지 못했습니다. JSON 내보내기로 백업하세요.", true);
    return false;
  }
}

function loadPrintSize() {
  try {
    return localStorage.getItem(PRINT_SIZE_KEY) === "A2" ? "A2" : "A3";
  } catch {
    return "A3";
  }
}

function showNotice(message, isError = false) {
  const el = $("notice");
  el.textContent = message;
  el.classList.toggle("is-error", isError);
  el.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    el.hidden = true;
  }, isError ? 9000 : 6000);
}

function announce(message) {
  const el = $("liveRegion");
  el.textContent = "";
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => {
    el.textContent = message;
  }, 30);
}

function initStaticControls() {
  const presetSel = $("holidayPreset");
  for (const preset of L.HOLIDAY_PRESETS) {
    presetSel.append(h("option", { value: preset.id, text: preset.label }));
  }
  const swatches = $("colorSwatches");
  L.COLORS.forEach((color, index) => {
    const id = `color-${color.id}`;
    swatches.append(
      h(
        "span",
        { class: "swatch-option" },
        h("input", {
          type: "radio",
          name: "color",
          id,
          value: color.value,
          ...(index === 0 ? { checked: true } : {}),
        }),
        h(
          "label",
          { for: id, title: color.label },
          h("span", { class: "swatch-dot", style: { "--swatch": color.value }, "aria-hidden": "true" }),
          h("span", { class: "sr-only", text: color.label })
        )
      )
    );
  });
  $("colorSwatches").setAttribute("aria-describedby", "colorError");
}

function checkedValue(name) {
  const el = document.querySelector(`input[name="${name}"]:checked`);
  return el ? el.value : "";
}

function setRadio(name, value) {
  const els = document.querySelectorAll(`input[name="${name}"]`);
  let matched = false;
  for (const el of els) {
    el.checked = el.value === value;
    if (el.checked) matched = true;
  }
  if (!matched && els.length > 0) els[0].checked = true;
}

function defaultDates() {
  const today = todayISO();
  const start = L.dayIndexInYear(today, state.year) !== null ? today : `${state.year}-01-04`;
  const yearEnd = `${state.year}-12-31`;
  const rawEnd = L.addDaysISO(start, 6) || start;
  return { start, end: rawEnd > yearEnd ? yearEnd : rawEnd };
}

function syncDateBounds() {
  const min = `${state.year}-01-01`;
  const max = `${state.year}-12-31`;
  for (const id of ["itemStart", "itemEnd"]) {
    $(id).min = min;
    $(id).max = max;
  }
}

const ERROR_FIELDS = {
  name: { input: "itemName", error: "nameError" },
  start: { input: "itemStart", error: "startError" },
  end: { input: "itemEnd", error: "endError" },
  color: { input: null, error: "colorError" },
};

function clearErrors() {
  for (const field of Object.values(ERROR_FIELDS)) {
    $(field.error).textContent = "";
    if (field.input) $(field.input).removeAttribute("aria-invalid");
  }
}

function showErrors(errors) {
  clearErrors();
  for (const [key, message] of Object.entries(errors)) {
    const field = ERROR_FIELDS[key];
    if (!field) continue;
    $(field.error).textContent = message;
    if (field.input) $(field.input).setAttribute("aria-invalid", "true");
  }
  const firstKey = ["name", "start", "end", "color"].find((k) => errors[k]);
  if (firstKey && ERROR_FIELDS[firstKey].input) $(ERROR_FIELDS[firstKey].input).focus();
  else if (firstKey === "color") {
    const firstSwatch = document.querySelector('input[name="color"]');
    if (firstSwatch) firstSwatch.focus();
  }
}

function updateEditorMode() {
  const editing = editingId !== null;
  $("editorTitle").textContent = editing ? "일정 편집" : "일정 추가";
  $("submitBtn").textContent = editing ? "변경 저장" : "일정 추가";
  $("cancelEdit").hidden = !editing;
  $("editId").value = editingId || "";
  $("colorField").hidden = checkedValue("itemType") === "vacation";
}

function resetForm() {
  editingId = null;
  $("itemName").value = "";
  setRadio("itemType", "project");
  setRadio("color", L.COLORS[0].value);
  const { start, end } = defaultDates();
  $("itemStart").value = start;
  $("itemEnd").value = end;
  clearErrors();
  syncDateBounds();
  updateEditorMode();
}

function formDraft() {
  return {
    name: $("itemName").value,
    type: checkedValue("itemType") === "vacation" ? "vacation" : "project",
    color: checkedValue("color"),
    start: $("itemStart").value,
    end: $("itemEnd").value,
  };
}

function fillForm(item) {
  editingId = item.id;
  $("itemName").value = item.name;
  setRadio("itemType", item.type);
  setRadio("color", item.type === "project" ? item.color : L.COLORS[0].value);
  $("itemStart").value = item.start;
  $("itemEnd").value = item.end;
  clearErrors();
  syncDateBounds();
  updateEditorMode();
}

function syncFormDatesIfEditing(id) {
  if (editingId !== id) return;
  const item = L.itemsInYear(state.items, state.year).find((it) => it.id === id);
  if (!item) return;
  $("itemStart").value = item.start;
  $("itemEnd").value = item.end;
}

function renderPrintHeadNow(cap) {
  const capacity = cap || L.computeCapacity(state.year, state.holidayPreset, state.items);
  const preset = L.HOLIDAY_PRESETS.find((p) => p.id === state.holidayPreset);
  R.renderPrintHead(
    $("printHead"),
    state,
    capacity,
    todayISO(),
    `공휴일: ${preset ? preset.label : "없음"}`
  );
}

function wallWidth() {
  const scroll = $("wallScroll");
  return Math.max(scroll.clientWidth || 0, Math.ceil(L.daysInYear(state.year) * MIN_DAY_PX));
}

function renderWallOnly() {
  R.renderWall(refs, state, selectedId, wallWidth());
}

function syncHeaderControls() {
  if (document.activeElement !== $("yearInput")) $("yearInput").value = String(state.year);
  $("holidayPreset").value = state.holidayPreset;
  if (document.activeElement !== $("studioName")) $("studioName").value = state.studioName;
  $("printSize").value = printSize;
  $("presetNotice").textContent = L.holidayPresetNotice(state.year, state.holidayPreset);
}

function renderAll() {
  const cap = L.computeCapacity(state.year, state.holidayPreset, state.items);
  const yearItems = L.itemsInYear(state.items, state.year);
  R.renderCapacityMetrics($("capacityGrid"), cap);
  R.renderMonthOverview($("monthOverview"), cap);
  R.renderLegend($("legend"), yearItems, cap);
  R.renderWall(refs, state, selectedId, wallWidth());
  R.renderItemList($("itemList"), yearItems, selectedId);
  $("listCount").textContent = String(yearItems.length);
  $("listEmpty").hidden = yearItems.length > 0;
  syncHeaderControls();
  renderPrintHeadNow(cap);
}

function updatePageStyle() {
  const margin = printSize === "A2" ? "12mm" : "9mm";
  $("pageStyle").textContent = `@page { size: ${printSize} landscape; margin: ${margin}; }`;
}

function currentYearItem(id) {
  return L.itemsInYear(state.items, state.year).find((item) => item.id === id) || null;
}

function focusEditor({ focusName = false, scroll = true } = {}) {
  const card = document.querySelector(".editor-card");
  if (scroll && card) {
    card.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
  }
  if (focusName) $("itemName").focus({ preventScroll: true });
}

function selectItem(id, { scroll = false, focusName = false } = {}) {
  const item = currentYearItem(id);
  if (!item) return;
  selectedId = id;
  fillForm(item);
  renderAll();
  focusEditor({ focusName, scroll });
  announce(`${item.name} 선택됨. 아래 편집기에서 수정할 수 있습니다.`);
}

function deleteItem(id) {
  const item = state.items.find((it) => it.id === id);
  if (!item) return;
  if (!window.confirm(`'${item.name}' 일정을 삭제할까요?`)) return;
  state.items = state.items.filter((it) => it.id !== id);
  if (editingId === id) resetForm();
  if (selectedId === id) selectedId = null;
  saveState();
  renderAll();
  showNotice(`'${item.name}' 일정을 삭제했습니다.`);
  announce(`${item.name} 일정을 삭제했습니다.`);
}

function applyYear(value) {
  const year = Number(value);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    showNotice("연도는 2000년부터 2100년 사이의 숫자로 입력하세요.", true);
    $("yearInput").value = String(state.year);
    syncHeaderControls();
    return;
  }
  if (year === state.year) {
    syncHeaderControls();
    return;
  }
  state.year = year;
  selectedId = null;
  editingId = null;
  saveState();
  resetForm();
  renderAll();
  showNotice(`${year}년 벽으로 이동했습니다.`);
}

function prefillDraft(type, startIdx, endIdx) {
  editingId = null;
  selectedId = null;
  $("itemName").value = "";
  setRadio("itemType", type);
  setRadio("color", L.COLORS[0].value);
  $("itemStart").value = L.isoFromIndex(state.year, startIdx);
  $("itemEnd").value = L.isoFromIndex(state.year, endIdx);
  clearErrors();
  syncDateBounds();
  updateEditorMode();
  renderAll();
  focusEditor({ focusName: true, scroll: true });
  showNotice(
    type === "vacation"
      ? "휴무 기간이 폼에 채워졌습니다. 이름을 입력하고 추가하세요."
      : "프로젝트 기간이 폼에 채워졌습니다. 이름을 입력하고 추가하세요."
  );
}

function startBarDrag(e, bar) {
  if (e.pointerType === "mouse" && e.button !== 0) return;
  const item = currentYearItem(bar.dataset.id);
  if (!item) return;
  const handle = e.target.closest(".bar-handle");
  const mode = handle ? (handle.classList.contains("start") ? "resize-start" : "resize-end") : "move";
  const rect = refs.wall.getBoundingClientRect();
  if (!rect.width) return;
  drag = {
    bar,
    id: item.id,
    item,
    mode,
    startX: e.clientX,
    pxPerDay: rect.width / L.daysInYear(state.year),
    moved: false,
    range: { startIdx: item.startIdx, endIdx: item.endIdx },
    pointerId: e.pointerId,
  };
  try {
    bar.setPointerCapture(e.pointerId);
  } catch {
    /* pointer capture is a progressive enhancement */
  }
  bar.classList.add("is-dragging");
  e.preventDefault();
}

function startCreateDrag(e, lane) {
  const rect = refs.wall.getBoundingClientRect();
  if (!rect.width) return;
  const n = L.daysInYear(state.year);
  const idx = Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - rect.left) / rect.width) * n)));
  const ghost = h("div", { class: "bar-ghost", "aria-hidden": "true" });
  ghost.style.minWidth = "6px";
  lane.append(ghost);
  createDrag = {
    lane,
    ghost,
    band: lane.dataset.band === "vacation" ? "vacation" : "project",
    startIdx: idx,
    endIdx: idx,
    startX: e.clientX,
    rect,
    n,
  };
  drawCreateGhost();
}

function drawCreateGhost() {
  const c = createDrag;
  if (!c) return;
  const a = Math.min(c.startIdx, c.endIdx);
  const b = Math.max(c.startIdx, c.endIdx);
  c.ghost.style.left = `${((a / c.n) * 100).toFixed(4)}%`;
  c.ghost.style.width = `${(((b - a + 1) / c.n) * 100).toFixed(4)}%`;
}

function applyBarRange(bar, range) {
  const n = L.daysInYear(state.year);
  bar.style.left = `${((range.startIdx / n) * 100).toFixed(4)}%`;
  bar.style.width = `${(((range.endIdx - range.startIdx + 1) / n) * 100).toFixed(4)}%`;
}

function onWallPointerDown(e) {
  const bar = e.target.closest(".bar");
  if (bar) {
    startBarDrag(e, bar);
    return;
  }
  if (e.pointerType !== "mouse" || e.button !== 0) return;
  const lane = e.target.closest(".lane-area");
  if (!lane) return;
  e.preventDefault();
  startCreateDrag(e, lane);
}

function onWindowPointerMove(e) {
  if (drag) {
    const dx = e.clientX - drag.startX;
    if (!drag.moved && Math.abs(dx) < 3) return;
    drag.moved = true;
    const deltaDays = Math.round(dx / drag.pxPerDay);
    drag.range =
      drag.mode === "move"
        ? L.moveRange(drag.item.startIdx, drag.item.endIdx, deltaDays, state.year)
        : L.resizeRange(
            drag.item.startIdx,
            drag.item.endIdx,
            drag.mode === "resize-start" ? "start" : "end",
            deltaDays,
            state.year
          );
    applyBarRange(drag.bar, drag.range);
    return;
  }
  if (createDrag) {
    const c = createDrag;
    const idx = Math.max(
      0,
      Math.min(c.n - 1, Math.floor(((e.clientX - c.rect.left) / c.rect.width) * c.n))
    );
    c.endIdx = idx;
    drawCreateGhost();
  }
}

function finishBarDrag(d) {
  d.bar.classList.remove("is-dragging");
  try {
    if (d.bar.hasPointerCapture && d.bar.hasPointerCapture(d.pointerId)) {
      d.bar.releasePointerCapture(d.pointerId);
    }
  } catch {
    /* ignore */
  }
  if (!d.moved) {
    selectItem(d.id, { scroll: false });
    return;
  }
  const committed = L.commitRange(d.item, d.range, state.year);
  const idx = state.items.findIndex((it) => it.id === d.id);
  if (idx === -1) {
    renderAll();
    return;
  }
  state.items[idx] = { ...state.items[idx], start: committed.start, end: committed.end };
  saveState();
  renderAll();
  syncFormDatesIfEditing(d.id);
  focusBar(d.id);
  const fresh = currentYearItem(d.id);
  if (fresh) {
    announce(`${fresh.name}: ${L.formatDate(fresh.start)}부터 ${L.formatDate(fresh.end)}까지 (${fresh.endIdx - fresh.startIdx + 1}일)`);
  }
}

function onWindowPointerUp() {
  if (drag) {
    const d = drag;
    drag = null;
    finishBarDrag(d);
    return;
  }
  if (createDrag) {
    const c = createDrag;
    createDrag = null;
    c.ghost.remove();
    prefillDraft(c.band, Math.min(c.startIdx, c.endIdx), Math.max(c.startIdx, c.endIdx));
  }
}

function onWindowPointerCancel() {
  if (drag) {
    const d = drag;
    drag = null;
    d.bar.classList.remove("is-dragging");
    try {
      if (d.bar.hasPointerCapture && d.bar.hasPointerCapture(d.pointerId)) {
        d.bar.releasePointerCapture(d.pointerId);
      }
    } catch {
      /* ignore */
    }
    renderAll();
  }
  if (createDrag) {
    createDrag.ghost.remove();
    createDrag = null;
  }
}

function focusBar(id) {
  const bars = refs.bodyEl.querySelectorAll(".bar");
  for (const bar of bars) {
    if (bar.dataset.id === id) {
      bar.focus({ preventScroll: true });
      return;
    }
  }
}

function commitKeyboardChange(item, range) {
  const committed = L.commitRange(item, range, state.year);
  const idx = state.items.findIndex((it) => it.id === item.id);
  if (idx === -1) return null;
  state.items[idx] = { ...state.items[idx], start: committed.start, end: committed.end };
  saveState();
  renderAll();
  syncFormDatesIfEditing(item.id);
  focusBar(item.id);
  const fresh = currentYearItem(item.id);
  if (fresh) {
    announce(`${fresh.name}: ${L.formatRange(fresh.start, fresh.end)} (${fresh.endIdx - fresh.startIdx + 1}일)`);
  }
  return fresh;
}

function onWallKeydown(e) {
  const bar = e.target.closest(".bar");
  if (!bar) return;
  const item = currentYearItem(bar.dataset.id);
  if (!item) return;
  const step = e.shiftKey ? 7 : 1;
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    const direction = e.key === "ArrowLeft" ? -1 : 1;
    const range = e.altKey
      ? L.resizeRange(item.startIdx, item.endIdx, "end", direction * step, state.year)
      : L.moveRange(item.startIdx, item.endIdx, direction * step, state.year);
    if (range.startIdx === item.startIdx && range.endIdx === item.endIdx) {
      announce("더 이상 움직일 수 없습니다.");
      return;
    }
    commitKeyboardChange(item, range);
    return;
  }
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    selectItem(item.id, { scroll: true, focusName: true });
    return;
  }
  if (e.key === "Delete" || e.key === "Backspace") {
    e.preventDefault();
    deleteItem(item.id);
    return;
  }
  if (e.key === "Escape") {
    e.preventDefault();
    selectedId = null;
    editingId = null;
    resetForm();
    renderAll();
    announce("선택을 해제했습니다.");
  }
}

function clearErrorForField(name) {
  if (name === "name") {
    $("nameError").textContent = "";
    $("itemName").removeAttribute("aria-invalid");
  } else if (name === "start") {
    $("startError").textContent = "";
    $("itemStart").removeAttribute("aria-invalid");
  } else if (name === "end") {
    $("endError").textContent = "";
    $("itemEnd").removeAttribute("aria-invalid");
  } else if (name === "color") {
    $("colorError").textContent = "";
  }
}

function onFormSubmit(e) {
  e.preventDefault();
  const result = L.validateDraft(formDraft(), state.year);
  if (!result.ok) {
    showErrors(result.errors);
    announce("입력 내용을 확인하세요.");
    return;
  }
  const value = result.value;
  if (editingId !== null) {
    const idx = state.items.findIndex((it) => it.id === editingId);
    if (idx === -1) {
      editingId = null;
      resetForm();
      renderAll();
      showNotice("편집하던 일정을 찾을 수 없어 폼을 초기화했습니다. 다시 추가하세요.", true);
      return;
    }
    state.items[idx] = { ...state.items[idx], ...value };
    showNotice(`'${value.name}' 일정을 저장했습니다.`);
    announce(`${value.name} 일정을 저장했습니다.`);
  } else {
    const id = L.nextItemId(state.items, value.type);
    state.items.push({ id, ...value });
    showNotice(`'${value.name}' 일정을 추가했습니다.`);
    announce(`${value.name} 일정을 추가했습니다.`);
  }
  editingId = null;
  selectedId = null;
  saveState();
  resetForm();
  renderAll();
  focusEditor({ focusName: true, scroll: false });
}

function onExport() {
  try {
    const blob = new Blob([L.serializeExport(state)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `studio-year-wall-${state.year}.json`;
    link.style.display = "none";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showNotice("JSON 파일로 내보냈습니다. 파일은 다운로드 폴더에 저장됩니다.");
  } catch {
    showNotice("JSON 내보내기에 실패했습니다. 브라우저 다운로드 설정을 확인하세요.", true);
  }
}

async function onImportFile() {
  const input = $("importFile");
  const file = input.files && input.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    const result = L.parseImport(text);
    if (!result.ok) {
      showNotice(`가져오기 실패: ${result.error}`, true);
      return;
    }
    const existing = L.itemsInYear(state.items, state.year).length;
    if (existing > 0 && !window.confirm("현재 저장된 일정을 가져온 파일 내용으로 바꿀까요?")) return;
    state = result.state;
    editingId = null;
    selectedId = null;
    saveState();
    resetForm();
    renderAll();
    const count = L.itemsInYear(state.items, state.year).length;
    showNotice(
      result.dropped > 0
        ? `${state.year}년 일정 ${count}개를 가져왔습니다. 형식이 맞지 않는 일정 ${result.dropped}개는 건너뛰었습니다.`
        : `${state.year}년 일정 ${count}개를 가져왔습니다.`
    );
  } catch {
    showNotice("파일을 읽지 못했습니다. 다시 시도하세요.", true);
  } finally {
    input.value = "";
  }
}

function onResetYear() {
  const count = L.itemsInYear(state.items, state.year).length;
  const message = count
    ? `${state.year}년 일정 ${count}개를 모두 지우고 새 해를 시작할까요? 다른 연도에 저장된 일정은 그대로 남습니다.`
    : `${state.year}년 벽을 빈 상태로 시작할까요?`;
  if (!window.confirm(message)) return;
  state.items = L.clearYearItems(state.items, state.year);
  editingId = null;
  selectedId = null;
  saveState();
  resetForm();
  renderAll();
  showNotice(`${state.year}년 벽을 비웠습니다. 새 일정을 추가해 보세요.`);
  announce(`${state.year}년 일정을 모두 지웠습니다.`);
}

function onSample() {
  if (L.itemsInYear(state.items, state.year).length > 0) return;
  const accumulated = [...state.items];
  for (const sample of L.createSampleItems(state.year)) {
    accumulated.push({ ...sample, id: L.nextItemId(accumulated, sample.type) });
  }
  state.items = accumulated;
  saveState();
  renderAll();
  showNotice(`${state.year}년 예시 일정 7개를 불러왔습니다. 막대를 끌어 옮기거나 아래 목록에서 고쳐 보세요.`);
  announce("예시 일정을 불러왔습니다.");
  const firstEdit = $("itemList").querySelector('button[data-action="edit"]');
  if (firstEdit) firstEdit.focus({ preventScroll: true });
}

function onPrint() {
  renderPrintHeadNow();
  updatePageStyle();
  try {
    window.print();
  } catch {
    showNotice("인쇄 창을 열지 못했습니다. 브라우저 메뉴의 인쇄를 이용하세요.", true);
  }
}

function scheduleWallResize() {
  if (resizeRaf !== null) return;
  resizeRaf = requestAnimationFrame(() => {
    resizeRaf = null;
    renderWallOnly();
  });
}

function bindEvents() {
  $("prevYear").addEventListener("click", () => applyYear(state.year - 1));
  $("nextYear").addEventListener("click", () => applyYear(state.year + 1));
  $("yearInput").addEventListener("change", (e) => applyYear(e.target.value));
  $("yearInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      applyYear(e.target.value);
      e.target.blur();
    } else if (e.key === "Escape") {
      syncHeaderControls();
      e.target.blur();
    }
  });

  $("holidayPreset").addEventListener("change", (e) => {
    state.holidayPreset = e.target.value;
    saveState();
    renderAll();
    const preset = L.HOLIDAY_PRESETS.find((p) => p.id === state.holidayPreset);
    showNotice(`공휴일 프리셋을 '${preset ? preset.label : state.holidayPreset}'(으)로 바꿨습니다.`);
  });

  $("studioName").addEventListener("input", (e) => {
    state.studioName = e.target.value.slice(0, 60);
    saveState();
    renderPrintHeadNow();
  });

  $("printSize").addEventListener("change", (e) => {
    printSize = e.target.value === "A2" ? "A2" : "A3";
    try {
      localStorage.setItem(PRINT_SIZE_KEY, printSize);
    } catch {
      /* ignore */
    }
    updatePageStyle();
    renderPrintHeadNow();
    showNotice(`인쇄 용지를 ${printSize} 가로로 설정했습니다. 인쇄 대화상자에서도 같은 용지를 고르세요.`);
  });

  $("printBtn").addEventListener("click", onPrint);
  $("exportBtn").addEventListener("click", onExport);
  $("importBtn").addEventListener("click", () => {
    const input = $("importFile");
    input.value = "";
    input.click();
  });
  $("importFile").addEventListener("change", onImportFile);
  $("resetBtn").addEventListener("click", onResetYear);
  $("sampleBtn").addEventListener("click", onSample);

  $("itemForm").addEventListener("submit", onFormSubmit);
  $("itemForm").addEventListener("change", (e) => {
    if (e.target.name === "itemType") updateEditorMode();
    clearErrorForField(e.target.name);
  });
  $("itemForm").addEventListener("input", (e) => clearErrorForField(e.target.name));
  $("cancelEdit").addEventListener("click", () => {
    selectedId = null;
    resetForm();
    renderAll();
    showNotice("편집을 취소했습니다.");
    $("itemName").focus();
  });

  $("itemList").addEventListener("click", (e) => {
    const button = e.target.closest("button[data-action]");
    if (!button) return;
    if (button.dataset.action === "edit") selectItem(button.dataset.id, { scroll: true, focusName: true });
    else if (button.dataset.action === "delete") deleteItem(button.dataset.id);
  });

  refs.bodyEl.addEventListener("pointerdown", onWallPointerDown);
  refs.bodyEl.addEventListener("keydown", onWallKeydown);
  refs.bodyEl.addEventListener("dblclick", (e) => {
    const bar = e.target.closest(".bar");
    if (bar) selectItem(bar.dataset.id, { scroll: true, focusName: true });
  });

  window.addEventListener("pointermove", onWindowPointerMove);
  window.addEventListener("pointerup", onWindowPointerUp);
  window.addEventListener("pointercancel", onWindowPointerCancel);
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && (drag || createDrag)) onWindowPointerCancel();
  });
  window.addEventListener("resize", scheduleWallResize);
  window.addEventListener("beforeprint", () => {
    renderPrintHeadNow();
    updatePageStyle();
  });
  if (typeof ResizeObserver !== "undefined") {
    try {
      new ResizeObserver(scheduleWallResize).observe($("wallScroll"));
    } catch {
      /* fall back to window resize only */
    }
  }
}

function init() {
  initStaticControls();
  bindEvents();
  updatePageStyle();
  resetForm();
  renderAll();
}

init();
