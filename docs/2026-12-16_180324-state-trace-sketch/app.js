import {
  analyze,
  applyEvent,
  enabledEvents,
  initialSim,
  parse,
  randomWalk,
  undoSim,
} from "./logic.js";
import { buildSvg } from "./layout.js";
import { DEFAULT_SOURCE, PRESETS } from "./presets.js";

const STORAGE_KEY = "state-trace-sketch:v1:source";

const sourceArea = document.getElementById("source");
const gutter = document.getElementById("gutter");
const presetSelect = document.getElementById("preset");
const errorsBox = document.getElementById("errors");
const warningsList = document.getElementById("warnings");
const warningsEmpty = document.getElementById("warnings-empty");
const diagram = document.getElementById("diagram");
const diagramEmpty = document.getElementById("diagram-empty");
const exportButton = document.getElementById("export");
const currentState = document.getElementById("current-state");
const eventList = document.getElementById("enabled-events");
const seedInput = document.getElementById("seed");
const walkButton = document.getElementById("walk");
const undoButton = document.getElementById("undo");
const resetButton = document.getElementById("reset");
const simMessage = document.getElementById("sim-message");
const logList = document.getElementById("log");
const logCount = document.getElementById("log-count");
const logEmpty = document.getElementById("log-empty");
const saveStatus = document.getElementById("save-status");

function readSaved() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

let source = readSaved() ?? DEFAULT_SOURCE;
let model = parse(source);
let sim = initialSim(model);
let message = "시작 상태에서 이벤트를 골라 보세요.";
let saveTimer = 0;

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, source);
    saveStatus.textContent = "자동 저장됨";
  } catch {
    saveStatus.textContent = "저장할 수 없음";
  }
}

function scheduleSave() {
  window.clearTimeout(saveTimer);
  saveStatus.textContent = "저장 중…";
  saveTimer = window.setTimeout(persist, 450);
}

for (const preset of PRESETS) {
  const option = document.createElement("option");
  option.value = preset.id;
  option.textContent = preset.name;
  presetSelect.append(option);
}

function matchingPreset() {
  return PRESETS.find((preset) => preset.source === source);
}

function syncPresetSelect() {
  const match = matchingPreset();
  presetSelect.value = match ? match.id : "";
}

function currentLineRange(lineNumber) {
  const lines = source.split("\n");
  const index = Math.min(Math.max(1, lineNumber), lines.length) - 1;
  let offset = 0;
  for (let i = 0; i < index; i += 1) offset += lines[i].length + 1;
  return { start: offset, end: offset + lines[index].length };
}

function focusLine(lineNumber) {
  const line = Math.min(Math.max(1, lineNumber || 1), Math.max(1, source.split("\n").length));
  const range = currentLineRange(line);
  sourceArea.focus();
  sourceArea.setSelectionRange(range.start, range.end);
  const lineHeight = parseFloat(getComputedStyle(sourceArea).lineHeight) || 22;
  sourceArea.scrollTop = Math.max(0, (line - 3) * lineHeight);
  gutter.scrollTop = sourceArea.scrollTop;
}

function renderGutter() {
  const lines = source.split("\n");
  const errorLines = new Set(model.errors.map((error) => error.line));
  const fragment = document.createDocumentFragment();
  lines.forEach((_, index) => {
    const span = document.createElement("span");
    span.className = "gutter-line" + (errorLines.has(index + 1) ? " error" : "");
    span.textContent = String(index + 1);
    fragment.append(span);
  });
  gutter.replaceChildren(fragment);
  gutter.scrollTop = sourceArea.scrollTop;
}

function renderErrors() {
  errorsBox.replaceChildren();
  if (!model.errors.length) {
    const ok = document.createElement("p");
    ok.className = "ok-text";
    ok.textContent = "문법 오류가 없습니다.";
    errorsBox.append(ok);
    return;
  }
  for (const error of model.errors) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "error-item";
    const line = document.createElement("span");
    line.className = "error-line";
    line.textContent = error.line > 0 ? `${error.line}행` : "모델";
    const text = document.createElement("span");
    text.textContent = error.message;
    button.append(line, text);
    button.addEventListener("click", () => focusLine(error.line));
    errorsBox.append(button);
  }
}

function renderWarnings() {
  warningsList.replaceChildren();
  const warnings = model.errors.length ? [] : analyze(model);
  if (model.errors.length) {
    warningsEmpty.textContent = "문법 오류를 먼저 고쳐 주세요.";
    warningsEmpty.hidden = false;
    return;
  }
  warningsEmpty.textContent = "발견된 문제가 없습니다.";
  warningsEmpty.hidden = warnings.length > 0;
  for (const warning of warnings) {
    const item = document.createElement("li");
    const line = document.createElement("span");
    line.className = "warning-line";
    line.textContent = warning.line > 0 ? `L${warning.line}` : "전체";
    item.append(line, document.createTextNode(warning.message));
    warningsList.append(item);
  }
}

function renderDiagram() {
  const hasStates = model.states.length > 0;
  exportButton.disabled = !hasStates;
  diagramEmpty.hidden = hasStates;
  diagram.hidden = !hasStates;
  if (!hasStates) {
    diagram.replaceChildren();
    return;
  }
  const width = Math.max(320, Math.min(640, diagram.clientWidth || 343));
  diagram.innerHTML = buildSvg(model, { current: sim.current, width });
}

