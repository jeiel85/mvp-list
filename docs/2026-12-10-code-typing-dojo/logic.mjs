// Pure logic for the code typing dojo. No DOM, no storage, no clock reads:
// callers pass `now` and the current date string so everything is testable.

export const LANGUAGES = ["javascript", "python"];

export function normalizeCode(code) {
  return String(code ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, "  ")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/^\n+/, "")
    .replace(/\n+$/, "");
}

export function validateCustomSnippet(title, code) {
  const raw = typeof code === "string" ? code : "";
  const normalized = normalizeCode(raw);
  const cleanTitle = typeof title === "string" ? title.trim() : "";
  const errors = {};

  if (cleanTitle.length > 40) {
    errors.title = "제목은 40자 이하로 입력해 주세요.";
  }
  if (!normalized) {
    errors.code = "연습할 코드를 입력해 주세요.";
  } else if (raw.length > 4000) {
    errors.code = "코드는 4,000자 이하로 입력해 주세요.";
  } else if (normalized.length < 12) {
    errors.code = "코드는 12자 이상이어야 연습할 수 있어요.";
  } else if (normalized.split("\n").length > 60) {
    errors.code = "코드는 60줄 이하로 입력해 주세요.";
  }

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    title: cleanTitle || "내 스니펫",
    code: normalized,
  };
}

export function isSymbolChar(ch) {
  return typeof ch === "string" && ch.length > 0 && !/\s/.test(ch) && !/[\p{L}\p{N}]/u.test(ch);
}

export function countSymbols(code) {
  let count = 0;
  for (const ch of String(code ?? "")) {
    if (isSymbolChar(ch)) count += 1;
  }
  return count;
}

export function symbolGlyph(ch) {
  if (ch === " ") return "␣";
  if (ch === "\n") return "⏎";
  if (ch === "\t") return "⇥";
  return ch;
}

export function symbolLabel(ch) {
  if (ch === " ") return "스페이스";
  if (ch === "\n") return "줄바꿈";
  if (ch === "\t") return "탭";
  return ch;
}

export function filterSnippets(snippets, lang) {
  if (!Array.isArray(snippets)) return [];
  if (!lang || lang === "all") return snippets.slice();
  return snippets.filter((snippet) => snippet.lang === lang);
}

export function createTypingState() {
  return {
    typed: "",
    keystrokes: 0,
    errors: 0,
    misses: {},
    startedAt: null,
    completedAt: null,
  };
}

function autoIndent(state, target) {
  const atLineStart = state.typed.length === 0 || state.typed.endsWith("\n");
  if (!atLineStart) return state;
  let typed = state.typed;
  let pos = typed.length;
  let added = false;
  while (pos < target.length && (target[pos] === " " || target[pos] === "\t")) {
    typed += target[pos];
    pos += 1;
    added = true;
  }
  return added ? { ...state, typed } : state;
}

function applySingle(state, ch, target, now) {
  if (state.completedAt) return state;
  const pos = state.typed.length;
  if (pos >= target.length) return state;

  const expected = target[pos];
  const correct = ch === expected;
  const misses = correct
    ? state.misses
    : { ...state.misses, [expected]: (state.misses[expected] || 0) + 1 };

  let next = {
    ...state,
    typed: state.typed + ch,
    keystrokes: state.keystrokes + 1,
    errors: state.errors + (correct ? 0 : 1),
    misses,
    startedAt: state.startedAt == null ? now : state.startedAt,
  };

  if (correct) next = autoIndent(next, target);
  if (next.typed === target) next = { ...next, completedAt: now };
  return next;
}

export function applyKey(state, key, target, now = Date.now()) {
  if (!state || state.completedAt) return state;
  if (typeof target !== "string" || target.length === 0) return state;
  if (typeof key !== "string") return state;

  let base = state;
  if (base.typed.length === 0) base = autoIndent(base, target);

  if (key === "Backspace") {
    if (base.typed.length === 0) return base;
    return { ...base, typed: base.typed.slice(0, -1) };
  }
  if (key === "Enter") return applySingle(base, "\n", target, now);
  if (key === "Tab") return base;
  if (key.length !== 1) return base;
  return applySingle(base, key, target, now);
}

export function charStatuses(target, typed) {
  const statuses = [];
  for (let i = 0; i < target.length; i += 1) {
    if (i >= typed.length) statuses.push("pending");
    else statuses.push(typed[i] === target[i] ? "correct" : "wrong");
  }
  return statuses;
}

export function countCorrect(typed, target) {
  let correct = 0;
  const max = Math.min(typed.length, target.length);
  for (let i = 0; i < max; i += 1) {
    if (typed[i] === target[i]) correct += 1;
  }
  return correct;
}

