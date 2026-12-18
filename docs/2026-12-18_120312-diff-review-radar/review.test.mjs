import test from "node:test";
import assert from "node:assert/strict";
import {
  STORAGE_KEY, createState, loadState, saveState, getSession, toggleCheck, setNote,
  checklistFor, fileProgress, overallProgress, commentPromptsFor, buildMarkdownReport,
} from "./review.js";
import { analyzeDiff } from "./logic.js";

const SMALL_DIFF = `diff --git a/src/calc.js b/src/calc.js
--- a/src/calc.js
+++ b/src/calc.js
@@ -1,3 +1,4 @@
 export function add(a, b) {
-  return a - b;
+  if (typeof a !== "number" || typeof b !== "number") throw new TypeError("numbers only");
+  return a + b;
 }
`;

function memStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    dump: () => map,
  };
}

function plainFile(overrides = {}) {
  return {
    path: "src/x.js", isTest: false, isDoc: false, isConfig: false, isGenerated: false,
    badges: [], reasons: [], ...overrides,
  };
}

test("loadState: 빈 저장소, 깨진 JSON, 버전 불일치를 안전하게 처리", () => {
  assert.deepEqual(loadState(memStorage()), createState());
  assert.deepEqual(loadState(memStorage({ [STORAGE_KEY]: "{broken" })), createState());
  assert.deepEqual(loadState(memStorage({ [STORAGE_KEY]: JSON.stringify({ version: 99, sessions: { a: {} } }) })), createState());
  assert.deepEqual(loadState(null), createState());
  const throwing = { getItem() { throw new Error("blocked"); } };
  assert.deepEqual(loadState(throwing), createState());
});

test("saveState → loadState 왕복, 세션 내용 정제", () => {
  const st = memStorage();
  let state = createState();
  state = toggleCheck(state, "fp1", "src/a.js", "purpose");
  state = setNote(state, "fp1", "src/a.js", "확인 필요");
  assert.equal(saveState(st, state), true);
  const loaded = loadState(st);
  assert.equal(getSession(loaded, "fp1").checks["src/a.js"].purpose, true);
  assert.equal(getSession(loaded, "fp1").notes["src/a.js"], "확인 필요");

  st.setItem(STORAGE_KEY, JSON.stringify({
    version: 1,
    sessions: { fp1: { checks: { "a.js": { ok: true, no: "yes" } }, notes: { "a.js": 42, "b.js": "메모" } } },
  }));
  const cleaned = loadState(st);
  assert.deepEqual(getSession(cleaned, "fp1").checks, { "a.js": { ok: true } });
  assert.deepEqual(getSession(cleaned, "fp1").notes, { "b.js": "메모" });
});

test("saveState: 저장이 막혀도 예외를 던지지 않고 false를 돌려준다", () => {
  const bad = { setItem() { throw new Error("quota"); } };
  assert.equal(saveState(bad, createState()), false);
});

test("toggleCheck: 원본을 바꾸지 않고 체크를 켜고 끈다", () => {
  const s0 = createState();
  const s1 = toggleCheck(s0, "fp", "a.js", "purpose");
  assert.deepEqual(s0.sessions, {});
  assert.equal(getSession(s1, "fp").checks["a.js"].purpose, true);
  const s2 = toggleCheck(s1, "fp", "a.js", "purpose");
  assert.equal(getSession(s2, "fp").checks["a.js"].purpose, undefined);
  assert.equal(getSession(s1, "fp").checks["a.js"].purpose, true);
  const s3 = toggleCheck(s2, "fp", "a.js", "correctness");
  assert.equal(getSession(s1, "fp").checks["a.js"].correctness, undefined, "독립 사본");
  assert.equal(getSession(s3, "fp").checks["a.js"].correctness, true);
});

test("setNote: 파일별 메모 저장, 빈 값 삭제, 4000자 제한, 지문별 분리", () => {
  let s = createState();
  s = setNote(s, "fpA", "a.js", "메모 A");
  s = setNote(s, "fpB", "a.js", "메모 B");
  assert.equal(getSession(s, "fpA").notes["a.js"], "메모 A");
  assert.equal(getSession(s, "fpB").notes["a.js"], "메모 B");
  s = setNote(s, "fpA", "a.js", "가".repeat(5000));
  assert.equal(getSession(s, "fpA").notes["a.js"].length, 4000);
  s = setNote(s, "fpA", "a.js", "");
  assert.equal(getSession(s, "fpA").notes["a.js"], undefined);
  assert.equal(getSession(s, "없는지문").notes["a.js"], undefined);
});

test("checklistFor: 공통 3항목 + 위험 신호별 추가 항목", () => {
  assert.deepEqual(checklistFor(plainFile()).map((i) => i.id), ["purpose", "correctness", "readability"]);
  const rich = checklistFor(plainFile({
    isConfig: true,
    badges: [{ code: "large" }, { code: "no-tests" }, { code: "generated" }, { code: "binary" }, { code: "deleted" }, { code: "renamed" }, { code: "sensitive" }],
  }));
  const ids = rich.map((i) => i.id);
  for (const id of ["split", "manual-test", "generated-source", "binary-origin", "references", "rename-refs", "rollback", "config-env"]) {
    assert.ok(ids.includes(id), `포함되어야 함: ${id}`);
  }
  assert.equal(rich.length, 11);
  assert.equal(checklistFor(plainFile({ isGenerated: true, isConfig: true })).some((i) => i.id === "config-env"), false);
});

