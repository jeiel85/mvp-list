import {
  TIERS,
  MEMORY_PREVIEW_MS,
  tierById,
  targetFor,
  cmykToHex,
  deltaEForCmyk,
  scoreFromDeltaE,
  scoreLabel,
  bestScoreForTier,
  isTierUnlocked,
  unlockHint,
  toDateStr,
  formatKoreanDate,
  summarize,
} from "./logic.js";
import { drawRecipeCard } from "./card.js";

const STORAGE_KEY = "chroma-mix-drill:v1";
const CHANNELS = ["c", "m", "y", "k"];

const $ = (id) => document.getElementById(id);
const el = {
  statStreak: $("stat-streak"),
  statBest: $("stat-best"),
  todayLabel: $("today-label"),
  modeBadge: $("mode-badge"),
  tierGroup: $("tier-group"),
  tierHint: $("tier-hint"),
  memoryToggle: $("memory-toggle"),
  modeDesc: $("mode-desc"),
  targetSwatch: $("target-swatch"),
  targetHex: $("target-hex"),
  targetCover: $("target-cover"),
  coverTitle: $("cover-title"),
  coverText: $("cover-text"),
  previewBadge: $("preview-badge"),
  mixSwatch: $("mix-swatch"),
  mixHex: $("mix-hex"),
  primaryBtn: $("primary-btn"),
  phaseMsg: $("phase-msg"),
  resultPanel: $("result-panel"),
  resultScore: $("result-score"),
  resultRating: $("result-rating"),
  resultDelta: $("result-delta"),
  resultSummary: $("result-summary"),
  cardCanvas: $("card-canvas"),
  saveCardBtn: $("save-card-btn"),
  againBtn: $("again-btn"),
  saveMsg: $("save-msg"),
  sumStreak: $("sum-streak"),
  sumBest: $("sum-best"),
  sumAvg: $("sum-avg"),
  sumTotal: $("sum-total"),
  todayBadge: $("today-badge"),
  attemptList: $("attempt-list"),
  historyEmpty: $("history-empty"),
  clearBtn: $("clear-btn"),
};

const sliders = {};
const outputs = {};
for (const ch of CHANNELS) {
  sliders[ch] = $(`slider-${ch}`);
  outputs[ch] = $(`value-${ch}`);
}

function loadAttempts() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : parsed && parsed.attempts;
    if (!Array.isArray(list)) return [];
    return list
      .filter((a) => a && typeof a === "object" && Number.isFinite(a.score) && typeof a.date === "string")
      .slice(0, 100);
  } catch {
    return [];
  }
}

function saveAttempts() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, attempts }));
  } catch {
    // Storage can be unavailable in private modes; the session still works.
  }
}

let attempts = loadAttempts();
let today = toDateStr();

const state = {
  phase: "idle",
  tierId: "basic",
  memory: false,
  target: targetFor("basic", today),
  mix: { c: 0, m: 0, y: 0, k: 0 },
  result: null,
  previewLeft: 0,
  previewTimer: null,
};

const tierButtons = new Map();

function buildTierButtons() {
  for (const tier of TIERS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tier-btn";
    btn.dataset.tier = tier.id;
    const name = document.createElement("span");
    name.className = "tier-name";
    name.textContent = tier.name;
    const set = document.createElement("span");
    set.className = "tier-set";
    set.textContent = tier.setKo;
    const meta = document.createElement("span");
    meta.className = "tier-meta";
    btn.append(name, set, meta);
    btn.addEventListener("click", () => selectTier(tier.id));
    el.tierGroup.append(btn);
    tierButtons.set(tier.id, { btn, meta });
  }
}

function updateTierButtons() {
  for (const tier of TIERS) {
    const ref = tierButtons.get(tier.id);
    if (!ref) continue;
    const unlocked = isTierUnlocked(tier.id, attempts);
    const best = bestScoreForTier(attempts, tier.id);
    ref.btn.disabled = !unlocked;
    ref.btn.setAttribute("aria-pressed", String(tier.id === state.tierId));
    ref.btn.title = tier.desc;
    ref.meta.textContent = unlocked ? (best > 0 ? `최고 ${best}점` : "도전 가능") : "잠김";
  }
}

