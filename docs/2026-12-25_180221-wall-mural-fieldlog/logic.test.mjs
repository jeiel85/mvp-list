import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from './logic.js';

const rect = (x, y, w, h) => ({ x, y, w, h });

test('validateProjectInput: 이름은 필수이고 앞뒤 공백을 정리한다', () => {
  const bad = L.validateProjectInput({ title: '   ' });
  assert.equal(bad.ok, false);
  assert.match(bad.errors.title, /이름/);
  const good = L.validateProjectInput({ title: '  골목 담장  ', location: ' 서울 마포  ', note: '메모' });
  assert.equal(good.ok, true);
  assert.deepEqual(good.value, { title: '골목 담장', location: '서울 마포', note: '메모' });
  const long = L.validateProjectInput({ title: '가'.repeat(61) });
  assert.equal(long.ok, false);
  assert.match(long.errors.title, /60자/);
});

test('validateYear: 빈 값 허용, 4자리 숫자와 범위 검사', () => {
  assert.equal(L.validateYear('').ok, true);
  assert.equal(L.validateYear('   ').ok, true);
  assert.equal(L.validateYear('1998').ok, true);
  assert.equal(L.validateYear('1900').ok, true);
  assert.equal(L.validateYear('2100').ok, true);
  assert.equal(L.validateYear('1899').ok, false);
  assert.equal(L.validateYear('2101').ok, false);
  assert.equal(L.validateYear('98').ok, false);
  assert.equal(L.validateYear('1998a').ok, false);
});

test('validateImageFile: 허용 형식과 15MB 제한', () => {
  assert.equal(L.validateImageFile({ type: 'image/jpeg', size: 1000 }).ok, true);
  assert.equal(L.validateImageFile({ type: 'image/png', size: 1000 }).ok, true);
  assert.equal(L.validateImageFile({ type: 'image/webp', size: 1000 }).ok, true);
  assert.equal(L.validateImageFile({ type: 'application/pdf', size: 1000 }).ok, false);
  assert.equal(L.validateImageFile({ type: 'image/gif', size: 1000 }).ok, false);
  assert.equal(L.validateImageFile({ type: 'image/jpeg', size: 0 }).ok, false);
  assert.equal(L.validateImageFile({ type: 'image/jpeg', size: L.MAX_IMAGE_BYTES + 1 }).ok, false);
});

test('normalizeRect: 역방향 드래그와 경계 고정', () => {
  const r = L.normalizeRect(0.8, 0.9, 0.2, 0.1);
  assert.deepEqual(r, { x: 0.2, y: 0.1, w: 0.6, h: 0.8 });
  const clamped = L.normalizeRect(-1, -0.5, 2, 1.5);
  assert.deepEqual(clamped, { x: 0, y: 0, w: 1, h: 1 });
  assert.equal(L.isDrawableRect(r), true);
  assert.equal(L.isDrawableRect(rect(0, 0, 0.01, 0.5)), false);
  assert.equal(L.isDrawableRect(null), false);
});

test('defaultPanelRect: 순서대로 겹치지 않는 기본 영역을 만든다', () => {
  const a = L.defaultPanelRect(0);
  const b = L.defaultPanelRect(1);
  assert.deepEqual(a, { x: 0.07, y: 0.1, w: 0.28, h: 0.25 });
  assert.equal(L.isDrawableRect(a), true);
  assert.equal(a.x + a.w <= b.x, true);
  const far = L.defaultPanelRect(100);
  assert.equal(L.isDrawableRect(far), true);
  assert.equal(far.x + far.w <= 1, true);
  assert.equal(far.y + far.h <= 1, true);
  assert.deepEqual(L.defaultPanelRect(-3), a);
});

