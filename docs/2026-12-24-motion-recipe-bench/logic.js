// 순수 로직: 계산, 필터링, 코드 생성, 저장 데이터 파싱. DOM/전역 객체를 쓰지 않는다.
import { EASINGS } from './recipes.js';

export const LIMITS = {
  duration: { min: 100, max: 1200, step: 10 },
  delay: { min: 0, max: 800, step: 10 },
  spring: { min: 0, max: 100, step: 1 },
};

export const MAX_QUERY_LENGTH = 40;
export const STAGGER_STEP_FALLBACK = 70;

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function clampInt(value, { min, max }, fallback) {
  if (value === '' || value === null || value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(clamp(n, min, max));
}

export function springEasing(strength) {
  const s = clampInt(strength, LIMITS.spring, 45);
  const y = parseFloat((1 + 0.56 * (s / 100)).toFixed(2));
  return `cubic-bezier(0.34, ${y}, 0.64, 1)`;
}

export function easingValue(recipe, settings) {
  if (recipe.mode === 'spring') return springEasing(settings.spring);
  const found = EASINGS.find((e) => e.id === settings.easing);
  return (found || EASINGS[0]).value;
}

export function defaultSettings(recipe) {
  return normalizeSettings(recipe, recipe.defaults);
}

export function normalizeSettings(recipe, raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const fallbackDelay = clampInt(recipe.defaults.delay, LIMITS.delay, 0);
  const fallbackDuration = clampInt(recipe.defaults.duration, LIMITS.duration, 400);
  let easing = recipe.defaults.easing;
  if (recipe.mode !== 'spring' && EASINGS.some((e) => e.id === src.easing)) {
    easing = src.easing;
  }
  return {
    duration: clampInt(src.duration, LIMITS.duration, fallbackDuration),
    delay: clampInt(src.delay, LIMITS.delay, fallbackDelay),
    easing,
    spring: clampInt(src.spring, LIMITS.spring, clampInt(recipe.defaults.spring, LIMITS.spring, 45)),
  };
}

export function isDefaultSettings(recipe, settings) {
  const a = normalizeSettings(recipe, settings);
  const b = defaultSettings(recipe);
  return a.duration === b.duration && a.delay === b.delay && a.easing === b.easing && a.spring === b.spring;
}

function animationShorthand(recipe, settings) {
  const iter = recipe.iterations > 1 ? ` ${recipe.iterations}` : '';
  return `mm-${recipe.id} ${settings.duration}ms ${easingValue(recipe, settings)} ${settings.delay}ms${iter} both`;
}

export function buildCss(recipe, rawSettings) {
  const settings = normalizeSettings(recipe, rawSettings);
  const step = recipe.staggerStep || STAGGER_STEP_FALLBACK;
  const baseSel = `${recipe.selector}.is-playing`;
  const lines = [];

  if (recipe.variant === 'stagger') {
    lines.push(`/* ${recipe.name} */`);
    lines.push(`${baseSel} > * {`);
    lines.push(`  animation: ${animationShorthand(recipe, settings)};`);
    lines.push('}');
    for (let i = 2; i <= 6; i++) {
      lines.push(`${baseSel} > *:nth-child(${i}) { animation-delay: ${settings.delay + step * (i - 1)}ms; }`);
    }
  } else {
    lines.push(`/* ${recipe.name}: ${recipe.selector} 요소에 is-playing 클래스를 붙이세요 */`);
    lines.push(`${baseSel} {`);
    lines.push(`  animation: ${animationShorthand(recipe, settings)};`);
    lines.push('}');
  }

  lines.push('');
  lines.push(`@keyframes mm-${recipe.id} {`);
  for (const line of recipe.keyframes.split('\n')) {
    lines.push(`  ${line.trim()}`);
  }
  lines.push('}');
  return lines.join('\n');
}

export function buildJs(recipe, rawSettings) {
  const settings = normalizeSettings(recipe, rawSettings);
  switch (recipe.jsMode) {
    case 'click':
      return [
        "const button = document.querySelector('.ripple-button');",
        "const dot = button.querySelector('.ripple-dot');",
        '',
        "button.addEventListener('click', () => {",
        "  dot.classList.remove('is-playing');",
        '  void dot.offsetWidth;',
        "  dot.classList.add('is-playing');",
        '});',
      ].join('\n');
    case 'toggle':
      return [
        "const trigger = document.querySelector('.switch');",
        "const knob = trigger.querySelector('.switch-knob');",
        '',
        "trigger.addEventListener('click', () => {",
        "  const on = knob.classList.toggle('is-playing');",
        "  trigger.setAttribute('aria-checked', String(on));",
        '});',
      ].join('\n');
    case 'dialog': {
      const sel = recipe.selector;
      return [
        "const trigger = document.querySelector('[data-open]');",
        `const dialog = document.querySelector('${sel}');`,
        "const backdrop = document.querySelector('.backdrop');",
        '',
        'function open() {',
        "  backdrop.hidden = false;",
        "  dialog.classList.add('is-playing');",
        '}',
        'function close() {',
        "  dialog.classList.remove('is-playing');",
        '  backdrop.hidden = true;',
        '}',
        '',
        "trigger.addEventListener('click', open);",
        "backdrop.addEventListener('click', close);",
        "document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });",
      ].join('\n');
    }
    case 'toast':
      return [
        "const toast = document.querySelector('.toast');",
        '',
        'function showToast() {',
        "  toast.classList.remove('is-playing');",
        '  void toast.offsetWidth;',
        "  toast.classList.add('is-playing');",
        `  clearTimeout(showToast.timer);`,
        `  showToast.timer = setTimeout(() => toast.classList.remove('is-playing'), ${settings.duration + 2200});`,
        '}',
        '',
        'showToast();',
      ].join('\n');
    case 'hover':
      if (recipe.id === 'card-lift') {
        return [
          "const card = document.querySelector('.card');",
          '',
          "card.addEventListener('mouseenter', () => card.classList.add('is-playing'));",
          "card.addEventListener('mouseleave', () => card.classList.remove('is-playing'));",
          "card.addEventListener('focusin', () => card.classList.add('is-playing'));",
          "card.addEventListener('focusout', () => card.classList.remove('is-playing'));",
        ].join('\n');
      }
      return [
        `const target = document.querySelector('${recipe.selector}');`,
        "const trigger = document.querySelector('.tip-trigger');",
        '',
        'function enter() {',
        "  target.classList.remove('is-playing');",
        '  void target.offsetWidth;',
        "  target.classList.add('is-playing');",
        '}',
        '',
        "trigger.addEventListener('mouseenter', enter);",
        "trigger.addEventListener('focusin', enter);",
      ].join('\n');
    case 'replay':
    default:
      return [
        `const target = document.querySelector('${recipe.selector}');`,
        '',
        'function play() {',
        "  target.classList.remove('is-playing');",
        '  void target.offsetWidth;',
        "  target.classList.add('is-playing');",
        '}',
        '',
        'play();',
      ].join('\n');
  }
}

export function validateQuery(raw) {
  const text = String(raw ?? '');
  if (text.length > MAX_QUERY_LENGTH) {
    return { ok: false, value: text.slice(0, MAX_QUERY_LENGTH).trim(), message: `검색어는 ${MAX_QUERY_LENGTH}자까지 입력할 수 있어요.` };
  }
  return { ok: true, value: text.trim(), message: '' };
}

export function filterRecipes(recipes, { query = '', category = 'all', bookmarksOnly = false, bookmarks = [] } = {}) {
  const q = String(query).trim().toLowerCase();
  const marks = new Set(bookmarks);
  return recipes.filter((recipe) => {
    if (category !== 'all' && recipe.category !== category) return false;
    if (bookmarksOnly && !marks.has(recipe.id)) return false;
    if (!q) return true;
    const haystack = [recipe.name, recipe.summary, ...recipe.tags].join(' ').toLowerCase();
    return haystack.includes(q);
  });
}

export function parseBookmarks(raw, validIds) {
  if (typeof raw !== 'string' || raw === '') return [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const valid = validIds ? new Set(validIds) : null;
  const out = [];
  for (const item of parsed) {
    if (typeof item !== 'string') continue;
    if (valid && !valid.has(item)) continue;
    if (!out.includes(item)) out.push(item);
  }
  return out;
}

export function serializeBookmarks(list) {
  const clean = Array.isArray(list) ? [...new Set(list.filter((x) => typeof x === 'string'))] : [];
  return JSON.stringify(clean);
}

export function toggleBookmark(list, id) {
  const current = Array.isArray(list) ? list : [];
  return current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
}

export function copySucceededMessage(kind) {
  return kind === 'css' ? 'CSS 코드를 복사했어요.' : 'JavaScript 코드를 복사했어요.';
}

export function cloneDemoVars(recipe, rawSettings) {
  const s = normalizeSettings(recipe, rawSettings);
  return {
    '--d': `${s.duration}ms`,
    '--dl': `${s.delay}ms`,
    '--ease': easingValue(recipe, s),
    '--iter': String(recipe.iterations || 1),
  };
}
