import * as L from './logic.js';
import * as B from './backup.js';
import * as X from './exporters.js';

const STORAGE_KEY = 'cancel-by-board:v1';
const STATUS_LABEL = { overdue: '결제일 지남', soon: '곧 결제', later: '여유 있음', cancelled: '해지 완료' };
const STATUS_CLASS = { overdue: 'badge-overdue', soon: 'badge-soon', later: 'badge-later', cancelled: 'badge-cancelled' };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SHORT_CYCLE = { trial: '무료체험(1회 결제)', monthly: '매월 구독', yearly: '매년 구독' };

const $ = (sel) => document.querySelector(sel);

const els = {
  proBtn: $('#proBtn'), resetProBtn: $('#resetProBtn'), tabs: $('.tabs'),
  statUpcoming: $('#statUpcoming'), statUpcomingSub: $('#statUpcomingSub'),
  statYearly: $('#statYearly'), statYearlySub: $('#statYearlySub'),
  statNext: $('#statNext'), statNextSub: $('#statNextSub'), statNextCard: $('.stat-next'),
  addBtn: $('#addBtn'), sampleBtn: $('#sampleBtn'), icsBtn: $('#icsBtn'), printBtn: $('#printBtn'),
  limitNote: $('#limitNote'), itemList: $('#itemList'), archiveList: $('#archiveList'), archiveCount: $('#archiveCount'),
  itemForm: $('#itemForm'), formTitle: $('#formTitle'), formErrors: $('#formErrors'), submitBtn: $('#submitBtn'),
  cancelFormBtn: $('#cancelFormBtn'), nameInput: $('#nameInput'), cycleInput: $('#cycleInput'),
  priceInput: $('#priceInput'), chargeAtInput: $('#chargeAtInput'), leadInput: $('#leadInput'),
  emailInput: $('#emailInput'), cancelUrlInput: $('#cancelUrlInput'), checklistInput: $('#checklistInput'),
  textPicker: $('#textPicker'), textPickerWrap: $('#textPickerWrap'), textService: $('#textService'),
  textEmail: $('#textEmail'), textAccount: $('#textAccount'), textDate: $('#textDate'),
  textChargeDate: $('#textChargeDate'), textPlan: $('#textPlan'), textPrice: $('#textPrice'),
  textExtra: $('#textExtra'), cancelText: $('#cancelText'), copyTextBtn: $('#copyTextBtn'),
  resetTextBtn: $('#resetTextBtn'), textMsg: $('#textMsg'),
  backupBtn: $('#backupBtn'), restoreInput: $('#restoreInput'), dataMsg: $('#dataMsg'),
  proDialog: $('#proDialog'), proReason: $('#proReason'), unlockBtn: $('#unlockBtn'), proCloseBtn: $('#proCloseBtn'),
  printDialog: $('#printDialog'), printPreview: $('#printPreview'), doPrintBtn: $('#doPrintBtn'),
  printCloseBtn: $('#printCloseBtn'), printSheet: $('#printSheet'), toast: $('#toast'),
};

let state = loadState();
const ui = {
  tab: 'dashboard',
  editingId: null,
  textItemId: '',
  showingErrors: false,
  textManual: false,
  toastTimer: null,
};

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? B.normalizeState(JSON.parse(raw)) : { pro: false, items: [] };
  } catch {
    return { pro: false, items: [] };
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ pro: state.pro, items: state.items }));
  } catch {
    toast('브라우저 저장 공간을 쓸 수 없어요. 백업 파일로 저장해 두세요.');
  }
}

function makeId() {
  return `it_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function toast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(ui.toastTimer);
  ui.toastTimer = setTimeout(() => { els.toast.hidden = true; }, 3600);
}

function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k === 'checked') node.checked = !!v;
    else if (k === 'hidden') node.hidden = !!v;
    else if (k === 'on') for (const [ev, fn] of Object.entries(v)) node.addEventListener(ev, fn);
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false || c === true) continue;
    node.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return node;
}

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function switchTab(tab, { focus = false } = {}) {
  ui.tab = tab;
  for (const btn of document.querySelectorAll('.tab')) {
    const active = btn.dataset.tab === tab;
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    btn.tabIndex = active ? 0 : -1;
    if (active && focus) btn.focus();
  }
  for (const name of ['dashboard', 'text', 'archive']) {
    $(`#view-${name}`).hidden = name !== tab;
  }
  if (tab === 'text') {
    renderTextPicker();
    if (!ui.textManual) generateText();
  }
}

