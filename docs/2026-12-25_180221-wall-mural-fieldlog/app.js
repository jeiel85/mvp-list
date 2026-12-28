// 벽화 현장기록 — 화면 조립과 이벤트 연결 (계산·검증은 logic.js, 저장은 store.js)
import * as L from './logic.js';
import * as S from './store.js';
import { drawStage, drawAnnotated, drawCompare, panelColor } from './render.js';
import { buildSampleProject } from './sample.js';

const $ = (id) => document.getElementById(id);
const el = {
  saveStatus: $('save-status'),
  viewHome: $('view-home'), viewWall: $('view-wall'), viewPrint: $('view-print'),
  newProjectForm: $('new-project-form'), npTitle: $('np-title'), npLocation: $('np-location'), npNote: $('np-note'),
  npTitleError: $('np-title-error'), npLocationError: $('np-location-error'), npNoteError: $('np-note-error'),
  btnSample: $('btn-sample'), projectCount: $('project-count'), projectList: $('project-list'),
  btnHome: $('btn-home'), wallTitle: $('wall-title'), wallMeta: $('wall-meta'),
  btnEditWall: $('btn-edit-wall'), wallEditForm: $('wall-edit-form'),
  weTitle: $('we-title'), weLocation: $('we-location'), weNote: $('we-note'),
  weTitleError: $('we-title-error'), weLocationError: $('we-location-error'), weNoteError: $('we-note-error'),
  btnCancelWall: $('btn-cancel-wall'), btnDeleteWall: $('btn-delete-wall'),
  photoCount: $('photo-count'), photoChips: $('photo-chips'), btnAddPhoto: $('btn-add-photo'),
  btnDeletePhoto: $('btn-delete-photo'), chkCopyPanels: $('chk-copy-panels'), photoError: $('photo-error'),
  photoLabelInput: $('photo-label-input'), photoLabelError: $('photo-label-error'),
  stagePhotoLabel: $('stage-photo-label'), stageCanvas: $('stage-canvas'), stageEmpty: $('stage-empty'),
  panelCount: $('panel-count'), btnAddPanel: $('btn-add-panel'), btnDeletePanel: $('btn-delete-panel'),
  stageHint: $('stage-hint'), panelList: $('panel-list'), panelForm: $('panel-form'),
  compareEmpty: $('compare-empty'), compareBody: $('compare-body'), cmpA: $('cmp-a'), cmpB: $('cmp-b'),
  compareCanvas: $('compare-canvas'), cmpRange: $('cmp-range'), cmpPercent: $('cmp-percent'),
  cmpALabel: $('cmp-a-label'), cmpBLabel: $('cmp-b-label'), compareNote: $('compare-note'),
  btnExportPng: $('btn-export-png'), btnExportJson: $('btn-export-json'), btnImportJson: $('btn-import-json'),
  btnPrintView: $('btn-print-view'), exportMessage: $('export-message'),
  btnPrintBack: $('btn-print-back'), btnDoPrint: $('btn-do-print'), printSheet: $('print-sheet'),
  toast: $('toast'), photoInput: $('photo-input'), backupInput: $('backup-input'),
};

const state = {
  projects: [],
  view: 'home',
  projectId: null,
  photoId: null,
  panelId: null,
  compare: { aId: null, bId: null, percent: 50 },
  drag: null,
  cmpDrag: false,
  busy: false,
  saveTimer: null,
  savePending: false,
};

const imageCache = new Map();
const pendingImages = new Map();
let toastTimer = null;
let resizeTimer = null;

const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC_MAP[c]);
const pad2 = (n) => String(n).padStart(2, '0');

