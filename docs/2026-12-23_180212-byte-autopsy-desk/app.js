// 바이트 해부대 — UI 연결 (모든 분석 계산은 logic.js / state.js의 순수 함수 사용)
import {
  SIGNATURES, toHex, bytesToHex, detectHeader, findEmbeddedSignatures, extensionVerdict,
  guessExtension, fingerprint, shortFingerprint, entropyProfile,
  summarizeEntropy, entropyColor, frequencyColor, byteFrequency, topBytes,
  describeSelection, extractStrings, parseSearchQuery, findMatches,
  parseOffsetInput, createSampleBytes, classifyEntropy, MAX_ANALYZE_BYTES,
  EMBED_SCAN_BYTES, MAX_EMBED_MATCHES,
} from './logic.js';
import {
  addBookmark, removeBookmark, createSession, parseSessions, serializeSessions,
  upsertSession, removeSession, findSession, buildReportModel, formatBytes,
  formatDateTime, STORAGE_KEY,
} from './state.js';

const ROW_H = 24;
const STRINGS_BATCH = 100;
const TABS = ['summary', 'hex', 'map', 'strings', 'sigs', 'notes'];

const $ = (id) => document.getElementById(id);
const setText = (id, text) => { const n = $(id); if (n) n.textContent = text; };
const setHidden = (id, hidden) => { const n = $(id); if (n) n.hidden = !!hidden; };
const pad = (n, w = 8) => toHex(n, w);

const state = {
  bytes: null,
  meta: null,
  fp: '',
  header: [],
  verdict: null,
  embedded: [],
  profile: null,
  freq: null,
  entropySummary: null,
  strings: { min: 4, items: [], total: 0, truncated: false, computed: false, longest: null },
  sel: { anchor: 0, active: 0, start: 0, end: 0 },
  sigStarts: new Set(),
  search: { pattern: null, mask: null, hits: [], total: 0, truncated: false, index: -1, length: 0, query: '', mode: 'text' },
  bookmarks: [],
  notes: '',
  sessions: [],
  activeTab: 'summary',
  mapBlock: -1,
  freqByte: -1,
  stringsShown: STRINGS_BATCH,
  reportVisible: false,
  cols: 8,
};

let toastTimer = 0;
let hexRaf = 0;
let resizeRaf = 0;
let dragDepth = 0;

function getCols() { return window.innerWidth >= 640 ? 16 : 8; }

function guard(fn) {
  return function guarded(...args) {
    try {
      const result = fn.apply(this, args);
      if (result && typeof result.then === 'function') {
        result.catch((err) => showLoadError('처리 중 문제가 생겼습니다: ' + errText(err)));
      }
      return result;
    } catch (err) {
      showLoadError('처리 중 문제가 생겼습니다: ' + errText(err));
      return undefined;
    }
  };
}

function errText(err) {
  return err && err.message ? String(err.message).slice(0, 140) : '알 수 없는 오류';
}

