import {
  parseCSV,
  detectColumnTypes,
  buildPivot,
  validateConfig,
  computeSummary,
  AGGREGATES,
  SORTS,
} from "./logic.js";
import { defaultConfig, configFromTemplate, formatNumber, pivotToCSV } from "./format.js";
import { drawChart } from "./chart.js";
import { drawReport, safeFilename } from "./report.js";
import {
  emptyState,
  readStore,
  writeStore,
  addDataset,
  addTemplate,
  removeById,
  makeId,
  formatSavedAt,
} from "./storage.js";
import { sampleCSV } from "./sample.js";

const $ = (id) => document.getElementById(id);
const els = {
  status: $("status"),
  dropzone: $("dropzone"),
  fileInput: $("fileInput"),
  sampleBtn: $("sampleBtn"),
  resetBtn: $("resetBtn"),
  datasetMeta: $("datasetMeta"),
  datasetName: $("datasetName"),
  datasetCounts: $("datasetCounts"),
  datasetTypes: $("datasetTypes"),
  recentList: $("recentList"),
  recentEmpty: $("recentEmpty"),
  templateName: $("templateName"),
  saveTemplateBtn: $("saveTemplateBtn"),
  templateList: $("templateList"),
  templateEmpty: $("templateEmpty"),
  groupBy: $("groupBy"),
  agg: $("agg"),
  valueCol: $("valueCol"),
  sort: $("sort"),
  filterOn: $("filterOn"),
  filterFields: $("filterFields"),
  filterCol: $("filterCol"),
  filterOp: $("filterOp"),
  filterValue: $("filterValue"),
  builderError: $("builderError"),
  chartCanvas: $("chartCanvas"),
  chartHint: $("chartHint"),
  stats: $("stats"),
  statTotal: $("statTotal"),
  statAvg: $("statAvg"),
  statGroups: $("statGroups"),
  statRows: $("statRows"),
  tableWrap: $("tableWrap"),
  tableValueHead: $("tableValueHead"),
  tableCountHead: $("tableCountHead"),
  tableBody: $("tableBody"),
  pngBtn: $("pngBtn"),
  csvBtn: $("csvBtn"),
  reportCanvas: $("reportCanvas"),
  titleInput: $("titleInput"),
  clientInput: $("clientInput"),
  brandInput: $("brandInput"),
  logoInput: $("logoInput"),
  accentInput: $("accentInput"),
};

const TYPE_LABEL = { number: "숫자", date: "날짜", text: "텍스트" };
const BASE_CONFIG = {
  groupBy: "",
  valueCol: "",
  agg: "sum",
  sort: "value_desc",
  chartType: "bar",
  filter: null,
  title: "월간 성과 리포트",
  client: "",
  brand: "",
  logoText: "",
  accent: "#0f766e",
};
const OPS = {
  text: [
    { value: "contains", label: "포함" },
    { value: "not_contains", label: "포함하지 않음" },
    { value: "eq", label: "일치" },
    { value: "neq", label: "일치하지 않음" },
    { value: "empty", label: "비어 있음" },
    { value: "not_empty", label: "비어 있지 않음" },
  ],
  number: [
    { value: "eq", label: "같음" },
    { value: "neq", label: "다름" },
    { value: "gt", label: "초과" },
    { value: "gte", label: "이상" },
    { value: "lt", label: "미만" },
    { value: "lte", label: "이하" },
    { value: "empty", label: "비어 있음" },
    { value: "not_empty", label: "비어 있지 않음" },
  ],
  date: [
    { value: "eq", label: "일치" },
    { value: "neq", label: "일치하지 않음" },
    { value: "contains", label: "포함" },
    { value: "empty", label: "비어 있음" },
    { value: "not_empty", label: "비어 있지 않음" },
  ],
};

const STORAGE = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();

let state = STORAGE ? readStore(STORAGE) : emptyState();
let dataset = null;
let types = [];
let config = { ...BASE_CONFIG };
let pivot = null;
let summary = null;
let statusTimer = 0;
let filterTimer = 0;
let settingsTimer = 0;

function setStatus(message, kind = "info") {
  clearTimeout(statusTimer);
  els.status.hidden = false;
  els.status.className = `status is-${kind}`;
  els.status.textContent = message;
  if (kind === "success") {
    statusTimer = setTimeout(() => {
      els.status.hidden = true;
    }, 4500);
  }
}

