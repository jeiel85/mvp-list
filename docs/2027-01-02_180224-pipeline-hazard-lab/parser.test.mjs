import test from "node:test";
import assert from "node:assert/strict";
import { parseProgram, registerList, stripComment } from "./parser.js";

test("기본 프로그램을 명령어와 필드로 파싱한다", () => {
  const p = parseProgram(`# 주석
addi x1, x0, 5
add x2, x1, x1   ; x2 = x1 + x1
lw x3, 256(x0)
sw x2, -4(x1)
beq x2, x3, end
end:
sub x4, x2, x3`);
  assert.equal(p.ok, true);
  assert.deepEqual(p.errors, []);
  assert.equal(p.instructions.length, 6);
  const [i0, i1, i2, i3, i4, i5] = p.instructions;
  assert.equal(i0.op, "addi");
  assert.deepEqual([i0.rd, i0.rs1, i0.imm, i0.writesRd, i0.usesRs1], [1, 0, 5, true, true]);
  assert.deepEqual([i1.op, i1.rd, i1.rs1, i1.rs2], ["add", 2, 1, 1]);
  assert.deepEqual([i2.isLoad, i2.rd, i2.rs1, i2.imm], [true, 3, 0, 256]);
  assert.deepEqual([i3.isStore, i3.rs2, i3.rs1, i3.imm, i3.writesRd], [true, 2, 1, -4, false]);
  assert.deepEqual([i4.isBranch, i4.target], [true, 5]);
  assert.equal(i5.op, "sub");
  assert.equal(i5.line, 8);
  assert.equal(p.labels.get("end"), 5);
});

test("레이블이 명령어와 같은 줄에 있어도 된다", () => {
  const p = parseProgram("start: addi x1, x0, 1\nbeq x0, x0, start");
  assert.equal(p.ok, true);
  assert.equal(p.instructions[1].target, 0);
});

test("의사 명령어 li, mv, nop을 addi로 바꾼다", () => {
  const p = parseProgram("li x1, 42\nmv x2, x1\nnop");
  assert.equal(p.ok, true);
  const [li, mv, nop] = p.instructions;
  assert.deepEqual([li.op, li.rd, li.rs1, li.imm, li.usesRs1], ["addi", 1, 0, 42, false]);
  assert.deepEqual([mv.op, mv.rd, mv.rs1, mv.imm, mv.usesRs1], ["addi", 2, 1, 0, true]);
  assert.deepEqual([nop.op, nop.rd, nop.rs1, nop.imm, nop.writesRd], ["addi", 0, 0, 0, true]);
  // 표시용 텍스트는 사용자가 쓴 그대로 둔다
  assert.equal(li.text, "li x1, 42");
  assert.equal(nop.text, "nop");
});

test("대문자 명령어/레지스터와 16진수 즉시값을 받아들인다", () => {
  const p = parseProgram("ADDI X1, X0, 0x100\nLW X2, 0X10(X1)");
  assert.equal(p.ok, true);
  assert.equal(p.instructions[0].imm, 256);
  assert.equal(p.instructions[1].imm, 16);
  assert.equal(p.instructions[1].rs1, 1);
});

test("숫자 분기 오프셋은 다음 명령어 기준 상대 주소다", () => {
  const p = parseProgram("beq x0, x0, 1\naddi x1, x0, 1\naddi x2, x0, 2");
  assert.equal(p.ok, true);
  assert.equal(p.instructions[0].target, 2);
  const back = parseProgram("loop: addi x1, x1, -1\nbne x1, x0, -2");
  assert.equal(back.ok, true);
  assert.equal(back.instructions[1].target, 0);
});

test("문법 오류를 줄 번호와 함께 모은다", () => {
  const p = parseProgram("add x1, x2\nfoo x1, x2, x3\nadd x32, x1, x2\naddi x1, x0, abc\nbeq x1, x2, nowhere\nlw x1, 0");
  assert.equal(p.ok, false);
  const lines = p.errors.map((e) => e.line);
  assert.deepEqual(lines, [1, 2, 3, 4, 5, 6]);
  assert.match(p.errors[2].message, /범위/);
  assert.match(p.errors[4].message, /레이블/);
  assert.match(p.errors[5].message, /메모리/);
});

test("레이블 중복과 범위 밖 분기 대상, 빈 프로그램을 거부한다", () => {
  const dup = parseProgram("a: addi x1, x0, 1\na: addi x2, x0, 2");
  assert.equal(dup.ok, false);
  assert.match(dup.errors[0].message, /중복/);
  const far = parseProgram("beq x0, x0, 5\naddi x1, x0, 1");
  assert.equal(far.ok, false);
  assert.match(far.errors[0].message, /범위/);
  const tail = parseProgram("beq x0, x0, end\naddi x1, x0, 1\nend:");
  assert.equal(tail.ok, false);
  assert.match(tail.errors[0].message, /뒤에/);
  const empty = parseProgram("  # 주석만 있음\n\n");
  assert.equal(empty.ok, false);
  assert.match(empty.errors[0].message, /명령어가 없습니다/);
});

test("사용한 레지스터를 모으고 기본 표시 레지스터를 보장한다", () => {
  const p = parseProgram("addi x9, x0, 1\nadd x10, x9, x0\nsw x10, 0(x12)");
  assert.equal(p.ok, true);
  assert.deepEqual(p.regsUsed, [0, 9, 10, 12]);
  assert.deepEqual(registerList(p.regsUsed), [0, 1, 2, 3, 4, 5, 6, 7, 9, 10, 12]);
  assert.deepEqual(registerList([]), [0, 1, 2, 3, 4, 5, 6, 7]);
});

test("주석 제거는 #과 ; 둘 다 지원한다", () => {
  assert.equal(stripComment("addi x1, x0, 1 # 설명").trim(), "addi x1, x0, 1");
  assert.equal(stripComment("addi x1, x0, 1 ; 설명").trim(), "addi x1, x0, 1");
});
