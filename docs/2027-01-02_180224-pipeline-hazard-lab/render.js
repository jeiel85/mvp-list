// DOM rendering helpers. Everything user-typed is escaped before insertion.
import { ROB_SIZE } from "./ooo.js";

export function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function truncate(text, max) {
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}

const STAGE_CLASS = {
  IF: "if", ID: "id", EX: "ex", MEM: "mem", WB: "wb", ST: "st", X: "x",
  D: "d", R: "r", W: "wb", CM: "cm",
};
const UNIT_KO = { alu: "ALU", mem: "메모리", br: "분기" };

export function hex(addr) {
  return "0x" + (Number(addr) >>> 0).toString(16).toUpperCase();
}

export function renderDiagram(wrap, trace, index) {
  const instrs = trace.instructions;
  const cycles = trace.cycles;
  const n = instrs.length;
  const total = cycles.length;
  const wide = wrap.clientWidth >= 640;
  const labelW = wide ? 150 : 44, cellW = wide ? 36 : 32, rowH = 30, headH = 26, pad = 6;
  const width = pad * 2 + labelW + total * cellW;
  const height = pad * 2 + headH + n * rowH;
  const cur = index + 1;
  const modeKo = trace.mode === "ooo" ? "비순차 실행" : "순차 실행";
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(`${modeKo} 파이프라인 다이어그램. 명령어 ${n}개, 전체 ${total}사이클, 현재 ${cur}사이클.`)}">`);

  out.push(`<text x="${pad}" y="${pad + 15}" font-size="10" font-weight="700" fill="#7b8390">${wide ? "명령어 \\ 사이클" : "명령"}</text>`);
  for (let c = 1; c <= total; c++) {
    const x = pad + labelW + (c - 1) * cellW + cellW / 2;
    const now = c === cur;
    out.push(`<text x="${x}" y="${pad + 15}" text-anchor="middle" font-size="11" font-weight="${now ? 800 : 600}" fill="${now ? "#1c2430" : "#7b8390"}">${c}</text>`);
  }
  for (let i = 0; i < n; i++) {
    const y = pad + headH + i * rowH;
    const label = wide ? "I" + i + " " + truncate(instrs[i].text, 14) : "I" + i;
    out.push(`<text x="${pad}" y="${y + 19}" font-size="${wide ? 10.5 : 11.5}" font-weight="${wide ? 400 : 700}" font-family="ui-monospace, Menlo, Consolas, monospace" fill="#1c2430">${esc(label)}</text>`);
  }

  const cx = pad + labelW + index * cellW;
  out.push(`<rect x="${cx}" y="${pad + headH - 4}" width="${cellW}" height="${n * rowH + 8}" rx="6" fill="#2f5fd0" fill-opacity="0.11"></rect>`);
  for (let c = 0; c < total; c++) {
    out.push(`<rect class="col-hit" data-cycle="${c}" x="${pad + labelW + c * cellW}" y="${pad + headH - 4}" width="${cellW}" height="${n * rowH + 8}" fill="transparent"></rect>`);
  }

  for (let i = 0; i < n; i++) {
    for (let c = 0; c < total; c++) {
      const snap = cycles[c];
      const st = snap.stage[i];
      if (!st) continue;
      const cls = STAGE_CLASS[st] || "x";
      const x = pad + labelW + c * cellW + 2;
      const y = pad + headH + i * rowH + 2;
      const w = cellW - 4, h = rowH - 4;
      const now = c === index;
      out.push(`<rect class="cell stage-${cls}${now ? " cell-now" : ""}" x="${x}" y="${y}" width="${w}" height="${h}" rx="5"></rect>`);
      const textCls = st === "W" ? "WB" : st;
      const fs = st.length >= 3 ? 8.5 : st.length === 2 ? 10 : 10.5;
      out.push(`<text class="t-${textCls}${now ? " t-now" : ""}" x="${x + w / 2}" y="${y + h / 2 + 3.5}" text-anchor="middle" font-size="${fs}">${esc(st)}</text>`);
      if (snap.writes && snap.writes.some((wr) => wr.idx === i)) {
        out.push(`<circle cx="${x + w - 4}" cy="${y + 4}" r="3" fill="#17694a"><title>레지스터 쓰기</title></circle>`);
      }
      if (trace.mode === "inorder" && snap.forwards && snap.forwards.some((f) => f.idx === i)) {
        out.push(`<circle class="fwd-dot" cx="${x + w - 4}" cy="${y + h - 4}" r="5"></circle><text class="t-fwd" x="${x + w - 4}" y="${y + h - 1.5}" text-anchor="middle" font-size="7">F</text>`);
      }
    }
  }
  out.push("</svg>");
  wrap.innerHTML = out.join("");
}