function setOptions(select, options, selected, placeholder) {
  select.replaceChildren();
  if (placeholder) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = placeholder;
    option.disabled = true;
    select.append(option);
  }
  for (const item of options) {
    const value = typeof item === "string" ? item : item.value;
    const label = typeof item === "string" ? item : item.label;
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    select.append(option);
  }
  if (selected && options.some((item) => (typeof item === "string" ? item : item.value) === selected)) {
    select.value = selected;
  } else {
    select.value = "";
  }
}

function brandingFromState() {
  const s = state.settings || {};
  const text = (v, fallback = "") => (typeof v === "string" ? v.slice(0, 80) : fallback);
  return {
    title: text(s.title, BASE_CONFIG.title),
    client: text(s.client),
    brand: text(s.brand),
    logoText: text(s.logoText).slice(0, 3),
    accent: /^#[0-9a-f]{6}$/i.test(s.accent) ? s.accent : BASE_CONFIG.accent,
  };
}

function brandingFromConfig() {
  return {
    title: config.title,
    client: config.client,
    brand: config.brand,
    logoText: config.logoText,
    accent: config.accent,
  };
}

function persist() {
  if (!STORAGE) return true;
  const result = writeStore(STORAGE, state);
  if (!result.ok) setStatus(result.error, "error");
  return result.ok;
}

function scheduleSettingsSave() {
  if (!STORAGE) return;
  state.settings = brandingFromConfig();
  clearTimeout(settingsTimer);
  settingsTimer = setTimeout(() => writeStore(STORAGE, state), 400);
}

function numericColumns() {
  if (!dataset) return [];
  return dataset.headers.filter((_, i) => types[i] === "number");
}

function refreshValueOptions(preferred) {
  const nums = numericColumns();
  const wanted = preferred != null ? preferred : els.valueCol.value || config.valueCol;
  const selected = nums.includes(wanted) ? wanted : nums[0] || "";
  setOptions(
    els.valueCol,
    nums.map((h) => ({ value: h, label: h })),
    selected,
    nums.length ? "숫자 열 선택" : "숫자 열 없음",
  );
  els.valueCol.disabled = !dataset || els.agg.value === "count" || !nums.length;
  config.valueCol = selected;
}

function refreshFilterOptions() {
  if (!dataset) return;
  const column = els.filterCol.value;
  const type = types[dataset.headers.indexOf(column)] || "text";
  const list = OPS[type] || OPS.text;
  const previous = els.filterOp.value;
  setOptions(els.filterOp, list, list.some((o) => o.value === previous) ? previous : list[0].value, null);
  els.filterValue.disabled = ["empty", "not_empty"].includes(els.filterOp.value);
}

function renderBuilder() {
  const has = !!dataset;
  els.groupBy.disabled = !has;
  els.agg.disabled = !has;
  els.sort.disabled = !has;
  els.filterOn.disabled = !has;
  document.querySelectorAll('input[name="chartType"]').forEach((input) => {
    input.disabled = !has;
  });
  if (!has) {
    setOptions(els.groupBy, [], "", "CSV를 먼저 불러오세요");
    setOptions(els.valueCol, [], "", "CSV를 먼저 불러오세요");
    setOptions(els.filterCol, [], "", "CSV를 먼저 불러오세요");
    setOptions(els.filterOp, OPS.text, "contains", null);
    els.valueCol.disabled = true;
    els.filterCol.disabled = true;
    els.filterOp.disabled = true;
    els.filterValue.disabled = true;
    els.filterFields.hidden = true;
    els.filterOn.checked = false;
    els.agg.value = "sum";
    els.sort.value = "value_desc";
    return;
  }
  const columns = dataset.headers.map((h, i) => ({ value: h, label: `${h} · ${TYPE_LABEL[types[i]] || "텍스트"}` }));
  setOptions(els.groupBy, columns, config.groupBy, null);
  if (!dataset.headers.includes(config.groupBy)) els.groupBy.selectedIndex = 0;
  config.groupBy = els.groupBy.value;
  els.agg.value = AGGREGATES[config.agg] ? config.agg : "sum";
  els.sort.value = SORTS[config.sort] ? config.sort : "value_desc";
  refreshValueOptions();
  const chartInput = document.querySelector(`input[name="chartType"][value="${config.chartType}"]`);
  if (chartInput) chartInput.checked = true;
  setOptions(els.filterCol, columns, config.filter?.column || dataset.headers[0], null);
  els.filterCol.disabled = !has;
  els.filterOp.disabled = !has;
  els.filterOn.checked = !!config.filter;
  els.filterFields.hidden = !config.filter;
  if (config.filter) {
    els.filterOp.value = config.filter.op;
    els.filterValue.value = config.filter.value || "";
    refreshFilterOptions();
    els.filterOp.value = config.filter.op;
    els.filterValue.disabled = ["empty", "not_empty"].includes(config.filter.op);
  } else {
    refreshFilterOptions();
  }
}

