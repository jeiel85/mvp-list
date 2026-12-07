import {
  PRESETS,
  DEFAULTS,
  cloneDesign,
  normalizeDesign,
  validateDesign,
  stability,
  simulateFlight,
  finTemplatePoints,
  finTemplateSvg,
  formatNumber,
} from "./logic.js";

const $ = (selector) => document.querySelector(selector);
const fields = Array.from(document.querySelectorAll("[data-field]"));

const ui = {
  statusBadge: $("#statusBadge"),
  validationNote: $("#validationNote"),
  marginValue: $("#marginValue"),
  cgValue: $("#cgValue"),
  cpValue: $("#cpValue"),
  sizeValue: $("#sizeValue"),
  stabilityMessage: $("#stabilityMessage"),
  massBadge: $("#massBadge"),
  apogeeValue: $("#apogeeValue"),
  maxVelocityValue: $("#maxVelocityValue"),
  timeToApogeeValue: $("#timeToApogeeValue"),
  flightTimeValue: $("#flightTimeValue"),
  warnings: $("#warnings"),
  errorList: $("#errorList"),
  rocketCanvas: $("#rocketCanvas"),
  altitudeChart: $("#altitudeChart"),
  savedSelect: $("#savedSelect"),
  loadBtn: $("#loadBtn"),
  deleteBtn: $("#deleteBtn"),
  saveBtn: $("#saveBtn"),
  resetBtn: $("#resetBtn"),
  exportSvgBtn: $("#exportSvgBtn"),
  exportPngBtn: $("#exportPngBtn"),
  appStatus: $("#appStatus"),
};

const STORAGE_KEY = "rocket-stability-lab:designs:v1";
let current = cloneDesign(DEFAULTS);
let saved = readSaved();
let lastDesign = current;
let lastStability = null;
let lastFlight = null;
let statusTimer = 0;
let frame = 0;

function getPath(obj, path) {
  return path.split(".").reduce((node, key) => (node ? node[key] : undefined), obj);
}

function setPath(obj, path, value) {
  const keys = path.split(".");
  let node = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    if (!node[keys[i]] || typeof node[keys[i]] !== "object") node[keys[i]] = {};
    node = node[keys[i]];
  }
  node[keys[keys.length - 1]] = value;
}

function fillForm(design) {
  const d = normalizeDesign(design);
  for (const field of fields) {
    const value = getPath(d, field.dataset.field);
    if (field.tagName === "SELECT" || field.type === "text") field.value = String(value);
    else field.value = String(value);
  }
}

function readForm() {
  const design = cloneDesign(current);
  for (const field of fields) {
    const path = field.dataset.field;
    if (path === "name") setPath(design, path, field.value.trim());
    else if (field.tagName === "SELECT") setPath(design, path, field.value);
    else setPath(design, path, field.valueAsNumber);
  }
  return design;
}

function setText(node, text) {
  if (node) node.textContent = text;
}

function showStatus(message) {
  if (!ui.appStatus) return;
  ui.appStatus.textContent = message;
  ui.appStatus.hidden = false;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    ui.appStatus.hidden = true;
  }, 3000);
}

function renderErrors(check) {
  ui.errorList.innerHTML = "";
  ui.errorList.hidden = check.ok;
  for (const field of fields) field.removeAttribute("aria-invalid");
  for (const error of check.errors) {
    const li = document.createElement("li");
    li.textContent = error.message;
    ui.errorList.append(li);
    const input = document.querySelector(`[data-field="${error.field}"]`);
    if (input) input.setAttribute("aria-invalid", "true");
  }
}

function setBadge(node, text, tone) {
  node.className = "badge" + (tone ? ` badge--${tone}` : "");
  node.textContent = text;
}

