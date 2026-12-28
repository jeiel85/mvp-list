import {
  cameraRig, hexToLinear, hexToRgb, lightDirection, rimDirection, clamp, linearToSrgb,
} from './logic.js';

const EPS = 1e-4;
const BIAS = 0.0025;
const KEY_INTENSITY = 1.6;
const AMBIENT = 0.5;
const RIM_INTENSITY = 0.9;
const FOG_START = 4.5;
const FOG_LEN = 7.5;

export const QUALITY = {
  preview: { aa: 1, shadowSamples: 3 },
  previewRefine: { aa: 1, shadowSamples: 10 },
  export1x: { aa: 2, shadowSamples: 4 },
  export2x: { aa: 1, shadowSamples: 4 },
  test: { aa: 1, shadowSamples: 2 },
};

const KEY_COLOR = [1.0, 0.965, 0.92];
const RIM_COLOR = [0.78, 0.88, 1.0];

function compileScene(scene, width, height) {
  const objects = [];
  const planes = [];
  const solids = [];
  for (const raw of scene.objects) {
    const { size, pos } = raw;
    const rad = (raw.rotY * Math.PI) / 180;
    const obj = {
      type: raw.type,
      material: raw.material,
      c: Math.cos(rad),
      s: Math.sin(rad),
      px: pos.x, py: pos.y, pz: pos.z,
      hx: size.x / 2, hy: size.y / 2, hz: size.z / 2,
      ihx: 1, ihy: 1, ihz: 1,
      lin: hexToLinear(raw.color),
      solid: raw.type !== 'plane',
    };
    if (raw.type === 'box') {
      obj.ihx = 1 / obj.hx; obj.ihy = 1 / obj.hy; obj.ihz = 1 / obj.hz;
    } else if (raw.type === 'cylinder') {
      obj.hz = obj.hx; obj.ihx = 1 / obj.hx; obj.ihy = 1 / obj.hy; obj.ihz = obj.ihx;
    } else if (raw.type === 'sphere') {
      obj.hy = obj.hx; obj.hz = obj.hx; obj.ihx = 1 / obj.hx; obj.ihy = obj.ihx; obj.ihz = obj.ihx;
    }
    objects.push(obj);
    if (obj.solid) solids.push(obj); else planes.push(obj);
  }

  const bgRgb = hexToRgb(scene.lighting.bgColor) || { r: 242, g: 239, b: 233 };
  const bgLin = hexToLinear(scene.lighting.bgColor);
  const bounce = [0, 0, 0];
  if (planes.length) {
    for (const p of planes) {
      bounce[0] += p.lin[0] / planes.length;
      bounce[1] += p.lin[1] / planes.length;
      bounce[2] += p.lin[2] / planes.length;
    }
  } else {
    bounce[0] = bgLin[0] * 0.4; bounce[1] = bgLin[1] * 0.4; bounce[2] = bgLin[2] * 0.4;
  }

  const keyDir = lightDirection(scene.lighting.keyAngle, 38);
  const rimDir = rimDirection(scene.lighting.keyAngle);
  const up = Math.abs(keyDir[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
  let ux = up[1] * keyDir[2] - up[2] * keyDir[1];
  let uy = up[2] * keyDir[0] - up[0] * keyDir[2];
  let uz = up[0] * keyDir[1] - up[1] * keyDir[0];
  const ul = Math.hypot(ux, uy, uz) || 1;
  ux /= ul; uy /= ul; uz /= ul;
  const vx = keyDir[1] * uz - keyDir[2] * uy;
  const vy = keyDir[2] * ux - keyDir[0] * uz;
  const vz = keyDir[0] * uy - keyDir[1] * ux;

  return {
    width, height, objects, solids,
    cam: cameraRig(scene, width / height),
    bgRgb, bgLin, bounce,
    top: mixRgb(bgRgb, { r: 255, g: 255, b: 255 }, 0.07),
    bottom: mixRgb(bgRgb, { r: 0, g: 0, b: 0 }, 0.05),
    keyDir, rimDir,
    lightU: [ux, uy, uz], lightV: [vx, vy, vz],
    softness: scene.lighting.softness,
    rim: scene.lighting.rim,
    exposure: scene.lighting.exposure,
  };
}

function mixRgb(a, b, t) {
  return { r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t };
}

const hitTmp = { t: 0, nx: 0, ny: 0, nz: 0 };

function intersect(obj, ox, oy, oz, dx, dy, dz) {
  const c = obj.c, s = obj.s;
  const rx = ox - obj.px, ry = oy - obj.py, rz = oz - obj.pz;
  const rlox = c * rx - s * rz, rloy = ry, rloz = s * rx + c * rz;
  const rldx = c * dx - s * dz, rldy = dy, rldz = s * dx + c * dz;
  let t = Infinity, nlx = 0, nly = 0, nlz = 0;

  if (obj.type === 'plane') {
    if (Math.abs(rldy) < 1e-12) return false;
    t = -rloy / rldy;
    if (t <= EPS) return false;
    const hx = rlox + t * rldx, hz = rloz + t * rldz;
    if (hx < -obj.hx || hx > obj.hx || hz < -obj.hz || hz > obj.hz) return false;
    nly = rldy < 0 ? 1 : -1;
  } else if (obj.type === 'sphere') {
    const ih = obj.ihx;
    const lox = rlox * ih, loy = rloy * ih, loz = rloz * ih;
    const ldx = rldx * ih, ldy = rldy * ih, ldz = rldz * ih;
    const a = ldx * ldx + ldy * ldy + ldz * ldz;
    const b = 2 * (lox * ldx + loy * ldy + loz * ldz);
    const cc = lox * lox + loy * loy + loz * loz - 1;
    const disc = b * b - 4 * a * cc;
    if (disc < 0 || a < 1e-14) return false;
    const sq = Math.sqrt(disc);
    t = (-b - sq) / (2 * a);
    if (t <= EPS) t = (-b + sq) / (2 * a);
    if (t <= EPS) return false;
    nlx = lox + t * ldx; nly = loy + t * ldy; nlz = loz + t * ldz;
  } else if (obj.type === 'cylinder') {
    const ihx = obj.ihx, ihy = obj.ihy;
    const lox = rlox * ihx, loy = rloy * ihy, loz = rloz * ihx;
    const ldx = rldx * ihx, ldy = rldy * ihy, ldz = rldz * ihx;
    const a = ldx * ldx + ldz * ldz;
    const b = 2 * (lox * ldx + loz * ldz);
    const cc = lox * lox + loz * loz - 1;
    let best = Infinity, hnx = 0, hny = 0, hnz = 0;
    if (a > 1e-14) {
      const disc = b * b - 4 * a * cc;
      if (disc >= 0) {
        const sq = Math.sqrt(disc);
        for (const cand of [(-b - sq) / (2 * a), (-b + sq) / (2 * a)]) {
          if (cand > EPS && cand < best) {
            const y = loy + cand * ldy;
            if (y >= -1 && y <= 1) {
              best = cand;
              hnx = lox + cand * ldx; hny = 0; hnz = loz + cand * ldz;
              break;
            }
          }
        }
      }
    }
    if (Math.abs(ldy) > 1e-14) {
      for (const sy of [-1, 1]) {
        const cand = (sy - loy) / ldy;
        if (cand > EPS && cand < best) {
          const x = lox + cand * ldx, z = loz + cand * ldz;
          if (x * x + z * z <= 1) { best = cand; hnx = 0; hny = sy; hnz = 0; }
        }
      }
    }
    if (best === Infinity) return false;
    t = best; nlx = hnx; nly = hny; nlz = hnz;
  } else {
    const ihx = obj.ihx, ihy = obj.ihy, ihz = obj.ihz;
    const lox = rlox * ihx, loy = rloy * ihy, loz = rloz * ihz;
    const ldx = rldx * ihx, ldy = rldy * ihy, ldz = rldz * ihz;
    let tmin = -Infinity, tmax = Infinity, axis = -1, sign = 0;
    const slabs = [[lox, ldx], [loy, ldy], [loz, ldz]];
    for (let i = 0; i < 3; i++) {
      const o = slabs[i][0], d = slabs[i][1];
      if (Math.abs(d) < 1e-14) {
        if (Math.abs(o) > 1) return false;
        continue;
      }
      const inv = 1 / d;
      let t1 = (-1 - o) * inv, t2 = (1 - o) * inv;
      let sgn = -1;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sgn = 1; }
      if (t1 > tmin) { tmin = t1; axis = i; sign = sgn; }
      if (t2 < tmax) tmax = t2;
    }
    if (tmin > tmax || tmin <= EPS || axis < 0) return false;
    t = tmin;
    nlx = axis === 0 ? sign : 0;
    nly = axis === 1 ? sign : 0;
    nlz = axis === 2 ? sign : 0;
  }

  if (obj.type !== 'plane') {
    nlx *= obj.ihx; nly *= obj.ihy; nlz *= obj.ihz;
  }
  const wnx = c * nlx + s * nlz;
  const wny = nly;
  const wnz = -s * nlx + c * nlz;
  const nl = Math.hypot(wnx, wny, wnz) || 1;
  hitTmp.t = t;
  hitTmp.nx = wnx / nl;
  hitTmp.ny = wny / nl;
  hitTmp.nz = wnz / nl;
  return true;
}

function occluded(ctx, ox, oy, oz, dx, dy, dz) {
  const solids = ctx.solids;
  for (let i = 0; i < solids.length; i++) {
    if (intersect(solids[i], ox, oy, oz, dx, dy, dz)) return true;
  }
  return false;
}

function pixelHash(x, y) {
  let h = (x * 73856093) ^ (y * 19349663);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function shadowFactor(ctx, px, py, pz, lx, ly, lz, ph, samples) {
  const radius = ctx.softness * 0.38;
  if (radius < 1e-4 || samples <= 1) {
    return occluded(ctx, px, py, pz, lx, ly, lz) ? 0 : 1;
  }
  const n = samples;
  const u = ctx.lightU, v = ctx.lightV;
  let lit = 0;
  for (let j = 0; j < n; j++) {
    const r = Math.sqrt((j + 0.5) / n) * radius;
    const theta = j * 2.399963229728653 + ph * 6.283185307179586;
    const co = Math.cos(theta) * r, si = Math.sin(theta) * r;
    let sx = lx + u[0] * co + v[0] * si;
    let sy = ly + u[1] * co + v[1] * si;
    let sz = lz + u[2] * co + v[2] * si;
    const sl = Math.hypot(sx, sy, sz) || 1;
    sx /= sl; sy /= sl; sz /= sl;
    if (!occluded(ctx, px, py, pz, sx, sy, sz)) lit++;
  }
  return lit / n;
}

function contactAO(ctx, x, y, z) {
  const solids = ctx.solids;
  let ao = 1;
  for (let i = 0; i < solids.length; i++) {
    const o = solids[i];
    const ac = Math.abs(o.c), as = Math.abs(o.s);
    let ex, ez, baseY, topY;
    if (o.type === 'sphere') {
      ex = o.hx; ez = o.hx; baseY = o.py - o.hx; topY = o.py + o.hx;
    } else if (o.type === 'cylinder') {
      ex = o.hx; ez = o.hx; baseY = o.py - o.hy; topY = o.py + o.hy;
    } else {
      ex = ac * o.hx + as * o.hz; ez = as * o.hx + ac * o.hz;
      baseY = o.py - o.hy; topY = o.py + o.hy;
    }
    if (y > topY + 0.15 || baseY > 1.4) continue;
    const dx = Math.max(0, Math.abs(x - o.px) - ex);
    const dz = Math.max(0, Math.abs(z - o.pz) - ez);
    const dist = Math.hypot(dx, dz);
    const lift = clamp(1 - Math.max(0, baseY) / 1.4, 0, 1);
    const near = Math.exp(-dist / 0.34) * 0.5 * lift;
    ao *= 1 - near;
  }
  return clamp(ao, 0.32, 1);
}

function envSample(ctx, dx, dy, dz, out) {
  const up = clamp(0.5 + 0.5 * dy, 0, 1);
  const sky = Math.pow(Math.max(0, dy), 1.6) * 0.3;
  const kd = Math.max(0, dx * ctx.keyDir[0] + dy * ctx.keyDir[1] + dz * ctx.keyDir[2]);
  const rd = Math.max(0, dx * ctx.rimDir[0] + dy * ctx.rimDir[1] + dz * ctx.rimDir[2]);
  const keyBlob = Math.pow(kd, 6) * 2.2 + Math.pow(kd, 48) * 3.6;
  const rimBlob = Math.pow(rd, 8) * 1.2 * ctx.rim;
  const rimWide = Math.pow(rd, 2.2) * 0.42 * (0.45 + 0.55 * ctx.rim);
  for (let i = 0; i < 3; i++) {
    const base = ((ctx.bounce[i] * 0.45) * (1 - up) + ctx.bgLin[i] * up) * 0.85 + 0.04 + sky;
    out[i] = base + KEY_COLOR[i] * keyBlob + RIM_COLOR[i] * (rimBlob + rimWide);
  }
}

function bgAt(ctx, xNorm, yNorm, out) {
  const gy = yNorm - 0.42, gx = xNorm - 0.5;
  const glow = Math.exp(-(gx * gx * 3.5 + gy * gy * 6) * 3) * 0.09;
  const top = ctx.top, bottom = ctx.bottom;
  const r = top.r + (bottom.r - top.r) * yNorm;
  const g = top.g + (bottom.g - top.g) * yNorm;
  const b = top.b + (bottom.b - top.b) * yNorm;
  out[0] = (r + (255 - r) * glow) / 255;
  out[1] = (g + (255 - g) * glow) / 255;
  out[2] = (b + (255 - b) * glow) / 255;
}

function shadePixel(ctx, obj, ox, oy, oz, nx, ny, nz, dx, dy, dz, t, ph, out) {
  let ndv = -(nx * dx + ny * dy + nz * dz);
  if (ndv < 0) { nx = -nx; ny = -ny; nz = -nz; ndv = -ndv; }
  if (ndv > 1) ndv = 1;
  const px = ox + t * dx, py = oy + t * dy, pz = oz + t * dz;
  const alb = obj.lin, mat = obj.material;
  const ao = obj.type === 'plane' ? contactAO(ctx, px, py, pz) : 1;
  const skyMix = 0.5 + 0.5 * ny;
  const ambR = ((ctx.bounce[0] * 0.55) * (1 - skyMix) + ctx.bgLin[0] * skyMix) * AMBIENT;
  const ambG = ((ctx.bounce[1] * 0.55) * (1 - skyMix) + ctx.bgLin[1] * skyMix) * AMBIENT;
  const ambB = ((ctx.bounce[2] * 0.55) * (1 - skyMix) + ctx.bgLin[2] * skyMix) * AMBIENT;

  const L = ctx.keyDir;
  const ndlRaw = nx * L[0] + ny * L[1] + nz * L[2];
  const ndl = Math.max(0, ndlRaw);
  let shadow = 0;
  if (ndlRaw > 0) {
    shadow = shadowFactor(
      ctx, px + nx * BIAS, py + ny * BIAS, pz + nz * BIAS,
      L[0], L[1], L[2], ph, ctx.shadowSamples,
    );
  }
  const R = ctx.rimDir;
  const ndlr = Math.max(0, nx * R[0] + ny * R[1] + nz * R[2]);
  const rimDiff = RIM_INTENSITY * 0.7 * ctx.rim * ndlr;
  const keyDiff = KEY_INTENSITY * ndl * shadow;

  let r = alb[0] * (ambR * ao + keyDiff + rimDiff);
  let g = alb[1] * (ambG * ao + keyDiff + rimDiff);
  let b = alb[2] * (ambB * ao + keyDiff + rimDiff);

  const shin = mat === 'matte' ? 18 : mat === 'glossy' ? 110 : 150;
  const specStrength = mat === 'matte' ? 0.12 : mat === 'glossy' ? 1.25 : 1.7;
  const tintR = mat === 'metal' ? 0.45 + 0.55 * alb[0] : 1;
  const tintG = mat === 'metal' ? 0.45 + 0.55 * alb[1] : 1;
  const tintB = mat === 'metal' ? 0.45 + 0.55 * alb[2] : 1;
  let sr = 0, sg = 0, sb = 0;

  if (ndlRaw > 0) {
    let hvx = L[0] - dx, hvy = L[1] - dy, hvz = L[2] - dz;
    const hl = Math.hypot(hvx, hvy, hvz) || 1;
    hvx /= hl; hvy /= hl; hvz /= hl;
    const ndh = Math.max(0, nx * hvx + ny * hvy + nz * hvz);
    const s = Math.pow(ndh, shin) * KEY_INTENSITY * specStrength * (0.3 + 0.7 * shadow);
    sr += s * KEY_COLOR[0] * tintR; sg += s * KEY_COLOR[1] * tintG; sb += s * KEY_COLOR[2] * tintB;
  }
  if (ndlr > 0) {
    let hvx = R[0] - dx, hvy = R[1] - dy, hvz = R[2] - dz;
    const hl = Math.hypot(hvx, hvy, hvz) || 1;
    hvx /= hl; hvy /= hl; hvz /= hl;
    const ndh = Math.max(0, nx * hvx + ny * hvy + nz * hvz);
    const s = Math.pow(ndh, shin * 0.55) * RIM_INTENSITY * 0.75 * ctx.rim * specStrength;
    sr += s * RIM_COLOR[0] * tintR; sg += s * RIM_COLOR[1] * tintG; sb += s * RIM_COLOR[2] * tintB;
  }

  if (mat !== 'matte') {
    const dn = nx * dx + ny * dy + nz * dz;
    const rdx = dx - 2 * dn * nx, rdy = dy - 2 * dn * ny, rdz = dz - 2 * dn * nz;
    envSample(ctx, rdx, rdy, rdz, envOut);
    const fres = Math.pow(1 - ndv, 5);
    if (mat === 'glossy') {
      const f = 0.05 + 0.5 * fres;
      r += envOut[0] * f; g += envOut[1] * f; b += envOut[2] * f;
    } else {
      const F = 0.55 + 0.45 * fres;
      r = r * 0.24 + envOut[0] * (alb[0] + (1 - alb[0]) * fres) * F;
      g = g * 0.24 + envOut[1] * (alb[1] + (1 - alb[1]) * fres) * F;
      b = b * 0.24 + envOut[2] * (alb[2] + (1 - alb[2]) * fres) * F;
    }
  }

  const e = ctx.exposure;
  out[0] = linearToSrgb(1 - Math.exp(-(r + sr) * e));
  out[1] = linearToSrgb(1 - Math.exp(-(g + sg) * e));
  out[2] = linearToSrgb(1 - Math.exp(-(b + sb) * e));
}

const envOut = [0, 0, 0];
const rayOut = [0, 0, 0];
const bgOut = [0, 0, 0];

function traceRay(ctx, ox, oy, oz, dx, dy, dz, xn, yn, ph, out) {
  let bestT = Infinity, bestObj = null, bnx = 0, bny = 0, bnz = 0;
  const objects = ctx.objects;
  for (let i = 0; i < objects.length; i++) {
    const obj = objects[i];
    if (intersect(obj, ox, oy, oz, dx, dy, dz) && hitTmp.t < bestT) {
      bestT = hitTmp.t; bnx = hitTmp.nx; bny = hitTmp.ny; bnz = hitTmp.nz; bestObj = obj;
    }
  }
  if (!bestObj) {
    bgAt(ctx, xn, yn, out);
    return;
  }
  shadePixel(ctx, bestObj, ox, oy, oz, bnx, bny, bnz, dx, dy, dz, bestT, ph, out);
  if (bestObj.type === 'plane' && bestT > FOG_START) {
    let f = (bestT - FOG_START) / FOG_LEN;
    if (f > 1) f = 1;
    f = f * f * (3 - 2 * f) * 0.96;
    bgAt(ctx, xn, yn, bgOut);
    out[0] += (bgOut[0] - out[0]) * f;
    out[1] += (bgOut[1] - out[1]) * f;
    out[2] += (bgOut[2] - out[2]) * f;
  }
}

export function createRenderJob(scene, width, height, quality = QUALITY.preview) {
  const w = Math.max(8, Math.round(width));
  const h = Math.max(8, Math.round(height));
  const ctx = compileScene(scene, w, h);
  ctx.shadowSamples = Math.max(1, Math.round(quality.shadowSamples ?? 2));
  const aa = Math.max(1, Math.round(quality.aa ?? 1));
  const cam = ctx.cam;
  const [pox, poy, poz] = cam.pos;
  const [fx, fy, fz] = cam.forward;
  const [rx, ry, rz] = cam.right;
  const [ux, uy, uz] = cam.up;
  const tanH = cam.tanHalfH, tanV = cam.tanHalfV;
  const invN = 1 / (aa * aa);

  function renderRow(y, data) {
    for (let x = 0; x < w; x++) {
      let cr = 0, cg = 0, cb = 0;
      for (let sy = 0; sy < aa; sy++) {
        for (let sx = 0; sx < aa; sx++) {
          const ph = pixelHash(x * aa + sx, y * aa + sy);
          const px = x + (sx + 0.5) / aa;
          const py = y + (sy + 0.5) / aa;
          const u = (2 * (px / w) - 1) * tanH;
          const v = (1 - 2 * (py / h)) * tanV;
          let dx = fx + rx * u + ux * v;
          let dy = fy + ry * u + uy * v;
          let dz = fz + rz * u + uz * v;
          const dl = Math.hypot(dx, dy, dz) || 1;
          dx /= dl; dy /= dl; dz /= dl;
          traceRay(ctx, pox, poy, poz, dx, dy, dz, px / w, py / h, ph, rayOut);
          cr += rayOut[0]; cg += rayOut[1]; cb += rayOut[2];
        }
      }
      const idx = (y * w + x) * 4;
      data[idx] = cr * invN * 255 + 0.5;
      data[idx + 1] = cg * invN * 255 + 0.5;
      data[idx + 2] = cb * invN * 255 + 0.5;
      data[idx + 3] = 255;
    }
  }

  function renderRows(y0, y1, data) {
    const end = Math.min(h, Math.max(0, y1));
    for (let y = Math.max(0, y0); y < end; y++) renderRow(y, data);
  }

  return { width: w, height: h, renderRow, renderRows };
}

export function renderScene(scene, width, height, quality = QUALITY.preview) {
  const job = createRenderJob(scene, width, height, quality);
  const data = new Uint8ClampedArray(job.width * job.height * 4);
  job.renderRows(0, job.height, data);
  return { width: job.width, height: job.height, data };
}