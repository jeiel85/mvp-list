import {
  LEVELS, LEVEL_LABELS, FORMATS, FORMAT_NAME, MAX_INDEX_BYTES, MAX_INDEX_LINES, COPY_LINE_LIMIT,
  defaultFilters, normalizeFilters, validateFilters, filterEntries, computeLevelCounts,
  parseLine, detectFormat, buildHistogram, splitIncrementalLines, looksBinary,
  formatBytes, formatCount, formatTimestamp, formatRowTime, formatClock,
  msToInputValue, inputValueToMs, indexNotice,
  buildExportText, buildCopyText, parsePresets, serializePresets,
  buildPreset, upsertPreset, removePreset, sampleLogLines,
} from './logic.mjs';

const STORAGE_KEY = 'log-sluice.presets.v1';
const ROW_H = 26;
const CHUNK_BYTES = 1024 * 1024;
const BUCKETS = 36;
const HIST_H = 120;
const HIST_PAD_X = 8;

const $ = (id) => document.getElementById(id);

const el = {
  pickBtn: $('pickBtn'), sampleBtn: $('sampleBtn'), fileInput: $('fileInput'), dropzone: $('dropzone'),
  loadStatus: $('loadStatus'), fileCard: $('fileCard'), fileName: $('fileName'), fileSize: $('fileSize'),
  indexedInfo: $('indexedInfo'), formatSelect: $('formatSelect'), formatHint: $('formatHint'),
  loadWarning: $('loadWarning'), clearBtn: $('clearBtn'),
  matchSummary: $('matchSummary'), queryInput: $('queryInput'), useRegex: $('useRegex'),
  caseSensitive: $('caseSensitive'), queryError: $('queryError'), timeError: $('timeError'),
  levelSelect: $('levelSelect'), fromInput: $('fromInput'), toInput: $('toInput'), resetBtn: $('resetBtn'),
  prevBtn: $('prevBtn'), nextBtn: $('nextBtn'), matchPosition: $('matchPosition'), levelCounts: $('levelCounts'),
  histogram: $('histogram'), histEmpty: $('histEmpty'),
  copyBtn: $('copyBtn'), exportBtn: $('exportBtn'),
  viewer: $('viewer'), viewerBody: $('viewerBody'), viewerContent: $('viewerContent'),
  viewerEmpty: $('viewerEmpty'), emptyTitle: $('emptyTitle'), emptyBody: $('emptyBody'), viewerFooter: $('viewerFooter'),
  presetName: $('presetName'), savePresetBtn: $('savePresetBtn'), presetSelect: $('presetSelect'),
  applyPresetBtn: $('applyPresetBtn'), deletePresetBtn: $('deletePresetBtn'), presetStatus: $('presetStatus'),
  toast: $('toast'),
};

const state = {
  lines: [],
  entries: [],
  indices: [],
  fileName: '',
  fileSize: 0,
  totalFileBytes: 0,
  bytesRead: 0,
  truncated: false,
  binary: false,
  loading: false,
  loadToken: 0,
  detect: { id: 'none', name: FORMAT_NAME.none, matched: 0, sampled: 0 },
  formatId: 'none',
  formatMode: 'auto',
  filters: defaultFilters(),
  searchActive: false,
  cursor: -1,
  hist: null,
  highlightBucket: null,
  presets: [],
};

let toastTimer = 0;
let resizeRaf = 0;

function showToast(message) {
  el.toast.textContent = message;
  el.toast.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastTimer = 0;
    el.toast.hidden = true;
  }, 2800);
}

function setStatus(node, message, kind = '') {
  node.textContent = message;
  node.className = 'status' + (kind ? ' ' + kind : '');
}

function setFieldError(node, message) {
  node.textContent = message || '';
  node.hidden = !message;
}

function buildSelectOptions() {
  el.formatSelect.add(new Option('감지 안 함 / 시간 없음', 'none'));
  for (const f of FORMATS) el.formatSelect.add(new Option(f.name, f.id));
  el.levelSelect.add(new Option(LEVEL_LABELS.ALL, 'ALL'));
  for (const lv of LEVELS) el.levelSelect.add(new Option(LEVEL_LABELS[lv], lv));
}

function paintFilters(raw) {
  const f = normalizeFilters(raw);
  el.levelSelect.value = f.level;
  el.queryInput.value = f.query;
  el.useRegex.checked = f.useRegex;
  el.caseSensitive.checked = f.caseSensitive;
  el.fromInput.value = f.from === null ? '' : msToInputValue(f.from);
  el.toInput.value = f.to === null ? '' : msToInputValue(f.to);
}

