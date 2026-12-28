import {
  DEFAULT_BG, DEVICE_PRESETS, MAX_FONT_SIZE, MAX_TEXT, MAX_UNIT, MIN_FONT_SIZE, MIN_WIDGET, STORAGE_KEY, WIDGET_TYPES,
  addPage, addWidget, applyDevice, clamp, createProject, deviceCaption, duplicateWidget, fitWidgetInDevice, getPage, lintWidgets, matchPreset,
  moveWidget, normalizeHex, parseProjectJSON, projectHasContent, removePage, removeWidget, renamePage, serializeProject,
  summarizeLint, typeLabel, updateWidget, widgetTextLayout, widgetName,
} from './logic.js';
import { TEMPLATES, projectFromTemplate } from './templates.js';
import { drawScreen, renderMockupCanvas } from './render.js';

const $ = (id) => document.getElementById(id);

const els = {
  stage: $('stage'), stageWrap: $('stage-wrap'), bezel: $('device-bezel'), canvasEmpty: $('canvas-empty'),
  deviceCaption: $('device-caption'), stageHint: $('stage-hint'),
  modeEdit: $('mode-edit'), modePreview: $('mode-preview'),
  lintVisible: $('lint-visible'), lintSummary: $('lint-summary'), lintList: $('lint-list'),
  saveState: $('save-state'), toast: $('toast'),
  pageTabs: $('page-tabs'), addPage: $('btn-add-page'), pageName: $('page-name'), deletePage: $('btn-delete-page'), pageError: $('page-error'),
  palette: $('palette'),
  inspType: $('insp-type'), inspEmpty: $('insp-empty'), inspForm: $('insp-form'),
  inspText: $('insp-text'), inspTextError: $('insp-text-error'), inspUnitRow: $('insp-unit-row'), inspUnit: $('insp-unit'), inspFont: $('insp-font'),
  inspValueRow: $('insp-value-row'), inspValue: $('insp-value'), inspValueHint: $('insp-value-hint'),
  inspToggleRow: $('insp-toggle-row'), inspToggle: $('insp-toggle'),
  inspFg: $('insp-fg'), inspBg: $('insp-bg'), inspAccent: $('insp-accent'),
  inspX: $('insp-x'), inspY: $('insp-y'), inspW: $('insp-w'), inspH: $('insp-h'), inspGeoError: $('insp-geo-error'),
  btnBackward: $('btn-backward'), btnForward: $('btn-forward'), btnDuplicate: $('btn-duplicate'), btnDelete: $('btn-delete'),
  presetSelect: $('preset-select'), gridSelect: $('grid-select'), customDevice: $('custom-device'),
  customW: $('custom-w'), customH: $('custom-h'), customShape: $('custom-shape'), customBg: $('custom-bg'),
  applyDevice: $('btn-apply-device'), deviceError: $('device-error'),
  templates: $('templates'),
  btnJson: $('btn-json'), btnPng: $('btn-png'), btnNew: $('btn-new'),
  jsonDialog: $('json-dialog'), jsonText: $('json-text'), jsonError: $('json-error'), jsonCopy: $('json-copy'),
  jsonImport: $('json-import'), jsonDownload: $('json-download'), jsonFile: $('json-file'), jsonClose: $('json-close'),
};

const EDIT_HINT = '위젯을 탭해 선택한 뒤 끌어 옮기세요. 선택한 위젯은 오른쪽 아래 손잡이로 크기를 바꿉니다. 방향키로도 미세 조정할 수 있어요.';
const PREVIEW_HINT = '미리보기 모드예요. 토글을 켜고 끄거나 슬라이더를 끌어 값을 바꿔 보세요. 편집으로 돌아가면 저장된 값은 그대로예요.';
const ISSUE_CODES = [
  ['touch', '터치'], ['overflow', '넘침'], ['overlap', '겹침'], ['contrast', '대비'], ['bounds', '잘림'], ['font', '글자'],
];
const ISSUE_LABELS = Object.fromEntries(ISSUE_CODES);

function loadInitialProject() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return parseProjectJSON(raw);
  } catch {
    // 손상된 저장 데이터는 조용히 버리고 빈 프로젝트로 시작한다.
  }
  return createProject();
}

let project = loadInitialProject();
let currentPageId = project.pages[0].id;
let selectedId = null;
let mode = 'edit';
let lintVisible = true;
let previewValues = {};
let pressedId = null;
let drag = null;
let toastTimer = null;

function currentPage() {
  return getPage(project, currentPageId);
}

function selectedWidget() {
  return currentPage().widgets.find((w) => w.id === selectedId) || null;
}

function setSaveState(text, isError) {
  els.saveState.textContent = text;
  els.saveState.classList.toggle('is-error', Boolean(isError));
}

function toast(message) {
  if (!message) return;
  els.toast.textContent = message;
  els.toast.classList.add('is-show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('is-show'), 2800);
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
    setSaveState('저장됨', false);
    return true;
  } catch {
    setSaveState('저장 실패', true);
    toast('브라우저 저장 공간에 저장하지 못했어요. JSON으로 백업해 두세요.');
    return false;
  }
}

