import {
  DEFAULT_WPM,
  MIN_WPM,
  MAX_WPM,
  splitParagraphs,
  estimateScript,
  planAgainstTarget,
  parseTarget,
  validateWpm,
  paceAdvice,
  formatClock,
  formatSeconds,
  buildCueSheet,
  makeCueFilename,
  escapeHtml,
  sanitizeScripts,
  sanitizePresets,
} from "./logic.js";
import { KEYS, getStorage, readJSON, writeJSON } from "./store.js";
import { createSpeech } from "./speech.js";
import { createPrompter } from "./prompter.js";

const SAMPLE = {
  title: "30초 쇼츠 대본 예시",
  target: "30",
  text: `여러분, 30초 안에 끝나는 짧은 영상 잘 만들고 계신가요?

사실 대본이 길어지는 이유는 대부분 한 문장이 너무 길기 때문입니다.
한 문장에 생각을 두 개 이상 넣으면 말할 때 숨이 차고, 시청자는 중간에 나가게 됩니다.

오늘은 이 문장을 세 토막으로 나눠 보겠습니다.
첫째, 결론을 먼저 말합니다.
둘째, 이유를 한 줄로 붙입니다.
셋째, 다음 행동을 딱 한 가지만 요청합니다.

이렇게만 바꿔도 같은 내용이 훨씬 또렷하게 들립니다.
지금 여러분의 대본 첫 문단을 한번 잘라 보세요.`,
};

const $ = (id) => document.getElementById(id);
const els = {
  title: $("scriptTitle"),
  text: $("scriptText"),
  target: $("targetInput"),
  targetHint: $("targetHint"),
  targetError: $("targetError"),
  wpmRange: $("wpmRange"),
  wpmNumber: $("wpmNumber"),
  wpmOut: $("wpmOut"),
  wpmError: $("wpmError"),
  scriptError: $("scriptError"),
  resultBody: $("resultBody"),
  resultBasis: $("resultBasis"),
  savedList: $("savedList"),
  presetList: $("presetList"),
  presetName: $("presetName"),
  speechStatus: $("speechStatus"),
  btnPrompter: $("btnPrompter"),
  btnSpeak: $("btnSpeak"),
  btnSpeakLabel: $("btnSpeakLabel"),
  btnExport: $("btnExport"),
  btnSaveScript: $("btnSaveScript"),
  btnSavePreset: $("btnSavePreset"),
  toast: $("toast"),
};

const storage = getStorage();
const state = {
  title: "",
  script: "",
  wpm: DEFAULT_WPM,
  wpmError: "",
  targetText: "",
  targetSeconds: null,
  targetError: "",
  scripts: [],
  presets: [],
  scrollSpeed: 40,
  fontSize: 36,
};

let toastTimer = 0;

function showToast(message) {
  if (!els.toast) return;
  window.clearTimeout(toastTimer);
  els.toast.textContent = message;
  els.toast.hidden = false;
  toastTimer = window.setTimeout(() => {
    els.toast.hidden = true;
  }, 2600);
}

function makeId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function targetInputValue(seconds) {
  if (!seconds) return "";
  return seconds >= 3600 ? "60:00" : formatClock(seconds);
}

