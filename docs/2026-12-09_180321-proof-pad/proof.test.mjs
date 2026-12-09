import test from "node:test";
import assert from "node:assert/strict";
import { checkProof } from "./proof.js";
import { checkInference } from "./logic.js";
import { PROBLEMS } from "./problems.js";

// [들여쓰기, 식, 규칙, 인용 줄 번호[]]
function mk(steps) {
  return steps.map((step, index) => ({
    id: String(index + 1),
    depth: step[0],
    formula: step[1],
    rule: step[2],
    refs: (step[3] || []).map(String),
  }));
}

test("긍정 논법 증명은 세 줄로 검증된다", () => {
  const result = checkProof(mk([
    [0, "p → q", "premise"],
    [0, "p", "premise"],
    [0, "q", "impE", [1, 2]],
  ]), "q");
  assert.equal(result.allOk, true);
  assert.equal(result.goalReached, true);
  assert.equal(result.goalLine, 3);
  assert.equal(result.errorCount, 0);
});

test("결론이 규칙과 맞지 않으면 오류를 낸다", () => {
  const result = checkProof(mk([
    [0, "p → q", "premise"],
    [0, "p", "premise"],
    [0, "r", "impE", [1, 2]],
  ]), "q");
  assert.equal(result.allOk, false);
  assert.match(result.lines[2].errors.join(" "), /→E/);
});

test("인용 줄 수가 틀리면 거부한다", () => {
  const result = checkProof(mk([
    [0, "p → q", "premise"],
    [0, "p", "premise"],
    [0, "q", "impE", [1]],
  ]), "q");
  assert.equal(result.allOk, false);
  assert.match(result.lines[2].errors.join(" "), /2개의 줄/);
});

test("닫힌 하위 증명 안의 줄은 밖에서 인용할 수 없다", () => {
  const result = checkProof(mk([
    [1, "p", "assume"],
    [0, "p", "reit", [1]],
  ]), "p");
  assert.equal(result.allOk, false);
  assert.match(result.lines[1].errors.join(" "), /범위 밖/);
});

test("→I는 하위 증명을 닫은 뒤에 써야 한다", () => {
  const result = checkProof(mk([
    [1, "p", "assume"],
    [1, "p", "reit", [1]],
    [1, "p → p", "impI", [1, 2]],
  ]), "p → p");
  assert.equal(result.allOk, false);
  assert.match(result.lines[2].errors.join(" "), /닫아야/);
});

test("→I 정상 사용은 목표를 완성한다", () => {
  const result = checkProof(mk([
    [1, "p", "assume"],
    [1, "p", "reit", [1]],
    [0, "p → p", "impI", [1, 2]],
  ]), "p → p");
  assert.equal(result.allOk, true);
  assert.equal(result.goalReached, true);
});

test("¬I 정상 사용: 모순에서 부정을 얻는다", () => {
  const result = checkProof(mk([
    [0, "p → q", "premise"],
    [0, "¬q", "premise"],
    [1, "p", "assume"],
    [1, "q", "impE", [1, 3]],
    [1, "⊥", "notE", [4, 2]],
    [0, "¬p", "notI", [3, 5]],
  ]), "¬p");
  assert.equal(result.allOk, true);
  assert.equal(result.goalReached, true);
});

test("¬I는 모순 ⊥가 아닌 줄을 인용하면 거부한다", () => {
  const result = checkProof(mk([
    [0, "¬q", "premise"],
    [1, "p", "assume"],
    [1, "¬q", "reit", [1]],
    [0, "¬p", "notI", [2, 3]],
  ]), "¬p");
  assert.equal(result.allOk, false);
  assert.match(result.lines[3].errors.join(" "), /모순/);
});

test("전제는 들여쓰기 0에서만 쓸 수 있다", () => {
  const result = checkProof(mk([[1, "p", "premise"]]), "p");
  assert.equal(result.allOk, false);
  assert.match(result.lines[0].errors.join(" "), /전제는 들여쓰기/);
});

