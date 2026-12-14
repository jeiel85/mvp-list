// App wiring: local files in, canvas compression, localStorage out.

import {
  outputFileName,
  parseMaxWidth,
  parseTargetKb,
  uniqueFileName,
  validatePreset,
  validateSettings,
} from "./logic.mjs";
import { compressImage, makeSampleFile } from "./compress.mjs";
import { loadPresets, loadSettings, savePresets, saveSettings } from "./store.mjs";
import { createCard, renderPresets, showSettingsMessage, updateCard, updateCount } from "./ui.mjs";

const $ = (selector) => document.querySelector(selector);
const els = {
  targetKb: $("#targetKb"),
  maxWidth: $("#maxWidth"),
  format: $("#format"),
  settingsMsg: $("#settingsMsg"),
  presetList: $("#presetList"),
  presetEmpty: $("#presetEmpty"),
  presetName: $("#presetName"),
  savePreset: $("#savePreset"),
  presetMsg: $("#presetMsg"),
  workspace: $("#workspace"),
  sampleBtn: $("#sampleBtn"),
  fileInput: $("#fileInput"),
  dropZone: $("#dropZone"),
  emptyNote: $("#emptyNote"),
  imageList: $("#imageList"),
  imageCount: $("#imageCount"),
  compressAll: $("#compressAll"),
  downloadAll: $("#downloadAll"),
  clearAll: $("#clearAll"),
  statusMsg: $("#statusMsg"),
  toast: $("#toast"),
};

const state = {
  settings: loadSettings(),
  presets: loadPresets(),
  images: [],
  seq: 0,
};

let queue = Promise.resolve();
let saveTimer = 0;
let toastTimer = 0;
let pendingDeleteId = "";

function announce(message, tone = "") {
  els.statusMsg.textContent = message;
  els.statusMsg.className = `status-line ${tone}`;
  els.toast.textContent = message;
  els.toast.className = `toast ${tone}`;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 4000);
}

function enqueue(task) {
  queue = queue.then(task).catch((error) => {
    announce(error && error.message ? error.message : "작업 중 문제가 생겼어요.", "error");
  });
}

function readInputs() {
  return {
    targetKb: els.targetKb.value,
    maxWidth: els.maxWidth.value,
    format: els.format.value,
  };
}

function refreshSettings() {
  const checked = validateSettings(readInputs());
  showSettingsMessage(els, checked);
  if (checked.ok) {
    state.settings = {
      targetKb: checked.targetKb,
      maxWidth: checked.maxWidth,
      format: els.format.value,
    };
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveSettings(state.settings), 250);
  }
  return checked;
}

function syncSettingsInputs(settings) {
  els.targetKb.value = settings.targetKb;
  els.maxWidth.value = settings.maxWidth ?? "";
  els.format.value = settings.format;
  showSettingsMessage(els, validateSettings(settings));
}

function renderPresetList() {
  renderPresets(
    els,
    state.presets,
    {
      onApply: applyPreset,
      onDelete: deletePreset,
    },
    pendingDeleteId
  );
}

function applyPreset(preset) {
  pendingDeleteId = "";
  renderPresetList();
  state.settings = {
    targetKb: preset.targetKb,
    maxWidth: preset.maxWidth,
    format: preset.format,
  };
  syncSettingsInputs(state.settings);
  saveSettings(state.settings);
  for (const item of state.images) {
    item.targetKb = preset.targetKb;
    item.maxWidth = preset.maxWidth;
    if (item.el) {
      item.el.querySelector(".card-target").value = preset.targetKb;
      item.el.querySelector(".card-width").value = preset.maxWidth ?? "";
    }
  }
  els.presetMsg.textContent = `‘${preset.name}’ 프리셋을 적용했어요.`;
  els.presetMsg.className = "msg ok";
  if (state.images.length) {
    compressAll();
  } else {
    announce(`‘${preset.name}’ 프리셋을 적용했어요. 새 사진에 이 설정이 쓰여요.`);
  }
}

