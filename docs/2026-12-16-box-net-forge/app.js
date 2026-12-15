import {
  DEFAULTS, STYLES, MAX_PRESETS, buildNet, validateDimensions, validatePresetName,
  normalizePreset, upsertPreset, removePreset, computeTiles, foldNet, projectFolded,
} from './logic.js';
import {
  renderFlatNetSvg, renderFoldedSvg, renderPrintPages, renderExportSvg, exportFileName, esc, fmt,
} from './render.js';

const STORAGE_KEY = 'boxnetforge.presets.v1';
const $ = (id) => document.getElementById(id);
const fields = ['length', 'width', 'height', 'thickness'];
const inputs = {
  length: $('length'),
  width: $('width'),
  height: $('height'),
  thickness: $('thickness'),
};
const styleInputs = Array.from(document.querySelectorAll('input[name="style"]'));
const reduceMotion = typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const state = {
  net: null,
  tiles: null,
  style: DEFAULTS.style,
  dims: null,
  foldProgress: 0,
  animId: null,
  presets: [],
  activeTab: 'net',
  toastTimer: null,
};

function loadPresets() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizePreset).filter(Boolean).slice(0, MAX_PRESETS);
  } catch {
    return [];
  }
}

function persistPresets() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.presets));
    return true;
  } catch {
    return false;
  }
}

