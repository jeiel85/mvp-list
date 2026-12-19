import {
  parseSessionText, summarize, filterEvents, availableTools, makeSampleSession,
  formatDuration, formatTokens, formatOffset, formatClock, formatDate,
  colorForEvent, typeLabel, eventTitle, exportFileName, MAX_FILE_BYTES,
} from "./logic.js";
import { drawSummaryCard } from "./card.js";

const STORAGE_KEY = "agent-timeline.sessions.v1";
const CURRENT_KEY = "agent-timeline.current.v1";
const MAX_SESSIONS = 20;
const RENDER_CAP = 250;
const EMPTY_FILTERS = { type: "all", tool: "all", query: "" };

const $ = (id) => document.getElementById(id);
const els = {
  dropzone: $("dropzone"), pickFile: $("pickFile"), fileInput: $("fileInput"),
  loadSample: $("loadSample"), emptyLoadSample: $("emptyLoadSample"),
  importStatus: $("importStatus"), sessionList: $("sessionList"),
  sessionCount: $("sessionCount"), sessionEmpty: $("sessionEmpty"),
  workspace: $("workspace"), sessionMeta: $("sessionMeta"), exportPng: $("exportPng"),
  emptyState: $("emptyState"), content: $("content"), stats: $("stats"),
  filterType: $("filterType"), filterTool: $("filterTool"), search: $("search"),
  resetFilters: $("resetFilters"), filterInfo: $("filterInfo"),
  timelineBlock: $("timelineBlock"), timeline: $("timeline"),
  filterEmpty: $("filterEmpty"), toolTable: $("toolTable"),
  eventList: $("eventList"), eventCount: $("eventCount"),
};

const state = {
  sessions: [],
  currentId: null,
  filters: { ...EMPTY_FILTERS },
};

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

