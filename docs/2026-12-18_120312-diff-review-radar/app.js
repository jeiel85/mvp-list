import { analyzeDiff, buildUnifiedDiff, hashText, RISK_LABEL } from "./logic.js";
import {
  loadState, saveState, getSession, toggleCheck, setNote, checklistFor,
  fileProgress, overallProgress, buildMarkdownReport,
} from "./review.js";
import { SAMPLE_DIFF, SAMPLE_TITLE } from "./sample.js";

const MAX_DIFF_CHARS = 1_500_000;
const MAX_FILE_BYTES = 1_000_000;
const MAX_PREVIEW_LINES = 80;
const STATUS_TEXT = { added: "신규 파일", deleted: "삭제된 파일", renamed: "이름 변경" };

const $ = (id) => document.getElementById(id);
const els = {
  input: $("diff-input"), status: $("input-status"), results: $("results"), empty: $("empty-state"),
  btnAnalyze: $("btn-analyze"), btnSample: $("btn-sample"), btnClear: $("btn-clear"),
  fileOld: $("file-old"), fileNew: $("file-new"), pairNames: $("pair-names"), btnCompare: $("btn-compare"),
};

function storage() { try { return window.localStorage; } catch { return null; } }
let state = loadState(storage());
let current = null;
let ui = { overall: null, preview: null };
const openPaths = new Set();
const cardRefs = new Map();

function setStatus(kind, msg) {
  els.status.className = "status " + kind;
  els.status.textContent = msg;
}

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, "");
    else node.setAttribute(k, String(v));
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

function markdownNow() {
  if (!current) return "";
  const sess = getSession(state, current.fingerprint);
  return buildMarkdownReport(current.analysis, sess, { title: current.title });
}

function refreshSummary() {
  if (!current || !ui.overall) return;
  const prog = overallProgress(current.analysis, getSession(state, current.fingerprint));
  ui.overall.textContent = `${prog.done}/${prog.total}`;
  if (ui.preview) ui.preview.value = markdownNow();
}

function persist() {
  if (!saveState(storage(), state)) setStatus("info", "브라우저 저장 공간을 쓸 수 없어 이번 세션에만 체크리스트가 유지됩니다.");
}

function runAnalysis(text, title, sourceLabel) {
  if (!text.trim()) {
    setStatus("error", "diff를 먼저 붙여넣어 주세요. 또는 아래에서 로컬 파일 두 개를 골라 비교할 수 있습니다.");
    els.input.focus();
    return false;
  }
  if (text.length > MAX_DIFF_CHARS) {
    setStatus("error", `내용이 너무 큽니다(현재 ${text.length.toLocaleString()}자). ${MAX_DIFF_CHARS.toLocaleString()}자 이하로 나눠서 분석해 주세요.`);
    return false;
  }
  let analysis;
  try {
    analysis = analyzeDiff(text);
  } catch (err) {
    setStatus("error", err && err.message ? err.message : "diff를 해석하지 못했습니다.");
    return false;
  }
  const finalTitle = title || (analysis.files.length === 1 ? analysis.files[0].path : "붙여넣은 diff");
  current = { analysis, fingerprint: hashText(text), title: finalTitle };
  openPaths.clear();
  openPaths.add(analysis.files[analysis.order[0]].path);
  renderResults();
  const s = analysis.summary;
  setStatus("ok", `${sourceLabel}: 파일 ${s.fileCount}개, +${s.additions}/-${s.deletions}줄을 분석했습니다. 추천 순서 1번부터 확인하세요.`);
  try { els.results.scrollIntoView({ behavior: "smooth", block: "start" }); } catch { /* 구형 브라우저 */ }
  return true;
}

function onToggleFile(path, toggle, detail) {
  const willOpen = !openPaths.has(path);
  if (willOpen) openPaths.add(path); else openPaths.delete(path);
  toggle.setAttribute("aria-expanded", String(willOpen));
  detail.hidden = !willOpen;
}

