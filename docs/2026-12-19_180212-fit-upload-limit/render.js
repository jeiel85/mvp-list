import { PRESETS, formatBytes, savingsPercent, unsupportedMessage } from './logic.js';

const ICONS = {
  trash: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none"><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6.5 7l.8 11.2A1.8 1.8 0 0 0 9.1 20h5.8a1.8 1.8 0 0 0 1.8-1.8L17.5 7M10 11v5M14 11v5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  download: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none"><path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  eye: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.6" stroke="currentColor" stroke-width="1.9"/></svg>',
};

export function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'html') node.innerHTML = value;
    else if (key === 'style') node.setAttribute('style', value);
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
    else if (key.startsWith('aria-') || key === 'role' || key === 'for') node.setAttribute(key, value === true ? 'true' : String(value));
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  appendChildren(node, children);
  return node;
}

function appendChildren(node, children) {
  for (const child of children) {
    if (child == null || child === false) continue;
    if (Array.isArray(child)) appendChildren(node, child);
    else if (child instanceof Node) node.appendChild(child);
    else node.appendChild(document.createTextNode(String(child)));
  }
}

function iconEl(name) {
  return h('span', { class: 'icon-inline', 'aria-hidden': 'true', html: ICONS[name] || '' });
}

export function renderPresets(container, activeId) {
  container.replaceChildren(
    ...PRESETS.map((preset) => h('button', {
      type: 'button',
      class: `chip${preset.id === activeId ? ' is-active' : ''}`,
      'data-preset': preset.id,
      'aria-pressed': preset.id === activeId ? 'true' : 'false',
      title: preset.bytes == null ? '목표 용량 없이 품질과 크기 설정만 적용해요' : `파일당 ${preset.label}`,
      text: preset.label,
    })),
    h('button', {
      type: 'button',
      class: `chip chip-custom${activeId === 'custom' ? ' is-active' : ''}`,
      'data-preset': 'custom',
      'aria-pressed': activeId === 'custom' ? 'true' : 'false',
      title: '목표 용량을 직접 입력해요',
      text: '직접 입력',
    }),
  );
}

export function renderSummary(refs, summary, targetBytes) {
  const { summary: box, sumOriginal, sumResult, sumSaved, sumStatus } = refs;
  box.hidden = summary.total === 0;
  if (summary.total === 0) return;

  sumOriginal.textContent = formatBytes(summary.originalBytes);
  if (summary.pending > 0) {
    sumResult.textContent = '계산 중…';
    sumSaved.textContent = '계산 중…';
    sumSaved.classList.remove('is-neg');
  } else {
    sumResult.textContent = formatBytes(summary.resultBytes);
    const pct = summary.savedPercent;
    if (pct < 0) {
      sumSaved.textContent = `${Math.abs(pct) >= 1000 ? '1000+' : Math.abs(pct)}% 증가`;
      sumSaved.classList.add('is-neg');
    } else {
      sumSaved.textContent = `${pct}%`;
      sumSaved.classList.remove('is-neg');
    }
  }

  const parts = [];
  if (summary.pending > 0) {
    parts.push(`${summary.total - summary.pending}/${summary.total}개 처리 완료 · ${summary.pending}개 처리 중`);
  } else if (targetBytes != null) {
    parts.push(`목표 ${formatBytes(targetBytes)} · ${summary.met}개 달성${summary.over > 0 ? `, ${summary.over}개 초과` : ''}`);
    if (summary.failed > 0) parts.push(`실패 ${summary.failed}개`);
  } else {
    parts.push(`${summary.ready}개 처리 완료`);
    if (summary.failed > 0) parts.push(`실패 ${summary.failed}개`);
  }
  if (summary.unsupported > 0) parts.push(`지원 안 함 ${summary.unsupported}개(원본 유지)`);
  sumStatus.textContent = parts.join(' · ');
  sumStatus.classList.toggle('is-warn', summary.over > 0 || summary.failed > 0);
}

export function renderPreview(refs, item, url) {
  const { previewPanel, previewName, previewMeta, previewImg, previewPlaceholder } = refs;
  const show = !!item && item.kind === 'image' && item.status !== 'error';
  previewPanel.hidden = !show;
  if (!show) return;
  previewName.textContent = item.name;
  const hasImage = !!url && !!item.meta;
  previewImg.hidden = !hasImage;
  previewPlaceholder.hidden = hasImage;
  if (hasImage) {
    previewImg.src = url;
    previewImg.alt = `줄인 결과 미리보기: ${item.name}`;
    const q = Math.round((item.meta.qualityUsed ?? 0) * 100);
    previewMeta.textContent = `${item.meta.width}×${item.meta.height} · 품질 ${q}% · ${formatBytes(item.resultBytes)}${item.meta.autoFit ? ' · 자동 맞춤' : ''}`;
  } else {
    previewImg.removeAttribute('src');
    previewImg.alt = '';
    previewMeta.textContent = '미리보기 준비 중…';
  }
}