function clearPreviewTimer() {
  if (state.previewTimer !== null) {
    clearInterval(state.previewTimer);
    state.previewTimer = null;
  }
}

function resetMix() {
  state.mix = { c: 0, m: 0, y: 0, k: 0 };
}

function mixCmyk() {
  return { c: state.mix.c, m: state.mix.m, y: state.mix.y, k: state.mix.k };
}

function selectTier(tierId) {
  if (!isTierUnlocked(tierId, attempts)) return;
  clearPreviewTimer();
  state.tierId = tierId;
  state.phase = "idle";
  state.result = null;
  state.target = targetFor(tierId, today);
  resetMix();
  render();
}

function toggleMemory() {
  clearPreviewTimer();
  state.memory = !state.memory;
  state.phase = "idle";
  state.result = null;
  state.target = targetFor(state.tierId, today);
  resetMix();
  render();
}

function startDrill() {
  clearPreviewTimer();
  today = toDateStr();
  state.target = targetFor(state.tierId, today);
  resetMix();
  state.result = null;
  el.saveMsg.textContent = "";
  if (state.memory) {
    state.phase = "preview";
    state.previewLeft = Math.round(MEMORY_PREVIEW_MS / 1000);
    render();
    state.previewTimer = setInterval(() => {
      state.previewLeft -= 1;
      if (state.previewLeft <= 0) {
        clearPreviewTimer();
        state.phase = "mixing";
      }
      render();
    }, 1000);
  } else {
    state.phase = "mixing";
    render();
  }
}

function submitMix() {
  if (state.phase !== "mixing") return;
  const mine = mixCmyk();
  const target = {
    c: state.target.c,
    m: state.target.m,
    y: state.target.y,
    k: state.target.k,
  };
  const rawDelta = deltaEForCmyk(mine, target);
  const score = scoreFromDeltaE(rawDelta);
  const attempt = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    date: today,
    ts: Date.now(),
    tierId: state.tierId,
    memory: state.memory,
    target: { ...target, hex: cmykToHex(target) },
    mix: { ...mine, hex: cmykToHex(mine) },
    deltaE: Math.round(rawDelta * 100) / 100,
    score,
  };
  attempts = [attempt, ...attempts].slice(0, 100);
  saveAttempts();
  state.phase = "result";
  state.result = attempt;
  render();
  el.resultPanel.focus({ preventScroll: true });
  el.resultPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function renderMixLive() {
  const hex = cmykToHex(state.mix);
  el.mixSwatch.style.backgroundColor = hex;
  el.mixHex.textContent = hex;
  for (const ch of CHANNELS) {
    const value = state.mix[ch];
    sliders[ch].value = String(value);
    sliders[ch].setAttribute("aria-valuetext", `${value}%`);
    outputs[ch].textContent = `${value}%`;
  }
}

function renderCardPreview(attempt) {
  const ctx = el.cardCanvas.getContext("2d");
  if (!ctx) return;
  const tier = tierById(attempt.tierId);
  drawRecipeCard(ctx, {
    dateStr: attempt.date,
    tierName: tier.name,
    setKo: tier.setKo,
    memory: attempt.memory,
    target: attempt.target,
    mix: attempt.mix,
    score: attempt.score,
    deltaE: attempt.deltaE,
    rating: scoreLabel(attempt.score),
  });
}

