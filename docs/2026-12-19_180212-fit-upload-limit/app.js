import {
  MAX_FILES, formatBytes, savingsPercent, sanitizeSettings, resolveSettings,
  mergeIncoming, summarize, outputName,
} from './logic.js';
import { canEncodeWebp, fitImage, gzipFile } from './media.js';
import { renderPresets, renderSummary, renderPreview, renderFileList } from './render.js';
import { makeSampleFiles } from './sample.js';

const STORAGE_KEY = 'fit-upload-limit:settings:v1';
const $ = (id) => document.getElementById(id);
const refs = {
  dropZone: $('dropZone'), pickBtn: $('pickBtn'), sampleBtn: $('sampleBtn'), fileInput: $('fileInput'),
  presetGroup: $('presetGroup'), customTarget: $('customTarget'), applyCustom: $('applyCustom'), customError: $('customError'),
  quality: $('quality'), qualityOut: $('qualityOut'), scale: $('scale'), scaleOut: $('scaleOut'),
  downloadAll: $('downloadAll'), clearAll: $('clearAll'), listNotice: $('listNotice'),
  summary: $('summary'), sumOriginal: $('sumOriginal'), sumResult: $('sumResult'), sumSaved: $('sumSaved'), sumStatus: $('sumStatus'),
  previewPanel: $('previewPanel'), previewName: $('previewName'), previewMeta: $('previewMeta'),
  previewImg: $('previewImg'), previewPlaceholder: $('previewPlaceholder'),
  emptyState: $('emptyState'), fileList: $('fileList'), toast: $('toast'),
};

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return sanitizeSettings(JSON.parse(raw));
  } catch {
    // storage can be blocked or hold broken data
  }
  return sanitizeSettings(null);
}

function saveSettings() {
  try {
    const { presetId, quality, scale, customInput } = state.settings;
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ presetId, quality, scale, customInput }));
  } catch {
    // settings just won't persist
  }
}

const state = {
  settings: loadSettings(),
  items: [],
  selectedId: null,
  notice: '',
  customShowError: false,
  previewUrl: null,
  previewBlob: null,
  presetShown: null,
};
const webpOk = canEncodeWebp();
const queue = [];
let idSeq = 0;
let jobSeq = 0;
let activeJobs = 0;
let reprocessTimer = 0;
let toastTimer = 0;

/* ---------- toast & preview ---------- */

function showToast(message) {
  refs.toast.textContent = message;
  refs.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { refs.toast.hidden = true; }, 4200);
}

function setPreviewUrl(blob) {
  if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
  state.previewUrl = null;
  state.previewBlob = null;
  if (!blob) return null;
  state.previewBlob = blob;
  state.previewUrl = URL.createObjectURL(blob);
  return state.previewUrl;
}

function updatePreview() {
  let item = state.items.find((i) => i.id === state.selectedId && i.kind === 'image' && i.status !== 'error') || null;
  if (!item) {
    item = state.items.find((i) => i.kind === 'image' && i.status !== 'error') || null;
    state.selectedId = item ? item.id : null;
  }
  if (!item) {
    if (state.previewUrl) setPreviewUrl(null);
    renderPreview(refs, null, null);
    return;
  }
  const blob = item.resultBlob && item.meta ? item.resultBlob : null;
  let url = null;
  if (blob) {
    if (state.previewBlob !== blob) setPreviewUrl(blob);
    url = state.previewUrl;
  }
  renderPreview(refs, item, url);
}

/* ---------- rendering ---------- */

function hasAnyDownloadable() {
  return state.items.some((item) =>
    (['done', 'over', 'warn'].includes(item.status) && item.resultBlob)
    || (['unsupported', 'error'].includes(item.status) && item.file));
}

