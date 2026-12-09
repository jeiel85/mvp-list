import {
  parseFormula, truthTable, checkInference, assignmentText,
} from "./logic.js";
import { RULES, checkProof, ruleLabel } from "./proof.js";
import { PROBLEMS } from "./problems.js";
import { stateFromHash, stateToHash } from "./storage.js";

const STORAGE_KEY = "proof-pad:workspace:v1";
const TABS = ["truth", "inference", "proof", "practice"];
const DEFAULT_STATE = {
  tab: "truth",
  formula: "p → (q ∧ ¬r)",
  premiseText: "p → q\np",
  conclusion: "q",
  goal: "q",
  proof: [],
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (text) => String(text).replace(/[&<>"']/g, (ch) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[ch]));

let state = normalizeState(DEFAULT_STATE);
let idCounter = 1;
let lastCheck = null;
let toastTimer = 0;

function normalizeState(raw) {
  const base = { ...DEFAULT_STATE, proof: [] };
  if (!raw || typeof raw !== "object") return base;
  const str = (value, fallback) => (typeof value === "string" ? value : fallback);
  const proof = Array.isArray(raw.proof) ? raw.proof.slice(0, 200) : [];
  const seen = new Set();
  base.tab = TABS.includes(raw.tab) ? raw.tab : "truth";
  base.formula = str(raw.formula, base.formula);
  base.premiseText = str(raw.premiseText, base.premiseText);
  base.conclusion = str(raw.conclusion, base.conclusion);
  base.goal = str(raw.goal, base.goal);
  base.proof = proof
    .filter((line) => line && typeof line === "object")
    .map((line, index) => {
      let id = line.id != null ? String(line.id) : String(index + 1);
      while (seen.has(id)) id = `${id}_${index}`;
      seen.add(id);
      let depth = Number(line.depth);
      if (!Number.isInteger(depth) || depth < 0 || depth > 5) depth = 0;
      return {
        id,
        depth,
        formula: str(line.formula, ""),
        rule: str(line.rule, "premise"),
        refs: Array.isArray(line.refs) ? line.refs.map(String) : [],
      };
    });
  return base;
}

function collectState() {
  return {
    tab: state.tab,
    formula: state.formula,
    premiseText: state.premiseText,
    conclusion: state.conclusion,
    goal: state.goal,
    proof: state.proof.map((line) => ({
      id: line.id, depth: line.depth, formula: line.formula, rule: line.rule, refs: [...line.refs],
    })),
  };
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(collectState()));
  } catch {
    // 저장 공간을 쓸 수 없어도 앱은 계속 동작한다.
  }
}

function clearSharedHash() {
  if (String(location.hash).startsWith("#s=")) {
    try {
      history.replaceState(null, "", location.pathname + location.search);
    } catch {
      // 주소를 바꾸지 못해도 저장은 계속한다.
    }
  }
}

function saveEdited() {
  clearSharedHash();
  saveState();
}

function loadSavedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeState(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function recomputeIdCounter() {
  let max = 0;
  for (const line of state.proof) {
    const n = Number.parseInt(line.id, 10);
    if (Number.isFinite(n)) max = Math.max(max, n);
  }
  idCounter = max + 1;
}

function toast(message) {
  const node = $("#toast");
  if (!node) return;
  node.textContent = message;
  node.classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => node.classList.remove("show"), 2600);
}

// ---------- 탭 ----------
const tabButtons = $$(".tabs [role='tab']");

function setTab(name, focus = false) {
  const tab = TABS.includes(name) ? name : "truth";
  state.tab = tab;
  for (const button of tabButtons) {
    const active = button.dataset.tab === tab;
    button.setAttribute("aria-selected", String(active));
    button.tabIndex = active ? 0 : -1;
    if (active && focus) button.focus();
  }
  for (const panel of $$("section[role='tabpanel']")) {
    panel.hidden = panel.id !== `pane-${tab}`;
  }
  if (tab === "truth") renderTruth();
  if (tab === "inference") renderInference();
  if (tab === "proof") renderProof();
  saveState();
}

tabButtons.forEach((button) => {
  button.addEventListener("click", () => setTab(button.dataset.tab));
});
$(".tabs").addEventListener("keydown", (event) => {
  const index = tabButtons.indexOf(document.activeElement);
  if (index < 0) return;
  let next = null;
  if (event.key === "ArrowRight") next = (index + 1) % tabButtons.length;
  if (event.key === "ArrowLeft") next = (index - 1 + tabButtons.length) % tabButtons.length;
  if (event.key === "Home") next = 0;
  if (event.key === "End") next = tabButtons.length - 1;
  if (next === null) return;
  event.preventDefault();
  setTab(tabButtons[next].dataset.tab, true);
});

// ---------- 진리표 ----------
const formulaInput = $("#formulaInput");
const formulaError = $("#formulaError");
const truthSummary = $("#truthSummary");
const truthTableWrap = $("#truthTableWrap");

function renderTruth() {
  if (!formulaInput) return;
  state.formula = formulaInput.value;
  let data;
  try {
    data = truthTable(formulaInput.value);
  } catch (err) {
    formulaError.textContent = err.message;
    truthSummary.replaceChildren();
    truthTableWrap.innerHTML = '<p class="empty-state">식을 고치면 진리표가 여기에 나타납니다.</p>';
    return;
  }
  formulaError.textContent = "";
  const vars = data.vars;
  const rows = data.rows.length;
  let title = "우연식입니다";
  let detail = "변수 값에 따라 참과 거짓이 갈립니다.";
  let cls = "warn";
  if (data.isTautology) {
    title = "항진식입니다";
    detail = "모든 변수 조합에서 참입니다.";
    cls = "";
  } else if (data.isContradiction) {
    title = "모순식입니다";
    detail = "모든 변수 조합에서 거짓입니다.";
    cls = "bad";
  }
  truthSummary.innerHTML = `<div class="summary-box ${cls}"><strong>${title}</strong>${detail} ` +
    `<span class="hint">변수 ${vars.length}개 · ${rows}행</span></div>`;

  let html = '<table class="truth"><caption class="sr-only">입력한 식의 진리표</caption><thead><tr>';
  for (const name of vars) html += `<th scope="col">${esc(name)}</th>`;
  data.columns.forEach((col, index) => {
    const main = index === data.columns.length - 1 ? "main" : "";
    html += `<th scope="col" class="${main}">${esc(col.text)}</th>`;
  });
  html += "</tr></thead><tbody>";
  for (const row of data.rows) {
    html += "<tr>";
    for (const name of vars) {
      const value = row.assignment[name];
      html += `<td class="${value ? "val-true" : "val-false"}">${value ? "참" : "거짓"}</td>`;
    }
    row.values.forEach((value, index) => {
      const main = index === data.columns.length - 1 ? "main" : "";
      html += `<td class="${main} ${value ? "val-true" : "val-false"}">${value ? "참" : "거짓"}</td>`;
    });
    html += "</tr>";
  }
  html += "</tbody></table>";
  truthTableWrap.innerHTML = html + '<p class="table-note">가장 오른쪽 열이 전체 식의 값입니다. 위쪽 식은 부분식입니다. 표는 옆으로 넘겨 볼 수 있습니다.</p>';
}

formulaInput.addEventListener("input", () => {
  renderTruth();
  saveEdited();
});
$$(".key").forEach((button) => {
  button.addEventListener("click", () => {
    const text = button.dataset.insert || "";
    const start = formulaInput.selectionStart ?? formulaInput.value.length;
    const end = formulaInput.selectionEnd ?? formulaInput.value.length;
    formulaInput.value = formulaInput.value.slice(0, start) + text + formulaInput.value.slice(end);
    formulaInput.focus();
    const caret = start + text.length;
    formulaInput.setSelectionRange(caret, caret);
    formulaInput.dispatchEvent(new Event("input", { bubbles: true }));
  });
});
$$(".chip[data-example]").forEach((button) => {
  button.addEventListener("click", () => {
    formulaInput.value = button.dataset.example || "";
    formulaInput.focus();
    formulaInput.dispatchEvent(new Event("input", { bubbles: true }));
  });
});

// ---------- 반례 찾기 ----------
const premiseInput = $("#premiseInput");
const conclusionInput = $("#conclusionInput");
const inferenceError = $("#inferenceError");
const inferenceResult = $("#inferenceResult");

function renderInference() {
  if (!premiseInput) return;
  state.premiseText = premiseInput.value;
  state.conclusion = conclusionInput.value;
  inferenceError.textContent = "";
  let data;
  try {
    data = checkInference(premiseInput.value.split(/\r?\n/), conclusionInput.value);
  } catch (err) {
    inferenceResult.replaceChildren();
    inferenceError.textContent = err.message;
    return;
  }
  const varLine = data.vars.length
    ? `변수 ${data.vars.map(esc).join(", ")} · 경우 ${2 ** data.vars.length}개`
    : "변수 없음";
  if (data.valid) {
    inferenceResult.innerHTML = '<div class="summary-box"><strong>타당한 추론입니다</strong>' +
      "전제가 모두 참인 모든 경우에 결론도 참입니다. " +
      `<span class="hint">${varLine}</span></div>`;
    return;
  }
  const assignment = assignmentText(data.counterexample.assignment, data.vars);
  inferenceResult.innerHTML = '<div class="summary-box bad"><strong>반례가 있습니다</strong>' +
    "전제가 모두 참인데 결론이 거짓인 조합이 있습니다." +
    `<p class="mono">${esc(assignment)}</p>` +
    `<p class="hint">전제: 모두 참 · 결론: 거짓 · 반례 ${data.counterexampleCount}개 중 첫 번째 · ${varLine}</p></div>`;
}

$("#checkInferenceBtn").addEventListener("click", () => {
  renderInference();
  saveState();
});
[premiseInput, conclusionInput].forEach((input) => {
  input.addEventListener("input", () => {
    inferenceError.textContent = "";
    inferenceResult.replaceChildren();
    state.premiseText = premiseInput.value;
    state.conclusion = conclusionInput.value;
    saveEdited();
  });
});

// ---------- 증명 작업대 ----------
const goalInput = $("#goalInput");
const lineForm = $("#lineForm");
const lineFormula = $("#lineFormula");
const lineRule = $("#lineRule");
const lineRefs = $("#lineRefs");
const lineDepth = $("#lineDepth");
const lineError = $("#lineError");
const ruleHelp = $("#ruleHelp");
const proofLines = $("#proofLines");
const proofStatus = $("#proofStatus");
const proofBadge = $("#proofBadge");

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "hidden") node.hidden = Boolean(value);
    else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else node.setAttribute(key, value);
  }
  for (const child of children) {
    if (child !== null && child !== undefined) node.append(child);
  }
  return node;
}

