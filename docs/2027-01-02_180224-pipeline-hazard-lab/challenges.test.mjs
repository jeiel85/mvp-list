import test from "node:test";
import assert from "node:assert/strict";
import { CHALLENGES, getChallenge, challengeConfig, evaluateChallenge } from "./challenges.js";
import { parseProgram } from "./parser.js";

const SOLUTIONS = {
  "drop-nops": `addi x1, x0, 5
add x2, x1, x1
add x3, x2, x1
addi x4, x3, 1`,
  "hide-load-use": `addi x1, x0, 256
lw x2, 0(x1)
lw x4, 4(x1)
add x3, x2, x2
add x5, x4, x3`,
  "fill-delay-slots": `addi x1, x0, 2
addi x8, x0, 3
add x2, x1, x1
addi x9, x0, 4
add x3, x2, x1
addi x10, x0, 5
add x4, x3, x1`,
  "ooo-nops": `addi x1, x0, 256
lw x2, 0(x1)
add x3, x2, x2
addi x4, x0, 7
add x5, x4, x4
add x6, x5, x2`,
};

test("도전 과제 목록이 올바른 구조를 가진다", () => {
  assert.ok(CHALLENGES.length >= 4);
  const ids = new Set();
  for (const c of CHALLENGES) {
    assert.ok(c.id && !ids.has(c.id), "고유 id");
    ids.add(c.id);
    assert.ok(c.title && c.desc && c.hint);
    assert.ok(["inorder", "ooo"].includes(c.mode));
    assert.ok(Number.isInteger(c.targetCycles) && c.targetCycles > 0);
    assert.ok(Object.keys(c.expect).length > 0);
    const p = parseProgram(c.starter);
    assert.equal(p.ok, true, `${c.id} 시작 프로그램 파싱`);
    assert.equal(getChallenge(c.id), c);
    assert.equal(challengeConfig(c).mode, c.mode);
  }
  assert.equal(getChallenge("nope"), null);
});

test("시작 프로그램은 모두 목표를 달성하지 못한다", () => {
  for (const c of CHALLENGES) {
    const res = evaluateChallenge(c, c.starter);
    assert.equal(res.status, "fail", `${c.id}: ${res.message}`);
    assert.ok(res.totalCycles > c.targetCycles, `${c.id} 시작 ${res.totalCycles} > 목표 ${c.targetCycles}`);
    assert.deepEqual(res.regMismatches, []);
  }
});

test("각 도전 과제는 참고 해법으로 통과한다", () => {
  for (const c of CHALLENGES) {
    const res = evaluateChallenge(c, SOLUTIONS[c.id]);
    assert.equal(res.status, "pass", `${c.id}: ${res.message}`);
    assert.ok(res.totalCycles <= c.targetCycles);
    assert.deepEqual(res.regMismatches, []);
    assert.match(res.message, /성공/);
  }
  assert.equal(evaluateChallenge(getChallenge("drop-nops"), SOLUTIONS["drop-nops"]).totalCycles, 8);
  assert.equal(evaluateChallenge(getChallenge("hide-load-use"), SOLUTIONS["hide-load-use"]).totalCycles, 9);
  assert.equal(evaluateChallenge(getChallenge("fill-delay-slots"), SOLUTIONS["fill-delay-slots"]).totalCycles, 14);
  assert.equal(evaluateChallenge(getChallenge("ooo-nops"), SOLUTIONS["ooo-nops"]).totalCycles, 10);
});

test("사이클은 빠르지만 결과가 틀린 프로그램은 실패한다", () => {
  const c = getChallenge("drop-nops");
  const res = evaluateChallenge(c, "addi x4, x0, 15");
  assert.equal(res.status, "fail");
  assert.ok(res.totalCycles <= c.targetCycles);
  assert.equal(res.message.includes("결과 레지스터"), true);
  assert.deepEqual(res.regMismatches, [{ reg: 4, expected: 16, actual: 15 }]);
});

test("결과 레지스터가 다르면 사이클과 무관하게 실패한다", () => {
  const c = getChallenge("hide-load-use");
  const res = evaluateChallenge(c, "addi x3, x0, 20\naddi x5, x0, 41");
  assert.equal(res.status, "fail");
  assert.deepEqual(res.regMismatches, [{ reg: 5, expected: 40, actual: 41 }]);
  assert.match(res.message, /x5: 기대 40, 실제 41/);
});

test("문법 오류와 끝나지 않는 프로그램은 오류 상태가 된다", () => {
  const c = getChallenge("drop-nops");
  const bad = evaluateChallenge(c, "add x1, x2");
  assert.equal(bad.status, "error");
  assert.equal(bad.errors[0].line, 1);
  assert.equal(bad.totalCycles, null);

  const loop = evaluateChallenge(getChallenge("ooo-nops"), "loop:\nbeq x0, x0, loop");
  assert.equal(loop.status, "error");
  assert.match(loop.message, /끝나지 않았습니다/);

  const addr = evaluateChallenge(getChallenge("drop-nops"), "addi x1, x0, 2\nlw x4, 0(x1)");
  assert.equal(addr.status, "error");
  assert.match(addr.message, /메모리 주소/);
});

test("목표 사이클을 1 줄이면 참고 해법도 실패한다", () => {
  const base = getChallenge("ooo-nops");
  const strict = { ...base, targetCycles: base.targetCycles - 1 };
  const res = evaluateChallenge(strict, SOLUTIONS["ooo-nops"]);
  assert.equal(res.status, "fail");
  assert.match(res.message, /느립니다/);
  assert.equal(res.regMismatches.length, 0);
});
