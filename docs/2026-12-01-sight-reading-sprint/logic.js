// Pure music, scoring and history logic. No DOM, no audio, no storage here.

export const LETTERS = ["C", "D", "E", "F", "G", "A", "B"];
export const LETTER_INDEX = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
export const LETTER_SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export const KEYS = {
  C: { labelKo: "다장조 (조표 없음)", sharps: [], flats: [] },
  G: { labelKo: "사장조 (♯ 1개)", sharps: ["F"], flats: [] },
  D: { labelKo: "라장조 (♯ 2개)", sharps: ["F", "C"], flats: [] },
  A: { labelKo: "가장조 (♯ 3개)", sharps: ["F", "C", "G"], flats: [] },
  E: { labelKo: "마장조 (♯ 4개)", sharps: ["F", "C", "G", "D"], flats: [] },
  F: { labelKo: "바장조 (♭ 1개)", sharps: [], flats: ["B"] },
  Bb: { labelKo: "내림나장조 (♭ 2개)", sharps: [], flats: ["B", "E"] },
  Eb: { labelKo: "내림마장조 (♭ 3개)", sharps: [], flats: ["B", "E", "A"] },
};

export const RANGES = {
  middle: { labelKo: "가운데 (C4–C5)", min: 60, max: 72, base: 60 },
  high: { labelKo: "높은 음역 (C4–B5)", min: 60, max: 83, base: 60 },
  low: { labelKo: "낮은 음역 (C3–B4)", min: 48, max: 71, base: 48 },
};

export const DEFAULT_SETTINGS = { range: "middle", key: "C", ledger: false, duration: 60 };

export const STAFF = {
  lineGap: 10,
  trebleTop: 20,
  trebleBottom: 60,
  bassTop: 80,
  bassBottom: 120,
  trebleRef: { letter: "E", octave: 4 },
  bassRef: { letter: "G", octave: 2 },
};

const SHARP_ORDER = ["F", "C", "G", "D", "A", "E", "B"];
const FLAT_ORDER = ["B", "E", "A", "D", "G", "C", "F"];
const SHARP_OCTAVES = {
  treble: { F: 5, C: 5, G: 5, D: 5, A: 4, E: 5, B: 4 },
  bass: { F: 3, C: 3, G: 3, D: 3, A: 2, E: 3, B: 2 },
};
const FLAT_OCTAVES = {
  treble: { B: 4, E: 5, A: 4, D: 5, G: 4, C: 5, F: 4 },
  bass: { B: 2, E: 3, A: 2, D: 3, G: 2, C: 3, F: 2 },
};

export function keyAccidental(keyId, letter) {
  const key = KEYS[keyId] || KEYS.C;
  if (key.sharps.includes(letter)) return 1;
  if (key.flats.includes(letter)) return -1;
  return 0;
}

export function midiFor(letter, accidental, octave) {
  return (octave + 1) * 12 + LETTER_SEMITONES[letter] + accidental;
}

export function diatonicIndex(note) {
  return note.octave * 7 + LETTER_INDEX[note.letter];
}

export function chooseClef(midi) {
  return midi >= 60 ? "treble" : "bass";
}

export function noteName(note) {
  const sign = note.accidental === 1 ? "♯" : note.accidental === -1 ? "♭" : "";
  return `${note.letter}${sign}${note.octave}`;
}

export function noteY(note) {
  if (note.clef === "bass") {
    const ref = diatonicIndex(STAFF.bassRef);
    return STAFF.bassBottom - (diatonicIndex(note) - ref) * (STAFF.lineGap / 2);
  }
  const ref = diatonicIndex(STAFF.trebleRef);
  return STAFF.trebleBottom - (diatonicIndex(note) - ref) * (STAFF.lineGap / 2);
}

