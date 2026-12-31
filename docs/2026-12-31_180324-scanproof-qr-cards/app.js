import { encodeQR } from './qr.js';
import { TYPE_META, defaultFields, validateFields, SAMPLE_FIELDS } from './logic.js';
import {
  SIZE_PRESETS, LIMITS, createDefaultCard, normalizeCard, getPalette,
  assessCard, buildCardSvg, contrastRatio, clamp, cardLabel,
} from './card.js';
import {
  buildSheetPlan, buildSheetSvg, parseLibraryJson, serializeLibrary, safeFileName,
} from './sheet.js';
import {
  downloadBlob, downloadText, svgToPngBlob, mountPrintSheet, triggerPrint,
} from './exports.js';

const STORAGE_KEY = 'scanproof.cards.v1';
const MAX_LIBRARY = 60;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const SIM_CAPTIONS = {
  normal: '정상 인쇄 상태',
  dark: '어두운 조명 (밝기 약 30%)',
  blur: '2m 거리에서 본 느낌 (축소·흐림)',
  lowcontrast: '저대비 인쇄 (대비 약 45%)',
};

const NUM_SPECS = {
  widthMm: { min: LIMITS.minW, max: LIMITS.maxW, fallback: 90, label: '가로 크기', unit: 'mm' },
  heightMm: { min: LIMITS.minH, max: LIMITS.maxH, fallback: 54, label: '세로 크기', unit: 'mm' },
  qrSizeMm: { min: LIMITS.minQr, max: LIMITS.maxQr, fallback: 28, label: 'QR 크기', unit: 'mm' },
  quietZone: { min: LIMITS.minQuiet, max: LIMITS.maxQuiet, fallback: 4, label: 'QR 여백', unit: '모듈' },
};

const TYPE_LABEL = Object.fromEntries(TYPE_META.map((t) => [t.id, t.label]));

const el = {
  typeHint: $('#type-hint'),
  formAlert: $('#form-alert'),
  formWarnings: $('#form-warnings'),
  preview: $('#card-preview'),
  previewEmpty: $('#preview-empty'),
  viewfinder: $('#viewfinder'),
  simCaption: $('#sim-caption'),
  confidence: $('#confidence'),
  exportStatus: $('#export-status'),
  meter: $('#palette-meter'),
  meterValue: $('#meter-value'),
  meterFill: $('#meter-fill'),
  meterHint: $('#meter-hint'),
  copies: $('#d-copies'),
  sheetHint: $('#sheet-hint'),
  sheetPreview: $('#sheet-preview'),
  sheetStatus: $('#sheet-status'),
  libraryStatus: $('#library-status'),
  libraryList: $('#library-list'),
  preset: $('#d-preset'),
  passwordField: $('#wifi-password-field'),
  importFile: $('#import-file'),
  fields: {
    wifi: $('#fields-wifi'),
    vcard: $('#fields-vcard'),
    url: $('#fields-url'),
    text: $('#fields-text'),
  },
  btnPng: $('#btn-png'),
  btnSvg: $('#btn-svg'),
  btnSheetSvg: $('#btn-sheet-svg'),
  btnPrint: $('#btn-print'),
  btnSave: $('#btn-save'),
};

const state = {
  card: createDefaultCard(),
  library: [],
  sim: 'normal',
  last: null,
  busy: false,
  customSize: false,
  seq: 0,
};

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function setStatus(node, text, isError = false) {
  node.textContent = text;
  node.classList.toggle('is-error', Boolean(isError));
}

