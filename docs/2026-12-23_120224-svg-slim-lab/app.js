import { PRESETS, optimizeSvg } from './logic.js';
import {
  HISTORY_KEY, HISTORY_LIMIT, addHistory, estimateGzipBytes, formatBytes, formatWhen,
  parseHistory, removeHistory, safeFilename, savedPercent, suggestName, validateSvg,
} from './util.js';
import { SAMPLE_ICON, SAMPLE_ILLUSTRATION } from './samples.js';

const $ = (id) => document.getElementById(id);
const els = {
  input: $('svg-input'), inputError: $('input-error'), dropzone: $('dropzone'),
  fileBtn: $('file-btn'), fileInput: $('file-input'), optimizeBtn: $('optimize-btn'),
  sampleIcon: $('sample-icon'), sampleIllustration: $('sample-illustration'), clearBtn: $('clear-btn'),
  presetDesc: $('preset-desc'), presetRadios: [...document.querySelectorAll('input[name="preset"]')],
  resultEmpty: $('result-empty'), result: $('result'), resultPreset: $('result-preset'),
  statOriginal: $('stat-original'), statOptimized: $('stat-optimized'), statSaved: $('stat-saved'),
  statPercent: $('stat-percent'), statGzip: $('stat-gzip'), statGzipNote: $('stat-gzip-note'),
  paneOriginal: $('pane-original'), paneOptimized: $('pane-optimized'),
  previewOriginal: $('preview-original'), previewOptimized: $('preview-optimized'),
  captionOriginal: $('caption-original'), captionOptimized: $('caption-optimized'),
  copyBtn: $('copy-btn'), downloadBtn: $('download-btn'), saveBtn: $('save-btn'),
  transformList: $('transform-list'), transformsNone: $('transforms-none'), optimizedCode: $('optimized-code'),
  historyCount: $('history-count'), historyEmpty: $('history-empty'), historyList: $('history-list'),
  historyClear: $('history-clear'), toast: $('toast'),
};

const state = {
  result: null,
  original: '',
  previewUrls: [],
  autoTimer: null,
  toastTimer: null,
  history: [],
};

function showToast(message, isError = false) {
  clearTimeout(state.toastTimer);
  els.toast.textContent = message;
  els.toast.classList.toggle('is-error', Boolean(isError));
  els.toast.classList.add('show');
  state.toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2600);
}

function setError(message) {
  if (message) {
    els.inputError.textContent = message;
    els.inputError.hidden = false;
    els.input.setAttribute('aria-invalid', 'true');
  } else {
    els.inputError.textContent = '';
    els.inputError.hidden = true;
    els.input.removeAttribute('aria-invalid');
  }
}

function getPresetId() {
  const checked = els.presetRadios.find((radio) => radio.checked);
  return checked && PRESETS[checked.value] ? checked.value : 'icon';
}

function setPreset(id) {
  const preset = PRESETS[id] || PRESETS.icon;
  els.presetRadios.forEach((radio) => { radio.checked = radio.value === preset.id; });
  els.presetDesc.textContent = preset.desc;
}

function loadHistory() {
  try {
    return parseHistory(localStorage.getItem(HISTORY_KEY));
  } catch {
    return [];
  }
}

function persistHistory() {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(state.history));
    return true;
  } catch {
    return false;
  }
}

function revokePreviews() {
  state.previewUrls.forEach((url) => {
    try { URL.revokeObjectURL(url); } catch { /* ignore */ }
  });
  state.previewUrls = [];
}

function setPreview(pane, img, svg) {
  pane.classList.remove('is-broken');
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  state.previewUrls.push(url);
  img.onload = () => pane.classList.remove('is-broken');
  img.onerror = () => pane.classList.add('is-broken');
  img.src = url;
}

function clearResult() {
  state.result = null;
  state.original = '';
  revokePreviews();
  els.result.hidden = true;
  els.resultEmpty.hidden = false;
  els.resultPreset.hidden = true;
  els.transformList.replaceChildren();
  els.transformsNone.hidden = true;
  els.optimizedCode.textContent = '';
  els.previewOriginal.removeAttribute('src');
  els.previewOptimized.removeAttribute('src');
  els.paneOriginal.classList.remove('is-broken');
  els.paneOptimized.classList.remove('is-broken');
}

function renderTransforms(transforms) {
  els.transformList.replaceChildren();
  els.transformsNone.hidden = transforms.length > 0;
  transforms.forEach((item) => {
    const li = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = item.label;
    const saved = document.createElement('span');
    saved.className = 'saved';
    saved.textContent = `-${formatBytes(item.saved)}`;
    li.append(label, saved);
    els.transformList.append(li);
  });
}

