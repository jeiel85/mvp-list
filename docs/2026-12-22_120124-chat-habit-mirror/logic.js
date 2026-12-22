// 말버릇·리듬 분석 순수 함수 모음. 브라우저와 node:test에서 함께 사용한다.
import { extractSenders, guessMe, yearsOf, formatHour, formatGap, formatNumber } from "./parser.js";

const STOP = new Set([
  "그리고", "그래서", "그러나", "하지만", "그런데", "근데", "그냥", "이거", "그거", "저거", "우리",
  "내가", "니가", "네가", "제가", "저는", "the", "and", "you", "that", "this", "for", "with",
  "have", "just", "like", "not", "are", "was", "but", "yeah", "okay", "lol",
]);
const PARTICLE = ["이에요", "예요", "이었어", "였어", "에서", "으로", "한테", "까지", "부터", "처럼", "보다", "은", "는", "이", "가", "을", "를", "에", "의", "도", "와", "과", "요"];
const DAY_SHORT = ["일", "월", "화", "수", "목", "금", "토"];
const EMOJI_RE = /\p{Extended_Pictographic}/gu;

export function tokenize(text, minLen = 2) {
  const out = [];
  const matches = String(text || "").match(/[가-힣]+|[A-Za-z]+/g) || [];
  for (const raw of matches) {
    let w = raw;
    if (/[가-힣]/.test(w)) {
      for (const p of PARTICLE) {
        if (w.length - p.length >= 2 && w.endsWith(p)) { w = w.slice(0, -p.length); break; }
      }
    } else {
      w = w.toLowerCase();
    }
    if (w.length < minLen || STOP.has(w)) continue;
    out.push(w);
  }
  return out;
}

function sortCounts(map, min) {
  return [...map.entries()]
    .filter(([, c]) => c >= min)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([word, count]) => ({ word, count }));
}

export function wordStats(texts) {
  const wc = new Map();
  const pc = new Map();
  for (const t of texts) {
    for (const w of tokenize(t)) wc.set(w, (wc.get(w) || 0) + 1);
    const toks = tokenize(t, 1);
    for (let i = 0; i < toks.length - 1; i++) {
      const key = toks[i] + " " + toks[i + 1];
      pc.set(key, (pc.get(key) || 0) + 1);
    }
  }
  return { words: sortCounts(wc, 1).slice(0, 12), phrases: sortCounts(pc, 2).slice(0, 6) };
}

export function emojiStats(texts) {
  const map = new Map();
  let total = 0;
  for (const t of texts) {
    for (const e of String(t || "").match(EMOJI_RE) || []) {
      map.set(e, (map.get(e) || 0) + 1);
      total++;
    }
  }
  return { total, top: sortCounts(map, 1).slice(0, 6).map(({ word, count }) => ({ emoji: word, count })) };
}

const HABITS = [
  { key: "kk", label: "ㅋㅋ 웃음", re: /ㅋ/, runRe: /ㅋ+/g },
  { key: "hh", label: "ㅎㅎ / ㅎㅎㅎ", re: /ㅎㅎ/, runRe: /ㅎ{2,}/g },
  { key: "q", label: "물음표 (?)", re: /[?？]/g, runRe: /[?？]/g },
  { key: "ex", label: "느낌표 (!)", re: /[!！]/g, runRe: /[!！]/g },
  { key: "wave", label: "물결 (~)", re: /[~～]/, runRe: /[~～]/g },
  { key: "dots", label: "말줄임 (...)", re: /\.{2,}|…/, runRe: /\.{2,}|…/g },
];

function habitStats(texts) {
  const n = texts.length || 1;
  const out = HABITS.map((h) => {
    let msgs = 0;
    let runs = 0;
    for (const t of texts) {
      const s = String(t || "");
      if (h.re.test(s)) msgs++;
      h.re.lastIndex = 0;
      runs += (s.match(h.runRe) || []).length;
    }
    return { key: h.key, label: h.label, msgs, runs, rate: Math.round((msgs / n) * 1000) / 10 };
  });
  const emoji = emojiStats(texts);
  out.push({ key: "emoji", label: "이모지", msgs: texts.filter((t) => { EMOJI_RE.lastIndex = 0; return EMOJI_RE.test(String(t || "")); }).length, runs: emoji.total, rate: 0 });
  const last = out[out.length - 1];
  last.rate = Math.round((last.msgs / n) * 1000) / 10;
  return out;
}