function readForm() {
  const card = state.card;
  const typeEl = $('input[name="type"]:checked');
  card.type = typeEl && el.fields[typeEl.value] ? typeEl.value : 'wifi';
  const fields = defaultFields(card.type);
  const pane = el.fields[card.type];
  for (const input of $$('[data-field]', pane)) {
    fields[input.dataset.field] = input.type === 'checkbox' ? input.checked : input.value;
  }
  card.fields = fields;

  for (const input of $$('[data-card]')) {
    const key = input.dataset.card;
    if (input.type === 'radio') {
      if (input.checked) card[key] = input.value;
    } else if (input.type === 'checkbox') {
      card[key] = input.checked;
    } else if (input.type !== 'number') {
      card[key] = input.value;
    }
  }

  const sizeErrors = {};
  for (const [key, spec] of Object.entries(NUM_SPECS)) {
    const input = $(`[data-card="${key}"]`);
    if (!input) continue;
    const raw = input.value.trim();
    const n = Number(raw);
    if (raw === '' || !Number.isFinite(n)) {
      sizeErrors[key] = `${spec.label} 값을 숫자로 입력하세요.`;
      card[key] = spec.fallback;
    } else if (n < spec.min || n > spec.max) {
      sizeErrors[key] = `${spec.label}는 ${spec.min}~${spec.max}${spec.unit} 사이로 입력하세요.`;
      card[key] = clamp(n, spec.min, spec.max);
    } else {
      card[key] = key === 'quietZone' ? Math.round(n) : n;
    }
  }
  card.widthMm = clamp(Number(card.widthMm) || 90, LIMITS.minW, LIMITS.maxW);
  card.heightMm = clamp(Number(card.heightMm) || 54, LIMITS.minH, LIMITS.maxH);
  card.qrSizeMm = clamp(Number(card.qrSizeMm) || 28, LIMITS.minQr, LIMITS.maxQr);
  card.quietZone = Math.round(clamp(Number(card.quietZone) || 0, 0, 8));
  card.ecc = card.ecc === 'H' ? 'H' : 'M';
  card.title = String(card.title ?? '').slice(0, 60);
  card.subtitle = String(card.subtitle ?? '').slice(0, 90);
  card.footer = String(card.footer ?? '').slice(0, 90);
  return { card, sizeErrors };
}

function computeModel() {
  const { card, sizeErrors } = readForm();
  let validation = validateFields(card.type, card.fields, card.ecc);
  let qr = null;
  if (validation.ok) {
    try {
      qr = encodeQR(validation.payload, { ecc: card.ecc });
    } catch (err) {
      const message = err && err.message ? err.message : 'QR을 만들지 못했습니다.';
      validation = { ...validation, ok: false, errors: { ...validation.errors, payload: message } };
    }
  }
  const errors = { ...sizeErrors, ...validation.errors };
  const valid = validation.ok && Boolean(qr) && Object.keys(sizeErrors).length === 0;
  const assessment = qr ? assessCard(card, qr) : null;
  return { card, validation, qr, assessment, errors, sizeErrors, valid };
}

function renderConfidence(a, qr) {
  const summary =
    a.level === 'good'
      ? '이 설정이면 매장·행사장에서 무리 없이 찍힙니다.'
      : a.level === 'warn'
        ? '대체로 찍히지만, 작게 인쇄하거나 먼 거리에서는 실패할 수 있어요.'
        : '이대로 인쇄하면 스캔이 안 될 수 있어요. 아래 경고를 먼저 해결하세요.';
  const checks = a.checks
    .map(
      (c) =>
        `<li class="check-item ${c.status}"><span class="check-dot" aria-hidden="true"></span><span class="check-label">${c.label}</span><span class="check-value">${c.value}</span><span class="check-detail">${c.detail}</span></li>`
    )
    .join('');
  const warnings = a.warnings.length
    ? `<div class="warn-box ${a.level === 'bad' ? 'bad' : ''}"><strong>확인해 주세요</strong><ul>${a.warnings
        .map((w) => `<li>${w}</li>`)
        .join('')}</ul></div>`
    : '';
  el.confidence.innerHTML = `
    <div class="score-row">
      <div class="score-badge ${a.level}" aria-hidden="true"><strong>${a.score}</strong><span>점</span></div>
      <div>
        <p class="level-label ${a.level}">${a.levelLabel} · ${a.score}점</p>
        <p class="level-sub">${summary}</p>
      </div>
    </div>
    <ul class="checks">${checks}</ul>
    ${warnings}
    <p class="distance-note">참고용 예상 인식 거리: 약 ${a.distanceM}m · QR 버전 ${qr.version} (${qr.size}×${qr.size}) · ${qr.ecc} 레벨</p>
  `;
}

function renderMeter(card) {
  const p = getPalette(card.palette);
  const ratio = contrastRatio(p.qrDark, p.qrLight);
  const status = ratio >= 7 ? 'good' : ratio >= 4.5 ? 'warn' : 'bad';
  el.meter.className = `meter ${status}`;
  el.meterValue.textContent = `${ratio.toFixed(1)}:1`;
  el.meterFill.style.width = `${clamp((ratio / 21) * 100, 0, 100)}%`;
  el.meterHint.textContent =
    status === 'good'
      ? '권장 7:1 이상 — 충분합니다.'
      : status === 'warn'
        ? '4.5:1 이상이지만 7:1보다 낮아요. 작게 인쇄하면 스캔이 불안정할 수 있습니다.'
        : '4.5:1 미만 — 이 팔레트로는 스캔이 어려울 수 있어요.';
}

