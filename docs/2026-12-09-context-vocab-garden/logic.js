const WORD_PATTERN = "[\\p{L}\\p{N}][\\p{L}\\p{N}'’\\-]*";

export const MAX_BOX = 5;
export const BOX_INTERVALS = { 1: 0, 2: 1, 3: 2, 4: 4, 5: 8 };
export const MAX_TEXT_LENGTH = 20000;
export const MAX_MEANING_LENGTH = 200;

export function todayISO(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysISO(dateISO, days) {
  const [y, m, d] = String(dateISO).split("-").map(Number);
  if (!y || !m || !d) throw new Error("날짜 형식이 올바르지 않아요.");
  const dt = new Date(Date.UTC(y, m - 1, d + Number(days || 0)));
  return dt.toISOString().slice(0, 10);
}

export function formatDateKo(dateISO) {
  const [y, m, d] = String(dateISO).split("-").map(Number);
  if (!y || !m || !d) return String(dateISO || "");
  return `${y}. ${m}. ${d}.`;
}

export function normalizeWord(word) {
  return String(word ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
}

export function wordKey(word) {
  return normalizeWord(word).toLocaleLowerCase();
}

function endsWithAbbreviation(text) {
  return (
    /(?:\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|Inc|Ltd|Co|vs|etc)|\b(?:U\.S|U\.K|E\.U|e\.g|i\.e|a\.m|p\.m))\.$/i.test(
      text
    ) || /^(?:[A-Z]\.\s*)+$/.test(text)
  );
}

const DOTTED_TOKENS = ["U.S.A.", "U.S.", "U.K.", "E.U.", "e.g.", "i.e.", "a.m.", "p.m."];

export function splitSentences(paragraph) {
  let clean = String(paragraph ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  for (const token of DOTTED_TOKENS) {
    const re = new RegExp(
      `(?<![\\p{L}\\p{N}])${escapeRegExp(token)}(?![\\p{L}\\p{N}])`,
      "giu"
    );
    clean = clean.replace(re, (match) => match.replace(/\./g, "\u0000"));
  }
  clean = clean.replace(/(\d)\.(\d)/g, "$1\u0000$2");
  const parts = clean.match(/[^.!?。！？]+[.!?。！？]+[”"'’)\]]*|[^.!?。！？]+$/g) || [clean];
  const sentences = [];
  for (const part of parts) {
    const sentence = part.replace(/\u0000/g, ".").trim();
    if (!sentence) continue;
    if (sentences.length && endsWithAbbreviation(sentences[sentences.length - 1])) {
      sentences[sentences.length - 1] += ` ${sentence}`;
    } else {
      sentences.push(sentence);
    }
  }
  return sentences;
}

export function parseArticle(text) {
  return String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => splitSentences(p))
    .filter((sentences) => sentences.length > 0)
    .map((sentences) => ({ sentences }));
}

export function tokenizeSentence(sentence) {
  const src = String(sentence ?? "");
  const re = new RegExp(WORD_PATTERN, "gu");
  const tokens = [];
  let last = 0;
  let match;
  while ((match = re.exec(src)) !== null) {
    if (match.index > last) {
      tokens.push({ text: src.slice(last, match.index), isWord: false });
    }
    tokens.push({ text: match[0], isWord: true });
    last = match.index + match[0].length;
  }
  if (last < src.length) {
    tokens.push({ text: src.slice(last), isWord: false });
  }
  return tokens;
}

export function validateArticleText(text) {
  const clean = String(text ?? "").trim();
  if (!clean) return "글을 붙여넣어 주세요.";
  if (clean.length > MAX_TEXT_LENGTH) {
    return `글이 너무 길어요. ${MAX_TEXT_LENGTH.toLocaleString()}자 이하로 나눠 주세요.`;
  }
  if (parseArticle(clean).length === 0) return "읽을 수 있는 문장이 없어요. 글을 확인해 주세요.";
  return "";
}

export function validateMeaning(meaning) {
  const value = String(meaning ?? "");
  if (value.length > MAX_MEANING_LENGTH) {
    return `뜻은 ${MAX_MEANING_LENGTH}자 이하로 적어 주세요.`;
  }
  return "";
}

export function createCard({ word, sentence, meaning = "", id, now = new Date() }) {
  const cleanWord = normalizeWord(word);
  if (!cleanWord) throw new Error("단어가 비어 있어요.");
  const cleanSentence = String(sentence ?? "").replace(/\s+/g, " ").trim();
  if (!cleanSentence) throw new Error("문장이 비어 있어요.");
  const day = todayISO(now);
  return {
    id: id || `card-${day}-${cleanWord.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-")}`,
    word: cleanWord,
    key: wordKey(cleanWord),
    sentence: cleanSentence,
    meaning: String(meaning ?? "").trim().slice(0, MAX_MEANING_LENGTH),
    added: day,
    box: 1,
    due: day,
  };
}

export function findCardByWord(cards, word) {
  const key = wordKey(word);
  return (Array.isArray(cards) ? cards : []).find((card) => card.key === key) || null;
}

export function findCardById(cards, id) {
  return (Array.isArray(cards) ? cards : []).find((card) => card.id === id) || null;
}

export function updateMeaning(cards, id, meaning) {
  const clean = String(meaning ?? "").trim().slice(0, MAX_MEANING_LENGTH);
  return (Array.isArray(cards) ? cards : []).map((card) =>
    card.id === id ? { ...card, meaning: clean } : card
  );
}

export function deleteCard(cards, id) {
  return (Array.isArray(cards) ? cards : []).filter((card) => card.id !== id);
}

export function isDue(card, today = todayISO()) {
  return Boolean(card && String(card.due) <= String(today));
}

export function dueCards(cards, today = todayISO()) {
  return (Array.isArray(cards) ? cards : [])
    .filter((card) => isDue(card, today))
    .sort(
      (a, b) =>
        String(a.due).localeCompare(String(b.due)) ||
        String(a.added).localeCompare(String(b.added)) ||
        String(a.word).localeCompare(String(b.word))
    );
}

export function dueCount(cards, today = todayISO()) {
  return dueCards(cards, today).length;
}

export function nextDue(cards, today = todayISO()) {
  const future = (Array.isArray(cards) ? cards : [])
    .filter((card) => String(card.due) > String(today))
    .map((card) => card.due)
    .sort();
  return future[0] || null;
}

export function gradeCard(card, grade, today = todayISO()) {
  if (grade !== "again" && grade !== "good") {
    throw new Error("알 수 없는 평가예요.");
  }
  if (!card) throw new Error("단어를 찾을 수 없어요.");
  if (grade === "again") {
    return { ...card, box: 1, due: addDaysISO(today, 0) };
  }
  const box = Math.min(MAX_BOX, Math.max(1, Number(card.box) || 1) + 1);
  return { ...card, box, due: addDaysISO(today, BOX_INTERVALS[box]) };
}

export function filterCards(cards, query) {
  const q = String(query ?? "").trim().toLocaleLowerCase();
  const list = Array.isArray(cards) ? cards : [];
  if (!q) return list;
  return list.filter((card) =>
    [card.word, card.meaning, card.sentence].some((value) =>
      String(value ?? "").toLocaleLowerCase().includes(q)
    )
  );
}

export function escapeRegExp(value) {
  return String(value ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function makeCloze(sentence, word) {
  const src = String(sentence ?? "");
  const target = normalizeWord(word);
  if (!target) return { text: src, blanks: 0 };
  const re = new RegExp(
    `(?<![\\p{L}\\p{N}])${escapeRegExp(target)}(?![\\p{L}\\p{N}])`,
    "giu"
  );
  let blanks = 0;
  const text = src.replace(re, () => {
    blanks += 1;
    return "____";
  });
  return { text, blanks };
}

export function csvCell(value) {
  const text = value == null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCSV(cards) {
  const header = ["word", "meaning", "sentence", "added", "box", "due"];
  const rows = (Array.isArray(cards) ? cards : []).map((card) =>
    [card.word, card.meaning, card.sentence, card.added, card.box, card.due]
      .map(csvCell)
      .join(",")
  );
  return [header.join(","), ...rows].join("\r\n") + "\r\n";
}
