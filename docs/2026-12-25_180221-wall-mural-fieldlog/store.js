// 벽화 현장기록 — 브라우저 저장소(localStorage)와 이미지 처리 글루
export const NS = 'wall-mural-fieldlog:v1';
const INDEX_KEY = `${NS}:index`;
const projectKey = (id) => `${NS}:project:${id}`;

function safeParse(text, fallback) {
  try {
    const v = JSON.parse(text);
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

export function readIndex(storage = localStorage) {
  const raw = safeParse(storage.getItem(INDEX_KEY), []);
  if (Array.isArray(raw) && raw.every((id) => typeof id === 'string')) return raw;
  const ids = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key && key.startsWith(`${NS}:project:`)) ids.push(key.slice(`${NS}:project:`.length));
  }
  return ids;
}

export function loadAll(storage = localStorage) {
  const ids = readIndex(storage);
  const projects = [];
  for (const id of ids) {
    const project = safeParse(storage.getItem(projectKey(id)), null);
    if (project && typeof project === 'object' && project.id === id && Array.isArray(project.photos)) {
      projects.push(project);
    }
  }
  return projects;
}

function writeIndex(ids, storage) {
  storage.setItem(INDEX_KEY, JSON.stringify([...new Set(ids)]));
}

export function saveProject(project, storage = localStorage) {
  try {
    storage.setItem(projectKey(project.id), JSON.stringify(project));
    const ids = readIndex(storage);
    if (!ids.includes(project.id)) {
      ids.push(project.id);
      writeIndex(ids, storage);
    }
    return { ok: true, error: '' };
  } catch (err) {
    const quota = err && (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err.code === 22);
    return {
      ok: false,
      error: quota
        ? '브라우저 저장 공간이 가득 찼습니다. 사진 수를 줄이거나 JSON 백업으로 남겨 두세요.'
        : '브라우저에 저장하지 못했습니다. 시크릿 모드라면 일반 창에서 다시 시도해 주세요.',
    };
  }
}

export function deleteProject(id, storage = localStorage) {
  try {
    storage.removeItem(projectKey(id));
    writeIndex(readIndex(storage).filter((x) => x !== id), storage);
  } catch {
    // 저장소를 쓸 수 없으면 메모리 상태만 정리한다.
  }
}

const MAX_SIDE = 1400;
const JPEG_QUALITY = 0.82;

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image decode failed'));
    img.src = src;
  });
}

// 사진 파일을 읽어 긴 변 1400px 이하의 JPEG data URL로 줄인다. (서버 전송 없음)
export async function fileToDataURL(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) throw new Error('empty image');
    const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
    const outW = Math.max(1, Math.round(w * scale));
    const outH = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(img, 0, 0, outW, outH);
    const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    if (!dataUrl || !dataUrl.startsWith('data:image/jpeg')) throw new Error('encode failed');
    return { dataUrl, width: outW, height: outH };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function canvasToBlob(canvas, type = 'image/png', quality) {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('blob failed'));
      }, type, quality);
    } catch (err) {
      reject(err);
    }
  });
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadText(text, filename, type = 'application/json') {
  downloadBlob(new Blob([text], { type: `${type};charset=utf-8` }), filename);
}
