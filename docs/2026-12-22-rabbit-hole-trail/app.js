import {
  makeEmptyState,
  getActiveTrail,
  createTrail,
  renameTrail,
  deleteTrail,
  setActiveTrail,
  addFinding,
  updateFinding,
  deleteFinding,
  moveFinding,
  reorderFinding,
  filterFindings,
  toMarkdown,
  parseState,
  serializeState,
  validateTrailTitle,
} from "./logic.js";
import { layoutTrail, indexAtY } from "./layout.js";
import { makeSampleState } from "./sample.js";
import { trailToPngBlob, safeFilename, downloadBlob } from "./export.js";
import { $, el, clear } from "./dom.js";
import * as view from "./view.js";

const STORAGE_KEY = "rabbit-hole-trail:v1";
const R = (id) => document.getElementById(id);
const refs = {
  trailSelect: R("trail-select"), newTrailToggle: R("new-trail-toggle"), newTrailForm: R("new-trail-form"),
  newTrailTitle: R("new-trail-title"), newTrailCancel: R("new-trail-cancel"), newTrailError: R("new-trail-error"),
  renameTrail: R("rename-trail"), deleteTrail: R("delete-trail"), loadSample: R("load-sample"),
  renameForm: R("rename-form"), renameTitle: R("rename-title"), renameCancel: R("rename-cancel"),
  renameError: R("rename-error"), emptyState: R("empty-state"), emptyNew: R("empty-new"), emptySample: R("empty-sample"),
  workspace: R("workspace"), addHeading: R("add-heading"), editBadge: R("edit-badge"), form: R("finding-form"),
  url: R("f-url"), urlError: R("f-url-error"), title: R("f-title"), note: R("f-note"), noteCount: R("note-count"),
  tagInputs: [...document.querySelectorAll('input[name="tag"]')], parent: R("f-parent"), parentError: R("f-parent-error"),
  formError: R("form-error"), addFinding: R("add-finding"), cancelEdit: R("cancel-edit"), moveUp: R("move-up"),
  moveDown: R("move-down"), exportPng: R("export-png"), copyMd: R("copy-md"), downloadMd: R("download-md"),
  map: R("trail-map"), mapEmpty: R("map-empty"), findingsCount: R("findings-count"), findingsList: R("findings-list"),
  findingsEmpty: R("findings-empty"), statsTotal: R("stats-total"), statsTags: R("stats-tags"), statsDomains: R("stats-domains"),
  statsEmpty: R("stats-empty"), searchInput: R("search-input"), searchTag: R("search-tag"), searchTrail: R("search-trail"),
  searchClear: R("search-clear"), searchResults: R("search-results"), searchEmpty: R("search-empty"),
  searchCount: R("search-count"), status: R("status"),
};

let state = loadState();
let selectedId = null;
let editingId = null;
let query = "";
let searchTag = "all";
let searchTrail = "all";
let currentLayout = null;
let dragging = null;
let suppressMapClick = false;
let toastTimer = 0;

function loadState() {
  try {
    return parseState(localStorage.getItem(STORAGE_KEY));
  } catch {
    return makeEmptyState();
  }
}

function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function showStatus(message) {
  refs.status.textContent = message;
  refs.status.classList.add("is-on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => refs.status.classList.remove("is-on"), 3000);
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, serializeState(state));
  } catch {
    showStatus("브라우저 저장소에 저장하지 못했어요. 시크릿 모드인지 확인해 주세요.");
  }
}

function commit(next, message) {
  state = next;
  persist();
  render();
  if (message) showStatus(message);
}

function render() {
  const trail = getActiveTrail(state);
  view.renderTrailSelect(refs.trailSelect, state);
  refs.renameTrail.disabled = !trail;
  refs.deleteTrail.disabled = !trail;
  refs.emptyState.hidden = Boolean(trail);
  refs.workspace.hidden = !trail;
  view.renderSearchTrailFilter(refs.searchTrail, state);
  if (!trail) selectedId = null;
  if (trail) renderWorkspace(trail);
  renderSearch();
}

