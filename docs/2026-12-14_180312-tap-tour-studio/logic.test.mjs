import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CAPTION,
  MAX_DURATION,
  MIN_DURATION,
  addScreenshot,
  addStep,
  buildTour,
  buildTourHtml,
  createProject,
  deleteStep,
  duplicateStep,
  escapeHtml,
  exportFileName,
  formatSeconds,
  moveStep,
  normalizeProject,
  removeScreenshot,
  setActiveScreenshot,
  stepNumber,
  stepsFor,
  updateStep,
  validateDurationSeconds,
} from './logic.js';

const SHOT = 'data:image/png;base64,AAAA';

function projectWithShot() {
  return addScreenshot(createProject('테스트 투어'), 'screen.png', SHOT);
}

function projectWithSteps() {
  let p = projectWithShot();
  const shotId = p.activeScreenshotId;
  p = addStep(p, shotId, 0.2, 0.3);
  p = addStep(p, shotId, 0.5, 0.6);
  p = addStep(p, shotId, 1.4, -0.2);
  return p;
}

test('createProject starts empty with a name fallback', () => {
  const p = createProject('');
  assert.equal(p.name, '새 투어');
  assert.deepEqual(p.screenshots, []);
  assert.deepEqual(p.steps, []);
  assert.equal(p.activeScreenshotId, null);
});

test('normalizeProject drops invalid screenshots and orphan steps', () => {
  const raw = {
    name: '복원',
    screenshots: [{ id: 's1', name: 'ok', dataUrl: SHOT }, { id: 'x', dataUrl: 'https://nope' }],
    steps: [
      { id: 'a', screenshotId: 's1', x: 2, y: -1, duration: 5000, caption: 'hi' },
      { id: 'b', screenshotId: 'missing', x: 0.1, y: 0.1 },
    ],
    activeScreenshotId: 'missing',
  };
  const p = normalizeProject(raw);
  assert.equal(p.screenshots.length, 1);
  assert.equal(p.steps.length, 1);
  assert.equal(p.steps[0].x, 1);
  assert.equal(p.steps[0].y, 0);
  assert.equal(p.activeScreenshotId, 's1');
  assert.equal(p.name, '복원');
});

test('normalizeProject of garbage returns a usable project', () => {
  const p = normalizeProject(null);
  assert.equal(p.name, '새 투어');
  assert.ok(Array.isArray(p.screenshots));
  assert.ok(Array.isArray(p.steps));
});

test('addScreenshot rejects non image data', () => {
  const p = createProject();
  const bad = addScreenshot(p, 'x', 'javascript:alert(1)');
  assert.equal(bad.screenshots.length, 0);
  const good = addScreenshot(p, 'x', SHOT);
  assert.equal(good.screenshots.length, 1);
  assert.equal(good.activeScreenshotId, good.screenshots[0].id);
});

test('addStep clamps coordinates and numbers the step', () => {
  const p = projectWithSteps();
  assert.equal(p.steps.length, 3);
  assert.equal(p.steps[2].x, 1);
  assert.equal(p.steps[2].y, 0);
  assert.equal(p.steps[0].title, '단계 1');
  assert.equal(p.steps[2].title, '단계 3');
  assert.equal(p.steps[0].duration, 2500);
});

test('addStep ignores an unknown screenshot', () => {
  const p = projectWithShot();
  const next = addStep(p, 'nope', 0.5, 0.5);
  assert.equal(next.steps.length, 0);
});

test('updateStep clamps duration and truncates caption', () => {
  const p = projectWithSteps();
  const id = p.steps[0].id;
  const tooLong = 'x'.repeat(MAX_CAPTION + 50);
  let next = updateStep(p, id, { caption: tooLong, duration: 999999 });
  assert.equal(next.steps[0].caption.length, MAX_CAPTION);
  assert.equal(next.steps[0].duration, MAX_DURATION);
  next = updateStep(next, id, { duration: 1 });
  assert.equal(next.steps[0].duration, MIN_DURATION);
  assert.equal(next.steps[0].title, p.steps[0].title);
});

test('updateStep ignores unknown ids', () => {
  const p = projectWithSteps();
  const next = updateStep(p, 'missing', { title: 'x' });
  assert.equal(next, p);
});

test('duplicateStep inserts a copy right after the original', () => {
  const p = projectWithSteps();
  const id = p.steps[1].id;
  const next = duplicateStep(p, id);
  assert.equal(next.steps.length, 4);
  assert.equal(next.steps[1].id, id);
  assert.equal(next.steps[1].caption, next.steps[2].caption);
  assert.notEqual(next.steps[1].id, next.steps[2].id);
  assert.equal(next.steps[2].title, p.steps[1].title);
});

