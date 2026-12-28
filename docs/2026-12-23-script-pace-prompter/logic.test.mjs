import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_WPM,
  splitParagraphs,
  countWords,
  clampWpm,
  validateWpm,
  parseTarget,
  estimateScript,
  planAgainstTarget,
  paceAdvice,
  formatClock,
  formatSeconds,
  speechRateForWpm,
  escapeHtml,
  buildCueSheet,
  makeCueFilename,
  sanitizeScripts,
  sanitizePresets,
} from "./logic.js";
import { KEYS, readJSON, writeJSON } from "./store.js";

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

test("splitParagraphs: 빈 줄로 문단을 나누고 공백을 정리한다", () => {
  const text = "  첫 문단입니다.\r\n계속 이어져요.\r\n\r\n\r\n둘째 문단!  \n\n셋째\n";
  assert.deepEqual(splitParagraphs(text), ["첫 문단입니다.\n계속 이어져요.", "둘째 문단!", "셋째"]);
  assert.deepEqual(splitParagraphs("   \n\n  "), []);
  assert.deepEqual(splitParagraphs(null), []);
});

test("countWords: 띄어쓰기 단위 어절을 세고 문장부호와 이모지는 제외한다", () => {
  assert.equal(countWords("안녕하세요, 여러분! 오늘은 3가지를 해봐요."), 5);
  assert.equal(countWords("  "), 0);
  assert.equal(countWords("😀 !!! ..."), 0);
  assert.equal(countWords("well-known self_check 2026"), 3);
});

test("clampWpm: 범위를 벗어나면 보정하고 잘못된 값은 기본값으로 돌린다", () => {
  assert.equal(clampWpm(150), 150);
  assert.equal(clampWpm(10), 80);
  assert.equal(clampWpm(999), 300);
  assert.equal(clampWpm("abc"), DEFAULT_WPM);
  assert.equal(clampWpm(undefined), DEFAULT_WPM);
});

test("estimateScript: 문단별 어절·길이·누적 타임코드를 계산한다", () => {
  const script = "안녕하세요 여러분, 오늘은 대본 속도를 재는 방법을 알려드릴게요.\n\n짧게 말해 봅니다.";
  const estimate = estimateScript(script, 150);
  assert.equal(estimate.paragraphs.length, 2);
  assert.equal(estimate.paragraphs[0].words, 8);
  assert.equal(estimate.paragraphs[0].seconds, 3.2);
  assert.equal(estimate.paragraphs[0].start, 0);
  assert.equal(estimate.paragraphs[0].end, 3.2);
  assert.equal(estimate.paragraphs[1].words, 3);
  assert.equal(estimate.paragraphs[1].seconds, 1.2);
  assert.equal(estimate.paragraphs[1].start, 3.2);
  assert.equal(estimate.paragraphs[1].end, 4.4);
  assert.equal(estimate.totalWords, 11);
  assert.equal(estimate.totalSeconds, 4.4);
  assert.equal(estimate.paragraphs[1].index, 1);
});

test("estimateScript: 말 속도가 빠를수록 길이가 짧아진다", () => {
  const script = "하나 둘 셋 넷 다섯 여섯 일곱 여덟 아홉 열";
  const slow = estimateScript(script, 100);
  const fast = estimateScript(script, 200);
  assert.equal(slow.totalSeconds, 6);
  assert.equal(fast.totalSeconds, 3);
  assert.equal(estimateScript("", 150).totalSeconds, 0);
  assert.equal(estimateScript("", 150).paragraphs.length, 0);
});

test("planAgainstTarget: 목표 안에 들어오면 필요 속도와 여유 시간을 알려준다", () => {
  const estimate = estimateScript("하나 둘 셋 넷 다섯 여섯 일곱 여덟 아홉 열", 150);
  const plan = planAgainstTarget(estimate, 5);
  assert.equal(plan.fits, true);
  assert.equal(plan.requiredWpm, 120);
  assert.equal(plan.spareSeconds, 1);
  assert.equal(plan.overSeconds, 0);
  assert.deepEqual(plan.flagged, []);
  assert.equal(plan.wordsToCut, 0);
});

test("planAgainstTarget: 목표를 넘으면 긴 문단을 표시하고 줄일 어절 수를 계산한다", () => {
  const para = (n) => Array.from({ length: n }, (_, i) => `단어${i}`).join(" ");
  const script = [para(10), para(10), para(40)].join("\n\n");
  const estimate = estimateScript(script, 150);
  assert.equal(estimate.totalSeconds, 24);
  const plan = planAgainstTarget(estimate, 15);
  assert.equal(plan.fits, false);
  assert.equal(plan.requiredWpm, 240);
  assert.equal(plan.overSeconds, 9);
  assert.equal(plan.equalShareSeconds, 5);
  assert.deepEqual(plan.flagged, [2]);
  assert.equal(plan.wordsToCut, 23);
  assert.deepEqual(planAgainstTarget(estimate, 24).flagged, []);
});

