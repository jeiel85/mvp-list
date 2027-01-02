import test from "node:test";
import assert from "node:assert/strict";
import { parseProgram } from "./parser.js";
import { simulateInOrder, detectHazard, aluOp } from "./logic.js";

function run(src, opts = {}) {
  const p = parseProgram(src);
  assert.equal(p.ok, true, JSON.stringify(p.errors));
  return simulateInOrder(p.instructions, opts);
}

const CHAIN = `addi x1, x0, 5
add x2, x1, x1
add x3, x2, x1
add x4, x3, x2`;

const LOAD_USE = `addi x1, x0, 256
lw x2, 0(x1)
add x3, x2, x2
addi x4, x0, 1
add x5, x3, x4`;

test("해저드가 없는 프로그램은 명령어 수 + 4 사이클에 끝난다", () => {
  const r = run("add x3, x1, x2\nadd x4, x1, x2\nsub x5, x1, x2");
  assert.equal(r.totalCycles, 7);
  assert.equal(r.stats.stalls, 0);
  assert.equal(r.totalCycles, r.cycles.length);
  assert.deepEqual(r.cycles.map((c) => c.cycle), [1, 2, 3, 4, 5, 6, 7]);
  // 각 명령어는 IF→ID→EX→MEM→WB를 연속으로 지난다
  r.instructions.forEach((_, i) => {
    const seq = r.cycles.map((c) => c.stage[i]).filter(Boolean);
    assert.deepEqual(seq, ["IF", "ID", "EX", "MEM", "WB"]);
  });
});

test("전방전달이 있으면 ALU 사슬 해저드가 스톨 없이 해결된다", () => {
  const r = run(CHAIN, { forwarding: true, stalls: true });
  assert.equal(r.totalCycles, 8);
  assert.equal(r.stats.stalls, 0);
  assert.equal(r.stats.forwards, 6);
  assert.equal(r.finalRegs[4], 25);
  const forwardingCycles = r.cycles.filter((c) => c.forwards.length > 0).map((c) => c.cycle);
  assert.deepEqual(forwardingCycles, [4, 5, 6]);
  const fwd = r.cycles[5].forwards;
  assert.deepEqual(fwd.find((f) => f.reg === 2), { idx: 3, from: "MEM/WB", to: "EX", reg: 2, value: 10 });
  assert.deepEqual(fwd.find((f) => f.reg === 3), { idx: 3, from: "EX/MEM", to: "EX", reg: 3, value: 15 });
});

test("전방전달이 없으면 RAW 해저드마다 2사이클씩 스톨한다", () => {
  const r = run(CHAIN, { forwarding: false, stalls: true });
  assert.equal(r.totalCycles, 14);
  assert.equal(r.stats.stalls, 6);
  assert.equal(r.stats.forwards, 0);
  assert.equal(r.stats.hazardIgnored, 0);
  assert.equal(r.finalRegs[4], 25);
  const stalled = r.cycles.filter((c) => c.stall);
  assert.equal(stalled.length, 6);
  assert.ok(stalled.every((c) => c.stall.kind === "raw" && c.stall.message.includes("RAW")));
  assert.ok(r.cycles.some((c) => c.stage.includes("ST")));
  // WB에서 쓰고 같은 사이클 ID에서 읽어오는지 확인 (x1=5)
  const c5 = r.cycles[4];
  assert.deepEqual(c5.writes, [{ idx: 0, rd: 1, value: 5 }]);
});

test("로드-사용 해저드는 전방전달 시 1사이클, 없으면 2사이클 스톨한다", () => {
  const fwd = run(LOAD_USE, { forwarding: true, stalls: true });
  assert.equal(fwd.totalCycles, 10);
  assert.equal(fwd.stats.stalls, 1);
  assert.equal(fwd.stats.loadUseStalls, 1);
  assert.equal(fwd.stats.hazardIgnored, 0);
  assert.equal(fwd.finalRegs[5], 21);
  const stall = fwd.cycles.find((c) => c.stall);
  assert.equal(stall.stall.kind, "load-use");
  assert.equal(stall.stall.reg, 2);
  assert.equal(stall.stall.producer, 1);
  assert.equal(stall.stall.consumer, 2);
  assert.equal(stall.stage[2], "ST");
  assert.equal(fwd.stats.memoryOps, 1);
  assert.deepEqual(fwd.cycles.find((c) => c.memOps.length).memOps[0], { idx: 1, type: "load", addr: 256, value: 10 });

  const noFwd = run(LOAD_USE, { forwarding: false, stalls: true });
  assert.equal(noFwd.totalCycles, 15);
  assert.equal(noFwd.stats.stalls, 6);
  assert.equal(noFwd.finalRegs[5], 21);
  assert.ok(noFwd.cycles.some((c) => c.stall && c.stall.kind === "raw"));
});