function iconButton(label, aria, handler) {
  return el("button", { type: "button", "aria-label": aria, title: aria, onclick: handler }, label);
}

function initRuleSelect() {
  lineRule.replaceChildren();
  for (const rule of RULES) {
    const option = document.createElement("option");
    option.value = rule.id;
    option.textContent = rule.label;
    lineRule.append(option);
  }
  lineRule.value = "premise";
  updateRuleHelp();
}

function updateRuleHelp() {
  const def = RULES.find((rule) => rule.id === lineRule.value);
  ruleHelp.textContent = def ? `${def.help} 인용 ${def.refs}줄.` : "";
  lineRefs.placeholder = def && def.refs
    ? `예: ${Array.from({ length: def.refs }, (_, i) => i + 1).join(", ")}`
    : "인용 없음";
  if (def?.id === "assume") {
    const last = state.proof[state.proof.length - 1];
    const suggested = Math.min(5, (last ? Number(last.depth) : 0) + 1);
    lineDepth.value = String(suggested);
  }
}

function makeId() {
  const used = new Set(state.proof.map((line) => line.id));
  while (used.has(String(idCounter))) idCounter += 1;
  return String(idCounter++);
}

function resolveRefInput(text) {
  const tokens = String(text).split(/[\s,]+/).filter(Boolean);
  if (tokens.length && state.proof.length === 0) {
    throw new Error("아직 인용할 줄이 없습니다.");
  }
  return tokens.map((token) => {
    if (!/^\d+$/.test(token)) throw new Error(`'${token}'은(는) 줄 번호가 아닙니다.`);
    const number = Number(token);
    if (number < 1 || number > state.proof.length) {
      throw new Error(`인용 줄 번호는 1부터 ${state.proof.length}까지입니다.`);
    }
    return state.proof[number - 1].id;
  });
}

