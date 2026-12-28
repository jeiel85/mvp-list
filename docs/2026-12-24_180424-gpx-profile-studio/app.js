import {
  buildProfile,
  buildSplits,
  findClimbs,
  sampleAt,
  summarize,
  steepestSection,
  estimateTimeMin,
  gradeBand,
  GRADE_BANDS,
  buildDemoGpx,
} from "./geo.js";
import { parseTrackText, checkFilename, MAX_FILE_BYTES } from "./parse.js";
import { saveRoute, removeRoute, validateLibrary, compareRows } from "./library.js";
import { renderChartSvg, chartDistAtX } from "./chart.js";
import * as fmt from "./format.js";

const STORAGE_KEY = "gpx-profile-studio:library:v1";
const SPEED_KEY = "gpx-profile-studio:speed:v1";
const BAND_RANGES = {
  steepdown: "< -10%",
  down: "-10~-3%",
  flat: "-3~+3%",
  up: "+3~+10%",
  steepup: "> +10%",
};

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clampSpeed = (v) => (Number.isFinite(v) ? Math.min(20, Math.max(2, v)) : 4.5);
const reducedMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const state = {
  route: null,
  speedKmh: 4.5,
  splits: [],
  climbs: [],
  selected: null,
  hover: null,
  preview: null,
  keyboard: false,
  library: [],
  compareA: "",
  compareB: "",
  profileCache: new Map(),
  toastTimer: 0,
};

function loadLibrary() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? validateLibrary(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

function persistLibrary(lib) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lib));
    return true;
  } catch {
    return false;
  }
}

function loadSpeed() {
  try {
    return clampSpeed(parseFloat(localStorage.getItem(SPEED_KEY)));
  } catch {
    return 4.5;
  }
}

function persistSpeed(v) {
  try {
    localStorage.setItem(SPEED_KEY, String(v));
  } catch {
    /* speed preference is optional */
  }
}

function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 2800);
}

function setStatus(el, msg, kind) {
  el.textContent = msg || "";
  el.classList.toggle("is-error", kind === "error");
  el.classList.toggle("is-ok", kind === "ok");
}

function renderLegend() {
  $("legend").innerHTML = GRADE_BANDS.map(
    (b) =>
      `<span class="legend-item"><span class="legend-dot" style="background:${b.color}"></span>${esc(
        b.label
      )} <span>${BAND_RANGES[b.id] || ""}</span></span>`
  ).join("");
}

function updateSpeedOut() {
  $("speed-out").textContent = `${state.speedKmh.toFixed(1)} km/h · ${fmt.formatPace(state.speedKmh)}`;
}

function applyRoute(route) {
  state.route = route;
  state.selected = null;
  state.hover = null;
  state.preview = null;
  state.keyboard = false;
  state.climbs = findClimbs(route.profile);
  state.splits = buildSplits(route.profile, state.speedKmh);
  const p = route.profile;
  $("route-title").textContent = route.name;
  $("route-meta").textContent = `${route.source} · ${fmt.formatInt(p.rawPointCount)}개 지점 · ${fmt.formatDistance(
    p.totalDistM
  )} · ${route.filename || "내장 경로"}`;
  $("save-name").value = route.name.slice(0, 50);
  setStatus($("save-msg"), "", null);
  $("route-section").hidden = false;
  renderStats();
  renderClimbs();
  renderSplits();
  renderChart();
  renderReadout();
  applyRowHighlights();
}