function showToast(msg, ms = 2400) {
  const t = $('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove('show'), ms);
}

function setStatus(msg) { setText('load-status', msg); }
function showLoadError(msg) {
  const n = $('load-error');
  if (!n) return;
  n.textContent = msg;
  n.hidden = false;
}
function clearLoadError() {
  const n = $('load-error');
  if (!n) return;
  n.hidden = true;
  n.textContent = '';
}
function fieldMsg(id, msg) {
  const n = $(id);
  if (!n) return;
  if (msg) { n.textContent = msg; n.hidden = false; }
  else { n.textContent = ''; n.hidden = true; }
}

function storageGet(key) {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
function storageSet(key, value) {
  try { window.localStorage.setItem(key, value); return true; } catch { return false; }
}
function storageRemove(key) {
  try { window.localStorage.removeItem(key); } catch { /* 저장소를 쓸 수 없음 */ }
}

/* ---------- 탭 ---------- */

function showTab(name) {
  if (!TABS.includes(name)) return;
  state.activeTab = name;
  for (const t of TABS) {
    const btn = $('tab-' + t);
    const panel = $('panel-' + t);
    const on = t === name;
    if (btn) {
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      btn.tabIndex = on ? 0 : -1;
    }
    if (panel) panel.hidden = !on;
  }
  window.requestAnimationFrame(() => {
    const panel = $('panel-' + name);
    if (panel && !panel.hidden) {
      try { panel.scrollIntoView({ block: 'start' }); } catch { /* 스크롤 미지원 */ }
    }
    onTabShown(name);
  });
}

function onTabShown(name) {
  if (!state.bytes) return;
  if (name === 'summary') renderSummary();
  else if (name === 'hex') renderHexRows();
  else if (name === 'map') drawMaps();
  else if (name === 'strings') { ensureStrings(); renderStrings(); }
  else if (name === 'sigs') renderSigs();
  else if (name === 'notes') renderNotesPanel();
}

/* ---------- 파일 불러오기 ---------- */

async function loadFile(file) {
  clearLoadError();
  if (!file) {
    showLoadError('파일을 찾지 못했습니다. 다시 시도해 주세요.');
    return;
  }
  if (!file.size) {
    setStatus('');
    showLoadError('빈 파일(0바이트)은 분석할 수 없습니다. 내용이 있는 파일을 골라 주세요.');
    return;
  }
  setStatus(`‘${file.name || '이름 없는 파일'}’ 읽는 중…`);
  try {
    const truncated = file.size > MAX_ANALYZE_BYTES;
    const slice = truncated ? file.slice(0, MAX_ANALYZE_BYTES) : file;
    const buf = await slice.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const name = file.name && file.name.trim() ? file.name : '이름 없는 파일';
    const ok = loadBytes(bytes, { name, size: file.size, truncated, source: 'file' });
    if (ok) {
      setStatus(truncated
        ? `앞 ${formatBytes(bytes.length)}만 분석했습니다. (원본 ${formatBytes(file.size)})`
        : `분석 완료 · ${formatBytes(file.size)}`);
    }
  } catch (err) {
    setStatus('');
    showLoadError('파일을 읽지 못했습니다. 브라우저가 이 파일을 읽을 수 있는지 확인해 주세요. (' + errText(err) + ')');
  }
}

function loadSample() {
  clearLoadError();
  try {
    const bytes = createSampleBytes();
    if (loadBytes(bytes, { name: 'sample-mixed.bin', size: bytes.length, truncated: false, source: 'sample' })) {
      setStatus('샘플 합성 파일입니다. 확장자를 .bin으로 두었지만 머리는 PNG라 확장자 불일치 경고가 뜨는 것이 정상입니다.');
    }
  } catch (err) {
    showLoadError('샘플을 만들지 못했습니다: ' + errText(err));
  }
}

function loadBytes(bytes, meta) {
  clearLoadError();
  if (!bytes || !bytes.length) {
    showLoadError('분석할 바이트가 없습니다.');
    return false;
  }
  try {
    const fp = fingerprint(bytes, meta.size);
    const header = detectHeader(bytes);
    const embedded = findEmbeddedSignatures(bytes);
    const profile = entropyProfile(bytes);
    const freq = byteFrequency(bytes);
    const summary = summarizeEntropy(profile);
    const existing = findSession(state.sessions, fp);

    state.bytes = bytes;
    state.meta = {
      name: meta.name, size: meta.size, analyzedSize: bytes.length,
      truncated: !!meta.truncated, source: meta.source || 'file',
    };
    state.fp = fp;
    state.header = header;
    state.verdict = extensionVerdict(guessExtension(meta.name), header);
    state.embedded = embedded;
    state.profile = profile;
    state.freq = freq;
    state.entropySummary = summary;
    state.strings = { min: 4, items: [], total: 0, truncated: false, computed: false, longest: null };
    state.sel = { anchor: 0, active: 0, start: 0, end: 0 };
    state.sigStarts = new Set([...header.map((h) => h.offset), ...embedded.map((m) => m.offset)]);
    state.search = { pattern: null, mask: null, hits: [], total: 0, truncated: false, index: -1, length: 0, query: '', mode: 'text' };
    state.bookmarks = existing ? existing.bookmarks.map((b) => ({ ...b })) : [];
    state.notes = existing ? existing.notes : '';
    state.mapBlock = -1;
    state.freqByte = -1;
    state.stringsShown = STRINGS_BATCH;
    state.reportVisible = false;
    state.cols = getCols();

    $('jump-input').value = '';
    fieldMsg('jump-error', '');
    $('search-input').value = '';
    $('search-mode').value = 'text';
    fieldMsg('search-error', '');
    setText('search-status', '');
    $('prev-match-btn').disabled = true;
    $('next-match-btn').disabled = true;
    $('hex-view').scrollTop = 0;
    $('strings-filter').value = '';
    $('strings-min').value = '4';
    $('bookmark-label').value = '';
    $('notes-input').value = state.notes;
    setText('notes-status', '');
    $('report-preview').hidden = true;
    $('report-preview').innerHTML = '';
    setText('report-preview-btn', '미리보기');
    setText('entropy-info', '블록을 선택하면 정보가 표시됩니다.');
    setText('freq-info', '칸을 선택하면 정보가 표시됩니다.');
    fieldMsg('hex-action-msg', '');
    fieldMsg('notes-error', '');
    fieldMsg('session-msg', '');

    renderAfterLoad();
    if (existing) showToast(`저장된 세션을 불러왔습니다 · 북마크 ${existing.bookmarks.length}개`);
    return true;
  } catch (err) {
    showLoadError('파일을 분석하는 중 문제가 생겼습니다: ' + errText(err));
    return false;
  }
}

function resetFile() {
  state.bytes = null;
  state.meta = null;
  state.fp = '';
  state.header = [];
  state.verdict = null;
  state.embedded = [];
  state.profile = null;
  state.freq = null;
  state.entropySummary = null;
  state.strings = { min: 4, items: [], total: 0, truncated: false, computed: false, longest: null };
  state.sel = { anchor: 0, active: 0, start: 0, end: 0 };
  state.sigStarts = new Set();
  state.search = { pattern: null, mask: null, hits: [], total: 0, truncated: false, index: -1, length: 0, query: '', mode: 'text' };
  state.bookmarks = [];
  state.notes = '';
  state.mapBlock = -1;
  state.freqByte = -1;
  state.reportVisible = false;
  clearLoadError();
  setStatus('');
  $('file-input').value = '';
  $('hex-rows').innerHTML = '';
  $('hex-rows').style.height = '0px';
  $('strings-list').innerHTML = '';
  $('notes-input').value = '';
  $('print-report').textContent = '인쇄할 리포트가 없습니다. 파일을 불러온 뒤 다시 시도해 주세요.';
  $('report-preview').hidden = true;
  $('report-preview').innerHTML = '';
  setText('report-preview-btn', '미리보기');
  setText('notes-status', '');
  updateSearchButtons();
  $('notes-input').value = '';
  fieldMsg('hex-action-msg', '');
  fieldMsg('notes-error', '');
  renderFileCard();
  renderPanelVisibility();
  renderSessionList();
  showTab('summary');
}

function renderAfterLoad() {
  renderFileCard();
  renderPanelVisibility();
  renderSummary();
  renderSigs();
  renderNotesPanel();
  renderSessionList();
  renderPrintReport();
  $('hex-rows').innerHTML = '';
  $('hex-rows').style.height = '0px';
  updateSelectionUI();
  if (state.activeTab === 'hex') renderHexRows();
  if (state.activeTab === 'map') drawMaps();
  if (state.activeTab === 'strings') { ensureStrings(); renderStrings(); }
}

function renderFileCard() {
  const card = $('file-card');
  const zone = $('dropzone');
  if (!state.bytes || !state.meta) {
    card.hidden = true;
    if (zone) zone.hidden = false;
    return;
  }
  card.hidden = false;
  if (zone) zone.hidden = true;
  const ext = guessExtension(state.meta.name);
  setText('file-badge', (ext || '?').slice(0, 4));
  setText('file-name', state.meta.name);
  setText('meta-size', formatBytes(state.meta.size));
  setText('meta-analyzed', state.meta.truncated
    ? `${formatBytes(state.meta.analyzedSize)} (앞부분)`
    : `${formatBytes(state.meta.analyzedSize)} 전체`);
  setText('meta-fp', shortFingerprint(state.fp));
  setText('meta-type', state.header.length ? state.header.map((h) => h.sig.name).join(' / ') : '미확인');
  const note = $('trunc-note');
  if (state.meta.truncated) {
    note.textContent = `파일이 ${formatBytes(MAX_ANALYZE_BYTES)}보다 커서 앞 ${formatBytes(state.meta.analyzedSize)}만 분석했습니다. 원본 크기는 ${formatBytes(state.meta.size)}입니다.`;
    note.hidden = false;
  } else {
    note.hidden = true;
    note.textContent = '';
  }
}

function renderPanelVisibility() {
  const has = !!state.bytes;
  for (const [emptyId, contentId] of [
    ['summary-empty', 'summary-content'], ['hex-empty', 'hex-content'], ['map-empty', 'map-content'],
    ['strings-empty', 'strings-content'], ['sigs-empty', 'sigs-content'], ['notes-empty-file', 'notes-content'],
  ]) {
    setHidden(emptyId, has);
    setHidden(contentId, !has);
  }
  $('session-save-btn').disabled = !has;
}

/* ---------- 공통 요소 ---------- */

function headerText() {
  return state.header.map((h) => h.sig.name).join(' / ');
}

function createJumpButton(offset, length, label) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn btn-small';
  b.textContent = label;
  b.dataset.jumpOffset = String(offset);
  b.dataset.jumpLength = String(length || 1);
  b.setAttribute('aria-label', `${label}: 오프셋 0x${pad(offset)}`);
  return b;
}

function renderRegionList(container, summary, withButtons) {
  container.innerHTML = '';
  const rows = [];
  for (const r of summary.highRegions) rows.push({ kind: 'high', ...r });
  for (const r of summary.padRegions) rows.push({ kind: 'pad', ...r });
  if (!rows.length) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = '눈에 띄는 고엔트로피·여백 구간이 없습니다. 파일 전체가 비교적 고르게 분포합니다.';
    container.appendChild(p);
    return;
  }
  for (const r of rows) {
    const row = document.createElement('div');
    row.className = 'region-row';
    const main = document.createElement('div');
    main.className = 'region-main';
    const title = document.createElement('div');
    title.className = 'region-title ' + r.kind;
    title.textContent = r.kind === 'high' ? '압축·암호화 의심 구간' : '여백·패딩 구간';
    const sub = document.createElement('div');
    sub.className = 'region-sub';
    sub.textContent = `0x${pad(r.offset)} ~ 0x${pad(r.offset + r.length - 1)} · ${formatBytes(r.length)}`;
    main.append(title, sub);
    row.appendChild(main);
    if (withButtons) row.appendChild(createJumpButton(r.offset, r.length, '열기'));
    container.appendChild(row);
  }
}

function makeSigRow(hit, noteText) {
  const li = document.createElement('li');
  li.className = 'sig-row';
  const main = document.createElement('div');
  main.className = 'sig-main';
  const name = document.createElement('div');
  name.className = 'sig-name';
  name.textContent = hit.sig.name;
  const meta = document.createElement('div');
  meta.className = 'sig-meta';
  const sigLen = hit.sig.hex.replace(/\s+/g, '').length / 2;
  meta.textContent = `0x${pad(hit.offset)} · ${hit.sig.category} · ${sigLen}바이트${noteText ? ' · ' + noteText : ''}`;
  main.append(name, meta);
  li.append(main, createJumpButton(hit.offset, sigLen, '보기'));
  return li;
}

