import {
  DEFAULT_CONFIG,
  PALETTES,
  BUILTIN_PRESETS,
  COLOR_KEYS,
  STORE_KEY,
  normalizeConfig,
  getPalette,
  addPreset,
  removePreset,
  validatePresetName,
  parseStore,
  serializeStore,
  buildMetadata,
} from './logic.js';
import { renderSheet, composeFrame } from './render.js';

const $ = (id) => document.getElementById(id);

const BODY_CONTROLS = [
  { key: 'headSize', label: '머리 크기', min: 5, max: 10, step: 0.5, unit: 'px' },
  { key: 'torsoLen', label: '몸통 길이', min: 5, max: 12, step: 0.5, unit: 'px' },
  { key: 'torsoWidth', label: '몸통 너비', min: 3.5, max: 8, step: 0.5, unit: 'px' },
  { key: 'upperLeg', label: '허벅지 길이', min: 4, max: 8, step: 0.5, unit: 'px' },
  { key: 'lowerLeg', label: '종아리 길이', min: 4, max: 8, step: 0.5, unit: 'px' },
  { key: 'upperArm', label: '위팔 길이', min: 3, max: 7, step: 0.5, unit: 'px' },
  { key: 'lowerArm', label: '아래팔 길이', min: 3, max: 7, step: 0.5, unit: 'px' },
  { key: 'legWidth', label: '다리 두께', min: 1.5, max: 4, step: 0.5, unit: 'px' },
  { key: 'armWidth', label: '팔 두께', min: 1.5, max: 3.5, step: 0.5, unit: 'px' },
];

const WALK_CONTROLS = [
  { key: 'stride', label: '보폭', min: 1, max: 6, step: 0.25, unit: 'px' },
  { key: 'lift', label: '발 들기', min: 0, max: 4, step: 0.25, unit: 'px' },
  { key: 'bob', label: '몸통 상하 움직임', min: 0, max: 2.5, step: 0.25, unit: 'px' },
  { key: 'armSwing', label: '팔 흔들기', min: 0, max: 50, step: 1, unit: '°' },
  { key: 'lean', label: '몸 기울기', min: -8, max: 25, step: 1, unit: '°' },
];

const SPEC_BY_KEY = Object.fromEntries([...BODY_CONTROLS, ...WALK_CONTROLS].map((s) => [s.key, s]));

const state = {
  config: normalizeConfig(DEFAULT_CONFIG),
  presets: [],
  fps: 8,
  playing: true,
  facing: 'right',
  onion: false,
  frame: 0,
  sheet: null,
  metadataText: '',
  lastTs: 0,
  acc: 0,
};

const el = {
  previewCanvas: $('previewCanvas'),
  gridOverlay: $('gridOverlay'),
  sheetCanvas: $('sheetCanvas'),
  frameBadge: $('frameBadge'),
  previewCaption: $('previewCaption'),
  sheetInfo: $('sheetInfo'),
  playBtn: $('playBtn'),
  prevBtn: $('prevBtn'),
  nextBtn: $('nextBtn'),
  flipBtn: $('flipBtn'),
  onionChk: $('onionChk'),
  gridChk: $('gridChk'),
  fps: $('fps'),
  fpsOut: $('fpsOut'),
  sizeSel: $('sizeSel'),
  paletteSel: $('paletteSel'),
  framesSel: $('framesSel'),
  bodyControls: $('bodyControls'),
  walkControls: $('walkControls'),
  presetSelect: $('presetSelect'),
  presetName: $('presetName'),
  presetNameError: $('presetNameError'),
  savedHint: $('savedHint'),
  saveBtn: $('saveBtn'),
  deleteBtn: $('deleteBtn'),
  resetBtn: $('resetBtn'),
  status: $('status'),
  pngBtn: $('pngBtn'),
  copyBtn: $('copyBtn'),
  exportStatus: $('exportStatus'),
  jsonOut: $('jsonOut'),
};
const colorInputs = {};
for (const key of COLOR_KEYS) {
  if (key === 'ink') continue;
  const input = $(`color-${key}`);
  if (input) colorInputs[key] = input;
}

