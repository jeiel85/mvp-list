export const TAGS = Object.freeze([
  { id: "question", label: "질문", color: "#7c5cd6", hint: "더 파봐야 할 의문" },
  { id: "lead", label: "단서", color: "#0f7ea8", hint: "다음으로 이어질 실마리" },
  { id: "dead-end", label: "막다른 길", color: "#78828f", hint: "확인했지만 아니었던 곳" },
  { id: "gold", label: "금광", color: "#c47a0a", hint: "글에 꼭 쓸 자료" },
]);

export const TAG_IDS = TAGS.map((t) => t.id);
export const LIMITS = Object.freeze({ title: 160, note: 280, trailTitle: 80 });

const TAG_MAP = new Map(TAGS.map((t) => [t.id, t]));

export function tagById(id) {
  return TAG_MAP.get(id) || TAG_MAP.get("lead");
}

export function makeEmptyState() {
  return { version: 1, trails: [], activeTrailId: null };
}

export function getTrail(state, id) {
  return state.trails.find((t) => t.id === id) || null;
}

export function getActiveTrail(state) {
  return getTrail(state, state.activeTrailId) || state.trails[0] || null;
}

export function normalizeUrl(raw) {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return { ok: false, error: "주소(URL)를 입력해 주세요." };
  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) candidate = "https://" + candidate;
  let url;
  try {
    url = new URL(candidate);
  } catch {
    return { ok: false, error: "주소 형식이 올바르지 않아요. 예: https://example.com" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, error: "http 또는 https 주소만 저장할 수 있어요." };
  }
  const host = url.hostname;
  if (!host) return { ok: false, error: "주소에 사이트 이름이 빠졌어요." };
  if (host.includes("%") || /[\s/\\?#@]/.test(host)) {
    return { ok: false, error: "주소 형식이 올바르지 않아요. 예: https://example.com" };
  }
  if (!host.includes(".") && !host.startsWith("[") && host !== "localhost") {
    return { ok: false, error: "사이트 주소는 example.com처럼 도메인까지 적어 주세요." };
  }
  return {
    ok: true,
    url: url.href,
    domain: url.hostname.replace(/^www\./, "").toLowerCase(),
  };
}

export function cleanLine(value, max) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

export function validateTrailTitle(raw) {
  const title = cleanLine(raw, LIMITS.trailTitle);
  if (!title) return { ok: false, error: "트레일 이름을 입력해 주세요." };
  return { ok: true, title };
}

export function createTrail(state, { title, id, now }) {
  const check = validateTrailTitle(title);
  if (!check.ok) return { ok: false, state, error: check.error };
  const trail = { id, title: check.title, createdAt: now, findings: [] };
  return {
    ok: true,
    trail,
    state: { ...state, trails: [...state.trails, trail], activeTrailId: id },
  };
}

export function renameTrail(state, trailId, title) {
  const check = validateTrailTitle(title);
  if (!check.ok) return { ok: false, state, error: check.error };
  return {
    ok: true,
    state: {
      ...state,
      trails: state.trails.map((t) => (t.id === trailId ? { ...t, title: check.title } : t)),
    },
  };
}

export function deleteTrail(state, trailId) {
  const trails = state.trails.filter((t) => t.id !== trailId);
  const activeTrailId =
    state.activeTrailId === trailId ? (trails[0]?.id ?? null) : state.activeTrailId;
  return { ...state, trails, activeTrailId };
}

export function setActiveTrail(state, trailId) {
  if (!getTrail(state, trailId)) return state;
  return { ...state, activeTrailId: trailId };
}

function wouldCycle(findings, childId, parentId) {
  let cursor = parentId;
  let guard = 0;
  while (cursor && guard++ < findings.length + 2) {
    if (cursor === childId) return true;
    cursor = findings.find((f) => f.id === cursor)?.parentId ?? null;
  }
  return false;
}