test('createProject / createPhoto: 기본 구조', () => {
  const p = L.createProject({ title: '벽 A', location: '골목' }, 'wall-1', '2026-01-01T00:00:00.000Z');
  assert.equal(p.id, 'wall-1');
  assert.equal(p.title, '벽 A');
  assert.equal(p.createdAt, p.updatedAt);
  assert.deepEqual(p.photos, []);
  const ph = L.createPhoto({ id: 'ph-1', label: ' 첫 기록 ', date: '2026-01-02', image: 'data:image/jpeg;base64,xx', width: 800, height: 600 });
  assert.equal(ph.label, '첫 기록');
  assert.equal(ph.date, '2026-01-02');
  assert.deepEqual(ph.panels, []);
  assert.equal(L.createPhoto({ image: 'x', date: '나쁜날짜' }).date, '');
});

test('defaultPhotoLabel: 날짜 기록 이름이 겹치면 번호를 붙인다', () => {
  const photos = [{ label: '2026-12-25 기록' }, { label: '2026-12-25 기록 2' }];
  assert.equal(L.defaultPhotoLabel([], '2026-12-25'), '2026-12-25 기록');
  assert.equal(L.defaultPhotoLabel(photos, '2026-12-25'), '2026-12-25 기록 3');
});

test('패널 추가·수정·삭제는 원본을 바꾸지 않는다', () => {
  const photo = L.createPhoto({ id: 'ph', label: '기록', image: 'x', date: '2026-01-01' });
  const panel = L.createPanel({ id: 'p1', rect: rect(0.1, 0.2, 0.3, 0.4), label: '패널 1' });
  const added = L.addPanel(photo, panel);
  assert.equal(photo.panels.length, 0);
  assert.equal(added.panels.length, 1);
  const updated = L.updatePanel(added, 'p1', { artist: '김벽', year: '1998', id: '해킹', x: 0.9 });
  assert.equal(updated.panels[0].artist, '김벽');
  assert.equal(updated.panels[0].year, '1998');
  assert.equal(updated.panels[0].id, 'p1');
  assert.equal(updated.panels[0].x, 0.1);
  assert.equal(added.panels[0].artist, '');
  const removed = L.removePanel(updated, 'p1');
  assert.equal(removed.panels.length, 0);
  assert.equal(updated.panels.length, 1);
});

test('nextPanelLabel: 비어 있는 가장 작은 번호를 다시 쓴다', () => {
  assert.equal(L.nextPanelLabel([]), '패널 1');
  assert.equal(L.nextPanelLabel([{ label: '패널 1' }, { label: '패널 3' }]), '패널 2');
  assert.equal(L.nextPanelLabel([{ label: '패널 1' }, { label: '패널 2' }]), '패널 3');
});

test('hitTest: 겹친 패널 중 위에 있는 것을 찾고 바깥은 null', () => {
  const panels = [
    { id: 'a', ...rect(0.1, 0.1, 0.5, 0.5) },
    { id: 'b', ...rect(0.3, 0.3, 0.4, 0.4) },
  ];
  assert.equal(L.hitTest(panels, 0.35, 0.35).id, 'b');
  assert.equal(L.hitTest(panels, 0.15, 0.15).id, 'a');
  assert.equal(L.hitTest(panels, 0.9, 0.9), null);
  assert.equal(L.hitTest([], 0.5, 0.5), null);
});

test('copyPanels: 새 id를 만들고 원본과 분리된 복사본을 돌려준다', () => {
  const src = [{ id: 'old', ...rect(0.1, 0.1, 0.2, 0.2), label: '패널 1', artist: '이작가', year: '2001', description: '설명', condition: '양호' }];
  const copied = L.copyPanels(src, 'new-ph');
  assert.equal(copied[0].id, 'new-ph-1');
  assert.equal(copied[0].artist, '이작가');
  copied[0].condition = '바람';
  assert.equal(src[0].condition, '양호');
  assert.equal(src[0].id, 'old');
});

