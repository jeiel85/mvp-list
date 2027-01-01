export const HSCALE = 10;
export const LIMITS = {
  minSide: 2,
  maxSide: 64,
  maxLights: 16,
  maxUploadBytes: 8 * 1024 * 1024,
};

export function clamp(v, lo, hi) {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

export function num(v, fallback) {
  return Number.isFinite(v) ? v : fallback;
}

export function hexToRgb(hex) {
  if (typeof hex !== 'string') return null;
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex(r, g, b) {
  const h = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return '#' + h(r) + h(g) + h(b);
}

export function fitSize(width, height, maxSide = LIMITS.maxSide) {
  const longest = Math.max(width, height);
  if (longest <= maxSide) return { width: Math.max(1, width), height: Math.max(1, height) };
  const k = maxSide / longest;
  return {
    width: Math.max(1, Math.round(width * k)),
    height: Math.max(1, Math.round(height * k)),
  };
}

export function estimateHeightMap(sprite, width, height) {
  const n = width * height;
  const raw = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (sprite[o + 3] < 16) continue;
    const lum = (0.2126 * sprite[o] + 0.7152 * sprite[o + 1] + 0.0722 * sprite[o + 2]) / 255;
    raw[i] = clamp(0.12 + 0.82 * lum, 0, 1);
  }
  const out = new Float32Array(n);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (sprite[i * 4 + 3] < 16) continue;
      let sum = 0;
      let count = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const j = ny * width + nx;
          if (sprite[j * 4 + 3] < 16) continue;
          sum += raw[j];
          count++;
        }
      }
      out[i] = count ? sum / count : raw[i];
    }
  }
  return out;
}

export function applyHeightBrush(map, width, height, cx, cy, radius, delta, sprite = null) {
  const out = new Float32Array(map);
  const r = Math.max(0.5, num(radius, 2));
  const x0 = Math.max(0, Math.floor(cx - r - 1));
  const x1 = Math.min(width - 1, Math.ceil(cx + r + 1));
  const y0 = Math.max(0, Math.floor(cy - r - 1));
  const y1 = Math.min(height - 1, Math.ceil(cy + r + 1));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = y * width + x;
      if (sprite && sprite[i * 4 + 3] < 16) continue;
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d > r) continue;
      const weight = 1 - d / r;
      out[i] = clamp(out[i] + delta * weight, 0, 1);
    }
  }
  return out;
}

export function animateLight(light, frame = 0, frames = 8) {
  const base = {
    x: num(light.x, 0),
    y: num(light.y, 0),
    radius: Math.max(0.5, num(light.radius, 12)),
    intensity: Math.max(0, num(light.intensity, 1)),
  };
  const total = Math.max(1, Math.round(num(frames, 1)));
  const a = (frame / total) * Math.PI * 2;
  const seed = num(light.seed, 0);
  switch (light.anim) {
    case 'flicker': {
      const mul =
        1 + 0.14 * Math.sin(a * 3 + seed * 1.7) + 0.08 * Math.sin(a * 5 + seed * 2.9) + 0.05 * Math.sin(a * 2 - seed);
      return { ...base, x: base.x + 0.25 * Math.sin(a + seed), intensity: base.intensity * Math.max(0.35, mul) };
    }
    case 'sway': {
      return {
        ...base,
        x: base.x + 2.2 * Math.cos(a),
        y: base.y + 0.9 * Math.sin(a * 2 + seed),
        intensity: base.intensity * (1 + 0.05 * Math.sin(a * 2)),
      };
    }
    case 'pulse': {
      return {
        ...base,
        radius: base.radius * (1 + 0.18 * Math.sin(a)),
        intensity: base.intensity * (1 + 0.12 * Math.sin(a + 0.4)),
      };
    }
    case 'bolt': {
      const spike = Math.pow(Math.max(0, Math.sin(a * 2 + seed)), 6);
      return {
        ...base,
        radius: base.radius * (1 + 0.16 * spike),
        intensity: base.intensity * (0.42 + 1.3 * spike),
      };
    }
    default:
      return base;
  }
}

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function inShadow(x, y, surfaceH, wx, wy, elevation, heightMap, width, height) {
  const px = x + 0.5;
  const py = y + 0.5;
  const dx = wx - px;
  const dy = wy - py;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.75) return false;
  const steps = Math.round(clamp(Math.ceil(dist * 1.6), 4, 56));
  for (let i = 1; i < steps; i++) {
    const s = i / steps;
    const ix = Math.floor(px + dx * s);
    const iy = Math.floor(py + dy * s);
    if (ix < 0 || iy < 0 || ix >= width || iy >= height) break;
    const rayZ = surfaceH * HSCALE + (elevation - surfaceH * HSCALE) * s;
    if (heightMap[iy * width + ix] * HSCALE > rayZ + 0.7) return true;
  }
  return false;
}

