import {
  APP_ID,
  BACKUP_VERSION,
  CYCLE_LABELS,
  validateItem,
  toDateTimeLocalValue,
  normalizeChecklistEntry,
  checklistToText,
} from './logic.js';

const MAX_ITEMS = 500;

export function normalizeStoredItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id.trim().slice(0, 80) : '';
  if (!id) return null;
  const charge = new Date(raw.chargeAt);
  if (Number.isNaN(charge.getTime())) return null;
  const previous = Array.isArray(raw.checklist)
    ? raw.checklist.map(normalizeChecklistEntry).filter((c) => c.text)
    : [];
  const res = validateItem({
    name: raw.name,
    chargeAt: toDateTimeLocalValue(charge),
    price: raw.price,
    cycle: CYCLE_LABELS[raw.cycle] ? raw.cycle : 'monthly',
    leadMinutes: raw.leadMinutes,
    email: raw.email,
    cancelUrl: raw.cancelUrl,
  });
  if (!res.ok) return null;
  const v = res.value;
  const cancelled = raw.status === 'cancelled';
  const cancelledDate = new Date(raw.cancelledAt);
  const createdDate = new Date(raw.createdAt);
  return {
    id,
    name: v.name,
    cycle: v.cycle,
    chargeAt: v.chargeAt.toISOString(),
    price: v.price,
    leadMinutes: v.leadMinutes,
    email: v.email,
    cancelUrl: v.cancelUrl,
    checklist: parseFromText(checklistToText(previous), previous),
    status: cancelled ? 'cancelled' : 'active',
    createdAt: Number.isNaN(createdDate.getTime()) ? new Date(charge).toISOString() : createdDate.toISOString(),
    cancelledAt: cancelled
      ? (Number.isNaN(cancelledDate.getTime()) ? new Date(charge).toISOString() : cancelledDate.toISOString())
      : null,
  };
}

function parseFromText(text, previous) {
  const lines = String(text ?? '')
    .split(/\r?\n/)
    .map((s) => s.trim().slice(0, 100))
    .filter(Boolean)
    .slice(0, 20);
  const used = new Set();
  return lines.map((line, i) => {
    let done = false;
    const idx = previous.findIndex((p, j) => !used.has(j) && p.text === line);
    if (idx >= 0) {
      used.add(idx);
      done = !!previous[idx].done;
    }
    return { id: `c${i + 1}`, text: line, done };
  });
}

export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') return { pro: false, items: [] };
  const items = [];
  const ids = new Set();
  if (Array.isArray(raw.items)) {
    for (const entry of raw.items.slice(0, MAX_ITEMS)) {
      const it = normalizeStoredItem(entry);
      if (it && !ids.has(it.id)) {
        ids.add(it.id);
        items.push(it);
      }
    }
  }
  return { pro: !!raw.pro, items };
}

export function serializeBackup(state, now = new Date()) {
  return JSON.stringify(
    {
      app: APP_ID,
      version: BACKUP_VERSION,
      exportedAt: new Date(now).toISOString(),
      pro: !!state.pro,
      items: Array.isArray(state.items) ? state.items : [],
    },
    null,
    2,
  );
}

export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(String(text));
  } catch {
    return { ok: false, error: 'JSON 파일을 읽을 수 없어요. 파일이 손상되지 않았는지 확인해 주세요.', items: [], pro: false, skipped: 0 };
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, error: '백업 파일 형식이 아니에요.', items: [], pro: false, skipped: 0 };
  }
  if (data.app !== APP_ID || !Array.isArray(data.items)) {
    return { ok: false, error: '이 앱에서 내보낸 백업 파일이 아니에요.', items: [], pro: false, skipped: 0 };
  }
  const items = [];
  const ids = new Set();
  let skipped = 0;
  for (const entry of data.items.slice(0, MAX_ITEMS)) {
    const it = normalizeStoredItem(entry);
    if (!it || ids.has(it.id)) {
      skipped++;
      continue;
    }
    ids.add(it.id);
    items.push(it);
  }
  return { ok: true, error: '', items, pro: !!data.pro, skipped };
}