test('사진 추가·교체·삭제와 프로젝트 요약', () => {
  let project = L.createProject({ title: '벽' }, 'w1');
  const ph1 = L.createPhoto({ id: 'ph1', label: '봄', image: 'x', width: 10, height: 10 });
  const p1 = L.createPanel({ id: 'p1', rect: rect(0.1, 0.1, 0.2, 0.2), label: '패널 1' });
  const withPanel = L.updatePanel(L.addPanel(ph1, p1), 'p1', { artist: '박작가' });
  project = L.addPhotoToProject(project, withPanel);
  const ph2 = L.createPhoto({ id: 'ph2', label: '가을', image: 'y', width: 10, height: 10 });
  project = L.addPhotoToProject(project, ph2);
  assert.equal(project.photos.length, 2);
  const sum = L.summarizeProject(project);
  assert.equal(sum.photoCount, 2);
  assert.equal(sum.panelCount, 1);
  assert.deepEqual(sum.artists, ['박작가']);
  const replaced = L.replacePhoto(project, { ...ph2, label: '가을 늦게' });
  assert.equal(replaced.photos[1].label, '가을 늦게');
  assert.equal(project.photos[1].label, '가을');
  const removed = L.removePhotoFromProject(replaced, 'ph1');
  assert.deepEqual(removed.photos.map((p) => p.id), ['ph2']);
});

test('compareDefaults: 두 장 이상일 때 서로 다른 사진을 고른다', () => {
  const photos = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(L.compareDefaults(photos, null, null), { aId: 'a', bId: 'c' });
  assert.deepEqual(L.compareDefaults(photos, 'b', 'b'), { aId: 'b', bId: 'a' });
  assert.deepEqual(L.compareDefaults(photos, 'zzz', 'c'), { aId: 'a', bId: 'c' });
  assert.deepEqual(L.compareDefaults([{ id: 'only' }], 'only', 'only'), { aId: 'only', bId: null });
  assert.deepEqual(L.compareDefaults([], null, null), { aId: null, bId: null });
});

test('sourceCropForCover: 가로·세로 비율 차이를 중앙 크롭으로 맞춘다', () => {
  assert.deepEqual(L.sourceCropForCover(1000, 500, 500, 500), { sx: 250, sy: 0, sw: 500, sh: 500 });
  assert.deepEqual(L.sourceCropForCover(400, 800, 800, 400), { sx: 0, sy: 300, sw: 400, sh: 200 });
  assert.deepEqual(L.sourceCropForCover(800, 600, 400, 300), { sx: 0, sy: 0, sw: 800, sh: 600 });
  assert.deepEqual(L.sourceCropForCover(0, 100, 100, 100), { sx: 0, sy: 0, sw: 0, sh: 0 });
});

test('sanitizeFilename: 위험 문자를 바꾸고 빈 이름은 기본값', () => {
  assert.equal(L.sanitizeFilename('벽면 A/B: 1막?'), '벽면_A_B_1막');
  assert.equal(L.sanitizeFilename('   '), '벽화기록');
  assert.equal(L.sanitizeFilename('a\\b*c"d<e>f|g'), 'a_b_c_d_e_f_g');
});

test('todayISO: 현지 날짜를 YYYY-MM-DD로 만든다', () => {
  assert.equal(L.todayISO(new Date(2026, 11, 25, 9, 30)), '2026-12-25');
  assert.equal(L.todayISO(new Date(2026, 0, 3, 23, 59)), '2026-01-03');
});

