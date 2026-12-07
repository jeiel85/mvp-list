const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export const ROTOR_WIRING = {
  "I": "EKMFLGDQVZNTOWYHXUSPAIBRCJ",
  "II": "AJDKSIRUXBLHWTMCQGZNPYFVOE",
  "III": "BDFHJLCPRTXVZNYEIWGAKMUSQO",
};
export const REFLECTOR = "YRUHQSLDPXNGOKMIEBFZCWVJAT";
export const ROTOR_NAMES = ["I", "II", "III"];

const mod26 = (n) => ((Number(n) % 26) + 26) % 26;
const isLatin = (ch) => /[a-z]/i.test(ch);

function preserveCase(source, letter) {
  return source === source.toLowerCase() ? letter.toLowerCase() : letter;
}

export function normalizeOffsets(offsets) {
  const list = Array.isArray(offsets) ? offsets : [0, 0, 0];
  return [0, 1, 2].map((i) => mod26(Number(list[i]) || 0));
}

export function caesar(text, shift, mode = "encrypt") {
  const base = mod26(shift);
  const amount = mode === "decrypt" ? (26 - base) % 26 : base;
  return [...String(text)]
    .map((ch) => {
      if (!isLatin(ch)) return ch;
      const upper = ch.toUpperCase();
      const next = ALPHABET[(ALPHABET.indexOf(upper) + amount) % 26];
      return preserveCase(ch, next);
    })
    .join("");
}

export function sanitizeKey(key) {
  return String(key ?? "").toUpperCase().replace(/[^A-Z]/g, "");
}

export function vigenere(text, key, mode = "encrypt") {
  const cleanKey = sanitizeKey(key);
  if (!cleanKey) throw new Error("비즈네르 열쇠에 영문자를 한 개 이상 입력하세요.");
  let keyIndex = 0;
  return [...String(text)]
    .map((ch) => {
      if (!isLatin(ch)) return ch;
      const upper = ch.toUpperCase();
      const shift = ALPHABET.indexOf(cleanKey[keyIndex % cleanKey.length]);
      keyIndex += 1;
      const amount = mode === "decrypt" ? (26 - shift) % 26 : shift;
      const next = ALPHABET[(ALPHABET.indexOf(upper) + amount) % 26];
      return preserveCase(ch, next);
    })
    .join("");
}

function stepRotors(offsets) {
  const next = [...offsets];
  next[2] = (next[2] + 1) % 26;
  if (next[2] === 0) {
    next[1] = (next[1] + 1) % 26;
    if (next[1] === 0) next[0] = (next[0] + 1) % 26;
  }
  return next;
}

function throughRotorForward(index, offset, wiring) {
  const shifted = (index + offset) % 26;
  return (wiring.indexOf(ALPHABET[shifted]) - offset + 26) % 26;
}

function throughRotorBackward(index, offset, wiring) {
  const shifted = (index + offset) % 26;
  return (ALPHABET.indexOf(wiring[shifted]) - offset + 26) % 26;
}

// A simplified three-rotor machine: odometer stepping, three wiring rotors and
// one reflector. Like Enigma it is reciprocal, so decrypting is the same run.
export function rotor(text, offsets = [0, 0, 0], traceLimit = 0) {
  let current = normalizeOffsets(offsets);
  const steps = [];
  const output = [...String(text)]
    .map((ch, index) => {
      if (!isLatin(ch)) return ch;
      current = stepRotors(current);
      const input = ch.toUpperCase();
      let value = ALPHABET.indexOf(input);
      for (let r = 2; r >= 0; r -= 1) {
        value = throughRotorForward(value, current[r], ROTOR_WIRING[ROTOR_NAMES[r]]);
      }
      value = ALPHABET.indexOf(REFLECTOR[value]);
      for (let r = 0; r <= 2; r += 1) {
        value = throughRotorBackward(value, current[r], ROTOR_WIRING[ROTOR_NAMES[r]]);
      }
      const result = preserveCase(ch, ALPHABET[value]);
      if (steps.length < traceLimit) {
        steps.push({ index, input, output: result.toUpperCase(), rotors: [...current] });
      }
      return result;
    })
    .join("");
  return { output, steps };
}

export function rotorCipher(text, offsets = [0, 0, 0]) {
  return rotor(text, offsets, 0).output;
}

