import {
  DEFAULT_TABLES,
  KINDS,
  countCustomFields,
  formatCardText,
  generateCard,
  parseCustomJson,
  randomSeed,
  rerollField,
  resolveTables,
  serializeCustom,
  validateCustomData,
  validateTags,
} from "./logic.js";

const KEYS = {
  custom: "gmdesk.custom.v1",
  favorites: "gmdesk.favorites.v1",
  seed: "gmdesk.lastSeed.v1",
};

const state = {
  kind: "npc",
  tableKind: "npc",
  card: null,
  favorites: [],
  custom: null,
  filter: "",
  statusTimer: 0,
};

const $ = (selector, root = document) => root.querySelector(selector);

const seedForm = $("#seedForm");
const seedInput = $("#seedInput");
const statusEl = $("#status");
const cardMount = $("#cardMount");
const favList = $("#favList");
const filterInput = $("#filterInput");
const tagInput = $("#tagInput");
const tableKind = $("#tableKind");
const tableEditor = $("#tableEditor");
const jsonArea = $("#jsonArea");

function readStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (error) {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    return false;
  }
}

function setStatus(message, isError = false) {
  window.clearTimeout(state.statusTimer);
  statusEl.textContent = message;
  statusEl.classList.toggle("error", isError);
  state.statusTimer = window.setTimeout(() => {
    statusEl.textContent = "";
    statusEl.classList.remove("error");
  }, isError ? 8000 : 4500);
}

function updateKindTabs() {
  document.querySelectorAll(".kind-tab").forEach((button) => {
    const selected = button.dataset.kind === state.kind;
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
  });
  $("#kindHint").textContent = KINDS[state.kind].hint;
}

function fieldRow(field) {
  const li = document.createElement("li");
  li.className = "card-field";
  const label = document.createElement("span");
  label.className = "field-label";
  label.textContent = field.label;
  const value = document.createElement("span");
  value.className = "field-value";
  value.textContent = field.value;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "reroll-btn";
  button.dataset.reroll = field.key;
  button.textContent = "다시 뽑기";
  button.setAttribute("aria-label", `${field.label} 다시 뽑기`);
  li.append(label, value, button);
  return li;
}

function renderCard() {
  cardMount.replaceChildren();
  if (!state.card) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const title = document.createElement("p");
    title.className = "empty-title";
    title.textContent = "아직 카드가 없습니다.";
    const help = document.createElement("p");
    help.textContent = "새 카드 버튼을 눌러 첫 장면을 만들어 보세요.";
    empty.append(title, help);
    cardMount.append(empty);
    return;
  }
  const card = state.card;
  const article = document.createElement("article");
  article.className = "card";
  const kicker = document.createElement("div");
  kicker.className = "card-kicker";
  const kind = document.createElement("span");
  kind.textContent = KINDS[card.kind].name;
  const seed = document.createElement("span");
  seed.textContent = `시드 ${card.seed}`;
  kicker.append(kind, seed);
  const title = document.createElement("h3");
  title.textContent = card.title;
  const list = document.createElement("ul");
  list.className = "card-fields";
  card.fields.forEach((field) => list.append(fieldRow(field)));
  const footer = document.createElement("p");
  footer.className = "card-seed";
  footer.textContent = `시드: ${card.seed} · 같은 시드로 다시 뽑으면 같은 카드가 나옵니다.`;
  article.append(kicker, title, list, footer);
  cardMount.append(article);
}

function favoriteMatches(favorite) {
  const needle = state.filter.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [favorite.title, ...(favorite.tags || [])].join(" ").toLowerCase();
  return haystack.includes(needle);
}

