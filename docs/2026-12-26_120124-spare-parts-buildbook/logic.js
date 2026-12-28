import { CATEGORIES, PARTS, MODELS } from './data.js';

export { CATEGORIES, PARTS, MODELS };
export const STORAGE_KEY = 'spare-parts-buildbook/v1';
export const MAX_QTY = 999;

const MODEL_IDS = new Set(MODELS.map((m) => m.id));
const PART_IDS = new Set(PARTS.map((p) => p.id));

export function clampQty(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(MAX_QTY, Math.max(0, Math.trunc(n)));
}

export function emptyInventory() {
  return Object.fromEntries(PARTS.map((p) => [p.id, 0]));
}

export function normalizeInventory(raw) {
  const out = emptyInventory();
  if (!raw || typeof raw !== 'object') return out;
  for (const part of PARTS) out[part.id] = clampQty(raw[part.id] ?? 0);
  return out;
}

export function setQty(inventory, partId, qty) {
  const base = normalizeInventory(inventory);
  if (!PART_IDS.has(partId)) return base;
  return { ...base, [partId]: clampQty(qty) };
}

export function adjustQty(inventory, partId, delta) {
  const base = normalizeInventory(inventory);
  const current = base[partId] ?? 0;
  return setQty(base, partId, current + Number(delta || 0));
}

export function addParts(inventory, parts) {
  const base = normalizeInventory(inventory);
  for (const [partId, amount] of Object.entries(parts || {})) {
    if (PART_IDS.has(partId)) base[partId] = Math.min(MAX_QTY, base[partId] + clampQty(amount));
  }
  return base;
}

export function sampleInventory() {
  return normalizeInventory({
    b1x2: 2, b2x2: 3, b2x4: 2,
    beam5: 4, beam7: 2, beam9: 2, beam11: 1,
    pin: 10, pinLong: 3,
    gear8: 1, gear16: 1, gear24: 1,
    wheelS: 3, wheelM: 2, wheelL: 0,
  });
}

export function totalOwned(inventory) {
  const inv = normalizeInventory(inventory);
  return PARTS.reduce((sum, p) => sum + inv[p.id], 0);
}

export function categoryOwned(inventory) {
  const inv = normalizeInventory(inventory);
  return Object.fromEntries(
    CATEGORIES.map((c) => [
      c.id,
      PARTS.filter((p) => p.category === c.id).reduce((sum, p) => sum + inv[p.id], 0),
    ]),
  );
}

export function partName(partId) {
  return PARTS.find((p) => p.id === partId)?.name ?? partId;
}

export function categoryName(categoryId) {
  return CATEGORIES.find((c) => c.id === categoryId)?.name ?? categoryId;
}

export function calcMatch(model, inventory) {
  const have = {};
  const missing = [];
  let needed = 0;
  let owned = 0;
  for (const [partId, need] of Object.entries(model.parts)) {
    const h = clampQty(inventory?.[partId] ?? 0);
    have[partId] = h;
    needed += need;
    owned += Math.min(h, need);
    if (h < need) missing.push({ partId, need, have: h, short: need - h });
  }
  const missingQty = missing.reduce((sum, m) => sum + m.short, 0);
  return {
    modelId: model.id,
    buildable: missingQty === 0,
    have,
    missing,
    needed,
    owned,
    missingQty,
    percent: needed ? Math.round((owned / needed) * 100) : 100,
  };
}

function compareMatches(a, b) {
  if (a.match.buildable !== b.match.buildable) return a.match.buildable ? -1 : 1;
  if (a.match.missingQty !== b.match.missingQty) return a.match.missingQty - b.match.missingQty;
  if (a.match.missing.length !== b.match.missing.length) return a.match.missing.length - b.match.missing.length;
  if (a.match.needed !== b.match.needed) return a.match.needed - b.match.needed;
  return a.model.name.localeCompare(b.model.name, 'ko');
}

export function rankModels(inventory, models = MODELS) {
  return models
    .map((model) => ({ model, match: calcMatch(model, inventory) }))
    .sort(compareMatches);
}

export function sortRanked(ranked, sortKey = 'match') {
  const list = [...ranked];
  if (sortKey === 'name') {
    list.sort((a, b) => a.model.name.localeCompare(b.model.name, 'ko'));
  } else if (sortKey === 'parts') {
    list.sort((a, b) => a.match.needed - b.match.needed || a.model.name.localeCompare(b.model.name, 'ko'));
  } else if (sortKey === 'match') {
    list.sort(compareMatches);
  }
  return list;
}

