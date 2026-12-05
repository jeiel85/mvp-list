import {
  categoriesFor,
  formatWon,
  todayKey,
  monthOf,
  monthLabel,
  formatDateKo,
  makeEntry,
  addEntry,
  updateEntry,
  removeEntry,
  filterEntries,
  summarize,
  balanceOf,
  availableMonths,
  entriesToCsv,
  parseStoredEntries,
  serializeEntries,
  TYPE_LABELS,
} from "./logic.js";

const STORAGE_KEY = "salim-ledger.v1";
const FIELD_ORDER = ["amount", "date", "category", "memo"];

const $ = (id) => document.getElementById(id);
const els = {
  form: $("entry-form"),
  formTitle: $("form-title"),
  formSub: $("form-sub"),
  amount: $("amount"),
  date: $("date"),
  category: $("category"),
  memo: $("memo"),
  submit: $("submit-btn"),
  cancel: $("cancel-edit"),
  formError: $("form-error"),
  monthFilter: $("month-filter"),
  categoryFilter: $("category-filter"),
  balance: $("balance"),
  periodLabel: $("period-label"),
  statIncome: $("stat-income"),
  statExpense: $("stat-expense"),
  statNet: $("stat-net"),
  listSub: $("list-sub"),
  list: $("entry-list"),
  empty: $("empty-state"),
  status: $("status"),
  exportBtn: $("export-btn"),
};

const fieldErrors = {
  amount: $("amount-error"),
  date: $("date-error"),
  category: $("category-error"),
  memo: $("memo-error"),
};

const fieldInputs = {
  amount: els.amount,
  date: els.date,
  category: els.category,
  memo: els.memo,
};

let entries = [];
let currentType = "expense";
let editingId = null;
let filters = { month: monthOf(todayKey()), category: "all" };
let statusTimer = null;