export function validateFinding(trail, draft, editingId = null) {
  const errors = {};
  const urlCheck = normalizeUrl(draft.url);
  if (!urlCheck.ok) errors.url = urlCheck.error;

  const title = cleanLine(draft.title, LIMITS.title);
  const note = cleanLine(draft.note, LIMITS.note);
  const tag = TAG_IDS.includes(draft.tag) ? draft.tag : "lead";
  const parentId = draft.parentId ? String(draft.parentId) : null;

  if (parentId) {
    if (parentId === editingId) {
      errors.parentId = "자기 자신에는 이어 붙일 수 없어요.";
    } else if (!trail.findings.some((f) => f.id === parentId)) {
      errors.parentId = "이어 붙일 발견을 찾지 못했어요.";
    } else if (editingId && wouldCycle(trail.findings, editingId, parentId)) {
      errors.parentId = "이미 이어진 고리를 다시 이을 수 없어요.";
    }
  }

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    value: {
      url: urlCheck.ok ? urlCheck.url : "",
      domain: urlCheck.ok ? urlCheck.domain : "",
      title: title || urlCheck.domain || "",
      note,
      tag,
      parentId,
    },
  };
}

export function addFinding(state, trailId, draft, { id, now }) {
  const trail = getTrail(state, trailId);
  if (!trail) return { ok: false, state, errors: { form: "트레일을 먼저 선택해 주세요." } };
  const check = validateFinding(trail, draft);
  if (!check.ok) return { ok: false, state, errors: check.errors };
  const finding = { id, createdAt: now, ...check.value };
  const nextTrail = { ...trail, findings: [...trail.findings, finding] };
  return {
    ok: true,
    finding,
    state: { ...state, trails: state.trails.map((t) => (t.id === trailId ? nextTrail : t)) },
  };
}

export function updateFinding(state, trailId, findingId, draft) {
  const trail = getTrail(state, trailId);
  if (!trail) return { ok: false, state, errors: { form: "트레일을 먼저 선택해 주세요." } };
  const existing = trail.findings.find((f) => f.id === findingId);
  if (!existing) return { ok: false, state, errors: { form: "수정할 발견을 찾지 못했어요." } };
  const check = validateFinding(trail, draft, findingId);
  if (!check.ok) return { ok: false, state, errors: check.errors };
  const nextTrail = {
    ...trail,
    findings: trail.findings.map((f) =>
      f.id === findingId ? { ...existing, ...check.value } : f,
    ),
  };
  return {
    ok: true,
    state: { ...state, trails: state.trails.map((t) => (t.id === trailId ? nextTrail : t)) },
  };
}

export function deleteFinding(state, trailId, findingId) {
  const trail = getTrail(state, trailId);
  if (!trail) return state;
  const target = trail.findings.find((f) => f.id === findingId);
  if (!target) return state;
  const findings = trail.findings
    .filter((f) => f.id !== findingId)
    .map((f) => (f.parentId === findingId ? { ...f, parentId: target.parentId } : f));
  return {
    ...state,
    trails: state.trails.map((t) => (t.id === trailId ? { ...t, findings } : t)),
  };
}

export function reorderFinding(state, trailId, findingId, targetIndex) {
  const trail = getTrail(state, trailId);
  if (!trail) return state;
  const from = trail.findings.findIndex((f) => f.id === findingId);
  if (from < 0) return state;
  const to = Math.max(0, Math.min(trail.findings.length - 1, Math.trunc(targetIndex)));
  if (from === to) return state;
  const findings = [...trail.findings];
  const [moved] = findings.splice(from, 1);
  findings.splice(to, 0, moved);
  return {
    ...state,
    trails: state.trails.map((t) => (t.id === trailId ? { ...t, findings } : t)),
  };
}

export function moveFinding(state, trailId, findingId, delta) {
  const trail = getTrail(state, trailId);
  if (!trail) return state;
  const from = trail.findings.findIndex((f) => f.id === findingId);
  if (from < 0) return state;
  return reorderFinding(state, trailId, findingId, from + Math.sign(delta));
}

export function computeStats(trail) {
  const byTag = Object.fromEntries(TAG_IDS.map((id) => [id, 0]));
  const domains = new Map();
  for (const finding of trail?.findings ?? []) {
    byTag[finding.tag] = (byTag[finding.tag] ?? 0) + 1;
    domains.set(finding.domain, (domains.get(finding.domain) ?? 0) + 1);
  }
  const byDomain = [...domains.entries()]
    .map(([domain, count]) => ({ domain, count }))
    .sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain, "ko"));
  return { total: trail?.findings.length ?? 0, byTag, byDomain };
}