function renderBranding() {
  els.titleInput.value = config.title || "";
  els.clientInput.value = config.client || "";
  els.brandInput.value = config.brand || "";
  els.logoInput.value = config.logoText || "";
  els.accentInput.value = /^#[0-9a-f]{6}$/i.test(config.accent) ? config.accent : BASE_CONFIG.accent;
}

function renderMeta(name) {
  if (!dataset) {
    els.datasetMeta.hidden = true;
    return;
  }
  els.datasetMeta.hidden = false;
  els.datasetName.textContent = name || "불러온 데이터";
  els.datasetCounts.textContent = `${formatNumber(dataset.rows.length, 0)}행 × ${dataset.headers.length}열`;
  els.datasetTypes.replaceChildren();
  dataset.headers.forEach((header, i) => {
    const li = document.createElement("li");
    li.className = "type-chip";
    const b = document.createElement("b");
    b.textContent = header;
    li.append(b, document.createTextNode(` ${TYPE_LABEL[types[i]] || "텍스트"}`));
    els.datasetTypes.append(li);
  });
}

function syncFromControls() {
  config = {
    ...config,
    groupBy: els.groupBy.value || config.groupBy,
    valueCol: els.valueCol.value,
    agg: els.agg.value,
    sort: els.sort.value,
    chartType: document.querySelector('input[name="chartType"]:checked')?.value || config.chartType,
    filter: els.filterOn.checked
      ? { column: els.filterCol.value, op: els.filterOp.value, value: els.filterValue.value }
      : null,
  };
}

function chartPivot() {
  if (!pivot) return null;
  if (pivot.groups.length <= 30) return pivot;
  const groups = pivot.groups.slice(0, 30);
  return { ...pivot, groups, labels: groups.map((g) => g.label), values: groups.map((g) => g.value) };
}

function setExportEnabled(enabled) {
  els.pngBtn.disabled = !enabled;
  els.csvBtn.disabled = !enabled;
}

function renderEmptyState() {
  pivot = null;
  summary = null;
  setExportEnabled(false);
  els.stats.hidden = true;
  els.tableWrap.hidden = true;
  els.chartHint.textContent = "데이터 대기 중";
  drawChart(els.chartCanvas, null, config);
  drawReport(els.reportCanvas, null, config, { preview: true });
}

function renderTable() {
  els.tableBody.replaceChildren();
  if (!pivot) return;
  const showCount = pivot.agg !== "count";
  els.tableCountHead.hidden = !showCount;
  const MAX = 100;
  pivot.groups.slice(0, MAX).forEach((group) => {
    const tr = document.createElement("tr");
    const label = document.createElement("td");
    label.textContent = group.label;
    const value = document.createElement("td");
    value.className = "val";
    value.textContent = group.value == null ? "–" : formatNumber(group.value, 2);
    tr.append(label, value);
    if (showCount) {
      const count = document.createElement("td");
      count.className = "num";
      count.textContent = `${group.count}건`;
      tr.append(count);
    }
    els.tableBody.append(tr);
  });
  if (pivot.groups.length > MAX) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = showCount ? 3 : 2;
    td.className = "num";
    td.textContent = `외 ${pivot.groups.length - MAX}개 그룹은 CSV에 모두 담깁니다.`;
    tr.append(td);
    els.tableBody.append(tr);
  }
  els.tableValueHead.textContent = pivot.valueHeader;
}

function renderStats() {
  const total = summary?.total;
  const avg = summary?.average;
  els.statTotal.textContent =
    total == null ? "–" : formatNumber(total, config.agg === "avg" ? 2 : 0);
  els.statTotal.title = total == null ? "" : formatNumber(total, 2);
  els.statAvg.textContent = avg == null ? "–" : formatNumber(avg, 2);
  els.statAvg.title = avg == null ? "" : formatNumber(avg, 2);
  els.statGroups.textContent = `${formatNumber(pivot.groupCount, 0)}개`;
  els.statRows.textContent = `${formatNumber(pivot.usedRows, 0)}행`;
}

