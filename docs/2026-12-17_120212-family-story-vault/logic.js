export const MAX_NOTE_LENGTH = 1000;
export const MAX_TAGS = 5;
export const MAX_TAG_LENGTH = 20;

export function formatDuration(ms) {
  const total = Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : 0;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const mm = hours > 0 ? String(minutes).padStart(2, "0") : String(minutes);
  const ss = String(seconds).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatKoreanDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "날짜 없음";
  return `${date.getFullYear()}. ${date.getMonth() + 1}. ${date.getDate()}.`;
}

export function parseTags(input) {
  const seen = new Set();
  const tags = [];
  for (const raw of String(input || "").split(/[,，\n]/)) {
    let tag = raw.trim().replace(/^#+/, "").trim();
    if (!tag) continue;
    tag = tag.slice(0, MAX_TAG_LENGTH);
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length >= MAX_TAGS) break;
  }
  return tags;
}

export function sanitizeFilename(name) {
  const cleaned = String(name || "")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^[.\-\s]+|[.\-\s]+$/g, "")
    .slice(0, 60)
    .replace(/[.\-\s]+$/g, "")
    .trim();
  return cleaned || "이야기";
}

export function extensionForMime(mime) {
  const value = String(mime || "").toLowerCase();
  if (value.includes("mp4")) return "m4a";
  if (value.includes("ogg")) return "ogg";
  if (value.includes("wav")) return "wav";
  return "webm";
}

export function questionStep(current, length, delta) {
  if (!Number.isInteger(length) || length <= 0) return 0;
  const start = Number.isInteger(current) ? current : 0;
  const step = Number.isInteger(delta) ? delta : 0;
  return ((start + step) % length + length) % length;
}

export function validateNote(note) {
  const value = String(note || "").trim();
  if (!value) {
    return { ok: false, value, message: "메모를 입력해 주세요." };
  }
  if (value.length < 2) {
    return { ok: false, value, message: "메모를 두 글자 이상 입력해 주세요." };
  }
  if (value.length > MAX_NOTE_LENGTH) {
    return { ok: false, value, message: `메모는 ${MAX_NOTE_LENGTH}자까지 저장됩니다.` };
  }
  return { ok: true, value, message: "" };
}

export function sortEntriesDesc(entries) {
  return [...(entries || [])].sort((a, b) => {
    const diff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    if (diff !== 0) return diff;
    return String(b.id).localeCompare(String(a.id));
  });
}

export function filterEntries(entries, query, themeId) {
  const needle = String(query || "").trim().toLowerCase();
  return sortEntriesDesc(entries).filter((entry) => {
    if (themeId && entry.themeId !== themeId) return false;
    if (!needle) return true;
    const haystack = [
      entry.questionText,
      entry.note,
      (entry.tags || []).join(" "),
      entry.themeLabel
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle);
  });
}

export function computeStats(entries) {
  const list = entries || [];
  return {
    count: list.length,
    withAudio: list.filter((entry) => Boolean(entry.audio)).length,
    totalMs: list.reduce((sum, entry) => sum + (Number(entry.durationMs) || 0), 0)
  };
}

export function answeredQuestionIds(entries) {
  return new Set(
    (entries || [])
      .filter((entry) => entry.questionId)
      .map((entry) => entry.questionId)
  );
}

export function buildMetadata(entries) {
  return {
    app: "이야기 보관소",
    version: 1,
    exportedAt: new Date().toISOString(),
    entries: sortEntriesDesc(entries).map((entry) => ({
      id: entry.id,
      themeId: entry.themeId,
      themeLabel: entry.themeLabel,
      questionId: entry.questionId,
      questionText: entry.questionText,
      createdAt: entry.createdAt,
      durationMs: entry.durationMs || 0,
      note: entry.note || "",
      tags: Array.isArray(entry.tags) ? [...entry.tags] : [],
      hasAudio: Boolean(entry.audio),
      audioMime: entry.audio ? entry.audio.type || "" : ""
    }))
  };
}

export function bookletEntries(entries, selectedIds) {
  const selected = new Set(selectedIds || []);
  return [...(entries || [])]
    .filter((entry) => selected.has(entry.id))
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

export function tagSummary(entries) {
  const counts = new Map();
  for (const entry of entries || []) {
    for (const tag of entry.tags || []) {
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}