function render() {
  const settings = state.settings;
  if (state.presetShown !== settings.presetId) {
    renderPresets(refs.presetGroup, settings.presetId);
    state.presetShown = settings.presetId;
  }
  refs.qualityOut.textContent = `${settings.quality}%`;
  refs.scaleOut.textContent = `${settings.scale}%`;
  if (refs.quality.value !== String(settings.quality)) refs.quality.value = String(settings.quality);
  if (refs.scale.value !== String(settings.scale)) refs.scale.value = String(settings.scale);

  const resolved = resolveSettings(settings);
  const showError = !!resolved.error && (state.customShowError || settings.customInput.trim() !== '');
  refs.customError.hidden = !showError;
  refs.customError.textContent = showError ? resolved.error : '';
  refs.customTarget.setAttribute('aria-invalid', showError ? 'true' : 'false');

  const summary = summarize(state.items, resolved.error ? null : resolved.targetBytes);
  renderSummary(refs, summary, resolved.error ? null : resolved.targetBytes);

  refs.listNotice.hidden = !state.notice;
  refs.listNotice.textContent = state.notice;
  refs.emptyState.hidden = state.items.length > 0;
  refs.downloadAll.disabled = !hasAnyDownloadable();
  refs.clearAll.disabled = state.items.length === 0;
  renderFileList(refs.fileList, state.items, state.selectedId, actions);
  updatePreview();
}

/* ---------- file processing ---------- */

function enqueue(item) {
  const token = ++jobSeq;
  item.jobToken = token;
  item.status = 'working';
  item.error = null;
  queue.push({ item, token });
  pump();
}

function pump() {
  while (activeJobs < 2 && queue.length > 0) {
    const job = queue.shift();
    if (job.item.jobToken !== job.token || !state.items.includes(job.item)) continue;
    activeJobs++;
    runJob(job).finally(() => {
      activeJobs--;
      pump();
    });
  }
}

function reprocessAll() {
  if (resolveSettings(state.settings).error) return;
  queue.length = 0;
  for (const item of state.items) {
    if (item.kind === 'unsupported' || !item.file) continue;
    enqueue(item);
  }
}

function queueReprocess() {
  clearTimeout(reprocessTimer);
  reprocessTimer = setTimeout(() => {
    reprocessTimer = 0;
    reprocessAll();
    render();
  }, 380);
}

async function processImage(item, targetBytes) {
  const out = await fitImage(item.file, {
    targetBytes,
    quality: state.settings.quality / 100,
    scale: state.settings.scale / 100,
    supportsWebp: webpOk,
  });
  const over = targetBytes != null && out.blob.size > targetBytes;
  const q = Math.round(out.qualityUsed * 100);
  const s = Math.round(out.scaleUsed * 100);
  const pct = savingsPercent(item.size, out.blob.size);
  let message;
  if (over) {
    message = `목표 ${formatBytes(targetBytes)}를 맞추지 못했어요. 가장 작게 줄인 결과는 ${formatBytes(out.blob.size)}예요.`;
  } else if (targetBytes != null && out.autoFit) {
    message = `목표 ${formatBytes(targetBytes)} 달성 · 자동 맞춤(품질 ${q}%, 크기 ${s}%)`;
  } else if (targetBytes != null) {
    message = `목표 ${formatBytes(targetBytes)} 달성 · 품질 ${q}%, 크기 ${s}%`;
  } else {
    message = `품질 ${q}%, 크기 ${s}%로 ${pct}% 줄였어요.`;
  }
  return {
    status: over ? 'over' : 'done',
    message,
    resultBlob: out.blob,
    resultBytes: out.blob.size,
    resultName: outputName(item.name, 'image', out.mime),
    resultMime: out.mime,
    meta: { width: out.width, height: out.height, qualityUsed: out.qualityUsed, scaleUsed: out.scaleUsed, autoFit: out.autoFit },
  };
}