test('moveStep reorders and respects boundaries', () => {
  const p = projectWithSteps();
  const first = p.steps[0].id;
  const moved = moveStep(p, first, 1);
  assert.equal(moved.steps[1].id, first);
  assert.equal(moveStep(p, first, -1), p);
  const last = p.steps[2].id;
  assert.equal(moveStep(p, last, 1), p);
});

test('deleteStep removes only the target step', () => {
  const p = projectWithSteps();
  const next = deleteStep(p, p.steps[1].id);
  assert.equal(next.steps.length, 2);
  assert.ok(!next.steps.some((s) => s.id === p.steps[1].id));
});

test('removeScreenshot removes its steps and moves active', () => {
  let p = projectWithSteps();
  p = addScreenshot(p, 'second', SHOT);
  const firstId = p.screenshots[0].id;
  const secondId = p.screenshots[1].id;
  p = setActiveScreenshot(p, firstId);
  const next = removeScreenshot(p, firstId);
  assert.equal(next.screenshots.length, 1);
  assert.equal(next.steps.length, 0);
  assert.equal(next.activeScreenshotId, secondId);
});

test('setActiveScreenshot only accepts known screenshots', () => {
  const p = projectWithShot();
  assert.equal(setActiveScreenshot(p, 'nope'), p);
  const same = setActiveScreenshot(p, p.screenshots[0].id);
  assert.equal(same, p);
});

test('stepsFor and stepNumber reflect ordering', () => {
  const p = projectWithSteps();
  const shotId = p.activeScreenshotId;
  assert.equal(stepsFor(p, shotId).length, 3);
  assert.equal(stepsFor(p, 'other').length, 0);
  assert.equal(stepNumber(p, p.steps[1].id), 2);
});

test('formatSeconds handles decimals and bad input', () => {
  assert.equal(formatSeconds(2500), '2.5초');
  assert.equal(formatSeconds(800), '0.8초');
  assert.equal(formatSeconds('abc'), '0초');
});

test('validateDurationSeconds reports clear bounds', () => {
  assert.equal(validateDurationSeconds('2.5').ok, true);
  assert.equal(validateDurationSeconds('2.5').ms, 2500);
  assert.equal(validateDurationSeconds('0.1').ok, false);
  assert.equal(validateDurationSeconds('0.1').ms, MIN_DURATION);
  assert.match(validateDurationSeconds('0.1').message, /최소/);
  assert.equal(validateDurationSeconds('99').ok, false);
  assert.match(validateDurationSeconds('99').message, /최대/);
  assert.equal(validateDurationSeconds('abc').ok, false);
  assert.match(validateDurationSeconds('abc').message, /숫자/);
  assert.equal(validateDurationSeconds('1,5').ms, 1500);
});

test('escapeHtml neutralizes markup', () => {
  assert.equal(escapeHtml('<img src=x onerror="a">'), '&lt;img src=x onerror=&quot;a&quot;&gt;');
});

test('exportFileName sanitizes characters', () => {
  assert.equal(exportFileName('내 투어: v1?'), '내-투어-v1.html');
  assert.equal(exportFileName('   '), 'tap-tour.html');
});

test('buildTour drops orphan steps and keeps order', () => {
  const p = projectWithSteps();
  p.steps.push({ id: 'orphan', screenshotId: 'ghost', x: 0, y: 0, title: '', caption: '', duration: 2000 });
  const tour = buildTour(p);
  assert.equal(tour.steps.length, 3);
  assert.equal(tour.title, '테스트 투어');
  assert.equal(tour.screenshots.length, 1);
  assert.equal(tour.steps[0].x, 0.2);
});

test('buildTourHtml is self contained and escapes injected HTML', () => {
  let p = projectWithSteps();
  p = updateStep(p, p.steps[0].id, { title: '</script><script>alert(1)</script>', caption: '<b>x</b>' });
  const html = buildTourHtml(p);
  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /<html lang="ko">/);
  assert.match(html, /<title>/);
  assert.match(html, /id="tour-root"/);
  assert.match(html, /data:image\/png;base64,AAAA/);
  assert.equal((html.match(/<script>/g) || []).length, 1);
  assert.equal((html.match(/<\/script>/g) || []).length, 1);
  assert.ok(!html.includes('http://'));
  assert.ok(!html.includes('https://'));
  const parsedTitle = html.match(/<title>([\s\S]*?)<\/title>/)[1];
  assert.ok(!parsedTitle.includes('<script>'));
});