function recompute() {
  if (!dataset) {
    renderEmptyState();
    return;
  }
  syncFromControls();
  const error = validateConfig(dataset, config, types);
  if (error) {
    pivot = null;
    summary = null;
    els.builderError.textContent = error;
    els.builderError.hidden = false;
    renderEmptyState();
    els.chartHint.textContent = "설정 확인 필요";
    drawReport(els.reportCanvas, null, config, { preview: true });
    return;
  }
  try {
    pivot = buildPivot(dataset, config, types);
    summary = computeSummary(pivot);
  } catch (err) {
    pivot = null;
    summary = null;
    els.builderError.textContent = err instanceof Error ? err.message : "집계하지 못했습니다.";
    els.builderError.hidden = false;
    renderEmptyState();
    els.chartHint.textContent = "설정 확인 필요";
    return;
  }
  els.builderError.hidden = true;
  els.stats.hidden = false;
  els.tableWrap.hidden = false;
  setExportEnabled(true);
  renderStats();
  renderTable();
  const capped = pivot.groups.length > 30 ? " · 상위 30개 표시" : "";
  els.chartHint.textContent = `${pivot.groupCount}개 그룹 · ${formatNumber(pivot.usedRows, 0)}행${capped}`;
  drawChart(els.chartCanvas, chartPivot(), config);
  drawReport(els.reportCanvas, pivot, config, { preview: true });
}

function applyDataset(parsed, name, options = {}) {
  dataset = parsed;
  types = detectColumnTypes(parsed);
  config = { ...defaultConfig(parsed), ...brandingFromState() };
  els.templateName.value = els.templateName.value || `${name.replace(/\.[^.]+$/, "")} 리포트`;
  renderMeta(name);
  renderBuilder();
  renderBranding();
  recompute();
  if (options.save !== false) {
    state.datasets = addDataset(state.datasets, {
      id: makeId(),
      name,
      headers: parsed.headers,
      rows: parsed.rows,
    });
    const ok = persist();
    renderRecent();
    if (ok) setStatus(`${formatNumber(parsed.rows.length, 0)}행을 불러왔습니다. 그룹과 값을 골라 보세요.`, "success");
  } else {
    setStatus(`${formatNumber(parsed.rows.length, 0)}행을 불러왔습니다.`, "success");
  }
}

function renderRecent() {
  els.recentList.replaceChildren();
  els.recentEmpty.hidden = state.datasets.length > 0;
  state.datasets.forEach((entry) => {
    const li = document.createElement("li");
    li.className = "list-item";
    const main = document.createElement("div");
    main.className = "list-main";
    const name = document.createElement("span");
    name.className = "list-name";
    name.textContent = entry.name;
    name.title = entry.name;
    const meta = document.createElement("span");
    meta.className = "list-meta";
    meta.textContent = `${formatNumber(entry.rows.length, 0)}행 · ${formatSavedAt(entry.savedAt)}`;
    main.append(name, meta);
    const actions = document.createElement("div");
    actions.className = "list-actions";
    const load = document.createElement("button");
    load.type = "button";
    load.className = "mini-btn";
    load.textContent = "불러오기";
    load.setAttribute("aria-label", `${entry.name} 데이터 불러오기`);
    load.addEventListener("click", () => {
      try {
        applyDataset(
          { headers: [...entry.headers], rows: entry.rows.map((row) => [...row]) },
          entry.name,
          { save: false },
        );
      } catch {
        setStatus("저장된 데이터를 불러오지 못했습니다.", "error");
      }
    });
    const del = document.createElement("button");
    del.type = "button";
    del.className = "mini-btn danger";
    del.textContent = "삭제";
    del.setAttribute("aria-label", `${entry.name} 데이터 삭제`);
    del.addEventListener("click", () => {
      state.datasets = removeById(state.datasets, entry.id);
      persist();
      renderRecent();
      setStatus("최근 데이터 목록에서 지웠습니다. 지금 화면의 데이터는 유지됩니다.", "info");
    });
    actions.append(load, del);
    li.append(main, actions);
    els.recentList.append(li);
  });
}

