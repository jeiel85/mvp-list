export const EXPENSE_CATEGORIES = [
  "식비", "교통", "주거", "통신", "생활", "쇼핑", "의료", "문화", "기타",
];

export const INCOME_CATEGORIES = ["급여", "부수입", "용돈", "이자", "기타"];

export const TYPE_LABELS = { expense: "지출", income: "수입" };

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

export function categoriesFor(type) {
  return type === "income" ? [...INCOME_CATEGORIES] : [...EXPENSE_CATEGORIES];
}

export function formatWon(amount) {
  const n = Number(amount);
  const safe = Number.isFinite(n) ? Math.round(n) : 0;
  const sign = safe < 0 ? "-" : "";
  const digits = Math.abs(safe).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${sign}${digits}원`;
}

export function parseAmount(raw) {
  const cleaned = String(raw ?? "").replace(/[,\s]/g, "");
  if (cleaned === "") {
    return { ok: false, error: "금액을 입력해 주세요." };
  }
  if (!/^\d+$/.test(cleaned)) {
    return { ok: false, error: "금액은 숫자로만 입력해 주세요." };
  }
  const value = Number(cleaned);
  if (!Number.isSafeInteger(value) || value <= 0) {
    return { ok: false, error: "금액은 0보다 커야 합니다." };
  }
  if (value > 1_000_000_000_000) {
    return { ok: false, error: "금액이 너무 큽니다. 1조 원 이하로 입력해 주세요." };
  }
  return { ok: true, value };
}

export function isValidDateString(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split("-").map(Number);
  if (y < 1900 || y > 2100) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function monthOf(dateString) {
  return String(dateString || "").slice(0, 7);
}

export function monthLabel(monthKey) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthKey || ""));
  if (!match) return "전체 기간";
  return `${match[1]}년 ${Number(match[2])}월`;
}

export function formatDateKo(dateString) {
  if (!isValidDateString(dateString)) return dateString || "";
  const [y, m, d] = dateString.split("-").map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${y}. ${m}. ${d}. (${weekday})`;
}

export function validateEntry(input = {}) {
  const errors = {};
  const type = input.type === "income" ? "income" : "expense";

  const amountResult = parseAmount(input.amount);
  if (!amountResult.ok) errors.amount = amountResult.error;

  const category = String(input.category ?? "").trim();
  if (!category) {
    errors.category = "카테고리를 선택해 주세요.";
  } else if (!categoriesFor(type).includes(category)) {
    errors.category = "이 구분에 맞는 카테고리를 선택해 주세요.";
  }

  const date = String(input.date ?? "").trim();
  if (!date) {
    errors.date = "날짜를 선택해 주세요.";
  } else if (!isValidDateString(date)) {
    errors.date = "올바른 날짜를 선택해 주세요.";
  }

  const memo = String(input.memo ?? "").trim();
  if (memo.length > 60) {
    errors.memo = "메모는 60자 이하로 입력해 주세요.";
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    value: { type, amount: amountResult.value, category, date, memo },
  };
}

export function sortEntries(entries) {
  return [...entries].sort((a, b) => {
    const byDate = String(b.date).localeCompare(String(a.date));
    if (byDate !== 0) return byDate;
    const byCreated = Number(b.createdAt || 0) - Number(a.createdAt || 0);
    if (byCreated !== 0) return byCreated;
    return String(b.id).localeCompare(String(a.id));
  });
}

export function makeEntry(input, id, createdAt = Date.now()) {
  const result = validateEntry(input);
  if (!result.ok) return result;
  return {
    ok: true,
    entry: { id: String(id), ...result.value, createdAt: Number(createdAt) },
  };
}

export function addEntry(entries, entry) {
  return sortEntries([...entries, entry]);
}

export function updateEntry(entries, id, input) {
  const result = validateEntry(input);
  if (!result.ok) return result;
  const current = entries.find((entry) => entry.id === id);
  if (!current) {
    return { ok: false, errors: { form: "수정할 기록을 찾을 수 없습니다." } };
  }
  const updated = {
    ...current,
    ...result.value,
    createdAt: Number(current.createdAt ?? Date.now()),
  };
  return {
    ok: true,
    entry: updated,
    entries: sortEntries(entries.map((entry) => (entry.id === id ? updated : entry))),
  };
}

export function removeEntry(entries, id) {
  return entries.filter((entry) => entry.id !== id);
}

export function filterEntries(entries, filters = {}) {
  const { month = "all", category = "all", type = "all" } = filters;
  return sortEntries(
    entries.filter((entry) => {
      if (month !== "all" && monthOf(entry.date) !== month) return false;
      if (category !== "all" && entry.category !== category) return false;
      if (type !== "all" && entry.type !== type) return false;
      return true;
    }),
  );
}

export function summarize(entries) {
  let income = 0;
  let expense = 0;
  for (const entry of entries) {
    if (entry.type === "income") income += Number(entry.amount) || 0;
    else expense += Number(entry.amount) || 0;
  }
  return { income, expense, net: income - expense, count: entries.length };
}

export function balanceOf(entries) {
  return summarize(entries).net;
}

export function availableMonths(entries) {
  return [...new Set(entries.map((entry) => monthOf(entry.date)))]
    .filter((month) => /^\d{4}-\d{2}$/.test(month))
    .sort((a, b) => b.localeCompare(a));
}

export function categoryTotals(entries) {
  const totals = new Map();
  for (const entry of entries) {
    const key = `${entry.type}:${entry.category}`;
    const current = totals.get(key) || {
      type: entry.type,
      category: entry.category,
      amount: 0,
      count: 0,
    };
    current.amount += Number(entry.amount) || 0;
    current.count += 1;
    totals.set(key, current);
  }
  return [...totals.values()].sort((a, b) => b.amount - a.amount);
}

function csvCell(value) {
  const text = String(value ?? "");
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function entriesToCsv(entries) {
  const rows = [["날짜", "구분", "카테고리", "금액", "메모"]];
  for (const entry of sortEntries(entries)) {
    rows.push([
      entry.date,
      TYPE_LABELS[entry.type] || entry.type,
      entry.category,
      entry.amount,
      entry.memo || "",
    ]);
  }
  return "\ufeff" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}

export function parseStoredEntries(raw) {
  if (!raw) return [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const valid = parsed.filter((entry) => {
    if (!entry || typeof entry !== "object") return false;
    if (typeof entry.id !== "string" || entry.id === "") return false;
    if (entry.type !== "income" && entry.type !== "expense") return false;
    if (!Number.isFinite(Number(entry.amount)) || Number(entry.amount) <= 0) return false;
    if (!isValidDateString(entry.date)) return false;
    if (typeof entry.category !== "string" || entry.category === "") return false;
    return true;
  });
  return sortEntries(
    valid.map((entry) => ({
      id: entry.id,
      type: entry.type,
      amount: Number(entry.amount),
      category: entry.category,
      date: entry.date,
      memo: typeof entry.memo === "string" ? entry.memo : "",
      createdAt: Number(entry.createdAt) || 0,
    })),
  );
}

export function serializeEntries(entries) {
  return JSON.stringify(entries);
}
