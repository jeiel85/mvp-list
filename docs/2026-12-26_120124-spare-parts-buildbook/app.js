import {
  CATEGORIES, PARTS, MODELS, STORAGE_KEY,
  emptyInventory, normalizeInventory, setQty, adjustQty, sampleInventory, categoryOwned,
  calcMatch, rankModels, sortRanked, checklistRows, fillMissing, partName,
  printModelData, printInventoryData, clampStep, stepShapesThrough,
  markBuilt, unmarkBuilt, isBuilt, builtEntries, builtCount, todayISO, formatDateKo,
  summaryStats, parseState, serializeState,
} from './logic.js';

const $ = (id) => document.getElementById(id);

function loadState() {
  try {
    const parsed = parseState(localStorage.getItem(STORAGE_KEY));
    if (parsed) return parsed;
  } catch {
    /* storage may be blocked; fall back to in-memory state */
  }
  return { inventory: emptyInventory(), built: {} };
}

let state = loadState();
let selectedId = null;
let stepIndex = 0;
let sortKey = 'match';
let onlyBuildable = false;
let toastTimer = 0;
let storageWarned = false;

function esc(value) {
  return String(value).replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

function showToast(message) {
  const el = $('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('is-visible'), 2800);
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, serializeState(state));
  } catch {
    if (!storageWarned) {
      storageWarned = true;
      showToast('브라우저 저장소를 쓸 수 없어 이번 화면에서만 유지됩니다.');
    }
  }
}

function renderInventory() {
  const list = $('inventory-list');
  const inv = normalizeInventory(state.inventory);
  list.innerHTML = CATEGORIES.map((cat) => {
    const rows = PARTS.filter((p) => p.category === cat.id).map((part) => `
      <div class="inv-row">
        <span class="inv-name" id="part-name-${part.id}">${esc(part.name)}</span>
        <div class="stepper" role="group" aria-labelledby="part-name-${part.id}">
          <button type="button" class="step-btn" data-part="${part.id}" data-delta="-1" aria-label="${esc(part.name)} 1개 줄이기">−</button>
          <input class="qty-input" type="number" inputmode="numeric" min="0" max="999" step="1" value="${inv[part.id]}" data-part="${part.id}" aria-label="${esc(part.name)} 보유 수량">
          <button type="button" class="step-btn" data-part="${part.id}" data-delta="1" aria-label="${esc(part.name)} 1개 늘리기">+</button>
        </div>
      </div>`).join('');
    return `<section class="inv-group" aria-labelledby="cat-${cat.id}">
      <h3 class="inv-group-title" id="cat-${cat.id}"><span>${esc(cat.name)}</span><span class="inv-group-count" data-count="${cat.id}">0개</span></h3>
      ${rows}
    </section>`;
  }).join('');
}

function syncInventoryInputs() {
  const inv = normalizeInventory(state.inventory);
  const byCat = categoryOwned(inv);
  document.querySelectorAll('.qty-input').forEach((input) => {
    const partId = input.dataset.part;
    if (partId && inv[partId] !== undefined && document.activeElement !== input) {
      input.value = String(inv[partId]);
    }
  });
  document.querySelectorAll('[data-count]').forEach((el) => {
    el.textContent = `${byCat[el.dataset.count] ?? 0}개`;
  });
}

function refreshSummary() {
  const stats = summaryStats(state.inventory, state.built);
  $('stat-owned').textContent = String(stats.owned);
  $('stat-buildable').textContent = String(stats.buildable);
  $('stat-built').textContent = String(stats.built);

  const line = $('closest-line');
  if (stats.owned === 0) {
    line.innerHTML = '서랍이 비어 있어요. 가진 부품을 체크하거나 <strong>예시 서랍 채우기</strong>로 먼저 둘러보세요.';
    return;
  }
  const ranked = rankModels(state.inventory);
  const next = ranked.find((entry) => !entry.match.buildable);
  const ready = `${MODELS.length}개 모형 중 <strong>${stats.buildable}개</strong>를 바로 만들 수 있어요.`;
  const tail = next
    ? ` 다음 목표는 <strong>${esc(next.model.name)}</strong>(${next.match.missingQty}개 부족).`
    : ' 모든 모형을 바로 만들 수 있어요!';
  line.innerHTML = ready + tail;
}

