// Pure in-order 5-stage pipeline simulator (IF ID EX MEM WB).
import { makeMemory } from "./parser.js";

export function aluOp(op, a, b) {
  switch (op) {
    case "add": return (a + b) | 0;
    case "sub": return (a - b) | 0;
    case "and": return (a & b) | 0;
    case "or": return (a | b) | 0;
    case "addi": return (a + b) | 0;
    default: return 0;
  }
}

export function branchTaken(op, a, b) {
  return op === "beq" ? a === b : a !== b;
}

export function initRegs() {
  return new Array(32).fill(0);
}

const STAGE_ORDER = ["IF", "ID", "EX", "MEM", "WB"];

function hazardReason(kind, reg, producer, consumer) {
  if (kind === "load-use") {
    return `로드-사용 해저드: x${reg} (I${producer} 로드 → I${consumer} 사용) — 1사이클 스톨`;
  }
  return `RAW 해저드: x${reg} (I${producer} 결과 → I${consumer} 사용) — 전방전달 없음`;
}

// latches = { ex, memE, wb } pre-cycle pipeline registers
export function detectHazard(instr, latches, forwarding) {
  const { ex, memE } = latches;
  const sources = [];
  if (instr.usesRs1 && instr.rs1 !== 0) sources.push(instr.rs1);
  if (instr.usesRs2 && instr.rs2 !== 0) sources.push(instr.rs2);
  for (const reg of sources) {
    if (ex && ex.regWrite && ex.rd === reg) {
      if (!forwarding) {
        return {
          kind: "raw", reg, producer: ex.idx, consumer: instr.index, distance: 1,
          message: hazardReason("raw", reg, ex.idx, instr.index),
        };
      }
      if (ex.isLoad) {
        return {
          kind: "load-use", reg, producer: ex.idx, consumer: instr.index, distance: 1,
          message: hazardReason("load-use", reg, ex.idx, instr.index),
        };
      }
    }
    if (!forwarding && memE && memE.regWrite && memE.rd === reg) {
      return {
        kind: "raw", reg, producer: memE.idx, consumer: instr.index, distance: 2,
        message: hazardReason("raw", reg, memE.idx, instr.index),
      };
    }
  }
  return null;
}