export function renderLegend(el, trace) {
  const items = [];
  const chip = (cls, label) => `<span class="chip stage-${cls}">${esc(label)}</span>`;
  if (trace.mode === "ooo") {
    items.push(["d", "D 디스패치"], ["r", "R ROB 대기"], ["ex", "EX 실행"], ["wb", "W 완료"], ["cm", "CM 커밋"], ["x", "X 플러시"]);
  } else {
    items.push(["if", "IF 가져오기"], ["id", "ID 해독"], ["ex", "EX 실행"], ["mem", "MEM 메모리"], ["wb", "WB 쓰기"], ["st", "ST 스톨"], ["x", "X 플러시"]);
  }
  const html = items.map(([cls, label]) => `<span class="legend-item">${chip(cls, label)}${esc(label)}</span>`);
  if (trace.mode === "inorder") html.push(`<span class="legend-item"><span class="chip fwd-chip">F</span>전방전달</span>`);
  html.push(`<span class="legend-item"><span class="chip" style="background:#17694a;min-width:10px;width:10px;height:10px;padding:0;border-radius:50%"></span>레지스터 쓰기</span>`);
  el.innerHTML = html.join("");
}

export function renderMetrics(el, trace) {
  const n = trace.instructions.length;
  const cpi = n ? (trace.totalCycles / n).toFixed(2) : "–";
  const s = trace.stats;
  const parts = [
    `<span class="metric">전체 <b>${trace.totalCycles}</b> 사이클</span>`,
    `<span class="metric">명령어 <b>${n}</b>개</span>`,
    `<span class="metric">CPI <b>${cpi}</b></span>`,
  ];
  if (trace.mode === "ooo") {
    parts.push(`<span class="metric">플러시 <b>${s.flushes}</b></span>`);
    parts.push(`<span class="metric">최대 ROB <b>${s.maxRob}</b>/${ROB_SIZE}</span>`);
  } else {
    parts.push(`<span class="metric${s.stalls ? " warn" : ""}">스톨 <b>${s.stalls}</b></span>`);
    parts.push(`<span class="metric">전방전달 <b>${s.forwards}</b></span>`);
  }
  if (s.hazardIgnored) parts.push(`<span class="metric bad">해저드 무시 <b>${s.hazardIgnored}</b></span>`);
  if (s.aborted) parts.push(`<span class="metric bad">사이클 한도 초과</span>`);
  el.innerHTML = parts.join("");
}

function memOpText(op) {
  if (op.type === "load") return `메모리 읽기: I${op.idx} [${hex(op.addr)}] → ${op.value}`;
  return `메모리 쓰기: I${op.idx} [${hex(op.addr)}] ← ${op.value}`;
}

export function renderEvents(el, snap, trace) {
  const items = [];
  const add = (cls, text) => items.push({ cls, text });
  if (trace.mode === "inorder") {
    if (snap.stall) add("warn", "스톨: " + snap.stall.message);
    for (const f of snap.forwards) add("info", `전방전달: I${f.idx} EX가 ${f.from}에서 x${f.reg} = ${f.value}를 받음`);
    for (const w of snap.writes) add("good", `WB 쓰기: I${w.idx} → x${w.rd} = ${w.value}`);
    if (snap.branch) add(snap.branch.taken ? "good" : "", `분기 ${snap.branch.taken ? "성공(taken)" : "없음(not taken)"}: I${snap.branch.idx}${snap.branch.taken ? ` → I${snap.branch.target}` : ""}`);
    if (snap.flushed && snap.flushed.length) add("warn", `플러시: 잘못 가져온 ${snap.flushed.map((i) => "I" + i).join(", ")} 무효화`);
    for (const op of snap.memOps || []) add("info", memOpText(op));
    if (snap.hazardIgnored) add("bad", snap.hazardIgnored.message);
  } else {
    for (const ev of snap.events || []) {
      if (ev.type === "dispatch") add("info", `디스패치: I${ev.idx} → ROB #${ev.tag}`);
      else if (ev.type === "issue") add("info", `발급: I${ev.idx} → ${UNIT_KO[ev.unit] || ev.unit} 유닛`);
      else if (ev.type === "done") add("", `실행 완료: I${ev.idx} (${UNIT_KO[ev.unit] || ev.unit})`);
      else if (ev.type === "commit") add("good", `커밋: I${ev.idx}${ev.rd ? ` → x${ev.rd} = ${ev.value}` : " (레지스터 쓰기 없음)"}`);
      else if (ev.type === "branch") {
        if (ev.taken) add("good", `분기 성공(taken): I${ev.idx} → I${ev.target}${ev.flushed.length ? ` · 잘못된 경로 플러시: ${ev.flushed.map((i) => "I" + i).join(", ")}` : ""}`);
        else add("", `분기 없음(not taken): I${ev.idx}`);
      }
    }
    for (const op of snap.memOps || []) add("info", memOpText(op));
  }
  if (snap.error) add("bad", "오류: " + snap.error);
  if (snap.regs === undefined) {
    // no-op: keeps the shape explicit for future snapshot kinds
  }
  if (items.length === 0) add("empty", "이 사이클에는 기록할 이벤트가 없습니다.");
  el.innerHTML = items.map((it) => `<li class="${it.cls}">${esc(it.text)}</li>`).join("");
}