let pctx = null;
let sctx = null;

function setStatus(node, text, kind = '') {
  node.textContent = text;
  node.dataset.kind = kind;
}

function loadStore() {
  try {
    const parsed = parseStore(localStorage.getItem(STORE_KEY));
    state.presets = parsed.presets;
    if (parsed.current) state.config = parsed.current;
  } catch {
    state.presets = [];
  }
}

function persist() {
  try {
    localStorage.setItem(STORE_KEY, serializeStore(state.presets, state.config));
    return true;
  } catch {
    return false;
  }
}

function formatValue(key, value) {
  const spec = SPEC_BY_KEY[key];
  const rounded = Math.round(value * 100) / 100;
  return spec && spec.unit ? `${rounded}${spec.unit}` : String(rounded);
}

function buildSliders(container, specs, group) {
  for (const spec of specs) {
    const field = document.createElement('div');
    field.className = 'field';
    const top = document.createElement('div');
    top.className = 'field-top';
    const label = document.createElement('label');
    label.htmlFor = `rng-${spec.key}`;
    label.textContent = spec.label;
    const out = document.createElement('output');
    out.id = `out-${spec.key}`;
    out.htmlFor = `rng-${spec.key}`;
    top.append(label, out);
    const input = document.createElement('input');
    input.type = 'range';
    input.id = `rng-${spec.key}`;
    input.dataset.group = group;
    input.dataset.key = spec.key;
    input.min = String(spec.min);
    input.max = String(spec.max);
    input.step = String(spec.step);
    input.addEventListener('input', onSliderInput);
    field.append(top, input);
    container.append(field);
  }
}

function fillSelects() {
  for (const p of PALETTES) el.paletteSel.append(new Option(p.name, p.id));
  el.paletteSel.append(new Option('직접 고른 색', 'custom'));
}

function syncControls() {
  const cfg = state.config;
  el.sizeSel.value = String(cfg.size);
  el.framesSel.value = String(cfg.frames);
  el.paletteSel.value = cfg.paletteId;
  for (const key of Object.keys(colorInputs)) colorInputs[key].value = cfg.colors[key];
  for (const key of Object.keys(SPEC_BY_KEY)) {
    const group = key in cfg.body ? 'body' : 'walk';
    const input = $(`rng-${key}`);
    const out = $(`out-${key}`);
    if (!input || !out) continue;
    const value = cfg[group][key];
    input.value = String(value);
    out.textContent = formatValue(key, value);
    input.setAttribute('aria-valuetext', formatValue(key, value));
  }
  el.fps.value = String(state.fps);
  el.fpsOut.textContent = String(state.fps);
  el.onionChk.checked = state.onion;
}

function updateBadges() {
  const cfg = state.config;
  const frame = state.frame % cfg.frames;
  el.frameBadge.textContent = `${frame + 1} / ${cfg.frames} 프레임`;
  el.sheetInfo.textContent = `${cfg.size}×${cfg.size} · ${cfg.frames}프레임 · 2행`;
  el.previewCaption.textContent = `${state.facing === 'left' ? '왼쪽' : '오른쪽'} 보기 · ${state.fps} FPS${state.onion ? ' · 어니언 스킨' : ''}`;
}

function resizePreview() {
  const size = state.config.size;
  if (el.previewCanvas.width !== size) {
    el.previewCanvas.width = size;
    el.previewCanvas.height = size;
  }
  pctx = el.previewCanvas.getContext('2d');
  el.gridOverlay.style.setProperty('--grid', String(size));
}

function drawPixels(ctx, width, height, data) {
  ctx.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
}

