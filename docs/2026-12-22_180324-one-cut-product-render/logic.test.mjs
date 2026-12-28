import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LIMITS, EXPORT_SIZES, OBJECT_TYPES, MATERIALS, GUIDES,
  clamp, hexToRgb, rgbToHex, normalizeHex, srgbToLinear, linearToSrgb, hexToLinear,
  halfHeightFor, createObject, sanitizeObject, sanitizeScene, cloneScene,
  addObject, updateObject, removeObject, duplicateObject, snapObjectToGround,
  updateLighting, updateCamera, defaultScene, builtinTemplates,
  parseStoredScene, serializeScene, parseStoredPresets, serializePresets,
  validatePresetName, addPreset, removePreset, parseNumberInput, formatNumber, exportFileName,
  lightDirection, rimDirection, cameraRig, guideSegments, describeScene,
  lightingPresets, cameraPresets,
} from './logic.js';

test('defaultScene is valid, has a ground plane and in-range settings', () => {
  const scene = defaultScene();
  assert.equal(scene.version, 1);
  assert.equal(scene.objects.length, 4);
  assert.ok(scene.objects.some((o) => o.type === 'plane'));
  assert.equal(new Set(scene.objects.map((o) => o.id)).size, scene.objects.length);
  assert.ok(scene.camera.distance >= LIMITS.distance[0] && scene.camera.distance <= LIMITS.distance[1]);
  assert.ok(GUIDES.includes(scene.camera.guide));
  assert.equal(sanitizeScene(cloneScene(scene)).objects.length, 4);
  assert.deepEqual(cloneScene(scene), scene);
});

test('createObject uses sensible per-type defaults and enforces shape rules', () => {
  const box = createObject('box', 'b1');
  assert.equal(box.pos.y, box.size.y / 2);
  assert.equal(box.name, '상자');
  const sphere = createObject('sphere', 's1', { size: { x: 2, y: 0.2, z: 5 } });
  assert.deepEqual(sphere.size, { x: 2, y: 2, z: 2 });
  assert.equal(sphere.pos.y, 1);
  const cyl = createObject('cylinder', 'c1', { size: { x: 1.4, z: 9 } });
  assert.equal(cyl.size.z, 1.4);
  const plane = createObject('plane', 'p1');
  assert.equal(plane.pos.y, 0);
  assert.equal(plane.size.y, 0.02);
  assert.throws(() => createObject('cone', 'x1'));
  assert.equal(createObject('box', 'b2', { material: 'glass' }).material, 'matte');
  assert.equal(createObject('box', 'b3', { color: 'nope' }).color.length, 7);
});

test('halfHeightFor returns the resting height per type', () => {
  assert.equal(halfHeightFor('box', { x: 1, y: 3, z: 1 }), 1.5);
  assert.equal(halfHeightFor('cylinder', { x: 1, y: 2.4, z: 1 }), 1.2);
  assert.equal(halfHeightFor('sphere', { x: 1.6, y: 1.6, z: 1.6 }), 0.8);
  assert.equal(halfHeightFor('plane', { x: 4, y: 0.02, z: 4 }), 0);
});

test('addObject names new objects uniquely and rests solids on the floor', () => {
  const scene = defaultScene();
  const withBox = addObject(scene, 'box', 'new-box');
  assert.equal(scene.objects.length, 4, 'original scene is not mutated');
  const added = withBox.objects.at(-1);
  assert.equal(added.name, '상자 2');
  assert.equal(added.id, 'new-box');
  assert.equal(added.pos.y, added.size.y / 2);
  const again = addObject(withBox, 'box', 'new-box-2');
  assert.equal(again.objects.at(-1).name, '상자 3');
  const plane = addObject(scene, 'plane', 'p2');
  assert.equal(plane.objects.at(-1).name, '바닥 1');
  assert.equal(plane.objects.at(-1).pos.y, 0);
});

test('updateObject clamps values, keeps other fields and never mutates input', () => {
  const scene = defaultScene();
  const box = scene.objects.find((o) => o.type === 'box');
  const next = updateObject(scene, box.id, { size: { x: 99 }, color: '#1188CC', rotY: 400 });
  const updated = next.objects.find((o) => o.id === box.id);
  assert.equal(updated.size.x, LIMITS.size[1]);
  assert.equal(updated.color, '#1188cc');
  assert.equal(updated.rotY, 180);
  assert.equal(updated.size.z, box.size.z);
  assert.equal(scene.objects.find((o) => o.id === box.id).size.x, box.size.x, 'source untouched');
  assert.deepEqual(updateObject(scene, 'missing', { color: '#000000' }), scene);
});

