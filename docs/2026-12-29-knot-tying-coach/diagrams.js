export const DIAGRAMS = {
  overhand: {
    decor: [],
    shapes: [
      { d: "M18 158 C80 158 125 156 165 150", tone: "a" },
      { d: "M165 150 C205 140 228 86 192 58 C156 32 108 55 108 95 C108 128 146 148 187 134", tone: "a" },
      { d: "M187 134 C228 121 258 110 302 100", tone: "a" },
    ],
    steps: [
      { show: [0], focus: { x: 120, y: 152, r: 46 } },
      { show: [0, 1], focus: { x: 160, y: 105, r: 62 } },
      { show: [0, 1, 2], focus: { x: 175, y: 135, r: 40 } },
      { show: [0, 1, 2], focus: { x: 150, y: 104, r: 52 } },
    ],
  },
  figure8: {
    decor: [],
    shapes: [
      { d: "M18 108 C70 108 112 108 152 108", tone: "a" },
      { d: "M152 108 C192 108 238 96 238 68 C238 40 196 38 182 62 C166 90 194 116 224 134 C254 152 250 182 214 182 C178 182 152 154 152 132 C152 112 178 100 210 102 C250 104 276 108 302 112", tone: "a" },
    ],
    steps: [
      { show: [0], focus: { x: 120, y: 108, r: 50 } },
      { show: [0, 1], focus: { x: 208, y: 76, r: 56 } },
      { show: [0, 1], focus: { x: 212, y: 156, r: 54 } },
      { show: [0, 1], focus: { x: 192, y: 112, r: 74 } },
    ],
  },
  bowline: {
    decor: [],
    shapes: [
      { d: "M18 176 C78 172 108 162 130 142", tone: "a" },
      { d: "M130 142 C146 112 178 58 222 44 C262 32 290 68 272 104 C252 144 202 158 164 142 C146 134 130 124 122 114", tone: "a" },
      { d: "M122 114 C110 102 112 86 126 82 C142 78 154 94 150 112 C146 130 140 148 162 158", tone: "a" },
      { d: "M162 158 C186 168 214 162 232 150", tone: "a" },
    ],
    steps: [
      { show: [0], focus: { x: 150, y: 120, r: 70 } },
      { show: [0, 1], focus: { x: 215, y: 100, r: 62 } },
      { show: [0, 1, 2], focus: { x: 135, y: 100, r: 40 } },
      { show: [0, 1, 2, 3], focus: { x: 162, y: 146, r: 44 } },
    ],
  },
  figure8loop: {
    decor: [],
    shapes: [
      { d: "M18 124 C72 124 118 124 158 124", tone: "a" },
      { d: "M158 124 C202 124 240 108 240 78 C240 48 198 44 184 68 C168 94 198 122 228 140 C258 158 252 182 216 182 C180 182 156 160 156 140 C156 120 180 108 210 112", tone: "a" },
      { d: "M62 124 C28 130 14 100 30 76 C48 50 88 56 98 84 C106 108 88 128 64 124 C46 120 42 100 56 92", tone: "a" },
    ],
    steps: [
      { show: [0], focus: { x: 120, y: 124, r: 48 } },
      { show: [0, 1], focus: { x: 212, y: 100, r: 62 } },
      { show: [0, 1, 2], focus: { x: 62, y: 92, r: 54 } },
      { show: [0, 1, 2], focus: { x: 160, y: 120, r: 80 } },
    ],
  },
  butterfly: {
    decor: [],
    shapes: [
      { d: "M18 146 C70 146 108 146 146 146", tone: "a" },
      { d: "M146 146 C124 146 92 120 100 92 C108 66 146 68 150 96 C154 122 140 140 166 150 C204 164 252 152 302 146", tone: "a" },
      { d: "M170 148 C196 142 228 116 218 86 C208 58 170 58 164 86 C158 114 174 134 200 144 C232 156 266 150 302 144", tone: "a" },
    ],
    steps: [
      { show: [0], focus: { x: 120, y: 146, r: 52 } },
      { show: [0, 1], focus: { x: 110, y: 96, r: 50 } },
      { show: [0, 1, 2], focus: { x: 218, y: 86, r: 54 } },
      { show: [0, 1, 2], focus: { x: 166, y: 118, r: 74 } },
    ],
  },
  square: {
    decor: [],
    shapes: [
      { d: "M18 84 C80 84 140 84 190 98 C232 110 240 144 208 158 C176 172 142 152 152 126 C162 100 204 96 244 106 C276 114 292 128 302 142", tone: "a" },
      { d: "M302 72 C240 72 184 72 142 86 C102 100 96 134 128 148 C160 162 194 142 184 116 C174 90 132 86 92 96 C62 104 38 118 18 132", tone: "b" },
    ],
    steps: [
      { show: [0, 1], focus: { x: 160, y: 112, r: 80 } },
      { show: [0, 1], focus: { x: 88, y: 100, r: 52 } },
      { show: [0, 1], focus: { x: 240, y: 112, r: 52 } },
      { show: [0, 1], focus: { x: 160, y: 120, r: 56 } },
    ],
  },
  sheetbend: {
    decor: [],
    shapes: [
      { d: "M50 34 C66 96 104 152 162 152 C220 152 258 100 274 34", tone: "a" },
      { d: "M18 112 C74 112 116 126 142 152", tone: "b" },
      { d: "M142 152 C166 176 204 172 218 150 C230 130 208 112 190 124", tone: "b" },
      { d: "M190 124 C172 138 188 160 224 158 C256 156 280 132 302 112", tone: "b" },
    ],
    steps: [
      { show: [0], focus: { x: 162, y: 110, r: 62 } },
      { show: [0, 1], focus: { x: 140, y: 122, r: 58 } },
      { show: [0, 1, 2], focus: { x: 200, y: 140, r: 46 } },
      { show: [0, 1, 2, 3], focus: { x: 190, y: 142, r: 48 } },
    ],
  },
  fishermans: {
    decor: [],
    shapes: [
      { d: "M18 84 C70 84 116 84 150 88 C180 92 198 74 186 56 C172 38 142 48 146 72 C150 96 174 108 196 104", tone: "a" },
      { d: "M302 116 C250 116 204 116 170 112 C140 108 122 126 134 144 C148 162 178 152 174 128 C170 104 146 92 124 96", tone: "b" },
      { d: "M196 104 C218 100 240 104 258 112", tone: "a" },
      { d: "M124 96 C102 100 80 96 62 88", tone: "b" },
    ],
    steps: [
      { show: [0], focus: { x: 120, y: 88, r: 56 } },
      { show: [0, 1], focus: { x: 210, y: 112, r: 56 } },
      { show: [0, 1, 2], focus: { x: 172, y: 88, r: 48 } },
      { show: [0, 1, 2, 3], focus: { x: 158, y: 104, r: 58 } },
    ],
  },
  clove: {
    decor: ['<rect x="124" y="28" width="76" height="146" rx="10" class="rope-fill" />'],
    shapes: [
      { d: "M18 86 C66 86 100 86 122 94", tone: "a" },
      { d: "M122 94 C154 106 204 124 208 102 C212 82 180 72 152 90", tone: "a" },
      { d: "M152 90 C130 104 120 122 132 138 C144 152 180 150 200 134 C214 122 214 106 202 98", tone: "a" },
      { d: "M202 98 C186 92 164 98 150 112", tone: "a" },
    ],
    steps: [
      { show: [0], focus: { x: 110, y: 90, r: 40 } },
      { show: [0, 1], focus: { x: 165, y: 105, r: 52 } },
      { show: [0, 1, 2], focus: { x: 165, y: 125, r: 52 } },
      { show: [0, 1, 2, 3], focus: { x: 170, y: 100, r: 38 } },
    ],
  },
  roundturn: {
    decor: ['<circle cx="196" cy="100" r="42" fill="none" stroke="#b3a68f" stroke-width="11" />'],
    shapes: [
      { d: "M18 162 C76 150 110 132 146 104", tone: "a" },
      { d: "M146 104 C162 76 198 58 224 74 C252 92 252 132 224 148 C196 164 160 152 142 124", tone: "a" },
      { d: "M142 124 C136 148 154 168 182 172 C208 176 230 162 236 142 C240 126 224 116 208 124 C192 132 190 150 206 158", tone: "a" },
      { d: "M206 158 C224 156 240 168 230 180 C220 192 200 186 202 172 C204 162 222 160 242 164 C266 168 284 166 302 162", tone: "a" },
    ],
    steps: [
      { show: [0], focus: { x: 100, y: 132, r: 44 } },
      { show: [0, 1], focus: { x: 196, y: 104, r: 64 } },
      { show: [0, 1, 2], focus: { x: 190, y: 158, r: 44 } },
      { show: [0, 1, 2, 3], focus: { x: 220, y: 168, r: 48 } },
    ],
  },
  tautline: {
    decor: ['<circle cx="76" cy="56" r="24" class="rope-fill" />'],
    shapes: [
      { d: "M76 80 C78 116 88 148 108 170", tone: "a" },
      { d: "M18 184 C52 180 82 176 100 168 C124 158 134 130 122 102 C112 78 82 62 60 72 C40 82 44 108 66 114 C90 120 112 100 122 78 C128 64 122 50 112 42", tone: "a" },
      { d: "M100 152 C122 142 142 158 128 174 C116 188 96 176 106 162 C116 148 140 148 158 164 C172 176 190 176 214 168 C240 160 272 166 302 160", tone: "a" },
    ],
    steps: [
      { show: [0], focus: { x: 90, y: 120, r: 46 } },
      { show: [0, 1], focus: { x: 90, y: 80, r: 70 } },
      { show: [0, 1, 2], focus: { x: 128, y: 166, r: 46 } },
      { show: [0, 1, 2], focus: { x: 140, y: 160, r: 56 } },
    ],
  },
  cleat: {
    decor: ['<path d="M104 82 H216 M140 82 V116 M180 82 V116 M96 116 H224" fill="none" stroke="#b3a68f" stroke-width="12" stroke-linecap="round" />'],
    shapes: [
      { d: "M18 158 C78 154 128 142 170 118", tone: "a" },
      { d: "M170 118 C194 112 214 92 190 78 C166 64 130 72 116 90", tone: "a" },
      { d: "M116 90 C104 104 112 122 138 124 C170 126 206 106 222 86 C234 70 220 58 202 64 C182 70 176 90 190 104 C204 118 232 120 256 110", tone: "a" },
      { d: "M256 110 C272 102 286 108 294 118", tone: "a" },
    ],
    steps: [
      { show: [0], focus: { x: 110, y: 146, r: 44 } },
      { show: [0, 1], focus: { x: 180, y: 92, r: 50 } },
      { show: [0, 1, 2], focus: { x: 170, y: 96, r: 68 } },
      { show: [0, 1, 2, 3], focus: { x: 262, y: 110, r: 38 } },
    ],
  },
};