export function renderScene(scene, frame = 0, animatedLightId = null) {
  const w = scene.width;
  const h = scene.height;
  const n = w * h;
  const sprite = scene.sprite;
  const heightMap = scene.heightMap || new Float32Array(n);
  const out = new Uint8ClampedArray(n * 4);
  const ambient = scene.ambient || {};
  const ambRgb = hexToRgb(ambient.color) || { r: 0, g: 0, b: 0 };
  const ambI = Math.max(0, num(ambient.intensity, 0));
  const quant = scene.quant || {};
  const levels = Math.round(clamp(num(quant.levels, 8), 2, 32));
  const ditherOn = quant.dither !== false;
  const ditherAmt = clamp(num(quant.ditherStrength, 0.35), 0, 1);
  const totalFrames = scene.anim && scene.anim.frames ? scene.anim.frames : 8;

  const lights = [];
  for (const l of scene.lights || []) {
    const rgb = hexToRgb(l.color) || { r: 255, g: 255, b: 255 };
    const animated = animatedLightId != null && l.id === animatedLightId;
    const a = animated ? animateLight(l, frame, totalFrames) : l;
    const radius = Math.max(0.5, num(a.radius, 12));
    lights.push({
      x: num(a.x, 0),
      y: num(a.y, 0),
      radius,
      radius2: radius * radius,
      intensity: Math.max(0, num(a.intensity, 1)),
      elevation: Math.max(0.5, num(l.elevation, 14)),
      r: rgb.r / 255,
      g: rgb.g / 255,
      b: rgb.b / 255,
    });
  }

  const nx = new Float32Array(n);
  const ny = new Float32Array(n);
  const nz = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const hL = heightMap[y * w + Math.max(0, x - 1)];
      const hR = heightMap[y * w + Math.min(w - 1, x + 1)];
      const hU = heightMap[Math.max(0, y - 1) * w + x];
      const hD = heightMap[Math.min(h - 1, y + 1) * w + x];
      const sx = (hR - hL) * HSCALE * 0.5;
      const sy = (hD - hU) * HSCALE * 0.5;
      const inv = 1 / Math.hypot(sx, sy, 1);
      nx[i] = -sx * inv;
      ny[i] = -sy * inv;
      nz[i] = inv;
    }
  }

  const ambR = (ambRgb.r / 255) * ambI;
  const ambG = (ambRgb.g / 255) * ambI;
  const ambB = (ambRgb.b / 255) * ambI;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const o = i * 4;
      const alpha = sprite[o + 3];
      if (alpha === 0) continue;
      const albR = sprite[o] / 255;
      const albG = sprite[o + 1] / 255;
      const albB = sprite[o + 2] / 255;
      let lr = ambR;
      let lg = ambG;
      let lb = ambB;
      if (lights.length) {
        const hs = heightMap[i];
        const nxv = nx[i];
        const nyv = ny[i];
        const nzv = nz[i];
        for (let k = 0; k < lights.length; k++) {
          const l = lights[k];
          const dx = l.x - (x + 0.5);
          const dy = l.y - (y + 0.5);
          const d2 = dx * dx + dy * dy;
          if (d2 >= l.radius2) continue;
          const d = Math.sqrt(d2);
          const fall = 1 - d / l.radius;
          const len = Math.sqrt(d2 + l.elevation * l.elevation);
          const dot = (nxv * dx + nyv * dy + nzv * l.elevation) / len;
          if (dot <= 0) continue;
          let factor = dot * fall * fall * l.intensity;
          if (factor <= 0.0005) continue;
          if (inShadow(x, y, hs, l.x, l.y, l.elevation, heightMap, w, h)) continue;
          factor *= 0.92;
          lr += l.r * factor;
          lg += l.g * factor;
          lb += l.b * factor;
        }
      }
      const dOff = ditherOn
        ? ((BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16 - 0.5) * ditherAmt
        : 0;
      const qr = Math.round(clamp(Math.round(clamp(lr * albR, 0, 1) * (levels - 1) + dOff), 0, levels - 1) / (levels - 1) * 255);
      const qg = Math.round(clamp(Math.round(clamp(lg * albG, 0, 1) * (levels - 1) + dOff), 0, levels - 1) / (levels - 1) * 255);
      const qb = Math.round(clamp(Math.round(clamp(lb * albB, 0, 1) * (levels - 1) + dOff), 0, levels - 1) / (levels - 1) * 255);
      out[o] = qr;
      out[o + 1] = qg;
      out[o + 2] = qb;
      out[o + 3] = alpha;
    }
  }
  return out;
}

export function sheetSize(width, height, frames) {
  const f = Math.max(1, Math.round(num(frames, 1)));
  return { width: width * f, height, frames: f };
}