function render() {
  const design = readForm();
  current = design;
  lastDesign = design;
  const check = validateDesign(design);
  renderErrors(check);

  if (!check.ok) {
    lastStability = null;
    lastFlight = null;
    setBadge(ui.statusBadge, "입력 오류", "unstable");
    setText(ui.validationNote, "아래 입력값을 고치면 결과가 바로 다시 계산됩니다.");
    setText(ui.marginValue, "–");
    setText(ui.cgValue, "–");
    setText(ui.cpValue, "–");
    setText(ui.sizeValue, "–");
    setText(ui.stabilityMessage, "입력 오류가 있어 안정성을 계산하지 않았습니다.");
    ui.stabilityMessage.className = "stability-message is-danger";
    setText(ui.massBadge, "발사 무게 –");
    setText(ui.apogeeValue, "–");
    setText(ui.maxVelocityValue, "–");
    setText(ui.timeToApogeeValue, "–");
    setText(ui.flightTimeValue, "–");
    ui.warnings.innerHTML = "";
    drawEmptyRocket("입력값을 확인하세요");
    drawEmptyChart("입력값을 확인하면 그래프가 표시됩니다");
    return;
  }

  const s = stability(design);
  const flight = simulateFlight(design);
  lastStability = s;
  lastFlight = flight;

  setBadge(ui.statusBadge, s.label, s.status);
  setText(ui.validationNote, "입력이 유효합니다. 결과는 근사 계산값입니다.");
  setText(ui.marginValue, formatNumber(s.marginCalibers, 2));
  setText(ui.cgValue, `${formatNumber(s.cgCm, 1)} cm`);
  setText(ui.cpValue, `${formatNumber(s.cpCm, 1)} cm`);
  setText(ui.sizeValue, `${formatNumber(s.lengthCm, 1)} × ${formatNumber(s.diameterCm, 1)} cm`);
  setText(ui.stabilityMessage, s.message);
  ui.stabilityMessage.className =
    "stability-message " +
    (s.status === "stable" ? "is-ok" : s.status === "overstable" ? "" : s.status === "marginal" ? "is-warn" : "is-danger");

  setText(ui.massBadge, `발사 무게 ${formatNumber(flight.launchMassG, 0)} g · TWR ${formatNumber(flight.twr, 1)}`);
  setText(ui.apogeeValue, `${formatNumber(flight.apogeeM, 0)} m`);
  setText(ui.maxVelocityValue, `${formatNumber(flight.maxVelocityMs, 0)} m/s`);
  setText(ui.timeToApogeeValue, `${formatNumber(flight.timeToApogeeS, 1)} s`);
  setText(ui.flightTimeValue, `${formatNumber(flight.flightTimeS, 1)} s`);

  ui.warnings.innerHTML = "";
  for (const warning of flight.warnings) {
    const li = document.createElement("li");
    li.textContent = warning;
    ui.warnings.append(li);
  }

  drawRocket(design, s);
  drawChart(flight);
}

function scheduleRender() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    render();
  });
}

function applyPreset(id) {
  const preset = PRESETS.find((item) => item.id === id);
  if (!preset) return;
  current = cloneDesign(preset.design);
  fillForm(current);
  render();
  showStatus(`"${preset.label}" 예시를 불러왔습니다.`);
}

function resetDesign() {
  current = cloneDesign(DEFAULTS);
  fillForm(current);
  render();
  showStatus("기본 설계로 되돌렸습니다.");
}

function readSaved() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list
      .filter((entry) => entry && typeof entry === "object" && entry.design)
      .slice(0, 20)
      .map((entry, index) => {
        const design = normalizeDesign(entry.design);
        return {
          id: String(entry.id || `saved-${index}`),
          name: typeof entry.name === "string" && entry.name.trim() ? entry.name.trim().slice(0, 40) : design.name,
          design,
        };
      });
  } catch {
    return [];
  }
}

function persistSaved() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    return true;
  } catch {
    return false;
  }
}