function renderSummary(now = new Date()) {
  const s = L.summarize(state.items, now);
  els.statUpcoming.textContent = L.formatWon(s.upcomingTotal);
  if (!s.activeCount) els.statUpcomingSub.textContent = '예정된 결제가 없어요';
  else if (s.overdueCount) els.statUpcomingSub.textContent = `지난 결제 ${L.formatWon(s.overdueTotal)}은 제외`;
  else els.statUpcomingSub.textContent = `다가오는 결제 ${s.activeCount}건`;

  els.statYearly.textContent = L.formatWon(s.yearlyTotal);
  els.statYearlySub.textContent = s.activeCount ? `월 환산 ${L.formatWon(s.monthlyEquivalent)}` : '결제 중인 구독이 없어요';

  els.statNextCard.classList.remove('is-overdue', 'is-soon');
  if (s.next) {
    els.statNext.textContent = s.next.name;
    els.statNextSub.textContent = `${L.formatKoreanDateTime(s.next.chargeAt)} · ${L.formatCountdown(s.next, now)}`;
    if (s.nextStatus === 'overdue') els.statNextCard.classList.add('is-overdue');
    if (s.nextStatus === 'soon') els.statNextCard.classList.add('is-soon');
  } else {
    els.statNext.textContent = '없음';
    els.statNextSub.textContent = '구독을 추가하면 알려 드려요';
  }
}

function renderLimitNote() {
  const active = L.activeItems(state.items).length;
  if (state.pro) {
    els.limitNote.textContent = `Pro 사용 중 · 구독을 제한 없이 등록할 수 있어요. (현재 ${active}개)`;
    return;
  }
  const full = active >= L.FREE_ITEM_LIMIT;
  const over = active > L.FREE_ITEM_LIMIT;
  const tail = over ? ' 한도를 넘어 새 구독은 추가할 수 없어요.' : full ? ' 한도에 도달했어요.' : '';
  els.limitNote.textContent = `무료판 ${active}/${L.FREE_ITEM_LIMIT} · 캘린더(.ics)와 인쇄 내보내기는 Pro에서 열려요.${tail}`;
}

function emptyState(title, body) {
  return h('div', { class: 'empty' }, h('strong', { text: title }), h('p', { text: body }));
}

function itemCard(item, now) {
  const status = L.itemStatus(item, now);
  const prog = L.progressOf(item);
  const pct = prog.total ? Math.round((prog.done / prog.total) * 100) : 0;
  const checklist = Array.isArray(item.checklist) ? item.checklist : [];
  return h('article', { class: `item status-${status}`, dataset: { id: item.id } },
    h('div', { class: 'item-top' },
      h('h3', { class: 'item-title', text: item.name }),
      h('span', { class: `badge ${STATUS_CLASS[status]}`, text: STATUS_LABEL[status] }),
    ),
    h('p', { class: 'countdown', text: L.formatCountdown(item, now) }),
    h('div', { class: 'item-meta' },
      h('span', { text: `결제일 ${L.formatKoreanDateTime(item.chargeAt)}` }),
      h('span', { text: `${L.formatWon(item.price)} · ${L.CYCLE_LABELS[item.cycle] || '구독'}` }),
      h('span', { text: `알림 ${L.formatLead(item.leadMinutes)}` }),
      item.email ? h('span', { text: `계정 ${item.email}` }) : null,
    ),
    item.cancelUrl
      ? h('p', { class: 'item-links' }, '해지 페이지: ', h('a', { href: item.cancelUrl, target: '_blank', rel: 'noopener noreferrer' }, item.cancelUrl))
      : null,
    checklist.length
      ? h('div', {},
          h('div', { class: 'checklist-head', text: `해지 체크리스트 ${prog.done}/${prog.total}` }),
          h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(prog.total), 'aria-valuenow': String(prog.done), 'aria-label': `${item.name} 체크리스트 진행률` }, h('i', { style: `width:${pct}%` })),
          h('ul', { class: 'checklist' }, checklist.map((c, i) =>
            h('li', {}, h('label', { class: `check-label${c.done ? ' is-done' : ''}` },
              h('input', { type: 'checkbox', checked: !!c.done, dataset: { check: `${item.id}|${i}` }, on: { change: () => onToggleCheck(item.id, i) } }),
              h('span', { class: 'check-text', text: c.text }),
            )),
          )),
        )
      : null,
    h('div', { class: 'item-actions' },
      h('button', { type: 'button', class: 'btn btn-small btn-primary', dataset: { action: 'text', id: item.id }, text: '해지 문구 만들기' }),
      h('button', { type: 'button', class: 'btn btn-small', dataset: { action: 'cancel', id: item.id }, text: '해지 완료' }),
      h('button', { type: 'button', class: 'btn btn-small', dataset: { action: 'edit', id: item.id }, text: '수정' }),
      h('button', { type: 'button', class: 'btn btn-small btn-danger', dataset: { action: 'delete', id: item.id }, text: '삭제' }),
    ),
  );
}