function renderStats() {
  const p = state.route.profile;
  const steep = steepestSection(p);
  const longest = state.climbs.length ? Math.max(...state.climbs.map((c) => c.gainM)) : 0;
  const cards = [
    {
      label: "총 거리",
      value: fmt.formatDistance(p.totalDistM),
      sub: `${fmt.formatInt(p.rawPointCount)}개 지점 · ${fmt.formatInt(p.points.length)}개 샘플`,
      accent: true,
    },
    {
      label: "누적 상승",
      value: `+${fmt.formatEle(p.ascentM)}`,
      sub: `누적 하강 -${fmt.formatEle(p.descentM)}`,
    },
    {
      label: "최고 고도",
      value: fmt.formatEle(p.maxEle),
      sub: `최저 ${fmt.formatEle(p.minEle)} · 시작 ${fmt.formatEle(p.startEle)}`,
    },
    {
      label: "가장 가파른 300m",
      value: steep ? fmt.formatGrade(steep.gradePct) : "–",
      sub: steep
        ? `${fmt.formatKmRange(steep.startM, steep.endM)} · 상승 ${fmt.formatInt(steep.gainM)} m`
        : "구간 정보 없음",
    },
    {
      label: "주요 오르막",
      value: `${state.climbs.length}개`,
      sub: state.climbs.length ? `가장 긴 오르막 +${fmt.formatInt(longest)} m` : "80m 이상 오르막 없음",
    },
    {
      label: "예상 시간",
      value: fmt.formatDuration(estimateTimeMin(p.totalDistM, p.ascentM, state.speedKmh)),
      sub: `${state.speedKmh.toFixed(1)} km/h · ${fmt.formatPace(state.speedKmh)}`,
    },
  ];
  $("stats-grid").innerHTML = cards
    .map(
      (c) =>
        `<div class="stat${c.accent ? " stat-accent" : ""}"><p class="label">${c.label}</p><p class="value">${
          c.value
        }</p><p class="sub">${c.sub}</p></div>`
    )
    .join("");
}

function renderClimbs() {
  const climbs = state.climbs;
  $("climbs-empty").hidden = climbs.length > 0;
  $("climbs-list").innerHTML = climbs
    .map(
      (c) => `<button type="button" class="climb-btn" data-climb="${c.index}" data-start="${c.startM}" data-end="${
        c.endM
      }" aria-pressed="false">
        <span><span class="climb-name">오르막 ${c.index}</span><span class="climb-range">${fmt.formatKmRange(
          c.startM,
          c.endM
        )} · ${fmt.formatKm(c.distM, 2)}</span></span>
        <span class="climb-side"><span class="climb-gain">+${fmt.formatInt(c.gainM)} m</span><span class="climb-grade">평균 ${fmt.formatGrade(
          c.avgGrade
        )}</span><span class="climb-chip">${esc(c.category.label)}</span></span>
      </button>`
    )
    .join("");
}

function renderSplits() {
  $("splits-body").innerHTML = state.splits
    .map(
      (s) => `<tr data-index="${s.index}" data-start="${s.startM}" data-end="${s.endM}">
        <td><button type="button" class="cell-btn" data-split="${s.index}" aria-pressed="false">${fmt.formatKmRange(
          s.startM,
          s.endM
        )}</button></td>
        <td>${fmt.formatKm(s.distM, 1)}</td>
        <td><span class="up">+${fmt.formatInt(s.gainM)}</span> / <span class="down">-${fmt.formatInt(s.lossM)}</span> m</td>
        <td>${fmt.formatGrade(s.avgGrade)}</td>
        <td>${fmt.formatDuration(s.timeMin)}</td>
      </tr>`
    )
    .join("");
  applyRowHighlights();
}

function overlaps(a1, a2, b1, b2) {
  return a1 < b2 - 0.01 && a2 > b1 + 0.01;
}

function hoverSplitIndex() {
  if (!state.hover || !state.splits.length) return -1;
  const i = Math.min(state.splits.length - 1, Math.floor(state.hover.distM / 1000));
  return state.splits[i].index;
}

