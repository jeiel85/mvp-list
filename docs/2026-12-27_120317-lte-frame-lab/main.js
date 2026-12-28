import {
  CHANNELS, MODULATIONS, PRESETS, ERASE_ID, NUM_SUBFRAMES,
  SYMBOLS_PER_SUBFRAME, NUM_RBS, SAVE_STORAGE_KEY,
  getChannel, createEmptyGrid, channelIdAt, setCell, gridStats, buildPreset,
  decodeGrid, validateSaveName, createSaveEntry, parseSaves, upsertSave, removeSave,
  formatCount, formatPercent,
} from './logic.js';
import { getScheme, validateBits, bitsToSymbol, ofdmSymbol, TONE_COUNT } from './ofdm.js';
import {
  drawGrid, cellAtPoint, drawConstellation, pickConstellationPoint,
  drawWaveform, drawSpectrum, createExportCanvas,
} from './charts.js';

const $ = (id) => document.getElementById(id);

const gridCanvas = $('grid-canvas');
const constCanvas = $('constellation-canvas');
const waveCanvas = $('wave-canvas');
const spectrumCanvas = $('spectrum-canvas');
const bitsInput = $('bits-input');
const bitsMsg = $('bits-msg');
const bitsResult = $('bits-result');
const mappingBody = $('mapping-table').querySelector('tbody');
const saveNameInput = $('save-name');
const saveMsg = $('save-msg');
const exportMsg = $('export-msg');
const savedList = $('saved-list');
const savedEmpty = $('saved-empty');
const rangeInput = $('ofdm-symbol');
const rangeOut = $('ofdm-symbol-out');

let undoBtn = null;

