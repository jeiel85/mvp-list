// Pure pose / rig logic for 포즈 마네킹 스튜디오. No DOM, no storage here.

export const STAGE = Object.freeze({ width: 600, height: 800 });
export const POSE_KEYS = Object.freeze([
  'x', 'y', 'torso', 'neck',
  'shoulderL', 'elbowL', 'shoulderR', 'elbowR',
  'hipL', 'kneeL', 'hipR', 'kneeR',
]);

// Joint limits in degrees (x / y are stage pixels). 0deg points down.
export const POSE_LIMITS = Object.freeze({
  x: [90, 510], y: [170, 480],
  torso: [-40, 40], neck: [-45, 45],
  shoulderL: [-60, 175], elbowL: [-145, 145],
  shoulderR: [-175, 60], elbowR: [-145, 145],
  hipL: [-35, 125], kneeL: [-150, 8],
  hipR: [-125, 35], kneeR: [-8, 150],
});

export const PROPORTION_KEYS = Object.freeze([
  'height', 'shoulders', 'torso', 'hips', 'arms', 'legs', 'head',
]);
export const PROPORTION_LIMITS = Object.freeze({
  height: [0.8, 1.15], shoulders: [0.75, 1.35], torso: [0.85, 1.2],
  hips: [0.75, 1.35], arms: [0.8, 1.2], legs: [0.85, 1.15], head: [0.85, 1.2],
});
export const PROPORTION_LABELS = Object.freeze({
  height: '키', shoulders: '어깨 넓이', torso: '몸통 길이', hips: '골반 넓이',
  arms: '팔 길이', legs: '다리 길이', head: '머리 크기',
});
export const DEFAULT_PROPORTIONS = Object.freeze({
  height: 1, shoulders: 1, torso: 1, hips: 1, arms: 1, legs: 1, head: 1,
});

const BASE = Object.freeze({
  torso: 130, neck: 20, headRx: 27, headRy: 34,
  shoulderHalf: 34, hipHalf: 21,
  upperArm: 84, forearm: 78, hand: 12,
  thigh: 102, shin: 98, foot: 28,
});

export const clamp = (v, min, max) => Math.min(Math.max(v, min), max);
const RAD = Math.PI / 180;
const num = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

export function neutralPose() {
  return {
    x: 300, y: 395, torso: 0, neck: 0,
    shoulderL: 13, elbowL: 0, shoulderR: -13, elbowR: 0,
    hipL: 5, kneeL: 0, hipR: -5, kneeR: 0,
  };
}

export function clampPose(pose) {
  const base = neutralPose();
  const out = {};
  const src = pose && typeof pose === 'object' ? pose : {};
  for (const key of POSE_KEYS) {
    const [min, max] = POSE_LIMITS[key];
    out[key] = clamp(num(src[key], base[key]), min, max);
  }
  return out;
}

export function normalizePose(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return neutralPose();
  return clampPose(raw);
}

export function clampProportions(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const key of PROPORTION_KEYS) {
    const [min, max] = PROPORTION_LIMITS[key];
    out[key] = clamp(num(src[key], DEFAULT_PROPORTIONS[key]), min, max);
  }
  return out;
}

export function validateName(name) {
  if (typeof name !== 'string' || name.trim() === '') {
    return { ok: false, error: '자세 이름을 입력해 주세요.' };
  }
  const value = name.trim().replace(/\s+/g, ' ');
  if ([...value].length > 24) {
    return { ok: false, error: '이름은 24자 이하로 입력해 주세요.' };
  }
  return { ok: true, value };
}

export function posesEqual(a, b, tol = 1e-6) {
  return POSE_KEYS.every((k) => Math.abs(num(a?.[k], NaN) - num(b?.[k], NaN)) <= tol);
}

// Vector helpers. Angles are measured clockwise on screen from "down" (+y):
// rotateDown(t) = (-sin t, cos t); rotateUp(t) = (sin t, -cos t).
export function rotateDown(deg) {
  const r = deg * RAD;
  return { x: -Math.sin(r), y: Math.cos(r) };
}
export function rotateUp(deg) {
  const r = deg * RAD;
  return { x: Math.sin(r), y: -Math.cos(r) };
}
export const angleDown = (vx, vy) => Math.atan2(-vx, vy) / RAD;
export const angleUp = (vx, vy) => Math.atan2(vx, -vy) / RAD;
const add = (p, v, k = 1) => ({ x: p.x + v.x * k, y: p.y + v.y * k });

