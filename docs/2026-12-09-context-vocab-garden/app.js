import {
  createCard,
  deleteCard,
  dueCards,
  dueCount,
  filterCards,
  findCardById,
  findCardByWord,
  formatDateKo,
  gradeCard,
  makeCloze,
  nextDue,
  parseArticle,
  todayISO,
  tokenizeSentence,
  toCSV,
  updateMeaning,
  validateArticleText,
  validateMeaning,
  wordKey,
} from "./logic.js";

const STORAGE_KEY = "context-vocab-garden.v1";

const SAMPLE_TEXT = `A small garden can teach us a lot. Every morning I water the plants before I check the news. Some leaves look tired, while others turn toward the window.

That quiet routine helps me notice slow changes. In the same way, saving one unfamiliar word while reading adds up. The context keeps the meaning alive, and the sentence becomes a place to return to.

Progress is rarely dramatic. It is a series of small, deliberate visits. The garden does not grow because I stare at it; it grows because I show up.`;

const $ = (id) => document.getElementById(id);
const els = {
  tabs: [...document.querySelectorAll(".tab")],
  viewReader: $("view-reader"),
  viewBank: $("view-bank"),
  viewReview: $("view-review"),
  articleInput: $("articleInput"),
  readBtn: $("readBtn"),
  sampleBtn: $("sampleBtn"),
  fileBtn: $("fileBtn"),
  fileInput: $("fileInput"),
  readerError: $("readerError"),
  readerStatus: $("readerStatus"),
  readerPanel: $("readerPanel"),
  readerHint: $("readerHint"),
  readerArticleStatus: $("readerArticleStatus"),
  article: $("article"),
  clearArticleBtn: $("clearArticleBtn"),
  addPanel: $("addPanel"),
  addWord: $("addWord"),
  addSentence: $("addSentence"),
  meaningInput: $("meaningInput"),
  addError: $("addError"),
  saveWordBtn: $("saveWordBtn"),
  cancelAddBtn: $("cancelAddBtn"),
  cancelAddBtn2: $("cancelAddBtn2"),
  bankCount: $("bankCount"),
  dueCount: $("dueCount"),
  searchInput: $("searchInput"),
  bankSummary: $("bankSummary"),
  bankMsg: $("bankMsg"),
  bankList: $("bankList"),
  bankEmpty: $("bankEmpty"),
  bankNoResult: $("bankNoResult"),
  bankGoRead: $("bankGoRead"),
  exportBtn: $("exportBtn"),
  reviewMeta: $("reviewMeta"),
  reviewEmpty: $("reviewEmpty"),
  reviewEmptyText: $("reviewEmptyText"),
  reviewGoRead: $("reviewGoRead"),
  reviewCard: $("reviewCard"),
  reviewWord: $("reviewWord"),
  clozeText: $("clozeText"),
  reviewSentence: $("reviewSentence"),
  reviewMeaning: $("reviewMeaning"),
  revealBtn: $("revealBtn"),
  againBtn: $("againBtn"),
  goodBtn: $("goodBtn"),
  reviewMsg: $("reviewMsg"),
  reviewDone: $("reviewDone"),
  reviewDoneText: $("reviewDoneText"),
  doneGoBank: $("doneGoBank"),
};

function isValidCard(card) {
  return Boolean(
    card &&
      typeof card === "object" &&
      [card.id, card.word, card.key, card.sentence, card.added, card.due].every(
        (value) => typeof value === "string" && value.length > 0
      ) &&
      Number.isFinite(Number(card.box))
  );
}

function cleanCard(card) {
  return {
    id: card.id,
    word: card.word,
    key: card.key,
    sentence: card.sentence,
    meaning: typeof card.meaning === "string" ? card.meaning.slice(0, 200) : "",
    added: card.added,
    box: Math.min(5, Math.max(1, Math.round(Number(card.box) || 1))),
    due: card.due,
  };
}

function loadSaved() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { cards: [], draft: "" };
    const data = JSON.parse(raw);
    const cards = Array.isArray(data.cards) ? data.cards.filter(isValidCard).map(cleanCard) : [];
    const draft = typeof data.draft === "string" ? data.draft.slice(0, 20000) : "";
    return { cards, draft };
  } catch {
    return { cards: [], draft: "" };
  }
}

const state = {
  cards: [],
  draft: "",
  view: "reader",
  pending: null,
  articleData: null,
  search: "",
  queue: [],
  queuePos: 0,
  reviewed: 0,
  revealed: false,
};