function newId() {
  return `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function currentSession() {
  return state.sessions.find((s) => s.id === state.currentId) || null;
}

function setStatus(message, kind = "") {
  els.importStatus.textContent = message;
  els.importStatus.className = kind ? `status ${kind}` : "status";
}

function loadStoredSessions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((s) => {
      if (!s || typeof s !== "object" || typeof s.id !== "string" || !Array.isArray(s.events)) return false;
      return s.events.every((ev) => ev && typeof ev.type === "string" && Number.isFinite(ev.start) && Number.isFinite(ev.end));
    }).map((s) => ({
      id: s.id,
      name: typeof s.name === "string" && s.name.trim() ? s.name : "가져온 세션",
      agent: typeof s.agent === "string" ? s.agent : "알 수 없음",
      model: typeof s.model === "string" ? s.model : "",
      importedAt: Number.isFinite(s.importedAt) ? s.importedAt : Date.now(),
      source: s.source === "sample" ? "sample" : "import",
      events: s.events,
    }));
  } catch {
    return [];
  }
}

function saveSessions() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.sessions));
    return true;
  } catch {
    return false;
  }
}

function saveCurrent() {
  try {
    if (state.currentId) localStorage.setItem(CURRENT_KEY, state.currentId);
    else localStorage.removeItem(CURRENT_KEY);
  } catch { /* storage unavailable: app still works in memory */ }
}

function makeStoredSample() {
  const sample = makeSampleSession(Date.now() - 18 * 60 * 1000);
  return { ...sample, id: newId(), importedAt: Date.now(), source: "sample" };
}

function resetFiltersState() {
  state.filters = { ...EMPTY_FILTERS };
}

function syncFilterControls() {
  els.filterType.value = state.filters.type;
  if (els.search.value !== state.filters.query) els.search.value = state.filters.query;
}

function renderSessions() {
  const count = state.sessions.length;
  els.sessionCount.textContent = `${count}개`;
  els.sessionEmpty.hidden = count > 0;
  els.sessionList.innerHTML = state.sessions.map((session) => {
    const summary = summarize(session.events);
    const active = session.id === state.currentId;
    const when = session.source === "sample" ? "내장 예시" : formatDate(session.importedAt);
    const sub = `${summary.eventCount}개 이벤트 · ${formatDuration(summary.spanMs)} · ${when}`;
    return `
      <li class="session-row${active ? " active" : ""}" data-id="${esc(session.id)}">
        <button type="button" class="session-open" data-action="select" data-id="${esc(session.id)}" aria-pressed="${active}">
          <span class="session-name">${esc(session.name)}</span>
          <span class="session-sub">${esc(sub)}</span>
        </button>
        <button type="button" class="icon-btn" data-action="delete" data-id="${esc(session.id)}" aria-label="세션 삭제: ${esc(session.name)}" title="세션 삭제">✕</button>
      </li>`;
  }).join("");
}

function renderWorkspace() {
  const session = currentSession();
  if (!session) {
    els.emptyState.hidden = false;
    els.content.hidden = true;
    els.exportPng.disabled = true;
    els.sessionMeta.textContent = "세션을 선택하거나 로그 파일을 가져오세요.";
    return;
  }
  els.emptyState.hidden = true;
  els.content.hidden = false;
  els.exportPng.disabled = false;
  const summary = summarize(session.events);
  const bits = [session.agent, session.model, summary.start != null ? `${formatDate(summary.start)} 시작` : "", `${summary.eventCount}개 이벤트`];
  els.sessionMeta.textContent = bits.filter(Boolean).join(" · ");
  renderContent(session);
}

function statHTML(label, value, sub) {
  return `<div class="stat"><div class="stat-label">${esc(label)}</div><div class="stat-value">${esc(value)}</div><div class="stat-sub">${esc(sub)}</div></div>`;
}

function renderStats(summary) {
  const toolType = summary.byType.tool || { count: 0, ms: 0 };
  const msgType = summary.byType.message || { count: 0 };
  const thinkType = summary.byType.thinking || { count: 0 };
  const range = summary.start != null
    ? `${formatClock(summary.start)} – ${formatClock(summary.end)}`
    : "시각 정보 없음";
  els.stats.innerHTML = [
    statHTML("총 소요 시간", formatDuration(summary.spanMs), range),
    statHTML("도구 사용 시간", formatDuration(toolType.ms), `도구 호출 ${summary.toolCount}회`),
    statHTML("토큰 합계", formatTokens(summary.totalTokens), `입력 ${formatTokens(summary.tokensIn)} · 출력 ${formatTokens(summary.tokensOut)}`),
    statHTML("이벤트", `${summary.eventCount}개`, `도구 ${toolType.count} · 메시지 ${msgType.count} · 사고 ${thinkType.count}`),
  ].join("");
}

function renderToolOptions(session) {
  const tools = availableTools(session.events);
  if (state.filters.tool !== "all" && !tools.includes(state.filters.tool)) {
    state.filters.tool = "all";
  }
  els.filterTool.innerHTML = `<option value="all">전체 도구</option>` +
    tools.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join("");
  els.filterTool.value = state.filters.tool;
}

function renderToolTable(summary) {
  if (summary.tools.length === 0) {
    return `<p class="hint">이 세션에는 도구 호출이 없습니다. 메시지와 사고 이벤트만 있습니다.</p>`;
  }
  const maxMs = Math.max(1, ...summary.tools.map((t) => t.ms));
  const rows = summary.tools.map((t) => {
    const pct = Math.max(3, Math.round((t.ms / maxMs) * 100));
    const color = colorForEvent({ type: "tool", tool: t.tool });
    return `<tr>
      <td>
        <span class="tool-name"><i class="tool-dot" style="background:${color}"></i>${esc(t.tool)}</span>
        <div class="tool-bar-track"><div class="tool-bar-fill" style="width:${pct}%;background:${color}"></div></div>
      </td>
      <td class="num">${t.count}회</td>
      <td class="num">${esc(formatDuration(t.ms))}</td>
      <td class="num">${esc(formatTokens(t.tokens))}</td>
    </tr>`;
  }).join("");
  return `<table class="tool-table">
    <thead><tr><th>도구</th><th class="num">호출</th><th class="num">시간</th><th class="num">토큰</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

function shorten(text, max) {
  const s = String(text ?? "");
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function renderTimelineSVG(events, base, span) {
  const W = 720;
  const chartX = 162;
  const chartW = 520;
  const top = 32;
  const rowH = 30;
  const barH = 17;
  const H = top + events.length * rowH + 16;
  const safeSpan = Math.max(1, span);
  const parts = [];
  parts.push(`<svg class="timeline-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="이벤트 ${events.length}개의 시간 막대 타임라인">`);
  for (let i = 0; i <= 4; i++) {
    const x = chartX + (chartW * i) / 4;
    const label = formatOffset((safeSpan * i) / 4);
    const anchor = i === 0 ? "start" : i === 4 ? "end" : "middle";
    parts.push(`<line x1="${x.toFixed(1)}" y1="${top - 6}" x2="${x.toFixed(1)}" y2="${H - 10}" stroke="#e6ddcb" stroke-width="1"/>`);
    parts.push(`<text x="${x.toFixed(1)}" y="18" text-anchor="${anchor}" font-size="11" fill="#5c6b67">${esc(label)}</text>`);
  }
  parts.push(`<line x1="8" y1="${top - 6}" x2="${W - 8}" y2="${top - 6}" stroke="#c9bfa9" stroke-width="1"/>`);
  events.forEach((ev, i) => {
    const rowY = top + i * rowH;
    const y = rowY + 3;
    const label = ev.type === "tool" ? ev.tool : ev.type === "message" ? `메시지${ev.role ? ` · ${ev.role}` : ""}` : "사고";
    const x = chartX + ((ev.start - base) / safeSpan) * chartW;
    const rawW = ((ev.durationMs || 0) / safeSpan) * chartW;
    const w = Math.max(4, Math.min(rawW, chartX + chartW - x));
    const color = colorForEvent(ev);
    const durText = formatDuration(ev.durationMs);
    const title = `${formatClock(ev.start)} · ${eventTitle(ev)} (${durText})`;
    if (i % 2 === 0) parts.push(`<rect x="4" y="${rowY}" width="${W - 8}" height="${rowH}" rx="6" fill="#faf6ec"/>`);
    parts.push(`<g><title>${esc(shorten(title, 180))}</title>`);
    parts.push(`<text x="12" y="${rowY + 19}" font-size="12" fill="#33423f">${esc(shorten(label, 20))}</text>`);
    parts.push(`<rect x="${x.toFixed(1)}" y="${y}" width="${Math.max(2, w).toFixed(1)}" height="${barH}" rx="5" fill="${color}" opacity="0.92"/>`);
    if (w >= 48) {
      parts.push(`<text x="${(x + w - 6).toFixed(1)}" y="${y + 12.5}" text-anchor="end" font-size="10.5" font-weight="700" fill="#ffffff">${esc(durText)}</text>`);
    } else {
      const labelX = x + w + 5;
      if (labelX < chartX + chartW - 36) {
        parts.push(`<text x="${labelX.toFixed(1)}" y="${y + 12.5}" font-size="10.5" fill="#5c6b67">${esc(durText)}</text>`);
      } else {
        parts.push(`<text x="${(x - 5).toFixed(1)}" y="${y + 12.5}" text-anchor="end" font-size="10.5" fill="#5c6b67">${esc(durText)}</text>`);
      }
    }
    parts.push("</g>");
  });
  parts.push("</svg>");
  return parts.join("");
}

function renderEventList(events) {
  return events.map((ev) => {
    const main = ev.type === "tool"
      ? `<span class="event-tool">${esc(ev.tool)}</span>`
      : ev.role ? `<span class="event-tool">${esc(ev.role)}</span>` : "";
    const bodyText = ev.type === "tool" ? ev.detail : ev.text;
    const body = bodyText ? `<div class="event-text">${esc(bodyText)}</div>` : (ev.detail && ev.detail !== ev.text ? `<div class="event-text">${esc(ev.detail)}</div>` : "");
    const tokens = (ev.tokensIn || ev.tokensOut)
      ? `<span class="event-tokens">토큰 입력 ${esc(formatTokens(ev.tokensIn))} · 출력 ${esc(formatTokens(ev.tokensOut))}</span>`
      : "";
    return `<li class="event-row type-${esc(ev.type)}">
      <span class="event-time">${esc(formatClock(ev.start))}</span>
      <div class="event-head">
        <span class="event-badge">${esc(typeLabel(ev.type))}</span>
        ${main}
        <span class="event-duration">${esc(formatDuration(ev.durationMs))}</span>
      </div>
      ${body}
      ${tokens}
    </li>`;
  }).join("");
}

function renderContent(session) {
  const summary = summarize(session.events);
  renderStats(summary);
  renderToolOptions(session);
  els.filterType.value = state.filters.type;
  if (els.search.value !== state.filters.query) els.search.value = state.filters.query;

  const allShown = filterEvents(session.events, state.filters);
  const filtered = allShown.slice(0, RENDER_CAP);
  const isFiltered = state.filters.type !== "all" || state.filters.tool !== "all" || state.filters.query.trim() !== "";
  els.resetFilters.hidden = !isFiltered;
  let info = isFiltered
    ? `전체 ${session.events.length}개 중 ${allShown.length}개 이벤트가 조건에 맞습니다.`
    : `전체 ${session.events.length}개 이벤트를 표시합니다.`;
  if (allShown.length > RENDER_CAP) info += ` 시간순 앞 ${RENDER_CAP}개만 그립니다.`;
  els.filterInfo.textContent = info;

  els.toolTable.innerHTML = renderToolTable(summary);
  els.eventCount.textContent = `${allShown.length}개`;
  const hasEvents = filtered.length > 0;
  els.timelineBlock.hidden = !hasEvents;
  els.filterEmpty.hidden = hasEvents;
  if (hasEvents) {
    const base = Math.min(...filtered.map((ev) => ev.start));
    const end = Math.max(...filtered.map((ev) => ev.end));
    els.timeline.innerHTML = renderTimelineSVG(filtered, base, Math.max(0, end - base));
    els.eventList.innerHTML = renderEventList(filtered);
  } else {
    els.timeline.innerHTML = "";
    els.eventList.innerHTML = "";
  }
}

function refreshContent() {
  const session = currentSession();
  if (!session) renderWorkspace();
  else renderContent(session);
}

function renderAll() {
  renderSessions();
  renderWorkspace();
}

function selectSession(id) {
  if (!state.sessions.some((s) => s.id === id)) return;
  state.currentId = id;
  resetFiltersState();
  syncFilterControls();
  saveCurrent();
  renderAll();
  setStatus("");
}

function deleteSession(id) {
  const index = state.sessions.findIndex((s) => s.id === id);
  if (index < 0) return;
  const [removed] = state.sessions.splice(index, 1);
  if (state.currentId === id) {
    const next = state.sessions[Math.min(index, state.sessions.length - 1)];
    state.currentId = next ? next.id : null;
  }
  resetFiltersState();
  syncFilterControls();
  const saved = saveSessions();
  saveCurrent();
  renderAll();
  setStatus(
    saved
      ? `"${removed.name}" 세션을 삭제했습니다.`
      : "세션을 지웠지만 브라우저 저장 공간에 반영하지 못했습니다.",
    saved ? "ok" : "error",
  );
}

function loadSample() {
  let sample = state.sessions.find((s) => s.source === "sample");
  if (!sample) {
    sample = makeStoredSample();
    state.sessions.unshift(sample);
    saveSessions();
  }
  state.currentId = sample.id;
  resetFiltersState();
  syncFilterControls();
  saveCurrent();
  renderAll();
  setStatus("예시 세션을 표시합니다. 내 로그 파일을 올리면 같은 방식으로 분석됩니다.", "ok");
}

function hydrateSession(result, fileName) {
  return {
    ...result.session,
    id: newId(),
    importedAt: Date.now(),
    source: "import",
  };
}

async function handleFiles(fileList, sourceName = "") {
  const file = fileList && fileList[0];
  if (!file) {
    setStatus("선택된 파일이 없습니다. JSON 또는 JSONL 로그 파일을 골라 주세요.", "error");
    return;
  }
  const label = sourceName || file.name || "붙여넣은 로그";
  if (file.size > MAX_FILE_BYTES) {
    setStatus("파일이 너무 큽니다. 5MB 이하의 로그만 가져올 수 있습니다.", "error");
    return;
  }
  setStatus(`${label} 파일을 읽는 중…`);
  let text;
  try {
    text = await file.text();
  } catch {
    setStatus("파일을 읽지 못했습니다. 파일 권한이나 형식을 확인해 주세요.", "error");
    return;
  }
  const result = parseSessionText(text, file.name || "pasted-log.jsonl");
  if (!result.ok) {
    setStatus(result.error, "error");
    return;
  }
  const session = hydrateSession(result, label);
  state.sessions.unshift(session);
  while (state.sessions.length > MAX_SESSIONS) {
    let dropIndex = state.sessions.length - 1;
    if (state.sessions[dropIndex].id === session.id) dropIndex -= 1;
    if (dropIndex < 0) break;
    state.sessions.splice(dropIndex, 1);
  }
  state.currentId = session.id;
  resetFiltersState();
  syncFilterControls();
  const saved = saveSessions();
  saveCurrent();
  renderAll();
  if (saved) {
    setStatus(`"${session.name}" 세션을 가져왔습니다. 이벤트 ${session.events.length}개를 분석했습니다.`, "ok");
  } else {
    setStatus(`"${session.name}" 세션을 분석했지만 저장 공간 부족으로 브라우저에 저장하지 못했습니다. 오래된 세션을 지워 주세요.`, "error");
  }
}

function exportSummary() {
  const session = currentSession();
  if (!session) {
    setStatus("내보낼 세션이 없습니다.", "error");
    return;
  }
  try {
    const canvas = document.createElement("canvas");
    drawSummaryCard(canvas, session, summarize(session.events));
    const filename = exportFileName(session.name);
    const finish = (blob) => {
      if (!blob) {
        setStatus("요약 카드를 PNG로 만들지 못했습니다. 다시 시도해 주세요.", "error");
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.rel = "noopener";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      setStatus(`요약 카드 PNG(${canvas.width}×${canvas.height})를 내보냈습니다: ${filename}`, "ok");
    };
    if (typeof canvas.toBlob === "function") {
      canvas.toBlob(finish, "image/png");
    } else {
      const link = document.createElement("a");
      link.href = canvas.toDataURL("image/png");
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setStatus(`요약 카드 PNG(${canvas.width}×${canvas.height})를 내보냈습니다: ${filename}`, "ok");
    }
  } catch (err) {
    setStatus(`요약 카드를 만들지 못했습니다: ${err && err.message ? err.message : "알 수 없는 오류"}`, "error");
  }
}

function bindEvents() {
  els.pickFile.addEventListener("click", () => {
    els.fileInput.click();
  });
  els.fileInput.addEventListener("change", () => {
    const files = Array.from(els.fileInput.files || []);
    els.fileInput.value = "";
    handleFiles(files);
  });
  els.loadSample.addEventListener("click", loadSample);
  els.emptyLoadSample.addEventListener("click", loadSample);
  els.exportPng.addEventListener("click", exportSummary);

  let dragDepth = 0;
  els.dropzone.addEventListener("dragenter", (e) => {
    e.preventDefault();
    dragDepth += 1;
    els.dropzone.classList.add("dragging");
  });
  els.dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
  });
  els.dropzone.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) els.dropzone.classList.remove("dragging");
  });
  els.dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dragDepth = 0;
    els.dropzone.classList.remove("dragging");
    const files = e.dataTransfer ? Array.from(e.dataTransfer.files || []) : [];
    handleFiles(files);
  });
  document.addEventListener("dragover", (e) => {
    if (!e.defaultPrevented) e.preventDefault();
  });
  document.addEventListener("drop", (e) => {
    if (e.defaultPrevented) return;
    e.preventDefault();
    setStatus("파일을 위의 점선 영역에 놓아 주세요.", "error");
  });

  els.sessionList.addEventListener("click", (e) => {
    const target = e.target instanceof Element ? e.target.closest("[data-action]") : null;
    if (!target) return;
    const id = target.getAttribute("data-id");
    if (!id) return;
    const action = target.getAttribute("data-action");
    if (action === "select") selectSession(id);
    else if (action === "delete") deleteSession(id);
  });

  els.filterType.addEventListener("change", () => {
    state.filters.type = els.filterType.value;
    refreshContent();
  });
  els.filterTool.addEventListener("change", () => {
    state.filters.tool = els.filterTool.value;
    refreshContent();
  });
  els.search.addEventListener("input", () => {
    state.filters.query = els.search.value;
    refreshContent();
  });
  els.resetFilters.addEventListener("click", () => {
    resetFiltersState();
    syncFilterControls();
    refreshContent();
  });
}

function init() {
  state.sessions = loadStoredSessions();
  if (state.sessions.length === 0) {
    state.sessions = [makeStoredSample()];
    saveSessions();
  }
  let storedCurrent = null;
  try {
    storedCurrent = localStorage.getItem(CURRENT_KEY);
  } catch { /* ignore */ }
  state.currentId = state.sessions.some((s) => s.id === storedCurrent)
    ? storedCurrent
    : state.sessions[0].id;
  bindEvents();
  syncFilterControls();
  renderAll();
}

init();