export function traceCipher(cipher, text, config = {}, limit = 12) {
  const steps = [];
  if (cipher === "caesar") {
    const shift = mod26(config.shift);
    const mode = config.mode === "decrypt" ? "decrypt" : "encrypt";
    const output = caesar(text, shift, mode).slice(0, 400);
    for (const ch of [...String(text)]) {
      if (steps.length >= limit) break;
      if (!isLatin(ch)) continue;
      const from = ALPHABET.indexOf(ch.toUpperCase());
      const to = (from + (mode === "decrypt" ? (26 - shift) % 26 : shift)) % 26;
      steps.push({ input: ch.toUpperCase(), output: ALPHABET[to], note: `${shift}칸 이동` });
    }
    return { output, steps, kind: "caesar" };
  }
  if (cipher === "vigenere") {
    const mode = config.mode === "decrypt" ? "decrypt" : "encrypt";
    const key = sanitizeKey(config.key);
    if (!key) return { output: "", steps: [], kind: "vigenere" };
    let keyIndex = 0;
    for (const ch of [...String(text)]) {
      if (steps.length >= limit) break;
      if (!isLatin(ch)) continue;
      const k = key[keyIndex % key.length];
      const shift = ALPHABET.indexOf(k);
      keyIndex += 1;
      const from = ALPHABET.indexOf(ch.toUpperCase());
      const to = (from + (mode === "decrypt" ? (26 - shift) % 26 : shift)) % 26;
      steps.push({ input: ch.toUpperCase(), output: ALPHABET[to], note: `${k}=${shift}` });
    }
    return { output: vigenere(text, key, mode), steps, kind: "vigenere" };
  }
  const run = rotor(text, config.offsets, limit);
  return { output: run.output, steps: run.steps, kind: "rotor" };
}

export function normalizeAnswer(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]/g, "");
}

export function checkAnswer(input, accepted) {
  const answer = normalizeAnswer(input);
  if (!answer) return false;
  const list = (Array.isArray(accepted) ? accepted : [accepted]).map(normalizeAnswer);
  return list.filter(Boolean).includes(answer);
}

export function decryptPuzzle(puzzle) {
  const { cipher, ciphertext, config = {} } = puzzle;
  if (cipher === "caesar") return caesar(ciphertext, config.shift, "decrypt");
  if (cipher === "vigenere") return vigenere(ciphertext, config.key, "decrypt");
  if (cipher === "rotor") return rotorCipher(ciphertext, config.offsets);
  throw new Error("알 수 없는 암호 방식입니다: " + cipher);
}

export function toDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function shiftDateKey(dateKey, delta) {
  const [y, m, d] = String(dateKey).split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + delta));
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

export function pickDaily(items, dateKey) {
  if (!Array.isArray(items) || items.length === 0) return null;
  const seed = [...String(dateKey)].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  return items[seed % items.length];
}

export function emptyStreak() {
  return { lastDate: null, current: 0, best: 0, history: [] };
}

export function recordDaily(streak, dateKey) {
  const safe = { ...emptyStreak(), ...(streak || {}) };
  const history = Array.isArray(safe.history) ? safe.history : [];
  if (history.includes(dateKey)) return { ...safe, history: [...history] };
  const current = safe.lastDate === shiftDateKey(dateKey, -1) ? Number(safe.current || 0) + 1 : 1;
  return {
    lastDate: dateKey,
    current,
    best: Math.max(Number(safe.best || 0), current),
    history: [...history, dateKey],
  };
}

export function currentStreak(streak, dateKey) {
  if (!streak || !streak.lastDate) return 0;
  if (streak.lastDate === dateKey) return Number(streak.current || 0);
  if (streak.lastDate === shiftDateKey(dateKey, -1)) return Number(streak.current || 0);
  return 0;
}

export function emptyState() {
  return { version: 1, puzzles: {}, streak: emptyStreak(), daily: { date: null, solved: false } };
}

export function sanitizeState(raw) {
  if (!raw || typeof raw !== "object") return emptyState();
  const base = emptyState();
  const puzzles = raw.puzzles && typeof raw.puzzles === "object" ? raw.puzzles : {};
  const safePuzzles = {};
  for (const [id, value] of Object.entries(puzzles)) {
    if (value && typeof value === "object") {
      safePuzzles[id] = { solvedAt: typeof value.solvedAt === "string" ? value.solvedAt : null };
    }
  }
  const streak = raw.streak && typeof raw.streak === "object" ? raw.streak : {};
  const history = Array.isArray(streak.history)
    ? streak.history.filter((item) => typeof item === "string").slice(-400)
    : [];
  const daily = raw.daily && typeof raw.daily === "object" ? raw.daily : base.daily;
  return {
    version: 1,
    puzzles: safePuzzles,
    streak: {
      lastDate: typeof streak.lastDate === "string" ? streak.lastDate : null,
      current: Number.isFinite(Number(streak.current)) ? Math.max(0, Number(streak.current)) : 0,
      best: Number.isFinite(Number(streak.best)) ? Math.max(0, Number(streak.best)) : 0,
      history,
    },
    daily: {
      date: typeof daily.date === "string" ? daily.date : null,
      solved: daily.solved === true,
    },
  };
}

export function solvePuzzle(state, puzzleId, dateKey) {
  const current = state.puzzles[puzzleId];
  if (current && current.solvedAt) return state;
  return { ...state, puzzles: { ...state.puzzles, [puzzleId]: { solvedAt: dateKey } } };
}

export function solveDaily(state, dateKey, puzzleId) {
  let next = solvePuzzle(state, puzzleId, dateKey);
  if (next.daily.date === dateKey && next.daily.solved) return next;
  return {
    ...next,
    daily: { date: dateKey, solved: true },
    streak: recordDaily(next.streak, dateKey),
  };
}
