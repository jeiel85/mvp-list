import test from "node:test";
import assert from "node:assert/strict";
import {
  KNOTS,
  CATEGORIES,
  SCENARIOS,
  STORAGE_KEY,
  QUIZ_LIMIT_SEC,
  filterKnots,
  getKnot,
  categoryLabel,
  difficultyLabel,
  recommend,
  shuffle,
  buildQuiz,
  pickQuizKnot,
  nextExpected,
  isQuizComplete,
  formatTime,
  scoreQuiz,
  emptyProgress,
  parseProgress,
  serializeProgress,
  loadProgress,
  saveProgress,
  toggleMastery,
  isMastered,
  recordQuizResult,
  setLastKnot,
  masteredKnots,
  progressSummary,
  cardSheet,
  quizEntry,
} from "./logic.js";
import { DIAGRAMS, renderKnotSvg, stepCountFor } from "./diagrams.js";

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
  };
}

test("12개 매듭이 고유 id와 필수 내용을 갖춘다", () => {
  assert.equal(KNOTS.length, 12);
  const ids = new Set(KNOTS.map((k) => k.id));
  assert.equal(ids.size, 12);
  for (const knot of KNOTS) {
    assert.ok(knot.name && knot.en && knot.tagline && knot.when && knot.caution, knot.id);
    assert.ok(knot.steps.length >= 3, knot.id);
    for (const step of knot.steps) {
      assert.ok(step.title && step.text, `${knot.id} step`);
    }
    assert.ok(["stopper", "loop", "join", "hitch", "tension"].includes(knot.category), knot.id);
  }
});

test("모든 매듭은 단계 수와 일치하는 다이어그램을 가진다", () => {
  for (const knot of KNOTS) {
    const diagram = DIAGRAMS[knot.id];
    assert.ok(diagram, knot.id);
    assert.equal(diagram.steps.length, knot.steps.length, knot.id);
    assert.equal(stepCountFor(knot.id), knot.steps.length, knot.id);
    for (const step of diagram.steps) {
      assert.ok(Array.isArray(step.show) && step.show.length > 0, knot.id);
      for (const index of step.show) {
        assert.ok(diagram.shapes[index], `${knot.id} shape ${index}`);
      }
    }
  }
});

