// Pure SVG builders shared by the live stage, thumbnails and file export.
import {
  STAGE, computeRig, rigBounds, rotateUp, rotateDown, jointPoint, DRAG_JOINTS,
} from './logic.mjs';

export const PALETTE = Object.freeze({
  limb: '#eac7a5', limbDeep: '#d9a983', outline: '#98694b', joint: '#c99469',
  highlight: '#fff3e6', face: '#9c6b4a', ghost: '#2e7f88',
});

const f = (n) => (Math.round(n * 100) / 100).toString();
const add = (p, v, k = 1) => ({ x: p.x + v.x * k, y: p.y + v.y * k });

export const JOINT_LABELS = Object.freeze({
  pelvis: '골반 조절점 (몸 전체 위치)',
  chest: '가슴 조절점 (상체 기울기)',
  head: '머리 조절점',
  handL: '왼손 조절점',
  handR: '오른손 조절점',
  elbowL: '왼쪽 팔꿈치 조절점',
  elbowR: '오른쪽 팔꿈치 조절점',
  kneeL: '왼쪽 무릎 조절점',
  kneeR: '오른쪽 무릎 조절점',
  footL: '왼발 조절점',
  footR: '오른발 조절점',
});
const HANDLE_RADIUS = {
  pelvis: 36, chest: 34, head: 38, handL: 28, handR: 28, elbowL: 24, elbowR: 24,
  kneeL: 28, kneeR: 28, footL: 30, footR: 30,
};

function segments(rig) {
  const s = rig.dims.scale;
  return {
    thighW: 36 * s, shinW: 27 * s, footW: 19 * s,
    upperArmW: 25 * s, forearmW: 21 * s, pelvisW: 52 * s, neckW: 20 * s,
  };
}

// Closed, softly rounded polygon path.
function roundedPolygon(points, radius) {
  const n = points.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const cur = points[i], prev = points[(i + n - 1) % n], next = points[(i + 1) % n];
    const v1 = { x: prev.x - cur.x, y: prev.y - cur.y };
    const v2 = { x: next.x - cur.x, y: next.y - cur.y };
    const l1 = Math.hypot(v1.x, v1.y) || 1, l2 = Math.hypot(v2.x, v2.y) || 1;
    const r = Math.min(radius, l1 / 2, l2 / 2);
    const p1 = { x: cur.x + (v1.x / l1) * r, y: cur.y + (v1.y / l1) * r };
    const p2 = { x: cur.x + (v2.x / l2) * r, y: cur.y + (v2.y / l2) * r };
    out.push(`${i === 0 ? 'M' : 'L'}${f(p1.x)} ${f(p1.y)}`);
    out.push(`Q${f(cur.x)} ${f(cur.y)} ${f(p2.x)} ${f(p2.y)}`);
  }
  return out.join(' ') + ' Z';
}

function torsoPoints(rig) {
  const { pelvis, dims, side } = rig;
  const u = rotateUp(rig.torsoAngle);
  const L = dims.torsoLen, sH = dims.shoulderHalf, hH = dims.hipHalf;
  const hs = dims.scale;
  return [
    add(add(pelvis, side, -hH * 0.98), u, -4 * hs),
    add(add(pelvis, side, -sH * 0.82), u, L * 0.86),
    add(add(pelvis, side, -sH * 0.4), u, L),
    add(add(pelvis, side, sH * 0.4), u, L),
    add(add(pelvis, side, sH * 0.82), u, L * 0.86),
    add(add(pelvis, side, hH * 0.98), u, -4 * hs),
  ];
}

function capsule(a, b, w, color, outlineW, outlineColor) {
  const attrs = `x1="${f(a.x)}" y1="${f(a.y)}" x2="${f(b.x)}" y2="${f(b.y)}" stroke-linecap="round"`;
  let out = '';
  if (outlineW > 0) out += `<line ${attrs} stroke="${outlineColor}" stroke-width="${f(w + outlineW * 2)}"/>`;
  out += `<line ${attrs} stroke="${color}" stroke-width="${f(w)}"/>`;
  return out;
}

function circle(p, r, fill, outlineW = 0, outlineColor = '') {
  return `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(r)}" fill="${fill}"` +
    (outlineW > 0 ? ` stroke="${outlineColor}" stroke-width="${f(outlineW)}"/>` : '/>');
}