function applyRowHighlights() {
  if (!state.route) return;
  const sel = state.selected;
  const prev = state.preview;
  const hov = hoverSplitIndex();
  for (const tr of $("splits-body").querySelectorAll("tr[data-index]")) {
    const idx = Number(tr.dataset.index);
    const s = state.splits.find((x) => x.index === idx);
    if (!s) continue;
    const isSel = !!sel && sel.kind === "split" && sel.index === idx;
    const inClimb = !!sel && sel.kind === "climb" && overlaps(s.startM, s.endM, sel.startM, sel.endM);
    const isHover =
      idx === hov ||
      (!!prev && prev.kind === "split" && prev.index === idx) ||
      (!!prev && prev.kind === "climb" && overlaps(s.startM, s.endM, prev.startM, prev.endM));
    tr.classList.toggle("is-selected", isSel);
    tr.classList.toggle("is-in-climb", inClimb && !isSel);
    tr.classList.toggle("is-hover", isHover && !isSel);
    const btn = tr.querySelector(".cell-btn");
    if (btn) btn.setAttribute("aria-pressed", isSel ? "true" : "false");
  }
  for (const btn of $("climbs-list").querySelectorAll(".climb-btn")) {
    const idx = Number(btn.dataset.climb);
    const isSel = !!sel && sel.kind === "climb" && sel.index === idx;
    const isHover = !!prev && prev.kind === "climb" && prev.index === idx;
    btn.setAttribute("aria-pressed", isSel ? "true" : "false");
    btn.classList.toggle("is-hover", isHover && !isSel);
  }
}

function renderReadout() {
  const el = $("readout");
  if (!state.route) {
    el.textContent = "";
    return;
  }
  if (state.hover) {
    const h = state.hover;
    const b = gradeBand(h.gradePct);
    el.innerHTML = `<span class="dot" style="background:${b.color}"></span><span><strong>${fmt.formatKm(
      h.distM
    )}</strong> · 해발 <strong>${fmt.formatEle(h.ele)}</strong> · 경사 <strong>${fmt.formatGrade(
      h.gradePct
    )}</strong> (${esc(b.label)})</span>`;
    return;
  }
  const r = state.preview || state.selected;
  if (r && r.kind === "split") {
    const s = state.splits.find((x) => x.index === r.index);
    if (s) {
      el.innerHTML = `<span class="dot" style="background:#d97706"></span><span><strong>${fmt.formatKmRange(
        s.startM,
        s.endM
      )}</strong> 구간 · 평균 경사 <strong>${fmt.formatGrade(
        s.avgGrade
      )}</strong> · 상승 +${fmt.formatInt(s.gainM)} m · 하강 -${fmt.formatInt(s.lossM)} m</span>`;
      return;
    }
  }
  if (r && r.kind === "climb") {
    const c = state.climbs.find((x) => x.index === r.index);
    if (c) {
      el.innerHTML = `<span class="dot" style="background:#d97706"></span><span>오르막 ${
        c.index
      } · <strong>${fmt.formatKmRange(c.startM, c.endM)}</strong> · 상승 <strong>+${fmt.formatInt(
        c.gainM
      )} m</strong> · 평균 <strong>${fmt.formatGrade(c.avgGrade)}</strong> (${esc(c.category.label)})</span>`;
      return;
    }
  }
  el.textContent = "그래프 위를 움직이면 거리·고도·경사를 보여 줘요.";
}

function renderChart() {
  const box = $("chart-box");
  if (!state.route) {
    box.innerHTML = "";
    return;
  }
  const hadFocus = box.contains(document.activeElement);
  const width = Math.max(280, Math.floor((box.clientWidth || 644) - 4));
  const rec = state.preview || state.selected;
  const highlight = rec ? { startM: rec.startM, endM: rec.endM } : null;
  box.innerHTML = renderChartSvg(state.route.profile, { width, highlight, hover: state.hover });
  if (hadFocus) box.querySelector("svg")?.focus({ preventScroll: true });
}

function setPreview(p) {
  const prev = state.preview;
  if (!p && !prev) return;
  if (p && prev && p.kind === prev.kind && p.index === prev.index) return;
  state.preview = p;
  renderChart();
  renderReadout();
  applyRowHighlights();
}

function refreshSelection() {
  applyRowHighlights();
  renderChart();
  renderReadout();
}

function setHover(distM) {
  if (!state.route) return;
  if (distM === null || distM === undefined) {
    state.hover = null;
  } else {
    const s = sampleAt(state.route.profile, distM);
    state.hover = { distM: s.distM, ele: s.ele, gradePct: s.gradePct };
  }
  renderChart();
  renderReadout();
  applyRowHighlights();
}

