// Pure preset-list operations. Persistence itself lives in app.js.

import { coerceConfig } from "./gauge.js";

export const STORAGE_KEY = "gauge-face-forge.presets.v1";
export const MAX_NAME_LENGTH = 40;

export function normalizeName(name) {
  return String(name ?? "").replace(/\s+/g, " ").trim();
}

export function parsePresets(json) {
  let raw;
  try {
    raw = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const list = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    if (typeof item.id !== "string" || item.id === "" || seen.has(item.id)) continue;
    const name = normalizeName(item.name).slice(0, MAX_NAME_LENGTH);
    if (!name) continue;
    seen.add(item.id);
    list.push({
      id: item.id,
      name,
      savedAt: Number.isFinite(item.savedAt) ? item.savedAt : 0,
      config: coerceConfig(item.config),
    });
  }
  return list;
}

export function serializePresets(list) {
  return JSON.stringify(
    (Array.isArray(list) ? list : []).map((p) => ({
      id: p.id,
      name: p.name,
      savedAt: p.savedAt,
      config: { ...p.config },
    }))
  );
}

export function nextPresetId(list, now) {
  const base = `p${Math.trunc(Number.isFinite(now) ? now : 0).toString(36)}`;
  let id = base;
  let n = 2;
  while (list.some((p) => p.id === id)) {
    id = `${base}-${n}`;
    n += 1;
  }
  return id;
}

export function getPreset(list, id) {
  if (!Array.isArray(list)) return null;
  return list.find((p) => p.id === id) || null;
}

export function savePreset(list, name, config, now) {
  const safeList = Array.isArray(list) ? list : [];
  const cleanName = normalizeName(name);
  if (!cleanName) return { ok: false, error: "프리셋 이름을 입력하세요.", list: safeList };
  if (cleanName.length > MAX_NAME_LENGTH) {
    return { ok: false, error: `프리셋 이름은 ${MAX_NAME_LENGTH}자 이하로 입력하세요.`, list: safeList };
  }
  const cfg = coerceConfig(config);
  const existing = safeList.find((p) => p.name === cleanName);
  if (existing) {
    const preset = { ...existing, name: cleanName, savedAt: now, config: cfg };
    return {
      ok: true,
      overwrote: true,
      preset,
      list: safeList.map((p) => (p.id === existing.id ? preset : p)),
    };
  }
  const preset = { id: nextPresetId(safeList, now), name: cleanName, savedAt: now, config: cfg };
  return { ok: true, overwrote: false, preset, list: [...safeList, preset] };
}

function copyName(list, sourceName) {
  const suffix = " (복사본)";
  const stem = sourceName.slice(0, MAX_NAME_LENGTH - suffix.length);
  const base = `${stem}${suffix}`;
  if (!list.some((p) => p.name === base)) return base;
  for (let n = 2; n < 1000; n++) {
    const tag = ` (복사본 ${n})`;
    const candidate = `${sourceName.slice(0, MAX_NAME_LENGTH - tag.length)}${tag}`;
    if (!list.some((p) => p.name === candidate)) return candidate;
  }
  return base;
}

export function duplicatePreset(list, id, now) {
  const safeList = Array.isArray(list) ? list : [];
  const src = getPreset(safeList, id);
  if (!src) return { ok: false, error: "복제할 프리셋을 먼저 선택하세요.", list: safeList };
  const preset = {
    id: nextPresetId(safeList, now),
    name: copyName(safeList, src.name),
    savedAt: now,
    config: { ...src.config },
  };
  return { ok: true, preset, list: [...safeList, preset] };
}

export function deletePreset(list, id) {
  const safeList = Array.isArray(list) ? list : [];
  const target = getPreset(safeList, id);
  if (!target) return { ok: false, error: "삭제할 프리셋을 먼저 선택하세요.", list: safeList };
  return { ok: true, removed: target, list: safeList.filter((p) => p.id !== id) };
}
