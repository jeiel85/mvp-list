// 화면 이벤트 연결, 로컬 저장, 불러오기 흐름.
import { parseChat, extractSenders, guessMe, yearsOf, formatLabel } from "./parser.js";
import { analyze, comparePeriods, buildCardText } from "./logic.js";
import { buildSampleChat, SAMPLE_OPTIONS } from "./sample.js";
import { renderReportView } from "./report.js";

const STORAGE_KEY = "malbeoreut-mirror-v1";
const MAX_FILE_BYTES = 4 * 1024 * 1024;

const state = { raw: "", format: "auto", me: "", meAuto: true, year: "all", source: "", parsed: null, persisted: true, yearFallback: false };
let current = null;

const $ = (id) => document.getElementById(id);
const els = {
  fileInput: $("file-input"), paste: $("paste-input"), format: $("format-select"), me: $("me-input"),
  btnSample: $("btn-sample"), btnAnalyze: $("btn-analyze"), btnClear: $("btn-clear"), btnReset: $("btn-reset"),
  btnPng: $("btn-png"), btnCopy: $("btn-copy"), year: $("year-select"), meReport: $("me-report-input"),
  importError: $("import-error"), importInfo: $("import-info"), report: $("report"), empty: $("empty-report"),
  cardInfo: $("card-info"), reportNote: $("report-note"),
};

function msg(node, text) { node.textContent = text || ""; node.hidden = !text; }

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      raw: state.raw, format: state.format, me: state.meAuto ? "" : state.me,
      year: state.year, source: state.source, savedAt: Date.now(),
    }));
    state.persisted = true;
  } catch (e) {
    state.persisted = false;
  }
}

function tryLoad(raw, opts) {
  const parsed = parseChat(raw, { format: opts.format || "auto" });
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const names = extractSenders(parsed.messages).map((s) => s.name);
  let me = String(opts.me || "").trim();
  let meAuto = false;
  if (me && !names.includes(me)) {
    return { ok: false, error: `내 이름 ‘${me}’을(를) 대화에서 찾지 못했어요. 이 대화의 참여자: ${names.slice(0, 6).join(", ")}` };
  }
  if (!me) { me = guessMe(parsed.messages); meAuto = true; }
  const years = yearsOf(parsed.messages);
  let year = "all";
  if (opts.year && opts.year !== "all" && years.includes(Number(opts.year))) year = String(opts.year);
  else if (years.length) year = String(years[years.length - 1]);
  state.raw = raw;
  state.format = opts.format || "auto";
  state.parsed = parsed;
  state.me = me;
  state.meAuto = meAuto;
  state.year = year;
  state.source = opts.source || "가져온 대화";
  return { ok: true, parsed, me, meAuto };
}

function showEmpty() {
  current = null;
  els.report.hidden = true;
  els.empty.hidden = false;
  els.btnClear.hidden = true;
}

function renderAll() {
  if (!state.parsed || !state.parsed.ok) { showEmpty(); return; }
  const parsed = state.parsed;
  const years = yearsOf(parsed.messages);
  const yearSel = els.year;
  while (yearSel.firstChild) yearSel.removeChild(yearSel.firstChild);
  const allOpt = document.createElement("option");
  allOpt.value = "all";
  allOpt.textContent = years.length ? `전체 기간 (${years[0]}~${years[years.length - 1]})` : "전체 기간";
  yearSel.append(allOpt);
  for (const y of [...years].reverse()) {
    const o = document.createElement("option");
    o.value = String(y);
    o.textContent = `${y}년`;
    yearSel.append(o);
  }
  yearSel.value = state.year;
  if (yearSel.value !== state.year) { state.year = "all"; yearSel.value = "all"; }

  state.yearFallback = false;
  let a = analyze(parsed.messages, { me: state.me, year: state.year });
  if (!a.hasData && state.year !== "all") {
    state.year = "all";
    state.yearFallback = true;
    yearSel.value = "all";
    a = analyze(parsed.messages, { me: state.me, year: "all" });
  }
  const compare = comparePeriods(parsed.messages, { me: state.me, year: state.year });
  current = { a, compare };
  els.report.hidden = false;
  els.empty.hidden = true;
  els.btnClear.hidden = false;
  els.meReport.value = state.me;
  renderReportView(a, compare, { parsed, state, storageFailed: !state.persisted });
}