// Forward kinematics: pose (joint angles) + proportions -> joint coordinates.
export function computeRig(poseInput, propInput) {
  const pose = clampPose(poseInput);
  const p = clampProportions(propInput);
  const h = p.height;
  const dims = {
    scale: h,
    torsoLen: BASE.torso * p.torso * h,
    shoulderHalf: BASE.shoulderHalf * p.shoulders * h,
    hipHalf: BASE.hipHalf * p.hips * h,
    upperArm: BASE.upperArm * p.arms * h,
    forearm: BASE.forearm * p.arms * h,
    handR: BASE.hand * h,
    thigh: BASE.thigh * p.legs * h,
    shin: BASE.shin * p.legs * h,
    headRx: BASE.headRx * p.head * h,
    headRy: BASE.headRy * p.head * h,
    neckLen: BASE.neck * h,
    footLen: BASE.foot * h,
  };
  const pelvis = { x: pose.x, y: pose.y };
  const up = rotateUp(pose.torso);
  const side = { x: Math.cos(pose.torso * RAD), y: Math.sin(pose.torso * RAD) };
  const chest = add(pelvis, up, dims.torsoLen * 0.84);
  const neckBase = add(pelvis, up, dims.torsoLen);
  const shoulderL = add(chest, side, -dims.shoulderHalf);
  const shoulderR = add(chest, side, dims.shoulderHalf);

  const headAngle = pose.torso + pose.neck;
  const headCenter = add(neckBase, rotateUp(headAngle), dims.neckLen + dims.headRy * 0.82);

  const arm = (shoulder, s, e) => {
    const elbow = add(shoulder, rotateDown(s), dims.upperArm);
    const wrist = add(elbow, rotateDown(s + e), dims.forearm);
    const hand = add(wrist, rotateDown(s + e), dims.handR * 0.65);
    return { elbow, wrist, hand };
  };
  const aL = arm(shoulderL, pose.torso + pose.shoulderL, pose.elbowL);
  const aR = arm(shoulderR, pose.torso + pose.shoulderR, pose.elbowR);

  const hipL = { x: pelvis.x - dims.hipHalf, y: pelvis.y + 6 * h };
  const hipR = { x: pelvis.x + dims.hipHalf, y: pelvis.y + 6 * h };
  const leg = (hip, hipA, kneeA, footSign) => {
    const knee = add(hip, rotateDown(hipA), dims.thigh);
    const ankle = add(knee, rotateDown(hipA + kneeA), dims.shin);
    const toe = add(ankle, rotateDown(hipA + kneeA + footSign * 62), dims.footLen);
    return { knee, ankle, toe };
  };
  const lL = leg(hipL, pose.hipL, pose.kneeL, 1);
  const lR = leg(hipR, pose.hipR, pose.kneeR, -1);

  return {
    pose, proportions: p, dims,
    pelvis, chest, neckBase, headCenter, headAngle, torsoAngle: pose.torso, side,
    shoulderL, shoulderR, elbowL: aL.elbow, wristL: aL.wrist, handL: aL.hand,
    elbowR: aR.elbow, wristR: aR.wrist, handR: aR.hand,
    hipL, hipR, kneeL: lL.knee, ankleL: lL.ankle, toeL: lL.toe,
    kneeR: lR.knee, ankleR: lR.ankle, toeR: lR.toe,
  };
}

// Joint handles the user can drag, mapped to a point on the current rig.
export const DRAG_JOINTS = Object.freeze([
  'pelvis', 'chest', 'head', 'handL', 'handR', 'elbowL', 'elbowR',
  'kneeL', 'kneeR', 'footL', 'footR',
]);
export function jointPoint(rig, joint) {
  switch (joint) {
    case 'pelvis': return rig.pelvis;
    case 'chest': return rig.chest;
    case 'head': return rig.headCenter;
    case 'handL': return rig.handL;
    case 'handR': return rig.handR;
    case 'elbowL': return rig.elbowL;
    case 'elbowR': return rig.elbowR;
    case 'kneeL': return rig.kneeL;
    case 'kneeR': return rig.kneeR;
    case 'footL': return rig.ankleL;
    case 'footR': return rig.ankleR;
    default: return null;
  }
}

// Two-bone IK. Returns both mirror branches as absolute angles from "down":
// base = upper segment angle, bend = relative joint bend (elbow / knee).
export function solveTwoBone(ax, ay, tx, ty, l1, l2) {
  let dx = tx - ax, dy = ty - ay;
  let d = Math.hypot(dx, dy);
  if (d < 1e-6) { dx = 0; dy = 1; d = 1e-6; }
  const maxD = l1 + l2;
  const minD = Math.abs(l1 - l2);
  const cd = clamp(d, minD, maxD);
  const theta = angleDown(dx, dy);
  const cosA = clamp((l1 * l1 + cd * cd - l2 * l2) / (2 * l1 * cd), -1, 1);
  const cosB = clamp((l1 * l1 + l2 * l2 - cd * cd) / (2 * l1 * l2), -1, 1);
  const alpha = Math.acos(cosA) / RAD;
  const bend = 180 - Math.acos(cosB) / RAD;
  return [
    { base: theta - alpha, bend },
    { base: theta + alpha, bend: -bend },
  ];
}