function renderFavorites() {
  const visible = state.favorites.filter(favoriteMatches);
  $("#favCount").textContent = `${state.favorites.length}장`;
  favList.replaceChildren();
  if (state.favorites.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state small";
    const title = document.createElement("p");
    title.className = "empty-title";
    title.textContent = "저장된 카드가 없습니다.";
    const help = document.createElement("p");
    help.textContent = "마음에 든 카드에 태그를 붙여 저장하면 여기에 쌓입니다.";
    empty.append(title, help);
    favList.append(empty);
    return;
  }
  if (visible.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state small";
    empty.textContent = "이 검색어와 맞는 카드가 없습니다. 다른 태그로 찾아보세요.";
    favList.append(empty);
    return;
  }
  visible.forEach((favorite) => {
    const article = document.createElement("article");
    article.className = "fav-card";
    const title = document.createElement("h3");
    title.textContent = favorite.title;
    const meta = document.createElement("p");
    meta.className = "fav-meta";
    meta.textContent = `${KINDS[favorite.kind]?.name ?? favorite.kind} · ${favorite.fields.length}개 항목 · 시드 ${favorite.seed}`;
    article.append(title, meta);
    if (favorite.tags.length) {
      const tags = document.createElement("ul");
      tags.className = "tag-list";
      favorite.tags.forEach((tag) => {
        const item = document.createElement("li");
        item.textContent = `#${tag}`;
        tags.append(item);
      });
      article.append(tags);
    }
    const preview = document.createElement("p");
    preview.className = "fav-preview";
    preview.textContent = favorite.fields.slice(0, 2).map((field) => `${field.label}: ${field.value}`).join(" · ");
    const actions = document.createElement("div");
    actions.className = "fav-actions";
    [["load", "불러오기"], ["reroll", "새로 뽑기"], ["delete", "삭제"]].forEach(([action, text]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.action = action;
      button.dataset.id = favorite.id;
      button.textContent = text;
      actions.append(button);
    });
    article.append(preview, actions);
    favList.append(article);
  });
}

function renderTableEditor() {
  const tables = resolveTables(state.custom);
  tableEditor.replaceChildren();
  for (const [key, field] of Object.entries(tables[state.tableKind])) {
    const wrap = document.createElement("div");
    wrap.className = "table-field";
    const label = document.createElement("label");
    label.htmlFor = `tbl-${state.tableKind}-${key}`;
    label.textContent = field.label;
    const count = document.createElement("span");
    count.className = "table-count";
    count.dataset.countFor = `${state.tableKind}-${key}`;
    count.textContent = `${field.entries.length}개`;
    label.append(count);
    const textarea = document.createElement("textarea");
    textarea.id = `tbl-${state.tableKind}-${key}`;
    textarea.dataset.field = key;
    textarea.value = field.entries.join("\n");
    textarea.rows = 5;
    wrap.append(label, textarea);
    tableEditor.append(wrap);
  }
  updateCustomCount();
}

function updateCustomCount() {
  const count = countCustomFields(state.custom);
  $("#customCount").textContent = `사용자 ${count}개`;
}

function generateCurrent(message) {
  const seed = seedInput.value.trim() || randomSeed();
  seedInput.value = seed;
  writeStorage(KEYS.seed, seed);
  state.card = generateCard(state.kind, seed, state.custom);
  renderCard();
  setStatus(message ?? `${KINDS[state.kind].name} 카드를 뽑았습니다.`);
}

function saveFavorite() {
  if (!state.card) {
    setStatus("먼저 카드를 뽑아 주세요.", true);
    return;
  }
  const checked = validateTags(tagInput.value);
  if (!checked.ok) {
    setStatus(checked.error, true);
    return;
  }
  state.favorites.unshift({
    ...state.card,
    id: `${Date.now().toString(36)}-${randomSeed()}`,
    tags: checked.tags,
    savedAt: new Date().toISOString(),
  });
  state.favorites = state.favorites.slice(0, 100);
  if (!writeStorage(KEYS.favorites, state.favorites)) {
    setStatus("저장 공간을 쓸 수 없습니다. 브라우저 설정을 확인해 주세요.", true);
    return;
  }
  tagInput.value = "";
  renderFavorites();
  setStatus("즐겨찾기에 저장했습니다.");
}