function drawFigure(rig, ghost = false) {
  const P = PALETTE;
  const c = ghost ? P.ghost : P.limb;
  const cDeep = ghost ? P.ghost : P.limbDeep;
  const cJoint = ghost ? P.ghost : P.joint;
  const outline = ghost ? P.ghost : P.outline;
  const ow = ghost ? 0 : 2.4 * rig.dims.scale;
  const s = rig.dims.scale;
  const w = segments(rig);
  const parts = [];

  // Legs
  parts.push(capsule(rig.hipL, rig.kneeL, w.thighW, c, ow, outline));
  parts.push(capsule(rig.hipR, rig.kneeR, w.thighW, c, ow, outline));
  parts.push(capsule(rig.kneeL, rig.ankleL, w.shinW, c, ow, outline));
  parts.push(capsule(rig.kneeR, rig.ankleR, w.shinW, c, ow, outline));
  parts.push(capsule(rig.ankleL, rig.toeL, w.footW, cDeep, ow, outline));
  parts.push(capsule(rig.ankleR, rig.toeR, w.footW, cDeep, ow, outline));
  if (!ghost) {
    parts.push(circle(rig.kneeL, 12 * s, cJoint, ow, outline));
    parts.push(circle(rig.kneeR, 12 * s, cJoint, ow, outline));
    parts.push(circle(rig.ankleL, 9.5 * s, cJoint, ow, outline));
    parts.push(circle(rig.ankleR, 9.5 * s, cJoint, ow, outline));
  }

  // Pelvis + torso
  parts.push(capsule(rig.hipL, rig.hipR, w.pelvisW, cDeep, ow, outline));
  if (!ghost) {
    parts.push(capsule(rig.hipL, rig.hipR, w.pelvisW * 0.42, c, 0, outline).replace(
      'stroke-linecap="round"', 'stroke-linecap="round" opacity="0.38"'));
  }
  const tp = torsoPoints(rig);
  const torsoD = roundedPolygon(tp, 20 * s);
  parts.push(`<path d="${torsoD}" fill="${c}"${ghost ? '' : ` stroke="${outline}" stroke-width="${f(ow)}" stroke-linejoin="round"`}/>`);
  if (!ghost) {
    const u = rotateUp(rig.torsoAngle), side = rig.side;
    const a = add(add(rig.pelvis, side, -rig.dims.hipHalf * 0.36), u, rig.dims.torsoLen * 0.14);
    const b = add(add(rig.pelvis, side, -rig.dims.shoulderHalf * 0.44), u, rig.dims.torsoLen * 0.76);
    parts.push(`<g opacity="0.5">${capsule(a, b, 5 * s, P.highlight, 0, '')}</g>`);
  }

  // Neck + head
  parts.push(capsule(rig.neckBase, rig.headCenter, w.neckW, cDeep, ow, outline));
  const hc = rig.headCenter, rx = rig.dims.headRx, ry = rig.dims.headRy;
  const rot = `rotate(${f(rig.headAngle)} ${f(hc.x)} ${f(hc.y)})`;
  parts.push(`<ellipse cx="${f(hc.x)}" cy="${f(hc.y)}" rx="${f(rx)}" ry="${f(ry)}" fill="${c}"` +
    (ghost ? '' : ` stroke="${outline}" stroke-width="${f(ow)}"`) + ` transform="${rot}"/>`);
  if (!ghost) {
    const guide = `stroke="${P.face}" stroke-width="${f(1.7 * s)}" stroke-linecap="round" opacity="0.34"`;
    parts.push(`<g transform="${rot}"><line x1="${f(hc.x)}" y1="${f(hc.y - ry * 0.82)}" x2="${f(hc.x)}" y2="${f(hc.y + ry * 0.82)}" ${guide}/>` +
      `<line x1="${f(hc.x - rx * 0.62)}" y1="${f(hc.y - ry * 0.08)}" x2="${f(hc.x + rx * 0.62)}" y2="${f(hc.y - ry * 0.08)}" ${guide}/></g>`);
  }

  // Arms
  for (const side of ['L', 'R']) {
    const sh = rig['shoulder' + side], el = rig['elbow' + side];
    const wr = rig['wrist' + side], hand = rig['hand' + side];
    parts.push(capsule(sh, el, w.upperArmW, c, ow, outline));
    parts.push(capsule(el, wr, w.forearmW, c, ow, outline));
    if (ghost) {
      parts.push(circle(hand, rig.dims.handR, c, 0, outline));
    } else {
      parts.push(circle(sh, 15.5 * s, cJoint, ow, outline));
      parts.push(circle(el, 11 * s, cJoint, ow, outline));
      parts.push(circle(hand, rig.dims.handR, c, ow, outline));
    }
  }
  return `<g${ghost ? ` fill="${P.ghost}" opacity="1"` : ' stroke-linejoin="round"'}>${parts.join('')}</g>`;
}