function selectAt(distM) {
  if (!state.splits.length) return;
  const i = Math.min(state.splits.length - 1, Math.max(0, Math.floor(distM / 1000)));
  const s = state.splits[i];
  state.selected = { kind: "split", index: s.index, startM: s.startM, endM: s.endM };
  refreshSelection();
}

function chartDistFromEvent(ev) {
  const svg = $("chart-box").querySelector("svg");
  if (!svg || !state.route) return null;
  const rect = svg.getBoundingClientRect();
  if (!rect.width) return null;
  const vb = svg.viewBox && svg.viewBox.baseVal ? svg.viewBox.baseVal.width : rect.width;
  const svgX = ((ev.clientX - rect.left) / rect.width) * vb;
  return chartDistAtX(state.route.profile, svgX, vb);
}

function entryProfile(entry) {
  if (state.profileCache.has(entry.id)) return state.profileCache.get(entry.id);
  const built = buildProfile(entry.points);
  const val = built.ok ? built : null;
  state.profileCache.set(entry.id, val);
  return val;
}

function renderLibrary() {
  const lib = state.library;
  $("library-count").textContent = lib.length ? `${lib.length}개 저장됨` : "";
  $("library-empty").hidden = lib.length > 0;
  $("library-list").innerHTML = lib
    .map((e) => {
      const prof = entryProfile(e);
      const meta = prof
        ? `${esc(e.source)} · ${fmt.formatDistance(prof.totalDistM)} · 상승 ${fmt.formatInt(
            prof.ascentM
          )} m · ${fmt.formatDate(e.updatedAt || e.createdAt)}`
        : `${esc(e.source)} · ${fmt.formatDate(e.updatedAt || e.createdAt)} · 읽을 수 없음`;
      return `<li class="saved-item">
        <span class="saved-info"><strong class="saved-name">${esc(e.name)}</strong><span class="saved-meta">${meta}</span></span>
        <span class="saved-actions">
          <button type="button" class="btn-small" data-action="load" data-id="${esc(e.id)}">불러오기</button>
          <button type="button" class="btn-small btn-danger" data-action="delete" data-id="${esc(e.id)}">삭제</button>
        </span>
      </li>`;
    })
    .join("");
  const opts =
    `<option value="">경로를 선택하세요</option>` +
    lib.map((e) => `<option value="${esc(e.id)}">${esc(e.name)}</option>`).join("");
  $("compare-a").innerHTML = opts;
  $("compare-b").innerHTML = opts;
  if (!lib.some((e) => e.id === state.compareA)) state.compareA = "";
  if (!lib.some((e) => e.id === state.compareB)) state.compareB = "";
  if (!state.compareA && lib.length >= 1) state.compareA = lib[0].id;
  if (!state.compareB && lib.length >= 2) state.compareB = lib[1].id;
  $("compare-a").value = state.compareA;
  $("compare-b").value = state.compareB;
  renderCompare();
}

function renderCompare() {
  const lib = state.library;
  const a = lib.find((e) => e.id === state.compareA);
  const b = lib.find((e) => e.id === state.compareB);
  const empty = $("compare-empty");
  const wrap = $("compare-wrap");
  $("compare-pickers").hidden = lib.length < 2;
  if (lib.length < 2) {
    empty.textContent = "비교하려면 경로를 2개 이상 저장하세요. 아래 표는 B − A 차이를 보여 줍니다.";
    empty.hidden = false;
    wrap.hidden = true;
    return;
  }
  if (!a || !b) {
    empty.textContent = "비교할 두 경로를 선택하세요.";
    empty.hidden = false;
    wrap.hidden = true;
    return;
  }
  if (a.id === b.id) {
    empty.textContent = "서로 다른 두 경로를 선택하세요.";
    empty.hidden = false;
    wrap.hidden = true;
    return;
  }
  const pa = entryProfile(a);
  const pb = entryProfile(b);
  if (!pa || !pb) {
    empty.textContent = "선택한 경로의 데이터를 읽을 수 없어 비교할 수 없어요.";
    empty.hidden = false;
    wrap.hidden = true;
    return;
  }
  const rows = compareRows(summarize(pa, state.speedKmh), summarize(pb, state.speedKmh));
  $("compare-names").innerHTML = `<strong>A</strong> ${esc(a.name)} &nbsp;·&nbsp; <strong>B</strong> ${esc(b.name)}`;
  $("compare-table").innerHTML = `<thead><tr><th scope="col">지표</th><th scope="col">경로 A</th><th scope="col">경로 B</th><th scope="col">차이 (B−A)</th></tr></thead><tbody>${rows
    .map(
      (r) =>
        `<tr><td>${r.label}</td><td>${fmt.formatMetric(r.key, r.a)}</td><td>${fmt.formatMetric(
          r.key,
          r.b
        )}</td><td class="diff">${fmt.formatDiff(r.key, r.diff)}</td></tr>`
    )
    .join("")}</tbody>`;
  empty.hidden = true;
  wrap.hidden = false;
}

