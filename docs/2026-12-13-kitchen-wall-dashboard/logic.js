export const APP_ID = "salimpan-dashboard";
export const STATE_VERSION = 1;
export const MAX_HOUSEHOLD = 30;
export const MAX_TEXT = 120;
export const MAX_MEAL = 200;
export const MAX_NOTE = 600;
export const MAX_CHORES = 60;
export const MAX_COUNTDOWNS = 30;
export const MAX_PHOTOS = 10;
export const WEEKDAYS_KO = ["일", "월", "화", "수", "목", "금", "토"];
export const MEAL_SLOTS = ["breakfast", "lunch", "dinner"];
export const MEAL_LABELS = Object.freeze({ breakfast: "아침", lunch: "점심", dinner: "저녁" });
export const SLIDESHOW_OPTIONS = [8, 12, 20, 30];

export function createDefaultState() {
  return {
    app: APP_ID,
    version: STATE_VERSION,
    householdName: "우리 집",
    meals: { breakfast: "", lunch: "", dinner: "" },
    chores: [],
    countdowns: [],
    note: "",
    photos: [],
    settings: { nightDim: true, pixelShift: true, slideshowSeconds: 12 },
  };
}

function toText(value) {
  return typeof value === "string" ? value : "";
}

export function cleanLine(value, max = MAX_TEXT) {
  return toText(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function cleanBlock(value, max = MAX_NOTE) {
  return toText(value)
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .trim()
    .slice(0, max);
}

export function validateChoreText(raw) {
  const value = cleanLine(raw, MAX_TEXT);
  if (!value) return { ok: false, value: "", error: "할 일을 입력해 주세요." };
  return { ok: true, value, error: "" };
}

export function validateHouseholdName(raw) {
  const value = cleanLine(raw, MAX_HOUSEHOLD);
  if (!value) return { ok: false, value: "", error: "가족 이름을 입력해 주세요." };
  return { ok: true, value, error: "" };
}

export function nextId(items) {
  let max = 0;
  for (const item of items || []) {
    if (item && Number.isInteger(item.id) && item.id > max) max = item.id;
  }
  return max + 1;
}

export function addChore(state, rawText, rawAssignee = "") {
  const text = validateChoreText(rawText);
  if (!text.ok) return { ok: false, error: text.error, state };
  if (state.chores.length >= MAX_CHORES) {
    return { ok: false, error: `집안일은 ${MAX_CHORES}개까지 추가할 수 있어요.`, state };
  }
  const chore = {
    id: nextId(state.chores),
    text: text.value,
    assignee: cleanLine(rawAssignee, 12),
    done: false,
  };
  return { ok: true, error: "", state: { ...state, chores: [...state.chores, chore] } };
}

export function toggleChore(state, id) {
  return {
    ...state,
    chores: state.chores.map((chore) => (chore.id === id ? { ...chore, done: !chore.done } : chore)),
  };
}

export function removeChore(state, id) {
  return { ...state, chores: state.chores.filter((chore) => chore.id !== id) };
}

export function clearDoneChores(state) {
  return { ...state, chores: state.chores.filter((chore) => !chore.done) };
}

export function choreProgress(chores) {
  const total = chores.length;
  const done = chores.filter((chore) => chore.done).length;
  return { total, done, label: `${done}/${total}`, percent: total ? Math.round((done / total) * 100) : 0 };
}

export function setMeal(state, slot, rawText) {
  if (!MEAL_SLOTS.includes(slot)) return state;
  return {
    ...state,
    meals: { ...state.meals, [slot]: cleanLine(rawText, MAX_MEAL) },
  };
}

export function setHouseholdName(state, raw) {
  const result = validateHouseholdName(raw);
  if (!result.ok) return { ok: false, error: result.error, state };
  return { ok: true, error: "", state: { ...state, householdName: result.value } };
}

export function setNote(state, raw) {
  return { ...state, note: cleanBlock(raw, MAX_NOTE) };
}

export function parseISODate(value) {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return { year, month, day };
}

export function daysUntil(dateStr, todayStr) {
  const target = parseISODate(dateStr);
  const today = parseISODate(todayStr);
  if (!target || !today) return null;
  const a = Date.UTC(target.year, target.month - 1, target.day);
  const b = Date.UTC(today.year, today.month - 1, today.day);
  return Math.round((a - b) / 86400000);
}

export function formatCountdown(days) {
  if (days === null) return "날짜 확인";
  if (days === 0) return "D-DAY";
  if (days > 0) return `D-${days}`;
  return `D+${Math.abs(days)}`;
}

export function countdownTone(days) {
  if (days === null) return "unknown";
  if (days === 0) return "today";
  if (days > 0 && days <= 7) return "soon";
  if (days < 0) return "past";
  return "future";
}

export function validateCountdown(rawTitle, rawDate) {
  const title = cleanLine(rawTitle, MAX_TEXT);
  if (!title) return { ok: false, title: "", date: "", error: "디데이 이름을 입력해 주세요." };
  const date = toText(rawDate).trim();
  if (!parseISODate(date)) return { ok: false, title: "", date: "", error: "올바른 날짜를 선택해 주세요." };
  return { ok: true, title, date, error: "" };
}

export function addCountdown(state, rawTitle, rawDate) {
  const result = validateCountdown(rawTitle, rawDate);
  if (!result.ok) return { ok: false, error: result.error, state };
  if (state.countdowns.length >= MAX_COUNTDOWNS) {
    return { ok: false, error: `디데이는 ${MAX_COUNTDOWNS}개까지 추가할 수 있어요.`, state };
  }
  const item = { id: nextId(state.countdowns), title: result.title, date: result.date };
  return { ok: true, error: "", state: { ...state, countdowns: [...state.countdowns, item] } };
}

export function removeCountdown(state, id) {
  return { ...state, countdowns: state.countdowns.filter((item) => item.id !== id) };
}

export function sortCountdowns(items, todayStr) {
  return [...(items || [])].sort((a, b) => {
    const da = daysUntil(a.date, todayStr);
    const db = daysUntil(b.date, todayStr);
    const aPast = da !== null && da < 0;
    const bPast = db !== null && db < 0;
    if (aPast !== bPast) return aPast ? 1 : -1;
    if (aPast) return db - da;
    return da - db;
  });
}

export function formatDateShort(dateStr) {
  const parts = parseISODate(dateStr);
  if (!parts) return "";
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  return `${parts.year}. ${parts.month}. ${parts.day}. (${WEEKDAYS_KO[date.getUTCDay()]})`;
}

export function formatClockParts(date = new Date()) {
  const hour24 = date.getHours();
  let hour12 = hour24 % 12;
  if (hour12 === 0) hour12 = 12;
  const minute = String(date.getMinutes()).padStart(2, "0");
  const period = hour24 < 12 ? "오전" : "오후";
  return { period, hour: hour12, minute, text: `${period} ${hour12}:${minute}` };
}

export function formatDateLabel(date = new Date()) {
  return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일 ${WEEKDAYS_KO[date.getDay()]}요일`;
}

export function toISODate(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function dimLevel(hour) {
  const h = Math.max(0, Math.min(24, Number(hour) || 0));
  if (h < 6) return 0.35;
  if (h < 7) return 0.35 * (7 - h);
  if (h < 18) return 0;
  if (h < 22) return 0.35 * ((h - 18) / 4);
  return 0.35;
}

export const SHIFT_STEPS = Object.freeze([
  [0, 0], [1, 0], [2, 1], [2, 2], [1, 2], [0, 2],
  [-1, 1], [-2, 0], [-2, -1], [-1, -2], [0, -2], [1, -1],
]);

export function pixelShiftAt(index) {
  const length = SHIFT_STEPS.length;
  const safe = ((Math.trunc(index) % length) + length) % length;
  const step = SHIFT_STEPS[safe];
  return { x: step[0], y: step[1] };
}

function sanitizeChores(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const item of list.slice(0, MAX_CHORES)) {
    if (!item || typeof item !== "object") continue;
    const text = cleanLine(item.text, MAX_TEXT);
    if (!text) continue;
    let id = Number.isInteger(item.id) && item.id > 0 && !seen.has(item.id) ? item.id : 1;
    while (seen.has(id)) id += 1;
    seen.add(id);
    out.push({ id, text, assignee: cleanLine(item.assignee, 12), done: item.done === true });
  }
  return out;
}

function sanitizeCountdowns(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const item of list.slice(0, MAX_COUNTDOWNS)) {
    if (!item || typeof item !== "object") continue;
    const title = cleanLine(item.title, MAX_TEXT);
    const date = typeof item.date === "string" ? item.date.trim() : "";
    if (!title || !parseISODate(date)) continue;
    let id = Number.isInteger(item.id) && item.id > 0 && !seen.has(item.id) ? item.id : 1;
    while (seen.has(id)) id += 1;
    seen.add(id);
    out.push({ id, title, date });
  }
  return out;
}

function sanitizePhotos(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((photo) => typeof photo === "string" && /^data:image\/(png|jpe?g|webp|gif);base64,/.test(photo))
    .slice(0, MAX_PHOTOS);
}

function sanitizeSettings(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const fallback = createDefaultState().settings;
  const seconds = Number(source.slideshowSeconds);
  return {
    nightDim: typeof source.nightDim === "boolean" ? source.nightDim : fallback.nightDim,
    pixelShift: typeof source.pixelShift === "boolean" ? source.pixelShift : fallback.pixelShift,
    slideshowSeconds: SLIDESHOW_OPTIONS.includes(seconds) ? seconds : fallback.slideshowSeconds,
  };
}

export function normalizeState(raw) {
  const base = createDefaultState();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const mealsRaw = raw.meals && typeof raw.meals === "object" ? raw.meals : {};
  const meals = {};
  for (const slot of MEAL_SLOTS) meals[slot] = cleanLine(mealsRaw[slot], MAX_MEAL);
  const name = validateHouseholdName(raw.householdName);
  return {
    app: APP_ID,
    version: STATE_VERSION,
    householdName: name.ok ? name.value : base.householdName,
    meals,
    chores: sanitizeChores(raw.chores),
    countdowns: sanitizeCountdowns(raw.countdowns),
    note: cleanBlock(raw.note, MAX_NOTE),
    photos: sanitizePhotos(raw.photos),
    settings: sanitizeSettings(raw.settings),
  };
}

export function serializeState(state) {
  return JSON.stringify(state, null, 2);
}

export function parseImportedState(rawText) {
  if (typeof rawText !== "string" || !rawText.trim()) {
    return { ok: false, error: "파일이 비어 있어요.", state: null };
  }
  let raw;
  try {
    raw = JSON.parse(rawText);
  } catch {
    return { ok: false, error: "JSON 파일을 읽을 수 없어요.", state: null };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "살림판 백업 파일이 아니에요.", state: null };
  }
  const known = ["householdName", "meals", "chores", "countdowns", "note", "photos", "settings"];
  if (!known.some((key) => key in raw)) {
    return { ok: false, error: "살림판 백업 파일이 아니에요.", state: null };
  }
  return { ok: true, error: "", state: normalizeState(raw) };
}
