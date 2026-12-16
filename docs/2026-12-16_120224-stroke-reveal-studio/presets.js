// Pure preset list helpers. Storage itself lives in app.js.
import { normalizeSettings } from "./animation.js";

export const PRESET_LIMIT = 30;

export function validatePresetName(name) {
  const trimmed = String(name ?? "").trim().replace(/\s+/g, " ");
  if (!trimmed) return { ok: false, error: "프리셋 이름을 입력해 주세요." };
  if (trimmed.length > 40) return { ok: false, error: "이름은 40자 이내로 입력해 주세요." };
  return { ok: true, name: trimmed };
}

export function upsertPreset(list, preset, limit = PRESET_LIMIT) {
  const items = Array.isArray(list) ? list.slice() : [];
  const normalized = {
    id: String(preset.id),
    name: String(preset.name),
    settings: normalizeSettings(preset.settings),
    createdAt: Number(preset.createdAt) || Date.now(),
  };
  const at = items.findIndex((p) => p && p.name === normalized.name);
  if (at >= 0) items[at] = normalized;
  else items.unshift(normalized);
  return items.slice(0, limit);
}

export function removePreset(list, id) {
  return (Array.isArray(list) ? list : []).filter((p) => p && p.id !== id);
}

export function parsePresets(text) {
  if (!text) return [];
  try {
    const data = JSON.parse(text);
    if (!Array.isArray(data)) return [];
    return data
      .filter((p) => p && typeof p === "object" && typeof p.name === "string" && p.settings)
      .map((p, i) => ({
        id: String(p.id ?? `legacy-${i}`),
        name: String(p.name).slice(0, 40),
        settings: normalizeSettings(p.settings),
        createdAt: Number(p.createdAt) || 0,
      }))
      .slice(0, PRESET_LIMIT);
  } catch {
    return [];
  }
}

export function serializePresets(list) {
  return JSON.stringify(Array.isArray(list) ? list : []);
}
