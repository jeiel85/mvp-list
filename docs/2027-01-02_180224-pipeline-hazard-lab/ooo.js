// Pure out-of-order simulator: in-order dispatch/commit with a reorder buffer
// (ROB) and separate ALU / memory / branch units. Issue happens out of order.
import { makeMemory } from "./parser.js";
import { aluOp, branchTaken, initRegs } from "./logic.js";

export const ROB_SIZE = 8;
export const OOO_STAGE_ORDER = ["D", "R", "EX", "W", "CM"];

function unitFor(instr) {
  if (instr.isLoad || instr.isStore) return "mem";
  if (instr.isBranch) return "br";
  return "alu";
}

function latencyFor(instr) {
  return instr.isLoad ? 3 : 1;
}

export function simulateOoO(instrs, opts = {}) {
  const robSize = opts.robSize || ROB_SIZE;
  const n = instrs.length;
  const regs = initRegs();
  const mem = makeMemory();
  const rob = [];
  const rat = new Map();
  const units = { alu: null, mem: null, br: null };
  const cycles = [];
  const stats = {
    dispatched: 0, issues: 0, commits: 0, branchesTaken: 0, flushes: 0,
    memoryOps: 0, runtimeErrors: 0, aborted: false, maxRob: 0,
  };
  let pc = 0;
  let nextTag = 1;
  let cycle = 0;
  const maxCycles = n * 20 + 80;

  while (pc < n || rob.length > 0) {
    if (cycle >= maxCycles) {
      stats.aborted = true;
      cycles.push({
        cycle: cycle + 1, mode: "ooo", stage: new Array(n).fill(null), events: [],
        writes: [], memOps: [], entries: [], committed: null, flushed: [],
        error: "사이클 한도를 초과했습니다 (무한 루프가 있는지 확인하세요)",
        regs: regs.slice(), regsBefore: regs.slice(),
      });
      break;
    }
    cycle++;
    const snap = {
      cycle, mode: "ooo", stage: new Array(n).fill(null), events: [], writes: [],
      memOps: [], entries: [], committed: null, flushed: [], error: null,
      regsBefore: regs.slice(), regs: null,
    };

    // 1. Commit the oldest ROB entry when its result is ready.
    const head = rob[0];
    if (head && head.state === "done") {
      rob.shift();
      head.commitCycle = cycle;
      if (head.dest !== 0) {
        regs[head.dest] = head.result | 0;
        if (rat.get(head.dest) === head.tag) rat.delete(head.dest);
        snap.writes.push({ idx: head.idx, rd: head.dest, value: regs[head.dest] });
      }
      if (head.instr.isStore) {
        // Stores update memory only at commit, so wrong-path stores never leak.
        if (!head.badAddr) mem.words[head.addr >> 2] = head.result | 0;
        snap.memOps.push({ idx: head.idx, type: "store", addr: head.addr, value: head.result | 0 });
        stats.memoryOps++;
      }
      stats.commits++;
      snap.committed = { tag: head.tag, idx: head.idx };
      snap.stage[head.idx] = "CM";
      snap.events.push({ type: "commit", idx: head.idx, tag: head.tag, rd: head.dest, value: head.result | 0 });
    }

    // 2. Dispatch (rename into the ROB) one instruction in program order.
    //    Branches are predicted not-taken, so the next instruction is fetched
    //    speculatively and may be flushed when a branch resolves taken below.
    if (pc < n && rob.length < robSize) {
      const instr = instrs[pc];
      const e = {
        tag: nextTag++, idx: pc, instr,
        dest: instr.writesRd ? instr.rd : 0, oldTag: null,
        srcs: { rs1: null, rs2: null },
        state: "wait", dispatchedCycle: cycle, result: 0, unit: null, remaining: 0,
      };
      if (instr.usesRs1) e.srcs.rs1 = { reg: instr.rs1, tag: instr.rs1 === 0 ? null : (rat.get(instr.rs1) ?? null) };
      if (instr.usesRs2) e.srcs.rs2 = { reg: instr.rs2, tag: instr.rs2 === 0 ? null : (rat.get(instr.rs2) ?? null) };
      if (e.dest !== 0) {
        e.oldTag = rat.get(e.dest) ?? null;
        rat.set(e.dest, e.tag);
      }
      rob.push(e);
      pc++;
      stats.dispatched++;
      if (rob.length > stats.maxRob) stats.maxRob = rob.length;
      snap.events.push({ type: "dispatch", idx: e.idx, tag: e.tag });
    }

    // 3. Advance executing units; complete finished ones and resolve branches.
    for (const unitName of ["alu", "mem", "br"]) {
      const tag = units[unitName];
      if (tag == null) continue;
      const e = rob.find((x) => x.tag === tag);
      if (!e) {
        units[unitName] = null;
        continue;
      }
      e.remaining--;
      if (e.remaining > 0) continue;
      units[unitName] = null;
      e.state = "done";
      e.doneCycle = cycle;
      snap.stage[e.idx] = "W";
      snap.events.push({ type: "done", idx: e.idx, tag: e.tag, unit: unitName });

      if (e.instr.isStore && e.badAddr) {
        snap.error = `I${e.idx} 저장 주소 ${e.addr}이(가) 잘못되었습니다 (4의 배수, 0~${mem.byteLength - 4} 필요)`;
        stats.runtimeErrors++;
      }

      if (e.instr.isBranch) {
        const taken = branchTaken(e.instr.op, e.a, e.b);
        e.taken = taken;
        if (taken) {
          stats.branchesTaken++;
          const pos = rob.indexOf(e);
          const flushedIdx = [];
          for (let j = rob.length - 1; j > pos; j--) {
            const f = rob[j];
            if (f.unit && units[f.unit] === f.tag) units[f.unit] = null;
            if (f.dest !== 0 && rat.get(f.dest) === f.tag) {
              if (f.oldTag == null) rat.delete(f.dest);
              else rat.set(f.dest, f.oldTag);
            }
            snap.stage[f.idx] = "X";
            snap.flushed.push(f.idx);
            flushedIdx.push(f.idx);
            stats.flushes++;
          }
          rob.length = pos + 1;
          pc = e.instr.target;
          snap.events.push({ type: "branch", idx: e.idx, taken: true, target: e.instr.target, flushed: flushedIdx });
        } else {
          snap.events.push({ type: "branch", idx: e.idx, taken: false, target: e.instr.target, flushed: [] });
        }
      }
    }

    // 4. Issue ready instructions out of order (at most one per unit).
    for (let pos = 0; pos < rob.length; pos++) {
      const e = rob[pos];
      if (e.state !== "wait") continue;
      const unit = unitFor(e.instr);
      if (units[unit] != null) continue;
      if (e.instr.isLoad && hasOlderStore(rob, pos)) continue;
      const resolve = (src) => {
        if (!src) return { ok: true, value: 0 };
        if (src.tag == null) return { ok: true, value: src.reg === 0 ? 0 : regs[src.reg] | 0 };
        const producer = rob.find((x) => x.tag === src.tag);
        if (!producer) return { ok: true, value: src.reg === 0 ? 0 : regs[src.reg] | 0 };
        if (producer.state !== "done") return { ok: false, value: 0 };
        return { ok: true, value: producer.result | 0 };
      };
      const r1 = resolve(e.srcs.rs1);
      if (!r1.ok) continue;
      const r2 = resolve(e.srcs.rs2);
      if (!r2.ok) continue;
      const a = r1.value, b = r2.value;
      e.state = "exec";
      e.issueCycle = cycle;
      e.unit = unit;
      e.remaining = latencyFor(e.instr);
      e.a = a;
      e.b = b;
      units[unit] = e.tag;
      stats.issues++;
      const instr = e.instr;
      if (instr.isLoad || instr.isStore) {
        e.addr = (a + instr.imm) | 0;
        e.badAddr = e.addr % 4 !== 0 || e.addr < 0 || e.addr >= mem.byteLength;
        if (instr.isLoad) {
          if (e.badAddr) {
            e.result = 0;
            snap.error = `I${e.idx} 로드 주소 ${e.addr}이(가) 잘못되었습니다 (4의 배수, 0~${mem.byteLength - 4} 필요)`;
            stats.runtimeErrors++;
          } else {
            e.result = mem.words[e.addr >> 2] | 0;
          }
          snap.memOps.push({ idx: e.idx, type: "load", addr: e.addr, value: e.result });
          stats.memoryOps++;
        } else {
          e.result = b | 0;
          if (e.badAddr) {
            snap.error = `I${e.idx} 저장 주소 ${e.addr}이(가) 잘못되었습니다 (4의 배수, 0~${mem.byteLength - 4} 필요)`;
            stats.runtimeErrors++;
          }
        }
      } else if (instr.isBranch) {
        e.result = 0;
      } else {
        e.result = instr.op === "addi" ? aluOp("addi", a, instr.imm) : aluOp(instr.op, a, b);
      }
      snap.events.push({ type: "issue", idx: e.idx, tag: e.tag, unit });
    }

    // Build the timeline labels and ROB panel rows for this cycle.
    for (const e of rob) {
      if (e.state === "wait") {
        snap.entries.push({
          tag: e.tag, idx: e.idx, text: e.instr.text, state: "wait",
          waitingOn: pendingSources(e, rob, rob.indexOf(e)), dispatchedCycle: e.dispatchedCycle,
          issueCycle: null, doneCycle: null, unit: null,
        });
        if (snap.stage[e.idx] !== "CM" && snap.stage[e.idx] !== "X") {
          snap.stage[e.idx] = e.dispatchedCycle === cycle ? "D" : "R";
        }
      } else if (e.state === "exec") {
        snap.entries.push({
          tag: e.tag, idx: e.idx, text: e.instr.text, state: "exec",
          waitingOn: [], dispatchedCycle: e.dispatchedCycle, issueCycle: e.issueCycle,
          doneCycle: null, unit: e.unit,
        });
        if (snap.stage[e.idx] !== "CM" && snap.stage[e.idx] !== "X") {
          snap.stage[e.idx] = "EX";
        }
      } else {
        snap.entries.push({
          tag: e.tag, idx: e.idx, text: e.instr.text, state: "done",
          waitingOn: [], dispatchedCycle: e.dispatchedCycle, issueCycle: e.issueCycle,
          doneCycle: e.doneCycle, unit: e.unit,
        });
        if (snap.stage[e.idx] !== "CM" && snap.stage[e.idx] !== "X") snap.stage[e.idx] = "W";
      }
    }

    snap.regs = regs.slice();
    cycles.push(snap);
  }

  return {
    ok: true,
    mode: "ooo",
    config: { robSize },
    instructions: instrs,
    cycles,
    totalCycles: cycles.length,
    stats,
    finalRegs: regs.slice(),
    finalMem: mem.words.slice(),
    stageOrder: OOO_STAGE_ORDER,
  };
}

function hasOlderStore(rob, pos) {
  for (let j = 0; j < pos; j++) {
    if (rob[j].instr.isStore) return true;
  }
  return false;
}

function pendingSources(entry, rob, pos) {
  const pending = [];
  if (entry.instr.isLoad) {
    for (let j = 0; j < pos; j++) {
      if (rob[j].instr.isStore) pending.push({ reg: null, producer: rob[j].idx, store: true });
    }
  }
  for (const key of ["rs1", "rs2"]) {
    const src = entry.srcs[key];
    if (!src || src.tag == null) continue;
    const producer = rob.find((x) => x.tag === src.tag);
    if (producer && producer.state !== "done" && !pending.some((p) => p.reg === src.reg && p.producer === producer.idx)) {
      pending.push({ reg: src.reg, producer: producer.idx });
    }
  }
  return pending;
}