function renderSheet(card, qr) {
  const raw = el.copies.value.trim();
  const n = Number(raw);
  const copiesOk = raw !== '' && Number.isFinite(n) && n >= 1;
  const plan = buildSheetPlan(card, copiesOk ? n : 1);
  if (!copiesOk) {
    el.sheetHint.textContent = '매수는 1 이상의 숫자로 입력하세요.';
  } else if (n !== plan.requested) {
    el.sheetHint.textContent = `매수는 정수로 입력하세요. 현재 ${plan.requested}장으로 계산했습니다.`;
  } else if (plan.clamped) {
    el.sheetHint.textContent = `이 카드는 A4 한 장에 최대 ${plan.capacity}장(${plan.cols}열 × ${plan.rows}행)까지 들어갑니다. 요청한 ${plan.requested}장 중 ${plan.used}장만 배치합니다.`;
  } else {
    el.sheetHint.textContent = `A4 한 장에 최대 ${plan.capacity}장 (${plan.cols}열 × ${plan.rows}행) 배치 · 현재 ${plan.used}장`;
  }
  if (qr) {
    el.sheetPreview.innerHTML = buildSheetSvg(card, qr, { copies: copiesOk ? n : 1, cutGuides: card.cutGuides });
  } else {
    el.sheetPreview.innerHTML = '<div class="empty-state">QR을 만들 수 있으면 A4 배치가 여기에 표시됩니다.</div>';
  }
}

function setSim(mode) {
  const key = SIM_CAPTIONS[mode] ? mode : 'normal';
  el.viewfinder.className = `viewfinder sim-${key}`;
  el.simCaption.textContent = SIM_CAPTIONS[key];
}

function render() {
  const model = computeModel();
  state.last = model;
  const { card, validation, qr, assessment, errors, valid } = model;

  for (const [type, pane] of Object.entries(el.fields)) pane.hidden = type !== card.type;
  const meta = TYPE_META.find((t) => t.id === card.type);
  el.typeHint.textContent = meta ? meta.hint : '';
  el.passwordField.hidden = card.type === 'wifi' && card.fields.auth === 'nopass';

  for (const node of $$('[data-error-for]')) {
    const msg = errors[node.dataset.errorFor] || '';
    node.textContent = msg;
    node.hidden = !msg;
  }
  for (const input of $$('[data-field], [data-card]')) {
    const key = input.dataset.field || input.dataset.card;
    if (!key) continue;
    if (errors[key]) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }
  const general = [errors.payload, errors.type].filter(Boolean).join(' ');
  el.formAlert.textContent = general;
  el.formAlert.hidden = !general;
  const warnText = validation.warnings.join(' ');
  el.formWarnings.textContent = warnText;
  el.formWarnings.hidden = !warnText;

  if (qr && assessment) {
    el.preview.innerHTML = buildCardSvg(card, qr, {
      safeZone: card.safeZone,
      label: `${cardLabel(card)} QR 카드 미리보기`,
    });
    el.preview.hidden = false;
    el.previewEmpty.hidden = true;
    renderConfidence(assessment, qr);
  } else {
    el.preview.innerHTML = '';
    el.preview.hidden = true;
    el.previewEmpty.hidden = false;
    el.confidence.innerHTML =
      '<div class="preview-empty-note">내용을 입력하면 스캔 신뢰도 점수와 점검 항목이 여기에 표시됩니다.</div>';
  }
  renderMeter(card);
  renderSheet(card, qr);

  for (const btn of [el.btnPng, el.btnSvg, el.btnSheetSvg, el.btnPrint, el.btnSave]) {
    btn.disabled = !valid;
  }
  setSim(state.sim);
  syncPresetSelect(card);
}

function syncPresetSelect(card) {
  const match = SIZE_PRESETS.find((p) => p.widthMm === card.widthMm && p.heightMm === card.heightMm);
  el.preset.value = !state.customSize && match ? match.id : 'custom';
}

