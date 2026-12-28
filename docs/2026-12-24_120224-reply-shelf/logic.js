// 답장 선반의 핵심 로직: 모두 순수 함수(저장소는 인자로 주입)라서
// 브라우저 없이 node:test로 검증할 수 있습니다.
import { STARTER_PACK } from './starter.js';

export const STORAGE_KEY = 'reply-shelf:v1';
export const LIMITS = Object.freeze({
  title: 60,
  body: 2000,
  tags: 6,
  tagLength: 16,
  snippets: 500,
});

const VAR_SOURCE = String.raw`\{\{\s*([^{}]+?)\s*\}\}`;
const ALL_TAG = '전체';

export function createId() {
  try {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }
  } catch {
    // 아래 대체 ID 사용
  }
  return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// ---- 빈칸({{변수}}) -------------------------------------------------------

export function templateParts(body, values) {
  const vals = values || {};
  const src = typeof body === 'string' ? body : '';
  const re = new RegExp(VAR_SOURCE, 'g');
  const parts = [];
  let last = 0;
  let match;
  while ((match = re.exec(src))) {
    if (match.index > last) parts.push({ type: 'text', text: src.slice(last, match.index) });
    const name = match[1].trim();
    const raw = name ? vals[name] : undefined;
    if (raw === undefined || raw === null || String(raw).trim() === '') {
      parts.push({ type: 'missing', text: match[0], name });
    } else {
      parts.push({ type: 'value', text: String(raw), name });
    }
    last = match.index + match[0].length;
  }
  if (last < src.length) parts.push({ type: 'text', text: src.slice(last) });
  return parts;
}

export function extractVariables(body) {
  const seen = new Set();
  const names = [];
  for (const part of templateParts(body, {})) {
    if (part.type === 'missing' && part.name && !seen.has(part.name)) {
      seen.add(part.name);
      names.push(part.name);
    }
  }
  return names;
}

export function renderTemplate(body, values) {
  return templateParts(body, values).map((p) => p.text).join('');
}

export function missingVariables(body, values) {
  const vals = values || {};
  return extractVariables(body).filter((name) => {
    const raw = vals[name];
    return raw === undefined || raw === null || String(raw).trim() === '';
  });
}

// ---- 태그와 검색 ----------------------------------------------------------

