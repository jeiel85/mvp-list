// SVG grand-staff renderer. Keeps drawing concerns out of the app state.
import {
  STAFF,
  keySignatureSymbols,
  ledgerYs,
  noteName,
  noteY,
} from "./logic.js";

const NS = "http://www.w3.org/2000/svg";
const STAFF_LEFT = 16;
const STAFF_RIGHT = 324;
const NOTE_X = [128, 180, 232, 284];
const PREVIEW = NOTE_X.length;

function el(tag, attrs = {}) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    node.setAttribute(key, String(value));
  }
  return node;
}

function drawStaffLines(root) {
  const g = el("g", { stroke: "#7d8a82", "stroke-width": 1, "stroke-linecap": "round" });
  for (const y of [20, 30, 40, 50, 60, 80, 90, 100, 110, 120]) {
    g.appendChild(el("line", { x1: STAFF_LEFT, y1: y, x2: STAFF_RIGHT, y2: y }));
  }
  g.appendChild(el("line", { x1: STAFF_LEFT, y1: 20, x2: STAFF_LEFT, y2: 120 }));
  g.appendChild(el("line", { x1: STAFF_RIGHT, y1: 20, x2: STAFF_RIGHT, y2: 120 }));
  root.appendChild(g);
}

function drawClefs(root) {
  const style = {
    "font-family": "Georgia, 'Times New Roman', 'DejaVu Serif', serif",
    "font-style": "italic",
    "font-size": 38,
    fill: "#26312c",
    "text-anchor": "middle",
  };
  const treble = el("text", { x: 33, y: 63, ...style });
  treble.textContent = "G";
  root.appendChild(treble);

  const bass = el("text", { x: 33, y: 114, ...style });
  bass.textContent = "F";
  root.appendChild(bass);

  for (const y of [86, 94]) {
    root.appendChild(el("circle", { cx: 48, cy: y, r: 2.1, fill: "#26312c" }));
  }
}

function drawKeySignature(root, keyId) {
  for (const clef of ["treble", "bass"]) {
    const symbols = keySignatureSymbols(keyId, clef);
    symbols.forEach((entry, index) => {
      const node = el("text", {
        x: 58 + index * 9,
        y: entry.y + 5,
        "font-size": 17,
        fill: "#26312c",
        "text-anchor": "middle",
        "font-family": "'DejaVu Sans', system-ui, sans-serif",
      });
      node.textContent = entry.symbol;
      root.appendChild(node);
    });
  }
}

function drawLedger(root, note, x) {
  for (const y of ledgerYs(note)) {
    root.appendChild(
      el("line", {
        x1: x - 12,
        y1: y,
        x2: x + 12,
        y2: y,
        stroke: "#7d8a82",
        "stroke-width": 1.2,
      })
    );
  }
}

function drawNote(root, note, x, isCurrent, isFirst) {
  drawLedger(root, note, x);
  const y = noteY(note);
  const mid = note.clef === "bass" ? 100 : 40;
  const up = y >= mid;
  const color = isCurrent ? "#0f766e" : "#8d9992";

  if (isCurrent) {
    root.appendChild(
      el("circle", { cx: x, cy: y, r: 16, fill: "#d9efe9", opacity: 0.85 })
    );
  }

  const stemX = up ? x + 5.4 : x - 5.4;
  const stemEnd = up ? y - 31 : y + 31;
  root.appendChild(
    el("line", {
      x1: stemX,
      y1: y,
      x2: stemX,
      y2: stemEnd,
      stroke: color,
      "stroke-width": 1.7,
      "stroke-linecap": "round",
      opacity: isCurrent ? 1 : 0.65,
    })
  );

  const head = el("ellipse", {
    cx: x,
    cy: y,
    rx: 6.4,
    ry: 4.6,
    fill: color,
    transform: `rotate(-18 ${x} ${y})`,
    opacity: isCurrent || isFirst ? 1 : 0.62,
  });
  root.appendChild(head);
}

export function renderStaff(svg, { sequence, index, settings, mode }) {
  if (!svg) return;
  svg.replaceChildren();
  drawStaffLines(svg);
  drawClefs(svg);
  drawKeySignature(svg, settings.key);

  const notes = sequence.slice(index, index + PREVIEW);
  notes.forEach((note, offset) => {
    drawNote(svg, note, NOTE_X[offset], offset === 0 && mode === "running", offset === 0);
  });

  let label = "큰 오선보";
  if (mode === "running" && notes.length) {
    const upcoming = notes.slice(1, 3).map((n) => noteName(n));
    label += `. 지금 음 ${noteName(notes[0])}`;
    if (upcoming.length) label += `. 다음 음 ${upcoming.join(", ")}`;
  } else if (mode === "idle") {
    label += ". 연습을 시작하면 음이 표시됩니다";
  } else if (mode === "done") {
    label += ". 연습이 끝났습니다";
  }
  svg.setAttribute("aria-label", label);
}

export const STAFF_PREVIEW_COUNT = PREVIEW;
