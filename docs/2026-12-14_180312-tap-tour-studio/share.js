import { buildTourHtml, exportFileName } from './logic.js';

let toastTimer = null;

export function showToast(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  window.clearTimeout(toastTimer);
  el.textContent = message;
  el.hidden = false;
  toastTimer = window.setTimeout(() => {
    el.hidden = true;
  }, 3600);
}

export function openPreview(project) {
  const previousOverflow = document.documentElement.style.overflow;
  const previousFocus = document.activeElement;

  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', '투어 전체 화면 미리보기');

  const bar = document.createElement('div');
  bar.className = 'overlay-bar';
  const label = document.createElement('span');
  label.textContent = '미리보기 · 실제 재생 화면';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn';
  closeBtn.textContent = '닫기 (Esc)';
  bar.appendChild(label);
  bar.appendChild(closeBtn);

  const frame = document.createElement('iframe');
  frame.title = '투어 미리보기';
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.srcdoc = buildTourHtml(project);

  overlay.appendChild(bar);
  overlay.appendChild(frame);
  document.body.appendChild(overlay);
  document.documentElement.style.overflow = 'hidden';

  function close() {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
    document.documentElement.style.overflow = previousOverflow;
    if (previousFocus && typeof previousFocus.focus === 'function') {
      previousFocus.focus();
    }
  }
  function onKey(event) {
    if (event.key === 'Escape') close();
  }

  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });
  closeBtn.addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  closeBtn.focus();
  return { close };
}

export function previewTour(project) {
  const html = buildTourHtml(project);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  let opened = null;
  try {
    opened = window.open(url, '_blank');
  } catch (err) {
    opened = null;
  }
  if (opened) {
    try {
      opened.opener = null;
    } catch (err) {
      // cross-window access can be blocked; the preview still works
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    return 'tab';
  }
  URL.revokeObjectURL(url);
  openPreview(project);
  return 'overlay';
}

export function downloadTour(project) {
  const html = buildTourHtml(project);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = exportFileName(project.name);
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return link.download;
}
