import {
  STORAGE_KEY, TEMPLATES, MIN_WIDTH, MAX_WIDTH, addLine, addStation, addStationToLine,
  buildExportLayout, createDefaultStore, createProject, deepClone, escapeXml, makeId,
  moveStation, moveStationInLine, parseStore, removeLine, removeStation, removeStationFromLine,
  renameStation, renderMapInner, renderMapSvg, safeFileName, setInterchange,
  toggleStationInLine, updateLine, validateName, zoomView, projectBounds,
} from './logic.js';

const $ = (id) => document.getElementById(id);

const els = {
  projectSelect: $('project-select'),
  btnNewProject: $('btn-new-project'),
  toolSelect: $('tool-select'),
  toolAdd: $('tool-add'),
  zoomOut: $('zoom-out'),
  zoomIn: $('zoom-in'),
  zoomFit: $('zoom-fit'),
  map: $('map'),
  emptyHint: $('empty-hint'),
  status: $('status'),
  mapTitle: $('map-title'),
  projectName: $('project-name'),
  projectError: $('project-error'),
  btnDuplicate: $('btn-duplicate'),
  btnDeleteProject: $('btn-delete-project'),
  lineSelect: $('line-select'),
  btnAddLine: $('btn-add-line'),
  btnDeleteLine: $('btn-delete-line'),
  lineName: $('line-name'),
  lineError: $('line-error'),
  lineColor: $('line-color'),
  palette: $('palette'),
  lineWidth: $('line-width'),
  lineWidthOut: $('line-width-out'),
  lineStations: $('line-stations'),
  stationCard: $('station-card'),
  stationName: $('station-name'),
  stationError: $('station-error'),
  stationInterchange: $('station-interchange'),
  stationLines: $('station-lines'),
  btnStationToLine: $('btn-station-to-line'),
  btnDeleteStation: $('btn-delete-station'),
  expTitle: $('exp-title'),
  expLegend: $('exp-legend'),
  expCredit: $('exp-credit'),
  btnExportSvg: $('btn-export-svg'),
  btnExportPng: $('btn-export-png'),
  modal: $('modal'),
  btnCloseModal: $('btn-close-modal'),
  templateList: $('template-list'),
};

const state = {
  store: loadStore(),
  view: { x: -100, y: -100, w: 1000, h: 667 },
  tool: 'select',
  selectedStationId: null,
  activeLineId: null,
  drag: null,
  pointers: new Map(),
  pinch: null,
  modalOpen: false,
  confirmDelete: false,
  confirmTimer: null,
  statusTimer: null,
  saveTimer: null,
  exp: { title: true, legend: true, credit: true },
};

function loadStore() {
  let parsed = null;
  try {
    parsed = parseStore(localStorage.getItem(STORAGE_KEY));
  } catch {
    parsed = null;
  }
  return parsed || createDefaultStore(Date.now());
}

function activeProject() {
  return state.store.projects.find((p) => p.id === state.store.activeId) || state.store.projects[0];
}

function activeLine() {
  const p = activeProject();
  return p.lines.find((l) => l.id === state.activeLineId) || p.lines[0] || null;
}

function selectedStation() {
  return activeProject().stations.find((s) => s.id === state.selectedStationId) || null;
}

function ensureSelection() {
  const p = activeProject();
  if (!p.lines.some((l) => l.id === state.activeLineId)) state.activeLineId = p.lines[0]?.id || null;
  if (state.selectedStationId && !p.stations.some((s) => s.id === state.selectedStationId)) {
    state.selectedStationId = null;
    setError(els.stationError, '');
  }
}

function setError(el, message) {
  el.textContent = message || '';
  el.hidden = !message;
}

function showStatus(message, isError = false) {
  clearTimeout(state.statusTimer);
  els.status.textContent = message || '';
  els.status.classList.toggle('error', Boolean(isError));
  els.status.hidden = !message;
  if (message) {
    state.statusTimer = setTimeout(() => {
      els.status.hidden = true;
    }, 3600);
  }
}

function scheduleSave() {
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(saveNow, 250);
}

