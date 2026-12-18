// Pure pixel rasteriser for 픽셀 걸음 공방. Takes a config, returns RGBA buffers.
// Facing right is drawn directly; facing left is an exact horizontal mirror.

import {
  normalizeConfig,
  computePose,
  anchorYForSize,
  CENTER_BASE,
  ANCHOR_BASE,
} from './logic.js';

function hexToRgb(hex) {
  const h = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : '#000000';
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}

function shade(rgb, factor) {
  return [Math.round(rgb[0] * factor), Math.round(rgb[1] * factor), Math.round(rgb[2] * factor)];
}

function setRaw(buf, w, h, x, y, c) {
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const o = (y * w + x) * 4;
  buf[o] = c[0];
  buf[o + 1] = c[1];
  buf[o + 2] = c[2];
  buf[o + 3] = 255;
}

function fillCircle(buf, w, h, cx, cy, r, c) {
  if (!(r > 0)) return;
  const x0 = Math.max(0, Math.floor(cx - r - 0.5));
  const x1 = Math.min(w - 1, Math.ceil(cx + r + 0.5));
  const y0 = Math.max(0, Math.floor(cy - r - 0.5));
  const y1 = Math.min(h - 1, Math.ceil(cy + r + 0.5));
  const r2 = r * r + 0.05;
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      if (dx * dx + dy * dy <= r2) setRaw(buf, w, h, x, y, c);
    }
  }
}

function fillCapsule(buf, w, h, a, b, r, c) {
  if (!(r > 0)) return;
  const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x) - r - 0.5));
  const x1 = Math.min(w - 1, Math.ceil(Math.max(a.x, b.x) + r + 0.5));
  const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y) - r - 0.5));
  const y1 = Math.min(h - 1, Math.ceil(Math.max(a.y, b.y) + r + 0.5));
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const len2 = vx * vx + vy * vy;
  const r2 = r * r + 0.05;
  for (let y = y0; y <= y1; y++) {
    const py = y + 0.5;
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5;
      let t = len2 > 1e-9 ? ((px - a.x) * vx + (py - a.y) * vy) / len2 : 0;
      t = Math.min(1, Math.max(0, t));
      const dx = px - (a.x + vx * t);
      const dy = py - (a.y + vy * t);
      if (dx * dx + dy * dy <= r2) setRaw(buf, w, h, x, y, c);
    }
  }
}

function drawPose(buf, size, config, pose) {
  const b = config.body;
  const s = (size / 32) * pose.fit;
  const anchor = anchorYForSize(size);
  const map = (p) => ({
    x: size / 2 + (p.x - CENTER_BASE) * s,
    y: anchor + (p.y - ANCHOR_BASE) * s,
  });
  const add = (p, dx, dy) => ({ x: p.x + dx, y: p.y + dy });

  const raw = {};
  for (const key of Object.keys(config.colors)) raw[key] = hexToRgb(config.colors[key]);
  const skin2 = shade(raw.skin, 0.84);
  const shirt2 = shade(raw.shirt, 0.72);
  const pants2 = shade(raw.pants, 0.72);
  const shoes2 = shade(raw.shoes, 0.8);

  const drawLeg = (leg, isFar) => {
    const pantsC = isFar ? pants2 : raw.pants;
    const shoeC = isFar ? shoes2 : raw.shoes;
    fillCapsule(buf, size, size, map(leg.hip), map(leg.knee), b.legWidth * 0.5 * s, pantsC);
    fillCapsule(buf, size, size, map(leg.knee), map(leg.ankle), b.legWidth * 0.44 * s, pantsC);
    const heel = map({ x: leg.ankle.x - 0.7, y: leg.ankle.y + 0.5 });
    const toe = map({ x: leg.ankle.x + 1.9, y: leg.ankle.y + 0.5 });
    fillCapsule(buf, size, size, heel, toe, 1.0 * s, shoeC);
  };

  const drawArm = (arm, isFar) => {
    const sleeve = isFar ? shirt2 : shade(raw.shirt, 0.86);
    const handC = isFar ? skin2 : raw.skin;
    fillCapsule(buf, size, size, map(arm.shoulder), map(arm.elbow), b.armWidth * 0.5 * s, sleeve);
    fillCapsule(buf, size, size, map(arm.elbow), map(arm.hand), b.armWidth * 0.42 * s, handC);
    fillCircle(buf, size, size, map(arm.hand).x, map(arm.hand).y, b.armWidth * 0.48 * s, handC);
  };

  drawArm(pose.arms.far, true);
  drawLeg(pose.legs.far, true);
  drawLeg(pose.legs.near, false);

  const up = pose.up;
  const torsoR = b.torsoWidth * 0.5 * s;
  fillCircle(buf, size, size, map(add(pose.hip, up.x * 0.4, up.y * 0.4)).x, map(add(pose.hip, up.x * 0.4, up.y * 0.4)).y, torsoR * 0.96, raw.pants);
  fillCapsule(buf, size, size, map(add(pose.hip, up.x * 0.8, up.y * 0.8)), map(pose.shoulder), torsoR, raw.shirt);

  const beltC = add(pose.hip, up.x * 1.2, up.y * 1.2);
  const right = { x: Math.cos(pose.leanRad), y: Math.sin(pose.leanRad) };
  fillCapsule(
    buf,
    size,
    size,
    map(add(beltC, -right.x * b.torsoWidth * 0.42, -right.y * b.torsoWidth * 0.42)),
    map(add(beltC, right.x * b.torsoWidth * 0.42, right.y * b.torsoWidth * 0.42)),
    0.55 * s,
    raw.accent,
  );

  const neckTop = add(pose.head, -up.x * pose.head.r * 0.6, -up.y * pose.head.r * 0.6);
  fillCapsule(buf, size, size, map(pose.shoulder), map(neckTop), b.armWidth * 0.42 * s, raw.skin);

  const hc = map(pose.head);
  fillCircle(buf, size, size, hc.x, hc.y, pose.head.r * s, raw.hair);
  const faceBase = add(pose.head, 0.55, 0.35);
  const face = map(faceBase);
  fillCircle(buf, size, size, face.x, face.y, pose.head.r * 0.82 * s, raw.skin);

  const eyeBase = { x: pose.head.x + pose.head.r * 0.36 + 0.35, y: pose.head.y + pose.head.r * 0.16 };
  const eye = map(eyeBase);
  const eyeW = Math.max(1, Math.round(0.9 * s));
  const ex = Math.floor(eye.x - eyeW / 2);
  const ey = Math.floor(eye.y - eyeW / 2);
  for (let yy = 0; yy < eyeW; yy++) {
    for (let xx = 0; xx < eyeW; xx++) setRaw(buf, size, size, ex + xx, ey + yy, raw.ink);
  }

  drawArm(pose.arms.near, false);
}

