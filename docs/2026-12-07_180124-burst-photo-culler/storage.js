// localStorage persistence. Kept separate so it can be tested with a fake
// storage object; all user data stays on this device.
import { DEFAULT_GAP_MS, GAP_OPTIONS, KEEP, REJECT } from "./logic.js";

export const STORAGE_KEY = "burst-photo-culler.session.v1";

function cleanPhoto(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (typeof raw.id !== "string" || !raw.id) return null;
  if (typeof raw.name !== "string" || !raw.name) return null;
  const takenAt = Number(raw.takenAt);
  if (!Number.isFinite(takenAt)) return null;
  const thumb =
    typeof raw.thumb === "string" &&
    raw.thumb.length <= 400000 &&
    /^data:image\/(jpeg|png|webp);base64,/.test(raw.thumb)
      ? raw.thumb
      : "";
  return {
    id: raw.id,
    name: raw.name,
    takenAt,
    lastModified: Number(raw.lastModified) || takenAt,
    size: Number(raw.size) || 0,
    sharpness: Number(raw.sharpness) || 0,
    width: Number(raw.width) || 0,
    height: Number(raw.height) || 0,
    thumb,
  };
}

export function serializeSession({ photos, decisions, gapMs }) {
  return JSON.stringify({
    version: 1,
    gapMs,
    decisions,
    photos: (photos || []).map((photo) => ({
      id: photo.id,
      name: photo.name,
      takenAt: photo.takenAt,
      lastModified: photo.lastModified,
      size: photo.size,
      sharpness: photo.sharpness,
      width: photo.width,
      height: photo.height,
      thumb: photo.thumb,
    })),
  });
}

export function deserializeSession(raw) {
  if (!raw || typeof raw !== "string") return null;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || data.version !== 1) return null;
  const photos = Array.isArray(data.photos)
    ? data.photos.map(cleanPhoto).filter(Boolean)
    : [];
  const decisions = {};
  if (data.decisions && typeof data.decisions === "object") {
    for (const [id, value] of Object.entries(data.decisions)) {
      if (value === KEEP || value === REJECT) decisions[id] = value;
    }
  }
  const gapMs = GAP_OPTIONS.includes(Number(data.gapMs)) ? Number(data.gapMs) : DEFAULT_GAP_MS;
  return { photos, decisions, gapMs };
}

function write(storage, text) {
  storage.setItem(STORAGE_KEY, text);
}

// Returns "full" | "meta" | "failed". On quota errors we retry without
// thumbnails, then without photos, so culling decisions are kept if possible.
export function persistSession(storage, session) {
  try {
    write(storage, serializeSession(session));
    return "full";
  } catch {
    // fall through
  }
  try {
    const metaOnly = {
      ...session,
      photos: session.photos.map((photo) => ({ ...photo, thumb: "" })),
    };
    write(storage, serializeSession(metaOnly));
    return "meta";
  } catch {
    // fall through
  }
  try {
    write(storage, serializeSession({ ...session, photos: [] }));
    return "meta";
  } catch {
    return "failed";
  }
}
