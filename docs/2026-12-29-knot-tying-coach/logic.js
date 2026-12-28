import { KNOTS } from "./knots.js";
import { DIAGRAMS } from "./diagrams.js";

export { KNOTS };

export const STORAGE_KEY = "knot-coach-progress-v1";
export const QUIZ_LIMIT_SEC = 90;
export const PASS_PERCENT = 60;

export const CATEGORIES = [
  { id: "all", label: "전체" },
  { id: "stopper", label: "끝 고정" },
  { id: "loop", label: "고정 고리" },
  { id: "join", label: "밧줄 잇기" },
  { id: "hitch", label: "기둥·고리 묶기" },
  { id: "tension", label: "장력 조절" },
];

const DIFFICULTY_LABELS = ["", "쉬움", "보통", "어려움"];

export function categoryLabel(categoryId) {
  const found = CATEGORIES.find((c) => c.id === categoryId);
  return found ? found.label : categoryId;
}

export function difficultyLabel(level) {
  return DIFFICULTY_LABELS[level] || "보통";
}

export function getKnot(knotId) {
  return KNOTS.find((knot) => knot.id === knotId) || null;
}

export function filterKnots({ category = "all", query = "" } = {}) {
  const needle = String(query).trim().toLowerCase();
  return KNOTS.filter((knot) => {
    if (category !== "all" && knot.category !== category) return false;
    if (!needle) return true;
    const haystack = [knot.name, knot.en, knot.tagline, knot.when, categoryLabel(knot.category)]
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle);
  });
}

export const SCENARIOS = [
  {
    id: "join-same",
    icon: "link",
    text: "같은 굵기의 밧줄 두 개를 이어야 해요",
    primary: "square",
    reason: "같은 굵기라면 평매듭이 가장 빠르고 기억하기 쉽습니다. 짐 묶기처럼 가벼운 용도에 쓰세요.",
    alternates: [{ id: "fishermans", reason: "하중이 조금 더 걸린다면 고기잡이 매듭이 안전합니다." }],
    warning: "평매듭은 하중이 걸리면 풀릴 수 있어 구조·등반용으로는 쓰지 않습니다.",
  },
  {
    id: "join-diff",
    icon: "link",
    text: "굵기가 다른 두 밧줄을 이어야 해요",
    primary: "sheetbend",
    reason: "굵은 밧줄을 U자로 접어 기준을 만들고 가는 밧줄로 감싸는 맞매듭이 잘 풀리지 않습니다.",
    alternates: [{ id: "fishermans", reason: "두 밧줄 굵기가 비슷하고 하중이 크다면 고기잡이 매듭도 좋습니다." }],
    warning: "두 밧줄의 끝이 서로 같은 쪽으로 나와야 올바르게 묶인 것입니다.",
  },
  {
    id: "join-strong",
    icon: "link",
    text: "미끄러운 밧줄을 단단히 이어 하중을 걸 거예요",
    primary: "fishermans",
    reason: "고기잡이 매듭은 두 개의 옭매듭이 서로를 조여 미끄러운 로프에서도 잘 버팁니다.",
    alternates: [{ id: "sheetbend", reason: "굵기가 많이 다르면 맞매듭이 더 적합합니다." }],
    warning: "한 번 조이면 풀기 어렵습니다. 자주 풀어야 하는 밧줄에는 맞지 않습니다.",
  },
  {
    id: "post-quick",
    icon: "post",
    text: "나무나 기둥에 밧줄을 빠르게 묶고 싶어요",
    primary: "clove",
    reason: "나무매듭은 두 바퀴 감아 끼우기만 하면 되어 빠르고, 높이 조절도 쉽습니다.",
    alternates: [{ id: "roundturn", reason: "하중이 계속 걸린다면 두 번 감고 반매듭 두 번이 더 안전합니다." }],
    warning: "하중 방향이 자주 바뀌면 풀릴 수 있으니 끝에 반매듭을 더하세요.",
  },
  {
    id: "post-heavy",
    icon: "ring",
    text: "고리나 기둥에 묶고 세게 당겨도 풀리지 않아야 해요",
    primary: "roundturn",
    reason: "두 바퀴 감아 마찰을 만들고 반매듭 두 개로 잠그므로 하중이 걸려도 잘 버팁니다.",
    alternates: [{ id: "clove", reason: "가볍고 임시로 묶을 때는 나무매듭이 빠릅니다." }],
    warning: "감김 두 바퀴가 느슨하면 하중이 반매듭에만 걸립니다. 반매듭을 단단히 조이세요.",
  },
  {
    id: "boat",
    icon: "boat",
    text: "보트를 부두의 클리트에 고정해야 해요",
    primary: "cleat",
    reason: "클리트 매듭은 8자로 교차시켜 감고 끝을 꼬아 잠가 단단하면서도 빨리 풀 수 있습니다.",
    alternates: [{ id: "roundturn", reason: "클리트가 없는 고리라면 두 번 감고 반매듭 두 번을 쓰세요." }],
    warning: "감김을 너무 많이 하면 풀기 어려워집니다. 두세 번 감고 끝을 꼬아 잠그세요.",
  },
  {
    id: "loop-body",
    icon: "loop",
    text: "몸통이나 나무에 풀리지 않는 고리를 만들어야 해요",
    primary: "bowline",
    reason: "보라인 매듭은 하중이 걸려도 고리 크기가 유지되고, 하중을 풀면 쉽게 풀립니다.",
    alternates: [{ id: "figure8loop", reason: "등반처럼 높은 신뢰가 필요한 상황에서는 8자 고리 매듭이 더 확실합니다." }],
    warning: "조인 뒤 작은 고리와 밧줄 끝이 제자리에 있는지 반드시 확인하세요.",
  },
  {
    id: "loop-mid",
    icon: "loop",
    text: "밧줄 중간에 고리를 만들어야 해요",
    primary: "butterfly",
    reason: "나비 매듭은 밧줄 중간에 세 방향으로 하중을 나누는 고리를 만듭니다.",
    alternates: [],
    warning: "세 갈래가 고르게 조였는지 확인하세요. 비틀리면 하중이 한쪽에만 걸립니다.",
  },
  {
    id: "loop-end",
    icon: "loop",
    text: "밧줄 끝에 아주 튼튼한 고리가 필요해요",
    primary: "figure8loop",
    reason: "8자 고리 매듭은 두 겹으로 8자를 만들어 하중이 걸려도 풀리지 않고 비교적 잘 풀립니다.",
    alternates: [{ id: "bowline", reason: "빨리 풀어야 한다면 보라인 매듭이 편합니다." }],
    warning: "매듭 뒤 남는 끝이 충분한지, 8자 모양이 두 겹으로 정확한지 점검하세요.",
  },
  {
    id: "stopper",
    icon: "stopper",
    text: "밧줄 끝이 풀리지 않게 막아야 해요",
    primary: "figure8",
    reason: "8자 매듭은 옭매듭보다 덜 뭉개져서 조인 뒤에도 풀기 쉽습니다.",
    alternates: [{ id: "overhand", reason: "아주 짧은 끈이나 임시 고정에는 옭매듭으로 충분합니다." }],
    warning: "끝막이 매듭은 밧줄 끝이 빠지는 것만 막습니다. 하중용 고리로 쓰지 마세요.",
  },
  {
    id: "guyline",
    icon: "tension",
    text: "텐트 줄의 장력을 조절해야 해요",
    primary: "tautline",
    reason: "당김매듭은 몸통을 감싸 미끄러지므로 매듭을 밀고 당겨 줄의 장력을 조절할 수 있습니다.",
    alternates: [],
    warning: "매끄러운 로프에서는 잘 미끄러질 수 있습니다. 거친 로프나 텐트 줄에 쓰세요.",
  },
];