function buildMetrics(item, status, hasResult, working, pct) {
  const metrics = h('div', { class: 'file-metrics' });
  metrics.append(h('span', {}, '원본 ', h('strong', {}, formatBytes(item.size))));
  if (hasResult) {
    metrics.append(
      h('span', { class: 'metric-arrow', 'aria-hidden': 'true' }, '→'),
      h('span', {}, '결과 ', h('strong', {}, formatBytes(item.resultBytes))),
    );
    const cls = pct > 0 ? 'is-saving' : pct < 0 ? 'is-grow' : 'is-same';
    const label = pct > 0 ? `${pct}% 절약` : pct < 0 ? `${Math.abs(pct) >= 1000 ? '1000+' : Math.abs(pct)}% 증가` : '용량 같음';
    metrics.append(h('span', { class: `pill ${cls}` }, label));
  } else if (working) {
    metrics.append(h('span', { class: 'metric-arrow', 'aria-hidden': 'true' }, '→'), h('span', {}, '줄이는 중…'));
  } else {
    metrics.append(h('span', { class: 'pill is-same' }, '원본 유지'));
  }
  return metrics;
}

function statusTextFor(item) {
  switch (item.status) {
    case 'pending': return '대기 중…';
    case 'working': return '줄이는 중…';
    case 'unsupported': return unsupportedMessage(item.reason);
    case 'error': return item.message || '처리하지 못했어요.';
    default: return item.message || '';
  }
}

function renderItem(item, selectedId, actions) {
  const status = item.status;
  const hasResult = !!item.resultBlob && (status === 'done' || status === 'over' || status === 'warn');
  const working = status === 'working' || status === 'pending';
  const keptOriginal = status === 'unsupported' || status === 'error';
  const pct = hasResult ? savingsPercent(item.size, item.resultBytes) : null;

  let barPct = 100;
  let barClass = '';
  if (hasResult) {
    barPct = Math.min(100, Math.max(2, (item.resultBytes / Math.max(1, item.size)) * 100));
    barClass = status === 'over' || pct < 0 ? ' is-over' : '';
  } else if (working) {
    barClass = ' is-working';
  }
  const bar = h('div', { class: 'bar', 'aria-hidden': 'true' },
    h('span', { class: `bar-fill${barClass}`, style: `width:${barPct.toFixed(1)}%` }),
  );

  const statusRow = h('p', { class: `item-status is-${status}` },
    status === 'working' ? h('span', { class: 'spinner', 'aria-hidden': 'true' }) : null,
    h('span', {}, statusTextFor(item)),
  );

  const actionNodes = [];
  if (item.kind === 'image' && hasResult) {
    const isSelected = selectedId === item.id;
    actionNodes.push(h('button', {
      type: 'button',
      class: `btn small ghost${isSelected ? ' is-selected' : ''}`,
      'aria-pressed': isSelected ? 'true' : 'false',
      onclick: () => actions.onPreview(item.id),
    }, iconEl('eye'), '미리보기'));
  }
  if (hasResult) {
    actionNodes.push(h('button', {
      type: 'button',
      class: 'btn small primary',
      onclick: () => actions.onDownload(item.id),
    }, iconEl('download'), item.kind === 'text' ? '내려받기(.gz)' : '내려받기'));
  }
  if (keptOriginal || status === 'warn') {
    actionNodes.push(h('button', {
      type: 'button',
      class: 'btn small ghost',
      onclick: () => actions.onDownloadOriginal(item.id),
    }, '원본 받기'));
  }

  const removeBtn = h('button', {
    type: 'button',
    class: 'icon-btn',
    'aria-label': `${item.name} 삭제`,
    title: '목록에서 삭제',
    onclick: () => actions.onRemove(item.id),
  }, h('span', { 'aria-hidden': 'true', html: ICONS.trash }));

  return h('li', {
    class: `file-item${selectedId === item.id ? ' is-selected' : ''}`,
    'data-id': item.id,
  },
    h('div', { class: 'file-top' },
      h('div', { class: 'file-title' },
        h('span', { class: 'badge' }, item.label),
        h('span', { class: 'file-name' }, item.name),
      ),
      removeBtn,
    ),
    buildMetrics(item, status, hasResult, working, pct),
    bar,
    statusRow,
    h('div', { class: 'file-actions' }, actionNodes),
  );
}

export function renderFileList(ul, items, selectedId, actions) {
  ul.replaceChildren(...items.map((item) => renderItem(item, selectedId, actions)));
}
