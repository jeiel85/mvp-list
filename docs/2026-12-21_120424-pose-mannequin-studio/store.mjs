// localStorage-backed persistence. Storage is injected so it can be tested in Node.
import { normalizePose, clampProportions, validateName, DEFAULT_PROPORTIONS } from './logic.mjs';

export const POSES_KEY = 'pms.poses.v1';
export const PREFS_KEY = 'pms.prefs.v1';
export const MAX_SAVED = 30;

export function newId(now = Date.now, rand = Math.random) {
  return `p${now().toString(36)}${Math.floor(rand() * 1e6).toString(36)}`;
}

export function sanitizeRecord(raw, fallbackId = newId) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (typeof raw.name !== 'string') return null;
  const name = raw.name.trim().replace(/\s+/g, ' ').slice(0, 24);
  if (!name) return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 48) : fallbackId();
  return {
    id,
    name,
    pose: normalizePose(raw.pose),
    proportions: clampProportions(raw.proportions),
    thumb: typeof raw.thumb === 'string' ? raw.thumb : '',
    createdAt: typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : 0,
  };
}

export function createPoseStore(storage, { key = POSES_KEY, max = MAX_SAVED, now = Date.now } = {}) {
  const read = () => {
    try {
      const raw = storage.getItem(key);
      if (!raw) return [];
      const data = JSON.parse(raw);
      if (!Array.isArray(data)) return [];
      const seen = new Set();
      const out = [];
      for (const item of data) {
        const rec = sanitizeRecord(item);
        if (!rec || seen.has(rec.id)) continue;
        seen.add(rec.id);
        out.push(rec);
      }
      return out;
    } catch {
      return [];
    }
  };
  const write = (list) => {
    try {
      storage.setItem(key, JSON.stringify(list));
      return true;
    } catch {
      return false;
    }
  };
  return {
    list: read,
    save({ name, pose, proportions, thumb = '' }) {
      const checked = validateName(name);
      if (!checked.ok) return { ok: false, error: checked.error };
      const list = read();
      if (list.length >= max) {
        return { ok: false, error: `보관함이 가득 찼어요. 최대 ${max}개까지 저장할 수 있으니 쓰지 않는 자세를 지워 주세요.` };
      }
      const record = sanitizeRecord({
        id: newId(now), name: checked.value, pose, proportions, thumb, createdAt: now(),
      });
      if (!record) return { ok: false, error: '자세를 저장하지 못했습니다.' };
      list.unshift(record);
      if (!write(list)) {
        return { ok: false, error: '브라우저 저장 공간에 쓸 수 없어요. 시크릿 모드이거나 저장 공간이 가득 찼는지 확인해 주세요.' };
      }
      return { ok: true, record, list };
    },
    remove(id) {
      const list = read().filter((r) => r.id !== id);
      write(list);
      return list;
    },
    clear() {
      write([]);
      return [];
    },
  };
}

export function loadPrefs(storage) {
  const fallback = { proportions: { ...DEFAULT_PROPORTIONS }, onion: true };
  try {
    const raw = storage.getItem(PREFS_KEY);
    if (!raw) return fallback;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return fallback;
    return {
      proportions: clampProportions(data.proportions),
      onion: typeof data.onion === 'boolean' ? data.onion : true,
    };
  } catch {
    return fallback;
  }
}

export function savePrefs(storage, prefs) {
  try {
    storage.setItem(PREFS_KEY, JSON.stringify({
      proportions: clampProportions(prefs?.proportions),
      onion: Boolean(prefs?.onion),
    }));
    return true;
  } catch {
    return false;
  }
}
