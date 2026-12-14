import {
  MAX_CAPTION,
  addScreenshot,
  addStep,
  createProject,
  deleteStep,
  duplicateStep,
  moveStep,
  removeScreenshot,
  setActiveScreenshot,
  updateStep,
  validateDurationSeconds,
} from './logic.js';
import { activeProject, loadStore, replaceProject, saveStore } from './store.js';
import { demoDataUrl, fileTooLarge, isImageFile, prepareImage } from './media.js';
import { downloadTour, previewTour, showToast } from './share.js';
import {
  renderCanvas,
  renderInspector,
  renderProjectSelect,
  renderShotStrip,
  renderSteps,
} from './render.js';

const $ = (id) => document.getElementById(id);
const els = {
  projectSelect: $('projectSelect'),
  newProjectBtn: $('newProjectBtn'),
  deleteProjectBtn: $('deleteProjectBtn'),
  previewBtn: $('previewBtn'),
  exportBtn: $('exportBtn'),
  demoBtn: $('demoBtn'),
  projectNameInput: $('projectNameInput'),
  stepCount: $('stepCount'),
  stepList: $('stepList'),
  stepsEmpty: $('stepsEmpty'),
  dropZone: $('dropZone'),
  fileInput: $('fileInput'),
  fileLabel: $('fileLabel'),
  fileError: $('fileError'),
  canvasEmpty: $('canvasEmpty'),
  canvasBody: $('canvasBody'),
  canvasShotName: $('canvasShotName'),
  shotImg: $('shotImg'),
  markers: $('markers'),
  shotStrip: $('shotStrip'),
  inspectorEmpty: $('inspectorEmpty'),
  stepForm: $('stepForm'),
  titleInput: $('titleInput'),
  captionInput: $('captionInput'),
  captionCount: $('captionCount'),
  durationInput: $('durationInput'),
  durationError: $('durationError'),
  stepShotSelect: $('stepShotSelect'),
};

let store = loadStore();
let selectedStepId = null;
let saveTimer = null;
let deleteArmed = false;
let deleteTimer = null;

function current() {
  return activeProject(store) || store.projects[0];
}

function selectedStep() {
  const project = current();
  return project.steps.find((step) => step.id === selectedStepId) || null;
}

function flushSave() {
  window.clearTimeout(saveTimer);
  saveTimer = null;
  if (!saveStore(store)) {
    showToast('브라우저 저장 공간이 부족합니다. 더 작은 스크린샷을 쓰거나 프로젝트를 정리해 주세요.');
  }
}

function commit(next, immediate = false) {
  store = replaceProject(store, next);
  window.clearTimeout(saveTimer);
  if (immediate) flushSave();
  else saveTimer = window.setTimeout(flushSave, 400);
}

function refreshSteps() {
  renderSteps({
    list: els.stepList,
    empty: els.stepsEmpty,
    count: els.stepCount,
    project: current(),
    selectedStepId,
    onSelect: selectStep,
    onAction: handleStepAction,
  });
}

function refreshCanvas() {
  renderCanvas({
    dropZone: els.dropZone,
    empty: els.canvasEmpty,
    body: els.canvasBody,
    img: els.shotImg,
    markers: els.markers,
    nameEl: els.canvasShotName,
    project: current(),
    selectedStepId,
    onMarker: selectStep,
  });
}

function refreshShotStrip() {
  renderShotStrip({
    container: els.shotStrip,
    project: current(),
    onSelect: selectScreenshot,
    onDelete: deleteScreenshot,
  });
}

function refreshInspector() {
  renderInspector({
    form: els.stepForm,
    empty: els.inspectorEmpty,
    titleInput: els.titleInput,
    captionInput: els.captionInput,
    captionCount: els.captionCount,
    durationInput: els.durationInput,
    durationError: els.durationError,
    shotSelect: els.stepShotSelect,
    project: current(),
    step: selectedStep(),
  });
}

function renderAll() {
  const project = current();
  if (selectedStepId && !project.steps.some((step) => step.id === selectedStepId)) selectedStepId = null;
  if (!selectedStepId && project.steps.length) selectedStepId = project.steps[0].id;
  renderProjectSelect(els.projectSelect, store);
  els.projectNameInput.value = project.name;
  refreshSteps();
  refreshCanvas();
  refreshShotStrip();
  refreshInspector();
}