function syncFormFromCard() {
  const c = state.card;
  for (const type of Object.keys(el.fields)) {
    const def = defaultFields(type);
    for (const input of $$('[data-field]', el.fields[type])) {
      const v = def[input.dataset.field];
      if (input.type === 'checkbox') input.checked = Boolean(v);
      else input.value = v == null ? '' : v;
    }
  }
  const active = el.fields[c.type] || el.fields.wifi;
  for (const input of $$('[data-field]', active)) {
    const v = c.fields ? c.fields[input.dataset.field] : undefined;
    if (input.type === 'checkbox') input.checked = Boolean(v);
    else input.value = v == null ? '' : v;
  }
  for (const radio of $$('input[name="type"]')) radio.checked = radio.value === c.type;
  for (const input of $$('[data-card]')) {
    const key = input.dataset.card;
    if (input.type === 'radio') input.checked = input.value === String(c[key]);
    else if (input.type === 'checkbox') input.checked = Boolean(c[key]);
    else input.value = c[key] == null ? '' : c[key];
  }
  const pw = $('#f-password');
  if (pw) pw.type = 'password';
  const show = $('#show-password');
  if (show) show.checked = false;
}

function newId() {
  state.seq += 1;
  return `card-${Date.now().toString(36)}-${state.seq.toString(36)}`;
}

function applyPreset(id) {
  const preset = SIZE_PRESETS.find((p) => p.id === id);
  if (!preset) {
    state.customSize = true;
    el.preset.value = 'custom';
    $('[data-card="widthMm"]').focus();
    return;
  }
  state.customSize = false;
  state.card.widthMm = preset.widthMm;
  state.card.heightMm = preset.heightMm;
  state.card.qrSizeMm = preset.qrSizeMm;
  $('[data-card="widthMm"]').value = preset.widthMm;
  $('[data-card="heightMm"]').value = preset.heightMm;
  $('[data-card="qrSizeMm"]').value = preset.qrSizeMm;
  render();
}

function currentCopies() {
  const n = Math.round(Number(el.copies.value));
  return Number.isFinite(n) && n >= 1 ? n : 0;
}

async function exportPng() {
  const m = state.last;
  if (!m || !m.valid) {
    setStatus(el.exportStatus, '내용과 크기 입력을 먼저 확인하세요.', true);
    return;
  }
  if (state.busy) return;
  state.busy = true;
  el.btnPng.disabled = true;
  setStatus(el.exportStatus, 'PNG를 만드는 중…');
  try {
    const scale = 300 / 25.4;
    const widthPx = Math.round(m.card.widthMm * scale);
    const heightPx = Math.round(m.card.heightMm * scale);
    const svg = buildCardSvg(m.card, m.qr, { pxPerMm: scale });
    const blob = await svgToPngBlob(svg, widthPx, heightPx);
    downloadBlob(`${safeFileName(cardLabel(m.card))}-qr-300dpi.png`, blob);
    setStatus(el.exportStatus, `PNG를 저장했습니다 (${widthPx}×${heightPx}px, 300dpi).`);
  } catch (err) {
    setStatus(el.exportStatus, err && err.message ? err.message : 'PNG를 저장하지 못했습니다.', true);
  } finally {
    state.busy = false;
    render();
  }
}

function exportSvg() {
  const m = state.last;
  if (!m || !m.valid) {
    setStatus(el.exportStatus, '내용과 크기 입력을 먼저 확인하세요.', true);
    return;
  }
  const svg = buildCardSvg(m.card, m.qr);
  downloadText(`${safeFileName(cardLabel(m.card))}-qr-card.svg`, svg, 'image/svg+xml;charset=utf-8');
  setStatus(el.exportStatus, 'SVG 벡터 파일을 저장했습니다. 인쇄소에 그대로 넘길 수 있어요.');
}

function exportSheetSvg() {
  const m = state.last;
  if (!m || !m.valid) {
    setStatus(el.sheetStatus, '내용과 크기 입력을 먼저 확인하세요.', true);
    return;
  }
  const copies = currentCopies();
  if (!copies) {
    setStatus(el.sheetStatus, '매수는 1 이상의 숫자로 입력하세요.', true);
    return;
  }
  const plan = buildSheetPlan(m.card, copies);
  const svg = buildSheetSvg(m.card, m.qr, { copies, cutGuides: m.card.cutGuides });
  downloadText(`${safeFileName(cardLabel(m.card))}-a4-sheet.svg`, svg, 'image/svg+xml;charset=utf-8');
  setStatus(
    el.sheetStatus,
    plan.clamped
      ? `A4 한 장에 최대 ${plan.capacity}장까지만 들어가 ${plan.used}장을 배치한 시트를 저장했습니다.`
      : `${plan.used}장을 배치한 A4 시트를 저장했습니다.`
  );
}