test('updateObject re-seats a resting object when its size changes, but not a floating one', () => {
  const scene = defaultScene();
  const box = scene.objects.find((o) => o.type === 'box');
  const first = updateObject(scene, box.id, { size: { y: 2.6 } });
  const seated = first.objects.find((o) => o.id === box.id);
  assert.equal(seated.pos.y, 1.3);
  assert.equal(seated.pos.x, box.pos.x);
  const floating = updateObject(first, box.id, { pos: { y: 2 } });
  const grown = updateObject(floating, box.id, { size: { y: 1.2 } });
  assert.equal(grown.objects.find((o) => o.id === box.id).pos.y, 2);
  const explicit = updateObject(floating, box.id, { size: { y: 1.2 }, pos: { y: 1.5 } });
  assert.equal(explicit.objects.find((o) => o.id === box.id).pos.y, 1.5);
});

test('updateObject keeps sphere/cylinder proportions and re-seats them', () => {
  const scene = defaultScene();
  const sphere = scene.objects.find((o) => o.type === 'sphere');
  const bigger = updateObject(scene, sphere.id, { size: { x: 0.9 } }).objects.find((o) => o.id === sphere.id);
  assert.deepEqual(bigger.size, { x: 0.9, y: 0.9, z: 0.9 });
  assert.equal(bigger.pos.y, 0.45);
  const cyl = scene.objects.find((o) => o.type === 'cylinder');
  const wider = updateObject(scene, cyl.id, { size: { x: 1.2 } }).objects.find((o) => o.id === cyl.id);
  assert.equal(wider.size.z, 1.2);
  const shorter = updateObject(scene, cyl.id, { size: { y: 1 } }).objects.find((o) => o.id === cyl.id);
  assert.equal(shorter.pos.y, 0.5);
});

test('removeObject, duplicateObject and snapObjectToGround behave purely', () => {
  const scene = defaultScene();
  const box = scene.objects.find((o) => o.type === 'box');
  const removed = removeObject(scene, box.id);
  assert.equal(removed.objects.length, 3);
  assert.equal(scene.objects.length, 4);
  const dup = duplicateObject(scene, box.id, 'copy-1');
  const index = dup.objects.findIndex((o) => o.id === box.id);
  assert.equal(dup.objects[index + 1].id, 'copy-1');
  assert.equal(dup.objects[index + 1].name, `${box.name} 사본`);
  assert.equal(dup.objects[index + 1].color, box.color);
  assert.ok(dup.objects[index + 1].pos.x > box.pos.x);
  const lifted = updateObject(scene, box.id, { pos: { y: 2.4 } });
  const snapped = snapObjectToGround(lifted, box.id).objects.find((o) => o.id === box.id);
  assert.equal(snapped.pos.y, box.size.y / 2);
  assert.deepEqual(snapObjectToGround(scene, 'nope'), scene);
});

test('updateLighting and updateCamera clamp and validate while keeping objects', () => {
  const scene = defaultScene();
  const lit = updateLighting(scene, { keyAngle: 999, softness: -1, rim: 3, exposure: 9, bgColor: '#ABCDEF' });
  assert.equal(lit.lighting.keyAngle, 180);
  assert.equal(lit.lighting.softness, 0);
  assert.equal(lit.lighting.rim, 1);
  assert.equal(lit.lighting.exposure, LIMITS.exposure[1]);
  assert.equal(lit.lighting.bgColor, '#abcdef');
  assert.equal(lit.objects.length, scene.objects.length);
  const cam = updateCamera(scene, { distance: 0.1, height: 99, focal: 3, guide: 'golden' });
  assert.equal(cam.camera.distance, LIMITS.distance[0]);
  assert.equal(cam.camera.height, LIMITS.camHeight[1]);
  assert.equal(cam.camera.focal, LIMITS.focal[0]);
  assert.equal(cam.camera.guide, scene.camera.guide, 'unknown guide falls back to default');
  assert.equal(updateCamera(scene, { guide: 'center' }).camera.guide, 'center');
});

