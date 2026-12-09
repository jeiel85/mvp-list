import test from "node:test";
import assert from "node:assert/strict";
import {
  parseFormula, formulaToString, formulaEquals, collectVars, evaluate,
  truthTable, checkInference, assignmentText, ParseError, tokenize,
} from "./logic.js";

test("연산자 우선순위: ∧가 ∨보다, ∨가 →보다 세다", () => {
  const ast = parseFormula("p & q | r -> s");
  assert.equal(ast.type, "imp");
  assert.equal(ast.a.type, "or");
  assert.equal(ast.a.a.type, "and");
  assert.equal(ast.a.b.name, "r");
  assert.equal(ast.b.name, "s");
});

test("부정은 가장 세게 묶인다", () => {
  const ast = parseFormula("~p & q");
  assert.equal(ast.type, "and");
  assert.equal(ast.a.type, "not");
  assert.equal(ast.a.a.name, "p");
});

test("→는 오른쪽 결합, ∧는 왼쪽 결합", () => {
  const imp = parseFormula("p -> q -> r");
  assert.equal(imp.type, "imp");
  assert.equal(imp.a.name, "p");
  assert.equal(imp.b.type, "imp");
  const and = parseFormula("p & q & r");
  assert.equal(and.type, "and");
  assert.equal(and.a.type, "and");
  assert.equal(and.b.name, "r");
});

test("ASCII 별칭과 유니코드 기호를 모두 읽는다", () => {
  assert.ok(formulaEquals(parseFormula("~p & q"), parseFormula("¬p ∧ q")));
  assert.ok(formulaEquals(parseFormula("p | q"), parseFormula("p ∨ q")));
  assert.ok(formulaEquals(parseFormula("p <-> q"), parseFormula("p ↔ q")));
  assert.ok(formulaEquals(parseFormula("p => q"), parseFormula("p → q")));
  assert.ok(formulaEquals(parseFormula("not p"), parseFormula("!p")));
});

test("불필요한 괄호는 표시에서 정리된다", () => {
  assert.equal(formulaToString(parseFormula("(p | q) & ~r")), "(p ∨ q) ∧ ¬r");
  assert.equal(formulaToString(parseFormula("p -> (q -> r)")), "p → q → r");
  assert.equal(formulaToString(parseFormula("(p -> q) -> r")), "(p → q) → r");
  assert.equal(formulaToString(parseFormula("~~(p & q)")), "¬¬(p ∧ q)");
});

test("잘못된 식은 위치와 함께 ParseError를 낸다", () => {
  assert.throws(() => parseFormula(""), ParseError);
  assert.throws(() => parseFormula("(p & q"), /닫는 괄호/);
  assert.throws(() => parseFormula("p &"), /변수나/);
  assert.throws(() => parseFormula("()"), /빈 괄호/);
  assert.throws(() => parseFormula("p # q"), /알 수 없는 문자/);
  assert.throws(() => parseFormula("p q"), /해석할 수 없습니다/);
  assert.equal(tokenize("p∧q").length, 3);
});

test("평가: 모든 연결사를 계산한다", () => {
  const env = { p: true, q: false };
  assert.equal(evaluate(parseFormula("p & q"), env), false);
  assert.equal(evaluate(parseFormula("p | q"), env), true);
  assert.equal(evaluate(parseFormula("~p"), env), false);
  assert.equal(evaluate(parseFormula("p -> q"), env), false);
  assert.equal(evaluate(parseFormula("q -> p"), env), true);
  assert.equal(evaluate(parseFormula("p <-> q"), env), false);
  assert.equal(evaluate(parseFormula("⊥"), env), false);
});

test("변수 수집은 중복 없이 정렬 가능한 집합을 준다", () => {
  const vars = collectVars(parseFormula("(p & q) | (q & ~r)"));
  assert.deepEqual([...vars].sort(), ["p", "q", "r"]);
});

test("진리표: 변수 1개 항진식과 부분식 열", () => {
  const data = truthTable("p | ~p");
  assert.deepEqual(data.vars, ["p"]);
  assert.equal(data.rows.length, 2);
  assert.equal(data.isTautology, true);
  assert.equal(data.isContradiction, false);
  assert.ok(data.columns.some((c) => c.text === "¬p"));
  assert.ok(data.columns.some((c) => c.text === "p ∨ ¬p"));
  assert.equal(data.rows[0].main, true);
  assert.equal(data.rows[1].main, true);
});

test("진리표: 모순식과 우연식", () => {
  const contradiction = truthTable("p & ~p");
  assert.equal(contradiction.isContradiction, true);
  assert.equal(contradiction.isSatisfiable, false);
  const contingent = truthTable("p & q");
  assert.equal(contingent.isTautology, false);
  assert.equal(contingent.isContradiction, false);
  assert.equal(contingent.isSatisfiable, true);
});

test("진리표: 변수 4개는 16행이고 첫 변수가 가장 느리게 변한다", () => {
  const data = truthTable("(p & q) -> (r | s)");
  assert.equal(data.vars.length, 4);
  assert.equal(data.rows.length, 16);
  assert.deepEqual(data.rows[0].assignment, { p: false, q: false, r: false, s: false });
  assert.deepEqual(data.rows[15].assignment, { p: true, q: true, r: true, s: true });
  assert.equal(data.rows[0].main, true);
});

test("진리표: 변수가 7개를 넘으면 거부한다", () => {
  assert.throws(() => truthTable("p|q|r|s|t|u|v"), /최대 6개/);
});

test("반례: 잘못된 추론에서 거짓 결론 조합을 찾는다", () => {
  const result = checkInference(["p → q", "q"], "p");
  assert.equal(result.valid, false);
  assert.deepEqual(result.counterexample.assignment, { p: false, q: true });
  assert.equal(result.counterexampleCount, 1);
});

test("반례: 타당한 추론에는 반례가 없다", () => {
  const result = checkInference(["p → q", "p"], "q");
  assert.equal(result.valid, true);
  assert.equal(result.counterexample, null);
  assert.equal(result.counterexampleCount, 0);
});

test("반례: 전제가 없으면 결론의 항진 여부를 본다", () => {
  assert.equal(checkInference([], "p | ~p").valid, true);
  assert.equal(checkInference([], "p & q").valid, false);
});

test("반례: 전제 오류는 어느 전제인지 알려 준다", () => {
  assert.throws(() => checkInference(["p &"], "p"), /전제 'p &'/);
});

test("대입 문자열은 참·거짓을 한국어로 보여 준다", () => {
  assert.equal(assignmentText({ p: true, q: false }, ["p", "q"]), "p=참, q=거짓");
  assert.equal(assignmentText({}, []), "(변수 없음)");
});

test("변수 없는 상수식도 열이 있는 표를 만든다", () => {
  const data = truthTable("⊥");
  assert.equal(data.vars.length, 0);
  assert.equal(data.rows.length, 1);
  assert.equal(data.columns.length, 1);
  assert.equal(data.columns[0].text, "⊥");
  assert.equal(data.rows[0].main, false);
  assert.equal(data.isContradiction, true);
});

test("반례: 결론 오류도 맥락과 함께 알려 준다", () => {
  assert.throws(() => checkInference(["p"], "q &"), /결론 'q &'/);
});