function timeLabel(date) {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function formatDateTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())} ${timeLabel(d)}`;
}

function toast(message, ms = 2600) {
  if (!el.toast) return;
  el.toast.textContent = message;
  el.toast.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.toast.hidden = true; }, ms);
}

function setSaveStatus(text, isError = false) {
  el.saveStatus.textContent = text;
  el.saveStatus.classList.toggle('error', isError);
}

function currentProject() {
  return state.projects.find((p) => p.id === state.projectId) || null;
}

function currentPhoto(project = currentProject()) {
  if (!project) return null;
  return project.photos.find((p) => p.id === state.photoId) || null;
}

function showView(name) {
  state.view = name;
  document.body.classList.toggle('print-mode', name === 'print');
  el.viewHome.hidden = name !== 'home';
  el.viewWall.hidden = name !== 'wall';
  el.viewPrint.hidden = name !== 'print';
  if (name !== 'wall') { state.drag = null; state.cmpDrag = false; }
  window.scrollTo(0, 0);
}

// ---------- 저장 ----------
function flushSave() {
  if (state.saveTimer) { clearTimeout(state.saveTimer); state.saveTimer = null; }
  if (!state.savePending) return { ok: true, error: '' };
  const project = currentProject();
  state.savePending = false;
  if (!project) return { ok: true, error: '' };
  project.updatedAt = new Date().toISOString();
  const res = S.saveProject(project);
  if (res.ok) {
    setSaveStatus(`저장됨 · ${timeLabel(new Date())}`);
  } else {
    setSaveStatus('저장 실패 · ' + res.error, true);
    toast(res.error, 4200);
  }
  return res;
}

function scheduleSave(immediate = false) {
  state.savePending = true;
  if (state.saveTimer) { clearTimeout(state.saveTimer); state.saveTimer = null; }
  if (immediate) return flushSave();
  state.saveTimer = setTimeout(() => { state.saveTimer = null; flushSave(); }, 300);
  return { ok: true, error: '' };
}

function replaceCurrentProject(next, { immediate = true } = {}) {
  const i = state.projects.findIndex((p) => p.id === next.id);
  if (i >= 0) state.projects[i] = next; else state.projects.push(next);
  return scheduleSave(immediate);
}

// ---------- 입력 오류 표시 ----------
function setFieldError(input, errorEl, message) {
  if (errorEl) { errorEl.textContent = message || ''; errorEl.hidden = !message; }
  if (input) {
    if (message) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
  }
}

function clearOnInput(input, errorEl) {
  if (!input || !errorEl) return;
  input.addEventListener('input', () => { if (!errorEl.hidden) setFieldError(input, errorEl, ''); });
}

// ---------- 홈 화면 ----------
function renderHome() {
  const count = state.projects.length;
  el.projectCount.textContent = count ? `${count}개` : '';
  if (!count) {
    el.projectList.innerHTML = '<div class="empty">아직 저장된 벽면 기록이 없습니다. 위에서 새 벽면을 만들거나 <strong>예시 벽면 불러오기</strong>로 먼저 둘러보세요.</div>';
    return;
  }
  const sorted = [...state.projects].sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  el.projectList.innerHTML = sorted.map((p) => {
    const sum = L.summarizeProject(p);
    const meta = [p.location, `사진 ${sum.photoCount}장`, `패널 ${sum.panelCount}개`].filter(Boolean).join(' · ');
    return `<article class="project-card">
      <div class="project-card-main">
        <h4>${esc(p.title)}</h4>
        <p class="muted small">${esc(meta)}</p>
        <p class="muted small">최근 수정 ${esc(formatDateTime(p.updatedAt))}</p>
      </div>
      <div class="project-actions">
        <button type="button" class="btn primary small" data-action="open" data-id="${esc(p.id)}">열기</button>
        <button type="button" class="btn ghost small danger" data-action="delete" data-id="${esc(p.id)}">삭제</button>
      </div>
    </article>`;
  }).join('');
}

function submitNewProject() {
  const result = L.validateProjectInput({ title: el.npTitle.value, location: el.npLocation.value, note: el.npNote.value });
  setFieldError(el.npTitle, el.npTitleError, result.errors.title || '');
  setFieldError(el.npLocation, el.npLocationError, result.errors.location || '');
  setFieldError(el.npNote, el.npNoteError, result.errors.note || '');
  if (!result.ok) {
    const first = result.errors.title ? el.npTitle : result.errors.location ? el.npLocation : el.npNote;
    first.focus();
    return;
  }
  const project = L.createProject(result.value, L.makeId('wall'), new Date().toISOString());
  state.projects.push(project);
  state.projectId = project.id;
  state.savePending = false;
  el.newProjectForm.reset();
  scheduleSave(true);
  openWall(project.id);
  toast('새 벽면 기록을 만들었습니다. 사진을 추가해 보세요.');
}

function loadSample() {
  const existing = state.projects.find((p) => p.isSample);
  if (existing) {
    openWall(existing.id);
    toast('예시 벽면을 열었습니다.');
    return;
  }
  let project;
  try {
    project = buildSampleProject();
  } catch {
    toast('예시 이미지를 만들지 못했습니다. 브라우저를 새로고침한 뒤 다시 시도해 주세요.');
    return;
  }
  state.projects.push(project);
  state.projectId = project.id;
  state.savePending = false;
  scheduleSave(true);
  openWall(project.id);
  toast('예시 벽면을 불러왔습니다. 사진과 패널을 자유롭게 살펴보세요.', 3400);
}

function deleteProjectFromHome(id) {
  const project = state.projects.find((p) => p.id === id);
  if (!project) return;
  const ok = window.confirm(`‘${project.title}’ 벽면 기록을 삭제할까요?\n사진과 패널 메모가 모두 지워지며 되돌릴 수 없습니다.`);
  if (!ok) return;
  state.projects = state.projects.filter((p) => p.id !== id);
  S.deleteProject(id);
  if (state.projectId === id) { state.projectId = null; state.photoId = null; state.panelId = null; }
  renderHome();
  toast('벽면 기록을 삭제했습니다.');
}

function openWall(id) {
  flushSave();
  const project = state.projects.find((p) => p.id === id);
  if (!project) { showView('home'); renderHome(); return; }
  imageCache.clear();
  pendingImages.clear();
  state.projectId = id;
  const last = project.photos[project.photos.length - 1] || null;
  state.photoId = last ? last.id : null;
  state.panelId = null;
  state.drag = null;
  state.cmpDrag = false;
  const first = project.photos[0] || null;
  const def = L.compareDefaults(project.photos, first ? first.id : null, last ? last.id : null);
  state.compare = { aId: def.aId, bId: def.bId, percent: 50 };
  el.wallEditForm.hidden = true;
  el.btnEditWall.setAttribute('aria-expanded', 'false');
  showView('wall');
  renderWall();
  el.wallTitle.focus({ preventScroll: true });
}

function goHome() {
  flushSave();
  imageCache.clear();
  pendingImages.clear();
  state.projectId = null;
  state.photoId = null;
  state.panelId = null;
  state.drag = null;
  state.cmpDrag = false;
  el.wallEditForm.hidden = true;
  el.btnEditWall.setAttribute('aria-expanded', 'false');
  showView('home');
  renderHome();
}

// ---------- 이미지 불러오기와 캔버스 ----------
function ensureImage(photo) {
  if (imageCache.has(photo.id)) return Promise.resolve(imageCache.get(photo.id));
  if (pendingImages.has(photo.id)) return pendingImages.get(photo.id);
  const task = S.loadImage(photo.image).then((img) => {
    imageCache.set(photo.id, img);
    pendingImages.delete(photo.id);
    return img;
  }).catch((err) => {
    pendingImages.delete(photo.id);
    throw err;
  });
  pendingImages.set(photo.id, task);
  return task;
}

function showStageHint(message) {
  el.stageHint.textContent = message || '';
  el.stageHint.hidden = !message;
}

function hideStageHint() {
  el.stageHint.textContent = '';
  el.stageHint.hidden = true;
}

function drawStageNow() {
  const photo = currentPhoto();
  if (!photo) return;
  const img = imageCache.get(photo.id);
  if (!img) {
    ensureImage(photo).then(() => {
      if (state.view === 'wall' && state.photoId === photo.id) drawStageNow();
    }).catch(() => {
      if (state.view === 'wall') showStageHint('사진을 불러오지 못했습니다. 사진을 지우고 다시 추가해 주세요.');
    });
    return;
  }
  const draft = state.drag ? L.normalizeRect(state.drag.x0, state.drag.y0, state.drag.x1, state.drag.y1) : null;
  drawStage(el.stageCanvas, img, photo.panels, state.panelId, draft);
}

function drawCompareNow() {
  const project = currentProject();
  if (!project || project.photos.length < 2) return;
  const a = project.photos.find((p) => p.id === state.compare.aId);
  const b = project.photos.find((p) => p.id === state.compare.bId);
  if (!a || !b) return;
  const imgA = imageCache.get(a.id);
  const imgB = imageCache.get(b.id);
  if (!imgA || !imgB) {
    Promise.all([ensureImage(a), ensureImage(b)]).then(() => {
      if (state.view === 'wall') drawCompareNow();
    }).catch(() => {});
    return;
  }
  drawCompare(el.compareCanvas, imgA, imgB, state.compare.percent);
}

// ---------- 작업실 그리기 ----------
function renderWall() {
  const project = currentProject();
  if (!project) { showView('home'); renderHome(); return; }
  if (!project.photos.some((p) => p.id === state.photoId)) {
    const last = project.photos[project.photos.length - 1] || null;
    state.photoId = last ? last.id : null;
    state.panelId = null;
  }
  const photo = currentPhoto(project);
  if (!photo) state.panelId = null;
  else if (!photo.panels.some((p) => p.id === state.panelId)) state.panelId = null;

  el.wallTitle.textContent = project.title;
  const sum = L.summarizeProject(project);
  el.wallMeta.textContent = [
    project.location,
    `사진 ${sum.photoCount}장`,
    `패널 ${sum.panelCount}개`,
    sum.artists.length ? `작가 ${sum.artists.length}명` : '',
  ].filter(Boolean).join(' · ');

  setFieldError(el.photoLabelInput, el.photoLabelError, '');
  setFieldError(null, el.photoError, '');
  hideStageHint();

  renderPhotoChips(project);
  el.btnDeletePhoto.disabled = !photo;
  el.photoLabelInput.disabled = !photo;
  el.photoLabelInput.value = photo ? photo.label : '';
  el.photoLabelInput.placeholder = photo ? '예: 2024년 봄 첫 조사' : '사진을 먼저 추가해 주세요';

  el.stageCanvas.hidden = !photo;
  el.stageEmpty.hidden = !!photo;
  el.stagePhotoLabel.textContent = photo ? photo.label : '';
  el.btnAddPanel.disabled = !photo;
  el.btnDeletePanel.disabled = !photo || !state.panelId;
  if (photo) drawStageNow();

  renderPanelList(photo);
  renderPanelForm(photo);
  renderCompare(project);

  el.btnExportPng.disabled = !photo;
  el.exportMessage.classList.remove('error');
  el.exportMessage.textContent = '모든 파일은 이 브라우저 안에서 만들어지며 서버로 전송되지 않습니다.';
}

function renderPhotoChips(project) {
  el.photoCount.textContent = project.photos.length ? `${project.photos.length}장` : '';
  if (!project.photos.length) {
    el.photoChips.innerHTML = '<span class="muted small">아직 사진이 없습니다.</span>';
    return;
  }
  el.photoChips.innerHTML = project.photos.map((p, i) => {
    const active = p.id === state.photoId;
    return `<button type="button" class="chip" data-photo-id="${esc(p.id)}" aria-pressed="${active}"><span class="chip-num">${i + 1}</span>${esc(p.label)}</button>`;
  }).join('');
}

function renderPanelList(photo) {
  if (!photo) {
    el.panelCount.textContent = '';
    el.panelList.innerHTML = '<p class="panel-empty">사진을 추가하면 그 위에 패널 영역을 그릴 수 있습니다.</p>';
    return;
  }
  const count = photo.panels.length;
  el.panelCount.textContent = count ? `패널 ${count}개` : '아직 그린 패널이 없습니다';
  if (!count) {
    el.panelList.innerHTML = '<p class="panel-empty">아직 패널이 없습니다. 위 사진 위를 드래그하거나 <strong>영역 추가</strong> 버튼으로 첫 영역을 만들어 보세요.</p>';
    return;
  }
  el.panelList.innerHTML = photo.panels.map((p, i) => {
    const meta = [p.artist, p.year, p.condition].filter(Boolean).join(' · ');
    return `<button type="button" class="panel-item" data-panel-id="${esc(p.id)}" aria-pressed="${p.id === state.panelId}">
      <span class="panel-swatch" style="background:${panelColor(i)}" aria-hidden="true">${i + 1}</span>
      <span class="panel-info">
        <strong>${esc(p.label || `패널 ${i + 1}`)}</strong>
        <small>${meta ? esc(meta) : '작가·연도·상태 메모 없음'}</small>
      </span>
    </button>`;
  }).join('');
}

function setYearError(message) {
  const input = $('pf-year');
  const error = $('pf-year-error');
  if (!input || !error) return;
  error.textContent = message || '';
  error.hidden = !message;
  if (message) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
}

function renderPanelForm(photo) {
  const index = photo ? photo.panels.findIndex((p) => p.id === state.panelId) : -1;
  if (!photo || index < 0) {
    el.panelForm.hidden = true;
    el.panelForm.innerHTML = '';
    return;
  }
  const p = photo.panels[index];
  el.panelForm.hidden = false;
  el.panelForm.innerHTML = `
    <div class="panel-form-head">
      <span class="panel-swatch" style="background:${panelColor(index)}" aria-hidden="true">${index + 1}</span>
      <h4>패널 ${index + 1} 내용 적기</h4>
    </div>
    <div class="field">
      <label for="pf-label">패널 이름</label>
      <input id="pf-label" data-field="label" type="text" maxlength="40" autocomplete="off" value="${esc(p.label)}" placeholder="예: 해 돋는 언덕">
      <p class="muted small">비워 두면 번호로만 표시됩니다.</p>
    </div>
    <div class="form-row">
      <div class="field">
        <label for="pf-artist">작가</label>
        <input id="pf-artist" data-field="artist" type="text" maxlength="40" autocomplete="off" value="${esc(p.artist)}" placeholder="예: 한결">
      </div>
      <div class="field">
        <label for="pf-year">연도</label>
        <input id="pf-year" data-field="year" type="text" inputmode="numeric" maxlength="4" autocomplete="off" value="${esc(p.year)}" placeholder="예: 1998" aria-describedby="pf-year-error">
        <p class="field-error" id="pf-year-error" hidden></p>
      </div>
    </div>
    <div class="field">
      <label for="pf-desc">설명</label>
      <textarea id="pf-desc" data-field="description" rows="3" maxlength="400" placeholder="그림의 내용, 만든 계기, 함께한 사람들">${esc(p.description)}</textarea>
    </div>
    <div class="field">
      <label for="pf-cond">상태 메모</label>
      <textarea id="pf-cond" data-field="condition" rows="2" maxlength="200" placeholder="예: 색 바램, 오른쪽 아래 긁힘, 다음 달 덧칠 예정">${esc(p.condition)}</textarea>
    </div>`;
  const year = L.validateYear(p.year);
  if (!year.ok) setYearError(year.error);
}

function updateCompareMeta(project) {
  const a = project.photos.find((p) => p.id === state.compare.aId);
  const b = project.photos.find((p) => p.id === state.compare.bId);
  if (!a || !b) return;
  el.cmpALabel.textContent = `이전 · ${a.label}`;
  el.cmpBLabel.textContent = `이후 · ${b.label}`;
  el.compareNote.textContent = `이전 사진 패널 ${a.panels.length}개 · 이후 사진 패널 ${b.panels.length}개. 위 선택 상자에서 겹쳐 볼 사진을 바꿀 수 있습니다.`;
}

function renderCompare(project) {
  const enough = project.photos.length >= 2;
  el.compareEmpty.hidden = enough;
  el.compareBody.hidden = !enough;
  if (!enough) {
    el.compareEmpty.textContent = project.photos.length === 1
      ? '사진이 한 장 더 있으면 같은 벽면의 덧칠 전후를 여기서 겹쳐 볼 수 있습니다.'
      : '사진이 두 장 이상이면 여기서 덧칠 전후를 슬라이더로 겹쳐 볼 수 있습니다.';
    return;
  }
  const def = L.compareDefaults(project.photos, state.compare.aId, state.compare.bId);
  state.compare.aId = def.aId;
  state.compare.bId = def.bId;
  const options = (selected) => project.photos.map((p) =>
    `<option value="${esc(p.id)}"${p.id === selected ? ' selected' : ''}>${esc(p.label)}</option>`).join('');
  el.cmpA.innerHTML = options(state.compare.aId);
  el.cmpB.innerHTML = options(state.compare.bId);
  el.cmpRange.value = String(state.compare.percent);
  el.cmpPercent.textContent = `${state.compare.percent}%`;
  updateCompareMeta(project);
  drawCompareNow();
}

// ---------- 패널 선택과 추가 ----------
function scrollPanelFormIntoView() {
  if (el.panelForm.hidden) return;
  setTimeout(() => {
    if (!el.panelForm.hidden) el.panelForm.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, 60);
}

function syncPanelSelection(photo) {
  renderPanelList(photo);
  renderPanelForm(photo);
  el.btnDeletePanel.disabled = !state.panelId;
  drawStageNow();
}

function addPanelFromRect(photo, rect) {
  const project = currentProject();
  if (!project || !photo) return;
  const panel = L.createPanel({ rect, label: L.nextPanelLabel(photo.panels) });
  const nextPhoto = L.addPanel(photo, panel);
  const nextProject = L.replacePhoto(project, nextPhoto);
  state.panelId = panel.id;
  state.drag = null;
  replaceCurrentProject(nextProject, { immediate: true });
  hideStageHint();
  renderWall();
  scrollPanelFormIntoView();
}

function pointOnCanvas(event, canvas) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return { x: 0, y: 0 };
  return {
    x: L.clamp01((event.clientX - rect.left) / rect.width),
    y: L.clamp01((event.clientY - rect.top) / rect.height),
  };
}

function endStageDrag(event) {
  const drag = state.drag;
  if (!drag || drag.pointerId !== event.pointerId) return;
  const pt = pointOnCanvas(event, el.stageCanvas);
  drag.x1 = pt.x;
  drag.y1 = pt.y;
  state.drag = null;
  try { el.stageCanvas.releasePointerCapture(event.pointerId); } catch { /* 이미 해제됨 */ }
  if (event.type === 'pointercancel') { drawStageNow(); return; }
  const rect = L.normalizeRect(drag.x0, drag.y0, drag.x1, drag.y1);
  const photo = currentPhoto();
  if (!photo) { drawStageNow(); return; }
  if (!L.isDrawableRect(rect)) {
    const moved = Math.abs(drag.x1 - drag.x0) + Math.abs(drag.y1 - drag.y0);
    if (moved < 0.03) {
      if (state.panelId) { state.panelId = null; syncPanelSelection(photo); }
      else drawStageNow();
    } else {
      showStageHint('영역이 너무 작습니다. 손가락을 떼지 말고 조금 더 크게 드래그해 주세요.');
      drawStageNow();
    }
    return;
  }
  addPanelFromRect(photo, rect);
}

// ---------- 이벤트: 홈 ----------
el.newProjectForm.addEventListener('submit', (event) => {
  event.preventDefault();
  submitNewProject();
});
clearOnInput(el.npTitle, el.npTitleError);
clearOnInput(el.npLocation, el.npLocationError);
clearOnInput(el.npNote, el.npNoteError);
el.btnSample.addEventListener('click', loadSample);

el.projectList.addEventListener('click', (event) => {
  const btn = event.target.closest('button[data-action]');
  if (!btn) return;
  const id = btn.dataset.id;
  if (btn.dataset.action === 'open') openWall(id);
  else if (btn.dataset.action === 'delete') deleteProjectFromHome(id);
});

// ---------- 이벤트: 벽면 정보 ----------
el.btnHome.addEventListener('click', goHome);

el.btnEditWall.addEventListener('click', () => {
  const project = currentProject();
  if (!project) return;
  const opening = el.wallEditForm.hidden;
  el.wallEditForm.hidden = !opening;
  el.btnEditWall.setAttribute('aria-expanded', String(opening));
  if (opening) {
    el.weTitle.value = project.title;
    el.weLocation.value = project.location || '';
    el.weNote.value = project.note || '';
    setFieldError(el.weTitle, el.weTitleError, '');
    setFieldError(el.weLocation, el.weLocationError, '');
    setFieldError(el.weNote, el.weNoteError, '');
    el.weTitle.focus();
  }
});

el.btnCancelWall.addEventListener('click', () => {
  el.wallEditForm.hidden = true;
  el.btnEditWall.setAttribute('aria-expanded', 'false');
});

clearOnInput(el.weTitle, el.weTitleError);
clearOnInput(el.weLocation, el.weLocationError);
clearOnInput(el.weNote, el.weNoteError);

el.wallEditForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const project = currentProject();
  if (!project) return;
  const result = L.validateProjectInput({ title: el.weTitle.value, location: el.weLocation.value, note: el.weNote.value });
  setFieldError(el.weTitle, el.weTitleError, result.errors.title || '');
  setFieldError(el.weLocation, el.weLocationError, result.errors.location || '');
  setFieldError(el.weNote, el.weNoteError, result.errors.note || '');
  if (!result.ok) {
    const first = result.errors.title ? el.weTitle : result.errors.location ? el.weLocation : el.weNote;
    first.focus();
    return;
  }
  const next = { ...project, ...result.value };
  el.wallEditForm.hidden = true;
  el.btnEditWall.setAttribute('aria-expanded', 'false');
  replaceCurrentProject(next, { immediate: true });
  renderWall();
  toast('벽면 정보를 저장했습니다.');
});

el.btnDeleteWall.addEventListener('click', () => {
  const project = currentProject();
  if (!project) return;
  const ok = window.confirm(`‘${project.title}’ 벽면 기록을 삭제할까요?\n사진과 패널 메모가 모두 지워지며 되돌릴 수 없습니다.`);
  if (!ok) return;
  const id = project.id;
  if (state.saveTimer) { clearTimeout(state.saveTimer); state.saveTimer = null; }
  state.savePending = false;
  state.projects = state.projects.filter((p) => p.id !== id);
  S.deleteProject(id);
  state.projectId = null;
  state.photoId = null;
  state.panelId = null;
  imageCache.clear();
  pendingImages.clear();
  el.wallEditForm.hidden = true;
  el.btnEditWall.setAttribute('aria-expanded', 'false');
  showView('home');
  renderHome();
  toast('벽면 기록을 삭제했습니다.');
});

// ---------- 이벤트: 사진 ----------
el.photoChips.addEventListener('click', (event) => {
  const btn = event.target.closest('button[data-photo-id]');
  if (!btn) return;
  const id = btn.dataset.photoId;
  if (id === state.photoId) return;
  state.photoId = id;
  state.panelId = null;
  state.drag = null;
  hideStageHint();
  renderWall();
  const again = Array.from(el.photoChips.querySelectorAll('button[data-photo-id]')).find((b) => b.dataset.photoId === id);
  if (again) again.focus();
});

function setPhotoLabelError(message) {
  const error = el.photoLabelError;
  error.textContent = message || '';
  error.hidden = !message;
  if (message) el.photoLabelInput.setAttribute('aria-invalid', 'true');
  else el.photoLabelInput.removeAttribute('aria-invalid');
}

function refreshPhotoLabels(project) {
  renderPhotoChips(project);
  const photo = currentPhoto(project);
  el.stagePhotoLabel.textContent = photo ? photo.label : '';
  if (!el.compareBody.hidden) {
    for (const [select, id] of [[el.cmpA, state.compare.aId], [el.cmpB, state.compare.bId]]) {
      const p = project.photos.find((x) => x.id === id);
      const option = Array.from(select.options).find((o) => o.value === id);
      if (p && option) option.textContent = p.label;
    }
    updateCompareMeta(project);
  }
}

el.photoLabelInput.addEventListener('input', () => {
  const project = currentProject();
  const photo = currentPhoto(project);
  if (!project || !photo) return;
  const check = L.validatePhotoLabel(el.photoLabelInput.value);
  setPhotoLabelError(check.ok ? '' : check.error);
  if (!check.ok) return;
  const nextPhoto = { ...photo, label: check.value };
  const nextProject = L.replacePhoto(project, nextPhoto);
  replaceCurrentProject(nextProject, { immediate: false });
  refreshPhotoLabels(nextProject);
});

el.photoLabelInput.addEventListener('blur', () => {
  const project = currentProject();
  const photo = currentPhoto(project);
  if (!project || !photo) return;
  const check = L.validatePhotoLabel(el.photoLabelInput.value);
  if (!check.ok) {
    el.photoLabelInput.value = photo.label;
    setPhotoLabelError('');
  } else if (el.photoLabelInput.value !== check.value) {
    el.photoLabelInput.value = check.value;
  }
});

function setPhotoError(message) {
  el.photoError.textContent = message || '';
  el.photoError.hidden = !message;
}

el.btnAddPhoto.addEventListener('click', () => {
  if (state.busy) return;
  el.photoInput.click();
});

el.photoInput.addEventListener('change', async () => {
  const file = el.photoInput.files && el.photoInput.files[0];
  el.photoInput.value = '';
  if (!file || state.busy) return;
  const project = currentProject();
  if (!project) return;
  const check = L.validateImageFile({ type: file.type, size: file.size });
  if (!check.ok) {
    setPhotoError(check.error);
    toast(check.error);
    return;
  }
  const startedProjectId = project.id;
  state.busy = true;
  el.btnAddPhoto.disabled = true;
  el.btnAddPhoto.textContent = '사진 준비 중…';
  setPhotoError('');
  try {
    const prepared = await S.fileToDataURL(file);
    const freshProject = currentProject();
    if (!freshProject || freshProject.id !== startedProjectId || state.view !== 'wall') return;
    const template = currentPhoto(freshProject) || freshProject.photos[freshProject.photos.length - 1] || null;
    const dateStr = L.todayISO(new Date());
    const photoId = L.makeId('photo');
    const newPhoto = L.createPhoto({
      id: photoId,
      label: L.defaultPhotoLabel(freshProject.photos, dateStr),
      date: dateStr,
      image: prepared.dataUrl,
      width: prepared.width,
      height: prepared.height,
    });
    if (el.chkCopyPanels.checked && template) {
      newPhoto.panels = L.copyPanels(template.panels, `${photoId}-p`);
    }
    const nextProject = L.addPhotoToProject(freshProject, newPhoto);
    state.photoId = newPhoto.id;
    state.panelId = null;
    state.drag = null;
    state.compare = { aId: template ? template.id : newPhoto.id, bId: newPhoto.id, percent: 50 };
    const res = replaceCurrentProject(nextProject, { immediate: true });
    renderWall();
    if (!res.ok) {
      setExportMessage('사진은 화면에 추가됐지만 브라우저에 저장하지 못했습니다. JSON 백업으로 남겨 두세요.', true);
    }
    toast(newPhoto.panels.length
      ? `사진을 추가하고 이전 패널 ${newPhoto.panels.length}개를 복사했습니다.`
      : '사진을 추가했습니다. 사진 위를 드래그해 패널을 그려 보세요.');
  } catch {
    const message = '사진을 읽지 못했습니다. JPG·PNG·WebP 파일인지 확인해 주세요.';
    setPhotoError(message);
    toast(message);
  } finally {
    state.busy = false;
    el.btnAddPhoto.disabled = false;
    el.btnAddPhoto.textContent = '+ 사진 추가';
  }
});

el.btnDeletePhoto.addEventListener('click', () => {
  const project = currentProject();
  const photo = currentPhoto(project);
  if (!project || !photo) return;
  const ok = window.confirm(`‘${photo.label}’ 사진과 그 위의 패널 ${photo.panels.length}개를 삭제할까요?\n되돌릴 수 없습니다.`);
  if (!ok) return;
  const remaining = project.photos.filter((p) => p.id !== photo.id);
  const nextPhoto = remaining[remaining.length - 1] || null;
  state.photoId = nextPhoto ? nextPhoto.id : null;
  state.panelId = null;
  state.drag = null;
  imageCache.delete(photo.id);
  const nextProject = { ...project, photos: remaining };
  replaceCurrentProject(nextProject, { immediate: true });
  renderWall();
  toast('사진을 삭제했습니다.');
});

// ---------- 이벤트: 캔버스에 그리기 ----------
el.stageCanvas.addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  const photo = currentPhoto();
  if (!photo) return;
  const pt = pointOnCanvas(event, el.stageCanvas);
  const hit = L.hitTest(photo.panels, pt.x, pt.y);
  if (hit) {
    state.drag = null;
    if (state.panelId !== hit.id) {
      state.panelId = hit.id;
      syncPanelSelection(photo);
    }
    event.preventDefault();
    return;
  }
  state.drag = { pointerId: event.pointerId, x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y };
  try { el.stageCanvas.setPointerCapture(event.pointerId); } catch { /* 지원하지 않는 브라우저 */ }
  hideStageHint();
  event.preventDefault();
  drawStageNow();
});

el.stageCanvas.addEventListener('pointermove', (event) => {
  const drag = state.drag;
  if (!drag || drag.pointerId !== event.pointerId) return;
  const pt = pointOnCanvas(event, el.stageCanvas);
  drag.x1 = pt.x;
  drag.y1 = pt.y;
  event.preventDefault();
  drawStageNow();
});

el.stageCanvas.addEventListener('pointerup', endStageDrag);
el.stageCanvas.addEventListener('pointercancel', endStageDrag);

el.btnAddPanel.addEventListener('click', () => {
  const photo = currentPhoto();
  if (!photo) return;
  const rect = L.defaultPanelRect(photo.panels.length);
  addPanelFromRect(photo, rect);
  toast('기본 영역을 추가했습니다. 아래에서 내용을 고쳐 보세요.');
});

el.btnDeletePanel.addEventListener('click', () => {
  const project = currentProject();
  const photo = currentPhoto(project);
  if (!project || !photo || !state.panelId) return;
  const panelId = state.panelId;
  const panel = photo.panels.find((p) => p.id === panelId);
  if (!panel) return;
  const index = photo.panels.findIndex((p) => p.id === panelId);
  const ok = window.confirm(`‘${panel.label || `패널 ${index + 1}`}’ 패널 기록을 삭제할까요?`);
  if (!ok) return;
  state.panelId = null;
  const nextPhoto = L.removePanel(photo, panelId);
  const nextProject = L.replacePhoto(project, nextPhoto);
  replaceCurrentProject(nextProject, { immediate: true });
  renderWall();
  toast('패널을 삭제했습니다.');
});

// ---------- 이벤트: 패널 목록과 편집 ----------
el.panelList.addEventListener('click', (event) => {
  const btn = event.target.closest('button[data-panel-id]');
  if (!btn) return;
  const photo = currentPhoto();
  if (!photo) return;
  const id = btn.dataset.panelId;
  state.panelId = state.panelId === id ? null : id;
  syncPanelSelection(photo);
  if (state.panelId) {
    const again = Array.from(el.panelList.querySelectorAll('button[data-panel-id]')).find((b) => b.dataset.panelId === id);
    if (again) again.focus();
    scrollPanelFormIntoView();
  }
});

el.panelForm.addEventListener('submit', (event) => { event.preventDefault(); });

el.panelForm.addEventListener('input', (event) => {
  const field = event.target && event.target.dataset ? event.target.dataset.field : '';
  if (!field) return;
  const project = currentProject();
  const photo = currentPhoto(project);
  if (!project || !photo || !state.panelId) return;
  if (field === 'year') {
    const check = L.validateYear(event.target.value);
    setYearError(check.ok ? '' : check.error);
  }
  const nextPhoto = L.updatePanel(photo, state.panelId, { [field]: event.target.value });
  const nextProject = L.replacePhoto(project, nextPhoto);
  replaceCurrentProject(nextProject, { immediate: false });
  drawStageNow();
  renderPanelList(nextPhoto);
});

// ---------- 이벤트: 시간 비교 ----------
function onCompareSelectChange() {
  const project = currentProject();
  if (!project) return;
  const def = L.compareDefaults(project.photos, el.cmpA.value, el.cmpB.value);
  state.compare.aId = def.aId;
  state.compare.bId = def.bId;
  el.cmpA.value = def.aId || '';
  el.cmpB.value = def.bId || '';
  el.cmpRange.value = String(state.compare.percent);
  el.cmpPercent.textContent = `${state.compare.percent}%`;
  updateCompareMeta(project);
  drawCompareNow();
}

el.cmpA.addEventListener('change', onCompareSelectChange);
el.cmpB.addEventListener('change', onCompareSelectChange);

el.cmpRange.addEventListener('input', () => {
  const value = Number(el.cmpRange.value);
  state.compare.percent = Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : 50;
  el.cmpPercent.textContent = `${state.compare.percent}%`;
  drawCompareNow();
});

function setCompareFromPointer(event) {
  const rect = el.compareCanvas.getBoundingClientRect();
  if (!rect.width) return;
  const pct = Math.round(L.clamp01((event.clientX - rect.left) / rect.width) * 100);
  state.compare.percent = pct;
  el.cmpRange.value = String(pct);
  el.cmpPercent.textContent = `${pct}%`;
  drawCompareNow();
}

el.compareCanvas.addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  state.cmpDrag = true;
  try { el.compareCanvas.setPointerCapture(event.pointerId); } catch { /* 지원하지 않는 브라우저 */ }
  setCompareFromPointer(event);
  event.preventDefault();
});

el.compareCanvas.addEventListener('pointermove', (event) => {
  if (!state.cmpDrag) return;
  setCompareFromPointer(event);
  event.preventDefault();
});

function endCompareDrag(event) {
  if (!state.cmpDrag) return;
  state.cmpDrag = false;
  try { el.compareCanvas.releasePointerCapture(event.pointerId); } catch { /* 이미 해제됨 */ }
}

el.compareCanvas.addEventListener('pointerup', endCompareDrag);
el.compareCanvas.addEventListener('pointercancel', endCompareDrag);

// ---------- 내보내기 ----------
function setExportMessage(text, isError = false) {
  el.exportMessage.textContent = text;
  el.exportMessage.classList.toggle('error', !!isError);
}

async function exportPng() {
  const project = currentProject();
  const photo = currentPhoto(project);
  if (!project || !photo) { toast('내보낼 사진이 없습니다.'); return; }
  setExportMessage('주석 PNG를 만드는 중…');
  try {
    const img = await ensureImage(photo);
    const canvas = document.createElement('canvas');
    if (!drawAnnotated(canvas, img, photo.panels)) throw new Error('draw failed');
    const blob = await S.canvasToBlob(canvas, 'image/png');
    const filename = `벽화기록_${L.sanitizeFilename(project.title)}_${L.sanitizeFilename(photo.label)}.png`;
    S.downloadBlob(blob, filename);
    setExportMessage(`현재 사진의 주석 PNG를 내려받았습니다. (${filename})`);
    toast('주석 PNG를 내려받았습니다.');
  } catch {
    setExportMessage('PNG를 만들지 못했습니다. 사진을 다시 불러온 뒤 다시 시도해 주세요.', true);
  }
}

function exportJson() {
  const project = currentProject();
  if (!project) return;
  flushSave();
  const current = currentProject();
  if (!current) return;
  const text = L.serializeProject(current, new Date().toISOString());
  const filename = `벽화기록_${L.sanitizeFilename(current.title)}_백업.json`;
  S.downloadText(text, filename, 'application/json');
  setExportMessage(`JSON 백업 파일을 내려받았습니다. (${filename})`);
  toast('JSON 백업을 내려받았습니다.');
}

el.btnExportPng.addEventListener('click', exportPng);
el.btnExportJson.addEventListener('click', exportJson);
el.btnImportJson.addEventListener('click', () => el.backupInput.click());

el.backupInput.addEventListener('change', async () => {
  const file = el.backupInput.files && el.backupInput.files[0];
  el.backupInput.value = '';
  if (!file) return;
  if (file.size > 30 * 1024 * 1024) {
    setExportMessage('백업 파일이 30MB를 넘습니다. 이 앱에서 내보낸 JSON 파일인지 확인해 주세요.', true);
    return;
  }
  let text = '';
  try {
    text = await file.text();
  } catch {
    setExportMessage('백업 파일을 읽지 못했습니다. 다시 시도해 주세요.', true);
    return;
  }
  const result = L.parseBackup(text, L.makeId('wall'), new Date().toISOString());
  if (!result.ok) {
    setExportMessage(result.error, true);
    toast(result.error);
    return;
  }
  flushSave();
  state.projects.push(result.project);
  state.projectId = result.project.id;
  state.photoId = null;
  state.panelId = null;
  state.savePending = false;
  replaceCurrentProject(result.project, { immediate: true });
  openWall(result.project.id);
  const warning = result.warnings.length ? ` ${result.warnings[0]}` : '';
  toast(`백업을 복원했습니다.${warning}`, 3600);
});

// ---------- 인쇄용 문서 ----------
async function buildPrintSheet(project) {
  const sum = L.summarizeProject(project);
  const now = new Date();
  const sections = [];
  for (let i = 0; i < project.photos.length; i += 1) {
    const photo = project.photos[i];
    let annotated = photo.image;
    try {
      const img = await ensureImage(photo);
      const canvas = document.createElement('canvas');
      if (drawAnnotated(canvas, img, photo.panels)) annotated = canvas.toDataURL('image/jpeg', 0.86);
    } catch { /* 이미지가 깨졌으면 원본 data URL 그대로 넣는다 */ }
    const rows = photo.panels.map((p, idx) => {
      const year = L.validateYear(p.year);
      const yearText = year.ok && year.value ? year.value : '—';
      return `<tr>
      <td class="num">${idx + 1}</td>
      <td>${esc(p.label || '이름 없음')}</td>
      <td>${esc(p.artist || '—')}</td>
      <td>${esc(yearText)}</td>
      <td>${esc(p.condition || '—')}</td>
      <td>${esc(p.description || '—')}</td>
    </tr>`;
    }).join('');
    const table = photo.panels.length
      ? `<div class="sheet-table-wrap"><table class="sheet-table">
          <thead><tr><th>번호</th><th>패널 이름</th><th>작가</th><th>연도</th><th>상태 메모</th><th>설명</th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>`
      : '<p class="sheet-empty">이 사진에는 기록된 패널이 없습니다.</p>';
    sections.push(`<section class="sheet-photo">
      <h2>사진 ${i + 1} · ${esc(photo.label)}${photo.date ? ` <span class="muted">(${esc(photo.date)})</span>` : ''}</h2>
      <img src="${esc(annotated)}" alt="${esc(project.title)} — ${esc(photo.label)} 패널 표시 사진">
      ${table}
    </section>`);
  }
  const artistText = sum.artists.length ? ` · 작가 ${esc(sum.artists.join(', '))}` : '';
  return `<header class="sheet-head">
      <p class="sheet-kicker">벽화 현장기록 · 문서 시트</p>
      <h1 id="print-title">${esc(project.title)}</h1>
      <dl class="sheet-meta">
        <dt>위치</dt><dd>${esc(project.location || '미기재')}</dd>
        <dt>기록</dt><dd>사진 ${sum.photoCount}장 · 패널 ${sum.panelCount}개${artistText}</dd>
        <dt>출력일</dt><dd>${now.getFullYear()}. ${now.getMonth() + 1}. ${now.getDate()}.</dd>
      </dl>
      ${project.note ? `<p class="sheet-note">${esc(project.note)}</p>` : ''}
    </header>
    ${sections.join('') || '<p class="sheet-empty">기록된 사진이 없습니다.</p>'}
    <footer class="sheet-foot">이 문서는 ‘벽화 현장기록’에서 브라우저 안에서만 만들어졌습니다. 사진과 메모는 이 기기의 localStorage에 저장되어 있습니다.</footer>`;
}

async function openPrintView() {
  const project = currentProject();
  if (!project) return;
  flushSave();
  el.btnDoPrint.disabled = true;
  el.printSheet.innerHTML = '<p class="sheet-empty">인쇄용 문서를 준비하는 중…</p>';
  showView('print');
  el.btnPrintBack.focus();
  try {
    const html = await buildPrintSheet(project);
    el.printSheet.innerHTML = html;
  } catch {
    el.printSheet.innerHTML = '<p class="sheet-empty">문서를 만들지 못했습니다. 기록으로 돌아가 다시 시도해 주세요.</p>';
  } finally {
    el.btnDoPrint.disabled = false;
  }
}

el.btnPrintView.addEventListener('click', openPrintView);

el.btnPrintBack.addEventListener('click', () => {
  showView('wall');
  renderWall();
});

el.btnDoPrint.addEventListener('click', () => {
  try { window.print(); } catch { toast('이 브라우저에서는 인쇄 창을 열 수 없습니다.'); }
});

// ---------- 크기 변경, 페이지 숨김 ----------
window.addEventListener('resize', () => {
  if (resizeTimer) clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (state.view === 'wall') { drawStageNow(); drawCompareNow(); }
  }, 160);
});

window.addEventListener('pagehide', () => { flushSave(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushSave();
});

// ---------- 시작 ----------
function boot() {
  try {
    state.projects = S.loadAll();
  } catch {
    state.projects = [];
    toast('브라우저 저장소를 읽지 못했습니다. 이번 작업은 저장되지 않을 수 있습니다.', 4000);
  }
  el.saveStatus.textContent = state.projects.length ? `${state.projects.length}개 벽면 · 이 브라우저에만 저장` : '이 브라우저에만 저장됩니다';
  renderHome();
  showView('home');
}

boot();