function adjustDepth(id, delta) {
  const target = state.proof.find((line) => line.id === id);
  if (!target) return;
  target.depth = Math.max(0, Math.min(5, Number(target.depth) + delta));
  renderProof();
  saveEdited();
}

function deleteProofLine(id) {
  state.proof = state.proof.filter((line) => line.id !== id);
  renderProof();
  saveEdited();
}

function renderProof() {
  if (!proofLines) return;
  state.goal = goalInput.value;
  lastCheck = checkProof(state.proof, state.goal);
  const result = lastCheck;

  if (result.lines.length === 0) {
    proofLines.replaceChildren(el("p", {
      class: "empty-state",
      text: "아직 증명 줄이 없습니다. 오른쪽에서 첫 줄을 추가하거나 연습 문제를 불러오세요.",
    }));
  } else {
    const rows = result.lines.map((line) => {
      const cited = line.refs.filter((n) => n !== null);
      const meta = [
        line.ruleLabel,
        cited.length ? `인용 ${cited.join(", ")}` : "인용 없음",
        `들여쓰기 ${line.depth}`,
      ].join(" · ");
      const body = el("div", {},
        el("div", { class: "line-formula", text: line.display }),
        el("div", { class: "line-meta", text: meta }),
      );
      if (!line.ok) {
        body.append(el("div", { class: "line-errors", text: line.errors.join(" / ") }));
      }
      const actions = el("div", { class: "line-actions" },
        iconButton("←", `${line.number}번 줄 들여쓰기 줄이기`, () => adjustDepth(line.id, -1)),
        iconButton("→", `${line.number}번 줄 들여쓰기 늘리기`, () => adjustDepth(line.id, 1)),
        iconButton("×", `${line.number}번 줄 삭제`, () => deleteProofLine(line.id)),
      );
      return el("div", {
        class: `proof-line ${line.ok ? "ok" : "bad"}`,
        style: `--depth:${line.depth}`,
      }, el("span", { class: "line-num", text: String(line.number) }), body, actions);
    });
    proofLines.replaceChildren(...rows);
  }

  let badgeText = "0줄";
  let badgeClass = "badge";
  if (result.goalReached) {
    badgeText = "증명 완료";
    badgeClass = "badge ok";
  } else if (result.errorCount > 0) {
    badgeText = `오류 ${result.errorCount}`;
    badgeClass = "badge bad";
  } else if (result.lines.length > 0) {
    badgeText = "검증됨";
  }
  proofBadge.textContent = badgeText;
  proofBadge.className = badgeClass;

  let statusHtml = "";
  if (result.goalError) {
    statusHtml = `<div class="summary-box bad"><strong>목표 식 오류</strong>${esc(result.goalError)}</div>`;
  } else if (!String(state.goal).trim()) {
    statusHtml = '<p class="hint">목표 식을 입력하면 증명 완료 여부를 확인합니다.</p>';
  } else if (result.goalReached) {
    statusHtml = '<div class="summary-box"><strong>증명 완료</strong>' +
      `목표 <span class="mono">${esc(result.goalDisplay)}</span>를 ${result.goalLine}번 줄에서 얻었습니다.</div>`;
  } else if (result.lines.length === 0) {
    statusHtml = `<p class="hint">목표: <span class="mono">${esc(result.goalDisplay || state.goal)}</span> · 첫 줄을 기다리는 중입니다.</p>`;
  } else if (result.errorCount > 0) {
    statusHtml = `<div class="summary-box bad"><strong>오류 ${result.errorCount}개</strong>` +
      "빨간 줄의 안내를 고치면 자동으로 다시 검사합니다.</div>";
  } else {
    statusHtml = '<div class="summary-box warn"><strong>목표 미도달</strong>' +
      `모든 줄은 유효하지만 목표 <span class="mono">${esc(result.goalDisplay)}</span>와 같은 식이 없습니다.</div>`;
  }
  proofStatus.innerHTML = statusHtml;
}