export function filterFindings(state, { query = "", tag = "all", trailId = "all" } = {}) {
  const q = String(query ?? "").trim().toLowerCase();
  const results = [];
  for (const trail of state.trails) {
    if (trailId !== "all" && trail.id !== trailId) continue;
    trail.findings.forEach((finding, index) => {
      if (tag !== "all" && finding.tag !== tag) return;
      const haystack = [finding.title, finding.note, finding.url, finding.domain]
        .join(" ")
        .toLowerCase();
      if (q && !haystack.includes(q)) return;
      results.push({ trailId: trail.id, trailTitle: trail.title, finding, index });
    });
  }
  return results;
}

export function toMarkdown(trail) {
  const stats = computeStats(trail);
  const lines = [
    `# ${trail.title}`,
    "",
    `- 발견 ${stats.total}개 · 질문 ${stats.byTag.question} · 단서 ${stats.byTag.lead} · 막다른 길 ${stats.byTag["dead-end"]} · 금광 ${stats.byTag.gold}`,
    `- 저장일: ${String(trail.createdAt).slice(0, 10)}`,
    "",
    "## 출처 목록",
    "",
  ];
  if (!trail.findings.length) lines.push("_아직 저장한 발견이 없습니다._", "");
  trail.findings.forEach((finding, index) => {
    const tag = tagById(finding.tag);
    lines.push(`${index + 1}. **${finding.title}** — ${finding.domain}`);
    lines.push(`   - 링크: <${finding.url}>`);
    lines.push(`   - 태그: ${tag.label}`);
    if (finding.note) lines.push(`   - 메모: ${finding.note}`);
    if (finding.parentId) {
      const parent = trail.findings.find((f) => f.id === finding.parentId);
      if (parent) lines.push(`   - 이어짐: ${parent.title}`);
    }
    lines.push("");
  });
  return lines.join("\n");
}

function isIsoLike(value) {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

export function parseState(raw) {
  let data = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch {
      return makeEmptyState();
    }
  }
  if (!data || typeof data !== "object" || !Array.isArray(data.trails)) {
    return makeEmptyState();
  }
  const seenTrails = new Set();
  const trails = [];
  for (const candidate of data.trails.slice(0, 200)) {
    if (!candidate || typeof candidate !== "object") continue;
    if (typeof candidate.id !== "string" || !candidate.id || seenTrails.has(candidate.id)) continue;
    if (typeof candidate.title !== "string" || !candidate.title.trim()) continue;
    const seenFindings = new Set();
    const findings = [];
    for (const f of Array.isArray(candidate.findings) ? candidate.findings.slice(0, 1000) : []) {
      if (!f || typeof f !== "object" || typeof f.id !== "string" || !f.id) continue;
      if (seenFindings.has(f.id)) continue;
      const urlCheck = normalizeUrl(f.url);
      if (!urlCheck.ok) continue;
      seenFindings.add(f.id);
      findings.push({
        id: f.id,
        url: urlCheck.url,
        domain: urlCheck.domain,
        title: cleanLine(f.title, LIMITS.title) || urlCheck.domain,
        note: cleanLine(f.note, LIMITS.note),
        tag: TAG_IDS.includes(f.tag) ? f.tag : "lead",
        parentId: typeof f.parentId === "string" && f.parentId !== f.id ? f.parentId : null,
        createdAt: isIsoLike(f.createdAt) ? f.createdAt : new Date(0).toISOString(),
      });
    }
    const ids = new Set(findings.map((f) => f.id));
    for (const f of findings) {
      if (f.parentId && !ids.has(f.parentId)) f.parentId = null;
    }
    seenTrails.add(candidate.id);
    trails.push({
      id: candidate.id,
      title: cleanLine(candidate.title, LIMITS.trailTitle),
      createdAt: isIsoLike(candidate.createdAt) ? candidate.createdAt : new Date(0).toISOString(),
      findings,
    });
  }
  const activeTrailId =
    typeof data.activeTrailId === "string" && trails.some((t) => t.id === data.activeTrailId)
      ? data.activeTrailId
      : (trails[0]?.id ?? null);
  return { version: 1, trails, activeTrailId };
}

export function serializeState(state) {
  return JSON.stringify(state);
}