test("planAgainstTarget: 목표가 없거나 대본이 비어 있으면 null", () => {
  const estimate = estimateScript("하나 둘 셋", 150);
  assert.equal(planAgainstTarget(estimate, null), null);
  assert.equal(planAgainstTarget(estimate, 0), null);
  assert.equal(planAgainstTarget(estimate, -5), null);
  assert.equal(planAgainstTarget(estimateScript("", 150), 30), null);
});

test("parseTarget: 초와 분:초 형식을 받아들이고 잘못된 값을 거절한다", () => {
  assert.deepEqual(parseTarget(""), { ok: true, seconds: null });
  assert.deepEqual(parseTarget("   "), { ok: true, seconds: null });
  assert.deepEqual(parseTarget("60"), { ok: true, seconds: 60 });
  assert.deepEqual(parseTarget("1:30"), { ok: true, seconds: 90 });
  assert.deepEqual(parseTarget("60:00"), { ok: true, seconds: 3600 });
  assert.deepEqual(parseTarget("0:45"), { ok: true, seconds: 45 });

  assert.equal(parseTarget("abc").ok, false);
  assert.equal(parseTarget("1:5").ok, false);
  assert.equal(parseTarget("1:75").ok, false);
  assert.equal(parseTarget("60.5").ok, false);
  assert.equal(parseTarget("4").ok, false);
  assert.equal(parseTarget("3601").ok, false);
  assert.equal(parseTarget("61:00").ok, false);
  assert.match(parseTarget("4").error, /5초~60분/);
  assert.match(parseTarget("abc").error, /형식/);
});

test("validateWpm: 80~300 범위의 정수만 통과시킨다", () => {
  assert.deepEqual(validateWpm("150"), { ok: true, wpm: 150 });
  assert.deepEqual(validateWpm(" 80 "), { ok: true, wpm: 80 });
  assert.deepEqual(validateWpm("300"), { ok: true, wpm: 300 });
  for (const bad of ["", "79", "301", "abc", "150.5", "-10"]) {
    assert.equal(validateWpm(bad).ok, false, `bad value: ${bad}`);
  }
  assert.match(validateWpm("79").error, /80~300/);
});

test("paceAdvice: 필요 속도에 따라 조언 단계를 나눈다", () => {
  assert.equal(paceAdvice(90).level, "slow");
  assert.equal(paceAdvice(140).level, "ok");
  assert.equal(paceAdvice(200).level, "fast");
  assert.equal(paceAdvice(320).level, "hard");
  assert.equal(paceAdvice(0).level, "none");
});

test("formatClock / formatSeconds: 시간 표기를 정리한다", () => {
  assert.equal(formatClock(0), "00:00");
  assert.equal(formatClock(65), "01:05");
  assert.equal(formatClock(59.6), "01:00");
  assert.equal(formatClock(3600), "1:00:00");
  assert.equal(formatClock(3661), "1:01:01");
  assert.equal(formatClock(-3), "00:00");
  assert.equal(formatSeconds(3.24), "3.2초");
  assert.equal(formatSeconds(3.25), "3.3초");
  assert.equal(formatSeconds(0), "0.0초");
});

test("speechRateForWpm: 선택한 말 속도를 브라우저 읽기 배속으로 바꾼다", () => {
  assert.equal(speechRateForWpm(150), 1);
  assert.equal(speechRateForWpm(300), 2);
  assert.equal(speechRateForWpm(80), 0.53);
  assert.equal(speechRateForWpm(1000), 2);
});

test("escapeHtml: 사용자 입력의 태그를 무력화한다", () => {
  assert.equal(escapeHtml(`<img src=x onerror="alert('hi')">&`), "&lt;img src=x onerror=&quot;alert(&#39;hi&#39;)&quot;&gt;&amp;");
  assert.equal(escapeHtml(null), "");
});

