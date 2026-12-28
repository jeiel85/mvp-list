import {
  LIMITS,
  allTags,
  extractVariables,
  missingVariables,
  renderTemplate,
  templateParts,
  filterSnippets,
  validateSnippet,
  createSnippet,
  updateSnippet,
  duplicateSnippet,
  removeSnippet,
  missingStarterCount,
  installStarterPack,
  exportLibrary,
  exportFilename,
  parseImport,
  mergeImported,
  loadLibrary,
  saveLibrary,
  createId,
} from './logic.js';

const $ = (id) => document.getElementById(id);

const state = {
  snippets: [],
  view: 'library',
  query: '',
  tag: '',
  activeId: null,
  fillValues: {},
  editingId: null,
  importText: '',
  importError: '',
  importFileName: '',
};

function getStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
const storage = getStorage();

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

let toastTimer = null;
function toast(message) {
  const el = $('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('show');
    el.textContent = '';
  }, 3400);
}

function persistOrWarn() {
  const ok = storage ? saveLibrary(storage, state.snippets) : false;
  if (!ok) toast('브라우저에 저장하지 못했어요. JSON으로 내보내 백업해 주세요.');
  return ok;
}

function setView(name) {
  state.view = name;
  for (const view of ['library', 'fill', 'edit', 'import']) {
    const section = $(`${view}-view`);
    if (section) section.hidden = view !== name;
  }
}

function focusHeading(id) {
  const el = $(id);
  if (el) el.focus({ preventScroll: true });
}

function resetFilters() {
  state.query = '';
  state.tag = '';
  const search = $('search-input');
  if (search) search.value = '';
}

// ---- 보관함(첫 화면) ------------------------------------------------------

function emptyStateHtml() {
  return `
  <div class="empty">
    <svg class="empty-art" width="150" height="104" viewBox="0 0 150 104" aria-hidden="true" focusable="false">
      <rect x="14" y="80" width="122" height="6" rx="3" fill="#d9c9ae"/>
      <rect x="24" y="28" width="28" height="52" rx="5" fill="#fffdf8" stroke="#cdbb9e" stroke-width="2"/>
      <rect x="31" y="38" width="14" height="3" rx="1.5" fill="#cdbb9e"/>
      <rect x="31" y="45" width="14" height="3" rx="1.5" fill="#e2d6c3"/>
      <rect x="57" y="16" width="28" height="64" rx="5" fill="#1f6f5c"/>
      <rect x="64" y="27" width="14" height="3" rx="1.5" fill="#e1f0ea"/>
      <rect x="64" y="34" width="14" height="3" rx="1.5" fill="#e1f0ea" opacity=".7"/>
      <rect x="64" y="41" width="9" height="3" rx="1.5" fill="#e1f0ea" opacity=".5"/>
      <rect x="90" y="36" width="28" height="44" rx="5" fill="#fffdf8" stroke="#cdbb9e" stroke-width="2"/>
      <rect x="97" y="46" width="14" height="3" rx="1.5" fill="#cdbb9e"/>
      <rect x="97" y="53" width="14" height="3" rx="1.5" fill="#e2d6c3"/>
      <circle cx="126" cy="22" r="7" fill="#f2b84b"/>
    </svg>
    <h2 class="empty-title">선반이 비어 있어요</h2>
    <p class="empty-text">자주 오는 문의 답장을 한 번 적어 두면, 다음부터는 이름과 주문번호만 채워 바로 복사할 수 있어요.</p>
    <div class="empty-actions">
      <button type="button" class="btn btn-primary" data-action="install-pack">기본 답장 5개 설치</button>
      <button type="button" class="btn" data-action="new">직접 만들기</button>
    </div>
  </div>`;
}

function renderTagFilters(tags) {
  const box = $('tag-filters');
  if (!box) return;
  if (!tags.length) {
    box.innerHTML = '';
    return;
  }
  const counts = new Map();
  for (const snippet of state.snippets) {
    for (const tag of snippet.tags || []) counts.set(tag, (counts.get(tag) || 0) + 1);
  }
  const items = [{ tag: '', label: '전체', count: state.snippets.length }].concat(
    tags.map((tag) => ({ tag, label: tag, count: counts.get(tag) || 0 })),
  );
  box.innerHTML = items
    .map(
      (item) =>
        `<button type="button" class="chip" data-action="tag" data-tag="${esc(item.tag)}" aria-pressed="${state.tag === item.tag}">${esc(item.label)}<span class="chip-count">${item.count}</span></button>`,
    )
    .join('');
}