function save() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ cards: state.cards, draft: state.draft })
    );
  } catch {
    setStatus(els.bankMsg, "브라우저 저장 공간을 쓸 수 없어요. 이번 방문에서만 유지됩니다.", "error");
  }
}

function setStatus(el, text, kind = "ok") {
  el.textContent = text;
  el.hidden = false;
  el.classList.remove("error", "ok");
  el.classList.add(kind === "error" ? "error" : "ok");
}

function hide(el) {
  el.hidden = true;
}

function makeId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `card-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function renderCounts() {
  els.bankCount.textContent = String(state.cards.length);
  els.dueCount.textContent = String(dueCount(state.cards, todayISO()));
}

function setView(view, silent = false) {
  if (!["reader", "bank", "review"].includes(view)) view = "reader";
  state.view = view;
  els.viewReader.hidden = view !== "reader";
  els.viewBank.hidden = view !== "bank";
  els.viewReview.hidden = view !== "review";
  for (const tab of els.tabs) {
    if (tab.dataset.view === view) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  if (view === "bank") renderBank();
  if (view === "review") startReview();
  if (!silent) {
    const heading = $(`view-${view}`).querySelector("h2");
    if (heading) {
      heading.setAttribute("tabindex", "-1");
      heading.focus({ preventScroll: true });
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

function renderArticle(data) {
  els.article.replaceChildren();
  const savedKeys = new Set(state.cards.map((card) => card.key));
  const fragment = document.createDocumentFragment();

  for (const paragraph of data) {
    const p = document.createElement("p");
    paragraph.sentences.forEach((sentence, index) => {
      const span = document.createElement("span");
      span.className = "sent";
      for (const token of tokenizeSentence(sentence)) {
        if (!token.isWord) {
          span.append(document.createTextNode(token.text));
          continue;
        }
        const button = document.createElement("button");
        button.type = "button";
        button.className = "w";
        button.textContent = token.text;
        button.dataset.word = token.text;
        button.dataset.sentence = sentence;
        if (savedKeys.has(wordKey(token.text))) {
          button.classList.add("saved");
          button.dataset.saved = "1";
          button.setAttribute("aria-label", `${token.text}, 이미 저장한 단어`);
        } else {
          button.setAttribute("aria-label", `${token.text}, 단어 저장하기`);
        }
        span.append(button);
      }
      p.append(span);
      if (index < paragraph.sentences.length - 1) p.append(document.createTextNode(" "));
    });
    fragment.append(p);
  }
  els.article.append(fragment);
}

function readFromTextarea() {
  const text = els.articleInput.value;
  const problem = validateArticleText(text);
  if (problem) {
    setStatus(els.readerError, problem, "error");
    hide(els.readerStatus);
    els.articleInput.focus();
    return;
  }
  hide(els.readerError);
  state.draft = text;
  state.articleData = parseArticle(text);
  save();
  els.article.lang = /[가-힣]/.test(text) ? "ko" : "en";
  renderArticle(state.articleData);
  els.readerPanel.hidden = false;
  els.readerHint.textContent = "모르는 단어를 탭하세요. 이미 저장한 단어는 초록색으로 표시됩니다.";
  hide(els.readerArticleStatus);
  const sentences = state.articleData.reduce((sum, p) => sum + p.sentences.length, 0);
  setStatus(els.readerStatus, `문장 ${sentences}개를 준비했어요. 아래에서 모르는 단어를 탭하세요.`);
  closeAddPanel();
  requestAnimationFrame(() => {
    els.readerPanel.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

function loadSample() {
  els.articleInput.value = SAMPLE_TEXT;
  state.draft = SAMPLE_TEXT;
  save();
  hide(els.readerError);
  setStatus(els.readerStatus, "예시 글을 넣었어요. ‘글로 읽기’를 누른 뒤 단어를 탭해 보세요.");
  els.articleInput.focus();
}

function handleFile() {
  const file = els.fileInput.files && els.fileInput.files[0];
  if (!file) return;
  if (!/\.txt$/i.test(file.name) && file.type !== "text/plain") {
    setStatus(els.readerError, "텍스트(.txt) 파일만 열 수 있어요.", "error");
    els.fileInput.value = "";
    return;
  }
  if (file.size > 300000) {
    setStatus(els.readerError, "파일이 너무 커요. 300KB 이하의 .txt 파일을 써 주세요.", "error");
    els.fileInput.value = "";
    return;
  }
  file
    .text()
    .then((text) => {
      const problem = validateArticleText(text);
      if (problem) {
        setStatus(els.readerError, problem, "error");
        return;
      }
      els.articleInput.value = text;
      state.draft = text;
      save();
      hide(els.readerError);
      setStatus(els.readerStatus, `‘${file.name}’ 파일을 불러왔어요. ‘글로 읽기’를 눌러 주세요.`);
    })
    .catch(() => {
      setStatus(els.readerError, "파일을 읽지 못했어요. 다른 .txt 파일로 다시 시도해 주세요.", "error");
    })
    .finally(() => {
      els.fileInput.value = "";
    });
}

function openAddPanel(word, sentence) {
  state.pending = { word, sentence };
  els.addWord.textContent = word;
  els.addSentence.textContent = sentence;
  els.meaningInput.value = "";
  hide(els.addError);
  els.addPanel.hidden = false;
  requestAnimationFrame(() => {
    els.addPanel.scrollIntoView({ behavior: "smooth", block: "center" });
    els.meaningInput.focus({ preventScroll: true });
  });
}

function closeAddPanel() {
  state.pending = null;
  els.addPanel.hidden = true;
  hide(els.addError);
}

function onArticleClick(event) {
  const button = event.target.closest("button.w");
  if (!button) return;
  const word = button.dataset.word;
  const sentence = button.dataset.sentence;
  const existing = findCardByWord(state.cards, word);
  if (existing) {
    setStatus(
      els.readerArticleStatus,
      `‘${existing.word}’는 이미 저장한 단어예요. 단어밭에서 뜻을 고치거나 삭제할 수 있어요.`
    );
    return;
  }
  openAddPanel(word, sentence);
}

function savePendingWord() {
  if (!state.pending) return;
  const problem = validateMeaning(els.meaningInput.value);
  if (problem) {
    setStatus(els.addError, problem, "error");
    els.meaningInput.focus();
    return;
  }
  if (findCardByWord(state.cards, state.pending.word)) {
    setStatus(els.addError, "이미 저장한 단어예요. 단어밭에서 확인해 주세요.", "error");
    return;
  }
  const card = createCard({
    word: state.pending.word,
    sentence: state.pending.sentence,
    meaning: els.meaningInput.value,
    id: makeId(),
    now: new Date(),
  });
  state.cards = [card, ...state.cards];
  save();
  const savedWord = card.word;
  const noMeaning = !card.meaning;
  closeAddPanel();
  renderCounts();
  if (state.articleData) renderArticle(state.articleData);
  if (state.view === "bank") renderBank();
  setStatus(
    els.readerArticleStatus,
    `‘${savedWord}’를 저장했어요.${noMeaning ? " 뜻은 단어밭에서 채울 수 있어요." : ""}`
  );
}

function clearArticle() {
  els.article.replaceChildren();
  state.articleData = null;
  state.draft = "";
  els.articleInput.value = "";
  els.readerPanel.hidden = true;
  hide(els.readerStatus);
  hide(els.readerError);
  hide(els.readerArticleStatus);
  closeAddPanel();
  save();
  els.articleInput.focus();
}

function buildWordCard(card) {
  const article = document.createElement("article");
  article.className = "wordCard";
  article.dataset.id = card.id;

  const top = document.createElement("div");
  top.className = "wordTop";
  const word = document.createElement("h3");
  word.textContent = card.word;
  const badge = document.createElement("span");
  badge.className = "badge";
  badge.textContent = `상자 ${card.box}`;
  top.append(word, badge);

  const quote = document.createElement("p");
  quote.className = "quote";
  quote.textContent = card.sentence;
  quote.lang = /[가-힣]/.test(card.sentence) ? "ko" : "en";

  const label = document.createElement("label");
  label.className = "meaningLabel";
  label.append(document.createTextNode("내 뜻"));
  const input = document.createElement("input");
  input.type = "text";
  input.maxLength = 200;
  input.className = "meaningEdit";
  input.placeholder = "뜻을 적어 두세요";
  input.value = card.meaning;
  input.setAttribute("aria-label", `${card.word} 뜻`);
  label.append(input);

  const meta = document.createElement("div");
  meta.className = "meta";
  const added = document.createElement("span");
  added.textContent = `추가 ${formatDateKo(card.added)}`;
  const due = document.createElement("span");
  due.textContent =
    String(card.due) <= todayISO()
      ? "오늘 복습"
      : `다음 복습 ${formatDateKo(card.due)}`;
  meta.append(added, due);

  const actions = document.createElement("div");
  actions.className = "cardActions";
  const saveMeaning = document.createElement("button");
  saveMeaning.type = "button";
  saveMeaning.className = "small ghost";
  saveMeaning.dataset.action = "save-meaning";
  saveMeaning.textContent = "뜻 저장";
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "small danger";
  remove.dataset.action = "delete";
  remove.textContent = "삭제";
  actions.append(saveMeaning, remove);

  article.append(top, quote, label, meta, actions);
  return article;
}

function renderBank() {
  const visible = filterCards(state.cards, state.search);
  els.bankList.replaceChildren();

  if (state.cards.length === 0) {
    els.bankEmpty.hidden = false;
    els.bankNoResult.hidden = true;
    els.bankList.hidden = true;
  } else if (visible.length === 0) {
    els.bankEmpty.hidden = true;
    els.bankNoResult.hidden = false;
    els.bankList.hidden = true;
  } else {
    els.bankEmpty.hidden = true;
    els.bankNoResult.hidden = true;
    els.bankList.hidden = false;
    const fragment = document.createDocumentFragment();
    for (const card of visible) fragment.append(buildWordCard(card));
    els.bankList.append(fragment);
  }

  const due = dueCount(state.cards, todayISO());
  const query = state.search.trim();
  els.bankSummary.textContent = state.cards.length
    ? `전체 ${state.cards.length}개 · 오늘 복습 ${due}개${query ? ` · 검색 결과 ${visible.length}개` : ""}`
    : "글을 읽고 첫 단어를 저장해 보세요.";
}

function onBankClick(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const cardEl = button.closest(".wordCard");
  if (!cardEl) return;
  const id = cardEl.dataset.id;
  const card = findCardById(state.cards, id);
  if (!card) return;

  if (button.dataset.action === "save-meaning") {
    const input = cardEl.querySelector(".meaningEdit");
    const problem = validateMeaning(input.value);
    if (problem) {
      setStatus(els.bankMsg, problem, "error");
      input.focus();
      return;
    }
    state.cards = updateMeaning(state.cards, id, input.value);
    save();
    const updated = findCardById(state.cards, id);
    if (updated) input.value = updated.meaning;
    renderCounts();
    setStatus(els.bankMsg, `‘${card.word}’ 뜻을 저장했어요.`);
    if (state.search.trim()) renderBank();
  } else if (button.dataset.action === "delete") {
    if (!window.confirm(`‘${card.word}’를 삭제할까요?`)) return;
    state.cards = deleteCard(state.cards, id);
    save();
    renderCounts();
    renderBank();
    setStatus(els.bankMsg, `‘${card.word}’를 삭제했어요.`);
  }
}

function exportCSV() {
  if (state.cards.length === 0) {
    setStatus(els.bankMsg, "내보낼 단어가 없어요. 먼저 글에서 단어를 저장해 주세요.", "error");
    return;
  }
  const blob = new Blob(["\uFEFF" + toCSV(state.cards)], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `context-vocab-${todayISO()}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setStatus(els.bankMsg, `단어 ${state.cards.length}개를 CSV 파일로 내보냈어요.`);
}