test("진행률: 파일별/전체 체크 수 계산", () => {
  const a = analyzeDiff(SMALL_DIFF);
  const file = a.files[0];
  const total = checklistFor(file).length;
  let s = createState();
  assert.deepEqual(fileProgress(file, getSession(s, "fp")), { done: 0, total, ratio: 0 });
  s = toggleCheck(s, "fp", file.path, "purpose");
  s = toggleCheck(s, "fp", file.path, "correctness");
  const p = fileProgress(file, getSession(s, "fp"));
  assert.equal(p.done, 2);
  assert.equal(p.total, total);
  const o = overallProgress(a, getSession(s, "fp"));
  assert.equal(o.done, 2);
  assert.equal(o.total, total);
});

test("commentPromptsFor: 위험 신호를 질문으로 바꾸고, 신호가 없으면 기본 질문", () => {
  const clean = commentPromptsFor(plainFile());
  assert.equal(clean.length, 1);
  assert.match(clean[0], /특히 검토가 필요한/);
  const prompts = commentPromptsFor(plainFile({
    badges: [{ code: "large" }, { code: "no-tests" }, { code: "generated" }, { code: "binary" }, { code: "deleted" }, { code: "renamed" }, { code: "sensitive" }],
    reasons: [{ code: "deletion-heavy" }],
  }));
  assert.equal(prompts.length, 8);
  assert.ok(prompts.some((p) => /테스트가 없습니다/.test(p)));
  assert.ok(prompts.some((p) => /생성된 파일/.test(p)));
  assert.ok(prompts.some((p) => /바이너리 파일/.test(p)));
  assert.ok(prompts.some((p) => /롤백/.test(p)));
});

test("buildMarkdownReport: 요약, 순서, 체크 상태, 메모, 코멘트 초안 포함", () => {
  const a = analyzeDiff(SMALL_DIFF);
  const fp = "fpx";
  let s = createState();
  s = toggleCheck(s, fp, "src/calc.js", "purpose");
  s = setNote(s, fp, "src/calc.js", "타입 검사 추가됨\n경계값 테스트 필요");
  const md = buildMarkdownReport(a, getSession(s, fp), { title: "계산기 수정" });
  assert.match(md, /^# 리뷰 노트: 계산기 수정/);
  assert.match(md, /파일 1개, \+2 \/ -1 \(총 3줄 변경\)/);
  assert.match(md, /위험도: 높음 0 · 보통 0 · 낮음 1/);
  assert.match(md, /테스트 변경: 없음/);
  assert.match(md, /체크리스트: 1\/4 완료/);
  assert.match(md, /## 추천 검토 순서/);
  assert.match(md, /1\. `src\/calc\.js` — 위험도 낮음\(\d+\)/);
  assert.match(md, /- \[x\] 변경 목적과 범위를 이해했다/);
  assert.match(md, /- \[ \] 경계값·에러 처리·회귀 위험을 확인했다/);
  assert.match(md, /메모: 타입 검사 추가됨 경계값 테스트 필요/);
  assert.match(md, /## 파일별 코멘트 초안/);
  assert.match(md, /### 1\. `src\/calc\.js`/);
  assert.match(md, /테스트가 없습니다/);
  assert.match(md, /작성자 메모:\n```\n타입 검사 추가됨\n경계값 테스트 필요\n```/);
  assert.match(md, /디프 리뷰 레이더로 로컬에서 생성한 초안/);
  assert.ok(md.endsWith("\n"));
});

test("buildMarkdownReport: 위험 신호 없는 테스트 파일은 기본 코멘트 질문을 받고 제목 기본값을 쓴다", () => {
  const testOnly = [
    "diff --git a/tests/util.test.js b/tests/util.test.js",
    "--- a/tests/util.test.js", "+++ b/tests/util.test.js", "@@ -1,2 +1,3 @@",
    ' import { util } from "../src/util.js";',
    '-test("util", () => {});',
    '+test("util", () => { expect(util()).toBe(1); });',
    '+test("util again", () => {});', "",
  ].join("\n");
  const a = analyzeDiff(testOnly);
  const md = buildMarkdownReport(a, getSession(createState(), "none"));
  assert.match(md, /^# 리뷰 노트: 코드 변경/);
  assert.match(md, /- \[ \] 이 파일에서 특히 검토가 필요한 부분이 있다면 알려 주세요\./);
  assert.match(md, /파일 1개, \+2 \/ -1/);
  assert.match(md, /위험도: 높음 0 · 보통 0 · 낮음 1/);
  assert.match(md, /테스트 변경: 있음/);
});