function renderPackBanner() {
  const box = $('pack-banner');
  if (!box) return;
  const missing = missingStarterCount(state.snippets);
  if (!state.snippets.length || missing === 0) {
    box.innerHTML = '';
    return;
  }
  box.innerHTML = `<div class="banner"><span>기본 답장 팩 5개 중 ${missing}개가 아직 없어요.</span><button type="button" class="btn btn-sm" data-action="install-pack">기본 팩 채우기</button></div>`;
}

function renderTools() {
  const box = $('library-tools');
  if (!box) return;
  const count = state.snippets.length;
  box.innerHTML = `
    <p class="tools-count">답장 <strong>${count}</strong>개</p>
    <div class="tools-buttons">
      <button type="button" class="btn btn-sm" data-action="export" ${count ? '' : 'disabled'}>JSON 내보내기</button>
      <button type="button" class="btn btn-sm" data-action="import-open">JSON 가져오기</button>
    </div>`;
}

function cardHtml(snippet) {
  const vars = extractVariables(snippet.body);
  const tags = (snippet.tags || []).map((tag) => `<span class="tag">${esc(tag)}</span>`).join('');
  const preview = snippet.body.replace(/\s+/g, ' ').trim();
  const title = esc(snippet.title);
  return `
  <article class="card">
    <div class="card-tags">${tags}</div>
    <h3 class="card-title">${title}</h3>
    <p class="card-preview">${esc(preview)}</p>
    ${vars.length ? `<div class="card-meta"><span class="pill pill-warn">빈칸 ${vars.length}개</span></div>` : ''}
    <div class="card-actions">
      <button type="button" class="btn btn-primary btn-sm" data-action="fill" data-id="${esc(snippet.id)}" aria-label="${title} 열어서 빈칸 채우기">열기</button>
      <button type="button" class="btn btn-sm" data-action="edit" data-id="${esc(snippet.id)}" aria-label="${title} 편집">편집</button>
      <button type="button" class="btn btn-sm" data-action="duplicate" data-id="${esc(snippet.id)}" aria-label="${title} 복제">복제</button>
      <button type="button" class="btn btn-sm btn-danger" data-action="delete" data-id="${esc(snippet.id)}" aria-label="${title} 삭제">삭제</button>
    </div>
  </article>`;
}

function renderList(filtered) {
  const box = $('list');
  if (!box) return;
  if (!state.snippets.length) {
    box.innerHTML = emptyStateHtml();
    return;
  }
  if (!filtered.length) {
    const query = state.query.trim();
    const detail = query
      ? `‘${esc(query)}’에 맞는 답장이 없어요.`
      : state.tag
        ? `‘${esc(state.tag)}’ 태그가 붙은 답장이 없어요.`
        : '조건에 맞는 답장이 없어요.';
    box.innerHTML = `<div class="empty small"><h2 class="empty-title">찾는 답장이 없어요</h2><p class="empty-text">${detail} 다른 검색어나 태그로 다시 찾아보세요.</p><div class="empty-actions"><button type="button" class="btn" data-action="clear-filters">검색·필터 지우기</button></div></div>`;
    return;
  }
  box.innerHTML = filtered.map(cardHtml).join('');
}

function renderLibrary() {
  const tags = allTags(state.snippets);
  if (state.tag && !tags.includes(state.tag)) state.tag = '';
  renderTagFilters(tags);
  renderPackBanner();
  renderTools();
  renderList(filterSnippets(state.snippets, { query: state.query, tag: state.tag }));
}

function refreshLibrary({ focus = false } = {}) {
  renderLibrary();
  if (focus) focusHeading('library-heading');
}

function showLibrary({ focus = true } = {}) {
  setView('library');
  const search = $('search-input');
  if (search) search.value = state.query;
  renderLibrary();
  if (focus) {
    window.scrollTo(0, 0);
    focusHeading('library-heading');
  }
}

// ---- 답장 만들기·고치기 ---------------------------------------------------

function setFieldError(name, message) {
  const field = $(`field-${name}`);
  const err = $(`edit-${name}-err`);
  const input = $(`edit-${name}-input`);
  if (field) field.classList.toggle('invalid', Boolean(message));
  if (err) err.textContent = message || '';
  if (input) {
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }
}

function clearFieldError(name) {
  const err = $(`edit-${name}-err`);
  if (err && err.textContent) setFieldError(name, '');
}

