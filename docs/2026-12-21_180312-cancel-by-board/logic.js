export const FREE_ITEM_LIMIT = 3;
export const APP_ID = 'cancel-by-board';
export const BACKUP_VERSION = 1;

export const CYCLE_LABELS = {
  trial: '무료체험(체험 후 1회 결제)',
  monthly: '매월 구독',
  yearly: '매년 구독',
};

export const LEAD_OPTIONS = [
  { minutes: 60, label: '1시간 전' },
  { minutes: 360, label: '6시간 전' },
  { minutes: 1440, label: '1일 전' },
  { minutes: 4320, label: '3일 전' },
  { minutes: 10080, label: '7일 전' },
];

export const DEFAULT_CHECKLIST = [
  '해지 페이지나 앱 메뉴 찾기',
  '가입 이메일·아이디 확인',
  '해지 요청 제출하기',
  '해지 확인 메일 받기',
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URL_RE = /^https?:\/\/[^\s]+$/i;
const DT_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;
const WEEKDAYS = '일월화수목금토';

export function parseLocalDateTime(value) {
  const m = DT_RE.exec(String(value ?? '').trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s = '0'] = m;
  const date = new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
  if (
    date.getFullYear() !== Number(y) || date.getMonth() !== Number(mo) - 1 ||
    date.getDate() !== Number(d) || date.getHours() !== Number(h) ||
    date.getMinutes() !== Number(mi) || date.getSeconds() !== Number(s)
  ) return null;
  return date;
}

export function toDateTimeLocalValue(input) {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}T${p(date.getHours())}:${p(date.getMinutes())}`;
}

export function formatKoreanDateTime(input) {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '';
  const h24 = date.getHours();
  const ampm = h24 < 12 ? '오전' : '오후';
  const h12 = h24 % 12 || 12;
  return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일 (${WEEKDAYS[date.getDay()]}) ${ampm} ${h12}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function formatDateKorean(input) {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일`;
}

export function formatWon(value) {
  const n = Math.round(Number(value) || 0);
  return `${n.toLocaleString('ko-KR')}원`;
}

export function formatLead(minutes) {
  const found = LEAD_OPTIONS.find((o) => o.minutes === Number(minutes));
  return found ? found.label : `${minutes}분 전`;
}

export function validateItem(input, { now = new Date() } = {}) {
  const errors = {};
  const name = String(input.name ?? '').trim();
  if (!name) errors.name = '서비스 이름을 입력해 주세요.';
  else if (name.length > 60) errors.name = '이름은 60자 이하로 적어 주세요.';

  const charge = parseLocalDateTime(input.chargeAt);
  if (!charge) errors.chargeAt = '결제 날짜와 시간을 올바르게 선택해 주세요.';
  else if (charge.getFullYear() < 2000 || charge.getFullYear() > 2100) errors.chargeAt = '2000년에서 2100년 사이의 날짜를 선택해 주세요.';

  const rawPrice = typeof input.price === 'number' ? input.price : String(input.price ?? '').replace(/[, ]/g, '');
  const price = Number(rawPrice);
  if (String(input.price ?? '').trim() === '' || !Number.isFinite(price)) errors.price = '결제 금액을 숫자로 입력해 주세요.';
  else if (price < 0) errors.price = '금액은 0원 이상이어야 해요.';
  else if (price > 100000000) errors.price = '금액이 너무 커요. 1억 원 이하로 입력해 주세요.';
  else if (!Number.isInteger(price)) errors.price = '원 단위의 정수로 입력해 주세요.';

  const cycle = CYCLE_LABELS[input.cycle] ? input.cycle : null;
  if (!cycle) errors.cycle = '결제 주기를 선택해 주세요.';

  const leadMinutes = Number(input.leadMinutes);
  if (!LEAD_OPTIONS.some((o) => o.minutes === leadMinutes)) errors.leadMinutes = '알림 시점을 목록에서 선택해 주세요.';

  const email = String(input.email ?? '').trim();
  if (email && !EMAIL_RE.test(email)) errors.email = '이메일 형식을 확인해 주세요. (예: me@example.com)';

  const cancelUrl = String(input.cancelUrl ?? '').trim();
  if (cancelUrl && !URL_RE.test(cancelUrl)) errors.cancelUrl = '해지 페이지 주소는 http:// 또는 https://로 시작해야 해요.';

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    errors: {},
    value: { name, chargeAt: charge, price, cycle, leadMinutes, email, cancelUrl },
  };
}

export function normalizeChecklistEntry(raw) {
  if (raw && typeof raw === 'object') {
    return { text: String(raw.text ?? '').trim().slice(0, 100), done: !!raw.done };
  }
  return { text: String(raw ?? '').trim().slice(0, 100), done: false };
}

export function parseChecklistText(text, previous = []) {
  const lines = String(text ?? '')
    .split(/\r?\n/)
    .map((s) => s.trim().slice(0, 100))
    .filter(Boolean)
    .slice(0, 20);
  const prev = previous.map(normalizeChecklistEntry);
  const used = new Set();
  return lines.map((line, i) => {
    let done = false;
    const idx = prev.findIndex((p, j) => !used.has(j) && p.text === line);
    if (idx >= 0) {
      used.add(idx);
      done = prev[idx].done;
    }
    return { id: `c${i + 1}`, text: line, done };
  });
}

export function checklistToText(checklist = []) {
  return checklist.map((c) => normalizeChecklistEntry(c).text).filter(Boolean).join('\n');
}