function renderWorkspace(trail) {
  if (selectedId && !trail.findings.some((f) => f.id === selectedId)) selectedId = null;
  if (editingId && !trail.findings.some((f) => f.id === editingId)) editingId = null;
  view.renderParentOptions(refs.parent, trail, { editingId });
  currentLayout = layoutTrail(trail);
  view.renderMap(refs.map, trail, currentLayout, selectedId);
  refs.mapEmpty.hidden = trail.findings.length > 0;
  refs.findingsCount.textContent = `${trail.findings.length}개`;
  view.renderFindings(refs.findingsList, trail, selectedId);
  refs.findingsEmpty.hidden = trail.findings.length > 0;
  view.renderStats(trail, {
    total: refs.statsTotal,
    tags: refs.statsTags,
    domains: refs.statsDomains,
    empty: refs.statsEmpty,
  });
}

function renderSearch() {
  if (searchTrail !== "all" && !state.trails.some((t) => t.id === searchTrail)) {
    searchTrail = "all";
    refs.searchTrail.value = "all";
  }
  const results = filterFindings(state, { query, tag: searchTag, trailId: searchTrail });
  view.renderSearchResults(
    { results: refs.searchResults, empty: refs.searchEmpty, count: refs.searchCount },
    state,
    results,
    query,
  );
}

function clearNoteCount() {
  refs.noteCount.textContent = `${refs.note.value.length} / 280`;
}

function setTag(tag) {
  for (const input of refs.tagInputs) input.checked = input.value === tag;
}

function resetForm(trail) {
  editingId = null;
  refs.form.reset();
  refs.url.value = "";
  refs.title.value = "";
  refs.note.value = "";
  clearNoteCount();
  refs.urlError.textContent = "";
  refs.parentError.textContent = "";
  refs.formError.textContent = "";
  setTag("lead");
  refs.addHeading.textContent = "발견 추가";
  refs.addFinding.textContent = "궤적에 추가";
  refs.editBadge.hidden = true;
  refs.cancelEdit.hidden = true;
  refs.moveUp.hidden = true;
  refs.moveDown.hidden = true;
  if (trail) {
    view.renderParentOptions(refs.parent, trail, {
      editingId: null,
      selectedId: trail.findings.at(-1)?.id ?? null,
    });
  } else {
    clear(refs.parent);
    refs.parent.appendChild(el("option", { value: "", text: "트레일을 먼저 만들어 주세요" }));
  }
}

function clearErrors() {
  refs.urlError.textContent = "";
  refs.parentError.textContent = "";
  refs.formError.textContent = "";
}

function showErrors(errors) {
  refs.urlError.textContent = errors.url || "";
  refs.parentError.textContent = errors.parentId || "";
  refs.formError.textContent = errors.form || "";
  if (errors.url) refs.url.focus();
}

function enterEdit(findingId) {
  const trail = getActiveTrail(state);
  const finding = trail?.findings.find((f) => f.id === findingId);
  if (!finding) return;
  editingId = findingId;
  clearErrors();
  refs.url.value = finding.url;
  refs.title.value = finding.title;
  refs.note.value = finding.note;
  clearNoteCount();
  setTag(finding.tag);
  view.renderParentOptions(refs.parent, trail, { editingId, selectedId: finding.parentId });
  refs.addHeading.textContent = "발견 수정";
  refs.addFinding.textContent = "수정 저장";
  refs.editBadge.hidden = false;
  refs.cancelEdit.hidden = false;
  refs.moveUp.hidden = false;
  refs.moveDown.hidden = false;
  refs.form.scrollIntoView({ behavior: "smooth", block: "start" });
  refs.url.focus({ preventScroll: true });
}

function closeEdit(trail) {
  resetForm(trail);
  render();
}

