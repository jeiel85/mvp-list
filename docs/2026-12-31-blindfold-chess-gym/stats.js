export const STATS_KEY = 'blindfold-chess-gym-stats-v1';
const WEEKDAYS_KO = ['일', '월', '화', '수', '목', '금', '토'];

export function dateKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function defaultStats() {
  return { days: {}, history: [], totalAttempts: 0, totalCorrect: 0 };
}

function sanitizeDay(day) {
  return {
    attempts: Math.max(0, Number(day && day.attempts) || 0),
    correct: Math.max(0, Number(day && day.correct) || 0),
    sessions: Math.max(0, Number(day && day.sessions) || 0),
  };
}

function sanitizeSession(item) {
  if (!item || typeof item !== 'object') return null;
  const date = new Date(item.date);
  if (Number.isNaN(date.getTime())) return null;
  return {
    date: date.toISOString(),
    mode: item.mode === 'replay' ? 'replay' : 'play',
    title: String(item.title || '훈련'),
    detail: String(item.detail || ''),
    result: String(item.result || ''),
    moves: Math.max(0, Number(item.moves) || 0),
    accuracy: item.accuracy === null || item.accuracy === undefined ? null : Math.max(0, Math.min(100, Math.round(Number(item.accuracy) || 0))),
  };
}

export function normalizeStats(raw) {
  const base = defaultStats();
  if (!raw || typeof raw !== 'object') return base;
  const days = {};
  if (raw.days && typeof raw.days === 'object') {
    for (const [key, value] of Object.entries(raw.days)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(key)) days[key] = sanitizeDay(value);
    }
  }
  const history = Array.isArray(raw.history)
    ? raw.history.map(sanitizeSession).filter(Boolean).slice(0, 30)
    : [];
  return {
    days,
    history,
    totalAttempts: Math.max(0, Number(raw.totalAttempts) || 0),
    totalCorrect: Math.max(0, Math.min(Number(raw.totalAttempts) || 0, Number(raw.totalCorrect) || 0)),
  };
}

export function recordAttempt(stats, date, correct) {
  const key = dateKey(date);
  const prev = sanitizeDay(stats.days[key]);
  const nextDay = {
    ...prev,
    attempts: prev.attempts + 1,
    correct: prev.correct + (correct ? 1 : 0),
  };
  return {
    ...stats,
    days: { ...stats.days, [key]: nextDay },
    totalAttempts: stats.totalAttempts + 1,
    totalCorrect: stats.totalCorrect + (correct ? 1 : 0),
  };
}

export function recordSession(stats, date, session) {
  const d = date instanceof Date ? date : new Date(date);
  const key = dateKey(d);
  const prev = sanitizeDay(stats.days[key]);
  const entry = sanitizeSession({
    ...session,
    date: d.toISOString(),
    accuracy: session.accuracy === undefined ? null : session.accuracy,
  });
  const history = entry ? [entry, ...stats.history].slice(0, 30) : stats.history;
  return {
    ...stats,
    days: { ...stats.days, [key]: { ...prev, sessions: prev.sessions + 1 } },
    history,
  };
}

export function accuracyPercent(stats) {
  if (!stats || !stats.totalAttempts) return null;
  return Math.round((stats.totalCorrect / stats.totalAttempts) * 100);
}

export function computeStreak(stats, today = new Date()) {
  const isActive = (key) => {
    const day = stats.days[key];
    return Boolean(day && (day.attempts > 0 || day.sessions > 0));
  };
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!isActive(dateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!isActive(dateKey(cursor))) return 0;
  }
  let streak = 0;
  while (isActive(dateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function recentDays(stats, today = new Date(), count = 7) {
  const result = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    d.setDate(d.getDate() - i);
    const key = dateKey(d);
    const day = sanitizeDay(stats.days[key]);
    result.push({
      key,
      label: WEEKDAYS_KO[d.getDay()],
      dayNumber: d.getDate(),
      active: day.attempts > 0 || day.sessions > 0,
      attempts: day.attempts,
      correct: day.correct,
      isToday: i === 0,
    });
  }
  return result;
}

export function formatSessionDate(isoString) {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}.${dd} ${hh}:${mi}`;
}
