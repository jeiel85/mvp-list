import { parseProgram, registerList } from "./parser.js";
import { simulateProgram } from "./sim.js";
import { SAMPLES, DEFAULT_SAMPLE_ID, getSample } from "./samples.js";
import { CHALLENGES, getChallenge, challengeConfig, evaluateChallenge } from "./challenges.js";
import { makeShareHash, parseShareHash, buildExportJson } from "./share.js";
import * as R from "./render.js";

const STORAGE_KEY = "pipeline-hazard-lab-v1";
const PLAY_MS = 650;

const els = {};
for (const id of [
  "save-state", "sample-select", "sample-hint", "forwarding-toggle", "stalls-toggle", "config-note",
  "program-editor", "parse-errors", "run-btn", "dirty-note", "mode-badge", "cycle-counter", "metrics",
  "reset-btn", "back-btn", "play-btn", "fwd-btn", "end-btn", "diagram-wrap", "diagram-status", "legend", "instr-key",
  "events-list", "reg-grid", "rob-card", "rob-committed", "rob-list", "summary-grid", "summary-warning",
  "memory-note", "challenge-select", "challenge-start", "challenge-check", "challenge-desc",
  "challenge-hint", "challenge-status", "challenge-list", "copy-link-btn", "export-json-btn", "share-notice",
]) els[id] = document.getElementById(id);

const state = {
  program: "", mode: "inorder", forwarding: true, stalls: true,
  sampleId: DEFAULT_SAMPLE_ID, challengeId: null,
  selectedChallengeId: CHALLENGES[0] ? CHALLENGES[0].id : "",
  solved: [], trace: null, regList: [0, 1, 2, 3, 4, 5, 6, 7], index: 0,
  playing: false, timer: null, dirty: false, challengeResult: null,
  shareNotice: "", shareLink: "", shareNoticeError: false,
};

function loadStored() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return data && data.v === 1 ? data : null;
  } catch { return null; }
}

function setSaveState(text) { els["save-state"].textContent = text; }

function saveStored() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      v: 1, program: state.program, mode: state.mode, forwarding: state.forwarding,
      stalls: state.stalls, sampleId: state.sampleId, challengeId: state.challengeId,
      selectedChallengeId: state.selectedChallengeId, solved: state.solved,
    }));
    setSaveState("저장됨");
  } catch {
    setSaveState("저장 불가 (localStorage 차단됨)");
  }
}

function showParseErrors(errors) {
  els["parse-errors"].hidden = false;
  els["parse-errors"].innerHTML = `<strong>프로그램을 실행할 수 없습니다.</strong><ul>${errors
    .map((e) => `<li>${e.line}번째 줄: ${R.esc(e.message)}</li>`).join("")}</ul>`;
}
function clearParseErrors() { els["parse-errors"].hidden = true; els["parse-errors"].innerHTML = ""; }

function setNotice(message, isError, link = "") {
  state.shareNotice = message;
  state.shareNoticeError = !!isError;
  state.shareLink = link;
  renderShareNotice();
}
function renderShareNotice() {
  els["share-notice"].className = "share-notice" + (state.shareNoticeError ? " error" : "");
  els["share-notice"].innerHTML = state.shareNotice
    ? R.esc(state.shareNotice) + (state.shareLink ? `<input class="share-link" readonly value="${R.esc(state.shareLink)}" aria-label="공유 링크">` : "")
    : "";
}

function syncControls() {
  els["sample-select"].value = state.sampleId;
  els["challenge-select"].value = state.selectedChallengeId;
  document.querySelectorAll('input[name="mode"]').forEach((r) => { r.checked = r.value === state.mode; });
  els["forwarding-toggle"].checked = state.forwarding;
  els["stalls-toggle"].checked = state.stalls;
  const ooo = state.mode === "ooo";
  els["forwarding-toggle"].disabled = ooo;
  els["stalls-toggle"].disabled = ooo;
  els["forwarding-toggle"].closest(".switch").classList.toggle("disabled", ooo);
  els["stalls-toggle"].closest(".switch").classList.toggle("disabled", ooo);
}