/* ---------- 개요 ---------- */

function renderSummary() {
  if (!state.bytes || !state.meta) return;
  setText('sum-type', headerText() || '미확인 (텍스트 또는 사설 형식)');
  const v = state.verdict || { status: 'unknown', label: '—', detail: '' };
  const verdictEl = $('sum-verdict');
  verdictEl.textContent = v.label;
  verdictEl.className = 'verdict ' + v.status;
  setText('sum-verdict-detail', v.detail);

  const s = state.entropySummary;
  setText('sum-entropy-avg', s.avg.toFixed(2));
  $('sum-entropy-meter').style.width = Math.max(0, Math.min(100, (s.avg / 8) * 100)).toFixed(1) + '%';
  setText('sum-entropy-text', `최대 ${s.max.toFixed(2)} / 8.00 · 고엔트로피 구간 ${(s.highRatio * 100).toFixed(0)}% · 여백 구간 ${(s.padRatio * 100).toFixed(0)}%`);

  ensureStrings();
  setText('sum-string-count', String(state.strings.total));
  setText('sum-string-longest', state.strings.longest
    ? `가장 긴 문자열 ${state.strings.longest.toLocaleString('ko-KR')}자 · ${state.strings.min}자 이상 ASCII 기준`
    : '추출된 ASCII 문자열이 없습니다.');

  renderRegionList($('sum-regions'), s, true);

  setText('sum-sig-count', String(state.embedded.length));
  const list = $('sum-sigs');
  list.innerHTML = '';
  const top = state.embedded.slice(0, 5);
  for (const m of top) list.appendChild(makeSigRow(m));
  setHidden('sum-sigs-none', top.length > 0);
  const note = $('sum-sigs-note');
  if (note) {
    const msg = state.embedded.length > 5
      ? `상위 5개만 표시합니다. 전체 ${state.embedded.length}개는 시그니처 탭에서 볼 수 있습니다.`
      : '';
    note.textContent = msg;
    note.hidden = !msg;
  }
}

/* ---------- 시그니처 ---------- */

function renderSigs() {
  if (!state.bytes) return;
  const v = state.verdict || { status: 'unknown', label: '—', detail: '' };
  const verdictEl = $('sigs-verdict');
  verdictEl.textContent = v.label;
  verdictEl.className = 'verdict ' + v.status;
  setText('sigs-verdict-detail', v.detail);

  const headerList = $('sigs-header-list');
  headerList.innerHTML = '';
  for (const h of state.header) headerList.appendChild(makeSigRow({ sig: h.sig, offset: h.offset }));
  setHidden('sigs-header-none', state.header.length > 0);

  setText('sigs-embed-count', String(state.embedded.length));
  const scanNote = state.meta.analyzedSize > EMBED_SCAN_BYTES
    ? `파일 앞 ${formatBytes(EMBED_SCAN_BYTES)}만 스캔했습니다.`
    : `파일 전체(${formatBytes(state.meta.analyzedSize)})를 스캔했습니다.`;
  const limitNote = state.embedded.length >= MAX_EMBED_MATCHES ? ` 최대 ${MAX_EMBED_MATCHES}개에서 멈췄습니다.` : '';
  setText('sigs-embed-note', `${scanNote} 머리 위치 일치도 포함하며, 짧은 서명 일부는 오탐을 줄이려고 제외했습니다.${limitNote}`);

  const embedList = $('sigs-embed-list');
  embedList.innerHTML = '';
  for (const m of state.embedded) embedList.appendChild(makeSigRow(m));
  setHidden('sigs-embed-none', state.embedded.length > 0);
}

function buildSigDefs() {
  const container = $('sig-defs');
  if (!container) return;
  container.innerHTML = '';
  for (const sig of SIGNATURES) {
    const li = document.createElement('li');
    li.className = 'sig-def';
    const head = document.createElement('div');
    head.className = 'sig-def-head';
    const name = document.createElement('span');
    name.textContent = `${sig.name} `;
    const cat = document.createElement('span');
    cat.className = 'sig-def-note';
    cat.textContent = `· ${sig.category}`;
    name.appendChild(cat);
    const code = document.createElement('code');
    const hexSpaced = sig.hex.replace(/\s+/g, '').replace(/(..)/g, '$1 ').trim();
    code.textContent = `${sig.offset ? '@' + sig.offset + ' ' : ''}${hexSpaced}`;
    head.append(name, code);
    const note = document.createElement('div');
    note.className = 'sig-def-note';
    note.textContent = `${sig.note}${sig.offset ? ` · 위치 ${sig.offset}바이트` : ''}${sig.carve === false ? ' · 내부 스캔 제외' : ''}`;
    li.append(head, note);
    container.appendChild(li);
  }
}

/* ---------- 북마크·메모·세션 ---------- */

function makeBookmarkRow(b) {
  const li = document.createElement('li');
  li.className = 'bm-row';
  const head = document.createElement('div');
  head.className = 'bm-head';
  const title = document.createElement('span');
  title.className = 'bm-title';
  title.textContent = b.label || `구간 0x${pad(b.offset)}`;
  const meta = document.createElement('span');
  meta.className = 'bm-meta';
  meta.textContent = `0x${pad(b.offset)} · ${formatBytes(b.length)}`;
  head.append(title, meta);
  const preview = document.createElement('div');
  preview.className = 'bm-preview';
  preview.textContent = b.preview ? `HEX ${b.preview}${b.length > 24 ? ' …' : ''}` : '미리보기 없음';
  const actions = document.createElement('div');
  actions.className = 'row-actions';
  const jump = createJumpButton(b.offset, b.length, '열기');
  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'btn btn-small btn-danger';
  del.textContent = '삭제';
  del.dataset.bmAction = 'delete';
  del.dataset.bmId = b.id;
  actions.append(jump, del);
  li.append(head, preview, actions);
  return li;
}

function renderBookmarks() {
  setText('bookmark-count', String(state.bookmarks.length));
  const list = $('bookmark-list');
  list.innerHTML = '';
  for (const b of state.bookmarks) list.appendChild(makeBookmarkRow(b));
  setHidden('bookmark-none', state.bookmarks.length > 0);
}

function renderNotesPanel() {
  if (!state.bytes) { renderSessionList(); return; }
  renderBookmarks();
  renderSessionList();
  if ($('notes-input').value !== state.notes && document.activeElement !== $('notes-input')) {
    $('notes-input').value = state.notes;
  }
}

function renderSessionList() {
  setText('session-count', String(state.sessions.length));
  const list = $('session-list');
  list.innerHTML = '';
  setHidden('session-none', state.sessions.length > 0);
  for (const s of state.sessions) {
    const li = document.createElement('li');
    li.className = 'session-row';
    const head = document.createElement('div');
    head.className = 'session-head';
    const title = document.createElement('span');
    title.className = 'session-title';
    title.textContent = s.name;
    const meta = document.createElement('span');
    meta.className = 'session-meta';
    meta.textContent = `${formatDateTime(s.savedAt)} · ${formatBytes(s.size)}`;
    head.append(title, meta);
    const fp = document.createElement('div');
    fp.className = 'bm-meta';
    fp.textContent = `지문 ${shortFingerprint(s.fingerprint)} · 북마크 ${s.bookmarks.length}개 · 메모 ${s.notes.trim() ? s.notes.trim().length + '자' : '없음'}`;
    li.append(head, fp);
    if (s.notes.trim()) {
      const note = document.createElement('div');
      note.className = 'session-notes';
      note.textContent = s.notes.trim().slice(0, 180);
      li.appendChild(note);
    }
    const actions = document.createElement('div');
    actions.className = 'row-actions';
    const restore = document.createElement('button');
    restore.type = 'button';
    restore.className = 'btn btn-small';
    restore.textContent = '복원';
    restore.dataset.sessionAction = 'restore';
    restore.dataset.sessionId = s.id;
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'btn btn-small btn-danger';
    del.textContent = '삭제';
    del.dataset.sessionAction = 'delete';
    del.dataset.sessionId = s.id;
    actions.append(restore, del);
    li.appendChild(actions);
    list.appendChild(li);
  }
}

