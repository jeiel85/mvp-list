export const RATINGS = ['again', 'hard', 'good', 'easy'];
export const APP_VERSION = 1;
export const MAX_CARDS_PER_DECK = 100;
export const HISTORY_LIMIT = 5000;
export const BLANK = '_____';

const PARTICLES = [
  '에서는', '에서도', '으로는', '으로도', '에게는', '까지는', '부터는',
  '이라고', '에서', '으로', '에게', '까지', '부터', '처럼', '보다',
  '이나', '은', '는', '이', '가', '을', '를', '의', '에', '와', '과', '도', '만', '로',
].sort((a, b) => b.length - a.length);

const STOPWORDS = new Set([
  '있다', '하다', '된다', '이다', '아니다', '매우', '그리고', '하지만', '그래서', '또는',
  '및', '것은', '것을', '것이', '때문', '위해', '통해', '대한', '하는', '있는', '되는',
  '같은', '다른', '모든', '각각', '먼저', '다음', '그러나', '따라서', '예를', '들어',
  '한다', '된다', '가장', '많이', '조금', '매우', '어떤', '이런', '그런', '저런', '수',
  '등', '때', '중', '더', '잘', '것', '바', '및', '또',
  'the', 'and', 'of', 'to', 'in', 'is', 'are', 'that', 'this', 'with', 'for', 'as', 'by',
  'on', 'or', 'an', 'be', 'it', 'from', 'at', 'which', 'can', 'has', 'have', 'was', 'were',
  'its', 'their', 'into', 'than', 'then', 'when', 'where', 'how', 'why', 'not', 'but', 'if',
  'so', 'such', 'using', 'used', 'use', 'also', 'more', 'most', 'between', 'over', 'under',
  'each', 'other', 'these', 'those', 'they', 'them', 'we', 'you', 'your', 'our', 'a', 'i',
]);

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function todayStr(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function isDateStr(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

export function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function diffDays(from, to) {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86400000);
}

export function formatDateKo(dateStr) {
  if (!isDateStr(dateStr)) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  return `${y}년 ${m}월 ${d}일`;
}

export function splitSentences(text) {
  const normalized = String(text ?? '').replace(/\r\n?/g, '\n');
  const out = [];
  for (const rawLine of normalized.split('\n')) {
    const line = rawLine.replace(/^\s*(?:[-*•·]|\d+[.)])\s+/, '').trim();
    if (!line) continue;
    for (const part of line.split(/(?<=[.!?。！？])\s+/)) {
      const sentence = part.replace(/\s+/g, ' ').trim();
      if (sentence.length >= 6 && /[A-Za-z가-힣]/.test(sentence)) out.push(sentence);
    }
  }
  return out;
}

function stripParticle(token) {
  if (!/^[가-힣]+$/.test(token)) return token;
  for (const p of PARTICLES) {
    if (token.length - p.length >= 2 && token.endsWith(p)) return token.slice(0, -p.length);
  }
  return token;
}