function printSheet() {
  const m = state.last;
  if (!m || !m.valid) {
    setStatus(el.sheetStatus, '내용과 크기 입력을 먼저 확인하세요.', true);
    return;
  }
  const copies = currentCopies();
  if (!copies) {
    setStatus(el.sheetStatus, '매수는 1 이상의 숫자로 입력하세요.', true);
    return;
  }
  const plan = buildSheetPlan(m.card, copies);
  const svg = buildSheetSvg(m.card, m.qr, { copies, cutGuides: m.card.cutGuides });
  mountPrintSheet(svg);
  triggerPrint();
  setStatus(
    el.sheetStatus,
    plan.clamped
      ? `최대 ${plan.capacity}장까지만 한 장에 배치됩니다. 인쇄 창에서 용지 A4·배율 100%를 확인하세요.`
      : '인쇄 창을 열었습니다. 용지 A4·배율 100%(실제 크기)로 인쇄하세요.'
  );
}

function loadLibrary() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    const arr = Array.isArray(data) ? data : data && Array.isArray(data.cards) ? data.cards : [];
    return arr
      .map((c, i) => normalizeCard(c, `saved-${i}`))
      .filter(Boolean)
      .slice(0, MAX_LIBRARY);
  } catch {
    return [];
  }
}

function persistLibrary() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, cards: state.library }));
    return true;
  } catch {
    return false;
  }
}