function savePreset() {
  const name = els.presetName.value.trim();
  const candidate = {
    name,
    targetKb: els.targetKb.value,
    maxWidth: els.maxWidth.value,
    format: els.format.value,
  };
  const checked = validatePreset(candidate);
  els.presetMsg.className = "msg";
  if (!checked.ok) {
    els.presetMsg.textContent = checked.errors[0];
    els.presetMsg.classList.add("error");
    els.presetName.setAttribute("aria-invalid", String(name.length < 2));
    (name.length < 2 ? els.presetName : els.targetKb).focus();
    return;
  }
  els.presetName.setAttribute("aria-invalid", "false");
  const data = {
    name: checked.name,
    targetKb: checked.settings.targetKb,
    maxWidth: checked.settings.maxWidth,
    format: candidate.format,
  };
  const existing = state.presets.find((preset) => preset.name === checked.name);
  if (existing) {
    Object.assign(existing, data);
  } else {
    state.presets.push({
      id: `preset-${Date.now().toString(36)}-${state.presets.length}`,
      ...data,
    });
  }
  savePresets(state.presets);
  pendingDeleteId = "";
  renderPresetList();
  els.presetName.value = "";
  els.presetMsg.textContent = existing ? "같은 이름의 프리셋을 새 설정으로 바꿨어요." : "프리셋을 저장했어요.";
  els.presetMsg.classList.add("ok");
  announce(existing ? `‘${checked.name}’ 프리셋을 업데이트했어요.` : `‘${checked.name}’ 프리셋을 저장했어요.`);
}

function deletePreset(preset) {
  if (pendingDeleteId !== preset.id) {
    pendingDeleteId = preset.id;
    renderPresetList();
    announce(`‘${preset.name}’ 프리셋을 지우려면 삭제 버튼을 한 번 더 눌러 주세요.`);
    return;
  }
  pendingDeleteId = "";
  state.presets = state.presets.filter((item) => item.id !== preset.id);
  savePresets(state.presets);
  renderPresetList();
  announce(`‘${preset.name}’ 프리셋을 삭제했어요.`);
}

const cardHandlers = {
  onRemove: removeItem,
  onRecompress: recompressItem,
  onDownload: downloadItem,
};

function newItem(file) {
  return {
    id: `image-${Date.now().toString(36)}-${(state.seq += 1)}`,
    file,
    originalUrl: URL.createObjectURL(file),
    originalBytes: file.size,
    originalWidth: 0,
    originalHeight: 0,
    targetKb: state.settings.targetKb,
    maxWidth: state.settings.maxWidth,
    status: "queued",
    message: "",
    result: null,
    resultUrl: "",
    el: null,
  };
}

function addFiles(fileList) {
  const checked = validateSettings(readInputs());
  showSettingsMessage(els, checked);
  if (!checked.ok) {
    announce(checked.errors[0], "error");
    els.targetKb.focus();
    return;
  }
  state.settings = {
    targetKb: checked.targetKb,
    maxWidth: checked.maxWidth,
    format: els.format.value,
  };
  saveSettings(state.settings);

  const files = Array.from(fileList || []);
  const images = files.filter(
    (file) => file && typeof file.type === "string" && file.type.startsWith("image/")
  );
  if (!images.length) {
    announce(
      files.length
        ? "이미지 파일만 넣을 수 있어요. JPEG·PNG·WebP 사진을 골라 주세요."
        : "고른 파일이 없어요.",
      "error"
    );
    return;
  }

  const items = images.map(newItem);
  state.images.push(...items);
  for (const item of items) {
    els.imageList.append(createCard(item, cardHandlers));
  }
  updateCount(els, state.images);
  for (const item of items) enqueue(() => compressItem(item));
  const skipped = files.length - images.length;
  announce(
    `${images.length}장을 추가했어요.${skipped ? ` 이미지가 아닌 ${skipped}개는 건너뛰었어요.` : ""} 각자 목표에 맞춰 압축할게요.`
  );
}