function highlightSheet() {
  if (!sctx || !state.sheet) return;
  const sheet = state.sheet;
  const size = sheet.cell;
  const row = state.facing === 'left' ? 1 : 0;
  sctx.save();
  sctx.strokeStyle = 'rgba(255, 184, 107, 0.98)';
  sctx.lineWidth = 1;
  sctx.strokeRect((state.frame % sheet.columns) * size + 0.5, row * size + 0.5, size - 1, size - 1);
  sctx.restore();
}

function drawSheet() {
  const sheet = state.sheet;
  if (!sheet) return;
  if (el.sheetCanvas.width !== sheet.width) el.sheetCanvas.width = sheet.width;
  if (el.sheetCanvas.height !== sheet.height) el.sheetCanvas.height = sheet.height;
  sctx = el.sheetCanvas.getContext('2d');
  drawPixels(sctx, sheet.width, sheet.height, sheet.data);
  highlightSheet();
}

function renderPreview() {
  const cfg = state.config;
  const frame = ((state.frame % cfg.frames) + cfg.frames) % cfg.frames;
  const out = composeFrame(cfg, frame, state.facing, state.onion);
  drawPixels(pctx, out.width, out.height, out.data);
  updateBadges();
}

function refreshSheetAndMeta() {
  state.sheet = renderSheet(state.config);
  state.metadataText = JSON.stringify(buildMetadata(state.config, state.fps), null, 2);
  el.jsonOut.value = state.metadataText;
  drawSheet();
}

function afterConfigChange() {
  state.frame = ((state.frame % state.config.frames) + state.config.frames) % state.config.frames;
  resizePreview();
  refreshSheetAndMeta();
  syncControls();
  renderPreview();
  persist();
}

function rebuildPresetSelect(selected = '') {
  const sel = el.presetSelect;
  sel.replaceChildren();
  sel.append(new Option('현재 설정 (저장 전)', ''));
  for (const p of BUILTIN_PRESETS) sel.append(new Option(`${p.name} · 기본 제공`, `builtin:${p.id}`));
  state.presets.forEach((p, i) => sel.append(new Option(`${p.name} · 내 프리셋`, `user:${i}`)));
  const values = [...sel.options].map((o) => o.value);
  sel.value = values.includes(selected) ? selected : '';
  el.savedHint.hidden = state.presets.length > 0;
  updateDeleteButton();
}

function updateDeleteButton() {
  el.deleteBtn.disabled = !el.presetSelect.value.startsWith('user:');
}

function markEdited() {
  el.presetSelect.value = '';
  updateDeleteButton();
}

function clearNameError() {
  el.presetNameError.hidden = true;
  el.presetNameError.textContent = '';
  el.presetName.removeAttribute('aria-invalid');
}

function showNameError(message) {
  el.presetNameError.textContent = message;
  el.presetNameError.hidden = false;
  el.presetName.setAttribute('aria-invalid', 'true');
  el.presetName.focus();
}

function onSliderInput(event) {
  const input = event.currentTarget;
  const group = input.dataset.group;
  const key = input.dataset.key;
  state.config = normalizeConfig({
    ...state.config,
    [group]: { ...state.config[group], [key]: Number(input.value) },
  });
  markEdited();
  afterConfigChange();
}

function setPlaying(playing) {
  state.playing = playing;
  state.lastTs = 0;
  state.acc = 0;
  el.playBtn.textContent = playing ? '일시정지' : '재생';
}

function syncFacingButton() {
  const right = state.facing === 'right';
  el.flipBtn.textContent = right ? '방향: 오른쪽' : '방향: 왼쪽';
  el.flipBtn.setAttribute('aria-label', `미리보기 방향 바꾸기 (현재: ${right ? '오른쪽' : '왼쪽'})`);
}

function stepFrame(delta) {
  setPlaying(false);
  const n = state.config.frames;
  state.frame = (((state.frame + delta) % n) + n) % n;
  renderPreview();
  drawSheet();
}