function loadEntries() {
  try {
    return parseStoredEntries(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return [];
  }
}

function saveEntries() {
  try {
    window.localStorage.setItem(STORAGE_KEY, serializeEntries(entries));
    return true;
  } catch {
    showStatus("브라우저 저장 공간을 쓸 수 없어 기록을 저장하지 못했어요.", "error");
    return false;
  }
}

function makeId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return `e-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function showStatus(message, tone = "ok") {
  window.clearTimeout(statusTimer);
  els.status.textContent = message;
  els.status.dataset.tone = tone;
  statusTimer = window.setTimeout(() => {
    els.status.textContent = "";
    delete els.status.dataset.tone;
  }, 4500);
}

function clearErrors() {
  els.formError.textContent = "";
  for (const field of FIELD_ORDER) {
    fieldErrors[field].textContent = "";
    fieldInputs[field].removeAttribute("aria-invalid");
  }
}

function showErrors(errors) {
  clearErrors();
  for (const field of FIELD_ORDER) {
    if (!errors[field]) continue;
    fieldErrors[field].textContent = errors[field];
    fieldInputs[field].setAttribute("aria-invalid", "true");
  }
  if (errors.form) els.formError.textContent = errors.form;
  const first = FIELD_ORDER.find((field) => errors[field]);
  if (first) fieldInputs[first].focus();
}

function renderCategoryOptions(preferred) {
  const categories = categoriesFor(currentType);
  els.category.replaceChildren();
  for (const name of categories) {
    const option = document.createElement("option");
    option.value = name;
    option.textContent = name;
    els.category.append(option);
  }
  if (preferred && categories.includes(preferred)) {
    els.category.value = preferred;
  }
}

function setType(type, preferredCategory) {
  currentType = type === "income" ? "income" : "expense";
  for (const button of els.form.querySelectorAll("[data-type]")) {
    button.setAttribute("aria-pressed", String(button.dataset.type === currentType));
  }
  renderCategoryOptions(preferredCategory);
}

function updateEditingUI() {
  const editing = editingId !== null;
  els.formTitle.textContent = editing ? "기록 수정" : "기록 추가";
  els.formSub.textContent = editing
    ? "수정할 내용을 고쳐 저장하세요."
    : "지출과 수입을 간단히 적어 두세요.";
  els.submit.textContent = editing ? "수정 저장" : "기록 추가";
  els.cancel.hidden = !editing;
}

function resetForm({ type = "expense", date = todayKey(), category = null } = {}) {
  editingId = null;
  els.amount.value = "";
  els.memo.value = "";
  els.date.value = date;
  setType(type, category);
  clearErrors();
  updateEditingUI();
}

function renderMonthFilter() {
  const months = new Set(availableMonths(entries));
  if (filters.month !== "all") months.add(filters.month);
  const sorted = [...months].sort((a, b) => b.localeCompare(a));
  els.monthFilter.replaceChildren();
  const allOption = document.createElement("option");
  allOption.value = "all";
  allOption.textContent = "전체 기간";
  els.monthFilter.append(allOption);
  for (const month of sorted) {
    const option = document.createElement("option");
    option.value = month;
    option.textContent = monthLabel(month);
    els.monthFilter.append(option);
  }
  els.monthFilter.value = filters.month;
}

function renderCategoryFilter() {
  const present = [...new Set(entries.map((entry) => entry.category))];
  if (filters.category !== "all" && !present.includes(filters.category)) {
    filters.category = "all";
  }
  present.sort((a, b) => a.localeCompare(b, "ko"));
  els.categoryFilter.replaceChildren();
  const allOption = document.createElement("option");
  allOption.value = "all";
  allOption.textContent = "전체 카테고리";
  els.categoryFilter.append(allOption);
  for (const category of present) {
    const option = document.createElement("option");
    option.value = category;
    option.textContent = category;
    els.categoryFilter.append(option);
  }
  els.categoryFilter.value = filters.category;
}

function renderSummary() {
  const overall = balanceOf(entries);
  els.balance.textContent = formatWon(overall);
  els.balance.classList.toggle("negative", overall < 0);

  const periodEntries =
    filters.month === "all"
      ? entries
      : entries.filter((entry) => monthOf(entry.date) === filters.month);
  const summary = summarize(periodEntries);
  els.periodLabel.textContent =
    filters.month === "all" ? "전체 기간 요약" : `${monthLabel(filters.month)} 요약`;
  els.statIncome.textContent = formatWon(summary.income);
  els.statExpense.textContent = formatWon(summary.expense);
  els.statNet.textContent = formatWon(summary.net);
  els.statNet.classList.toggle("negative", summary.net < 0);
}

function actionLabel(entry, action) {
  const name = action === "edit" ? "수정" : "삭제";
  return `${name}: ${entry.category} ${formatWon(entry.amount)}, ${formatDateKo(entry.date)}`;
}

function renderEntry(entry) {
  const item = document.createElement("li");
  item.className = "entry";
  item.dataset.id = entry.id;

  const main = document.createElement("div");
  main.className = "entry-main";
  const top = document.createElement("div");
  top.className = "entry-top";
  const badge = document.createElement("span");
  badge.className = `badge${entry.type === "income" ? " income" : ""}`;
  badge.textContent = entry.category;
  top.append(badge);
  if (entry.memo) {
    const memo = document.createElement("span");
    memo.className = "memo";
    memo.textContent = entry.memo;
    top.append(memo);
  }
  const date = document.createElement("span");
  date.className = "entry-date";
  date.textContent = `${formatDateKo(entry.date)} · ${TYPE_LABELS[entry.type]}`;
  main.append(top, date);

  const side = document.createElement("div");
  side.className = "entry-side";
  const amount = document.createElement("span");
  amount.className = `amount ${entry.type}`;
  amount.textContent = `${entry.type === "income" ? "+" : "-"}${formatWon(entry.amount)}`;
  const actions = document.createElement("div");
  actions.className = "entry-actions";
  for (const action of ["edit", "delete"]) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.action = action;
    button.textContent = action === "edit" ? "수정" : "삭제";
    button.setAttribute("aria-label", actionLabel(entry, action));
    actions.append(button);
  }
  side.append(amount, actions);
  item.append(main, side);
  return item;
}

function renderList() {
  const filtered = filterEntries(entries, filters);
  els.list.replaceChildren(...filtered.map(renderEntry));
  els.empty.hidden = filtered.length > 0;

  if (entries.length === 0) {
    els.listSub.textContent = "아직 기록이 없습니다.";
  } else if (filtered.length === 0) {
    els.listSub.textContent = "선택한 조건에 맞는 기록이 없습니다.";
  } else {
    const summary = summarize(filtered);
    els.listSub.textContent = `${filtered.length}건 · 순액 ${formatWon(summary.net)}`;
  }
}

function renderAll() {
  renderMonthFilter();
  renderCategoryFilter();
  renderSummary();
  renderList();
}

function startEdit(id) {
  const entry = entries.find((item) => item.id === id);
  if (!entry) return;
  editingId = id;
  els.amount.value = String(entry.amount);
  els.date.value = entry.date;
  els.memo.value = entry.memo;
  setType(entry.type, entry.category);
  clearErrors();
  updateEditingUI();
  els.amount.focus();
  els.form.scrollIntoView({ behavior: "smooth", block: "start" });
}

function deleteEntry(id) {
  const entry = entries.find((item) => item.id === id);
  if (!entry) return;
  const ok = window.confirm(
    `${formatDateKo(entry.date)} ${entry.category} ${formatWon(entry.amount)} 기록을 삭제할까요?`,
  );
  if (!ok) return;
  entries = removeEntry(entries, id);
  if (editingId === id) resetForm();
  const saved = saveEntries();
  renderAll();
  if (saved) showStatus("기록을 삭제했어요.");
}

function handleSubmit(event) {
  event.preventDefault();
  clearErrors();
  const input = {
    type: currentType,
    amount: els.amount.value,
    category: els.category.value,
    date: els.date.value,
    memo: els.memo.value,
  };

  if (editingId !== null) {
    const result = updateEntry(entries, editingId, input);
    if (!result.ok) return showErrors(result.errors);
    entries = result.entries;
    const saved = saveEntries();
    if (filters.month !== "all") filters.month = monthOf(result.entry.date);
    filters.category = "all";
    resetForm({
      type: result.entry.type,
      date: result.entry.date,
      category: result.entry.category,
    });
    renderAll();
    if (saved) showStatus("기록을 수정했어요.");
    return;
  }

  const made = makeEntry(input, makeId(), Date.now());
  if (!made.ok) return showErrors(made.errors);
  entries = addEntry(entries, made.entry);
  const saved = saveEntries();
  if (filters.month !== "all") filters.month = monthOf(made.entry.date);
  filters.category = "all";
  resetForm({
    type: made.entry.type,
    date: made.entry.date,
    category: made.entry.category,
  });
  renderAll();
  if (saved) {
    showStatus(`${TYPE_LABELS[made.entry.type]} ${formatWon(made.entry.amount)}을 기록했어요.`);
  }
}

function exportCsv() {
  if (entries.length === 0) {
    showStatus("내보낼 기록이 없어요.", "error");
    return;
  }
  const blob = new Blob([entriesToCsv(entries)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `살림장부-${todayKey()}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  showStatus("CSV 파일을 만들었어요.");
}

