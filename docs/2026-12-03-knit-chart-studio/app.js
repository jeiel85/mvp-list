import {
  LIMITS,
  GAUGES,
  CROSS_GAUGES,
  PALETTE_PRESETS,
  clampInt,
  validateText,
  layoutChart,
  colorize,
  buildInstructions,
  computeStats,
  estimateYarn,
  resolveGauge,
  projectGaugeLabel,
  colorName,
  createProject,
  addProject,
  removeProject,
  parseProjects,
} from "./logic.js";
import { rasterizeText, drawChart, exportChartDataUrl } from "./raster.js";

const STORAGE_KEY = "knit-chart-projects-v1";
const EXTRA_COLORS = ["#8a6f62", "#d9a441", "#6b5b95", "#4f7c8a", "#b5483f", "#3e5f4a"];
const defaults = { cols: 48, letterHeight: 20, mode: "knit", gaugeId: "dk" };
const defaultCustomGauge = { stitches: 22, rows: 30, count: 14 };
const defaultStrands = 2;
const defaultAllowance = 10;

const $ = (id) => document.getElementById(id);
const els = {
  form: $("chart-form"),
  text: $("text-input"),
  textCount: $("text-count"),
  textError: $("text-error"),
  mode: $("mode-input"),
  gauge: $("gauge-input"),
  gaugeLabel: $("gauge-label"),
  gaugeHelp: $("gauge-help"),
  customGauge: $("custom-gauge"),
  customKnit: $("custom-knit"),
  customCross: $("custom-cross"),
  customStitches: $("custom-stitches"),
  customRows: $("custom-rows"),
  customCount: $("custom-count"),
  strandField: $("strand-field"),
  strands: $("strand-input"),
  allowance: $("allowance-input"),
  allowanceOut: $("allowance-output"),
  cols: $("cols-input"),
  colsOut: $("cols-output"),
  letter: $("letter-input"),
  letterOut: $("letter-output"),
  paletteCount: $("palette-count"),
  paletteCountOut: $("palette-count-output"),
  paletteColors: $("palette-colors"),
  presets: $("palette-presets"),
  reset: $("reset-button"),
  empty: $("empty-state"),
  emptyTitle: document.querySelector(".empty-title"),
  emptyText: document.querySelector(".empty-text"),
  chartArea: $("chart-area"),
  canvas: $("chart-canvas"),
  stats: $("stats"),
  legend: $("legend"),
  instructions: $("instruction-list"),
  instructionHelp: $("instruction-help"),
  rowCount: $("row-count"),
  orientation: $("orientation-note"),
  print: $("print-chart"),
  printMeta: $("print-meta"),
  download: $("download-png"),
  copy: $("copy-instructions"),
  saveForm: $("save-form"),
  projectName: $("project-name"),
  saveError: $("save-error"),
  projectList: $("project-list"),
  projectsEmpty: $("projects-empty"),
  status: $("status"),
  preview: document.querySelector(".preview"),
};

const state = {
  text: "",
  cols: defaults.cols,
  letterHeight: defaults.letterHeight,
  mode: defaults.mode,
  gaugeId: defaults.gaugeId,
  customGauge: { ...defaultCustomGauge },
  strands: defaultStrands,
  allowance: defaultAllowance,
  palette: PALETTE_PRESETS[0].colors.slice(0, 3).map((c) => ({ ...c })),
  chart: null,
  instructions: [],
};
let projects = [];
let statusTimer = 0;

function setStatus(message) {
  els.status.textContent = message;
  window.clearTimeout(statusTimer);
  statusTimer = window.setTimeout(() => {
    els.status.textContent = "";
  }, 3800);
}

function showTextError(message) {
  els.textError.textContent = message;
  els.textError.hidden = false;
}

function hideTextError() {
  els.textError.textContent = "";
  els.textError.hidden = true;
}

function showEmpty(title, text) {
  els.emptyTitle.textContent = title;
  els.emptyText.textContent = text;
  els.empty.hidden = false;
  els.chartArea.hidden = true;
}

