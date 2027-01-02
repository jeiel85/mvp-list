export const PLATFORMS = ['mac', 'win'];
export const MAX_LEVEL = 5;
export const LEVEL_INTERVALS = [
  0,
  10 * 60 * 1000,
  24 * 60 * 60 * 1000,
  3 * 24 * 60 * 60 * 1000,
  7 * 24 * 60 * 60 * 1000,
  21 * 24 * 60 * 60 * 1000,
];

const MOD_ORDER = ['Mod', 'Ctrl', 'Meta', 'Alt', 'Shift'];
const MOD_ALIASES = {
  mod: 'Mod', cmd: 'Mod', command: 'Mod',
  ctrl: 'Ctrl', control: 'Ctrl',
  meta: 'Meta', win: 'Meta', super: 'Meta',
  alt: 'Alt', option: 'Alt', opt: 'Alt',
  shift: 'Shift',
};
const KEY_NAME_ALIASES = {
  space: 'Space', enter: 'Enter', return: 'Enter',
  esc: 'Esc', escape: 'Esc',
  backspace: 'Backspace', delete: 'Delete', del: 'Delete',
  tab: 'Tab', insert: 'Insert', ins: 'Insert',
  up: 'Up', arrowup: 'Up', down: 'Down', arrowdown: 'Down',
  left: 'Left', arrowleft: 'Left', right: 'Right', arrowright: 'Right',
  home: 'Home', end: 'End', pageup: 'PageUp', pagedown: 'PageDown',
};
const SYMBOL_KEYS = new Set(['/', '\\', '[', ']', '`', '-', '=', ';', "'", ',', '.']);
const CODE_KEYS = {
  Space: 'Space', Enter: 'Enter', Escape: 'Esc', Backspace: 'Backspace',
  Delete: 'Delete', Tab: 'Tab', Insert: 'Insert',
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
  Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
  Slash: '/', Backslash: '\\', BracketLeft: '[', BracketRight: ']',
  Backquote: '`', Minus: '-', Equal: '=', Semicolon: ';', Quote: "'",
  Comma: ',', Period: '.',
};
const KEY_LABELS = {
  Up: '↑', Down: '↓', Left: '←', Right: '→',
  PageUp: 'Page Up', PageDown: 'Page Down',
};

export function keyFromCode(code) {
  if (typeof code !== 'string') return null;
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^F([1-9]|1[0-2])$/.test(code)) return code;
  return CODE_KEYS[code] || null;
}

export function chordFromEvent(e, platform) {
  const key = keyFromCode(e && e.code);
  if (!key) return null;
  const mods = [];
  if (platform === 'mac') {
    if (e.metaKey) mods.push('Mod');
    if (e.ctrlKey) mods.push('Ctrl');
  } else {
    if (e.ctrlKey) mods.push('Mod');
    if (e.metaKey) mods.push('Meta');
  }
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  return [...mods, key].join('+');
}

export function normalizeKeyToken(token) {
  if (typeof token !== 'string') return null;
  const t = token.trim();
  if (/^[a-zA-Z]$/.test(t)) return t.toUpperCase();
  if (/^[0-9]$/.test(t)) return t;
  if (SYMBOL_KEYS.has(t)) return t;
  const lower = t.toLowerCase();
  if (KEY_NAME_ALIASES[lower]) return KEY_NAME_ALIASES[lower];
  if (/^f([1-9]|1[0-2])$/.test(lower)) return lower.toUpperCase();
  return null;
}

export function normalizeChord(input) {
  if (typeof input !== 'string') return null;
  const parts = input.split('+').map((p) => p.trim());
  if (!parts.length || parts.some((p) => !p)) return null;
  const mods = [];
  for (let i = 0; i < parts.length - 1; i++) {
    const mod = MOD_ALIASES[parts[i].toLowerCase()];
    if (!mod || mods.includes(mod)) return null;
    mods.push(mod);
  }
  const last = parts[parts.length - 1];
  if (MOD_ALIASES[last.toLowerCase()]) return null;
  const key = normalizeKeyToken(last);
  if (!key) return null;
  mods.sort((a, b) => MOD_ORDER.indexOf(a) - MOD_ORDER.indexOf(b));
  return [...mods, key].join('+');
}

export function parseChord(chord) {
  const norm = normalizeChord(chord);
  if (!norm) return null;
  const parts = norm.split('+');
  const key = parts.pop();
  return { mods: parts, key };
}

