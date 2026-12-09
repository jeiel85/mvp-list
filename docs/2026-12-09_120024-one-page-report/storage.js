// Thin localStorage layer. All transforms are pure so they can be tested.
const KEY = "onepage-report:v1";
export const MAX_DATASETS = 3;
export const MAX_TEMPLATES = 20;

export function emptyState() {
  return { version: 1, datasets: [], templates: [], settings: {} };
}

export function normalizeState(raw) {
  if (!raw || typeof raw !== "object") return emptyState();
  const cleanDataset = (d) =>
    d &&
    typeof d.id === "string" &&
    typeof d.name === "string" &&
    Array.isArray(d.headers) &&
    Array.isArray(d.rows)
      ? { id: d.id, name: d.name, savedAt: Number(d.savedAt) || 0, headers: d.headers, rows: d.rows }
      : null;
  const cleanTemplate = (t) =>
    t && typeof t.id === "string" && typeof t.name === "string" && t.config && typeof t.config === "object"
      ? { id: t.id, name: t.name, savedAt: Number(t.savedAt) || 0, config: t.config }
      : null;
  return {
    version: 1,
    datasets: Array.isArray(raw.datasets) ? raw.datasets.map(cleanDataset).filter(Boolean).slice(0, MAX_DATASETS) : [],
    templates: Array.isArray(raw.templates) ? raw.templates.map(cleanTemplate).filter(Boolean).slice(0, MAX_TEMPLATES) : [],
    settings: raw.settings && typeof raw.settings === "object" ? raw.settings : {},
  };
}

export function readStore(storage) {
  try {
    return normalizeState(JSON.parse(storage.getItem(KEY) || "null"));
  } catch {
    return emptyState();
  }
}

export function writeStore(storage, state) {
  try {
    storage.setItem(KEY, JSON.stringify(state));
    return { ok: true };
  } catch {
    return { ok: false, error: "브라우저 저장 공간이 부족해 저장하지 못했습니다." };
  }
}

export function makeId() {
  try {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  } catch {
    /* fall through */
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function addDataset(datasets, entry, now = Date.now()) {
  const withTime = { ...entry, savedAt: now };
  return [withTime, ...datasets.filter((d) => d.name !== entry.name)].slice(0, MAX_DATASETS);
}

export function addTemplate(templates, entry, now = Date.now()) {
  const withTime = { ...entry, savedAt: now };
  return [withTime, ...templates.filter((t) => t.name !== entry.name)].slice(0, MAX_TEMPLATES);
}

export function removeById(list, id) {
  return list.filter((item) => item.id !== id);
}

export function formatSavedAt(ts) {
  if (!ts) return "";
  try {
    return new Date(ts).toLocaleString("ko-KR", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function storageKey() {
  return KEY;
}