async function copyCard() {
  if (!state.card) {
    setStatus("복사할 카드가 없습니다.", true);
    return;
  }
  const text = formatCardText(state.card);
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      setStatus("카드를 클립보드에 복사했습니다.");
      return;
    }
  } catch (error) {
    // fall through to the older copy path
  }
  try {
    const helper = document.createElement("textarea");
    helper.value = text;
    helper.setAttribute("readonly", "");
    helper.style.position = "fixed";
    helper.style.opacity = "0";
    document.body.append(helper);
    helper.select();
    const copied = document.execCommand("copy");
    helper.remove();
    setStatus(copied ? "카드를 클립보드에 복사했습니다." : "복사에 실패했습니다. 카드를 직접 선택해 주세요.", !copied);
  } catch (error) {
    setStatus("복사에 실패했습니다. 카드를 직접 선택해 주세요.", true);
  }
}

function saveCustomFromEditor() {
  const current = {};
  for (const textarea of tableEditor.querySelectorAll("textarea")) {
    const lines = textarea.value.split("\n").map((line) => line.trim()).filter(Boolean);
    if (lines.length === 0) {
      setStatus(`${textarea.dataset.field} 항목을 하나 이상 적어 주세요.`, true);
      textarea.focus();
      return;
    }
    current[textarea.dataset.field] = lines;
  }
  const merged = {};
  for (const kind of Object.keys(KINDS)) {
    const fields = {};
    const existing = state.custom?.tables?.[kind] || {};
    for (const [key, entries] of Object.entries(existing)) fields[key] = entries;
    const defaults = resolveTables(null)[kind];
    if (kind === state.tableKind) {
      for (const [key, entries] of Object.entries(current)) {
        const same = entries.length === defaults[key].entries.length
          && entries.every((entry, index) => entry === defaults[key].entries[index]);
        if (same) delete fields[key];
        else fields[key] = entries;
      }
    }
    if (Object.keys(fields).length) merged[kind] = fields;
  }
  const result = validateCustomData({ tables: merged });
  if (!result.ok) {
    setStatus(result.errors.join(" / "), true);
    return;
  }
  state.custom = Object.keys(result.value.tables).length ? result.value : null;
  writeStorage(KEYS.custom, state.custom);
  renderTableEditor();
  setStatus("롤 테이블을 저장했습니다. 다음 카드부터 적용됩니다.");
}

function resetCustomTables() {
  state.custom = null;
  writeStorage(KEYS.custom, null);
  renderTableEditor();
  setStatus("기본 롤 테이블로 되돌렸습니다.");
}

function importJson() {
  const result = parseCustomJson(jsonArea.value);
  if (!result.ok) {
    setStatus(result.errors.join(" / "), true);
    return;
  }
  state.custom = Object.keys(result.value.tables).length ? result.value : null;
  writeStorage(KEYS.custom, state.custom);
  renderTableEditor();
  setStatus("JSON을 가져와 롤 테이블에 적용했습니다.");
}

function exportJson() {
  jsonArea.value = serializeCustom(state.custom || { tables: {} });
  jsonArea.focus();
  jsonArea.select();
  setStatus("현재 사용자 테이블을 JSON으로 내보냈습니다.");
}

function handleFavoriteAction(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const favorite = state.favorites.find((item) => item.id === button.dataset.id);
  if (!favorite) return;
  if (button.dataset.action === "load") {
    state.kind = favorite.kind;
    state.card = { ...favorite, fields: favorite.fields.map((field) => ({ ...field })) };
    seedInput.value = favorite.seed;
    updateKindTabs();
    renderCard();
    setStatus("즐겨찾기 카드를 작업대로 불러왔습니다.");
  } else if (button.dataset.action === "reroll") {
    const fresh = generateCard(favorite.kind, randomSeed(), state.custom);
    Object.assign(favorite, fresh, { savedAt: new Date().toISOString() });
    writeStorage(KEYS.favorites, state.favorites);
    renderFavorites();
    setStatus("즐겨찾기 카드를 새 시드로 다시 뽑았습니다.");
  } else if (button.dataset.action === "delete") {
    state.favorites = state.favorites.filter((item) => item.id !== favorite.id);
    writeStorage(KEYS.favorites, state.favorites);
    renderFavorites();
    setStatus("즐겨찾기에서 삭제했습니다.");
  }
}

