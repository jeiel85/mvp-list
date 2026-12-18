import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PALETTES,
  DEFAULT_CONFIG,
  LIMITS,
  BUILTIN_PRESETS,
  MAX_PRESETS,
  ANCHOR_BASE,
  normalizeConfig,
  getPalette,
  anchorYForSize,
  solveTwoBoneIK,
  computePose,
  frameAtTime,
  buildMetadata,
  validatePresetName,
  normalizePresets,
  addPreset,
  removePreset,
  parseStore,
  serializeStore,
} from './logic.js';

const close = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function extremeConfig() {
  const raw = { body: {}, walk: {} };
  for (const [key, [, max]] of Object.entries(LIMITS.body)) raw.body[key] = max;
  for (const [key, [, max]] of Object.entries(LIMITS.walk)) raw.walk[key] = max;
  return normalizeConfig(raw);
}

test('normalizeConfig falls back to defaults for garbage input', () => {
  for (const bad of [null, undefined, 42, 'nope', [], {}]) {
    assert.deepEqual(normalizeConfig(bad), DEFAULT_CONFIG);
  }
});

test('normalizeConfig clamps every body and walk value into limits', () => {
  const lo = { body: {}, walk: {} };
  const hi = { body: {}, walk: {} };
  for (const key of Object.keys(LIMITS.body)) {
    lo.body[key] = -999;
    hi.body[key] = 999;
  }
  for (const key of Object.keys(LIMITS.walk)) {
    lo.walk[key] = -999;
    hi.walk[key] = 999;
  }
  const low = normalizeConfig(lo);
  const high = normalizeConfig(hi);
  for (const key of Object.keys(LIMITS.body)) {
    assert.equal(low.body[key], LIMITS.body[key][0]);
    assert.equal(high.body[key], LIMITS.body[key][1]);
  }
  for (const key of ['lift', 'bob', 'armSwing', 'lean']) {
    assert.equal(low.walk[key], LIMITS.walk[key][0]);
    assert.equal(high.walk[key], LIMITS.walk[key][1]);
  }
  assert.ok(high.walk.stride <= LIMITS.walk.stride[1]);
  assert.ok(high.walk.stride <= (high.body.upperLeg + high.body.lowerLeg) * 0.78 + 1e-9);
});

test('normalizeConfig keeps only valid options and safe palette colours', () => {
  const cfg = normalizeConfig({
    size: 64,
    frames: 5,
    paletteId: 'dusk',
    colors: { shirt: '#000000' },
    body: { headSize: 'NaN' },
    walk: { lean: 12 },
  });
  assert.equal(cfg.size, 64);
  assert.equal(cfg.frames, DEFAULT_CONFIG.frames);
  assert.equal(cfg.paletteId, 'dusk');
  assert.equal(cfg.colors.shirt, getPalette('dusk').colors.shirt);
  assert.equal(cfg.body.headSize, DEFAULT_CONFIG.body.headSize);
  assert.equal(cfg.walk.lean, 12);

  const custom = normalizeConfig({
    paletteId: 'custom',
    colors: { shirt: '#AABBCC', hair: 'red', ink: null },
  });
  assert.equal(custom.colors.shirt, '#aabbcc');
  assert.equal(custom.colors.hair, DEFAULT_CONFIG.colors.hair);
  assert.equal(custom.colors.ink, DEFAULT_CONFIG.colors.ink);

  const badPalette = normalizeConfig({ paletteId: 'nope' });
  assert.equal(badPalette.paletteId, DEFAULT_CONFIG.paletteId);
});