function init() {
  entries = loadEntries();
  els.date.value = todayKey();
  setType("expense");
  updateEditingUI();
  renderAll();

  for (const button of els.form.querySelectorAll("[data-type]")) {
    button.addEventListener("click", () => {
      setType(button.dataset.type);
      fieldErrors.category.textContent = "";
      els.category.removeAttribute("aria-invalid");
    });
  }

  els.form.addEventListener("submit", handleSubmit);
  els.cancel.addEventListener("click", () => {
    resetForm();
    showStatus("수정을 취소했어요.");
  });
  els.monthFilter.addEventListener("change", () => {
    filters.month = els.monthFilter.value;
    renderSummary();
    renderList();
  });
  els.categoryFilter.addEventListener("change", () => {
    filters.category = els.categoryFilter.value;
    renderList();
  });
  els.list.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const item = button.closest("[data-id]");
    if (!item) return;
    if (button.dataset.action === "edit") startEdit(item.dataset.id);
    if (button.dataset.action === "delete") deleteEntry(item.dataset.id);
  });
  els.exportBtn.addEventListener("click", exportCsv);

  for (const field of FIELD_ORDER) {
    fieldInputs[field].addEventListener("input", () => {
      fieldErrors[field].textContent = "";
      fieldInputs[field].removeAttribute("aria-invalid");
    });
  }
}

init();
