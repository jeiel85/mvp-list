// Canvas renderer for the tilted relief preview.
// Orthographic projection plus painter's-algorithm shading, no libraries.

import { clamp } from "./logic.js";

export const DEFAULT_CAMERA = Object.freeze({
  yaw: -0.55,
  elevation: 1.03,
  zoom: 1,
});

export const CAMERA_LIMITS = Object.freeze({
  minElevation: 0.32,
  maxElevation: 1.45,
  minZoom: 0.55,
  maxZoom: 2.2,
});

export function clampCamera(camera) {
  return {
    yaw: Number.isFinite(camera.yaw) ? camera.yaw : DEFAULT_CAMERA.yaw,
    elevation: clamp(
      Number.isFinite(camera.elevation) ? camera.elevation : DEFAULT_CAMERA.elevation,
      CAMERA_LIMITS.minElevation,
      CAMERA_LIMITS.maxElevation,
    ),
    zoom: clamp(
      Number.isFinite(camera.zoom) ? camera.zoom : DEFAULT_CAMERA.zoom,
      CAMERA_LIMITS.minZoom,
      CAMERA_LIMITS.maxZoom,
    ),
  };
}

function shadeColor(shade, tint = 1) {
  const base = [228, 214, 190];
  const cool = [186, 183, 178];
  const r = Math.round((base[0] * shade + cool[0] * (1 - shade) * 0.35) * tint);
  const g = Math.round((base[1] * shade + cool[1] * (1 - shade) * 0.35) * tint);
  const b = Math.round((base[2] * shade + cool[2] * (1 - shade) * 0.35) * tint);
  return `rgb(${clamp(r, 0, 255)},${clamp(g, 0, 255)},${clamp(b, 0, 255)})`;
}

export function drawPreview(canvas, mesh, rawCamera, options = {}) {
  const zScale = Number.isFinite(options.zScale) ? Math.max(1, options.zScale) : 2.4;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const camera = clampCamera(rawCamera);
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cw = Math.max(2, Math.round(rect.width * dpr));
  const ch = Math.max(2, Math.round(rect.height * dpr));
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  if (!mesh || mesh.triangleCount === 0) return;

  const { positions, indices } = mesh;
  const count = mesh.vertexCount;
  const cosY = Math.cos(camera.yaw);
  const sinY = Math.sin(camera.yaw);
  const cosE = Math.cos(camera.elevation);
  const sinE = Math.sin(camera.elevation);
  const cx = mesh.width / 2;
  const cy = mesh.height / 2;
  const cz = (mesh.baseThickness + mesh.maxHeight) / 2;

  const px = new Float32Array(count);
  const py = new Float32Array(count);
  const depth = new Float32Array(count);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let v = 0; v < count; v += 1) {
    const x = positions[v * 3] - cx;
    const y = positions[v * 3 + 1] - cy;
    const z = (positions[v * 3 + 2] - cz) * zScale;
    const x1 = x * cosY - y * sinY;
    const y1 = x * sinY + y * cosY;
    px[v] = x1;
    py[v] = -(y1 * sinE + z * cosE);
    depth[v] = y1 * cosE - z * sinE;
    if (px[v] < minX) minX = px[v];
    if (px[v] > maxX) maxX = px[v];
    if (py[v] < minY) minY = py[v];
    if (py[v] > maxY) maxY = py[v];
  }

  const padding = 26 * dpr;
  const spanX = Math.max(0.001, maxX - minX);
  const spanY = Math.max(0.001, maxY - minY);
  const scale =
    Math.min((cw - padding * 2) / spanX, (ch - padding * 2) / spanY) * camera.zoom;
  const ox = cw / 2 - ((minX + maxX) / 2) * scale;
  const oy = ch / 2 - ((minY + maxY) / 2) * scale;

  const light = { u: -0.42, v: 0.52, w: -0.74 };
  const faces = [];
  const triCount = mesh.triangleCount;
  for (let t = 0; t < triCount; t += 1) {
    const ia = indices[t * 3];
    const ib = indices[t * 3 + 1];
    const ic = indices[t * 3 + 2];
    const ax = positions[ia * 3];
    const ay = positions[ia * 3 + 1];
    const az = positions[ia * 3 + 2] * zScale;
    const ux = positions[ib * 3] - ax;
    const uy = positions[ib * 3 + 1] - ay;
    const uz = positions[ib * 3 + 2] * zScale - az;
    const vx = positions[ic * 3] - ax;
    const vy = positions[ic * 3 + 1] - ay;
    const vz = positions[ic * 3 + 2] * zScale - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz);
    if (length < 1e-9) continue;
    nx /= length;
    ny /= length;
    nz /= length;
    const nu = nx * cosY - ny * sinY;
    const nv = nx * sinY * sinE + ny * cosY * sinE + nz * cosE;
    const nw = nx * sinY * cosE + ny * cosY * cosE - nz * sinE;
    if (nw > -1e-6) continue;
    const diffuse = Math.max(0, nu * light.u + nv * light.v + nw * light.w);
    const avgX = (ax + positions[ib * 3] + positions[ic * 3]) / 3;
    const avgY = (ay + positions[ib * 3 + 1] + positions[ic * 3 + 1]) / 3;
    const inFrame =
      mesh.margin > 0 &&
      (avgX < mesh.margin ||
        avgX > mesh.width - mesh.margin ||
        avgY < mesh.margin ||
        avgY > mesh.height - mesh.margin);
    const face = {
      d: (depth[ia] + depth[ib] + depth[ic]) / 3,
      color: shadeColor(0.34 + diffuse * 0.66, inFrame ? 0.93 : 1),
      p: [
        px[ia] * scale + ox,
        py[ia] * scale + oy,
        px[ib] * scale + ox,
        py[ib] * scale + oy,
        px[ic] * scale + ox,
        py[ic] * scale + oy,
      ],
    };
    faces.push(face);
  }

  faces.sort((a, b) => b.d - a.d);
  for (const face of faces) {
    const p = face.p;
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(p[2], p[3]);
    ctx.lineTo(p[4], p[5]);
    ctx.closePath();
    ctx.fillStyle = face.color;
    ctx.fill();
    ctx.strokeStyle = face.color;
    ctx.lineWidth = 0.7 * dpr;
    ctx.stroke();
  }
}

export function drawPlaceholder(canvas) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cw = Math.max(2, Math.round(rect.width * dpr));
  const ch = Math.max(2, Math.round(rect.height * dpr));
  canvas.width = cw;
  canvas.height = ch;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  ctx.save();
  ctx.translate(cw / 2, ch / 2);
  ctx.rotate(-0.08);
  const w = Math.min(cw * 0.58, 330 * dpr);
  const h = w * 0.72;
  ctx.strokeStyle = "rgba(140, 112, 82, 0.35)";
  ctx.lineWidth = 2 * dpr;
  ctx.setLineDash([8 * dpr, 7 * dpr]);
  ctx.strokeRect(-w / 2, -h / 2, w, h);
  ctx.setLineDash([]);
  ctx.strokeStyle = "rgba(140, 112, 82, 0.22)";
  ctx.lineWidth = 1.5 * dpr;
  ctx.strokeRect(-w / 2 + 14 * dpr, -h / 2 + 14 * dpr, w - 28 * dpr, h - 28 * dpr);
  ctx.restore();
}