const elbowOf = (root, base, l1) => add(root, rotateDown(base), l1);

function ikArm(root, target, rig, side) {
  // The IK end effector is the hand centre, so include the hand radius in the forearm.
  const handReach = rig.dims.forearm + rig.dims.handR * 0.65;
  const sols = solveTwoBone(root.x, root.y, target.x, target.y, rig.dims.upperArm, handReach);
  const [a, b] = sols.map((s) => ({ ...s, elbow: elbowOf(root, s.base, rig.dims.upperArm) }));
  // Gravity picks the lower elbow; ties fall back to the natural side.
  if (Math.abs(a.elbow.y - b.elbow.y) < 0.5) return side === 'L' ? a : b;
  return a.elbow.y > b.elbow.y ? a : b;
}

function ikLeg(root, target, rig, side) {
  const sols = solveTwoBone(root.x, root.y, target.x, target.y, rig.dims.thigh, rig.dims.shin);
  const [a, b] = sols.map((s) => ({ ...s, knee: elbowOf(root, s.base, rig.dims.thigh) }));
  // Knees bend outward, away from the body centre line.
  if (Math.abs(a.knee.x - b.knee.x) < 0.5) return side === 'L' ? a : b;
  return side === 'L' ? (a.knee.x < b.knee.x ? a : b) : (a.knee.x > b.knee.x ? a : b);
}

function armPose(pose, rig, side, target) {
  const root = side === 'L' ? rig.shoulderL : rig.shoulderR;
  const ik = ikArm(root, target, rig, side);
  const sKey = side === 'L' ? 'shoulderL' : 'shoulderR';
  const eKey = side === 'L' ? 'elbowL' : 'elbowR';
  pose[sKey] = clamp(ik.base - rig.pose.torso, ...POSE_LIMITS[sKey]);
  pose[eKey] = clamp(ik.bend, ...POSE_LIMITS[eKey]);
}

function legPose(pose, rig, side, target) {
  const root = side === 'L' ? rig.hipL : rig.hipR;
  const ik = ikLeg(root, target, rig, side);
  const hKey = side === 'L' ? 'hipL' : 'hipR';
  const kKey = side === 'L' ? 'kneeL' : 'kneeR';
  pose[hKey] = clamp(ik.base, ...POSE_LIMITS[hKey]);
  pose[kKey] = clamp(ik.bend, ...POSE_LIMITS[kKey]);
}

// Move one handle to a stage-space target and return the new, clamped pose.
export function dragJoint(poseInput, joint, target, proportions) {
  const base = clampPose(poseInput);
  const next = { ...base };
  if (!target || !Number.isFinite(target.x) || !Number.isFinite(target.y)) return base;
  const rig = computeRig(base, proportions);
  const torso = base.torso;
  switch (joint) {
    case 'pelvis':
      next.x = clamp(target.x, ...POSE_LIMITS.x);
      next.y = clamp(target.y, ...POSE_LIMITS.y);
      break;
    case 'chest': {
      const vx = target.x - rig.pelvis.x, vy = target.y - rig.pelvis.y;
      if (Math.hypot(vx, vy) > 12) next.torso = clamp(angleUp(vx, vy), ...POSE_LIMITS.torso);
      break;
    }
    case 'head': {
      const vx = target.x - rig.neckBase.x, vy = target.y - rig.neckBase.y;
      if (Math.hypot(vx, vy) > 10) {
        next.neck = clamp(angleUp(vx, vy) - torso, ...POSE_LIMITS.neck);
      }
      break;
    }
    case 'handL': armPose(next, rig, 'L', target); break;
    case 'handR': armPose(next, rig, 'R', target); break;
    case 'elbowL':
    case 'elbowR': {
      const side = joint.endsWith('L') ? 'L' : 'R';
      const root = side === 'L' ? rig.shoulderL : rig.shoulderR;
      const vx = target.x - root.x, vy = target.y - root.y;
      if (Math.hypot(vx, vy) > 8) {
        const key = side === 'L' ? 'shoulderL' : 'shoulderR';
        next[key] = clamp(angleDown(vx, vy) - torso, ...POSE_LIMITS[key]);
      }
      break;
    }
    case 'footL': legPose(next, rig, 'L', target); break;
    case 'footR': legPose(next, rig, 'R', target); break;
    case 'kneeL':
    case 'kneeR': {
      const side = joint.endsWith('L') ? 'L' : 'R';
      const root = side === 'L' ? rig.hipL : rig.hipR;
      const vx = target.x - root.x, vy = target.y - root.y;
      if (Math.hypot(vx, vy) > 8) {
        const key = side === 'L' ? 'hipL' : 'hipR';
        next[key] = clamp(angleDown(vx, vy), ...POSE_LIMITS[key]);
      }
      break;
    }
    default: break;
  }
  return clampPose(next);
}

