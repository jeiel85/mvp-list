// Pure business logic for the burst photo culler.
// No DOM, no storage, no canvas here: everything is testable with node:test.

export const KEEP = "keep";
export const REJECT = "reject";
export const DEFAULT_GAP_MS = 2000;
export const GAP_OPTIONS = [500, 1000, 2000, 3000, 5000];

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function pad2(n) {
  return String(n).padStart(2, "0");
}

export function formatClock(epochMs) {
  if (!Number.isFinite(epochMs)) return "--:--:--";
  const d = new Date(epochMs);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

export function formatDateTime(epochMs) {
  if (!Number.isFinite(epochMs)) return "시간 정보 없음";
  const d = new Date(epochMs);
  return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())} ${formatClock(epochMs)}`;
}

export function formatGap(ms) {
  if (ms < 1000) return `${ms}ms`;
  return `${Number((ms / 1000).toFixed(1))}초`;
}

// Stable id so decisions survive a reload and a re-import of the same file.
export function makePhotoId({ name, size, lastModified }) {
  const input = `${name || ""}|${Number(size) || 0}|${Number(lastModified) || 0}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `p_${(hash >>> 0).toString(36)}`;
}

// Variance of the Laplacian over a grayscale array. Higher = more edges.
export function laplacianVariance(gray, width, height) {
  if (!gray || width < 3 || height < 3) return 0;
  let sum = 0;
  let sumSq = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const i = row + x;
      const v = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - width] - gray[i + width];
      sum += v;
      sumSq += v * v;
      count += 1;
    }
  }
  if (!count) return 0;
  const mean = sum / count;
  return sumSq / count - mean * mean;
}

// Relative 0..100 sharpness for display, based on the sharpest photo loaded.
export function relativeSharpness(value, maxValue) {
  if (!Number.isFinite(value) || value <= 0 || !Number.isFinite(maxValue) || maxValue <= 0) {
    return 0;
  }
  return clamp(Math.round((value / maxValue) * 100), 1, 100);
}

export function groupBursts(photos, gapMs = DEFAULT_GAP_MS) {
  const sorted = [...photos].sort(
    (a, b) => a.takenAt - b.takenAt || String(a.name).localeCompare(String(b.name))
  );
  const groups = [];
  for (const photo of sorted) {
    const last = groups[groups.length - 1];
    if (last && photo.takenAt - last[last.length - 1].takenAt <= gapMs) {
      last.push(photo);
    } else {
      groups.push([photo]);
    }
  }
  return groups;
}

// "One-click best shot": sharpest frame wins; earliest frame breaks ties.
export function pickBestShot(photos) {
  if (!photos || photos.length === 0) return null;
  let best = photos[0];
  for (const photo of photos.slice(1)) {
    const better = (photo.sharpness || 0) > (best.sharpness || 0);
    const tie = (photo.sharpness || 0) === (best.sharpness || 0) && photo.takenAt < best.takenAt;
    if (better || tie) best = photo;
  }
  return best.id;
}

export function suggestBurst(photos, decisions = {}) {
  if (!photos || photos.length === 0) return { bestId: null, decisions: { ...decisions } };
  const bestId = pickBestShot(photos);
  const next = { ...decisions };
  for (const photo of photos) {
    next[photo.id] = photo.id === bestId ? KEEP : REJECT;
  }
  return { bestId, decisions: next };
}

export function countDecisions(photos, decisions = {}) {
  const counts = { keep: 0, reject: 0, pending: 0 };
  for (const photo of photos) {
    const value = decisions[photo.id];
    if (value === KEEP) counts.keep += 1;
    else if (value === REJECT) counts.reject += 1;
    else counts.pending += 1;
  }
  return counts;
}

function csvCell(value) {
  const text = String(value == null ? "" : value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

// CSV for Lightroom / Capture One: one row per photo, status is keep/reject/pending.
export function toCsv(photos, decisions = {}) {
  const header = ["filename", "status", "taken_at", "sharpness"];
  const rows = [header.join(",")];
  const sorted = [...photos].sort((a, b) => a.takenAt - b.takenAt);
  for (const photo of sorted) {
    const status = decisions[photo.id] || "pending";
    const date = new Date(photo.takenAt);
    const stamp = Number.isFinite(date.getTime())
      ? `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${formatClock(photo.takenAt)}`
      : "";
    rows.push(
      [
        csvCell(photo.name),
        csvCell(status),
        csvCell(stamp),
        csvCell(Math.round(photo.sharpness || 0)),
      ].join(",")
    );
  }
  return rows.join("\r\n");
}