function commit(message) {
  persist();
  if (message) toast(message);
}

function setWidgets(widgets) {
  project = {
    ...project,
    pages: project.pages.map((p) => (p.id === currentPageId ? { ...p, widgets } : p)),
  };
}

function setProject(next, { pageId = null, select = null } = {}) {
  project = next;
  const exists = project.pages.some((p) => p.id === currentPageId);
  if (pageId) currentPageId = pageId;
  else if (!exists) currentPageId = project.pages[0].id;
  selectedId = select;
  previewValues = {};
  pressedId = null;
  drag = null;
}

function renderModeButtons() {
  const editing = mode === 'edit';
  els.modeEdit.classList.toggle('is-active', editing);
  els.modeEdit.setAttribute('aria-pressed', String(editing));
  els.modePreview.classList.toggle('is-active', !editing);
  els.modePreview.setAttribute('aria-pressed', String(!editing));
  els.stageHint.textContent = editing ? EDIT_HINT : PREVIEW_HINT;
}

function drawStage() {
  const page = currentPage();
  const { device } = project;
  const scale = 3;
  const cw = Math.round(device.w * scale);
  const ch = Math.round(device.h * scale);
  if (els.stage.width !== cw) els.stage.width = cw;
  if (els.stage.height !== ch) els.stage.height = ch;
  const ctx = els.stage.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const editing = mode === 'edit';
  const issues = editing && lintVisible ? lintWidgets(page.widgets, device) : [];
  drawScreen(ctx, project, page, {
    previewValues,
    pressedId,
    selectedId: editing ? selectedId : null,
    lintIssues: issues,
    showLint: editing && lintVisible,
    showGrid: editing,
  });
  if (page.widgets.length === 0) {
    els.canvasEmpty.hidden = false;
    els.canvasEmpty.innerHTML = editing
      ? '<strong>아직 위젯이 없어요</strong><span>아래 ‘위젯 추가’에서 골라 첫 위젯을 올리거나, 템플릿을 불러와 보세요.</span>'
      : '<strong>표시할 위젯이 없어요</strong><span>편집 모드에서 위젯을 추가해 보세요.</span>';
  } else {
    els.canvasEmpty.hidden = true;
  }
  els.stage.setAttribute(
    'aria-label',
    `패널 화면 캔버스 ${device.w}×${device.h}, 위젯 ${page.widgets.length}개. 위젯을 끌어서 옮기고 오른쪽 아래 손잡이로 크기를 바꿉니다. 방향키로도 이동할 수 있습니다.`,
  );
}

function renderPages() {
  const page = currentPage();
  els.pageTabs.innerHTML = '';
  for (const p of project.pages) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'page-tab';
    btn.textContent = p.name;
    btn.title = p.name;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(p.id === page.id));
    btn.addEventListener('click', () => switchPage(p.id));
    els.pageTabs.appendChild(btn);
  }
  els.pageName.value = page.name;
  els.deletePage.disabled = project.pages.length <= 1;
  els.pageError.textContent = '';
}

function switchPage(pageId) {
  if (pageId === currentPageId) return;
  currentPageId = pageId;
  selectedId = null;
  previewValues = {};
  pressedId = null;
  drag = null;
  renderAll();
}

function renderLint() {
  const page = currentPage();
  const issues = lintWidgets(page.widgets, project.device);
  const summary = summarizeLint(issues);
  els.lintSummary.innerHTML = '';
  if (summary.total === 0) {
    const chip = document.createElement('span');
    chip.className = `chip ${page.widgets.length ? 'ok' : ''}`.trim();
    chip.textContent = page.widgets.length ? '문제 없음' : '검사 대기 중';
    els.lintSummary.appendChild(chip);
  } else {
    for (const [code, label] of ISSUE_CODES) {
      const count = summary.byCode[code] || 0;
      if (!count) continue;
      const chip = document.createElement('span');
      const severe = ['touch', 'overflow', 'contrast', 'bounds'].includes(code);
      chip.className = `chip ${severe ? 'err' : 'warn'}`;
      chip.textContent = `${label} ${count}`;
      els.lintSummary.appendChild(chip);
    }
  }
  els.lintList.innerHTML = '';
  if (issues.length === 0) {
    const li = document.createElement('li');
    li.className = 'lint-empty';
    li.textContent = page.widgets.length
      ? '걸린 항목이 없어요. 이대로 PNG나 JSON으로 내보내도 좋아요.'
      : '위젯을 추가하면 터치 영역·글자 넘침·겹침·대비를 자동으로 검사해요.';
    els.lintList.appendChild(li);
    return;
  }
  for (const issue of issues) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'issue-item';
    if (selectedId && issue.widgetIds.includes(selectedId)) btn.classList.add('is-active');
    btn.dataset.severity = issue.severity;
    btn.dataset.key = issue.key;
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = ISSUE_LABELS[issue.code] || '검사';
    const text = document.createElement('span');
    text.textContent = issue.message;
    btn.append(tag, text);
    btn.addEventListener('click', () => {
      const target = issue.widgetIds[0];
      selectWidgetById(target, Boolean(issue.widgetIds.length > 1));
      const again = [...els.lintList.querySelectorAll('.issue-item')].find((el) => el.dataset.key === issue.key);
      if (again) again.focus({ preventScroll: true });
    });
    li.appendChild(btn);
    els.lintList.appendChild(li);
  }
}