function saveNow() {
  clearTimeout(state.saveTimer);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.store));
  } catch {
    showStatus('브라우저 저장 공간에 저장하지 못했습니다. 내보내기로 백업하세요.', true);
  }
}

function storeProject(project) {
  state.store = {
    ...state.store,
    projects: state.store.projects.map((p) => (p.id === project.id ? project : p)),
  };
  ensureSelection();
  scheduleSave();
}

function mutate(fn, { canvasOnly = false } = {}) {
  const current = activeProject();
  const next = fn(current);
  if (next !== current) storeProject(next);
  if (canvasOnly) renderCanvas();
  else syncUI();
  return next !== current;
}

function fitView() {
  const p = activeProject();
  const b = projectBounds(p);
  const pad = 100;
  let w = Math.max(b.maxX - b.minX + pad * 2, 480);
  let h = Math.max(b.maxY - b.minY + pad * 2, 320);
  const rect = els.map.getBoundingClientRect();
  const aspect = rect.width > 0 && rect.height > 0 ? rect.width / rect.height : 1.5;
  if (w / h > aspect) h = w / aspect;
  else w = h * aspect;
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  state.view = { x: cx - w / 2, y: cy - h / 2, w, h };
}

function renderCanvas() {
  const p = activeProject();
  const v = state.view;
  els.map.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`);
  els.map.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  els.map.innerHTML = renderMapInner(p, {
    mode: 'screen',
    viewBox: v,
    grid: true,
    selectedStationId: state.selectedStationId,
    activeLineId: state.activeLineId,
  });
  els.emptyHint.hidden = p.stations.length > 0;
}

function setOptions(select, items, selected) {
  const signature = items.map((i) => `${i.value}\u0001${i.label}`).join('\u0002');
  if (select.dataset.sig !== signature) {
    select.innerHTML = items
      .map((i) => `<option value="${escapeXml(i.value)}">${escapeXml(i.label)}</option>`)
      .join('');
    select.dataset.sig = signature;
  }
  if (items.some((i) => i.value === selected)) select.value = selected;
}

function syncUI() {
  ensureSelection();
  const p = activeProject();
  const line = activeLine();
  const station = selectedStation();

  setOptions(
    els.projectSelect,
    state.store.projects.map((proj) => ({ value: proj.id, label: proj.name })),
    p.id,
  );

  if (document.activeElement !== els.mapTitle) els.mapTitle.value = p.title || '';
  if (document.activeElement !== els.projectName) els.projectName.value = p.name;
  els.btnDeleteProject.textContent = state.confirmDelete ? '정말 삭제할까요?' : '삭제';
  els.btnDeleteProject.classList.toggle('armed', state.confirmDelete);

  setOptions(els.lineSelect, p.lines.map((l) => ({ value: l.id, label: l.name })), line?.id || '');
  if (line) {
    if (document.activeElement !== els.lineName) els.lineName.value = line.name;
    if (document.activeElement !== els.lineColor) els.lineColor.value = line.color;
    if (document.activeElement !== els.lineWidth) els.lineWidth.value = String(line.width);
    els.lineWidthOut.textContent = String(line.width);
    els.lineWidth.min = String(MIN_WIDTH);
    els.lineWidth.max = String(MAX_WIDTH);
  }
  for (const btn of els.palette.querySelectorAll('.swatch-btn')) {
    btn.setAttribute('aria-pressed', String(Boolean(line && btn.dataset.color === line.color)));
  }

  if (line) {
    const byId = new Map(p.stations.map((s) => [s.id, s]));
    const rows = line.stationIds.map((sid, index) => {
      const st = byId.get(sid);
      if (!st) return '';
      const name = escapeXml(st.name);
      return `<li class="station-row" data-index="${index}">
        <span class="dot" style="background:${escapeXml(line.color)}"></span>
        <button type="button" class="row-name link-btn" data-action="select" aria-label="${name} 역 선택">${name}</button>
        <button type="button" class="btn tiny" data-action="up" aria-label="${name} 위로 옮기기" ${index === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" class="btn tiny danger-text" data-action="remove" aria-label="${name} 이 노선에서 빼기">✕</button>
      </li>`;
    }).join('');
    els.lineStations.innerHTML = rows || '<li class="empty">이 노선에 아직 정차역이 없습니다. 역을 선택해 추가하거나 \'역 추가\' 도구로 지도를 눌러 보세요.</li>';
  } else {
    els.lineStations.innerHTML = '';
  }

  els.stationCard.hidden = !station;
  if (station) {
    if (document.activeElement !== els.stationName) els.stationName.value = station.name;
    els.stationInterchange.checked = Boolean(station.interchange);
    els.stationLines.innerHTML = p.lines.map((l) => {
      const checked = l.stationIds.includes(station.id);
      return `<label class="check line-check" data-line-id="${escapeXml(l.id)}">
        <input type="checkbox" data-line-id="${escapeXml(l.id)}" ${checked ? 'checked' : ''}>
        <span class="swatch" style="background:${escapeXml(l.color)}"></span>
        <span>${escapeXml(l.name)}</span>
      </label>`;
    }).join('');
    const already = Boolean(line && line.stationIds.includes(station.id));
    els.btnStationToLine.disabled = already || !line;
    els.btnStationToLine.textContent = already ? '이미 이 노선에 있음' : '현재 노선 끝에 추가';
    els.stationCard.dataset.stationId = station.id;
  } else {
    els.stationCard.dataset.stationId = '';
  }

  const selectActive = state.tool === 'select';
  els.toolSelect.setAttribute('aria-pressed', String(selectActive));
  els.toolAdd.setAttribute('aria-pressed', String(!selectActive));

  renderCanvas();
}

function exportOptions() {
  return { showTitle: state.exp.title, showLegend: state.exp.legend, showCredit: state.exp.credit };
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function clientToWorld(clientX, clientY) {
  const svg = els.map;
  const ctm = svg.getScreenCTM();
  if (!ctm) return { x: 0, y: 0 };
  const pt = svg.createSVGPoint();
  pt.x = clientX;
  pt.y = clientY;
  const out = pt.matrixTransform(ctm.inverse());
  return { x: out.x, y: out.y };
}

function zoomTo(factor, anchor = null) {
  state.view = zoomView(state.view, factor, anchor);
  renderCanvas();
}

function onWheel(e) {
  e.preventDefault();
  const anchor = clientToWorld(e.clientX, e.clientY);
  const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
  zoomTo(factor, anchor);
}

function beginPinch() {
  const points = [...state.pointers.values()];
  if (points.length < 2) return;
  const [a, b] = points;
  const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  state.pinch = {
    dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    center,
    worldCenter: clientToWorld(center.x, center.y),
    viewStart: { ...state.view },
  };
}

function updatePinch() {
  const pinch = state.pinch;
  const points = [...state.pointers.values()];
  if (!pinch || points.length < 2) return;
  const [a, b] = points;
  const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  const factor = dist / pinch.dist;
  let view = zoomView(pinch.viewStart, factor, pinch.worldCenter);
  const rect = els.map.getBoundingClientRect();
  const svgW = rect.width || 1;
  const svgH = rect.height || 1;
  const scale = Math.max(view.w / svgW, view.h / svgH);
  view = {
    ...view,
    x: view.x - (center.x - pinch.center.x) * scale,
    y: view.y - (center.y - pinch.center.y) * scale,
  };
  state.view = view;
  renderCanvas();
}

function onPointerDown(e) {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  try {
    els.map.setPointerCapture(e.pointerId);
  } catch {
    /* pointer capture is best-effort */
  }
  state.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (state.pointers.size === 2) {
    state.drag = null;
    beginPinch();
    return;
  }
  if (state.pointers.size > 2) return;
  const world = clientToWorld(e.clientX, e.clientY);
  const stationEl = e.target && e.target.closest ? e.target.closest('[data-station-id]') : null;
  if (stationEl) {
    const id = stationEl.getAttribute('data-station-id');
    const station = activeProject().stations.find((s) => s.id === id);
    if (!station) return;
    state.selectedStationId = id;
    setError(els.stationError, '');
    state.drag = {
      type: 'station',
      id,
      startClient: { x: e.clientX, y: e.clientY },
      startWorld: world,
      orig: { x: station.x, y: station.y },
      moved: false,
    };
    syncUI();
    return;
  }
  state.drag = {
    type: 'pan',
    startClient: { x: e.clientX, y: e.clientY },
    startWorld: world,
    viewStart: { ...state.view },
    moved: false,
  };
}

function onPointerMove(e) {
  if (!state.pointers.has(e.pointerId)) return;
  state.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (state.pointers.size >= 2 && state.pinch) {
    updatePinch();
    return;
  }
  const drag = state.drag;
  if (!drag) return;
  const movedPx = Math.hypot(e.clientX - drag.startClient.x, e.clientY - drag.startClient.y);
  if (!drag.moved && movedPx < 5) return;
  drag.moved = true;
  if (drag.type === 'station') {
    const world = clientToWorld(e.clientX, e.clientY);
    const nx = drag.orig.x + (world.x - drag.startWorld.x);
    const ny = drag.orig.y + (world.y - drag.startWorld.y);
    const current = activeProject();
    const next = moveStation(current, drag.id, nx, ny);
    if (next !== current) {
      storeProject(next);
      renderCanvas();
    }
  } else if (drag.type === 'pan') {
    const world = clientToWorld(e.clientX, e.clientY);
    state.view = {
      ...drag.viewStart,
      x: drag.viewStart.x - (world.x - drag.startWorld.x),
      y: drag.viewStart.y - (world.y - drag.startWorld.y),
    };
    renderCanvas();
  }
}

function onPointerUp(e) {
  if (!state.pointers.has(e.pointerId)) return;
  state.pointers.delete(e.pointerId);
  try {
    els.map.releasePointerCapture(e.pointerId);
  } catch {
    /* ignore */
  }
  if (state.pointers.size < 2) state.pinch = null;
  if (state.pointers.size > 0) {
    state.drag = null;
    return;
  }
  const drag = state.drag;
  state.drag = null;
  if (!drag) return;
  if (drag.type === 'pan' && !drag.moved) {
    if (state.tool === 'add') {
      addStationAt(drag.startWorld);
    } else if (state.selectedStationId) {
      state.selectedStationId = null;
      setError(els.stationError, '');
      syncUI();
    }
  } else if (drag.type === 'station' && drag.moved) {
    syncUI();
  }
}

function addStationAt(world) {
  let p = activeProject();
  let lineId = state.activeLineId;
  if (!p.lines.some((l) => l.id === lineId)) {
    p = addLine(p);
    lineId = p.lines[p.lines.length - 1].id;
    state.activeLineId = lineId;
  }
  const next = addStation(p, { x: world.x, y: world.y, lineId });
  const added = next.stations[next.stations.length - 1];
  storeProject(next);
  state.selectedStationId = added.id;
  setError(els.stationError, '');
  syncUI();
  showStatus(`${added.name} 역을 추가했습니다. 아래에서 이름을 바꿀 수 있습니다.`);
}

function setTool(tool) {
  state.tool = tool === 'add' ? 'add' : 'select';
  syncUI();
}

function openModal() {
  state.modalOpen = true;
  els.modal.hidden = false;
  const first = els.templateList.querySelector('button');
  if (first) first.focus();
}

function closeModal() {
  if (!state.modalOpen) return;
  state.modalOpen = false;
  els.modal.hidden = true;
  els.btnNewProject.focus();
}

function createFromTemplate(templateId) {
  const spec = TEMPLATES.find((t) => t.id === templateId) || TEMPLATES[0];
  const usedIds = state.store.projects.map((p) => p.id);
  const usedNames = new Set(state.store.projects.map((p) => p.name));
  let name = spec.projectName;
  let n = 2;
  while (usedNames.has(name)) {
    name = `${spec.projectName} ${n}`;
    n += 1;
  }
  const project = createProject({ id: makeId('p', usedIds), template: spec.id, name, now: Date.now() });
  state.store = { ...state.store, activeId: project.id, projects: [...state.store.projects, project] };
  state.selectedStationId = null;
  state.activeLineId = project.lines[0]?.id || null;
  state.tool = 'select';
  state.confirmDelete = false;
  closeModal();
  saveNow();
  fitView();
  syncUI();
  showStatus(`${project.name} 프로젝트를 만들었습니다.`);
}

function duplicateProject() {
  const p = activeProject();
  const usedIds = state.store.projects.map((x) => x.id);
  let name = `${p.name} 복사본`.slice(0, 40);
  let n = 2;
  while (state.store.projects.some((x) => x.name === name)) {
    name = `${p.name} 복사본 ${n}`.slice(0, 40);
    n += 1;
  }
  const copy = { ...deepClone(p), id: makeId('p', usedIds), name, updatedAt: Date.now() };
  const index = state.store.projects.findIndex((x) => x.id === p.id);
  const projects = [...state.store.projects];
  projects.splice(index + 1, 0, copy);
  state.store = { ...state.store, activeId: copy.id, projects };
  state.selectedStationId = null;
  state.activeLineId = copy.lines[0]?.id || null;
  state.tool = 'select';
  state.confirmDelete = false;
  saveNow();
  fitView();
  syncUI();
  showStatus('프로젝트를 복제했습니다.');
}

function deleteProject() {
  const p = activeProject();
  if (state.store.projects.length <= 1) {
    state.confirmDelete = false;
    showStatus('마지막 프로젝트는 삭제할 수 없습니다. 새 프로젝트를 먼저 만드세요.', true);
    syncUI();
    return;
  }
  if (!state.confirmDelete) {
    state.confirmDelete = true;
    clearTimeout(state.confirmTimer);
    state.confirmTimer = setTimeout(() => {
      state.confirmDelete = false;
      syncUI();
    }, 4000);
    syncUI();
    showStatus('한 번 더 누르면 이 프로젝트를 삭제합니다.');
    return;
  }
  clearTimeout(state.confirmTimer);
  state.confirmDelete = false;
  const index = state.store.projects.findIndex((x) => x.id === p.id);
  const remaining = state.store.projects.filter((x) => x.id !== p.id);
  if (remaining.length === 0) {
    syncUI();
    return;
  }
  const next = remaining[Math.min(index, remaining.length - 1)];
  state.store = { ...state.store, activeId: next.id, projects: remaining };
  state.selectedStationId = null;
  state.activeLineId = next.lines[0]?.id || null;
  state.tool = 'select';
  saveNow();
  fitView();
  syncUI();
  showStatus(`${p.name} 프로젝트를 삭제했습니다.`);
}

function exportSvg() {
  try {
    const p = activeProject();
    const svg = renderMapSvg(p, exportOptions());
    downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${safeFileName(p.name)}.svg`);
    showStatus('SVG 파일을 내려받았습니다.');
  } catch {
    showStatus('SVG 내보내기에 실패했습니다.', true);
  }
}