export function createItem(input, { now = new Date(), id } = {}) {
  const res = validateItem(input, { now });
  if (!res.ok) return { ok: false, errors: res.errors };
  const v = res.value;
  return {
    ok: true,
    errors: {},
    item: {
      id: id || `it_${new Date(now).getTime().toString(36)}`,
      name: v.name,
      cycle: v.cycle,
      chargeAt: v.chargeAt.toISOString(),
      price: v.price,
      leadMinutes: v.leadMinutes,
      email: v.email,
      cancelUrl: v.cancelUrl,
      checklist: parseChecklistText(input.checklistText, input.previousChecklist || []),
      status: 'active',
      createdAt: new Date(now).toISOString(),
      cancelledAt: null,
    },
  };
}

export function updateItem(items, id, input, { now = new Date() } = {}) {
  const res = validateItem(input, { now });
  if (!res.ok) return { ok: false, errors: res.errors, items };
  const v = res.value;
  let found = false;
  const next = items.map((it) => {
    if (it.id !== id) return it;
    found = true;
    return {
      ...it,
      name: v.name,
      cycle: v.cycle,
      chargeAt: v.chargeAt.toISOString(),
      price: v.price,
      leadMinutes: v.leadMinutes,
      email: v.email,
      cancelUrl: v.cancelUrl,
      checklist: parseChecklistText(input.checklistText, it.checklist || []),
    };
  });
  if (!found) return { ok: false, errors: { form: '수정할 항목을 찾을 수 없어요.' }, items };
  return { ok: true, errors: {}, items: next };
}

export function toggleChecklist(item, index) {
  const list = Array.isArray(item.checklist) ? item.checklist : [];
  if (!Number.isInteger(index) || index < 0 || index >= list.length) return { ...item, checklist: list };
  return {
    ...item,
    checklist: list.map((c, i) => (i === index ? { ...c, done: !c.done } : c)),
  };
}

export function progressOf(item) {
  const list = Array.isArray(item.checklist) ? item.checklist : [];
  return { done: list.filter((c) => c.done).length, total: list.length };
}

export function markCancelled(item, now = new Date()) {
  return { ...item, status: 'cancelled', cancelledAt: new Date(now).toISOString() };
}

export function restoreItem(item) {
  return { ...item, status: 'active', cancelledAt: null };
}

export function activeItems(items = []) {
  return items.filter((it) => it.status !== 'cancelled');
}

export function archiveItems(items = []) {
  return items
    .filter((it) => it.status === 'cancelled')
    .sort((a, b) => new Date(b.cancelledAt || 0) - new Date(a.cancelledAt || 0));
}

export function sortedActive(items = []) {
  return activeItems(items).sort((a, b) => {
    const diff = new Date(a.chargeAt).getTime() - new Date(b.chargeAt).getTime();
    return diff !== 0 ? diff : String(a.name).localeCompare(String(b.name), 'ko');
  });
}

export function itemStatus(item, now = new Date()) {
  if (item.status === 'cancelled') return 'cancelled';
  const t = new Date(item.chargeAt).getTime();
  if (Number.isNaN(t)) return 'later';
  const n = new Date(now).getTime();
  if (t <= n) return 'overdue';
  if (t - n <= (Number(item.leadMinutes) || 0) * 60000) return 'soon';
  return 'later';
}

export function formatRemaining(ms) {
  let rest = Math.max(0, Math.floor(Math.abs(Number(ms) || 0) / 60000));
  if (rest < 1) return '1분 미만';
  const days = Math.floor(rest / 1440);
  const hours = Math.floor((rest % 1440) / 60);
  const mins = rest % 60;
  if (days > 0) return hours > 0 ? `${days}일 ${hours}시간` : `${days}일`;
  if (hours > 0) return mins > 0 ? `${hours}시간 ${mins}분` : `${hours}시간`;
  return `${mins}분`;
}

export function formatCountdown(item, now = new Date()) {
  const status = itemStatus(item, now);
  const diff = new Date(item.chargeAt).getTime() - new Date(now).getTime();
  if (status === 'cancelled') return '해지 완료';
  if (status === 'overdue') return `${formatRemaining(diff)} 지남`;
  return `${formatRemaining(diff)} 후`;
}

export function summarize(items = [], now = new Date()) {
  const n = new Date(now).getTime();
  let upcomingTotal = 0;
  let overdueTotal = 0;
  let yearlyTotal = 0;
  let monthlyEquivalent = 0;
  let monthlyCount = 0;
  let yearlyCount = 0;
  let activeCount = 0;
  let overdueCount = 0;
  let soonCount = 0;
  for (const it of items) {
    if (it.status === 'cancelled') continue;
    activeCount++;
    const t = new Date(it.chargeAt).getTime();
    const price = Number(it.price) || 0;
    if (t < n) {
      overdueTotal += price;
      overdueCount++;
    } else {
      upcomingTotal += price;
    }
    if (itemStatus(it, now) === 'soon') soonCount++;
    if (it.cycle === 'monthly') {
      yearlyTotal += price * 12;
      monthlyEquivalent += price;
      monthlyCount++;
    } else if (it.cycle === 'yearly') {
      yearlyTotal += price;
      monthlyEquivalent += price / 12;
      yearlyCount++;
    } else if (it.cycle === 'trial' && t >= n) {
      yearlyTotal += price;
    }
  }
  const sorted = sortedActive(items);
  const next = sorted[0] || null;
  return {
    upcomingTotal,
    overdueTotal,
    yearlyTotal,
    monthlyEquivalent: Math.round(monthlyEquivalent),
    monthlyCount,
    yearlyCount,
    activeCount,
    overdueCount,
    soonCount,
    next,
    nextStatus: next ? itemStatus(next, now) : null,
  };
}

export function canAddItem(items = [], isPro = false) {
  return isPro || activeItems(items).length < FREE_ITEM_LIMIT;
}

export function freeSlotsLeft(items = [], isPro = false) {
  return isPro ? Infinity : Math.max(0, FREE_ITEM_LIMIT - activeItems(items).length);
}