function showToast(message) {
  const el = $('toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => { el.hidden = true; }, 2800);
}

function readInputs() {
  return {
    length: inputs.length.value,
    width: inputs.width.value,
    height: inputs.height.value,
    thickness: inputs.thickness.value,
  };
}

function currentStyle() {
  const checked = styleInputs.find((r) => r.checked);
  return checked ? checked.value : DEFAULTS.style;
}

function setFieldErrors(errors) {
  for (const key of fields) {
    const msg = errors[key] || '';
    const input = inputs[key];
    const errEl = $(`err-${key}`);
    input.setAttribute('aria-invalid', msg ? 'true' : 'false');
    errEl.textContent = msg;
  }
}

function stopAnimation() {
  if (state.animId !== null) {
    cancelAnimationFrame(state.animId);
    state.animId = null;
  }
}

function summaryHtml(net, tiles) {
  const d = net.dims;
  const outer = net.outer;
  const glue = net.keyDims.glueWidth;
  const note = tiles.total > 12
    ? '페이지 수가 많아요. 치수를 조금 줄이면 인쇄와 조립이 쉬워져요.'
    : tiles.total > 1
      ? `A4 ${tiles.total}장을 ${tiles.cols}열 × ${tiles.rows}행으로 이어 붙여요. 경계의 십자 표시를 맞추세요.`
      : 'A4 한 장에 여유 있게 들어가요.';
  return `
    <div class="summary-top">
      <span class="pill">${esc(STYLES[net.style].name)}</span>
      <strong>${esc(net.summary)}</strong>
    </div>
    <dl class="metrics">
      <div class="metric"><dt>전개도 크기</dt><dd>${fmt(net.bounds.width, 1)} × ${fmt(net.bounds.height, 1)} mm</dd></div>
      <div class="metric"><dt>A4 타일</dt><dd>${tiles.cols}열 × ${tiles.rows}행 · ${tiles.total}장</dd></div>
      <div class="metric"><dt>${net.style === 'lidded' ? '접착 탭 / 뚜껑 벽' : '접착 탭 / 잠금 탭'}</dt><dd>${fmt(glue, 1)}mm / ${net.style === 'lidded' ? `${fmt(net.keyDims.lidHeight, 1)}mm` : `${fmt(net.keyDims.tuckDepth, 1)}mm`}</dd></div>
      <div class="metric"><dt>완성 외경(본체)</dt><dd>${fmt(outer.length, 1)} × ${fmt(outer.width, 1)} × ${fmt(outer.height, 1)} mm</dd></div>
    </dl>
    <p class="summary-note">${esc(note)}</p>
    <p class="hint" style="margin-top:0">안치수 ${fmt(d.length, 1)} × ${fmt(d.width, 1)} × ${fmt(d.height, 1)}mm · 두께 ${fmt(d.thickness, 1)}mm</p>`;
}

function renderSummary() {
  $('summary-card').innerHTML = summaryHtml(state.net, state.tiles);
}

function renderFlat() {
  const net = state.net;
  $('flat-stage').innerHTML = renderFlatNetSvg(net, { mode: 'screen', legend: false });
  $('net-meta').textContent = `전개도 ${fmt(net.bounds.width, 1)} × ${fmt(net.bounds.height, 1)}mm · 완성 외경 약 ${fmt(net.outer.length, 1)} × ${fmt(net.outer.width, 1)} × ${fmt(net.outer.height, 1)}mm. SVG 파일에는 치수와 실선·파선 범례가 함께 저장돼요.`;
}

function renderFold() {
  const folded = foldNet(state.net, state.foldProgress);
  const projected = projectFolded(folded, { yaw: -35, elev: 30 });
  $('fold-stage').innerHTML = renderFoldedSvg(projected);
  const pct = Math.round(state.foldProgress * 100);
  const slider = $('fold-slider');
  slider.value = String(pct);
  $('fold-output').textContent = `${pct}%`;
  $('fold-toggle-btn').textContent = state.foldProgress >= 0.999 ? '펼쳐 보기' : '접어 보기';
}

function renderPrint() {
  const net = state.net;
  const tiles = state.tiles;
  const pages = renderPrintPages(net, tiles);
  const tileNote = tiles.needsTiling
    ? '각 모서리의 십자 표시를 맞춰 이어 붙이세요. 인쇄 배율은 반드시 100%로 두세요.'
    : '한 장에 모두 들어가요. 인쇄 배율은 반드시 100%로 두세요.';
  $('print-summary').innerHTML = `
    <strong>A4 ${tiles.total}장 · ${tiles.cols}열 × ${tiles.rows}행으로 나눠 담았어요</strong>
    <p>용지 210 × 297mm · 전개도 ${fmt(tiles.netWidth, 1)} × ${fmt(tiles.netHeight, 1)}mm</p>
    <p>${esc(tileNote)}</p>`;
  $('print-preview').innerHTML = pages.map((svg, i) => {
    const page = tiles.pages[i];
    return `<div class="print-page-card">
      <div class="print-page-label"><span>${page.pageNumber} / ${page.total}쪽</span><span>${esc(page.label)} · ${fmt(net.bounds.width, 1)}×${fmt(net.bounds.height, 1)}mm</span></div>
      ${svg}
    </div>`;
  }).join('');
  $('print-root').innerHTML = pages.map((svg) => `<div class="print-page">${svg}</div>`).join('');
}

function renderAll() {
  renderSummary();
  renderFlat();
  renderFold();
  renderPrint();
}

function rebuild() {
  state.net = buildNet(state.style, state.dims);
  state.tiles = computeTiles(state.net);
  renderAll();
}

function updateFromInputs() {
  const raw = readInputs();
  const check = validateDimensions(raw);
  if (!check.ok) {
    setFieldErrors(check.errors);
    $('form-status').textContent = '입력값을 확인해 주세요. 전개도는 마지막으로 유효한 설정을 유지해요.';
    return false;
  }
  setFieldErrors({});
  $('form-status').textContent = '';
  state.style = currentStyle();
  state.dims = { ...check.values };
  rebuild();
  return true;
}

function animateFold(target) {
  stopAnimation();
  const from = state.foldProgress;
  const to = Math.min(1, Math.max(0, target));
  if (reduceMotion || Math.abs(to - from) < 0.001) {
    state.foldProgress = to;
    renderFold();
    return;
  }
  const duration = Math.max(350, Math.round(Math.abs(to - from) * 1100));
  const start = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - start) / duration);
    state.foldProgress = from + (to - from) * k;
    renderFold();
    if (k < 1) {
      state.animId = requestAnimationFrame(step);
    } else {
      state.animId = null;
      state.foldProgress = to;
      renderFold();
    }
  };
  state.animId = requestAnimationFrame(step);
}

const tabDefs = [
  { name: 'net', tab: $('tab-net'), panel: $('view-net') },
  { name: 'fold', tab: $('tab-fold'), panel: $('view-fold') },
  { name: 'print', tab: $('tab-print'), panel: $('view-print') },
];

