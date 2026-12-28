// 벽화 현장기록 — 순수 로직 모듈 (DOM, 저장소, 브라우저 API 없음)
export const APP_TAG = 'wall-mural-fieldlog';
export const SCHEMA_VERSION = 1;
export const MIN_RECT = 0.025;
export const MAX_PHOTOS_PER_PROJECT = 30;

export const LIMITS = {
  projectTitle: 60,
  location: 80,
  note: 300,
  photoLabel: 40,
  panelLabel: 40,
  artist: 40,
  description: 400,
  condition: 200,
};

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
export const MAX_BACKUP_IMAGE_CHARS = 8_000_000;

const str = (v, max) => (typeof v === 'string' ? [...v.trim()].slice(0, max).join('') : '');
const oneLine = (v, max) => str(v, max).replace(/\s+/g, ' ');

export function textLength(s) {
  return [...String(s ?? '')].length;
}

export function clamp01(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.min(1, Math.max(0, v));
}

export function round4(n) {
  return Math.round(Number(n) * 10000) / 10000;
}

export function makeId(prefix = 'id') {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function nowIso(date = new Date()) {
  return date.toISOString();
}

export function todayISO(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function validateProjectInput(input = {}) {
  const errors = {};
  const title = oneLine(input.title, 200);
  const location = oneLine(input.location, 200);
  const note = str(input.note, 1000);
  if (!title) errors.title = '벽면 이름을 입력해 주세요.';
  else if (textLength(title) > LIMITS.projectTitle) errors.title = `벽면 이름은 ${LIMITS.projectTitle}자 이내로 적어 주세요.`;
  if (textLength(location) > LIMITS.location) errors.location = `위치는 ${LIMITS.location}자 이내로 적어 주세요.`;
  if (textLength(note) > LIMITS.note) errors.note = `메모는 ${LIMITS.note}자 이내로 적어 주세요.`;
  return {
    ok: Object.keys(errors).length === 0,
    errors,
    value: { title: [...title].slice(0, LIMITS.projectTitle).join(''), location: [...location].slice(0, LIMITS.location).join(''), note: [...note].slice(0, LIMITS.note).join('') },
  };
}

export function validatePhotoLabel(raw) {
  const label = oneLine(raw, 200);
  if (!label) return { ok: false, value: '', error: '사진 이름을 입력해 주세요.' };
  if (textLength(label) > LIMITS.photoLabel) return { ok: false, value: label, error: `사진 이름은 ${LIMITS.photoLabel}자 이내로 적어 주세요.` };
  return { ok: true, value: label, error: '' };
}

export function validateYear(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return { ok: true, value: '', error: '' };
  if (!/^\d{4}$/.test(s)) return { ok: false, value: s, error: '연도는 숫자 4자리로 적어 주세요. 예: 1998' };
  const n = Number(s);
  if (n < 1900 || n > 2100) return { ok: false, value: s, error: '연도는 1900년에서 2100년 사이여야 합니다.' };
  return { ok: true, value: s, error: '' };
}

export function validateImageFile(file = {}) {
  const type = String(file.type || '');
  const size = Number(file.size || 0);
  if (!IMAGE_TYPES.includes(type)) return { ok: false, error: 'JPG, PNG, WebP 사진만 올릴 수 있습니다.' };
  if (!Number.isFinite(size) || size <= 0) return { ok: false, error: '비어 있는 파일입니다. 다른 사진을 골라 주세요.' };
  if (size > MAX_IMAGE_BYTES) return { ok: false, error: '사진 용량이 15MB를 넘습니다. 더 작은 사진을 골라 주세요.' };
  return { ok: true, error: '' };
}

export function createProject(value, id = makeId('wall'), iso = nowIso()) {
  const clean = validateProjectInput(value).value;
  return {
    id,
    title: clean.title,
    location: clean.location,
    note: clean.note,
    createdAt: iso,
    updatedAt: iso,
    photos: [],
  };
}

export function createPhoto({ id = makeId('photo'), label, date, image, width, height }) {
  return {
    id,
    label: oneLine(label, LIMITS.photoLabel) || '이름 없는 기록',
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) ? date : '',
    image,
    width: Number(width) || 0,
    height: Number(height) || 0,
    panels: [],
  };
}

export function defaultPhotoLabel(photos, dateStr) {
  const used = new Set((photos || []).map((p) => p.label));
  const base = `${dateStr} 기록`;
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base} ${n}`)) n += 1;
  return `${base} ${n}`;
}

export function normalizeRect(x0, y0, x1, y1) {
  const ax = clamp01(Math.min(x0, x1));
  const bx = clamp01(Math.max(x0, x1));
  const ay = clamp01(Math.min(y0, y1));
  const by = clamp01(Math.max(y0, y1));
  return { x: round4(ax), y: round4(ay), w: round4(bx - ax), h: round4(by - ay) };
}

export function isDrawableRect(rect, min = MIN_RECT) {
  return !!rect && rect.w >= min && rect.h >= min;
}

// 키보드·보조 입력용: 패널 개수 순서대로 겹치지 않는 기본 영역을 돌려준다.
export function defaultPanelRect(index) {
  const n = Number.isFinite(Number(index)) ? Math.max(0, Math.floor(Number(index))) : 0;
  const col = n % 3;
  const row = Math.floor(n / 3) % 3;
  const x = 0.07 + col * 0.3;
  const y = 0.1 + row * 0.27;
  return normalizeRect(x, y, Math.min(0.96, x + 0.28), Math.min(0.96, y + 0.25));
}

export function nextPanelLabel(panels) {
  const used = new Set((panels || []).map((p) => p.label));
  let n = 1;
  while (used.has(`패널 ${n}`)) n += 1;
  return `패널 ${n}`;
}

export function createPanel({ id = makeId('panel'), rect, label }) {
  const r = rect || { x: 0, y: 0, w: 0, h: 0 };
  return {
    id,
    x: round4(clamp01(r.x)),
    y: round4(clamp01(r.y)),
    w: round4(clamp01(r.w)),
    h: round4(clamp01(r.h)),
    label: oneLine(label, LIMITS.panelLabel),
    artist: '',
    year: '',
    description: '',
    condition: '',
  };
}

export function addPanel(photo, panel) {
  return { ...photo, panels: [...photo.panels, panel] };
}

const PANEL_FIELDS = ['label', 'artist', 'year', 'description', 'condition'];

export function updatePanel(photo, panelId, patch = {}) {
  return {
    ...photo,
    panels: photo.panels.map((panel) => {
      if (panel.id !== panelId) return panel;
      const next = { ...panel };
      for (const key of PANEL_FIELDS) {
        if (Object.prototype.hasOwnProperty.call(patch, key)) next[key] = String(patch[key] ?? '');
      }
      return next;
    }),
  };
}

export function removePanel(photo, panelId) {
  return { ...photo, panels: photo.panels.filter((p) => p.id !== panelId) };
}

export function copyPanels(panels, idPrefix) {
  return (panels || []).map((p, i) => ({
    id: `${idPrefix}-${i + 1}`,
    x: p.x,
    y: p.y,
    w: p.w,
    h: p.h,
    label: p.label || '',
    artist: p.artist || '',
    year: p.year || '',
    description: p.description || '',
    condition: p.condition || '',
  }));
}

export function hitTest(panels, x, y) {
  for (let i = (panels || []).length - 1; i >= 0; i -= 1) {
    const p = panels[i];
    if (x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h) return p;
  }
  return null;
}

export function replacePhoto(project, photo) {
  return { ...project, photos: project.photos.map((p) => (p.id === photo.id ? photo : p)) };
}

export function addPhotoToProject(project, photo) {
  return { ...project, photos: [...project.photos, photo] };
}

export function removePhotoFromProject(project, photoId) {
  return { ...project, photos: project.photos.filter((p) => p.id !== photoId) };
}

export function summarizeProject(project) {
  const photos = (project && project.photos) || [];
  const artists = [];
  let panelCount = 0;
  for (const photo of photos) {
    for (const panel of photo.panels || []) {
      panelCount += 1;
      const name = String(panel.artist || '').trim();
      if (name && !artists.includes(name)) artists.push(name);
    }
  }
  return { photoCount: photos.length, panelCount, artists, lastUpdated: project?.updatedAt || '' };
}

export function compareDefaults(photos, aId, bId) {
  const list = photos || [];
  if (list.length < 2) return { aId: list[0]?.id || null, bId: null };
  const has = (id) => list.some((p) => p.id === id);
  let a = has(aId) ? aId : list[0].id;
  let b = has(bId) ? bId : list[list.length - 1].id;
  if (a === b) b = list.find((p) => p.id !== a).id;
  return { aId: a, bId: b };
}

// 두 이미지를 같은 출력 프레임에 "cover" 방식으로 채울 때 잘라낼 원본 영역
export function sourceCropForCover(srcW, srcH, dstW, dstH) {
  if (!(srcW > 0 && srcH > 0 && dstW > 0 && dstH > 0)) return { sx: 0, sy: 0, sw: 0, sh: 0 };
  const srcRatio = srcW / srcH;
  const dstRatio = dstW / dstH;
  if (srcRatio > dstRatio) {
    const sw = srcH * dstRatio;
    return { sx: (srcW - sw) / 2, sy: 0, sw, sh: srcH };
  }
  const sh = srcW / dstRatio;
  return { sx: 0, sy: (srcH - sh) / 2, sw: srcW, sh };
}

export function sanitizeFilename(name, fallback = '벽화기록') {
  const cleaned = String(name ?? '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, '_')
    .replace(/^[_.]+|[_.]+$/g, '')
    .slice(0, 40);
  return cleaned || fallback;
}

export function serializeProject(project, exportedAt = nowIso()) {
  return JSON.stringify({ app: APP_TAG, version: SCHEMA_VERSION, exportedAt, project }, null, 2);
}

function sanitizePanel(raw, index, photoId) {
  if (!raw || typeof raw !== 'object') return null;
  const nums = [raw.x, raw.y, raw.w, raw.h].map((v) => Number(v));
  if (!nums.every(Number.isFinite)) return null;
  const nx = clamp01(nums[0]);
  const ny = clamp01(nums[1]);
  const nw = Math.min(clamp01(nums[2]), 1 - nx);
  const nh = Math.min(clamp01(nums[3]), 1 - ny);
  if (nw <= 0 || nh <= 0) return null;
  const year = validateYear(raw.year);
  return {
    id: `${photoId}-p${index + 1}`,
    x: round4(nx),
    y: round4(ny),
    w: round4(nw),
    h: round4(nh),
    label: oneLine(raw.label, LIMITS.panelLabel) || `패널 ${index + 1}`,
    artist: oneLine(raw.artist, LIMITS.artist),
    year: year.ok ? year.value : '',
    description: str(raw.description, LIMITS.description),
    condition: str(raw.condition, LIMITS.condition),
  };
}

export function parseBackup(text, newId = makeId('wall'), iso = nowIso()) {
  let data;
  try {
    data = JSON.parse(String(text ?? ''));
  } catch {
    return { ok: false, error: 'JSON 파일을 읽을 수 없습니다. 파일이 손상되지 않았는지 확인해 주세요.' };
  }
  if (!data || typeof data !== 'object') return { ok: false, error: '백업 파일의 형식이 올바르지 않습니다.' };
  if (data.app && data.app !== APP_TAG) return { ok: false, error: '이 앱에서 내보낸 백업 파일이 아닙니다.' };
  const raw = data.project && typeof data.project === 'object' ? data.project : data;
  const title = oneLine(raw.title, 200);
  if (!title) return { ok: false, error: '벽면 이름이 없는 백업 파일입니다.' };
  const location = oneLine(raw.location, 200);
  const note = str(raw.note, 1000);
  const photosRaw = Array.isArray(raw.photos) ? raw.photos : [];
  const photos = [];
  let skipped = 0;
  for (const rp of photosRaw.slice(0, MAX_PHOTOS_PER_PROJECT)) {
    if (!rp || typeof rp !== 'object') { skipped += 1; continue; }
    const image = typeof rp.image === 'string' ? rp.image : '';
    if (!/^data:image\/(png|jpeg|webp);base64,/.test(image) || image.length > MAX_BACKUP_IMAGE_CHARS) { skipped += 1; continue; }
    const photoId = `${newId}-ph${photos.length + 1}`;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(rp.date || '')) ? rp.date : '';
    const panels = [];
    (Array.isArray(rp.panels) ? rp.panels : []).forEach((panelRaw) => {
      const panel = sanitizePanel(panelRaw, panels.length, photoId);
      if (panel) panels.push(panel);
    });
    const photo = {
      id: photoId,
      label: oneLine(rp.label, LIMITS.photoLabel) || defaultPhotoLabel(photos, date || '불러온'),
      date,
      image,
      width: Number.isFinite(Number(rp.width)) && Number(rp.width) > 0 ? Number(rp.width) : 0,
      height: Number.isFinite(Number(rp.height)) && Number(rp.height) > 0 ? Number(rp.height) : 0,
      panels,
    };
    photos.push(photo);
  }
  if (photosRaw.length > 0 && photos.length === 0) {
    return { ok: false, error: '복원할 수 있는 사진이 없습니다. 사진 데이터 형식을 확인해 주세요.' };
  }
  const warnings = skipped > 0 ? [`형식이 맞지 않는 사진 ${skipped}장은 건너뛰었습니다.`] : [];
  const project = {
    id: newId,
    title: [...title].slice(0, LIMITS.projectTitle).join(''),
    location: [...location].slice(0, LIMITS.location).join(''),
    note: [...note].slice(0, LIMITS.note).join(''),
    createdAt: iso,
    updatedAt: iso,
    photos,
  };
  return { ok: true, project, warnings };
}