function renderResult(result, originalSvg) {
  revokePreviews();
  state.result = result;
  state.original = originalSvg;

  els.resultEmpty.hidden = true;
  els.result.hidden = false;
  els.resultPreset.hidden = false;
  els.resultPreset.textContent = `${PRESETS[result.preset].label} 프리셋`;

  els.statOriginal.textContent = formatBytes(result.originalBytes);
  els.statOptimized.textContent = formatBytes(result.optimizedBytes);
  const pct = savedPercent(result.originalBytes, result.optimizedBytes);
  if (result.savedBytes >= 0) {
    els.statSaved.textContent = `-${formatBytes(result.savedBytes)}`;
    els.statPercent.textContent = `(${pct}%)`;
  } else {
    els.statSaved.textContent = `+${formatBytes(Math.abs(result.savedBytes))}`;
    els.statPercent.textContent = `(${pct}%)`;
  }

  const gzipBefore = estimateGzipBytes(originalSvg);
  const gzipAfter = estimateGzipBytes(result.svg);
  els.statGzip.textContent = formatBytes(gzipAfter);
  els.statGzipNote.textContent = `원본 ${formatBytes(gzipBefore)} → ${formatBytes(gzipAfter)}`;

  els.captionOriginal.textContent = formatBytes(result.originalBytes);
  els.captionOptimized.textContent = formatBytes(result.optimizedBytes);
  setPreview(els.paneOriginal, els.previewOriginal, originalSvg);
  setPreview(els.paneOptimized, els.previewOptimized, result.svg);

  renderTransforms(result.transforms);
  els.optimizedCode.textContent = result.svg;
}

function optimizeFromInput({ explicit = false } = {}) {
  clearTimeout(state.autoTimer);
  const raw = els.input.value;
  const check = validateSvg(raw);
  if (!check.ok) {
    if (!explicit && !raw.trim()) {
      setError('');
      clearResult();
      return;
    }
    setError(check.error);
    clearResult();
    return;
  }
  setError('');
  const result = optimizeSvg(check.svg, getPresetId());
  renderResult(result, check.svg);
}

function scheduleAuto() {
  clearTimeout(state.autoTimer);
  if (!els.input.value.trim()) {
    setError('');
    clearResult();
    return;
  }
  state.autoTimer = setTimeout(() => optimizeFromInput(), 320);
}

async function handleFile(file) {
  if (!file) return;
  if (file.size > 2_000_000) {
    setError('파일이 너무 커요. 2MB 이하의 SVG 파일만 열 수 있어요.');
    clearResult();
    return;
  }
  try {
    const text = await file.text();
    els.input.value = text;
    optimizeFromInput({ explicit: true });
    showToast(`파일을 읽었어요: ${file.name}`);
  } catch {
    setError('파일을 읽지 못했어요. 다시 시도해 주세요.');
    clearResult();
  }
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through to legacy path */ }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

async function copyResult() {
  if (!state.result) {
    showToast('먼저 SVG를 최적화해 주세요.');
    return;
  }
  const ok = await copyText(state.result.svg);
  showToast(ok ? '최적화된 SVG를 클립보드에 복사했어요.' : '복사에 실패했어요. 코드 보기에서 직접 선택해 복사하세요.', !ok);
}

