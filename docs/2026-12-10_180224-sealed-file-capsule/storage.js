import { HISTORY_LIMIT, normalizeHistory } from "./logic.js";

export const HISTORY_KEY = "sealed-file-capsule.history.v1";

function defaultStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

export function readHistory(storage = defaultStorage()) {
  if (!storage) {
    return {
      ok: false,
      entries: [],
      error: "브라우저 저장소를 사용할 수 없어 기록이 남지 않습니다.",
    };
  }
  let raw;
  try {
    raw = storage.getItem(HISTORY_KEY);
  } catch {
    return {
      ok: false,
      entries: [],
      error: "브라우저 저장소를 읽을 수 없어 기록이 남지 않습니다.",
    };
  }
  if (!raw) return { ok: true, entries: [], error: "" };
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      ok: false,
      entries: [],
      error: "저장된 기록이 손상되어 새로 시작합니다.",
    };
  }
  return { ok: true, entries: normalizeHistory(parsed), error: "" };
}

export function writeHistory(entries, storage = defaultStorage()) {
  if (!storage) {
    return { ok: false, error: "브라우저 저장소를 사용할 수 없어 기록이 남지 않습니다." };
  }
  try {
    const safe = normalizeHistory(entries).slice(0, HISTORY_LIMIT);
    storage.setItem(HISTORY_KEY, JSON.stringify(safe));
    return { ok: true, error: "" };
  } catch {
    return {
      ok: false,
      error: "브라우저 저장소에 기록을 저장하지 못했습니다. 시크릿 모드에서는 기록이 남지 않을 수 있습니다.",
    };
  }
}

export function clearHistoryStore(storage = defaultStorage()) {
  if (!storage) return { ok: false, error: "브라우저 저장소를 사용할 수 없습니다." };
  try {
    storage.removeItem(HISTORY_KEY);
    return { ok: true, error: "" };
  } catch {
    return { ok: false, error: "브라우저 저장소의 기록을 지우지 못했습니다." };
  }
}