test("들여쓰기를 한 단계 넘게 건너뛰면 거부한다", () => {
  const result = checkProof(mk([[2, "p", "assume"]]), "p");
  assert.equal(result.allOk, false);
  assert.match(result.lines[0].errors.join(" "), /첫 줄/);
});

test("없는 규칙과 미래 줄 인용은 오류를 낸다", () => {
  const unknown = checkProof(mk([[0, "p", "magic"]]), "p");
  assert.equal(unknown.allOk, false);
  assert.match(unknown.lines[0].errors.join(" "), /규칙/);
  const future = checkProof(mk([
    [0, "p", "premise"],
    [0, "p", "reit", [3]],
  ]), "p");
  assert.equal(future.allOk, false);
  assert.match(future.lines[1].errors.join(" "), /찾을 수 없습니다/);
});

test("⊥E와 DNE, ∧ 규칙이 동작한다", () => {
  const bot = checkProof(mk([
    [0, "⊥", "premise"],
    [0, "q", "botE", [1]],
  ]), "q");
  assert.equal(bot.goalReached, true);
  const dne = checkProof(mk([
    [0, "¬¬p", "premise"],
    [0, "p", "dne", [1]],
  ]), "p");
  assert.equal(dne.goalReached, true);
  const and = checkProof(mk([
    [0, "p", "premise"],
    [0, "q", "premise"],
    [0, "q ∧ p", "andi", [1, 2]],
    [0, "p", "ande", [3]],
  ]), "p");
  assert.equal(and.goalReached, true);
});

test("∨E와 ↔I, ↔E 확인", () => {
  const or = checkProof(mk([
    [0, "p ∨ q", "premise"],
    [0, "p → r", "premise"],
    [0, "q → r", "premise"],
    [0, "r", "ore", [1, 2, 3]],
  ]), "r");
  assert.equal(or.goalReached, true);
  const iff = checkProof(mk([
    [0, "p ↔ q", "premise"],
    [0, "p", "premise"],
    [0, "q", "iffE", [1, 2]],
  ]), "q");
  assert.equal(iff.goalReached, true);
  const iffI = checkProof(mk([
    [0, "p → q", "premise"],
    [0, "q → p", "premise"],
    [0, "p ↔ q", "iffI", [1, 2]],
  ]), "p ↔ q");
  assert.equal(iffI.allOk, true);
  assert.equal(iffI.goalReached, true);
});

test("목표가 없거나 틀리면 완료가 아니다", () => {
  const lines = mk([
    [0, "p", "premise"],
    [0, "p", "reit", [1]],
  ]);
  assert.equal(checkProof(lines, "q").goalReached, false);
  assert.equal(checkProof(lines, "").goalReached, false);
  assert.equal(checkProof(lines, "p").goalReached, true);
  assert.match(checkProof(lines, "p &").goalError, /변수나/);
});

test("빈 증명은 오류 없이 시작한다", () => {
  const result = checkProof([], "p");
  assert.equal(result.allOk, true);
  assert.equal(result.goalReached, false);
  assert.deepEqual(result.lines, []);
});

test("모든 연습 문제의 증명이 실제로 검증된다", () => {
  for (const problem of PROBLEMS) {
    const result = checkProof(mk(problem.proof.map((step) => [
      step.depth, step.formula, step.rule, step.refs,
    ])), problem.conclusion);
    assert.equal(result.allOk, true, `${problem.id}: 줄 오류`);
    assert.equal(result.goalReached, true, `${problem.id}: 목표 미도달`);
  }
});

test("모든 연습 문제의 추론은 반례가 없다", () => {
  for (const problem of PROBLEMS) {
    const result = checkInference(problem.premises, problem.conclusion);
    assert.equal(result.valid, true, `${problem.id}: 반례가 존재`);
  }
});