export function pickKeyTerm(sentence) {
  const re = /[A-Za-z][A-Za-z0-9'-]*|[가-힣]+|[0-9]+(?:\.[0-9]+)?/g;
  const tokens = [];
  let match;
  while ((match = re.exec(sentence))) {
    const raw = match[0];
    const term = stripParticle(raw);
    if (term.length < 2) continue;
    if (/^[0-9]/.test(term)) continue;
    if (STOPWORDS.has(term.toLowerCase())) continue;
    tokens.push({ raw, term, index: match.index });
  }
  if (!tokens.length) return null;
  let best = null;
  let bestScore = -Infinity;
  tokens.forEach((token, i) => {
    const lower = token.term.toLowerCase();
    const occurrences = tokens.filter((t) => t.term.toLowerCase() === lower).length;
    let score = Math.min(token.term.length, 12);
    if (i === 0) score += 5;
    else if (i === 1) score += 2;
    if (/^[A-Z][A-Z0-9-]{1,}$/.test(token.term)) score += 2;
    score += occurrences * 2;
    if (token.term.length === 2) score -= 1;
    if (score > bestScore) {
      bestScore = score;
      best = token;
    }
  });
  return best;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function makeCloze(sentence, term) {
  if (!term) return sentence;
  if (/^[A-Za-z0-9]/.test(term)) {
    return sentence.replace(new RegExp(`\\b${escapeRegExp(term)}\\b`, 'gi'), BLANK);
  }
  return sentence.split(term).join(BLANK);
}

export function buildCards(text, { idPrefix = 'deck', today = todayStr(), nowIso = new Date().toISOString() } = {}) {
  const seen = new Set();
  const cards = [];
  for (const sentence of splitSentences(text)) {
    if (cards.length >= MAX_CARDS_PER_DECK) break;
    const key = sentence.toLowerCase();
    if (seen.has(key)) continue;
    const picked = pickKeyTerm(sentence);
    if (!picked) continue;
    const prompt = makeCloze(sentence, picked.term);
    if (prompt === sentence) continue;
    seen.add(key);
    cards.push({
      id: `${idPrefix}-c${cards.length + 1}`,
      prompt,
      answer: picked.term,
      source: sentence,
      due: today,
      interval: 0,
      reps: 0,
      lapses: 0,
      createdAt: nowIso,
      lastReviewedAt: null,
      lastRating: null,
    });
  }
  return cards;
}

export function createDeck({ title, text, id, now = new Date() }) {
  const today = todayStr(now);
  const nowIso = now.toISOString();
  const cards = buildCards(text, { idPrefix: id, today, nowIso });
  if (!cards.length) {
    return {
      ok: false,
      error: '카드로 만들 수 있는 문장이 없습니다. 한 줄에 한 문장씩, 핵심 낱말이 들어간 문장을 적어 주세요.',
    };
  }
  const cleanTitle = String(title ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
  return {
    ok: true,
    deck: {
      id,
      title: cleanTitle || `오늘의 노트 ${today}`,
      createdAt: nowIso,
      sourceText: String(text ?? '').slice(0, 20000),
      cards,
    },
  };
}

export function isNewCard(card) {
  return !card.lastReviewedAt;
}

export function findCard(decks, cardId) {
  for (const deck of decks) {
    const card = deck.cards.find((c) => c.id === cardId);
    if (card) return { deck, card };
  }
  return null;
}

export function getDueCards(cards, today) {
  return cards
    .filter((card) => !isDateStr(card.due) || card.due <= today)
    .slice()
    .sort((a, b) => String(a.due).localeCompare(String(b.due)));
}

export function nextDueDate(cards, today) {
  const future = cards
    .map((card) => card.due)
    .filter((due) => isDateStr(due) && due > today)
    .sort();
  return future[0] || null;
}

export function scheduleCard(card, rating, today) {
  if (!RATINGS.includes(rating)) throw new Error(`알 수 없는 평가: ${rating}`);
  const prevInterval = Math.max(0, Math.floor(Number(card.interval) || 0));
  const prevReps = Math.max(0, Math.floor(Number(card.reps) || 0));
  let interval;
  let reps;
  let lapses = Math.max(0, Math.floor(Number(card.lapses) || 0));
  if (rating === 'again') {
    interval = 0;
    reps = 0;
    lapses += 1;
  } else if (rating === 'hard') {
    interval = prevInterval < 1 ? 1 : Math.max(1, Math.round(prevInterval * 1.2));
    reps = prevReps + 1;
  } else if (rating === 'good') {
    interval = prevInterval < 1 ? 1 : Math.max(prevInterval + 1, Math.round(prevInterval * 2.2));
    reps = prevReps + 1;
  } else {
    interval = prevInterval < 1 ? 4 : Math.max(prevInterval + 2, Math.round(prevInterval * 3));
    reps = prevReps + 1;
  }
  return {
    ...card,
    interval,
    reps,
    lapses,
    due: addDays(today, interval),
    lastReviewedAt: today,
    lastRating: rating,
  };
}

export function intervalLabel(card, rating, today) {
  const next = scheduleCard(card, rating, today);
  return next.interval === 0 ? '오늘 다시' : `${next.interval}일 후`;
}

export function computeStreak(history, today) {
  const days = new Set(history.map((h) => h && h.date).filter(isDateStr));
  let cursor = days.has(today) ? today : addDays(today, -1);
  let current = 0;
  while (days.has(cursor)) {
    current += 1;
    cursor = addDays(cursor, -1);
  }
  const sorted = [...days].sort();
  let best = 0;
  let run = 0;
  let prev = null;
  for (const day of sorted) {
    run = prev && diffDays(prev, day) === 1 ? run + 1 : 1;
    if (run > best) best = run;
    prev = day;
  }
  return { current, best, activeDays: days.size, reviewedToday: days.has(today) };
}

export function dailyCounts(history, today, days = 7) {
  const counts = new Map();
  for (let i = days - 1; i >= 0; i -= 1) counts.set(addDays(today, -i), 0);
  for (const entry of history) {
    if (entry && counts.has(entry.date)) counts.set(entry.date, counts.get(entry.date) + 1);
  }
  return [...counts.entries()].map(([date, count]) => ({ date, count }));
}

export function ratingCounts(history) {
  const counts = { again: 0, hard: 0, good: 0, easy: 0 };
  for (const entry of history) {
    if (entry && RATINGS.includes(entry.rating)) counts[entry.rating] += 1;
  }
  return counts;
}

function toNonNegInt(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

function sanitizeHistory(raw, today) {
  return raw.map((entry) => {
    if (!entry || typeof entry !== 'object') return null;
    if (!RATINGS.includes(entry.rating)) return null;
    let date = isDateStr(entry.date) ? entry.date : null;
    if (!date && typeof entry.at === 'string' && isDateStr(entry.at.slice(0, 10))) {
      date = entry.at.slice(0, 10);
    }
    if (!date) return null;
    return {
      date,
      at: typeof entry.at === 'string' ? entry.at : `${date}T00:00:00.000Z`,
      deckId: typeof entry.deckId === 'string' ? entry.deckId : '',
      cardId: typeof entry.cardId === 'string' ? entry.cardId : '',
      rating: entry.rating,
      mode: entry.mode === 'teach' ? 'teach' : 'recall',
      answer: typeof entry.answer === 'string' ? entry.answer.slice(0, 100) : '',
      prompt: typeof entry.prompt === 'string' ? entry.prompt.slice(0, 300) : '',
      explanation: typeof entry.explanation === 'string' ? entry.explanation.slice(0, 1000) : '',
    };
  }).filter(Boolean).slice(-HISTORY_LIMIT);
}

function sanitizeCard(raw, deckId, index, today, nowIso) {
  if (!raw || typeof raw !== 'object') return null;
  const prompt = typeof raw.prompt === 'string' ? raw.prompt.trim() : '';
  const answer = typeof raw.answer === 'string' ? raw.answer.trim() : '';
  if (!prompt || !answer) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `${deckId}-c${index + 1}`,
    prompt: prompt.slice(0, 600),
    answer: answer.slice(0, 100),
    source: typeof raw.source === 'string' ? raw.source.slice(0, 600) : prompt,
    due: isDateStr(raw.due) ? raw.due : today,
    interval: toNonNegInt(raw.interval),
    reps: toNonNegInt(raw.reps),
    lapses: toNonNegInt(raw.lapses),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : nowIso,
    lastReviewedAt: typeof raw.lastReviewedAt === 'string' ? raw.lastReviewedAt : null,
    lastRating: RATINGS.includes(raw.lastRating) ? raw.lastRating : null,
  };
}

export function validateImport(data, today = todayStr(), nowIso = new Date().toISOString()) {
  let decksRaw;
  let historyRaw = [];
  if (Array.isArray(data)) {
    decksRaw = data;
  } else if (data && typeof data === 'object' && Array.isArray(data.decks)) {
    decksRaw = data.decks;
    historyRaw = Array.isArray(data.history) ? data.history : [];
  } else {
    return { ok: false, error: 'JSON에서 카드 묶음(decks) 목록을 찾을 수 없습니다.' };
  }
  const decks = [];
  decksRaw.forEach((rawDeck, i) => {
    if (!rawDeck || typeof rawDeck !== 'object' || !Array.isArray(rawDeck.cards)) return;
    const id = typeof rawDeck.id === 'string' && rawDeck.id ? rawDeck.id : `imported-${i + 1}`;
    const cards = rawDeck.cards
      .map((card, j) => sanitizeCard(card, id, j, today, nowIso))
      .filter(Boolean);
    if (!cards.length) return;
    const title = typeof rawDeck.title === 'string' && rawDeck.title.trim()
      ? rawDeck.title.trim().slice(0, 60)
      : '가져온 카드 묶음';
    decks.push({
      id,
      title,
      createdAt: typeof rawDeck.createdAt === 'string' ? rawDeck.createdAt : nowIso,
      sourceText: typeof rawDeck.sourceText === 'string' ? rawDeck.sourceText.slice(0, 20000) : '',
      cards,
    });
  });
  if (!decks.length) {
    return { ok: false, error: '가져올 수 있는 카드가 없습니다. prompt와 answer가 있는 카드가 필요합니다.' };
  }
  return { ok: true, decks, history: sanitizeHistory(historyRaw, today) };
}

export function parseImport(text, today = todayStr(), nowIso = new Date().toISOString()) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'JSON을 읽을 수 없습니다. 파일 내용이 올바른 JSON인지 확인해 주세요.' };
  }
  return validateImport(data, today, nowIso);
}