// On Windows, Ctrl is the Mod key, so "Mod+G" and "Ctrl+G" are the same
// physical chord. Custom decks store them as Mod there; built-in decks may
// spell out Ctrl explicitly (e.g. VS Code's Ctrl+G), so matching uses a key.
export function normalizeForPlatform(input, platform) {
  const parsed = parseChord(input);
  if (!parsed) return null;
  const mods = platform === 'mac'
    ? parsed.mods
    : [...new Set(parsed.mods.map((m) => (m === 'Ctrl' ? 'Mod' : m)))];
  return [...mods, parsed.key].join('+');
}

export function matchKey(chord, platform) {
  return normalizeForPlatform(chord, platform) || normalizeChord(chord) || chord;
}

export function resolveChord(item, platform) {
  const raw = (platform === 'mac' && item.macKeys)
    || (platform === 'win' && item.winKeys)
    || item.keys;
  return normalizeChord(raw) || raw;
}

const MOD_LABELS = {
  mac: { Mod: '⌘', Ctrl: '⌃', Meta: '⌘', Alt: '⌥', Shift: '⇧' },
  win: { Mod: 'Ctrl', Ctrl: 'Ctrl', Meta: 'Win', Alt: 'Alt', Shift: 'Shift' },
};

export function formatKeys(chord, platform) {
  const parsed = parseChord(chord);
  if (!parsed) return [];
  const map = MOD_LABELS[platform] || MOD_LABELS.win;
  return [...parsed.mods.map((m) => map[m]), KEY_LABELS[parsed.key] || parsed.key];
}

export function hintFor(item, platform) {
  if (item.hint) return item.hint;
  const chord = resolveChord(item, platform);
  const parsed = parseChord(chord);
  if (!parsed) return '힌트를 만들 수 없는 키 조합이에요.';
  const labels = formatKeys(chord, platform);
  if (parsed.mods.length === 0) return '보조키 없이 키 하나만 누르면 돼요.';
  return `보조키 ${parsed.mods.length}개와 키 1개, 총 ${labels.length}개의 키를 눌러요. 첫 보조키는 ${labels[0]}예요.`;
}

export function nextProgress(record, correct, now) {
  const base = record && record.seen
    ? record
    : { level: 0, seen: 0, correct: 0, wrong: 0, dueAt: 0, lastSeenAt: 0 };
  const level = correct
    ? Math.min(MAX_LEVEL, base.level + 1)
    : Math.max(0, base.level - 1);
  const dueAt = correct ? now + LEVEL_INTERVALS[level] : now;
  return {
    level,
    seen: base.seen + 1,
    correct: base.correct + (correct ? 1 : 0),
    wrong: base.wrong + (correct ? 0 : 1),
    dueAt,
    lastSeenAt: now,
  };
}

export function deckStats(items, progress, now) {
  let due = 0;
  let fresh = 0;
  let mastered = 0;
  let levelSum = 0;
  for (const item of items) {
    const rec = progress[item.id];
    if (!rec || !rec.seen) {
      fresh++;
      continue;
    }
    if (rec.dueAt <= now) due++;
    if (rec.level >= MAX_LEVEL) mastered++;
    levelSum += rec.level;
  }
  const mastery = items.length
    ? Math.round((levelSum / (items.length * MAX_LEVEL)) * 100)
    : 0;
  return { total: items.length, due, fresh, mastered, mastery };
}

export function buildQueue(items, progress, now, limit = 10) {
  const due = [];
  const fresh = [];
  const later = [];
  for (const item of items) {
    const rec = progress[item.id];
    if (!rec || !rec.seen) fresh.push(item);
    else if (rec.dueAt <= now) due.push(item);
    else later.push(item);
  }
  due.sort((a, b) => (progress[a.id].dueAt - progress[b.id].dueAt)
    || (progress[a.id].level - progress[b.id].level));
  later.sort((a, b) => progress[a.id].dueAt - progress[b.id].dueAt);
  const ordered = [...due, ...fresh, ...later];
  return ordered.slice(0, Math.max(0, limit)).map((item) => item.id);
}

export function createSession(queueIds, now) {
  return {
    queue: [...queueIds],
    index: 0,
    answers: [],
    attempts: {},
    requeued: {},
    startedAt: now,
  };
}

export function currentItemId(session) {
  if (!session || session.index >= session.queue.length) return null;
  return session.queue[session.index];
}

export function isSessionDone(session) {
  return !session || session.index >= session.queue.length;
}

