// Small localStorage wrapper. Every failure is non-fatal: the app still works
// in private windows where storage is unavailable.

import { DEFAULT_PRESETS, parsePresetStore, validateSettings } from "./logic.mjs";

const SETTINGS_KEY = "image-fit-desk.settings.v1";
const PRESETS_KEY = "image-fit-desk.presets.v1";

export const FALLBACK_SETTINGS = { targetKb: 120, maxWidth: 1200, format: "image/jpeg" };

function safeGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore quota / privacy mode errors
  }
}

export function loadSettings() {
  const raw = safeGet(SETTINGS_KEY);
  if (!raw) return { ...FALLBACK_SETTINGS };
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data.format !== "string") return { ...FALLBACK_SETTINGS };
    const checked = validateSettings(data);
    if (!checked.ok) return { ...FALLBACK_SETTINGS };
    return { targetKb: checked.targetKb, maxWidth: checked.maxWidth, format: data.format };
  } catch {
    return { ...FALLBACK_SETTINGS };
  }
}

export function saveSettings(settings) {
  safeSet(SETTINGS_KEY, JSON.stringify(settings));
}

export function loadPresets() {
  const parsed = parsePresetStore(safeGet(PRESETS_KEY));
  if (parsed !== null) return parsed;
  const defaults = DEFAULT_PRESETS.map((preset) => ({ ...preset }));
  savePresets(defaults);
  return defaults;
}

export function savePresets(presets) {
  safeSet(PRESETS_KEY, JSON.stringify(presets));
}