export function simulateInOrder(instrs, opts = {}) {
  const forwarding = opts.forwarding !== false;
  const stallsEnabled = opts.stalls !== false;
  const n = instrs.length;
  const regs = initRegs();
  const mem = makeMemory();
  const cycles = [];
  const stats = {
    stalls: 0, loadUseStalls: 0, forwards: 0, writes: 0, branchesTaken: 0,
    flushed: 0, hazardIgnored: 0, memoryOps: 0, runtimeErrors: 0, aborted: false,
  };
  let pc = 0;
  let IF_ID = null, ID_EX = null, EX_MEM = null, MEM_WB = null;
  const maxCycles = n * 12 + 60;
  let cycle = 0;

  while (pc < n || IF_ID !== null || ID_EX !== null || EX_MEM !== null || MEM_WB !== null) {
    if (cycle >= maxCycles) {
      stats.aborted = true;
      cycles.push({
        cycle: cycle + 1, stage: new Array(n).fill(null), stall: null, forwards: [],
        writes: [], memOps: [], branch: null, flushed: [], hazardIgnored: null,
        error: "사이클 한도를 초과했습니다 (무한 루프가 있는지 확인하세요)",
        regs: regs.slice(), regsBefore: regs.slice(),
      });
      break;
    }
    cycle++;
    const snap = {
      cycle, stage: new Array(n).fill(null), stall: null, forwards: [], writes: [],
      memOps: [], branch: null, flushed: [], hazardIgnored: null, error: null,
      regsBefore: null, regs: null,
    };
    snap.regsBefore = regs.slice();
    const wb = MEM_WB, memE = EX_MEM, ex = ID_EX, id = IF_ID;

    // ---- WB ----
    if (wb) {
      snap.stage[wb.idx] = "WB";
      if (wb.regWrite && wb.rd !== 0) {
        regs[wb.rd] = wb.value | 0;
        snap.writes.push({ idx: wb.idx, rd: wb.rd, value: regs[wb.rd] });
        stats.writes++;
      }
    }
    const wbRd = wb && wb.regWrite ? wb.rd : -1;
    const wbVal = wb ? wb.value : 0;

    // ---- MEM ----
    let next_MEM_WB = null;
    if (memE) {
      snap.stage[memE.idx] = "MEM";
      let value = memE.aluResult;
      const addr = memE.aluResult;
      const badAddr = (addr % 4 !== 0) || addr < 0 || addr >= mem.byteLength;
      if (memE.isLoad) {
        if (badAddr) {
          snap.error = `I${memE.idx} 로드 주소 ${addr}이(가) 잘못되었습니다 (4의 배수, 0~${mem.byteLength - 4} 필요)`;
          stats.runtimeErrors++;
          value = 0;
        } else {
          value = mem.words[addr >> 2] | 0;
        }
        snap.memOps.push({ idx: memE.idx, type: "load", addr, value });
        stats.memoryOps++;
      }
      if (memE.isStore) {
        if (badAddr) {
          snap.error = `I${memE.idx} 저장 주소 ${addr}이(가) 잘못되었습니다 (4의 배수, 0~${mem.byteLength - 4} 필요)`;
          stats.runtimeErrors++;
        } else {
          mem.words[addr >> 2] = memE.storeVal | 0;
        }
        snap.memOps.push({ idx: memE.idx, type: "store", addr, value: memE.storeVal | 0 });
        stats.memoryOps++;
      }
      next_MEM_WB = {
        idx: memE.idx, rd: memE.rd, regWrite: memE.regWrite, value,
        isLoad: memE.isLoad, aluResult: memE.aluResult,
      };
    }

    // ---- EX ----
    let next_EX_MEM = null;
    let branchTarget = null;
    if (ex) {
      snap.stage[ex.idx] = "EX";
      const instr = instrs[ex.idx];
      let a = ex.valA, b = ex.valB;
      const fwd = (reg, cur) => {
        if (!forwarding || reg === 0) return cur;
        if (memE && memE.regWrite && memE.rd === reg && !memE.isLoad) {
          snap.forwards.push({ idx: ex.idx, from: "EX/MEM", to: "EX", reg, value: memE.aluResult });
          stats.forwards++;
          return memE.aluResult;
        }
        if (wb && wb.regWrite && wb.rd === reg) {
          snap.forwards.push({ idx: ex.idx, from: "MEM/WB", to: "EX", reg, value: wb.value });
          stats.forwards++;
          return wb.value;
        }
        return cur;
      };
      if (instr.usesRs1) a = fwd(instr.rs1, a);
      if (instr.usesRs2) b = fwd(instr.rs2, b);
      // A producer in MEM that cannot be forwarded (load, or forwarding off) means stale data.
      const staleRegs = [];
      if (memE && memE.regWrite && memE.rd !== 0) {
        const needsIt = (instr.usesRs1 && instr.rs1 === memE.rd) || (instr.usesRs2 && instr.rs2 === memE.rd);
        if (needsIt && (memE.isLoad || !forwarding)) staleRegs.push(memE.rd);
      }
      if (staleRegs.length && !snap.hazardIgnored) {
        const reg = staleRegs[0];
        snap.hazardIgnored = {
          reg, producer: memE.idx, consumer: ex.idx,
          message: `해저드 무시: I${ex.idx}이(가) x${reg}의 최신 값 대신 이전 값을 사용했습니다 (I${memE.idx} 결과 미반영)`,
        };
        stats.hazardIgnored++;
      }
      let aluResult = 0;
      let taken = false;
      switch (instr.op) {
        case "add": case "sub": case "and": case "or":
          aluResult = aluOp(instr.op, a, b);
          break;
        case "addi":
          aluResult = aluOp("addi", a, instr.imm);
          break;
        case "lw": case "sw":
          aluResult = (a + instr.imm) | 0;
          break;
        case "beq": case "bne":
          taken = branchTaken(instr.op, a, b);
          break;
        default:
          aluResult = 0;
      }
      if (instr.isBranch) {
        snap.branch = { idx: ex.idx, taken, predicted: null, target: instr.target };
        if (taken) {
          branchTarget = instr.target;
          stats.branchesTaken++;
        }
      }
      next_EX_MEM = {
        idx: ex.idx, aluResult, storeVal: b, rd: instr.rd, regWrite: !!(instr.writesRd && instr.rd !== 0),
        isLoad: !!instr.isLoad, isStore: !!instr.isStore, forwarded: snap.forwards.filter((f) => f.idx === ex.idx),
      };
    }

    // ---- ID + IF ----
    let next_ID_EX = null;
    let next_IF_ID = null;
    let nextPC = pc;
    let fetched = null;
    if (id !== null) {
      const instr = instrs[id];
      const hazard = detectHazard(instr, { ex, memE, wb }, forwarding);
      if (hazard && stallsEnabled) {
        snap.stage[id] = "ST";
        snap.stall = { ...hazard, message: hazard.message };
        stats.stalls++;
        if (hazard.kind === "load-use") stats.loadUseStalls++;
        next_ID_EX = null;
        next_IF_ID = id;
        nextPC = pc;
      } else {
        snap.stage[id] = "ID";
        const read = (reg) => (reg === 0 ? 0 : reg === wbRd ? wbVal : regs[reg] | 0);
        next_ID_EX = {
          idx: id,
          valA: instr.usesRs1 ? read(instr.rs1) : 0,
          valB: instr.usesRs2 ? read(instr.rs2) : 0,
          rd: instr.rd,
          regWrite: !!(instr.writesRd && instr.rd !== 0),
          isLoad: !!instr.isLoad,
        };
        if (pc < n) {
          fetched = pc;
          next_IF_ID = pc;
          nextPC = pc + 1;
          snap.stage[pc] = "IF";
        } else {
          next_IF_ID = null;
          nextPC = pc;
        }
      }
    } else if (pc < n) {
      fetched = pc;
      next_IF_ID = pc;
      nextPC = pc + 1;
      snap.stage[pc] = "IF";
    }

    if (branchTarget !== null) {
      if (id !== null) {
        snap.stage[id] = "X";
        snap.flushed.push(id);
        stats.flushed++;
      }
      if (fetched !== null) {
        snap.stage[fetched] = "X";
        snap.flushed.push(fetched);
        stats.flushed++;
      }
      next_ID_EX = null;
      next_IF_ID = null;
      nextPC = branchTarget;
    }

    MEM_WB = next_MEM_WB;
    EX_MEM = next_EX_MEM;
    ID_EX = next_ID_EX;
    IF_ID = next_IF_ID;
    pc = nextPC;
    snap.regs = regs.slice();
    cycles.push(snap);
  }

  return {
    ok: true,
    mode: "inorder",
    config: { forwarding, stalls: stallsEnabled },
    instructions: instrs,
    cycles,
    totalCycles: cycles.length,
    stats,
    finalRegs: regs.slice(),
    finalMem: mem.words.slice(),
    stageOrder: STAGE_ORDER,
  };
}
