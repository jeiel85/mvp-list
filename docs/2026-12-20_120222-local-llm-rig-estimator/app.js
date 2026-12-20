import * as L from './logic.js';

const $ = (id) => document.getElementById(id);
const state = { config: L.cloneConfig(L.DEFAULT_CONFIG), compare: [], result: null, valid: false };
let uid = 0;
let statusTimer = 0;
const nextId = () => `c${Date.now().toString(36)}${(uid++).toString(36)}`;

const FIELD_INPUTS = {
  modelPreset: 'model-preset', quant: 'quant', kvQuant: 'kv-quant', context: 'context', batch: 'batch',
  gpuPreset: 'gpu-preset', ramGB: 'ram', efficiency: 'efficiency', totalB: 'cm-total', activeB: 'cm-active',
  layers: 'cm-layers', kvHeads: 'cm-kvheads', headDim: 'cm-headdim', vramGB: 'cg-vram', bandwidth: 'cg-bw',
};

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null) continue;
    if (k === 'text') node.textContent = v;
    else if (k === 'class') node.className = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else node.setAttribute(k, v);
  }
  for (const c of [].concat(children)) {
    if (c == null) continue;
    node.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return node;
}

function status(message, kind = 'ok') {
  const box = $('status');
  box.textContent = message;
  box.className = `status show${kind === 'error' ? ' error' : ''}`;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { box.className = 'status'; }, 3400);
}

function fillSelect(select, items) {
  select.replaceChildren(...items.map((item) => el('option', { value: item.id, text: item.name || item.label || item.id })));
}

function updateNotes() {
  const modelId = $('model-preset').value;
  const gpuId = $('gpu-preset').value;
  $('custom-model-fields').hidden = modelId !== 'custom';
  $('custom-gpu-fields').hidden = gpuId !== 'custom';
  const m = L.MODELS.find((x) => x.id === modelId);
  const g = L.GPUS.find((x) => x.id === gpuId);
  $('model-note').textContent = m ? m.note : '';
  $('gpu-note').textContent = g ? (g.note || `VRAM ${g.vramGB}GB · 메모리 대역폭 ${g.bandwidth}GB/s`) : '';
  $('eff-out').textContent = `${Math.round(Number($('efficiency').value) * 100)}%`;
}

const num = (id) => { const v = $(id).value.trim(); return v === '' ? NaN : Number(v); };

function readFormConfig() {
  return {
    modelPreset: $('model-preset').value,
    quant: $('quant').value,
    kvQuant: $('kv-quant').value,
    context: num('context'),
    batch: num('batch'),
    gpuPreset: $('gpu-preset').value,
    ramGB: num('ram'),
    efficiency: num('efficiency'),
    customModel: {
      name: $('cm-name').value.trim(), totalB: num('cm-total'), activeB: num('cm-active'),
      layers: num('cm-layers'), kvHeads: num('cm-kvheads'), headDim: num('cm-headdim'),
    },
    customGpu: { name: $('cg-name').value.trim(), vramGB: num('cg-vram'), bandwidth: num('cg-bw') },
  };
}

function setNumber(id, value) {
  const node = $(id);
  if (typeof value === 'number' && Number.isFinite(value)) node.value = String(value);
  else node.value = '';
}

function applyConfigToForm(c) {
  const setSelect = (id, value, fallback) => { const n = $(id); n.value = value; if (n.value !== value) n.value = fallback; };
  setSelect('model-preset', c.modelPreset, L.DEFAULT_CONFIG.modelPreset);
  setSelect('quant', c.quant, L.DEFAULT_CONFIG.quant);
  setSelect('kv-quant', c.kvQuant, L.DEFAULT_CONFIG.kvQuant);
  setSelect('gpu-preset', c.gpuPreset, L.DEFAULT_CONFIG.gpuPreset);
  setNumber('context', c.context);
  setNumber('batch', c.batch);
  setNumber('ram', c.ramGB);
  const eff = $('efficiency');
  eff.value = String(Number.isFinite(c.efficiency) ? c.efficiency : L.DEFAULT_CONFIG.efficiency);
  const m = c.customModel || {};
  $('cm-name').value = m.name || '';
  setNumber('cm-total', m.totalB); setNumber('cm-active', m.activeB); setNumber('cm-layers', m.layers);
  setNumber('cm-kvheads', m.kvHeads); setNumber('cm-headdim', m.headDim);
  const g = c.customGpu || {};
  $('cg-name').value = g.name || '';
  setNumber('cg-vram', g.vramGB); setNumber('cg-bw', g.bandwidth);
  updateNotes();
}

