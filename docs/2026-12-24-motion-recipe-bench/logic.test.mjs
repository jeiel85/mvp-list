import test from 'node:test';
import assert from 'node:assert/strict';
import { RECIPES, CATEGORIES, EASINGS, getRecipe } from './recipes.js';
import {
  clamp, clampInt, springEasing, easingValue, normalizeSettings, defaultSettings,
  isDefaultSettings, buildCss, buildJs, validateQuery, filterRecipes, parseBookmarks,
  serializeBookmarks, toggleBookmark, MAX_QUERY_LENGTH,
} from './logic.js';

const comic = getRecipe('fade-up');
const stagger = getRecipe('stagger-list');
const ripple = getRecipe('ripple');
const modal = getRecipe('modal');
const toast = getRecipe('toast');
const toggle = getRecipe('toggle');
const tip = getRecipe('tooltip');

test('레시피는 18개이고 네 카테고리를 모두 가진다', () => {
  assert.equal(RECIPES.length, 18);
  const ids = new Set(RECIPES.map((r) => r.id));
  assert.equal(ids.size, 18);
  for (const c of CATEGORIES) {
    assert.ok(RECIPES.some((r) => r.category === c.id), c.id);
  }
});

test('clamp와 clampInt는 범위를 지킨다', () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-3, 0, 10), 0);
  assert.equal(clamp(99, 0, 10), 10);
  assert.equal(clampInt('450', { min: 100, max: 1200 }, 400), 450);
  assert.equal(clampInt('9999', { min: 100, max: 1200 }, 400), 1200);
  assert.equal(clampInt('abc', { min: 100, max: 1200 }, 400), 400);
  assert.equal(clampInt('', { min: 100, max: 1200 }, 400), 400);
});

test('스프링 강도는 단조 증가하는 cubic-bezier를 만든다', () => {
  assert.equal(springEasing(0), 'cubic-bezier(0.34, 1, 0.64, 1)');
  assert.equal(springEasing(100), 'cubic-bezier(0.34, 1.56, 0.64, 1)');
  assert.notEqual(springEasing(20), springEasing(80));
  assert.equal(springEasing(500), springEasing(100));
});

test('normalizeSettings는 값을 보정하고 알 수 없는 easing을 되돌린다', () => {
  const s = normalizeSettings(comic, { duration: 5, delay: 9999, easing: 'nope', spring: -10 });
  assert.deepEqual(s, { duration: 100, delay: 800, easing: 'out', spring: 0 });
  const spring = normalizeSettings(getRecipe('scale-in'), { duration: '520', spring: '77' });
  assert.equal(spring.duration, 520);
  assert.equal(spring.spring, 77);
  assert.equal(easingValue(getRecipe('scale-in'), spring), springEasing(77));
  assert.equal(easingValue(comic, { easing: 'snap' }), EASINGS.find((e) => e.id === 'snap').value);
});

test('기본 설정과 비교해 초기화 필요 여부를 안다', () => {
  assert.equal(isDefaultSettings(comic, defaultSettings(comic)), true);
  assert.equal(isDefaultSettings(comic, { ...comic.defaults, duration: 900 }), false);
});