test("충분히 떨어진 의존성은 전방전달 없이도 스톨이 없다", () => {
  const src = "addi x1, x0, 7\naddi x2, x0, 1\naddi x3, x0, 2\naddi x5, x0, 3\nadd x4, x1, x2";
  const r = run(src, { forwarding: false, stalls: true });
  assert.equal(r.totalCycles, 9);
  assert.equal(r.stats.stalls, 0);
  assert.equal(r.stats.hazardIgnored, 0);
  assert.equal(r.finalRegs[4], 8);
});

test("스톨과 전방전달을 모두 끄면 해저드를 무시해 잘못된 값을 낳는다", () => {
  const r = run(CHAIN, { forwarding: false, stalls: false });
  assert.equal(r.totalCycles, 8);
  assert.equal(r.stats.stalls, 0);
  assert.equal(r.stats.hazardIgnored, 3);
  assert.notEqual(r.finalRegs[4], 25);
  assert.ok(r.cycles.some((c) => c.hazardIgnored && c.hazardIgnored.message.includes("해저드 무시")));
});

test("스톨 없이 전방전달만 켜면 load-use 해저드가 표시되고 값이 틀린다", () => {
  const r = run(LOAD_USE, { forwarding: true, stalls: false });
  assert.equal(r.stats.stalls, 0);
  assert.equal(r.stats.hazardIgnored, 1);
  assert.notEqual(r.finalRegs[5], 21);
  const ign = r.cycles.find((c) => c.hazardIgnored);
  assert.equal(ign.hazardIgnored.reg, 2);
  assert.equal(ign.hazardIgnored.producer, 1);
  assert.equal(ign.hazardIgnored.consumer, 2);
});

test("x0은 항상 0이고 x0 쓰기는 해저드를 만들지 않는다", () => {
  const r = run("addi x0, x0, 5\nadd x1, x0, x0\naddi x0, x0, 9", { forwarding: false, stalls: true });
  assert.equal(r.stats.stalls, 0);
  assert.equal(r.finalRegs[0], 0);
  assert.equal(r.finalRegs[1], 0);
  assert.ok(r.cycles.flatMap((c) => c.writes).every((w) => w.rd !== 0));
});

test("메모리 로드/스토어가 값을 저장하고 다시 읽는다", () => {
  const r = run(`addi x1, x0, 256
lw x2, 0(x1)
lw x3, 4(x1)
add x4, x2, x3
sw x4, 8(x1)
lw x5, 8(x1)`);
  assert.equal(r.finalRegs[5], 30);
  assert.equal(r.finalMem[66], 30);
  assert.equal(r.finalMem[64], 10);
  assert.equal(r.finalMem[65], 20);
  assert.equal(r.stats.runtimeErrors, 0);
  const types = r.cycles.flatMap((c) => c.memOps.map((m) => m.type));
  assert.deepEqual(types, ["load", "load", "store", "load"]);
  const store = r.cycles.flatMap((c) => c.memOps).find((m) => m.type === "store");
  assert.deepEqual(store, { idx: 4, type: "store", addr: 264, value: 30 });
});

test("잘못된 메모리 주소는 런타임 오류로 기록된다", () => {
  const r = run("addi x1, x0, 2\nlw x2, 0(x1)");
  assert.equal(r.stats.runtimeErrors, 1);
  assert.equal(r.finalRegs[2], 0);
  const err = r.cycles.find((c) => c.error);
  assert.match(err.error, /로드 주소 2/);
});

