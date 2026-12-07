import { CATEGORIES, analyze, cleanText } from "./logic.js";
import { loadState, saveState } from "./store.js";
import { createRulesPanel } from "./rules-panel.js";

const SAMPLE_TEXT = `오늘날 빠르게 변화하는 시대에 AI는 우리의 일하는 방식을 완전히 바꾸어 놓았다. AI를 활용하면 다양한 업무를 매우 효율적으로 처리할 수 있다. 또한 반복적인 일을 줄이고 창의적인 일에 집중할 수 있다는 점에서 시사하는 바가 크다. AI는 이제 ‘game-changer’라는 말로 설명되곤 한다. 따라서 우리는 AI를 주목할 만하다고 말할 수 있다. 결론적으로 AI 활용 능력은 이제 선택이 아니라 필수적이다.`;

const state = loadState();
const editor = document.getElementById("editor");
const charCount = document.getElementById("charCount");
const wordCount = document.getElementById("wordCount");
const scoreValue = document.getElementById("scoreValue");
const scoreGrade = document.getElementById("scoreGrade");
const scoreHint = document.getElementById("scoreHint");
const scoreBar = document.getElementById("scoreBar");
const scoreRing = document.getElementById("scoreRing");
const scoreRingLabel = document.getElementById("scoreRingLabel");
const matchCount = document.getElementById("matchCount");
const uniqueCount = document.getElementById("uniqueCount");
const topCategory = document.getElementById("topCategory");
const enabledCount = document.getElementById("enabledCount");
const categoryToggles = document.getElementById("categoryToggles");
const preview = document.getElementById("preview");
const legend = document.getElementById("legend");
const suggestionSummary = document.getElementById("suggestionSummary");
const suggestionList = document.getElementById("suggestionList");
const suggestionCount = document.getElementById("suggestionCount");
const copyStatus = document.getElementById("copyStatus");
const categoryById = Object.fromEntries(CATEGORIES.map((category) => [category.id, category]));
const RING_LENGTH = 2 * Math.PI * 52;
let lastResult = analyze(state.text, state.rules, state.enabled);

scoreRing.style.strokeDasharray = String(RING_LENGTH);

function persist() {
  saveState(state);
}

function buildLegend() {
  const items = CATEGORIES.map((category) => {
    const item = document.createElement("span");
    item.className = "legend-item";
    item.dataset.category = category.id;
    const dot = document.createElement("span");
    dot.className = "legend-dot";
    item.append(dot, document.createTextNode(category.label));
    return item;
  });
  legend.replaceChildren(...items);
}

function buildCategoryChips() {
  const buttons = CATEGORIES.map((category) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chip";
    button.dataset.category = category.id;
    button.innerHTML = `<span class="chip-dot" aria-hidden="true"></span><span>${category.label}</span>`;
    button.title = category.hint;
    button.addEventListener("click", () => {
      const index = state.enabled.indexOf(category.id);
      if (index === -1) state.enabled.push(category.id);
      else state.enabled.splice(index, 1);
      persist();
      syncCategoryChips();
      updateAnalysis();
    });
    return button;
  });
  categoryToggles.replaceChildren(...buttons);
  syncCategoryChips();
}

function syncCategoryChips() {
  for (const button of categoryToggles.querySelectorAll(".chip")) {
    const on = state.enabled.includes(button.dataset.category);
    button.setAttribute("aria-pressed", String(on));
    button.classList.toggle("is-off", !on);
  }
  enabledCount.textContent = `${state.enabled.length}/${CATEGORIES.length}개 켜짐`;
}

function renderScore(result) {
  const score = result.score;
  scoreValue.textContent = String(score);
  scoreRingLabel.textContent = String(score);
  scoreBar.style.width = `${score}%`;
  scoreBar.dataset.tone = result.grade.tone;
  scoreGrade.textContent = result.grade.label;
  scoreGrade.dataset.tone = result.grade.tone;
  scoreHint.textContent = result.grade.message;
  scoreRing.style.strokeDashoffset = String(RING_LENGTH * (1 - score / 100));
  scoreRing.dataset.tone = result.grade.tone;
  matchCount.textContent = `${result.matches.length}곳`;
  uniqueCount.textContent = `${result.unique}가지`;
  const top = CATEGORIES.map((category) => ({ category, count: result.counts[category.id] || 0 })).sort(
    (a, b) => b.count - a.count,
  )[0];
  topCategory.textContent = top && top.count > 0 ? `${top.category.label} ${top.count}곳` : "-";
  charCount.textContent = `${result.chars.toLocaleString("ko-KR")}자`;
  wordCount.textContent = `${result.words.toLocaleString("ko-KR")}단어`;
}

