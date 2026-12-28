// localStorage wrapper and history helpers. Storage is optional: if it is
// unavailable (private mode, quota) the app keeps working in memory.

export const STORAGE_KEY = 'paywall-verdict:v1';
export const HISTORY_LIMIT = 50;

export function emptyState() {
  return { history: [], last: null, planner: null, view: 'verdict' };
}

export function loadState(storage = globalThis.localStorage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return emptyState();
    return {
      history: Array.isArray(data.history) ? data.history.filter((e) => e && typeof e === 'object').slice(0, HISTORY_LIMIT) : [],
      last: data.last && typeof data.last === 'object' ? data.last : null,
      planner: data.planner && typeof data.planner === 'object' ? data.planner : null,
      view: ['verdict', 'planner', 'history', 'studio'].includes(data.view) ? data.view : 'verdict',
    };
  } catch {
    return emptyState();
  }
}

export function saveState(state, storage = globalThis.localStorage) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function addHistory(history, entry, limit = HISTORY_LIMIT) {
  return [entry, ...(history || [])].slice(0, limit);
}

export function removeHistory(history, id) {
  return (history || []).filter((e) => e.id !== id);
}

export function createEntry(raw, value, result, now = new Date()) {
  return {
    id: `${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    savedAt: now.toISOString(),
    mode: value.mode,
    note: String(raw.note || '').trim().slice(0, 120),
    verdict: result.verdict,
    probB: result.probB,
    liftPer1000: result.liftPer1000,
    pValue: result.pValue,
    sufficient: result.sufficient,
    input: {
      aVisitors: value.aVisitors,
      aConversions: value.aConversions,
      aPrice: value.aPrice,
      bVisitors: value.bVisitors,
      bConversions: value.bConversions,
      bPrice: value.bPrice,
      dailyVisitors: value.dailyVisitors,
    },
  };
}

// Rebuilds an entry for display/export without trusting stored derived fields.
export function normalizeEntry(entry) {
  const i = entry.input || {};
  return {
    id: String(entry.id || ''),
    savedAt: entry.savedAt,
    mode: entry.mode === 'trials' ? 'trials' : 'visitors',
    note: String(entry.note || ''),
    verdict: entry.verdict,
    probB: entry.probB,
    liftPer1000: entry.liftPer1000,
    pValue: entry.pValue,
    sufficient: Boolean(entry.sufficient),
    input: {
      aVisitors: Number(i.aVisitors),
      aConversions: Number(i.aConversions),
      aPrice: Number(i.aPrice),
      bVisitors: Number(i.bVisitors),
      bConversions: Number(i.bConversions),
      bPrice: Number(i.bPrice),
      dailyVisitors: Number(i.dailyVisitors),
    },
  };
}