lineRule.addEventListener("change", updateRuleHelp);
goalInput.addEventListener("input", () => {
  state.goal = goalInput.value;
  renderProof();
  saveEdited();
});

lineForm.addEventListener("submit", (event) => {
  event.preventDefault();
  lineError.textContent = "";
  const formula = lineFormula.value.trim();
  if (!formula) {
    lineError.textContent = "식을 입력해 주세요.";
    lineFormula.focus();
    return;
  }
  try {
    parseFormula(formula);
  } catch (err) {
    lineError.textContent = `식 오류: ${err.message}`;
    lineFormula.focus();
    return;
  }
  if (state.proof.length >= 200) {
    lineError.textContent = "증명 줄은 최대 200개까지 추가할 수 있습니다.";
    return;
  }
  let refs;
  try {
    refs = resolveRefInput(lineRefs.value);
  } catch (err) {
    lineError.textContent = err.message;
    lineRefs.focus();
    return;
  }
  const depth = Math.max(0, Math.min(5, Number(lineDepth.value) || 0));
  state.proof.push({
    id: makeId(),
    depth,
    formula,
    rule: lineRule.value,
    refs,
  });
  lineFormula.value = "";
  lineRefs.value = "";
  lineFormula.focus();
  renderProof();
  saveEdited();
});