function showErrors(errors) {
  for (const id of Object.values(FIELD_INPUTS)) $(id).removeAttribute('aria-invalid');
  const box = $('form-errors');
  if (!errors.length) { box.hidden = true; box.replaceChildren(); return; }
  for (const err of errors) {
    const id = FIELD_INPUTS[err.field];
    if (id) $(id).setAttribute('aria-invalid', 'true');
  }
  box.replaceChildren(el('p', { text: '입력값을 확인해 주세요.', style: 'margin:0 0 4px;font-weight:700' }), el('ul', {}, errors.map((e) => el('li', { text: e.message }))));
  box.hidden = false;
}

const formatKB = (bytes) => (bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)}MB` : `${Math.round(bytes / 1024)}KB`);

function renderResult(r) {
  const badge = $('verdict-badge');
  badge.textContent = r.verdict.label;
  badge.className = `badge ${r.verdict.level}`;
  badge.hidden = false;

  $('speed-value').textContent = L.formatSpeedRange(r.speed);
  $('speed-sub').textContent = r.mode === 'impossible'
    ? '이 구성에서는 모델을 적재할 수 없습니다. 아래 판정을 확인하세요.'
    : `활성 ${r.model.activeB}B · ${r.gpu.name} ${r.gpu.bandwidth}GB/s × 효율 ${Math.round(r.efficiency * 100)}% 기준`;

  const bar = $('usage-bar');
  const seg = (cls, ratio) => { if (ratio > 0) bar.append(el('span', { class: `seg ${cls}`, style: `width:${Math.max(0.8, ratio * 100).toFixed(2)}%` })); };
  bar.replaceChildren();
  if (r.totalGB <= r.vramGB) {
    seg('weights', r.weightsGB / r.vramGB); seg('kv', r.kvGB / r.vramGB); seg('overhead', r.overheadGB / r.vramGB);
    $('usage-legend').textContent = `VRAM ${r.vramGB}GB 중 ${L.formatGB(r.totalGB)} 사용 · 여유 ${L.formatGB(r.headroomGB)} (가중치·KV·오버헤드)`;
  } else {
    seg('weights', r.weightsGB / r.totalGB); seg('kv', r.kvGB / r.totalGB); seg('overhead', r.overheadGB / r.totalGB);
    seg('over', (r.totalGB - r.vramGB) / r.totalGB);
    $('usage-legend').textContent = `필요 ${L.formatGB(r.totalGB)} 중 VRAM ${r.vramGB}GB · 빗금 친 ${L.formatGB(r.overflowGB)}는 VRAM 초과분(오프로드 또는 부족)`;
  }

  $('verdict-detail').textContent = r.verdict.detail;

  const stats = [
    ['필요 메모리 합계', L.formatGB(r.totalGB), `가중치 ${L.formatGB(r.weightsGB)} + KV ${L.formatGB(r.kvGB)} + 오버헤드 ${L.formatGB(r.overheadGB)}`, true],
    ['GPU VRAM', `${r.vramGB}GB`, r.headroomGB >= 0 ? `여유 ${L.formatGB(r.headroomGB)}` : `초과 ${L.formatGB(r.overflowGB)}`],
    ['가중치', L.formatGB(r.weightsGB), r.isMoE ? `활성 ${r.model.activeB}B분 ${L.formatGB(r.activeWeightsGB)}` : `전체 ${r.model.totalB}B`],
    ['KV 캐시', L.formatGB(r.kvGB), `토큰당 ${formatKB(r.kvPerTokenBytes)} · ${r.context.toLocaleString('ko-KR')}토큰 × 배치 ${r.batch}`],
    ['활성 파라미터', `${r.model.activeB}B`, r.isMoE ? `전체 ${r.model.totalB}B 중 (MoE)` : 'Dense 모델'],
    ['시스템 RAM', `${r.ramGB}GB`, r.mode === 'offload' ? `오프로드 ${L.formatGB(r.overflowGB)} 필요` : r.mode === 'impossible' ? 'RAM까지 합쳐도 부족' : '오프로드 불필요'],
    ['효율 계수', `${Math.round(r.efficiency * 100)}%`, '대역폭 대비 실제 토큰 생성 비율'],
  ];
  $('stats').replaceChildren(...stats.map(([label, value, sub, wide]) => el('div', { class: `stat${wide ? ' wide' : ''}` }, [
    el('dt', { text: label }),
    el('dd', {}, [value, sub ? el('small', { text: sub }) : null]),
  ])));
  $('disclaimer').textContent = `※ ${L.DISCLAIMER}`;

  $('result-empty').hidden = true;
  $('result-body').hidden = false;
  if (!$('share-box').hidden) $('share-url').value = L.buildShareUrl(location.href, { config: state.config, compare: state.compare });
}

function sameConfig(a, b) {
  const keys = ['modelPreset', 'quant', 'kvQuant', 'context', 'batch', 'gpuPreset', 'ramGB', 'efficiency'];
  return keys.every((k) => a[k] === b[k])
    && JSON.stringify(a.customModel) === JSON.stringify(b.customModel)
    && JSON.stringify(a.customGpu) === JSON.stringify(b.customGpu);
}

function renderCompare() {
  const slots = state.compare;
  const wrap = $('compare-table-wrap');
  $('compare-count').textContent = slots.length ? `${slots.length} / 3` : '';
  $('compare-section').classList.toggle('is-empty', slots.length === 0);
  if (!slots.length) {
    wrap.hidden = true;
    $('compare-empty').hidden = false;
    $('compare-head').replaceChildren();
    $('compare-body').replaceChildren();
    return;
  }
  $('compare-empty').hidden = true;
  wrap.hidden = false;

  const headRow = el('tr', {}, [el('th', { scope: 'col', text: '항목' })]);
  for (const slot of slots) {
    headRow.append(el('th', { scope: 'col' }, [
      el('span', { class: 'slot-title', text: slot.label }),
      el('div', { class: 'slot-actions' }, [
        el('button', { type: 'button', class: 'btn small', text: '불러오기', dataset: { action: 'load', id: slot.id }, 'aria-label': `${slot.label} 구성을 입력창으로 불러오기` }),
        el('button', { type: 'button', class: 'btn small', text: '삭제', dataset: { action: 'remove', id: slot.id }, 'aria-label': `${slot.label} 구성을 비교에서 삭제` }),
      ]),
    ]));
  }
  $('compare-head').replaceChildren(headRow);

  const computed = slots.map((slot) => ({ slot, r: L.estimate(slot.config) }));
  const rows = [
    ['모델', (s) => { const m = L.resolveModel(s); return `${m.name} (${m.totalB}B${m.activeB < m.totalB ? ` / 활성 ${m.activeB}B` : ''})`; }],
    ['GPU', (s) => { const g = L.resolveGpu(s); return `${g.name} · ${g.vramGB}GB`; }],
    ['양자화', (s) => { const q = L.getQuant(s.quant); const kv = L.getKvQuant(s.kvQuant); return `${q ? q.label : s.quant} · KV ${kv ? kv.label : s.kvQuant}`; }],
    ['컨텍스트 · 배치', (s) => `${s.context.toLocaleString('ko-KR')} 토큰 · 배치 ${s.batch}`],
    ['필요 메모리', (s, r) => `${L.formatGB(r.totalGB)} (가중치 ${L.formatGB(r.weightsGB)} + KV ${L.formatGB(r.kvGB)})`],
    ['GPU VRAM', (s, r) => `${r.vramGB}GB · ${r.headroomGB >= 0 ? `여유 ${L.formatGB(r.headroomGB)}` : `초과 ${L.formatGB(r.overflowGB)}`}`],
    ['판정', (s, r) => ({ text: r.verdict.label, cls: `verdict-text ${r.verdict.level}` })],
    ['예상 속도', (s, r) => L.formatSpeedRange(r.speed)],
  ];
  const body = document.createDocumentFragment();
  for (const [label, fn] of rows) {
    const tr = el('tr', {}, [el('th', { scope: 'row', text: label })]);
    for (const { slot, r } of computed) {
      const out = fn(slot.config, r);
      const td = el('td');
      if (out && typeof out === 'object') td.append(el('span', { class: out.cls, text: out.text }));
      else td.textContent = out;
      tr.append(td);
    }
    body.append(tr);
  }
  $('compare-body').replaceChildren(body);
}

function syncUrl() {
  if (!/^https?:$/.test(location.protocol)) return;
  try {
    history.replaceState(null, '', L.buildShareUrl(location.href, { config: state.config, compare: state.compare }));
  } catch { return; }
}

function render({ announce = false } = {}) {
  state.config = readFormConfig();
  updateNotes();
  const { ok, errors } = L.validateConfig(state.config);
  showErrors(errors);
  if (!ok) {
    state.valid = false;
    state.result = null;
    $('verdict-badge').hidden = true;
    $('result-body').hidden = true;
    $('result-empty').hidden = false;
    $('result-empty').textContent = '입력값에 문제가 있습니다. 위 오류 메시지를 고친 뒤 다시 계산해 주세요.';
    renderCompare();
    return;
  }
  state.result = L.estimate(state.config);
  state.valid = true;
  renderResult(state.result);
  renderCompare();
  syncUrl();
  if (announce) status('추정 결과를 새로 계산했습니다.');
}

async function copyText(text) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
  }
  try {
    const ta = el('textarea', { readonly: '', 'aria-hidden': 'true', style: 'position:fixed;top:-1000px;left:-1000px;opacity:0' });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}

function addCompare() {
  if (!state.valid || !state.result) { status('먼저 입력값을 고쳐 유효한 결과를 만든 뒤 비교에 추가하세요.', 'error'); return; }
  if (state.compare.length >= 3) { status('비교는 최대 3개까지 담을 수 있습니다. 하나를 삭제한 뒤 다시 시도하세요.', 'error'); return; }
  const cfg = L.cloneConfig(state.config);
  if (state.compare.some((s) => sameConfig(s.config, cfg))) { status('같은 구성이 이미 비교에 들어 있습니다. 값을 바꿔 보세요.', 'error'); return; }
  state.compare.push(L.makeSlot(cfg, nextId()));
  renderCompare();
  syncUrl();
  status(`비교에 추가했습니다 (${state.compare.length}/3). 입력을 바꿔 다른 구성을 담아 보세요.`);
}

async function makeShareLink() {
  if (!state.valid) { status('공유할 결과가 없습니다. 먼저 입력값을 고쳐 주세요.', 'error'); return; }
  const url = L.buildShareUrl(location.href, { config: state.config, compare: state.compare });
  $('share-url').value = url;
  $('share-box').hidden = false;
  const copied = await copyText(url);
  status(copied ? '공유 링크를 만들어 클립보드에 복사했습니다.' : '공유 링크를 만들었습니다. 아래 입력창에서 복사하세요.');
  $('share-url').focus();
  $('share-url').select();
}

function downloadJson() {
  if (!state.valid) { status('내려받을 결과가 없습니다. 먼저 입력값을 고쳐 주세요.', 'error'); return; }
  try {
    const data = L.buildExportObject(state);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = el('a', { href: url, download: 'local-llm-estimate.json', style: 'display:none' });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    status('JSON 파일(local-llm-estimate.json)을 내려받았습니다.');
  } catch { status('JSON 파일을 만들지 못했습니다.', 'error'); }
}

function bind() {
  $('config-form').addEventListener('submit', (e) => {
    e.preventDefault();
    render({ announce: true });
    if (state.valid && typeof $('result-section').scrollIntoView === 'function') {
      $('result-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
  $('config-form').addEventListener('change', () => render());
  $('config-form').addEventListener('input', (e) => {
    if (e.target.id === 'efficiency') { $('eff-out').textContent = `${Math.round(Number(e.target.value) * 100)}%`; render(); }
  });
  $('btn-reset').addEventListener('click', () => {
    applyConfigToForm(L.cloneConfig(L.DEFAULT_CONFIG));
    render();
    status('기본값으로 되돌렸습니다. 비교 목록은 그대로 둡니다.');
  });
  $('btn-add-compare').addEventListener('click', addCompare);
  $('btn-copy').addEventListener('click', async () => {
    if (!state.valid) { status('복사할 결과가 없습니다. 먼저 입력값을 고쳐 주세요.', 'error'); return; }
    const ok = await copyText(L.buildExportText(state));
    status(ok ? '결과 요약을 클립보드에 복사했습니다.' : '클립보드에 복사하지 못했습니다. 공유 링크나 JSON 내려받기를 이용하세요.', ok ? 'ok' : 'error');
  });
  $('btn-json').addEventListener('click', downloadJson);
  $('btn-share').addEventListener('click', makeShareLink);
  $('btn-print').addEventListener('click', () => {
    try {
      window.print();
      status('인쇄 창을 열었습니다. 결과 카드만 인쇄됩니다.');
    } catch { status('인쇄 창을 열지 못했습니다. 브라우저의 인쇄 기능을 사용하세요.', 'error'); }
  });
  $('btn-clear-compare').addEventListener('click', () => {
    if (!state.compare.length) { status('비교 목록이 이미 비어 있습니다.'); return; }
    state.compare = [];
    renderCompare();
    syncUrl();
    status('비교 목록을 모두 비웠습니다.');
  });
  $('compare-table').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const slot = state.compare.find((s) => s.id === btn.dataset.id);
    if (!slot) return;
    if (btn.dataset.action === 'remove') {
      state.compare = state.compare.filter((s) => s.id !== slot.id);
      renderCompare();
      syncUrl();
      status('비교에서 삭제했습니다.');
    } else if (btn.dataset.action === 'load') {
      applyConfigToForm(L.cloneConfig(slot.config));
      render();
      status(`"${slot.label}" 구성을 입력창에 불러왔습니다.`);
      $('config-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
}

function loadFromHash() {
  const hash = location.hash || '';
  if (!hash.startsWith('#s=')) return { loaded: false, bad: false };
  try {
    const decoded = L.decodeState(decodeURIComponent(hash.slice(3)));
    if (!decoded) return { loaded: false, bad: true };
    state.config = decoded.config;
    state.compare = decoded.compare;
    return { loaded: true, bad: false };
  } catch {
    return { loaded: false, bad: true };
  }
}

function handleHashChange() {
  const link = loadFromHash();
  if (link.loaded) {
    applyConfigToForm(state.config);
    render();
    status('공유 링크에서 설정과 비교 목록을 불러왔습니다.');
  } else if (link.bad) {
    status('공유 링크를 읽을 수 없어 설정을 바꾸지 않았습니다. 주소를 다시 확인해 주세요.', 'error');
  }
}

function init() {
  fillSelect($('model-preset'), L.MODELS);
  fillSelect($('quant'), L.QUANTS);
  fillSelect($('kv-quant'), L.KV_QUANTS);
  fillSelect($('gpu-preset'), L.GPUS);
  const link = loadFromHash();
  applyConfigToForm(state.config);
  bind();
  render();
  if (link.loaded) status('공유 링크에서 설정과 비교 목록을 불러왔습니다.');
  else if (link.bad) status('공유 링크를 읽을 수 없어 기본값으로 시작합니다.', 'error');
  window.addEventListener('hashchange', handleHashChange);
}

init();