function renderConfigNote() {
  let text;
  if (state.mode === "ooo") {
    text = "비순차 실행에서는 ROB가 해저드를 처리합니다. 전방전달·스톨 설정은 순차 실행으로 돌아갈 때 적용됩니다.";
  } else if (state.forwarding && state.stalls) {
    text = "전방전달 켜짐 + 스톨 켜짐: ALU 결과는 전방전달로 넘기고, 로드-사용 해저드만 1사이클 스톨합니다.";
  } else if (state.forwarding && !state.stalls) {
    text = "전방전달만 켜짐: 로드-사용 해저드를 스톨하지 않아 이전 값을 쓸 수 있습니다(해저드 무시로 표시).";
  } else if (!state.forwarding && state.stalls) {
    text = "전방전달 꺼짐 + 스톨 켜짐: 생산 명령이 WB에 도달할 때까지 2사이클씩 스톨합니다.";
  } else {
    text = "전방전달·스톨 모두 꺼짐: 해저드를 무시하므로 결과가 실제 CPU와 다를 수 있습니다.";
  }
  els["config-note"].textContent = text;
}

function renderSampleHint() {
  const sample = getSample(state.sampleId);
  els["sample-hint"].textContent = sample ? sample.hint : "직접 작성한 프로그램입니다. 고친 뒤 “적용하고 실행”을 누르세요.";
}

function updateDirtyUI() {
  els["dirty-note"].hidden = !state.dirty;
  els["run-btn"].textContent = state.dirty ? "적용하고 실행 (수정됨)" : "적용하고 실행";
}

function updateButtons() {
  const last = Math.max(0, state.trace ? state.trace.cycles.length - 1 : 0);
  els["back-btn"].disabled = state.index <= 0;
  els["reset-btn"].disabled = state.index <= 0;
  els["fwd-btn"].disabled = state.index >= last;
  els["end-btn"].disabled = state.index >= last;
  els["play-btn"].textContent = state.playing ? "⏸ 정지" : "▶ 자동 실행";
  els["play-btn"].setAttribute("aria-pressed", state.playing ? "true" : "false");
}

function cycleSummary(snap, trace) {
  const parts = [];
  (snap.stage || []).forEach((st, i) => { if (st) parts.push(`I${i} ${st === "ST" ? "스톨" : st === "X" ? "플러시" : st}`); });
  let text = `사이클 ${snap.cycle} / ${trace.totalCycles}. ${parts.length ? parts.join(", ") : "실행 중인 명령어 없음"}.`;
  if (snap.stall) text += " 스톨 1건.";
  if (snap.forwards && snap.forwards.length) text += ` 전방전달 ${snap.forwards.length}건.`;
  if (snap.writes && snap.writes.length) text += ` 레지스터 쓰기 ${snap.writes.length}건.`;
  if (snap.hazardIgnored) text += " 해저드 무시 발생.";
  if (snap.error) text += " 오류 발생.";
  return text;
}

function scrollDiagramToCurrent() {
  const wrap = els["diagram-wrap"];
  const cell = wrap.querySelector(`.col-hit[data-cycle="${state.index}"]`);
  if (!cell) return;
  const cellRect = cell.getBoundingClientRect();
  const wrapRect = wrap.getBoundingClientRect();
  if (cellRect.left < wrapRect.left + 4) {
    wrap.scrollLeft += cellRect.left - wrapRect.left - 4;
  } else if (cellRect.right > wrapRect.right - 4) {
    wrap.scrollLeft += cellRect.right - wrapRect.right + 4;
  }
}

function renderChallengeInfo() {
  const active = state.challengeId ? getChallenge(state.challengeId) : null;
  const info = active || getChallenge(state.selectedChallengeId);
  els["challenge-desc"].textContent = info ? info.desc : "도전 과제를 선택하세요.";
  els["challenge-hint"].hidden = !info;
  els["challenge-hint"].textContent = info ? "힌트: " + info.hint : "";
  const status = els["challenge-status"];
  const res = state.challengeResult;
  if (res && (!active || res.challengeId === active.id)) {
    status.className = "challenge-status " + (res.status === "pass" ? "pass" : res.status === "fail" ? "fail" : "error");
    status.textContent = res.message;
  } else if (active && state.dirty) {
    status.className = "challenge-status";
    status.textContent = "프로그램이 수정되었습니다. “정답 확인”을 눌러 채점하세요.";
  } else if (active && state.trace) {
    status.className = "challenge-status";
    status.textContent = `현재 ${state.trace.totalCycles}사이클 / 목표 ${active.targetCycles}사이클 이하`;
  } else {
    status.className = "challenge-status";
    status.textContent = "";
  }
  els["challenge-list"].innerHTML = CHALLENGES.map((c) => {
    const done = state.solved.includes(c.id);
    return `<li class="${done ? "done" : ""}"><span>${R.esc(c.title)} <span class="solved-badge">· 목표 ${c.targetCycles}사이클</span></span><span class="solved-badge">${done ? "✓ 달성" : "미달성"}</span></li>`;
  }).join("");
}

