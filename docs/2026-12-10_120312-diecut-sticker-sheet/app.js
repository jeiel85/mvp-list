import { DEFAULT_SETTINGS, sanitizeSettings } from "./logic.js";
import { rgbToHex, removeBackgroundPixels } from "./art.js";
import { drawSourcePreview } from "./render.js";
import { makeSampleCanvas } from "./sample.js";
import { loadFileAsCanvas, readBackgroundColor } from "./image.js";
import { setupCustomOutline } from "./custom.js";
import { setupProjects } from "./projects.js";
import { renderPreview, exportPng } from "./sheet.js";

const $ = (id) => document.getElementById(id);
const el = {
  fileInput: $("fileInput"), sampleBtn: $("sampleBtn"), photoEmpty: $("photoEmpty"),
  sourceWrap: $("sourceWrap"), sourceCanvas: $("sourceCanvas"), bgInfo: $("bgInfo"),
  bgOn: $("bgOn"), tolerance: $("tolerance"), toleranceOut: $("toleranceOut"),
  autoBgBtn: $("autoBgBtn"), resetBgBtn: $("resetBgBtn"),
  shapeSelect: $("shapeSelect"), borderRange: $("borderRange"), borderOut: $("borderOut"),
  customWrap: $("customWrap"), drawCanvas: $("drawCanvas"), drawToggleBtn: $("drawToggleBtn"),
  clearOutlineBtn: $("clearOutlineBtn"), drawHint: $("drawHint"),
  paperSelect: $("paperSelect"), countRange: $("countRange"), countOut: $("countOut"),
  sizeRange: $("sizeRange"), sizeOut: $("sizeOut"), spacingRange: $("spacingRange"),
  spacingOut: $("spacingOut"), rotationRange: $("rotationRange"), rotationOut: $("rotationOut"),
  jitterRange: $("jitterRange"), jitterOut: $("jitterOut"), cutLines: $("cutLines"),
  sheetCanvas: $("sheetCanvas"), layoutNote: $("layoutNote"), projectName: $("projectName"),
  saveBtn: $("saveBtn"), exportBtn: $("exportBtn"), status: $("status"),
  projectsEmpty: $("projectsEmpty"), projectList: $("projectList"),
};

let settings = { ...DEFAULT_SETTINGS };
let bgTimer = 0;
let exporting = false;
let custom = null;
let projects = null;

const state = {
  original: null,
  work: null,
  bgColor: { r: 255, g: 255, b: 255 },
  customPoints: [],
  rawPoints: [],
  drawing: false,
};

function setStatus(message, isError = false) {
  el.status.textContent = message || "";
  el.status.classList.toggle("error", Boolean(isError));
}

function out(node, text) {
  node.textContent = text;
}

function updatePreview() {
  renderPreview({
    canvas: el.sheetCanvas,
    image: state.work,
    settings,
    customPoints: state.customPoints,
    noteEl: el.layoutNote,
  });
}

function applyBackground() {
  if (!state.original) {
    state.work = null;
    el.bgInfo.textContent = "";
    drawSourcePreview(el.sourceCanvas, null);
    updatePreview();
    return;
  }
  try {
    if (!settings.bgOn) {
      state.work = state.original;
      el.bgInfo.textContent = `기준색 ${rgbToHex(state.bgColor)} · 배경 지우기 꺼짐`;
    } else {
      const canvas = document.createElement("canvas");
      canvas.width = state.original.width;
      canvas.height = state.original.height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(state.original, 0, 0);
      const source = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const result = removeBackgroundPixels(source.data, state.bgColor, settings.tolerance);
      const output = ctx.createImageData(canvas.width, canvas.height);
      output.data.set(result.data);
      ctx.putImageData(output, 0, 0);
      state.work = canvas;
      el.bgInfo.textContent = `기준색 ${rgbToHex(state.bgColor)} · ${result.removed.toLocaleString("ko-KR")}픽셀을 지웠어요`;
    }
  } catch {
    state.work = state.original;
    setStatus("배경을 처리하지 못해 원본을 사용합니다.", true);
  }
  drawSourcePreview(el.sourceCanvas, state.work);
  updatePreview();
}

function scheduleBackground() {
  clearTimeout(bgTimer);
  bgTimer = window.setTimeout(applyBackground, 70);
}

function setImage(canvas, label) {
  state.original = canvas;
  state.bgColor = readBackgroundColor(canvas);
  state.work = null;
  settings.bgOn = false;
  el.bgOn.checked = false;
  el.sourceWrap.hidden = false;
  el.photoEmpty.hidden = true;
  applyBackground();
  setStatus(`${label} 사진을 넣었어요. 모양과 배열을 조절해 보세요.`);
}

function updateCustomVisibility() {
  el.customWrap.hidden = settings.shape !== "custom";
  if (!el.customWrap.hidden && custom) {
    custom.draw();
    custom.updateUi();
  }
}

function syncControls() {
  el.shapeSelect.value = settings.shape;
  el.paperSelect.value = settings.paper;
  el.borderRange.value = String(settings.borderMm);
  el.countRange.value = String(settings.count);
  el.sizeRange.value = String(settings.stickerMm);
  el.spacingRange.value = String(settings.spacingMm);
  el.rotationRange.value = String(settings.rotationDeg);
  el.jitterRange.value = String(settings.jitterDeg);
  el.tolerance.value = String(settings.tolerance);
  el.cutLines.checked = settings.cutLines;
  el.bgOn.checked = settings.bgOn;
  out(el.borderOut, `${settings.borderMm} mm`);
  out(el.countOut, `${settings.count}개`);
  out(el.sizeOut, `${settings.stickerMm} mm`);
  out(el.spacingOut, `${settings.spacingMm} mm`);
  out(el.rotationOut, `${settings.rotationDeg}°`);
  out(el.jitterOut, `±${settings.jitterDeg}°`);
  out(el.toleranceOut, String(settings.tolerance));
  updateCustomVisibility();
}