export function checklistRows(model, inventory) {
  const match = calcMatch(model, inventory);
  return Object.entries(model.parts).map(([partId, need]) => {
    const part = PARTS.find((p) => p.id === partId);
    const have = match.have[partId];
    return {
      partId,
      name: part?.name ?? partId,
      categoryName: categoryName(part?.category),
      need,
      have,
      short: Math.max(0, need - have),
      ok: have >= need,
    };
  });
}

export function fillMissing(inventory, model) {
  const match = calcMatch(model, inventory);
  const extra = Object.fromEntries(match.missing.map((m) => [m.partId, m.short]));
  return addParts(inventory, extra);
}

export function inventoryRows(inventory) {
  const inv = normalizeInventory(inventory);
  return CATEGORIES.map((c) => ({
    category: c.id,
    name: c.name,
    items: PARTS.filter((p) => p.category === c.id).map((p) => ({ partId: p.id, name: p.name, qty: inv[p.id] })),
  }));
}

export function printModelData(model, inventory) {
  const match = calcMatch(model, inventory);
  return {
    title: `${model.name} 부품 체크리스트`,
    summary: `필요 ${match.needed}개 · 보유 ${match.owned}개 · 부족 ${match.missingQty}개`,
    status: match.buildable ? '지금 바로 조립할 수 있어요.' : `부족한 부품 ${match.missingQty}개를 준비하세요.`,
    rows: checklistRows(model, inventory).map((row) => ({
      name: row.name,
      categoryName: row.categoryName,
      need: row.need,
      have: row.have,
      short: row.short,
    })),
  };
}

export function printInventoryData(inventory, dateStr = '') {
  return {
    title: '내 부품 서랍 체크리스트',
    summary: `총 ${totalOwned(inventory)}개 보유${dateStr ? ` · ${dateStr}` : ''}`,
    groups: inventoryRows(inventory),
  };
}

export function clampStep(index, total) {
  if (total <= 0) return 0;
  return Math.min(total - 1, Math.max(0, Math.trunc(Number(index) || 0)));
}

export function stepShapesThrough(model, stepIndex) {
  if (!model || !Array.isArray(model.steps)) return [];
  const last = clampStep(stepIndex, model.steps.length);
  const shapes = [];
  for (let i = 0; i <= last; i += 1) {
    for (const shape of model.steps[i].shapes || []) shapes.push(shape);
  }
  return shapes;
}

export function normalizeBuilt(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [modelId, date] of Object.entries(raw)) {
    if (MODEL_IDS.has(modelId) && typeof date === 'string' && date.length > 0) out[modelId] = date;
  }
  return out;
}

export function markBuilt(built, modelId, dateStr) {
  const base = normalizeBuilt(built);
  if (!MODEL_IDS.has(modelId)) return base;
  return { ...base, [modelId]: String(dateStr || '') };
}

export function unmarkBuilt(built, modelId) {
  const next = normalizeBuilt(built);
  delete next[modelId];
  return next;
}

export function isBuilt(built, modelId) {
  return Boolean(built && Object.prototype.hasOwnProperty.call(built, modelId));
}

export function builtCount(built) {
  return Object.keys(normalizeBuilt(built)).length;
}

export function builtEntries(built) {
  const clean = normalizeBuilt(built);
  return MODELS.filter((m) => isBuilt(clean, m.id)).map((model) => ({ model, date: clean[model.id] }));
}

export function todayISO(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateKo(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!m) return String(iso || '');
  return `${m[1]}. ${Number(m[2])}. ${Number(m[3])}.`;
}

export function summaryStats(inventory, built) {
  const ranked = rankModels(inventory);
  return {
    owned: totalOwned(inventory),
    buildable: ranked.filter((r) => r.match.buildable).length,
    built: builtCount(built),
    totalModels: MODELS.length,
    closest: ranked.slice(0, 3).map((r) => ({ id: r.model.id, name: r.model.name, missingQty: r.match.missingQty })),
  };
}

export function normalizeState(raw) {
  return { inventory: normalizeInventory(raw?.inventory), built: normalizeBuilt(raw?.built) };
}

export function serializeState(state) {
  return JSON.stringify({
    version: 1,
    inventory: normalizeInventory(state?.inventory),
    built: normalizeBuilt(state?.built),
  });
}

export function parseState(text) {
  if (typeof text !== 'string' || !text.trim()) return null;
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    return normalizeState(data);
  } catch {
    return null;
  }
}
