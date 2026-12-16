// Deterministic diagram layout and self-contained SVG rendering.
// The generated SVG includes its own <style>, so exporting it works offline.

import { enabledEvents } from "./logic.js";

const R = 36;

function round(n) {
  return Math.round(n * 10) / 10;
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function textWidth(text, size) {
  return [...String(text)].length * size * 0.95 + 12;
}

/**
 * Lay out states in top-down BFS layers. Unreachable states get their own
 * final row. `opts.width` is the preferred pixel width; wide rows expand past
 * it so nodes stay readable and the container can scroll horizontally.
 */
export function layout(model, opts = {}) {
  const nodes = [];
  const edges = [];
  const states = model && model.states ? model.states : [];
  if (!states.length) return { width: 560, height: 300, radius: R, nodes, edges };

  const depth = new Map();
  const reachable = new Set();
  if (model.initial) {
    depth.set(model.initial, 0);
    reachable.add(model.initial);
    const queue = [model.initial];
    while (queue.length) {
      const current = queue.shift();
      for (const t of model.transitions) {
        if (t.from === current && !reachable.has(t.to)) {
          reachable.add(t.to);
          depth.set(t.to, depth.get(current) + 1);
          queue.push(t.to);
        }
      }
    }
  }

  let maxDepth = -1;
  for (const d of depth.values()) maxDepth = Math.max(maxDepth, d);
  const unreachableDepth = maxDepth + 1;

  const rows = new Map();
  for (const state of states) {
    const d = reachable.has(state.name) ? depth.get(state.name) : unreachableDepth;
    if (!rows.has(d)) rows.set(d, []);
    rows.get(d).push(state);
  }
  const rowKeys = [...rows.keys()].sort((a, b) => a - b);
  let maxCount = 1;
  for (const key of rowKeys) maxCount = Math.max(maxCount, rows.get(key).length);

  const preferred = Math.max(320, Number(opts.width) || 560);
  const minWidth = (maxCount - 1) * 120 + R * 2 + 80;
  const width = Math.max(preferred, minWidth);
  const top = 120;
  const rowGap = 160;
  const height = top + (rowKeys[rowKeys.length - 1] + 1) * rowGap - 40;
  const pos = new Map();

  for (const d of rowKeys) {
    const row = rows.get(d);
    const gap = Math.min(170, (width - 80 - R * 2) / Math.max(1, row.length - 1));
    const span = (row.length - 1) * gap;
    row.forEach((state, index) => {
      const x = width / 2 - span / 2 + index * gap;
      const y = top + d * rowGap + (d === unreachableDepth && maxDepth >= 0 ? 40 : 0);
      pos.set(state.name, { x, y });
      nodes.push({
        name: state.name,
        line: state.line,
        x,
        y,
        initial: state.name === model.initial,
        reachable: reachable.has(state.name),
      });
    });
  }

  const buckets = new Map();
  for (const t of model.transitions) {
    if (!pos.has(t.from) || !pos.has(t.to) || t.from === t.to) continue;
    const key = [t.from, t.to].sort().join("\u0000");
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(t);
  }

  for (const t of model.transitions) {
    if (!pos.has(t.from) || !pos.has(t.to)) continue;
    const a = pos.get(t.from);
    const b = pos.get(t.to);

    if (t.from === t.to) {
      const path = `M ${round(a.x - 22)} ${round(a.y - 28)} C ${round(a.x - 70)} ${round(a.y - 96)}, ${round(a.x + 70)} ${round(a.y - 96)}, ${round(a.x + 22)} ${round(a.y - 28)}`;
      edges.push({
        ...t, kind: "self", path,
        labelX: a.x, labelY: a.y - 96,
      });
      continue;
    }

    const bucket = buckets.get([t.from, t.to].sort().join("\u0000"));
    const index = bucket.indexOf(t);
    const n = bucket.length;
    let offset;
    if (n === 1) {
      offset = 32;
    } else {
      offset = (index - (n - 1) / 2) * 58;
      if (Math.abs(offset) < 1) offset = 20;
    }

    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const sx = a.x + (dx / len) * (R + 2);
    const sy = a.y + (dy / len) * (R + 2);
    const ex = b.x - (dx / len) * (R + 4);
    const ey = b.y - (dy / len) * (R + 4);
    const cx = (sx + ex) / 2 + nx * offset;
    const cy = (sy + ey) / 2 + ny * offset;
    const lx = 0.25 * sx + 0.5 * cx + 0.25 * ex;
    const ly = 0.25 * sy + 0.5 * cy + 0.25 * ey;

    edges.push({
      ...t,
      kind: "curve",
      path: `M ${round(sx)} ${round(sy)} Q ${round(cx)} ${round(cy)} ${round(ex)} ${round(ey)}`,
      labelX: lx,
      labelY: ly,
    });
  }

  return { width, height, radius: R, nodes, edges };
}

/**
 * Render a complete, standalone SVG string. `current` highlights the active
 * state and `enabled` (defaults to events enabled from current) highlights
 * transitions the user can take right now.
 */
export function buildSvg(model, opts = {}) {
  const geometry = layout(model, { width: opts.width });
  const current = opts.current || null;
  const enabled = opts.enabled || enabledEvents(model, current);
  const enabledSet = new Set(enabled.map((e) => e.event));

  const edgeMarkup = geometry.edges.map((edge) => {
    const active = edge.from === current && enabledSet.has(edge.event);
    const cls = active ? "edge active" : "edge";
    const marker = active ? "url(#arrow-active)" : "url(#arrow)";
    const label = escapeXml(edge.event);
    const w = textWidth(edge.event, 13);
    return (
      `<g class="${cls}">` +
      `<path d="${edge.path}" marker-end="${marker}"></path>` +
      `<rect class="label-bg" x="${round(edge.labelX - w / 2)}" y="${round(edge.labelY - 11)}" width="${round(w)}" height="22" rx="7"></rect>` +
      `<text class="label" x="${round(edge.labelX)}" y="${round(edge.labelY + 4)}">${label}</text>` +
      `</g>`
    );
  }).join("");

  const nodeMarkup = geometry.nodes.map((node) => {
    const isCurrent = node.name === current;
    const isNext = enabled.some((e) => e.to === node.name);
    const classes = ["node"];
    if (isCurrent) classes.push("current");
    if (node.initial) classes.push("initial");
    if (!node.reachable) classes.push("unreachable");
    if (isNext) classes.push("next");
    const label = escapeXml(node.name);
    const size = [...node.name].length > 11 ? 12 : 15;
    return (
      `<g class="${classes.join(" ")}" transform="translate(${round(node.x)} ${round(node.y)})">` +
      `<title>${label}${node.initial ? " (시작 상태)" : ""}</title>` +
      (node.initial ? `<circle class="initial-ring" r="${R + 6}"></circle>` : "") +
      `<circle class="node-circle" r="${R}"></circle>` +
      `<text class="node-label" font-size="${size}" y="5">${label}</text>` +
      `</g>`
    );
  }).join("");

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${round(geometry.width)}" height="${round(geometry.height)}" viewBox="0 0 ${round(geometry.width)} ${round(geometry.height)}" style="min-width:${round(geometry.width)}px" role="img" aria-label="상태 흐름 다이어그램">` +
    `<title>상태 흐름 다이어그램</title>` +
    `<defs>` +
    `<marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b"></path></marker>` +
    `<marker id="arrow-active" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#4338ca"></path></marker>` +
    `</defs>` +
    `<style>` +
    `.bg{fill:#f8fafc}.edge path{fill:none;stroke:#64748b;stroke-width:1.6;stroke-linecap:round}` +
    `.edge.active path{stroke:#4338ca;stroke-width:3}` +
    `.label-bg{fill:#f8fafc;stroke:#e2e8f0;stroke-width:1}` +
    `.label{font:13px system-ui,sans-serif;fill:#475569;text-anchor:middle}` +
    `.edge.active .label{fill:#3730a3;font-weight:700}` +
    `.node-circle{fill:#ffffff;stroke:#cbd5e1;stroke-width:2}` +
    `.initial-ring{fill:none;stroke:#94a3b8;stroke-width:1.5;stroke-dasharray:4 4}` +
    `.node-label{font:600 15px system-ui,sans-serif;fill:#0f172a;text-anchor:middle}` +
    `.node.next .node-circle{stroke:#6366f1}` +
    `.node.current .node-circle{fill:#eef2ff;stroke:#4338ca;stroke-width:4}` +
    `.node.unreachable .node-circle{stroke-dasharray:5 4;fill:#f1f5f9}` +
    `.node.unreachable .node-label{fill:#94a3b8}` +
    `</style>` +
    `<rect class="bg" x="0" y="0" width="${round(geometry.width)}" height="${round(geometry.height)}"></rect>` +
    edgeMarkup +
    nodeMarkup +
    `</svg>`
  );
}