function selectWidgetById(id, silent = false) {
  const page = currentPage();
  if (!page.widgets.some((w) => w.id === id)) return;
  if (mode === 'preview') setMode('edit');
  selectedId = id;
  drawStage();
  renderInspector();
  renderLint();
  if (!silent) els.stage.focus({ preventScroll: true });
}

function renderInspector() {
  const w = selectedWidget();
  els.inspEmpty.hidden = Boolean(w);
  els.inspForm.hidden = !w;
  els.inspType.hidden = !w;
  els.inspTextError.textContent = '';
  els.inspGeoError.textContent = '';
  if (!w) {
    els.inspType.textContent = '';
    return;
  }
  els.inspType.textContent = typeLabel(w.type);
  els.inspText.value = w.text;
  els.inspUnitRow.hidden = ['label', 'button', 'toggle'].includes(w.type);
  els.inspUnit.value = w.unit || '';
  els.inspFont.value = String(w.fontSize);
  els.inspFg.value = w.fg;
  els.inspBg.value = w.bg;
  els.inspAccent.value = w.accent;
  const showValue = ['sensor', 'slider', 'gauge'].includes(w.type);
  els.inspValueRow.hidden = !showValue;
  if (showValue) {
    els.inspValue.value = String(w.value);
    els.inspValue.min = w.type === 'sensor' ? '' : '0';
    els.inspValue.max = w.type === 'sensor' ? '' : '100';
    els.inspValueHint.textContent = w.type === 'sensor' ? '예: 23.5처럼 숫자로 입력하세요.' : '0~100 사이 숫자로 입력하세요.';
  }
  const isToggle = w.type === 'toggle';
  els.inspToggleRow.hidden = !isToggle;
  if (isToggle) els.inspToggle.checked = Boolean(w.value);
  syncInspectorGeometry();
}

function syncInspectorGeometry() {
  const w = selectedWidget();
  if (!w) return;
  els.inspX.value = String(w.x);
  els.inspY.value = String(w.y);
  els.inspW.value = String(w.w);
  els.inspH.value = String(w.h);
}

// ---------- palette, templates, device controls ----------

const PALETTE_ICONS = {
  label: '<path d="M5 6h14M12 6v12M9 18h6"/>',
  button: '<rect x="3" y="7" width="18" height="10" rx="4"/><path d="M9 12h6"/>',
  toggle: '<rect x="3" y="7" width="18" height="10" rx="5"/><circle cx="16" cy="12" r="3" fill="currentColor" stroke="none"/>',
  sensor: '<path d="M12 4v9"/><circle cx="12" cy="16" r="4"/>',
  slider: '<path d="M4 8h16M4 16h16"/><circle cx="9" cy="8" r="2.5" fill="currentColor" stroke="none"/><circle cx="15" cy="16" r="2.5" fill="currentColor" stroke="none"/>',
  gauge: '<path d="M4 16a8 8 0 1 1 16 0"/><path d="M12 16l4-5"/>',
  chart: '<path d="M4 18l5-6 4 3 6-8"/><path d="M4 20h16"/>',
};

function buildPalette() {
  els.palette.innerHTML = '';
  for (const t of WIDGET_TYPES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'palette-btn';
    btn.dataset.type = t.type;
    btn.title = `${t.label} 추가 — ${t.hint}`;
    btn.innerHTML = `<span class="palette-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${PALETTE_ICONS[t.type] || ''}</svg></span><span class="palette-text"><strong>${t.label}</strong><small>${t.hint}</small></span>`;
    btn.addEventListener('click', () => onAddWidget(t.type));
    els.palette.appendChild(btn);
  }
}

function onAddWidget(type) {
  if (mode === 'preview') setMode('edit');
  const page = currentPage();
  setWidgets(addWidget(page.widgets, type, project.device, project.device.grid));
  const widgets = currentPage().widgets;
  selectedId = widgets[widgets.length - 1].id;
  commit();
  drawStage();
  renderInspector();
  renderLint();
  toast(`‘${typeLabel(type)}’ 위젯을 추가했어요.`);
}

function buildTemplates() {
  els.templates.innerHTML = '';
  for (const t of TEMPLATES) {
    const card = document.createElement('article');
    card.className = 'template-card';
    const info = document.createElement('div');
    info.className = 'template-info';
    const h3 = document.createElement('h3');
    h3.textContent = t.name;
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.textContent = `${t.device.w}×${t.device.h}${t.device.shape === 'round' ? ' 원형' : ''}`;
    h3.appendChild(chip);
    const p = document.createElement('p');
    p.textContent = t.summary;
    info.append(h3, p);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'small';
    btn.dataset.template = t.id;
    btn.textContent = '불러오기';
    btn.setAttribute('aria-label', `${t.name} 템플릿 불러오기`);
    btn.addEventListener('click', () => loadTemplate(t.id));
    card.append(info, btn);
    els.templates.appendChild(card);
  }
}