function renderList(now = new Date()) {
  els.itemList.replaceChildren();
  const sorted = L.sortedActive(state.items);
  if (!sorted.length) {
    els.itemList.append(emptyState(
      '아직 등록한 구독이 없어요',
      "무료체험이 끝나기 전에 해지할 서비스와 매달 나가는 구독을 추가해 보세요. '샘플 불러오기'로 먼저 둘러봐도 좋아요.",
    ));
  } else {
    for (const item of sorted) els.itemList.append(itemCard(item, now));
  }
  renderSummary(now);
  renderLimitNote();
  els.archiveCount.textContent = String(L.archiveItems(state.items).length);
}

function archiveCard(item) {
  return h('article', { class: 'item status-cancelled', dataset: { id: item.id } },
    h('div', { class: 'item-top' },
      h('h3', { class: 'item-title', text: item.name }),
      h('span', { class: 'badge badge-cancelled', text: '해지 완료' }),
    ),
    h('p', { class: 'archive-note', text: `해지 처리 시각: ${L.formatKoreanDateTime(item.cancelledAt)}` }),
    h('div', { class: 'item-meta' },
      h('span', { text: `결제 예정이었던 날: ${L.formatKoreanDateTime(item.chargeAt)}` }),
      h('span', { text: `${L.formatWon(item.price)} · ${L.CYCLE_LABELS[item.cycle] || '구독'}` }),
    ),
    h('div', { class: 'item-actions' },
      h('button', { type: 'button', class: 'btn btn-small btn-primary', dataset: { archiveAction: 'restore', id: item.id }, text: '되살리기' }),
      h('button', { type: 'button', class: 'btn btn-small btn-danger', dataset: { archiveAction: 'delete', id: item.id }, text: '영구 삭제' }),
    ),
  );
}

function renderArchive() {
  els.archiveList.replaceChildren();
  const archived = L.archiveItems(state.items);
  els.archiveCount.textContent = String(archived.length);
  if (!archived.length) {
    els.archiveList.append(emptyState('아직 해지 완료한 구독이 없어요', '대시보드에서 구독 카드의 "해지 완료"를 누르면 처리 시각과 함께 여기에 보관돼요.'));
    return;
  }
  for (const item of archived) els.archiveList.append(archiveCard(item));
}

function renderProState() {
  els.proBtn.textContent = state.pro ? 'Pro 사용 중' : 'Pro 잠금 해제';
  els.proBtn.classList.toggle('is-pro', state.pro);
  els.resetProBtn.hidden = !state.pro;
}

function findItem(id) {
  return state.items.find((it) => it.id === id) || null;
}

function onToggleCheck(id, index) {
  state.items = state.items.map((it) => (it.id === id ? L.toggleChecklist(it, index) : it));
  saveState();
  renderList();
  const key = `${id}|${index}`;
  const target = [...els.itemList.querySelectorAll('input[type="checkbox"]')].find((el) => el.dataset.check === key);
  if (target) target.focus();
}

function onItemAction(action, id) {
  const item = findItem(id);
  if (!item) return;
  if (action === 'text') {
    ui.textItemId = item.id;
    fillTextFromItem(item);
    switchTab('text');
    window.scrollTo(0, 0);
  } else if (action === 'cancel') {
    state.items = state.items.map((it) => (it.id === id ? L.markCancelled(it, new Date()) : it));
    saveState();
    renderAll();
    toast(`'${item.name}'을(를) 해지 완료 보관함으로 옮겼어요. 필요하면 보관함에서 되살릴 수 있어요.`);
  } else if (action === 'edit') {
    openForm(item);
  } else if (action === 'delete') {
    state.items = state.items.filter((it) => it.id !== id);
    saveState();
    renderAll();
    toast(`'${item.name}'을(를) 삭제했어요.`);
  }
}

