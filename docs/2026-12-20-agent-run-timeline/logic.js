export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_EVENTS = 5000;

export const TYPE_LABELS = { tool: "도구", message: "메시지", thinking: "사고" };
export const TOOL_COLORS = [
  "#0f766e", "#b45309", "#7c3aed", "#be123c", "#1d4ed8",
  "#4d7c0f", "#a21caf", "#0e7490", "#c2410c", "#4338ca",
];
export const TYPE_COLORS = { tool: "#0f766e", message: "#d97706", thinking: "#7c3aed" };

const TOOL_TYPES = new Set(["tool", "tool_call", "tool_use", "tool-use", "function_call", "function", "action"]);
const MESSAGE_TYPES = new Set(["message", "msg", "assistant", "user", "response", "prompt"]);
const THINKING_TYPES = new Set(["thinking", "thought", "reasoning"]);

export function typeLabel(type) {
  return TYPE_LABELS[type] || "메시지";
}

export function parseTimestamp(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value < 1e11 ? Math.round(value * 1000) : Math.round(value);
  }
  if (typeof value === "string") {
    const s = value.trim();
    if (!s) return null;
    if (/^\d+(\.\d+)?$/.test(s)) return parseTimestamp(Number(s));
    const t = Date.parse(s);
    return Number.isNaN(t) ? null : t;
  }
  return null;
}

function finiteNumber(value, fallback = 0) {
  const n = typeof value === "string" ? Number(value.replace(/,/g, "")) : value;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : fallback;
}

function textOf(value) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return "";
  }
}

function normalizeType(raw, obj) {
  const t = String(raw ?? "").trim().toLowerCase();
  if (TOOL_TYPES.has(t)) return "tool";
  if (MESSAGE_TYPES.has(t)) return "message";
  if (THINKING_TYPES.has(t)) return "thinking";
  if (!t) return obj.tool != null || obj.name != null ? "tool" : "message";
  return obj.tool != null ? "tool" : "message";
}

function normalizeEvent(raw, index) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { error: `${index + 1}번째 이벤트가 객체가 아닙니다.` };
  }
  const start = parseTimestamp(raw.ts ?? raw.timestamp ?? raw.time ?? raw.at);
  if (start == null) {
    return { error: `${index + 1}번째 이벤트의 시각(ts)을 읽을 수 없습니다. ISO 문자열이나 밀리초 숫자를 넣어 주세요.` };
  }
  const type = normalizeType(raw.type ?? raw.kind ?? raw.event, raw);
  const event = {
    start,
    type,
    tool: "",
    detail: "",
    text: "",
    role: "",
    durationMs: null,
    tokensIn: finiteNumber(raw.tokens_in ?? raw.input_tokens ?? raw.tokensIn, 0),
    tokensOut: finiteNumber(raw.tokens_out ?? raw.output_tokens ?? raw.tokensOut, 0),
  };
  if (type === "tool") {
    const tool = textOf(raw.tool ?? raw.name).trim();
    if (!tool) return { error: `${index + 1}번째 도구 이벤트에 도구 이름(tool)이 없습니다.` };
    event.tool = tool;
    event.detail = textOf(raw.detail ?? raw.input ?? raw.args ?? raw.arguments).slice(0, 400);
  } else {
    event.role = textOf(raw.role).trim().toLowerCase();
    event.text = textOf(raw.text ?? raw.content ?? raw.message ?? raw.output).slice(0, 2000);
    event.detail = textOf(raw.detail ?? raw.summary).slice(0, 400);
  }
  if (raw.duration_ms != null || raw.duration != null || raw.ms != null) {
    event.durationMs = finiteNumber(raw.duration_ms ?? raw.duration ?? raw.ms, 0);
  }
  if (!event.tokensIn && !event.tokensOut && raw.tokens != null) {
    event.tokensOut = finiteNumber(raw.tokens, 0);
  }
  return { event };
}

function finalizeEvents(events) {
  const sorted = events
    .map((ev, i) => ({ ev, i }))
    .sort((a, b) => a.ev.start - b.ev.start || a.i - b.i)
    .map(({ ev }) => ev);
  for (let i = 0; i < sorted.length; i++) {
    const ev = sorted[i];
    if (ev.durationMs == null) {
      const next = sorted[i + 1];
      ev.durationMs = next ? Math.max(0, next.start - ev.start) : 0;
    }
    ev.end = ev.start + ev.durationMs;
  }
  return sorted;
}

function extractMeta(raw, fallbackName) {
  const metaObj = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const meta = metaObj.meta && typeof metaObj.meta === "object" ? metaObj.meta : {};
  const pick = (key) => textOf(metaObj[key] ?? meta[key]).trim();
  return {
    name: (pick("name") || pick("title") || fallbackName || "가져온 세션").slice(0, 80),
    agent: pick("agent") || "알 수 없음",
    model: pick("model") || "",
  };
}

