import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STAGE, POSE_KEYS, POSE_LIMITS, PROPORTION_KEYS, DEFAULT_PROPORTIONS, PRESETS,
  neutralPose, clampPose, normalizePose, clampProportions, validateName, posesEqual,
  rotateDown, rotateUp, angleDown, angleUp, computeRig, dragJoint, nudgeJoint,
  mirrorPose, lerpPose, applyPreset, rigBounds, solveTwoBone, jointPoint, DRAG_JOINTS,
} from './logic.mjs';

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} !~ ${b} (tol ${tol})`);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const P = { ...DEFAULT_PROPORTIONS };

test('neutral pose is valid and inside joint limits', () => {
  const n = neutralPose();
  assert.deepEqual(Object.keys(n).sort(), [...POSE_KEYS].sort());
  assert.deepEqual(clampPose(n), n);
  for (const key of POSE_KEYS) {
    const [min, max] = POSE_LIMITS[key];
    assert.ok(n[key] >= min && n[key] <= max, `${key} out of range`);
  }
  assert.notEqual(neutralPose(), n, 'neutralPose returns a fresh object');
});

test('clampPose enforces limits and fills missing or broken values with neutral', () => {
  const c = clampPose({ torso: 999, shoulderL: -999, x: -50, y: 5000, neck: 'abc', kneeR: NaN });
  assert.equal(c.torso, 40);
  assert.equal(c.shoulderL, -60);
  assert.equal(c.x, 90);
  assert.equal(c.y, 480);
  assert.equal(c.neck, 0);
  assert.equal(c.kneeR, 0);
  assert.equal(c.shoulderR, -13);
  assert.deepEqual(clampPose(null), neutralPose());
});

test('normalizePose rejects garbage and sanitizes partial data', () => {
  for (const bad of [null, undefined, 'pose', 42, [], true]) {
    assert.deepEqual(normalizePose(bad), neutralPose());
  }
  const p = normalizePose({ torso: 500, shoulderL: 40, x: 'oops' });
  assert.equal(p.torso, 40);
  assert.equal(p.shoulderL, 40);
  assert.equal(p.x, 300);
  assert.equal(p.hipR, neutralPose().hipR);
});

test('clampProportions keeps every proportion inside its range', () => {
  assert.deepEqual(clampProportions(null), DEFAULT_PROPORTIONS);
  const p = clampProportions({ height: 9, shoulders: 0, arms: 'x', head: 1.1 });
  for (const key of PROPORTION_KEYS) {
    assert.equal(typeof p[key], 'number');
    assert.ok(Number.isFinite(p[key]));
  }
  assert.equal(p.height, 1.15);
  assert.equal(p.shoulders, 0.75);
  assert.equal(p.arms, 1);
  assert.equal(p.head, 1.1);
});

test('validateName trims, collapses spaces and reports Korean errors', () => {
  assert.deepEqual(validateName('  앉아서   책 읽기 '), { ok: true, value: '앉아서 책 읽기' });
  assert.equal(validateName('').ok, false);
  assert.equal(validateName('   ').ok, false);
  assert.equal(validateName(null).ok, false);
  assert.match(validateName('').error, /이름/);
  assert.equal(validateName('가'.repeat(24)).ok, true);
  const long = validateName('가'.repeat(25));
  assert.equal(long.ok, false);
  assert.match(long.error, /24자/);
});

test('angle helpers are consistent', () => {
  const d0 = rotateDown(0), d90 = rotateDown(90), d180 = rotateDown(180);
  near(d0.x, 0); near(d0.y, 1);
  near(d90.x, -1); near(d90.y, 0);
  near(d180.x, 0); near(d180.y, -1);
  const u90 = rotateUp(90);
  near(u90.x, 1); near(u90.y, 0);
  near(angleDown(-1, 0), 90);
  near(angleUp(1, 0), 90);
  for (const a of [-160, -45, 0, 30, 95, 179]) {
    const v = rotateDown(a);
    near(angleDown(v.x, v.y), a, 1e-9);
    const w = rotateUp(a);
    near(angleUp(w.x, w.y), a, 1e-9);
  }
});

test('forward kinematics: neutral skeleton has sane geometry and exact bone lengths', () => {
  const rig = computeRig(neutralPose(), P);
  assert.ok(rig.headCenter.y < rig.neckBase.y && rig.neckBase.y < rig.pelvis.y, 'head above torso');
  assert.ok(rig.ankleL.y > rig.pelvis.y && rig.toeL.y > rig.ankleL.y, 'feet below pelvis');
  assert.ok(rig.shoulderL.x < rig.pelvis.x && rig.shoulderR.x > rig.pelvis.x);
  assert.ok(rig.hipL.x < rig.pelvis.x && rig.hipR.x > rig.pelvis.x);
  near(dist(rig.shoulderL, rig.elbowL), rig.dims.upperArm);
  near(dist(rig.elbowL, rig.wristL), rig.dims.forearm);
  near(dist(rig.hipR, rig.kneeR), rig.dims.thigh);
  near(dist(rig.kneeR, rig.ankleR), rig.dims.shin);
  near(dist(rig.hipL, rig.hipR), rig.dims.hipHalf * 2);
  near(dist(rig.shoulderL, rig.shoulderR), rig.dims.shoulderHalf * 2);
});

test('torso and head angles rotate the upper body around the pelvis', () => {
  const base = { ...neutralPose(), torso: 30, neck: 20 };
  const rig = computeRig(base, P);
  assert.ok(rig.neckBase.x > rig.pelvis.x + 30, 'torso leans to viewer right');
  near(rig.neckBase.y, rig.pelvis.y - rig.dims.torsoLen * Math.cos(30 * Math.PI / 180), 1e-6);
  near(rig.headAngle, 50);
  assert.ok(rig.headCenter.x > rig.neckBase.x);
});

test('proportions change bone sizes proportionally', () => {
  const a = computeRig(neutralPose(), P);
  const b = computeRig(neutralPose(), { ...P, height: 1.15, legs: 1.1, head: 0.85 });
  near(b.dims.thigh / a.dims.thigh, 1.15 * 1.1, 1e-9);
  near(b.dims.headRy / a.dims.headRy, 1.15 * 0.85, 1e-9);
  near(b.dims.upperArm / a.dims.upperArm, 1.15, 1e-9);
});

test('solveTwoBone returns both branches that end at the target when reachable', () => {
  const [a, b] = solveTwoBone(0, 0, -90, 60, 84, 78);
  for (const s of [a, b]) {
    const e = { x: rotateDown(s.base).x * 84, y: rotateDown(s.base).y * 84 };
    const w = { x: e.x + rotateDown(s.base + s.bend).x * 78, y: e.y + rotateDown(s.base + s.bend).y * 78 };
    near(w.x, -90, 1e-6);
    near(w.y, 60, 1e-6);
  }
  assert.ok(a.bend > 0 && b.bend < 0, 'branches bend in opposite directions');
});

test('dragging a hand uses IK to reach a reachable target', () => {
  const pose = neutralPose();
  const rig = computeRig(pose, P);
  const targets = [
    { x: rig.shoulderL.x - 90, y: rig.shoulderL.y + 60 },
    { x: rig.shoulderL.x - 40, y: rig.shoulderL.y - 110 },
    { x: rig.shoulderR.x + 85, y: rig.shoulderR.y + 70 },
  ];
  for (const target of targets) {
    const side = target.x < 300 ? 'L' : 'R';
    const next = dragJoint(pose, 'hand' + side, target, P);
    const after = computeRig(next, P);
    assert.ok(dist(after['hand' + side], target) < 1.5, `hand${side} reached ${JSON.stringify(after['hand' + side])} vs ${JSON.stringify(target)}`);
    assert.deepEqual(clampPose(next), next);
  }
});

test('dragging a hand pulls the elbow into the lower, natural branch', () => {
  const pose = neutralPose();
  const rig = computeRig(pose, P);
  const target = { x: rig.shoulderL.x - 90, y: rig.shoulderL.y + 60 };
  const next = dragJoint(pose, 'handL', target, P);
  const after = computeRig(next, P);
  assert.ok(after.elbowL.y > after.shoulderL.y + 40, 'elbow hangs below the shoulder');
  assert.ok(after.elbowL.x > rig.shoulderL.x - 40, 'elbow stays near the body, not far out');
});

test('dragging a foot bends the knee outward and reaches reachable targets', () => {
  const pose = neutralPose();
  const rig = computeRig(pose, P);
  for (const side of ['L', 'R']) {
    const sign = side === 'L' ? -1 : 1;
    const target = { x: rig['hip' + side].x + sign * 45, y: rig['hip' + side].y + 170 };
    const next = dragJoint(pose, 'foot' + side, target, P);
    const after = computeRig(next, P);
    assert.ok(dist(after['ankle' + side], target) < 1.5);
    const straightX = rig['hip' + side].x + (target.x - rig['hip' + side].x) * (after.dims.thigh / (after.dims.thigh + after.dims.shin));
    if (side === 'L') assert.ok(after.kneeL.x < straightX, 'left knee bends outward (left)');
    else assert.ok(after.kneeR.x > straightX, 'right knee bends outward (right)');
  }
});

test('unreachable targets straighten the limb toward the target without breaking limits', () => {
  const rig = computeRig(neutralPose(), P);
  const target = { x: rig.hipL.x - 500, y: rig.hipL.y + 400 };
  const next = dragJoint(neutralPose(), 'footL', target, P);
  const after = computeRig(next, P);
  near(next.kneeL, 0, 0.5);
  near(next.hipL, Math.atan2(500, 400) * 180 / Math.PI, 0.5);
  near(dist(after.hipL, after.ankleL), after.dims.thigh + after.dims.shin, 0.05);
});

test('extreme drags are clamped to joint limits', () => {
  for (const joint of DRAG_JOINTS) {
    for (const target of [{ x: -9999, y: -9999 }, { x: 9999, y: -9999 }, { x: 9999, y: 99999 }]) {
      const next = dragJoint(neutralPose(), joint, target, P);
      for (const key of POSE_KEYS) {
        const [min, max] = POSE_LIMITS[key];
        assert.ok(next[key] >= min && next[key] <= max, `${joint}: ${key}=${next[key]} out of [${min},${max}]`);
      }
      assert.deepEqual(Object.keys(next).sort(), [...POSE_KEYS].sort());
    }
  }
});

test('invalid drag targets leave the pose untouched', () => {
  const pose = neutralPose();
  assert.deepEqual(dragJoint(pose, 'handL', null, P), pose);
  assert.deepEqual(dragJoint(pose, 'handL', { x: NaN, y: 10 }, P), pose);
  assert.deepEqual(dragJoint(pose, 'unknown', { x: 10, y: 10 }, P), pose);
});

test('elbow, knee, head, chest and pelvis handles rotate or move the right part', () => {
  const rig = computeRig(neutralPose(), P);
  const eDir = rotateDown(-40);
  const elbowTarget = { x: rig.shoulderL.x + eDir.x * 80, y: rig.shoulderL.y + eDir.y * 80 };
  const eNext = dragJoint(neutralPose(), 'elbowL', elbowTarget, P);
  near(eNext.shoulderL, -40, 1e-6);
  assert.equal(eNext.elbowL, 0, 'elbow bend is untouched');

  const kDir = rotateDown(32);
  const kneeTarget = { x: rig.hipL.x + kDir.x * 90, y: rig.hipL.y + kDir.y * 90 };
  near(dragJoint(neutralPose(), 'kneeL', kneeTarget, P).hipL, 32, 1e-6);

  const hDir = rotateUp(24);
  const headTarget = { x: rig.neckBase.x + hDir.x * 80, y: rig.neckBase.y + hDir.y * 80 };
  near(dragJoint(neutralPose(), 'head', headTarget, P).neck, 24, 1e-6);

  const cDir = rotateUp(21);
  const chestTarget = { x: rig.pelvis.x + cDir.x * 110, y: rig.pelvis.y + cDir.y * 110 };
  near(dragJoint(neutralPose(), 'chest', chestTarget, P).torso, 21, 1e-6);

  const moved = dragJoint(neutralPose(), 'pelvis', { x: 410, y: 330 }, P);
  assert.equal(moved.x, 410);
  assert.equal(moved.y, 330);
  assert.equal(moved.shoulderL, neutralPose().shoulderL);
  assert.equal(dragJoint(neutralPose(), 'pelvis', { x: 5000, y: -50 }, P).y, POSE_LIMITS.y[0]);
});

test('nudgeJoint shifts a handle by a small pixel offset', () => {
  const pelvis = nudgeJoint(neutralPose(), 'pelvis', 12, -8, P);
  assert.equal(pelvis.x, 312);
  assert.equal(pelvis.y, 387);
  const moved = nudgeJoint(neutralPose(), 'handL', -20, -10, P);
  const before = computeRig(neutralPose(), P);
  const after = computeRig(moved, P);
  assert.ok(after.handL.x < before.handL.x - 5, 'left hand moved left');
  assert.ok(after.handL.y < before.handL.y - 2, 'left hand moved up');
  assert.deepEqual(nudgeJoint(neutralPose(), 'nope', 5, 5, P), neutralPose());
});

test('mirrorPose is a mirror involution that swaps left and right', () => {
  const src = { ...applyPreset('run') };
  const m = mirrorPose(src);
  assert.equal(m.x, STAGE.width - src.x);
  assert.equal(m.torso, -src.torso);
  assert.equal(m.shoulderL, -src.shoulderR);
  assert.equal(m.elbowR, -src.elbowL);
  assert.equal(m.kneeL, -src.kneeR);
  assert.equal(m.hipR, -src.hipL);
  assert.ok(posesEqual(mirrorPose(m), clampPose(src)));
  const rig = computeRig(src, P);
  const mRig = computeRig(m, P);
  near(mRig.handL.x, STAGE.width - rig.handR.x, 1e-6);
  near(mRig.handL.y, rig.handR.y, 1e-6);
  near(mRig.headCenter.x, STAGE.width - rig.headCenter.x, 1e-6);
});

test('pose library has at least 8 distinct starter poses, all valid and inside the stage', () => {
  assert.ok(PRESETS.length >= 8);
  assert.equal(new Set(PRESETS.map((p) => p.id)).size, PRESETS.length);
  assert.equal(new Set(PRESETS.map((p) => p.name)).size, PRESETS.length);
  const neutral = applyPreset('neutral');
  assert.ok(posesEqual(neutral, neutralPose()));
  const built = PRESETS.map((p) => {
    const pose = applyPreset(p.id);
    assert.match(p.name, /[가-힣]/, `${p.id} has a Korean name`);
    assert.deepEqual(clampPose(pose), pose, `${p.id} respects limits`);
    if (p.id !== 'neutral') assert.ok(!posesEqual(pose, neutral), `${p.id} differs from neutral`);
    const rig = computeRig(pose, P);
    for (const key of ['headCenter', 'handL', 'handR', 'elbowL', 'elbowR', 'kneeL', 'kneeR', 'toeL', 'toeR', 'ankleL', 'ankleR']) {
      const q = rig[key];
      assert.ok(q.x > 20 && q.x < STAGE.width - 20, `${p.id} ${key}.x=${q.x}`);
      assert.ok(q.y > 20 && q.y < STAGE.height - 20, `${p.id} ${key}.y=${q.y}`);
    }
    return pose;
  });
  for (let i = 0; i < built.length; i++) {
    for (let j = i + 1; j < built.length; j++) {
      assert.ok(!posesEqual(built[i], built[j]), `${PRESETS[i].id} vs ${PRESETS[j].id} must differ`);
    }
  }
});

test('applyPreset keeps the requested root position and falls back to neutral', () => {
  const sit = applyPreset('sit', { x: 250, y: 360 });
  assert.equal(sit.x, 250);
  assert.equal(sit.y, 360);
  assert.equal(sit.hipL, 82);
  assert.deepEqual(applyPreset('does-not-exist'), neutralPose());
});

test('jointPoint exposes every draggable handle', () => {
  const rig = computeRig(neutralPose(), P);
  for (const joint of DRAG_JOINTS) {
    const p = jointPoint(rig, joint);
    assert.ok(p && Number.isFinite(p.x) && Number.isFinite(p.y), joint);
  }
  assert.equal(jointPoint(rig, 'nope'), null);
  assert.equal(DRAG_JOINTS.length, 11);
});

test('rigBounds contains all joints with padding', () => {
  const rig = computeRig(applyPreset('open'), P);
  const b = rigBounds(rig, 20);
  for (const joint of DRAG_JOINTS) {
    const p = jointPoint(rig, joint);
    assert.ok(p.x > b.minX && p.x < b.maxX && p.y > b.minY && p.y < b.maxY, joint);
  }
  assert.ok(b.maxX - b.minX > 200 && b.maxY - b.minY > 300);
});

test('lerpPose blends angles and root position and stays inside the limits', () => {
  const a = neutralPose();
  const b = applyPreset('sit');
  assert.deepEqual(lerpPose(a, b, 0), clampPose(a));
  assert.deepEqual(lerpPose(a, b, 1), clampPose(b));
  assert.deepEqual(lerpPose(a, b, -3), clampPose(a));
  assert.deepEqual(lerpPose(a, b, 4), clampPose(b));
  const mid = lerpPose(a, b, 0.5);
  for (const key of POSE_KEYS) near(mid[key], (a[key] + b[key]) / 2);
  for (const t of [0.1, 0.25, 0.5, 0.75, 0.9]) {
    const frame = lerpPose(a, b, t);
    assert.deepEqual(clampPose(frame), frame);
  }
  const res = { ...a, x: 120, y: 200 };
  const back = neutralPose();
  near(lerpPose(res, back, 0.5).x, 210);
  near(lerpPose(res, back, 0.5).y, 297.5);
  assert.deepEqual(lerpPose(a, b, NaN), clampPose(a));
  assert.deepEqual(lerpPose(null, 'junk', 0.5), neutralPose());
});