function selectStep(id) {
  selectedStepId = id;
  refreshSteps();
  refreshCanvas();
  refreshInspector();
}

function handleStepAction(act, id) {
  const project = current();
  const index = project.steps.findIndex((step) => step.id === id);
  if (index < 0) return;

  if (act === 'up' || act === 'down') {
    if (act === 'up' && index === 0) return;
    if (act === 'down' && index === project.steps.length - 1) return;
    commit(moveStep(project, id, act === 'up' ? -1 : 1));
    renderAll();
    return;
  }

  if (act === 'dup') {
    const next = duplicateStep(project, id);
    const copy = next.steps[index + 1];
    if (copy && copy.id !== id) {
      selectedStepId = copy.id;
      commit(next);
      renderAll();
      showToast('단계를 복제했습니다.');
    }
    return;
  }

  if (act === 'del') {
    const remaining = project.steps.filter((step) => step.id !== id);
    const neighbor = remaining[Math.min(index, remaining.length - 1)];
    selectedStepId = neighbor ? neighbor.id : null;
    commit(deleteStep(project, id));
    renderAll();
    showToast('단계를 삭제했습니다.');
  }
}

function selectScreenshot(id) {
  commit(setActiveScreenshot(current(), id));
  const step = selectedStep();
  if (step && step.screenshotId !== id) selectedStepId = null;
  renderAll();
}

function deleteScreenshot(id) {
  const step = selectedStep();
  commit(removeScreenshot(current(), id));
  if (step && step.screenshotId === id) selectedStepId = null;
  renderAll();
  showToast('스크린샷과 연결된 단계를 삭제했습니다.');
}

function showFileError(message) {
  els.fileError.textContent = message;
  els.fileError.hidden = false;
  showToast(message);
}

async function handleFiles(fileList) {
  const files = Array.from(fileList || []);
  const images = files.filter(isImageFile);
  if (!images.length) {
    showFileError('이미지 파일(PNG, JPG, WebP)만 추가할 수 있습니다.');
    return;
  }
  els.fileError.hidden = true;
  let added = 0;

  for (const file of images) {
    if (fileTooLarge(file)) {
      showToast('"' + file.name + '" 파일은 20MB를 넘어 추가할 수 없습니다.');
      continue;
    }
    try {
      const dataUrl = await prepareImage(file);
      let project = current();
      const before = project.screenshots.length;
      project = addScreenshot(project, file.name, dataUrl);
      if (project.screenshots.length === before) continue;
      project = setActiveScreenshot(project, project.screenshots[before].id);
      commit(project);
      selectedStepId = null;
      added += 1;
    } catch (err) {
      showToast('"' + file.name + '" 이미지를 읽지 못했습니다. 다른 파일을 시도해 주세요.');
    }
  }

  if (added) {
    renderAll();
    showToast(added + '장의 스크린샷을 추가했습니다. 캔버스를 눌러 단계를 찍어 보세요.');
  }
}

function loadDemo() {
  let project = current();
  if (project.screenshots.length || project.steps.length) {
    project = createProject('예시 산책 앱 투어');
    store = { projects: [...store.projects, project], activeProjectId: project.id };
    selectedStepId = null;
  }
  project = addScreenshot(project, '산책 앱 예시', demoDataUrl());
  const shotId = project.activeScreenshotId;
  project = addStep(project, shotId, 0.5, 0.29);
  project = addStep(project, shotId, 0.5, 0.56);
  project = addStep(project, shotId, 0.5, 0.945);
  if (project.steps.length < 3) {
    renderAll();
    showToast('예시를 만드는 중 문제가 생겼습니다. 다시 시도해 주세요.');
    return;
  }
  const [first, second, third] = project.steps;
  project = updateStep(project, first.id, {
    title: '오늘의 걸음 확인',
    caption: '상단 카드에서 오늘 걸음 수와 목표 달성률을 한눈에 확인하세요.',
    duration: 3000,
  });
  project = updateStep(project, second.id, {
    title: '추천 코스 둘러보기',
    caption: '아래로 내려가면 내 주변 산책 코스를 추천해 드려요.',
    duration: 3200,
  });
  project = updateStep(project, third.id, {
    title: '기록 탭으로 이동',
    caption: '하단 메뉴의 기록을 누르면 지난 산책을 모아 볼 수 있습니다.',
    duration: 2800,
  });
  commit(project, true);
  selectedStepId = first.id;
  renderAll();
  showToast('예시 투어를 채웠습니다. 이제 단계를 고쳐 보세요.');
}