function readFilters() {
  return normalizeFilters({
    level: el.levelSelect.value,
    from: el.fromInput.value ? inputValueToMs(el.fromInput.value, false) : null,
    to: el.toInput.value ? inputValueToMs(el.toInput.value, true) : null,
    query: el.queryInput.value,
    useRegex: el.useRegex.checked,
    caseSensitive: el.caseSensitive.checked,
  });
}

function updateSummary() {
  const total = state.entries.length;
  const shown = state.indices.length;
  if (state.loading) el.matchSummary.textContent = '인덱싱 중…';
  else if (!total) el.matchSummary.textContent = '표시할 줄 없음';
  else el.matchSummary.textContent = `표시 ${formatCount(shown)} / 전체 ${formatCount(total)}줄`;

  const box = el.levelCounts;
  box.replaceChildren();
  if (!total || !shown) {
    box.hidden = true;
  } else {
    const counts = computeLevelCounts(state.entries, state.indices);
    for (const lv of LEVELS) {
      if (!counts[lv]) continue;
      const chip = document.createElement('span');
      chip.className = `level-chip c-${lv}`;
      const name = document.createElement('span');
      name.textContent = lv === 'OTHER' ? '기타' : lv;
      const num = document.createElement('b');
      num.textContent = formatCount(counts[lv]);
      chip.append(name, num);
      box.appendChild(chip);
    }
    box.hidden = box.childElementCount === 0;
  }

  if (!total && !state.loading) el.viewerFooter.textContent = '';
  else if (state.loading) el.viewerFooter.textContent = '파일을 조각내 읽는 중입니다.';
  else {
    const parts = [`표시 ${formatCount(shown)}줄`, `원본 ${formatCount(total)}줄`];
    if (state.truncated) parts.push('앞부분만 인덱싱됨');
    el.viewerFooter.textContent = parts.join(' · ');
  }
}

function updateSearchNav() {
  const total = state.indices.length;
  if (!state.searchActive) el.matchPosition.textContent = '검색어를 입력하세요';
  else if (!total) el.matchPosition.textContent = '일치 항목 없음';
  else el.matchPosition.textContent = `${formatCount(state.cursor + 1)} / ${formatCount(total)}`;
}

function histGeometry(width, n) {
  const plotW = Math.max(40, width - HIST_PAD_X * 2);
  const gap = n > 40 ? 1 : 2;
  const bw = Math.max(1, (plotW - gap * (n - 1)) / n);
  return { gap, bw };
}

function drawHistogram() {
  const canvas = el.histogram;
  const h = state.hist;
  const width = Math.max(240, Math.round(canvas.clientWidth || 320));
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const pxW = Math.round(width * dpr);
  const pxH = Math.round(HIST_H * dpr);
  if (canvas.width !== pxW) canvas.width = pxW;
  if (canvas.height !== pxH) canvas.height = pxH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, HIST_H);

  if (!h || !h.hasTime || !h.buckets.length) {
    el.histEmpty.hidden = !!state.loading;
    if (!state.loading) canvas.setAttribute('aria-label', '시간 정보가 있는 줄이 없어 분포를 그릴 수 없습니다.');
    canvas.classList.remove('clickable');
    return;
  }

  el.histEmpty.hidden = true;
  canvas.classList.add('clickable');
  const padTop = 10;
  const padBottom = 22;
  const plotH = HIST_H - padTop - padBottom;
  const n = h.buckets.length;
  const { gap, bw } = histGeometry(width, n);

  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(147, 174, 185, 0.16)';
  for (let g = 0; g <= 2; g++) {
    const y = Math.round(padTop + (plotH / 2) * g) + 0.5;
    ctx.beginPath();
    ctx.moveTo(HIST_PAD_X, y);
    ctx.lineTo(width - HIST_PAD_X, y);
    ctx.stroke();
  }

  const baseY = padTop + plotH;
  for (let i = 0; i < n; i++) {
    const b = h.buckets[i];
    const x = HIST_PAD_X + i * (bw + gap);
    if (!b.count) {
      ctx.fillStyle = 'rgba(147, 174, 185, 0.18)';
      ctx.fillRect(x, baseY - 2, Math.max(1, bw), 2);
      continue;
    }
    const bh = Math.max(3, Math.round((b.count / h.maxCount) * plotH));
    const grad = ctx.createLinearGradient(0, baseY - bh, 0, baseY);
    if (state.highlightBucket === i) {
      grad.addColorStop(0, '#fde68a');
      grad.addColorStop(1, '#f59e0b');
    } else {
      grad.addColorStop(0, '#5eead4');
      grad.addColorStop(1, '#0d9488');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(x, baseY - bh, Math.max(1, bw), bh);
  }

  ctx.fillStyle = '#93aeb9';
  ctx.font = '11px system-ui, -apple-system, "Malgun Gothic", sans-serif';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillText(formatClock(h.min), HIST_PAD_X, HIST_H - 6);
  ctx.textAlign = 'right';
  ctx.fillText(formatClock(h.max), width - HIST_PAD_X, HIST_H - 6);
  if (width > 300) {
    ctx.textAlign = 'center';
    ctx.fillText(formatClock(Math.round((h.min + h.max) / 2)), width / 2, HIST_H - 6);
  }
  canvas.setAttribute(
    'aria-label',
    `시간대별 일치 줄 분포: 시간 있는 일치 줄 ${formatCount(h.total)}줄, 구간 ${n}개, 가장 많은 구간 ${formatCount(h.maxCount)}줄. 막대를 누르면 그 구간이 시간 필터로 적용됩니다.`
  );
}