function renderHistory() {
  const s = summarize(attempts, today);
  el.statStreak.textContent = `${s.streak}일`;
  el.statBest.textContent = `${s.best}점`;
  el.sumStreak.textContent = `${s.streak}일`;
  el.sumBest.textContent = `${s.best}점`;
  el.sumAvg.textContent = `${s.average}점`;
  el.sumTotal.textContent = `${s.total}회`;
  el.todayBadge.classList.toggle("hidden", !s.todayDone);
  el.clearBtn.disabled = attempts.length === 0;

  el.attemptList.textContent = "";
  const hasAny = attempts.length > 0;
  el.historyEmpty.classList.toggle("hidden", hasAny);
  el.attemptList.classList.toggle("hidden", !hasAny);
  if (!hasAny) return;

  for (const a of attempts.slice(0, 12)) {
    const li = document.createElement("li");
    li.className = "attempt-item";

    const swatches = document.createElement("div");
    swatches.className = "attempt-swatches";
    for (const hex of [a.target && a.target.hex, a.mix && a.mix.hex]) {
      const sw = document.createElement("span");
      sw.className = "mini-swatch";
      sw.style.backgroundColor = hex || "#333";
      swatches.append(sw);
    }

    const info = document.createElement("div");
    info.className = "attempt-info";
    const tier = tierById(a.tierId);
    const title = document.createElement("strong");
    title.textContent = `${tier.name} · ${a.memory ? "기억 모드" : "일반 모드"}`;
    const detail = document.createElement("span");
    const dE = Number.isFinite(a.deltaE) ? a.deltaE.toFixed(1) : "-";
    detail.textContent = `${a.date} · ΔE ${dE} · 목표 ${a.target && a.target.hex} · 내 배합 ${a.mix && a.mix.hex}`;
    info.append(title, detail);

    const score = document.createElement("span");
    score.className = "attempt-score";
    score.textContent = `${a.score}점`;

    li.append(swatches, info, score);
    el.attemptList.append(li);
  }
}

function render() {
  const tier = tierById(state.tierId);
  el.todayLabel.textContent = `${formatKoreanDate(today)} · 오늘의 배합`;
  el.modeBadge.textContent = state.memory ? "기억 모드" : "일반 모드";
  updateTierButtons();

  const nextLocked = TIERS.find((t) => !isTierUnlocked(t.id, attempts));
  if (nextLocked) {
    el.tierHint.textContent = `${nextLocked.name} 잠금 · ${unlockHint(nextLocked.id, attempts)}`;
  } else {
    el.tierHint.textContent = "모든 색 세트가 열렸어요. 고급까지 도전해 보세요!";
  }

  el.memoryToggle.setAttribute("aria-pressed", String(state.memory));
  el.modeDesc.textContent = state.memory
    ? "시작하면 3초만 목표 색을 보여주고 숨겨요."
    : "목표 색을 보면서 자유롭게 배합해요.";

  const showTarget =
    state.phase === "result" ||
    state.phase === "preview" ||
    (state.phase === "idle" && !state.memory) ||
    (state.phase === "mixing" && !state.memory);

  el.targetSwatch.style.backgroundColor = state.target.hex;
  el.targetHex.textContent = showTarget ? state.target.hex : "#??????";
  el.targetSwatch.setAttribute(
    "aria-label",
    showTarget ? `목표 색 견본 ${state.target.hex}` : "숨겨진 목표 색 견본"
  );

  el.targetCover.classList.toggle("hidden", showTarget);
  if (!showTarget) {
    if (state.phase === "idle") {
      el.coverTitle.textContent = "기억 모드";
      el.coverText.textContent = "시작을 누르면 3초 동안 목표 색이 보여요.";
    } else {
      el.coverTitle.textContent = "목표 색이 숨겨졌어요";
      el.coverText.textContent = "기억한 색을 슬라이더로 배합해 보세요.";
    }
  }

  const previewing = state.phase === "preview";
  el.previewBadge.classList.toggle("hidden", !previewing);
  if (previewing) el.previewBadge.textContent = `공개 중 · ${Math.max(0, state.previewLeft)}초`;

  renderMixLive();
  const mixing = state.phase === "mixing";
  for (const ch of CHANNELS) sliders[ch].disabled = !mixing;

  if (state.phase === "idle") {
    el.primaryBtn.classList.remove("hidden");
    el.primaryBtn.disabled = false;
    el.primaryBtn.textContent = "배합 시작";
    el.phaseMsg.textContent = state.memory
      ? "기억 모드는 시작 후 3초 동안만 목표 색을 보여줘요."
      : "준비됐다면 배합을 시작하세요. 슬라이더는 시작 후에 움직여요.";
  } else if (state.phase === "preview") {
    el.primaryBtn.classList.remove("hidden");
    el.primaryBtn.disabled = true;
    el.primaryBtn.textContent = `목표 색 미리보는 중… (${Math.max(0, state.previewLeft)}초)`;
    el.phaseMsg.textContent = "지금 목표 색을 눈에 담아 두세요!";
  } else if (state.phase === "mixing") {
    el.primaryBtn.classList.remove("hidden");
    el.primaryBtn.disabled = false;
    el.primaryBtn.textContent = "배합 제출";
    el.phaseMsg.textContent = state.memory
      ? "목표 색이 숨겨졌어요. 기억을 믿고 배합한 뒤 제출하세요."
      : "목표 색과 비슷해질 때까지 슬라이더를 조절하세요.";
  } else {
    el.primaryBtn.classList.add("hidden");
    el.primaryBtn.disabled = true;
    el.phaseMsg.textContent = "";
  }

  const showResult = state.phase === "result" && state.result;
  el.resultPanel.classList.toggle("hidden", !showResult);
  if (showResult) {
    const a = state.result;
    el.resultScore.textContent = String(a.score);
    el.resultRating.textContent = scoreLabel(a.score);
    el.resultDelta.textContent = `지각 색차 ΔE ${a.deltaE.toFixed(2)} · 목표 ${a.target.hex} / 내 배합 ${a.mix.hex}`;
    const tierName = tier.name;
    el.resultSummary.textContent =
      a.score >= 85
        ? `${tierName} ${tier.setKo}를 아주 정확하게 맞췄어요. 이 배합을 레시피 카드로 남겨 보세요.`
        : `목표 ${a.target.hex}, 내 배합 ${a.mix.hex}. ${a.memory ? "기억 모드에서 " : ""}다시 도전하면 더 가까워질 수 있어요.`;
    renderCardPreview(a);
  }

  renderHistory();
}