function submitFinding(event) {
  event.preventDefault();
  const trail = getActiveTrail(state);
  if (!trail) return;
  clearErrors();
  const draft = {
    url: refs.url.value,
    title: refs.title.value,
    note: refs.note.value,
    tag: refs.tagInputs.find((input) => input.checked)?.value ?? "lead",
    parentId: refs.parent.value || null,
  };
  if (editingId) {
    const savedId = editingId;
    const result = updateFinding(state, trail.id, editingId, draft);
    if (!result.ok) return showErrors(result.errors);
    state = result.state;
    selectedId = savedId;
    persist();
    resetForm(getActiveTrail(state));
    render();
    showStatus("발견을 수정했어요.");
    return;
  }
  const result = addFinding(state, trail.id, draft, { id: uid(), now: new Date().toISOString() });
  if (!result.ok) return showErrors(result.errors);
  state = result.state;
  selectedId = result.finding.id;
  persist();
  resetForm(getActiveTrail(state));
  render();
  showStatus("발견을 궤적에 추가했어요.");
  refs.url.focus();
}

function openNewTrailForm() {
  refs.newTrailForm.hidden = false;
  refs.newTrailToggle.setAttribute("aria-expanded", "true");
  refs.newTrailError.textContent = "";
  refs.newTrailTitle.value = "";
  refs.renameForm.hidden = true;
  refs.newTrailTitle.focus();
}

function closeNewTrailForm() {
  refs.newTrailForm.hidden = true;
  refs.newTrailToggle.setAttribute("aria-expanded", "false");
  refs.newTrailError.textContent = "";
}

function submitNewTrail(event) {
  event.preventDefault();
  const result = createTrail(state, { title: refs.newTrailTitle.value, id: uid(), now: new Date().toISOString() });
  if (!result.ok) {
    refs.newTrailError.textContent = result.error;
    refs.newTrailTitle.focus();
    return;
  }
  state = result.state;
  selectedId = null;
  editingId = null;
  persist();
  closeNewTrailForm();
  resetForm(result.trail);
  render();
  showStatus(`“${result.trail.title}” 트레일을 만들었어요.`);
  refs.url.focus();
}

function openRenameForm() {
  const trail = getActiveTrail(state);
  if (!trail) return;
  refs.renameForm.hidden = false;
  refs.renameError.textContent = "";
  refs.renameTitle.value = trail.title;
  closeNewTrailForm();
  refs.renameTitle.focus();
  refs.renameTitle.select();
}

function submitRename(event) {
  event.preventDefault();
  const trail = getActiveTrail(state);
  if (!trail) return;
  const check = validateTrailTitle(refs.renameTitle.value);
  if (!check.ok) {
    refs.renameError.textContent = check.error;
    refs.renameTitle.focus();
    return;
  }
  const result = renameTrail(state, trail.id, refs.renameTitle.value);
  refs.renameForm.hidden = true;
  commit(result.state, "트레일 이름을 바꿨어요.");
}

function removeTrail() {
  const trail = getActiveTrail(state);
  if (!trail) return;
  const ok = confirm(`“${trail.title}” 트레일과 발견 ${trail.findings.length}개를 지울까요? 되돌릴 수 없어요.`);
  if (!ok) return;
  state = deleteTrail(state, trail.id);
  selectedId = null;
  editingId = null;
  persist();
  resetForm(getActiveTrail(state));
  render();
  showStatus("트레일을 지웠어요.");
}

function loadSample() {
  const sample = makeSampleState({ newId: uid, now: new Date().toISOString() });
  state = {
    version: 1,
    trails: [...state.trails, ...sample.trails],
    activeTrailId: sample.activeTrailId,
  };
  selectedId = null;
  editingId = null;
  persist();
  resetForm(getActiveTrail(state));
  render();
  showStatus("예시 트레일 2개를 채웠어요. 자유롭게 고쳐 보세요.");
}

function findCard(id) {
  return [...refs.findingsList.querySelectorAll(".finding-card")].find((card) => card.dataset.id === id);
}