test('every palette and built-in preset is complete', () => {
  assert.ok(PALETTES.length >= 3);
  for (const p of PALETTES) {
    assert.ok(p.name.length > 0);
    assert.deepEqual(Object.keys(p.colors).sort(), Object.keys(DEFAULT_CONFIG.colors).sort());
    for (const hex of Object.values(p.colors)) assert.match(hex, /^#[0-9a-f]{6}$/);
  }
  for (const preset of BUILTIN_PRESETS) {
    const cfg = normalizeConfig(preset.config);
    assert.ok(preset.name.length > 0);
    assert.equal(cfg.size, 32);
    assert.equal(typeof cfg.walk.stride, 'number');
  }
});

test('solveTwoBoneIK keeps bone lengths and bends to the requested side', () => {
  const root = { x: 0, y: 0 };
  const target = { x: 0, y: 10 };
  const fwd = solveTwoBoneIK(root, target, 6, 6, -1);
  assert.ok(close(dist(root, fwd.joint), 6, 1e-3));
  assert.ok(close(dist(fwd.joint, fwd.end), 6, 1e-3));
  assert.ok(fwd.joint.x > 0, 'bendDir -1 should push the knee forward (+x)');
  const back = solveTwoBoneIK(root, target, 6, 6, 1);
  assert.ok(back.joint.x < 0);
  assert.equal(fwd.clamped, false);
});

test('solveTwoBoneIK clamps unreachable and degenerate targets safely', () => {
  const root = { x: 0, y: 0 };
  const far = solveTwoBoneIK(root, { x: 100, y: 0 }, 6, 4, 1);
  assert.equal(far.clamped, true);
  assert.ok(close(far.end.x, 10, 1e-3));
  assert.ok(close(dist(root, far.joint), 6, 1e-3));
  assert.ok(close(dist(far.joint, far.end), 4, 1e-3));

  const same = solveTwoBoneIK(root, { x: 0, y: 0 }, 6, 4, 1);
  assert.ok(Number.isFinite(same.joint.x) && Number.isFinite(same.joint.y));
  assert.ok(close(dist(same.joint, same.end), 4, 1e-3));

  const zero = solveTwoBoneIK(root, { x: 3, y: 4 }, 0, 0, 1);
  assert.ok(Number.isFinite(zero.joint.x) && Number.isFinite(zero.joint.y));
});

test('walk poses keep feet on or above the anchor line with IK intact', () => {
  const configs = [DEFAULT_CONFIG, ...BUILTIN_PRESETS.map((p) => p.config), extremeConfig()];
  for (const cfg of configs) {
    const c = normalizeConfig(cfg);
    for (let f = 0; f < c.frames; f++) {
      const pose = computePose(c, f);
      let touching = 0;
      for (const side of ['near', 'far']) {
        const leg = pose.legs[side];
        assert.equal(leg.clamped, false, `leg ${side} clamped at frame ${f}`);
        assert.ok(close(dist(leg.hip, leg.knee), c.body.upperLeg, 1e-6));
        assert.ok(close(dist(leg.knee, leg.ankle), c.body.lowerLeg, 1e-6));
        const footBottom = leg.ankle.y + 1.5;
        assert.ok(footBottom <= ANCHOR_BASE + 1e-6, 'foot must not sink below anchor');
        if (close(footBottom, ANCHOR_BASE, 1e-6)) touching++;
        const arm = pose.arms[side];
        assert.ok(close(dist(arm.shoulder, arm.elbow), c.body.upperArm, 1e-6));
        assert.ok(close(dist(arm.elbow, arm.hand), c.body.lowerArm, 1e-6));
      }
      assert.ok(touching >= 1, `at least one foot must touch the anchor at frame ${f}`);
    }
  }
});

test('4-frame and 8-frame walks are periodic, distinct and mirrored in phase', () => {
  for (const frames of [4, 8]) {
    const cfg = normalizeConfig({ ...DEFAULT_CONFIG, frames });
    const p0 = computePose(cfg, 0);
    const pN = computePose(cfg, frames);
    assert.deepEqual(pN, p0);
    assert.notDeepEqual(computePose(cfg, 0).legs.near.target, computePose(cfg, 1).legs.near.target);
    const half = computePose(cfg, frames / 2);
    assert.ok(close(half.legs.near.target.x, p0.legs.far.target.x, 1e-6));
    assert.ok(close(half.legs.far.target.x, p0.legs.near.target.x, 1e-6));
    assert.equal(computePose(cfg, -1).frame, frames - 1);
  }
});

test('taller characters are scaled down to fit the cell', () => {
  const normal = computePose(DEFAULT_CONFIG, 0);
  assert.equal(normal.fit, 1);
  const huge = extremeConfig();
  const tall = computePose(huge, 0);
  assert.ok(tall.fit < 1);
  assert.ok(tall.fit > 0.4);
  const top = ANCHOR_BASE + (tall.head.y - tall.head.r - ANCHOR_BASE) * tall.fit;
  assert.ok(top >= 1.2 - 1e-6, `scaled head top ${top} should stay inside the cell`);
});

test('frameAtTime loops on the requested fps without negative indexes', () => {
  assert.equal(frameAtTime(0, 8, 4), 0);
  assert.equal(frameAtTime(124, 8, 4), 0);
  assert.equal(frameAtTime(125, 8, 4), 1);
  assert.equal(frameAtTime(500, 8, 4), 0);
  assert.equal(frameAtTime(625, 8, 8), 5);
  assert.equal(frameAtTime(-100, 8, 4), 3);
  assert.equal(frameAtTime(0, 8, 0), 0);
});

test('metadata describes a two-row mirrored sheet with durations', () => {
  for (const size of [32, 48, 64]) {
    for (const frames of [4, 8]) {
      const cfg = { ...DEFAULT_CONFIG, size, frames };
      const meta = buildMetadata(cfg, 10);
      assert.equal(meta.sheet.width, size * frames);
      assert.equal(meta.sheet.height, size * 2);
      assert.equal(meta.sheet.frameWidth, size);
      assert.equal(meta.sheet.columns, frames);
      assert.equal(meta.sheet.rows, 2);
      assert.equal(meta.sheet.footAnchorY, anchorYForSize(size));
      for (const key of ['walk_right', 'walk_left']) {
        const anim = meta.animations[key];
        assert.equal(anim.fps, 10);
        assert.equal(anim.loop, true);
        assert.equal(anim.frames.length, frames);
        anim.frames.forEach((fr, i) => {
          assert.equal(fr.x, i * size);
          assert.equal(fr.y, key === 'walk_right' ? 0 : size);
          assert.equal(fr.w, size);
          assert.equal(fr.h, size);
          assert.equal(fr.duration, 100);
          assert.ok(fr.x + fr.w <= meta.sheet.width);
          assert.ok(fr.y + fr.h <= meta.sheet.height);
        });
      }
    }
  }
  assert.equal(buildMetadata(DEFAULT_CONFIG, 0).animations.walk_right.fps, 8);
});

test('preset names are validated in Korean with clear messages', () => {
  assert.equal(validatePresetName('   ').ok, false);
  assert.match(validatePresetName('').message, /이름/);
  assert.equal(validatePresetName('가'.repeat(25)).ok, false);
  assert.match(validatePresetName('가'.repeat(25)).message, /24자/);
  const ok = validatePresetName('  용감한   상인  ');
  assert.equal(ok.ok, true);
  assert.equal(ok.value, '용감한 상인');
});

test('addPreset trims, overwrites duplicates, and enforces the limit', () => {
  const bad = addPreset([], '  ', DEFAULT_CONFIG);
  assert.equal(bad.ok, false);
  assert.equal(bad.presets.length, 0);

  let list = [];
  for (let i = 0; i < MAX_PRESETS; i++) {
    const res = addPreset(list, `캐릭터 ${i}`, DEFAULT_CONFIG);
    assert.equal(res.ok, true);
    list = res.presets;
  }
  assert.equal(list.length, MAX_PRESETS);
  const over = addPreset(list, '하나 더', DEFAULT_CONFIG);
  assert.equal(over.ok, false);
  assert.equal(over.presets.length, MAX_PRESETS);

  const replaced = addPreset(list, `캐릭터 0`, { ...DEFAULT_CONFIG, frames: 8 });
  assert.equal(replaced.ok, true);
  assert.equal(replaced.overwritten, true);
  assert.equal(replaced.index, 0);
  assert.equal(replaced.presets.length, MAX_PRESETS);
  assert.equal(replaced.presets[0].config.frames, 8);
  const fullOver = addPreset(list, '캐릭터 3', DEFAULT_CONFIG);
  assert.equal(fullOver.ok, true);
  assert.equal(fullOver.index, 3);
  assert.equal(addPreset(list, '새 이름', DEFAULT_CONFIG).index, -1);
});

test('removePreset removes only valid indexes', () => {
  const list = [{ name: '하나', config: DEFAULT_CONFIG }, { name: '둘', config: DEFAULT_CONFIG }];
  assert.equal(removePreset(list, 5).ok, false);
  assert.equal(removePreset(list, -1).ok, false);
  assert.equal(removePreset(list, 1.5).ok, false);
  const res = removePreset(list, 0);
  assert.equal(res.ok, true);
  assert.deepEqual(res.presets.map((p) => p.name), ['둘']);
});

test('normalizePresets drops junk and de-duplicates names', () => {
  const raw = [null, 'x', { name: '', config: {} }, { name: ' 중복 ', config: { frames: 8 } }, { name: '중복', config: { frames: 4 } }];
  const list = normalizePresets(raw);
  assert.equal(list.length, 1);
  assert.equal(list[0].name, '중복');
  assert.equal(list[0].config.frames, 4);
  assert.deepEqual(normalizePresets('nope'), []);
});

test('store parsing survives broken JSON and round-trips presets', () => {
  assert.deepEqual(parseStore('{broken'), { presets: [], current: null });
  assert.deepEqual(parseStore(null), { presets: [], current: null });
  assert.deepEqual(parseStore('[]'), { presets: [], current: null });

  const presets = [{ name: '밤 순찰', config: { ...DEFAULT_CONFIG, frames: 8, paletteId: 'dusk' } }];
  const current = { ...DEFAULT_CONFIG, size: 48, body: { ...DEFAULT_CONFIG.body, headSize: 99 } };
  const restored = parseStore(serializeStore(presets, current));
  assert.equal(restored.presets.length, 1);
  assert.equal(restored.presets[0].config.frames, 8);
  assert.equal(restored.current.size, 48);
  assert.equal(restored.current.body.headSize, LIMITS.body.headSize[1]);

  const weird = parseStore(JSON.stringify({ presets: 'no', current: 'no' }));
  assert.deepEqual(weird, { presets: [], current: null });
});