function applyFilters(opts = {}) {
  state.filters = readFilters();
  const errors = validateFilters(state.filters);
  setFieldError(el.queryError, errors.find((e) => e.startsWith('정규식')) || '');
  setFieldError(el.timeError, errors.find((e) => e.startsWith('시작 시간')) || '');

  state.indices = filterEntries(state.entries, state.filters);
  const f = state.filters;
  state.searchActive = f.useRegex ? f.query !== '' : f.query.trim() !== '';
  if (!state.searchActive) state.cursor = -1;
  else if (opts.keepCursor && state.cursor >= 0) state.cursor = Math.min(state.cursor, Math.max(0, state.indices.length - 1));
  else state.cursor = state.indices.length ? 0 : -1;

  state.hist = buildHistogram(state.entries, state.indices, BUCKETS);
  updateSummary();
  updateSearchNav();
  drawHistogram();
  renderViewer();
  if (state.searchActive && state.cursor >= 0 && !opts.noScroll) scrollToCursor();
}

function showViewerEmpty(title, body) {
  el.viewerEmpty.hidden = false;
  el.emptyTitle.textContent = title;
  el.emptyBody.textContent = body;
  el.viewerContent.hidden = true;
  el.viewerContent.replaceChildren();
  el.viewerBody.style.height = '0px';
}

function renderViewer() {
  const total = state.indices.length;
  if (state.loading) {
    showViewerEmpty('인덱싱 중…', '파일을 브라우저 안에서 조각내 읽고 있습니다. 잠시만 기다려 주세요.');
    return;
  }
  if (!state.entries.length) {
    showViewerEmpty('아직 로그가 없습니다', '위에서 로그 파일을 고르거나 샘플 로그 보기를 눌러 보세요. 파일은 이 브라우저 밖으로 나가지 않습니다.');
    return;
  }
  if (!total) {
    showViewerEmpty('조건에 맞는 줄이 없습니다', '검색어나 등급·시간 필터를 바꾸거나 필터 초기화를 눌러 보세요. 정규식 오류가 있으면 검색어 아래 메시지를 확인하세요.');
    return;
  }

  el.viewerEmpty.hidden = true;
  el.emptyTitle.textContent = '';
  el.emptyBody.textContent = '';
  el.viewerContent.hidden = false;

  const entries = state.entries;
  el.viewerBody.style.height = `${total * ROW_H}px`;
  const scrollTop = el.viewer.scrollTop;
  const viewH = el.viewer.clientHeight || 360;
  const start = Math.max(0, Math.floor(scrollTop / ROW_H) - 6);
  const end = Math.min(total, Math.ceil((scrollTop + viewH) / ROW_H) + 6);
  const frag = document.createDocumentFragment();

  for (let pos = start; pos < end; pos++) {
    const e = entries[state.indices[pos]];
    if (!e) continue;
    const row = document.createElement('div');
    row.className = 'row' + (state.searchActive && pos === state.cursor ? ' current' : '');
    const no = document.createElement('span');
    no.className = 'no';
    no.textContent = String(e.no);
    no.title = `원본 파일 ${e.no}번째 줄`;
    const time = document.createElement('span');
    time.className = 'time';
    time.textContent = formatRowTime(e.ts);
    if (Number.isFinite(e.ts)) time.title = `${formatTimestamp(e.ts)} UTC`;
    const lvl = document.createElement('span');
    lvl.className = `lvl lvl-${e.level}`;
    lvl.textContent = e.level === 'OTHER' ? '·' : e.level;
    lvl.title = `등급: ${LEVEL_LABELS[e.level]}`;
    const msg = document.createElement('span');
    msg.className = 'msg';
    msg.textContent = e.msg;
    row.append(no, time, lvl, msg);
    frag.appendChild(row);
  }

  el.viewerContent.replaceChildren(frag);
  el.viewerContent.style.transform = `translateY(${start * ROW_H}px)`;
  const cur = state.searchActive && state.cursor >= 0 ? `${formatCount(state.cursor + 1)}번째` : '없음';
  el.viewer.setAttribute(
    'aria-label',
    `필터된 로그 ${formatCount(total)}줄 중 ${formatCount(start + 1)}번째부터 ${formatCount(end)}번째까지 표시. 현재 검색 위치 ${cur}.`
  );
}

