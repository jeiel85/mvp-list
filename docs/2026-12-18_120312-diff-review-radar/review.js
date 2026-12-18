// 리뷰 상태(체크리스트·메모), localStorage 로드/저장, Markdown 내보내기 (순수 함수).

export const STORAGE_KEY = "diff-review-radar:v1";
export const STATE_VERSION = 1;

export function createState() {
  return { version: STATE_VERSION, sessions: {} };
}

function cleanSession(raw) {
  const s = { checks: {}, notes: {} };
  if (!raw || typeof raw !== "object") return s;
  if (raw.checks && typeof raw.checks === "object") {
    for (const [path, map] of Object.entries(raw.checks)) {
      if (!map || typeof map !== "object") continue;
      const kept = {};
      for (const [id, v] of Object.entries(map)) if (v === true) kept[id] = true;
      s.checks[path] = kept;
    }
  }
  if (raw.notes && typeof raw.notes === "object") {
    for (const [path, v] of Object.entries(raw.notes)) if (typeof v === "string") s.notes[path] = v;
  }
  return s;
}

export function loadState(storage) {
  try {
    const text = storage && storage.getItem(STORAGE_KEY);
    if (!text) return createState();
    const raw = JSON.parse(text);
    if (!raw || raw.version !== STATE_VERSION || !raw.sessions || typeof raw.sessions !== "object") {
      return createState();
    }
    const state = createState();
    for (const [fp, sess] of Object.entries(raw.sessions)) state.sessions[fp] = cleanSession(sess);
    return state;
  } catch {
    return createState();
  }
}