function onArchiveAction(action, id) {
  const item = findItem(id);
  if (!item) return;
  if (action === 'restore') {
    if (!L.canAddItem(state.items, state.pro)) {
      openPro(`무료판에는 구독을 ${L.FREE_ITEM_LIMIT}개까지 등록할 수 있어요. Pro로 잠금을 풀면 되살릴 수 있어요.`);
      return;
    }
    state.items = state.items.map((it) => (it.id === id ? L.restoreItem(it) : it));
    saveState();
    renderAll();
    toast(`'${item.name}'을(를) 대시보드로 되살렸어요.`);
  } else if (action === 'delete') {
    state.items = state.items.filter((it) => it.id !== id);
    saveState();
    renderAll();
    toast(`'${item.name}'을(를) 보관함에서 영구 삭제했어요.`);
  }
}

function readFormInput() {
  return {
    name: els.nameInput.value,
    cycle: els.cycleInput.value,
    price: els.priceInput.value,
    chargeAt: els.chargeAtInput.value,
    leadMinutes: els.leadInput.value,
    email: els.emailInput.value,
    cancelUrl: els.cancelUrlInput.value,
    checklistText: els.checklistInput.value,
  };
}

function showFormErrors(errors, { focus = false } = {}) {
  let count = 0;
  let first = null;
  for (const p of els.itemForm.querySelectorAll('[data-error]')) {
    const msg = errors[p.dataset.error] || '';
    p.textContent = msg;
    const input = p.closest('.field')?.querySelector('input, select, textarea');
    if (input) {
      input.setAttribute('aria-invalid', msg ? 'true' : 'false');
      if (msg) {
        count++;
        if (!first) first = input;
      }
    }
  }
  const general = errors.form || '';
  if (general) count++;
  if (count) {
    els.formErrors.textContent = general || `확인할 칸이 ${count}개 있어요. 표시된 곳을 고쳐 주세요.`;
    els.formErrors.hidden = false;
  } else {
    els.formErrors.textContent = '';
    els.formErrors.hidden = true;
  }
  if (focus && first) first.focus();
}

function defaultChargeAt(now = new Date()) {
  const d = new Date(now.getTime() + 3 * 86400000);
  d.setHours(12, 0, 0, 0);
  return L.toDateTimeLocalValue(d);
}

function openForm(item = null) {
  if (!item && !L.canAddItem(state.items, state.pro)) {
    openPro(`무료판에는 구독을 ${L.FREE_ITEM_LIMIT}개까지 등록할 수 있어요. Pro로 잠금을 풀면 제한 없이 추가할 수 있어요.`);
    return;
  }
  ui.editingId = item ? item.id : null;
  ui.showingErrors = false;
  els.formTitle.textContent = item ? '구독 수정' : '구독 추가';
  els.submitBtn.textContent = item ? '저장하기' : '추가하기';
  els.nameInput.value = item ? item.name : '';
  els.cycleInput.value = item ? item.cycle : 'monthly';
  els.priceInput.value = item ? String(item.price) : '';
  els.chargeAtInput.value = item ? L.toDateTimeLocalValue(new Date(item.chargeAt)) : defaultChargeAt();
  els.leadInput.value = item ? String(item.leadMinutes) : '1440';
  els.emailInput.value = item ? item.email || '' : '';
  els.cancelUrlInput.value = item ? item.cancelUrl || '' : '';
  els.checklistInput.value = item ? L.checklistToText(item.checklist) : L.DEFAULT_CHECKLIST.join('\n');
  showFormErrors({});
  els.itemForm.hidden = false;
  els.addBtn.setAttribute('aria-expanded', 'true');
  els.itemForm.scrollIntoView({ block: 'nearest' });
  els.nameInput.focus({ preventScroll: true });
}

function closeForm() {
  els.itemForm.hidden = true;
  ui.editingId = null;
  ui.showingErrors = false;
  els.addBtn.setAttribute('aria-expanded', 'false');
  els.itemForm.reset();
  showFormErrors({});
}