export function computeStats(state, target, now = Date.now()) {
  const started = Boolean(state && state.startedAt != null);
  const end = state && state.completedAt != null ? state.completedAt : now;
  const elapsedMs = started ? Math.max(0, end - state.startedAt) : 0;
  // Very short bursts (or a pasted-in-speed run) would otherwise produce
  // four-digit WPM. Measure against at least three seconds of typing.
  const minutes = Math.max(elapsedMs, 3000) / 60000;
  const typed = state ? state.typed : "";
  const correctChars = countCorrect(typed, target);
  const keystrokes = state ? state.keystrokes : 0;
  const errors = state ? state.errors : 0;
  const wpm = started ? Math.round(correctChars / 5 / minutes) : 0;
  const accuracy = keystrokes > 0 ? Math.round(((keystrokes - errors) / keystrokes) * 100) : 100;
  const progress = target.length > 0 ? Math.min(1, typed.length / target.length) : 0;

  return {
    started,
    wpm: Math.max(0, wpm),
    accuracy: Math.max(0, Math.min(100, accuracy)),
    errors,
    keystrokes,
    correctChars,
    elapsedMs,
    progress,
    typedChars: typed.length,
    totalChars: target.length,
    finished: Boolean(state && state.completedAt != null),
  };
}

export function formatDuration(ms) {
  const totalSeconds = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function emptyRecords() {
  return {
    bestWpm: 0,
    bestAccuracy: 0,
    totalSessions: 0,
    streak: 0,
    lastPracticeDate: null,
    misses: {},
    recent: [],
  };
}

function toCount(value, min, max) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

export function sanitizeRecords(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const misses = {};
  if (source.misses && typeof source.misses === "object") {
    for (const [ch, value] of Object.entries(source.misses)) {
      if (ch.length === 0 || ch.length > 4) continue;
      const count = Math.round(Number(value));
      if (Number.isFinite(count) && count > 0) misses[ch] = Math.min(9999, count);
    }
  }
  const recent = Array.isArray(source.recent)
    ? source.recent
        .slice(0, 6)
        .filter((item) => item && typeof item === "object")
        .map((item) => ({
          wpm: toCount(item.wpm, 0, 999),
          accuracy: toCount(item.accuracy, 0, 100),
          errors: toCount(item.errors, 0, 99999),
          title: String(item.title ?? "연습").slice(0, 80),
          lang: String(item.lang ?? "").slice(0, 20),
          at: String(item.at ?? "").slice(0, 30),
        }))
    : [];

  return {
    bestWpm: toCount(source.bestWpm, 0, 999),
    bestAccuracy: toCount(source.bestAccuracy, 0, 100),
    totalSessions: toCount(source.totalSessions, 0, 999999),
    streak: toCount(source.streak, 0, 9999),
    lastPracticeDate: typeof source.lastPracticeDate === "string" ? source.lastPracticeDate.slice(0, 10) : null,
    misses,
    recent,
  };
}

export function mergeMisses(a, b) {
  const merged = { ...(a && typeof a === "object" ? a : {}) };
  for (const [ch, value] of Object.entries(b && typeof b === "object" ? b : {})) {
    if (ch.length === 0 || ch.length > 4) continue;
    const count = Math.round(Number(value));
    if (!Number.isFinite(count) || count <= 0) continue;
    merged[ch] = Math.min(9999, (merged[ch] || 0) + count);
  }
  return merged;
}

export function topMisses(misses, limit = 6) {
  const max = Math.max(0, Math.round(Number(limit) || 0));
  return Object.entries(misses && typeof misses === "object" ? misses : {})
    .filter(([ch, count]) => ch.length > 0 && Number(count) > 0)
    .map(([char, count]) => ({ char, count: Math.round(Number(count)) }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return (a.char.codePointAt(0) || 0) - (b.char.codePointAt(0) || 0);
    })
    .slice(0, max);
}

export function daysBetween(fromDate, toDate) {
  const from = parseDate(fromDate);
  const to = parseDate(toDate);
  if (from == null || to == null) return null;
  return Math.round((to - from) / 86400000);
}

function parseDate(value) {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const time = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isFinite(time) ? time : null;
}

export function nextStreak(lastDate, today, current = 0) {
  const safeCurrent = Math.max(0, Math.round(Number(current) || 0));
  if (parseDate(today) == null) return safeCurrent;
  if (!lastDate) return 1;
  const diff = daysBetween(lastDate, today);
  if (diff == null || diff < 0) return Math.max(1, safeCurrent);
  if (diff === 0) return Math.max(1, safeCurrent);
  if (diff === 1) return safeCurrent + 1;
  return 1;
}

export function applySession(records, session, today) {
  const base = sanitizeRecords(records);
  const wpm = toCount(session && session.wpm, 0, 999);
  const accuracy = toCount(session && session.accuracy, 0, 100);
  const entry = {
    wpm,
    accuracy,
    errors: toCount(session && session.errors, 0, 99999),
    title: String((session && session.title) ?? "연습").slice(0, 80),
    lang: String((session && session.lang) ?? "").slice(0, 20),
    at: String((session && session.at) ?? "").slice(0, 30),
  };
  return {
    ...base,
    bestWpm: Math.max(base.bestWpm, wpm),
    bestAccuracy: Math.max(base.bestAccuracy, accuracy),
    totalSessions: base.totalSessions + 1,
    streak: nextStreak(base.lastPracticeDate, today, base.streak),
    lastPracticeDate: today,
    misses: mergeMisses(base.misses, session && session.misses),
    recent: [entry, ...base.recent].slice(0, 6),
  };
}

export function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