export function recommend(scenarioId) {
  const scenario = SCENARIOS.find((s) => s.id === scenarioId);
  if (!scenario) return null;
  const primaryKnot = getKnot(scenario.primary);
  const alternates = scenario.alternates
    .map((alt) => ({ knot: getKnot(alt.id), reason: alt.reason }))
    .filter((alt) => alt.knot);
  if (!primaryKnot) return null;
  return { scenario, primaryKnot, alternates };
}

export function shuffle(items, rng = Math.random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function buildQuiz(knotId, rng = Math.random) {
  const knot = getKnot(knotId);
  if (!knot) return null;
  const items = shuffle(
    knot.steps.map((step, stepIndex) => ({ stepIndex, title: step.title, text: step.text })),
    rng,
  );
  return {
    knotId,
    items,
    answerKey: knot.steps.map((_, stepIndex) => stepIndex),
  };
}

export function pickQuizKnot(rng = Math.random, candidates = KNOTS) {
  if (!candidates.length) return null;
  return candidates[Math.floor(rng() * candidates.length)];
}

export function nextExpected(quiz, placed) {
  if (!quiz) return -1;
  return quiz.answerKey[placed.length] ?? -1;
}

export function isQuizComplete(quiz, placed) {
  return Boolean(quiz) && placed.length === quiz.answerKey.length;
}

export function formatTime(totalSeconds) {
  const safe = Math.max(0, Math.round(Number(totalSeconds) || 0));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function scoreQuiz({ stepCount, elapsedSec, mistakes = 0, limitSec = QUIZ_LIMIT_SEC, completed = true }) {
  if (!completed || !stepCount) {
    return { points: 0, percent: 0, stars: 0, passed: false };
  }
  const overLimit = Math.max(0, Math.ceil(elapsedSec) - limitSec);
  const raw = 1000 - mistakes * 80 - Math.max(0, Math.ceil(elapsedSec)) * 5 - overLimit * 5;
  const points = Math.max(0, Math.min(1000, Math.round(raw)));
  const percent = Math.round(points / 10);
  const stars = percent >= 90 ? 3 : percent >= 70 ? 2 : percent >= 50 ? 1 : 0;
  return { points, percent, stars, passed: percent >= PASS_PERCENT };
}

export function emptyProgress() {
  return { version: 1, mastered: {}, quiz: {}, lastKnotId: null };
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function parseProgress(raw) {
  const base = emptyProgress();
  if (typeof raw !== "string" || !raw.trim()) return base;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return base;
  }
  if (!isObject(data)) return base;
  const mastered = {};
  if (isObject(data.mastered)) {
    for (const knot of KNOTS) {
      if (data.mastered[knot.id] === true) mastered[knot.id] = true;
    }
  }
  const quiz = {};
  if (isObject(data.quiz)) {
    for (const knot of KNOTS) {
      const entry = data.quiz[knot.id];
      if (!isObject(entry)) continue;
      const bestScore = Number(entry.bestScore);
      const bestTime = Number(entry.bestTime);
      const attempts = Number(entry.attempts);
      quiz[knot.id] = {
        attempts: Number.isFinite(attempts) && attempts > 0 ? Math.floor(attempts) : 0,
        bestScore: Number.isFinite(bestScore) && bestScore > 0 ? Math.min(1000, Math.round(bestScore)) : 0,
        bestTime: Number.isFinite(bestTime) && bestTime > 0 ? Math.round(bestTime) : 0,
        passedOnce: entry.passedOnce === true,
        lastAt: typeof entry.lastAt === "string" ? entry.lastAt : "",
      };
    }
  }
  const lastKnotId = getKnot(data.lastKnotId) ? data.lastKnotId : null;
  return { version: 1, mastered, quiz, lastKnotId };
}

export function serializeProgress(progress) {
  return JSON.stringify(progress);
}

export function loadProgress(storage) {
  if (!storage || typeof storage.getItem !== "function") return emptyProgress();
  try {
    return parseProgress(storage.getItem(STORAGE_KEY));
  } catch {
    return emptyProgress();
  }
}

export function saveProgress(storage, progress) {
  if (!storage || typeof storage.setItem !== "function") return false;
  try {
    storage.setItem(STORAGE_KEY, serializeProgress(progress));
    return true;
  } catch {
    return false;
  }
}

export function isMastered(progress, knotId) {
  return Boolean(progress && progress.mastered && progress.mastered[knotId] === true);
}

export function toggleMastery(progress, knotId, value) {
  if (!getKnot(knotId)) return progress;
  const next = {
    ...progress,
    mastered: { ...(progress.mastered || {}) },
  };
  const shouldMaster = typeof value === "boolean" ? value : !next.mastered[knotId];
  if (shouldMaster) next.mastered[knotId] = true;
  else delete next.mastered[knotId];
  return next;
}

export function recordQuizResult(progress, knotId, result) {
  if (!getKnot(knotId) || !result) return progress;
  const prevEntry = (progress.quiz && progress.quiz[knotId]) || {
    attempts: 0,
    bestScore: 0,
    bestTime: 0,
    passedOnce: false,
    lastAt: "",
  };
  const score = Math.max(0, Math.min(1000, Math.round(Number(result.points) || 0)));
  const elapsed = Math.max(0, Math.round(Number(result.elapsedSec) || 0));
  const entry = {
    attempts: prevEntry.attempts + 1,
    bestScore: Math.max(prevEntry.bestScore, score),
    bestTime:
      result.passed && elapsed > 0
        ? prevEntry.bestTime > 0
          ? Math.min(prevEntry.bestTime, elapsed)
          : elapsed
        : prevEntry.bestTime,
    passedOnce: prevEntry.passedOnce || Boolean(result.passed),
    lastAt: typeof result.at === "string" ? result.at : "",
  };
  const next = {
    ...progress,
    quiz: { ...(progress.quiz || {}), [knotId]: entry },
  };
  if (result.passed) return toggleMastery(next, knotId, true);
  return next;
}

export function setLastKnot(progress, knotId) {
  if (!getKnot(knotId)) return progress;
  return { ...progress, lastKnotId: knotId };
}

export function masteredKnots(progress) {
  return KNOTS.filter((knot) => isMastered(progress, knot.id));
}

export function progressSummary(progress) {
  const masteredCount = masteredKnots(progress).length;
  let attempts = 0;
  let bestScore = 0;
  for (const entry of Object.values((progress && progress.quiz) || {})) {
    attempts += entry.attempts || 0;
    bestScore = Math.max(bestScore, entry.bestScore || 0);
  }
  return {
    masteredCount,
    total: KNOTS.length,
    percent: Math.round((masteredCount / KNOTS.length) * 100),
    attempts,
    bestScore,
  };
}

export function cardSheet(progress) {
  return masteredKnots(progress).map((knot) => ({
    ...knot,
    stepCount: DIAGRAMS[knot.id] ? DIAGRAMS[knot.id].steps.length : knot.steps.length,
  }));
}

export function quizEntry(progress, knotId) {
  return (progress && progress.quiz && progress.quiz[knotId]) || null;
}
