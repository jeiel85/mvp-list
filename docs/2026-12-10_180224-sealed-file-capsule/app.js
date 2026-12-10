import {
  addHistoryEntry,
  composeCapsule,
  decryptedFilename,
  formatBytes,
  formatKoreanDate,
  htmlCapsuleFilename,
  makeHistoryEntry,
  parseCapsule,
  passphraseStrength,
  removeHistoryEntry,
  sealedFilename,
  validateFileForSeal,
  validatePassphrase,
} from "./logic.js";
import { CapsuleCryptoError, openCapsule, sealBytes } from "./crypto.js";
import { buildHtmlCapsule } from "./html-capsule.js";
import { clearHistoryStore, readHistory, writeHistory } from "./storage.js";

const MAX_CAPSULE_BYTES = 80 * 1024 * 1024;
const $ = (id) => document.getElementById(id);

const ui = {
  tabs: document.querySelector(".tabs"),
  tabSeal: $("tab-seal"),
  tabOpen: $("tab-open"),
  tabHistory: $("tab-history"),
  panelSeal: $("panel-seal"),
  panelOpen: $("panel-open"),
  panelHistory: $("panel-history"),
  sealForm: $("seal-form"),
  sealFile: $("seal-file"),
  sealDropzone: $("seal-dropzone"),
  sealMeta: $("seal-file-meta"),
  sealPass: $("seal-pass"),
  sealPassToggle: $("seal-pass-toggle"),
  sealStrength: $("seal-strength"),
  sealStrengthLabel: $("seal-strength-label"),
  sealConfirm: $("seal-confirm"),
  sealHtml: $("seal-html"),
  sealSubmit: $("seal-submit"),
  sealStatus: $("seal-status"),
  sealResult: $("seal-result"),
  sealResultName: $("seal-result-name"),
  sealResultMeta: $("seal-result-meta"),
  sealDownload: $("seal-download"),
  sealHtmlDownload: $("seal-html-download"),
  openForm: $("open-form"),
  openFile: $("open-file"),
  openDropzone: $("open-dropzone"),
  openMeta: $("open-file-meta"),
  openPass: $("open-pass"),
  openPassToggle: $("open-pass-toggle"),
  openSubmit: $("open-submit"),
  openStatus: $("open-status"),
  openResult: $("open-result"),
  openResultName: $("open-result-name"),
  openResultSize: $("open-result-size"),
  openResultDate: $("open-result-date"),
  openResultMime: $("open-result-mime"),
  openDownload: $("open-download"),
  openReset: $("open-reset"),
  historyList: $("history-list"),
  historyEmpty: $("history-empty"),
  historyClear: $("history-clear"),
  historyStatus: $("history-status"),
  historyNote: $("history-note"),
};

const state = {
  sealFile: null,
  openFile: null,
  sealed: null,
  decrypted: null,
  history: [],
  activeTab: "seal",
};

/* ---------- small DOM helpers ---------- */

function setStatus(element, message, kind = "info") {
  if (!element) return;
  if (!message) {
    element.hidden = true;
    element.textContent = "";
    return;
  }
  element.hidden = false;
  element.textContent = message;
  element.dataset.kind = kind;
  element.setAttribute("role", kind === "error" ? "alert" : "status");
}

