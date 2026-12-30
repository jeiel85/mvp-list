import { scanUnicode, UNICODE_INFO } from './unicode.js';
import {
  findComments,
  findHiddenElements,
  findUrls,
  findTagRanges,
  findUrlLikeRanges,
  CONTENT_INFO,
} from './html-scan.js';
import { findInstructionSpans, INSTRUCTION_INFO } from './instructions.js';
import { getSamples } from './samples.js';

export { getSamples };

export const MAX_INPUT = 300000;
export const HISTORY_KEY = 'hidden-lens-history-v1';
export const HISTORY_LIMIT = 6;
export const HISTORY_TEXT_LIMIT = 15000;

const SEVERITY_RANK = { high: 3, medium: 2, low: 1 };
const GROUP_ORDER = { unicode: 0, html: 1, url: 2, instruction: 3 };

function worstSeverity(items, fallback) {
  let worst = fallback || 'low';
  for (const it of items) {
    if (it.severity && SEVERITY_RANK[it.severity] > SEVERITY_RANK[worst]) worst = it.severity;
  }
  return worst;
}

function addFinding(findings, code, group, info, items) {
  if (!items.length) return;
  findings.push({
    code,
    group,
    severity: worstSeverity(items, info.severity),
    title: info.title,
    explanation: info.explanation,
    removable: true,
    items,
    count: items.length,
  });
}

export function analyze(input) {
  const text = typeof input === 'string' ? input : '';
  if (!text) return [];
  const findings = [];

  const unicodeByCode = new Map();
  for (const it of scanUnicode(text)) {
    if (!unicodeByCode.has(it.code)) unicodeByCode.set(it.code, []);
    unicodeByCode.get(it.code).push({
      start: it.start,
      end: it.end,
      preview: it.preview,
    });
  }
  for (const [code, items] of unicodeByCode) {
    addFinding(findings, code, 'unicode', UNICODE_INFO[code], items);
  }

  const comments = findComments(text);
  const hidden = findHiddenElements(text, comments);
  const excluded = [...comments, ...hidden];

  addFinding(
    findings,
    'html-hidden',
    'html',
    CONTENT_INFO['html-hidden'],
    hidden.map((h) => ({
      start: h.start,
      end: h.end,
      preview: h.preview,
      detail: `${h.tag} 요소 · ${h.reason}`,
    })),
  );
  addFinding(
    findings,
    'html-comment',
    'html',
    CONTENT_INFO['html-comment'],
    comments.map((c) => ({ start: c.start, end: c.end, preview: c.preview })),
  );

  const urls = findUrls(text, excluded).map((u) => ({
    start: u.start,
    end: u.end,
    preview: u.preview,
    detail: u.reason,
    replace: u.replace,
  }));
  addFinding(findings, 'suspicious-url', 'url', CONTENT_INFO['suspicious-url'], urls);

  const instructionSkip = [
    ...excluded,
    ...findTagRanges(text),
    ...findUrlLikeRanges(text),
    ...urls.map((u) => ({ start: u.start, end: u.end })),
  ];
  const spans = findInstructionSpans(text, instructionSkip).map((s) => ({
    start: s.start,
    end: s.end,
    preview: s.preview,
    detail: s.label,
    severity: s.severity,
  }));
  addFinding(findings, 'instruction', 'instruction', INSTRUCTION_INFO, spans);

  findings.sort(
    (a, b) =>
      SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
      GROUP_ORDER[a.group] - GROUP_ORDER[b.group] ||
      a.code.localeCompare(b.code),
  );
  return findings;
}

export function assessRisk(findings = []) {
  const counts = { high: 0, medium: 0, low: 0 };
  let itemCount = 0;
  for (const f of findings) {
    counts[f.severity] = (counts[f.severity] || 0) + 1;
    itemCount += f.items ? f.items.length : 0;
  }
  let level = 'safe';
  let label = '안전';
  if (counts.high > 0) {
    level = 'danger';
    label = '위험';
  } else if (counts.medium > 0 || counts.low > 0) {
    level = 'caution';
    label = '주의';
  }
  return { level, label, counts, findingCount: findings.length, itemCount };
}

export function validateInput(text) {
  const value = typeof text === 'string' ? text : '';
  if (!value.trim()) {
    return { ok: false, error: '검사할 내용을 붙여넣거나 파일을 선택해 주세요.' };
  }
  if (value.length > MAX_INPUT) {
    const max = MAX_INPUT.toLocaleString('ko-KR');
    const cur = value.length.toLocaleString('ko-KR');
    return {
      ok: false,
      error: `내용이 너무 깁니다. 최대 ${max}자까지 검사할 수 있습니다. (현재 ${cur}자)`,
    };
  }
  return { ok: true, error: '' };
}

function validRange(r, len) {
  return r.start >= 0 && r.end <= len && r.end > r.start;
}