export function renderRegisters(el, snap, regList) {
  el.innerHTML = regList.map((r) => {
    const value = snap.regs[r] | 0;
    const changed = snap.writes.some((w) => w.rd === r);
    const label = `x${r} = ${value}${changed ? ", 이번 사이클에 변경됨" : ""} (${hex(value)})`;
    return `<div class="reg${changed ? " changed" : ""}" title="${esc(label)}"><span class="reg-name">x${r}${changed ? " ●" : ""}</span><span class="reg-val">${value}</span></div>`;
  }).join("");
}

export function renderRob(cardEl, committedEl, listEl, snap, trace, index) {
  const show = trace.mode === "ooo";
  cardEl.hidden = !show;
  if (!show) return;
  committedEl.textContent = snap.committed
    ? `이번 사이클 커밋: I${snap.committed.idx} (ROB #${snap.committed.tag})`
    : "";
  const rows = (snap.entries || []).map((e) => {
    const stateKo = e.state === "wait" ? "대기" : e.state === "exec" ? "실행 중" : "완료 (커밋 대기)";
    let meta = `디스패치 ${e.dispatchedCycle}사이클`;
    if (e.state === "wait") {
      if (e.waitingOn.length) meta += ` · ${e.waitingOn.map((w) => w.store ? `I${w.producer} 저장 커밋 대기` : `x${w.reg} ← I${w.producer} 대기`).join(", ")}`;
      else meta += " · 피연산자 준비됨";
    } else if (e.state === "exec") {
      meta += ` · 발급 ${e.issueCycle}사이클 · ${UNIT_KO[e.unit] || e.unit} 유닛 사용`;
    } else {
      meta += ` · 발급 ${e.issueCycle} · 완료 ${e.doneCycle}사이클`;
    }
    return `<div class="rob-row"><span class="rob-tag">#${e.tag} · I${e.idx}</span><span class="rob-text">${esc(e.text)}</span><span class="rob-state ${e.state}">${stateKo}</span><span class="rob-meta">${esc(meta)}</span></div>`;
  });
  if (rows.length === 0) {
    const last = index >= trace.cycles.length - 1;
    listEl.innerHTML = `<div class="rob-empty">${last ? "모든 명령이 커밋되어 ROB가 비었습니다." : "ROB가 비어 있습니다. 아직 디스패치되지 않았거나 모든 명령이 커밋되었습니다."}</div>`;
  } else {
    listEl.innerHTML = rows.join("");
  }
}

export function renderSummary(gridEl, warningEl, memNoteEl, trace) {
  const n = trace.instructions.length;
  const s = trace.stats;
  const cpi = n ? (trace.totalCycles / n).toFixed(2) : "–";
  const items = [
    ["총 사이클", `${trace.totalCycles}`],
    ["명령어 수", `${n}`],
    ["CPI", `${cpi}`],
    ["실행 방식", trace.mode === "ooo" ? "비순차 (ROB)" : "순차 (5단계)"],
  ];
  if (trace.mode === "ooo") {
    items.push(["플러시된 명령", `${s.flushes}`], ["최대 ROB 사용", `${s.maxRob} / ${ROB_SIZE}`], ["커밋 수", `${s.commits}`], ["분기 성공", `${s.branchesTaken}`]);
  } else {
    items.push(["스톨 횟수", `${s.stalls}`], ["전방전달 횟수", `${s.forwards}`], ["플러시된 명령", `${s.flushed}`], ["분기 성공", `${s.branchesTaken}`]);
  }
  gridEl.innerHTML = items.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("");

  const warnings = [];
  if (s.aborted) warnings.push("프로그램이 사이클 한도에서 중단되었습니다. 무한 루프가 있는지 확인하세요.");
  if (s.runtimeErrors) warnings.push(`메모리 주소 오류가 ${s.runtimeErrors}건 발생했습니다. 주소는 4의 배수이고 0~1020 범위여야 합니다.`);
  if (s.hazardIgnored) warnings.push(`해저드를 무시한 실행이 ${s.hazardIgnored}건 있어 결과가 실제 CPU와 다를 수 있습니다. 스톨을 켜거나 전방전달을 켜 보세요.`);
  warningEl.hidden = warnings.length === 0;
  warningEl.textContent = warnings.join(" ");

  const words = trace.finalMem.slice(64, 68);
  memNoteEl.textContent = `실행 후 데이터 메모리: 0x100=${words[0]}, 0x104=${words[1]}, 0x108=${words[2]}, 0x10C=${words[3]} · 메모리 접근 ${s.memoryOps}회`;
}

export function renderInstrKey(el, trace) {
  el.innerHTML = trace.instructions
    .map((ins, i) => `<span class="key-item"><b>I${i}</b><code>${esc(ins.text)}</code></span>`)
    .join("");
}