async function compressItem(item) {
  if (!state.images.includes(item)) return;
  item.status = "working";
  item.message = "압축 준비 중…";
  updateCard(item);
  updateCount(els, state.images);
  try {
    const result = await compressImage(
      item.file,
      { targetKb: item.targetKb, maxWidth: item.maxWidth, format: state.settings.format },
      (message) => {
        if (!state.images.includes(item)) return;
        item.message = message;
        updateCard(item);
      }
    );
    if (!state.images.includes(item)) return;
    if (item.resultUrl) URL.revokeObjectURL(item.resultUrl);
    item.result = result;
    item.resultUrl = URL.createObjectURL(result.blob);
    item.originalWidth = result.originalWidth;
    item.originalHeight = result.originalHeight;
    item.status = result.hitTarget ? "done" : "warn";
    if (result.passthrough) {
      item.message = "원본이 이미 목표보다 작아 원본을 그대로 써요.";
    } else if (result.hitTarget) {
      item.message = result.capped
        ? "원본보다 커지지 않게 원본 용량을 기준으로 맞췄어요."
        : "목표 용량에 맞췄어요.";
    } else {
      item.message = "줄일 수 있는 한계까지 줄였어요. 목표를 조금 올려 보세요.";
    }
  } catch (error) {
    if (!state.images.includes(item)) return;
    item.status = "error";
    item.message = error && error.message ? error.message : "압축하지 못했어요.";
  }
  updateCard(item);
  updateCount(els, state.images);
}

function readCardSettings(item) {
  if (!item.el) return { ok: false, errors: ["이 사진을 다시 추가해 주세요."] };
  const targetInput = item.el.querySelector(".card-target");
  const widthInput = item.el.querySelector(".card-width");
  const target = parseTargetKb(targetInput.value);
  const width = parseMaxWidth(widthInput.value);
  targetInput.setAttribute("aria-invalid", String(!target.ok));
  widthInput.setAttribute("aria-invalid", String(!width.ok));
  const checked = validateSettings({
    targetKb: targetInput.value,
    maxWidth: widthInput.value,
    format: state.settings.format,
  });
  if (!checked.ok) return checked;
  targetInput.value = checked.targetKb;
  widthInput.value = checked.maxWidth ?? "";
  item.targetKb = checked.targetKb;
  item.maxWidth = checked.maxWidth;
  return checked;
}

function recompressItem(item) {
  const checked = readCardSettings(item);
  if (!checked.ok) {
    item.status = "error";
    item.message = checked.errors[0];
    updateCard(item);
    announce(checked.errors[0], "error");
    return false;
  }
  enqueue(() => compressItem(item));
  return true;
}

function compressAll() {
  if (!state.images.length) {
    announce("사진을 먼저 추가해 주세요. 샘플 사진으로도 확인할 수 있어요.", "error");
    return;
  }
  let count = 0;
  for (const item of state.images) {
    if (recompressItem(item)) count++;
  }
  if (count) announce(`${count}장을 다시 압축할게요.`);
  else announce("카드의 목표 용량을 확인해 주세요.", "error");
}

function removeItem(item) {
  const index = state.images.indexOf(item);
  if (index === -1) return;
  state.images.splice(index, 1);
  URL.revokeObjectURL(item.originalUrl);
  if (item.resultUrl) URL.revokeObjectURL(item.resultUrl);
  if (item.el) item.el.remove();
  updateCount(els, state.images);
  announce("사진을 목록에서 뺐어요.");
}