function resetToProject(next, message) {
  setProject(next, { pageId: next.pages[0].id, select: null });
  mode = 'edit';
  lintVisible = true;
  els.lintVisible.checked = true;
  commit(message);
  renderAll();
}

function loadTemplate(id) {
  const tpl = TEMPLATES.find((t) => t.id === id);
  if (!tpl) return;
  if (projectHasContent(project) && !window.confirm('템플릿을 불러오면 지금 프로젝트의 모든 페이지와 위젯이 템플릿으로 바뀝니다. 계속할까요?')) return;
  resetToProject(projectFromTemplate(tpl), `‘${tpl.name}’ 템플릿을 불러왔어요.`);
}

function renderPresetOptions() {
  els.presetSelect.innerHTML = '';
  for (const p of DEVICE_PRESETS) {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.label;
    els.presetSelect.appendChild(opt);
  }
  const custom = document.createElement('option');
  custom.value = 'custom';
  custom.textContent = '직접 설정 (가로·세로·모양)';
  els.presetSelect.appendChild(custom);
}

function syncDeviceControls() {
  const { device } = project;
  const presetId = matchPreset(device);
  els.presetSelect.value = presetId;
  els.customDevice.hidden = presetId !== 'custom';
  els.customW.value = String(device.w);
  els.customH.value = String(device.h);
  els.customShape.value = device.shape;
  els.customBg.value = normalizeHex(device.bg, DEFAULT_BG);
  els.gridSelect.querySelectorAll('option[data-temp]').forEach((o) => o.remove());
  if (![...els.gridSelect.options].some((o) => o.value === String(device.grid))) {
    const opt = document.createElement('option');
    opt.value = String(device.grid);
    opt.textContent = `${device.grid}px · 직접 설정`;
    opt.dataset.temp = '1';
    els.gridSelect.appendChild(opt);
  }
  els.gridSelect.value = String(device.grid);
  els.deviceCaption.textContent = deviceCaption(device);
  els.stageWrap.classList.toggle('is-round', device.shape === 'round');
  els.bezel.style.aspectRatio = `${device.w} / ${device.h}`;
  els.deviceError.textContent = '';
}

function applyDevicePatch(patch, message) {
  const result = applyDevice(project, patch);
  if (!result.ok) {
    els.deviceError.textContent = result.errors.join(' ');
    return false;
  }
  project = result.project;
  if (selectedId && !currentPage().widgets.some((w) => w.id === selectedId)) selectedId = null;
  drag = null;
  pressedId = null;
  commit(message);
  renderAll();
  return true;
}

function onPresetChange() {
  const id = els.presetSelect.value;
  if (id === 'custom') {
    syncDeviceControls();
    els.presetSelect.value = 'custom';
    els.customDevice.hidden = false;
    els.customW.focus({ preventScroll: true });
    return;
  }
  const preset = DEVICE_PRESETS.find((p) => p.id === id);
  if (!preset) return;
  const shapeText = preset.shape === 'round' ? ' 원형' : '';
  applyDevicePatch({ w: preset.w, h: preset.h, shape: preset.shape }, `${preset.w} × ${preset.h}${shapeText} 화면으로 바꿨어요.`);
}

function onApplyCustomDevice() {
  const w = Number(els.customW.value);
  const h = Number(els.customH.value);
  const shape = els.customShape.value;
  const bg = els.customBg.value;
  if (!els.customW.value.trim() || !els.customH.value.trim()) {
    els.deviceError.textContent = '가로와 세로 크기를 모두 입력해 주세요.';
    return;
  }
  applyDevicePatch({ w, h, shape, bg }, '사용자 해상도를 적용했어요.');
}

// ---------- editing helpers ----------

function patchSelected(patch, { redrawInspector = false } = {}) {
  const w = selectedWidget();
  if (!w) return null;
  setWidgets(updateWidget(currentPage().widgets, w.id, patch, project.device, project.device.grid));
  commit();
  drawStage();
  renderLint();
  if (redrawInspector) renderInspector();
  else syncInspectorGeometry();
  return selectedWidget();
}

function deleteSelected() {
  const w = selectedWidget();
  if (!w) return;
  setWidgets(removeWidget(currentPage().widgets, w.id));
  selectedId = null;
  delete previewValues[w.id];
  commit();
  drawStage();
  renderInspector();
  renderLint();
  toast('위젯을 삭제했어요.');
}

function duplicateSelected() {
  const w = selectedWidget();
  if (!w) return;
  setWidgets(duplicateWidget(currentPage().widgets, w.id, project.device, project.device.grid));
  const widgets = currentPage().widgets;
  selectedId = widgets[widgets.length - 1].id;
  commit();
  drawStage();
  renderInspector();
  renderLint();
  toast('위젯을 복제했어요.');
}