export function answerSession(session, correct, now) {
  const itemId = currentItemId(session);
  if (!itemId) return session;
  const attemptNo = (session.attempts[itemId] || 0) + 1;
  const attempts = { ...session.attempts, [itemId]: attemptNo };
  const answers = [
    ...session.answers,
    { itemId, correct: !!correct, at: now, firstTry: attemptNo === 1 },
  ];
  let queue = session.queue;
  let requeued = session.requeued;
  if (!correct && !requeued[itemId]) {
    queue = [...session.queue, itemId];
    requeued = { ...session.requeued, [itemId]: true };
  }
  return { ...session, queue, index: session.index + 1, answers, attempts, requeued };
}

export function summarizeSession(session, now) {
  const uniqueCount = Object.keys(session.attempts).length;
  const firstTryCorrect = session.answers.filter((a) => a.firstTry && a.correct).length;
  const correctAnswers = session.answers.filter((a) => a.correct).length;
  const missed = [];
  for (const a of session.answers) {
    if (!a.correct && !missed.includes(a.itemId)) missed.push(a.itemId);
  }
  return {
    totalAnswers: session.answers.length,
    correctAnswers,
    uniqueCount,
    firstTryCorrect,
    accuracy: uniqueCount ? Math.round((firstTryCorrect / uniqueCount) * 100) : 0,
    missed,
    elapsedMs: Math.max(0, now - session.startedAt),
  };
}

export function answerRetryIds(summary) {
  return summary && Array.isArray(summary.missed) ? [...summary.missed] : [];
}

export function dateKey(value) {
  const d = value instanceof Date ? value : new Date(value);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function yesterdayKey(value) {
  const d = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  d.setDate(d.getDate() - 1);
  return dateKey(d);
}

export function updateStreak(streak, now) {
  const today = dateKey(now);
  if (!streak || !streak.lastDate || !streak.count) return { count: 1, lastDate: today };
  if (streak.lastDate === today) return { count: streak.count, lastDate: today };
  if (streak.lastDate === yesterdayKey(now)) return { count: streak.count + 1, lastDate: today };
  return { count: 1, lastDate: today };
}

export function currentStreak(streak, now) {
  if (!streak || !streak.lastDate || !streak.count) return 0;
  const today = dateKey(now);
  if (streak.lastDate === today || streak.lastDate === yesterdayKey(now)) return streak.count;
  return 0;
}

export function formatDuration(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  if (total < 60) return `${total}초`;
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return seconds ? `${minutes}분 ${seconds}초` : `${minutes}분`;
}

export function newId(prefix, existingIds = [], rand = Math.random) {
  const taken = new Set(existingIds);
  for (let i = 0; i < 50; i++) {
    const n = Math.floor(rand() * 36 ** 5);
    const id = `${prefix}-${n.toString(36).padStart(5, '0')}`;
    if (!taken.has(id)) return id;
  }
  return `${prefix}-${taken.size + 1}-${Date.now().toString(36)}`;
}

export function validateCustomDeck(deck, existingDecks = [], ignoreId = null) {
  const errors = [];
  const name = typeof deck?.name === 'string' ? deck.name.trim() : '';
  const description = typeof deck?.description === 'string' ? deck.description.trim() : '';
  if (!name) errors.push('name_required');
  else if (name.length > 30) errors.push('name_too_long');
  else if (existingDecks.some((d) => d.id !== ignoreId
    && String(d.name || '').trim().toLowerCase() === name.toLowerCase())) {
    errors.push('name_duplicate');
  }
  if (description.length > 80) errors.push('desc_too_long');
  const items = Array.isArray(deck?.items) ? deck.items : [];
  if (items.length === 0) errors.push('no_items');
  if (items.length > 30) errors.push('too_many_items');
  const seenChords = new Set();
  for (const item of items) {
    const label = typeof item?.label === 'string' ? item.label.trim() : '';
    if (!label) { errors.push('item_label_required'); continue; }
    if (label.length > 60) { errors.push('item_label_too_long'); continue; }
    const chord = normalizeChord(item.keys);
    if (!chord) { errors.push('item_chord_invalid'); continue; }
    if (seenChords.has(chord)) { errors.push('item_chord_duplicate'); continue; }
    seenChords.add(chord);
  }
  return errors;
}

export function validateSingleItem(item, existingItems = []) {
  const label = typeof item?.label === 'string' ? item.label.trim() : '';
  if (!label) return ['item_label_required'];
  if (label.length > 60) return ['item_label_too_long'];
  const chord = normalizeChord(item.keys);
  if (!chord) return ['item_chord_invalid'];
  if (existingItems.some((it) => normalizeChord(it.keys) === chord)) {
    return ['item_chord_duplicate'];
  }
  return [];
}