function persistSessions(next) {
  state.sessions = next;
  const ok = storageSet(STORAGE_KEY, serializeSessions(next));
  if (!ok) fieldMsg('session-msg', '브라우저 저장소(localStorage)를 쓸 수 없어 세션을 저장하지 못했습니다. 시크릿 모드이거나 저장 공간이 가득 찼을 수 있습니다.');
  return ok;
}

function persistWorkingSession(now = Date.now()) {
  if (!state.bytes || !state.meta) return false;
  const session = createSession({
    name: state.meta.name,
    size: state.meta.size,
    analyzedSize: state.meta.analyzedSize,
    fingerprint: state.fp,
    bookmarks: state.bookmarks,
    notes: state.notes,
  }, now);
  const next = upsertSession(state.sessions, session);
  const ok = persistSessions(next);
  renderSessionList();
  return ok;
}

function saveSession() {
  fieldMsg('session-msg', '');
  if (!state.bytes || !state.meta) {
    fieldMsg('session-msg', '먼저 파일을 불러오세요.');
    return;
  }
  state.notes = $('notes-input').value.slice(0, 4000);
  setText('notes-status', '세션에 함께 저장됨');
  if (persistWorkingSession()) showToast(`세션을 저장했습니다 · 북마크 ${state.bookmarks.length}개`);
  renderPrintReport();
}

function saveNotes() {
  fieldMsg('notes-error', '');
  if (!state.bytes) {
    fieldMsg('notes-error', '먼저 파일을 불러오세요.');
    return;
  }
  state.notes = $('notes-input').value.slice(0, 4000);
  if (persistWorkingSession()) {
    setText('notes-status', `저장됨 · ${formatDateTime(Date.now())}`);
    showToast('메모를 세션에 저장했습니다');
  }
  renderPrintReport();
}

function restoreSession(id) {
  fieldMsg('session-msg', '');
  const s = state.sessions.find((x) => x.id === id);
  if (!s) {
    fieldMsg('session-msg', '세션을 찾지 못했습니다. 목록을 새로고침해 주세요.');
    return;
  }
  if (!state.bytes) {
    fieldMsg('session-msg', `‘${s.name}’ 세션을 복원하려면 같은 파일을 먼저 불러오세요.`);
    return;
  }
  if (s.fingerprint !== state.fp) {
    fieldMsg('session-msg', `현재 파일과 지문이 달라 복원할 수 없습니다. ‘${s.name}’ 파일을 다시 불러오면 자동으로 붙습니다.`);
    return;
  }
  state.bookmarks = s.bookmarks.map((b) => ({ ...b }));
  state.notes = s.notes;
  $('notes-input').value = s.notes;
  setText('notes-status', '세션에서 복원됨');
  renderBookmarks();
  renderSummary();
  renderPrintReport();
  showToast('세션을 복원했습니다');
}

function deleteSession(id) {
  fieldMsg('session-msg', '');
  const next = removeSession(state.sessions, id);
  if (persistSessions(next)) {
    renderSessionList();
    showToast('세션을 삭제했습니다');
  }
}

// 이미 저장된 세션이 있으면 북마크 변경을 조용히 반영한다.
function syncExistingSession() {
  if (!state.bytes || !state.meta) return;
  if (!state.sessions.some((s) => s.fingerprint === state.fp)) return;
  state.notes = $('notes-input').value.slice(0, 4000);
  persistWorkingSession();
}

function addCurrentBookmark() {
  fieldMsg('hex-action-msg', '');
  if (!state.bytes) {
    fieldMsg('hex-action-msg', '먼저 파일을 불러오세요.');
    return;
  }
  const start = state.sel.start;
  const length = state.sel.end - state.sel.start + 1;
  const preview = describeSelection(state.bytes, start, length, 24).hex;
  const result = addBookmark(state.bookmarks, {
    offset: start,
    length,
    label: $('bookmark-label').value,
    preview,
  }, state.bytes.length, Date.now());
  if (!result.ok) {
    fieldMsg('hex-action-msg', result.error);
    return;
  }
  state.bookmarks = result.list;
  $('bookmark-label').value = '';
  renderBookmarks();
  syncExistingSession();
  renderPrintReport();
  fieldMsg('hex-action-msg', '');
  showToast(`북마크를 추가했습니다 · 0x${pad(result.bookmark.offset)} (${formatBytes(result.bookmark.length)})`);
}

/* ---------- 헥스 뷰어 ---------- */

function byteClasses(off, sigStarts) {
  let cls = 'hex-byte';
  if (off >= state.sel.start && off <= state.sel.end) cls += ' selected';
  const s = state.search;
  if (s.hitSet && s.hitSet.has(off)) cls += ' hit';
  if (s.index >= 0 && s.hits[s.index] != null) {
    const cur = s.hits[s.index];
    if (off >= cur && off < cur + s.length) cls += ' hit-current';
  }
  if (sigStarts && sigStarts.has(off)) cls += ' sig-start';
  return cls;
}

function renderHexRows() {
  if (!state.bytes || !state.meta) return;
  const view = $('hex-view');
  const rowsEl = $('hex-rows');
  const cols = state.cols;
  const total = state.bytes.length;
  const rowCount = Math.ceil(total / cols);
  rowsEl.style.height = (rowCount * ROW_H) + 'px';
  const viewH = view.clientHeight || 336;
  const scrollTop = Math.max(0, view.scrollTop);
  const overscan = 3;
  const first = Math.max(0, Math.floor(scrollTop / ROW_H) - overscan);
  const count = Math.ceil(viewH / ROW_H) + overscan * 2;
  const last = Math.min(rowCount - 1, first + count);
  const frag = document.createDocumentFragment();
  const sigStarts = state.sigStarts;
  for (let r = first; r <= last; r++) {
    const rowStart = r * cols;
    const row = document.createElement('div');
    row.className = 'hex-row';
    row.style.top = (r * ROW_H) + 'px';
    row.setAttribute('role', 'row');
    row.setAttribute('aria-rowindex', String(r + 1));
    const offEl = document.createElement('span');
    offEl.className = 'hex-offset';
    offEl.textContent = pad(rowStart);
    const hexWrap = document.createElement('span');
    hexWrap.className = 'hex-bytes';
    const asciiWrap = document.createElement('span');
    asciiWrap.className = 'hex-ascii';
    const rowEnd = Math.min(total, rowStart + cols);
    for (let o = rowStart; o < rowEnd; o++) {
      const b = state.bytes[o];
      const cls = byteClasses(o, sigStarts);
      const h = document.createElement('span');
      h.className = cls;
      h.dataset.offset = String(o);
      h.setAttribute('role', 'gridcell');
      h.textContent = b.toString(16).padStart(2, '0').toUpperCase();
      hexWrap.appendChild(h);
      const a = document.createElement('span');
      a.className = cls;
      a.dataset.offset = String(o);
      a.textContent = b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.';
      asciiWrap.appendChild(a);
    }
    row.append(offEl, hexWrap, asciiWrap);
    frag.appendChild(row);
  }
  rowsEl.replaceChildren(frag);
}

function scheduleHexRender() {
  if (hexRaf) return;
  hexRaf = window.requestAnimationFrame(() => { hexRaf = 0; renderHexRows(); });
}