function scrollToCursor() {
  const total = state.indices.length;
  if (!total || state.cursor < 0) return;
  const viewH = el.viewer.clientHeight || 360;
  const maxTop = Math.max(0, total * ROW_H - viewH);
  const target = state.cursor * ROW_H - Math.max(0, (viewH - ROW_H) / 2);
  el.viewer.scrollTop = Math.max(0, Math.min(target, maxTop));
  renderViewer();
}

function jumpMatch(dir) {
  if (!state.searchActive) {
    showToast('검색어를 입력하면 일치하는 줄로 이동합니다.');
    return;
  }
  const total = state.indices.length;
  if (!total) {
    showToast('현재 조건에 맞는 줄이 없습니다.');
    return;
  }
  state.cursor = state.cursor < 0 ? 0 : (state.cursor + dir + total) % total;
  updateSearchNav();
  scrollToCursor();
}

function updateFormatUi() {
  el.formatSelect.value = state.formatId;
  if (!state.lines.length) {
    if (state.loading) el.formatHint.textContent = '인덱싱이 끝나면 시간 형식을 자동으로 감지합니다.';
    else if (state.fileName) el.formatHint.textContent = '내용이 없어 시간 형식을 감지하지 못했습니다.';
    else el.formatHint.textContent = '파일을 열면 시간 형식을 자동으로 감지합니다.';
    return;
  }
  const name = FORMAT_NAME[state.formatId] || FORMAT_NAME.none;
  const d = state.detect;
  if (state.formatMode === 'auto') {
    if (state.formatId === 'none') {
      el.formatHint.textContent = '시간 형식을 자동으로 찾지 못했습니다. 위에서 직접 고르면 시간 필터와 분포를 쓸 수 있습니다.';
    } else {
      el.formatHint.textContent = `자동 감지: ${name} · 표본 ${formatCount(d.matched)}/${formatCount(d.sampled)}줄에서 시각 확인`;
    }
  } else {
    el.formatHint.textContent = `수동 선택: ${name}${d.id === state.formatId ? ' (자동 감지와 같음)' : ''}`;
  }
}

function onFormatChange() {
  const id = el.formatSelect.value;
  state.formatId = id;
  state.formatMode = id === state.detect.id ? 'auto' : 'manual';
  state.highlightBucket = null;
  state.entries = state.lines.map((line, i) => parseLine(line, i, id));
  updateFormatUi();
  applyFilters({ noScroll: true });
  showToast(`시간 형식을 ${FORMAT_NAME[id]}로 설정했습니다.`);
}

function fillFileUi(meta) {
  el.fileCard.hidden = false;
  el.clearBtn.hidden = false;
  el.fileName.textContent = meta.fileName || '이름 없는 파일';
  el.fileName.title = meta.fileName || '';
  el.fileSize.textContent = formatBytes(meta.fileSize);
  el.indexedInfo.textContent = `${formatCount(state.lines.length)}줄${meta.truncated ? ' (부분)' : ''}`;
  const notes = [];
  if (meta.truncated) {
    notes.push(indexNotice({ fileSize: meta.totalFileBytes ?? meta.fileSize, indexedLines: state.lines.length, truncated: true }));
  }
  if (meta.binary) notes.push('텍스트가 아닌 데이터가 섞여 있어 일부 줄이 깨져 보일 수 있습니다.');
  if (!state.lines.length) notes.push('내용이 있는 줄이 없습니다. 다른 로그 파일을 골라 보세요.');
  el.loadWarning.textContent = notes.join(' ');
  el.loadWarning.hidden = notes.length === 0;
  setStatus(el.loadStatus, meta.statusText || '', meta.binary || !state.lines.length ? 'warn' : 'ok');
}