function clearAll() {
  if (!state.images.length) {
    announce("이미 목록이 비어 있어요.", "error");
    return;
  }
  for (const item of state.images) {
    URL.revokeObjectURL(item.originalUrl);
    if (item.resultUrl) URL.revokeObjectURL(item.resultUrl);
    if (item.el) item.el.remove();
  }
  const count = state.images.length;
  state.images = [];
  updateCount(els, state.images);
  announce(`${count}장을 목록에서 비웠어요. 저장한 프리셋은 그대로예요.`);
}

function triggerDownload(url, filename) {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
}

function downloadItem(item) {
  if (!item.result || !item.resultUrl) {
    announce("아직 압축 결과가 없어요. 잠시만 기다려 주세요.", "error");
    return;
  }
  const filename = outputFileName(
    item.file.name,
    item.result.mime,
    item.result.width,
    item.result.height
  );
  triggerDownload(item.resultUrl, filename);
  announce(`‘${filename}’ 파일을 내려받아요.`);
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function downloadAll() {
  const ready = state.images.filter((item) => item.result && item.resultUrl);
  if (!ready.length) {
    announce("내려받을 결과가 없어요. 사진을 추가하고 압축해 주세요.", "error");
    return;
  }
  const used = new Set();
  for (const item of ready) {
    const base = outputFileName(
      item.file.name,
      item.result.mime,
      item.result.width,
      item.result.height
    );
    const filename = uniqueFileName(base, used);
    used.add(filename);
    triggerDownload(item.resultUrl, filename);
    await wait(320);
  }
  announce(
    `${ready.length}장 다운로드를 시작했어요. 브라우저가 여러 파일을 막으면 한 장씩 받아 주세요.`
  );
}

let sampleBusy = false;

async function addSamples() {
  if (sampleBusy) return;
  sampleBusy = true;
  els.sampleBtn.disabled = true;
  els.sampleBtn.textContent = "샘플 만드는 중…";
  try {
    const files = [await makeSampleFile(1), await makeSampleFile(2)];
    addFiles(files);
  } catch (error) {
    announce(error && error.message ? error.message : "샘플을 만들지 못했어요.", "error");
  } finally {
    sampleBusy = false;
    els.sampleBtn.disabled = false;
    els.sampleBtn.textContent = "샘플 사진으로 해보기";
  }
}

function init() {
  syncSettingsInputs(state.settings);
  renderPresetList();
  updateCount(els, state.images);

  for (const input of [els.targetKb, els.maxWidth]) {
    input.addEventListener("input", refreshSettings);
  }
  els.format.addEventListener("change", () => {
    const checked = refreshSettings();
    if (checked.ok && state.images.length) {
      announce("출력 형식이 바뀌어 모든 사진을 다시 압축할게요.");
      compressAll();
    }
  });

  els.savePreset.addEventListener("click", savePreset);
  els.presetName.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      savePreset();
    }
  });
  els.compressAll.addEventListener("click", compressAll);
  els.downloadAll.addEventListener("click", () => {
    downloadAll().catch((error) => {
      announce(error && error.message ? error.message : "다운로드 중 문제가 생겼어요.", "error");
    });
  });
  els.clearAll.addEventListener("click", clearAll);
  els.sampleBtn.addEventListener("click", addSamples);

  els.fileInput.addEventListener("change", () => {
    const files = els.fileInput.files;
    if (files && files.length) addFiles(files);
    els.fileInput.value = "";
  });

  for (const event of ["dragenter", "dragover"]) {
    els.dropZone.addEventListener(event, (e) => {
      e.preventDefault();
      els.dropZone.classList.add("over");
    });
  }
  els.dropZone.addEventListener("dragleave", () => {
    els.dropZone.classList.remove("over");
  });
  els.dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    els.dropZone.classList.remove("over");
    const files = e.dataTransfer && e.dataTransfer.files;
    if (files && files.length) addFiles(files);
    else announce("끌어다 놓은 파일이 없어요.", "error");
  });
  document.addEventListener("dragover", (e) => e.preventDefault());
  document.addEventListener("drop", (e) => e.preventDefault());
}

init();
