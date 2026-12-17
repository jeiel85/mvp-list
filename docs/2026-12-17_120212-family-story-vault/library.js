import { DECKS } from "./questions.js";
import {
  filterEntries,
  computeStats,
  formatDuration,
  formatKoreanDate,
  parseTags,
  sanitizeFilename,
  extensionForMime,
  buildMetadata
} from "./logic.js";
import { putEntry, removeEntry } from "./store.js";

let api = null;
let query = "";
let themeId = "";
let editingId = null;
let tagEditId = null;
let pendingDeleteId = null;
let deleteTimer = null;
let objectUrls = [];

const el = (id) => document.getElementById(id);

function updateEntry(id, patch) {
  const original = api.getEntries().find((entry) => entry.id === id);
  if (!original) throw new Error("기록을 찾지 못했습니다.");
  return putEntry({ ...original, ...patch });
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function resetDeleteState() {
  pendingDeleteId = null;
  clearTimeout(deleteTimer);
  deleteTimer = null;
}

function makeButton(label, className, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
}

function buildMeta(entry) {
  const parts = [entry.themeLabel || "이야기"];
  if (entry.audio) {
    parts.push(formatDuration(entry.durationMs));
  } else {
    parts.push("메모");
  }
  return parts.join(" · ");
}

function renderEntry(entry) {
  const card = document.createElement("article");
  card.className = "entry-card";

  const head = document.createElement("div");
  head.className = "entry-head";
  const titleWrap = document.createElement("div");
  const title = document.createElement("h3");
  title.className = "entry-title";
  title.textContent = entry.questionText;
  const meta = document.createElement("p");
  meta.className = "entry-meta";
  meta.textContent = buildMeta(entry);
  titleWrap.append(title, meta);
  head.append(titleWrap);
  card.append(head);

  if (editingId === entry.id) {
    const form = document.createElement("div");
    form.className = "entry-edit";
    const label = document.createElement("label");
    label.className = "field-label";
    label.textContent = "질문 제목 바꾸기";
    const input = document.createElement("input");
    input.type = "text";
    input.value = entry.questionText;
    input.maxLength = 200;
    const row = document.createElement("div");
    row.className = "entry-edit-row";
    row.append(
      makeButton("저장", "primary small", async () => {
        const value = input.value.trim();
        if (value.length < 2) {
          api.showToast("제목을 두 글자 이상 입력해 주세요.");
          input.focus();
          return;
        }
        try {
          await updateEntry(entry.id, { questionText: value.slice(0, 200) });
          editingId = null;
          api.showToast("제목을 바꿨습니다.");
          await api.refresh();
        } catch (error) {
          api.showToast(error.message || "제목을 바꾸지 못했습니다.");
        }
      }),
      makeButton("취소", "ghost small", () => {
        editingId = null;
        renderLibrary(api.getEntries());
      })
    );
    form.append(label, input, row);
    card.append(form);
  }

  if (tagEditId === entry.id) {
    const form = document.createElement("div");
    form.className = "entry-edit";
    const label = document.createElement("label");
    label.className = "field-label";
    label.textContent = "태그 (쉼표로 구분, 최대 5개)";
    const input = document.createElement("input");
    input.type = "text";
    input.value = (entry.tags || []).join(", ");
    input.maxLength = 120;
    const row = document.createElement("div");
    row.className = "entry-edit-row";
    row.append(
      makeButton("저장", "primary small", async () => {
        try {
          await updateEntry(entry.id, { tags: parseTags(input.value) });
          tagEditId = null;
          api.showToast("태그를 저장했습니다.");
          await api.refresh();
        } catch (error) {
          api.showToast(error.message || "태그를 저장하지 못했습니다.");
        }
      }),
      makeButton("취소", "ghost small", () => {
        tagEditId = null;
        renderLibrary(api.getEntries());
      })
    );
    form.append(label, input, row);
    card.append(form);
  }

  if (entry.note) {
    const note = document.createElement("p");
    note.className = "entry-note";
    note.textContent = entry.note;
    card.append(note);
  }

  if (entry.tags && entry.tags.length) {
    const row = document.createElement("div");
    row.className = "tag-row";
    for (const tag of entry.tags) {
      const chip = document.createElement("span");
      chip.className = "tag";
      chip.textContent = `#${tag}`;
      row.append(chip);
    }
    card.append(row);
  }

  if (entry.audio) {
    const audio = document.createElement("audio");
    audio.controls = true;
    audio.preload = "metadata";
    audio.setAttribute("aria-label", `${entry.questionText} 녹음 재생`);
    const url = URL.createObjectURL(entry.audio);
    objectUrls.push(url);
    audio.src = url;
    card.append(audio);
  }

  const actions = document.createElement("div");
  actions.className = "entry-actions";

  if (entry.audio) {
    actions.append(
      makeButton("오디오 저장", "ghost small", () => {
        const ext = extensionForMime(entry.audio.type);
        downloadBlob(entry.audio, `${sanitizeFilename(entry.questionText)}.${ext}`);
        api.showToast("오디오 파일을 내려받습니다.");
      })
    );
  }

  actions.append(
    makeButton("이름 바꾸기", "ghost small", () => {
      resetDeleteState();
      editingId = entry.id;
      tagEditId = null;
      renderLibrary(api.getEntries());
    }),
    makeButton("태그 편집", "ghost small", () => {
      resetDeleteState();
      tagEditId = entry.id;
      editingId = null;
      renderLibrary(api.getEntries());
    })
  );

  const isPending = pendingDeleteId === entry.id;
  actions.append(
    makeButton(isPending ? "한 번 더 눌러 삭제" : "삭제", isPending ? "danger small" : "ghost small", async () => {
      if (pendingDeleteId !== entry.id) {
        pendingDeleteId = entry.id;
        clearTimeout(deleteTimer);
        deleteTimer = setTimeout(() => {
          if (pendingDeleteId === entry.id) {
            pendingDeleteId = null;
            renderLibrary(api.getEntries());
          }
        }, 4000);
        renderLibrary(api.getEntries());
        return;
      }
      resetDeleteState();
      try {
        await removeEntry(entry.id);
        api.showToast("기록을 삭제했습니다.");
        await api.refresh();
      } catch (error) {
        api.showToast(error.message || "기록을 삭제하지 못했습니다.");
      }
    })
  );

  card.append(actions);
  return card;
}

export function renderLibrary(entries) {
  if (!api) return;
  for (const url of objectUrls) URL.revokeObjectURL(url);
  objectUrls = [];

  const list = el("libraryList");
  const empty = el("libraryEmpty");
  const stats = el("libraryStats");
  const filtered = filterEntries(entries, query, themeId);

  const summary = computeStats(entries);
  stats.textContent = entries.length
    ? `${summary.count}개의 기록 · 녹음 ${summary.withAudio}개 · 총 ${formatDuration(summary.totalMs)}`
    : "아직 저장된 기록이 없습니다.";

  list.textContent = "";
  let lastDay = "";
  for (const entry of filtered) {
    const day = formatKoreanDate(entry.createdAt);
    if (day !== lastDay) {
      const heading = document.createElement("h3");
      heading.className = "timeline-day";
      heading.textContent = day;
      list.append(heading);
      lastDay = day;
    }
    list.append(renderEntry(entry));
  }

  if (filtered.length === 0) {
    empty.hidden = false;
    const title = empty.querySelector(".empty-title");
    const desc = empty.querySelector(".empty-title + p");
    const button = empty.querySelector("button");
    if (entries.length === 0) {
      title.textContent = "아직 남긴 이야기가 없습니다";
      desc.textContent = "인터뷰 화면에서 질문을 고르고 녹음하거나 메모를 저장해 보세요.";
      button.hidden = false;
    } else {
      title.textContent = "조건에 맞는 기록이 없습니다";
      desc.textContent = "검색어나 주제를 바꿔 보세요.";
      button.hidden = true;
    }
  } else {
    empty.hidden = true;
  }
}

export function initLibrary(appApi) {
  api = appApi;
  const filter = el("filterTheme");
  for (const deck of DECKS) {
    const option = document.createElement("option");
    option.value = deck.id;
    option.textContent = deck.label;
    filter.append(option);
  }
  filter.addEventListener("change", () => {
    themeId = filter.value;
    renderLibrary(api.getEntries());
  });
  el("searchInput").addEventListener("input", (event) => {
    query = event.target.value;
    renderLibrary(api.getEntries());
  });
  el("exportAllBtn").addEventListener("click", () => {
    const metadata = buildMetadata(api.getEntries());
    const blob = new Blob([JSON.stringify(metadata, null, 2)], { type: "application/json" });
    const stamp = new Date().toISOString().slice(0, 10);
    downloadBlob(blob, `이야기-보관소-백업-${stamp}.json`);
    api.showToast("메타데이터 JSON을 내려받습니다. 오디오는 기록별로 저장하세요.");
  });
  renderLibrary(api.getEntries());
}