function renderTemplates() {
  els.templateList.replaceChildren();
  els.templateEmpty.hidden = state.templates.length > 0;
  state.templates.forEach((template) => {
    const li = document.createElement("li");
    li.className = "list-item";
    const main = document.createElement("div");
    main.className = "list-main";
    const name = document.createElement("span");
    name.className = "list-name";
    name.textContent = template.name;
    name.title = template.name;
    const agg = AGGREGATES[template.config.agg];
    const meta = document.createElement("span");
    meta.className = "list-meta";
    meta.textContent = `${template.config.groupBy || "그룹 미지정"} × ${agg ? agg.label : "합계"} · ${formatSavedAt(template.savedAt)}`;
    main.append(name, meta);
    const actions = document.createElement("div");
    actions.className = "list-actions";
    const load = document.createElement("button");
    load.type = "button";
    load.className = "mini-btn";
    load.textContent = "적용";
    load.setAttribute("aria-label", `${template.name} 템플릿 적용`);
    load.addEventListener("click", () => {
      if (!dataset) {
        setStatus("CSV 데이터를 먼저 불러온 뒤 템플릿을 적용하세요.", "error");
        return;
      }
      const next = configFromTemplate(template);
      if (!dataset.headers.includes(next.groupBy)) {
        setStatus(`이 템플릿의 그룹 열 '${next.groupBy}'이(가) 현재 데이터에 없습니다.`, "error");
        return;
      }
      if (next.filter && !dataset.headers.includes(next.filter.column)) next.filter = null;
      const merged = { ...config, ...next };
      config = merged;
      renderBuilder();
      renderBranding();
      recompute();
      setStatus(`'${template.name}' 템플릿을 적용했습니다.`, "success");
    });
    const del = document.createElement("button");
    del.type = "button";
    del.className = "mini-btn danger";
    del.textContent = "삭제";
    del.setAttribute("aria-label", `${template.name} 템플릿 삭제`);
    del.addEventListener("click", () => {
      state.templates = removeById(state.templates, template.id);
      persist();
      renderTemplates();
      setStatus("템플릿을 삭제했습니다.", "info");
    });
    actions.append(load, del);
    li.append(main, actions);
    els.templateList.append(li);
  });
}

function saveTemplate() {
  if (!dataset) {
    setStatus("CSV 데이터를 먼저 불러온 뒤 템플릿을 저장할 수 있습니다.", "error");
    return;
  }
  if (!pivot) {
    setStatus("차트 설정을 먼저 확인한 뒤 템플릿을 저장하세요.", "error");
    return;
  }
  const name = els.templateName.value.trim();
  if (!name) {
    setStatus("템플릿 이름을 입력하세요.", "error");
    els.templateName.focus();
    return;
  }
  syncFromControls();
  state.templates = addTemplate(state.templates, {
    id: makeId(),
    name,
    config: JSON.parse(JSON.stringify(config)),
  });
  const ok = persist();
  renderTemplates();
  els.templateName.value = "";
  if (ok) setStatus(`'${name}' 템플릿을 저장했습니다. 다음에 한 번에 불러올 수 있어요.`, "success");
}

function loadCSVText(text, name) {
  try {
    const parsed = parseCSV(text);
    if (parsed.rows.length > 60000) {
      setStatus("행이 너무 많습니다. 6만 행 이하의 CSV를 사용해 주세요.", "error");
      return;
    }
    applyDataset(parsed, name || "붙여넣은 데이터");
  } catch (err) {
    setStatus(err instanceof Error ? err.message : "CSV를 읽지 못했습니다.", "error");
  }
}

async function handleFile(file) {
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) {
    setStatus("파일이 너무 큽니다. 5MB 이하의 CSV를 선택해 주세요.", "error");
    return;
  }
  try {
    const text = await file.text();
    loadCSVText(text, file.name);
  } catch {
    setStatus("파일을 읽지 못했습니다. 다른 CSV 파일을 선택해 주세요.", "error");
  } finally {
    els.fileInput.value = "";
  }
}

function resetWorkspace() {
  dataset = null;
  types = [];
  pivot = null;
  summary = null;
  config = { ...config, groupBy: "", valueCol: "", agg: "sum", sort: "value_desc", filter: null };
  els.builderError.hidden = true;
  els.templateName.value = "";
  renderMeta();
  renderBuilder();
  renderEmptyState();
  setStatus("작업 공간을 비웠습니다. 최근 데이터와 템플릿은 그대로 남아 있습니다.", "info");
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function exportCSV() {
  if (!pivot) {
    setStatus("먼저 CSV 데이터를 불러온 뒤 내보낼 수 있습니다.", "error");
    return;
  }
  try {
    const csv = "\uFEFF" + pivotToCSV(pivot);
    downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `${safeFilename(config.title, config.client)}.csv`);
    setStatus("집계 표를 CSV로 저장했습니다.", "success");
  } catch {
    setStatus("CSV를 만들지 못했습니다. 잠시 후 다시 시도해 주세요.", "error");
  }
}