function moveSelected(direction) {
  const w = selectedWidget();
  if (!w) return;
  const before = currentPage().widgets.findIndex((x) => x.id === w.id);
  setWidgets(moveWidget(currentPage().widgets, w.id, direction));
  const after = currentPage().widgets.findIndex((x) => x.id === w.id);
  if (before === after) {
    toast(direction === 'forward' ? '이미 맨 앞에 있어요.' : '이미 맨 뒤에 있어요.');
    return;
  }
  commit();
  drawStage();
  renderLint();
}

function onGeometryChange() {
  const w = selectedWidget();
  if (!w) return;
  const fields = { x: els.inspX, y: els.inspY, w: els.inspW, h: els.inspH };
  const patch = {};
  for (const [key, el] of Object.entries(fields)) {
    const raw = el.value.trim();
    if (raw === '' || !Number.isFinite(Number(raw))) {
      els.inspGeoError.textContent = '위치와 크기는 숫자로 입력해 주세요.';
      syncInspectorGeometry();
      return;
    }
    patch[key] = Number(raw);
  }
  const { device } = project;
  patch.w = clamp(patch.w, MIN_WIDGET, Math.max(MIN_WIDGET, device.w - w.x));
  patch.h = clamp(patch.h, MIN_WIDGET, Math.max(MIN_WIDGET, device.h - w.y));
  let next = updateWidget(currentPage().widgets, w.id, patch, device, device.grid);
  next = fitWidgetInDevice(next, w.id, device);
  const snapped = next.find((x) => x.id === w.id);
  els.inspGeoError.textContent = '';
  setWidgets(next);
  commit();
  drawStage();
  renderLint();
  syncInspectorGeometry();
  const wanted = { x: patch.x, y: patch.y, w: patch.w, h: patch.h };
  const adjusted = ['x', 'y', 'w', 'h'].some((k) => Math.round(wanted[k]) !== snapped[k]);
  if (adjusted) toast(`격자 ${device.grid}px와 화면 안쪽에 맞춰 위치·크기를 조정했어요.`);
}

function setMode(next) {
  if (mode === next) return;
  mode = next;
  drag = null;
  pressedId = null;
  renderModeButtons();
  drawStage();
  renderLint();
  if (mode === 'edit') renderInspector();
}

function renderAll() {
  renderModeButtons();
  syncDeviceControls();
  renderPages();
  renderInspector();
  renderLint();
  drawStage();
}

// ---------- canvas interaction ----------

function eventPoint(evt) {
  const rect = els.stage.getBoundingClientRect();
  const { device } = project;
  return {
    x: ((evt.clientX - rect.left) / Math.max(1, rect.width)) * device.w,
    y: ((evt.clientY - rect.top) / Math.max(1, rect.height)) * device.h,
  };
}

function hitTest(widgets, pt) {
  for (let i = widgets.length - 1; i >= 0; i -= 1) {
    const w = widgets[i];
    if (pt.x >= w.x && pt.x <= w.x + w.w && pt.y >= w.y && pt.y <= w.y + w.h) return w;
  }
  return null;
}

function inResizeZone(widget, pt) {
  return pt.x >= widget.x + widget.w - 16 && pt.x <= widget.x + widget.w + 8 && pt.y >= widget.y + widget.h - 16 && pt.y <= widget.y + widget.h + 8;
}

function capturePointer(evt) {
  try {
    els.stage.setPointerCapture(evt.pointerId);
  } catch {
    // 포인터 캡처를 지원하지 않는 환경에서도 동작은 계속된다.
  }
}

function handlePreviewDown(evt, page, pt) {
  const hit = hitTest(page.widgets, pt);
  if (!hit) return;
  if (hit.type === 'toggle') {
    const current = Object.prototype.hasOwnProperty.call(previewValues, hit.id) ? previewValues[hit.id] : hit.value;
    previewValues = { ...previewValues, [hit.id]: !current };
    drawStage();
    return;
  }
  if (hit.type === 'button') {
    pressedId = hit.id;
    drawStage();
    drag = { kind: 'preview-button', id: hit.id, text: hit.text || '버튼' };
    capturePointer(evt);
    return;
  }
  if (hit.type === 'slider') {
    const layout = widgetTextLayout(hit);
    const ratio = clamp((pt.x - (hit.x + layout.track.x)) / layout.track.w, 0, 1);
    previewValues = { ...previewValues, [hit.id]: Math.round(ratio * 100) };
    drawStage();
    drag = { kind: 'preview-slider', id: hit.id };
    capturePointer(evt);
    return;
  }
  toast('이 위젯은 미리보기에서 조작할 수 없어요. 편집 모드에서 옮기거나 꾸밀 수 있어요.');
}

