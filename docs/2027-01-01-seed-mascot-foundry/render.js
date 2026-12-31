// Pure pixel-art grid builder and RGBA renderer. No DOM, no canvas needed.
import { hexToRgb, normalizeHex } from "./logic.js";

export const GRID = 16;
export const IDLE_FRAMES = 4;
export const BOB = [0, -1, -1, 0];
export const BLINK = [false, false, true, false];

const HEADS = [
  [[3, 5, 10], [4, 4, 11], [5, 4, 11], [6, 4, 11], [7, 4, 11], [8, 5, 10]],
  [[4, 5, 10], [5, 3, 12], [6, 3, 12], [7, 3, 12], [8, 4, 11]],
  [[3, 7, 8], [4, 6, 9], [5, 5, 10], [6, 4, 11], [7, 4, 11], [8, 5, 10]],
  [[3, 4, 11], [4, 4, 11], [5, 4, 11], [6, 4, 11], [7, 4, 11], [8, 4, 11]],
  [[2, 6, 9], [3, 5, 10], [4, 5, 10], [5, 5, 10], [6, 5, 10], [7, 5, 10], [8, 6, 9]],
];

const BODIES = [
  [[8, 5, 10], [9, 4, 11], [10, 4, 11], [11, 4, 11], [12, 4, 11], [13, 5, 10], [14, 6, 9]],
  [[9, 5, 10], [10, 4, 11], [11, 4, 11], [12, 4, 11], [13, 4, 11], [14, 5, 10]],
  [[8, 5, 10], [9, 5, 10], [10, 5, 10], [11, 5, 10], [12, 5, 10], [13, 5, 10], [14, 6, 9]],
  [[9, 6, 9], [10, 5, 10], [11, 4, 11], [12, 4, 11], [13, 3, 12], [14, 3, 12]],
  [[9, 5, 10], [10, 5, 10], [11, 5, 10], [12, 5, 10], [13, 5, 10], [14, 6, 9]],
];

const EARS = {
  0: [],
  1: [[5, 1, "e"], [5, 2, "a"], [4, 2, "e"], [6, 2, "e"], [10, 1, "e"], [10, 2, "a"], [9, 2, "e"], [11, 2, "e"]],
  2: [[4, 1, "e"], [4, 2, "e"], [5, 2, "e"], [11, 1, "e"], [11, 2, "e"], [10, 2, "e"]],
  3: [[5, 1, "a"], [6, 1, "a"], [6, 2, "e"], [9, 1, "a"], [10, 1, "a"], [9, 2, "e"]],
  4: [[3, 2, "e"], [3, 3, "a"], [3, 4, "e"], [4, 4, "e"], [12, 2, "e"], [12, 3, "a"], [12, 4, "e"], [11, 4, "e"]],
};

function makeGrid() {
  return Array.from({ length: GRID }, () => new Array(GRID).fill(0));
}

function put(g, x, y, key) {
  if (x >= 0 && x < GRID && y >= 0 && y < GRID) g[y][x] = key;
}

function rect(g, x0, y0, x1, y1, key) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) put(g, x, y, key);
  }
}

function paintRows(g, rows, key, oy) {
  for (const [y, x0, x1] of rows) rect(g, x0, y + oy, x1, y + oy, key);
}

function putOnHead(g, x, y, key) {
  if (y >= 0 && y < GRID && x >= 0 && x < GRID && g[y][x] === "b") g[y][x] = key;
}

function drawEars(g, variant, oy) {
  for (const [x, y, key] of EARS[variant] || EARS[0]) put(g, x, y + oy, key);
}

function drawBodyAccent(g, variant, oy) {
  if (variant === 0) {
    rect(g, 6, 11 + oy, 9, 13 + oy, "a");
  } else if (variant === 1) {
    for (const [x, y] of [[5, 10], [6, 10], [10, 11], [5, 13], [6, 13], [9, 13], [10, 12]]) {
      put(g, x, y + oy, "a");
    }
  } else if (variant === 2) {
    rect(g, 5, 10 + oy, 10, 10 + oy, "a");
    rect(g, 5, 12 + oy, 10, 12 + oy, "a");
  } else if (variant === 3) {
    rect(g, 3, 14 + oy, 12, 14 + oy, "a");
    put(g, 7, 10 + oy, "a");
    put(g, 8, 10 + oy, "a");
  } else if (variant === 4) {
    rect(g, 6, 11 + oy, 9, 12 + oy, "a");
  }
}

