// 자연연역 증명 검사기. 줄 목록을 받아 각 줄의 규칙과 인용을 검증한다.
import {
  parseFormula, formulaToString, formulaEquals, isBot, isImp,
} from "./logic.js";

export const RULES = [
  { id: "premise", label: "전제", refs: 0, help: "문제에서 주어진 전제를 적습니다. 들여쓰기 없이 씁니다." },
  { id: "assume", label: "가정", refs: 0, help: "조건 도입·부정 도입에 쓸 하위 증명을 엽니다." },
  { id: "reit", label: "반복 (R)", refs: 1, help: "앞의 줄을 그대로 다시 씁니다." },
  { id: "andi", label: "연언 도입 (∧I)", refs: 2, help: "A와 B에서 A∧B를 얻습니다." },
  { id: "ande", label: "연언 제거 (∧E)", refs: 1, help: "A∧B에서 A 또는 B를 얻습니다." },
  { id: "ori", label: "선언 도입 (∨I)", refs: 1, help: "A에서 A∨B 또는 B∨A를 얻습니다." },
  { id: "ore", label: "선언 제거 (∨E)", refs: 3, help: "A∨B, A→C, B→C에서 C를 얻습니다." },
  { id: "impE", label: "조건 제거 (→E)", refs: 2, help: "A→B와 A에서 B를 얻습니다." },
  { id: "impI", label: "조건 도입 (→I)", refs: 2, help: "가정 A 아래에서 B를 얻었으면 A→B를 얻습니다." },
  { id: "iffI", label: "쌍조건 도입 (↔I)", refs: 2, help: "A→B와 B→A에서 A↔B를 얻습니다." },
  { id: "iffE", label: "쌍조건 제거 (↔E)", refs: 2, help: "A↔B와 A에서 B를, A↔B와 B에서 A를 얻습니다." },
  { id: "notE", label: "부정 제거 (¬E)", refs: 2, help: "A와 ¬A에서 모순 ⊥을 얻습니다." },
  { id: "notI", label: "부정 도입 (¬I)", refs: 2, help: "가정 A 아래에서 ⊥를 얻었으면 ¬A를 얻습니다." },
  { id: "botE", label: "폭발 (⊥E)", refs: 1, help: "모순 ⊥에서 어떤 식이든 얻습니다." },
  { id: "dne", label: "이중 부정 제거 (DNE)", refs: 1, help: "¬¬A에서 A를 얻습니다." },
];

const RULE_MAP = new Map(RULES.map((r) => [r.id, r]));

export function ruleLabel(id) {
  return RULE_MAP.get(id)?.label ?? id;
}

function sameAst(x, y) {
  return Boolean(x && y && formulaEquals(x, y));
}

function implicationParts(node) {
  return node && isImp(node) ? { from: node.a, to: node.b } : null;
}