export function dateLabel(ts) {
  if (!Number.isFinite(ts)) return "";
  const d = new Date(ts);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`;
}

function dayKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export function analyze(messages, opts = {}) {
  const all = Array.isArray(messages) ? messages : [];
  const year = opts.year == null || opts.year === "all" ? "all" : String(opts.year);
  const years = yearsOf(all);
  let list = all;
  if (year !== "all") list = all.filter((m) => Number.isFinite(m.ts) && new Date(m.ts).getFullYear() === Number(year));
  const me = String(opts.me || "").trim() || guessMe(list) || guessMe(all);
  const mine = list.filter((m) => m.sender === me);
  const mineTimed = mine.filter((m) => Number.isFinite(m.ts)).sort((a, b) => a.ts - b.ts);
  const texts = mine.map((m) => String(m.text || ""));

  const hourCounts = new Array(24).fill(0);
  const weekdayCounts = new Array(7).fill(0);
  const matrix = Array.from({ length: 7 }, () => new Array(24).fill(0));
  const activeDays = new Set();
  for (const m of mineTimed) {
    const d = new Date(m.ts);
    const h = d.getHours();
    const w = d.getDay();
    hourCounts[h]++;
    weekdayCounts[w]++;
    matrix[w][h]++;
    activeDays.add(dayKey(m.ts));
  }
  const argmax = (arr) => arr.reduce((best, v, i) => (v > arr[best] ? i : best), 0);
  const timedCount = mineTimed.length;
  const topHour = timedCount ? argmax(hourCounts) : null;
  const topWeekday = timedCount ? argmax(weekdayCounts) : null;
  const nightCount = mineTimed.filter((m) => { const h = new Date(m.ts).getHours(); return h >= 22 || h < 5; }).length;

  const charCount = texts.reduce((s, t) => s + t.length, 0);
  const ws = wordStats(texts);
  const emo = emojiStats(texts);
  const habits = habitStats(texts);

  let longestMessage = null;
  for (const m of mine) {
    if (!longestMessage || String(m.text).length > String(longestMessage.text).length) longestMessage = m;
  }
  let longestSilence = null;
  for (let i = 1; i < mineTimed.length; i++) {
    const gap = mineTimed[i].ts - mineTimed[i - 1].ts;
    if (gap > 0 && (!longestSilence || gap > longestSilence.ms)) {
      longestSilence = {
        ms: gap, fromTs: mineTimed[i - 1].ts, toTs: mineTimed[i].ts,
        fromDate: dateLabel(mineTimed[i - 1].ts), toDate: dateLabel(mineTimed[i].ts),
        prevText: mineTimed[i - 1].text, nextText: mineTimed[i].text,
      };
    }
  }

  const result = {
    year, years, me, allCount: list.length, myCount: mine.length, otherCount: list.length - mine.length,
    hasData: mine.length > 0, hasTime: timedCount > 0, timedCount,
    spanStart: timedCount ? mineTimed[0].ts : null, spanEnd: timedCount ? mineTimed[timedCount - 1].ts : null,
    activeDays: activeDays.size, charCount, avgLen: mine.length ? Math.round(charCount / mine.length) : 0,
    hourCounts, weekdayCounts, matrix, topHour, topWeekday,
    nightRatio: timedCount ? Math.round((nightCount / timedCount) * 1000) / 10 : 0,
    words: ws.words, phrases: ws.phrases, topWord: ws.words[0] || null,
    emojis: emo.top, emojiTotal: emo.total, topEmoji: emo.top[0] || null,
    habits, longestMessage, longestSilence,
    senders: extractSenders(list).slice(0, 8),
    dayShort: DAY_SHORT,
  };
  result.insights = buildInsights(result);
  return result;
}

export function buildInsights(a) {
  if (!a || !a.hasData) return ["아직 분석할 메시지가 없어요. 대화를 불러오면 이야기가 시작됩니다."];
  const out = [];
  if (a.topWord) out.push(`가장 많이 쓴 단어는 ‘${a.topWord.word}’ (${formatNumber(a.topWord.count)}번)이에요.`);
  if (a.hasTime) out.push(`가장 활발한 때는 ${DAY_SHORT[a.topWeekday]}요일 ${formatHour(a.topHour)}이고, 밤 시간 메시지가 ${a.nightRatio}%예요.`);
  const kk = a.habits.find((h) => h.key === "kk");
  if (kk && kk.msgs > 0) out.push(`내 메시지의 ${kk.rate}%에서 ㅋㅋ를 썼어요.`);
  else if (a.topEmoji) out.push(`가장 좋아하는 이모지는 ${a.topEmoji.emoji} (${formatNumber(a.topEmoji.count)}번)이에요.`);
  if (a.longestSilence && a.longestSilence.ms >= 86400000) out.push(`가장 오래 조용했던 때는 ${a.longestSilence.fromDate}부터 ${formatGap(a.longestSilence.ms)} 동안이에요.`);
  return out;
}

export function periodStats(list, me, label) {
  const mine = (list || []).filter((m) => m.sender === me);
  const timed = mine.filter((m) => Number.isFinite(m.ts)).sort((a, b) => a.ts - b.ts);
  const count = mine.length;
  const texts = mine.map((m) => String(m.text || ""));
  const chars = texts.reduce((s, t) => s + t.length, 0);
  const emojiMsgs = texts.filter((t) => { EMOJI_RE.lastIndex = 0; return EMOJI_RE.test(t); }).length;
  const laughs = texts.filter((t) => /ㅋ/.test(t)).length;
  const night = timed.filter((m) => { const h = new Date(m.ts).getHours(); return h >= 22 || h < 5; }).length;
  const spanMs = timed.length ? timed[timed.length - 1].ts - timed[0].ts : 0;
  const weeks = Math.max(1, spanMs / (7 * 86400000));
  const r1 = (x) => Math.round(x * 10) / 10;
  return {
    label, count, timedCount: timed.length,
    avgLen: count ? Math.round(chars / count) : 0,
    perWeek: r1(count / weeks),
    emojiRate: count ? r1((emojiMsgs / count) * 100) : 0,
    laughRate: count ? r1((laughs / count) * 100) : 0,
    nightRate: timed.length ? r1((night / timed.length) * 100) : 0,
    startTs: timed.length ? timed[0].ts : null, endTs: timed.length ? timed[timed.length - 1].ts : null,
  };
}

function pct(from, to) {
  if (!from) return to ? null : 0;
  return Math.round(((to - from) / from) * 100);
}

export function comparePeriods(messages, opts = {}) {
  const all = Array.isArray(messages) ? messages : [];
  const me = String(opts.me || "").trim() || guessMe(all);
  const mineTimed = all.filter((m) => m.sender === me && Number.isFinite(m.ts)).sort((a, b) => a.ts - b.ts);
  const years = [...new Set(mineTimed.map((m) => new Date(m.ts).getFullYear()))].sort();
  let a = null, b = null, mode = "halves";
  if (years.length >= 2) {
    const baseYear = years[0];
    const curYear = opts.year && opts.year !== "all" ? Number(opts.year) : years[years.length - 1];
    if (curYear !== baseYear) {
      mode = "years";
      a = periodStats(mineTimed.filter((m) => new Date(m.ts).getFullYear() === baseYear), me, `${baseYear}년`);
      b = periodStats(mineTimed.filter((m) => new Date(m.ts).getFullYear() === curYear), me, `${curYear}년`);
    }
  }
  if (!a || !b) {
    const yr = opts.year && opts.year !== "all" ? Number(opts.year) : years[years.length - 1];
    const target = years.length ? mineTimed.filter((m) => new Date(m.ts).getFullYear() === yr) : [];
    if (target.length < 6) {
      const mineAll = all.filter((m) => m.sender === me).length;
      const reason = mineAll >= 6 && mineTimed.length < 6
        ? "날짜·시간 정보가 있는 메시지가 부족해 그때와 지금을 나눌 수 없어요."
        : "비교할 메시지가 부족해요. 메시지가 6개 이상이면 그때와 지금을 비교해 드려요.";
      return { ok: false, reason };
    }
    const half = Math.floor(target.length / 2);
    a = periodStats(target.slice(0, half), me, "앞부분");
    b = periodStats(target.slice(half), me, "뒷부분");
  }
  if (a.count < 3 || b.count < 3) return { ok: false, reason: "두 기간 모두 메시지가 3개 이상이어야 비교할 수 있어요." };
  return {
    ok: true, mode, a, b,
    deltas: {
      countPct: pct(a.count, b.count), perWeekPct: pct(a.perWeek, b.perWeek),
      avgLenPct: pct(a.avgLen, b.avgLen),
      emojiDiff: Math.round((b.emojiRate - a.emojiRate) * 10) / 10,
      laughDiff: Math.round((b.laughRate - a.laughRate) * 10) / 10,
      nightDiff: Math.round((b.nightRate - a.nightRate) * 10) / 10,
    },
  };
}

export function buildCardText(a) {
  if (!a || !a.hasData) return "";
  const title = a.year === "all" ? "말버릇 거울 결산" : `${a.year}년 말버릇 결산`;
  const lines = [`[${title}]`, `${a.me}의 메시지 ${formatNumber(a.myCount)}개${a.hasTime ? ` · 활동한 날 ${formatNumber(a.activeDays)}일` : ""} · 평균 ${a.avgLen}자`];
  if (a.topWord) lines.push(`가장 많이 쓴 단어: ${a.topWord.word} (${formatNumber(a.topWord.count)}번)`);
  if (a.hasTime) lines.push(`활발한 시간: ${DAY_SHORT[a.topWeekday]}요일 ${formatHour(a.topHour)} · 밤 메시지 ${a.nightRatio}%`);
  const kk = a.habits.find((h) => h.key === "kk");
  if (kk) lines.push(`ㅋㅋ 습관: 메시지의 ${kk.rate}%`);
  if (a.topEmoji) lines.push(`최애 이모지: ${a.topEmoji.emoji} (${formatNumber(a.topEmoji.count)}번)`);
  if (a.longestSilence) lines.push(`가장 긴 침묵: ${formatGap(a.longestSilence.ms)}`);
  lines.push("모든 분석은 내 브라우저 안에서만 이뤄졌어요.");
  return lines.join("\n");
}