$("#undoBtn").addEventListener("click", () => {
  if (state.proof.length === 0) {
    toast("지울 줄이 없습니다.");
    return;
  }
  state.proof.pop();
  renderProof();
  saveEdited();
  toast("마지막 줄을 지웠습니다.");
});

$("#clearProofBtn").addEventListener("click", () => {
  if (state.proof.length === 0) {
    toast("증명이 이미 비어 있습니다.");
    return;
  }
  state.proof = [];
  renderProof();
  saveEdited();
  toast("증명 줄을 모두 지웠습니다.");
});

// ---------- 연습 문제 ----------
function loadProblem(problem) {
  state.proof = problem.proof.map((step, index) => ({
    id: String(index + 1),
    depth: step.depth,
    formula: step.formula,
    rule: step.rule,
    refs: step.refs.map(String),
  }));
  idCounter = state.proof.length + 1;
  state.goal = problem.conclusion;
  state.premiseText = problem.premises.join("\n");
  state.conclusion = problem.conclusion;
  goalInput.value = state.goal;
  premiseInput.value = state.premiseText;
  conclusionInput.value = state.conclusion;
  inferenceResult.replaceChildren();
  setTab("proof", true);
  renderProof();
  saveEdited();
  toast("연습 문제를 작업대로 불러왔습니다.");
}