function onPointerDown(evt) {
  if (evt.pointerType === 'mouse' && evt.button !== 0) return;
  evt.preventDefault();
  els.stage.focus({ preventScroll: true });
  const page = currentPage();
  const pt = eventPoint(evt);
  if (mode === 'preview') {
    handlePreviewDown(evt, page, pt);
    return;
  }
  const selected = selectedWidget();
  if (selected && inResizeZone(selected, pt)) {
    drag = { kind: 'resize', id: selected.id, start: pt, orig: { ...selected }, moved: false };
    capturePointer(evt);
    return;
  }
  const hit = hitTest(page.widgets, pt);
  if (!hit) {
    if (selectedId) {
      selectedId = null;
      drawStage();
      renderInspector();
      renderLint();
    }
    return;
  }
  if (hit.id !== selectedId) {
    selectedId = hit.id;
    renderInspector();
  }
  els.stage.style.cursor = 'grabbing';
  drag = { kind: 'move', id: hit.id, start: pt, orig: { ...hit }, moved: false };
  capturePointer(evt);
  drawStage();
  renderLint();
}

function updateCursor(evt) {
  const page = currentPage();
  if (mode === 'preview') {
    const hit = hitTest(page.widgets, eventPoint(evt));
    els.stage.style.cursor = hit && ['button', 'toggle', 'slider'].includes(hit.type) ? 'pointer' : 'default';
    return;
  }
  const pt = eventPoint(evt);
  const selected = selectedWidget();
  if (selected && inResizeZone(selected, pt)) els.stage.style.cursor = 'nwse-resize';
  else els.stage.style.cursor = hitTest(page.widgets, pt) ? 'grab' : 'default';
}

function onPointerMove(evt) {
  if (!drag) {
    updateCursor(evt);
    return;
  }
  const pt = eventPoint(evt);
  const page = currentPage();
  const { device } = project;
  const grid = device.grid;
  if (drag.kind === 'preview-slider') {
    const target = page.widgets.find((w) => w.id === drag.id);
    if (!target) return;
    const layout = widgetTextLayout(target);
    if (!layout.track) return;
    const ratio = clamp((pt.x - (target.x + layout.track.x)) / layout.track.w, 0, 1);
    previewValues = { ...previewValues, [target.id]: Math.round(ratio * 100) };
    drawStage();
    return;
  }
  if (drag.kind !== 'move' && drag.kind !== 'resize') return;
  const orig = drag.orig;
  const dx = pt.x - drag.start.x;
  const dy = pt.y - drag.start.y;
  if (Math.abs(dx) + Math.abs(dy) > 0.01) drag.moved = true;
  let patch;
  if (drag.kind === 'move') {
    patch = { x: orig.x + dx, y: orig.y + dy };
  } else {
    patch = {
      w: clamp(orig.w + dx, MIN_WIDGET, Math.max(MIN_WIDGET, device.w - orig.x)),
      h: clamp(orig.h + dy, MIN_WIDGET, Math.max(MIN_WIDGET, device.h - orig.y)),
    };
  }
  let next = updateWidget(page.widgets, drag.id, patch, device, grid);
  if (drag.kind === 'resize') next = fitWidgetInDevice(next, drag.id, device);
  setWidgets(next);
  drawStage();
}

function onPointerUp(evt) {
  if (!drag) return;
  const d = drag;
  drag = null;
  try {
    if (els.stage.hasPointerCapture(evt.pointerId)) els.stage.releasePointerCapture(evt.pointerId);
  } catch {
    // 이미 해제된 캡처는 무시한다.
  }
  if (d.kind === 'preview-button') {
    pressedId = null;
    drawStage();
    toast(`‘${d.text}’ 버튼을 눌렀어요. (미리보기)`);
    return;
  }
  if (d.kind === 'preview-slider') {
    drawStage();
    return;
  }
  syncInspectorGeometry();
  commit();
  drawStage();
  renderLint();
}

function onStageKeyDown(evt) {
  if (mode !== 'edit') return;
  if (evt.key === 'Escape') {
    if (selectedId) {
      selectedId = null;
      drawStage();
      renderInspector();
      renderLint();
    }
    return;
  }
  const w = selectedWidget();
  if (!w) return;
  if (evt.key === 'Delete' || evt.key === 'Backspace') {
    evt.preventDefault();
    deleteSelected();
    return;
  }
  const step = evt.shiftKey ? project.device.grid * 2 : project.device.grid;
  const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
  const delta = moves[evt.key];
  if (!delta) return;
  evt.preventDefault();
  patchSelected({ x: w.x + delta[0], y: w.y + delta[1] });
}

// ---------- inspector listeners ----------