function updateEditVars() {
  const input = $('edit-body-input');
  const box = $('edit-vars');
  if (!input || !box) return;
  const vars = extractVariables(input.value);
  if (!vars.length) {
    box.innerHTML = '<span class="var-label">아직 감지된 빈칸이 없어요. {{ }}로 감싸 보세요.</span>';
    return;
  }
  box.innerHTML =
    '<span class="var-label">감지된 빈칸</span>' +
    vars.map((name) => `<span class="var-chip">{{${esc(name)}}}</span>`).join('');
}

function renderEdit() {
  const editing = Boolean(state.editingId);
  const box = $('edit-content');
  if (!box) return;
  box.innerHTML = `
    <h2 id="edit-title" class="view-title" tabindex="-1">${editing ? '답장 고치기' : '새 답장 만들기'}</h2>
    <form id="edit-form" novalidate autocomplete="off">
      <div class="panel">
        <div class="fields">
          <div class="field" id="field-title">
            <label for="edit-title-input">제목 <span class="opt">(검색에 보여요)</span></label>
            <input id="edit-title-input" name="title" type="text" maxlength="${LIMITS.title}" required value="${esc(state.draft.title)}" placeholder="예: 배송 지연 사과" aria-describedby="edit-title-err">
            <p class="error" id="edit-title-err" role="alert"></p>
          </div>
          <div class="field" id="field-tags">
            <label for="edit-tags-input">태그 <span class="opt">(선택)</span></label>
            <input id="edit-tags-input" name="tags" type="text" value="${esc(state.draft.tags)}" placeholder="예: 배송, 지연" aria-describedby="edit-tags-help">
            <p class="hint" id="edit-tags-help">쉼표로 구분해 최대 ${LIMITS.tags}개까지. 검색과 태그 필터에 쓰여요.</p>
          </div>
          <div class="field" id="field-body">
            <label for="edit-body-input">답장 내용</label>
            <textarea id="edit-body-input" name="body" rows="9" maxlength="${LIMITS.body}" required placeholder="안녕하세요 {{고객명}}님, ..." aria-describedby="edit-body-help edit-body-err"></textarea>
            <p class="hint" id="edit-body-help">이름·주문번호처럼 매번 바뀌는 부분은 <code>{{고객명}}</code>처럼 이중괄호로 감싸 두면 빈칸으로 바뀌어요.</p>
            <div id="edit-vars" class="var-preview" aria-live="polite"></div>
            <p class="error" id="edit-body-err" role="alert"></p>
          </div>
        </div>
      </div>
      <div class="actions">
        <button type="submit" class="btn btn-primary">${editing ? '고친 내용 저장' : '선반에 올리기'}</button>
        <button type="button" class="btn" data-action="home">취소</button>
      </div>
    </form>`;
  $('edit-body-input').value = state.draft.body;
  updateEditVars();
  $('edit-form').addEventListener('submit', handleSave);
  $('edit-title-input').addEventListener('input', () => clearFieldError('title'));
  $('edit-body-input').addEventListener('input', () => {
    clearFieldError('body');
    updateEditVars();
  });
  focusHeading('edit-title');
}

function showEdit(id) {
  const existing = id ? state.snippets.find((s) => s.id === id) : null;
  state.editingId = existing ? existing.id : null;
  state.draft = existing
    ? { title: existing.title, tags: (existing.tags || []).join(', '), body: existing.body }
    : { title: '', tags: '', body: '' };
  setView('edit');
  renderEdit();
  window.scrollTo(0, 0);
}