export function exportState(state, nowIso = new Date().toISOString()) {
  return JSON.stringify({
    app: 'recall-teachback-coach',
    version: APP_VERSION,
    exportedAt: nowIso,
    decks: state.decks,
    history: state.history.slice(-HISTORY_LIMIT),
  }, null, 2);
}

export function defaultId(prefix = 'id') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function mergeImport(state, imported, makeId = defaultId) {
  const usedDeckIds = new Set(state.decks.map((d) => d.id));
  const idMap = new Map();
  let remapped = 0;
  const addedDecks = imported.decks.map((deck) => {
    if (!usedDeckIds.has(deck.id)) {
      usedDeckIds.add(deck.id);
      idMap.set(deck.id, deck.id);
      return deck;
    }
    const newId = makeId('deck');
    usedDeckIds.add(newId);
    idMap.set(deck.id, newId);
    remapped += 1;
    return {
      ...deck,
      id: newId,
      cards: deck.cards.map((card, i) => ({ ...card, id: `${newId}-c${i + 1}` })),
    };
  });
  const importedHistory = imported.history.map((entry) => ({
    ...entry,
    deckId: idMap.get(entry.deckId) || entry.deckId,
  }));
  return {
    decks: [...state.decks, ...addedDecks],
    history: [...state.history, ...importedHistory].slice(-HISTORY_LIMIT),
    addedDecks: addedDecks.length,
    remapped,
  };
}