function finishLoad(lines, meta) {
  state.loading = false;
  state.lines = lines;
  state.fileName = meta.fileName || '';
  state.fileSize = meta.fileSize || 0;
  state.totalFileBytes = meta.totalFileBytes ?? meta.fileSize ?? 0;
  state.bytesRead = meta.bytesRead ?? meta.fileSize ?? 0;
  state.truncated = !!meta.truncated;
  state.binary = !!meta.binary;
  state.detect = detectFormat(lines.slice(0, 200));
  state.formatId = state.detect.id;
  state.formatMode = 'auto';
  state.entries = lines.map((line, i) => parseLine(line, i, state.formatId));
  state.highlightBucket = null;
  state.cursor = -1;
  state.searchActive = false;
  el.viewer.scrollTop = 0;
  fillFileUi(meta);
  updateFormatUi();
  applyFilters({ noScroll: true });
}

function resetToEmpty(message) {
  state.loading = false;
  state.lines = [];
  state.entries = [];
  state.indices = [];
  state.hist = null;
  state.fileName = '';
  state.fileSize = 0;
  state.totalFileBytes = 0;
  state.bytesRead = 0;
  state.truncated = false;
  state.binary = false;
  state.searchActive = false;
  state.cursor = -1;
  state.highlightBucket = null;
  state.detect = { id: 'none', name: FORMAT_NAME.none, matched: 0, sampled: 0 };
  state.formatId = 'none';
  state.formatMode = 'auto';
  el.fileCard.hidden = true;
  el.clearBtn.hidden = true;
  el.loadWarning.hidden = true;
  el.loadWarning.textContent = '';
  el.fileName.textContent = '—';
  el.fileSize.textContent = '—';
  el.indexedInfo.textContent = '—';
  el.fileInput.value = '';
  el.viewer.scrollTop = 0;
  paintFilters(defaultFilters());
  updateFormatUi();
  setStatus(el.loadStatus, message, '');
  applyFilters({ noScroll: true });
}

function clearData() {
  state.loadToken++;
  resetToEmpty('열어 둔 파일을 비웠습니다. 새 로그 파일을 고르거나 샘플로 다시 시작하세요.');
  showToast('열어 둔 파일을 비웠습니다.');
}

function loadSample() {
  state.loadToken++;
  const lines = sampleLogLines();
  const size = lines.reduce((n, line) => n + line.length + 1, 0);
  finishLoad(lines, {
    fileName: 'sample-app.log',
    fileSize: size,
    totalFileBytes: size,
    bytesRead: size,
    truncated: false,
    binary: false,
    statusText: `내장 샘플 로그 ${formatCount(lines.length)}줄을 열었습니다. 실제 파일 대신 눌러서 확인해 보세요.`,
  });
  showToast('샘플 로그를 열었습니다.');
}