function updateSelectionUI() {
  if (!state.bytes) {
    setText('sel-range', '—');
    setText('sel-detail', '바이트를 선택하면 값이 표시됩니다.');
    return;
  }
  const start = state.sel.start;
  const end = state.sel.end;
  const length = end - start + 1;
  const tail = length > 1 ? ` (${formatBytes(length)})` : '';
  setText('sel-range', `0x${pad(start)} ~ 0x${pad(end)} · ${length.toLocaleString('ko-KR')}바이트${tail}`);
  const info = describeSelection(state.bytes, start, length, 48);
  if (!info) return;
  const lines = [];
  lines.push(`HEX   ${info.hex}${info.shown < info.length ? ` … (+${(info.length - info.shown).toLocaleString('ko-KR')}바이트)` : ''}`);
  lines.push(`ASCII ${info.ascii}${info.shown < info.length ? ' …' : ''}`);
  let num = `u8 ${info.u8}  i8 ${info.i8}`;
  if (info.u16 != null) num += `  u16le ${info.u16}  i16le ${info.i16}`;
  if (info.u32 != null) num += `  u32le ${info.u32}  i32le ${info.i32}  f32le ${Number(info.f32).toPrecision(7)}`;
  lines.push(num);
  setText('sel-detail', lines.join('\n'));
}

function ensureOffsetVisible(offset) {
  const view = $('hex-view');
  if (!view || !state.bytes) return;
  const cols = state.cols;
  const row = Math.floor(offset / cols);
  const top = row * ROW_H;
  const h = view.clientHeight || 336;
  if (top < view.scrollTop) view.scrollTop = top;
  else if (top + ROW_H > view.scrollTop + h) view.scrollTop = top + ROW_H - h;
}

function setSelection(anchor, active, reveal = false) {
  if (!state.bytes) return;
  const last = state.bytes.length - 1;
  const a = Math.max(0, Math.min(last, Math.floor(Number(anchor) || 0)));
  const b = Math.max(0, Math.min(last, Math.floor(Number(active) || 0)));
  state.sel.anchor = a;
  state.sel.active = b;
  state.sel.start = Math.min(a, b);
  state.sel.end = Math.max(a, b);
  if (reveal) ensureOffsetVisible(b);
  updateSelectionUI();
  renderHexRows();
}

function jumpTo(offset, length = 1) {
  if (!state.bytes) return;
  const total = state.bytes.length;
  const start = Math.max(0, Math.min(total - 1, Math.floor(Number(offset) || 0)));
  const len = Math.max(1, Math.min(total - start, Math.floor(Number(length) || 1)));
  state.sel.anchor = start;
  state.sel.active = start;
  state.sel.start = start;
  state.sel.end = start + len - 1;
  showTab('hex');
  ensureOffsetVisible(start);
  updateSelectionUI();
  window.requestAnimationFrame(() => {
    const view = $('hex-view');
    const row = Math.floor(start / state.cols);
    const h = view.clientHeight || 336;
    if (row * ROW_H < view.scrollTop || row * ROW_H + ROW_H > view.scrollTop + h) {
      view.scrollTop = Math.max(0, row * ROW_H - ROW_H * 2);
    }
    renderHexRows();
    try { view.focus({ preventScroll: true }); } catch { /* focus 옵션 미지원 브라우저 */ }
    if (state.activeTab === 'hex' && state.meta && (state.meta.source === 'file')) {
      setText('load-status', `0x${pad(start)}로 이동했습니다.`);
    }
  });
}

function handleHexClick(event) {
  if (!state.bytes) return;
  const target = event.target && event.target.closest ? event.target.closest('.hex-byte') : null;
  if (!target) return;
  const off = Number(target.dataset.offset);
  if (!Number.isInteger(off)) return;
  if (event.shiftKey) setSelection(state.sel.anchor, off);
  else setSelection(off, off);
}

function handleHexKey(event) {
  if (!state.bytes) return;
  const cols = state.cols;
  const total = state.bytes.length;
  const viewH = Math.max(ROW_H, $('hex-view').clientHeight || 336);
  const page = Math.max(1, Math.floor(viewH / ROW_H)) * cols;
  const cursor = state.sel.active;
  let target;
  switch (event.key) {
    case 'ArrowLeft': target = cursor - 1; break;
    case 'ArrowRight': target = cursor + 1; break;
    case 'ArrowUp': target = cursor - cols; break;
    case 'ArrowDown': target = cursor + cols; break;
    case 'PageUp': target = cursor - page; break;
    case 'PageDown': target = cursor + page; break;
    case 'Home': target = 0; break;
    case 'End': target = total - 1; break;
    default: return;
  }
  event.preventDefault();
  target = Math.max(0, Math.min(total - 1, target));
  if (event.shiftKey) setSelection(state.sel.anchor, target, true);
  else setSelection(target, target, true);
}

/* ---------- 이동 / 검색 ---------- */

function handleJump() {
  fieldMsg('jump-error', '');
  if (!state.bytes) {
    fieldMsg('jump-error', '먼저 파일을 불러오세요.');
    return;
  }
  const parsed = parseOffsetInput($('jump-input').value, state.bytes.length);
  if (!parsed.ok) {
    fieldMsg('jump-error', parsed.error);
    return;
  }
  jumpTo(parsed.offset, 1);
}

function emptySearch() {
  return { pattern: null, mask: null, hits: [], total: 0, truncated: false, index: -1, length: 0, query: '', mode: 'text', hitSet: null };
}

function updateSearchButtons() {
  const s = state.search;
  const has = !!state.bytes && s.hits.length > 0;
  $('prev-match-btn').disabled = !has;
  $('next-match-btn').disabled = !has;
}

function searchSummaryText() {
  const s = state.search;
  const limitNote = s.truncated ? ` (앞 ${s.hits.length.toLocaleString('ko-KR')}개만 표시)` : '';
  return `${s.total.toLocaleString('ko-KR')}개 발견${limitNote} · ${(s.index + 1).toLocaleString('ko-KR')} / ${s.hits.length.toLocaleString('ko-KR')}`;
}

function goToCurrentMatch() {
  const s = state.search;
  if (!state.bytes || s.index < 0 || !s.hits.length) return;
  const offset = s.hits[s.index];
  state.sel.anchor = offset;
  state.sel.active = offset;
  state.sel.start = offset;
  state.sel.end = Math.min(state.bytes.length - 1, offset + s.length - 1);
  setText('search-status', searchSummaryText());
  ensureOffsetVisible(offset);
  updateSelectionUI();
  renderHexRows();
}

function stepMatch(delta) {
  const s = state.search;
  if (!state.bytes || !s.hits.length) return;
  s.index = (s.index + delta + s.hits.length) % s.hits.length;
  goToCurrentMatch();
}

function doSearch() {
  fieldMsg('search-error', '');
  if (!state.bytes) {
    fieldMsg('search-error', '먼저 파일을 불러오세요.');
    return;
  }
  const query = $('search-input').value;
  const mode = $('search-mode').value === 'hex' ? 'hex' : 'text';
  const parsed = parseSearchQuery(query, mode);
  if (!parsed.ok) {
    state.search = emptySearch();
    state.search.query = query;
    state.search.mode = mode;
    setText('search-status', '');
    updateSearchButtons();
    fieldMsg('search-error', parsed.error);
    renderHexRows();
    return;
  }
  const result = findMatches(state.bytes, parsed.bytes, parsed.mask);
  state.search = {
    pattern: parsed.bytes, mask: parsed.mask, hits: result.offsets, total: result.total,
    truncated: result.truncated, index: result.offsets.length ? 0 : -1, length: parsed.bytes.length,
    query, mode, hitSet: new Set(result.offsets),
  };
  if (result.total === 0) {
    const kind = mode === 'hex' ? 'HEX' : '텍스트';
    setText('search-status', `일치하는 바이트 없음 · ${kind} 검색`);
    updateSearchButtons();
    renderHexRows();
    return;
  }
  updateSearchButtons();
  goToCurrentMatch();
}

/* ---------- 클립보드 ---------- */

async function writeClipboard(text) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* 아래 대체 방법 사용 */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}