function exportPng() {
  try {
    const sheet = state.sheet;
    if (!sheet) throw new Error('no sheet');
    const canvas = document.createElement('canvas');
    canvas.width = sheet.width;
    canvas.height = sheet.height;
    const ctx = canvas.getContext('2d');
    drawPixels(ctx, sheet.width, sheet.height, sheet.data);
    canvas.toBlob((blob) => {
      if (!blob) {
        setStatus(el.exportStatus, 'PNG를 만들지 못했어요. 다시 시도해 주세요.', 'error');
        return;
      }
      try {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `pixel-gait-${sheet.cell}px-${sheet.columns}f.png`;
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        setStatus(el.exportStatus, `투명 PNG 시트(${sheet.width}×${sheet.height})를 내려받았어요.`, 'ok');
      } catch {
        setStatus(el.exportStatus, '내려받기를 시작하지 못했어요. 다시 시도해 주세요.', 'error');
      }
    }, 'image/png');
  } catch {
    setStatus(el.exportStatus, 'PNG를 만들지 못했어요. 다시 시도해 주세요.', 'error');
  }
}

async function copyJson() {
  const text = state.metadataText;
  let copied = false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      copied = true;
    }
  } catch {
    copied = false;
  }
  if (!copied) {
    try {
      el.jsonOut.focus();
      el.jsonOut.select();
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
  }
  if (copied) setStatus(el.exportStatus, 'JSON 메타데이터를 클립보드에 복사했어요.', 'ok');
  else setStatus(el.exportStatus, '자동 복사가 막혀 있어요. 아래 JSON 상자를 직접 선택해 복사해 주세요.', 'error');
}

