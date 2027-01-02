import test from "node:test";
import assert from "node:assert/strict";
import { parseProgram } from "./parser.js";
import { simulateInOrder } from "./logic.js";
import { simulateOoO, ROB_SIZE, OOO_STAGE_ORDER } from "./ooo.js";

function runOoo(src, opts = {}) {
  const p = parseProgram(src);
  assert.equal(p.ok, true, JSON.stringify(p.errors));
  return simulateOoO(p.instructions, opts);
}

function runIn(src, opts = {}) {
  const p = parseProgram(src);
  assert.equal(p.ok, true, JSON.stringify(p.errors));
  return simulateInOrder(p.instructions, { forwarding: true, stalls: true, ...opts });
}

const LOAD_USE = `addi x1, x0, 256
lw x2, 0(x1)
add x3, x2, x2
addi x4, x0, 7
add x5, x4, x4`;

const BRANCH = `addi x1, x0, 3
addi x2, x0, 0
beq x1, x1, skip
addi x2, x0, 99
skip:
addi x3, x2, 7`;

const LOOP = `addi x1, x0, 3
addi x2, x0, 0
loop:
addi x2, x2, 1
addi x1, x1, -1
bne x1, x0, loop`;

const EQUIV_PROGRAMS = {
  chain: "addi x1, x0, 5\nadd x2, x1, x1\nadd x3, x2, x1\nadd x4, x3, x2",
  loadUse: LOAD_USE,
  copy: "addi x1, x0, 256\nlw x2, 0(x1)\nlw x3, 4(x1)\nadd x4, x2, x3\nsw x4, 8(x1)\nlw x5, 8(x1)",
  branch: BRANCH,
  loop: LOOP,
  war: "addi x1, x0, 256\nlw x3, 0(x1)\nadd x4, x2, x3\naddi x2, x0, 99\nadd x5, x4, x0",
  waw: "addi x1, x0, 256\nlw x2, 0(x1)\nadd x3, x2, x2\naddi x2, x0, 99\nadd x4, x3, x0",
  storeLoad: "addi x1, x0, 256\naddi x2, x0, 77\nsw x2, 12(x1)\nlw x3, 12(x1)\naddi x4, x0, 1\nadd x5, x3, x4",
};

function firstCycle(sim, idx, label) {
  const c = sim.cycles.find((snap) => snap.stage[idx] === label);
  return c ? c.cycle : null;
}

function stageSequence(sim, idx) {
  return sim.cycles.filter((c) => c.stage[idx] && c.stage[idx] !== "X").map((c) => c.stage[idx]);
}

test("비순차 실행은 모든 테스트 프로그램에서 순차 실행과 같은 결과를 낸다", () => {
  for (const [name, src] of Object.entries(EQUIV_PROGRAMS)) {
    const io = runIn(src);
    const oo = runOoo(src);
    assert.equal(oo.stats.aborted, false, name);
    assert.equal(oo.stats.runtimeErrors, 0, name);
    assert.deepEqual(oo.finalRegs, io.finalRegs, name + " regs");
    assert.deepEqual(oo.finalMem, io.finalMem, name + " mem");
    assert.equal(oo.instructions.length, io.instructions.length, name);
  }
});

test("로드가 끝나기를 기다리는 동안 독립 명령이 먼저 실행된다", () => {
  const r = runOoo(LOAD_USE);
  const loadEx = firstCycle(r, 1, "EX");
  const consumerEx = firstCycle(r, 2, "EX");
  const independentEx = firstCycle(r, 3, "EX");
  assert.ok(loadEx < independentEx);
  assert.ok(independentEx < consumerEx, "독립 addi가 로드 소비자보다 먼저 실행되어야 한다");
  // 소비자는 로드가 완료되기 전에는 실행되지 않는다 (완료 사이클에 바로 발급될 수는 있다)
  assert.ok(consumerEx >= r.cycles.find((c) => c.stage[1] === "W").cycle);
  assert.equal(r.finalRegs[3], 20);
  assert.equal(r.finalRegs[5], 14);
  // 로드 대기 중인 소비자는 ROB 패널에 대기 사유가 표시된다
  const waiting = r.cycles.flatMap((c) => c.entries).find((e) => e.idx === 2 && e.state === "wait");
  assert.deepEqual(waiting.waitingOn, [{ reg: 2, producer: 1 }]);
});