function handleSave(event) {
  if (event) event.preventDefault();
  const titleInput = $('edit-title-input');
  const tagsInput = $('edit-tags-input');
  const bodyInput = $('edit-body-input');
  if (!titleInput || !bodyInput) return;
  const input = { title: titleInput.value, tags: tagsInput ? tagsInput.value : '', body: bodyInput.value };
  const check = validateSnippet(input);
  if (!check.ok) {
    setFieldError('title', check.errors.title || '');
    setFieldError('body', check.errors.body || '');
    if (check.errors.title) titleInput.focus();
    else bodyInput.focus();
    return;
  }
  const now = new Date().toISOString();
  if (state.editingId) {
    const result = updateSnippet(state.snippets, state.editingId, input, { now });
    if (!result.ok) {
      setFieldError('body', result.errors.form || '저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
      return;
    }
    state.snippets = result.snippets;
    state.editingId = null;
    const saved = persistOrWarn();
    resetFilters();
    showLibrary();
    if (saved) toast('답장을 고쳤어요.');
  } else {
    if (state.snippets.length >= LIMITS.snippets) {
      setFieldError('body', `답장은 ${LIMITS.snippets}개까지 저장할 수 있어요. 쓰지 않는 답장을 지워 주세요.`);
      return;
    }
    state.snippets = [createSnippet(check.value, { id: createId(), now }), ...state.snippets];
    const saved = persistOrWarn();
    resetFilters();
    showLibrary();
    if (saved) toast('새 답장을 선반에 올렸어요.');
  }
}

// ---- 복제·삭제·기본 팩 ----------------------------------------------------

function handleDuplicate(id) {
  const source = state.snippets.find((s) => s.id === id);
  if (!source) return;
  const copy = duplicateSnippet(source, { id: createId(), now: new Date().toISOString() });
  state.snippets = [copy, ...state.snippets];
  const saved = persistOrWarn();
  refreshLibrary({ focus: true });
  if (saved) toast('복사본을 만들었어요. 제목과 내용을 고쳐 보세요.');
}

function handleDelete(id) {
  const target = state.snippets.find((s) => s.id === id);
  if (!target) return;
  state.snippets = removeSnippet(state.snippets, id);
  if (state.activeId === id) state.activeId = null;
  const saved = persistOrWarn();
  refreshLibrary({ focus: true });
  if (saved) toast(`‘${target.title}’ 답장을 지웠어요.`);
}

function handleInstallPack() {
  const now = new Date().toISOString();
  const result = installStarterPack(state.snippets, { now, idFn: createId });
  if (!result.added) {
    toast('기본 답장 5개가 이미 준비되어 있어요.');
    return;
  }
  state.snippets = result.snippets;
  const saved = persistOrWarn();
  resetFilters();
  showLibrary();
  if (saved) toast(`기본 답장 ${result.added}개를 선반에 올렸어요.`);
}

// ---- 빈칸 채우기와 미리보기·복사 ------------------------------------------

function previewHtml(body, values) {
  return templateParts(body, values)
    .map((part) => {
      if (part.type === 'text' || part.type === 'value') return esc(part.text);
      return `<mark class="token">${esc(part.text)}</mark>`;
    })
    .join('');
}

function updateFillPreview() {
  const snippet = state.snippets.find((s) => s.id === state.activeId);
  const preview = $('preview');
  if (!snippet || !preview) return;
  preview.innerHTML = previewHtml(snippet.body, state.fillValues);
  const missing = missingVariables(snippet.body, state.fillValues);
  const badge = $('missing-count');
  if (badge) {
    badge.hidden = missing.length === 0;
    badge.textContent = `빈칸 ${missing.length}개 남음`;
  }
}

function renderFill({ focus = false } = {}) {
  const snippet = state.snippets.find((s) => s.id === state.activeId);
  const box = $('fill-content');
  if (!box) return;
  if (!snippet) {
    box.innerHTML = '';
    return;
  }
  const vars = extractVariables(snippet.body);
  const tags = (snippet.tags || []).map((tag) => `<span class="tag">${esc(tag)}</span>`).join('');
  const fieldsHtml = vars
    .map((name, index) => {
      const fieldId = `var-field-${index}`;
      return `<div class="field">
        <label for="${fieldId}">${esc(name)}</label>
        <input id="${fieldId}" type="text" data-var="${esc(name)}" value="${esc(state.fillValues[name] || '')}" placeholder="${esc(name)} 입력" autocomplete="off" enterkeyhint="done">
      </div>`;
    })
    .join('');
  box.innerHTML = `
    <h2 id="fill-title" class="view-title" tabindex="-1">${esc(snippet.title)}</h2>
    ${tags ? `<div class="view-tags">${tags}</div>` : ''}
    ${
      vars.length
        ? `<div class="panel">
            <h3 class="panel-title">빈칸 채우기</h3>
            <p class="hint">입력하는 대로 아래 미리보기가 바뀌어요. 비워 둔 칸은 <code>{{빈칸}}</code> 그대로 남아요.</p>
            <div class="fields">${fieldsHtml}</div>
            <div class="actions"><button type="button" class="btn btn-sm" data-action="clear-fields">빈칸 비우기</button></div>
          </div>`
        : '<p class="hint">이 답장은 빈칸이 없어서 바로 복사할 수 있어요.</p>'
    }
    <div class="panel">
      <div class="preview-head">
        <h3 class="panel-title">미리보기</h3>
        <span id="missing-count" class="pill pill-warn" hidden></span>
      </div>
      <div id="preview" class="preview" tabindex="0" aria-label="완성된 답장 미리보기"></div>
    </div>
    <div class="actions sticky-actions">
      <button type="button" class="btn btn-primary" data-action="copy">답장 복사</button>
      <button type="button" class="btn" data-action="edit" data-id="${esc(snippet.id)}">편집</button>
    </div>`;
  box.querySelectorAll('input[data-var]').forEach((input) => {
    input.addEventListener('input', () => {
      state.fillValues[input.dataset.var] = input.value;
      updateFillPreview();
    });
  });
  updateFillPreview();
  if (focus) focusHeading('fill-title');
}

function showFill(id) {
  const snippet = state.snippets.find((s) => s.id === id);
  if (!snippet) {
    toast('답장을 찾을 수 없어요.');
    showLibrary();
    return;
  }
  state.activeId = id;
  state.fillValues = {};
  setView('fill');
  renderFill({ focus: true });
  window.scrollTo(0, 0);
}

function clearFillFields() {
  state.fillValues = {};
  document.querySelectorAll('#fill-content input[data-var]').forEach((input) => {
    input.value = '';
  });
  updateFillPreview();
  const first = document.querySelector('#fill-content input[data-var]');
  if (first) first.focus();
}

async function copyText(text) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 아래 대체 방법 시도
  }
  const previous = document.activeElement;
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.focus();
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    if (previous && typeof previous.focus === 'function') previous.focus({ preventScroll: true });
    return ok;
  } catch {
    return false;
  }
}

