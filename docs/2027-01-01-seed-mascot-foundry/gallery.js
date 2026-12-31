// Local gallery storage and list rendering.
import { sanitizeState, serializeState } from "./logic.js";
import { GRID, renderPixels } from "./render.js";

export const STORAGE_KEY = "seed-mascot-foundry:gallery:v1";
const MAX_ITEMS = 24;
const THUMB = 64;

export function cleanName(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 30);
}

function storageOrNull(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

export function readGallery(storage) {
  const store = storageOrNull(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === "string" && item.cfg && typeof item.cfg === "object")
      .slice(0, MAX_ITEMS)
      .map((item) => ({
        id: item.id,
        name: cleanName(item.name) || "이름 없는 마스코트",
        cfg: item.cfg,
        savedAt: Number(item.savedAt) || 0,
      }));
  } catch {
    return [];
  }
}

export function writeGallery(items, storage) {
  const store = storageOrNull(storage);
  if (!store) return false;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}

export function makeItem(state, name, id) {
  return {
    id: id || "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    name: cleanName(name) || state.seed,
    cfg: serializeState(state),
    savedAt: Date.now(),
  };
}

export function addItem(items, state, name, id) {
  return [makeItem(state, name, id), ...items].slice(0, MAX_ITEMS);
}

export function renameItem(items, id, name) {
  const clean = cleanName(name);
  if (!clean) return items;
  return items.map((item) => (item.id === id ? { ...item, name: clean } : item));
}

export function removeItem(items, id) {
  return items.filter((item) => item.id !== id);
}

export function itemState(item) {
  if (!item || !item.cfg) return null;
  return sanitizeState(item.cfg);
}

export function drawThumbnail(canvas, state) {
  const ctx = canvas.getContext("2d");
  if (!ctx || !state) return;
  canvas.width = THUMB;
  canvas.height = THUMB;
  const scale = THUMB / GRID;
  const px = renderPixels(state, 0);
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const i = (y * GRID + x) * 4;
      if (!px[i + 3]) continue;
      ctx.fillStyle = `rgb(${px[i]},${px[i + 1]},${px[i + 2]})`;
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  }
}

function actionButton(label, aria, className, onClick) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn small" + (className ? " " + className : "");
  btn.textContent = label;
  btn.setAttribute("aria-label", aria);
  btn.addEventListener("click", onClick);
  return btn;
}

export function renderGallery({ listEl, emptyEl, items, onLoad, onRename, onDelete }) {
  listEl.textContent = "";
  emptyEl.hidden = items.length > 0;
  for (const item of items) {
    const li = document.createElement("li");
    li.className = "gallery-item";

    const state = itemState(item);
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    if (state) drawThumbnail(canvas, state);
    else canvas.width = canvas.height = THUMB;

    const meta = document.createElement("div");
    meta.className = "gallery-meta";

    const nameEl = document.createElement("p");
    nameEl.className = "gallery-name";
    nameEl.textContent = item.name;

    const subEl = document.createElement("p");
    subEl.className = "gallery-sub";
    subEl.textContent = state ? `씨앗: ${state.seed}` : "복원할 수 없는 항목이에요";

    const actions = document.createElement("div");
    actions.className = "gallery-actions";
    const loadBtn = actionButton("불러오기", `${item.name} 불러오기`, "", () => onLoad(item));
    loadBtn.disabled = !state;
    actions.append(
      loadBtn,
      actionButton("이름 바꾸기", `${item.name} 이름 바꾸기`, "", () => onRename(item)),
      actionButton("삭제", `${item.name} 삭제`, "danger", () => onDelete(item)),
    );

    meta.append(nameEl, subEl, actions);
    li.append(canvas, meta);
    listEl.append(li);
  }
}