function setActiveTab(name, focusTab = false) {
  const def = tabDefs.find((t) => t.name === name) || tabDefs[0];
  state.activeTab = def.name;
  for (const t of tabDefs) {
    const active = t === def;
    t.tab.setAttribute('aria-selected', active ? 'true' : 'false');
    t.tab.tabIndex = active ? 0 : -1;
    t.tab.classList.toggle('active', active);
    t.panel.hidden = !active;
  }
  if (def.name === 'fold') renderFold();
  if (def.name === 'print') renderPrint();
  if (focusTab) def.tab.focus();
}

function renderPresets() {
  const list = $('preset-list');
  if (!state.presets.length) {
    list.innerHTML = `<li class="empty-state">
      <svg viewBox="0 0 48 48" aria-hidden="true"><rect x="7" y="9" width="34" height="30" rx="6" fill="#fff6ea" stroke="#cbbba5" stroke-width="2" stroke-dasharray="5 4"/><path d="M17 24h14M24 17v14" stroke="#b4532a" stroke-width="2.4" stroke-linecap="round"/></svg>
      <strong>아직 저장한 프리셋이 없어요</strong>
      <p>마음에 드는 치수를 정한 뒤 이름을 붙여 저장해 보세요. 다음에 같은 상자를 바로 불러올 수 있어요.</p>
    </li>`;
    return;
  }
  list.innerHTML = state.presets.map((p) => {
    const styleName = STYLES[p.style] ? STYLES[p.style].short : p.style;
    return `<li class="preset-item">
      <div class="preset-info">
        <strong>${esc(p.name)}</strong>
        <span>${esc(styleName)} · ${fmt(p.length, 1)}×${fmt(p.width, 1)}×${fmt(p.height, 1)}mm · 두께 ${fmt(p.thickness, 1)}mm</span>
      </div>
      <div class="preset-actions">
        <button type="button" class="btn small" data-action="load" data-id="${esc(p.id)}">불러오기</button>
        <button type="button" class="btn small danger" data-action="delete" data-id="${esc(p.id)}">삭제</button>
      </div>
    </li>`;
  }).join('');
}

function loadPreset(preset) {
  const p = normalizePreset(preset);
  if (!p) {
    showToast('이 프리셋은 치수가 올바르지 않아 불러올 수 없어요.');
    return;
  }
  styleInputs.forEach((r) => { r.checked = r.value === p.style; });
  for (const key of fields) inputs[key].value = String(p[key]);
  setFieldErrors({});
  $('form-status').textContent = '';
  state.style = p.style;
  state.dims = { length: p.length, width: p.width, height: p.height, thickness: p.thickness };
  stopAnimation();
  state.foldProgress = 0;
  rebuild();
  showToast(`‘${p.name}’ 프리셋을 불러왔어요.`);
  const controls = document.querySelector('.controls');
  if (controls && typeof controls.scrollIntoView === 'function') {
    controls.scrollIntoView({ block: 'start' });
  }
}