const LINE = 'rgba(25, 18, 6, 0.36)';
const HOLE = '#fff8ea';

function traceRoundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function drawBeam(ctx, s) {
  const gap = 15;
  const h = 15;
  const len = (s.n - 1) * gap + 16;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(((s.a || 0) * Math.PI) / 180);
  traceRoundRect(ctx, -len / 2, -h / 2, len, h, 7);
  ctx.fillStyle = s.c;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = LINE;
  ctx.stroke();
  const start = -((s.n - 1) * gap) / 2;
  for (let i = 0; i < s.n; i += 1) {
    ctx.beginPath();
    ctx.arc(start + i * gap, 0, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = HOLE;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = LINE;
    ctx.stroke();
  }
  ctx.restore();
}

function drawBlock(ctx, s) {
  const cell = 20;
  const w = s.w * cell;
  const h = s.h * cell;
  ctx.save();
  ctx.translate(s.x, s.y);
  traceRoundRect(ctx, -w / 2, -h / 2, w, h, 4);
  ctx.fillStyle = s.c;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = LINE;
  ctx.stroke();
  for (let ix = 0; ix < s.w; ix += 1) {
    for (let iy = 0; iy < s.h; iy += 1) {
      const cx = -w / 2 + cell / 2 + ix * cell;
      const cy = -h / 2 + cell / 2 + iy * cell;
      ctx.beginPath();
      ctx.arc(cx, cy, 5.6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.16)';
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawPin(ctx, s) {
  const len = s.long ? 32 : 21;
  const t = 7;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(((s.a || 0) * Math.PI) / 180);
  traceRoundRect(ctx, -len / 2, -t / 2, len, t, t / 2);
  ctx.fillStyle = s.c;
  ctx.fill();
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = LINE;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.beginPath();
  ctx.arc(-len / 2 + t / 2 + 1, 0, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(len / 2 - t / 2 - 1, 0, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawGear(ctx, s) {
  const teeth = s.teeth || 8;
  const r = s.r;
  const root = r * 0.78;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(((s.a || 0) * Math.PI) / 180);
  ctx.beginPath();
  const points = teeth * 4;
  for (let i = 0; i < points; i += 1) {
    const ang = (i / points) * Math.PI * 2;
    const rad = i % 4 === 1 || i % 4 === 2 ? r : root;
    const px = Math.cos(ang) * rad;
    const py = Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = s.c;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = LINE;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.17)';
  ctx.stroke();
  for (let i = 0; i < 5; i += 1) {
    const ang = (i / 5) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(Math.cos(ang) * r * 0.56, Math.sin(ang) * r * 0.56, Math.max(1.3, r * 0.055), 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(4, r * 0.2), 0, Math.PI * 2);
  ctx.fillStyle = HOLE;
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = LINE;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(1.6, r * 0.075), 0, Math.PI * 2);
  ctx.fillStyle = '#4b5563';
  ctx.fill();
  ctx.restore();
}

function drawWheel(ctx, s) {
  const r = s.r;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = s.c;
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
  ctx.fillStyle = '#e9e3d6';
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.24)';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
  ctx.fillStyle = '#9aa1ab';
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.11, 0, Math.PI * 2);
  ctx.fillStyle = '#2f3540';
  ctx.fill();
  ctx.restore();
}

function drawBackdrop(ctx) {
  ctx.fillStyle = '#f7f3e8';
  ctx.fillRect(0, 0, 360, 240);
  ctx.fillStyle = '#e4ddcc';
  for (let x = 20; x < 360; x += 20) {
    for (let y = 20; y < 240; y += 20) {
      ctx.beginPath();
      ctx.arc(x, y, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.beginPath();
  ctx.moveTo(26, 229);
  ctx.lineTo(334, 229);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#d9d0bc';
  ctx.stroke();
}

function drawAssembly(canvas, shapes) {
  if (!canvas || typeof canvas.getContext !== 'function') return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const cssW = Math.max(220, Math.round(canvas.clientWidth || 360));
  const cssH = Math.round((cssW * 240) / 360);
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  const scale = canvas.width / 360;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  drawBackdrop(ctx);
  const painters = { beam: drawBeam, block: drawBlock, pin: drawPin, gear: drawGear, wheel: drawWheel };
  for (const shape of shapes) {
    const painter = painters[shape.t];
    if (painter) painter(ctx, shape);
  }
}

function missingSummary(match) {
  return match.missing.map((m) => `${partName(m.partId)} ${m.short}개`).join(', ');
}

function renderModelList() {
  const list = $('model-list');
  const ordered = sortRanked(rankModels(state.inventory), sortKey)
    .map((entry, index) => ({ ...entry, rank: index + 1 }));
  const visible = onlyBuildable ? ordered.filter((entry) => entry.match.buildable) : ordered;

  if (visible.length === 0) {
    list.innerHTML = `<div class="empty" style="grid-column: 1 / -1">
      <strong>지금 바로 만들 수 있는 모형이 없어요</strong>
      필터를 끄고 부족한 부품이 적은 모형부터 확인해 보세요. 부품을 조금만 더 채우면 금방 만들 수 있어요.
    </div>`;
    return;
  }

  list.innerHTML = visible.map(({ model, match, rank }) => {
    const built = isBuilt(state.built, model.id);
    const classes = ['model-card'];
    if (match.buildable) classes.push('is-ready');
    if (built) classes.push('is-built');
    if (selectedId === model.id) classes.push('is-selected');
    const rankLabel = sortKey === 'match'
      ? `<span class="card-rank">추천 ${rank}</span>`
      : `<span class="card-rank is-plain">${esc(model.level)}</span>`;
    const builtBadge = built ? '<span class="badge badge-built">✓ 완성</span>' : '';
    const statusBadge = match.buildable
      ? '<span class="badge badge-ok">지금 조립 가능</span>'
      : `<span class="badge badge-miss">${match.missingQty}개 부족</span>`;
    const missingLine = match.buildable
      ? '부족한 부품 없이 바로 조립할 수 있어요.'
      : `부족: ${missingSummary(match)}`;
    return `<article class="${classes.join(' ')}" data-model-id="${esc(model.id)}">
      <div class="card-top">
        ${rankLabel}
        <div class="badge-row">${builtBadge}${statusBadge}</div>
      </div>
      <h3 class="card-title">${esc(model.name)}</h3>
      <p class="card-blurb">${esc(model.blurb)}</p>
      <p class="card-meta"><span>${esc(model.level)}</span><span>약 ${model.minutes}분</span><span>부품 ${match.needed}개</span></p>
      <p class="card-missing${match.buildable ? ' is-ok' : ''}">${esc(missingLine)}</p>
      <button type="button" class="btn btn-primary btn-sm" data-action="open-model" data-model-id="${esc(model.id)}" aria-label="${esc(model.name)} 도면 보기">도면 보기</button>
    </article>`;
  }).join('');
}

function renderDetail(focusAction) {
  const host = $('model-detail');
  const model = MODELS.find((m) => m.id === selectedId);
  if (!model) {
    host.hidden = true;
    host.innerHTML = '';
    host.removeAttribute('data-model-id');
    return;
  }

  stepIndex = clampStep(stepIndex, model.steps.length);
  const step = model.steps[stepIndex];
  const match = calcMatch(model, state.inventory);
  const rows = checklistRows(model, state.inventory);
  const built = isBuilt(state.built, model.id);
  const atStart = stepIndex === 0;
  const atEnd = stepIndex === model.steps.length - 1;
  const rowsHtml = rows.map((row) => `<tr class="${row.ok ? '' : 'is-short'}">
      <th scope="row">${esc(row.name)}</th>
      <td>${row.need}</td>
      <td>${row.have}</td>
      <td>${row.ok ? '충분' : `${row.short}개 부족`}</td>
    </tr>`).join('');

  host.hidden = false;
  host.dataset.modelId = model.id;
  host.innerHTML = `<div class="detail-head">
      <div>
        <p class="eyebrow">${esc(model.level)} · 약 ${model.minutes}분 · 부품 ${match.needed}개</p>
        <h3 id="detail-title" tabindex="-1">${esc(model.name)}</h3>
        <p class="detail-blurb">${esc(model.blurb)}</p>
      </div>
      <button type="button" class="btn btn-ghost btn-sm" data-action="close" aria-label="도면 닫기">닫기</button>
    </div>
    <div class="detail-body">
      <div class="canvas-wrap">
        <canvas id="assembly-canvas" role="img" aria-label="${esc(model.name)} 조립 ${stepIndex + 1}단계 미리보기"></canvas>
        <div class="step-bar">
          <button type="button" class="btn btn-outline btn-sm" data-action="prev-step" aria-disabled="${atStart}">← 이전</button>
          <span class="step-count" aria-live="polite">${stepIndex + 1} / ${model.steps.length} 단계</span>
          <button type="button" class="btn btn-outline btn-sm" data-action="next-step" aria-disabled="${atEnd}">다음 →</button>
        </div>
        <div class="step-text">
          <strong class="step-title">${stepIndex + 1}단계 · ${esc(step.title)}</strong>
          <p>${esc(step.tip)}</p>
        </div>
      </div>
      <div class="detail-side">
        <div class="match-banner ${match.buildable ? 'ok' : 'miss'}">
          <strong>${match.buildable ? '지금 바로 조립할 수 있어요' : `부품 ${match.missingQty}개가 부족해요`}</strong>
          <span>필요 ${match.needed}개 중 ${match.owned}개 보유 · ${match.percent}% 준비됨</span>
          <div class="progress" role="progressbar" aria-label="부품 준비율" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${match.percent}"><span style="width:${match.percent}%"></span></div>
        </div>
        <table class="parts-table">
          <caption class="sr-only">${esc(model.name)}에 필요한 부품과 보유 수량</caption>
          <thead><tr><th scope="col">부품</th><th scope="col">필요</th><th scope="col">보유</th><th scope="col">상태</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div class="detail-actions">
          ${match.missingQty > 0 ? '<button type="button" class="btn btn-outline btn-sm" data-action="fill">부족분 서랍에 채우기</button>' : ''}
          <button type="button" class="btn ${built ? 'btn-soft' : 'btn-primary'} btn-sm" data-action="toggle-built" aria-pressed="${built}">${built ? `만든 기록 해제 (${esc(formatDateKo(state.built[model.id]))})` : '만든 것으로 표시'}</button>
          <button type="button" class="btn btn-outline btn-sm" data-action="print-model">체크리스트 인쇄</button>
        </div>
      </div>
    </div>`;

  const canvas = host.querySelector('#assembly-canvas');
  drawAssembly(canvas, stepShapesThrough(model, stepIndex));

  if (focusAction) {
    const target = host.querySelector(`[data-action="${focusAction}"]`);
    if (target) target.focus({ preventScroll: true });
  }
}

function renderBuilt() {
  const entries = builtEntries(state.built).sort((a, b) => (
    String(b.date).localeCompare(String(a.date)) || a.model.name.localeCompare(b.model.name, 'ko')
  ));
  const count = builtCount(state.built);
  const total = MODELS.length;
  const percent = Math.round((count / total) * 100);

  $('built-summary').innerHTML = `<div class="built-summary">
      <strong>${total}개 중 ${count}개 완성</strong>
      <div class="built-progress" role="progressbar" aria-label="완성 배지 진행률" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${count}"><span style="width:${percent}%"></span></div>
      <span class="badge badge-built">배지 ${count}개</span>
    </div>`;

  const list = $('built-list');
  if (entries.length === 0) {
    list.innerHTML = `<div class="empty">
      <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
        <rect x="8" y="34" width="48" height="20" rx="4" fill="#f1d9a8"/>
        <rect x="14" y="20" width="24" height="14" rx="3" fill="#9fc3f5"/>
        <rect x="38" y="16" width="16" height="18" rx="3" fill="#f4b41a"/>
        <circle cx="20" cy="27" r="2.6" fill="#fff"/><circle cx="29" cy="27" r="2.6" fill="#fff"/>
        <circle cx="44" cy="22" r="2.6" fill="#fff"/><circle cx="49" cy="22" r="2.6" fill="#fff"/>
        <circle cx="44" cy="29" r="2.6" fill="#fff"/><circle cx="49" cy="29" r="2.6" fill="#fff"/>
        <rect x="8" y="34" width="48" height="20" rx="4" fill="none" stroke="#8a7a5c" stroke-width="2"/>
      </svg>
      <strong>아직 만든 모형이 없어요</strong>
      도면을 열어 '만든 것으로 표시'를 누르면 이곳에 완성 배지와 날짜가 쌓입니다.
    </div>`;
    return;
  }

  list.innerHTML = `<ul class="built-list">${entries.map(({ model, date }) => `<li class="built-item">
      <span class="medal" aria-hidden="true">✓</span>
      <div class="built-info">
        <strong>${esc(model.name)}</strong>
        <span class="built-date">${esc(formatDateKo(date))} 완성</span>
      </div>
      <button type="button" class="btn btn-ghost btn-sm" data-action="unbuild" data-model-id="${esc(model.id)}" aria-label="${esc(model.name)} 만든 기록 삭제">기록 삭제</button>
    </li>`).join('')}</ul>`;
}

function fillPrintArea(html) {
  $('print-area').innerHTML = html;
}

function openPrintDialog() {
  try {
    window.print();
  } catch {
    showToast('인쇄 창을 열 수 없어요. 브라우저의 인쇄 기능을 이용해 주세요.');
  }
}

function printModelChecklist(model) {
  const data = printModelData(model, state.inventory);
  const rows = data.rows.map((r) => `<tr>
      <td class="print-box">☐</td>
      <td>${esc(r.name)}</td>
      <td>${esc(r.categoryName)}</td>
      <td>${r.need}</td>
      <td>${r.have}</td>
      <td>${r.short > 0 ? `${r.short}개 부족` : '충분'}</td>
    </tr>`).join('');
  fillPrintArea(`<h1>${esc(data.title)}</h1>
    <p class="print-meta">${esc(data.summary)} · ${esc(formatDateKo(todayISO()))}</p>
    <p class="print-note">${esc(data.status)}</p>
    <table>
      <thead><tr><th>확인</th><th>부품</th><th>종류</th><th>필요</th><th>보유</th><th>상태</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <p class="print-foot">여분 부품 조립책 · 서랍에서 필요한 부품을 하나씩 체크하며 준비하세요.</p>`);
  openPrintDialog();
}

function printInventoryChecklist() {
  const data = printInventoryData(state.inventory, formatDateKo(todayISO()));
  const groups = data.groups.map((group) => `<h2>${esc(group.name)}</h2>
    <table>
      <thead><tr><th>확인</th><th>부품</th><th>서랍에 있는 수량</th></tr></thead>
      <tbody>${group.items.map((item) => `<tr>
        <td class="print-box">☐</td><td>${esc(item.name)}</td><td>${item.qty}개</td>
      </tr>`).join('')}</tbody>
    </table>`).join('');
  fillPrintArea(`<h1>${esc(data.title)}</h1>
    <p class="print-meta">${esc(data.summary)}</p>
    ${groups}
    <p class="print-foot">여분 부품 조립책 · 실제 서랍과 대조하며 체크하세요.</p>`);
  openPrintDialog();
}

function refreshAll() {
  persist();
  syncInventoryInputs();
  refreshSummary();
  renderModelList();
  renderDetail();
  renderBuilt();
}

function focusDetailAction(action) {
  const target = $('model-detail').querySelector(`[data-action="${action}"]`);
  if (target) target.focus({ preventScroll: true });
}

function openModel(modelId) {
  if (!MODELS.some((m) => m.id === modelId)) return;
  selectedId = modelId;
  stepIndex = 0;
  renderModelList();
  renderDetail();
  const host = $('model-detail');
  host.scrollIntoView({ block: 'start' });
  const title = $('detail-title');
  if (title) title.focus({ preventScroll: true });
}

function handleInventoryClick(event) {
  const btn = event.target.closest('button[data-part]');
  if (!btn) return;
  state.inventory = adjustQty(state.inventory, btn.dataset.part, Number(btn.dataset.delta));
  refreshAll();
}

function handleInventoryInput(event) {
  const input = event.target.closest('.qty-input');
  if (!input) return;
  const raw = input.value.trim();
  if (raw === '') return;
  const num = Number(raw);
  if (!Number.isFinite(num)) return;
  const partId = input.dataset.part;
  state.inventory = setQty(state.inventory, partId, num);
  const clamped = normalizeInventory(state.inventory)[partId];
  if (clamped !== num) input.value = String(clamped);
  refreshAll();
}

function handleInventoryChange(event) {
  const input = event.target.closest('.qty-input');
  if (!input) return;
  const raw = input.value.trim();
  const partId = input.dataset.part;
  state.inventory = setQty(state.inventory, partId, raw === '' || !Number.isFinite(Number(raw)) ? 0 : raw);
  input.value = String(normalizeInventory(state.inventory)[partId]);
  refreshAll();
}

function handleModelListClick(event) {
  const btn = event.target.closest('button[data-action="open-model"]');
  if (!btn) return;
  openModel(btn.dataset.modelId);
}

function handleDetailClick(event) {
  const btn = event.target.closest('button[data-action]');
  if (!btn) return;
  const host = $('model-detail');
  const model = MODELS.find((m) => m.id === host.dataset.modelId);
  if (!model) return;
  const action = btn.dataset.action;

  if (action === 'close') {
    selectedId = null;
    stepIndex = 0;
    host.hidden = true;
    host.innerHTML = '';
    host.removeAttribute('data-model-id');
    renderModelList();
    const opener = document.querySelector(`#model-list [data-action="open-model"][data-model-id="${model.id}"]`);
    if (opener) opener.focus();
    return;
  }

  if (action === 'prev-step' || action === 'next-step') {
    if (btn.getAttribute('aria-disabled') === 'true') {
      btn.focus();
      return;
    }
    const delta = action === 'next-step' ? 1 : -1;
    stepIndex = clampStep(stepIndex + delta, model.steps.length);
    renderDetail(action);
    return;
  }

  if (action === 'fill') {
    state.inventory = fillMissing(state.inventory, model);
    refreshAll();
    focusDetailAction('toggle-built');
    showToast('부족했던 부품을 서랍에 채웠어요. 이제 바로 조립할 수 있어요.');
    return;
  }

  if (action === 'toggle-built') {
    if (isBuilt(state.built, model.id)) {
      state.built = unmarkBuilt(state.built, model.id);
      refreshAll();
      focusDetailAction('toggle-built');
      showToast(`'${model.name}' 만든 기록을 지웠어요.`);
    } else {
      state.built = markBuilt(state.built, model.id, todayISO());
      refreshAll();
      focusDetailAction('toggle-built');
      showToast(`'${model.name}' 완성! 만든 기록에 배지를 남겼어요.`);
    }
    return;
  }

  if (action === 'print-model') {
    printModelChecklist(model);
  }
}

function handleBuiltClick(event) {
  const btn = event.target.closest('button[data-action="unbuild"]');
  if (!btn) return;
  const modelId = btn.dataset.modelId;
  const model = MODELS.find((m) => m.id === modelId);
  if (!model) return;
  state.built = unmarkBuilt(state.built, modelId);
  refreshAll();
  const title = $('built-title');
  if (title) title.focus({ preventScroll: true });
  showToast(`'${model.name}' 만든 기록을 지웠어요.`);
}

let resizeTimer = 0;
function handleResize() {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    if (!selectedId) return;
    const model = MODELS.find((m) => m.id === selectedId);
    const canvas = $('assembly-canvas');
    if (model && canvas) drawAssembly(canvas, stepShapesThrough(model, stepIndex));
  }, 120);
}

function init() {
  renderInventory();
  syncInventoryInputs();
  refreshSummary();
  renderModelList();
  renderDetail();
  renderBuilt();

  $('inventory-list').addEventListener('click', handleInventoryClick);
  $('inventory-list').addEventListener('input', handleInventoryInput);
  $('inventory-list').addEventListener('change', handleInventoryChange);
  $('model-list').addEventListener('click', handleModelListClick);
  $('model-detail').addEventListener('click', handleDetailClick);
  $('built-list').addEventListener('click', handleBuiltClick);

  $('btn-sample').addEventListener('click', () => {
    state.inventory = sampleInventory();
    refreshAll();
    const stats = summaryStats(state.inventory, state.built);
    showToast(`예시 서랍을 채웠어요. ${stats.buildable}개 모형을 바로 만들 수 있어요.`);
  });

  $('btn-clear').addEventListener('click', () => {
    state.inventory = emptyInventory();
    refreshAll();
    showToast('서랍을 비웠어요. 만든 기록은 그대로 남아 있어요.');
  });

  $('btn-print-inventory').addEventListener('click', printInventoryChecklist);

  $('sort-select').addEventListener('change', (event) => {
    sortKey = event.target.value;
    renderModelList();
  });

  $('filter-buildable').addEventListener('change', (event) => {
    onlyBuildable = event.target.checked;
    renderModelList();
  });

  window.addEventListener('resize', handleResize);
}

init();