function updateCount() {
  const count = Array.from(state.text.trim()).length;
  els.textCount.textContent = `${count} / ${LIMITS.textMax}자`;
}

function updateOutputs() {
  els.colsOut.textContent = `${state.cols}코`;
  els.letterOut.textContent = `${state.letterHeight}단`;
  els.paletteCount.value = String(state.palette.length);
  els.paletteCountOut.textContent = `${state.palette.length}색`;
  els.allowanceOut.textContent = `+${state.allowance}%`;
}

function updateOrientation() {
  const knit = state.mode === "knit";
  els.orientation.textContent = knit
    ? "아래에서 위로, 오른쪽에서 왼쪽으로 읽는 니트 도안이에요."
    : "위에서 아래로, 왼쪽에서 오른쪽으로 읽는 십자수 도안이에요.";
  els.instructionHelp.textContent = knit
    ? "1단이 맨 아래코예요. 각 단은 오른쪽에서 왼쪽으로 떠 주세요."
    : "1단이 맨 윗줄이에요. 각 단은 왼쪽에서 오른쪽으로 놓아 주세요.";
}

function populateGauges() {
  const options = state.mode === "cross" ? CROSS_GAUGES : GAUGES;
  els.gauge.replaceChildren();
  for (const gauge of options) {
    const option = document.createElement("option");
    option.value = gauge.id;
    option.textContent = gauge.name;
    els.gauge.append(option);
  }
  const customOption = document.createElement("option");
  customOption.value = "custom";
  customOption.textContent = "직접 입력";
  els.gauge.append(customOption);
  const validIds = new Set(options.map((gauge) => gauge.id));
  if (state.gaugeId !== "custom" && !validIds.has(state.gaugeId)) {
    state.gaugeId = state.mode === "cross" ? "aida-14" : defaults.gaugeId;
  }
  els.gauge.value = state.gaugeId;
}

function syncCustomInputs() {
  els.customStitches.value = String(state.customGauge.stitches);
  els.customRows.value = String(state.customGauge.rows);
  els.customCount.value = String(state.customGauge.count);
}

function updateGaugeUI() {
  const cross = state.mode === "cross";
  els.gaugeLabel.textContent = cross ? "천 카운트" : "실 게이지";
  els.gaugeHelp.textContent = cross
    ? "아이다 천의 카운트로 완성 치수를 추정해요."
    : "실 라벨의 10cm 코·단 수로 완성 치수를 추정해요.";
  const custom = state.gaugeId === "custom";
  els.customGauge.hidden = !custom;
  els.customKnit.hidden = cross;
  els.customCross.hidden = !cross;
  els.strandField.hidden = !cross;
  els.strands.value = String(state.strands);
}

function setControlsFromState() {
  els.text.value = state.text;
  els.mode.value = state.mode;
  els.cols.value = String(state.cols);
  els.letter.value = String(state.letterHeight);
  els.allowance.value = String(state.allowance);
  populateGauges();
  syncCustomInputs();
  updateGaugeUI();
  updateOutputs();
  updateCount();
  updateOrientation();
}

function renderSwatches() {
  els.paletteColors.replaceChildren();
  state.palette.forEach((color, index) => {
    const wrap = document.createElement("div");
    wrap.className = "swatch-field";
    const input = document.createElement("input");
    input.type = "color";
    input.value = color.hex;
    input.dataset.index = String(index);
    input.setAttribute("aria-label", `${colorName(color, index)} 색상`);
    const label = document.createElement("span");
    label.textContent = index === 0 ? "배경" : colorName(color, index);
    wrap.append(input, label);
    els.paletteColors.append(wrap);
  });
}

function resizePalette(size) {
  const target = clampInt(size, LIMITS.paletteMin, LIMITS.paletteMax, 3);
  while (state.palette.length > target) state.palette.pop();
  while (state.palette.length < target) {
    const index = state.palette.length;
    state.palette.push({
      hex: EXTRA_COLORS[index % EXTRA_COLORS.length],
      name: `색 ${index + 1}`,
    });
  }
}

