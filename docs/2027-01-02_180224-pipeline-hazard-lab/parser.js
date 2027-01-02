// Pure RISC-style assemble parser and shared helpers. No DOM access.

export const REG_COUNT = 32;
export const MEM_BYTES = 1024;

const R_OPS = new Set(["add", "sub", "and", "or"]);
const BR_OPS = new Set(["beq", "bne"]);

export function makeMemory() {
  const words = new Array(MEM_BYTES / 4).fill(0);
  words[64] = 10;
  words[65] = 20;
  words[66] = 30;
  words[67] = 40;
  return { words, byteLength: MEM_BYTES };
}

export function stripComment(raw) {
  let cut = raw.length;
  for (const mark of ["#", ";"]) {
    const i = raw.indexOf(mark);
    if (i !== -1 && i < cut) cut = i;
  }
  return raw.slice(0, cut);
}

const REG_RE = /^x(0|[1-9]\d*)$/i;

function parseReg(tok, ctx) {
  const m = REG_RE.exec(tok || "");
  if (!m) {
    ctx.error(`잘못된 레지스터 '${tok}' (x0~x31만 사용할 수 있습니다)`);
    return null;
  }
  const num = Number(m[1]);
  if (num < 0 || num >= REG_COUNT) {
    ctx.error(`레지스터 '${tok}'는 범위를 벗어났습니다 (x0~x31)`);
    return null;
  }
  return num;
}

function parseImm(tok, ctx) {
  if (!/^-?(0x[0-9a-f]+|\d+)$/i.test(tok || "")) {
    ctx.error(`잘못된 즉시값 '${tok}' (예: 5, -3, 0x100)`);
    return null;
  }
  const neg = tok.startsWith("-");
  const body = neg ? tok.slice(1) : tok;
  const val = /^0x/i.test(body) ? parseInt(body, 16) : parseInt(body, 10);
  const signed = neg ? -val : val;
  if (!Number.isSafeInteger(signed) || signed > 2147483647 || signed < -2147483648) {
    ctx.error(`즉시값 '${tok}'이(가) 32비트 범위를 벗어났습니다`);
    return null;
  }
  return signed;
}

function splitSimple(rest) {
  return rest.split(/[\s,]+/).filter(Boolean);
}

function parseMemOperand(rest, ctx) {
  const m = /^\s*([^,]+?)\s*,\s*(-?(?:0x[0-9a-f]+|\d+))?\s*\(\s*([^()\s]+)\s*\)\s*$/i.exec(rest);
  if (!m) {
    ctx.error("메모리 피연산자 형식이 올바르지 않습니다 (예: 0(x1), 256(x0))");
    return null;
  }
  const imm = m[2] === undefined || m[2] === "" ? 0 : parseImm(m[2], ctx);
  const base = parseReg(m[3], ctx);
  if (imm === null || base === null) return null;
  return { reg: m[1], imm, base };
}

function makeInstr(index, line, text, op, fields) {
  return {
    index,
    line,
    text,
    op,
    rd: 0,
    rs1: 0,
    rs2: 0,
    imm: 0,
    usesRs1: false,
    usesRs2: false,
    writesRd: false,
    isLoad: false,
    isStore: false,
    isBranch: false,
    target: null,
    targetToken: null,
    ...fields,
  };
}