function loadInitialData() {
  const savedFavorites = readStorage(KEYS.favorites, []);
  if (Array.isArray(savedFavorites)) {
    state.favorites = savedFavorites.filter((item) =>
      item && typeof item.id === "string" && KINDS[item.kind] && typeof item.seed === "string"
      && Array.isArray(item.fields) && Array.isArray(item.tags));
  }
  const savedCustom = readStorage(KEYS.custom, null);
  if (savedCustom) {
    const checked = validateCustomData(savedCustom);
    if (checked.ok && Object.keys(checked.value.tables).length) state.custom = checked.value;
  }
  const lastSeed = readStorage(KEYS.seed, "");
  seedInput.value = typeof lastSeed === "string" ? lastSeed : "";
}

loadInitialData();
updateKindTabs();
renderTableEditor();
renderFavorites();
if (seedInput.value) state.card = generateCard(state.kind, seedInput.value, state.custom);
else {
  seedInput.value = randomSeed();
  state.card = generateCard(state.kind, seedInput.value, state.custom);
  writeStorage(KEYS.seed, seedInput.value);
}
renderCard();

seedForm.addEventListener("submit", (event) => {
  event.preventDefault();
  generateCurrent();
});

$("#seedRandomBtn").addEventListener("click", () => {
  seedInput.value = randomSeed();
  setStatus("새 시드를 준비했습니다. 새 카드를 누르면 적용됩니다.");
});

document.querySelector(".kind-tabs").addEventListener("click", (event) => {
  const button = event.target.closest(".kind-tab");
  if (!button || button.dataset.kind === state.kind) return;
  state.kind = button.dataset.kind;
  updateKindTabs();
  generateCurrent();
});

document.querySelector(".kind-tabs").addEventListener("keydown", (event) => {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  const tabs = [...document.querySelectorAll(".kind-tab")];
  const index = tabs.indexOf(document.activeElement);
  if (index < 0) return;
  event.preventDefault();
  const next = tabs[(index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
  next.focus();
  next.click();
});

cardMount.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-reroll]");
  if (!button || !state.card) return;
  state.card = rerollField(state.card, button.dataset.reroll, state.custom);
  renderCard();
  setStatus(`${button.getAttribute("aria-label")} 완료.`);
});

$("#copyBtn").addEventListener("click", copyCard);
$("#saveBtn").addEventListener("click", saveFavorite);
$("#printBtn").addEventListener("click", () => {
  if (!state.card) {
    setStatus("인쇄할 카드가 없습니다.", true);
    return;
  }
  window.print();
});

filterInput.addEventListener("input", () => {
  state.filter = filterInput.value;
  renderFavorites();
});

$("#clearFilterBtn").addEventListener("click", () => {
  filterInput.value = "";
  state.filter = "";
  renderFavorites();
});

favList.addEventListener("click", handleFavoriteAction);

tableKind.addEventListener("change", () => {
  state.tableKind = tableKind.value;
  renderTableEditor();
});

tableEditor.addEventListener("input", (event) => {
  const textarea = event.target.closest("textarea[data-field]");
  if (!textarea) return;
  const count = [...tableEditor.querySelectorAll(".table-count")]
    .find((node) => node.dataset.countFor === `${state.tableKind}-${textarea.dataset.field}`);
  if (count) count.textContent = `${textarea.value.split("\n").filter((line) => line.trim()).length}개`;
});

$("#saveTablesBtn").addEventListener("click", saveCustomFromEditor);
$("#resetTablesBtn").addEventListener("click", resetCustomTables);
$("#exportBtn").addEventListener("click", exportJson);
$("#importBtn").addEventListener("click", importJson);