test('sanitizeScene rejects garbage, drops bad objects, clamps and dedupes ids', () => {
  assert.equal(sanitizeScene(null), null);
  assert.equal(sanitizeScene('hello'), null);
  assert.equal(sanitizeScene({}), null);
  assert.equal(sanitizeScene({ objects: 'nope' }), null);
  const clean = sanitizeScene({
    objects: [
      { type: 'box', id: 'same', size: { x: 1e9, y: -5, z: 'x' }, pos: { x: -100, y: 50, z: 3 }, rotY: 1e4, color: '#fff', name: '  a very long product name that should be cut  ' },
      { type: 'cone', id: 'bad' },
      null,
      { type: 'sphere', id: 'same', size: { x: 2, y: 0.1, z: 9 } },
      { type: 'plane', id: 'g', size: { x: 999, z: 0.1 }, pos: { y: 99 } },
      { type: 'cylinder', id: 'c', material: 'lava', color: 'oops' },
    ],
    lighting: { keyAngle: 'x', bgColor: 'bad' },
    camera: { distance: 'far', guide: 'thirds' },
  });
  assert.equal(clean.objects.length, 4);
  const [box, sphere, plane, cyl] = clean.objects;
  assert.equal(box.id, 'same');
  assert.equal(sphere.id, 'same-2');
  assert.equal(box.size.x, LIMITS.size[1]);
  assert.equal(box.size.y, LIMITS.size[0]);
  assert.equal(box.size.z, 0.9);
  assert.equal(box.pos.x, LIMITS.posXZ[0]);
  assert.equal(box.pos.y, LIMITS.posY[1]);
  assert.equal(box.rotY, 180);
  assert.equal(box.color.length, 7);
  assert.ok(box.name.startsWith('a very long'));
  assert.ok(box.name.length <= 24);
  assert.deepEqual(sphere.size, { x: 2, y: 2, z: 2 });
  assert.equal(plane.size.x, 30);
  assert.equal(plane.size.z, 1);
  assert.equal(plane.pos.y, 4);
  assert.equal(cyl.material, 'glossy');
  assert.equal(cyl.size.z, cyl.size.x);
  assert.ok(Number.isFinite(clean.camera.distance));
  assert.equal(clean.camera.guide, 'thirds');
  assert.equal(clean.lighting.bgColor, '#f2efe9');
  assert.equal(sanitizeScene({ objects: [] }).objects.length, 0);
});

test('color helpers convert and validate hex values', () => {
  assert.deepEqual(hexToRgb('#ff8000'), { r: 255, g: 128, b: 0 });
  assert.deepEqual(hexToRgb('336699'), { r: 51, g: 102, b: 153 });
  assert.equal(hexToRgb('#fff'), null);
  assert.equal(hexToRgb(null), null);
  assert.equal(rgbToHex(300, -20, 128.6), '#ff0081');
  assert.equal(normalizeHex('#ABCDEF'), '#abcdef');
  assert.equal(normalizeHex('oops', '#123456'), '#123456');
  for (const value of [0, 0.02, 0.2, 0.5, 0.9, 1]) {
    assert.ok(Math.abs(linearToSrgb(srgbToLinear(value)) - value) < 1e-9);
  }
  const lin = hexToLinear('#000000');
  assert.deepEqual(lin, [0, 0, 0]);
  assert.ok(Math.abs(hexToLinear('#ffffff')[0] - 1) < 1e-9);
  assert.ok(clamp(5, 0, 3) === 3 && clamp(-2, 0, 3) === 0 && clamp(2, 0, 3) === 2);
});

test('parseNumberInput validates, parses decimals and clamps with a Korean message', () => {
  assert.equal(parseNumberInput('', { label: '가로' }).ok, false);
  assert.match(parseNumberInput('', { label: '가로' }).error, /가로/);
  assert.equal(parseNumberInput('abc', { label: '가로' }).ok, false);
  assert.equal(parseNumberInput('abc', { label: '가로' }).error.includes('숫자'), true);
  assert.deepEqual(parseNumberInput(' 1,5 ', { min: 0, max: 8, label: '가로' }), { ok: true, value: 1.5, clamped: false });
  const low = parseNumberInput('-3', { min: 0.15, max: 8, label: '높이' });
  assert.equal(low.ok, true);
  assert.equal(low.value, 0.15);
  assert.equal(low.clamped, true);
  assert.match(low.message, /최소/);
  const high = parseNumberInput('99', { min: 0.15, max: 8, label: '높이' });
  assert.equal(high.value, 8);
  assert.equal(high.clamped, true);
  assert.match(high.message, /최대/);
  assert.equal(parseNumberInput('0.685', { min: 0, max: 6, label: 'x' }).value, 0.685);
  assert.equal(formatNumber(1.23456, 2), '1.23');
  assert.equal(formatNumber(0.675, 3), '0.675');
});