async function processText(item, targetBytes) {
  const blob = await gzipFile(item.file);
  const after = blob.size;
  const before = item.size;
  let status = 'done';
  let message;
  if (targetBytes != null && after > targetBytes) {
    status = 'over';
    message = `gzip으로 압축해도 목표 ${formatBytes(targetBytes)}를 넘어요(결과 ${formatBytes(after)}). 텍스트는 이보다 더 줄이기 어려워요.`;
  } else if (after >= before) {
    status = 'warn';
    message = 'gzip으로 압축했지만 원본보다 커요. 원본을 그대로 쓰는 편이 좋아요.';
  } else if (targetBytes != null) {
    message = `목표 ${formatBytes(targetBytes)} 달성 · gzip으로 ${savingsPercent(before, after)}% 줄였어요.`;
  } else {
    message = `gzip으로 ${savingsPercent(before, after)}% 줄였어요.`;
  }
  return {
    status,
    message,
    resultBlob: blob,
    resultBytes: after,
    resultName: outputName(item.name, 'text', 'application/gzip'),
    resultMime: 'application/gzip',
    meta: null,
  };
}

async function runJob({ item, token }) {
  try {
    const resolved = resolveSettings(state.settings);
    const targetBytes = resolved.error ? null : resolved.targetBytes;
    const out = item.kind === 'image' ? await processImage(item, targetBytes) : await processText(item, targetBytes);
    if (item.jobToken !== token || !state.items.includes(item)) return;
    Object.assign(item, out);
    item.error = null;
  } catch (err) {
    if (item.jobToken !== token || !state.items.includes(item)) return;
    item.status = 'error';
    item.message = err && err.message ? err.message : '처리 중 문제가 생겼어요.';
    item.error = item.message;
    item.resultBlob = null;
    item.resultBytes = null;
    item.resultName = null;
    item.resultMime = null;
    item.meta = null;
  }
  render();
}

/* ---------- adding & actions ---------- */

function addFiles(files) {
  const incoming = Array.from(files).map((file) => ({
    id: `f${++idSeq}`,
    name: file.name || '이름 없는 파일',
    size: file.size || 0,
    type: file.type || '',
    lastModified: file.lastModified || 0,
    file,
  }));
  const { accepted, rejected } = mergeIncoming(state.items, incoming);
  const notes = [];
  const dup = rejected.filter((r) => r.reason === 'duplicate').length;
  const over = rejected.filter((r) => r.reason === 'limit').length;
  if (dup) notes.push(`이미 목록에 있는 파일 ${dup}개는 다시 넣지 않았어요.`);
  if (over) notes.push(`한 번에 ${MAX_FILES}개까지 넣을 수 있어요. ${over}개는 넣지 못했어요.`);
  state.notice = notes.join(' ');

  for (const item of accepted) {
    const source = incoming.find((f) => f.id === item.id);
    item.file = source.file;
    if (item.kind === 'unsupported') {
      item.resultBlob = source.file;
      item.resultName = item.name;
      item.resultMime = item.type || 'application/octet-stream';
    }
    state.items.push(item);
  }
  if (!state.selectedId) {
    const firstImage = accepted.find((i) => i.kind === 'image');
    if (firstImage) state.selectedId = firstImage.id;
  }
  for (const item of accepted) {
    if (item.kind !== 'unsupported') enqueue(item);
  }
  render();
}

function findItem(id) {
  return state.items.find((item) => item.id === id) || null;
}

function downloadBlob(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name || 'file';
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2500);
}

const actions = {
  onPreview(id) {
    state.selectedId = id;
    render();
  },
  onDownload(id) {
    const item = findItem(id);
    if (!item) return;
    if (item.resultBlob) downloadBlob(item.resultName, item.resultBlob);
    else if (item.file) downloadBlob(item.name, item.file);
    else showToast('내려받을 결과가 아직 없어요.');
  },
  onDownloadOriginal(id) {
    const item = findItem(id);
    if (item && item.file) downloadBlob(item.name, item.file);
  },
  onRemove(id) {
    const index = state.items.findIndex((item) => item.id === id);
    if (index < 0) return;
    const [item] = state.items.splice(index, 1);
    item.jobToken = -1;
    if (state.previewBlob === item.resultBlob) setPreviewUrl(null);
    if (state.selectedId === id) state.selectedId = null;
    render();
  },
};