function downloadResult() {
  if (!state.result) {
    showToast('먼저 SVG를 최적화해 주세요.');
    return;
  }
  try {
    const name = safeFilename(suggestName(state.original));
    const url = URL.createObjectURL(new Blob([state.result.svg], { type: 'image/svg+xml;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    showToast(`내려받기 시작: ${name}`);
  } catch {
    showToast('다운로드에 실패했어요. 코드 보기에서 직접 복사해 보세요.', true);
  }
}

function saveResult() {
  if (!state.result) {
    showToast('먼저 SVG를 최적화해 주세요.');
    return;
  }
  if (state.result.svg.length > 400_000) {
    showToast('결과가 너무 커서 기록에 저장할 수 없어요(약 400KB 이하).', true);
    return;
  }
  const item = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: suggestName(state.original),
    savedAt: Date.now(),
    originalBytes: state.result.originalBytes,
    optimizedBytes: state.result.optimizedBytes,
    preset: state.result.preset,
    svg: state.result.svg,
  };
  state.history = addHistory(state.history, item, HISTORY_LIMIT);
  if (!persistHistory()) {
    showToast('브라우저 저장 공간이 부족해 기록을 저장하지 못했어요.', true);
    return;
  }
  renderHistory();
  showToast('기록에 저장했어요. 이 브라우저에만 남아요.');
}

function renderHistory() {
  els.historyList.replaceChildren();
  const items = state.history;
  els.historyCount.textContent = items.length ? `${items.length}개` : '';
  els.historyEmpty.hidden = items.length > 0;
  els.historyClear.disabled = items.length === 0;
  items.forEach((item) => {
    const li = document.createElement('li');
    li.className = 'history-item';

    const info = document.createElement('div');
    info.className = 'history-info';
    const name = document.createElement('p');
    name.className = 'history-name';
    name.textContent = item.name;
    const meta = document.createElement('p');
    meta.className = 'history-meta';
    const presetLabel = PRESETS[item.preset] ? PRESETS[item.preset].label : '아이콘';
    meta.textContent = `${formatWhen(item.savedAt)} · ${formatBytes(item.originalBytes)} → ${formatBytes(item.optimizedBytes)} · ${presetLabel}`;
    info.append(name, meta);

    const buttons = document.createElement('div');
    buttons.className = 'history-buttons';
    const load = document.createElement('button');
    load.type = 'button';
    load.className = 'btn btn-quiet';
    load.dataset.action = 'load';
    load.dataset.id = item.id;
    load.textContent = '불러오기';
    load.setAttribute('aria-label', `${item.name} 불러오기`);
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'btn btn-quiet';
    del.dataset.action = 'delete';
    del.dataset.id = item.id;
    del.textContent = '삭제';
    del.setAttribute('aria-label', `${item.name} 기록 삭제`);
    buttons.append(load, del);

    li.append(info, buttons);
    els.historyList.append(li);
  });
}

function onHistoryClick(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  if (action === 'load') {
    const item = state.history.find((entry) => entry.id === id);
    if (!item) return;
    els.input.value = item.svg;
    setPreset(item.preset);
    optimizeFromInput({ explicit: true });
    els.input.scrollIntoView({ behavior: 'smooth', block: 'center' });
    els.input.focus({ preventScroll: true });
    showToast(`기록을 불러왔어요: ${item.name}`);
  } else if (action === 'delete') {
    state.history = removeHistory(state.history, id);
    if (!persistHistory()) showToast('기록 변경을 저장하지 못했어요.', true);
    renderHistory();
    showToast('기록에서 삭제했어요.');
  }
}

function clearHistory() {
  if (!state.history.length) {
    showToast('지울 기록이 없어요.');
    return;
  }
  state.history = [];
  if (!persistHistory()) showToast('기록 변경을 저장하지 못했어요.', true);
  renderHistory();
  showToast('기록을 모두 지웠어요.');
}

function loadSample(text, presetId, message) {
  els.input.value = text;
  setPreset(presetId);
  optimizeFromInput({ explicit: true });
  showToast(message);
}

function bindEvents() {
  els.optimizeBtn.addEventListener('click', () => {
    optimizeFromInput({ explicit: true });
    if (!els.result.hidden && window.matchMedia('(max-width: 899px)').matches) {
      els.result.closest('.card').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
  els.input.addEventListener('input', scheduleAuto);
  els.input.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      optimizeFromInput({ explicit: true });
    }
  });
  els.presetRadios.forEach((radio) => {
    radio.addEventListener('change', () => {
      setPreset(getPresetId());
      if (els.input.value.trim()) optimizeFromInput({ explicit: true });
    });
  });
  els.sampleIcon.addEventListener('click', () => loadSample(SAMPLE_ICON, 'icon', '아이콘 예시를 불러왔어요.'));
  els.sampleIllustration.addEventListener('click', () => loadSample(SAMPLE_ILLUSTRATION, 'illustration', '일러스트 예시를 불러왔어요.'));
  els.clearBtn.addEventListener('click', () => {
    clearTimeout(state.autoTimer);
    els.input.value = '';
    setError('');
    clearResult();
    els.input.focus();
    showToast('입력을 비웠어요.');
  });

  els.fileBtn.addEventListener('click', () => els.fileInput.click());
  els.fileInput.addEventListener('change', () => {
    const file = els.fileInput.files && els.fileInput.files[0];
    els.fileInput.value = '';
    handleFile(file);
  });

  ['dragenter', 'dragover'].forEach((type) => {
    els.dropzone.addEventListener(type, (event) => {
      event.preventDefault();
      els.dropzone.classList.add('drag-over');
    });
  });
  els.dropzone.addEventListener('dragleave', (event) => {
    if (!els.dropzone.contains(event.relatedTarget)) els.dropzone.classList.remove('drag-over');
  });
  els.dropzone.addEventListener('drop', (event) => {
    event.preventDefault();
    els.dropzone.classList.remove('drag-over');
    const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    if (file) handleFile(file);
  });

  els.copyBtn.addEventListener('click', copyResult);
  els.downloadBtn.addEventListener('click', downloadResult);
  els.saveBtn.addEventListener('click', saveResult);
  els.historyList.addEventListener('click', onHistoryClick);
  els.historyClear.addEventListener('click', clearHistory);
}

function init() {
  state.history = loadHistory();
  setPreset('icon');
  renderHistory();
  clearResult();
  bindEvents();
}

init();