const TONES = { a: "rope-a", b: "rope-b" };

function escapeAttr(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function renderKnotSvg(knotId, stepIndex, options = {}) {
  const diagram = DIAGRAMS[knotId];
  if (!diagram) return "";
  const last = diagram.steps.length - 1;
  const index = Math.max(0, Math.min(last, Number(stepIndex) || 0));
  const step = diagram.steps[index];
  const previous = index > 0 ? diagram.steps[index - 1].show : [];
  const animate = options.animate !== false;

  const paths = step.show
    .map((shapeIndex, order) => {
      const shape = diagram.shapes[shapeIndex];
      if (!shape) return "";
      const isNew = animate && !previous.includes(shapeIndex);
      const tone = TONES[shape.tone] || TONES.a;
      return `<path class="rope-line ${tone}${isNew ? " rope-new" : ""}" d="${shape.d}" pathLength="1" data-shape="${shapeIndex}${order}"></path>`;
    })
    .join("");

  const focus = step.focus
    ? `<circle class="focus-ring" cx="${step.focus.x}" cy="${step.focus.y}" r="${step.focus.r}"></circle>`
    : "";
  const label = escapeAttr(options.label || "매듭 묶는 단계 그림");
  const extraClass = options.className ? ` ${options.className}` : "";

  return `<svg class="diagram-svg${extraClass}" viewBox="0 0 320 200" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg">${diagram.decor.join("")}${paths}${focus}</svg>`;
}

export function stepCountFor(knotId) {
  const diagram = DIAGRAMS[knotId];
  return diagram ? diagram.steps.length : 0;
}