async function copySelection(kind) {
  fieldMsg('hex-action-msg', '');
  if (!state.bytes) return;
  const start = state.sel.start;
  const length = state.sel.end - state.sel.start + 1;
  const MAX_COPY = 65536;
  const take = Math.min(length, MAX_COPY);
  let text;
  if (kind === 'hex') text = bytesToHex(state.bytes.subarray(start, start + take), ' ');
  else {
    let s = '';
    for (let i = 0; i < take; i++) {
      const b = state.bytes[start + i];
      s += b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.';
    }
    text = s;
  }
  const ok = await writeClipboard(text);
  if (!ok) {
    fieldMsg('hex-action-msg', '클립보드에 복사하지 못했습니다. 아래 선택 값을 직접 선택해 복사해 주세요.');
    return;
  }
  if (length > MAX_COPY) showToast(`${formatBytes(MAX_COPY)}만 복사했습니다. (선택 ${formatBytes(length)})`);
  else showToast(kind === 'hex' ? '선택한 바이트를 HEX 문자열로 복사했습니다.' : '선택한 바이트를 ASCII 문자열로 복사했습니다.');
}

/* ---------- 엔트로피 지도 ---------- */

function setupCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const w = Math.floor(rect.width);
  const h = Math.floor(rect.height);
  if (w < 8 || h < 8) return null;
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const pw = Math.max(1, Math.floor(w * dpr));
  const ph = Math.max(1, Math.floor(h * dpr));
  if (canvas.width !== pw) canvas.width = pw;
  if (canvas.height !== ph) canvas.height = ph;
  let ctx = null;
  try { ctx = canvas.getContext('2d'); } catch { ctx = null; }
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

function drawEntropyCanvas() {
  const canvas = $('entropy-canvas');
  const setup = setupCanvas(canvas);
  if (!setup) return;
  const { ctx, w, h } = setup;
  ctx.fillStyle = '#0a1320';
  ctx.fillRect(0, 0, w, h);
  const blocks = state.profile && state.profile.blocks ? state.profile.blocks : [];
  if (!blocks.length) return;
  const total = state.bytes.length;
  const gap = blocks.length > 90 ? 0 : 1;
  for (const b of blocks) {
    const x0 = (b.offset / total) * w;
    const x1 = ((b.offset + b.length) / total) * w;
    const left = Math.floor(x0);
    const rawWidth = x1 - x0;
    const width = Math.max(1, Math.floor(rawWidth) - (gap && rawWidth > 4 ? gap : 0));
    ctx.fillStyle = entropyColor(b.entropy);
    ctx.fillRect(left, 0, width, h);
  }
  if (state.mapBlock >= 0 && state.mapBlock < blocks.length) {
    const b = blocks[state.mapBlock];
    const x0 = Math.floor((b.offset / total) * w);
    const x1 = Math.ceil(((b.offset + b.length) / total) * w);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.strokeRect(x0 + 1, 1, Math.max(2, x1 - x0 - 2), h - 2);
  }
}

function drawFreqCanvas() {
  const canvas = $('freq-canvas');
  const setup = setupCanvas(canvas);
  if (!setup) return;
  const { ctx, w, h } = setup;
  ctx.fillStyle = '#0a1320';
  ctx.fillRect(0, 0, w, h);
  const freq = state.freq;
  if (!freq) return;
  const cw = w / 16;
  const ch = h / 16;
  const cellW = Math.max(1, Math.floor(cw) - 2);
  const cellH = Math.max(1, Math.floor(ch) - 2);
  for (let b = 0; b < 256; b++) {
    const col = b & 15;
    const row = b >> 4;
    const ratio = freq.max ? freq.counts[b] / freq.max : 0;
    ctx.fillStyle = freq.counts[b] ? frequencyColor(Math.sqrt(ratio)) : '#101a2a';
    ctx.fillRect(Math.floor(col * cw) + 1, Math.floor(row * ch) + 1, cellW, cellH);
  }
  if (state.freqByte >= 0) {
    const col = state.freqByte & 15;
    const row = state.freqByte >> 4;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.strokeRect(col * cw + 1, row * ch + 1, Math.max(2, cw - 2), Math.max(2, ch - 2));
  }
}

function renderTopBytes() {
  const container = $('top-bytes');
  container.innerHTML = '';
  if (!state.freq) return;
  const top = topBytes(state.freq, 6);
  if (!top.length) return;
  const label = document.createElement('span');
  label.className = 'muted';
  label.textContent = '가장 많은 바이트:';
  container.appendChild(label);
  for (const t of top) {
    const chip = document.createElement('span');
    chip.className = 'top-chip';
    const printable = t.byte >= 0x20 && t.byte <= 0x7e ? ` '${String.fromCharCode(t.byte)}'` : '';
    chip.textContent = `0x${t.byte.toString(16).padStart(2, '0').toUpperCase()}${printable} · ${(t.ratio * 100).toFixed(1)}%`;
    container.appendChild(chip);
  }
}

function drawMaps() {
  if (!state.bytes || !state.entropySummary || !state.profile || !state.freq) return;
  const s = state.entropySummary;
  setText('map-block-size', formatBytes(state.profile.blockSize));
  setText('map-avg', s.avg.toFixed(2));
  setText('map-max', s.max.toFixed(2));
  setText('map-high-ratio', `${(s.highRatio * 100).toFixed(1)}%`);
  renderRegionList($('map-regions'), s, true);
  drawEntropyCanvas();
  drawFreqCanvas();
  renderTopBytes();
}

function entropyBlockFromEvent(event) {
  const canvas = $('entropy-canvas');
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !state.profile || !state.bytes) return -1;
  const blocks = state.profile.blocks;
  if (!blocks.length) return -1;
  const ratio = Math.max(0, Math.min(0.999999, (event.clientX - rect.left) / rect.width));
  const byteOffset = ratio * state.bytes.length;
  return Math.max(0, Math.min(blocks.length - 1, Math.floor(byteOffset / state.profile.blockSize)));
}

function selectMapBlock(index) {
  if (!state.profile || !state.bytes) return;
  const blocks = state.profile.blocks;
  if (!blocks.length) return;
  const i = Math.max(0, Math.min(blocks.length - 1, index));
  state.mapBlock = i;
  const b = blocks[i];
  const pct = ((b.offset / state.bytes.length) * 100).toFixed(1);
  setText('entropy-info', `블록 ${i + 1}/${blocks.length} · 0x${pad(b.offset)} (${pct}%) · ${formatBytes(b.length)} · 엔트로피 ${b.entropy.toFixed(2)} · ${b.label}`);
  drawEntropyCanvas();
}

function handleEntropyKey(event) {
  if (!state.bytes) return;
  const blocks = state.profile ? state.profile.blocks : [];
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    const cur = state.mapBlock < 0 ? 0 : state.mapBlock;
    selectMapBlock(cur + (event.key === 'ArrowRight' ? 1 : -1));
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    if (state.mapBlock < 0) selectMapBlock(0);
    const b = blocks[state.mapBlock];
    if (b) jumpTo(b.offset, b.length);
  }
}

function freqByteFromEvent(event) {
  const canvas = $('freq-canvas');
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return -1;
  const col = Math.max(0, Math.min(15, Math.floor(((event.clientX - rect.left) / rect.width) * 16)));
  const row = Math.max(0, Math.min(15, Math.floor(((event.clientY - rect.top) / rect.height) * 16)));
  return row * 16 + col;
}

function selectFreqByte(byte) {
  if (!state.freq || !state.bytes) return;
  const i = Math.max(0, Math.min(255, byte));
  state.freqByte = i;
  const count = state.freq.counts[i];
  const ratio = state.freq.total ? count / state.freq.total : 0;
  const printable = i >= 0x20 && i <= 0x7e ? " '" + String.fromCharCode(i) + "'" : '';
  setText('freq-info', `0x${i.toString(16).padStart(2, '0').toUpperCase()}${printable} · ${count.toLocaleString('ko-KR')}회 · ${(ratio * 100).toFixed(2)}% · Enter로 첫 위치 열기`);
  drawFreqCanvas();
}