async function exportPNG() {
  if (!pivot) {
    setStatus("먼저 CSV 데이터를 불러온 뒤 리포트를 저장할 수 있습니다.", "error");
    return;
  }
  const label = els.pngBtn.textContent;
  els.pngBtn.disabled = true;
  els.pngBtn.textContent = "저장 중…";
  try {
    drawReport(els.reportCanvas, pivot, config, { preview: true });
    const blob = await new Promise((resolve) => els.reportCanvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("PNG를 만들지 못했습니다.");
    downloadBlob(blob, `${safeFilename(config.title, config.client)}.png`);
    setStatus("PNG 리포트를 저장했습니다. 고객사에 바로 보낼 수 있어요.", "success");
  } catch (err) {
    setStatus(err instanceof Error ? err.message : "PNG 저장에 실패했습니다.", "error");
  } finally {
    els.pngBtn.disabled = !pivot;
    els.pngBtn.textContent = label;
  }
}

function bindEvents() {
  els.sampleBtn.addEventListener("click", () => loadCSVText(sampleCSV(), "예시_광고성과.csv"));
  els.resetBtn.addEventListener("click", resetWorkspace);
  els.saveTemplateBtn.addEventListener("click", saveTemplate);
  els.templateName.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      saveTemplate();
    }
  });
  els.fileInput.addEventListener("change", () => handleFile(els.fileInput.files[0]));
  els.dropzone.addEventListener("dragover", (event) => {
    event.preventDefault();
    els.dropzone.classList.add("is-dragging");
  });
  els.dropzone.addEventListener("dragleave", () => els.dropzone.classList.remove("is-dragging"));
  els.dropzone.addEventListener("drop", (event) => {
    event.preventDefault();
    els.dropzone.classList.remove("is-dragging");
    handleFile(event.dataTransfer?.files?.[0]);
  });
  window.addEventListener("dragover", (event) => event.preventDefault());
  window.addEventListener("drop", (event) => event.preventDefault());

  els.groupBy.addEventListener("change", () => {
    if (dataset) recompute();
  });
  els.agg.addEventListener("change", () => {
    if (!dataset) return;
    config.agg = els.agg.value;
    refreshValueOptions();
    recompute();
  });
  els.valueCol.addEventListener("change", () => {
    if (dataset) recompute();
  });
  els.sort.addEventListener("change", () => {
    if (dataset) recompute();
  });
  document.querySelectorAll('input[name="chartType"]').forEach((input) => {
    input.addEventListener("change", () => {
      if (dataset) recompute();
    });
  });
  els.filterOn.addEventListener("change", () => {
    if (!dataset) return;
    els.filterFields.hidden = !els.filterOn.checked;
    if (els.filterOn.checked && !els.filterCol.value) {
      refreshFilterOptions();
    }
    recompute();
  });
  els.filterCol.addEventListener("change", () => {
    if (!dataset) return;
    refreshFilterOptions();
    recompute();
  });
  els.filterOp.addEventListener("change", () => {
    if (!dataset) return;
    els.filterValue.disabled = ["empty", "not_empty"].includes(els.filterOp.value);
    recompute();
  });
  els.filterValue.addEventListener("input", () => {
    if (!dataset) return;
    clearTimeout(filterTimer);
    filterTimer = setTimeout(recompute, 250);
  });

  const updateBranding = () => {
    config = {
      ...config,
      title: els.titleInput.value,
      client: els.clientInput.value,
      brand: els.brandInput.value,
      logoText: els.logoInput.value.slice(0, 3),
      accent: /^#[0-9a-f]{6}$/i.test(els.accentInput.value) ? els.accentInput.value : config.accent,
    };
    drawReport(els.reportCanvas, pivot, config, { preview: true });
    scheduleSettingsSave();
  };
  [els.titleInput, els.clientInput, els.brandInput, els.logoInput, els.accentInput].forEach((input) => {
    input.addEventListener("input", updateBranding);
  });

  els.pngBtn.addEventListener("click", exportPNG);
  els.csvBtn.addEventListener("click", exportCSV);

  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      drawChart(els.chartCanvas, chartPivot(), config);
      drawReport(els.reportCanvas, pivot, config, { preview: true });
    }, 150);
  });
}

function init() {
  config = { ...BASE_CONFIG, ...brandingFromState() };
  bindEvents();
  renderRecent();
  renderTemplates();
  renderBuilder();
  renderBranding();
  renderEmptyState();
}

init();