function bindEvents() {
  el.playBtn.addEventListener('click', () => setPlaying(!state.playing));

  el.prevBtn.addEventListener('click', () => stepFrame(-1));
  el.nextBtn.addEventListener('click', () => stepFrame(1));

  el.flipBtn.addEventListener('click', () => {
    state.facing = state.facing === 'right' ? 'left' : 'right';
    syncFacingButton();
    renderPreview();
    drawSheet();
  });

  el.onionChk.addEventListener('change', () => {
    state.onion = el.onionChk.checked;
    renderPreview();
  });

  el.gridChk.addEventListener('change', () => {
    el.gridOverlay.hidden = !el.gridChk.checked;
  });

  el.fps.addEventListener('input', () => {
    const fps = Math.min(16, Math.max(2, Math.round(Number(el.fps.value) || 8)));
    state.fps = fps;
    el.fpsOut.textContent = String(fps);
    state.metadataText = JSON.stringify(buildMetadata(state.config, state.fps), null, 2);
    el.jsonOut.value = state.metadataText;
    updateBadges();
  });

  el.sizeSel.addEventListener('change', () => {
    state.config = normalizeConfig({ ...state.config, size: Number(el.sizeSel.value) });
    markEdited();
    afterConfigChange();
  });

  el.framesSel.addEventListener('change', () => {
    state.config = normalizeConfig({ ...state.config, frames: Number(el.framesSel.value) });
    markEdited();
    afterConfigChange();
  });

  el.paletteSel.addEventListener('change', () => {
    const id = el.paletteSel.value;
    if (id === 'custom') {
      state.config = normalizeConfig({ ...state.config, paletteId: 'custom' });
    } else {
      const pal = getPalette(id);
      state.config = normalizeConfig({ ...state.config, paletteId: id, colors: { ...pal.colors } });
    }
    markEdited();
    afterConfigChange();
  });

  for (const [key, input] of Object.entries(colorInputs)) {
    input.addEventListener('input', () => {
      state.config = normalizeConfig({
        ...state.config,
        paletteId: 'custom',
        colors: { ...state.config.colors, [key]: input.value },
      });
      markEdited();
      afterConfigChange();
    });
  }

  el.presetSelect.addEventListener('change', () => {
    const value = el.presetSelect.value;
    if (!value) {
      updateDeleteButton();
      return;
    }
    let preset = null;
    let builtin = false;
    if (value.startsWith('builtin:')) {
      preset = BUILTIN_PRESETS.find((p) => p.id === value.slice('builtin:'.length)) || null;
      builtin = true;
    } else if (value.startsWith('user:')) {
      preset = state.presets[Number(value.slice('user:'.length))] || null;
    }
    if (!preset) {
      rebuildPresetSelect('');
      return;
    }
    state.config = normalizeConfig(preset.config);
    afterConfigChange();
    setStatus(el.status, `‘${preset.name}’ ${builtin ? '기본 ' : ''}프리셋을 불러왔어요.`, 'ok');
    updateDeleteButton();
  });

  el.presetName.addEventListener('input', clearNameError);

  el.saveBtn.addEventListener('click', () => {
    const check = validatePresetName(el.presetName.value);
    if (!check.ok) {
      showNameError(check.message);
      return;
    }
    const res = addPreset(state.presets, check.value, state.config);
    if (!res.ok) {
      showNameError(res.error);
      return;
    }
    state.presets = res.presets;
    const stored = persist();
    clearNameError();
    rebuildPresetSelect(`user:${res.index}`);
    const suffix = stored ? '' : ' 브라우저 저장소를 쓸 수 없어 이번 화면에서만 유지돼요.';
    setStatus(el.status, `‘${check.value}’ 프리셋을 ${res.overwritten ? '덮어썼어요' : '저장했어요'}.${suffix}`, stored ? 'ok' : 'error');
  });

  el.deleteBtn.addEventListener('click', () => {
    const value = el.presetSelect.value;
    if (!value.startsWith('user:')) return;
    const idx = Number(value.slice('user:'.length));
    const preset = state.presets[idx];
    if (!preset) {
      rebuildPresetSelect('');
      return;
    }
    const res = removePreset(state.presets, idx);
    if (!res.ok) {
      setStatus(el.status, '삭제할 프리셋을 찾지 못했어요.', 'error');
      rebuildPresetSelect('');
      return;
    }
    state.presets = res.presets;
    persist();
    rebuildPresetSelect('');
    setStatus(el.status, `‘${preset.name}’ 프리셋을 삭제했어요.`, 'ok');
  });

  el.resetBtn.addEventListener('click', () => {
    state.config = normalizeConfig(DEFAULT_CONFIG);
    state.fps = 8;
    state.facing = 'right';
    state.onion = false;
    state.frame = 0;
    syncFacingButton();
    rebuildPresetSelect('builtin:default');
    afterConfigChange();
    setStatus(el.status, '기본값으로 되돌렸어요.', 'ok');
  });

  el.pngBtn.addEventListener('click', exportPng);
  el.copyBtn.addEventListener('click', () => {
    void copyJson();
  });
}

function tick(ts) {
  if (state.playing) {
    if (!state.lastTs) state.lastTs = ts;
    state.acc += Math.max(0, Math.min(250, ts - state.lastTs));
    const interval = 1000 / state.fps;
    if (state.acc >= interval) {
      const steps = Math.floor(state.acc / interval);
      state.acc -= steps * interval;
      state.frame = (state.frame + steps) % state.config.frames;
      renderPreview();
      drawSheet();
    }
  }
  state.lastTs = ts;
  requestAnimationFrame(tick);
}

function init() {
  loadStore();
  fillSelects();
  buildSliders(el.bodyControls, BODY_CONTROLS, 'body');
  buildSliders(el.walkControls, WALK_CONTROLS, 'walk');
  bindEvents();
  if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    setPlaying(false);
  }
  rebuildPresetSelect('');
  state.sheet = renderSheet(state.config);
  resizePreview();
  refreshSheetAndMeta();
  syncControls();
  renderPreview();
  requestAnimationFrame(tick);
}

init();
