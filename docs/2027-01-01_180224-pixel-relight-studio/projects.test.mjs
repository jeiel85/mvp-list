import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURRENT_KEY, MAX_PROJECTS, PROJECTS_KEY, deleteProjectFromStore, listProjects,
  loadCurrentScene, saveCurrentScene, saveProjectToStore,
} from './projects.js';
import { createScene, parseScene } from './scene.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    _map: map,
  };
}

function tinyScene() {
  const sprite = new Uint8ClampedArray(4 * 4 * 4).fill(200);
  return createScene(sprite, 4, 4, { x: 2, y: 2 });
}

test('projects save, list newest first and round-trip through parseScene', () => {
  const store = memoryStorage();
  const a = saveProjectToStore({ name: ' 횃불 장면 ', scene: tinyScene() }, store, 1000);
  assert.equal(a.ok, true);
  assert.equal(a.entry.name, '횃불 장면');
  const b = saveProjectToStore({ name: '네온 장면', scene: tinyScene() }, store, 2000);
  assert.equal(b.ok, true);
  const list = listProjects(store);
  assert.equal(list.length, 2);
  assert.equal(list[0].name, '네온 장면');
  assert.equal(list[1].name, '횃불 장면');
  const parsed = parseScene(list[0].scene);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.scene.width, 4);
});

test('project ids stay unique even within the same millisecond', () => {
  const store = memoryStorage();
  const a = saveProjectToStore({ name: '첫째', scene: tinyScene() }, store, 5000);
  const b = saveProjectToStore({ name: '둘째', scene: tinyScene() }, store, 5000);
  assert.equal(a.ok && b.ok, true);
  assert.notEqual(a.entry.id, b.entry.id);
  assert.equal(listProjects(store).length, 2);
});

test('project list is capped and keeps the newest entries', () => {
  const store = memoryStorage();
  for (let i = 0; i < MAX_PROJECTS + 3; i++) {
    const res = saveProjectToStore({ name: `장면 ${i}`, scene: tinyScene() }, store, 1000 + i);
    assert.equal(res.ok, true);
  }
  const list = listProjects(store);
  assert.equal(list.length, MAX_PROJECTS);
  assert.equal(list[0].name, `장면 ${MAX_PROJECTS + 2}`);
  assert.ok(!list.some((p) => p.name === '장면 0'));
});

test('empty names and full or broken storage fail with Korean errors', () => {
  const store = memoryStorage();
  const empty = saveProjectToStore({ name: '   ', scene: tinyScene() }, store);
  assert.equal(empty.ok, false);
  assert.match(empty.error, /이름/);
  const full = {
    getItem: () => null,
    setItem: () => { throw new Error('QuotaExceeded'); },
  };
  const res = saveProjectToStore({ name: '장면', scene: tinyScene() }, full);
  assert.equal(res.ok, false);
  assert.match(res.error, /저장 공간/);
  const noStore = saveProjectToStore({ name: '장면', scene: tinyScene() }, null);
  assert.equal(noStore.ok, false);
});

test('deleting a project removes only that entry and reports missing ids', () => {
  const store = memoryStorage();
  const a = saveProjectToStore({ name: 'A', scene: tinyScene() }, store, 10);
  saveProjectToStore({ name: 'B', scene: tinyScene() }, store, 20);
  const del = deleteProjectFromStore(a.entry.id, store);
  assert.equal(del.ok, true);
  assert.deepEqual(listProjects(store).map((p) => p.name), ['B']);
  const missing = deleteProjectFromStore('nope', store);
  assert.equal(missing.ok, false);
  assert.match(missing.error, /찾지/);
});

test('corrupt project storage is ignored instead of throwing', () => {
  const store = memoryStorage();
  store.setItem(PROJECTS_KEY, '{broken');
  assert.deepEqual(listProjects(store), []);
  store.setItem(PROJECTS_KEY, JSON.stringify([{ id: 1 }, null, { id: 'ok', name: 'x', scene: {} }]));
  assert.equal(listProjects(store).length, 1);
});

test('current scene autosave round-trips and rejects corrupt data', () => {
  const store = memoryStorage();
  const scene = tinyScene();
  scene.heightMap[0] = 0.5;
  assert.equal(saveCurrentScene(scene, store), true);
  const loaded = loadCurrentScene(store);
  assert.ok(loaded);
  assert.equal(loaded.width, 4);
  assert.ok(Math.abs(loaded.heightMap[0] - 0.5) < 0.002);
  store.setItem(CURRENT_KEY, '{"app":"wrong"}');
  assert.equal(loadCurrentScene(store), null);
  assert.equal(loadCurrentScene(null), null);
});