test("buildCueSheet: 목표 시간과 문단별 타임코드가 담긴 큐시트를 만든다", () => {
  const para = (n) => Array.from({ length: n }, (_, i) => `단어${i}`).join(" ");
  const script = [para(10), para(10), para(40)].join("\n\n");
  const sheet = buildCueSheet({ title: "쇼츠 3탄", script, wpm: 150, targetSeconds: 15 });
  assert.match(sheet, /^대본 속도 리허설 · 타임드 큐시트/);
  assert.match(sheet, /제목: 쇼츠 3탄/);
  assert.match(sheet, /목표 길이: 00:15/);
  assert.match(sheet, /예상 길이: 00:24 \(24\.0초\)/);
  assert.match(sheet, /필요 말 속도: 분당 240어절/);
  assert.match(sheet, /23어절 줄이기/);
  assert.match(sheet, /\[1\] 00:00 – 00:04 · 4\.0초 · 10어절/);
  assert.match(sheet, /\[3\] 00:08 – 00:24 · 16\.0초 · 40어절 \[길이 주의\]/);
  assert.ok(sheet.endsWith("\n"));

  const noTarget = buildCueSheet({ title: "", script: "하나 둘 셋", wpm: 150, targetSeconds: null });
  assert.match(noTarget, /제목: 제목 없는 대본/);
  assert.match(noTarget, /목표 길이: 미설정/);
  assert.match(noTarget, /예상 길이: 00:01 \(1\.2초\)/);
  assert.equal(noTarget.includes("필요 말 속도"), false);
  assert.equal(noTarget.includes("[길이 주의]"), false);
});

test("makeCueFilename: 파일명에 쓸 수 없는 문자를 지운다", () => {
  assert.equal(makeCueFilename("쇼츠 3탄: 최종/수정"), "쇼츠-3탄-최종수정-cue-sheet.txt");
  assert.equal(makeCueFilename("   "), "script-cue-sheet.txt");
  assert.equal(makeCueFilename(null), "script-cue-sheet.txt");
  assert.ok(makeCueFilename("가".repeat(100)).length <= 40 + "-cue-sheet.txt".length);
});

test("sanitizeScripts: 저장된 대본의 깨진 항목을 걸러내고 기본값을 채운다", () => {
  const raw = [
    { id: "a", title: "   ", text: "안녕하세요", wpm: 999, targetSeconds: "abc", savedAt: 5 },
    null,
    { text: "   " },
    { id: "b", title: "둘째", text: "본문입니다", wpm: 200, targetSeconds: 30 },
  ];
  const clean = sanitizeScripts(raw);
  assert.equal(clean.length, 2);
  assert.equal(clean[0].title, "제목 없는 대본");
  assert.equal(clean[0].wpm, DEFAULT_WPM);
  assert.equal(clean[0].targetSeconds, null);
  assert.equal(clean[0].savedAt, "");
  assert.deepEqual(clean[1], { id: "b", title: "둘째", text: "본문입니다", wpm: 200, targetSeconds: 30, savedAt: "" });
  assert.equal(sanitizeScripts("oops").length, 0);
  assert.equal(sanitizeScripts(raw, 1).length, 1);
});

test("sanitizePresets: 이름이 있는 프리셋만 남기고 값을 정리한다", () => {
  const raw = [
    { id: "p1", name: "쇼츠 기본", wpm: 180, targetSeconds: 45 },
    { name: "  ", wpm: 150 },
    { name: "이상한 값", wpm: 5, targetSeconds: 99999 },
    "nope",
  ];
  const clean = sanitizePresets(raw);
  assert.equal(clean.length, 2);
  assert.deepEqual(clean[0], { id: "p1", name: "쇼츠 기본", wpm: 180, targetSeconds: 45 });
  assert.deepEqual(clean[1], { id: "p-1", name: "이상한 값", wpm: DEFAULT_WPM, targetSeconds: null });
  assert.equal(sanitizePresets(null).length, 0);
  assert.equal(sanitizePresets(raw, 1).length, 1);
});

test("store: localStorage 대신 쓰는 저장소를 읽고 쓰며 실패해도 덮어쓰지 않는다", () => {
  const storage = fakeStorage();
  assert.equal(readJSON(storage, KEYS.scripts, []).length, 0);
  assert.equal(writeJSON(storage, KEYS.scripts, [{ id: "a" }]), true);
  assert.deepEqual(readJSON(storage, KEYS.scripts, []), [{ id: "a" }]);
  storage.setItem(KEYS.scripts, "{broken");
  assert.deepEqual(readJSON(storage, KEYS.scripts, ["fallback"]), ["fallback"]);

  assert.equal(readJSON(null, KEYS.draft, "fallback"), "fallback");
  assert.equal(writeJSON(null, KEYS.draft, { a: 1 }), false);

  const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("quota"); } };
  assert.equal(readJSON(broken, KEYS.scripts, null), null);
  assert.equal(writeJSON(broken, KEYS.scripts, []), false);
});