function baseName(fileName) {
  return textOf(fileName).replace(/^.*[\\/]/, "").replace(/\.(jsonl|ndjson|json|txt|log)$/i, "").trim();
}

function parseJsonLines(text) {
  const lines = text.split(/\r?\n/);
  const events = [];
  const meta = {};
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith("#") || line.startsWith("//")) continue;
    let obj;
    try {
      obj = JSON.parse(line);
    } catch {
      return { error: `${i + 1}번째 줄이 올바른 JSON이 아닙니다. 한 줄에 이벤트 하나씩(JSONL) 넣어 주세요.` };
    }
    if (obj && typeof obj === "object" && !Array.isArray(obj) && (obj.type === "meta" || obj._meta)) {
      const src = obj._meta && typeof obj._meta === "object" ? obj._meta : obj;
      for (const key of ["name", "title", "agent", "model"]) {
        if (src[key] != null && meta[key] == null) meta[key] = src[key];
      }
      continue;
    }
    events.push(obj);
  }
  return { events, meta };
}

export function parseSessionText(text, fileName = "") {
  if (typeof text !== "string" || !text.trim()) {
    return { ok: false, error: "파일이 비어 있습니다. 세션 로그가 담긴 JSON 또는 JSONL 파일을 올려 주세요." };
  }
  if (text.length > MAX_FILE_BYTES) {
    return { ok: false, error: "파일이 너무 큽니다. 5MB 이하의 로그만 가져올 수 있습니다." };
  }
  const trimmed = text.trim();
  let rawEvents = null;
  let rawMeta = {};
  let nameHint = baseName(fileName);

  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        rawEvents = parsed;
      } else if (parsed && typeof parsed === "object" && Array.isArray(parsed.events)) {
        rawEvents = parsed.events;
        rawMeta = parsed;
        if (parsed.session && typeof parsed.session === "object") {
          rawMeta = { ...parsed.session, ...parsed };
        }
      } else if (parsed && typeof parsed === "object" && (parsed.ts != null || parsed.timestamp != null || parsed.time != null || parsed.at != null || parsed.type != null)) {
        if (parsed.type === "meta") {
          rawEvents = [];
          rawMeta = parsed;
        } else {
          rawEvents = [parsed];
        }
      } else {
        return { ok: false, error: "JSON에서 이벤트 배열(events)을 찾을 수 없습니다. {\"events\": [...]} 형태이거나 이벤트 객체의 배열이어야 합니다." };
      }
    } catch {
      const lines = parseJsonLines(trimmed);
      if (lines.error) return { ok: false, error: lines.error };
      rawEvents = lines.events;
      rawMeta = lines.meta;
    }
  } else {
    const lines = parseJsonLines(trimmed);
    if (lines.error) return { ok: false, error: lines.error };
    rawEvents = lines.events;
    rawMeta = lines.meta;
  }

  if (!Array.isArray(rawEvents) || rawEvents.length === 0) {
    return { ok: false, error: "가져올 이벤트가 없습니다. 파일에 하나 이상의 이벤트가 있는지 확인해 주세요." };
  }
  if (rawEvents.length > MAX_EVENTS) {
    return { ok: false, error: `이벤트가 너무 많습니다(${rawEvents.length}개). 최대 ${MAX_EVENTS}개까지 지원합니다.` };
  }
  const normalized = [];
  for (let i = 0; i < rawEvents.length; i++) {
    const res = normalizeEvent(rawEvents[i], i);
    if (res.error) return { ok: false, error: res.error };
    normalized.push(res.event);
  }
  const events = finalizeEvents(normalized);
  const meta = extractMeta(rawMeta, nameHint || "가져온 세션");
  return {
    ok: true,
    session: { name: meta.name, agent: meta.agent, model: meta.model, events },
  };
}

