export const STORAGE_VERSION = 1;
export const MIN_DURATION = 800;
export const MAX_DURATION = 20000;
export const MAX_CAPTION = 160;
export const MAX_TITLE = 60;

export function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function createId(prefix = 'id') {
  return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}

function asText(value, max) {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

export function createProject(name = '새 투어') {
  return {
    id: createId('proj'),
    name: asText(name, MAX_TITLE) || '새 투어',
    screenshots: [],
    steps: [],
    activeScreenshotId: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

export function normalizeProject(raw, fallbackName = '새 투어') {
  const src = raw && typeof raw === 'object' ? raw : {};
  const shots = [];
  const shotIds = new Set();
  (Array.isArray(src.screenshots) ? src.screenshots : []).forEach((shot) => {
    if (!shot || typeof shot.dataUrl !== 'string' || !/^data:image\//.test(shot.dataUrl)) return;
    let id = typeof shot.id === 'string' && shot.id ? shot.id : createId('shot');
    if (shotIds.has(id)) id = createId('shot');
    shotIds.add(id);
    shots.push({
      id,
      name: asText(shot.name, 80) || '스크린샷',
      dataUrl: shot.dataUrl,
    });
  });

  const steps = [];
  const stepIds = new Set();
  (Array.isArray(src.steps) ? src.steps : []).forEach((step) => {
    if (!step || !shotIds.has(step.screenshotId)) return;
    let id = typeof step.id === 'string' && step.id ? step.id : createId('step');
    if (stepIds.has(id)) id = createId('step');
    stepIds.add(id);
    steps.push({
      id,
      screenshotId: step.screenshotId,
      x: clamp(step.x, 0, 1),
      y: clamp(step.y, 0, 1),
      title: asText(step.title, MAX_TITLE),
      caption: asText(step.caption, MAX_CAPTION),
      duration: clamp(Math.round(Number(step.duration) || 2500), MIN_DURATION, MAX_DURATION),
    });
  });

  const active = shotIds.has(src.activeScreenshotId)
    ? src.activeScreenshotId
    : (shots[0] ? shots[0].id : null);

  return {
    id: typeof src.id === 'string' && src.id ? src.id : createId('proj'),
    name: asText(src.name, MAX_TITLE).trim() || fallbackName,
    screenshots: shots,
    steps,
    activeScreenshotId: active,
    createdAt: Number(src.createdAt) || Date.now(),
    updatedAt: Number(src.updatedAt) || Date.now(),
  };
}

function touch(project) {
  return { ...project, updatedAt: Date.now() };
}

export function addScreenshot(project, name, dataUrl) {
  if (typeof dataUrl !== 'string' || !/^data:image\//.test(dataUrl)) return project;
  const shot = { id: createId('shot'), name: asText(name, 80) || '스크린샷', dataUrl };
  return touch({
    ...project,
    screenshots: [...project.screenshots, shot],
    activeScreenshotId: project.activeScreenshotId || shot.id,
  });
}

export function removeScreenshot(project, screenshotId) {
  const remaining = project.screenshots.filter((s) => s.id !== screenshotId);
  if (remaining.length === project.screenshots.length) return project;
  const steps = project.steps.filter((s) => s.screenshotId !== screenshotId);
  const active = project.activeScreenshotId === screenshotId
    ? (remaining[0] ? remaining[0].id : null)
    : project.activeScreenshotId;
  return touch({ ...project, screenshots: remaining, steps, activeScreenshotId: active });
}

export function setActiveScreenshot(project, screenshotId) {
  if (!project.screenshots.some((s) => s.id === screenshotId)) return project;
  if (project.activeScreenshotId === screenshotId) return project;
  return touch({ ...project, activeScreenshotId: screenshotId });
}

export function addStep(project, screenshotId, x, y) {
  if (!project.screenshots.some((s) => s.id === screenshotId)) return project;
  const step = {
    id: createId('step'),
    screenshotId,
    x: clamp(x, 0, 1),
    y: clamp(y, 0, 1),
    title: '단계 ' + (project.steps.length + 1),
    caption: '',
    duration: 2500,
  };
  return touch({ ...project, steps: [...project.steps, step] });
}

export function updateStep(project, stepId, patch) {
  const index = project.steps.findIndex((s) => s.id === stepId);
  if (index < 0 || !patch || typeof patch !== 'object') return project;
  const current = project.steps[index];
  const next = { ...current };

  if (typeof patch.title === 'string') next.title = patch.title.slice(0, MAX_TITLE);
  if (typeof patch.caption === 'string') next.caption = patch.caption.slice(0, MAX_CAPTION);
  if (patch.duration !== undefined) {
    next.duration = clamp(Math.round(Number(patch.duration) || MIN_DURATION), MIN_DURATION, MAX_DURATION);
  }
  if (patch.x !== undefined) next.x = clamp(patch.x, 0, 1);
  if (patch.y !== undefined) next.y = clamp(patch.y, 0, 1);
  if (typeof patch.screenshotId === 'string' && project.screenshots.some((s) => s.id === patch.screenshotId)) {
    next.screenshotId = patch.screenshotId;
  }

  const steps = project.steps.slice();
  steps[index] = next;
  return touch({ ...project, steps });
}

export function deleteStep(project, stepId) {
  const steps = project.steps.filter((s) => s.id !== stepId);
  if (steps.length === project.steps.length) return project;
  return touch({ ...project, steps });
}

export function duplicateStep(project, stepId) {
  const index = project.steps.findIndex((s) => s.id === stepId);
  if (index < 0) return project;
  const copy = { ...project.steps[index], id: createId('step') };
  const steps = project.steps.slice();
  steps.splice(index + 1, 0, copy);
  return touch({ ...project, steps });
}

export function moveStep(project, stepId, delta) {
  const index = project.steps.findIndex((s) => s.id === stepId);
  if (index < 0) return project;
  const target = index + delta;
  if (target < 0 || target >= project.steps.length) return project;
  const steps = project.steps.slice();
  const [item] = steps.splice(index, 1);
  steps.splice(target, 0, item);
  return touch({ ...project, steps });
}

export function stepsFor(project, screenshotId) {
  return project.steps.filter((s) => s.screenshotId === screenshotId);
}

export function stepNumber(project, stepId) {
  return project.steps.findIndex((s) => s.id === stepId) + 1;
}

export function formatSeconds(ms) {
  const seconds = Number(ms) / 1000;
  if (!Number.isFinite(seconds)) return '0초';
  return (Math.round(seconds * 10) / 10) + '초';
}

export function validateDurationSeconds(raw) {
  const seconds = Number(String(raw).replace(',', '.'));
  if (!Number.isFinite(seconds) || String(raw).trim() === '') {
    return { ok: false, ms: 2500, message: '시간은 숫자로 입력해 주세요.' };
  }
  const ms = Math.round(seconds * 1000);
  if (ms < MIN_DURATION) {
    return { ok: false, ms: MIN_DURATION, message: '최소 ' + formatSeconds(MIN_DURATION) + '까지 설정할 수 있습니다.' };
  }
  if (ms > MAX_DURATION) {
    return { ok: false, ms: MAX_DURATION, message: '최대 ' + formatSeconds(MAX_DURATION) + '까지 설정할 수 있습니다.' };
  }
  return { ok: true, ms, message: '' };
}

export function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function exportFileName(name) {
  const base = String(name || 'tap-tour')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 48);
  return (base || 'tap-tour') + '.html';
}

export function buildTour(project) {
  const shotIds = new Set(project.screenshots.map((s) => s.id));
  return {
    title: project.name || '인터랙티브 투어',
    screenshots: project.screenshots.map((s) => ({ id: s.id, name: s.name, dataUrl: s.dataUrl })),
    steps: project.steps.filter((s) => shotIds.has(s.screenshotId)).map((s) => ({
      id: s.id,
      screenshotId: s.screenshotId,
      x: clamp(s.x, 0, 1),
      y: clamp(s.y, 0, 1),
      title: s.title || '',
      caption: s.caption || '',
      duration: clamp(s.duration, MIN_DURATION, MAX_DURATION),
    })),
  };
}

export const PLAYER_CSS = [
  '*{box-sizing:border-box}',
  'html,body{margin:0;height:100%}',
  'body{font-family:"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif;background:#0d1117;color:#e9eef6}',
  '#tour-root{height:100%;display:flex}',
  '.tt-shell{flex:1;display:flex;flex-direction:column;gap:10px;padding:14px;max-width:1180px;margin:0 auto;width:100%;min-height:0}',
  '.tt-top{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:14px}',
  '.tt-title{font-weight:700;letter-spacing:-0.01em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.tt-count{color:#8fa1b8;font-variant-numeric:tabular-nums;white-space:nowrap}',
  '.tt-stage{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:6px;background:radial-gradient(circle at 50% 40%,#182131,#0a0e14 70%);border-radius:18px;overflow:hidden}',
  '.tt-frame{position:relative;display:inline-flex;max-width:100%;max-height:100%;border-radius:12px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.55);animation:tt-in .32s ease-out}',
  '.tt-frame img{display:block;max-width:100%;max-height:min(64vh,760px);width:auto;height:auto}',
  '.tt-hotspot{position:absolute;width:44px;height:44px;transform:translate(-50%,-50%);border:0;padding:0;background:transparent;cursor:pointer;display:grid;place-items:center}',
  '.tt-ring{position:absolute;inset:0;border-radius:50%;border:3px solid #4da3ff;box-shadow:0 0 0 6px rgba(77,163,255,.25);animation:tt-pulse 1.6s ease-out infinite}',
  '.tt-num{position:relative;z-index:1;width:29px;height:29px;border-radius:50%;background:#4da3ff;color:#06101f;font-weight:800;font-size:15px;display:grid;place-items:center;box-shadow:0 4px 14px rgba(0,0,0,.4)}',
  '.tt-caption{min-height:74px;background:#151d29;border:1px solid #243245;border-radius:14px;padding:12px 14px}',
  '.tt-cap-title{font-size:15px;font-weight:700;margin:0 0 4px}',
  '.tt-cap-text{margin:0;font-size:14px;line-height:1.5;color:#b7c4d6;white-space:pre-wrap}',
  '.tt-dots{display:flex;gap:6px;justify-content:center;flex-wrap:wrap}',
  '.tt-dot{width:9px;height:9px;border-radius:50%;border:0;padding:0;background:#33445c;cursor:pointer}',
  '.tt-dot.is-active{background:#4da3ff;width:20px;border-radius:5px}',
  '.tt-controls{display:flex;gap:8px;justify-content:center}',
  '.tt-btn{appearance:none;border:1px solid #2d3d53;background:#1b2534;color:#e9eef6;font:inherit;font-weight:600;font-size:14px;padding:10px 18px;border-radius:11px;cursor:pointer;min-width:72px}',
  '.tt-btn:hover{background:#233044}',
  '.tt-btn:focus-visible{outline:2px solid #4da3ff;outline-offset:2px}',
  '.tt-btn-main{background:#4da3ff;border-color:#4da3ff;color:#06101f}',
  '.tt-empty{color:#8fa1b8;padding:40px;text-align:center}',
  '@keyframes tt-in{from{opacity:0;transform:translateY(10px) scale(.985)}to{opacity:1;transform:none}}',
  '@keyframes tt-pulse{0%{transform:scale(.72);opacity:1}70%{transform:scale(1.2);opacity:0}100%{transform:scale(1.2);opacity:0}}',
  '@media (max-width:520px){.tt-shell{padding:10px;gap:8px}.tt-frame img{max-height:56vh}.tt-btn{padding:9px 12px;min-width:60px}}',
  '@media (prefers-reduced-motion:reduce){.tt-ring{animation:none}.tt-frame{animation:none}}',
].join('');

export function tourBoot(data) {
  'use strict';
  var steps = Array.isArray(data.steps) ? data.steps : [];
  var shots = {};
  (Array.isArray(data.screenshots) ? data.screenshots : []).forEach(function (s) { shots[s.id] = s.dataUrl; });
  var root = document.getElementById('tour-root');
  if (!root) return;
  var index = 0;
  var paused = steps.length < 2;
  var timer = null;

  var shell = document.createElement('div');
  shell.className = 'tt-shell';
  var top = document.createElement('div');
  top.className = 'tt-top';
  var titleEl = document.createElement('span');
  titleEl.className = 'tt-title';
  titleEl.textContent = data.title || '인터랙티브 투어';
  var countEl = document.createElement('span');
  countEl.className = 'tt-count';
  top.appendChild(titleEl);
  top.appendChild(countEl);
  var stage = document.createElement('div');
  stage.className = 'tt-stage';
  var caption = document.createElement('div');
  caption.className = 'tt-caption';
  var capTitle = document.createElement('p');
  capTitle.className = 'tt-cap-title';
  var capText = document.createElement('p');
  capText.className = 'tt-cap-text';
  caption.appendChild(capTitle);
  caption.appendChild(capText);
  var dots = document.createElement('div');
  dots.className = 'tt-dots';
  var controls = document.createElement('div');
  controls.className = 'tt-controls';

  function makeBtn(label, main) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'tt-btn' + (main ? ' tt-btn-main' : '');
    b.textContent = label;
    return b;
  }
  var prevBtn = makeBtn('이전', false);
  var playBtn = makeBtn(paused ? '재생' : '일시정지', true);
  var nextBtn = makeBtn('다음', false);
  controls.appendChild(prevBtn);
  controls.appendChild(playBtn);
  controls.appendChild(nextBtn);
  shell.appendChild(top);
  shell.appendChild(stage);
  shell.appendChild(caption);
  shell.appendChild(dots);
  shell.appendChild(controls);
  root.appendChild(shell);

  if (!steps.length) {
    var empty = document.createElement('p');
    empty.className = 'tt-empty';
    empty.textContent = '표시할 단계가 없습니다.';
    stage.appendChild(empty);
    prevBtn.disabled = true;
    playBtn.disabled = true;
    nextBtn.disabled = true;
    return;
  }

  function clearTimer() {
    if (timer) { clearTimeout(timer); timer = null; }
  }
  function schedule() {
    clearTimer();
    if (paused || !steps.length) return;
    var delay = Number(steps[index].duration) || 2500;
    timer = setTimeout(function () {
      if (index < steps.length - 1) { show(index + 1); }
      else { paused = true; playBtn.textContent = '다시 재생'; syncDots(); }
    }, delay);
  }
  function syncDots() {
    var nodes = dots.children;
    for (var i = 0; i < nodes.length; i++) {
      nodes[i].className = 'tt-dot' + (i === index ? ' is-active' : '');
    }
  }
  function renderDots() {
    dots.innerHTML = '';
    steps.forEach(function (step, i) {
      var dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'tt-dot' + (i === index ? ' is-active' : '');
      dot.setAttribute('aria-label', (i + 1) + '단계로 이동');
      dot.addEventListener('click', function () { show(i); });
      dots.appendChild(dot);
    });
  }
  function show(next) {
    index = Math.max(0, Math.min(steps.length - 1, next));
    var step = steps[index];
    countEl.textContent = (index + 1) + ' / ' + steps.length;
    stage.innerHTML = '';
    var frame = document.createElement('div');
    frame.className = 'tt-frame';
    var img = document.createElement('img');
    img.alt = step.title || '앱 스크린샷';
    img.src = shots[step.screenshotId] || '';
    frame.appendChild(img);
    var hot = document.createElement('button');
    hot.type = 'button';
    hot.className = 'tt-hotspot';
    hot.style.left = (step.x * 100) + '%';
    hot.style.top = (step.y * 100) + '%';
    hot.setAttribute('aria-label', '다음 단계로 이동');
    var ring = document.createElement('span');
    ring.className = 'tt-ring';
    ring.setAttribute('aria-hidden', 'true');
    var num = document.createElement('span');
    num.className = 'tt-num';
    num.textContent = String(index + 1);
    hot.appendChild(ring);
    hot.appendChild(num);
    hot.addEventListener('click', function () {
      if (index < steps.length - 1) { show(index + 1); }
      else { paused = true; playBtn.textContent = '다시 재생'; schedule(); }
    });
    frame.appendChild(hot);
    stage.appendChild(frame);
    capTitle.textContent = step.title || ('단계 ' + (index + 1));
    capText.textContent = step.caption || '설명이 아직 없습니다.';
    syncDots();
    schedule();
  }
  function toggle() {
    if (paused && index === steps.length - 1 && timer === null && playBtn.textContent === '다시 재생') {
      paused = false;
      playBtn.textContent = '일시정지';
      show(0);
      return;
    }
    paused = !paused;
    playBtn.textContent = paused ? '재생' : '일시정지';
    schedule();
  }
  prevBtn.addEventListener('click', function () { show(index - 1); });
  nextBtn.addEventListener('click', function () { show(index + 1); });
  playBtn.addEventListener('click', toggle);
  document.addEventListener('keydown', function (event) {
    if (event.key === 'ArrowRight') { show(index + 1); }
    else if (event.key === 'ArrowLeft') { show(index - 1); }
    else if (event.key === ' ') { event.preventDefault(); toggle(); }
  });
  renderDots();
  show(0);
}

export function buildTourHtml(project) {
  const tour = buildTour(project);
  const safeTitle = escapeHtml(tour.title);
  const json = JSON.stringify(tour).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
  return [
    '<!doctype html>',
    '<html lang="ko">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>' + safeTitle + '</title>',
    '<style>' + PLAYER_CSS + '</style>',
    '</head>',
    '<body>',
    '<div id="tour-root"></div>',
    '<script>',
    '(function(){',
    'var data = ' + json + ';',
    '(' + tourBoot.toString() + ')(data);',
    '})();',
    '</' + 'script>',
    '</body>',
    '</html>',
  ].join('\n');
}