function setBusy(button, busy, label) {
  if (!button) return;
  if (busy) {
    if (!button.dataset.idleLabel) button.dataset.idleLabel = button.textContent;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.textContent = label || "처리 중…";
  } else {
    button.disabled = false;
    button.removeAttribute("aria-busy");
    if (button.dataset.idleLabel) button.textContent = button.dataset.idleLabel;
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function downloadText(text, filename, type = "text/plain;charset=utf-8") {
  downloadBlob(new Blob([text], { type }), filename);
}

function makeId() {
  try {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") {
      return globalThis.crypto.randomUUID();
    }
  } catch {
    /* fall through */
  }
  return `seal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function setFileMeta(element, file) {
  if (!element) return;
  if (!file) {
    element.hidden = true;
    element.textContent = "";
    return;
  }
  const type = file.type ? ` · ${file.type}` : "";
  element.hidden = false;
  element.textContent = `${file.name} · ${formatBytes(file.size)}${type}`;
}

function clearErrorOnInput(element, statusElement) {
  element.addEventListener("input", () => {
    element.removeAttribute("aria-invalid");
    if (statusElement.dataset.kind === "error") setStatus(statusElement, "", "info");
  });
}

/* ---------- tabs ---------- */

const tabDefs = [
  { name: "seal", button: ui.tabSeal, panel: ui.panelSeal },
  { name: "open", button: ui.tabOpen, panel: ui.panelOpen },
  { name: "history", button: ui.tabHistory, panel: ui.panelHistory },
];

function activateTab(name, moveFocus = false) {
  const target = tabDefs.find((tab) => tab.name === name);
  if (!target) return;
  state.activeTab = name;
  for (const tab of tabDefs) {
    const active = tab.name === name;
    tab.button.classList.toggle("is-active", active);
    tab.button.setAttribute("aria-selected", String(active));
    tab.button.tabIndex = active ? 0 : -1;
    tab.panel.hidden = !active;
  }
  if (moveFocus) target.button.focus();
}

ui.tabs.addEventListener("keydown", (event) => {
  const keys = ["ArrowRight", "ArrowLeft", "Home", "End"];
  if (!keys.includes(event.key)) return;
  event.preventDefault();
  const current = tabDefs.findIndex((tab) => tab.name === state.activeTab);
  let next = current;
  if (event.key === "ArrowRight") next = (current + 1) % tabDefs.length;
  if (event.key === "ArrowLeft") next = (current - 1 + tabDefs.length) % tabDefs.length;
  if (event.key === "Home") next = 0;
  if (event.key === "End") next = tabDefs.length - 1;
  activateTab(tabDefs[next].name, true);
});

for (const tab of tabDefs) {
  tab.button.addEventListener("click", () => activateTab(tab.name));
}

/* ---------- file inputs and drop zones ---------- */

function syncInputFiles(input, file) {
  try {
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
  } catch {
    /* state still keeps the file for browsers without DataTransfer */
  }
}

function wireFilePicker(input, dropzone, onFile) {
  input.addEventListener("change", () => {
    const file = input.files && input.files.length > 0 ? input.files[0] : null;
    onFile(file);
  });
  for (const type of ["dragenter", "dragover"]) {
    dropzone.addEventListener(type, (event) => {
      event.preventDefault();
      event.stopPropagation();
      dropzone.classList.add("is-dragging");
    });
  }
  for (const type of ["dragleave", "dragend"]) {
    dropzone.addEventListener(type, () => dropzone.classList.remove("is-dragging"));
  }
  dropzone.addEventListener("drop", (event) => {
    event.preventDefault();
    dropzone.classList.remove("is-dragging");
    const file = event.dataTransfer && event.dataTransfer.files ? event.dataTransfer.files[0] : null;
    if (!file) return;
    syncInputFiles(input, file);
    onFile(file);
  });
}

function onSealFile(file) {
  state.sealFile = file;
  state.sealed = null;
  ui.sealResult.hidden = true;
  setFileMeta(ui.sealMeta, file);
  setStatus(ui.sealStatus, "", "info");
  ui.sealFile.removeAttribute("aria-invalid");
}

function onOpenFile(file) {
  state.openFile = file;
  state.decrypted = null;
  ui.openResult.hidden = true;
  setFileMeta(ui.openMeta, file);
  setStatus(ui.openStatus, "", "info");
}

function wirePasswordToggle(button, input) {
  button.addEventListener("click", () => {
    const showing = input.type === "text";
    input.type = showing ? "password" : "text";
    button.textContent = showing ? "보기" : "숨기기";
    button.setAttribute("aria-pressed", String(!showing));
    button.setAttribute("aria-label", showing ? "암호 보기" : "암호 숨기기");
    input.focus();
  });
}

function updateStrength() {
  const result = passphraseStrength(ui.sealPass.value);
  ui.sealStrength.dataset.score = String(result.score);
  ui.sealStrengthLabel.textContent = ui.sealPass.value ? result.label : "입력 전";
}

/* ---------- seal flow ---------- */

function sealErrorMessage(error) {
  if (error instanceof CapsuleCryptoError) return error.message;
  return "봉인하지 못했습니다. 파일이 너무 크거나 브라우저 메모리가 부족할 수 있습니다. 다시 시도해 주세요.";
}

function renderSealResult(sealed, capsuleBytes) {
  ui.sealResultName.textContent = `${sealed.filename} → ${sealed.capsuleName}`;
  ui.sealResultMeta.textContent = [
    `원본 ${formatBytes(sealed.size)}`,
    `캡슐 ${formatBytes(capsuleBytes)}`,
    formatKoreanDate(sealed.header.createdAt),
  ].join(" · ");
  ui.sealDownload.hidden = false;
  ui.sealHtmlDownload.hidden = !sealed.html;
  ui.sealResult.hidden = false;
}

async function handleSeal() {
  const file = state.sealFile || (ui.sealFile.files && ui.sealFile.files[0]) || null;
  const passphrase = ui.sealPass.value;
  const confirmation = ui.sealConfirm.value;
  setStatus(ui.sealStatus, "", "info");
  ui.sealResult.hidden = true;
  ui.sealPass.removeAttribute("aria-invalid");
  ui.sealConfirm.removeAttribute("aria-invalid");

  const fileCheck = validateFileForSeal(file);
  if (!fileCheck.ok) {
    setStatus(ui.sealStatus, fileCheck.message, "error");
    ui.sealFile.setAttribute("aria-invalid", "true");
    ui.sealFile.focus();
    return;
  }

  const passCheck = validatePassphrase(passphrase, confirmation);
  if (!passCheck.ok) {
    setStatus(ui.sealStatus, passCheck.message, "error");
    const field = passphrase.length < 8 ? ui.sealPass : ui.sealConfirm;
    field.setAttribute("aria-invalid", "true");
    field.focus();
    return;
  }

  setBusy(ui.sealSubmit, true, "봉인 중…");
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const sealed = await sealBytes({
      bytes,
      passphrase,
      filename: file.name,
      mime: file.type || "application/octet-stream",
    });
    const capsuleText = composeCapsule(sealed.headerRaw, sealed.cipherBytes);
    const capsuleName = sealedFilename(file.name);
    const capsuleBytes = new TextEncoder().encode(capsuleText).length;
    downloadText(capsuleText, capsuleName);

    let html = null;
    let htmlName = null;
    if (ui.sealHtml.checked) {
      html = buildHtmlCapsule({ headerRaw: sealed.headerRaw, cipherBytes: sealed.cipherBytes });
      htmlName = htmlCapsuleFilename(file.name);
      downloadText(html, htmlName, "text/html;charset=utf-8");
    }

    state.sealed = {
      capsuleText,
      capsuleName,
      html,
      htmlName,
      filename: file.name,
      size: file.size,
      header: sealed.header,
    };

    const entry = makeHistoryEntry({
      id: makeId(),
      filename: file.name,
      size: file.size,
      capsuleSize: capsuleBytes,
      createdAt: new Date().toISOString(),
    });
    if (entry) {
      state.history = addHistoryEntry(state.history, entry);
      const saved = writeHistory(state.history);
      renderHistory();
      if (!saved.ok) showHistoryNote(saved.error, "error");
      else if (ui.historyNote.dataset.kind !== "error") showHistoryNote("", "info");
    }

    renderSealResult(state.sealed, capsuleBytes);
    const done = html
      ? `"${file.name}"을 봉인하고 HTML 캡슐도 함께 내려받았습니다.`
      : `"${file.name}"을 봉인해 내려받았습니다.`;
    setStatus(ui.sealStatus, `${done} 암호는 저장되지 않았습니다.`, "success");
    ui.sealPass.value = "";
    ui.sealConfirm.value = "";
    updateStrength();
  } catch (error) {
    setStatus(ui.sealStatus, sealErrorMessage(error), "error");
  } finally {
    setBusy(ui.sealSubmit, false);
  }
}

/* ---------- open flow ---------- */

function openErrorMessage(error) {
  if (error instanceof CapsuleCryptoError) return error.message;
  return "캡슐을 여는 중 문제가 생겼습니다. 파일이 손상되지 않았는지 확인한 뒤 다시 시도해 주세요.";
}

function renderOpenResult(header, byteLength) {
  ui.openResultName.textContent = header.filename;
  ui.openResultSize.textContent = formatBytes(byteLength);
  ui.openResultDate.textContent = formatKoreanDate(header.createdAt);
  ui.openResultMime.textContent = header.mime || "알 수 없음";
  ui.openResult.hidden = false;
}

async function handleOpen() {
  const file = state.openFile || (ui.openFile.files && ui.openFile.files[0]) || null;
  const passphrase = ui.openPass.value;
  setStatus(ui.openStatus, "", "info");
  ui.openResult.hidden = true;
  ui.openPass.removeAttribute("aria-invalid");

  if (!file) {
    setStatus(ui.openStatus, "먼저 열 .seal 캡슐을 선택해 주세요.", "error");
    ui.openFile.focus();
    return;
  }
  if (file.size > MAX_CAPSULE_BYTES) {
    setStatus(ui.openStatus, `캡슐 파일은 ${formatBytes(MAX_CAPSULE_BYTES)}까지 열 수 있습니다.`, "error");
    return;
  }
  if (!passphrase) {
    setStatus(ui.openStatus, "캡슐 암호를 입력해 주세요.", "error");
    ui.openPass.setAttribute("aria-invalid", "true");
    ui.openPass.focus();
    return;
  }

  setBusy(ui.openSubmit, true, "여는 중…");
  try {
    const text = await file.text();
    const parsed = parseCapsule(text);
    if (!parsed.ok) {
      setStatus(ui.openStatus, parsed.error, "error");
      return;
    }
    const opened = await openCapsule({
      header: parsed.header,
      headerRaw: parsed.headerRaw,
      cipherBytes: parsed.cipherBytes,
      passphrase,
    });
    state.decrypted = {
      bytes: opened.bytes,
      name: decryptedFilename(parsed.header),
      mime: parsed.header.mime || "application/octet-stream",
    };
    renderOpenResult(parsed.header, opened.bytes.length);
    setStatus(
      ui.openStatus,
      `"${parsed.header.filename}" 캡슐을 열었습니다. 아래 버튼으로 파일을 내려받으세요.`,
      "success",
    );
    ui.openPass.value = "";
  } catch (error) {
    setStatus(ui.openStatus, openErrorMessage(error), "error");
  } finally {
    setBusy(ui.openSubmit, false);
  }
}

/* ---------- history ---------- */

function showHistoryNote(message, kind = "error") {
  if (!message) {
    ui.historyNote.hidden = true;
    ui.historyNote.textContent = "";
    ui.historyNote.dataset.kind = "";
    return;
  }
  ui.historyNote.hidden = false;
  ui.historyNote.textContent = message;
  ui.historyNote.dataset.kind = kind;
  ui.historyNote.setAttribute("role", kind === "error" ? "alert" : "status");
}

function historyItem(entry) {
  const li = document.createElement("li");
  li.className = "history-item";
  const main = document.createElement("div");
  main.className = "history-main";
  const name = document.createElement("p");
  name.className = "history-name";
  name.textContent = entry.filename;
  const meta = document.createElement("p");
  meta.className = "history-meta";
  meta.textContent = `${formatBytes(entry.size)} · ${formatKoreanDate(entry.createdAt)}`;
  main.append(name, meta);
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "ghost-button danger";
  remove.dataset.historyId = entry.id;
  remove.textContent = "삭제";
  remove.setAttribute("aria-label", `${entry.filename} 기록 삭제`);
  li.append(main, remove);
  return li;
}

function renderHistory() {
  ui.historyList.replaceChildren();
  const empty = state.history.length === 0;
  ui.historyEmpty.hidden = !empty;
  ui.historyList.hidden = empty;
  if (empty) return;
  const fragment = document.createDocumentFragment();
  for (const entry of state.history) fragment.append(historyItem(entry));
  ui.historyList.append(fragment);
}

/* ---------- wiring ---------- */

wireFilePicker(ui.sealFile, ui.sealDropzone, onSealFile);
wireFilePicker(ui.openFile, ui.openDropzone, onOpenFile);
wirePasswordToggle(ui.sealPassToggle, ui.sealPass);
wirePasswordToggle(ui.openPassToggle, ui.openPass);

ui.sealPass.addEventListener("input", updateStrength);
clearErrorOnInput(ui.sealPass, ui.sealStatus);
clearErrorOnInput(ui.sealConfirm, ui.sealStatus);
clearErrorOnInput(ui.openPass, ui.openStatus);

ui.sealForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void handleSeal();
});

ui.openForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void handleOpen();
});

ui.sealDownload.addEventListener("click", () => {
  if (!state.sealed) {
    setStatus(ui.sealStatus, "먼저 파일을 봉인해 주세요.", "error");
    return;
  }
  downloadText(state.sealed.capsuleText, state.sealed.capsuleName);
  setStatus(ui.sealStatus, "봉인 캡슐을 다시 내려받았습니다.", "success");
});

ui.sealHtmlDownload.addEventListener("click", () => {
  if (!state.sealed || !state.sealed.html) {
    setStatus(ui.sealStatus, "먼저 HTML 캡슐을 포함해 봉인해 주세요.", "error");
    return;
  }
  downloadText(state.sealed.html, state.sealed.htmlName, "text/html;charset=utf-8");
  setStatus(ui.sealStatus, "HTML 캡슐을 다시 내려받았습니다.", "success");
});

ui.openDownload.addEventListener("click", () => {
  if (!state.decrypted) {
    setStatus(ui.openStatus, "먼저 캡슐을 열어 주세요.", "error");
    return;
  }
  downloadBlob(
    new Blob([state.decrypted.bytes], { type: state.decrypted.mime }),
    state.decrypted.name,
  );
  setStatus(ui.openStatus, `"${state.decrypted.name}"을 내려받았습니다.`, "success");
});

ui.openReset.addEventListener("click", () => {
  state.openFile = null;
  state.decrypted = null;
  ui.openFile.value = "";
  ui.openPass.value = "";
  ui.openResult.hidden = true;
  setFileMeta(ui.openMeta, null);
  setStatus(ui.openStatus, "", "info");
  ui.openFile.focus();
});

ui.historyList.addEventListener("click", (event) => {
  const target = event.target instanceof Element
    ? event.target.closest("button[data-history-id]")
    : null;
  if (!target) return;
  const id = target.dataset.historyId;
  const removed = state.history.find((item) => item.id === id) || null;
  state.history = removeHistoryEntry(state.history, id);
  const saved = writeHistory(state.history);
  renderHistory();
  if (!saved.ok) {
    showHistoryNote(saved.error, "error");
    setStatus(ui.historyStatus, saved.error, "error");
    return;
  }
  setStatus(
    ui.historyStatus,
    removed ? `"${removed.filename}" 기록을 지웠습니다.` : "기록을 지웠습니다.",
    "success",
  );
});

ui.historyClear.addEventListener("click", () => {
  if (state.history.length === 0) {
    setStatus(ui.historyStatus, "지울 기록이 없습니다.", "info");
    return;
  }
  const cleared = clearHistoryStore();
  if (!cleared.ok) {
    showHistoryNote(cleared.error, "error");
    setStatus(ui.historyStatus, cleared.error, "error");
    return;
  }
  state.history = [];
  renderHistory();
  showHistoryNote("", "info");
  setStatus(ui.historyStatus, "봉인 기록을 모두 지웠습니다. 저장된 암호는 없습니다.", "success");
});

/* ---------- boot ---------- */

const stored = readHistory();
state.history = stored.entries;
renderHistory();
if (!stored.ok && stored.error) showHistoryNote(stored.error, "error");
activateTab("seal");
updateStrength();