let resizeTimer = 0;
window.addEventListener("resize", () => {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(renderDiagram, 150);
});

function makeEventButton(option) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "event-btn";
  button.textContent = option.event;
  const target = document.createElement("span");
  target.textContent = `→ ${option.to}`;
  button.append(target);
  button.addEventListener("click", () => {
    const result = applyEvent(model, sim, option.event);
    if (result.ok) {
      sim = result.sim;
      message = `"${option.event}" 실행 → ${sim.current}`;
    } else {
      message = result.error;
    }
    renderAll();
  });
  return button;
}

function renderSim() {
  currentState.textContent = sim.current || "없음";
  eventList.replaceChildren();

  if (model.errors.length) {
    const note = document.createElement("p");
    note.className = "event-note";
    note.textContent = "문법 오류를 고치면 이벤트를 실행할 수 있습니다.";
    eventList.append(note);
  } else if (!sim.current) {
    const note = document.createElement("p");
    note.className = "event-note";
    note.textContent = "`start 상태이름`으로 시작 상태를 지정하세요.";
    eventList.append(note);
  } else {
    const options = enabledEvents(model, sim.current);
    if (!options.length) {
      const note = document.createElement("p");
      note.className = "event-note";
      note.textContent = "지금 상태에서 가능한 이벤트가 없습니다. 막다른 상태입니다.";
      eventList.append(note);
    } else {
      for (const option of options) eventList.append(makeEventButton(option));
    }
  }

  walkButton.disabled = Boolean(model.errors.length) || !sim.current;
  undoButton.disabled = sim.log.length === 0;
  resetButton.disabled = !sim.current && !model.states.length;
  simMessage.textContent = message;

  logList.replaceChildren();
  logCount.textContent = String(sim.log.length);
  logEmpty.hidden = sim.log.length > 0;
  sim.log.forEach((entry) => {
    const item = document.createElement("li");
    const event = document.createElement("span");
    event.className = "log-event";
    event.textContent = entry.event;
    const arrow = document.createElement("span");
    arrow.className = "log-arrow";
    arrow.textContent = "→";
    const route = document.createElement("span");
    route.textContent = `${entry.from} → ${entry.to}`;
    item.append(event, arrow, route);
    logList.append(item);
  });
}

function renderAll() {
  renderGutter();
  renderErrors();
  renderWarnings();
  renderDiagram();
  renderSim();
}

function loadPreset(event) {
  const preset = PRESETS.find((item) => item.id === event.target.value);
  if (!preset) return;
  source = preset.source;
  sourceArea.value = source;
  model = parse(source);
  sim = initialSim(model);
  message = `"${preset.name}" 예제를 불러왔습니다.`;
  syncPresetSelect();
  persist();
  renderAll();
}

sourceArea.addEventListener("input", () => {
  source = sourceArea.value;
  model = parse(source);
  sim = initialSim(model);
  message = model.errors.length
    ? "문법 오류를 고치면 시뮬레이션할 수 있습니다."
    : "코드가 바뀌어 시뮬레이션을 처음 상태로 되돌렸습니다.";
  syncPresetSelect();
  scheduleSave();
  renderAll();
});

sourceArea.addEventListener("scroll", () => {
  gutter.scrollTop = sourceArea.scrollTop;
});

sourceArea.addEventListener("keydown", (event) => {
  if (event.key !== "Tab") return;
  event.preventDefault();
  const start = sourceArea.selectionStart;
  const end = sourceArea.selectionEnd;
  sourceArea.setRangeText("  ", start, end, "end");
  sourceArea.dispatchEvent(new Event("input", { bubbles: true }));
});

presetSelect.addEventListener("change", loadPreset);

walkButton.addEventListener("click", () => {
  const seed = Number(seedInput.value);
  if (!Number.isInteger(seed) || seed < 1 || seed > 999999) {
    message = "시드에 1 이상 999999 이하의 정수를 입력하세요.";
    renderSim();
    seedInput.focus();
    return;
  }
  const result = randomWalk(model, seed, 12);
  sim = result.sim;
  message = `시드 ${seed}: ${result.taken}걸음 이동. ${result.stopped || ""}`.trim();
  renderAll();
});

undoButton.addEventListener("click", () => {
  const before = sim.log.length;
  sim = undoSim(sim);
  message = before > sim.log.length
    ? `한 걸음 되돌렸습니다. 현재 ${sim.current}.`
    : "되돌릴 전이가 없습니다.";
  renderAll();
});

resetButton.addEventListener("click", () => {
  sim = initialSim(model);
  message = sim.current
    ? `${sim.current}에서 다시 시작합니다.`
    : "시작 상태가 없어 초기화할 수 없습니다.";
  renderAll();
});

exportButton.addEventListener("click", () => {
  if (!model.states.length) return;
  try {
    const svg = buildSvg(model, { current: sim.current });
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "state-flow.svg";
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    message = "SVG 파일을 내보냈습니다.";
  } catch {
    message = "SVG를 만들지 못했습니다. 문법 오류를 확인하세요.";
  }
  renderSim();
});

sourceArea.value = source;
syncPresetSelect();
renderAll();
saveStatus.textContent = readSaved() === null ? "자동 저장 대기" : "자동 저장됨";