function currentReviewCard() {
  const id = state.queue[state.queuePos];
  return id ? findCardById(state.cards, id) : null;
}

function startReview() {
  state.queue = dueCards(state.cards, todayISO()).map((card) => card.id);
  state.queuePos = 0;
  state.reviewed = 0;
  state.revealed = false;
  renderReview();
}

function renderReview() {
  const today = todayISO();
  const remaining = Math.max(0, state.queue.length - state.queuePos);
  els.reviewMeta.textContent = `오늘 복습 ${state.queue.length}개 · 남음 ${remaining}개`;
  hide(els.reviewMsg);

  if (state.cards.length === 0) {
    els.reviewEmptyText.textContent = "새 단어를 저장하면 오늘 바로 복습할 수 있어요.";
    els.reviewEmpty.hidden = false;
    els.reviewCard.hidden = true;
    els.reviewDone.hidden = true;
    return;
  }

  if (state.queuePos >= state.queue.length) {
    if (state.queue.length === 0) {
      const future = nextDue(state.cards, today);
      els.reviewEmptyText.textContent = future
        ? `다음 복습은 ${formatDateKo(future)}이에요. 새 단어를 더 저장해도 좋아요.`
        : "새 단어를 저장하면 오늘 바로 복습할 수 있어요.";
      els.reviewEmpty.hidden = false;
      els.reviewCard.hidden = true;
      els.reviewDone.hidden = true;
    } else {
      els.reviewEmpty.hidden = true;
      els.reviewCard.hidden = true;
      els.reviewDone.hidden = false;
      els.reviewDoneText.textContent = `${state.reviewed}개를 복습했어요. 오늘의 밭일을 마쳤어요.`;
    }
    return;
  }

  const card = currentReviewCard();
  if (!card) {
    state.queuePos += 1;
    renderReview();
    return;
  }

  const cloze = makeCloze(card.sentence, card.word);
  els.reviewEmpty.hidden = true;
  els.reviewDone.hidden = true;
  els.reviewCard.hidden = false;
  els.clozeText.textContent = cloze.text;
  els.reviewWord.hidden = true;
  els.reviewWord.textContent = "";
  els.reviewSentence.hidden = true;
  els.reviewSentence.textContent = "";
  els.reviewMeaning.hidden = true;
  els.reviewMeaning.textContent = "";
  els.revealBtn.hidden = false;
  els.againBtn.hidden = true;
  els.goodBtn.hidden = true;
  state.revealed = false;
  els.reviewMeta.textContent = `남음 ${remaining}개 · 상자 ${card.box}`;
}