function onCheckChange(file, itemId, checkbox, card) {
  state = toggleCheck(state, current.fingerprint, file.path, itemId);
  persist();
  const sess = getSession(state, current.fingerprint);
  const p = fileProgress(file, sess);
  const progEl = card.querySelector("[data-role='file-progress']");
  if (progEl) progEl.textContent = `체크 ${p.done}/${p.total}`;
  refreshSummary();
}

function onNoteInput(file, value) {
  state = setNote(state, current.fingerprint, file.path, value);
  persist();
  refreshSummary();
}

function buildHunks(file) {
  if (file.binary) {
    return el("p", { class: "no-diff-note" }, `바이너리 파일이라 텍스트 diff를 표시할 수 없습니다.${file.binaryNote ? " (" + file.binaryNote + ")" : ""}`);
  }
  if (!file.hunks.length) return el("p", { class: "no-diff-note" }, "텍스트 hunk가 없는 변경입니다(이름 변경·모드 변경 등).");
  const wrap = el("div", { class: "hunks" });
  let shown = 0;
  let total = 0;
  for (const h of file.hunks) {
    total += h.lines.length;
    if (shown >= MAX_PREVIEW_LINES) continue;
    const hunkEl = el("div", { class: "hunk" }, el("div", { class: "hunk-head" }, h.header + (h.section ? " " + h.section : "")));
    const body = el("div", { class: "hunk-body" });
    for (const line of h.lines) {
      if (shown >= MAX_PREVIEW_LINES) break;
      const prefix = line.type === "add" ? "+" : line.type === "del" ? "-" : line.type === "meta" ? "" : " ";
      body.append(el("div", { class: "diff-line " + line.type }, prefix + line.text));
      shown++;
    }
    hunkEl.append(body);
    wrap.append(hunkEl);
  }
  if (total > shown) wrap.append(el("p", { class: "more-note" }, `…외 ${total - shown}줄은 표시하지 않았습니다. 전체 내용은 원본 diff를 확인하세요.`));
  return wrap;
}