function applyLoad(raw, opts, infoFn) {
  const res = tryLoad(raw, opts);
  if (!res.ok) {
    msg(els.importError, res.error);
    msg(els.importInfo, "");
    return false;
  }
  persist();
  msg(els.importError, "");
  msg(els.importInfo, typeof infoFn === "function" ? infoFn(res) : "");
  renderAll();
  try {
    els.report.scrollIntoView({ behavior: "smooth", block: "start" });
    $("report-title").focus({ preventScroll: true });
  } catch (e) { /* scroll or focus unsupported */ }
  return true;
}

function loadSample() {
  applyLoad(buildSampleChat(), { format: SAMPLE_OPTIONS.format, me: SAMPLE_OPTIONS.me, source: "예시 대화" },
    (res) => `예시 대화에서 메시지 ${res.parsed.messages.length}개를 찾았어요. 카카오톡 형식으로 인식했어요.`);
}

function analyzePaste() {
  const text = els.paste.value;
  if (!text.trim()) {
    msg(els.importError, "붙여넣은 내용이 없어요. 대화를 붙여넣거나 ‘예시 대화로 바로 체험’을 눌러 보세요.");
    return;
  }
  if (text.trim().length < 12) {
    msg(els.importError, "내용이 너무 짧아요. 대화 메시지를 두 줄 이상 붙여넣어 주세요.");
    return;
  }
  if (text.length > 2500000) {
    msg(els.importError, "붙여넣은 내용이 너무 커요(약 250만 자 이하). 기간을 나눠서 분석해 주세요.");
    return;
  }
  applyLoad(text, { format: els.format.value, me: els.me.value, source: "붙여넣은 대화" }, (res) => {
    const base = `${formatLabel(res.parsed.format)} 형식으로 메시지 ${res.parsed.messages.length}개를 찾았어요.`;
    return res.meAuto ? `${base} ‘${res.me}’을(를) 내 이름으로 잡았어요.` : base;
  });
}

function onFileChange() {
  const file = els.fileInput.files && els.fileInput.files[0];
  if (!file) return;
  if (file.size > MAX_FILE_BYTES) {
    msg(els.importError, "파일이 너무 커요(최대 4MB). 기간을 나눠 내보내거나 일부만 붙여넣어 보세요.");
    els.fileInput.value = "";
    return;
  }
  const reader = new FileReader();
  reader.onerror = () => {
    msg(els.importError, "파일을 읽지 못했어요. UTF-8 텍스트 파일(.txt)인지 확인해 주세요.");
    els.fileInput.value = "";
  };
  reader.onload = () => {
    const text = String(reader.result || "");
    applyLoad(text, { format: els.format.value, me: els.me.value, source: file.name },
      (res) => `‘${file.name}’에서 메시지 ${res.parsed.messages.length}개를 찾았어요.`);
    els.fileInput.value = "";
  };
  reader.readAsText(file, "utf-8");
}

function onReportMeChange() {
  if (!state.parsed) return;
  const names = extractSenders(state.parsed.messages).map((s) => s.name);
  const val = els.meReport.value.trim();
  if (val && !names.includes(val)) {
    msg(els.reportNote, `‘${val}’은(는) 이 대화에 없어요. 참여자: ${names.slice(0, 6).join(", ")}`);
    els.meReport.value = state.me;
    return;
  }
  state.me = val || guessMe(state.parsed.messages);
  state.meAuto = !val;
  persist();
  renderAll();
}