function renderAll() {
  const trace = state.trace;
  if (!trace) return;
  const snap = trace.cycles[state.index];
  els["cycle-counter"].textContent = `${state.index + 1} / ${trace.totalCycles}`;
  els["mode-badge"].textContent = trace.mode === "ooo" ? "비순차 실행 · ROB" : "순차 실행 · 5단계";
  els["mode-badge"].classList.toggle("accent", trace.mode === "ooo");
  R.renderMetrics(els.metrics, trace);
  R.renderDiagram(els["diagram-wrap"], trace, state.index);
  R.renderInstrKey(els["instr-key"], trace);
  R.renderLegend(els.legend, trace);
  R.renderEvents(els["events-list"], snap, trace);
  R.renderRegisters(els["reg-grid"], snap, state.regList);
  R.renderRob(els["rob-card"], els["rob-committed"], els["rob-list"], snap, trace, state.index);
  R.renderSummary(els["summary-grid"], els["summary-warning"], els["memory-note"], trace);
  els["diagram-status"].textContent = cycleSummary(snap, trace);
  renderConfigNote();
  renderSampleHint();
  renderChallengeInfo();
  renderShareNotice();
  updateDirtyUI();
  updateButtons();
  scrollDiagramToCurrent();
}

function stopPlaying() {
  if (state.timer !== null) { clearInterval(state.timer); state.timer = null; }
  state.playing = false;
}

function tick() {
  if (!state.trace) return;
  const last = state.trace.cycles.length - 1;
  if (state.index >= last) { stopPlaying(); renderAll(); return; }
  state.index++;
  if (state.index >= last) stopPlaying();
  renderAll();
}

function goTo(index) {
  if (!state.trace) return;
  stopPlaying();
  const last = state.trace.cycles.length - 1;
  state.index = Math.max(0, Math.min(last, index));
  renderAll();
}

function togglePlay() {
  if (!state.trace) return;
  if (state.playing) { stopPlaying(); renderAll(); return; }
  if (state.index >= state.trace.cycles.length - 1) state.index = 0;
  state.playing = true;
  state.timer = setInterval(tick, PLAY_MS);
  renderAll();
}

function startTrace(parsed) {
  stopPlaying();
  state.regList = registerList(parsed.regsUsed);
  state.trace = simulateProgram(parsed.instructions, {
    mode: state.mode, forwarding: state.forwarding, stalls: state.stalls,
  });
  state.index = 0;
  state.dirty = false;
  state.challengeResult = state.challengeId ? evaluateChallenge(getChallenge(state.challengeId), state.program) : null;
  saveStored();
  renderAll();
}

function runCurrent() {
  const src = els["program-editor"].value;
  const parsed = parseProgram(src);
  if (!parsed.ok) { showParseErrors(parsed.errors); return false; }
  clearParseErrors();
  state.program = src;
  startTrace(parsed);
  return true;
}

function applySettings(patch) {
  const next = { mode: state.mode, forwarding: state.forwarding, stalls: state.stalls, ...patch };
  const parsed = parseProgram(els["program-editor"].value);
  if (!parsed.ok) {
    showParseErrors(parsed.errors);
    syncControls();
    return;
  }
  clearParseErrors();
  if (state.challengeId) { state.challengeId = null; state.challengeResult = null; }
  state.mode = next.mode;
  state.forwarding = next.forwarding;
  state.stalls = next.stalls;
  state.program = els["program-editor"].value;
  syncControls();
  startTrace(parsed);
}