function selectFinding(id, { scroll = false, focusMap = false } = {}) {
  const trail = getActiveTrail(state);
  if (!trail?.findings.some((f) => f.id === id)) return;
  selectedId = id;
  render();
  if (scroll) findCard(id)?.scrollIntoView({ behavior: "smooth", block: "center" });
  if (focusMap) {
    const node = [...refs.map.querySelectorAll(".map-node")].find((g) => g.dataset.id === id);
    node?.focus({ preventScroll: true });
  }
}

function handleListClick(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const trail = getActiveTrail(state);
  if (!trail) return;
  const id = button.dataset.id;
  if (button.dataset.action === "edit") {
    selectedId = id;
    enterEdit(id);
    render();
  } else if (button.dataset.action === "delete") {
    const target = trail.findings.find((f) => f.id === id);
    if (!target) return;
    if (!confirm(`“${target.title}” 발견을 지울까요? 이어져 있던 하위 발견은 한 칸 위로 붙습니다.`)) return;
    state = deleteFinding(state, trail.id, id);
    if (selectedId === id) selectedId = trail.findings.find((f) => f.id !== id)?.id ?? null;
    if (editingId === id) resetForm(getActiveTrail(state));
    persist();
    render();
    showStatus("발견을 지웠어요.");
  }
}

function nudgeFinding(direction) {
  const trail = getActiveTrail(state);
  if (!trail || !editingId) return;
  const result = moveFinding(state, trail.id, editingId, direction);
  if (result === state) {
    showStatus(direction < 0 ? "이미 맨 앞이에요." : "이미 맨 뒤예요.");
    return;
  }
  selectedId = editingId;
  commit(result, direction < 0 ? "한 칸 앞으로 옮겼어요." : "한 칸 뒤로 옮겼어요.");
}

function fallbackCopy(text) {
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

async function copyMarkdown() {
  const trail = getActiveTrail(state);
  if (!trail) return;
  const markdown = toMarkdown(trail);
  let copied = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(markdown);
      copied = true;
    }
  } catch {
    copied = false;
  }
  if (!copied) copied = fallbackCopy(markdown);
  showStatus(copied ? "Markdown 출처 목록을 복사했어요." : "복사가 막혔어요. “Markdown 저장”을 눌러 파일로 받아 주세요.");
}

function saveMarkdown() {
  const trail = getActiveTrail(state);
  if (!trail) return;
  downloadBlob(new Blob([toMarkdown(trail)], { type: "text/markdown;charset=utf-8" }), safeFilename(trail.title, "md"));
  showStatus("Markdown 파일을 만들었어요.");
}

async function savePng() {
  const trail = getActiveTrail(state);
  if (!trail) return;
  if (refs.exportPng.disabled) return;
  refs.exportPng.disabled = true;
  try {
    const blob = await trailToPngBlob(trail);
    downloadBlob(blob, safeFilename(trail.title, "png"));
    showStatus("공유용 PNG 지도를 만들었어요.");
  } catch (error) {
    showStatus(`PNG를 만들지 못했어요: ${error?.message || "알 수 없는 오류"}`);
  } finally {
    refs.exportPng.disabled = false;
  }
}

