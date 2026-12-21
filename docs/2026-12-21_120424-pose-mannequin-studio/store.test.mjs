import test from 'node:test';
import assert from 'node:assert/strict';
import { createPoseStore, sanitizeRecord, loadPrefs, savePrefs, newId, MAX_SAVED } from './store.mjs';
import { neutralPose, applyPreset, DEFAULT_PROPORTIONS, posesEqual } from './logic.mjs';

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

const clock = () => {
  let t = 1700000000000;
  return () => (t += 1000);
};

test('saving a pose stores name, pose, proportions, thumb and timestamp', () => {
  const storage = memoryStorage();
  const store = createPoseStore(storage, { now: clock() });
  const pose = applyPreset('wave');
  const res = store.save({
    name: '  손 흔드는   친구 ', pose, proportions: { ...DEFAULT_PROPORTIONS, height: 1.1 },
    thumb: '<svg xmlns="http://www.w3.org/2000/svg"><circle r="1"/></svg>',
  });
  assert.equal(res.ok, true);
  assert.equal(res.record.name, '손 흔드는 친구');
  assert.ok(posesEqual(res.record.pose, pose));
  assert.equal(res.record.proportions.height, 1.1);
  assert.ok(res.record.thumb.startsWith('<svg'));
  assert.equal(typeof res.record.createdAt, 'number');
  assert.equal(JSON.parse(storage.map.get('pms.poses.v1')).length, 1);
  const list = store.list();
  assert.equal(list.length, 1);
  assert.equal(list[0].id, res.record.id);
});

test('newest saved pose comes first and list survives a fresh store instance', () => {
  const storage = memoryStorage();
  const now = clock();
  const store = createPoseStore(storage, { now });
  store.save({ name: '첫 번째', pose: neutralPose(), proportions: DEFAULT_PROPORTIONS });
  store.save({ name: '두 번째', pose: applyPreset('sit'), proportions: DEFAULT_PROPORTIONS });
  const again = createPoseStore(storage, { now });
  const names = again.list().map((r) => r.name);
  assert.deepEqual(names, ['두 번째', '첫 번째']);
});

test('invalid names are rejected with Korean messages and nothing is stored', () => {
  const storage = memoryStorage();
  const store = createPoseStore(storage, { now: clock() });
  const empty = store.save({ name: '   ', pose: neutralPose(), proportions: DEFAULT_PROPORTIONS });
  assert.equal(empty.ok, false);
  assert.match(empty.error, /이름/);
  const long = store.save({ name: '가'.repeat(25), pose: neutralPose(), proportions: DEFAULT_PROPORTIONS });
  assert.equal(long.ok, false);
  assert.match(long.error, /24자/);
  assert.equal(store.save({ name: null, pose: neutralPose() }).ok, false);
  assert.equal(store.list().length, 0);
});

test('save sanitizes bad pose and proportion values before storing', () => {
  const store = createPoseStore(memoryStorage(), { now: clock() });
  const res = store.save({
    name: '이상한 값', pose: { x: 99999, torso: -999, shoulderL: 'oops' },
    proportions: { height: 5, arms: -3, head: 'big' },
  });
  assert.equal(res.ok, true);
  assert.equal(res.record.pose.x, 510);
  assert.equal(res.record.pose.torso, -40);
  assert.equal(res.record.pose.shoulderL, 13);
  assert.equal(res.record.proportions.height, 1.15);
  assert.equal(res.record.proportions.arms, 0.8);
  assert.equal(res.record.proportions.head, 1);
});

test('remove deletes one pose and clear empties the library', () => {
  const storage = memoryStorage();
  const store = createPoseStore(storage, { now: clock() });
  const a = store.save({ name: 'A', pose: neutralPose(), proportions: DEFAULT_PROPORTIONS }).record;
  const b = store.save({ name: 'B', pose: applyPreset('jump'), proportions: DEFAULT_PROPORTIONS }).record;
  const afterRemove = store.remove(a.id);
  assert.deepEqual(afterRemove.map((r) => r.id), [b.id]);
  assert.equal(store.list().length, 1);
  assert.deepEqual(store.remove('missing').map((r) => r.id), [b.id]);
  assert.deepEqual(store.clear(), []);
  assert.equal(store.list().length, 0);
});

