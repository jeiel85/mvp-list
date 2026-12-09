// 명제논리 핵심 로직: 파싱, 평가, 진리표, 반례 탐색.
// DOM과 무관한 순수 함수만 둔다.

export class ParseError extends Error {
  constructor(message, index = 0) {
    super(message);
    this.name = "ParseError";
    this.index = index;
  }
}

const KEYWORDS = {
  and: "and", "&": "and", "^": "and", "∧": "and",
  or: "or", "|": "or", "∨": "or",
  not: "not", "~": "not", "!": "not", "¬": "not",
  imp: "imp", implies: "imp", "->": "imp", "=>": "imp", "→": "imp",
  iff: "iff", equiv: "iff", "<->": "iff", "<=>": "iff", "↔": "iff",
  bot: "bot", "⊥": "bot", false: "bot",
};

const MULTI_OPS = ["<->", "<=>", "->", "=>"];

export function tokenize(input) {
  const tokens = [];
  let i = 0;
  const text = String(input ?? "");
  while (i < text.length) {
    const ch = text[i];
    if (/\s/.test(ch)) { i += 1; continue; }
    if (ch === "(" || ch === ")") {
      tokens.push({ type: ch === "(" ? "lparen" : "rparen", index: i });
      i += 1;
      continue;
    }
    const multi = MULTI_OPS.find((op) => text.startsWith(op, i));
    if (multi) {
      tokens.push({ type: KEYWORDS[multi], index: i });
      i += multi.length;
      continue;
    }
    const word = text.slice(i).match(/^[\p{L}_][\p{L}\p{N}_']*/u);
    if (word) {
      const raw = word[0];
      const lower = raw.toLowerCase();
      tokens.push({ type: KEYWORDS[lower] ?? "var", value: raw, index: i });
      i += raw.length;
      continue;
    }
    if (KEYWORDS[ch]) {
      tokens.push({ type: KEYWORDS[ch], index: i });
      i += 1;
      continue;
    }
    throw new ParseError(`알 수 없는 문자 '${ch}' (${i + 1}번째 글자)`, i);
  }
  return tokens;
}

class Parser {
  constructor(tokens, source) {
    this.tokens = tokens;
    this.source = source;
    this.pos = 0;
  }
  peek() { return this.tokens[this.pos]; }
  take(type) {
    const tok = this.peek();
    if (tok && tok.type === type) { this.pos += 1; return tok; }
    return null;
  }
  fail(message, tok = this.peek()) {
    const at = tok ? tok.index : this.source.length;
    throw new ParseError(message, at);
  }
  parse() {
    if (this.tokens.length === 0) this.fail("식을 입력해 주세요.", null);
    const ast = this.parseIff();
    if (this.pos < this.tokens.length) {
      this.fail("식을 해석할 수 없습니다. 연산자나 괄호를 확인해 주세요.");
    }
    return ast;
  }
  parseIff() {
    let left = this.parseImp();
    while (this.take("iff")) {
      left = { type: "iff", a: left, b: this.parseImp() };
    }
    return left;
  }
  parseImp() {
    const left = this.parseOr();
    if (this.take("imp")) {
      return { type: "imp", a: left, b: this.parseImp() };
    }
    return left;
  }
  parseOr() {
    let left = this.parseAnd();
    while (this.take("or")) left = { type: "or", a: left, b: this.parseAnd() };
    return left;
  }
  parseAnd() {
    let left = this.parseUnary();
    while (this.take("and")) left = { type: "and", a: left, b: this.parseUnary() };
    return left;
  }
  parseUnary() {
    if (this.take("not")) return { type: "not", a: this.parseUnary() };
    return this.parseAtom();
  }
  parseAtom() {
    if (this.take("var")) {
      return { type: "var", name: this.tokens[this.pos - 1].value };
    }
    if (this.take("bot")) return { type: "bot" };
    if (this.take("lparen")) {
      if (this.peek() && this.peek().type === "rparen") {
        this.fail("빈 괄호는 쓸 수 없습니다.");
      }
      const inner = this.parseIff();
      if (!this.take("rparen")) {
        this.fail("닫는 괄호 ')'가 없습니다.");
      }
      return inner;
    }
    this.fail("변수나 '('가 와야 할 자리입니다.");
  }
}

export function parseFormula(input) {
  return new Parser(tokenize(input), String(input ?? "")).parse();
}

const PREC = { iff: 1, imp: 2, or: 3, and: 4, not: 5, var: 6, bot: 6 };
const OPS = { iff: "↔", imp: "→", or: "∨", and: "∧" };

function render(node, parentPrec, isRight, parentType) {
  const prec = PREC[node.type];
  let text;
  if (node.type === "var") text = node.name;
  else if (node.type === "bot") text = "⊥";
  else if (node.type === "not") text = "¬" + render(node.a, prec, false, "not");
  else {
    const left = render(node.a, prec, false, node.type);
    const right = render(node.b, prec, true, node.type);
    text = `${left} ${OPS[node.type]} ${right}`;
  }
  const leftAssoc = node.type === "and" || node.type === "or" || node.type === "iff";
  const needParen =
    prec < parentPrec ||
    (prec === parentPrec && parentType === "imp" && !isRight) ||
    (prec === parentPrec && leftAssoc && isRight);
  return needParen ? `(${text})` : text;
}

export function formulaToString(node) {
  return render(node, 0, false, null);
}

export function formulaEquals(x, y) {
  if (!x || !y || x.type !== y.type) return false;
  if (x.type === "var") return x.name === y.name;
  if (x.type === "bot") return true;
  return formulaEquals(x.a, y.a) && (x.b ? formulaEquals(x.b, y.b) : true);
}

export function formulaKey(node) {
  if (node.type === "var") return `v:${node.name}`;
  if (node.type === "bot") return "bot";
  if (node.type === "not") return `n(${formulaKey(node.a)})`;
  const op = { and: "a", or: "o", imp: "i", iff: "f" }[node.type];
  return `${op}(${formulaKey(node.a)},${formulaKey(node.b)})`;
}

export function collectVars(node, into = new Set()) {
  if (node.type === "var") into.add(node.name);
  else if (node.type === "not") collectVars(node.a, into);
  else if (node.type !== "bot") { collectVars(node.a, into); collectVars(node.b, into); }
  return into;
}

export function evaluate(node, env) {
  switch (node.type) {
    case "var": return Boolean(env[node.name]);
    case "bot": return false;
    case "not": return !evaluate(node.a, env);
    case "and": return evaluate(node.a, env) && evaluate(node.b, env);
    case "or": return evaluate(node.a, env) || evaluate(node.b, env);
    case "imp": return !evaluate(node.a, env) || evaluate(node.b, env);
    case "iff": return evaluate(node.a, env) === evaluate(node.b, env);
    default: throw new Error(`알 수 없는 식 노드: ${node.type}`);
  }
}

export function isBot(node) { return Boolean(node) && node.type === "bot"; }
export function isNot(node) { return Boolean(node) && node.type === "not"; }
export function isImp(node) { return Boolean(node) && node.type === "imp"; }

function subformulaList(ast) {
  const seen = new Map();
  const order = [];
  const walk = (node) => {
    if (node.type === "var" || node.type === "bot") return;
    if (node.type === "not") walk(node.a);
    else { walk(node.a); walk(node.b); }
    const key = formulaKey(node);
    if (!seen.has(key)) { seen.set(key, node); order.push(node); }
  };
  walk(ast);
  return order;
}

export function truthTable(input) {
  const ast = typeof input === "string" ? parseFormula(input) : input;
  const vars = [...collectVars(ast)].sort((a, b) => a.localeCompare(b));
  if (vars.length > 6) {
    throw new ParseError(`변수가 ${vars.length}개입니다. 진리표는 최대 6개까지 만들 수 있어요.`);
  }
  const columns = subformulaList(ast).map((node) => ({
    key: formulaKey(node),
    text: formulaToString(node),
    node,
  }));
  if (columns.length === 0 && vars.length === 0) {
    columns.push({ key: formulaKey(ast), text: formulaToString(ast), node: ast });
  }
  const mainKey = formulaKey(ast);
  const rows = [];
  const total = 2 ** vars.length;
  for (let n = 0; n < total; n += 1) {
    const assignment = {};
    vars.forEach((name, j) => {
      assignment[name] = Boolean(Math.floor(n / 2 ** (vars.length - 1 - j)) % 2);
    });
    const values = columns.map((col) => evaluate(col.node, assignment));
    rows.push({ assignment, values, main: evaluate(ast, assignment) });
  }
  const allTrue = rows.every((r) => r.main);
  const allFalse = rows.every((r) => !r.main);
  return {
    ast, vars, columns, mainKey, rows,
    isTautology: allTrue,
    isContradiction: allFalse,
    isSatisfiable: !allFalse,
  };
}

export function assignmentText(assignment, vars) {
  if (vars.length === 0) return "(변수 없음)";
  return vars.map((name) => `${name}=${assignment[name] ? "참" : "거짓"}`).join(", ");
}

export function checkInference(premiseInputs, conclusionInput) {
  const premiseTexts = (Array.isArray(premiseInputs) ? premiseInputs : [premiseInputs])
    .map((s) => String(s).trim())
    .filter(Boolean);
  const premises = premiseTexts.map((text) => {
    try { return parseFormula(text); }
    catch (err) { throw new ParseError(`전제 '${text}': ${err.message}`, err.index); }
  });
  let conclusion;
  try {
    conclusion = parseFormula(conclusionInput);
  } catch (err) {
    throw new ParseError(`결론 '${String(conclusionInput ?? "").trim()}': ${err.message}`, err.index);
  }
  const varSet = new Set();
  premises.forEach((p) => collectVars(p, varSet));
  collectVars(conclusion, varSet);
  const vars = [...varSet].sort((a, b) => a.localeCompare(b));
  if (vars.length > 8) {
    throw new ParseError(`변수가 ${vars.length}개입니다. 반례 탐색은 최대 8개까지 가능해요.`);
  }
  let counterexample = null;
  let counterexampleCount = 0;
  const total = 2 ** vars.length;
  for (let n = 0; n < total; n += 1) {
    const assignment = {};
    vars.forEach((name, j) => {
      assignment[name] = Boolean(Math.floor(n / 2 ** (vars.length - 1 - j)) % 2);
    });
    const premisesTrue = premises.every((p) => evaluate(p, assignment));
    if (premisesTrue && !evaluate(conclusion, assignment)) {
      counterexampleCount += 1;
      if (!counterexample) counterexample = { assignment, index: n };
    }
  }
  return { premises, conclusion, vars, valid: counterexampleCount === 0, counterexample, counterexampleCount };
}