test("renderKnotSvg는 단계에 맞는 로프 경로를 그린다", () => {
  const svg = renderKnotSvg("overhand", 1, { label: "옭매듭 2단계" });
  assert.match(svg, /^<svg class="diagram-svg"/);
  assert.match(svg, /aria-label="옭매듭 2단계"/);
  assert.equal((svg.match(/class="rope-line/g) || []).length, 2);
  assert.match(svg, /rope-new/);
  const plain = renderKnotSvg("overhand", 1, { animate: false });
  assert.doesNotMatch(plain, /rope-new/);
  assert.equal(renderKnotSvg("없는매듭", 0), "");
  const clampedLow = renderKnotSvg("overhand", -5);
  const clampedHigh = renderKnotSvg("overhand", 99);
  assert.match(clampedLow, /data-shape="0/);
  assert.equal((clampedHigh.match(/class="rope-line/g) || []).length, 3);
});

test("renderKnotSvg는 라벨의 특수문자를 이스케이프한다", () => {
  const svg = renderKnotSvg("overhand", 0, { label: '"<script>"' });
  assert.doesNotMatch(svg, /<script>/);
  assert.match(svg, /&quot;&lt;script&gt;&quot;/);
});

test("카테고리와 검색으로 매듭을 거른다", () => {
  assert.equal(filterKnots().length, 12);
  assert.equal(filterKnots({ category: "loop" }).length, 3);
  assert.equal(filterKnots({ category: "stopper" }).length, 2);
  assert.equal(filterKnots({ category: "join" }).length, 3);
  assert.equal(filterKnots({ category: "hitch" }).length, 3);
  assert.equal(filterKnots({ category: "tension" }).length, 1);
  assert.deepEqual(filterKnots({ query: "bowline" }).map((k) => k.id), ["bowline"]);
  assert.deepEqual(filterKnots({ query: "  보라인 " }).map((k) => k.id), ["bowline"]);
  assert.equal(filterKnots({ query: "존재하지않는검색어" }).length, 0);
  assert.equal(categoryLabel("loop"), "고정 고리");
  assert.equal(categoryLabel("???"), "???");
  assert.equal(difficultyLabel(1), "쉬움");
  assert.equal(difficultyLabel(3), "어려움");
  assert.equal(CATEGORIES[0].id, "all");
  assert.equal(getKnot("없음"), null);
});

test("모든 상황 추천은 실제 매듭과 이유를 돌려준다", () => {
  assert.ok(SCENARIOS.length >= 8);
  const scenarioIds = new Set(SCENARIOS.map((s) => s.id));
  assert.equal(scenarioIds.size, SCENARIOS.length);
  for (const scenario of SCENARIOS) {
    const result = recommend(scenario.id);
    assert.ok(result, scenario.id);
    assert.equal(result.primaryKnot.id, scenario.primary);
    assert.ok(result.scenario.reason.length > 10, scenario.id);
    for (const alt of result.alternates) {
      assert.ok(alt.knot && alt.reason, scenario.id);
      assert.notEqual(alt.knot.id, result.primaryKnot.id, scenario.id);
    }
  }
  assert.equal(recommend("없는상황"), null);
});

test("상황 추천은 12개 매듭을 모두 커버한다", () => {
  const covered = new Set();
  for (const scenario of SCENARIOS) {
    covered.add(scenario.primary);
    for (const alt of scenario.alternates) covered.add(alt.id);
  }
  assert.equal(covered.size, 12);
});

test("shuffle은 원본을 바꾸지 않고 결정적 난수로 섞는다", () => {
  const source = [1, 2, 3, 4, 5];
  const rng = () => 0;
  const result = shuffle(source, rng);
  assert.deepEqual(source, [1, 2, 3, 4, 5]);
  assert.deepEqual(result, [2, 3, 4, 5, 1]);
  assert.deepEqual(shuffle(source, rng), result);
  assert.deepEqual([...result].sort(), [...source].sort());
});

test("buildQuiz는 모든 단계를 섞어 제시하고 정답 순서를 보존한다", () => {
  const knot = getKnot("bowline");
  const quiz = buildQuiz("bowline", () => 0.3);
  assert.equal(quiz.knotId, "bowline");
  assert.equal(quiz.items.length, knot.steps.length);
  assert.deepEqual(quiz.answerKey, [0, 1, 2, 3]);
  assert.deepEqual(
    quiz.items.map((item) => item.stepIndex).sort(),
    [0, 1, 2, 3],
  );
  assert.equal(new Set(quiz.items.map((item) => item.title)).size, 4);
  assert.equal(buildQuiz("없음"), null);
  assert.equal(pickQuizKnot(() => 0).id, KNOTS[0].id);
  assert.equal(pickQuizKnot(() => 0.99).id, KNOTS[KNOTS.length - 1].id);
  assert.equal(pickQuizKnot(() => 0, []), null);
});

test("다음에 골라야 할 단계와 완료 여부를 판정한다", () => {
  const quiz = buildQuiz("square", () => 0.6);
  const placed = [];
  assert.equal(nextExpected(quiz, placed), 0);
  placed.push(0);
  assert.equal(nextExpected(quiz, placed), 1);
  assert.equal(isQuizComplete(quiz, placed), false);
  placed.push(1, 2, 3);
  assert.equal(isQuizComplete(quiz, placed), true);
  assert.equal(nextExpected(quiz, placed), -1);
  assert.equal(nextExpected(null, []), -1);
  assert.equal(isQuizComplete(null, []), false);
});

test("formatTime은 분:초 형식으로 표시한다", () => {
  assert.equal(formatTime(0), "0:00");
  assert.equal(formatTime(9), "0:09");
  assert.equal(formatTime(65), "1:05");
  assert.equal(formatTime(-3), "0:00");
  assert.equal(formatTime("abc"), "0:00");
  assert.equal(formatTime(90), "1:30");
});

test("scoreQuiz는 시간·실수에 따라 점수와 별을 계산한다", () => {
  const perfect = scoreQuiz({ stepCount: 4, elapsedSec: 12, mistakes: 0 });
  assert.equal(perfect.passed, true);
  assert.equal(perfect.stars, 3);
  assert.equal(perfect.points, 940);
  assert.equal(perfect.percent, 94);

  const slow = scoreQuiz({ stepCount: 4, elapsedSec: 150, mistakes: 1 });
  assert.ok(slow.points < perfect.points);
  assert.ok(slow.points >= 0);

  const messy = scoreQuiz({ stepCount: 4, elapsedSec: 80, mistakes: 8 });
  assert.equal(messy.points, 0);
  assert.equal(messy.passed, false);
  assert.equal(messy.stars, 0);

  const timeout = scoreQuiz({ stepCount: 4, elapsedSec: QUIZ_LIMIT_SEC + 1, completed: false });
  assert.deepEqual(timeout, { points: 0, percent: 0, stars: 0, passed: false });

  const middle = scoreQuiz({ stepCount: 4, elapsedSec: 30, mistakes: 1 });
  assert.equal(middle.stars, 2);
  assert.equal(middle.passed, true);
});

test("진행 데이터는 손상되어도 안전하게 초기화된다", () => {
  assert.deepEqual(parseProgress(null), emptyProgress());
  assert.deepEqual(parseProgress("{깨진 JSON"), emptyProgress());
  assert.deepEqual(parseProgress("[]"), emptyProgress());
  assert.deepEqual(parseProgress('{"mastered":"x"}'), emptyProgress());
  const cleaned = parseProgress(
    JSON.stringify({
      mastered: { bowline: true, unknown: true, square: "yes" },
      quiz: {
        bowline: { attempts: 2, bestScore: 900, bestTime: 20, passedOnce: true },
        bogus: { attempts: 1 },
        square: { attempts: -3, bestScore: 99999 },
      },
      lastKnotId: "nope",
    }),
  );
  assert.deepEqual(Object.keys(cleaned.mastered), ["bowline"]);
  assert.equal(cleaned.quiz.bowline.bestScore, 900);
  assert.equal(cleaned.quiz.bogus, undefined);
  assert.equal(cleaned.quiz.square.bestScore, 1000);
  assert.equal(cleaned.quiz.square.attempts, 0);
  assert.equal(cleaned.lastKnotId, null);
});

test("진행 데이터를 저장하고 다시 불러온다", () => {
  const storage = fakeStorage();
  assert.deepEqual(loadProgress(storage), emptyProgress());
  const progress = setLastKnot(toggleMastery(emptyProgress(), "clove", true), "clove");
  assert.equal(saveProgress(storage, progress), true);
  assert.ok(storage.data[STORAGE_KEY].includes("clove"));
  const loaded = loadProgress(storage);
  assert.equal(isMastered(loaded, "clove"), true);
  assert.equal(loaded.lastKnotId, "clove");
  assert.deepEqual(loadProgress(null), emptyProgress());
  assert.equal(saveProgress(null, progress), false);
  const throwing = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("quota");
    },
  };
  assert.deepEqual(loadProgress(throwing), emptyProgress());
  assert.equal(saveProgress(throwing, progress), false);
});

test("익힘 완료를 켜고 끄며 잘못된 id는 무시한다", () => {
  const start = emptyProgress();
  const on = toggleMastery(start, "bowline", true);
  assert.equal(isMastered(on, "bowline"), true);
  assert.equal(isMastered(start, "bowline"), false);
  const off = toggleMastery(on, "bowline");
  assert.equal(isMastered(off, "bowline"), false);
  assert.equal(toggleMastery(on, "없음", true), on);
});

test("퀴즈 결과는 시도 횟수와 최고 기록을 누적하고 통과 시 익힘 처리한다", () => {
  let progress = emptyProgress();
  progress = recordQuizResult(progress, "bowline", {
    points: 500,
    percent: 50,
    passed: false,
    elapsedSec: 40,
    at: "2026-12-29T00:00:00.000Z",
  });
  let entry = quizEntry(progress, "bowline");
  assert.equal(entry.attempts, 1);
  assert.equal(entry.bestScore, 500);
  assert.equal(entry.passedOnce, false);
  assert.equal(isMastered(progress, "bowline"), false);

  progress = recordQuizResult(progress, "bowline", {
    points: 820,
    percent: 82,
    passed: true,
    elapsedSec: 26,
    at: "2026-12-29T00:05:00.000Z",
  });
  entry = quizEntry(progress, "bowline");
  assert.equal(entry.attempts, 2);
  assert.equal(entry.bestScore, 820);
  assert.equal(entry.bestTime, 26);
  assert.equal(entry.passedOnce, true);
  assert.equal(isMastered(progress, "bowline"), true);

  progress = recordQuizResult(progress, "bowline", {
    points: 300,
    percent: 30,
    passed: false,
    elapsedSec: 10,
    at: "2026-12-29T00:10:00.000Z",
  });
  entry = quizEntry(progress, "bowline");
  assert.equal(entry.bestScore, 820);
  assert.equal(entry.bestTime, 26);
  assert.equal(isMastered(progress, "bowline"), true);
  assert.equal(recordQuizResult(progress, "없음", { points: 100 }), progress);
  assert.equal(recordQuizResult(progress, "bowline", null), progress);
});

test("포켓 카드 시트는 익힌 매듭만 원래 순서대로 담는다", () => {
  let progress = emptyProgress();
  assert.deepEqual(cardSheet(progress), []);
  progress = toggleMastery(progress, "cleat", true);
  progress = toggleMastery(progress, "overhand", true);
  const sheet = cardSheet(progress);
  assert.deepEqual(sheet.map((k) => k.id), ["overhand", "cleat"]);
  assert.equal(sheet[0].steps.length, sheet[0].stepCount);
  assert.deepEqual(masteredKnots(progress).map((k) => k.id), ["overhand", "cleat"]);
});

test("진행 요약은 익힘 수와 최고 점수를 계산한다", () => {
  let progress = emptyProgress();
  let summary = progressSummary(progress);
  assert.equal(summary.masteredCount, 0);
  assert.equal(summary.total, 12);
  assert.equal(summary.percent, 0);
  progress = recordQuizResult(progress, "square", { points: 700, passed: true, elapsedSec: 20 });
  progress = recordQuizResult(progress, "sheetbend", { points: 400, passed: false, elapsedSec: 30 });
  summary = progressSummary(progress);
  assert.equal(summary.masteredCount, 1);
  assert.equal(summary.attempts, 2);
  assert.equal(summary.bestScore, 700);
  assert.equal(summary.percent, 8);
  assert.equal(serializeProgress(progress), JSON.stringify(progress));
});
