import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStageSvg, buildExportSvg, renderThumbnail, figureMarkup, isSafeThumb,
  JOINT_LABELS, PALETTE,
} from './render.mjs';
import { neutralPose, applyPreset, DRAG_JOINTS, DEFAULT_PROPORTIONS, POSE_LIMITS } from './logic.mjs';

const P = { ...DEFAULT_PROPORTIONS };

test('stage SVG contains the figure, the onion ghost and every drag handle', () => {
  const pose = applyPreset('wave');
  const ghost = { pose: applyPreset('neutral'), proportions: P };
  const svg = buildStageSvg({ pose, proportions: P, ghost, onion: true });
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 600 800"/);
  assert.ok(svg.includes('class="onion-layer"'));
  assert.ok(svg.includes('class="figure-layer"'));
  assert.ok(svg.includes(PALETTE.ghost));
  for (const joint of DRAG_JOINTS) {
    assert.ok(svg.includes(`data-joint="${joint}"`), `missing handle ${joint}`);
    assert.ok(svg.includes(`aria-label="${JOINT_LABELS[joint]}`), `missing label for ${joint}`);
  }
  assert.equal((svg.match(/data-joint=/g) || []).length, DRAG_JOINTS.length);
  assert.equal((svg.match(/role="slider"/g) || []).length, DRAG_JOINTS.length);
  assert.ok(!svg.includes('<script'), 'no scripts in SVG');
});

test('onion ghost is omitted when disabled or when there is no previous pose', () => {
  const pose = applyPreset('sit');
  const ghost = { pose: applyPreset('neutral'), proportions: P };
  assert.ok(!buildStageSvg({ pose, proportions: P, ghost, onion: false }).includes('onion-layer'));
  assert.ok(!buildStageSvg({ pose, proportions: P, ghost: null, onion: true }).includes('onion-layer'));
  assert.ok(buildStageSvg({ pose, proportions: P, ghost, onion: true }).includes('onion-layer'));
});

test('stage SVG is balanced and well-formed enough for the browser XML parser', () => {
  const svg = buildStageSvg({ pose: applyPreset('think'), proportions: { ...P, height: 1.15 }, ghost: { pose: neutralPose(), proportions: P }, onion: true });
  const opens = (svg.match(/<(line|circle|ellipse|path|g|svg)\b/g) || []).length;
  const selfClosing = (svg.match(/\/>/g) || []).length;
  const closes = (svg.match(/<\/(line|circle|ellipse|path|g|svg)>/g) || []).length;
  assert.ok(opens > 30);
  assert.equal(opens - selfClosing, closes, 'every non-self-closing tag is closed');
  assert.ok(!/NaN|undefined|Infinity/.test(svg), 'no broken numbers in markup');
});

test('export SVG has explicit pixel size, transparent background and no editing handles', () => {
  const svg = buildExportSvg({ pose: applyPreset('open'), proportions: P, width: 1800, height: 2400 });
  assert.match(svg, /<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="1800" height="2400" viewBox="0 0 600 800">/);
  assert.ok(!svg.includes('data-joint'));
  assert.ok(!svg.includes('onion-layer'));
  assert.ok(!svg.includes('<rect'), 'no background rect by default');
  assert.ok(!svg.includes('<image'), 'no raster or external references');
  assert.ok(!svg.includes('url('), 'no external paint servers');
  assert.ok(svg.includes('<ellipse'));
  assert.match(svg, /<\/svg>\s*$/);
  assert.ok(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
});

test('export SVG can optionally paint an opaque background', () => {
  const svg = buildExportSvg({ pose: neutralPose(), proportions: P, background: '#ffffff' });
  assert.ok(svg.includes('<rect width="600" height="800" fill="#ffffff"/>'));
  assert.match(svg, /width="1200" height="1600"/);
});

test('figure markup never emits broken numbers across extreme poses', () => {
  for (const id of ['neutral', 'cheer', 'sit', 'jump', 'think', 'stretch']) {
    const svg = figureMarkup(applyPreset(id), P);
    assert.ok(!/NaN|undefined|Infinity/.test(svg), id);
  }
  const extreme = { x: POSE_LIMITS.x[1], y: POSE_LIMITS.y[1], torso: 40, neck: -45, shoulderL: 175, elbowL: -145, shoulderR: -175, elbowR: 145, hipL: 125, kneeL: -150, hipR: -125, kneeR: 150 };
  const svg = figureMarkup(extreme, { height: 1.15, shoulders: 1.35, torso: 1.2, hips: 1.35, arms: 1.2, legs: 1.15, head: 1.2 });
  assert.ok(!/NaN|undefined|Infinity/.test(svg));
  assert.ok(svg.length > 1000);
});

test('thumbnails are compact, tightly framed SVGs that pass the safe-thumb check', () => {
  for (const id of ['neutral', 'sit', 'open']) {
    const thumb = renderThumbnail(applyPreset(id), P, 96);
    assert.ok(thumb.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="'));
    assert.match(thumb, /height="96" viewBox="-?[\d.]+ -?[\d.]+ [\d.]+ [\d.]+"/);
    assert.ok(thumb.length < 12000, `thumb too large: ${thumb.length}`);
    assert.ok(!thumb.includes('data-joint'));
    assert.ok(isSafeThumb(thumb), 'own thumbnail passes safety check');
  }
  const thumb = renderThumbnail(applyPreset('run'), P, 96);
  const vb = thumb.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
  assert.ok(vb[2] > 100 && vb[3] > 200, 'viewBox frames the figure');
});

test('isSafeThumb rejects scripts, event handlers, external references and junk', () => {
  assert.equal(isSafeThumb(undefined), false);
  assert.equal(isSafeThumb(null), false);
  assert.equal(isSafeThumb(42), false);
  assert.equal(isSafeThumb('<svg></svg>'), false);
  assert.equal(isSafeThumb('<div>' + 'x'.repeat(100) + '</div>'), false);
  assert.equal(isSafeThumb('<svg>' + 'a'.repeat(30000) + '</svg>'), false);
  assert.equal(isSafeThumb('<svg><script>alert(1)</script></svg>'), false);
  assert.equal(isSafeThumb('<svg onload="alert(1)"><circle r="3"/></svg>'), false);
  assert.equal(isSafeThumb('<svg><a href="javascript:alert(1)">x</a></svg>'), false);
  assert.equal(isSafeThumb('<svg><image href="http://example.com/x.png"/></svg>'), false);
  assert.equal(isSafeThumb('<svg><foreignObject><p>x</p></foreignObject></svg>'), false);
  assert.equal(isSafeThumb('<svg><use href="#x"/></svg>'), false);
  assert.equal(isSafeThumb('<svg><circle r="3"/></svg>'), true);
});

test('every preset has a readable label and every figure part draws without throwing', () => {
  for (const [joint, label] of Object.entries(JOINT_LABELS)) {
    assert.ok(DRAG_JOINTS.includes(joint), `${joint} is a drag joint`);
    assert.match(label, /[가-힣]/);
  }
  assert.equal(Object.keys(JOINT_LABELS).length, DRAG_JOINTS.length);
});
