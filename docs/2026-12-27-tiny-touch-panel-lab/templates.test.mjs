import test from 'node:test';
import assert from 'node:assert/strict';
import { lintWidgets, insideDevice, deviceCaption, DEVICE_PRESETS, WIDGET_TYPES } from './logic.js';
import { TEMPLATES, projectFromTemplate } from './templates.js';

test('four starter templates cover lighting, climate, media and security', () => {
  assert.deepEqual(TEMPLATES.map((t) => t.id), ['lighting', 'climate', 'media', 'security']);
  assert.deepEqual(TEMPLATES.map((t) => t.name), ['조명 제어', '실내 온도', '미디어 플레이어', '현관 보안']);
  for (const tpl of TEMPLATES) {
    assert.ok(tpl.summary.length > 10);
    assert.ok(tpl.pages.length >= 1);
    assert.ok(tpl.pages.every((p) => p.widgets.length > 0));
  }
});

test('every template instantiates a fresh, lint-clean project at its recommended resolution', () => {
  const known = new Set(WIDGET_TYPES.map((t) => t.type));
  for (const tpl of TEMPLATES) {
    const project = projectFromTemplate(tpl.id);
    assert.equal(project.pages.length, tpl.pages.length);
    assert.ok(DEVICE_PRESETS.some((p) => p.w === project.device.w && p.h === project.device.h && p.shape === project.device.shape));
    for (const page of project.pages) {
      assert.ok(page.name.length > 0);
      const ids = page.widgets.map((w) => w.id);
      assert.equal(new Set(ids).size, ids.length, 'widget ids must be unique');
      for (const w of page.widgets) {
        assert.ok(known.has(w.type), `unknown type ${w.type}`);
        assert.ok(insideDevice(w, project.device), `${tpl.id}/${w.id} leaves the screen`);
      }
      const issues = lintWidgets(page.widgets, project.device);
      assert.deepEqual(issues, [], `${tpl.id}: ${issues.map((i) => i.message).join(' / ')}`);
    }
  }
});

test('templates exercise every widget type at least once', () => {
  const used = new Set();
  for (const tpl of TEMPLATES) {
    for (const page of tpl.pages) for (const w of page.widgets) used.add(w.type);
  }
  for (const t of WIDGET_TYPES) assert.ok(used.has(t.type), `no template uses ${t.type}`);
});

test('projectFromTemplate returns independent copies and validates its input', () => {
  const a = projectFromTemplate('lighting');
  const b = projectFromTemplate('lighting');
  a.pages[0].widgets[0].text = '바뀜';
  a.device.w = 999;
  assert.equal(b.pages[0].widgets[0].text, '거실 조명');
  assert.equal(b.device.w, 320);
  assert.throws(() => projectFromTemplate('missing'), /템플릿을 찾을 수 없어요/);
});

test('round security template is captioned as a round 240 screen', () => {
  const project = projectFromTemplate('security');
  assert.equal(deviceCaption(project.device), '240 × 240 · 원형 · 격자 8px');
  assert.equal(project.device.shape, 'round');
  assert.ok(project.pages[0].widgets.some((w) => w.type === 'toggle'));
});
