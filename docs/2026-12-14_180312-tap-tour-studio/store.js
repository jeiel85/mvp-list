import { createId, createProject, normalizeProject, STORAGE_VERSION } from './logic.js';

export const STORAGE_KEY = 'tapTourStudio.v1';

export function loadStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const list = parsed && Array.isArray(parsed.projects) ? parsed.projects : [];
      if (list.length) {
        const seen = new Set();
        const projects = list.map((item, index) => {
          const project = normalizeProject(item, '투어 ' + (index + 1));
          if (seen.has(project.id)) project.id = createId('proj');
          seen.add(project.id);
          return project;
        });
        const activeProjectId = projects.some((p) => p.id === parsed.activeProjectId)
          ? parsed.activeProjectId
          : projects[0].id;
        return { projects, activeProjectId };
      }
    }
  } catch (err) {
    // corrupted or unreadable storage falls back to a fresh project
  }
  const first = createProject('나의 첫 투어');
  return { projects: [first], activeProjectId: first.id };
}

export function saveStore(store) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      version: STORAGE_VERSION,
      activeProjectId: store.activeProjectId,
      projects: store.projects,
    }));
    return true;
  } catch (err) {
    return false;
  }
}

export function activeProject(store) {
  return store.projects.find((p) => p.id === store.activeProjectId) || store.projects[0] || null;
}

export function replaceProject(store, project) {
  const index = store.projects.findIndex((p) => p.id === project.id);
  const projects = store.projects.slice();
  if (index >= 0) projects[index] = project;
  else projects.push(project);
  return { ...store, activeProjectId: project.id, projects };
}