function parseOne(tokens, rest, index, line, text, ctx) {
  const op = tokens[0].toLowerCase();
  const notation = (msg) => ctx.error(`${op}: ${msg}`);
  if (op === "nop") {
    if (rest.trim()) notation("피연산자가 필요 없습니다");
    return makeInstr(index, line, text, "addi", { rd: 0, rs1: 0, imm: 0, writesRd: true });
  }
  if (R_OPS.has(op)) {
    const t = splitSimple(rest);
    if (t.length !== 3) return notation("피연산자 3개가 필요합니다 (예: add x1, x2, x3)"), null;
    const rd = parseReg(t[0], ctx), rs1 = parseReg(t[1], ctx), rs2 = parseReg(t[2], ctx);
    if (rd === null || rs1 === null || rs2 === null) return null;
    return makeInstr(index, line, text, op, { rd, rs1, rs2, usesRs1: true, usesRs2: true, writesRd: true });
  }
  if (op === "addi" || op === "li") {
    const t = splitSimple(rest);
    if (op === "li") {
      if (t.length !== 2) { notation("피연산자 2개가 필요합니다 (예: li x1, 5)"); return null; }
      const rd = parseReg(t[0], ctx), imm = parseImm(t[1], ctx);
      if (rd === null || imm === null) return null;
      return makeInstr(index, line, text, "addi", { rd, rs1: 0, imm, usesRs1: false, writesRd: true });
    }
    if (t.length !== 3) { notation("피연산자 3개가 필요합니다 (예: addi x1, x0, 5)"); return null; }
    const rd = parseReg(t[0], ctx), rs1 = parseReg(t[1], ctx), imm = parseImm(t[2], ctx);
    if (rd === null || rs1 === null || imm === null) return null;
    return makeInstr(index, line, text, "addi", { rd, rs1, imm, usesRs1: true, writesRd: true });
  }
  if (op === "mv") {
    const t = splitSimple(rest);
    if (t.length !== 2) return notation("피연산자 2개가 필요합니다 (예: mv x1, x2)"), null;
    const rd = parseReg(t[0], ctx), rs1 = parseReg(t[1], ctx);
    if (rd === null || rs1 === null) return null;
    return makeInstr(index, line, text, "addi", { rd, rs1, imm: 0, usesRs1: true, writesRd: true });
  }
  if (op === "lw" || op === "sw") {
    const mem = parseMemOperand(rest, ctx);
    if (!mem) return null;
    if (op === "lw") {
      const rd = parseReg(mem.reg, ctx);
      if (rd === null) return null;
      return makeInstr(index, line, text, "lw", { rd, rs1: mem.base, imm: mem.imm, usesRs1: true, writesRd: true, isLoad: true });
    }
    const rs2 = parseReg(mem.reg, ctx);
    if (rs2 === null) return null;
    return makeInstr(index, line, text, "sw", { rs1: mem.base, rs2, imm: mem.imm, usesRs1: true, usesRs2: true, isStore: true });
  }
  if (BR_OPS.has(op)) {
    const t = splitSimple(rest);
    if (t.length !== 3) return notation("피연산자 3개가 필요합니다 (예: beq x1, x2, loop)"), null;
    const rs1 = parseReg(t[0], ctx), rs2 = parseReg(t[1], ctx);
    if (rs1 === null || rs2 === null) return null;
    return makeInstr(index, line, text, op, { rs1, rs2, usesRs1: true, usesRs2: true, isBranch: true, targetToken: t[2] });
  }
  ctx.error(`알 수 없는 명령어 '${tokens[0]}' (add, sub, and, or, addi, li, mv, lw, sw, beq, bne, nop 지원)`);
  return null;
}

export function parseProgram(source) {
  const text0 = typeof source === "string" ? source : "";
  const lines = text0.split(/\r?\n/);
  const errors = [];
  const instructions = [];
  const labels = new Map();
  const regsUsed = new Set([0]);
  const pushError = (line, message) => {
    if (errors.length < 12) errors.push({ line, message });
  };

  for (let li = 0; li < lines.length; li++) {
    const lineNo = li + 1;
    let content = stripComment(lines[li]).trim();
    if (!content) continue;
    const ctx = { error: (message) => pushError(lineNo, message) };
    const labelMatch = /^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*)$/.exec(content);
    if (labelMatch) {
      const name = labelMatch[1];
      if (labels.has(name)) ctx.error(`레이블 '${name}'이(가) 중복되었습니다`);
      else labels.set(name, instructions.length);
      content = labelMatch[2].trim();
      if (!content) continue;
    }
    const tokens = content.split(/\s+/);
    const rest = content.slice(tokens[0].length).trim();
    const instr = parseOne(tokens, rest, instructions.length, lineNo, content, ctx);
    if (instr) {
      instructions.push(instr);
      if (instr.usesRs1) regsUsed.add(instr.rs1);
      if (instr.usesRs2) regsUsed.add(instr.rs2);
      if (instr.writesRd) regsUsed.add(instr.rd);
    }
  }

  for (const instr of instructions) {
    if (!instr.isBranch) continue;
    const tok = instr.targetToken;
    const ctx = { error: (message) => pushError(instr.line, message) };
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(tok)) {
      if (!labels.has(tok)) {
        ctx.error(`알 수 없는 레이블 '${tok}'`);
        continue;
      }
      const target = labels.get(tok);
      if (target >= instructions.length) {
        ctx.error(`레이블 '${tok}' 뒤에 실행할 명령어가 없습니다`);
        continue;
      }
      instr.target = target;
    } else {
      const imm = parseImm(tok, ctx);
      if (imm === null) continue;
      const target = instr.index + 1 + imm;
      if (target < 0 || target >= instructions.length) {
        ctx.error(`분기 대상이 프로그램 범위를 벗어났습니다 (대상 ${target})`);
        continue;
      }
      instr.target = target;
    }
  }

  if (instructions.length === 0 && errors.length === 0) {
    pushError(1, "실행할 명령어가 없습니다. 명령어를 한 줄 이상 입력해 주세요");
  }
  if (instructions.length > 120) {
    pushError(1, "명령어가 너무 많습니다 (최대 120개)");
  }

  errors.sort((a, b) => a.line - b.line);

  return {
    ok: errors.length === 0,
    instructions,
    labels,
    regsUsed: [...regsUsed].sort((a, b) => a - b),
    errors,
  };
}

export function registerList(regsUsed) {
  const set = new Set([0, 1, 2, 3, 4, 5, 6, 7]);
  for (const r of regsUsed || []) set.add(r);
  return [...set].sort((a, b) => a - b);
}