export function sanitize(text, findings = [], options = {}) {
  const source = typeof text === 'string' ? text : '';
  const removeInstructions = options.removeInstructions !== false;
  const deletions = [];
  const replacements = [];

  for (const f of findings) {
    if (!f || !f.removable) continue;
    if (f.group === 'instruction' && !removeInstructions) continue;
    for (const it of f.items || []) {
      if (!Number.isFinite(it.start) || !Number.isFinite(it.end)) continue;
      const entry = { start: it.start, end: it.end, finding: f, item: it };
      if (it.replace !== undefined) replacements.push(entry);
      else deletions.push(entry);
    }
  }

  const validDels = deletions.filter((d) => validRange(d, source.length));
  const validReps = replacements.filter((r) => validRange(r, source.length));

  const activeDels = validDels.filter((d, i) => {
    return !validDels.some((o, j) => {
      if (i === j || o.finding === d.finding) return false;
      const contains = o.start <= d.start && o.end >= d.end;
      if (!contains) return false;
      const larger = o.end - o.start > d.end - d.start;
      const equalButLater = o.end - o.start === d.end - d.start && j > i;
      return larger || equalButLater;
    });
  });

  const sortedDels = [...activeDels].sort((a, b) => a.start - b.start || a.end - b.end);
  const spans = [];
  for (const d of sortedDels) {
    const last = spans[spans.length - 1];
    if (last && d.start <= last.end) {
      if (d.end > last.end) last.end = d.end;
    } else {
      spans.push({ start: d.start, end: d.end });
    }
  }

  const activeReps = [];
  for (const r of validReps.sort((a, b) => a.start - b.start || b.end - a.end)) {
    if (spans.some((s) => r.start < s.end && s.start < r.end)) continue;
    if (activeReps.some((p) => r.start < p.end && p.start < r.end)) continue;
    activeReps.push(r);
  }

  const ops = [
    ...spans.map((s) => ({ start: s.start, end: s.end, text: '' })),
    ...activeReps.map((r) => ({ start: r.start, end: r.end, text: String(r.item.replace) })),
  ].sort((a, b) => b.start - a.start);

  let out = source;
  let removedChars = 0;
  for (const op of ops) {
    if (op.text === '') removedChars += [...source.slice(op.start, op.end)].length;
    out = out.slice(0, op.start) + op.text + out.slice(op.end);
  }

  const summary = new Map();
  const bump = (f) => {
    const prev = summary.get(f.code);
    if (prev) prev.count++;
    else {
      summary.set(f.code, {
        code: f.code,
        group: f.group,
        title: f.title,
        severity: f.severity,
        count: 1,
        replacement: f.group === 'url',
      });
    }
  };
  activeDels.forEach((d) => bump(d.finding));
  activeReps.forEach((r) => bump(r.finding));

  const applied = [...summary.values()].sort(
    (a, b) =>
      SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
      GROUP_ORDER[a.group] - GROUP_ORDER[b.group] ||
      b.count - a.count,
  );

  return {
    text: out,
    changed: out !== source,
    removedChars,
    replacedCount: activeReps.length,
    applied,
  };
}

const SEVERITY_KO = { high: '높음', medium: '보통', low: '낮음' };

export function buildReport({ findings = [], risk, sanitized, sourceLabel = '붙여넣은 텍스트', generatedAt = new Date() }) {
  const lines = [];
  lines.push('# 숨은 지시 돋보기 검사 보고서', '');
  lines.push(`- 생성 시각: ${generatedAt.toISOString()}`);
  lines.push(`- 검사 대상: ${sourceLabel}`);
  lines.push(`- 위험도: ${risk ? risk.label : '안전'}`);
  lines.push(`- 발견: ${findings.length}종 ${findings.reduce((n, f) => n + (f.items ? f.items.length : f.count || 0), 0)}건`);
  lines.push('', '## 발견 목록');
  if (!findings.length) {
    lines.push('', '탐지된 숨은 요소가 없습니다.');
  }
  for (const f of findings) {
    lines.push('', `### ${f.title} — ${SEVERITY_KO[f.severity] || f.severity} × ${f.count}`);
    lines.push(f.explanation);
    for (const it of (f.items || []).slice(0, 5)) {
      const preview = String(it.preview || '').replace(/`/g, "'").replace(/\s+/g, ' ').slice(0, 120);
      const detail = it.detail ? ` — ${it.detail}` : '';
      lines.push(`- \`${preview}\`${detail}`);
    }
    if (f.count > 5) lines.push(`- 외 ${f.count - 5}건`);
  }
  lines.push('', '## 정리 내역');
  if (sanitized && sanitized.applied && sanitized.applied.length) {
    for (const a of sanitized.applied) {
      lines.push(`- ${a.title}: ${a.count}개 ${a.replacement ? '치환' : '제거'}`);
    }
    lines.push(`- 삭제된 문자: ${sanitized.removedChars}자`);
  } else {
    lines.push('- 변경된 내용 없음');
  }
  lines.push('', '## 주의', '이 보고서에는 원문 전체가 포함되지 않습니다. 공유하기 전에 민감한 정보가 없는지 확인하세요.');
  return lines.join('\n');
}

export function buildHistoryEntry({ id, text, risk, source, label, now }) {
  const full = typeof text === 'string' ? text : '';
  return {
    id,
    ts: Number.isFinite(now) ? now : Date.now(),
    source: source || 'paste',
    label: label || '붙여넣은 텍스트',
    text: full.slice(0, HISTORY_TEXT_LIMIT),
    truncated: full.length > HISTORY_TEXT_LIMIT,
    level: risk ? risk.level : 'safe',
    riskLabel: risk ? risk.label : '안전',
    findingCount: risk ? risk.findingCount : 0,
    itemCount: risk ? risk.itemCount : 0,
  };
}

export function addHistoryEntry(entries, entry, limit = HISTORY_LIMIT) {
  const list = Array.isArray(entries)
    ? entries.filter((e) => e && typeof e.id === 'string' && e.id !== entry.id)
    : [];
  return [entry, ...list].slice(0, Math.max(0, limit));
}