async function exportPng() {
  const p = activeProject();
  const opts = exportOptions();
  const layout = buildExportLayout(p, opts);
  const ratio = 2;
  const width = Math.max(1, Math.round(layout.viewBox.w * ratio));
  const height = Math.max(1, Math.round(layout.viewBox.h * ratio));
  const svg = renderMapSvg(p, { ...opts, pixelRatio: ratio });
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    img.decoding = 'sync';
    await new Promise((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('SVG를 이미지로 바꾸지 못했습니다.'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('캔버스를 만들지 못했습니다.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG를 만들지 못했습니다.'))), 'image/png');
    });
    downloadBlob(blob, `${safeFileName(p.name)}.png`);
    showStatus('PNG 파일을 내려받았습니다.');
  } catch (err) {
    showStatus(err && err.message ? err.message : 'PNG 내보내기에 실패했습니다.', true);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function bindEvents() {
  els.map.addEventListener('pointerdown', onPointerDown);
  els.map.addEventListener('pointermove', onPointerMove);
  els.map.addEventListener('pointerup', onPointerUp);
  els.map.addEventListener('pointercancel', onPointerUp);
  els.map.addEventListener('wheel', onWheel, { passive: false });
  els.map.addEventListener('contextmenu', (e) => e.preventDefault());

  els.projectSelect.addEventListener('change', () => {
    const p = state.store.projects.find((x) => x.id === els.projectSelect.value);
    if (!p) return;
    state.store = { ...state.store, activeId: p.id };
    state.selectedStationId = null;
    state.activeLineId = p.lines[0]?.id || null;
    state.tool = 'select';
    state.confirmDelete = false;
    saveNow();
    fitView();
    syncUI();
    showStatus(`${p.name} 프로젝트를 열었습니다.`);
  });

  els.btnNewProject.addEventListener('click', openModal);
  els.btnCloseModal.addEventListener('click', closeModal);
  els.modal.addEventListener('click', (e) => {
    if (e.target === els.modal) closeModal();
  });
  els.templateList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-template]');
    if (btn) createFromTemplate(btn.dataset.template);
  });

  els.btnDuplicate.addEventListener('click', duplicateProject);
  els.btnDeleteProject.addEventListener('click', deleteProject);

  els.toolSelect.addEventListener('click', () => setTool('select'));
  els.toolAdd.addEventListener('click', () => {
    setTool('add');
    showStatus("역 추가 모드입니다. 지도에서 역을 놓을 위치를 누르세요.");
  });
  els.zoomOut.addEventListener('click', () => zoomTo(1 / 1.25));
  els.zoomIn.addEventListener('click', () => zoomTo(1.25));
  els.zoomFit.addEventListener('click', () => {
    fitView();
    renderCanvas();
  });

  els.mapTitle.addEventListener('input', () => {
    const value = els.mapTitle.value.slice(0, 60);
    mutate((p) => (p.title === value ? p : { ...p, title: value }), { canvasOnly: true });
  });
  els.mapTitle.addEventListener('blur', () => {
    const p = activeProject();
    const trimmed = els.mapTitle.value.trim();
    if (trimmed !== p.title) storeProject({ ...p, title: trimmed });
    els.mapTitle.value = trimmed;
  });

  els.projectName.addEventListener('input', () => {
    const checked = validateName(els.projectName.value, { label: '프로젝트 이름', max: 40 });
    if (!checked.ok) {
      setError(els.projectError, checked.error);
      return;
    }
    setError(els.projectError, '');
    const p = activeProject();
    if (p.name !== checked.value) {
      storeProject({ ...p, name: checked.value });
      syncUI();
    }
  });
  els.projectName.addEventListener('blur', () => {
    const p = activeProject();
    setError(els.projectError, '');
    els.projectName.value = p.name;
  });

  els.lineSelect.addEventListener('change', () => {
    state.activeLineId = els.lineSelect.value;
    setError(els.lineError, '');
    syncUI();
  });
  els.btnAddLine.addEventListener('click', () => {
    const next = addLine(activeProject());
    const added = next.lines[next.lines.length - 1];
    storeProject(next);
    state.activeLineId = added.id;
    setError(els.lineError, '');
    syncUI();
    showStatus('새 노선을 추가했습니다.');
  });
  els.btnDeleteLine.addEventListener('click', () => {
    const p = activeProject();
    const line = activeLine();
    if (!line) return;
    if (p.lines.length <= 1) {
      showStatus('노선은 최소 하나 필요합니다. 마지막 노선은 삭제할 수 없습니다.', true);
      return;
    }
    const next = removeLine(p, line.id);
    if (next === p) return;
    storeProject(next);
    state.activeLineId = next.lines[0]?.id || null;
    syncUI();
    showStatus(`${line.name} 노선을 삭제했습니다.`);
  });
  els.lineName.addEventListener('input', () => {
    const line = activeLine();
    if (!line) return;
    const checked = validateName(els.lineName.value, { label: '노선 이름', max: 20 });
    if (!checked.ok) {
      setError(els.lineError, checked.error);
      return;
    }
    setError(els.lineError, '');
    if (line.name !== checked.value) {
      mutate((p) => updateLine(p, line.id, { name: checked.value }));
    }
  });
  els.lineName.addEventListener('blur', () => {
    const line = activeLine();
    setError(els.lineError, '');
    if (line) els.lineName.value = line.name;
  });

  els.lineColor.addEventListener('input', () => {
    const line = activeLine();
    if (!line) return;
    mutate((p) => updateLine(p, line.id, { color: els.lineColor.value }));
  });
  els.palette.addEventListener('click', (e) => {
    const btn = e.target.closest('.swatch-btn');
    const line = activeLine();
    if (!btn || !line) return;
    mutate((p) => updateLine(p, line.id, { color: btn.dataset.color }));
  });
  els.lineWidth.addEventListener('input', () => {
    const line = activeLine();
    if (!line) return;
    mutate((p) => updateLine(p, line.id, { width: Number(els.lineWidth.value) }));
  });

  els.lineStations.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    const line = activeLine();
    if (!btn || !line) return;
    const row = btn.closest('[data-index]');
    if (!row) return;
    const index = Number(row.dataset.index);
    const sid = line.stationIds[index];
    if (btn.dataset.action === 'select') {
      if (!sid) return;
      state.selectedStationId = sid;
      setError(els.stationError, '');
      syncUI();
      els.stationCard.scrollIntoView({ block: 'nearest' });
    } else if (btn.dataset.action === 'up') {
      mutate((p) => moveStationInLine(p, line.id, index, -1));
    } else if (btn.dataset.action === 'remove') {
      mutate((p) => removeStationFromLine(p, line.id, sid));
      showStatus('노선에서 역을 뺐습니다.');
    }
  });

  els.stationName.addEventListener('input', () => {
    const station = selectedStation();
    if (!station) return;
    const checked = validateName(els.stationName.value, { label: '역 이름', max: 30 });
    if (!checked.ok) {
      setError(els.stationError, checked.error);
      return;
    }
    setError(els.stationError, '');
    if (station.name !== checked.value) {
      mutate((p) => renameStation(p, station.id, checked.value));
    }
  });
  els.stationName.addEventListener('blur', () => {
    const station = selectedStation();
    setError(els.stationError, '');
    if (station) els.stationName.value = station.name;
  });

  els.stationInterchange.addEventListener('change', () => {
    const station = selectedStation();
    if (!station) return;
    mutate((p) => setInterchange(p, station.id, els.stationInterchange.checked));
  });

  els.stationLines.addEventListener('change', (e) => {
    const cb = e.target.closest('input[type="checkbox"]');
    const station = selectedStation();
    if (!cb || !station) return;
    const lineId = cb.dataset.lineId;
    mutate((p) => toggleStationInLine(p, lineId, station.id, cb.checked));
    const selector = window.CSS && CSS.escape ? CSS.escape(lineId) : lineId;
    const again = els.stationLines.querySelector(`input[data-line-id="${selector}"]`);
    if (again) again.focus();
  });

  els.btnStationToLine.addEventListener('click', () => {
    const station = selectedStation();
    const line = activeLine();
    if (!station || !line) return;
    mutate((p) => addStationToLine(p, line.id, station.id));
    showStatus('현재 노선 끝에 역을 추가했습니다.');
  });

  els.btnDeleteStation.addEventListener('click', () => {
    const station = selectedStation();
    if (!station) return;
    mutate((p) => removeStation(p, station.id));
    showStatus(`${station.name} 역을 삭제했습니다.`);
  });

  els.expTitle.addEventListener('change', () => {
    state.exp.title = els.expTitle.checked;
  });
  els.expLegend.addEventListener('change', () => {
    state.exp.legend = els.expLegend.checked;
  });
  els.expCredit.addEventListener('change', () => {
    state.exp.credit = els.expCredit.checked;
  });
  els.btnExportSvg.addEventListener('click', exportSvg);
  els.btnExportPng.addEventListener('click', exportPng);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.modalOpen) {
      closeModal();
      return;
    }
    if (state.modalOpen && e.key === 'Tab') {
      const focusables = [...els.modal.querySelectorAll('button')];
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  window.addEventListener('beforeunload', () => {
    if (state.saveTimer) saveNow();
  });
}

function init() {
  bindEvents();
  ensureSelection();
  fitView();
  syncUI();
  saveNow();
}

init();