function addStat(fragment, label, value) {
  const box = document.createElement("div");
  box.className = "stat";
  const dt = document.createElement("dt");
  dt.textContent = label;
  const dd = document.createElement("dd");
  dd.textContent = value;
  box.append(dt, dd);
  fragment.append(box);
}

function renderStats(stats, yarn) {
  const fragment = document.createDocumentFragment();
  addStat(fragment, "완성 폭", `${stats.widthCm} cm`);
  addStat(fragment, "완성 높이", `${stats.heightCm} cm`);
  addStat(fragment, "도안 크기", `${stats.cols}코 × ${stats.rows}단`);
  addStat(fragment, "전체 코", `${stats.totalStitches.toLocaleString("ko-KR")}코`);
  addStat(
    fragment,
    `실 소요량(+${yarn.allowancePercent}%)`,
    `약 ${yarn.totalMeters} m`,
  );
  els.stats.replaceChildren(fragment);
}

function renderLegend(counts, yarn) {
  const fragment = document.createDocumentFragment();
  state.palette.forEach((color, index) => {
    const item = document.createElement("li");
    const swatch = document.createElement("span");
    swatch.className = "legend-swatch";
    swatch.style.background = color.hex;
    swatch.setAttribute("aria-hidden", "true");
    const name = document.createElement("span");
    name.className = "legend-name";
    const label = colorName(color, index);
    name.textContent = `${index + 1}. ${label}${index === 0 && label !== "배경" ? " (배경)" : ""}`;
    const meta = document.createElement("span");
    meta.className = "legend-meta";
    const meters = yarn.perColorMeters[index] || 0;
    meta.textContent = `${(counts[index] || 0).toLocaleString("ko-KR")}코 · ${meters} m`;
    item.append(swatch, name, meta);
    fragment.append(item);
  });
  els.legend.replaceChildren(fragment);
}

function renderInstructions(instructions) {
  const fragment = document.createDocumentFragment();
  for (const instruction of instructions) {
    const item = document.createElement("li");
    item.textContent = instruction.text;
    fragment.append(item);
  }
  els.instructions.replaceChildren(fragment);
  els.rowCount.textContent = `${instructions.length}단`;
}

function renderPrintMeta(text, gauge, stats, yarn) {
  const modeText = state.mode === "cross" ? "십자수" : "니트";
  const strandText = state.mode === "cross" ? ` · ${yarn.strands}가닥` : "";
  els.printMeta.textContent = [
    `${text} · ${modeText} 도안`,
    gauge.name + strandText,
    `${stats.cols}코 × ${stats.rows}단 · 완성 약 ${stats.widthCm} × ${stats.heightCm} cm`,
    `실 소요량 약 ${yarn.totalMeters} m (+${yarn.allowancePercent}% 여유 포함)`,
  ].join("  |  ");
}