// Keyboard nudge: move a handle by (dx, dy) stage pixels.
export function nudgeJoint(poseInput, joint, dx, dy, proportions) {
  const pose = clampPose(poseInput);
  const rig = computeRig(pose, proportions);
  const point = jointPoint(rig, joint);
  if (!point) return pose;
  return dragJoint(pose, joint, { x: point.x + dx, y: point.y + dy }, proportions);
}

// Linear blend between two poses (used for smooth preset / neutral transitions).
export function lerpPose(a, b, t) {
  const from = clampPose(a);
  const to = clampPose(b);
  const k = clamp(Number.isFinite(t) ? t : 0, 0, 1);
  const out = {};
  for (const key of POSE_KEYS) out[key] = from[key] + (to[key] - from[key]) * k;
  return out;
}

export function mirrorPose(poseInput) {
  const p = clampPose(poseInput);
  const out = { ...p };
  out.x = STAGE.width - p.x;
  out.torso = -p.torso;
  out.neck = -p.neck;
  out.shoulderL = -p.shoulderR;
  out.elbowL = -p.elbowR;
  out.shoulderR = -p.shoulderL;
  out.elbowR = -p.elbowL;
  out.hipL = -p.hipR;
  out.kneeL = -p.kneeR;
  out.hipR = -p.hipL;
  out.kneeR = -p.kneeL;
  return clampPose(out);
}

// Starter pose library: offsets applied on top of the neutral pose.
export const PRESETS = Object.freeze([
  { id: 'neutral', name: '중립', offsets: {} },
  { id: 'cheer', name: '만세', offsets: {
    shoulderL: 150, elbowL: 14, shoulderR: -150, elbowR: -14, hipL: 10, hipR: -10 } },
  { id: 'wave', name: '손 흔들기', offsets: {
    shoulderL: 112, elbowL: 78, shoulderR: -9, elbowR: 0, neck: -6, hipL: 7, hipR: -7 } },
  { id: 'run', name: '달리기', offsets: {
    torso: 10, neck: -7, shoulderL: 58, elbowL: 92, shoulderR: -48, elbowR: -96,
    hipL: 46, kneeL: -82, hipR: -18, kneeR: 38 } },
  { id: 'sit', name: '의자에 앉기', offsets: {
    torso: -4, shoulderL: 68, elbowL: -96, shoulderR: -68, elbowR: 96,
    hipL: 82, kneeL: -94, hipR: -82, kneeR: 94 } },
  { id: 'jump', name: '점프', offsets: {
    shoulderL: 143, elbowL: 10, shoulderR: -143, elbowR: -10, neck: 4,
    hipL: 44, kneeL: -46, hipR: -44, kneeR: 46 } },
  { id: 'lean', name: '기대기', offsets: {
    torso: 13, neck: -9, shoulderL: 36, elbowL: 14, shoulderR: -8, elbowR: -24,
    hipL: 6, kneeL: 2, hipR: -24, kneeR: 30 } },
  { id: 'think', name: '생각하기', offsets: {
    torso: 3, neck: 8, shoulderL: 16, elbowL: 20, shoulderR: 60, elbowR: 143,
    hipL: 6, hipR: -6 } },
  { id: 'open', name: '양팔 벌리기', offsets: {
    shoulderL: 88, elbowL: 22, shoulderR: -88, elbowR: -22, hipL: 10, hipR: -10 } },
  { id: 'stretch', name: '기지개', offsets: {
    torso: -11, neck: 9, shoulderL: 163, elbowL: 6, shoulderR: -32, elbowR: -88,
    hipL: 8, hipR: -13, kneeR: 30 } },
]);

export function applyPreset(id, at) {
  const preset = PRESETS.find((p) => p.id === id) || PRESETS[0];
  const pose = { ...neutralPose(), ...preset.offsets };
  if (at && Number.isFinite(at.x) && Number.isFinite(at.y)) {
    pose.x = at.x;
    pose.y = at.y;
  }
  return clampPose(pose);
}

// Axis-aligned bounding box of the visible figure, for thumbnail framing.
export function rigBounds(rig, pad = 26) {
  const pts = [
    rig.headCenter, rig.shoulderL, rig.shoulderR, rig.handL, rig.handR,
    rig.elbowL, rig.elbowR, rig.hipL, rig.hipR, rig.kneeL, rig.kneeR,
    rig.ankleL, rig.ankleR, rig.toeL, rig.toeR, rig.pelvis,
  ];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const m = pad + 22 * rig.dims.scale;
  return { minX: minX - m, minY: minY - m, maxX: maxX + m, maxY: maxY + m };
}