function revealAnswer() {
  const card = currentReviewCard();
  if (!card) return;
  state.revealed = true;
  els.reviewWord.hidden = false;
  els.reviewWord.textContent = card.word;
  els.reviewSentence.hidden = false;
  els.reviewSentence.textContent = card.sentence;
  els.reviewMeaning.hidden = false;
  els.reviewMeaning.textContent = card.meaning
    ? `내 뜻: ${card.meaning}`
    : "내 뜻: 아직 적지 않았어요. 단어밭에서 채울 수 있어요.";
  els.revealBtn.hidden = true;
  els.againBtn.hidden = false;
  els.goodBtn.hidden = false;
  els.goodBtn.focus();
}

function gradeCurrent(grade) {
  if (!state.revealed) return;
  const card = currentReviewCard();
  if (!card) {
    state.queuePos += 1;
    renderReview();
    return;
  }
  const updated = gradeCard(card, grade, todayISO());
  state.cards = state.cards.map((item) => (item.id === updated.id ? updated : item));
  state.reviewed += 1;
  state.queuePos += 1;
  if (grade === "again") state.queue.push(updated.id);
  save();
  renderCounts();
  renderBank();
  renderReview();
}

function bindEvents() {
  for (const tab of els.tabs) {
    tab.addEventListener("click", () => setView(tab.dataset.view));
  }
  els.readBtn.addEventListener("click", readFromTextarea);
  els.sampleBtn.addEventListener("click", loadSample);
  els.articleInput.addEventListener("input", () => {
    state.draft = els.articleInput.value;
    save();
    if (!els.readerError.hidden) hide(els.readerError);
  });
  els.articleInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      readFromTextarea();
    }
  });
  els.fileBtn.addEventListener("click", () => els.fileInput.click());
  els.fileInput.addEventListener("change", handleFile);
  els.article.addEventListener("click", onArticleClick);
  els.clearArticleBtn.addEventListener("click", clearArticle);
  els.saveWordBtn.addEventListener("click", savePendingWord);
  els.cancelAddBtn.addEventListener("click", closeAddPanel);
  els.cancelAddBtn2.addEventListener("click", closeAddPanel);
  els.meaningInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      savePendingWord();
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !els.addPanel.hidden) {
      event.preventDefault();
      closeAddPanel();
    }
  });
  els.searchInput.addEventListener("input", () => {
    state.search = els.searchInput.value;
    renderBank();
  });
  els.bankList.addEventListener("click", onBankClick);
  els.exportBtn.addEventListener("click", exportCSV);
  els.bankGoRead.addEventListener("click", () => setView("reader"));
  els.reviewGoRead.addEventListener("click", () => setView("reader"));
  els.doneGoBank.addEventListener("click", () => setView("bank"));
  els.revealBtn.addEventListener("click", revealAnswer);
  els.againBtn.addEventListener("click", () => gradeCurrent("again"));
  els.goodBtn.addEventListener("click", () => gradeCurrent("good"));
}

function init() {
  const saved = loadSaved();
  state.cards = saved.cards;
  state.draft = saved.draft;
  els.articleInput.value = saved.draft;
  bindEvents();
  renderCounts();
  renderBank();
  setView("reader", true);
  if (saved.draft.trim()) {
    setStatus(
      els.readerStatus,
      "이전에 붙여넣은 글이 남아 있어요. ‘글로 읽기’를 누르면 이어서 읽을 수 있어요."
    );
  }
}

init();
