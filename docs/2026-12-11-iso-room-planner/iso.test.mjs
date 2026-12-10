import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIsoScene, projectPoint, sceneToSvg } from './iso.js';
import { createEmptyState, exampleState } from './logic.js';

test('isometric projection maps axes symmetrically', () => {
  const origin = projectPoint(0, 0, 0);
  assert.ok(Math.abs(origin.x) < 1e-9);
  assert.ok(Math.abs(origin.y) < 1e-9);
  const east = projectPoint(1, 0, 0);
  const south = projectPoint(0, 1, 0);
  const up = projectPoint(0, 0, 1);
  assert.ok(east.x > 0 && east.y > 0);
  assert.ok(south.x < 0 && south.y > 0);
  assert.equal(up.y, -1);
  assert.ok(Math.abs(east.x + south.x) < 1e-9);
});

test('scene contains walls, furniture, and a floor for a closed room', () => {
  const scene = buildIsoScene(exampleState());
  assert.ok(scene.faces.length > 30);
  assert.ok(scene.floorPolygon.length === 4);
  assert.ok(scene.faces.some((face) => face.floor));
  assert.ok(scene.bounds.maxX > scene.bounds.minX);
  assert.ok(scene.bounds.maxY > scene.bounds.minY);
});

test('empty scene is safe and still gives a view box', () => {
  const scene = buildIsoScene(createEmptyState());
  assert.equal(scene.faces.length, 0);
  assert.equal(scene.floorPolygon, null);
  const svg = sceneToSvg(createEmptyState());
  assert.match(svg, /<svg/);
  assert.match(svg, /viewBox=/);
});

test('SVG export writes polygons with escaped title', () => {
  const svg = sceneToSvg(exampleState(), { title: '우리 집 <계획>' });
  assert.match(svg, /<polygon/);
  assert.match(svg, /우리 집 &lt;계획&gt;/);
  assert.match(svg, /role="img"/);
  assert.doesNotMatch(svg, /<계획>/);
});
