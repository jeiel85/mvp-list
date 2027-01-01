import { parseScene, serializeScene } from './scene.js';

export const PROJECTS_KEY = 'pixel-relight:projects:v1';
export const CURRENT_KEY = 'pixel-relight:current:v1';
export const MAX_PROJECTS = 8;

function resolveStorage(storage) {
  if (storage) return storage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function listProjects(storage) {
  const store = resolveStorage(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(PROJECTS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((p) => p && typeof p === 'object' && typeof p.id === 'string' && typeof p.name === 'string' && p.scene && typeof p.scene === 'object')
      .slice(0, MAX_PROJECTS);
  } catch {
    return [];
  }
}

export function saveProjectToStore({ name, scene }, storage, now = Date.now()) {
  const store = resolveStorage(storage);
  if (!store) return { ok: false, error: '브라우저 저장소를 사용할 수 없습니다.' };
  const cleanName = String(name ?? '').trim().slice(0, 24);
  if (!cleanName) return { ok: false, error: '프로젝트 이름을 입력해 주세요.' };
  const existing = listProjects(store);
  let id = 'p' + now.toString(36);
  let n = 1;
  while (existing.some((p) => p.id === id)) id = 'p' + now.toString(36) + '-' + n++;
  let serialized;
  try {
    serialized = serializeScene(scene);
  } catch {
    return { ok: false, error: '장면을 저장용 데이터로 바꾸지 못했습니다.' };
  }
  const entry = { id, name: cleanName, savedAt: now, scene: serialized };
  const projects = [entry, ...existing].slice(0, MAX_PROJECTS);
  try {
    store.setItem(PROJECTS_KEY, JSON.stringify(projects));
  } catch {
    return { ok: false, error: '저장 공간이 부족해 프로젝트를 저장하지 못했습니다.' };
  }
  return { ok: true, entry, projects };
}

export function deleteProjectFromStore(id, storage) {
  const store = resolveStorage(storage);
  if (!store) return { ok: false, error: '브라우저 저장소를 사용할 수 없습니다.' };
  const existing = listProjects(store);
  const projects = existing.filter((p) => p.id !== id);
  if (projects.length === existing.length) return { ok: false, error: '삭제할 프로젝트를 찾지 못했습니다.' };
  try {
    store.setItem(PROJECTS_KEY, JSON.stringify(projects));
  } catch {
    return { ok: false, error: '저장 공간에 접근하지 못해 삭제하지 못했습니다.' };
  }
  return { ok: true, projects };
}

export function saveCurrentScene(scene, storage) {
  const store = resolveStorage(storage);
  if (!store) return false;
  try {
    store.setItem(CURRENT_KEY, JSON.stringify(serializeScene(scene)));
    return true;
  } catch {
    return false;
  }
}

export function loadCurrentScene(storage) {
  const store = resolveStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(CURRENT_KEY);
    if (!raw) return null;
    const parsed = parseScene(raw);
    return parsed.ok ? parsed.scene : null;
  } catch {
    return null;
  }
}