export function summarize(events) {
  const list = Array.isArray(events) ? events : [];
  const perTool = new Map();
  const byType = {};
  let tokensIn = 0;
  let tokensOut = 0;
  let activeMs = 0;
  let start = null;
  let end = null;
  for (const ev of list) {
    tokensIn += ev.tokensIn || 0;
    tokensOut += ev.tokensOut || 0;
    activeMs += ev.durationMs || 0;
    if (start == null || ev.start < start) start = ev.start;
    if (end == null || ev.end > end) end = ev.end;
    const bt = (byType[ev.type] ||= { count: 0, ms: 0, tokensIn: 0, tokensOut: 0 });
    bt.count += 1;
    bt.ms += ev.durationMs || 0;
    bt.tokensIn += ev.tokensIn || 0;
    bt.tokensOut += ev.tokensOut || 0;
    if (ev.type === "tool") {
      const t = perTool.get(ev.tool) || { tool: ev.tool, count: 0, ms: 0, tokensIn: 0, tokensOut: 0, tokens: 0 };
      t.count += 1;
      t.ms += ev.durationMs || 0;
      t.tokensIn += ev.tokensIn || 0;
      t.tokensOut += ev.tokensOut || 0;
      t.tokens = t.tokensIn + t.tokensOut;
      perTool.set(ev.tool, t);
    }
  }
  const tools = [...perTool.values()].sort((a, b) => b.ms - a.ms || b.count - a.count || a.tool.localeCompare(b.tool));
  return {
    eventCount: list.length,
    start,
    end,
    spanMs: start == null || end == null ? 0 : Math.max(0, end - start),
    activeMs,
    tokensIn,
    tokensOut,
    totalTokens: tokensIn + tokensOut,
    toolCount: tools.reduce((sum, t) => sum + t.count, 0),
    tools,
    byType,
  };
}

export function availableTools(events) {
  return summarize(events).tools.map((t) => t.tool);
}

export function filterEvents(events, filters = {}) {
  const type = filters.type || "all";
  const tool = filters.tool || "all";
  const query = String(filters.query || "").trim().toLowerCase();
  const list = Array.isArray(events) ? events : [];
  if (type === "all" && tool === "all" && !query) return list.slice();
  return list.filter((ev) => {
    if (type !== "all" && ev.type !== type) return false;
    if (tool !== "all" && (ev.type !== "tool" || ev.tool !== tool)) return false;
    if (!query) return true;
    const haystack = [ev.tool, ev.detail, ev.text, ev.role, typeLabel(ev.type)].join(" ").toLowerCase();
    return haystack.includes(query);
  });
}

