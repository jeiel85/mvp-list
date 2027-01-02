import test from "node:test";
import assert from "node:assert/strict";
import {
  encodeShare, decodeShare, makeShareHash, parseShareHash, buildExportJson,
} from "./share.js";
import { SAMPLES, DEFAULT_SAMPLE_ID, getSample } from "./samples.js";
import { parseProgram } from "./parser.js";
import { simulateProgram } from "./sim.js";

test("공유 토큰은 한글과 기호가 섞인 프로그램도 왕복한다", () => {
  const program = "# 더하기 ✨\naddi x1, x0, 5 ; 주석\nadd x2, x1, x1";
  const token = encodeShare({ v: 1, p: program, m: "ooo", f: false, s: true });
  assert.match(token, /^[A-Za-z0-9_-]+$/);
  const back = decodeShare(token);
  assert.deepEqual(back, { program, mode: "ooo", forwarding: false, stalls: true });
});

test("공유 해시를 만들고 다시 읽는다", () => {
  const config = { mode: "inorder", forwarding: true, stalls: false };
  const hash = makeShareHash("addi x1, x0, 1", config);
  assert.match(hash, /^#p=/);
  assert.deepEqual(parseShareHash(hash), { program: "addi x1, x0, 1", ...config });
  assert.equal(parseShareHash("#other=1"), null);
  assert.equal(parseShareHash(""), null);
  assert.equal(parseShareHash(null), null);
});

test("잘못된 공유 토큰은 null을 돌려준다", () => {
  assert.equal(decodeShare(""), null);
  assert.equal(decodeShare("!!!"), null);
  assert.equal(decodeShare("aGVsbG8"), null);
  const wrongVersion = encodeShare({ v: 2, p: "addi x1, x0, 1" });
  assert.equal(decodeShare(wrongVersion), null);
  const wrongProgram = encodeShare({ v: 1, p: 123 });
  assert.equal(decodeShare(wrongProgram), null);
  assert.equal(decodeShare(undefined), null);
  const tooLong = encodeShare({ v: 1, p: "x".repeat(20001) });
  assert.equal(decodeShare(tooLong), null);
});

test("내보내기 JSON에 프로그램과 설정이 들어간다", () => {
  const json = buildExportJson("addi x1, x0, 2", { mode: "ooo", forwarding: false, stalls: true });
  const data = JSON.parse(json);
  assert.equal(data.app, "pipeline-hazard-lab");
  assert.equal(data.version, 1);
  assert.equal(data.program, "addi x1, x0, 2");
  assert.equal(data.mode, "ooo");
  assert.equal(data.forwarding, false);
  assert.equal(data.stalls, true);
  assert.ok(!Number.isNaN(Date.parse(data.exportedAt)));
});

test("모든 예제 프로그램이 파싱되고 끝까지 실행된다", () => {
  assert.ok(SAMPLES.length >= 5);
  assert.equal(getSample(DEFAULT_SAMPLE_ID).id, "basic");
  assert.equal(getSample("nope"), null);
  for (const s of SAMPLES) {
    const p = parseProgram(s.program);
    assert.equal(p.ok, true, `${s.id}: ${JSON.stringify(p.errors)}`);
    const r = simulateProgram(p.instructions, { ...s, mode: s.mode });
    assert.equal(r.mode, s.mode);
    assert.equal(r.stats.aborted, false, `${s.id} 중단`);
    assert.equal(r.stats.runtimeErrors, 0, `${s.id} 런타임 오류`);
    assert.ok(r.totalCycles > 0 && r.totalCycles < 60, `${s.id} 사이클 ${r.totalCycles}`);
    assert.equal(r.cycles.length, r.totalCycles);
  }
  const basic = simulateProgram(parseProgram(getSample("basic").program).instructions, { mode: "inorder", forwarding: true, stalls: true });
  assert.equal(basic.finalRegs[4], 25);
  const mem = simulateProgram(parseProgram(getSample("memcopy").program).instructions, { mode: "inorder", forwarding: true, stalls: true });
  assert.equal(mem.finalRegs[5], 30);
  const br = simulateProgram(parseProgram(getSample("branch").program).instructions, { mode: "inorder", forwarding: true, stalls: true });
  assert.equal(br.finalRegs[2], 0);
  assert.equal(br.finalRegs[3], 7);
});

test("비순차 모드 예제는 같은 프로그램을 순차 모드로 돌린 것과 결과가 같다", () => {
  for (const s of SAMPLES) {
    const p = parseProgram(s.program);
    const inOrder = simulateProgram(p.instructions, { mode: "inorder", forwarding: true, stalls: true });
    const ooo = simulateProgram(p.instructions, { mode: "ooo" });
    assert.deepEqual(ooo.finalRegs, inOrder.finalRegs, s.id);
    assert.equal(ooo.stats.aborted, false, s.id);
  }
});