function refreshSaved(selectedId) {
  ui.savedSelect.innerHTML = "";
  if (saved.length === 0) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "저장된 설계가 없습니다";
    ui.savedSelect.append(option);
    ui.savedSelect.disabled = true;
    ui.loadBtn.disabled = true;
    ui.deleteBtn.disabled = true;
    return;
  }
  ui.savedSelect.disabled = false;
  ui.loadBtn.disabled = false;
  ui.deleteBtn.disabled = false;
  for (const entry of saved) {
    const option = document.createElement("option");
    option.value = entry.id;
    option.textContent = entry.name;
    ui.savedSelect.append(option);
  }
  const target = selectedId || saved[0].id;
  if (saved.some((entry) => entry.id === target)) ui.savedSelect.value = target;
}

function saveDesign() {
  const check = validateDesign(readForm());
  if (!check.ok) {
    render();
    showStatus("입력 오류를 먼저 고친 뒤 저장하세요.");
    return;
  }
  const design = normalizeDesign(readForm());
  const entry = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name: design.name,
    design,
  };
  const existing = saved.findIndex((item) => item.name === design.name);
  if (existing >= 0) saved[existing] = entry;
  else saved.unshift(entry);
  saved = saved.slice(0, 20);
  const stored = persistSaved();
  refreshSaved(entry.id);
  showStatus(stored ? `"${design.name}" 설계를 저장했습니다.` : "이 브라우저에서는 저장소를 쓸 수 없습니다.");
}

function loadDesign() {
  const entry = saved.find((item) => item.id === ui.savedSelect.value);
  if (!entry) {
    showStatus("불러올 저장 설계가 없습니다.");
    return;
  }
  current = normalizeDesign(entry.design);
  fillForm(current);
  render();
  showStatus(`"${entry.name}" 설계를 불러왔습니다.`);
}

function deleteDesign() {
  const entry = saved.find((item) => item.id === ui.savedSelect.value);
  if (!entry) {
    showStatus("삭제할 저장 설계가 없습니다.");
    return;
  }
  saved = saved.filter((item) => item.id !== entry.id);
  persistSaved();
  refreshSaved();
  showStatus(`"${entry.name}" 설계를 삭제했습니다.`);
}

function currentValidDesign() {
  const design = normalizeDesign(readForm());
  const check = validateDesign(readForm());
  if (!check.ok) {
    render();
    showStatus("입력 오류를 먼저 고친 뒤 내보내세요.");
    return null;
  }
  return design;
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
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function exportSvg() {
  const design = currentValidDesign();
  if (!design) return;
  const svg = finTemplateSvg(design);
  downloadBlob(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }), "fin-template.svg");
  showStatus("날개 도면 SVG를 내보냈습니다. (1:1 mm)");
}

function exportPng() {
  const design = currentValidDesign();
  if (!design) return;
  drawFinPng(design, (blob) => {
    if (blob) {
      downloadBlob(blob, "fin-template.png");
      showStatus("날개 도면 PNG를 내보냈습니다.");
    } else {
      showStatus("PNG를 만들지 못했습니다. SVG 내보내기를 사용하세요.");
    }
  });
}

function init() {
  fillForm(current);
  refreshSaved();
  render();

  for (const field of fields) {
    field.addEventListener("input", scheduleRender);
    if (field.tagName === "SELECT") field.addEventListener("change", scheduleRender);
  }
  document.querySelectorAll("[data-preset]").forEach((button) => {
    button.addEventListener("click", () => applyPreset(button.dataset.preset));
  });
  ui.resetBtn.addEventListener("click", resetDesign);
  ui.saveBtn.addEventListener("click", saveDesign);
  ui.loadBtn.addEventListener("click", loadDesign);
  ui.deleteBtn.addEventListener("click", deleteDesign);
  ui.exportSvgBtn.addEventListener("click", exportSvg);
  ui.exportPngBtn.addEventListener("click", exportPng);

  let resizeFrame = 0;
  window.addEventListener("resize", () => {
    if (resizeFrame) return;
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0;
      if (lastStability) drawRocket(lastDesign, lastStability);
      if (lastFlight) drawChart(lastFlight);
    });
  });
}

function setupCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));
  const pixelWidth = Math.round(width * dpr);
  const pixelHeight = Math.round(height * dpr);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return { ctx, width, height };
}

function drawEmptyRocket(message) {
  const { ctx, width, height } = setupCanvas(ui.rocketCanvas);
  ctx.fillStyle = "#829ab1";
  ctx.font = "13px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(message, width / 2, height / 2);
}

function drawRocket(design, info) {
  const { ctx, width, height } = setupCanvas(ui.rocketCanvas);
  const d = normalizeDesign(design);
  const padX = 20;
  const padTop = 28;
  const padBottom = 24;
  const length = info.lengthCm;
  const diameter = info.diameterCm;
  const span = d.fins.span;
  const maxX = Math.max(length, info.cpCm, info.cgCm, 1);
  const visualHeight = diameter + 2 * span;
  const availW = width - padX * 2;
  const availH = height - padTop - padBottom;
  const scale = Math.min(availW / maxX, availH / Math.max(visualHeight, 0.1)) * 0.92;
  const centerY = padTop + availH / 2;
  const originX = padX + (availW - maxX * scale) / 2;
  const halfD = (diameter * scale) / 2;
  const xOf = (cm) => originX + cm * scale;
  const noseLen = d.nose.length;
  const bodyEnd = length;
  const shape = d.nose.shape;

  ctx.save();
  ctx.strokeStyle = "#d9e2ec";
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 5]);
  ctx.beginPath();
  ctx.moveTo(padX, centerY);
  ctx.lineTo(width - padX, centerY);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = "#52606d";
  ctx.font = "11px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.beginPath();
  ctx.arc(14, 14, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = "#1d4ed8";
  ctx.fill();
  ctx.fillStyle = "#52606d";
  ctx.fillText("CG 무게중심", 22, 14);
  ctx.beginPath();
  ctx.arc(96, 14, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = "#b42318";
  ctx.fill();
  ctx.fillStyle = "#52606d";
  ctx.fillText("CP 압력중심", 104, 14);

  if (d.fins.count > 0 && span > 0) {
    const cr = d.fins.rootChord;
    const ct = d.fins.tipChord;
    const sweep = d.fins.sweep;
    const rootLE = bodyEnd - cr;
    const drawFin = (side) => {
      const edgeY = centerY + side * halfD;
      const outerY = edgeY + side * span * scale;
      ctx.beginPath();
      ctx.moveTo(xOf(rootLE), edgeY);
      ctx.lineTo(xOf(bodyEnd), edgeY);
      ctx.lineTo(xOf(rootLE + sweep + ct), outerY);
      ctx.lineTo(xOf(rootLE + sweep), outerY);
      ctx.closePath();
      ctx.fillStyle = "#f6c453";
      ctx.fill();
      ctx.strokeStyle = "#a16207";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    };
    drawFin(-1);
    drawFin(1);
  }

  const bodyGradient = ctx.createLinearGradient(0, centerY - halfD, 0, centerY + halfD);
  bodyGradient.addColorStop(0, "#e6eef6");
  bodyGradient.addColorStop(0.45, "#ffffff");
  bodyGradient.addColorStop(1, "#c9d6e3");

  ctx.beginPath();
  ctx.rect(xOf(noseLen), centerY - halfD, (bodyEnd - noseLen) * scale, halfD * 2);
  ctx.fillStyle = bodyGradient;
  ctx.fill();
  ctx.strokeStyle = "#52606d";
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.beginPath();
  const tipX = xOf(0);
  const baseX = xOf(noseLen);
  const noseGradient = ctx.createLinearGradient(0, centerY - halfD, 0, centerY + halfD);
  noseGradient.addColorStop(0, "#f8fafc");
  noseGradient.addColorStop(0.5, "#ffffff");
  noseGradient.addColorStop(1, "#b8c7d6");
  if (shape === "cone") {
    ctx.moveTo(tipX, centerY);
    ctx.lineTo(baseX, centerY - halfD);
    ctx.lineTo(baseX, centerY + halfD);
    ctx.closePath();
  } else if (shape === "parabolic") {
    ctx.moveTo(tipX, centerY);
    ctx.quadraticCurveTo(tipX + (baseX - tipX) * 0.12, centerY - halfD, baseX, centerY - halfD);
    ctx.lineTo(baseX, centerY + halfD);
    ctx.quadraticCurveTo(tipX + (baseX - tipX) * 0.12, centerY + halfD, tipX, centerY);
    ctx.closePath();
  } else {
    ctx.moveTo(tipX, centerY);
    ctx.bezierCurveTo(
      tipX + (baseX - tipX) * 0.55, centerY - halfD * 0.08,
      baseX - (baseX - tipX) * 0.12, centerY - halfD * 0.78,
      baseX, centerY - halfD
    );
    ctx.lineTo(baseX, centerY + halfD);
    ctx.bezierCurveTo(
      baseX - (baseX - tipX) * 0.12, centerY + halfD * 0.78,
      tipX + (baseX - tipX) * 0.55, centerY + halfD * 0.08,
      tipX, centerY
    );
    ctx.closePath();
  }
  ctx.fillStyle = noseGradient;
  ctx.fill();
  ctx.strokeStyle = "#52606d";
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(xOf(bodyEnd), centerY - halfD * 0.55);
  ctx.lineTo(xOf(bodyEnd + 0.9), centerY - halfD * 0.85);
  ctx.lineTo(xOf(bodyEnd + 0.9), centerY + halfD * 0.85);
  ctx.lineTo(xOf(bodyEnd), centerY + halfD * 0.55);
  ctx.closePath();
  ctx.fillStyle = "#829ab1";
  ctx.fill();
  ctx.strokeStyle = "#52606d";
  ctx.stroke();

  const topY = centerY - halfD - span * scale - 8;
  const bottomY = centerY + halfD + span * scale + 8;
  const drawMarker = (cm, color, y0, y1) => {
    const x = Math.max(6, Math.min(width - 6, xOf(cm)));
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x, y1);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y0 - 1);
    ctx.lineTo(x - 4, y0 - 7);
    ctx.lineTo(x + 4, y0 - 7);
    ctx.closePath();
    ctx.fill();
    return x;
  };
  drawMarker(info.cgCm, "#1d4ed8", topY, bottomY);
  drawMarker(info.cpCm, "#b42318", topY, bottomY);

  ctx.fillStyle = "#52606d";
  ctx.font = "11px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.fillText(
    `길이 ${formatNumber(length, 1)} cm · 날개 ${d.fins.count}장`,
    width / 2,
    height - 5
  );
  ctx.restore();
}