function formatWhen(ts) {
  const d = new Date(Number(ts) || Date.now());
  if (Number.isNaN(d.getTime())) return '';
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}.${mm}.${dd}`;
}

function renderLibrary() {
  if (!state.library.length) {
    el.libraryList.innerHTML =
      '<div class="empty-state"><strong>아직 저장한 카드가 없습니다</strong>현재 카드를 저장하면 여기에 모이고, JSON으로 내보내거나 다른 기기에서 불러올 수 있어요.</div>';
    return;
  }
  el.libraryList.innerHTML = state.library
    .map((c) => {
      const p = getPalette(c.palette);
      const when = formatWhen(c.updatedAt || c.createdAt);
      return `<div class="lib-item">
        <span class="lib-dot" aria-hidden="true" style="background:${p.bg};--dot-fg:${p.qrDark}"></span>
        <div class="lib-main">
          <p class="lib-title">${esc(cardLabel(c))}</p>
          <p class="lib-meta">${esc(TYPE_LABEL[c.type] || c.type)} · ${c.widthMm}×${c.heightMm}mm${when ? ` · ${when}` : ''}</p>
        </div>
        <div class="lib-actions">
          <button type="button" class="btn small" data-action="load" data-id="${esc(c.id)}">불러오기</button>
          <button type="button" class="btn small" data-action="delete" data-id="${esc(c.id)}">삭제</button>
        </div>
      </div>`;
    })
    .join('');
}

function saveCurrent() {
  const m = state.last;
  if (!m || !m.valid) {
    setStatus(el.libraryStatus, '내용과 크기를 먼저 확인하세요.', true);
    return;
  }
  const now = Date.now();
  const copy = JSON.parse(JSON.stringify(m.card));
  copy.id = newId();
  copy.createdAt = now;
  copy.updatedAt = now;
  copy.title = String(copy.title || '').trim();
  state.library.unshift(copy);
  if (state.library.length > MAX_LIBRARY) state.library.length = MAX_LIBRARY;
  const ok = persistLibrary();
  renderLibrary();
  setStatus(
    el.libraryStatus,
    ok
      ? `‘${cardLabel(copy)}’ 카드를 저장했습니다. (${state.library.length}장)`
      : '브라우저 저장 공간을 쓸 수 없어 이번 세션에만 보관합니다.',
    !ok
  );
}

function loadCard(id) {
  const found = state.library.find((c) => c.id === id);
  if (!found) return;
  state.card = JSON.parse(JSON.stringify(found));
  state.customSize = !SIZE_PRESETS.some(
    (p) => p.widthMm === state.card.widthMm && p.heightMm === state.card.heightMm
  );
  syncFormFromCard();
  render();
  setStatus(el.libraryStatus, `‘${cardLabel(found)}’ 카드를 불러왔습니다.`);
  const panel = el.preview.closest('.preview-panel');
  if (panel && panel.scrollIntoView) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function deleteCard(id) {
  const found = state.library.find((c) => c.id === id);
  if (!found) return;
  state.library = state.library.filter((c) => c.id !== id);
  persistLibrary();
  renderLibrary();
  setStatus(el.libraryStatus, `‘${cardLabel(found)}’ 카드를 삭제했습니다.`);
}

function exportJson() {
  const json = serializeLibrary(state.library, Date.now());
  downloadText('scanproof-qr-cards.json', json, 'application/json;charset=utf-8');
  setStatus(
    el.libraryStatus,
    state.library.length
      ? `${state.library.length}장을 JSON 파일로 내보냈습니다.`
      : '빈 카드함을 JSON 파일로 내보냈습니다.'
  );
}

async function handleImport(file) {
  if (!file) return;
  if (file.size > 2 * 1024 * 1024) {
    setStatus(el.libraryStatus, 'JSON 파일이 너무 큽니다(2MB 이하만 가능).', true);
    return;
  }
  try {
    const text = await file.text();
    const parsed = parseLibraryJson(text);
    if (!parsed.ok) {
      setStatus(el.libraryStatus, parsed.error, true);
      return;
    }
    const existing = new Set(state.library.map((c) => c.id));
    let added = 0;
    const now = Date.now();
    for (const card of parsed.cards.slice(0, MAX_LIBRARY)) {
      let id = card.id || newId();
      while (!id || existing.has(id)) id = newId();
      existing.add(id);
      state.library.unshift({
        ...card,
        id,
        createdAt: card.createdAt || now,
        updatedAt: now,
      });
      added += 1;
    }
    state.library = state.library.slice(0, MAX_LIBRARY);
    const ok = persistLibrary();
    renderLibrary();
    setStatus(
      el.libraryStatus,
      ok
        ? `${added}장의 카드를 가져왔습니다. (${state.library.length}장 보관 중)`
        : `${added}장을 가져왔지만 브라우저 저장 공간에 쓰지 못했습니다.`,
      !ok
    );
  } catch {
    setStatus(el.libraryStatus, '파일을 읽지 못했습니다. UTF-8 JSON 파일인지 확인하세요.', true);
  }
}

function fillSample() {
  const type = state.card.type;
  const sample = SAMPLE_FIELDS[type];
  const pane = el.fields[type];
  if (!sample || !pane) return;
  for (const input of $$('[data-field]', pane)) {
    const v = sample[input.dataset.field];
    if (input.type === 'checkbox') input.checked = Boolean(v);
    else input.value = v == null ? '' : v;
  }
  render();
}

function onFormChange(e) {
  const t = e.target;
  if (!t || typeof t.matches !== 'function') return;
  if (t.matches('input[name="type"]')) {
    render();
    return;
  }
  if (t.matches('#d-preset')) {
    applyPreset(t.value);
    return;
  }
  if (t.matches('input[name="sim"]')) {
    state.sim = t.value;
    setSim(state.sim);
    return;
  }
  if (t.matches('#show-password')) {
    const pw = $('#f-password');
    if (pw) pw.type = t.checked ? 'text' : 'password';
    return;
  }
  if (t.matches('#import-file')) {
    handleImport(t.files && t.files[0]);
    t.value = '';
    return;
  }
  if (t.matches('[data-field], [data-card], #d-copies')) render();
}

function onFormInput(e) {
  const t = e.target;
  if (!t || typeof t.matches !== 'function') return;
  if (t.matches('[data-field], [data-card], #d-copies')) {
    if (t.type === 'checkbox' || t.type === 'radio' || t.type === 'file') return;
    if (t.matches('[data-card="widthMm"], [data-card="heightMm"]')) state.customSize = true;
    render();
  }
}

function bindEvents() {
  document.addEventListener('input', onFormInput);
  document.addEventListener('change', onFormChange);
  $('#btn-sample').addEventListener('click', fillSample);
  el.btnPng.addEventListener('click', exportPng);
  el.btnSvg.addEventListener('click', exportSvg);
  el.btnSheetSvg.addEventListener('click', exportSheetSvg);
  el.btnPrint.addEventListener('click', printSheet);
  el.btnSave.addEventListener('click', saveCurrent);
  $('#btn-export-json').addEventListener('click', exportJson);
  $('#btn-import-json').addEventListener('click', () => el.importFile.click());
  el.libraryList.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const id = btn.dataset.id;
    if (btn.dataset.action === 'delete') deleteCard(id);
    else if (btn.dataset.action === 'load') loadCard(id);
  });
}

function init() {
  state.library = loadLibrary();
  state.customSize = !SIZE_PRESETS.some(
    (p) => p.widthMm === state.card.widthMm && p.heightMm === state.card.heightMm
  );
  syncFormFromCard();
  renderLibrary();
  bindEvents();
  render();
}

init();
