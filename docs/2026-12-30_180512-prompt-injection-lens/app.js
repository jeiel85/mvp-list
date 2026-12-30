import {
  analyze,
  sanitize,
  assessRisk,
  validateInput,
  getSamples,
  buildReport,
  buildHistoryEntry,
  addHistoryEntry,
  HISTORY_KEY,
  HISTORY_LIMIT,
  HISTORY_TEXT_LIMIT,
  MAX_INPUT,
} from './logic.js';

const $ = (id) => document.getElementById(id);
const els = {
  inputPanel: $('input-panel'),
  input: $('input-text'),
  charCount: $('char-count'),
  error: $('input-error'),
  fileInput: $('file-input'),
  btnAnalyze: $('btn-analyze'),
  btnClear: $('btn-clear'),
  samples: $('sample-buttons'),
  resultPanel: $('result-panel'),
  resultTitle: $('result-title'),
  resultSource: $('result-source'),
  riskBadge: $('risk-badge'),
  riskMessage: $('risk-message'),
  statRow: $('stat-row'),
  safeState: $('safe-state'),
  findingList: $('finding-list'),
  sanitizeSummary: $('sanitize-summary'),
  appliedList: $('applied-list'),
  cleanText: $('clean-text'),
  optInstructions: $('opt-instructions'),
  btnCopyClean: $('btn-copy-clean'),
  btnCopyReport: $('btn-copy-report'),
  historyList: $('history-list'),
  historyEmpty: $('history-empty'),
  btnClearHistory: $('btn-clear-history'),
  toast: $('toast'),
};

const FILE_LIMIT_BYTES = 1024 * 1024;
const ALLOWED_EXT = /\.(txt|md|markdown|html?|csv|json|xml|log|ya?ml|js|css)$/i;
const SEV_LABEL = { high: '높음', medium: '보통', low: '낮음' };
const RISK_MESSAGE = {
  safe: '눈에 띄는 숨은 문자나 지시문이 없습니다. 그래도 낯선 출처의 글이라면 원문을 그대로 신뢰하지 마세요.',
  caution: '주의가 필요한 항목이 있습니다. 정리본을 쓰거나 원문을 꼼꼼히 확인한 뒤 붙여넣으세요.',
  danger: '위험 요소가 발견되었습니다. 원문을 그대로 AI에 붙여넣지 말고 정리본을 사용하세요.',
};

const state = {
  text: '',
  source: { kind: 'paste', label: '붙여넣은 텍스트' },
  findings: [],
  risk: null,
  clean: null,
  history: [],
  toastTimer: 0,
};
let storageWarned = false;