test('validatePresetName enforces required, max length and uniqueness', () => {
  assert.deepEqual(validatePresetName('', []), { ok: false, error: '장면 이름을 입력해 주세요.' });
  assert.equal(validatePresetName('   ', []).ok, false);
  assert.equal(validatePresetName('가'.repeat(25), []).ok, false);
  assert.equal(validatePresetName('봄  컬렉션', []).ok, true);
  assert.equal(validatePresetName('봄  컬렉션', []).value, '봄 컬렉션');
  const dup = validatePresetName('봄 컬렉션', [{ name: '봄 컬렉션' }]);
  assert.equal(dup.ok, false);
  assert.match(dup.error, /이미/);
});

test('preset storage parses defensively, dedupes names and caps the list', () => {
  assert.deepEqual(parseStoredPresets('not json'), []);
  assert.deepEqual(parseStoredPresets('{"a":1}'), []);
  assert.deepEqual(parseStoredPresets('[null, {"name":"x"}, {"name":"  ","scene":{"objects":[]}}]'), []);
  const scene = defaultScene();
  const list = parseStoredPresets(JSON.stringify([
    { id: 'p', name: '첫 장면', savedAt: '2026-01-01T00:00:00.000Z', scene },
    { id: 'p', name: '첫 장면', scene },
    { name: '둘째', scene: { objects: [] } },
    { id: 'bad', name: '쓰레기', scene: 'nope' },
  ]));
  assert.equal(list.length, 2);
  assert.equal(list[0].name, '첫 장면');
  assert.notEqual(list[0].id, list[1].id);
  assert.deepEqual(list[1].scene.objects, []);
  let presets = [];
  for (let i = 0; i < 25; i++) {
    presets = addPreset(presets, { id: `id-${i}`, name: `장면 ${i}`, savedAt: '', scene });
  }
  assert.equal(presets.length, 20);
  assert.equal(presets[0].name, '장면 24');
  presets = removePreset(presets, 'id-24');
  assert.equal(presets.length, 19);
  assert.equal(presets.some((p) => p.id === 'id-24'), false);
  const reparsed = parseStoredPresets(serializePresets(presets));
  assert.equal(reparsed.length, 19);
  assert.equal(reparsed[0].scene.objects.length, 4);
});

test('scene storage round-trips and rejects broken payloads', () => {
  const scene = defaultScene();
  assert.deepEqual(parseStoredScene(serializeScene(scene)), scene);
  assert.equal(parseStoredScene('{broken'), null);
  assert.equal(parseStoredScene(''), null);
  assert.equal(parseStoredScene('null'), null);
  assert.equal(parseStoredScene(JSON.stringify({ objects: [{ type: 'box' }] })).objects.length, 1);
  assert.equal(serializeScene({ nope: true }), null);
});

test('cameraRig orbits the target and builds an orthonormal basis', () => {
  const scene = defaultScene();
  const rig = cameraRig({ ...scene, camera: { ...scene.camera, distance: 6, height: 2, azimuth: 0, focal: 50, targetY: 0.5 } }, 0.8);
  assert.ok(Math.abs(rig.pos[0]) < 1e-9);
  assert.ok(Math.abs(rig.pos[1] - 2) < 1e-9);
  assert.ok(Math.abs(rig.pos[2] - 6) < 1e-9);
  assert.ok(rig.right[0] > 0.9, 'looking toward -z, right points to +x');
  assert.ok(rig.up[1] > 0.9, 'up points upward');
  assert.ok(rig.forward[2] < 0);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  assert.ok(Math.abs(dot(rig.right, rig.forward)) < 1e-9);
  assert.ok(Math.abs(dot(rig.up, rig.forward)) < 1e-9);
  assert.ok(Math.abs(dot(rig.right, rig.up)) < 1e-9);
  const back = cross(rig.right, rig.up);
  assert.ok(Math.abs(back[0] + rig.forward[0]) < 1e-9 && Math.abs(back[1] + rig.forward[1]) < 1e-9 && Math.abs(back[2] + rig.forward[2]) < 1e-9);
  assert.ok(Math.abs(rig.tanHalfH - 18 / 50) < 1e-12);
  assert.ok(Math.abs(rig.tanHalfV - rig.tanHalfH / 0.8) < 1e-12);
  const tele = cameraRig({ ...scene, camera: { ...scene.camera, focal: 85 } }, 0.8);
  assert.ok(tele.tanHalfH < rig.tanHalfH, 'longer lens narrows the field of view');
  const side = cameraRig({ ...scene, camera: { ...scene.camera, azimuth: 90 } }, 0.8);
  assert.ok(side.pos[0] > 5 && Math.abs(side.pos[2]) < 1e-6);
});