function bindRange(input, output, key, format) {
  input.addEventListener("input", () => {
    settings[key] = Number(input.value);
    out(output, format(settings[key]));
    updatePreview();
  });
}

function bindControls() {
  bindRange(el.borderRange, el.borderOut, "borderMm", (v) => `${v} mm`);
  bindRange(el.countRange, el.countOut, "count", (v) => `${v}개`);
  bindRange(el.sizeRange, el.sizeOut, "stickerMm", (v) => `${v} mm`);
  bindRange(el.spacingRange, el.spacingOut, "spacingMm", (v) => `${v} mm`);
  bindRange(el.rotationRange, el.rotationOut, "rotationDeg", (v) => `${v}°`);
  bindRange(el.jitterRange, el.jitterOut, "jitterDeg", (v) => `±${v}°`);

  el.shapeSelect.addEventListener("change", () => {
    settings.shape = el.shapeSelect.value;
    updateCustomVisibility();
    updatePreview();
  });
  el.paperSelect.addEventListener("change", () => {
    settings.paper = el.paperSelect.value;
    updatePreview();
  });
  el.cutLines.addEventListener("change", () => {
    settings.cutLines = el.cutLines.checked;
    updatePreview();
  });
  el.tolerance.addEventListener("input", () => {
    settings.tolerance = Number(el.tolerance.value);
    out(el.toleranceOut, String(settings.tolerance));
    scheduleBackground();
  });
  el.bgOn.addEventListener("change", () => {
    settings.bgOn = el.bgOn.checked;
    if (settings.bgOn && !state.original) setStatus("먼저 사진을 넣어 주세요.", true);
    applyBackground();
  });
  el.autoBgBtn.addEventListener("click", () => {
    if (!state.original) {
      setStatus("먼저 사진을 넣어 주세요.", true);
      return;
    }
    state.bgColor = readBackgroundColor(state.original);
    settings.bgOn = true;
    el.bgOn.checked = true;
    applyBackground();
    setStatus(`모서리 색 ${rgbToHex(state.bgColor)}을 기준으로 잡았어요.`);
  });
  el.resetBgBtn.addEventListener("click", () => {
    settings.bgOn = false;
    el.bgOn.checked = false;
    applyBackground();
    setStatus("배경 지우기를 껐어요. 원본 색으로 돌아왔습니다.");
  });
}

function bindFileAndActions() {
  el.fileInput.addEventListener("change", async () => {
    const file = el.fileInput.files && el.fileInput.files[0];
    if (!file) return;
    setStatus("사진을 불러오는 중…");
    try {
      const canvas = await loadFileAsCanvas(file);
      setImage(canvas, "고른");
    } catch (error) {
      setStatus(error.message || "사진을 읽지 못했어요.", true);
    } finally {
      el.fileInput.value = "";
    }
  });

  el.sampleBtn.addEventListener("click", () => {
    try {
      setImage(makeSampleCanvas(), "샘플");
    } catch {
      setStatus("샘플을 만들지 못했어요.", true);
    }
  });

  el.saveBtn.addEventListener("click", () => {
    if (projects) projects.save();
  });
  el.exportBtn.addEventListener("click", onExport);
}

function buildSnapshot() {
  if (!state.original) return null;
  return {
    name: el.projectName.value,
    imageDataUrl: state.original.toDataURL("image/jpeg", 0.9),
    settings,
    bgColor: state.bgColor,
    customPoints: state.customPoints,
  };
}

function applyProject(project, canvas) {
  settings = sanitizeSettings(project.settings);
  state.original = canvas;
  state.bgColor = project.bgColor;
  state.customPoints = Array.isArray(project.customPoints) ? project.customPoints.slice() : [];
  state.work = null;
  el.projectName.value = project.name;
  el.photoEmpty.hidden = true;
  el.sourceWrap.hidden = false;
  syncControls();
  applyBackground();
}

async function onExport() {
  if (!state.original) {
    setStatus("먼저 사진을 넣어 주세요.", true);
    return;
  }
  if (exporting) return;
  exporting = true;
  el.exportBtn.disabled = true;
  setStatus("300 DPI PNG를 만드는 중…");
  try {
    const size = await exportPng({
      image: state.work,
      settings,
      customPoints: state.customPoints,
      name: el.projectName.value.trim() || "스티커-시트",
    });
    setStatus(`PNG를 내려받았어요 · ${size.width} × ${size.height}px`);
  } catch {
    setStatus("PNG를 만들지 못했어요. 사진을 다시 넣고 시도해 주세요.", true);
  } finally {
    exporting = false;
    el.exportBtn.disabled = false;
  }
}

function init() {
  custom = setupCustomOutline({
    canvas: el.drawCanvas,
    toggleBtn: el.drawToggleBtn,
    clearBtn: el.clearOutlineBtn,
    hint: el.drawHint,
    state,
    setStatus,
    onChange: updatePreview,
  });
  projects = setupProjects({
    listEl: el.projectList,
    emptyEl: el.projectsEmpty,
    nameInput: el.projectName,
    setStatus,
    buildSnapshot,
    applyProject,
  });
  bindControls();
  bindFileAndActions();
  syncControls();
  updatePreview();
}

init();
