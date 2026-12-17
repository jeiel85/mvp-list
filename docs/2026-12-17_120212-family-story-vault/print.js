import { bookletEntries, formatDuration, formatKoreanDate } from "./logic.js";

let api = null;
let selected = new Set();
let knownIds = new Set();
let initialized = false;
let builtIds = [];

const el = (id) => document.getElementById(id);

function hideBooklet() {
  el("booklet").hidden = true;
  builtIds = [];
}

function renderPicker(entries) {
  const picker = el("printPicker");
  picker.textContent = "";
  const sorted = [...entries].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  for (const entry of sorted) {
    const label = document.createElement("label");
    label.className = "print-pick";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = selected.has(entry.id);
    input.addEventListener("change", () => {
      if (input.checked) selected.add(entry.id);
      else selected.delete(entry.id);
      hideBooklet();
    });

    const text = document.createElement("span");
    text.className = "print-pick-text";
    const title = document.createElement("span");
    title.className = "print-pick-title";
    title.textContent = entry.questionText;
    const meta = document.createElement("span");
    meta.className = "print-pick-meta";
    const bits = [entry.themeLabel, formatKoreanDate(entry.createdAt)];
    if (entry.audio) bits.push(`녹음 ${formatDuration(entry.durationMs)}`);
    else bits.push("메모");
    if (entry.note) bits.push("메모 있음");
    meta.textContent = bits.join(" · ");
    text.append(title, meta);
    label.append(input, text);
    picker.append(label);
  }
}

function buildBooklet(entries) {
  const chosen = bookletEntries(entries, selected);
  const wrap = el("bookletBody");
  wrap.textContent = "";

  const cover = document.createElement("header");
  cover.className = "booklet-cover";
  const title = document.createElement("h2");
  title.textContent = "우리 가족 이야기";
  const sub = document.createElement("p");
  const dates = chosen.map((entry) => new Date(entry.createdAt).getTime());
  const first = formatKoreanDate(new Date(Math.min(...dates)).toISOString());
  const last = formatKoreanDate(new Date(Math.max(...dates)).toISOString());
  sub.textContent = `${chosen.length}개의 이야기 · ${first} ~ ${last}`;
  cover.append(title, sub);
  wrap.append(cover);

  for (const entry of chosen) {
    const section = document.createElement("section");
    section.className = "booklet-entry";
    const theme = document.createElement("p");
    theme.className = "booklet-theme";
    theme.textContent = entry.themeLabel || "이야기";
    const question = document.createElement("h3");
    question.className = "booklet-question";
    question.textContent = entry.questionText;
    section.append(theme, question);

    if (entry.note) {
      const note = document.createElement("p");
      note.className = "booklet-note";
      note.textContent = entry.note;
      section.append(note);
    }

    const date = document.createElement("p");
    date.className = "booklet-date";
    const bits = [formatKoreanDate(entry.createdAt)];
    if (entry.audio) bits.push(`녹음 ${formatDuration(entry.durationMs)}`);
    if (entry.tags && entry.tags.length) bits.push(entry.tags.map((tag) => `#${tag}`).join(" "));
    date.textContent = bits.join(" · ");
    section.append(date);
    wrap.append(section);
  }
}

export function renderPrint(entries) {
  if (!api) return;
  const list = entries || [];
  const ids = new Set(list.map((entry) => entry.id));

  if (list.length === 0) {
    selected.clear();
    knownIds.clear();
    initialized = false;
    builtIds = [];
    el("booklet").hidden = true;
  }

  if (!initialized && list.length > 0) {
    for (const entry of list) selected.add(entry.id);
    initialized = true;
  } else {
    for (const entry of list) {
      if (!knownIds.has(entry.id)) selected.add(entry.id);
    }
  }
  for (const id of [...knownIds]) {
    if (!ids.has(id)) knownIds.delete(id);
  }
  for (const id of ids) knownIds.add(id);
  for (const id of [...selected]) {
    if (!ids.has(id)) selected.delete(id);
  }

  renderPicker(list);
  el("printTools").hidden = list.length === 0;
  el("printEmpty").hidden = list.length > 0;

  if (builtIds.length && builtIds.some((id) => !ids.has(id))) {
    hideBooklet();
  }
}

export function initPrint(appApi) {
  api = appApi;

  el("selectAllBtn").addEventListener("click", () => {
    for (const entry of api.getEntries()) selected.add(entry.id);
    hideBooklet();
    renderPrint(api.getEntries());
  });

  el("clearSelectionBtn").addEventListener("click", () => {
    selected.clear();
    hideBooklet();
    renderPrint(api.getEntries());
  });

  el("previewBtn").addEventListener("click", () => {
    if (selected.size === 0) {
      api.showToast("책에 담을 기록을 하나 이상 선택해 주세요.");
      return;
    }
    buildBooklet(api.getEntries());
    builtIds = [...selected];
    el("booklet").hidden = false;
    el("booklet").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  el("printBtn").addEventListener("click", () => {
    try {
      window.print();
    } catch {
      api.showToast("이 브라우저에서는 인쇄 창을 열지 못했습니다.");
    }
  });

  el("closeBookletBtn").addEventListener("click", hideBooklet);
  renderPrint(api.getEntries());
}