function formatSavedAt(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())} ${pad(date.getHours())}:${pad(
    date.getMinutes()
  )}`;
}

const speech = createSpeech({
  onStateChange: (active) => {
    els.btnSpeak.setAttribute("aria-pressed", active ? "true" : "false");
    els.btnSpeakLabel.textContent = active ? "읽어주기 중지" : "읽어주기 미리듣기";
  },
  onMessage: (message) => {
    els.speechStatus.textContent = message;
  },
});

const prompter = createPrompter({
  onSettings: (settings) => {
    if (Number.isFinite(settings.scrollSpeed)) state.scrollSpeed = settings.scrollSpeed;
    if (Number.isFinite(settings.fontSize)) state.fontSize = settings.fontSize;
    saveDraft();
  },
});

function saveDraft() {
  return writeJSON(storage, KEYS.draft, {
    title: state.title,
    script: state.script,
    wpm: state.wpm,
    targetText: state.targetText,
    scrollSpeed: state.scrollSpeed,
    fontSize: state.fontSize,
  });
}

function currentEstimate() {
  return estimateScript(state.script, state.wpm);
}

function setScriptError(message) {
  els.scriptError.textContent = message || "";
  els.scriptError.hidden = !message;
  els.text.classList.toggle("is-invalid", Boolean(message));
  if (message) els.text.setAttribute("aria-invalid", "true");
  else els.text.removeAttribute("aria-invalid");
}

function updateTarget() {
  const parsed = parseTarget(state.targetText);
  if (!parsed.ok) {
    state.targetSeconds = null;
    state.targetError = parsed.error;
  } else {
    state.targetSeconds = parsed.seconds;
    state.targetError = "";
  }
  els.target.classList.toggle("is-invalid", Boolean(state.targetError));
  if (state.targetError) els.target.setAttribute("aria-invalid", "true");
  else els.target.removeAttribute("aria-invalid");
  els.targetError.textContent = state.targetError;
  els.targetError.hidden = !state.targetError;
  els.targetHint.textContent =
    parsed.ok && parsed.seconds
      ? `= ${formatClock(parsed.seconds)} (${parsed.seconds}초). 비워 두면 목표 없이 계산해요.`
      : "비워 두면 목표 없이 예상 시간만 계산합니다.";
}

function showWpmError(message) {
  state.wpmError = message || "";
  els.wpmError.textContent = state.wpmError;
  els.wpmError.hidden = !state.wpmError;
  els.wpmNumber.classList.toggle("is-invalid", Boolean(state.wpmError));
  if (state.wpmError) els.wpmNumber.setAttribute("aria-invalid", "true");
  else els.wpmNumber.removeAttribute("aria-invalid");
}

function setWpm(value) {
  state.wpm = value;
  els.wpmRange.value = String(Math.min(MAX_WPM, Math.max(MIN_WPM, value)));
  els.wpmNumber.value = String(value);
  els.wpmOut.textContent = `${value}어절/분`;
  showWpmError("");
}

function syncActionButtons() {
  const usable = currentEstimate().totalWords > 0;
  els.btnPrompter.disabled = !usable;
  els.btnExport.disabled = !usable;
  els.btnSpeak.disabled = !usable;
  if (!usable && speech.isSpeaking()) speech.stop(true);
}

function afterEditorChange() {
  if (speech.isSpeaking()) {
    speech.stop(true);
    els.speechStatus.textContent = "";
  }
  saveDraft();
  renderResults();
  syncActionButtons();
}

function renderResults() {
  const estimate = currentEstimate();
  els.resultBasis.textContent = estimate.totalWords > 0 ? `분당 ${state.wpm}어절 기준 · 어절은 띄어쓰기로 구분` : "";

  if (estimate.totalWords === 0) {
    const hasText = state.script.trim().length > 0;
    const title = hasText ? "읽을 수 있는 어절을 찾지 못했어요" : "아직 대본이 없어요";
    const message = hasText
      ? "글자와 숫자로 된 단어가 있어야 시간을 계산할 수 있어요. 대본을 확인해 주세요."
      : "대본을 붙여넣으면 예상 읽기 시간과 문단별 길이를 바로 계산해 드려요. 목표 길이를 넣으면 필요한 말 속도도 알려드려요.";
    els.resultBody.innerHTML = `
      <div class="empty">
        <span class="empty-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2"/></svg>
        </span>
        <h3>${title}</h3>
        <p>${message}</p>
        ${hasText ? "" : '<button id="btnSample" class="btn" type="button">예시 대본 불러오기</button>'}
      </div>`;
    const sampleButton = els.resultBody.querySelector("#btnSample");
    if (sampleButton) sampleButton.addEventListener("click", loadSample);
    return;
  }

  const target = state.targetSeconds;
  const plan = target ? planAgainstTarget(estimate, target) : null;
  const flagged = new Set(plan ? plan.flagged : []);
  const longest = estimate.paragraphs.reduce((max, p) => Math.max(max, p.seconds), 0);
  let heroSub = "현재 말 속도 기준 예상 시간이에요";
  if (state.targetError) heroSub = "목표 길이를 확인해 주세요";
  else if (plan) {
    heroSub = plan.fits
      ? `목표 ${formatClock(target)}보다 ${formatSeconds(plan.spareSeconds)} 짧아요`
      : `목표 ${formatClock(target)}보다 ${formatSeconds(plan.overSeconds)} 길어요`;
  }

  let banners = "";
  if (state.wpmError) {
    banners += `<div class="banner info">말 속도 입력을 확인해 주세요. 아래 결과는 마지막으로 유효한 분당 ${state.wpm}어절 기준이에요.</div>`;
  }
  if (state.targetError) {
    banners += `<div class="banner info">목표 길이를 확인해 주세요. 아래는 목표 없이 계산한 예상 시간이에요.</div>`;
  } else if (plan) {
    const advice = paceAdvice(plan.requiredWpm);
    if (plan.fits) {
      banners += `<div class="banner ok"><strong>목표 안에 들어와요.</strong> ${formatClock(target)} 목표보다 ${formatSeconds(
        plan.spareSeconds
      )} 짧아요. 필요 말 속도는 분당 <strong>${Math.round(plan.requiredWpm)}어절</strong>이에요. ${escapeHtml(advice.label)}</div>`;
    } else {
      banners += `<div class="banner warn"><strong>목표보다 ${formatSeconds(
        plan.overSeconds
      )} 길어요.</strong> 분당 <strong>${Math.round(plan.requiredWpm)}어절</strong>로 말하거나 대본을 <strong>${
        plan.wordsToCut
      }어절</strong> 줄여 보세요. ${escapeHtml(advice.label)}</div>`;
      banners += `<div class="banner warn">목표 시간을 ${estimate.paragraphs.length}문단에 똑같이 나누면 문단당 ${formatSeconds(
        plan.equalShareSeconds
      )}예요. 이보다 긴 문단을 <strong>길이 주의</strong>로 표시했어요.</div>`;
    }
  } else {
    banners += `<div class="banner info">목표 길이를 입력하면 필요한 말 속도와 목표를 넘는 문단을 바로 알려드려요.</div>`;
  }

  const items = estimate.paragraphs
    .map(
      (p) => `
      <li class="para${flagged.has(p.index) ? " is-flag" : ""}">
        <div class="para-head">
          <span class="para-no">문단 ${p.index + 1}</span>
          <span class="para-time">${formatClock(p.start)} – ${formatClock(p.end)}</span>
          <span class="para-meta">${formatSeconds(p.seconds)} · ${p.words}어절</span>
          ${flagged.has(p.index) ? '<span class="badge warn">길이 주의</span>' : ""}
        </div>
        <p class="para-text">${escapeHtml(p.text)}</p>
      </li>`
    )
    .join("");

  const timelineNote = flagged.size
    ? `${flagged.size}개 문단이 균등 배분보다 길어요`
    : `${estimate.paragraphs.length}개 문단 · 합계 ${formatSeconds(estimate.totalSeconds)}`;

  els.resultBody.innerHTML = `
    <div class="stats">
      <div class="stat stat--hero">
        <div class="stat-label">예상 총 길이</div>
        <div class="stat-value">${formatClock(estimate.totalSeconds)}</div>
        <div class="stat-sub">${heroSub} · 정확히 ${formatSeconds(estimate.totalSeconds)}</div>
      </div>
      <div class="stat">
        <div class="stat-label">어절 수</div>
        <div class="stat-value">${estimate.totalWords}</div>
        <div class="stat-sub">공백 제외 ${estimate.totalChars}자</div>
      </div>
      <div class="stat">
        <div class="stat-label">문단 수</div>
        <div class="stat-value">${estimate.paragraphs.length}</div>
        <div class="stat-sub">가장 긴 문단 ${formatSeconds(longest)}</div>
      </div>
      <div class="stat">
        <div class="stat-label">필요 말 속도</div>
        <div class="stat-value">${plan ? Math.round(plan.requiredWpm) : "—"}</div>
        <div class="stat-sub">${plan ? "어절/분 필요" : "목표를 입력해 주세요"}</div>
      </div>
    </div>
    <div class="banners">${banners}</div>
    <h3 class="timeline-title">문단별 타임라인 <span>${timelineNote}</span></h3>
    <ol class="para-list">${items}</ol>`;
}

function renderSaved() {
  if (!state.scripts.length) {
    els.savedList.innerHTML =
      '<p class="empty-small">아직 저장한 대본이 없어요. 위에서 대본을 쓰고 <strong>이 대본 저장하기</strong>를 누르면 여기에 쌓입니다.</p>';
    return;
  }
  els.savedList.innerHTML = `<div class="item-list">${state.scripts
    .map((item) => {
      const estimate = estimateScript(item.text, item.wpm);
      const targetLabel = item.targetSeconds ? `목표 ${formatClock(item.targetSeconds)}` : "목표 없음";
      const dateLabel = formatSavedAt(item.savedAt);
      return `<article class="list-item">
        <div class="list-main">
          <h3 class="list-title">${escapeHtml(item.title)}</h3>
          <p class="list-meta"><span>${formatClock(estimate.totalSeconds)}</span><span>${estimate.totalWords}어절</span><span>${
        item.wpm
      }어절/분</span><span>${targetLabel}</span>${dateLabel ? `<span>${escapeHtml(dateLabel)}</span>` : ""}</p>
        </div>
        <div class="list-actions">
          <button class="btn small" type="button" data-action="load" data-id="${escapeHtml(item.id)}">불러오기</button>
          <button class="btn small danger-ghost" type="button" data-action="delete" data-id="${escapeHtml(
            item.id
          )}">삭제</button>
        </div>
      </article>`;
    })
    .join("")}</div>`;
}

function renderPresets() {
  if (!state.presets.length) {
    els.presetList.innerHTML =
      '<p class="empty-small">아직 프리셋이 없어요. 말 속도와 목표 길이를 정한 뒤 <strong>현재 설정 저장</strong>을 눌러 보세요.</p>';
    return;
  }
  els.presetList.innerHTML = `<div class="item-list">${state.presets
    .map(
      (preset) => `<article class="list-item">
        <div class="list-main">
          <h3 class="list-title">${escapeHtml(preset.name)}</h3>
          <p class="list-meta"><span>${preset.wpm}어절/분</span><span>${
        preset.targetSeconds ? `목표 ${formatClock(preset.targetSeconds)}` : "목표 없음"
      }</span></p>
        </div>
        <div class="list-actions">
          <button class="btn small" type="button" data-action="apply" data-id="${escapeHtml(preset.id)}">적용</button>
          <button class="btn small danger-ghost" type="button" data-action="delete" data-id="${escapeHtml(
            preset.id
          )}">삭제</button>
        </div>
      </article>`
    )
    .join("")}</div>`;
}

function loadSample() {
  state.title = SAMPLE.title;
  state.script = SAMPLE.text;
  state.targetText = SAMPLE.target;
  els.title.value = state.title;
  els.text.value = state.script;
  els.target.value = state.targetText;
  els.text.scrollTop = 0;
  setScriptError("");
  setWpm(DEFAULT_WPM);
  updateTarget();
  afterEditorChange();
  showToast("예시 대본을 불러왔어요. 자유롭게 고쳐 보세요.");
}

function loadSavedScript(item) {
  if (speech.isSpeaking()) speech.stop(true);
  state.title = item.title;
  state.script = item.text;
  state.targetText = targetInputValue(item.targetSeconds);
  els.title.value = state.title;
  els.text.value = state.script;
  els.target.value = state.targetText;
  els.text.scrollTop = 0;
  setScriptError("");
  setWpm(item.wpm);
  updateTarget();
  els.speechStatus.textContent = "";
  afterEditorChange();
  window.scrollTo(0, 0);
  showToast(`"${item.title}" 대본을 불러왔어요.`);
}

function deleteSavedScript(item) {
  state.scripts = state.scripts.filter((entry) => entry.id !== item.id);
  const ok = writeJSON(storage, KEYS.scripts, state.scripts);
  renderSaved();
  showToast(ok ? `"${item.title}" 대본을 삭제했어요.` : "이번 화면에서만 삭제됐어요. 저장 공간을 확인해 주세요.");
}

function handleSaveScript() {
  if (!state.script.trim()) {
    setScriptError("대본 내용을 입력한 뒤 저장해 주세요.");
    els.text.focus();
    return;
  }
  setScriptError("");
  const hadTitle = state.title.trim().length > 0;
  const title = (state.title.trim() || "제목 없는 대본").slice(0, 80);
  const item = {
    id: makeId("s"),
    title,
    text: state.script,
    wpm: state.wpm,
    targetSeconds: state.targetSeconds,
    savedAt: new Date().toISOString(),
  };
  state.scripts = [
    item,
    ...state.scripts.filter((entry) => !(entry.title === title && entry.text === state.script)),
  ].slice(0, 30);
  const ok = writeJSON(storage, KEYS.scripts, state.scripts);
  renderSaved();
  if (!ok) showToast("저장 공간을 사용할 수 없어요. 브라우저 설정을 확인해 주세요.");
  else if (hadTitle) showToast(`"${title}" 대본을 저장했어요.`);
  else showToast(`제목이 없어 "${title}"(으)로 저장했어요.`);
}

function applyPreset(preset) {
  if (speech.isSpeaking()) speech.stop(true);
  setWpm(preset.wpm);
  state.targetText = targetInputValue(preset.targetSeconds);
  els.target.value = state.targetText;
  updateTarget();
  els.speechStatus.textContent = "";
  afterEditorChange();
  showToast(`"${preset.name}" 프리셋을 적용했어요.`);
}

function deletePreset(preset) {
  state.presets = state.presets.filter((entry) => entry.id !== preset.id);
  const ok = writeJSON(storage, KEYS.presets, state.presets);
  renderPresets();
  showToast(ok ? `"${preset.name}" 프리셋을 삭제했어요.` : "이번 화면에서만 삭제됐어요. 저장 공간을 확인해 주세요.");
}

function handleSavePreset() {
  if (!parseTarget(state.targetText).ok) {
    els.target.focus();
    showToast("목표 길이를 먼저 올바르게 입력해 주세요.");
    return;
  }
  if (state.wpmError) {
    els.wpmNumber.focus();
    showToast("말 속도를 먼저 올바르게 입력해 주세요.");
    return;
  }
  const target = state.targetSeconds;
  const defaultName = `${state.wpm}어절/분 · ${target ? formatClock(target) : "목표 없음"}`;
  const name = (els.presetName.value.trim() || defaultName).slice(0, 40);
  const preset = { id: makeId("p"), name, wpm: state.wpm, targetSeconds: target };
  state.presets = [preset, ...state.presets.filter((entry) => entry.name !== name)].slice(0, 20);
  const ok = writeJSON(storage, KEYS.presets, state.presets);
  els.presetName.value = "";
  renderPresets();
  showToast(ok ? `"${name}" 프리셋을 저장했어요.` : "이번 화면에서만 저장됐어요. 저장 공간을 확인해 주세요.");
}

function handleExport() {
  const estimate = currentEstimate();
  if (estimate.totalWords === 0) {
    showToast("내보낼 대본을 먼저 입력해 주세요.");
    return;
  }
  const title = state.title.trim() || "제목 없는 대본";
  const content = buildCueSheet({
    title,
    script: state.script,
    wpm: state.wpm,
    targetSeconds: state.targetSeconds,
  });
  try {
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = makeCueFilename(title);
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast("타임코드가 담긴 큐시트를 텍스트 파일로 내보냈어요.");
  } catch {
    showToast("파일을 만들지 못했어요. 브라우저를 새로고침한 뒤 다시 시도해 주세요.");
  }
}

function handleSpeak() {
  speech.toggle(splitParagraphs(state.script).join("\n\n"), state.wpm);
}

function handleOpenPrompter() {
  const estimate = currentEstimate();
  if (estimate.totalWords === 0) {
    showToast("대본을 먼저 입력해 주세요.");
    return;
  }
  if (speech.isSpeaking()) speech.stop(true);
  els.speechStatus.textContent = "";
  prompter.open({
    paragraphs: estimate.paragraphs,
    targetSeconds: state.targetSeconds,
    scrollSpeed: state.scrollSpeed,
    fontSize: state.fontSize,
  });
}

function bindEvents() {
  els.title.addEventListener("input", () => {
    state.title = els.title.value.slice(0, 80);
    saveDraft();
  });
  els.text.addEventListener("input", () => {
    state.script = els.text.value;
    if (state.script.trim()) setScriptError("");
    afterEditorChange();
  });
  els.target.addEventListener("input", () => {
    state.targetText = els.target.value.slice(0, 6);
    updateTarget();
    afterEditorChange();
  });
  els.wpmRange.addEventListener("input", () => {
    const value = Number(els.wpmRange.value);
    if (!Number.isFinite(value)) return;
    state.wpm = value;
    els.wpmNumber.value = String(value);
    els.wpmOut.textContent = `${value}어절/분`;
    showWpmError("");
    afterEditorChange();
  });
  els.wpmNumber.addEventListener("input", () => {
    const check = validateWpm(els.wpmNumber.value);
    if (check.ok) {
      state.wpm = check.wpm;
      els.wpmRange.value = String(check.wpm);
      els.wpmOut.textContent = `${check.wpm}어절/분`;
      showWpmError("");
    } else {
      showWpmError(check.error);
    }
    afterEditorChange();
  });
  els.btnPrompter.addEventListener("click", handleOpenPrompter);
  els.btnSpeak.addEventListener("click", handleSpeak);
  els.btnExport.addEventListener("click", handleExport);
  els.btnSaveScript.addEventListener("click", handleSaveScript);
  els.btnSavePreset.addEventListener("click", handleSavePreset);

  els.savedList.addEventListener("click", (event) => {
    const button = event.target.closest ? event.target.closest("button[data-action]") : null;
    if (!button) return;
    const item = state.scripts.find((entry) => entry.id === button.dataset.id);
    if (!item) return;
    if (button.dataset.action === "load") loadSavedScript(item);
    else if (button.dataset.action === "delete") deleteSavedScript(item);
  });

  els.presetList.addEventListener("click", (event) => {
    const button = event.target.closest ? event.target.closest("button[data-action]") : null;
    if (!button) return;
    const preset = state.presets.find((entry) => entry.id === button.dataset.id);
    if (!preset) return;
    if (button.dataset.action === "apply") applyPreset(preset);
    else if (button.dataset.action === "delete") deletePreset(preset);
  });
}

function init() {
  const draft = readJSON(storage, KEYS.draft, null);
  if (draft && typeof draft === "object") {
    if (typeof draft.title === "string") state.title = draft.title.slice(0, 80);
    if (typeof draft.script === "string") state.script = draft.script;
    if (typeof draft.targetText === "string") state.targetText = draft.targetText.slice(0, 6);
    const draftWpm = validateWpm(draft.wpm);
    if (draftWpm.ok) state.wpm = draftWpm.wpm;
    const speed = Number(draft.scrollSpeed);
    if (Number.isFinite(speed)) state.scrollSpeed = Math.min(160, Math.max(10, Math.round(speed)));
    const size = Number(draft.fontSize);
    if (Number.isFinite(size)) state.fontSize = Math.min(72, Math.max(24, Math.round(size)));
  }
  state.scripts = sanitizeScripts(readJSON(storage, KEYS.scripts, []));
  state.presets = sanitizePresets(readJSON(storage, KEYS.presets, []));

  els.title.value = state.title;
  els.text.value = state.script;
  els.target.value = state.targetText;
  setWpm(state.wpm);
  updateTarget();
  renderSaved();
  renderPresets();
  renderResults();
  syncActionButtons();
  bindEvents();
  if (!storage) showToast("이 브라우저에서는 저장 공간을 쓸 수 없어요. 이번 화면에서만 유지됩니다.");
}

init();