test('serializeProject → parseBackup 왕복', () => {
  const project = L.createProject({ title: '골목 벽', location: '부산', note: '메모' }, 'old-id', '2026-01-01T00:00:00.000Z');
  const photo = L.createPhoto({ id: 'ph', label: '첫 기록', date: '2026-01-02', image: 'data:image/jpeg;base64,AAAA', width: 800, height: 600 });
  const panel = L.createPanel({ id: 'p1', rect: rect(0.1, 0.2, 0.3, 0.4), label: '큰 얼굴' });
  const withMeta = L.updatePanel(L.addPanel(photo, panel), 'p1', { artist: '김벽', year: '1998', description: '설명', condition: '일부 바램' });
  project.photos.push(withMeta);
  const text = L.serializeProject(project, '2026-12-25T00:00:00.000Z');
  const parsed = JSON.parse(text);
  assert.equal(parsed.app, L.APP_TAG);
  assert.equal(parsed.version, L.SCHEMA_VERSION);
  const res = L.parseBackup(text, 'new-id', '2026-12-25T01:00:00.000Z');
  assert.equal(res.ok, true);
  assert.deepEqual(res.warnings, []);
  assert.equal(res.project.id, 'new-id');
  assert.equal(res.project.title, '골목 벽');
  assert.equal(res.project.photos.length, 1);
  assert.equal(res.project.photos[0].id, 'new-id-ph1');
  assert.equal(res.project.photos[0].image, 'data:image/jpeg;base64,AAAA');
  const copied = res.project.photos[0].panels[0];
  assert.equal(copied.id, 'new-id-ph1-p1');
  assert.equal(copied.label, '큰 얼굴');
  assert.equal(copied.artist, '김벽');
  assert.equal(copied.year, '1998');
  assert.equal(copied.condition, '일부 바램');
  assert.deepEqual(rect(copied.x, copied.y, copied.w, copied.h), rect(0.1, 0.2, 0.3, 0.4));
});

test('parseBackup: 잘못된 입력은 한국어 오류를 돌려준다', () => {
  assert.equal(L.parseBackup('{깨진 json').ok, false);
  assert.equal(L.parseBackup('null').ok, false);
  assert.equal(L.parseBackup(JSON.stringify({ app: 'other-app', project: { title: 'x', photos: [] } })).ok, false);
  const noTitle = L.parseBackup(JSON.stringify({ app: L.APP_TAG, project: { photos: [] } }));
  assert.equal(noTitle.ok, false);
  assert.match(noTitle.error, /이름/);
  const noPhotos = L.parseBackup(JSON.stringify({ app: L.APP_TAG, project: { title: '벽', photos: [{ image: 'http://x/y.jpg' }] } }));
  assert.equal(noPhotos.ok, false);
  assert.match(noPhotos.error, /사진/);
});

test('parseBackup: 나쁜 사진은 건너뛰고 경고하며, 잘못된 연도·영역은 정리한다', () => {
  const data = {
    app: L.APP_TAG,
    project: {
      title: '복원 벽',
      photos: [
        { label: '나쁜 사진', image: 'javascript:alert(1)', panels: [] },
        {
          label: '',
          date: '2025-03-04',
          image: 'data:image/png;base64,AAAA',
          panels: [
            { x: 0.1, y: 0.1, w: 0.2, h: 0.2, label: '좋은 패널', year: '1999', artist: 'A' },
            { x: 'nope', y: 0, w: 1, h: 1 },
            { x: 0.9, y: 0.9, w: 0.5, h: 0.5, label: '경계 패널', year: '99' },
          ],
        },
      ],
    },
  };
  const res = L.parseBackup(JSON.stringify(data), 'n1', '2026-01-01T00:00:00.000Z');
  assert.equal(res.ok, true);
  assert.equal(res.warnings.length, 1);
  assert.match(res.warnings[0], /1장/);
  assert.equal(res.project.photos.length, 1);
  assert.equal(res.project.photos[0].label, '2025-03-04 기록');
  const panels = res.project.photos[0].panels;
  assert.equal(panels.length, 2);
  assert.equal(panels[0].year, '1999');
  assert.equal(panels[1].label, '경계 패널');
  assert.equal(panels[1].w, 0.1);
  assert.equal(panels[1].h, 0.1);
  assert.equal(panels[1].year, '');
});

test('validatePhotoLabel: 빈 이름과 긴 이름을 막는다', () => {
  assert.equal(L.validatePhotoLabel('  ').ok, false);
  assert.equal(L.validatePhotoLabel('첫 기록').ok, true);
  assert.equal(L.validatePhotoLabel('가'.repeat(41)).ok, false);
  assert.equal(L.validatePhotoLabel(' 2024년 봄 ').value, '2024년 봄');
});