function submitForm(event) {
  event.preventDefault();
  const input = readFormInput();
  const now = new Date();
  if (ui.editingId) {
    const res = L.updateItem(state.items, ui.editingId, input, { now });
    if (!res.ok) {
      ui.showingErrors = true;
      showFormErrors(res.errors, { focus: true });
      toast('입력한 내용을 다시 확인해 주세요.');
      return;
    }
    state.items = res.items;
    const name = input.name.trim();
    saveState();
    closeForm();
    renderAll();
    toast(`'${name}'을(를) 수정했어요.`);
    return;
  }
  const created = L.createItem(input, { now, id: makeId() });
  if (!created.ok) {
    ui.showingErrors = true;
    showFormErrors(created.errors, { focus: true });
    toast('입력한 내용을 다시 확인해 주세요.');
    return;
  }
  state.items = [...state.items, created.item];
  saveState();
  closeForm();
  renderAll();
  toast(`'${created.item.name}'을(를) 추가했어요.`);
}

function loadSamples() {
  const now = new Date();
  const inHours = (hours) => {
    const d = new Date(now.getTime() + hours * 3600000);
    d.setMinutes(0, 0, 0);
    return L.toDateTimeLocalValue(d);
  };
  const at = (days, hour) => {
    const d = new Date(now.getTime());
    d.setDate(d.getDate() + days);
    d.setHours(hour, 0, 0, 0);
    return L.toDateTimeLocalValue(d);
  };
  const samples = [
    { name: '구름 노트 (무료체험)', cycle: 'trial', price: '9900', chargeAt: inHours(10), leadMinutes: '1440', email: 'me@example.com', cancelUrl: 'https://example.com/cancel', checklistText: L.DEFAULT_CHECKLIST.join('\n') },
    { name: '별빛 스트리밍', cycle: 'monthly', price: '13500', chargeAt: at(6, 19), leadMinutes: '4320', email: 'me@example.com', cancelUrl: '', checklistText: '앱 > 내 정보 > 구독 관리\n정기결제 해지 누르기\n해지 확인 화면 캡처해 두기' },
    { name: '하늘 음악 연간권', cycle: 'yearly', price: '119000', chargeAt: at(20, 12), leadMinutes: '10080', email: '', cancelUrl: '', checklistText: '' },
  ];
  const added = [];
  for (const input of samples) {
    if (!L.canAddItem([...state.items, ...added], state.pro)) break;
    const res = L.createItem(input, { now, id: makeId() });
    if (res.ok) added.push(res.item);
  }
  if (!added.length) {
    toast(state.pro
      ? '샘플로 넣을 수 있는 구독이 없어요.'
      : `무료판 한도(${L.FREE_ITEM_LIMIT}개)에 가득 차서 샘플을 넣을 수 없어요. 하나를 정리하거나 Pro 잠금을 풀어 주세요.`);
    return;
  }
  state.items = [...state.items, ...added];
  saveState();
  renderAll();
  toast(`샘플 구독 ${added.length}개를 추가했어요. 날짜는 오늘 기준으로 자동으로 맞춰졌어요.`);
}

function openPro(reason) {
  els.proReason.textContent = reason || 'Pro 기능을 열면 구독을 무제한으로 등록하고 캘린더·인쇄 내보내기를 쓸 수 있어요.';
  if (!state.pro) {
    els.proReason.textContent += ' (결제 없이 열리는 체험판이에요.)';
  }
  if (typeof els.proDialog.showModal === 'function') {
    if (!els.proDialog.open) els.proDialog.showModal();
  } else {
    els.proDialog.setAttribute('open', '');
  }
  els.proDialog.scrollTop = 0;
  const title = $('#proTitle');
  if (title) title.focus({ preventScroll: true });
}

function closePro() {
  if (typeof els.proDialog.close === 'function') {
    if (els.proDialog.open) els.proDialog.close();
  } else {
    els.proDialog.removeAttribute('open');
  }
}

function renderAll(now = new Date()) {
  renderProState();
  renderList(now);
  renderArchive();
  renderTextPicker();
}