const state = {
  grid: createEmptyGrid(),
  activeChannel: 'pdcch',
  activeSubframe: 0,
  modulation: 'QPSK',
  ofdmSym: 0,
  bits: '00',
  cursor: { subframe: 0, symbol: 0, rb: 0 },
  gridLayout: null,
  history: [],
  saves: [],
  dragging: false,
  strokeBase: null,
  strokeChanged: false,
  lastKey: null,
  activePointer: null,
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setPresetDesc(text) {
  $('preset-desc').textContent = text;
}

function adaptBits(bits, modId) {
  const n = getScheme(modId).bitsPerSymbol;
  if (!bits) return '';
  if (!/^[01]+$/.test(bits)) return '';
  return bits.length >= n ? bits.slice(0, n) : bits.padEnd(n, '0');
}

function pushHistory(snapshot = { grid: state.grid, modulation: state.modulation }) {
  state.history.push(snapshot);
  if (state.history.length > 30) state.history.shift();
  updateUndo();
}

function updateUndo() {
  if (undoBtn) undoBtn.disabled = state.history.length === 0;
}

function undo() {
  const previous = state.history.pop();
  if (!previous) return;
  state.grid = previous.grid;
  if (state.modulation !== previous.modulation) {
    state.modulation = previous.modulation;
    state.bits = adaptBits(state.bits, state.modulation);
    bitsInput.value = state.bits;
    renderModulation();
  }
  updateUndo();
  renderGrid();
  renderInspector();
  renderOfdm();
  setPresetDesc('마지막 작업을 되돌렸습니다.');
}

function buildControls() {
  const tabs = $('subframe-tabs');
  for (let i = 0; i < NUM_SUBFRAMES; i++) {
    const button = el('button', 'chip', String(i));
    button.type = 'button';
    button.dataset.subframe = String(i);
    button.title = `서브프레임 ${i} (${i}~${i + 1} ms)`;
    button.setAttribute('aria-label', `서브프레임 ${i}, ${i} ms`);
    button.addEventListener('click', () => setSubframe(i));
    tabs.appendChild(button);
  }

  const palette = $('channel-palette');
  for (const channel of CHANNELS) {
    const button = el('button', 'chip channel');
    button.type = 'button';
    button.dataset.channel = channel.id;
    button.style.setProperty('--ch-color', channel.color);
    button.title = channel.desc;
    button.appendChild(el('span', 'swatch'));
    button.appendChild(document.createTextNode(channel.name));
    button.addEventListener('click', () => setActiveChannel(channel.id));
    palette.appendChild(button);
  }
  const eraser = el('button', 'chip channel');
  eraser.type = 'button';
  eraser.dataset.channel = ERASE_ID;
  eraser.dataset.erase = 'true';
  eraser.title = '선택한 칸을 비웁니다.';
  eraser.appendChild(el('span', 'swatch'));
  eraser.appendChild(document.createTextNode('지우개'));
  eraser.addEventListener('click', () => setActiveChannel(ERASE_ID));
  palette.appendChild(eraser);

  const presetRow = $('preset-row');
  for (const preset of PRESETS) {
    const button = el('button', 'chip', preset.name);
    button.type = 'button';
    button.dataset.preset = preset.id;
    button.title = preset.desc;
    button.addEventListener('click', () => applyPreset(preset.id));
    presetRow.appendChild(button);
  }
  const clearBtn = el('button', 'chip', '전체 지우기');
  clearBtn.type = 'button';
  clearBtn.title = '모든 서브프레임의 칸을 비웁니다.';
  clearBtn.addEventListener('click', clearAll);
  presetRow.appendChild(clearBtn);

  undoBtn = el('button', 'chip', '되돌리기');
  undoBtn.type = 'button';
  undoBtn.title = '마지막 변경을 되돌립니다.';
  undoBtn.addEventListener('click', undo);
  presetRow.appendChild(undoBtn);
  updateUndo();

  const modRow = $('mod-row');
  for (const id of MODULATIONS) {
    const button = el('button', 'chip', id);
    button.type = 'button';
    button.dataset.mod = id;
    button.title = getScheme(id).desc;
    button.addEventListener('click', () => setModulation(id));
    modRow.appendChild(button);
  }
}

function setSubframe(index) {
  if (!Number.isInteger(index) || index < 0 || index >= NUM_SUBFRAMES) return;
  state.activeSubframe = index;
  state.cursor = { ...state.cursor, subframe: index };
  renderTabs();
  renderGrid();
  renderInspector();
  renderOfdm();
}

function renderTabs() {
  for (const button of $('subframe-tabs').children) {
    const active = Number(button.dataset.subframe) === state.activeSubframe;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
}

function setActiveChannel(id) {
  if (id !== ERASE_ID && !getChannel(id)) return;
  state.activeChannel = id;
  renderPalette();
}

function renderPalette() {
  for (const button of $('channel-palette').children) {
    const active = button.dataset.channel === state.activeChannel;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  const desc = $('channel-desc');
  if (state.activeChannel === ERASE_ID) {
    desc.textContent = '지우개 — 칠한 칸을 비웁니다. 드래그하면 지나가는 칸을 모두 지웁니다.';
  } else {
    const channel = getChannel(state.activeChannel);
    desc.textContent = `${channel.name} · ${channel.role} — ${channel.desc}`;
  }
}

function applyPreset(id) {
  const preset = PRESETS.find((item) => item.id === id);
  if (!preset) return;
  pushHistory();
  const built = buildPreset(id);
  state.grid = built.grid;
  state.modulation = built.modulation;
  state.activeSubframe = 0;
  state.ofdmSym = built.focusSymbol;
  state.cursor = { subframe: 0, symbol: built.focusSymbol, rb: 0 };
  state.bits = adaptBits(state.bits, state.modulation);
  bitsInput.value = state.bits;
  setPresetDesc(`${preset.title} — ${preset.desc}`);
  renderTabs();
  renderGrid();
  renderInspector();
  renderModulation();
  renderOfdm();
}

function clearAll() {
  if (gridStats(state.grid).allocatedRE === 0) {
    setPresetDesc('이미 모든 칸이 비어 있습니다.');
    return;
  }
  pushHistory();
  state.grid = createEmptyGrid();
  setPresetDesc('모든 서브프레임의 칸을 비웠습니다. 되돌리기로 복구할 수 있습니다.');
  renderGrid();
  renderInspector();
  renderOfdm();
}

function paintAt(symbol, rb, options = {}) {
  const { stroke = false } = options;
  const target = state.activeChannel === ERASE_ID ? null : state.activeChannel;
  const current = channelIdAt(state.grid, state.activeSubframe, symbol, rb);
  if (current === target) return false;
  if (stroke) {
    if (!state.strokeChanged) {
      pushHistory(state.strokeBase);
      state.strokeChanged = true;
    }
  } else {
    pushHistory();
  }
  state.grid = setCell(state.grid, state.activeSubframe, symbol, rb, state.activeChannel);
  state.cursor = { subframe: state.activeSubframe, symbol, rb };
  state.ofdmSym = symbol;
  renderGrid();
  renderInspector();
  renderOfdm();
  if (!stroke) {
    const label = target ? getChannel(target).name : '지움';
    $('grid-status').textContent = `심볼 ${symbol}, RB ${rb}: ${label}`;
  }
  return true;
}

function renderGrid() {
  state.gridLayout = drawGrid(gridCanvas, state.grid, state.activeSubframe, {
    cursor: state.cursor,
    showCursor: document.activeElement === gridCanvas,
  });
  const current = channelIdAt(state.grid, state.activeSubframe, state.cursor.symbol, state.cursor.rb);
  const channel = current ? getChannel(current) : null;
  $('cursor-info').textContent = `커서: 서브프레임 ${state.activeSubframe} · 심볼 ${state.cursor.symbol} · RB ${state.cursor.rb} → ${channel ? `${channel.name} (${channel.role})` : '비어 있음'}`;
}

function renderInspector() {
  const sfStats = gridStats(state.grid, state.activeSubframe);
  const frameStats = gridStats(state.grid);
  const rows = CHANNELS.map((channel) => {
    const info = sfStats.byChannel[channel.id];
    return `<li><span class="dot" style="background:${channel.color}"></span><span>${channel.name}</span><span class="stat-re">${formatCount(info.re)} RE</span><span class="stat-pct">${formatPercent(sfStats.totalRE ? info.re / sfStats.totalRE : 0)}</span></li>`;
  }).join('');
  const empty = sfStats.allocatedRE === 0
    ? '<p class="empty">이 서브프레임은 아직 비어 있습니다. 프리셋을 고르거나 격자를 칠해 보세요.</p>'
    : '';
  $('inspector').innerHTML = `
    <div>
      <div class="util-head"><span>서브프레임 ${state.activeSubframe} 활용률</span><strong>${formatPercent(sfStats.utilization)}</strong></div>
      <div class="bar" role="img" aria-label="서브프레임 ${state.activeSubframe} 활용률 ${formatPercent(sfStats.utilization)}"><span style="width:${(sfStats.utilization * 100).toFixed(2)}%"></span></div>
      <p class="hint">할당 ${formatCount(sfStats.allocatedRE)} RE · 비어 있음 ${formatCount(sfStats.freeRE)} RE · 전체 ${formatCount(sfStats.totalRE)} RE</p>
    </div>
    ${empty}
    <ul class="stat-list" aria-label="채널별 자원 요소">${rows}</ul>
    <div class="frame-total"><span>프레임 전체(10 ms) · <strong>${formatPercent(frameStats.utilization)}</strong></span><span>${formatCount(frameStats.allocatedRE)} / ${formatCount(frameStats.totalRE)} RE</span></div>
  `;
}

function activeBits() {
  if (!state.bits) return null;
  const check = validateBits(state.bits, state.modulation);
  return check.ok ? state.bits : null;
}

function setBits(value) {
  state.bits = String(value || '').slice(0, 6);
  bitsInput.value = state.bits;
  renderBits();
}

function buildMappingTable() {
  const scheme = getScheme(state.modulation);
  const n = scheme.bitsPerSymbol;
  const rows = [];
  for (let i = 0; i < 2 ** n; i++) {
    const bits = i.toString(2).padStart(n, '0');
    const point = bitsToSymbol(bits, state.modulation);
    rows.push(`<tr data-bits="${bits}" title="누르면 이 비트열이 입력됩니다"><td>${i}</td><td>${bits}</td><td>${point.i.toFixed(4)}</td><td>${point.q.toFixed(4)}</td></tr>`);
  }
  mappingBody.innerHTML = rows.join('');
}

function renderBits() {
  const modId = state.modulation;
  const scheme = getScheme(modId);
  const bits = state.bits;
  let active = null;
  if (!bits) {
    bitsMsg.className = 'msg';
    bitsMsg.textContent = `${modId}는 ${scheme.bitsPerSymbol}비트가 필요합니다. 예: ${'0'.repeat(scheme.bitsPerSymbol)}`;
    bitsResult.innerHTML = '<span class="placeholder">비트를 입력하거나 성상도의 점을 눌러 보세요.</span>';
    bitsInput.removeAttribute('aria-invalid');
  } else {
    const check = validateBits(bits, modId);
    if (!check.ok) {
      bitsMsg.className = 'msg error';
      bitsMsg.textContent = check.error;
      bitsInput.setAttribute('aria-invalid', 'true');
      bitsResult.innerHTML = '<span class="placeholder">올바른 비트열을 입력하면 I/Q 값이 여기에 표시됩니다.</span>';
    } else {
      active = bits;
      const point = bitsToSymbol(bits, modId);
      bitsMsg.className = 'msg ok';
      bitsMsg.textContent = '올바른 비트열입니다.';
      bitsInput.removeAttribute('aria-invalid');
      bitsResult.innerHTML = `<span class="big">${bits} → 심볼 #${point.index}</span><span>I = ${point.i.toFixed(4)} · Q = ${point.q.toFixed(4)}</span><span>진폭 ${point.amplitude.toFixed(4)} · 위상 ${point.phaseDeg.toFixed(1)}°</span>`;
    }
  }
  for (const row of mappingBody.querySelectorAll('tr')) {
    row.classList.toggle('active', active !== null && row.dataset.bits === active);
  }
  constCanvas.setAttribute('aria-label', `${modId} I/Q 성상도, 심볼 ${2 ** scheme.bitsPerSymbol}개. 점을 누르면 그 비트열이 입력됩니다.`);
  drawConstellation(constCanvas, modId, active);
}

function renderModulation() {
  for (const button of $('mod-row').children) {
    const active = button.dataset.mod === state.modulation;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  const scheme = getScheme(state.modulation);
  $('mod-desc').textContent = scheme.desc;
  $('bits-label').textContent = `비트열 (${scheme.bitsPerSymbol}비트)`;
  bitsInput.placeholder = '0'.repeat(scheme.bitsPerSymbol);
  buildMappingTable();
  renderBits();
}

function setModulation(id) {
  if (!MODULATIONS.includes(id)) return;
  if (state.modulation !== id) {
    state.modulation = id;
    state.bits = adaptBits(state.bits, id);
    bitsInput.value = state.bits;
  }
  renderModulation();
  renderOfdm();
}

function renderOfdm() {
  rangeInput.value = String(state.ofdmSym);
  rangeOut.textContent = String(state.ofdmSym);
  const result = ofdmSymbol(state.grid, state.activeSubframe, state.ofdmSym, state.modulation);
  drawWaveform(waveCanvas, result);
  drawSpectrum(spectrumCanvas, result);
  const tags = [
    `<span class="tag">서브프레임 ${state.activeSubframe} · OFDM 심볼 ${state.ofdmSym}</span>`,
    `<span class="tag">할당 부반송파 ${result.allocatedSubcarriers} / ${TONE_COUNT}</span>`,
    `<span class="tag">${state.modulation} · ${result.allocatedBits}비트</span>`,
  ];
  if (result.allocatedSubcarriers > 0) tags.push(`<span class="tag">시간 파형 피크 ${result.peak.toFixed(2)}</span>`);
  $('ofdm-summary').innerHTML = tags.join('');
  const used = [...new Set(result.occupancy.filter(Boolean))];
  $('spectrum-legend').innerHTML = used.length
    ? `${used.map((id) => {
      const channel = getChannel(id);
      return `<span class="legend-item"><span class="dot" style="background:${channel.color}"></span>${channel.name} · ${channel.role}</span>`;
    }).join('')}<span class="legend-item">회색 막대: 비어 있는 부반송파</span>`
    : '';
}

function setMsg(node, text, kind = '') {
  node.textContent = text;
  node.className = kind ? `msg ${kind}` : 'msg';
}

function formatSavedAt(timestamp) {
  const d = new Date(timestamp);
  const pad = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function loadSaves() {
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    state.saves = raw ? parseSaves(raw) : [];
  } catch {
    state.saves = [];
  }
}

function persistSaves() {
  try {
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(state.saves));
    return true;
  } catch {
    return false;
  }
}

function renderSaved() {
  savedList.textContent = '';
  savedEmpty.hidden = state.saves.length > 0;
  for (const entry of state.saves) {
    let utilization = 0;
    try { utilization = gridStats(decodeGrid(entry.grid)).utilization; } catch { utilization = 0; }
    const item = el('li', 'saved-item');
    const info = el('div', 'saved-info');
    info.append(
      el('strong', '', entry.name),
      el('span', 'saved-meta', `${entry.modulation} · 활용률 ${formatPercent(utilization)} · ${formatSavedAt(entry.savedAt)}`),
    );
    const actions = el('div', 'saved-actions');
    const loadBtn = el('button', 'btn small', '불러오기');
    loadBtn.type = 'button';
    loadBtn.dataset.action = 'load';
    loadBtn.dataset.id = entry.id;
    loadBtn.setAttribute('aria-label', `${entry.name} 불러오기`);
    const deleteBtn = el('button', 'btn small ghost', '삭제');
    deleteBtn.type = 'button';
    deleteBtn.dataset.action = 'delete';
    deleteBtn.dataset.id = entry.id;
    deleteBtn.setAttribute('aria-label', `${entry.name} 삭제`);
    actions.append(loadBtn, deleteBtn);
    item.append(info, actions);
    savedList.appendChild(item);
  }
}

function loadSave(entry) {
  let grid;
  try { grid = decodeGrid(entry.grid); } catch {
    setMsg(saveMsg, '저장된 격자 데이터를 읽지 못했습니다.', 'error');
    return;
  }
  pushHistory();
  state.grid = grid;
  state.modulation = entry.modulation;
  state.activeSubframe = 0;
  state.ofdmSym = 0;
  state.cursor = { subframe: 0, symbol: 0, rb: 0 };
  state.bits = adaptBits(state.bits, entry.modulation);
  bitsInput.value = state.bits;
  saveNameInput.value = entry.name;
  saveNameInput.removeAttribute('aria-invalid');
  setMsg(saveMsg, `'${entry.name}' 격자를 불러왔습니다. (${entry.modulation})`, 'ok');
  setPresetDesc(`저장한 '${entry.name}' 격자를 불러왔습니다.`);
  renderAll();
}

function deleteSave(entry) {
  const previous = state.saves;
  state.saves = removeSave(previous, entry.id);
  if (!persistSaves()) {
    state.saves = previous;
    setMsg(saveMsg, '브라우저 저장소에 접근하지 못해 삭제하지 못했습니다.', 'error');
    renderSaved();
    return;
  }
  setMsg(saveMsg, `'${entry.name}' 저장을 삭제했습니다.`, '');
  renderSaved();
}

function handleSave(event) {
  event.preventDefault();
  const checked = validateSaveName(saveNameInput.value);
  if (!checked.ok) {
    saveNameInput.setAttribute('aria-invalid', 'true');
    setMsg(saveMsg, checked.error, 'error');
    saveNameInput.focus();
    return;
  }
  saveNameInput.removeAttribute('aria-invalid');
  const exists = state.saves.some((item) => item.name === checked.name);
  const now = Date.now();
  let entry;
  try {
    entry = createSaveEntry({
      name: checked.name, grid: state.grid, modulation: state.modulation, now,
      id: `s${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    });
  } catch (error) {
    setMsg(saveMsg, error.message || '저장하지 못했습니다.', 'error');
    return;
  }
  const previous = state.saves;
  state.saves = upsertSave(previous, entry);
  if (!persistSaves()) {
    state.saves = previous;
    setMsg(saveMsg, '브라우저 저장소에 쓸 수 없어 저장하지 못했습니다. (용량 부족 또는 시크릿 모드)', 'error');
    renderSaved();
    return;
  }
  saveNameInput.value = '';
  setMsg(saveMsg, exists
    ? `'${entry.name}' 저장을 새 내용으로 덮어썼습니다.`
    : `'${entry.name}' 저장했습니다. (${state.saves.length}개 보관 중)`, 'ok');
  renderSaved();
}

function exportPng() {
  try {
    const now = new Date();
    const stats = gridStats(state.grid);
    const canvas = createExportCanvas({ grid: state.grid, modulation: state.modulation, stats, when: now });
    const pad = (v) => String(v).padStart(2, '0');
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
    const filename = `lte-frame-${state.modulation.toLowerCase()}-${stamp}.png`;
    const trigger = (href, revoke) => {
      const link = document.createElement('a');
      link.href = href;
      link.download = filename;
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      link.remove();
      if (revoke) setTimeout(() => URL.revokeObjectURL(href), 5000);
    };
    const done = () => setMsg(exportMsg, `PNG를 만들었습니다 (${canvas.width}×${canvas.height}px, 변조 ${state.modulation}).`, 'ok');
    setMsg(exportMsg, 'PNG를 만드는 중입니다…', '');
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((blob) => {
        try {
          if (blob) {
            trigger(URL.createObjectURL(blob), true);
          } else {
            trigger(canvas.toDataURL('image/png'), false);
          }
          done();
        } catch {
          setMsg(exportMsg, 'PNG를 만들지 못했습니다. 다시 시도해 주세요.', 'error');
        }
      }, 'image/png');
    } else {
      trigger(canvas.toDataURL('image/png'), false);
      done();
    }
  } catch {
    setMsg(exportMsg, 'PNG를 만들지 못했습니다. 다시 시도해 주세요.', 'error');
  }
}

function renderAll() {
  renderTabs();
  renderPalette();
  renderGrid();
  renderInspector();
  renderModulation();
  renderOfdm();
  renderSaved();
  updateUndo();
}

function cellFromEvent(event) {
  const rect = gridCanvas.getBoundingClientRect();
  return cellAtPoint(state.gridLayout, event.clientX - rect.left, event.clientY - rect.top);
}

function touchCell(cell) {
  const key = `${cell.symbol},${cell.rb}`;
  if (state.lastKey === key) return;
  state.lastKey = key;
  paintAt(cell.symbol, cell.rb, { stroke: true });
}

function onPointerDown(event) {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  const cell = cellFromEvent(event);
  if (!cell) return;
  event.preventDefault();
  gridCanvas.focus({ preventScroll: true });
  state.activePointer = event.pointerId;
  state.dragging = true;
  state.strokeBase = { grid: state.grid, modulation: state.modulation };
  state.strokeChanged = false;
  state.lastKey = null;
  try { gridCanvas.setPointerCapture(event.pointerId); } catch { /* 포인터 캡처를 지원하지 않아도 계속 진행 */ }
  touchCell(cell);
}

function onPointerMove(event) {
  if (!state.dragging || event.pointerId !== state.activePointer) return;
  event.preventDefault();
  const cell = cellFromEvent(event);
  if (cell) touchCell(cell);
}

function endStroke(event) {
  if (event && event.pointerId !== undefined && event.pointerId !== state.activePointer) return;
  const pointerId = state.activePointer;
  state.dragging = false;
  state.strokeBase = null;
  state.strokeChanged = false;
  state.lastKey = null;
  state.activePointer = null;
  if (pointerId !== null && event && event.type === 'pointerup') {
    try { gridCanvas.releasePointerCapture(pointerId); } catch { /* 이미 해제됨 */ }
  }
}

function onGridKeyDown(event) {
  const cur = state.cursor;
  let symbol = cur.symbol;
  let rb = cur.rb;
  let handled = true;
  switch (event.key) {
    case 'ArrowLeft': symbol = Math.max(0, symbol - 1); break;
    case 'ArrowRight': symbol = Math.min(SYMBOLS_PER_SUBFRAME - 1, symbol + 1); break;
    case 'ArrowUp': rb = Math.max(0, rb - 1); break;
    case 'ArrowDown': rb = Math.min(NUM_RBS - 1, rb + 1); break;
    case 'Home': symbol = 0; rb = 0; break;
    case 'End': symbol = SYMBOLS_PER_SUBFRAME - 1; rb = NUM_RBS - 1; break;
    case 'Enter':
    case ' ':
      event.preventDefault();
      if (!paintAt(cur.symbol, cur.rb)) {
        $('grid-status').textContent = '이미 같은 채널로 칠해져 있습니다.';
      }
      return;
    default: handled = false;
  }
  if (!handled) return;
  event.preventDefault();
  state.cursor = { subframe: state.activeSubframe, symbol, rb };
  state.ofdmSym = symbol;
  renderGrid();
  renderOfdm();
  $('grid-status').textContent = `커서: 심볼 ${symbol}, RB ${rb}. Enter 또는 Space로 칠합니다.`;
}

function bindEvents() {
  gridCanvas.addEventListener('pointerdown', onPointerDown);
  gridCanvas.addEventListener('pointermove', onPointerMove);
  gridCanvas.addEventListener('pointerup', endStroke);
  gridCanvas.addEventListener('pointercancel', endStroke);
  gridCanvas.addEventListener('lostpointercapture', endStroke);
  gridCanvas.addEventListener('keydown', onGridKeyDown);
  gridCanvas.addEventListener('focus', renderGrid);
  gridCanvas.addEventListener('blur', renderGrid);

  bitsInput.addEventListener('input', () => {
    state.bits = bitsInput.value;
    renderBits();
  });
  mappingBody.addEventListener('click', (event) => {
    const row = event.target.closest('tr');
    if (row && row.dataset.bits) setBits(row.dataset.bits);
  });
  constCanvas.addEventListener('click', (event) => {
    const bits = pickConstellationPoint(constCanvas, event.clientX, event.clientY, state.modulation);
    if (bits) setBits(bits);
  });
  rangeInput.addEventListener('input', () => {
    state.ofdmSym = Number(rangeInput.value);
    state.cursor = { subframe: state.activeSubframe, symbol: state.ofdmSym, rb: state.cursor.rb };
    renderGrid();
    renderOfdm();
  });

  $('save-form').addEventListener('submit', handleSave);
  $('export-btn').addEventListener('click', exportPng);
  savedList.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button || !savedList.contains(button)) return;
    const entry = state.saves.find((item) => item.id === button.dataset.id);
    if (!entry) return;
    if (button.dataset.action === 'load') loadSave(entry);
    else if (button.dataset.action === 'delete') deleteSave(entry);
  });

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      renderGrid();
      renderOfdm();
      drawConstellation(constCanvas, state.modulation, activeBits());
    }, 120);
  });
}

function init() {
  loadSaves();
  buildControls();
  bindEvents();
  bitsInput.value = state.bits;
  renderAll();
}

init();