function renderPreview(result) {
  preview.replaceChildren();
  if (!state.text.trim()) {
    preview.classList.add("empty");
    preview.textContent = "아직 글이 없습니다. 위에 글을 붙여넣거나 ‘예시 넣기’를 눌러 보세요.";
    return;
  }
  preview.classList.remove("empty");
  const fragment = document.createDocumentFragment();
  let cursor = 0;
  for (const match of result.matches) {
    if (match.start > cursor) fragment.append(document.createTextNode(state.text.slice(cursor, match.start)));
    const mark = document.createElement("mark");
    mark.className = "hl";
    mark.dataset.category = match.category;
    mark.textContent = state.text.slice(match.start, match.end);
    const label = categoryById[match.category] ? categoryById[match.category].label : match.category;
    mark.title = `${label} · 제안: ${match.replacement || "삭제"}`;
    fragment.append(mark);
    cursor = match.end;
  }
  if (cursor < state.text.length) fragment.append(document.createTextNode(state.text.slice(cursor)));
  preview.append(fragment);
}

function renderSuggestions(result) {
  suggestionList.replaceChildren();
  if (!state.text.trim()) {
    suggestionSummary.textContent = "아직 검사할 글이 없습니다.";
    suggestionCount.textContent = "";
    return;
  }
  if (!result.matches.length) {
    suggestionSummary.textContent = "문제 표현이 없습니다. 지금 글은 깔끔합니다.";
    suggestionCount.textContent = "0곳";
    return;
  }
  suggestionSummary.textContent = `${result.unique}가지 표현이 ${result.matches.length}곳에서 발견되었습니다. ‘정리본 복사’로 한 번에 바꿀 수 있습니다.`;
  suggestionCount.textContent = `${result.matches.length}곳`;
  const groups = new Map();
  for (const match of result.matches) {
    const key = `${match.category}|${match.phrase.toLocaleLowerCase()}`;
    if (!groups.has(key)) {
      groups.set(key, {
        phrase: match.phrase,
        replacement: match.replacement,
        category: match.category,
        count: 0,
      });
    }
    groups.get(key).count += 1;
  }
  for (const group of groups.values()) {
    const item = document.createElement("li");
    item.className = "suggestion-item";
    const phrase = document.createElement("span");
    phrase.className = "suggestion-phrase";
    phrase.textContent = group.phrase;
    const tag = document.createElement("span");
    tag.className = "tag";
    tag.dataset.category = group.category;
    tag.textContent = categoryById[group.category] ? categoryById[group.category].label : group.category;
    const arrow = document.createElement("span");
    arrow.className = "suggestion-arrow";
    arrow.textContent = "→";
    const replacement = document.createElement("span");
    replacement.className = group.replacement ? "suggestion-repl" : "suggestion-remove";
    replacement.textContent = group.replacement || "삭제";
    const count = document.createElement("span");
    count.className = "suggestion-count";
    count.textContent = group.count > 1 ? `${group.count}회` : "";
    item.append(phrase, tag, arrow, replacement, count);
    suggestionList.append(item);
  }
}

function updateAnalysis() {
  lastResult = analyze(state.text, state.rules, state.enabled);
  renderScore(lastResult);
  renderPreview(lastResult);
  renderSuggestions(lastResult);
}

async function copyToClipboard(text) {
  if (!text.trim()) {
    copyStatus.textContent = "복사할 글이 없습니다. 먼저 글을 입력해 주세요.";
    return;
  }
  let copied = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      copied = true;
    }
  } catch {
    copied = false;
  }
  if (!copied) {
    const helper = document.createElement("textarea");
    helper.value = text;
    helper.setAttribute("readonly", "");
    helper.style.position = "fixed";
    helper.style.top = "0";
    helper.style.left = "-9999px";
    document.body.append(helper);
    helper.focus();
    helper.select();
    try {
      copied = Boolean(document.execCommand && document.execCommand("copy"));
    } catch {
      copied = false;
    }
    helper.remove();
  }
  copyStatus.textContent = copied
    ? "클립보드에 복사했습니다."
    : "복사하지 못했습니다. 글을 직접 선택해 주세요.";
}

function clearCopyStatus() {
  copyStatus.textContent = "";
}

editor.addEventListener("input", () => {
  state.text = editor.value;
  persist();
  clearCopyStatus();
  updateAnalysis();
});

document.getElementById("sampleBtn").addEventListener("click", () => {
  state.text = SAMPLE_TEXT;
  editor.value = SAMPLE_TEXT;
  persist();
  clearCopyStatus();
  updateAnalysis();
  editor.focus();
});

document.getElementById("clearBtn").addEventListener("click", () => {
  state.text = "";
  editor.value = "";
  persist();
  clearCopyStatus();
  updateAnalysis();
  editor.focus();
});

document.getElementById("copyCleanBtn").addEventListener("click", () => {
  copyToClipboard(cleanText(state.text, lastResult.matches));
});

document.getElementById("copyOriginalBtn").addEventListener("click", () => {
  copyToClipboard(state.text);
});

const rulesPanel = createRulesPanel({
  getRules: () => state.rules,
  commitRules: (rules) => {
    state.rules = rules;
    persist();
    updateAnalysis();
  },
});

buildLegend();
buildCategoryChips();
editor.value = state.text;
rulesPanel.refresh();
updateAnalysis();