function init() {
  view.renderTagOptions($("#tag-options"));
  view.renderTagFilter(refs.searchTag);
  resetForm(null);

  refs.trailSelect.addEventListener("change", () => {
    state = setActiveTrail(state, refs.trailSelect.value);
    selectedId = null;
    persist();
    resetForm(getActiveTrail(state));
    render();
  });
  refs.newTrailToggle.addEventListener("click", () => {
    if (refs.newTrailForm.hidden) openNewTrailForm();
    else closeNewTrailForm();
  });
  refs.newTrailCancel.addEventListener("click", closeNewTrailForm);
  refs.newTrailForm.addEventListener("submit", submitNewTrail);
  refs.emptyNew.addEventListener("click", openNewTrailForm);
  refs.renameTrail.addEventListener("click", openRenameForm);
  refs.renameCancel.addEventListener("click", () => {
    refs.renameForm.hidden = true;
    refs.renameError.textContent = "";
  });
  refs.renameForm.addEventListener("submit", submitRename);
  refs.deleteTrail.addEventListener("click", removeTrail);
  refs.loadSample.addEventListener("click", loadSample);
  refs.emptySample.addEventListener("click", loadSample);

  refs.note.addEventListener("input", clearNoteCount);
  refs.form.addEventListener("submit", submitFinding);
  refs.cancelEdit.addEventListener("click", () => closeEdit(getActiveTrail(state)));
  refs.moveUp.addEventListener("click", () => nudgeFinding(-1));
  refs.moveDown.addEventListener("click", () => nudgeFinding(1));

  refs.findingsList.addEventListener("click", handleListClick);
  refs.map.addEventListener("click", (event) => {
    const node = event.target.closest(".map-node");
    if (!node) return;
    if (suppressMapClick) {
      suppressMapClick = false;
      return;
    }
    selectFinding(node.dataset.id);
  });
  refs.map.addEventListener("keydown", (event) => {
    const node = event.target.closest(".map-node");
    if (!node || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    selectFinding(node.dataset.id, { focusMap: true });
  });
  bindMapDrag();

  refs.searchInput.addEventListener("input", () => {
    query = refs.searchInput.value;
    renderSearch();
  });
  refs.searchTag.addEventListener("change", () => {
    searchTag = refs.searchTag.value;
    renderSearch();
  });
  refs.searchTrail.addEventListener("change", () => {
    searchTrail = refs.searchTrail.value;
    renderSearch();
  });
  refs.searchClear.addEventListener("click", () => {
    query = "";
    searchTag = "all";
    searchTrail = "all";
    refs.searchInput.value = "";
    refs.searchTag.value = "all";
    refs.searchTrail.value = "all";
    renderSearch();
    refs.searchInput.focus();
  });
  refs.searchResults.addEventListener("click", (event) => {
    const button = event.target.closest('button[data-action="open"]');
    if (!button) return;
    state = setActiveTrail(state, button.dataset.trail);
    selectedId = button.dataset.id;
    persist();
    resetForm(getActiveTrail(state));
    render();
    selectFinding(button.dataset.id, { scroll: true });
    showStatus("해당 발견으로 이동했어요.");
  });

  refs.exportPng.addEventListener("click", savePng);
  refs.copyMd.addEventListener("click", copyMarkdown);
  refs.downloadMd.addEventListener("click", saveMarkdown);

  render();
}

function bindMapDrag() {
  refs.map.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const node = event.target.closest(".map-node");
    if (!node || !currentLayout) return;
    const onHandle = Boolean(event.target.closest(".node-handle"));
    if (event.pointerType !== "mouse" && !onHandle) return;
    const info = currentLayout.nodes.find((n) => n.id === node.dataset.id);
    if (!info) return;
    dragging = { id: info.id, index: info.index, startY: event.clientY, moved: false, group: node };
  });
  window.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    if (!dragging.moved && Math.abs(event.clientY - dragging.startY) > 7) {
      dragging.moved = true;
      dragging.group.classList.add("is-dragging");
    }
  });
  window.addEventListener("pointerup", (event) => {
    if (!dragging) return;
    const drag = dragging;
    dragging = null;
    drag.group.classList.remove("is-dragging");
    if (!drag.moved || !currentLayout) return;
    suppressMapClick = true;
    setTimeout(() => {
      suppressMapClick = false;
    }, 80);
    const trail = getActiveTrail(state);
    if (!trail) return;
    const rect = refs.map.getBoundingClientRect();
    const scale = rect.width / currentLayout.width || 1;
    const localY = (event.clientY - rect.top) / scale;
    const target = indexAtY(currentLayout, localY);
    const next = reorderFinding(state, trail.id, drag.id, target);
    if (next === state) return;
    state = next;
    selectedId = drag.id;
    persist();
    render();
    showStatus(`${drag.index + 1}번째 발견을 ${target + 1}번째로 옮겼어요.`);
  });
  window.addEventListener("pointercancel", () => {
    if (!dragging) return;
    dragging.group.classList.remove("is-dragging");
    dragging = null;
  });
}

init();