export function formatTokens(value) {
  const n = Math.round(Number.isFinite(value) ? value : 0);
  return String(Math.max(0, n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function formatDuration(ms) {
  const value = Number.isFinite(ms) && ms > 0 ? ms : 0;
  if (value < 1000) return `${Math.round(value)}ms`;
  if (value < 60000) return `${(value / 1000).toFixed(value < 10000 ? 1 : 0)}초`;
  const totalSec = Math.round(value / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  if (hours > 0) return `${hours}시간 ${minutes}분`;
  return `${minutes}분 ${seconds}초`;
}

export function formatOffset(ms) {
  const totalSec = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}

export function formatClock(ts) {
  if (!Number.isFinite(ts)) return "--:--";
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function formatDate(ts) {
  if (!Number.isFinite(ts)) return "";
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function colorForEvent(ev) {
  if (ev.type !== "tool") return TYPE_COLORS[ev.type] || TYPE_COLORS.message;
  let hash = 0;
  for (let i = 0; i < ev.tool.length; i++) hash = (hash * 31 + ev.tool.charCodeAt(i)) >>> 0;
  return TOOL_COLORS[hash % TOOL_COLORS.length];
}

export function summarizeText(session) {
  const events = session?.events || [];
  const s = summarize(events);
  const lines = [
    `${session?.name || "세션"} — 에이전트 타임라인 요약`,
    `기간 ${formatDuration(s.spanMs)} · 이벤트 ${s.eventCount}개 · 토큰 ${formatTokens(s.totalTokens)}개 (입력 ${formatTokens(s.tokensIn)} / 출력 ${formatTokens(s.tokensOut)})`,
    "",
    "도구별 사용량",
  ];
  if (s.tools.length === 0) lines.push("- 도구 호출 없음");
  for (const t of s.tools) {
    lines.push(`- ${t.tool}: ${t.count}회, ${formatDuration(t.ms)}, 토큰 ${formatTokens(t.tokens)}개`);
  }
  return lines.join("\n");
}

export function exportFileName(name) {
  const base = textOf(name).trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "session";
  return `agent-timeline-${base}.png`;
}

export function eventTitle(ev) {
  if (ev.type === "tool") return `${ev.tool}${ev.detail ? ` · ${ev.detail}` : ""}`;
  const role = ev.role ? ` (${ev.role})` : "";
  return `${typeLabel(ev.type)}${role}${ev.text ? ` · ${ev.text}` : ""}`;
}

export function makeSampleSession(now = Date.UTC(2026, 11, 18, 9, 10, 0)) {
  const t0 = now;
  let offset = 0;
  const events = [];
  const push = (type, data, gap = 0) => {
    offset += gap;
    const ev = {
      start: t0 + offset,
      type,
      tool: "",
      detail: "",
      text: "",
      role: "",
      durationMs: 0,
      tokensIn: 0,
      tokensOut: 0,
      ...data,
    };
    ev.end = ev.start + (ev.durationMs || 0);
    events.push(ev);
    offset += ev.durationMs || 0;
  };
  push("message", { role: "user", text: "로그인 실패 오류를 재현하고 원인을 찾아줘. 만료된 토큰 케이스도 확인해 줘.", tokensIn: 240, durationMs: 1200 });
  push("thinking", { text: "먼저 인증 테스트를 실행해 실패 지점을 확인하고, 로그인 검증 순서를 살펴봐야겠다.", tokensIn: 400, tokensOut: 120, durationMs: 4200 }, 300);
  push("tool", { tool: "Read", detail: "src/auth/login.js", durationMs: 1150, tokensIn: 280, tokensOut: 60 }, 200);
  push("tool", { tool: "Grep", detail: "verifyToken(", durationMs: 620, tokensIn: 160, tokensOut: 40 }, 150);
  push("tool", { tool: "Read", detail: "tests/auth.test.js", durationMs: 880, tokensIn: 310, tokensOut: 80 }, 200);
  push("message", { role: "assistant", text: "인증 테스트 3개 중 1개가 실패합니다. 만료 검사보다 서명 검사가 먼저 실행되고 있어요.", tokensIn: 520, tokensOut: 180, durationMs: 1600 }, 400);
  push("tool", { tool: "Bash", detail: "npm test -- auth", durationMs: 8400, tokensIn: 210, tokensOut: 90 }, 300);
  push("thinking", { text: "만료된 토큰에서 예외가 던져져 재발급 경로로 가지 못한다. 검증 순서와 예외 처리를 함께 고쳐야 한다.", tokensIn: 300, tokensOut: 140, durationMs: 3300 }, 200);
  push("tool", { tool: "Read", detail: "src/auth/session.js", durationMs: 940, tokensIn: 260, tokensOut: 70 }, 200);
  push("tool", { tool: "Edit", detail: "src/auth/login.js · 만료 검사 순서 수정", durationMs: 1580, tokensIn: 420, tokensOut: 150 }, 250);
  push("tool", { tool: "Bash", detail: "npm test -- auth", durationMs: 6800, tokensIn: 200, tokensOut: 80 }, 200);
  push("message", { role: "assistant", text: "만료 검사를 먼저 실행하고 예외를 재발급 흐름으로 넘기도록 수정했습니다. 인증 테스트가 모두 통과합니다.", tokensIn: 640, tokensOut: 210, durationMs: 1700 }, 350);
  push("message", { role: "user", text: "경계 조건(만료 1초 전, 재발급 토큰도 만료) 테스트도 추가해 줘.", tokensIn: 320, tokensOut: 0, durationMs: 1300 }, 600);
  push("thinking", { text: "경계 조건 두 가지를 추가하고, 재발급 토큰이 만료됐을 때 로그아웃으로 이어지는지 확인하자.", tokensIn: 340, tokensOut: 130, durationMs: 2800 }, 250);
  push("tool", { tool: "Read", detail: "tests/auth.test.js", durationMs: 780, tokensIn: 300, tokensOut: 70 }, 200);
  push("tool", { tool: "Edit", detail: "tests/auth.test.js · 경계 조건 2건 추가", durationMs: 1360, tokensIn: 380, tokensOut: 140 }, 200);
  push("tool", { tool: "Bash", detail: "npm test -- auth", durationMs: 7200, tokensIn: 220, tokensOut: 85 }, 200);
  push("tool", { tool: "Task", detail: "코드 리뷰 서브에이전트로 변경 검토", durationMs: 14600, tokensIn: 900, tokensOut: 340 }, 300);
  push("tool", { tool: "Bash", detail: "npm run lint", durationMs: 4100, tokensIn: 180, tokensOut: 60 }, 200);
  push("tool", { tool: "Bash", detail: "git diff --stat", durationMs: 480, tokensIn: 90, tokensOut: 45 }, 150);
  push("tool", { tool: "Write", detail: "docs/auth-notes.md", durationMs: 1020, tokensIn: 350, tokensOut: 190 }, 200);
  push("message", { role: "assistant", text: "경계 조건 테스트 2건을 추가했고 린트와 전체 검토를 마쳤습니다. 변경 요약은 docs/auth-notes.md에 남겼습니다.", tokensIn: 760, tokensOut: 240, durationMs: 1900 }, 350);
  return {
    name: "예시 세션 · 로그인 만료 처리 수정",
    agent: "코딩 에이전트",
    model: "example-model",
    events,
  };
}