els.titleInput.addEventListener('input', () => {
  const step = selectedStep();
  if (!step) return;
  commit(updateStep(current(), step.id, { title: els.titleInput.value }));
  refreshSteps();
  refreshCanvas();
});

els.captionInput.addEventListener('input', () => {
  const step = selectedStep();
  if (!step) return;
  commit(updateStep(current(), step.id, { caption: els.captionInput.value }));
  els.captionCount.textContent = String(Math.min(els.captionInput.value.length, MAX_CAPTION));
  refreshSteps();
  refreshCanvas();
});

function applyDuration() {
  const step = selectedStep();
  if (!step) return;
  const result = validateDurationSeconds(els.durationInput.value);
  els.durationError.textContent = result.message;
  els.durationError.hidden = result.ok;
  commit(updateStep(current(), step.id, { duration: result.ms }));
  els.durationInput.value = String(result.ms / 1000);
  refreshSteps();
  refreshCanvas();
}

els.durationInput.addEventListener('change', applyDuration);

els.stepShotSelect.addEventListener('change', () => {
  const step = selectedStep();
  if (!step) return;
  let project = updateStep(current(), step.id, { screenshotId: els.stepShotSelect.value });
  project = setActiveScreenshot(project, els.stepShotSelect.value);
  commit(project);
  selectedStepId = step.id;
  renderAll();
});

els.projectNameInput.addEventListener('input', () => {
  const project = current();
  const name = els.projectNameInput.value.slice(0, 60);
  commit({ ...project, name, updatedAt: Date.now() });
  const option = els.projectSelect.options[els.projectSelect.selectedIndex];
  if (option && option.value === project.id) option.textContent = name || '이름 없는 투어';
});

els.projectNameInput.addEventListener('blur', () => {
  if (els.projectNameInput.value.trim()) return;
  const project = current();
  commit({ ...project, name: '새 투어', updatedAt: Date.now() }, true);
  els.projectNameInput.value = '새 투어';
  renderProjectSelect(els.projectSelect, store);
  showToast('투어 이름이 비어 있어 "새 투어"로 저장했습니다.');
});

els.projectSelect.addEventListener('change', () => {
  store = { ...store, activeProjectId: els.projectSelect.value };
  selectedStepId = null;
  flushSave();
  renderAll();
});

function newProject() {
  const project = createProject('새 투어 ' + (store.projects.length + 1));
  store = { projects: [...store.projects, project], activeProjectId: project.id };
  selectedStepId = null;
  flushSave();
  renderAll();
  els.projectNameInput.focus();
  els.projectNameInput.select();
  showToast('새 프로젝트를 만들었습니다.');
}

function resetDeleteArm() {
  deleteArmed = false;
  window.clearTimeout(deleteTimer);
  els.deleteProjectBtn.textContent = '삭제';
  els.deleteProjectBtn.classList.remove('is-armed');
}

function onDeleteProject() {
  if (!deleteArmed) {
    deleteArmed = true;
    els.deleteProjectBtn.textContent = '정말 삭제?';
    els.deleteProjectBtn.classList.add('is-armed');
    deleteTimer = window.setTimeout(resetDeleteArm, 3000);
    return;
  }
  resetDeleteArm();
  const remaining = store.projects.filter((project) => project.id !== store.activeProjectId);
  if (remaining.length) {
    store = { projects: remaining, activeProjectId: remaining[0].id };
  } else {
    const fresh = createProject('나의 첫 투어');
    store = { projects: [fresh], activeProjectId: fresh.id };
  }
  selectedStepId = null;
  flushSave();
  renderAll();
  showToast('프로젝트를 삭제했습니다.');
}

els.newProjectBtn.addEventListener('click', newProject);
els.deleteProjectBtn.addEventListener('click', onDeleteProject);
els.demoBtn.addEventListener('click', loadDemo);