function clearRecords() {
  if (attempts.length === 0) return;
  const ok = window.confirm("모든 훈련 기록을 지울까요? 되돌릴 수 없어요.");
  if (!ok) return;
  attempts = [];
  saveAttempts();
  clearPreviewTimer();
  state.tierId = "basic";
  state.phase = "idle";
  state.result = null;
  state.target = targetFor("basic", today);
  resetMix();
  el.saveMsg.textContent = "";
  render();
}

function saveCard() {
  if (!state.result) return;
  try {
    const url = el.cardCanvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.href = url;
    link.download = `색감-배합-${state.result.date}-${state.result.score}점.png`;
    document.body.append(link);
    link.click();
    link.remove();
    el.saveMsg.textContent = "레시피 카드를 PNG 파일로 저장했어요.";
  } catch {
    el.saveMsg.textContent = "이미지 저장에 실패했어요. 다시 시도해 주세요.";
  }
}

function init() {
  buildTierButtons();
  el.resultPanel.tabIndex = -1;

  for (const ch of CHANNELS) {
    sliders[ch].addEventListener("input", () => {
      state.mix[ch] = Math.max(0, Math.min(100, Number(sliders[ch].value) || 0));
      renderMixLive();
    });
  }

  el.memoryToggle.addEventListener("click", toggleMemory);
  el.primaryBtn.addEventListener("click", () => {
    if (state.phase === "idle") startDrill();
    else if (state.phase === "mixing") submitMix();
  });
  el.againBtn.addEventListener("click", startDrill);
  el.saveCardBtn.addEventListener("click", saveCard);
  el.clearBtn.addEventListener("click", clearRecords);

  render();
}

init();