test("taken 분기는 잘못 가져온 명령을 플러시하고 대상부터 다시 가져온다", () => {
  const src = `addi x1, x0, 3
addi x2, x0, 0
beq x1, x1, skip
addi x2, x0, 99
skip:
addi x3, x2, 7`;
  const r = run(src, { forwarding: true, stalls: true });
  assert.equal(r.finalRegs[2], 0);
  assert.equal(r.finalRegs[3], 7);
  assert.equal(r.stats.branchesTaken, 1);
  assert.equal(r.stats.flushed, 2);
  const c5 = r.cycles[4];
  assert.deepEqual(c5.branch, { idx: 2, taken: true, predicted: null, target: 4 });
  assert.deepEqual(c5.flushed, [3, 4]);
  assert.equal(c5.stage[3], "X");
  assert.equal(c5.stage[4], "X");
  // 플러시된 명령은 실제로 실행되지 않는다
  assert.ok(r.cycles.every((c) => c.stage[3] !== "WB"));
  assert.equal(r.totalCycles, 10);
});

test("not-taken 분기는 다음 명령을 그대로 실행한다", () => {
  const r = run("addi x1, x0, 1\nbeq x1, x0, skip\naddi x2, x0, 5\nskip:\naddi x3, x2, 1");
  assert.equal(r.finalRegs[2], 5);
  assert.equal(r.finalRegs[3], 6);
  assert.equal(r.stats.branchesTaken, 0);
  assert.equal(r.stats.flushed, 0);
  assert.equal(r.totalCycles, 8);
  const b = r.cycles.find((c) => c.branch);
  assert.equal(b.branch.taken, false);
});

test("분기 피연산자도 전방전달과 스톨 대상이다", () => {
  const src = "addi x1, x0, 3\nbeq x1, x1, skip\naddi x2, x0, 9\nskip:\naddi x3, x0, 1";
  const fwd = run(src, { forwarding: true, stalls: true });
  assert.equal(fwd.stats.stalls, 0);
  assert.equal(fwd.finalRegs[2], 0);
  assert.equal(fwd.finalRegs[3], 1);
  assert.equal(fwd.stats.branchesTaken, 1);
  const noFwd = run(src, { forwarding: false, stalls: true });
  assert.equal(noFwd.stats.stalls, 2);
  assert.equal(noFwd.finalRegs[3], 1);
  assert.equal(noFwd.finalRegs[2], 0);
});

test("뒤로 분기하는 루프가 정확히 반복된다", () => {
  const r = run(`addi x1, x0, 3
addi x2, x0, 0
loop:
addi x2, x2, 1
addi x1, x1, -1
bne x1, x0, loop`);
  assert.equal(r.stats.aborted, false);
  assert.equal(r.finalRegs[1], 0);
  assert.equal(r.finalRegs[2], 3);
  assert.equal(r.stats.branchesTaken, 2);
  assert.equal(r.totalCycles, 19);
});

test("끝나지 않는 루프는 사이클 한도에서 중단되고 오류를 남긴다", () => {
  const r = run("loop:\nbeq x0, x0, loop");
  assert.equal(r.stats.aborted, true);
  assert.ok(r.cycles.at(-1).error.includes("사이클 한도"));
  assert.ok(r.totalCycles < 200);
});

test("사이클별 writes를 순서대로 적용하면 finalRegs와 같다", () => {
  const r = run(LOAD_USE + "\nsw x5, 12(x1)");
  const regs = new Array(32).fill(0);
  for (const c of r.cycles) for (const w of c.writes) regs[w.rd] = w.value;
  assert.deepEqual(regs, r.finalRegs);
  for (const c of r.cycles) {
    assert.deepEqual(c.regsBefore, c.cycle === 1 ? new Array(32).fill(0) : r.cycles[c.cycle - 2].regs);
  }
});

test("detectHazard는 전방전달 설정에 따라 다른 해저드를 돌려준다", () => {
  const p = parseProgram("addi x1, x0, 1\nlw x2, 0(x1)\nadd x3, x2, x1");
  const instr = p.instructions[2];
  const latches = { ex: { idx: 1, rd: 2, regWrite: true, isLoad: true }, memE: null, wb: null };
  assert.equal(detectHazard(instr, latches, false).kind, "raw");
  assert.equal(detectHazard(instr, latches, true).kind, "load-use");
  assert.equal(detectHazard(p.instructions[0], { ex: null, memE: null, wb: null }, false), null);
  assert.equal(aluOp("sub", 3, 10), -7);
  assert.equal(aluOp("and", 6, 3), 2);
  assert.equal(aluOp("or", 4, 1), 5);
});