function handleFreqKey(event) {
  if (!state.bytes || !state.freq) return;
  let next;
  const cur = state.freqByte < 0 ? 0 : state.freqByte;
  switch (event.key) {
    case 'ArrowLeft': next = cur - 1; break;
    case 'ArrowRight': next = cur + 1; break;
    case 'ArrowUp': next = cur - 16; break;
    case 'ArrowDown': next = cur + 16; break;
    case 'Home': next = 0; break;
    case 'End': next = 255; break;
    case 'Enter':
    case ' ': {
      event.preventDefault();
      if (state.freqByte < 0) selectFreqByte(0);
      const idx = state.bytes.indexOf(state.freqByte);
      if (idx >= 0) jumpTo(idx, 1);
      else showToast(`0x${state.freqByte.toString(16).padStart(2, '0').toUpperCase()} 바이트는 이 파일에 없습니다.`);
      return;
    }
    default: return;
  }
  event.preventDefault();
  selectFreqByte(Math.max(0, Math.min(255, next)));
}

/* ---------- 문자열 ---------- */

function ensureStrings() {
  if (!state.bytes || state.strings.computed) return;
  const res = extractStrings(state.bytes, { minLength: state.strings.min, limit: 4000 });
  let longest = 0;
  for (const it of res.items) if (it.length > longest) longest = it.length;
  state.strings.items = res.items;
  state.strings.total = res.total;
  state.strings.truncated = res.truncated;
  state.strings.longest = longest;
  state.strings.computed = true;
}

function recomputeStrings() {
  if (!state.bytes) return;
  state.strings.min = Number($('strings-min').value) || 4;
  state.strings.computed = false;
  state.stringsShown = STRINGS_BATCH;
  ensureStrings();
  renderStrings(false);
  renderSummary();
  renderPrintReport();
}

function filteredStrings() {
  const q = $('strings-filter').value.trim().toLowerCase();
  const items = state.strings.items;
  if (!q) return items;
  return items.filter((it) => it.text.toLowerCase().includes(q));
}

function renderStrings(resetShown) {
  if (!state.bytes) return;
  ensureStrings();
  if (resetShown) state.stringsShown = STRINGS_BATCH;
  const q = $('strings-filter').value.trim();
  const matched = filteredStrings();
  const list = $('strings-list');
  list.innerHTML = '';
  const shown = matched.slice(0, state.stringsShown);
  const frag = document.createDocumentFragment();
  for (const it of shown) {
    const li = document.createElement('li');
    li.className = 'string-row';
    const off = document.createElement('span');
    off.className = 'string-off';
    off.textContent = `0x${pad(it.offset)}`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'string-text';
    btn.textContent = it.text.length > 400 ? `${it.text.slice(0, 400)}… (${it.length.toLocaleString('ko-KR')}자)` : it.text;
    btn.dataset.jumpOffset = String(it.offset);
    btn.dataset.jumpLength = String(it.length);
    btn.setAttribute('aria-label', `오프셋 0x${pad(it.offset)}의 문자열 열기: ${it.text.slice(0, 40)}`);
    li.append(off, btn);
    frag.appendChild(li);
  }
  list.replaceChildren(frag);

  const truncatedNote = state.strings.truncated ? ` · 앞 ${state.strings.items.length.toLocaleString('ko-KR')}개만 추출` : '';
  const filterNote = q ? ` · 필터에 ${matched.length.toLocaleString('ko-KR')}개 일치` : '';
  setText('strings-status', `${state.strings.min}자 이상 ASCII 문자열 ${state.strings.total.toLocaleString('ko-KR')}개${truncatedNote}${filterNote} · ${shown.length.toLocaleString('ko-KR')}개 표시 중`);
  const none = $('strings-none');
  none.textContent = q
    ? `필터 "${q.slice(0, 30)}"에 맞는 문자열이 없습니다.`
    : `${state.strings.min}자 이상의 ASCII 문자열을 찾지 못했습니다. 압축·암호화 파일일 수 있습니다.`;
  none.hidden = matched.length > 0;
  const more = $('strings-more');
  const hasMore = matched.length > shown.length;
  more.hidden = !hasMore;
  if (hasMore) more.textContent = `더 보기 (${(matched.length - shown.length).toLocaleString('ko-KR')}개 남음)`;
}

/* ---------- 리포트 ---------- */

function reportInfo() {
  ensureStrings();
  const m = state.meta;
  return {
    name: m.name,
    sizeText: formatBytes(m.size),
    analyzedText: m.truncated ? `앞 ${formatBytes(m.analyzedSize)} (원본 ${formatBytes(m.size)})` : `${formatBytes(m.analyzedSize)} 전체`,
    fingerprintShort: shortFingerprint(state.fp),
    headerText: headerText(),
    verdictLabel: state.verdict ? state.verdict.label : '',
    verdictDetail: state.verdict ? state.verdict.detail : '',
    embedded: state.embedded.map((hit) => ({ offset: hit.offset, name: hit.sig.name, note: hit.sig.note })),
    entropy: state.entropySummary,
    stringTotal: state.strings.total,
    bookmarks: state.bookmarks,
    notes: state.notes,
  };
}