async function copyReply() {
  const snippet = state.snippets.find((s) => s.id === state.activeId);
  if (!snippet) {
    toast('답장을 찾을 수 없어요.');
    return;
  }
  const text = renderTemplate(snippet.body, state.fillValues);
  const missing = missingVariables(snippet.body, state.fillValues);
  const ok = await copyText(text);
  if (!ok) {
    toast('복사하지 못했어요. 미리보기 글을 길게 눌러 직접 복사해 주세요.');
    return;
  }
  toast(missing.length ? `복사했어요. 빈칸 ${missing.length}개는 {{ }} 그대로 남아 있어요.` : '완성된 답장을 복사했어요.');
}

// ---- JSON 내보내기·가져오기 -----------------------------------------------

function handleExport() {
  if (!state.snippets.length) {
    toast('내보낼 답장이 없어요. 먼저 답장을 만들어 주세요.');
    return;
  }
  let url = '';
  try {
    const blob = new Blob([exportLibrary(state.snippets)], { type: 'application/json' });
    url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = exportFilename();
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast(`답장 ${state.snippets.length}개를 JSON 파일로 내보냈어요.`);
  } catch {
    toast('내보내기에 실패했어요. 잠시 후 다시 시도해 주세요.');
  } finally {
    if (url) setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
}

function showImportError() {
  const err = $('import-error');
  if (err) err.textContent = state.importError;
}

function renderImport() {
  const box = $('import-content');
  if (!box) return;
  box.innerHTML = `
    <h2 id="import-title" class="view-title" tabindex="-1">JSON 가져오기</h2>
    <p class="hint">다른 기기나 브라우저에서 내보낸 답장 선반 JSON을 불러와요. 지금 선반에 있는 답장은 그대로 두고, 가져온 답장을 맨 위에 추가해요.</p>
    <div class="panel">
      <h3 class="panel-title">1. 파일 고르기</h3>
      <div class="file-row">
        <label class="btn btn-sm file-btn">JSON 파일 고르기<input id="import-file" class="sr-only" type="file" accept=".json,application/json"></label>
        <span id="import-file-name" class="file-name">${state.importFileName ? esc(state.importFileName) : '고른 파일 없음'}</span>
      </div>
      <h3 class="panel-title subhead">2. 또는 내용 붙여넣기</h3>
      <div class="field">
        <label class="sr-only" for="import-text">JSON 내용</label>
        <textarea id="import-text" rows="7" spellcheck="false" placeholder='{"app":"reply-shelf","snippets":[...]}'></textarea>
      </div>
      <p class="error" id="import-error" role="alert">${esc(state.importError)}</p>
      <div class="actions">
        <button type="button" class="btn btn-primary" data-action="import-submit">가져와서 선반에 추가</button>
        <button type="button" class="btn" data-action="home">취소</button>
      </div>
    </div>`;
  const textArea = $('import-text');
  textArea.value = state.importText;
  textArea.addEventListener('input', () => {
    state.importText = textArea.value;
    if (state.importError) {
      state.importError = '';
      showImportError();
    }
  });
  $('import-file').addEventListener('change', handleImportFile);
  focusHeading('import-title');
}

function showImport() {
  state.importText = '';
  state.importError = '';
  state.importFileName = '';
  setView('import');
  renderImport();
  window.scrollTo(0, 0);
}

async function handleImportFile(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  if (file.size > 1024 * 1024) {
    state.importError = '파일이 너무 커요. 1MB 이하의 JSON 파일을 골라 주세요.';
    showImportError();
    event.target.value = '';
    return;
  }
  try {
    const text = await file.text();
    state.importText = text;
    state.importFileName = file.name;
    state.importError = '';
    const textArea = $('import-text');
    if (textArea) textArea.value = text;
    const nameEl = $('import-file-name');
    if (nameEl) nameEl.textContent = file.name;
    showImportError();
    toast(`${file.name} 파일을 읽었어요. ‘가져와서 선반에 추가’를 눌러 주세요.`);
  } catch {
    state.importError = '파일을 읽지 못했어요. 다시 골라 주세요.';
    showImportError();
  }
}

function handleImportSubmit() {
  const textArea = $('import-text');
  state.importText = textArea ? textArea.value : state.importText;
  const parsed = parseImport(state.importText);
  if (!parsed.ok) {
    state.importError = parsed.error;
    showImportError();
    if (textArea) textArea.focus();
    return;
  }
  const merged = mergeImported(state.snippets, parsed.snippets, { now: new Date().toISOString(), idFn: createId });
  if (!merged.added) {
    state.importError = `선반이 가득 차서(최대 ${LIMITS.snippets}개) 가져오지 못했어요. 쓰지 않는 답장을 지우고 다시 시도해 주세요.`;
    showImportError();
    return;
  }
  state.snippets = merged.snippets;
  const saved = persistOrWarn();
  resetFilters();
  showLibrary();
  if (!saved) return;
  let message = `답장 ${merged.added}개를 가져왔어요.`;
  if (parsed.skipped) message += ` 형식이 맞지 않는 ${parsed.skipped}개는 건너뛰었어요.`;
  if (merged.dropped) message += ` 선반 정원(${LIMITS.snippets}개)이 차서 ${merged.dropped}개는 넣지 못했어요.`;
  toast(message);
}

// ---- 이벤트 연결 ----------------------------------------------------------

function cssEscape(value) {
  if (window.CSS && typeof window.CSS.escape === 'function') return window.CSS.escape(value);
  return String(value).replace(/["\\]/g, '\\$&');
}

function handleActionClick(event) {
  const target = event.target instanceof Element ? event.target.closest('[data-action]') : null;
  if (!target || target.disabled) return;
  const id = target.dataset.id || '';
  switch (target.dataset.action) {
    case 'home':
      showLibrary();
      break;
    case 'new':
      showEdit(null);
      break;
    case 'edit':
      showEdit(id);
      break;
    case 'fill':
      showFill(id);
      break;
    case 'duplicate':
      handleDuplicate(id);
      break;
    case 'delete':
      handleDelete(id);
      break;
    case 'install-pack':
      handleInstallPack();
      break;
    case 'tag': {
      state.tag = target.dataset.tag || '';
      renderLibrary();
      const chip = document.querySelector(`#tag-filters .chip[data-tag="${cssEscape(state.tag)}"]`);
      if (chip) chip.focus({ preventScroll: true });
      break;
    }
    case 'clear-filters':
      resetFilters();
      renderLibrary();
      $('search-input').focus();
      break;
    case 'export':
      handleExport();
      break;
    case 'import-open':
      showImport();
      break;
    case 'import-submit':
      handleImportSubmit();
      break;
    case 'copy':
      copyReply();
      break;
    case 'clear-fields':
      clearFillFields();
      break;
    default:
      break;
  }
}

function init() {
  state.snippets = storage ? loadLibrary(storage) : [];
  const search = $('search-input');
  search.addEventListener('input', () => {
    state.query = search.value;
    if (state.view === 'library') renderLibrary();
  });
  document.addEventListener('click', handleActionClick);
  setView('library');
  renderLibrary();
}

init();