test("명령어는 프로그램 순서대로 커밋되고, 커밋 시점에만 레지스터가 바뀐다", () => {
  const r = runOoo(LOAD_USE);
  const commitCycle = (idx) => firstCycle(r, idx, "CM");
  for (let i = 0; i < r.instructions.length; i++) {
    assert.notEqual(commitCycle(i), null, `I${i} 커밋`);
    assert.equal(stageSequence(r, i).filter((s) => s === "CM").length, 1);
    if (i > 0) assert.ok(commitCycle(i) > commitCycle(i - 1), "커밋 순서");
  }
  const commitsPerCycle = r.cycles.flatMap((c) => c.stage.filter((s) => s === "CM").length);
  assert.ok(commitsPerCycle.every((n) => n <= 1));
  for (const c of r.cycles) {
    for (const w of c.writes) {
      assert.equal(c.committed.idx, w.idx);
      assert.deepEqual(c.regs[w.rd], w.value);
    }
  }
  assert.deepEqual(stageSequence(r, 0), ["EX", "W", "CM"]);
});

test("ROB 크기를 줄여도 결과가 같고 ROB 용량을 넘지 않는다", () => {
  const src = "addi x1, x0, 256\nlw x2, 0(x1)\nadd x3, x2, x2\nadd x4, x2, x2\nadd x5, x3, x4\naddi x6, x0, 7\naddi x7, x0, 3";
  const io = runIn(src);
  for (const robSize of [1, 2, 3, ROB_SIZE]) {
    const oo = runOoo(src, { robSize });
    assert.equal(oo.stats.aborted, false);
    assert.ok(oo.stats.maxRob <= robSize, `robSize ${robSize} 에서 maxRob ${oo.stats.maxRob}`);
    assert.deepEqual(oo.finalRegs, io.finalRegs);
    assert.ok(oo.cycles.every((c) => c.entries.length <= robSize));
  }
  const small = runOoo(src, { robSize: 2 });
  const big = runOoo(src, { robSize: ROB_SIZE });
  assert.ok(small.totalCycles >= big.totalCycles);
  assert.ok(big.stats.maxRob <= ROB_SIZE);
});

test("레지스터 이름 변경으로 WAR/WAW 해저드를 피한다", () => {
  const war = runOoo(EQUIV_PROGRAMS.war);
  assert.equal(war.finalRegs[2], 99);
  assert.equal(war.finalRegs[4], 10, "add x4는 덮어쓰기 전의 x2(0)를 읽어야 한다");
  assert.equal(war.finalRegs[5], 10);
  assert.equal(war.stats.flushes, 0);
  const waw = runOoo(EQUIV_PROGRAMS.waw);
  assert.equal(waw.finalRegs[2], 99, "나중 addi x2가 최종 값이어야 한다");
  assert.equal(waw.finalRegs[3], 20);
  assert.equal(waw.finalRegs[4], 20);
});

test("taken 분기는 잘못 예측한 경로의 명령을 ROB에서 플러시한다", () => {
  const r = runOoo(BRANCH);
  assert.equal(r.finalRegs[2], 0);
  assert.equal(r.finalRegs[3], 7);
  assert.equal(r.stats.branchesTaken, 1);
  assert.ok(r.stats.flushes >= 1);
  const flushCycle = r.cycles.find((c) => c.flushed.includes(3));
  assert.ok(flushCycle, "잘못된 경로 I3이 플러시되어야 한다");
  assert.equal(flushCycle.stage[3], "X");
  assert.equal(firstCycle(r, 3, "CM"), null, "플러시된 명령은 커밋되지 않는다");
  const ev = flushCycle.events.find((e) => e.type === "branch");
  assert.equal(ev.taken, true);
  assert.equal(ev.target, 4);
  assert.deepEqual(ev.flushed, [3]);
  // 잘못된 경로의 명령이 레지스터를 바꾸지 않는다
  assert.ok(r.cycles.every((c) => c.writes.every((w) => w.idx !== 3)));
});

test("스토어가 완료된 뒤에야 같은 주소의 로드가 메모리를 읽는다", () => {
  const r = runOoo(EQUIV_PROGRAMS.storeLoad);
  assert.equal(r.finalRegs[3], 77);
  assert.equal(r.finalRegs[5], 78);
  assert.equal(r.finalMem[67], 77);
  const storeDone = r.cycles.find((c) => c.stage[2] === "W").cycle;
  const loadEx = firstCycle(r, 3, "EX");
  assert.ok(loadEx >= storeDone, `load EX ${loadEx} < store 완료 ${storeDone}`);
  const c = r.cycles.find((snap) => snap.memOps.length === 2);
  assert.ok(c, "스토어와 로드가 같은 사이클에 처리된다");
  assert.deepEqual(c.memOps.map((m) => m.type), ["store", "load"]);
  assert.equal(c.memOps[1].value, 77);
});