test('lightDirection and rimDirection produce unit vectors in the right half-space', () => {
  const front = lightDirection(0, 0);
  assert.deepEqual(front.map((v) => Math.round(v * 1e6) / 1e6), [0, 0, 1]);
  for (const angle of [-180, -40, 0, 37, 180]) {
    const d = lightDirection(angle, 38);
    assert.ok(Math.abs(Math.hypot(...d) - 1) < 1e-9);
    assert.ok(d[1] > 0.5);
    const r = rimDirection(angle);
    assert.ok(Math.abs(Math.hypot(...r) - 1) < 1e-9);
    assert.ok(r[1] > 0 && r[1] < d[1], 'rim light sits lower than the key light');
  }
  assert.notDeepEqual(lightDirection(-40, 38), rimDirection(-40));
});

test('guideSegments returns composition lines inside the frame', () => {
  assert.deepEqual(guideSegments('none', 320, 400), []);
  const thirds = guideSegments('thirds', 300, 400);
  assert.equal(thirds.length, 4);
  const hasSeg = (segs, x1, y1, x2, y2) => segs.some((s) => s.x1 === x1 && s.y1 === y1 && s.x2 === x2 && s.y2 === y2);
  assert.ok(hasSeg(thirds, 100, 0, 100, 400));
  assert.ok(hasSeg(thirds, 200, 0, 200, 400));
  assert.ok(thirds.some((s) => s.x1 === 0 && s.x2 === 300 && Math.abs(s.y1 - 400 / 3) < 1e-9 && s.y1 === s.y2));
  assert.ok(thirds.some((s) => s.x1 === 0 && s.x2 === 300 && Math.abs(s.y1 - 800 / 3) < 1e-9 && s.y1 === s.y2));
  const center = guideSegments('center', 300, 400);
  assert.equal(center.length, 6);
  for (const seg of [...thirds, ...center]) {
    for (const v of Object.values(seg)) assert.ok(v >= 0 && v <= 400);
  }
});

test('describeScene summarises object counts in Korean', () => {
  assert.equal(describeScene(null), '장면 없음');
  assert.equal(describeScene({ objects: [] }), '오브젝트 없음');
  assert.equal(describeScene(defaultScene()), '상자 1 · 원기둥 1 · 구 1 · 바닥 1');
});

test('builtin templates are well-formed, distinct and return fresh scenes', () => {
  const templates = builtinTemplates();
  assert.equal(templates.length, 4);
  assert.equal(new Set(templates.map((t) => t.id)).size, 4);
  assert.equal(new Set(templates.map((t) => t.name)).size, 4);
  for (const tpl of templates) {
    assert.ok(tpl.name.length > 0 && tpl.note.length > 0);
    const a = tpl.build();
    const b = tpl.build();
    assert.deepEqual(a, b, `${tpl.id} builds deterministically`);
    assert.notEqual(a.objects, b.objects, `${tpl.id} returns independent objects`);
    assert.notEqual(a.objects[0], b.objects[0]);
    assert.deepEqual(sanitizeScene(a), a, `${tpl.id} is already sanitized`);
    assert.ok(a.objects.filter((o) => o.type !== 'plane').length >= 2, `${tpl.id} has products`);
    assert.ok(MATERIALS.every((m) => typeof m === 'string'));
  }
  const all = templates.flatMap((t) => t.build().objects.map((o) => o.type));
  assert.ok(OBJECT_TYPES.every((type) => all.includes(type)), 'templates cover every primitive');
});

test('lighting and camera presets stay inside the allowed ranges', () => {
  const scene = defaultScene();
  const lp = lightingPresets();
  const cp = cameraPresets();
  assert.equal(new Set(lp.map((p) => p.id)).size, lp.length);
  assert.equal(new Set(cp.map((p) => p.id)).size, cp.length);
  for (const p of lp) {
    const next = updateLighting(scene, p.lighting);
    assert.deepEqual(next.lighting, { ...scene.lighting, ...p.lighting });
  }
  for (const p of cp) {
    const next = updateCamera(scene, p.camera);
    assert.equal(next.camera.guide, scene.camera.guide, 'camera presets keep the guide setting');
    for (const key of Object.keys(p.camera)) assert.equal(next.camera[key], p.camera[key]);
  }
});

test('export metadata is stable and Korean-friendly', () => {
  assert.deepEqual(Object.keys(EXPORT_SIZES), ['1x', '2x']);
  assert.equal(EXPORT_SIZES['1x'].width, 720);
  assert.equal(EXPORT_SIZES['2x'].width, 1440);
  assert.equal(EXPORT_SIZES['2x'].height, 1800);
  assert.equal(exportFileName(new Date(2026, 11, 22, 9, 5, 7)), 'onecut-20261222-090507.png');
});