els.shotImg.addEventListener('click', (event) => {
  const project = current();
  const shotId = project.activeScreenshotId;
  if (!shotId) return;
  const rect = els.shotImg.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const x = (event.clientX - rect.left) / rect.width;
  const y = (event.clientY - rect.top) / rect.height;
  const before = project.steps.length;
  const next = addStep(project, shotId, x, y);
  const created = next.steps[before];
  if (!created) return;
  selectedStepId = created.id;
  commit(next);
  renderAll();
  showToast('새 단계를 추가했습니다. 오른쪽에서 설명을 적어 보세요.');
});

els.fileLabel.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    els.fileInput.click();
  }
});

els.fileInput.addEventListener('change', () => {
  const files = Array.from(els.fileInput.files || []);
  els.fileInput.value = '';
  if (files.length) handleFiles(files);
});

['dragenter', 'dragover'].forEach((type) => {
  els.dropZone.addEventListener(type, (event) => {
    event.preventDefault();
    els.dropZone.classList.add('is-over');
  });
});
['dragleave', 'dragend'].forEach((type) => {
  els.dropZone.addEventListener(type, () => els.dropZone.classList.remove('is-over'));
});
els.dropZone.addEventListener('drop', (event) => {
  event.preventDefault();
  els.dropZone.classList.remove('is-over');
  if (event.dataTransfer) handleFiles(event.dataTransfer.files);
});
window.addEventListener('dragover', (event) => event.preventDefault());
window.addEventListener('drop', (event) => event.preventDefault());

document.addEventListener('paste', (event) => {
  const files = event.clipboardData && event.clipboardData.files;
  if (files && files.length) handleFiles(files);
});

els.previewBtn.addEventListener('click', () => {
  const project = current();
  if (!project.steps.length) {
    showToast('단계를 하나 이상 만든 뒤 미리보기를 열 수 있어요.');
    return;
  }
  try {
    const mode = previewTour(project);
    showToast(mode === 'tab'
      ? '새 탭에서 미리보기를 열었습니다.'
      : '화면 안에서 미리보기를 열었습니다. Esc로 닫을 수 있어요.');
  } catch (err) {
    showToast('미리보기를 열지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }
});

els.exportBtn.addEventListener('click', () => {
  const project = current();
  if (!project.steps.length) {
    showToast('단계를 하나 이상 만든 뒤 HTML로 내보낼 수 있어요.');
    return;
  }
  try {
    const fileName = downloadTour(project);
    showToast(fileName + ' 파일을 내보냈습니다.');
  } catch (err) {
    showToast('내보내기에 실패했습니다. 다시 시도해 주세요.');
  }
});

document.addEventListener('keydown', (event) => {
  const target = event.target;
  const typing = target && (
    target.tagName === 'INPUT'
    || target.tagName === 'TEXTAREA'
    || target.tagName === 'SELECT'
    || target.isContentEditable
  );
  if (typing || document.querySelector('.overlay')) return;
  if (!selectedStepId) return;

  const project = current();
  const index = project.steps.findIndex((step) => step.id === selectedStepId);
  if (index < 0) return;

  if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
    event.preventDefault();
    const next = moveStep(project, selectedStepId, event.key === 'ArrowUp' ? -1 : 1);
    if (next !== project) {
      commit(next);
      renderAll();
    }
    return;
  }

  if (event.ctrlKey || event.metaKey) return;

  if (event.key === 'd' || event.key === 'D') {
    event.preventDefault();
    const next = duplicateStep(project, selectedStepId);
    const copy = next.steps[index + 1];
    if (copy && copy.id !== selectedStepId) {
      selectedStepId = copy.id;
      commit(next);
      renderAll();
      showToast('단계를 복제했습니다.');
    }
    return;
  }

  if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault();
    const remaining = project.steps.filter((step) => step.id !== selectedStepId);
    const neighbor = remaining[Math.min(index, remaining.length - 1)];
    commit(deleteStep(project, selectedStepId));
    selectedStepId = neighbor ? neighbor.id : null;
    renderAll();
    showToast('단계를 삭제했습니다.');
  }
});

window.addEventListener('beforeunload', () => {
  saveStore(store);
});

renderAll();