function loadParsed(text, filename) {
  const res = parseTrackText(text, { filename });
  if (!res.ok) {
    setStatus($("file-status"), res.error, "error");
    return false;
  }
  applyRoute({ name: res.name, source: res.kind, filename: res.filename || "이름 없는 파일", profile: res.profile });
  setStatus(
    $("file-status"),
    `“${res.name}” 경로를 불러왔어요. ${fmt.formatDistance(res.profile.totalDistM)} · 상승 ${fmt.formatInt(
      res.profile.ascentM
    )} m`,
    "ok"
  );
  return true;
}

async function handleFile(file) {
  if (!file) return;
  const nameCheck = checkFilename(file.name);
  if (!nameCheck.ok) {
    setStatus($("file-status"), nameCheck.error, "error");
    return;
  }
  if (file.size > MAX_FILE_BYTES) {
    setStatus($("file-status"), "파일이 너무 커요. 8MB 이하의 GPX/TCX 파일을 사용해 주세요.", "error");
    return;
  }
  setStatus($("file-status"), "파일을 읽는 중…", null);
  try {
    const text = await file.text();
    if (loadParsed(text, file.name)) {
      toast("경로를 분석했어요.");
      $("route-section").scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
    }
  } catch {
    setStatus($("file-status"), "파일을 읽지 못했어요. 다시 시도해 주세요.", "error");
  }
}

function loadDemo() {
  const res = parseTrackText(buildDemoGpx(), { filename: "청솔능선-데모.gpx" });
  if (!res.ok) {
    setStatus($("file-status"), res.error, "error");
    return;
  }
  applyRoute({ name: res.name, source: "GPX", filename: "내장 예시", profile: res.profile });
  setStatus($("file-status"), "예시 경로를 불러왔어요. 파일을 끌어다 놓으면 내 경로로 바꿀 수 있어요.", "ok");
  $("route-section").scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
}

function setSpeed(v) {
  const val = clampSpeed(Number(v));
  state.speedKmh = val;
  persistSpeed(val);
  $("speed").value = String(val);
  updateSpeedOut();
  if (state.route) {
    state.splits = buildSplits(state.route.profile, val);
    renderStats();
    renderSplits();
    renderReadout();
  }
  renderCompare();
}

function rowPreviewFromEvent(ev, kind) {
  const selector = kind === "split" ? "tr[data-index]" : ".climb-btn";
  const el = ev.target && ev.target.closest ? ev.target.closest(selector) : null;
  if (!el) return null;
  const startM = Number(el.dataset.start);
  const endM = Number(el.dataset.end);
  if (!Number.isFinite(startM) || !Number.isFinite(endM)) return null;
  return {
    kind,
    index: Number(kind === "split" ? el.dataset.index : el.dataset.climb),
    startM,
    endM,
  };
}