function wireInspector() {
  els.inspText.addEventListener('input', () => {
    const w = selectedWidget();
    if (!w) return;
    const value = els.inspText.value.slice(0, MAX_TEXT);
    els.inspTextError.textContent = value.trim() === '' ? '글자를 비우면 위젯에 아무 글자도 표시되지 않아요.' : '';
    if (value !== w.text) patchSelected({ text: value });
  });

  els.inspUnit.addEventListener('input', () => {
    const w = selectedWidget();
    if (!w) return;
    const value = els.inspUnit.value.slice(0, MAX_UNIT);
    if (value !== w.unit) patchSelected({ unit: value });
  });

  els.inspFont.addEventListener('change', () => {
    const w = selectedWidget();
    if (!w) return;
    const raw = els.inspFont.value.trim();
    const n = Number(raw);
    if (raw === '' || !Number.isFinite(n)) {
      els.inspFont.value = String(w.fontSize);
      toast('글자 크기는 숫자로 입력해 주세요.');
      return;
    }
    const next = clamp(Math.round(n), MIN_FONT_SIZE, MAX_FONT_SIZE);
    els.inspFont.value = String(next);
    if (next !== n) toast(`글자 크기는 ${MIN_FONT_SIZE}~${MAX_FONT_SIZE}px로 맞췄어요.`);
    if (next !== w.fontSize) patchSelected({ fontSize: next });
  });

  els.inspFg.addEventListener('input', () => patchSelected({ fg: els.inspFg.value }));
  els.inspBg.addEventListener('input', () => patchSelected({ bg: els.inspBg.value }));
  els.inspAccent.addEventListener('input', () => patchSelected({ accent: els.inspAccent.value }));

  els.inspValue.addEventListener('input', () => {
    const w = selectedWidget();
    if (!w) return;
    const raw = els.inspValue.value.trim();
    if (raw === '') return;
    const n = Number(raw);
    if (!Number.isFinite(n)) return;
    const value = w.type === 'sensor' ? n : clamp(n, 0, 100);
    if (value !== w.value) patchSelected({ value });
  });

  els.inspValue.addEventListener('change', () => {
    const w = selectedWidget();
    if (!w) return;
    const raw = els.inspValue.value.trim();
    const n = Number(raw);
    if (raw === '' || !Number.isFinite(n)) {
      els.inspValue.value = String(w.value);
      toast('표시 값은 숫자로 입력해 주세요.');
      return;
    }
    const value = w.type === 'sensor' ? n : clamp(n, 0, 100);
    if (value !== n) toast('표시 값은 0~100 사이로 맞췄어요.');
    if (value !== w.value) patchSelected({ value });
    els.inspValue.value = String((selectedWidget() || w).value);
  });

  els.inspToggle.addEventListener('change', () => {
    const w = selectedWidget();
    if (!w || w.type !== 'toggle') return;
    patchSelected({ value: els.inspToggle.checked });
  });

  for (const el of [els.inspX, els.inspY, els.inspW, els.inspH]) {
    el.addEventListener('change', onGeometryChange);
  }

  els.btnForward.addEventListener('click', () => moveSelected('forward'));
  els.btnBackward.addEventListener('click', () => moveSelected('backward'));
  els.btnDuplicate.addEventListener('click', duplicateSelected);
  els.btnDelete.addEventListener('click', deleteSelected);
}

// ---------- pages & device listeners ----------

function wirePages() {
  els.addPage.addEventListener('click', () => {
    project = addPage(project);
    const page = project.pages[project.pages.length - 1];
    currentPageId = page.id;
    selectedId = null;
    previewValues = {};
    pressedId = null;
    drag = null;
    commit(`‘${page.name}’ 페이지를 추가했어요.`);
    renderAll();
  });

  els.deletePage.addEventListener('click', () => {
    if (project.pages.length <= 1) return;
    const page = currentPage();
    if (!window.confirm(`‘${page.name}’ 페이지와 위젯을 삭제할까요? 되돌릴 수 없어요.`)) return;
    const index = project.pages.findIndex((p) => p.id === page.id);
    project = removePage(project, page.id);
    currentPageId = project.pages[Math.min(index, project.pages.length - 1)].id;
    selectedId = null;
    previewValues = {};
    pressedId = null;
    drag = null;
    commit('페이지를 삭제했어요.');
    renderAll();
  });

  els.pageName.addEventListener('change', () => {
    const page = currentPage();
    const clean = els.pageName.value.trim().slice(0, 30);
    if (!clean) {
      els.pageError.textContent = '페이지 이름을 입력해 주세요.';
      els.pageName.value = page.name;
      return;
    }
    if (clean === page.name) {
      els.pageName.value = clean;
      els.pageError.textContent = '';
      return;
    }
    project = renamePage(project, page.id, clean);
    commit(`페이지 이름을 ‘${clean}’(으)로 바꿨어요.`);
    renderPages();
    drawStage();
  });
}

function wireDevice() {
  els.presetSelect.addEventListener('change', onPresetChange);
  els.applyDevice.addEventListener('click', onApplyCustomDevice);
  for (const el of [els.customW, els.customH, els.customShape, els.customBg]) {
    el.addEventListener('keydown', (evt) => {
      if (evt.key === 'Enter') {
        evt.preventDefault();
        onApplyCustomDevice();
      }
    });
  }
  els.gridSelect.addEventListener('change', () => {
    const grid = Number(els.gridSelect.value);
    applyDevicePatch({ grid }, `격자를 ${grid}px로 바꿨어요.`);
  });
}

// ---------- JSON, PNG, new project ----------

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function safeFileName(name) {
  const cleaned = String(name || '').replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
  return cleaned || 'page';
}

function openJsonDialog() {
  els.jsonText.value = serializeProject(project);
  els.jsonError.textContent = '';
  if (typeof els.jsonDialog.showModal === 'function') {
    if (!els.jsonDialog.open) els.jsonDialog.showModal();
  } else {
    els.jsonDialog.setAttribute('open', '');
  }
}