test("루프와 분기가 있는 프로그램도 정확히 끝난다", () => {
  const r = runOoo(LOOP);
  assert.equal(r.stats.aborted, false);
  assert.equal(r.finalRegs[1], 0);
  assert.equal(r.finalRegs[2], 3);
  const br = runOoo(BRANCH);
  assert.equal(br.finalRegs[3], 7);
  assert.equal(br.stats.branchesTaken, 1);
});

test("잘못된 메모리 주소는 런타임 오류로 기록된다", () => {
  const r = runOoo("addi x1, x0, 2\nlw x2, 0(x1)");
  assert.equal(r.stats.runtimeErrors, 1);
  assert.ok(r.cycles.some((c) => c.error && c.error.includes("로드 주소 2")));
  assert.equal(r.finalRegs[2], 0);
});

test("끝나지 않는 루프는 사이클 한도에서 중단된다", () => {
  const r = runOoo("loop:\nbeq x0, x0, loop");
  assert.equal(r.stats.aborted, true);
  assert.ok(r.cycles.at(-1).error.includes("사이클 한도"));
  assert.ok(r.totalCycles < 300);
});

test("트레이스 구조: 사이클 번호, 단계 기호, ROB 항목이 일관된다", () => {
  const r = runOoo(LOAD_USE);
  assert.equal(r.totalCycles, r.cycles.length);
  r.cycles.forEach((c, i) => {
    assert.equal(c.cycle, i + 1);
    assert.equal(c.mode, "ooo");
    assert.equal(c.stage.length, r.instructions.length);
    for (const s of c.stage) {
      assert.ok(s === null || OOO_STAGE_ORDER.includes(s) || s === "X", `알 수 없는 단계 ${s}`);
    }
    for (const e of c.entries) {
      assert.ok(["wait", "exec", "done"].includes(e.state));
      assert.ok(c.stage[e.idx] !== null && c.stage[e.idx] !== "CM" && c.stage[e.idx] !== "X");
      if (e.state === "wait") assert.ok(Array.isArray(e.waitingOn));
    }
    assert.deepEqual(c.regsBefore, i === 0 ? new Array(32).fill(0) : r.cycles[i - 1].regs);
  });
  // 마지막 사이클에는 모든 명령이 커밋되어 ROB가 비어 있다
  assert.deepEqual(r.cycles.at(-1).entries, []);
  assert.equal(r.cycles.at(-1).stage.filter((s) => s === "CM").length, 1);
});

test("잘못된 경로의 스토어는 메모리를 바꾸지 않는다", () => {
  const src = "addi x1, x0, 256\nlw x2, 0(x1)\nbeq x2, x2, skip\nsw x2, 8(x1)\naddi x9, x0, 99\nskip:\nlw x3, 8(x1)\naddi x4, x3, 1";
  const oo = runOoo(src);
  const io = runIn(src);
  assert.equal(io.finalRegs[3], 30, "초기 메모리 [0x108] = 30");
  assert.deepEqual(oo.finalRegs, io.finalRegs);
  assert.equal(oo.finalMem[66], 30);
  assert.equal(oo.cycles.flatMap((c) => c.memOps).some((m) => m.type === "store"), false);
  assert.ok(oo.stats.flushes >= 1);
});

test("로드는 앞선 스토어가 커밋될 때까지 기다린다", () => {
  const r = runOoo(EQUIV_PROGRAMS.storeLoad);
  const storeCommit = firstCycle(r, 2, "CM");
  assert.ok(storeCommit, "스토어가 커밋되어야 한다");
  assert.ok(firstCycle(r, 3, "EX") >= storeCommit, "로드 발급은 스토어 커밋 이전이면 안 된다");
  const waitSnap = r.cycles.find((c) => c.entries.some((e) => e.idx === 3 && e.state === "wait" && e.waitingOn.some((w) => w.store && w.producer === 2)));
  assert.ok(waitSnap, "로드가 이전 스토어 커밋을 기다리는 것으로 표시된다");
});

test("비순차 실행은 일부 프로그램에서 순차 실행보다 빠르다", () => {
  const io = runIn(LOAD_USE);
  const oo = runOoo(LOAD_USE);
  assert.ok(oo.totalCycles < io.totalCycles);
  const demo = runOoo("addi x1, x0, 256\nlw x2, 0(x1)\nadd x3, x2, x2\naddi x4, x0, 7\nadd x5, x4, x4\nadd x6, x5, x2");
  const demoIn = runIn("addi x1, x0, 256\nlw x2, 0(x1)\nadd x3, x2, x2\naddi x4, x0, 7\nadd x5, x4, x4\nadd x6, x5, x2");
  assert.ok(demo.totalCycles <= demoIn.totalCycles);
  assert.deepEqual(demo.finalRegs, demoIn.finalRegs);
});