// Accepts a pose + proportions, or an already-computed rig.
export function figureMarkup(poseOrRig, proportions, opts = {}) {
  const rig = poseOrRig && poseOrRig.dims ? poseOrRig : computeRig(poseOrRig, proportions);
  return drawFigure(rig, Boolean(opts.ghost));
}

function handlesMarkup(rig) {
  return DRAG_JOINTS.map((joint) => {
    const p = jointPoint(rig, joint);
    const r = HANDLE_RADIUS[joint] * rig.dims.scale;
    const label = JOINT_LABELS[joint] || joint;
    return `<circle class="handle" data-joint="${joint}" cx="${f(p.x)}" cy="${f(p.y)}" r="${f(r)}" ` +
      `fill="transparent" pointer-events="all" tabindex="0" role="slider" ` +
      `aria-label="${label} — 드래그하거나 화살표 키로 움직이세요" ` +
      `aria-valuemin="0" aria-valuemax="${STAGE.height}" aria-valuenow="${Math.round(p.y)}" ` +
      `aria-valuetext="가로 ${Math.round(p.x)}, 세로 ${Math.round(p.y)}">` +
      `<title>${label}</title></circle>`;
  }).join('');
}

// Live editing stage: onion-skin ghost (if any) + figure + invisible drag handles.
export function buildStageSvg({ pose, proportions, ghost = null, onion = true }) {
  const rig = computeRig(pose, proportions);
  let ghostPart = '';
  if (onion && ghost && ghost.pose) {
    const gRig = computeRig(ghost.pose, ghost.proportions || proportions);
    ghostPart = `<g class="onion-layer" opacity="0.26" aria-hidden="true">${drawFigure(gRig, true)}</g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${STAGE.width} ${STAGE.height}" ` +
    `class="stage-svg" preserveAspectRatio="xMidYMid meet" role="group" ` +
    `aria-label="포즈 마네킹 편집 캔버스 — 조절점을 드래그하거나 화살표 키로 움직이세요">` +
    `${ghostPart}<g class="figure-layer">${drawFigure(rig, false)}</g>${handlesMarkup(rig)}</svg>`;
}

// Standalone, transparent SVG for download (no handles, no ghost).
export function buildExportSvg({ pose, proportions, width = 1200, height = 1600, background = null }) {
  const bg = background ? `<rect width="${STAGE.width}" height="${STAGE.height}" fill="${background}"/>` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" ` +
    `viewBox="0 0 ${STAGE.width} ${STAGE.height}">${bg}` +
    `<g stroke-linejoin="round">${drawFigure(computeRig(pose, proportions), false)}</g></svg>\n`;
}

// Tightly framed preview SVG for saved poses and preset buttons.
export function renderThumbnail(pose, proportions, targetHeight = 96) {
  const rig = computeRig(pose, proportions);
  const b = rigBounds(rig, 14);
  const vw = b.maxX - b.minX, vh = b.maxY - b.minY;
  const width = Math.round((targetHeight * vw) / vh);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${targetHeight}" ` +
    `viewBox="${f(b.minX)} ${f(b.minY)} ${f(vw)} ${f(vh)}" class="thumb-svg" aria-hidden="true" focusable="false">` +
    `${drawFigure(rig, false)}</svg>`;
}

// Stored thumbnails are treated as untrusted strings: only our plain-shape SVG passes.
export function isSafeThumb(thumb) {
  if (typeof thumb !== 'string') return false;
  if (thumb.length < 16 || thumb.length > 24000) return false;
  if (!/^<svg\b/.test(thumb) || !/<\/svg>\s*$/.test(thumb)) return false;
  if (/<script|javascript:|data:|href|<foreignObject|<image|<use|<!entity|on[a-z]+\s*=/i.test(thumb)) return false;
  return true;
}