test('buildCss는 조절값, 셀렉터, 키프레임을 출력한다', () => {
  const css = buildCss(comic, { duration: 600, delay: 120, easing: 'snap' });
  assert.match(css, /\.target\.is-playing \{/);
  assert.match(css, /animation: mm-fade-up 600ms cubic-bezier\(0\.34, 1\.56, 0\.64, 1\) 120ms both;/);
  assert.match(css, /@keyframes mm-fade-up \{/);
  assert.match(css, /translateY\(18px\)/);
});

test('스태거 CSS는 자식 지연 시간을 단계적으로 준다', () => {
  const css = buildCss(stagger, { duration: 400, delay: 100 });
  assert.match(css, /\.target\.is-playing > \* \{/);
  assert.match(css, /nth-child\(2\) \{ animation-delay: 170ms; \}/);
  assert.match(css, /nth-child\(3\) \{ animation-delay: 240ms; \}/);
  assert.match(css, /nth-child\(6\) \{ animation-delay: 450ms; \}/);
});

test('반복 애니메이션은 iteration count를 포함한다', () => {
  const css = buildCss(getRecipe('pulse'), { duration: 800 });
  assert.match(css, / 2 both;/);
});

test('buildJs는 레시피 상호작용 방식에 맞는 코드를 만든다', () => {
  assert.match(buildJs(comic, {}), /function play\(\)/);
  assert.match(buildJs(ripple, {}), /ripple-dot/);
  assert.match(buildJs(toggle, {}), /aria-checked/);
  assert.match(buildJs(modal, {}), /Escape/);
  assert.match(buildJs(toast, { duration: 500 }), /setTimeout/);
  assert.match(buildJs(tip, {}), /mouseenter/);
  assert.match(buildJs(getRecipe('card-lift'), {}), /card/);
});

test('모든 레시피가 예외 없이 CSS와 JS를 생성한다', () => {
  for (const r of RECIPES) {
    const css = buildCss(r, defaultSettings(r));
    const js = buildJs(r, defaultSettings(r));
    assert.ok(css.includes(`@keyframes mm-${r.id}`), r.id);
    assert.ok(js.length > 20, r.id);
    assert.ok(r.demo.length > 5, r.id);
    assert.ok(r.summary.length > 3, r.id);
  }
});

test('validateQuery는 길이를 제한하고 안내 문구를 준다', () => {
  assert.deepEqual(validateQuery('  모달 '), { ok: true, value: '모달', message: '' });
  const tooLong = '가'.repeat(MAX_QUERY_LENGTH + 5);
  const res = validateQuery(tooLong);
  assert.equal(res.ok, false);
  assert.equal(res.value.length, MAX_QUERY_LENGTH);
  assert.ok(res.message.includes('40자'));
});

test('filterRecipes는 검색어, 카테고리, 북마크를 조합해 거른다', () => {
  const byName = filterRecipes(RECIPES, { query: '토스트' });
  assert.deepEqual(byName.map((r) => r.id), ['toast']);
  const byTag = filterRecipes(RECIPES, { query: '로딩' });
  assert.deepEqual(byTag.map((r) => r.id), ['shimmer']);
  const entrance = filterRecipes(RECIPES, { category: 'entrance' });
  assert.equal(entrance.length, 5);
  const marked = filterRecipes(RECIPES, { bookmarksOnly: true, bookmarks: ['modal', 'pulse'] });
  assert.deepEqual(marked.map((r) => r.id), ['pulse', 'modal']);
  const none = filterRecipes(RECIPES, { query: '없는검색어xyz' });
  assert.equal(none.length, 0);
});

test('북마크 파싱은 깨진 값과 중복, 모르는 id를 걸러 낸다', () => {
  assert.deepEqual(parseBookmarks('not json', ['modal']), []);
  assert.deepEqual(parseBookmarks('{"a":1}', ['modal']), []);
  assert.deepEqual(parseBookmarks('["modal", 3, "modal", "ghost", "toast"]', ['modal', 'toast']), ['modal', 'toast']);
  assert.deepEqual(parseBookmarks(null, ['modal']), []);
});

test('북마크 토글과 직렬화는 순서를 보존한다', () => {
  let list = [];
  list = toggleBookmark(list, 'modal');
  list = toggleBookmark(list, 'toast');
  assert.deepEqual(list, ['modal', 'toast']);
  list = toggleBookmark(list, 'modal');
  assert.deepEqual(list, ['toast']);
  assert.equal(serializeBookmarks(['toast', 'toast', 'modal']), '["toast","modal"]');
  assert.deepEqual(parseBookmarks(serializeBookmarks(list)), list);
});