function savePng() {
  if (!current || !current.a.hasData) { msg(els.cardInfo, "먼저 대화를 분석해 주세요."); return; }
  const canvas = $("card-canvas");
  const name = `말버릇-거울-${current.a.year === "all" ? "전체기간" : current.a.year + "년"}.png`;
  try {
    canvas.toBlob((blob) => {
      if (!blob) {
        msg(els.cardInfo, "카드 이미지를 만들지 못했어요. 브라우저를 새로고침한 뒤 다시 시도해 주세요.");
        return;
      }
      try {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        msg(els.cardInfo, `‘${name}’ 저장을 시작했어요. 다운로드 폴더를 확인해 보세요.`);
      } catch (e) {
        msg(els.cardInfo, "저장을 시작하지 못했어요. 카드 이미지를 길게 눌러 저장해 보세요.");
      }
    }, "image/png");
  } catch (e) {
    msg(els.cardInfo, "이 브라우저에서는 이미지 저장을 지원하지 않아요. 카드 이미지를 길게 눌러 저장해 보세요.");
  }
}

function legacyCopy(text) {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:0;left:-9999px;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch (e) {
    return false;
  }
}

async function copySummary() {
  if (!current || !current.a.hasData) { msg(els.cardInfo, "먼저 대화를 분석해 주세요."); return; }
  const text = buildCardText(current.a);
  if (!text) { msg(els.cardInfo, "복사할 요약이 아직 없어요."); return; }
  let ok = false;
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch (e) {
      ok = legacyCopy(text);
    }
  } else {
    ok = legacyCopy(text);
  }
  msg(els.cardInfo, ok ? "요약 문구를 클립보드에 복사했어요." : "자동 복사가 막혀 있어요. PNG 카드 저장을 이용해 주세요.");
}

function clearAll() {
  state.raw = "";
  state.format = "auto";
  state.me = "";
  state.meAuto = true;
  state.year = "all";
  state.source = "";
  state.parsed = null;
  state.persisted = true;
  state.yearFallback = false;
  current = null;
  try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* storage unavailable */ }
  els.fileInput.value = "";
  els.paste.value = "";
  els.format.value = "auto";
  els.me.value = "";
  els.meReport.value = "";
  msg(els.importError, "");
  msg(els.importInfo, "저장된 대화와 분석 결과를 이 브라우저에서 지웠어요.");
  msg(els.cardInfo, "");
  msg(els.reportNote, "");
  showEmpty();
  try {
    $("import").scrollIntoView({ block: "start" });
    els.btnSample.focus({ preventScroll: true });
  } catch (e) { /* scroll or focus unsupported */ }
}

function init() {
  els.btnSample.addEventListener("click", loadSample);
  els.btnAnalyze.addEventListener("click", analyzePaste);
  els.fileInput.addEventListener("change", onFileChange);
  els.year.addEventListener("change", () => {
    if (!state.parsed) return;
    state.year = els.year.value;
    persist();
    renderAll();
  });
  els.meReport.addEventListener("change", onReportMeChange);
  els.btnPng.addEventListener("click", savePng);
  els.btnCopy.addEventListener("click", () => {
    copySummary().catch(() => msg(els.cardInfo, "복사 중 문제가 생겼어요. PNG 카드 저장을 이용해 주세요."));
  });
  els.btnClear.addEventListener("click", clearAll);
  els.btnReset.addEventListener("click", clearAll);
  els.paste.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); analyzePaste(); }
  });
  els.me.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); analyzePaste(); }
  });

  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null"); } catch (e) { saved = null; }
  if (saved && typeof saved.raw === "string" && saved.raw.length) {
    const base = { format: saved.format || "auto", source: saved.source || "저장된 대화", year: saved.year };
    let res = tryLoad(saved.raw, { ...base, me: saved.me || "" });
    if (!res.ok) res = tryLoad(saved.raw, { ...base, me: "" });
    if (res.ok) {
      state.persisted = true;
      renderAll();
      msg(els.importInfo, `지난번에 분석한 대화(메시지 ${res.parsed.messages.length}개)를 이 브라우저에서 불러왔어요.`);
      return;
    }
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
  }
  showEmpty();
}

init();