function drawEyes(g, style, blink, oy) {
  const putEye = (x, y, key) => putOnHead(g, x, y + oy, key);
  if (blink || style === 2) {
    for (const x of [5, 6, 9, 10]) putEye(x, 6, "d");
    if (style === 2 && !blink) {
      putEye(5, 5, "k");
      putEye(9, 5, "k");
    }
    return;
  }
  if (style === 0) {
    putEye(6, 5, "k");
    putEye(9, 5, "k");
  } else if (style === 1) {
    for (const [x0, y0] of [[5, 5], [9, 5]]) {
      putEye(x0, y0, "w");
      putEye(x0 + 1, y0, "k");
      putEye(x0, y0 + 1, "k");
      putEye(x0 + 1, y0 + 1, "k");
    }
  } else if (style === 3) {
    for (const [x0, y0] of [[5, 5], [9, 5]]) {
      putEye(x0, y0, "k");
      putEye(x0 + 1, y0, "w");
      putEye(x0, y0 + 1, "w");
      putEye(x0 + 1, y0 + 1, "k");
    }
  } else if (style === 4) {
    for (let x = 3; x <= 12; x++) putEye(x, 5, "k");
    const y = 5 + oy;
    for (const x of [5, 6, 9, 10]) {
      if (y >= 0 && y < GRID && g[y][x] === "k") g[y][x] = "w";
    }
  }
}

function addOutline(g) {
  const filled = (x, y) =>
    x >= 0 && x < GRID && y >= 0 && y < GRID && g[y][x] !== 0;
  const add = [];
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      if (g[y][x] !== 0) continue;
      if (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1)) {
        add.push([x, y]);
      }
    }
  }
  for (const [x, y] of add) g[y][x] = "d";
}

export function buildGrid({ parts, frame = 0 }) {
  const f = ((Math.trunc(frame) % IDLE_FRAMES) + IDLE_FRAMES) % IDLE_FRAMES;
  const oy = BOB[f];
  const g = makeGrid();
  const head = parts?.head ?? 0;
  const eyes = parts?.eyes ?? 0;
  const ears = parts?.ears ?? 0;
  const body = parts?.body ?? 0;

  drawEars(g, ears, oy);
  paintRows(g, BODIES[body] || BODIES[0], "b", oy);
  drawBodyAccent(g, body, oy);
  paintRows(g, HEADS[head] || HEADS[0], "b", oy);
  drawEyes(g, eyes, BLINK[f], oy);
  putOnHead(g, 7, 7 + oy, "d");
  putOnHead(g, 8, 7 + oy, "d");
  putOnHead(g, 4, 6 + oy, "a");
  putOnHead(g, 11, 6 + oy, "a");
  addOutline(g);
  return g;
}

const KEY_INDEX = { b: 0, a: 1, k: 2, e: 3, d: 4 };

function paletteRgb(palette) {
  const fallback = ["#7cc6a4", "#f2d16b", "#1f2430", "#e58f65", "#2b2f3a"];
  return fallback.map((def, i) => hexToRgb(normalizeHex(palette?.[i], def)));
}

export function renderPixels(state, frame = 0) {
  const grid = buildGrid({ parts: state.parts, frame });
  const rgb = paletteRgb(state.palette);
  const data = new Uint8ClampedArray(GRID * GRID * 4);
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const key = grid[y][x];
      const i = (y * GRID + x) * 4;
      if (key === "w") {
        data[i] = 255;
        data[i + 1] = 255;
        data[i + 2] = 255;
        data[i + 3] = 255;
      } else if (KEY_INDEX[key] !== undefined) {
        const c = rgb[KEY_INDEX[key]];
        data[i] = c[0];
        data[i + 1] = c[1];
        data[i + 2] = c[2];
        data[i + 3] = 255;
      }
    }
  }
  return data;
}

export function renderSpriteSheet(state) {
  const width = GRID * IDLE_FRAMES;
  const height = GRID;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let f = 0; f < IDLE_FRAMES; f++) {
    const frame = renderPixels(state, f);
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        const src = (y * GRID + x) * 4;
        const dst = (y * width + (f * GRID + x)) * 4;
        data[dst] = frame[src];
        data[dst + 1] = frame[src + 1];
        data[dst + 2] = frame[src + 2];
        data[dst + 3] = frame[src + 3];
      }
    }
  }
  return { width, height, data };
}