export function ledgerYs(note) {
  const y = noteY(note);
  const top = note.clef === "bass" ? STAFF.bassTop : STAFF.trebleTop;
  const bottom = note.clef === "bass" ? STAFF.bassBottom : STAFF.trebleBottom;
  const out = [];
  if (y < top) {
    for (let p = top - STAFF.lineGap; p >= y; p -= STAFF.lineGap) out.push(p);
  } else if (y > bottom) {
    for (let p = bottom + STAFF.lineGap; p <= y; p += STAFF.lineGap) out.push(p);
  }
  return out;
}

export function ledgerCount(note) {
  return ledgerYs(note).length;
}

export function keySignatureSymbols(keyId, clef) {
  const key = KEYS[keyId] || KEYS.C;
  const out = [];
  const push = (letter, octaves) => {
    const octave = octaves[clef][letter];
    out.push({
      letter,
      octave,
      symbol: key.sharps.includes(letter) ? "♯" : "♭",
      y: noteY({ letter, octave, clef, accidental: 0 }),
    });
  };
  key.sharps.forEach((letter) => push(letter, SHARP_OCTAVES));
  key.flats.forEach((letter) => push(letter, FLAT_OCTAVES));
  return out;
}

export function buildCandidates(settings) {
  const range = RANGES[settings.range] || RANGES.middle;
  const keyId = KEYS[settings.key] ? settings.key : "C";
  const out = [];
  const seen = new Set();
  for (let octave = 1; octave <= 7; octave++) {
    for (const letter of LETTERS) {
      const accidental = keyAccidental(keyId, letter);
      const midi = midiFor(letter, accidental, octave);
      if (midi < range.min || midi > range.max || seen.has(midi)) continue;
      const note = { midi, letter, accidental, octave, clef: chooseClef(midi) };
      if (!settings.ledger && ledgerCount(note) > 0) continue;
      seen.add(midi);
      out.push(note);
    }
  }
  return out.sort((a, b) => a.midi - b.midi);
}

export function generateSequence(settings, length, rand = Math.random) {
  const pool = buildCandidates(settings);
  if (!pool.length) return [];
  const seq = [];
  for (let i = 0; i < length; i++) {
    const raw = Math.floor(rand() * pool.length);
    let index = Math.max(0, Math.min(pool.length - 1, raw));
    let guard = 0;
    while (i > 0 && pool[index].midi === seq[i - 1].midi && guard < pool.length) {
      index = (index + 1) % pool.length;
      guard++;
    }
    seq.push({ ...pool[index] });
  }
  return seq;
}

export function validateDuration(raw) {
  const text = String(raw ?? "").trim();
  if (!/^\d+$/.test(text)) {
    return { ok: false, message: "연습 시간은 숫자로 입력해 주세요." };
  }
  const value = Number(text);
  if (value < 15 || value > 180) {
    return { ok: false, message: "연습 시간은 15초에서 180초 사이로 입력해 주세요." };
  }
  return { ok: true, value };
}

export function computeAccuracy(correct, wrong) {
  const attempts = correct + wrong;
  if (attempts <= 0) return 0;
  return Math.round((correct / attempts) * 100);
}

export function scoreGrade(percent) {
  if (percent >= 95) return "눈이 아주 빠르네요!";
  if (percent >= 85) return "훌륭해요. 감각이 살아 있어요.";
  if (percent >= 70) return "좋아요. 조금만 더 익숙해지면 됩니다.";
  if (percent >= 50) return "기본기가 자라는 중이에요.";
  return "오늘은 천천히, 내일 또 만나요.";
}

export function formatSettings(settings) {
  const range = (RANGES[settings.range] || RANGES.middle).labelKo.split(" ")[0];
  const key = (KEYS[settings.key] || KEYS.C).labelKo.split(" ")[0];
  const ledger = settings.ledger ? "덧줄 음 포함" : "덧줄 음 제외";
  return `${range} · ${key} · ${ledger}`;
}