function makeEl(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function clearNode(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function defaultSource() {
  return { kind: 'paste', label: '붙여넣은 텍스트' };
}

function hashText(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function formatTime(ts) {
  try {
    return new Date(ts).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function formatBytes(n) {
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)}MB`;
  return `${Math.ceil(n / 1024)}KB`;
}

function showToast(message, isError = false) {
  clearTimeout(state.toastTimer);
  els.toast.textContent = message;
  els.toast.classList.toggle('is-error', Boolean(isError));
  els.toast.hidden = false;
  state.toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 2800);
}

function showError(message) {
  els.error.textContent = message;
  els.error.className = 'message error';
  els.error.hidden = false;
}

function hideError() {
  els.error.hidden = true;
  els.error.textContent = '';
}

function updateCharCount() {
  const len = els.input.value.length;
  const over = len > MAX_INPUT;
  els.charCount.textContent = `${len.toLocaleString('ko-KR')}자${over ? ' · 최대 초과' : ''}`;
  els.charCount.classList.toggle('over', over);
}

function invalidateResult() {
  state.findings = [];
  state.risk = null;
  state.clean = null;
  els.resultPanel.hidden = true;
  clearNode(els.findingList);
  clearNode(els.appliedList);
  els.cleanText.value = '';
}

function scrollToResult() {
  if (typeof els.resultTitle.focus === 'function') {
    try {
      els.resultTitle.focus({ preventScroll: true });
    } catch {
      els.resultTitle.focus();
    }
  }
  if (typeof els.resultPanel.scrollIntoView === 'function') {
    els.resultPanel.scrollIntoView({ block: 'start' });
  }
}

function computeClean() {
  return sanitize(state.text, state.findings, { removeInstructions: els.optInstructions.checked });
}

function renderStats() {
  clearNode(els.statRow);
  const sumGroup = (groups) =>
    state.findings.filter((f) => groups.includes(f.group)).reduce((n, f) => n + f.count, 0);
  const cells = [
    { value: sumGroup(['unicode']), label: '숨은 문자' },
    { value: sumGroup(['html', 'url']), label: '숨김·의심 URL' },
    { value: sumGroup(['instruction']), label: 'AI 지시문' },
  ];
  for (const c of cells) {
    const box = makeEl('div', 'stat');
    box.append(makeEl('span', 'stat-value', c.value.toLocaleString('ko-KR')));
    box.append(makeEl('span', 'stat-label', c.label));
    els.statRow.append(box);
  }
}

function renderFindings() {
  clearNode(els.findingList);
  for (const f of state.findings) {
    const li = makeEl('li', 'finding sev-' + f.severity);
    const details = makeEl('details');
    details.open = f.severity === 'high' || state.findings.length <= 3;
    const summary = makeEl('summary');
    summary.append(
      makeEl('span', 'finding-title', f.title),
      makeEl('span', 'sev-pill sev-' + f.severity, `${SEV_LABEL[f.severity] || f.severity}`),
      makeEl('span', 'count-pill', `${f.count.toLocaleString('ko-KR')}개`),
    );
    const chevron = makeEl('span', 'chevron', '▾');
    chevron.setAttribute('aria-hidden', 'true');
    summary.append(chevron);
    details.append(summary);

    const body = makeEl('div', 'finding-body');
    body.append(makeEl('p', '', f.explanation));
    const list = makeEl('ul', 'item-list');
    for (const it of f.items.slice(0, 5)) {
      const item = makeEl('li');
      item.append(makeEl('code', '', String(it.preview)));
      if (it.detail) item.append(makeEl('span', 'item-detail', it.detail));
      list.append(item);
    }
    if (f.count > 5) {
      const more = f.count - 5;
      list.append(
        makeEl('li', 'more-items', `외 ${more.toLocaleString('ko-KR')}개 더 있습니다. 정리본에는 모두 반영됩니다.`),
      );
    }
    body.append(list);
    details.append(body);
    li.append(details);
    els.findingList.append(li);
  }
}

function renderApplied() {
  clearNode(els.appliedList);
  const clean = state.clean;
  if (!clean) return;
  const kinds = clean.applied.length;
  els.sanitizeSummary.textContent = kinds
    ? `문자 ${clean.removedChars.toLocaleString('ko-KR')}자 삭제 · ${kinds}종류 ${clean.applied.reduce((n, a) => n + a.count, 0).toLocaleString('ko-KR')}건 정리됨`
    : '제거된 항목이 없습니다. 원문이 그대로 유지됩니다.';
  for (const a of clean.applied) {
    const li = makeEl(
      'li',
      a.replacement ? 'is-url' : '',
      `${a.title} ${a.count.toLocaleString('ko-KR')}개 ${a.replacement ? '치환' : '제거'}`,
    );
    els.appliedList.append(li);
  }
  els.cleanText.value = clean.text;
}

function renderResult() {
  const { risk, clean, source } = state;
  els.resultPanel.hidden = false;
  els.resultSource.textContent = `${source.label} · 원문 ${state.text.length.toLocaleString('ko-KR')}자 → 정리 후 ${clean.text.length.toLocaleString('ko-KR')}자`;
  els.riskBadge.className = 'risk-badge risk-' + risk.level;
  els.riskBadge.textContent = risk.label;
  els.riskMessage.textContent = RISK_MESSAGE[risk.level] || '';
  renderStats();
  els.safeState.hidden = state.findings.length > 0;
  els.findingList.hidden = state.findings.length === 0;
  renderFindings();
  renderApplied();
}

function runAnalysis(source) {
  const text = els.input.value;
  const check = validateInput(text);
  if (!check.ok) {
    showError(check.error);
    invalidateResult();
    els.input.focus();
    return false;
  }
  hideError();
  state.text = text;
  state.source = source || defaultSource();
  state.findings = analyze(text);
  state.risk = assessRisk(state.findings);
  state.clean = computeClean();
  renderResult();
  addToHistory();
  return true;
}

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidEntry).slice(0, HISTORY_LIMIT);
  } catch {
    return [];
  }
}

function isValidEntry(e) {
  return Boolean(
    e &&
      typeof e.id === 'string' &&
      typeof e.text === 'string' &&
      typeof e.ts === 'number' &&
      typeof e.label === 'string' &&
      ['safe', 'caution', 'danger'].includes(e.level),
  );
}

function saveHistory() {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(state.history));
    return true;
  } catch {
    try {
      state.history = state.history.slice(0, 2);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(state.history));
      return true;
    } catch {
      return false;
    }
  }
}

function renderHistory() {
  clearNode(els.historyList);
  els.historyEmpty.hidden = state.history.length > 0;
  for (const entry of state.history) {
    const li = makeEl('li');
    const btn = makeEl('button', 'history-item');
    btn.type = 'button';
    btn.title = `${entry.label} 다시 열기`;
    const dot = makeEl('span', 'history-dot level-' + entry.level);
    dot.setAttribute('aria-hidden', 'true');
    const main = makeEl('span', 'history-main');
    main.append(makeEl('span', 'history-label', entry.label + (entry.truncated ? ' (앞부분)' : '')));
    main.append(
      makeEl(
        'span',
        'history-meta',
        `${formatTime(entry.ts)} · ${entry.riskLabel} · ${entry.findingCount}종 ${entry.itemCount}건`,
      ),
    );
    const arrow = makeEl('span', 'history-arrow', '›');
    arrow.setAttribute('aria-hidden', 'true');
    btn.append(dot, main, arrow);
    btn.addEventListener('click', () => restoreEntry(entry));
    li.append(btn);
    els.historyList.append(li);
  }
}

function addToHistory() {
  const id = `${state.source.kind}-${hashText(state.text)}-${state.text.length}`;
  const entry = buildHistoryEntry({
    id,
    text: state.text,
    risk: state.risk,
    source: state.source.kind,
    label: state.source.label,
    now: Date.now(),
  });
  state.history = addHistoryEntry(state.history, entry, HISTORY_LIMIT);
  const saved = saveHistory();
  if (!saved && !storageWarned) {
    storageWarned = true;
    showToast('브라우저 저장소를 쓸 수 없어 기록은 이 화면에서만 유지됩니다.');
  }
  renderHistory();
}

function restoreEntry(entry) {
  els.input.value = entry.text;
  updateCharCount();
  hideError();
  const source = { kind: entry.source || 'paste', label: entry.label || '붙여넣은 텍스트' };
  if (runAnalysis(source)) {
    if (entry.truncated) {
      showToast(`긴 문서는 앞부분 ${HISTORY_TEXT_LIMIT.toLocaleString('ko-KR')}자만 저장되어 있어 앞부분만 열었습니다.`);
    }
    scrollToResult();
  }
}

function renderSamples() {
  clearNode(els.samples);
  for (const s of getSamples()) {
    const btn = makeEl('button', 'sample-btn');
    btn.type = 'button';
    btn.title = s.description;
    btn.append(makeEl('span', '', s.title), makeEl('span', 'sample-desc', s.description));
    btn.addEventListener('click', () => {
      els.input.value = s.text;
      updateCharCount();
      hideError();
      const source = { kind: 'sample', label: `예시 · ${s.title}` };
      if (runAnalysis(source)) scrollToResult();
    });
    els.samples.append(btn);
  }
}

function readFile(file) {
  if (!file) return;
  const name = file.name || '선택한 파일';
  const extOk = ALLOWED_EXT.test(name) || Boolean(file.type && file.type.startsWith('text/'));
  if (!extOk) {
    showError(`텍스트 파일만 열 수 있습니다. (.txt, .md, .html, .csv, .json 등) — ${name}`);
    showToast('지원하지 않는 파일 형식입니다.', true);
    return;
  }
  if (file.size > FILE_LIMIT_BYTES) {
    showError(`파일이 너무 큽니다. 1MB 이하만 열 수 있습니다. (${formatBytes(file.size)})`);
    showToast('파일이 너무 큽니다.', true);
    return;
  }
  file
    .text()
    .then((text) => {
      els.input.value = text;
      updateCharCount();
      hideError();
      const source = { kind: 'file', label: name };
      if (runAnalysis(source)) scrollToResult();
    })
    .catch(() => {
      showError('파일을 읽지 못했습니다. 다른 텍스트 파일로 다시 시도해 주세요.');
      showToast('파일을 읽지 못했습니다.', true);
    });
}

async function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 아래의 예비 방식으로 다시 시도한다.
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '0';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

async function handleCopyClean() {
  if (!state.clean) {
    showToast('먼저 검사를 실행해 주세요.', true);
    return;
  }
  if (!state.clean.text.trim()) {
    showToast('정리본이 비어 있어 복사할 내용이 없습니다.', true);
    return;
  }
  const ok = await copyText(state.clean.text);
  showToast(ok ? '정리본을 복사했습니다. AI 도구에 붙여넣어 보세요.' : '복사하지 못했습니다. 정리본 영역을 직접 선택해 복사해 주세요.', !ok);
}

async function handleCopyReport() {
  if (!state.risk || !state.clean) {
    showToast('먼저 검사를 실행해 주세요.', true);
    return;
  }
  const report = buildReport({
    findings: state.findings,
    risk: state.risk,
    sanitized: state.clean,
    sourceLabel: state.source.label,
    generatedAt: new Date(),
  });
  const ok = await copyText(report);
  showToast(ok ? '검사 보고서를 마크다운으로 복사했습니다.' : '복사하지 못했습니다. 다시 시도해 주세요.', !ok);
}

function clearAll() {
  els.input.value = '';
  state.source = defaultSource();
  updateCharCount();
  hideError();
  invalidateResult();
  els.input.focus();
  showToast('입력과 결과를 비웠습니다. 기록은 아래에 남아 있습니다.');
}

function bindEvents() {
  els.btnAnalyze.addEventListener('click', () => {
    if (runAnalysis(state.source)) scrollToResult();
  });
  els.btnClear.addEventListener('click', clearAll);
  els.input.addEventListener('input', () => {
    state.source = defaultSource();
    updateCharCount();
    hideError();
    invalidateResult();
  });
  els.input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (runAnalysis(state.source)) scrollToResult();
    }
  });
  els.fileInput.addEventListener('change', () => {
    const file = els.fileInput.files && els.fileInput.files[0];
    readFile(file);
    els.fileInput.value = '';
  });
  els.inputPanel.addEventListener('dragover', (e) => {
    if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    els.inputPanel.classList.add('dragging');
  });
  els.inputPanel.addEventListener('dragleave', (e) => {
    if (!els.inputPanel.contains(e.relatedTarget)) els.inputPanel.classList.remove('dragging');
  });
  els.inputPanel.addEventListener('drop', (e) => {
    e.preventDefault();
    els.inputPanel.classList.remove('dragging');
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    readFile(file);
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());
  els.optInstructions.addEventListener('change', () => {
    if (!state.risk || !state.findings) return;
    state.clean = computeClean();
    renderApplied();
  });
  els.btnCopyClean.addEventListener('click', handleCopyClean);
  els.btnCopyReport.addEventListener('click', handleCopyReport);
  els.btnClearHistory.addEventListener('click', () => {
    state.history = [];
    saveHistory();
    renderHistory();
    showToast('검사 기록을 모두 비웠습니다.');
  });
}

function init() {
  state.history = loadHistory();
  renderSamples();
  renderHistory();
  updateCharCount();
  bindEvents();
}

init();