export function checkProof(lines, goalInput = "") {
  const list = Array.isArray(lines) ? lines : [];
  const info = [];
  const byId = new Map();
  const stack = [];
  let allOk = true;

  list.forEach((line, index) => {
    const id = String(line?.id ?? index);
    const rawFormula = String(line?.formula ?? "");
    const rule = String(line?.rule ?? "");
    const ruleDef = RULE_MAP.get(rule);
    const errors = [];
    let depth = Number(line?.depth ?? 0);
    if (!Number.isInteger(depth) || depth < 0) {
      errors.push("들여쓰기 깊이가 올바르지 않습니다.");
      depth = 0;
    }
    let ast = null;
    try {
      ast = parseFormula(rawFormula);
    } catch (err) {
      errors.push(`식 오류: ${err.message}`);
    }

    if (index === 0 && depth > 1) {
      errors.push("첫 줄은 들여쓰기 0 또는 1이어야 합니다.");
      depth = 1;
    } else if (index > 0 && depth > stack.length + 1) {
      errors.push("들여쓰기는 한 단계씩만 늘릴 수 있습니다.");
      depth = stack.length + 1;
    }
    while (stack.length > depth) stack.pop();
    if (depth === stack.length + 1) {
      if (rule !== "assume") errors.push("들여쓰기를 늘리려면 '가정' 규칙을 쓰세요.");
      else stack.push(id);
    } else if (rule === "assume") {
      errors.push("'가정'은 새 하위 증명을 열 때만 쓸 수 있습니다.");
    }
    if (!ruleDef) errors.push("검증할 수 없는 규칙입니다. 규칙을 골라 주세요.");
    const openAssumptions = stack.slice();

    const rawRefs = Array.isArray(line?.refs) ? line.refs.map(String) : [];
    const resolved = rawRefs.map((refId) => {
      const target = byId.get(refId);
      if (!target) {
        errors.push("인용한 줄을 찾을 수 없습니다.");
        return null;
      }
      if (target.index >= index) {
        errors.push("이미 지나간 줄만 인용할 수 있습니다.");
        return null;
      }
      return target;
    });
    if (ruleDef && rawRefs.length !== ruleDef.refs) {
      errors.push(`이 규칙은 ${ruleDef.refs}개의 줄을 인용해야 합니다.`);
    }

    const discharging = rule === "impI" || rule === "notI";
    if (!discharging) {
      const currentScope = new Set(openAssumptions);
      for (const target of resolved) {
        if (!target) continue;
        if (!target.openAssumptions.every((a) => currentScope.has(a))) {
          errors.push("인용한 줄이 지금 범위 밖에 있습니다. 하위 증명을 닫은 뒤에는 그 안의 줄을 쓸 수 없습니다.");
          break;
        }
      }
    }

    const refAst = resolved.map((t) => (t ? t.ast : null));
    const need = (n) => ast && refAst[n];
    const bad = (msg) => errors.push(msg);

    if (ast && ruleDef) {
      switch (rule) {
        case "premise":
          if (depth !== 0) bad("전제는 들여쓰기 없이 써야 합니다.");
          break;
        case "assume":
          break;
        case "reit":
          if (need(0) && !sameAst(ast, refAst[0])) bad("R은 인용한 줄과 같은 식이어야 합니다.");
          break;
        case "andi":
          if (need(0) && need(1)) {
            if (ast.type !== "and" ||
              !((sameAst(refAst[0], ast.a) && sameAst(refAst[1], ast.b)) ||
                (sameAst(refAst[0], ast.b) && sameAst(refAst[1], ast.a)))) {
              bad("∧I는 두 줄 A, B에서 A∧B를 만들어야 합니다.");
            }
          } else if (!need(0) || !need(1)) bad("∧I는 두 줄을 인용해야 합니다.");
          break;
        case "ande":
          if (need(0)) {
            if (refAst[0].type !== "and" ||
              !(sameAst(ast, refAst[0].a) || sameAst(ast, refAst[0].b))) {
              bad("∧E는 A∧B에서 A 또는 B를 얻을 때만 쓸 수 있습니다.");
            }
          }
          break;
        case "ori":
          if (need(0)) {
            if (ast.type !== "or" ||
              !(sameAst(refAst[0], ast.a) || sameAst(refAst[0], ast.b))) {
              bad("∨I는 A에서 A∨B 또는 B∨A를 얻을 때만 쓸 수 있습니다.");
            }
          }
          break;
        case "ore": {
          if (need(0) && need(1) && need(2)) {
            const disj = refAst[0];
            const left = implicationParts(refAst[1]);
            const right = implicationParts(refAst[2]);
            const ok =
              disj.type === "or" && left && right &&
              sameAst(left.to, right.to) &&
              ((sameAst(left.from, disj.a) && sameAst(right.from, disj.b)) ||
                (sameAst(left.from, disj.b) && sameAst(right.from, disj.a))) &&
              sameAst(ast, left.to);
            if (!ok) bad("∨E는 A∨B, A→C, B→C에서 C를 얻어야 합니다.");
          }
          break;
        }
        case "impE": {
          if (need(0) && need(1)) {
            const first = implicationParts(refAst[0]);
            const second = implicationParts(refAst[1]);
            const ok =
              (first && sameAst(refAst[1], first.from) && sameAst(ast, first.to)) ||
              (second && sameAst(refAst[0], second.from) && sameAst(ast, second.to));
            if (!ok) bad("→E는 A→B와 A에서 B를 얻어야 합니다.");
          }
          break;
        }
        case "impI": {
          if (need(0) && need(1)) {
            const assumption = resolved[0];
            const body = resolved[1];
            const scope = new Set(openAssumptions);
            if (!assumption || assumption.rule !== "assume") {
              bad("→I는 첫 번째 인용이 '가정' 줄이어야 합니다.");
            } else if (!body || !body.openAssumptions.includes(assumption.id)) {
              bad("→I의 두 번째 인용은 그 가정 안에서 나온 줄이어야 합니다.");
            } else if (scope.has(assumption.id)) {
              bad("→I를 쓰기 전에 하위 증명을 닫아야 합니다.");
            } else if (!body.openAssumptions.filter((a) => a !== assumption.id).every((a) => scope.has(a))) {
              bad("→I의 가정 안에 남은 다른 가정이 있습니다.");
            } else if (ast.type !== "imp" ||
              !sameAst(ast.a, assumption.ast) || !sameAst(ast.b, body.ast)) {
              bad("→I의 결론은 '가정 → 그 안에서 얻은 식'이어야 합니다.");
            }
          }
          break;
        }
        case "notI": {
          if (need(0) && need(1)) {
            const assumption = resolved[0];
            const body = resolved[1];
            const scope = new Set(openAssumptions);
            if (!assumption || assumption.rule !== "assume") {
              bad("¬I는 첫 번째 인용이 '가정' 줄이어야 합니다.");
            } else if (!body || !isBot(body.ast) || !body.openAssumptions.includes(assumption.id)) {
              bad("¬I의 두 번째 인용은 그 가정 안에서 얻은 모순 ⊥여야 합니다.");
            } else if (scope.has(assumption.id)) {
              bad("¬I를 쓰기 전에 하위 증명을 닫아야 합니다.");
            } else if (!body.openAssumptions.filter((a) => a !== assumption.id).every((a) => scope.has(a))) {
              bad("¬I의 가정 안에 남은 다른 가정이 있습니다.");
            } else if (ast.type !== "not" || !sameAst(ast.a, assumption.ast)) {
              bad("¬I의 결론은 '¬(가정)'이어야 합니다.");
            }
          }
          break;
        }
        case "iffI": {
          if (need(0) && need(1)) {
            const left = implicationParts(refAst[0]);
            const right = implicationParts(refAst[1]);
            const ok =
              left && right && ast.type === "iff" &&
              ((sameAst(ast.a, left.from) && sameAst(ast.b, left.to) &&
                sameAst(ast.a, right.to) && sameAst(ast.b, right.from)) ||
                (sameAst(ast.a, right.from) && sameAst(ast.b, right.to) &&
                  sameAst(ast.a, left.to) && sameAst(ast.b, left.from)));
            if (!ok) bad("↔I는 A→B와 B→A에서 A↔B를 얻어야 합니다.");
          }
          break;
        }
        case "iffE": {
          if (need(0) && need(1)) {
            const first = refAst[0].type === "iff" ? refAst[0] : null;
            const second = refAst[1].type === "iff" ? refAst[1] : null;
            const ok =
              (first && sameAst(refAst[1], first.a) && sameAst(ast, first.b)) ||
              (first && sameAst(refAst[1], first.b) && sameAst(ast, first.a)) ||
              (second && sameAst(refAst[0], second.a) && sameAst(ast, second.b)) ||
              (second && sameAst(refAst[0], second.b) && sameAst(ast, second.a));
            if (!ok) bad("↔E는 A↔B와 A에서 B를, 또는 A↔B와 B에서 A를 얻어야 합니다.");
          }
          break;
        }
        case "notE":
          if (need(0) && need(1)) {
            const one = refAst[0];
            const two = refAst[1];
            const ok = isBot(ast) &&
              ((one.type === "not" && sameAst(one.a, two)) ||
                (two.type === "not" && sameAst(two.a, one)));
            if (!ok) bad("¬E는 A와 ¬A에서 ⊥를 얻어야 합니다.");
          }
          break;
        case "botE":
          if (need(0) && !isBot(refAst[0])) bad("⊥E는 모순 ⊥ 줄을 인용해야 합니다.");
          break;
        case "dne":
          if (need(0)) {
            if (refAst[0].type !== "not" || refAst[0].a.type !== "not" ||
              !sameAst(ast, refAst[0].a.a)) {
              bad("DNE는 ¬¬A에서 A를 얻을 때만 쓸 수 있습니다.");
            }
          }
          break;
        default:
          break;
      }
    }

    const uniqueErrors = [...new Set(errors)];
    const ok = uniqueErrors.length === 0;
    allOk = allOk && ok;
    const entry = {
      id,
      index,
      number: index + 1,
      depth,
      rule,
      ruleLabel: ruleLabel(rule),
      formula: rawFormula,
      display: ast ? formulaToString(ast) : rawFormula,
      ast,
      refs: resolved.map((t) => (t ? t.number : null)),
      refIds: rawRefs,
      openAssumptions,
      ok,
      errors: uniqueErrors,
    };
    info.push(entry);
    byId.set(id, entry);
  });

  let goal = null;
  let goalError = null;
  const goalText = String(goalInput ?? "").trim();
  if (goalText) {
    try {
      goal = parseFormula(goalText);
    } catch (err) {
      goalError = err.message;
    }
  }
  const goalLine = goal
    ? [...info].reverse().find((line) => line.ok && line.depth === 0 && line.ast && formulaEquals(line.ast, goal))
    : null;
  const goalReached = Boolean(goal && allOk && goalLine);

  return {
    lines: info,
    allOk,
    errorCount: info.reduce((sum, line) => sum + line.errors.length, 0),
    goal,
    goalError,
    goalDisplay: goal ? formulaToString(goal) : "",
    goalLine: goalLine ? goalLine.number : null,
    goalReached,
  };
}
