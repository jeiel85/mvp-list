export const DEFAULT_WPM = 150;
export const MIN_WPM = 80;
export const MAX_WPM = 300;
export const MIN_TARGET_SECONDS = 5;
export const MAX_TARGET_SECONDS = 3600;

export function splitParagraphs(text) {
  return String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .split(/\n[ \t]*\n+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

export function countWords(text) {
  const matches = String(text ?? "").match(/[\p{L}\p{N}]+(?:['’_-][\p{L}\p{N}]+)*/gu);
  return matches ? matches.length : 0;
}

export function clampWpm(wpm) {
  const n = Number(wpm);
  if (!Number.isFinite(n)) return DEFAULT_WPM;
  return Math.min(MAX_WPM, Math.max(MIN_WPM, n));
}

function normalizeWpm(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < MIN_WPM || n > MAX_WPM) return DEFAULT_WPM;
  return Math.round(n);
}

export function validateWpm(raw) {
  const text = String(raw ?? "").trim();
  const error = `말 속도는 ${MIN_WPM}~${MAX_WPM} 사이의 숫자로 입력해 주세요.`;
  if (!/^\d+$/.test(text)) return { ok: false, error };
  const wpm = Number(text);
  if (wpm < MIN_WPM || wpm > MAX_WPM) return { ok: false, error };
  return { ok: true, wpm };
}

export function parseTarget(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return { ok: true, seconds: null };
  const formatError = "목표 길이는 초(예: 60) 또는 분:초(예: 1:30) 형식으로 입력해 주세요.";
  const rangeError = `목표 길이는 ${MIN_TARGET_SECONDS}초~${MAX_TARGET_SECONDS / 60}분 사이로 입력해 주세요.`;
  let seconds = null;
  if (/^\d+$/.test(text)) {
    seconds = Number(text);
  } else if (/^\d{1,2}:\d{2}$/.test(text)) {
    const [minutes, secs] = text.split(":").map(Number);
    if (secs >= 60) return { ok: false, error: formatError };
    seconds = minutes * 60 + secs;
  } else {
    return { ok: false, error: formatError };
  }
  if (!Number.isFinite(seconds) || seconds < MIN_TARGET_SECONDS || seconds > MAX_TARGET_SECONDS) {
    return { ok: false, error: rangeError };
  }
  return { ok: true, seconds };
}

export function estimateScript(text, wpm = DEFAULT_WPM) {
  const safeWpm = clampWpm(wpm);
  const paragraphs = splitParagraphs(text);
  let cursor = 0;
  const items = paragraphs.map((paragraph, index) => {
    const words = countWords(paragraph);
    const chars = Array.from(paragraph.replace(/\s+/g, "")).length;
    const seconds = (words / safeWpm) * 60;
    const start = cursor;
    cursor += seconds;
    return { index, text: paragraph, words, chars, seconds, start, end: cursor };
  });
  return {
    wpm: safeWpm,
    paragraphs: items,
    totalWords: items.reduce((sum, item) => sum + item.words, 0),
    totalChars: items.reduce((sum, item) => sum + item.chars, 0),
    totalSeconds: cursor,
  };
}

export function planAgainstTarget(estimate, targetSeconds) {
  const count = estimate && Array.isArray(estimate.paragraphs) ? estimate.paragraphs.length : 0;
  const target = Number(targetSeconds);
  if (count === 0 || !Number.isFinite(target) || target <= 0) return null;
  const requiredWpm = estimate.totalSeconds > 0 ? (estimate.totalWords / target) * 60 : 0;
  const spareSeconds = target - estimate.totalSeconds;
  const fits = spareSeconds >= -1e-9;
  const equalShareSeconds = target / count;
  const flagged = fits
    ? []
    : estimate.paragraphs
        .filter((paragraph) => paragraph.seconds > equalShareSeconds + 1e-9)
        .map((paragraph) => paragraph.index);
  const allowedWords = Math.floor((target * estimate.wpm) / 60 + 1e-9);
  const wordsToCut = fits ? 0 : Math.max(1, estimate.totalWords - allowedWords);
  return {
    requiredWpm,
    spareSeconds,
    overSeconds: Math.max(0, -spareSeconds),
    fits,
    equalShareSeconds,
    flagged,
    wordsToCut,
  };
}

export function paceAdvice(requiredWpm) {
  if (!Number.isFinite(requiredWpm) || requiredWpm <= 0) return { level: "none", label: "" };
  if (requiredWpm > MAX_WPM) return { level: "hard", label: `분당 ${MAX_WPM}어절을 넘어요. 대본을 줄이는 걸 추천해요.` };
  if (requiredWpm > 180) return { level: "fast", label: "빠르지만 가능한 속도예요." };
  if (requiredWpm >= 110) return { level: "ok", label: "편하게 말할 수 있는 속도예요." };
  return { level: "slow", label: "여유롭게 천천히 말해도 돼요." };
}

export function formatClock(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatSeconds(seconds) {
  const value = Math.max(0, Number(seconds) || 0);
  return `${(Math.round(value * 10) / 10).toFixed(1)}초`;
}

export function speechRateForWpm(wpm) {
  const rate = clampWpm(wpm) / DEFAULT_WPM;
  return Math.round(Math.min(2, Math.max(0.5, rate)) * 100) / 100;
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildCueSheet({ title, script, wpm = DEFAULT_WPM, targetSeconds = null }) {
  const estimate = estimateScript(script, wpm);
  const plan = planAgainstTarget(estimate, targetSeconds);
  const safeTitle = String(title ?? "").trim() || "제목 없는 대본";
  const lines = [];
  lines.push("대본 속도 리허설 · 타임드 큐시트");
  lines.push(`제목: ${safeTitle}`);
  lines.push(`말 속도: 분당 ${estimate.wpm}어절 기준`);
  lines.push(`목표 길이: ${targetSeconds ? formatClock(targetSeconds) : "미설정"}`);
  lines.push(`예상 길이: ${formatClock(estimate.totalSeconds)} (${formatSeconds(estimate.totalSeconds)})`);
  if (plan) {
    lines.push(`필요 말 속도: 분당 ${Math.round(plan.requiredWpm)}어절`);
    lines.push(
      plan.fits
        ? `판정: 목표보다 ${formatSeconds(plan.spareSeconds)} 짧아요`
        : `판정: 목표보다 ${formatSeconds(plan.overSeconds)} 길어요 (${plan.wordsToCut}어절 줄이기)`
    );
  }
  lines.push(`분량: ${estimate.paragraphs.length}문단 · ${estimate.totalWords}어절`);
  lines.push("");
  lines.push("문단별 타임코드");
  lines.push("----------------");
  for (const paragraph of estimate.paragraphs) {
    const flag = plan && plan.flagged.includes(paragraph.index) ? " [길이 주의]" : "";
    lines.push(
      `[${paragraph.index + 1}] ${formatClock(paragraph.start)} – ${formatClock(paragraph.end)} · ${formatSeconds(
        paragraph.seconds
      )} · ${paragraph.words}어절${flag}`
    );
    lines.push(paragraph.text.replace(/\n/g, " "));
    lines.push("");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

export function makeCueFilename(title) {
  const base = String(title ?? "")
    .trim()
    .replace(/[\\/:*?"<>|]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return `${base || "script"}-cue-sheet.txt`;
}

function sanitizeTarget(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < MIN_TARGET_SECONDS || n > MAX_TARGET_SECONDS) return null;
  return Math.round(n);
}

export function sanitizeScripts(list, max = 30) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    if (typeof item.text !== "string" || !item.text.trim()) continue;
    out.push({
      id: typeof item.id === "string" && item.id ? item.id : `s-${out.length}`,
      title: typeof item.title === "string" && item.title.trim() ? item.title.trim().slice(0, 80) : "제목 없는 대본",
      text: item.text,
      wpm: normalizeWpm(item.wpm),
      targetSeconds: item.targetSeconds === null || item.targetSeconds === undefined ? null : sanitizeTarget(item.targetSeconds),
      savedAt: typeof item.savedAt === "string" ? item.savedAt : "",
    });
    if (out.length >= max) break;
  }
  return out;
}

export function sanitizePresets(list, max = 20) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const name = typeof item.name === "string" ? item.name.trim().slice(0, 40) : "";
    if (!name) continue;
    out.push({
      id: typeof item.id === "string" && item.id ? item.id : `p-${out.length}`,
      name,
      wpm: normalizeWpm(item.wpm),
      targetSeconds: item.targetSeconds === null || item.targetSeconds === undefined ? null : sanitizeTarget(item.targetSeconds),
    });
    if (out.length >= max) break;
  }
  return out;
}