async function loadFile(file) {
  if (!file) return;
  const token = ++state.loadToken;
  state.loading = true;
  state.lines = [];
  state.entries = [];
  state.indices = [];
  state.hist = null;
  state.fileName = file.name;
  state.fileSize = file.size;
  state.totalFileBytes = file.size;
  state.bytesRead = 0;
  state.truncated = false;
  state.binary = false;
  state.cursor = -1;
  state.searchActive = false;
  state.highlightBucket = null;
  state.detect = { id: 'none', name: FORMAT_NAME.none, matched: 0, sampled: 0 };
  state.formatId = 'none';
  state.formatMode = 'auto';
  el.viewer.scrollTop = 0;
  el.fileCard.hidden = false;
  el.fileName.textContent = file.name;
  el.fileName.title = file.name;
  el.fileSize.textContent = formatBytes(file.size);
  el.indexedInfo.textContent = '인덱싱 중…';
  el.loadWarning.hidden = true;
  el.clearBtn.hidden = false;
  setStatus(el.loadStatus, `‘${file.name}’을(를) 브라우저 안에서 읽는 중…`, '');
  updateFormatUi();
  applyFilters({ noScroll: true });

  if (file.size === 0) {
    if (token !== state.loadToken) return;
    finishLoad([], {
      fileName: file.name, fileSize: 0, totalFileBytes: 0, bytesRead: 0,
      truncated: false, binary: false,
      statusText: '빈 파일입니다. 내용이 있는 로그 파일을 골라 보세요.',
    });
    return;
  }

  const limit = Math.min(file.size, MAX_INDEX_BYTES);
  const decoder = new TextDecoder('utf-8');
  const out = [];
  let remainder = '';
  let offset = 0;
  let clipped = false;
  let binary = false;
  let firstChunk = true;

  try {
    while (offset < limit) {
      if (token !== state.loadToken) return;
      if (out.length >= MAX_INDEX_LINES) {
        clipped = true;
        break;
      }
      const end = Math.min(limit, offset + CHUNK_BYTES);
      const buffer = await file.slice(offset, end).arrayBuffer();
      if (token !== state.loadToken) return;
      const text = decoder.decode(buffer, { stream: end < file.size });
      if (firstChunk) {
        firstChunk = false;
        binary = looksBinary(text.slice(0, 4000));
      }
      const split = splitIncrementalLines(remainder, text);
      remainder = split.remainder;
      for (const line of split.lines) {
        if (out.length >= MAX_INDEX_LINES) {
          clipped = true;
          break;
        }
        out.push(line);
      }
      offset = end;
      if (clipped) break;
      el.indexedInfo.textContent = `${formatCount(out.length)}줄 읽는 중…`;
      setStatus(el.loadStatus, `‘${file.name}’ 읽는 중… ${Math.min(100, Math.round((offset / file.size) * 100))}%`, '');
      if (offset < limit) await new Promise((resolve) => setTimeout(resolve, 0));
    }
    if (token !== state.loadToken) return;

    const fullyRead = offset >= file.size && !clipped;
    if (fullyRead && remainder !== '') {
      if (out.length < MAX_INDEX_LINES) out.push(remainder);
      else clipped = true;
    }
    if (out.length && out[0].charCodeAt(0) === 0xfeff) out[0] = out[0].slice(1);
    const truncated = !fullyRead || clipped;
    const statusText = out.length
      ? `‘${file.name}’에서 ${formatCount(out.length)}줄을 인덱싱했습니다.${truncated ? ' 파일 앞부분만 읽었습니다.' : ''}`
      : '읽을 수 있는 줄이 없습니다. 다른 로그 파일을 골라 보세요.';
    finishLoad(out, {
      fileName: file.name, fileSize: file.size, totalFileBytes: file.size,
      bytesRead: offset, truncated, binary, statusText,
    });
  } catch {
    if (token !== state.loadToken) return;
    state.loading = false;
    el.indexedInfo.textContent = '읽기 실패';
    setStatus(el.loadStatus, '파일을 읽지 못했습니다. 파일이 이동되었거나 읽을 수 없는 상태일 수 있습니다. 다시 골라 보세요.', 'warn');
    updateSummary();
    renderViewer();
    showToast('파일을 읽지 못했습니다.');
  }
}

function loadStoredPresets() {
  let raw = '';
  try {
    raw = window.localStorage.getItem(STORAGE_KEY) || '';
  } catch {
    raw = '';
  }
  state.presets = parsePresets(raw);
  renderPresetSelect();
}

function renderPresetSelect(selectedName) {
  const sel = el.presetSelect;
  const want = selectedName ?? sel.value;
  sel.replaceChildren();
  if (!state.presets.length) {
    sel.add(new Option('저장된 프리셋이 없습니다', ''));
    return;
  }
  for (const p of state.presets) sel.add(new Option(p.name, p.name));
  if (want && state.presets.some((p) => p.name === want)) sel.value = want;
}

function persistPresets() {
  try {
    window.localStorage.setItem(STORAGE_KEY, serializePresets(state.presets));
    return true;
  } catch {
    return false;
  }
}

function savePreset() {
  const formatId = state.formatMode === 'manual' ? state.formatId : 'auto';
  const preset = buildPreset({ name: el.presetName.value, filters: readFilters(), formatId, existing: state.presets });
  if (!preset) {
    setStatus(el.presetStatus, '프리셋을 만들지 못했습니다. 필터 값을 확인해 주세요.', 'warn');
    return;
  }
  const existed = state.presets.some((p) => p.name === preset.name);
  state.presets = upsertPreset(state.presets, preset);
  const saved = persistPresets();
  renderPresetSelect(preset.name);
  el.presetName.value = '';
  const head = existed ? `‘${preset.name}’ 프리셋을 덮어썼습니다.` : `‘${preset.name}’ 프리셋을 저장했습니다.`;
  setStatus(
    el.presetStatus,
    saved ? `${head} (${state.presets.length}개 저장됨)` : `${head} 다만 브라우저 저장소를 쓸 수 없어 이번 화면에서만 유지됩니다.`,
    saved ? 'ok' : 'warn'
  );
  showToast(head);
}