function buildReportDoc(model) {
  const art = document.createElement('article');
  art.className = 'report-doc';
  const h = document.createElement('h3');
  h.textContent = model.title;
  art.appendChild(h);
  const metaTable = document.createElement('table');
  metaTable.className = 'report-meta';
  const mtbody = document.createElement('tbody');
  for (const [k, v] of model.meta) {
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = k;
    const td = document.createElement('td');
    td.textContent = v;
    tr.append(th, td);
    mtbody.appendChild(tr);
  }
  metaTable.appendChild(mtbody);
  art.appendChild(metaTable);
  for (const sec of model.sections) {
    const h4 = document.createElement('h4');
    h4.textContent = sec.heading;
    art.appendChild(h4);
    if (sec.lines && sec.lines.length) {
      const ul = document.createElement('ul');
      for (const line of sec.lines) {
        const li = document.createElement('li');
        li.textContent = line;
        ul.appendChild(li);
      }
      art.appendChild(ul);
    }
    if (sec.rows && sec.rows.length) {
      const table = document.createElement('table');
      const tbody = document.createElement('tbody');
      for (const row of sec.rows) {
        const tr = document.createElement('tr');
        row.forEach((cell, idx) => {
          const td = document.createElement('td');
          if (idx === 0) td.className = 'mono';
          td.textContent = cell;
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      art.appendChild(table);
    }
  }
  const foot = document.createElement('p');
  foot.className = 'print-foot';
  foot.textContent = '바이트 해부대 · 이 리포트는 브라우저에서 로컬로 생성되었으며 파일 내용은 어디에도 전송되지 않았습니다.';
  art.appendChild(foot);
  return art;
}

function renderPrintReport() {
  const print = $('print-report');
  print.innerHTML = '';
  if (!state.bytes || !state.meta) return;
  const model = buildReportModel(reportInfo());
  print.appendChild(buildReportDoc(model));
  if (state.reportVisible) {
    const prev = $('report-preview');
    prev.innerHTML = '';
    prev.appendChild(buildReportDoc(model));
    prev.hidden = false;
  }
}

function toggleReportPreview() {
  fieldMsg('notes-error', '');
  if (!state.bytes) {
    fieldMsg('notes-error', '먼저 파일을 불러오세요.');
    return;
  }
  state.reportVisible = !state.reportVisible;
  setText('report-preview-btn', state.reportVisible ? '미리보기 닫기' : '미리보기');
  const prev = $('report-preview');
  if (!state.reportVisible) {
    prev.hidden = true;
    prev.innerHTML = '';
    return;
  }
  renderPrintReport();
  try { prev.scrollIntoView({ block: 'nearest' }); } catch { /* 스크롤 미지원 */ }
}

function printReport() {
  fieldMsg('notes-error', '');
  if (!state.bytes) {
    fieldMsg('notes-error', '먼저 파일을 불러오세요.');
    return;
  }
  renderPrintReport();
  try {
    window.print();
    showToast('인쇄 대화상자를 열었습니다. 열리지 않으면 브라우저 메뉴의 인쇄를 사용하세요.', 3000);
  } catch {
    fieldMsg('notes-error', '이 브라우저에서는 인쇄 대화상자를 열 수 없습니다. 브라우저 메뉴에서 인쇄를 선택해 주세요.');
  }
}

/* ---------- 창 크기 변경 ---------- */

function handleResize() {
  if (resizeRaf) return;
  resizeRaf = window.requestAnimationFrame(() => {
    resizeRaf = 0;
    if (!state.bytes) return;
    const newCols = getCols();
    if (newCols !== state.cols) {
      state.cols = newCols;
      const view = $('hex-view');
      view.scrollTop = Math.max(0, Math.floor(state.sel.start / newCols) - 2) * ROW_H;
      renderHexRows();
    }
    if (state.activeTab === 'map') drawMaps();
  });
}

/* ---------- 이벤트 연결 ---------- */

function handleTabKey(event) {
  const target = event.target;
  if (target && target.getAttribute && target.getAttribute('role') !== 'tab') return;
  const current = TABS.indexOf(state.activeTab);
  let next = -1;
  if (event.key === 'ArrowRight') next = (current + 1) % TABS.length;
  else if (event.key === 'ArrowLeft') next = (current - 1 + TABS.length) % TABS.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = TABS.length - 1;
  else return;
  event.preventDefault();
  showTab(TABS[next]);
  const btn = $('tab-' + TABS[next]);
  if (btn) btn.focus();
}

function handleDelegatedClick(event) {
  const t = event.target;
  if (!t || typeof t.closest !== 'function') return;
  const jump = t.closest('[data-jump-offset]');
  if (jump) {
    if (state.bytes) jumpTo(Number(jump.dataset.jumpOffset), Number(jump.dataset.jumpLength) || 1);
    return;
  }
  const bm = t.closest('[data-bm-action]');
  if (bm) {
    if (bm.dataset.bmAction === 'delete') {
      state.bookmarks = removeBookmark(state.bookmarks, bm.dataset.bmId);
      renderBookmarks();
      syncExistingSession();
      renderPrintReport();
      fieldMsg('hex-action-msg', '');
      showToast('북마크를 삭제했습니다');
    }
    return;
  }
  const ss = t.closest('[data-session-action]');
  if (ss) {
    if (ss.dataset.sessionAction === 'restore') restoreSession(ss.dataset.sessionId);
    else if (ss.dataset.sessionAction === 'delete') deleteSession(ss.dataset.sessionId);
  }
}

function bindDragAndDrop(zone) {
  const hasFiles = (event) => !!(event.dataTransfer && Array.from(event.dataTransfer.types || []).includes('Files'));
  window.addEventListener('dragenter', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth++;
    if (zone) zone.classList.add('is-over');
  });
  window.addEventListener('dragover', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  });
  window.addEventListener('dragleave', (event) => {
    event.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0 && zone) zone.classList.remove('is-over');
  });
  window.addEventListener('drop', guard((event) => {
    event.preventDefault();
    dragDepth = 0;
    if (zone) zone.classList.remove('is-over');
    const dt = event.dataTransfer;
    const files = dt && dt.files ? dt.files : null;
    if (!files || !files.length) {
      showLoadError('끌어다 놓은 항목에서 파일을 찾지 못했습니다. 파일을 직접 골라 주세요.');
      return undefined;
    }
    if (files.length > 1) showToast(`파일 ${files.length}개 중 첫 번째 파일만 분석합니다.`);
    return loadFile(files[0]);
  }));
}

function bindEvents() {
  const fileInput = $('file-input');
  $('pick-btn').addEventListener('click', guard(() => fileInput.click()));
  $('sample-btn').addEventListener('click', guard(loadSample));
  $('reset-btn').addEventListener('click', guard(resetFile));

  fileInput.addEventListener('change', guard(() => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (file) return loadFile(file);
    return undefined;
  }));

  const zone = $('dropzone');
  zone.addEventListener('keydown', guard((event) => {
    if (event.target !== zone) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      fileInput.click();
    }
  }));
  bindDragAndDrop(zone);

  for (const t of TABS) {
    const btn = $('tab-' + t);
    if (btn) btn.addEventListener('click', guard(() => showTab(t)));
  }
  const tablist = document.querySelector('.tabs');
  if (tablist) tablist.addEventListener('keydown', guard(handleTabKey));

  $('jump-form').addEventListener('submit', guard((event) => { event.preventDefault(); handleJump(); }));
  $('search-form').addEventListener('submit', guard((event) => { event.preventDefault(); doSearch(); }));
  $('search-mode').addEventListener('change', guard(() => {
    fieldMsg('search-error', '');
    if ($('search-input').value.trim()) doSearch();
  }));
  $('search-input').addEventListener('input', guard(() => fieldMsg('search-error', '')));
  $('prev-match-btn').addEventListener('click', guard(() => stepMatch(-1)));
  $('next-match-btn').addEventListener('click', guard(() => stepMatch(1)));

  const hexView = $('hex-view');
  hexView.addEventListener('scroll', scheduleHexRender, { passive: true });
  hexView.addEventListener('click', guard(handleHexClick));
  hexView.addEventListener('keydown', guard(handleHexKey));

  $('bookmark-form').addEventListener('submit', guard((event) => { event.preventDefault(); addCurrentBookmark(); }));
  $('copy-sel-btn').addEventListener('click', guard(() => copySelection('hex')));
  $('copy-ascii-btn').addEventListener('click', guard(() => copySelection('ascii')));

  $('entropy-canvas').addEventListener('click', guard((event) => {
    if (!state.profile) return;
    const i = entropyBlockFromEvent(event);
    if (i >= 0) selectMapBlock(i);
  }));
  $('entropy-canvas').addEventListener('keydown', guard(handleEntropyKey));
  $('freq-canvas').addEventListener('click', guard((event) => {
    if (!state.freq) return;
    const b = freqByteFromEvent(event);
    if (b >= 0) selectFreqByte(b);
  }));
  $('freq-canvas').addEventListener('keydown', guard(handleFreqKey));

  $('strings-min').addEventListener('change', guard(recomputeStrings));
  $('strings-filter').addEventListener('input', guard(() => renderStrings(true)));
  $('strings-more').addEventListener('click', guard(() => {
    if (!state.bytes) return;
    state.stringsShown += STRINGS_BATCH;
    renderStrings(false);
  }));

  $('notes-input').addEventListener('input', guard(() => {
    if (!state.bytes) return;
    setText('notes-status', '저장되지 않음 · 저장 버튼을 누르세요');
  }));
  $('notes-save-btn').addEventListener('click', guard(saveNotes));
  $('report-preview-btn').addEventListener('click', guard(toggleReportPreview));
  $('report-print-btn').addEventListener('click', guard(printReport));
  $('session-save-btn').addEventListener('click', guard(saveSession));

  document.addEventListener('click', guard(handleDelegatedClick));
  window.addEventListener('resize', handleResize, { passive: true });
}

/* ---------- 시작 ---------- */

function init() {
  state.sessions = parseSessions(storageGet(STORAGE_KEY));
  state.cols = getCols();
  state.sigStarts = new Set();
  buildSigDefs();
  bindEvents();
  renderFileCard();
  renderPanelVisibility();
  renderSessionList();
  showTab('summary');
}

init();