function downloadFile(content, filename, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function exportICS() {
  if (!state.pro) {
    openPro('캘린더(.ics) 내보내기는 Pro 기능이에요. 결제일과 미리 알림이 담긴 일정 파일을 만들어 드려요.');
    return;
  }
  const active = L.sortedActive(state.items);
  if (!active.length) {
    toast('내보낼 구독이 없어요. 먼저 구독을 추가해 주세요.');
    return;
  }
  try {
    const ics = X.buildICS(state.items, { now: new Date() });
    downloadFile(ics, '해지-마감판-결제일.ics', 'text/calendar;charset=utf-8');
    toast(`구독 ${active.length}개의 결제 일정을 캘린더 파일(.ics)로 저장했어요.`);
  } catch (err) {
    toast('캘린더 파일을 만들지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
}

function buildSheetHtml(items, now) {
  const rows = items.map((item) => {
    const list = Array.isArray(item.checklist) ? item.checklist : [];
    const checks = list.length
      ? `<ul class="sheet-check">${list.map((c) => `<li><span class="sheet-box">${c.done ? '✓' : ''}</span><span>${esc(c.text)}</span></li>`).join('')}</ul>`
      : '<p>체크리스트 항목이 없어요. 해지 페이지에서 해지 절차를 확인하세요.</p>';
    return `<section class="sheet-item">
      <h4>${esc(item.name)} <span>(${esc(STATUS_LABEL[L.itemStatus(item, now)])})</span></h4>
      <p>결제일: ${esc(L.formatKoreanDateTime(item.chargeAt))} · ${esc(L.formatWon(item.price))} · ${esc(SHORT_CYCLE[item.cycle] || '구독')}</p>
      <p>계정: ${esc(item.email || '미입력')}${item.cancelUrl ? ` · 해지 페이지: ${esc(item.cancelUrl)}` : ''}</p>
      ${checks}
    </section>`;
  }).join('');
  return `<div class="sheet-title">해지 체크리스트</div><div class="sheet-date">${esc(L.formatDateKorean(now))} 기준 · 구독 ${items.length}개 · 급한 순서</div>${rows}`;
}

function openPrint() {
  if (!state.pro) {
    openPro('인쇄용 해지 체크리스트는 Pro 기능이에요. 체크박스가 있는 종이 체크리스트로 만들 수 있어요.');
    return;
  }
  const active = L.sortedActive(state.items);
  if (!active.length) {
    toast('인쇄할 체크리스트가 없어요. 먼저 구독을 추가해 주세요.');
    return;
  }
  const html = buildSheetHtml(active, new Date());
  els.printSheet.innerHTML = html;
  els.printSheet.hidden = false;
  els.printPreview.innerHTML = html;
  if (typeof els.printDialog.showModal === 'function') {
    if (!els.printDialog.open) els.printDialog.showModal();
  } else {
    els.printDialog.setAttribute('open', '');
  }
  els.printDialog.scrollTop = 0;
  const title = $('#printTitle');
  if (title) title.focus({ preventScroll: true });
}

function closePrint() {
  if (typeof els.printDialog.close === 'function') {
    if (els.printDialog.open) els.printDialog.close();
  } else {
    els.printDialog.removeAttribute('open');
  }
}

function doPrint() {
  try {
    window.print();
  } catch (err) {
    toast('인쇄 창을 열지 못했어요. 브라우저의 인쇄 기능(Ctrl+P)을 사용해 주세요.');
  }
}

function saveBackup() {
  try {
    const text = B.serializeBackup(state, new Date());
    downloadFile(text, '해지-마감판-백업.json', 'application/json;charset=utf-8');
    els.dataMsg.textContent = `구독 ${state.items.length}개와 설정을 백업 파일로 저장했어요.`;
    toast('백업 파일을 저장했어요.');
  } catch (err) {
    els.dataMsg.textContent = '백업 파일을 만들지 못했어요. 잠시 후 다시 시도해 주세요.';
    toast('백업 파일을 만들지 못했어요.');
  }
}

async function restoreBackup() {
  const file = els.restoreInput.files && els.restoreInput.files[0];
  if (!file) return;
  try {
    if (file.size > 2 * 1024 * 1024) {
      els.dataMsg.textContent = '백업 파일이 너무 커요. 2MB 이하의 파일을 선택해 주세요.';
      toast('백업 파일이 너무 커요.');
      return;
    }
    const text = await file.text();
    const res = B.parseBackup(text);
    if (!res.ok) {
      els.dataMsg.textContent = res.error;
      toast(res.error);
      return;
    }
    const hadItems = state.items.length > 0;
    state = { pro: res.pro || state.pro, items: res.items };
    saveState();
    closeForm();
    renderAll();
    generateText();
    const parts = [`백업에서 구독 ${res.items.length}개를 불러왔어요.`];
    if (res.skipped) parts.push(`읽을 수 없는 항목 ${res.skipped}개는 건너뛰었어요.`);
    if (hadItems) parts.push('기존 목록은 백업 내용으로 바뀌었어요.');
    els.dataMsg.textContent = parts.join(' ');
    toast(parts.join(' '));
  } catch (err) {
    els.dataMsg.textContent = '파일을 읽지 못했어요. 파일이 손상되지 않았는지 확인해 주세요.';
    toast('파일을 읽지 못했어요.');
  } finally {
    els.restoreInput.value = '';
  }
}

function readTextFields() {
  return {
    serviceName: els.textService.value,
    email: els.textEmail.value,
    account: els.textAccount.value,
    date: els.textDate.value,
    chargeDate: els.textChargeDate.value,
    plan: els.textPlan.value,
    price: els.textPrice.value,
    extra: els.textExtra.value,
  };
}

function showTextErrors(errors) {
  for (const key of ['textService', 'textEmail']) {
    const input = els[key];
    const msg = errors[key] || '';
    const p = document.querySelector(`[data-error="${key}"]`);
    if (p) p.textContent = msg;
    input.setAttribute('aria-invalid', msg ? 'true' : 'false');
  }
}

function parseDateInput(value) {
  const d = value ? L.parseLocalDateTime(`${value}T00:00`) : null;
  return d ? L.formatDateKorean(d) : '';
}

function generateText() {
  const f = readTextFields();
  const errors = {};
  if (f.email.trim() && !EMAIL_RE.test(f.email.trim())) errors.textEmail = '이메일 형식을 확인해 주세요. (예: me@example.com)';
  showTextErrors(errors);
  els.cancelText.value = X.buildCancellationText({
    serviceName: f.serviceName,
    email: f.email,
    account: f.account,
    dateText: parseDateInput(f.date),
    chargeDateText: parseDateInput(f.chargeDate),
    planText: f.plan,
    priceText: f.price,
    extra: f.extra,
  });
  ui.textManual = false;
  els.textMsg.textContent = '';
}

function fillTextFromItem(item) {
  els.textService.value = item.name;
  els.textEmail.value = item.email || '';
  els.textAccount.value = '';
  els.textDate.value = L.toDateTimeLocalValue(new Date()).slice(0, 10);
  els.textChargeDate.value = L.toDateTimeLocalValue(new Date(item.chargeAt)).slice(0, 10);
  els.textPlan.value = SHORT_CYCLE[item.cycle] || '구독';
  els.textPrice.value = L.formatWon(item.price);
  els.textExtra.value = '';
  generateText();
}

function resetTextForm() {
  ui.textItemId = '';
  els.textPicker.value = '';
  els.textService.value = '';
  els.textEmail.value = '';
  els.textAccount.value = '';
  els.textDate.value = L.toDateTimeLocalValue(new Date()).slice(0, 10);
  els.textChargeDate.value = '';
  els.textPlan.value = '';
  els.textPrice.value = '';
  els.textExtra.value = '';
  showTextErrors({});
  generateText();
}

function renderTextPicker() {
  const active = L.sortedActive(state.items);
  if (!active.length) {
    ui.textItemId = '';
    els.textPickerWrap.hidden = true;
    els.textPicker.replaceChildren();
    return;
  }
  if (ui.textItemId && !active.some((it) => it.id === ui.textItemId)) ui.textItemId = '';
  els.textPicker.replaceChildren(
    h('option', { value: '' }, '직접 입력'),
    ...active.map((it) => h('option', { value: it.id }, `${it.name} · ${L.formatWon(it.price)}`)),
  );
  els.textPicker.value = ui.textItemId;
  els.textPickerWrap.hidden = false;
}

async function copyText() {
  const f = readTextFields();
  const errors = {};
  if (!f.serviceName.trim()) errors.textService = '서비스 이름을 입력해 주세요.';
  if (!f.email.trim()) errors.textEmail = '계정 이메일을 입력해 주세요.';
  else if (!EMAIL_RE.test(f.email.trim())) errors.textEmail = '이메일 형식을 확인해 주세요. (예: me@example.com)';
  showTextErrors(errors);
  if (Object.keys(errors).length) {
    els.textMsg.textContent = '표시된 칸을 채운 뒤 다시 복사해 주세요.';
    (errors.textService ? els.textService : els.textEmail).focus();
    return;
  }
  const text = els.cancelText.value;
  let copied = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      copied = true;
    }
  } catch (err) {
    copied = false;
  }
  if (!copied) {
    try {
      els.cancelText.focus();
      els.cancelText.select();
      copied = document.execCommand('copy');
    } catch (err) {
      copied = false;
    }
  }
  els.textMsg.textContent = copied
    ? '문구를 클립보드에 복사했어요. 서비스 고객센터나 앱 1:1 문의에 붙여넣으세요.'
    : '자동 복사가 막혔어요. 문구 칸을 길게 눌러 직접 복사해 주세요.';
  if (copied) toast('해지 요청 문구를 복사했어요.');
}

function wireEvents() {
  els.proBtn.addEventListener('click', () => {
    if (state.pro) toast('Pro 기능이 열려 있어요. 구독 무제한 등록, 캘린더(.ics), 인쇄 체크리스트를 쓸 수 있어요.');
    else openPro();
  });
  els.tabs.addEventListener('click', (e) => {
    const tab = e.target.closest('.tab');
    if (tab) switchTab(tab.dataset.tab);
  });
  els.tabs.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const tabs = [...document.querySelectorAll('.tab')];
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    const step = e.key === 'ArrowRight' ? 1 : tabs.length - 1;
    switchTab(tabs[(i + step) % tabs.length].dataset.tab, { focus: true });
  });
  els.addBtn.addEventListener('click', () => {
    if (!els.itemForm.hidden && !ui.editingId) closeForm();
    else openForm(null);
  });
  els.sampleBtn.addEventListener('click', loadSamples);
  els.icsBtn.addEventListener('click', exportICS);
  els.printBtn.addEventListener('click', openPrint);
  els.itemForm.addEventListener('submit', submitForm);
  els.cancelFormBtn.addEventListener('click', closeForm);
  els.itemForm.addEventListener('input', () => {
    if (!ui.showingErrors) return;
    const res = L.validateItem(readFormInput());
    showFormErrors(res.ok ? {} : res.errors);
  });
  els.itemList.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (btn) onItemAction(btn.dataset.action, btn.dataset.id);
  });
  els.archiveList.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-archive-action]');
    if (btn) onArchiveAction(btn.dataset.archiveAction, btn.dataset.id);
  });
  els.unlockBtn.addEventListener('click', () => {
    if (state.pro) {
      closePro();
      return;
    }
    state.pro = true;
    saveState();
    closePro();
    renderAll();
    toast('Pro 기능이 열렸어요. 구독 무제한 등록, 캘린더(.ics), 인쇄 체크리스트를 쓸 수 있어요.');
  });
  els.proCloseBtn.addEventListener('click', closePro);
  els.resetProBtn.addEventListener('click', () => {
    state.pro = false;
    saveState();
    renderAll();
    toast('무료판으로 되돌렸어요. 구독이 3개를 넘으면 새 구독은 추가할 수 없어요.');
  });
  els.doPrintBtn.addEventListener('click', doPrint);
  els.printCloseBtn.addEventListener('click', closePrint);
  els.backupBtn.addEventListener('click', saveBackup);
  els.restoreInput.addEventListener('change', restoreBackup);
  els.textPicker.addEventListener('change', () => {
    ui.textItemId = els.textPicker.value;
    const item = ui.textItemId ? findItem(ui.textItemId) : null;
    if (item) fillTextFromItem(item);
    else resetTextForm();
  });
  for (const input of [els.textService, els.textEmail, els.textAccount, els.textDate, els.textChargeDate, els.textPlan, els.textPrice, els.textExtra]) {
    input.addEventListener('input', () => {
      ui.textManual = false;
      generateText();
    });
  }
  els.cancelText.addEventListener('input', () => { ui.textManual = true; });
  els.copyTextBtn.addEventListener('click', copyText);
  els.resetTextBtn.addEventListener('click', resetTextForm);
}

function init() {
  els.leadInput.replaceChildren(...L.LEAD_OPTIONS.map((o) => h('option', { value: String(o.minutes) }, o.label)));
  els.textDate.value = L.toDateTimeLocalValue(new Date()).slice(0, 10);
  wireEvents();
  switchTab('dashboard');
  renderAll();
  generateText();
  setInterval(() => {
    if (document.hidden) return;
    const busy = els.itemList.contains(document.activeElement) || els.itemForm.contains(document.activeElement);
    if (ui.tab === 'dashboard' && !busy) renderList();
    else renderSummary();
  }, 20000);
}

init();
