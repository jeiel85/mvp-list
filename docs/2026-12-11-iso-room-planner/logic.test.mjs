import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyze,
  computeFloorPolygon,
  createEmptyState,
  exampleState,
  furnitureCorners,
  hitTest,
  polygonArea,
  polygonDistance,
  rotateFurniture,
  sanitizeState,
  snapPoint,
  snapValue,
  totalWallLength,
  wallCorners,
  wallLength,
} from './logic.js';

function wall(id, x1, y1, x2, y2, thickness = 0.12) {
  return { id, x1, y1, x2, y2, height: 2.4, thickness };
}

function closedRoom() {
  const state = createEmptyState();
  state.walls = [
    wall('w1', 0, 0, 4, 0),
    wall('w2', 4, 0, 4, 3),
    wall('w3', 4, 3, 0, 3),
    wall('w4', 0, 3, 0, 0),
  ];
  return state;
}

test('snapValue rounds to the nearest grid step', () => {
  assert.equal(snapValue(0.37), 0.25);
  assert.equal(snapValue(0.4), 0.5);
  assert.equal(snapPoint({ x: 1.13, y: -0.07 }, true).x, 1.25);
  assert.equal(snapPoint({ x: 1.13, y: -0.07 }, false).x, 1.13);
});

test('wall length and total length are measured in metres', () => {
  assert.equal(wallLength(wall('a', 0, 0, 3, 4)), 5);
  assert.equal(totalWallLength([wall('a', 0, 0, 3, 4), wall('b', 0, 0, 0, 2)]), 7);
});

test('wall corners account for thickness', () => {
  const corners = wallCorners(wall('a', 0, 0, 2, 0, 0.2));
  assert.equal(corners.length, 4);
  const ys = corners.map((p) => p.y).sort((a, b) => a - b);
  assert.ok(Math.abs(ys[0] + 0.1) < 1e-9);
  assert.ok(Math.abs(ys[3] - 0.1) < 1e-9);
});

test('furniture rotation swaps footprint width and depth', () => {
  const bed = { id: 'f', type: 'bed', x: 0, y: 0, w: 1.5, d: 2, rotation: 0 };
  const flat = furnitureCorners(bed);
  const turned = furnitureCorners(rotateFurniture(bed, 90));
  const widthOf = (corners) => Math.max(...corners.map((p) => p.x)) - Math.min(...corners.map((p) => p.x));
  assert.ok(Math.abs(widthOf(flat) - 1.5) < 1e-9);
  assert.ok(Math.abs(widthOf(turned) - 2) < 1e-9);
  assert.equal(rotateFurniture({ ...bed, rotation: 270 }, 90).rotation, 0);
});

test('closed walls produce a floor polygon and area', () => {
  const polygon = computeFloorPolygon(closedRoom().walls);
  assert.equal(polygon.length, 4);
  assert.equal(polygonArea(polygon), 12);
  assert.equal(analyze(closedRoom()).area, 12);
});

test('open walls do not produce an area', () => {
  const state = createEmptyState();
  state.walls = [wall('a', 0, 0, 4, 0), wall('b', 4, 0, 4, 3)];
  assert.equal(computeFloorPolygon(state.walls), null);
  assert.equal(analyze(state).area, null);
});

test('analysis reports overlapping walls and furniture', () => {
  const state = closedRoom();
  state.furniture = [{ id: 'f', type: 'bed', x: 0.2, y: 1.5, w: 1.5, d: 2, rotation: 0 }];
  const result = analyze(state);
  assert.ok(result.warnings.some((w) => w.level === 'error' && w.text.includes('겹칩니다')));
});

test('analysis warns when furniture leaves a narrow walkway', () => {
  const state = closedRoom();
  state.furniture = [
    { id: 'a', type: 'bed', x: 2, y: 1.2, w: 1.5, d: 2, rotation: 0 },
    { id: 'b', type: 'desk', x: 2, y: 2.55, w: 1.2, d: 0.6, rotation: 0 },
  ];
  const result = analyze(state);
  assert.equal(result.warnings.length, 1);
  assert.equal(result.warnings[0].level, 'warn');
  assert.match(result.warnings[0].text, /통로/);
});

test('hit testing finds endpoints, bodies, and furniture', () => {
  const single = createEmptyState();
  single.walls = [wall('w1', 0, 0, 4, 0)];
  assert.deepEqual(hitTest(single, { x: 0.02, y: 0.02 }, 0.1), { kind: 'wall', id: 'w1', part: 'start' });
  assert.deepEqual(hitTest(single, { x: 3.98, y: 0.02 }, 0.1), { kind: 'wall', id: 'w1', part: 'end' });
  assert.deepEqual(hitTest(single, { x: 2, y: 0.01 }, 0.1), { kind: 'wall', id: 'w1', part: 'body' });
  const state = closedRoom();
  state.furniture = [{ id: 'f', type: 'desk', x: 2, y: 1.5, w: 1.2, d: 0.6, rotation: 0 }];
  assert.deepEqual(hitTest(state, { x: 2, y: 1.5 }, 0.1), { kind: 'furniture', id: 'f' });
  assert.equal(hitTest(state, { x: 2, y: 2 }, 0.1), null);
});

test('sanitizeState rejects junk and clamps values', () => {
  assert.deepEqual(sanitizeState(null).walls, []);
  const state = sanitizeState({
    wallHeight: 99,
    wallThickness: -1,
    furnitureType: 'rocket',
    walls: [{ id: 'a', x1: 0, y1: 0, x2: Number.NaN, y2: 2 }],
    furniture: [{ type: 'bed', x: 3, y: 4, rotation: 900 }],
  });
  assert.equal(state.wallHeight, 5);
  assert.equal(state.wallThickness, 0.04);
  assert.equal(state.furnitureType, 'bed');
  assert.equal(state.walls.length, 0);
  assert.equal(state.furniture.length, 1);
  assert.equal(state.furniture[0].rotation, 359);
  assert.equal(state.furniture[0].w, 1.5);
});

test('polygon distance is zero for overlapping shapes', () => {
  const a = furnitureCorners({ type: 'bed', x: 0, y: 0, w: 1, d: 1, rotation: 0 });
  const b = furnitureCorners({ type: 'bed', x: 0.5, y: 0, w: 1, d: 1, rotation: 0 });
  const c = furnitureCorners({ type: 'bed', x: 3, y: 0, w: 1, d: 1, rotation: 0 });
  assert.equal(polygonDistance(a, b), 0);
  assert.equal(polygonDistance(a, c), 2);
});

test('example plan is valid and closes a room', () => {
  const state = exampleState();
  const result = analyze(state);
  assert.equal(result.area, 4.5 * 3.6);
  assert.ok(result.wallLength > 16);
  assert.equal(result.furnitureCount, 3);
  assert.equal(result.warnings.length, 0);
});