function handleSavePreset(event) {
  if (event) event.preventDefault();
  const nameInput = $('preset-name');
  const errEl = $('preset-error');
  const nameErr = validatePresetName(nameInput.value);
  if (nameErr) {
    errEl.textContent = nameErr;
    nameInput.setAttribute('aria-invalid', 'true');
    nameInput.focus();
    return;
  }
  const check = validateDimensions(readInputs());
  if (!check.ok) {
    errEl.textContent = '현재 치수 입력값에 오류가 있어요. 먼저 치수를 고쳐 주세요.';
    setFieldErrors(check.errors);
    $('form-status').textContent = '입력값을 확인해 주세요.';
    return;
  }
  errEl.textContent = '';
  nameInput.setAttribute('aria-invalid', 'false');
  const name = nameInput.value.trim();
  const now = Date.now();
  const preset = {
    id: `p-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    style: currentStyle(),
    ...check.values,
    createdAt: now,
  };
  const result = upsertPreset(state.presets, preset);
  if (result.overflow) {
    errEl.textContent = `프리셋은 최대 ${MAX_PRESETS}개까지 저장할 수 있어요. 하나를 삭제한 뒤 다시 저장해 주세요.`;
    return;
  }
  state.presets = result.list;
  const stored = persistPresets();
  renderPresets();
  nameInput.value = '';
  if (!stored) showToast('브라우저 저장소를 쓸 수 없어 이번 방문 동안만 유지돼요.');
  else if (result.updated) showToast(`‘${name}’ 프리셋을 업데이트했어요.`);
  else showToast(`‘${name}’ 프리셋을 저장했어요.`);
}

function handlePresetClick(event) {
  const btn = event.target.closest('button[data-action]');
  if (!btn) return;
  const preset = state.presets.find((p) => p.id === btn.dataset.id);
  if (!preset) return;
  if (btn.dataset.action === 'load') {
    loadPreset(preset);
  } else if (btn.dataset.action === 'delete') {
    state.presets = removePreset(state.presets, preset.id);
    const stored = persistPresets();
    renderPresets();
    showToast(stored ? `‘${preset.name}’ 프리셋을 삭제했어요.` : '목록에서 삭제했어요. (브라우저 저장소를 쓸 수 없어요)');
  }
}

function handleExport() {
  try {
    const svg = renderExportSvg(state.net);
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    if (typeof URL.createObjectURL !== 'function') {
      showToast('이 브라우저에서는 파일 내려받기를 지원하지 않아요.');
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = exportFileName(state.net);
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('SVG 파일을 내려받았어요.');
  } catch {
    showToast('SVG를 만들지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
}

function handlePrint() {
  try {
    renderPrint();
    window.print();
  } catch {
    showToast('인쇄 창을 열지 못했어요. SVG를 내려받아 인쇄해 보세요.');
  }
}

function resetToDefaults() {
  styleInputs.forEach((r) => { r.checked = r.value === DEFAULTS.style; });
  for (const key of fields) inputs[key].value = String(DEFAULTS[key]);
  setFieldErrors({});
  $('form-status').textContent = '';
  $('preset-error').textContent = '';
  state.style = DEFAULTS.style;
  state.dims = {
    length: DEFAULTS.length,
    width: DEFAULTS.width,
    height: DEFAULTS.height,
    thickness: DEFAULTS.thickness,
  };
  stopAnimation();
  state.foldProgress = 0;
  rebuild();
  showToast('기본값으로 되돌렸어요.');
}

function bindEvents() {
  $('design-form').addEventListener('submit', (e) => { e.preventDefault(); updateFromInputs(); });
  for (const key of fields) inputs[key].addEventListener('input', updateFromInputs);
  for (const radio of styleInputs) radio.addEventListener('change', updateFromInputs);
  $('reset-btn').addEventListener('click', resetToDefaults);

  for (const def of tabDefs) {
    def.tab.addEventListener('click', () => setActiveTab(def.name));
    def.tab.addEventListener('keydown', (e) => {
      const idx = tabDefs.indexOf(def);
      let next = null;
      if (e.key === 'ArrowRight') next = (idx + 1) % tabDefs.length;
      else if (e.key === 'ArrowLeft') next = (idx - 1 + tabDefs.length) % tabDefs.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabDefs.length - 1;
      if (next !== null) {
        e.preventDefault();
        setActiveTab(tabDefs[next].name, true);
      }
    });
  }
  $('to-fold-btn').addEventListener('click', () => setActiveTab('fold', true));
  $('export-svg-btn').addEventListener('click', handleExport);
  $('print-btn').addEventListener('click', handlePrint);

  $('fold-toggle-btn').addEventListener('click', () => {
    animateFold(state.foldProgress >= 0.999 ? 0 : 1);
  });
  $('fold-reset-btn').addEventListener('click', () => animateFold(0));
  $('fold-slider').addEventListener('input', (e) => {
    stopAnimation();
    const value = Number(e.target.value);
    state.foldProgress = Number.isFinite(value) ? Math.min(1, Math.max(0, value / 100)) : 0;
    renderFold();
  });

  $('preset-form').addEventListener('submit', handleSavePreset);
  $('preset-list').addEventListener('click', handlePresetClick);
  $('preset-name').addEventListener('input', () => {
    $('preset-error').textContent = '';
    $('preset-name').setAttribute('aria-invalid', 'false');
  });
}

function init() {
  state.presets = loadPresets();
  renderPresets();
  bindEvents();
  state.style = currentStyle();
  state.dims = {
    length: Number(inputs.length.value),
    width: Number(inputs.width.value),
    height: Number(inputs.height.value),
    thickness: Number(inputs.thickness.value),
  };
  if (!updateFromInputs()) {
    resetToDefaults();
  }
  setActiveTab('net');
}

init();