function drawEmptyChart(message) {
  const { ctx, width, height } = setupCanvas(ui.altitudeChart);
  ctx.fillStyle = "#829ab1";
  ctx.font = "13px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(message, width / 2, height / 2);
}

function drawChart(flight) {
  const { ctx, width, height } = setupCanvas(ui.altitudeChart);
  const series = flight && Array.isArray(flight.series) ? flight.series : [];
  if (!flight || !flight.ok || series.length < 2) {
    drawEmptyChart("비행 그래프를 그릴 수 없습니다");
    return;
  }
  const margin = { left: 42, right: 14, top: 20, bottom: 28 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const maxT = Math.max(flight.flightTimeS, 1);
  const maxAlt = Math.max(flight.apogeeM * 1.15, 10);
  const xOf = (t) => margin.left + (t / maxT) * plotW;
  const yOf = (a) => margin.top + plotH - (a / maxAlt) * plotH;

  ctx.save();
  ctx.strokeStyle = "#e8eef4";
  ctx.lineWidth = 1;
  ctx.fillStyle = "#829ab1";
  ctx.font = "10px system-ui, sans-serif";
  ctx.textBaseline = "middle";
  ctx.textAlign = "right";
  for (let i = 0; i <= 4; i++) {
    const y = margin.top + (plotH / 4) * i;
    ctx.beginPath();
    ctx.moveTo(margin.left, y);
    ctx.lineTo(width - margin.right, y);
    ctx.stroke();
    const value = maxAlt * (1 - i / 4);
    ctx.fillText(`${formatNumber(value, 0)}`, margin.left - 6, y);
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (let i = 0; i <= 4; i++) {
    const x = margin.left + (plotW / 4) * i;
    ctx.beginPath();
    ctx.moveTo(x, margin.top);
    ctx.lineTo(x, margin.top + plotH);
    ctx.stroke();
    ctx.fillStyle = "#829ab1";
    ctx.fillText(`${formatNumber((maxT / 4) * i, 1)}`, x, margin.top + plotH + 6);
  }

  ctx.beginPath();
  series.forEach((point, index) => {
    const x = xOf(point.t);
    const y = yOf(Math.max(0, point.altitude));
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.lineTo(xOf(series[series.length - 1].t), yOf(0));
  ctx.lineTo(xOf(series[0].t), yOf(0));
  ctx.closePath();
  const fill = ctx.createLinearGradient(0, margin.top, 0, margin.top + plotH);
  fill.addColorStop(0, "rgba(224, 138, 0, 0.28)");
  fill.addColorStop(1, "rgba(224, 138, 0, 0.02)");
  ctx.fillStyle = fill;
  ctx.fill();

  ctx.beginPath();
  series.forEach((point, index) => {
    const x = xOf(point.t);
    const y = yOf(Math.max(0, point.altitude));
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = "#d97706";
  ctx.lineWidth = 2.2;
  ctx.lineJoin = "round";
  ctx.stroke();

  const apogeeX = xOf(flight.timeToApogeeS);
  const apogeeY = yOf(flight.apogeeM);
  ctx.beginPath();
  ctx.arc(apogeeX, apogeeY, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = "#d97706";
  ctx.fill();
  ctx.fillStyle = "#7c4a03";
  ctx.font = "11px system-ui, sans-serif";
  ctx.textAlign = apogeeX > width - 80 ? "right" : "left";
  ctx.textBaseline = "bottom";
  ctx.fillText(
    `최고 ${formatNumber(flight.apogeeM, 0)} m`,
    apogeeX + (apogeeX > width - 80 ? -7 : 7),
    Math.max(margin.top + 12, apogeeY - 6)
  );

  ctx.fillStyle = "#52606d";
  ctx.font = "10px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText("고도 (m)", margin.left, 4);
  ctx.textAlign = "right";
  ctx.fillText("시간 (s)", width - margin.right, height - 12);
  ctx.restore();
}

function drawFinPng(design, callback) {
  try {
    const tpl = finTemplatePoints(design);
    const scale = 6;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(tpl.widthMm * scale));
    canvas.height = Math.max(1, Math.round(tpl.heightMm * scale));
    const ctx = canvas.getContext("2d");
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, tpl.widthMm, tpl.heightMm);
    ctx.beginPath();
    tpl.points.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point[0], point[1]);
      else ctx.lineTo(point[0], point[1]);
    });
    ctx.closePath();
    ctx.fillStyle = "rgba(244, 185, 66, 0.35)";
    ctx.fill();
    ctx.strokeStyle = "#1f2933";
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = "#1f2933";
    ctx.font = "4px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("날개 1장 · 1:1 · 단위 mm", tpl.widthMm / 2, tpl.heightMm - 6);
    ctx.fillStyle = "#52606d";
    ctx.font = "3px system-ui, sans-serif";
    ctx.fillText(
      `뿌리 ${formatNumber(tpl.rootChordMm, 1)} / 높이 ${formatNumber(tpl.spanMm, 1)}`,
      tpl.widthMm / 2,
      tpl.heightMm - 1.2
    );
    if (typeof canvas.toBlob === "function") {
      canvas.toBlob((blob) => callback(blob), "image/png");
    } else {
      callback(null);
    }
  } catch {
    callback(null);
  }
}

init();