function renderPreview({ showError = false } = {}) {
  updateCount();
  const validation = validateText(state.text);
  if (!validation.ok) {
    if (validation.text || showError) showTextError(validation.message);
    else hideTextError();
    state.chart = null;
    state.instructions = [];
    showEmpty(
      validation.text ? "문구를 확인해 주세요" : "아직 도안이 없어요",
      validation.text ? validation.message : "위에 문구를 입력하고 도안 만들기를 눌러 주세요.",
    );
    return false;
  }
  hideTextError();
  const bitmap = rasterizeText(validation.text);
  const layout = layoutChart(bitmap, {
    cols: state.cols,
    letterHeight: state.letterHeight,
    padding: 2,
  });
  if (!layout.ok) {
    state.chart = null;
    state.instructions = [];
    showEmpty("도안을 만들지 못했어요", layout.message);
    return false;
  }
  const colored = colorize(layout.cells, state.palette);
  const gauge = resolveGauge({
    mode: state.mode,
    gaugeId: state.gaugeId,
    custom: state.customGauge,
  });
  const cellSize = layout.cols <= 32 ? 18 : layout.cols <= 72 ? 14 : 10;
  drawChart(els.canvas, colored.cells, state.palette, {
    cell: cellSize,
    mode: state.mode,
  });
  const instructions = buildInstructions(colored.cells, state.palette, state.mode);
  state.chart = {
    cells: colored.cells,
    colors: state.palette,
    mode: state.mode,
    gauge,
    text: validation.text,
  };
  state.instructions = instructions;
  const yarn = estimateYarn(colored.cells, state.palette, gauge, state.mode, {
    strands: state.strands,
    allowance: state.allowance,
  });
  const stats = computeStats(colored.cells, state.palette, gauge);
  renderStats(stats, yarn);
  renderLegend(colored.counts, yarn);
  renderInstructions(instructions);
  renderPrintMeta(validation.text, gauge, stats, yarn);
  els.canvas.setAttribute(
    "aria-label",
    `${validation.text} 도안, ${layout.cols}코 × ${layout.rows}단`,
  );
  els.empty.hidden = true;
  els.chartArea.hidden = false;
  return true;
}

function loadProjects() {
  try {
    return parseProjects(localStorage.getItem(STORAGE_KEY));
  } catch {
    return [];
  }
}

function persistProjects() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
    return true;
  } catch {
    return false;
  }
}

function formatSavedAt(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "날짜 없음";
  return date.toLocaleDateString("ko-KR", { month: "short", day: "numeric" });
}

function renderProjects() {
  projects = loadProjects();
  els.projectsEmpty.hidden = projects.length > 0;
  els.projectList.replaceChildren();
  const fragment = document.createDocumentFragment();
  for (const project of projects) {
    const item = document.createElement("li");
    item.className = "project-item";
    const info = document.createElement("div");
    info.className = "project-info";
    const name = document.createElement("div");
    name.className = "project-name";
    name.textContent = project.name;
    const meta = document.createElement("div");
    meta.className = "project-meta";
    const modeText = project.mode === "cross" ? "십자수" : "니트";
    meta.textContent = `${modeText} · ${projectGaugeLabel(project)} · ${project.cols}코 · ${formatSavedAt(project.savedAt)}`;
    info.append(name, meta);
    const load = document.createElement("button");
    load.type = "button";
    load.dataset.action = "load";
    load.dataset.id = project.id;
    load.textContent = "불러오기";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.dataset.action = "delete";
    remove.dataset.id = project.id;
    remove.className = "delete";
    remove.textContent = "삭제";
    item.append(info, load, remove);
    fragment.append(item);
  }
  els.projectList.append(fragment);
}

function loadProject(id) {
  const project = projects.find((p) => p.id === id);
  if (!project) return;
  state.text = project.text;
  state.cols = clampInt(project.cols, LIMITS.colsMin, LIMITS.colsMax, defaults.cols);
  state.letterHeight = clampInt(
    project.letterHeight,
    LIMITS.letterMin,
    LIMITS.letterMax,
    defaults.letterHeight,
  );
  state.mode = project.mode === "cross" ? "cross" : "knit";
  const knownGauge = state.mode === "cross"
    ? CROSS_GAUGES.some((g) => g.id === project.gaugeId)
    : GAUGES.some((g) => g.id === project.gaugeId);
  state.gaugeId = project.gaugeId === "custom" || knownGauge
    ? project.gaugeId
    : state.mode === "cross"
      ? "aida-14"
      : defaults.gaugeId;
  const custom = project.customGauge || {};
  state.customGauge = {
    stitches: clampInt(custom.stitches, 4, 80, defaultCustomGauge.stitches),
    rows: clampInt(custom.rows, 4, 80, defaultCustomGauge.rows),
    count: clampInt(custom.count, 6, 32, defaultCustomGauge.count),
  };
  state.strands = clampInt(project.strands, 1, 3, defaultStrands);
  state.allowance = clampInt(project.allowance, 10, 20, defaultAllowance);
  const palette = Array.isArray(project.palette) ? project.palette : [];
  state.palette = palette
    .slice(0, LIMITS.paletteMax)
    .map((c) => ({ hex: String(c.hex || "#000000"), name: String(c.name || "") }));
  resizePalette(state.palette.length);
  setControlsFromState();
  renderSwatches();
  renderPreview({ showError: true });
  els.preview.scrollIntoView({ block: "start" });
  setStatus(`‘${project.name}’ 도안을 불러왔어요.`);
}

