import { formatSeconds } from './logic.js';

function node(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

export function renderProjectSelect(select, store) {
  select.replaceChildren();
  store.projects.forEach((project) => {
    const option = node('option', '', project.name || '이름 없는 투어');
    option.value = project.id;
    select.appendChild(option);
  });
  select.value = store.activeProjectId;
}

export function renderSteps(opts) {
  const { list, empty, count, project, selectedStepId, onSelect, onAction } = opts;
  count.textContent = String(project.steps.length);
  list.replaceChildren();

  project.steps.forEach((step, index) => {
    const item = node('li', 'step-item' + (step.id === selectedStepId ? ' is-selected' : ''));
    item.dataset.stepId = step.id;

    const select = node('button', 'step-select');
    select.type = 'button';
    select.setAttribute('aria-pressed', String(step.id === selectedStepId));
    const number = node('span', 'step-num', String(index + 1));
    const copy = node('span', 'step-copy');
    copy.appendChild(node('strong', '', step.title || '제목 없음'));
    copy.appendChild(node('small', '', step.caption || '설명 없음'));
    const time = node('span', 'step-time', formatSeconds(step.duration));
    select.append(number, copy, time);
    select.addEventListener('click', () => onSelect(step.id));

    const tools = node('div', 'step-tools');
    const actions = [
      { act: 'up', label: '↑', title: '위로 이동', blocked: index === 0 },
      { act: 'down', label: '↓', title: '아래로 이동', blocked: index === project.steps.length - 1 },
      { act: 'dup', label: '복제', title: '단계 복제', blocked: false },
      { act: 'del', label: '삭제', title: '단계 삭제', blocked: false },
    ];
    actions.forEach((action) => {
      const button = node('button', '', action.label);
      button.type = 'button';
      button.dataset.act = action.act;
      button.title = action.title;
      if (action.blocked) {
        button.dataset.blocked = 'true';
        button.classList.add('is-blocked');
        button.title = action.title + ' (이 위치에서는 불가)';
      }
      button.setAttribute('aria-label', action.title + ': ' + (step.title || (index + 1) + '단계'));
      button.addEventListener('click', () => onAction(action.act, step.id));
      tools.appendChild(button);
    });

    item.append(select, tools);
    list.appendChild(item);
  });

  empty.hidden = project.steps.length > 0;
}

export function renderCanvas(opts) {
  const { dropZone, empty, body, img, markers, nameEl, project, selectedStepId, onMarker } = opts;
  const shot = project.screenshots.find((s) => s.id === project.activeScreenshotId)
    || project.screenshots[0]
    || null;
  const hasShot = Boolean(shot);

  empty.hidden = hasShot;
  body.hidden = !hasShot;
  dropZone.classList.toggle('is-filled', hasShot);
  nameEl.textContent = shot ? shot.name : '';
  markers.replaceChildren();

  if (!shot) {
    img.removeAttribute('src');
    return;
  }
  if (img.getAttribute('src') !== shot.dataUrl) img.src = shot.dataUrl;
  img.alt = shot.name + ' 스크린샷';

  project.steps.forEach((step, index) => {
    if (step.screenshotId !== shot.id) return;
    const marker = node('button', 'marker' + (step.id === selectedStepId ? ' is-selected' : ''), String(index + 1));
    marker.type = 'button';
    marker.style.left = (step.x * 100) + '%';
    marker.style.top = (step.y * 100) + '%';
    marker.title = step.title || ((index + 1) + '단계');
    marker.setAttribute('aria-label', (index + 1) + '단계 지점: ' + (step.title || '탭 위치'));
    marker.addEventListener('click', () => onMarker(step.id));
    markers.appendChild(marker);
  });
}

export function renderShotStrip(opts) {
  const { container, project, onSelect, onDelete } = opts;
  container.replaceChildren();
  container.hidden = project.screenshots.length === 0;

  project.screenshots.forEach((shot) => {
    const wrap = node('div', 'shot-thumb-wrap');
    const thumb = node('button', 'shot-thumb' + (shot.id === project.activeScreenshotId ? ' is-active' : ''));
    thumb.type = 'button';
    thumb.title = shot.name;
    thumb.setAttribute('aria-label', shot.name + ' 스크린샷 보기');
    const img = node('img');
    img.src = shot.dataUrl;
    img.alt = '';
    thumb.appendChild(img);
    thumb.addEventListener('click', () => onSelect(shot.id));

    const del = node('button', 'thumb-del', '×');
    del.type = 'button';
    del.title = '스크린샷 삭제';
    del.setAttribute('aria-label', shot.name + ' 스크린샷 삭제');
    del.addEventListener('click', (event) => {
      event.stopPropagation();
      if (del.dataset.armed === '1') {
        onDelete(shot.id);
        return;
      }
      del.dataset.armed = '1';
      del.classList.add('is-armed');
      del.textContent = '!';
      del.title = '한 번 더 누르면 삭제됩니다';
      window.setTimeout(() => {
        if (!del.isConnected) return;
        del.dataset.armed = '0';
        del.classList.remove('is-armed');
        del.textContent = '×';
        del.title = '스크린샷 삭제';
      }, 2600);
    });

    wrap.append(thumb, del);
    container.appendChild(wrap);
  });
}

export function renderInspector(opts) {
  const { form, empty, titleInput, captionInput, captionCount, durationInput, durationError, shotSelect, project, step } = opts;
  if (!step) {
    empty.hidden = false;
    form.hidden = true;
    return;
  }
  empty.hidden = true;
  form.hidden = false;
  titleInput.value = step.title;
  captionInput.value = step.caption;
  captionCount.textContent = String(step.caption.length);
  durationInput.value = String(step.duration / 1000);
  durationError.hidden = true;
  durationError.textContent = '';

  shotSelect.replaceChildren();
  project.screenshots.forEach((shot) => {
    const option = node('option', '', shot.name);
    option.value = shot.id;
    shotSelect.appendChild(option);
  });
  shotSelect.value = step.screenshotId;
}