export function saveState(storage, state) {
  try {
    if (storage) storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

function cloneState(state) {
  const base = state && state.version === STATE_VERSION && state.sessions ? state : createState();
  const next = { version: STATE_VERSION, sessions: {} };
  for (const [fp, sess] of Object.entries(base.sessions)) next.sessions[fp] = cleanSession(sess);
  return next;
}

export function getSession(state, fingerprint) {
  const raw = state && state.sessions && state.sessions[fingerprint];
  return cleanSession(raw);
}

export function toggleCheck(state, fingerprint, path, itemId) {
  const next = cloneState(state);
  const sess = next.sessions[fingerprint] || (next.sessions[fingerprint] = { checks: {}, notes: {} });
  const map = sess.checks[path] || (sess.checks[path] = {});
  if (map[itemId]) delete map[itemId];
  else map[itemId] = true;
  return next;
}

export function setNote(state, fingerprint, path, text) {
  const next = cloneState(state);
  const sess = next.sessions[fingerprint] || (next.sessions[fingerprint] = { checks: {}, notes: {} });
  if (text) sess.notes[path] = String(text).slice(0, 4000);
  else delete sess.notes[path];
  return next;
}

// 파일별 체크리스트: 모든 파일 공통 항목 + 위험 신호에 따른 추가 항목.
export function checklistFor(file) {
  const items = [
    { id: "purpose", label: "변경 목적과 범위를 이해했다" },
    { id: "correctness", label: "경계값·에러 처리·회귀 위험을 확인했다" },
    { id: "readability", label: "이름·구조·중복 등 가독성을 확인했다" },
  ];
  const codes = new Set((file.badges || []).map((b) => b.code));
  const reasons = new Set((file.reasons || []).map((r) => r.code));
  if (codes.has("large")) items.push({ id: "split", label: "큰 변경을 논리 단위로 나눠 훑었다" });
  if (codes.has("no-tests")) items.push({ id: "manual-test", label: "테스트가 없는 변경의 수동 검증 방법을 확인했다" });
  if (codes.has("generated")) items.push({ id: "generated-source", label: "생성 원본(스키마·템플릿)도 함께 바뀌었는지 확인했다" });
  if (codes.has("binary")) items.push({ id: "binary-origin", label: "바이너리 파일의 출처와 용량을 확인했다" });
  if (codes.has("deleted") || reasons.has("deleted")) items.push({ id: "references", label: "삭제된 심볼을 참조하는 곳이 없는지 확인했다" });
  if (codes.has("renamed")) items.push({ id: "rename-refs", label: "이름 변경 뒤 참조·임포트가 갱신됐는지 확인했다" });
  if (codes.has("sensitive")) items.push({ id: "rollback", label: "민감 영역의 롤백·비활성화 경로를 확인했다" });
  if (file.isConfig && !file.isGenerated) items.push({ id: "config-env", label: "환경별 설정값과 시크릿이 섞이지 않았는지 확인했다" });
  return items;
}

export function fileProgress(file, session) {
  const items = checklistFor(file);
  const map = (session && session.checks && session.checks[file.path]) || {};
  const done = items.filter((it) => map[it.id] === true).length;
  return { done, total: items.length, ratio: items.length ? done / items.length : 0 };
}

export function overallProgress(analysis, session) {
  let done = 0;
  let total = 0;
  for (const f of analysis.files) {
    const p = fileProgress(f, session);
    done += p.done;
    total += p.total;
  }
  return { done, total, ratio: total ? done / total : 0 };
}

// 위험 사유를 리뷰 코멘트 질문으로 바꾼다.
export function commentPromptsFor(file) {
  const codes = new Set([...(file.badges || []).map((b) => b.code), ...(file.reasons || []).map((r) => r.code)]);
  const out = [];
  if (codes.has("huge") || codes.has("large") || codes.has("medium") || codes.has("new-large")) {
    out.push("변경 범위가 큽니다. 꼭 한 PR에 포함되어야 하는 변경인지, 논리 단위로 나눌 수 있는지 확인 부탁드립니다.");
  }
  if (codes.has("no-tests")) {
    out.push("이번 변경에 테스트가 없습니다. 어떤 방법으로 검증했는지, 회귀 테스트를 추가할 수 있는지 알려 주세요.");
  }
  if (codes.has("generated")) {
    out.push("생성된 파일로 보입니다. 원본 변경과 재생성 명령을 PR 설명에 적어 주세요.");
  }
  if (codes.has("binary")) {
    out.push("바이너리 파일이 변경되었습니다. 출처와 용량, 재현 방법을 확인해 주세요.");
  }
  if (codes.has("deleted")) {
    out.push("삭제된 파일을 참조하는 코드나 문서가 남아 있지 않은지 확인 부탁드립니다.");
  }
  if (codes.has("renamed")) {
    out.push("이름 변경 이후 임포트·설정·문서의 참조가 모두 갱신되었는지 확인 부탁드립니다.");
  }
  if (codes.has("sensitive")) {
    out.push("인증·결제·마이그레이션처럼 되돌리기 어려운 영역입니다. 롤백 방법과 실패 시 동작을 확인 부탁드립니다.");
  }
  if (codes.has("config")) {
    out.push("설정 변경이 환경별로 안전한지, 기본값과 시크릿이 섞이지 않았는지 확인 부탁드립니다.");
  }
  if (codes.has("deletion-heavy")) {
    out.push("삭제된 코드가 많습니다. 의도한 제거인지, 대체 경로가 준비되었는지 확인 부탁드립니다.");
  }
  if (codes.has("concentrated")) {
    out.push("전체 변경의 상당 부분이 이 파일에 집중되어 있습니다. 리뷰어가 놓치기 쉬우니 핵심 변경을 요약해 주세요.");
  }
  if (!out.length) out.push("이 파일에서 특히 검토가 필요한 부분이 있다면 알려 주세요.");
  return out;
}

export function formatSummaryLine(analysis) {
  const s = analysis.summary;
  return `파일 ${s.fileCount}개 · +${s.additions} / -${s.deletions} (총 ${s.churn}줄) · 위험 높음 ${s.riskCounts.high} · 보통 ${s.riskCounts.medium} · 낮음 ${s.riskCounts.low}`;
}

export function badgeText(file) {
  return (file.badges || []).map((b) => b.label).join(", ") || "특이 신호 없음";
}

// 리뷰 노트 + 구조화된 Markdown 코멘트 초안.
export function buildMarkdownReport(analysis, session, options = {}) {
  const title = options.title || "코드 변경";
  const lines = [];
  const sum = analysis.summary;
  lines.push(`# 리뷰 노트: ${title}`);
  lines.push("");
  lines.push("## 요약");
  lines.push(`- 파일 ${sum.fileCount}개, +${sum.additions} / -${sum.deletions} (총 ${sum.churn}줄 변경)`);
  lines.push(`- 위험도: 높음 ${sum.riskCounts.high} · 보통 ${sum.riskCounts.medium} · 낮음 ${sum.riskCounts.low}`);
  lines.push(`- 테스트 변경: ${sum.hasTestChanges ? "있음" : "없음"}`);
  const prog = overallProgress(analysis, session);
  lines.push(`- 체크리스트: ${prog.done}/${prog.total} 완료`);
  lines.push("");

  lines.push("## 추천 검토 순서");
  analysis.order.forEach((idx, rank) => {
    const f = analysis.files[idx];
    const p = fileProgress(f, session);
    lines.push(`${rank + 1}. \`${f.path}\` — 위험도 ${labelOf(f.level)}(${f.score}) · +${f.additions} / -${f.deletions} · ${badgeText(f)} · 체크 ${p.done}/${p.total}`);
    const map = (session.checks && session.checks[f.path]) || {};
    for (const it of checklistFor(f)) {
      lines.push(`   - [${map[it.id] ? "x" : " "}] ${it.label}`);
    }
    const note = session.notes && session.notes[f.path];
    if (note && note.trim()) lines.push(`   - 메모: ${oneLine(note)}`);
  });
  lines.push("");

  lines.push("## 파일별 코멘트 초안");
  analysis.order.forEach((idx, rank) => {
    const f = analysis.files[idx];
    lines.push("");
    lines.push(`### ${rank + 1}. \`${f.path}\` — ${labelOf(f.level)} (${f.score}점)`);
    if (f.reasons.length) {
      lines.push(`사유: ${f.reasons.map((r) => `${r.label} ${r.points >= 0 ? "+" : ""}${r.points}`).join(", ")}`);
    }
    if (f.status !== "modified") {
      lines.push(`상태: ${{ added: "신규 파일", deleted: "삭제된 파일", renamed: "이름 변경" }[f.status] || f.status}`);
    }
    lines.push("");
    for (const prompt of commentPromptsFor(f)) lines.push(`- [ ] ${prompt}`);
    const note = session.notes && session.notes[f.path];
    if (note && note.trim()) {
      lines.push("");
      lines.push("작성자 메모:");
      lines.push("```");
      lines.push(note.trim());
      lines.push("```");
    }
  });
  lines.push("");
  lines.push("---");
  lines.push("디프 리뷰 레이더로 로컬에서 생성한 초안입니다. 실제 코멘트 전에 맥락을 확인하세요.");
  return lines.join("\n") + "\n";
}

function labelOf(level) {
  return { high: "높음", medium: "보통", low: "낮음" }[level] || level;
}

function oneLine(text) {
  return String(text).replace(/\s+/g, " ").trim();
}
