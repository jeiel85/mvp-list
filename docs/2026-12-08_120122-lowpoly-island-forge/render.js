import {
  GRID, THEMES, terrainColor, shadeHex, projectVertex,
} from "./logic.js";

const LIGHT = (() => {
  const x = -0.45;
  const y = 0.82;
  const z = -0.34;
  const len = Math.hypot(x, y, z);
  return { x: x / len, y: y / len, z: z / len };
})();

function faceBrightness(a, b, c) {
  const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
  const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len; ny /= len; nz /= len;
  if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
  const dot = nx * LIGHT.x + ny * LIGHT.y + nz * LIGHT.z;
  return 0.68 + 0.46 * Math.max(0, dot);
}

function drawBase(ctx, theme, world, projected, view, n) {
  const bottomY = -2.4;
  const pairs = [];
  for (let i = 0; i < n - 1; i++) {
    pairs.push([i, i + 1]);
    pairs.push([(n - 1) * n + i, (n - 1) * n + i + 1]);
    pairs.push([i * n, (i + 1) * n]);
    pairs.push([i * n + n - 1, (i + 1) * n + n - 1]);
  }
  for (const [a, b] of pairs) {
    const pa = projected[a];
    const pb = projected[b];
    const qa = projectVertex(world[a].x, bottomY, world[a].z, view);
    const qb = projectVertex(world[b].x, bottomY, world[b].z, view);
    const tone = 0.74 + ((a + b) % 5) * 0.035;
    const fill = shadeHex(theme.deep, tone);
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.lineTo(qb.x, qb.y);
    ctx.lineTo(qa.x, qa.y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = shadeHex(fill, 0.9);
    ctx.lineWidth = 0.55;
    ctx.stroke();
  }
}

function drawSky(ctx, width, height, theme) {
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, theme.sky);
  grad.addColorStop(0.62, theme.skyDeep);
  grad.addColorStop(1, shadeHex(theme.skyDeep, 0.82));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  ctx.globalAlpha = 0.5;
  ctx.fillStyle = theme.peak;
  ctx.beginPath();
  ctx.arc(width * 0.82, height * 0.15, Math.max(12, width * 0.055), 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

export function renderScene(canvas, state) {
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pixelWidth = Math.round(width * dpr);
  const pixelHeight = Math.round(height * dpr);

  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }

  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  const theme = THEMES[state.theme] || THEMES.jungle;
  drawSky(ctx, width, height, theme);

  const n = GRID;
  const zoom = Math.min(2.5, Math.max(0.4, state.zoom || 1));
  const baseScale = Math.min(width / 33, height / 26);
  const scale = baseScale * zoom;
  const heightScale = 9;
  const view = {
    cx: width / 2,
    cy: height * 0.54,
    angle: state.angle,
    scale,
    tilt: 0.56,
    heightScale: 1,
  };

  const world = new Array(n * n);
  const projected = new Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const x = i - (n - 1) / 2;
      const z = j - (n - 1) / 2;
      const y = state.heights[k] * heightScale;
      world[k] = { x, y, z };
      projected[k] = projectVertex(x, y, z, view);
    }
  }

  drawBase(ctx, theme, world, projected, view, n);

  const faces = [];
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i;
      const b = j * n + i + 1;
      const c = (j + 1) * n + i;
      const d = (j + 1) * n + i + 1;
      faces.push([a, b, c]);
      faces.push([b, d, c]);
    }
  }

  const avgHeight = (face) => (state.heights[face[0]] + state.heights[face[1]] + state.heights[face[2]]) / 3;
  faces.sort((f1, f2) => {
    const d1 = (projected[f1[0]].depth + projected[f1[1]].depth + projected[f1[2]].depth) / 3;
    const d2 = (projected[f2[0]].depth + projected[f2[1]].depth + projected[f2[2]].depth) / 3;
    return d1 - d2;
  });

  const water = state.water;
  for (const face of faces) {
    const [a, b, c] = face;
    const level = avgHeight(face);
    const baseColor = terrainColor(state.theme, level, water);
    let brightness = faceBrightness(world[a], world[b], world[c]);
    if (level < water) brightness = 0.9 + (brightness - 0.9) * 0.55;
    const color = shadeHex(baseColor, brightness);
    const p1 = projected[a];
    const p2 = projected[b];
    const p3 = projected[c];

    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = shadeHex(color, 0.93);
    ctx.lineWidth = 0.55;
    ctx.stroke();
  }

  const highlight = state.hoverIndex >= 0 ? state.hoverIndex : -1;
  if (highlight >= 0 && projected[highlight]) {
    const p = projected[highlight];
    ctx.beginPath();
    ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 253, 246, 0.72)";
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#23342a";
    ctx.stroke();
  }

  if (state.showCursor && projected[state.cursorIndex]) {
    const p = projected[state.cursorIndex];
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = "#fffdf6";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  return { vertices: projected, view, width, height };
}