function downloadAll() {
  const jobs = [];
  for (const item of state.items) {
    if (['done', 'over', 'warn'].includes(item.status) && item.resultBlob) {
      jobs.push({ name: item.resultName, blob: item.resultBlob });
    } else if (['unsupported', 'error'].includes(item.status) && item.file) {
      jobs.push({ name: item.name, blob: item.file });
    }
  }
  if (jobs.length === 0) {
    showToast(state.items.some((i) => i.status === 'working' || i.status === 'pending')
      ? '아직 줄이는 중이에요. 조금만 기다려 주세요.'
      : '내려받을 파일이 없어요.');
    return;
  }
  showToast(`${jobs.length}개 파일을 내려받기 시작했어요. 여러 개가 막히면 브라우저의 다운로드 허용을 켜 주세요.`);
  jobs.forEach((job, i) => setTimeout(() => downloadBlob(job.name, job.blob), i * 450));
}

function clearAll() {
  for (const item of state.items) item.jobToken = -1;
  queue.length = 0;
  state.items = [];
  state.selectedId = null;
  state.notice = '';
  setPreviewUrl(null);
  render();
}

/* ---------- events ---------- */

refs.pickBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  refs.fileInput.click();
});
refs.fileInput.addEventListener('change', () => {
  const files = Array.from(refs.fileInput.files || []);
  refs.fileInput.value = '';
  if (files.length) addFiles(files);
});
refs.dropZone.addEventListener('click', (e) => {
  if (e.target.closest('button')) return;
  refs.fileInput.click();
});
['dragenter', 'dragover'].forEach((type) => {
  refs.dropZone.addEventListener(type, (e) => {
    e.preventDefault();
    refs.dropZone.classList.add('is-dragover');
  });
});
refs.dropZone.addEventListener('dragleave', (e) => {
  if (e.relatedTarget && refs.dropZone.contains(e.relatedTarget)) return;
  refs.dropZone.classList.remove('is-dragover');
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());
refs.dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  refs.dropZone.classList.remove('is-dragover');
  const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
  if (files.length) addFiles(files);
});

refs.sampleBtn.addEventListener('click', async () => {
  refs.sampleBtn.disabled = true;
  try {
    const files = await makeSampleFiles();
    if (files.length) addFiles(files);
    else showToast('예시 파일을 만들지 못했어요.');
  } catch {
    showToast('예시 파일을 만들지 못했어요.');
  } finally {
    refs.sampleBtn.disabled = false;
  }
});

refs.presetGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-preset]');
  if (!btn) return;
  const id = btn.dataset.preset;
  state.settings.presetId = id;
  state.customShowError = false;
  saveSettings();
  if (id === 'custom') {
    render();
    refs.customTarget.focus();
    return;
  }
  reprocessAll();
  render();
});

function applyCustom() {
  state.settings.customInput = refs.customTarget.value;
  state.settings.presetId = 'custom';
  state.customShowError = true;
  saveSettings();
  const resolved = resolveSettings(state.settings);
  if (resolved.error) {
    render();
    refs.customTarget.focus();
    return;
  }
  reprocessAll();
  render();
  showToast(`목표 용량을 ${formatBytes(resolved.targetBytes)}로 설정했어요.`);
}

refs.applyCustom.addEventListener('click', applyCustom);
refs.customTarget.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    applyCustom();
  }
});
refs.customTarget.addEventListener('input', () => {
  state.settings.customInput = refs.customTarget.value;
  state.settings.presetId = 'custom';
  state.customShowError = refs.customTarget.value.trim() !== '';
  saveSettings();
  render();
  queueReprocess();
});

refs.quality.addEventListener('input', () => {
  state.settings.quality = Number(refs.quality.value);
  refs.qualityOut.textContent = `${state.settings.quality}%`;
  saveSettings();
  queueReprocess();
});
refs.scale.addEventListener('input', () => {
  state.settings.scale = Number(refs.scale.value);
  refs.scaleOut.textContent = `${state.settings.scale}%`;
  saveSettings();
  queueReprocess();
});
refs.downloadAll.addEventListener('click', downloadAll);
refs.clearAll.addEventListener('click', clearAll);

render();