function makeId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

async function writeClipboard(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the textarea method */
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

function safeFileName() {
  const base = state.text.replace(/[\\/:*?"<>|\s]+/g, "-").slice(0, 30);
  return `knit-chart-${base || "design"}.png`;
}

function bindEvents() {
  els.text.addEventListener("input", () => {
    state.text = els.text.value;
    renderPreview();
  });
  els.form.addEventListener("submit", (event) => {
    event.preventDefault();
    state.text = els.text.value;
    if (renderPreview({ showError: true })) setStatus("도안을 만들었어요.");
  });
  els.mode.addEventListener("change", () => {
    state.mode = els.mode.value === "cross" ? "cross" : "knit";
    populateGauges();
    updateGaugeUI();
    updateOrientation();
    renderPreview();
  });
  els.gauge.addEventListener("change", () => {
    state.gaugeId = els.gauge.value;
    updateGaugeUI();
    renderPreview();
  });
  els.customStitches.addEventListener("input", () => {
    state.customGauge.stitches = clampInt(els.customStitches.value, 4, 80, defaultCustomGauge.stitches);
    renderPreview();
  });
  els.customRows.addEventListener("input", () => {
    state.customGauge.rows = clampInt(els.customRows.value, 4, 80, defaultCustomGauge.rows);
    renderPreview();
  });
  els.customCount.addEventListener("input", () => {
    state.customGauge.count = clampInt(els.customCount.value, 6, 32, defaultCustomGauge.count);
    renderPreview();
  });
  els.strands.addEventListener("change", () => {
    state.strands = clampInt(els.strands.value, 1, 3, defaultStrands);
    renderPreview();
  });
  els.allowance.addEventListener("input", () => {
    state.allowance = clampInt(els.allowance.value, 10, 20, defaultAllowance);
    updateOutputs();
    renderPreview();
  });
  els.cols.addEventListener("input", () => {
    state.cols = clampInt(els.cols.value, LIMITS.colsMin, LIMITS.colsMax, defaults.cols);
    updateOutputs();
    renderPreview();
  });
  els.letter.addEventListener("input", () => {
    state.letterHeight = clampInt(
      els.letter.value,
      LIMITS.letterMin,
      LIMITS.letterMax,
      defaults.letterHeight,
    );
    updateOutputs();
    renderPreview();
  });
  els.paletteCount.addEventListener("input", () => {
    resizePalette(els.paletteCount.value);
    updateOutputs();
    renderSwatches();
    renderPreview();
  });
  els.paletteColors.addEventListener("input", (event) => {
    const input = event.target.closest("input[data-index]");
    if (!input) return;
    const index = Number(input.dataset.index);
    if (!state.palette[index]) return;
    state.palette[index] = {
      hex: input.value,
      name: index === 0 ? "배경" : `색 ${index + 1}`,
    };
    const label = input.nextElementSibling;
    if (label) label.textContent = index === 0 ? "배경" : `색 ${index + 1}`;
    renderPreview();
  });
  els.presets.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-preset]");
    if (!button) return;
    const preset = PALETTE_PRESETS.find((p) => p.id === button.dataset.preset);
    if (!preset) return;
    state.palette = preset.colors.map((c) => ({ ...c }));
    updateOutputs();
    renderSwatches();
    renderPreview();
    setStatus(`‘${preset.name}’ 색 조합을 적용했어요.`);
  });
  els.reset.addEventListener("click", () => {
    state.text = "";
    state.cols = defaults.cols;
    state.letterHeight = defaults.letterHeight;
    state.mode = defaults.mode;
    state.gaugeId = defaults.gaugeId;
    state.customGauge = { ...defaultCustomGauge };
    state.strands = defaultStrands;
    state.allowance = defaultAllowance;
    state.palette = PALETTE_PRESETS[0].colors.slice(0, 3).map((c) => ({ ...c }));
    setControlsFromState();
    renderSwatches();
    hideTextError();
    els.saveError.hidden = true;
    renderPreview();
    setStatus("설정을 처음으로 되돌렸어요.");
  });
  document.querySelectorAll(".chip[data-text]").forEach((chip) => {
    chip.addEventListener("click", () => {
      state.text = chip.dataset.text || "";
      els.text.value = state.text;
      renderPreview({ showError: true });
    });
  });
  els.download.addEventListener("click", () => {
    if (!state.chart) {
      setStatus("먼저 문구를 입력해 도안을 만들어 주세요.");
      return;
    }
    try {
      const url = exportChartDataUrl(state.chart.cells, state.chart.colors, state.chart.mode);
      const link = document.createElement("a");
      link.href = url;
      link.download = safeFileName();
      document.body.append(link);
      link.click();
      link.remove();
      setStatus("PNG 파일을 내려받았어요.");
    } catch {
      setStatus("PNG를 만들지 못했어요. 다시 시도해 주세요.");
    }
  });
  els.print.addEventListener("click", () => {
    if (!state.chart) {
      setStatus("먼저 문구를 입력해 도안을 만들어 주세요.");
      return;
    }
    window.print();
  });
  els.copy.addEventListener("click", async () => {
    if (!state.instructions.length) {
      setStatus("먼저 도안을 만들어 주세요.");
      return;
    }
    const heading = state.mode === "knit"
      ? "니트 도안 · 1단이 맨 아래, 오른쪽에서 왼쪽으로"
      : "십자수 도안 · 1단이 맨 위, 왼쪽에서 오른쪽으로";
    const text = `${state.text} 도안\n${heading}\n\n${state.instructions
      .map((item) => item.text)
      .join("\n")}`;
    const ok = await writeClipboard(text);
    setStatus(
      ok
        ? "단별 안내를 복사했어요."
        : "복사가 막혀 있어요. 안내 목록을 길게 눌러 선택해 주세요.",
    );
  });
  els.saveForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const validation = validateText(state.text);
    if (!validation.ok || !state.chart) {
      els.saveError.textContent = validation.ok
        ? "먼저 도안을 만들어 주세요."
        : validation.message;
      els.saveError.hidden = false;
      renderPreview({ showError: true });
      return;
    }
    els.saveError.hidden = true;
    const project = createProject(
      { ...state, name: els.projectName.value, text: validation.text },
      makeId(),
      new Date().toISOString(),
    );
    projects = addProject(loadProjects(), project);
    if (!persistProjects()) {
      els.saveError.textContent = "브라우저 저장 공간을 쓸 수 없어요. 다른 브라우저에서 시도해 주세요.";
      els.saveError.hidden = false;
      return;
    }
    els.projectName.value = "";
    renderProjects();
    setStatus(`‘${project.name}’ 도안을 저장했어요.`);
  });
  els.projectList.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const id = button.dataset.id;
    if (button.dataset.action === "load") loadProject(id);
    if (button.dataset.action === "delete") {
      projects = removeProject(projects, id);
      persistProjects();
      renderProjects();
      setStatus("저장한 도안을 삭제했어요.");
    }
  });
}

function init() {
  for (const preset of PALETTE_PRESETS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chip";
    button.dataset.preset = preset.id;
    button.textContent = preset.name;
    els.presets.append(button);
  }
  setControlsFromState();
  renderSwatches();
  bindEvents();
  renderPreview();
  renderProjects();
}

init();
