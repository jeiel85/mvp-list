// Browser-storage helpers for named presets. Kept separate from app.js so the
// merge rules can be tested while localStorage itself stays a thin wrapper.

import { normalizeSettings } from "./logic.js";

export const PRESET_KEY = "budo-relief-forge.presets.v1";
export const MAX_PRESETS = 20;

export function loadPresets(storage = globalThis.localStorage) {
  try {
    const raw = storage.getItem(PRESET_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.name === "string" && item.settings)
      .slice(0, MAX_PRESETS)
      .map((item) => ({
        name: item.name.slice(0, 24),
        settings: normalizeSettings(item.settings),
        savedAt: typeof item.savedAt === "string" ? item.savedAt : "",
      }));
  } catch {
    return [];
  }
}

export function persistPresets(presets, storage = globalThis.localStorage) {
  try {
    storage.setItem(PRESET_KEY, JSON.stringify(presets.slice(0, MAX_PRESETS)));
    return { ok: true, error: "" };
  } catch {
    return {
      ok: false,
      error: "브라우저 저장 공간을 쓸 수 없어 프리셋을 저장하지 못했습니다.",
    };
  }
}

export function upsertPreset(presets, name, settings, savedAt = new Date().toISOString()) {
  const cleaned = presets.filter((preset) => preset.name !== name);
  const overwritten = cleaned.length !== presets.length;
  const next = [
    { name, settings: normalizeSettings(settings), savedAt },
    ...cleaned,
  ].slice(0, MAX_PRESETS);
  return { presets: next, overwritten };
}

export function removePreset(presets, name) {
  return presets.filter((preset) => preset.name !== name);
}