function wireEvents() {
  $("demo-btn").addEventListener("click", loadDemo);

  $("file-input").addEventListener("change", (ev) => {
    const file = ev.target.files && ev.target.files[0];
    ev.target.value = "";
    if (file) handleFile(file);
  });

  const dz = $("dropzone");
  dz.addEventListener("dragover", (ev) => {
    ev.preventDefault();
    if (ev.dataTransfer) ev.dataTransfer.dropEffect = "copy";
    dz.classList.add("is-drag");
  });
  dz.addEventListener("dragleave", (ev) => {
    if (!dz.contains(ev.relatedTarget)) dz.classList.remove("is-drag");
  });
  dz.addEventListener("drop", (ev) => {
    ev.preventDefault();
    dz.classList.remove("is-drag");
    const file = ev.dataTransfer && ev.dataTransfer.files ? ev.dataTransfer.files[0] : null;
    if (file) handleFile(file);
  });
  window.addEventListener("dragover", (ev) => {
    if (ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes("Files")) ev.preventDefault();
  });
  window.addEventListener("drop", (ev) => {
    if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length) ev.preventDefault();
  });

  $("save-form").addEventListener("submit", (ev) => {
    ev.preventDefault();
    if (!state.route) return;
    const res = saveRoute(state.library, {
      name: $("save-name").value,
      source: state.route.source,
      points: state.route.profile.sourcePoints,
      now: Date.now(),
    });
    if (!res.ok) {
      setStatus($("save-msg"), res.error, "error");
      return;
    }
    if (!persistLibrary(res.library)) {
      setStatus($("save-msg"), "브라우저 저장 공간이 부족해 저장하지 못했어요. 오래된 경로를 삭제해 주세요.", "error");
      return;
    }
    state.library = res.library;
    state.profileCache.clear();
    state.route.savedId = res.entry.id;
    if (!state.compareA) {
      state.compareA = res.entry.id;
    } else if (state.library.length >= 2 && (!state.compareB || state.compareB === state.compareA)) {
      const other = state.library.find((e) => e.id !== state.compareA);
      if (other) state.compareB = other.id;
    }
    renderLibrary();
    const msg = res.updated
      ? `“${res.entry.name}” 경로를 새 내용으로 업데이트했어요.`
      : `“${res.entry.name}” 경로를 저장했어요.`;
    setStatus($("save-msg"), msg, "ok");
    toast(res.updated ? "경로를 업데이트했어요." : "경로함에 저장했어요.");
  });
  $("save-name").addEventListener("input", () => {
    if ($("save-msg").classList.contains("is-error")) setStatus($("save-msg"), "", null);
  });

  $("speed").addEventListener("input", (ev) => setSpeed(ev.target.value));

  const chartBox = $("chart-box");
  chartBox.addEventListener("pointermove", (ev) => {
    if (!state.route || ev.pointerType === "touch") return;
    const d = chartDistFromEvent(ev);
    if (d === null) return;
    state.keyboard = false;
    setHover(d);
  });
  chartBox.addEventListener("pointerdown", (ev) => {
    if (!state.route) return;
    if (typeof ev.button === "number" && ev.button !== 0) return;
    const d = chartDistFromEvent(ev);
    if (d === null) return;
    if (ev.pointerType !== "touch") ev.preventDefault();
    state.keyboard = false;
    const s = sampleAt(state.route.profile, d);
    state.hover = { distM: s.distM, ele: s.ele, gradePct: s.gradePct };
    selectAt(d);
  });
  chartBox.addEventListener("pointerleave", () => {
    if (!state.keyboard && state.hover) setHover(null);
  });
  chartBox.addEventListener("keydown", (ev) => {
    if (!state.route) return;
    const total = state.route.profile.totalDistM;
    const step = Math.max(state.route.profile.stepM, total / 100);
    let d = state.hover ? state.hover.distM : state.selected ? state.selected.startM : 0;
    if (ev.key === "Tab") {
      state.keyboard = false;
      if (state.hover) setHover(null);
      return;
    }
    if (ev.key === "Escape") {
      state.keyboard = false;
      if (state.hover) setHover(null);
      return;
    }
    if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      const c = Math.min(Math.max(d, 0), total);
      state.keyboard = true;
      const s = sampleAt(state.route.profile, c);
      state.hover = { distM: s.distM, ele: s.ele, gradePct: s.gradePct };
      selectAt(c);
      return;
    }
    if (ev.key === "ArrowLeft") d -= step;
    else if (ev.key === "ArrowRight") d += step;
    else if (ev.key === "Home") d = 0;
    else if (ev.key === "End") d = total;
    else return;
    ev.preventDefault();
    state.keyboard = true;
    setHover(Math.min(Math.max(d, 0), total));
  });

  const splitsBody = $("splits-body");
  splitsBody.addEventListener("pointerover", (ev) => setPreview(rowPreviewFromEvent(ev, "split")));
  splitsBody.addEventListener("pointerleave", () => setPreview(null));
  splitsBody.addEventListener("focusin", (ev) => setPreview(rowPreviewFromEvent(ev, "split")));
  splitsBody.addEventListener("focusout", (ev) => {
    if (!splitsBody.contains(ev.relatedTarget)) setPreview(null);
  });
  splitsBody.addEventListener("click", (ev) => {
    const tr = ev.target && ev.target.closest ? ev.target.closest("tr[data-index]") : null;
    if (!tr || !state.route) return;
    state.selected = {
      kind: "split",
      index: Number(tr.dataset.index),
      startM: Number(tr.dataset.start),
      endM: Number(tr.dataset.end),
    };
    refreshSelection();
  });

  const climbsList = $("climbs-list");
  climbsList.addEventListener("pointerover", (ev) => setPreview(rowPreviewFromEvent(ev, "climb")));
  climbsList.addEventListener("pointerleave", () => setPreview(null));
  climbsList.addEventListener("focusin", (ev) => setPreview(rowPreviewFromEvent(ev, "climb")));
  climbsList.addEventListener("focusout", (ev) => {
    if (!climbsList.contains(ev.relatedTarget)) setPreview(null);
  });
  climbsList.addEventListener("click", (ev) => {
    const btn = ev.target && ev.target.closest ? ev.target.closest(".climb-btn") : null;
    if (!btn || !state.route) return;
    state.selected = {
      kind: "climb",
      index: Number(btn.dataset.climb),
      startM: Number(btn.dataset.start),
      endM: Number(btn.dataset.end),
    };
    refreshSelection();
  });

  $("library-list").addEventListener("click", (ev) => {
    const btn = ev.target && ev.target.closest ? ev.target.closest("button[data-action]") : null;
    if (!btn) return;
    const id = btn.dataset.id;
    const entry = state.library.find((e) => e.id === id);
    if (!entry) {
      toast("경로를 찾을 수 없어요. 목록을 새로 불러왔어요.");
      renderLibrary();
      return;
    }
    if (btn.dataset.action === "delete") {
      const next = removeRoute(state.library, id);
      if (!persistLibrary(next)) {
        toast("삭제 내용을 저장하지 못했어요.");
        return;
      }
      state.library = next;
      state.profileCache.delete(id);
      if (state.compareA === id) state.compareA = "";
      if (state.compareB === id) state.compareB = "";
      if (state.route && state.route.savedId === id) state.route.savedId = null;
      renderLibrary();
      toast(`“${entry.name}” 경로를 삭제했어요.`);
    } else if (btn.dataset.action === "load") {
      const prof = entryProfile(entry);
      if (!prof) {
        toast("이 경로 데이터를 읽을 수 없어요.");
        return;
      }
      applyRoute({ name: entry.name, source: entry.source, filename: "경로함", profile: prof, savedId: entry.id });
      setStatus($("file-status"), `“${entry.name}” 경로를 경로함에서 불러왔어요.`, "ok");
      $("route-section").scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
      toast("경로를 불러왔어요.");
    }
  });

  $("compare-a").addEventListener("change", (ev) => {
    state.compareA = ev.target.value;
    renderCompare();
  });
  $("compare-b").addEventListener("change", (ev) => {
    state.compareB = ev.target.value;
    renderCompare();
  });

  let raf = 0;
  window.addEventListener("resize", () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      if (state.route) renderChart();
    });
  });
}

function init() {
  state.library = loadLibrary();
  state.speedKmh = loadSpeed();
  $("speed").value = String(state.speedKmh);
  updateSpeedOut();
  renderLegend();
  renderLibrary();
  wireEvents();
}

init();
