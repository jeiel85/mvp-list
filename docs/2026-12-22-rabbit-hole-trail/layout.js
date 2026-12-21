export const MAP_WIDTH = 380;
const TOP = 34;
const ROW_HEIGHT = 94;
const BASE_X = 26;
const INDENT = 14;
const MAX_INDENT_DEPTH = 5;

export function wrapText(value, maxChars, maxLines = 2) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!text) return { lines: [], truncated: false };
  const limit = Math.max(1, Math.trunc(maxChars));
  const lines = [];
  let index = 0;
  let truncated = false;
  while (index < text.length) {
    while (index < text.length && text[index] === " ") index += 1;
    if (index >= text.length) break;
    let end = Math.min(text.length, index + limit);
    if (end < text.length) {
      const latin = /[A-Za-z0-9]/;
      if (latin.test(text[end]) && latin.test(text[end - 1])) {
        let back = end;
        while (back > index && latin.test(text[back - 1])) back -= 1;
        if (back > index) end = back;
      }
    }
    const segment = text.slice(index, end).trimEnd();
    index = end;
    while (index < text.length && text[index] === " ") index += 1;
    if (lines.length >= maxLines) {
      truncated = true;
      break;
    }
    lines.push(segment);
    if (lines.length >= maxLines && index < text.length) {
      truncated = true;
      break;
    }
  }
  if (truncated && lines.length) {
    lines[lines.length - 1] = lines[lines.length - 1].replace(/[\s.,;:!?]+$/, "") + "…";
  }
  return { lines: lines.slice(0, maxLines), truncated };
}

function depthOf(findings, id) {
  const byId = new Map(findings.map((f) => [f.id, f]));
  let depth = 0;
  let cursor = byId.get(id)?.parentId ?? null;
  let guard = 0;
  while (cursor && guard++ < findings.length + 1) {
    depth += 1;
    cursor = byId.get(cursor)?.parentId ?? null;
  }
  return Math.min(depth, MAX_INDENT_DEPTH);
}

export function layoutTrail(trail) {
  const findings = trail?.findings ?? [];
  const nodes = findings.map((finding, index) => {
    const depth = depthOf(findings, finding.id);
    const x = BASE_X + depth * INDENT;
    const y = TOP + index * ROW_HEIGHT;
    const available = MAP_WIDTH - (x + 22) - 12;
    const title = wrapText(finding.title, Math.max(12, Math.floor(available / 18)), 2);
    const note = wrapText(finding.note, Math.max(12, Math.floor(available / 15.5)), 1);
    return { id: finding.id, index, depth, x, y, finding, title, note };
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges = [];
  for (const node of nodes) {
    const parent = node.finding.parentId ? byId.get(node.finding.parentId) : null;
    if (parent) {
      edges.push({
        id: `${parent.id}->${node.id}`,
        x1: parent.x,
        y1: parent.y,
        x2: node.x,
        y2: node.y,
      });
    }
  }
  const height = Math.max(180, TOP + findings.length * ROW_HEIGHT + 18);
  return { width: MAP_WIDTH, height, top: TOP, rowHeight: ROW_HEIGHT, nodes, edges };
}

export function indexAtY(layout, y) {
  const count = layout.nodes.length;
  if (!count) return 0;
  const raw = Math.round((y - layout.top) / layout.rowHeight);
  return Math.max(0, Math.min(count - 1, raw));
}

export function edgePath(edge) {
  const { x1, y1, x2, y2 } = edge;
  if (x1 === x2) return `M ${x1} ${y1} L ${x2} ${y2}`;
  const bend = Math.min(34, Math.abs(y2 - y1) / 2);
  return `M ${x1} ${y1} C ${x1} ${y1 + bend}, ${x2} ${y2 - bend}, ${x2} ${y2}`;
}