function applyPreset() {
  const name = el.presetSelect.value;
  const p = state.presets.find((x) => x.name === name);
  if (!p) {
    setStatus(el.presetStatus, '저장된 프리셋이 없습니다. 먼저 필터를 정하고 프리셋 저장을 눌러 보세요.', 'warn');
    return;
  }
  paintFilters(p.filters);
  state.highlightBucket = null;
  if (p.formatId === 'auto') {
    state.formatMode = 'auto';
    state.formatId = state.detect.id;
  } else {
    state.formatMode = 'manual';
    state.formatId = p.formatId;
  }
  state.entries = state.lines.map((line, i) => parseLine(line, i, state.formatId));
  updateFormatUi();
  applyFilters({ noScroll: true });
  setStatus(el.presetStatus, `‘${p.name}’ 프리셋을 불러왔습니다.` + (state.lines.length ? '' : ' 이제 로그 파일을 열어 보세요.'), 'ok');
  showToast(`‘${p.name}’ 프리셋을 불러왔습니다.`);
}

function deletePreset() {
  const name = el.presetSelect.value;
  if (!state.presets.some((p) => p.name === name)) {
    setStatus(el.presetStatus, '삭제할 프리셋이 없습니다.', 'warn');
    return;
  }
  state.presets = removePreset(state.presets, name);
  const saved = persistPresets();
  renderPresetSelect();
  setStatus(el.presetStatus, `‘${name}’ 프리셋을 삭제했습니다.` + (saved ? '' : ' (브라우저 저장소에 반영하지 못했습니다)'), saved ? 'ok' : 'warn');
  showToast(`‘${name}’ 프리셋을 삭제했습니다.`);
}

function resetFilters() {
  paintFilters(defaultFilters());
  state.highlightBucket = null;
  applyFilters({ noScroll: true });
  showToast('필터를 초기화했습니다.');
}

function legacyCopy(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '0';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

async function copyFiltered() {
  if (!state.entries.length) {
    showToast('복사할 로그가 없습니다. 먼저 파일을 열어 주세요.');
    return;
  }
  if (!state.indices.length) {
    showToast('현재 필터에 맞는 줄이 없어 복사할 내용이 없습니다.');
    return;
  }
  const { text, truncated, count, total } = buildCopyText(state.lines, state.indices, COPY_LINE_LIMIT);
  if (!text) {
    showToast('복사할 내용이 없습니다.');
    return;
  }
  let copied = false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      copied = true;
    }
  } catch {
    copied = false;
  }
  if (!copied) copied = legacyCopy(text);
  if (!copied) {
    showToast('클립보드에 복사하지 못했습니다. 텍스트로 저장을 이용해 주세요.');
    return;
  }
  showToast(
    truncated
      ? `앞 ${formatCount(count)}줄만 복사했습니다. (전체 ${formatCount(total)}줄 — 전체는 텍스트로 저장하세요)`
      : `${formatCount(count)}줄을 클립보드에 복사했습니다.`
  );
}

function downloadBaseName() {
  const raw = (state.fileName || 'log').replace(/\.[^.\\/]+$/, '');
  const clean = raw.replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
  return clean || 'log';
}

function exportFiltered() {
  if (!state.entries.length) {
    showToast('내보낼 로그가 없습니다. 먼저 파일을 열어 주세요.');
    return;
  }
  if (!state.indices.length) {
    showToast('현재 필터에 맞는 줄이 없어 내보낼 내용이 없습니다.');
    return;
  }
  const text = buildExportText(state.lines, state.indices);
  if (!text) {
    showToast('내보낼 내용이 없습니다.');
    return;
  }
  const name = `${downloadBaseName()}.filtered.txt`;
  try {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast(`${formatCount(state.indices.length)}줄을 ${name}(으)로 저장했습니다.`);
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        return;
      }
    }, 5000);
  } catch {
    showToast('파일로 저장하지 못했습니다. 브라우저 다운로드 설정을 확인해 주세요.');
  }
}