function buildFileCard(file, rank, analysis, session) {
  const prog = fileProgress(file, session);
  const isOpen = openPaths.has(file.path);
  const detailId = "file-detail-" + rank;
  const detail = el("div", { class: "file-detail", id: detailId, hidden: !isOpen });

  const badges = el("div", { class: "badges" },
    file.badges.length ? file.badges.map((b) => el("span", { class: "badge b-" + b.code }, b.label)) : el("span", { class: "badge" }, "특이 신호 없음")
  );
  const pct = file.churn > 0 ? Math.max(2, Math.round((file.churn / analysis.summary.maxChurn) * 100)) : 0;
  const churnRow = el("div", { class: "churn-row" },
    el("div", { class: "churn-track", role: "img", "aria-label": file.churn > 0 ? `변경량 ${file.churn}줄, 가장 큰 파일의 ${pct}%` : "텍스트 변경 줄 수 없음" },
      el("div", { class: "churn-fill", style: `width:${pct}%` })),
    el("span", { class: "churn-num" },
      el("span", { class: "plus" }, "+" + file.additions), " ", el("span", { class: "minus" }, "-" + file.deletions))
  );
  const progressText = `체크 ${prog.done}/${prog.total}`;
  const toggle = el("button", { type: "button", class: "file-toggle", "aria-expanded": String(isOpen), "aria-controls": detailId },
    el("span", { class: "file-top" },
      el("span", { class: "rank" }, String(rank + 1)),
      el("span", { class: "file-path" }, file.path),
      el("span", { class: "level-pill " + file.level, title: `위험도 점수 ${file.score}점` }, `위험 ${RISK_LABEL[file.level]} · ${file.score}`)),
    badges,
    churnRow,
    el("span", { class: "file-sub" },
      el("span", { "data-role": "file-progress" }, progressText),
      el("span", {}, "자세히 보기 ", el("span", { class: "chev", "aria-hidden": "true" }, "▾")))
  );
  toggle.addEventListener("click", () => onToggleFile(file.path, toggle, detail));

  const reasons = el("ul", { class: "reason-list" },
    file.reasons.length
      ? file.reasons.map((r) => el("li", {}, r.label, el("span", { class: "pts" + (r.points < 0 ? " neg" : "") }, (r.points >= 0 ? "+" : "") + r.points)))
      : el("li", {}, "두드러진 위험 신호가 없습니다")
  );
  const reasonsBlock = el("div", { class: "detail-block" },
    el("h4", {}, "위험 판단 근거"),
    reasons,
    file.status !== "modified" ? el("p", { class: "hint", style: "margin-top:6px" }, `상태: ${STATUS_TEXT[file.status] || file.status}${file.oldPath !== file.path && file.oldPath !== "/dev/null" ? ` (이전 경로: ${file.oldPath})` : ""}`) : null,
    file.generatedHint ? el("p", { class: "hint", style: "margin-top:6px" }, `생성 파일 판별: ${file.generatedHint}`) : null
  );

  const checks = getSession(state, current.fingerprint).checks[file.path] || {};
  const list = el("ul", { class: "checklist" }, checklistFor(file).map((item) => {
    const box = el("input", { type: "checkbox", "data-item": item.id });
    box.checked = checks[item.id] === true;
    const label = el("label", {}, box, el("span", {}, item.label));
    box.addEventListener("change", () => onCheckChange(file, item.id, box, card));
    return el("li", {}, label);
  }));
  const noteValue = (session.notes && session.notes[file.path]) || "";
  const note = el("textarea", { class: "note-input", rows: "3", maxlength: "4000",
    placeholder: "이 파일에서 본 내용, 의심되는 점, 작성자에게 물어볼 내용을 적어 두세요.", "aria-label": `${file.path} 검토 메모` });
  note.value = noteValue;
  note.addEventListener("input", () => onNoteInput(file, note.value));

  detail.append(
    reasonsBlock,
    el("div", { class: "detail-block" }, el("h4", {}, "변경 내용"), buildHunks(file)),
    el("div", { class: "detail-block" }, el("h4", {}, "체크리스트 (자동 저장)"), list),
    el("div", { class: "detail-block" }, el("h4", {}, "검토 메모 (자동 저장)"), note)
  );
  const card = el("article", { class: "file-card level-" + file.level + (file.isGenerated ? " is-generated" : ""), "data-rank": String(rank + 1) }, toggle, detail);
  cardRefs.set(file.path, { card, toggle, detail });
  return card;
}

function statCard(k, value, small, cls = "") {
  return el("div", { class: "stat " + cls },
    el("span", { class: "k" }, k),
    el("span", { class: "v" }, value, small ? el("small", {}, small) : null));
}