test('library refuses more than the maximum number of poses', () => {
  const storage = memoryStorage();
  const store = createPoseStore(storage, { now: clock(), max: 2 });
  assert.equal(store.save({ name: '하나', pose: neutralPose(), proportions: DEFAULT_PROPORTIONS }).ok, true);
  assert.equal(store.save({ name: '둘', pose: neutralPose(), proportions: DEFAULT_PROPORTIONS }).ok, true);
  const third = store.save({ name: '셋', pose: neutralPose(), proportions: DEFAULT_PROPORTIONS });
  assert.equal(third.ok, false);
  assert.match(third.error, /최대 2개/);
  assert.equal(store.list().length, 2);
  assert.ok(MAX_SAVED >= 10);
});

test('corrupted or hostile stored data never throws and is sanitized', () => {
  assert.deepEqual(createPoseStore(memoryStorage({ 'pms.poses.v1': '{not json' })).list(), []);
  assert.deepEqual(createPoseStore(memoryStorage({ 'pms.poses.v1': '{"a":1}' })).list(), []);
  const raw = JSON.stringify([
    null, 7, 'x', [], { name: '' }, { name: 123 },
    { id: 'ok1', name: '  살아남은 자세 ', pose: { torso: 500 }, proportions: null, thumb: 5, createdAt: 'yesterday' },
    { id: 'ok1', name: '중복 아이디', pose: {} },
    { name: '아이디 없음', pose: applyPreset('sit') },
  ]);
  const list = createPoseStore(memoryStorage({ 'pms.poses.v1': raw })).list();
  assert.equal(list.length, 2);
  assert.equal(list[0].id, 'ok1');
  assert.equal(list[0].name, '살아남은 자세');
  assert.equal(list[0].pose.torso, 40);
  assert.equal(list[0].thumb, '');
  assert.equal(list[0].createdAt, 0);
  assert.ok(list[1].id.length > 0 && list[1].id !== 'ok1');
  assert.ok(posesEqual(list[1].pose, applyPreset('sit')));
});

test('storage write failures return a clear error instead of throwing', () => {
  let writes = 0;
  const broken = {
    getItem: () => null,
    setItem: () => { writes++; throw new Error('QuotaExceededError'); },
  };
  const store = createPoseStore(broken, { now: clock() });
  const res = store.save({ name: '저장 실패', pose: neutralPose(), proportions: DEFAULT_PROPORTIONS });
  assert.equal(res.ok, false);
  assert.match(res.error, /저장 공간/);
  assert.equal(writes, 1);
  assert.deepEqual(store.list(), []);
  const throwingRead = createPoseStore({ getItem() { throw new Error('denied'); }, setItem() {} });
  assert.deepEqual(throwingRead.list(), []);
});

test('sanitizeRecord truncates overly long names and ids', () => {
  const rec = sanitizeRecord({ id: 'i'.repeat(200), name: '가'.repeat(80), pose: {}, proportions: {}, thumb: 'x' });
  assert.equal([...rec.name].length, 24);
  assert.equal(rec.id.length, 48);
  assert.equal(sanitizeRecord(null), null);
  assert.equal(sanitizeRecord({ name: 5 }), null);
});

test('newId produces distinct ids', () => {
  const ids = new Set(Array.from({ length: 50 }, () => newId()));
  assert.equal(ids.size, 50);
});

test('preferences round-trip and fall back safely', () => {
  const storage = memoryStorage();
  assert.deepEqual(loadPrefs(storage), { proportions: { ...DEFAULT_PROPORTIONS }, onion: true });
  savePrefs(storage, { proportions: { height: 9, legs: 1.1 }, onion: false });
  const prefs = loadPrefs(storage);
  assert.equal(prefs.onion, false);
  assert.equal(prefs.proportions.height, 1.15);
  assert.equal(prefs.proportions.legs, 1.1);
  assert.equal(prefs.proportions.arms, 1);
  assert.deepEqual(loadPrefs(memoryStorage({ 'pms.prefs.v1': 'broken' })), { proportions: { ...DEFAULT_PROPORTIONS }, onion: true });
  assert.equal(savePrefs({ setItem() { throw new Error('nope'); } }, { proportions: {}, onion: true }), false);
});