function closeJsonDialog() {
  if (typeof els.jsonDialog.close === 'function') {
    if (els.jsonDialog.open) els.jsonDialog.close();
  } else {
    els.jsonDialog.removeAttribute('open');
  }
}

function importJsonText(text) {
  try {
    const next = parseProjectJSON(text);
    setProject(next, { pageId: next.pages[0].id, select: null });
    mode = 'edit';
    renderAll();
    return true;
  } catch (err) {
    els.jsonError.textContent = err && err.message ? err.message : 'JSON을 불러오지 못했어요.';
    return false;
  }
}

function wireData() {
  els.btnJson.addEventListener('click', openJsonDialog);
  els.jsonClose.addEventListener('click', closeJsonDialog);
  els.jsonImport.addEventListener('click', () => {
    els.jsonError.textContent = '';
    if (importJsonText(els.jsonText.value)) {
      persist();
      closeJsonDialog();
      toast('JSON을 불러왔어요. 새 프로젝트로 열었어요.');
    }
  });

  els.jsonCopy.addEventListener('click', async () => {
    els.jsonError.textContent = '';
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(els.jsonText.value);
        toast('JSON을 클립보드에 복사했어요.');
        return;
      }
    } catch {
      // 클립보드 권한이 없으면 아래에서 직접 선택 방식으로 다시 시도한다.
    }
    try {
      els.jsonText.focus();
      els.jsonText.select();
      if (typeof document.execCommand === 'function' && document.execCommand('copy')) {
        toast('JSON을 클립보드에 복사했어요.');
        return;
      }
    } catch {
      // 직접 선택 복사도 막히면 안내 문구를 보여 준다.
    }
    els.jsonError.textContent = '브라우저가 클립보드 복사를 막았어요. 텍스트를 길게 눌러 직접 복사해 주세요.';
  });

  els.jsonDownload.addEventListener('click', () => {
    try {
      const blob = new Blob([els.jsonText.value], { type: 'application/json' });
      downloadBlob(blob, `mini-panel-layout-${safeFileName(currentPage().name)}.json`);
      toast('JSON 파일을 내려받았어요.');
    } catch {
      els.jsonError.textContent = 'JSON 파일을 만들지 못했어요. 텍스트를 직접 복사해 주세요.';
    }
  });

  els.jsonFile.addEventListener('change', async () => {
    const file = els.jsonFile.files && els.jsonFile.files[0];
    if (!file) return;
    els.jsonError.textContent = '';
    if (file.size > 1000000) {
      els.jsonError.textContent = 'JSON 파일이 너무 커요. 1MB 이하 파일을 골라 주세요.';
      els.jsonFile.value = '';
      return;
    }
    try {
      const text = await file.text();
      els.jsonText.value = text;
      if (importJsonText(text)) {
        persist();
        closeJsonDialog();
        toast('JSON 파일을 불러왔어요. 새 프로젝트로 열었어요.');
      }
    } catch {
      els.jsonError.textContent = '파일을 읽지 못했어요. UTF-8로 저장된 JSON 파일인지 확인해 주세요.';
    } finally {
      els.jsonFile.value = '';
    }
  });

  els.btnPng.addEventListener('click', () => {
    try {
      const page = currentPage();
      const canvas = renderMockupCanvas(project, page, { previewValues: mode === 'preview' ? previewValues : {} });
      canvas.toBlob((blob) => {
        if (!blob) {
          toast('PNG 이미지를 만들지 못했어요. 다시 시도해 주세요.');
          return;
        }
        const name = `mini-panel-${project.device.w}x${project.device.h}-${safeFileName(page.name)}.png`;
        downloadBlob(blob, name);
        toast('PNG 미리보기를 내려받았어요.');
      }, 'image/png');
    } catch {
      toast('PNG 이미지를 만들지 못했어요. 다시 시도해 주세요.');
    }
  });

  els.btnNew.addEventListener('click', () => {
    if (projectHasContent(project) && !window.confirm('모든 페이지와 위젯을 지우고 빈 프로젝트로 시작할까요? 되돌릴 수 없어요.')) return;
    resetToProject(createProject(), '빈 프로젝트로 시작했어요.');
  });
}

// ---------- boot ----------

function init() {
  buildPalette();
  buildTemplates();
  renderPresetOptions();
  wireInspector();
  wirePages();
  wireDevice();
  wireData();

  els.modeEdit.addEventListener('click', () => setMode('edit'));
  els.modePreview.addEventListener('click', () => setMode('preview'));
  els.lintVisible.addEventListener('change', () => {
    lintVisible = els.lintVisible.checked;
    drawStage();
  });

  els.stage.addEventListener('pointerdown', onPointerDown);
  els.stage.addEventListener('pointermove', onPointerMove);
  els.stage.addEventListener('pointerup', onPointerUp);
  els.stage.addEventListener('pointercancel', onPointerUp);
  els.stage.addEventListener('keydown', onStageKeyDown);

  renderAll();
}

init();