export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function shiftDay(dateKey, delta) {
  const d = new Date(`${dateKey}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function computeStreak(dateKeys, todayStr) {
  if (!Array.isArray(dateKeys) || !todayStr) return 0;
  const set = new Set(dateKeys);
  let cursor = set.has(todayStr) ? todayStr : shiftDay(todayStr, -1);
  if (!set.has(cursor)) return 0;
  let count = 0;
  while (set.has(cursor) && count < 3650) {
    count++;
    cursor = shiftDay(cursor, -1);
  }
  return count;
}

export function emptyHistory() {
  return { sessions: [], best: null, streak: 0 };
}

function isSession(value) {
  return Boolean(
    value &&
      typeof value === "object" &&
      typeof value.date === "string" &&
      Number.isFinite(value.accuracy) &&
      Number.isFinite(value.correct) &&
      Number.isFinite(value.wrong)
  );
}

export function normalizeHistory(obj) {
  if (!obj || typeof obj !== "object" || !Array.isArray(obj.sessions)) {
    return emptyHistory();
  }
  const sessions = obj.sessions.filter(isSession).slice(0, 50);
  const best = isSession(obj.best) ? obj.best : computeBest(sessions);
  const streak = Number.isFinite(obj.streak) ? obj.streak : 0;
  return { sessions, best, streak };
}

export function parseHistory(text) {
  if (typeof text !== "string" || !text) return emptyHistory();
  try {
    return normalizeHistory(JSON.parse(text));
  } catch {
    return emptyHistory();
  }
}

export function countSessionsOn(sessions, dateStr) {
  if (!Array.isArray(sessions) || !dateStr) return 0;
  return sessions.filter((session) => session && session.date === dateStr).length;
}

export function computeBest(sessions) {
  let best = null;
  for (const session of sessions) {
    if (!best) best = session;
    else if (session.accuracy > best.accuracy) best = session;
    else if (session.accuracy === best.accuracy && session.correct > best.correct) best = session;
  }
  return best;
}

export function recordSession(history, session, todayStr) {
  const base = normalizeHistory(history);
  const sessions = [session, ...base.sessions].filter(isSession).slice(0, 50);
  const bestPool = base.best ? [base.best, session] : [session];
  return {
    sessions,
    best: computeBest(bestPool),
    streak: computeStreak(sessions.map((s) => s.date), todayStr),
  };
}

const KEY_LABELS = [
  "Z", "S", "X", "D", "C", "V", "G", "B", "H", "N", "J", "M",
  "Q", "2", "W", "3", "E", "R", "5", "T", "6", "Y", "7", "U",
];
const KEY_CODES = [
  "KeyZ", "KeyS", "KeyX", "KeyD", "KeyC", "KeyV", "KeyG", "KeyB", "KeyH",
  "KeyN", "KeyJ", "KeyM", "KeyQ", "Digit2", "KeyW", "Digit3", "KeyE",
  "KeyR", "Digit5", "KeyT", "Digit6", "KeyY", "Digit7", "KeyU",
];
const SHARP_NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const FLAT_NAMES = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];

export function pitchName(midi, prefer = "sharp") {
  const pc = ((midi % 12) + 12) % 12;
  const names = prefer === "flat" ? FLAT_NAMES : SHARP_NAMES;
  return `${names[pc]}${Math.floor(midi / 12) - 1}`;
}

export function midiForKeyCode(code, baseMidi) {
  const index = KEY_CODES.indexOf(code);
  return index === -1 ? null : baseMidi + index;
}

export function keyboardKeys(baseMidi, octaves = 2, prefer = "sharp") {
  const keys = [];
  const total = octaves * 12;
  let whiteCount = 0;
  for (let offset = 0; offset < total; offset++) {
    const midi = baseMidi + offset;
    const pc = ((midi % 12) + 12) % 12;
    const isBlack = [1, 3, 6, 8, 10].includes(pc);
    keys.push({
      midi,
      isBlack,
      name: pitchName(midi, prefer),
      label: KEY_LABELS[offset] || "",
      whiteIndex: isBlack ? null : whiteCount,
      whiteCountBefore: whiteCount,
    });
    if (!isBlack) whiteCount++;
  }
  return { keys, whiteCount };
}