export function normalizeTags(input) {
  const raw = Array.isArray(input) ? input : String(input ?? '').split(/[,\n]/);
  const out = [];
  for (const item of raw) {
    if (out.length >= LIMITS.tags) break;
    let tag = (item == null ? '' : String(item)).trim().replace(/^#+/, '').trim().replace(/\s+/g, ' ');
    if (!tag) continue;
    tag = tag.slice(0, LIMITS.tagLength).trim();
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (out.some((t) => t.toLowerCase() === key)) continue;
    out.push(tag);
  }
  return out;
}

export function allTags(snippets) {
  const seen = new Set();
  const out = [];
  for (const snippet of snippets || []) {
    for (const tag of snippet.tags || []) {
      if (!seen.has(tag)) {
        seen.add(tag);
        out.push(tag);
      }
    }
  }
  return out;
}

export function filterSnippets(snippets, options = {}) {
  const tag = options.tag || '';
  const tokens = String(options.query ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  return (snippets || []).filter((snippet) => {
    if (tag && tag !== ALL_TAG && !(snippet.tags || []).includes(tag)) return false;
    if (!tokens.length) return true;
    const haystack = `${snippet.title}\n${snippet.body}\n${(snippet.tags || []).join(' ')}`.toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}

// ---- 만들기·검증·수정 -----------------------------------------------------

export function validateSnippet(input) {
  const rawTitle = input && typeof input === 'object' ? input.title : undefined;
  const rawBody = input && typeof input === 'object' ? input.body : undefined;
  const title = typeof rawTitle === 'string' ? rawTitle.trim().replace(/\s+/g, ' ') : '';
  const body = typeof rawBody === 'string' ? rawBody.replace(/\r\n?/g, '\n').trim() : '';
  const errors = {};
  if (!title) errors.title = '제목을 입력해 주세요.';
  else if (title.length > LIMITS.title) errors.title = `제목은 ${LIMITS.title}자까지 쓸 수 있어요.`;
  if (!body) errors.body = '답장 내용을 입력해 주세요.';
  else if (body.length > LIMITS.body) errors.body = `답장 내용은 ${LIMITS.body}자까지 쓸 수 있어요.`;
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, errors: {}, value: { title, body, tags: normalizeTags(input.tags) } };
}

export function createSnippet(value, { id = createId(), now = new Date().toISOString() } = {}) {
  return {
    id,
    title: value.title,
    body: value.body,
    tags: [...(value.tags || [])],
    createdAt: now,
    updatedAt: now,
  };
}

export function updateSnippet(snippets, id, input, { now = new Date().toISOString() } = {}) {
  const check = validateSnippet(input);
  if (!check.ok) return { ok: false, errors: check.errors, snippets };
  let found = false;
  const next = (snippets || []).map((snippet) => {
    if (snippet.id !== id) return snippet;
    found = true;
    return { ...snippet, ...check.value, updatedAt: now };
  });
  if (!found) return { ok: false, errors: { form: '고칠 답장을 찾을 수 없어요.' }, snippets };
  return { ok: true, errors: {}, snippets: next };
}

export function duplicateSnippet(snippet, { id = createId(), now = new Date().toISOString() } = {}) {
  const suffix = ' 복사본';
  const base = String(snippet.title || '').slice(0, LIMITS.title - suffix.length).trimEnd();
  return {
    id,
    title: base + suffix,
    body: snippet.body,
    tags: [...(snippet.tags || [])],
    createdAt: now,
    updatedAt: now,
  };
}

export function removeSnippet(snippets, id) {
  return (snippets || []).filter((snippet) => snippet.id !== id);
}

// ---- 기본 답장 팩 ---------------------------------------------------------

export function missingStarterCount(snippets) {
  const have = new Set((snippets || []).map((s) => s.starterKey).filter(Boolean));
  return STARTER_PACK.filter((tpl) => !have.has(tpl.starterKey)).length;
}

export function installStarterPack(snippets, { now = new Date().toISOString(), idFn = createId } = {}) {
  const have = new Set((snippets || []).map((s) => s.starterKey).filter(Boolean));
  const added = [];
  for (const tpl of STARTER_PACK) {
    if (have.has(tpl.starterKey)) continue;
    added.push({
      id: idFn(),
      title: tpl.title,
      body: tpl.body,
      tags: [...tpl.tags],
      starterKey: tpl.starterKey,
      createdAt: now,
      updatedAt: now,
    });
  }
  return { snippets: [...added, ...(snippets || [])], added: added.length };
}

// ---- JSON 내보내기·가져오기 -----------------------------------------------

export function exportLibrary(snippets, now = new Date()) {
  const date = now instanceof Date ? now : new Date(now);
  return JSON.stringify(
    {
      app: 'reply-shelf',
      version: 1,
      exportedAt: date.toISOString(),
      snippets: (snippets || []).map((s) => {
        const item = {
          id: s.id,
          title: s.title,
          body: s.body,
          tags: [...(s.tags || [])],
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
        };
        if (s.starterKey) item.starterKey = s.starterKey;
        return item;
      }),
    },
    null,
    2,
  );
}

export function exportFilename(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  const pad = (n) => String(n).padStart(2, '0');
  return `답장-선반-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.json`;
}

export function parseImport(text) {
  if (typeof text !== 'string' || !text.trim()) {
    return { ok: false, error: '가져올 JSON 내용이 비어 있어요. 파일을 고르거나 내용을 붙여넣어 주세요.' };
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'JSON 형식이 올바르지 않아요. 내보낸 파일을 그대로 붙여넣어 주세요.' };
  }
  const list = Array.isArray(data) ? data : data && Array.isArray(data.snippets) ? data.snippets : null;
  if (!list) {
    return { ok: false, error: '답장 목록(snippets)을 찾을 수 없어요. 답장 선반에서 내보낸 JSON인지 확인해 주세요.' };
  }
  if (!list.length) return { ok: false, error: '가져올 답장이 없어요.' };
  const snippets = [];
  let skipped = 0;
  for (const raw of list.slice(0, LIMITS.snippets)) {
    const tags = raw && Array.isArray(raw.tags) ? raw.tags.filter((t) => typeof t === 'string') : [];
    const check = validateSnippet({ title: raw?.title, body: raw?.body, tags });
    if (check.ok) snippets.push(check.value);
    else skipped += 1;
  }
  if (list.length > LIMITS.snippets) skipped += list.length - LIMITS.snippets;
  if (!snippets.length) {
    return { ok: false, error: '가져올 수 있는 답장이 없어요. 제목과 내용이 모두 들어 있는지 확인해 주세요.' };
  }
  return { ok: true, snippets, skipped };
}

export function mergeImported(snippets, imported, { now = new Date().toISOString(), idFn = createId } = {}) {
  const room = Math.max(0, LIMITS.snippets - (snippets || []).length);
  const take = (imported || []).slice(0, room);
  const added = take.map((item) => ({
    id: idFn(),
    title: item.title,
    body: item.body,
    tags: [...(item.tags || [])],
    createdAt: now,
    updatedAt: now,
  }));
  return {
    snippets: [...added, ...(snippets || [])],
    added: added.length,
    dropped: (imported || []).length - added.length,
  };
}

// ---- 브라우저 저장소 (storage 객체를 인자로 받음) --------------------------

export function loadLibrary(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    const list = Array.isArray(data) ? data : data && Array.isArray(data.snippets) ? data.snippets : [];
    const out = [];
    for (let i = 0; i < list.length && out.length < LIMITS.snippets; i++) {
      const item = list[i];
      const check = validateSnippet(item);
      if (!check.ok) continue;
      const id = typeof item.id === 'string' && item.id ? item.id : `restored-${i}`;
      if (out.some((s) => s.id === id)) continue;
      const createdAt = typeof item.createdAt === 'string' ? item.createdAt : '1970-01-01T00:00:00.000Z';
      const updatedAt = typeof item.updatedAt === 'string' ? item.updatedAt : createdAt;
      const clean = { id, ...check.value, createdAt, updatedAt };
      if (typeof item.starterKey === 'string' && item.starterKey) clean.starterKey = item.starterKey;
      out.push(clean);
    }
    return out;
  } catch {
    return [];
  }
}

export function saveLibrary(storage, snippets) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ app: 'reply-shelf', version: 1, snippets }));
    return true;
  } catch {
    return false;
  }
}