function onHistogramClick(ev) {
  const h = state.hist;
  if (!h || !h.hasTime || !h.buckets.length) {
    showToast('시간 정보가 있는 줄이 없어 구간을 고를 수 없습니다.');
    return;
  }
  const rect = el.histogram.getBoundingClientRect();
  const width = rect.width || 1;
  const n = h.buckets.length;
  const { gap, bw } = histGeometry(width, n);
  const x = ev.clientX - rect.left - HIST_PAD_X;
  let i = Math.floor(x / (bw + gap));
  if (i < 0) i = 0;
  if (i >= n) i = n - 1;
  const b = h.buckets[i];
  const from = Math.floor(b.start / 1000) * 1000;
  const toSec = Math.floor(b.end / 1000) * 1000;
  el.fromInput.value = msToInputValue(from);
  el.toInput.value = msToInputValue(toSec);
  state.highlightBucket = i;
  applyFilters({ noScroll: true });
  showToast(`${formatClock(from)} ~ ${formatClock(toSec + 999)} 구간을 시간 필터로 걸었습니다.`);
}

function openPicker() {
  el.fileInput.value = '';
  el.fileInput.click();
}

function wireEvents() {
  el.pickBtn.addEventListener('click', openPicker);
  el.sampleBtn.addEventListener('click', loadSample);
  el.clearBtn.addEventListener('click', clearData);
  el.fileInput.addEventListener('change', () => {
    const f = el.fileInput.files && el.fileInput.files[0];
    if (f) loadFile(f);
    el.fileInput.value = '';
  });
  el.dropzone.addEventListener('click', (e) => {
    if (e.target.closest('button, input')) return;
    openPicker();
  });
  el.dropzone.addEventListener('keydown', (e) => {
    if (e.target !== el.dropzone) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openPicker();
    }
  });
  for (const type of ['dragenter', 'dragover']) {
    el.dropzone.addEventListener(type, (e) => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      el.dropzone.classList.add('dragover');
    });
  }
  for (const type of ['dragleave', 'dragend', 'drop']) {
    el.dropzone.addEventListener(type, () => el.dropzone.classList.remove('dragover'));
  }
  el.dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const dt = e.dataTransfer;
    const f = dt && dt.files && dt.files[0];
    if (f) loadFile(f);
    else showToast('끌어다 놓은 항목에서 파일을 찾지 못했습니다.');
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());

  el.queryInput.addEventListener('input', () => {
    state.highlightBucket = null;
    applyFilters();
  });
  el.queryInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      jumpMatch(e.shiftKey ? -1 : 1);
    } else if (e.key === 'Escape' && el.queryInput.value) {
      el.queryInput.value = '';
      applyFilters({ noScroll: true });
    }
  });
  el.useRegex.addEventListener('change', () => {
    state.highlightBucket = null;
    applyFilters();
  });
  el.caseSensitive.addEventListener('change', () => {
    state.highlightBucket = null;
    applyFilters();
  });
  el.levelSelect.addEventListener('change', () => {
    state.highlightBucket = null;
    applyFilters({ noScroll: true });
  });
  const onTimeChange = () => {
    state.highlightBucket = null;
    applyFilters({ noScroll: true });
  };
  el.fromInput.addEventListener('input', onTimeChange);
  el.toInput.addEventListener('input', onTimeChange);
  el.fromInput.addEventListener('change', onTimeChange);
  el.toInput.addEventListener('change', onTimeChange);

  el.resetBtn.addEventListener('click', resetFilters);
  el.prevBtn.addEventListener('click', () => jumpMatch(-1));
  el.nextBtn.addEventListener('click', () => jumpMatch(1));
  el.histogram.addEventListener('click', onHistogramClick);
  el.copyBtn.addEventListener('click', () => {
    copyFiltered();
  });
  el.exportBtn.addEventListener('click', exportFiltered);
  el.formatSelect.addEventListener('change', onFormatChange);
  el.savePresetBtn.addEventListener('click', savePreset);
  el.applyPresetBtn.addEventListener('click', applyPreset);
  el.deletePresetBtn.addEventListener('click', deletePreset);
  el.presetName.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      savePreset();
    }
  });

  let scrollRaf = 0;
  el.viewer.addEventListener('scroll', () => {
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0;
      renderViewer();
    });
  }, { passive: true });

  window.addEventListener('resize', () => {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0;
      drawHistogram();
      renderViewer();
    });
  });
}

function init() {
  buildSelectOptions();
  loadStoredPresets();
  paintFilters(defaultFilters());
  updateFormatUi();
  wireEvents();
  applyFilters({ noScroll: true });
  if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
    document.fonts.ready.then(() => drawHistogram()).catch(() => {});
  }
}

init();