function renderResults() {
  const a = current.analysis;
  const s = a.summary;
  const sess = getSession(state, current.fingerprint);
  cardRefs.clear();
  els.empty.hidden = true;
  els.results.hidden = false;
  els.results.replaceChildren();

  const head = el("div", { class: "results-head" },
    el("h2", {}, "2. 검토 지도"),
    el("p", { class: "results-meta" }, `${current.title} · 위험도 점수 순 추천 · 체크리스트와 메모는 이 diff의 지문(${current.fingerprint})에 자동 저장됩니다`));

  const prog = overallProgress(a, sess);
  const overallEl = el("span", { "data-role": "overall-progress" }, `${prog.done}/${prog.total}`);
  const summaryPanel = el("section", { class: "panel", "aria-label": "요약" },
    el("div", { class: "stat-grid" },
      statCard("파일", String(s.fileCount), "개"),
      statCard(`변경 (+${s.additions} / −${s.deletions})`, String(s.churn), "줄"),
      statCard("위험 높음 / 보통", `${s.riskCounts.high} / ${s.riskCounts.medium}`, `낮음 ${s.riskCounts.low}`, s.riskCounts.high ? "high" : ""),
      statCard("체크 완료", overallEl, "항목")));

  const tiles = a.order.map((idx) => {
    const f = a.files[idx];
    const tile = el("button", {
      type: "button",
      class: `map-tile level-${f.level}${f.isGenerated ? " is-generated" : ""}`,
      title: `${f.path} · +${f.additions}/-${f.deletions} · 위험 ${RISK_LABEL[f.level]}(${f.score})`,
      "aria-label": `${f.path}, 변경 ${f.churn}줄, 위험 ${RISK_LABEL[f.level]}. 카드로 이동`,
    },
      el("span", { class: "tile-name" }, f.path.split("/").pop()),
      el("span", { class: "tile-churn" }, `+${f.additions} −${f.deletions}`));
    tile.style.flexGrow = String(Math.max(4, f.churn + 6));
    tile.addEventListener("click", () => {
      const rec = cardRefs.get(f.path);
      if (!rec) return;
      if (!openPaths.has(f.path)) rec.toggle.click();
      rec.card.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    return tile;
  });
  const legend = el("div", { class: "legend" },
    el("span", {}, el("i", { class: "dot high" }), "위험 높음"),
    el("span", {}, el("i", { class: "dot medium" }), "위험 보통"),
    el("span", {}, el("i", { class: "dot low" }), "위험 낮음"),
    el("span", {}, el("i", { class: "dot gen" }), "생성 파일(우선순위 낮춤)"));
  const mapPanel = el("section", { class: "panel" },
    el("h3", { class: "section-title" }, "변경 규모 지도", el("span", { class: "sub" }, "타일 너비 = 변경 줄 수")),
    el("div", { class: "radar-map" }, tiles),
    legend);

  const listPanel = el("section", { class: "panel" },
    el("h3", { class: "section-title" }, "추천 검토 순서", el("span", { class: "sub" }, "위험도 → 변경량 → 상태 순")),
    el("div", { class: "file-list" }, a.order.map((idx, rank) => buildFileCard(a.files[idx], rank, a, sess))));

  const preview = el("textarea", { class: "export-preview", readonly: true, rows: "12", spellcheck: "false", "aria-label": "Markdown 리뷰 코멘트 미리보기" });
  preview.value = markdownNow();
  const copyBtn = el("button", { type: "button", class: "btn primary" }, "리뷰 코멘트 복사");
  copyBtn.addEventListener("click", handleCopy);
  const dlBtn = el("button", { type: "button", class: "btn" }, "노트 다운로드 (.md)");
  dlBtn.addEventListener("click", handleDownload);
  const exportPanel = el("section", { class: "panel export-box" },
    el("h3", { class: "section-title" }, "3. 내보내기", el("span", { class: "sub" }, "체크·메모가 초안에 바로 반영됩니다")),
    el("div", { class: "actions", style: "margin-top:0" }, copyBtn, dlBtn),
    preview,
    el("p", { class: "hint" }, "복사한 초안을 PR 코멘트에 붙여넣고 실제 맥락에 맞게 다듬어 사용하세요. 초안은 위험 신호를 질문 형태로 바꾼 것입니다."));

  ui = { overall: overallEl, preview };
  els.results.append(head, summaryPanel, mapPanel, listPanel, exportPanel);
}

async function handleCopy() {
  if (!current || !ui.preview) { setStatus("error", "먼저 diff를 분석해 주세요."); return; }
  const text = markdownNow();
  let ok = false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch { ok = false; }
  if (!ok) {
    try {
      ui.preview.focus();
      ui.preview.select();
      ui.preview.setSelectionRange(0, text.length);
      ok = Boolean(document.execCommand && document.execCommand("copy"));
    } catch { ok = false; }
  }
  if (ok) setStatus("ok", "리뷰 코멘트 초안(Markdown)을 클립보드에 복사했습니다.");
  else setStatus("error", "브라우저가 클립보드 복사를 막았습니다. 아래 Markdown 미리보기에서 직접 선택해 복사해 주세요.");
}

function handleDownload() {
  if (!current) { setStatus("error", "먼저 diff를 분석해 주세요."); return; }
  try {
    const blob = new Blob([markdownNow()], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `review-notes-${current.fingerprint}.md`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus("ok", `Markdown 파일(review-notes-${current.fingerprint}.md)을 내려받았습니다.`);
  } catch {
    setStatus("error", "파일을 만들지 못했습니다. Markdown 미리보기에서 직접 복사해 주세요.");
  }
}

function fmtBytes(n) {
  if (n < 1024) return `${n}B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)}KB`;
  return `${(n / 1024 / 1024).toFixed(1)}MB`;
}

function updatePairNames() {
  const o = els.fileOld.files && els.fileOld.files[0];
  const n = els.fileNew.files && els.fileNew.files[0];
  if (!o && !n) { els.pairNames.textContent = "선택된 파일 없음"; return; }
  els.pairNames.textContent = `${o ? `${o.name} (${fmtBytes(o.size)})` : "이전 파일 없음"} ↔ ${n ? `${n.name} (${fmtBytes(n.size)})` : "이후 파일 없음"}`;
}

async function handleCompare() {
  const oldF = els.fileOld.files && els.fileOld.files[0];
  const newF = els.fileNew.files && els.fileNew.files[0];
  if (!oldF || !newF) {
    setStatus("error", "이전 파일과 이후 파일을 모두 선택해 주세요.");
    return;
  }
  if (oldF.size > MAX_FILE_BYTES || newF.size > MAX_FILE_BYTES) {
    setStatus("error", "파일이 너무 큽니다. 각 파일 1MB 이하의 텍스트 파일을 선택해 주세요.");
    return;
  }
  try {
    const [oldText, newText] = await Promise.all([oldF.text(), newF.text()]);
    if (oldText.includes("\u0000") || newText.includes("\u0000")) {
      setStatus("error", "바이너리로 보이는 파일은 비교할 수 없습니다. 텍스트 파일 두 개를 선택해 주세요.");
      return;
    }
    const name = newF.name || oldF.name || "file";
    const diff = buildUnifiedDiff(name, oldText, name, newText);
    if (!diff) {
      setStatus("info", `두 파일의 내용이 같습니다 (${name}). 변경이 없습니다.`);
      return;
    }
    els.input.value = diff;
    runAnalysis(diff, `${name} 비교`, "두 파일 비교");
  } catch (err) {
    setStatus("error", "파일을 읽지 못했습니다: " + (err && err.message ? err.message : "알 수 없는 오류"));
  }
}

function clearAll() {
  els.input.value = "";
  els.fileOld.value = "";
  els.fileNew.value = "";
  updatePairNames();
  current = null;
  ui = { overall: null, preview: null };
  openPaths.clear();
  cardRefs.clear();
  els.results.replaceChildren();
  els.results.hidden = true;
  els.empty.hidden = false;
  setStatus("info", "입력과 분석 결과를 지웠습니다. 저장된 체크리스트·메모는 diff별로 남아 있어 같은 diff를 다시 분석하면 이어집니다.");
  els.input.focus();
}

els.btnAnalyze.addEventListener("click", () => {
  runAnalysis(els.input.value, null, "붙여넣은 diff");
});
els.btnSample.addEventListener("click", () => {
  els.input.value = SAMPLE_DIFF;
  runAnalysis(SAMPLE_DIFF, SAMPLE_TITLE, "예시 diff");
});
els.btnClear.addEventListener("click", clearAll);
els.btnCompare.addEventListener("click", handleCompare);
els.fileOld.addEventListener("change", updatePairNames);
els.fileNew.addEventListener("change", updatePairNames);
