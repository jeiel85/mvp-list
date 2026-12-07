import { CATEGORIES, DEFAULT_CATEGORY_IDS, DEFAULT_RULES } from "./logic.js";

const STORAGE_KEY = "slop-lint-state-v1";
const CATEGORY_IDS = new Set(CATEGORIES.map((category) => category.id));

function cloneDefaults() {
  return {
    rules: DEFAULT_RULES.map((rule) => ({ ...rule })),
    enabled: [...DEFAULT_CATEGORY_IDS],
    text: "",
  };
}

function isRule(value) {
  return (
    value &&
    typeof value === "object" &&
    typeof value.id === "string" &&
    CATEGORY_IDS.has(value.category) &&
    typeof value.phrase === "string" &&
    value.phrase.trim().length > 0 &&
    typeof value.replacement === "string" &&
    [1, 2, 3].includes(Number(value.weight))
  );
}

export function loadState() {
  const fallback = cloneDefaults();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return fallback;
    const rules = Array.isArray(parsed.rules)
      ? parsed.rules.filter(isRule).map((rule) => ({
          id: rule.id,
          category: rule.category,
          phrase: String(rule.phrase).trim(),
          replacement: String(rule.replacement),
          weight: Number(rule.weight),
        }))
      : fallback.rules;
    const enabled = Array.isArray(parsed.enabled)
      ? [...new Set(parsed.enabled.filter((id) => CATEGORY_IDS.has(id)))]
      : fallback.enabled;
    const text = typeof parsed.text === "string" ? parsed.text.slice(0, 200_000) : "";
    return { rules, enabled, text };
  } catch {
    return fallback;
  }
}

export function saveState(state) {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ rules: state.rules, enabled: state.enabled, text: state.text }),
    );
    return true;
  } catch {
    return false;
  }
}