function startChallenge() {
  const c = getChallenge(state.selectedChallengeId);
  if (!c) return;
  const cfg = challengeConfig(c);
  state.mode = cfg.mode;
  state.forwarding = cfg.forwarding;
  state.stalls = cfg.stalls;
  state.challengeId = c.id;
  state.sampleId = "";
  state.challengeResult = null;
  state.dirty = false;
  els["program-editor"].value = c.starter;
  state.program = c.starter;
  syncControls();
  runCurrent();
  els["program-editor"].scrollTop = 0;
}

function checkChallenge() {
  const c = getChallenge(state.selectedChallengeId);
  if (!c) return;
  const src = els["program-editor"].value;
  const parsed = parseProgram(src);
  if (!parsed.ok) {
    showParseErrors(parsed.errors);
    state.challengeId = c.id;
    state.challengeResult = {
      status: "error", challengeId: c.id, errors: parsed.errors,
      message: "프로그램에 문법 오류가 있어 채점할 수 없습니다. 오류 목록을 확인하세요.",
      totalCycles: null, targetCycles: c.targetCycles, regMismatches: [],
    };
    renderChallengeInfo();
    return;
  }
  clearParseErrors();
  const cfg = challengeConfig(c);
  state.mode = cfg.mode;
  state.forwarding = cfg.forwarding;
  state.stalls = cfg.stalls;
  state.challengeId = c.id;
  state.sampleId = "";
  state.program = src;
  syncControls();
  startTrace(parsed);
  if (state.challengeResult && state.challengeResult.status === "pass") {
    if (!state.solved.includes(c.id)) state.solved.push(c.id);
    saveStored();
    goTo(state.trace.cycles.length - 1);
  }
}

function copyText(text) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(text).then(
        () => setNotice("공유 링크를 클립보드에 복사했습니다.", false),
        () => setNotice("클립보드에 접근할 수 없어 링크를 아래에 표시했습니다. 길게 눌러 복사하세요.", true, text)
      );
      return;
    }
  } catch { /* fall back below */ }
  setNotice("클립보드에 접근할 수 없어 링크를 아래에 표시했습니다. 길게 눌러 복사하세요.", true, text);
}

function handleCopyLink() {
  const hash = makeShareHash(els["program-editor"].value, {
    mode: state.mode, forwarding: state.forwarding, stalls: state.stalls,
  });
  copyText(location.href.split("#")[0] + hash);
}

function handleExportJson() {
  try {
    const json = buildExportJson(els["program-editor"].value, {
      mode: state.mode, forwarding: state.forwarding, stalls: state.stalls,
    });
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "pipeline-hazard-lab.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice("JSON 파일을 내보냈습니다 (pipeline-hazard-lab.json).", false);
  } catch (err) {
    setNotice("JSON 내보내기에 실패했습니다: " + (err && err.message ? err.message : "알 수 없는 오류"), true);
  }
}

function populateSelects() {
  els["sample-select"].innerHTML = `<option value="">직접 입력 (내 프로그램)</option>` + SAMPLES
    .map((s) => `<option value="${R.esc(s.id)}">${R.esc(s.title)}</option>`).join("");
  els["challenge-select"].innerHTML = CHALLENGES
    .map((c) => `<option value="${R.esc(c.id)}">${R.esc(c.title)} · 목표 ${c.targetCycles}사이클</option>`).join("");
}