function renderRightRaw(config, frameIndex) {
  const size = config.size;
  const data = new Uint8ClampedArray(size * size * 4);
  const pose = computePose(config, frameIndex);
  drawPose(data, size, config, pose);
  return { width: size, height: size, data };
}

export function mirrorPixels(frame) {
  const { width: w, height: h, data } = frame;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const src = (y * w + (w - 1 - x)) * 4;
      const dst = (y * w + x) * 4;
      out[dst] = data[src];
      out[dst + 1] = data[src + 1];
      out[dst + 2] = data[src + 2];
      out[dst + 3] = data[src + 3];
    }
  }
  return { width: w, height: h, data: out };
}

export function renderFrame(configOr, frameIndex, facing = 'right') {
  const config = normalizeConfig(configOr);
  const raw = renderRightRaw(config, frameIndex);
  if (facing === 'left') return { ...mirrorPixels(raw), facing: 'left' };
  return { ...raw, facing: 'right' };
}

function blit(dst, dstW, src, srcW, srcH, ox, oy) {
  for (let y = 0; y < srcH; y++) {
    const from = y * srcW * 4;
    const to = ((oy + y) * dstW + ox) * 4;
    dst.set(src.data.subarray(from, from + srcW * 4), to);
  }
}

export function renderSheet(configOr) {
  const config = normalizeConfig(configOr);
  const size = config.size;
  const frames = config.frames;
  const width = size * frames;
  const height = size * 2;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < frames; i++) {
    const right = renderRightRaw(config, i);
    blit(data, width, right, size, size, i * size, 0);
    const left = mirrorPixels(right);
    blit(data, width, left, size, size, i * size, size);
  }
  return { width, height, cell: size, columns: frames, rows: 2, data };
}

// Draws `overlay` on top of `base` at `overlayAlpha` (0..1). Used for onion skin
// where the current frame is the opaque base and the previous frame is the ghost.
export function blendFrames(baseData, overlayData, overlayAlpha) {
  const out = new Uint8ClampedArray(baseData.length);
  const oa = Math.min(1, Math.max(0, Number(overlayAlpha) || 0));
  for (let i = 0; i < baseData.length; i += 4) {
    const ba = baseData[i + 3] / 255;
    const oaA = (overlayData[i + 3] / 255) * oa;
    const outA = oaA + ba * (1 - oaA);
    if (outA <= 0) continue;
    const bWeight = ba * (1 - oaA);
    out[i] = Math.round((overlayData[i] * oaA + baseData[i] * bWeight) / outA);
    out[i + 1] = Math.round((overlayData[i + 1] * oaA + baseData[i + 1] * bWeight) / outA);
    out[i + 2] = Math.round((overlayData[i + 2] * oaA + baseData[i + 2] * bWeight) / outA);
    out[i + 3] = Math.round(outA * 255);
  }
  return out;
}

export function composeFrame(configOr, frameIndex, facing, onion) {
  const config = normalizeConfig(configOr);
  const current = renderFrame(config, frameIndex, facing);
  if (!onion || config.frames < 2) return current;
  const prev = renderFrame(config, (frameIndex - 1 + config.frames) % config.frames, facing);
  // The previous frame becomes a translucent ghost underneath the crisp current frame.
  const ghost = new Uint8ClampedArray(prev.data);
  for (let i = 3; i < ghost.length; i += 4) ghost[i] = Math.round(ghost[i] * 0.38);
  return { width: current.width, height: current.height, data: blendFrames(ghost, current.data, 1), facing };
}

export { renderRightRaw };