function renderProblems() {
  const list = $("#problemList");
  if (!list) return;
  const cards = PROBLEMS.map((problem) => {
    const head = el("div", { class: "problem-head" },
      el("span", { class: "badge level", text: problem.level }),
      el("h3", { text: problem.title }),
    );
    const seed = el("p", {
      class: "seed",
      text: `${problem.premises.length ? `전제: ${problem.premises.join(" / ")}` : "전제 없음"}  ⊢  ${problem.conclusion}`,
    });
    const question = el("p", { text: problem.question });

    const hintBox = el("div", { class: "problem-extra", hidden: true },
      el("p", { class: "hint", text: `힌트: ${problem.hint}` }),
    );
    const solutionBox = el("div", { class: "problem-extra", hidden: true });
    const steps = el("ol", { class: "steps" });
    for (const step of problem.proof) {
      steps.append(el("li", {},
        el("span", { class: "mono", text: step.formula }),
        " ",
        el("span", {
          class: "r",
          text: `— ${ruleLabel(step.rule)}${step.refs.length ? ` · 인용 ${step.refs.join(", ")}` : ""}`,
        }),
      ));
    }
    solutionBox.append(steps);

    const hintBtn = el("button", { type: "button", class: "ghost", "aria-expanded": "false" }, "힌트");
    hintBtn.addEventListener("click", () => {
      hintBox.hidden = !hintBox.hidden;
      hintBtn.textContent = hintBox.hidden ? "힌트" : "힌트 닫기";
      hintBtn.setAttribute("aria-expanded", String(!hintBox.hidden));
    });
    const solutionBtn = el("button", { type: "button", class: "ghost", "aria-expanded": "false" }, "풀이");
    solutionBtn.addEventListener("click", () => {
      solutionBox.hidden = !solutionBox.hidden;
      solutionBtn.textContent = solutionBox.hidden ? "풀이" : "풀이 닫기";
      solutionBtn.setAttribute("aria-expanded", String(!solutionBox.hidden));
    });
    const loadBtn = el("button", { type: "button", class: "ghost" }, "작업대로 보내기");
    loadBtn.addEventListener("click", () => loadProblem(problem));

    return el("article", { class: "problem" },
      head, seed, question,
      el("div", { class: "problem-actions" }, hintBtn, solutionBtn, loadBtn),
      hintBox, solutionBox,
    );
  });
  list.replaceChildren(...cards);
}

// ---------- 저장 · 공유 · 시작 ----------
$("#saveBtn").addEventListener("click", () => {
  saveState();
  toast("현재 작업을 이 기기에 저장했습니다.");
});

$("#shareBtn").addEventListener("click", async () => {
  const hash = stateToHash(collectState());
  const url = location.href.split("#")[0] + hash;
  try {
    history.replaceState(null, "", location.pathname + location.search + hash);
  } catch {
    // 주소를 바꿀 수 없어도 복사는 시도한다.
  }
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(url);
      toast("공유 링크를 복사했습니다.");
      return;
    }
  } catch {
    // 클립보드 권한이 없으면 아래 안내로 넘어간다.
  }
  toast("주소창의 링크를 복사해 공유하세요.");
});

function loadInitialState() {
  const shared = stateFromHash(location.hash);
  if (shared) {
    state = normalizeState(shared);
    try {
      history.replaceState(null, "", location.pathname + location.search);
    } catch {
      // 해시를 지우지 못해도 공유 상태는 이미 적용됐다.
    }
    window.setTimeout(() => toast("공유 링크의 작업을 불러왔습니다."), 300);
  } else {
    const saved = loadSavedState();
    if (saved) state = saved;
  }
  recomputeIdCounter();
  formulaInput.value = state.formula;
  premiseInput.value = state.premiseText;
  conclusionInput.value = state.conclusion;
  goalInput.value = state.goal;
}

function init() {
  loadInitialState();
  initRuleSelect();
  renderProblems();
  setTab(state.tab);
  renderTruth();
  renderInference();
  renderProof();
  saveState();
}

init();