function bindEvents() {
  els["run-btn"].addEventListener("click", runCurrent);
  els["reset-btn"].addEventListener("click", () => goTo(0));
  els["back-btn"].addEventListener("click", () => goTo(state.index - 1));
  els["fwd-btn"].addEventListener("click", () => goTo(state.index + 1));
  els["end-btn"].addEventListener("click", () => goTo(state.trace.cycles.length - 1));
  els["play-btn"].addEventListener("click", togglePlay);

  els["program-editor"].addEventListener("input", () => {
    state.program = els["program-editor"].value;
    state.dirty = true;
    state.challengeResult = null;
    saveStored();
    updateDirtyUI();
    renderChallengeInfo();
  });
  els["program-editor"].addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); runCurrent(); }
  });

  els["sample-select"].addEventListener("change", () => {
    const id = els["sample-select"].value;
    state.sampleId = id;
    const sample = getSample(id);
    if (!sample) { saveStored(); renderSampleHint(); return; }
    state.mode = sample.mode;
    state.forwarding = sample.forwarding;
    state.stalls = sample.stalls;
    state.challengeId = null;
    state.challengeResult = null;
    els["program-editor"].value = sample.program;
    state.program = sample.program;
    syncControls();
    runCurrent();
  });

  document.querySelectorAll('input[name="mode"]').forEach((radio) => {
    radio.addEventListener("change", () => { if (radio.checked) applySettings({ mode: radio.value }); });
  });
  els["forwarding-toggle"].addEventListener("change", () => applySettings({ forwarding: els["forwarding-toggle"].checked }));
  els["stalls-toggle"].addEventListener("change", () => applySettings({ stalls: els["stalls-toggle"].checked }));

  els["diagram-wrap"].addEventListener("click", (e) => {
    const target = e.target && e.target.closest ? e.target.closest("[data-cycle]") : null;
    if (target) goTo(Number(target.getAttribute("data-cycle")));
  });
  els["diagram-wrap"].addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") { e.preventDefault(); goTo(state.index - 1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); goTo(state.index + 1); }
    else if (e.key === "Home") { e.preventDefault(); goTo(0); }
    else if (e.key === "End") { e.preventDefault(); goTo(state.trace.cycles.length - 1); }
  });

  els["challenge-select"].addEventListener("change", () => {
    state.selectedChallengeId = els["challenge-select"].value;
    saveStored();
    renderChallengeInfo();
  });
  els["challenge-start"].addEventListener("click", startChallenge);
  els["challenge-check"].addEventListener("click", checkChallenge);
  els["copy-link-btn"].addEventListener("click", handleCopyLink);
  els["export-json-btn"].addEventListener("click", handleExportJson);

  let resizeTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!state.trace) return;
      R.renderDiagram(els["diagram-wrap"], state.trace, state.index);
      scrollDiagramToCurrent();
    }, 120);
  });
}

function init() {
  populateSelects();
  const hashData = parseShareHash(location.hash);
  const stored = loadStored();
  let notice = "";
  if (hashData) {
    state.program = hashData.program;
    state.mode = hashData.mode;
    state.forwarding = hashData.forwarding;
    state.stalls = hashData.stalls;
    state.sampleId = "";
    notice = "공유 링크에서 프로그램과 설정을 불러왔습니다.";
    try { history.replaceState(null, "", location.pathname + location.search); } catch { /* ignore */ }
  } else if (stored) {
    const inOrder = stored.mode !== "ooo";
    state.program = typeof stored.program === "string" ? stored.program : getSample(DEFAULT_SAMPLE_ID).program;
    state.mode = inOrder ? "inorder" : "ooo";
    state.forwarding = stored.forwarding !== false;
    state.stalls = stored.stalls !== false;
    state.sampleId = getSample(stored.sampleId) ? stored.sampleId : "";
    state.challengeId = getChallenge(stored.challengeId) ? stored.challengeId : null;
    state.selectedChallengeId = getChallenge(stored.selectedChallengeId) ? stored.selectedChallengeId : state.selectedChallengeId;
    state.solved = Array.isArray(stored.solved) ? stored.solved.filter((id) => getChallenge(id)) : [];
  } else {
    const sample = getSample(DEFAULT_SAMPLE_ID);
    state.program = sample.program;
    state.mode = sample.mode;
    state.forwarding = sample.forwarding;
    state.stalls = sample.stalls;
    state.sampleId = sample.id;
  }
  els["program-editor"].value = state.program;
  let parsed = parseProgram(state.program);
  if (!parsed.ok) {
    const fallback = getSample(DEFAULT_SAMPLE_ID);
    state.program = fallback.program;
    state.sampleId = fallback.id;
    state.mode = fallback.mode;
    state.forwarding = fallback.forwarding;
    state.stalls = fallback.stalls;
    state.challengeId = null;
    els["program-editor"].value = state.program;
    parsed = parseProgram(state.program);
  }
  syncControls();
  bindEvents();
  if (notice) setNotice(notice, false);
  startTrace(parsed);
}

init();
