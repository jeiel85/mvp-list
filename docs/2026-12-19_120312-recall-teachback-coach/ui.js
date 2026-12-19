import {
  RATINGS, formatDateKo, getDueCards, nextDueDate, isNewCard, computeStreak,
  intervalLabel, findCard,
} from './logic.js';

export const EXAMPLE_NOTE = {
  title: '예시: 인지심리학 핵심 개념',
  text: [
    '인지심리학은 사람이 정보를 어떻게 받아들이고 저장하고 꺼내 쓰는지 연구하는 학문이다.',
    '작업기억은 현재 의식에서 동시에 다룰 수 있는 정보의 양이 매우 제한적이다.',
    '장기기억은 반복적인 인출 연습을 통해 더 오래 유지된다.',
    '간섭효과는 비슷한 정보들이 서로의 기억을 방해하는 현상이다.',
    '분산학습은 같은 시간을 몰아서 공부하는 것보다 긴 간격으로 나누어 공부하는 방식이다.',
    '인출연습은 책을 다시 읽는 것보다 기억을 더 강하게 만든다.',
    '메타인지는 자신의 이해 정도를 스스로 점검하는 능력이다.',
  ].join('\n'),
};

export const RATING_KO = { again: '다시', hard: '어려움', good: '좋음', easy: '쉬움' };

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function fileInputHtml(label = 'JSON 파일 가져오기') {
  return `<label class="btn btn-small file-btn">${esc(label)}<input type="file" accept="application/json,.json" data-action="import-file" aria-label="${esc(label)}"></label>`;
}

export function renderDeckForm(ui) {
  const form = ui.form;
  return `
  <form class="stack" data-form="create-deck" novalidate>
    <div class="field">
      <label class="field-label">카드 묶음 제목 <span class="optional">(비워 두면 날짜로 정해져요)</span>
        <input class="input" name="title" data-field="title" value="${esc(form.title)}" maxlength="60" placeholder="예: 생물학 3장 · 광합성" autocomplete="off">
      </label>
    </div>
    <div class="field">
      <label class="field-label">노트 내용
        <textarea class="textarea" name="text" data-field="text" rows="7" placeholder="강의 노트나 요약을 붙여넣으세요.&#10;한 문장에서 핵심 용어 하나를 자동으로 빈칸으로 만듭니다." aria-invalid="${form.error ? 'true' : 'false'}">${esc(form.text)}</textarea>
      </label>
      <p class="hint">문장은 마침표·물음표·느낌표 또는 줄바꿈으로 구분합니다. 핵심 용어가 뚜렷한 문장일수록 카드가 좋아져요. 한 묶음에 최대 100장.</p>
    </div>
    ${form.error ? `<p class="error-text" role="alert">${esc(form.error)}</p>` : ''}
    <div class="btn-row">
      <button type="submit" class="btn btn-primary">카드 묶음 만들기</button>
      <button type="button" class="btn btn-soft" data-action="fill-example">예시 노트 채우기</button>
    </div>
  </form>`;
}

function renderEmptyToday(ui) {
  return `
  <div class="panel stack">
    <h2 class="page-title">노트를 붙여넣고 첫 카드를 만들어 보세요</h2>
    <p class="lede">외우고 싶은 강의 노트나 요약을 그대로 붙여넣으면, 문장마다 핵심 용어를 가린 인출 카드가 만들어집니다. 서버도 계정도 필요 없어요.</p>
    <ol class="steps">
      <li><span><strong>노트 붙여넣기</strong>문장을 한 줄에 하나씩 적으면 카드가 됩니다.</span></li>
      <li><span><strong>떠올리며 설명하기</strong>빈칸을 채우거나 개념을 내 말로 설명합니다.</span></li>
      <li><span><strong>스스로 채점하기</strong>다시·어려움·좋음·쉬움으로 나누면 다음 복습 날짜가 정해집니다.</span></li>
    </ol>
  </div>
  <div class="panel stack">
    <div>
      <h2 class="section-title">노트로 카드 만들기</h2>
      <p class="small muted">예시 노트로 먼저 체험해 봐도 좋아요.</p>
    </div>
    ${renderDeckForm(ui)}
  </div>
  <div class="panel panel-flat stack">
    <h2 class="section-title">이미 내보낸 파일이 있나요?</h2>
    <p class="small muted">카드 관리에서 내보낸 JSON 파일을 가져와 이어서 복습할 수 있습니다.</p>
    <div class="row">${fileInputHtml()}</div>
    ${ui.importError ? `<p class="error-text" role="alert">${esc(ui.importError)}</p>` : ''}
  </div>`;
}

function renderCompletion(session) {
  const r = session.results;
  return `
  <div class="panel completion stack">
    <p class="chip chip-recall">오늘 복습 완료</p>
    <h2 class="big">오늘의 복습을 마쳤어요</h2>
    <p class="lede">스스로 채점한 결과로 다음 복습 날짜를 정해 두었습니다. ${session.done}번 채점했어요.</p>
    <div class="result-chips">
      ${RATINGS.map((rating) => `<span class="chip">${RATING_KO[rating]} ${r[rating]}</span>`).join('')}
    </div>
    <div class="btn-row" style="justify-content:center">
      <button type="button" class="btn btn-primary" data-action="close-session">오늘 화면으로</button>
      <button type="button" class="btn" data-action="nav" data-view="stats">기록 보기</button>
    </div>
  </div>`;
}

function renderPractice({ state, ui, today }) {
  const s = ui.session;
  if (s.finished) return renderCompletion(s);
  const found = findCard(state.decks, s.queue[s.pos]);
  if (!found) {
    return `<div class="panel stack">
      <h2 class="section-title">복습을 이어갈 수 없어요</h2>
      <p class="lede">해당 카드를 찾을 수 없습니다. 묶음이 삭제되었을 수 있어요.</p>
      <div><button type="button" class="btn btn-primary" data-action="close-session">오늘 화면으로</button></div>
    </div>`;
  }
  const { deck, card } = found;
  const isTeach = s.mode === 'teach';
  const pct = s.total ? Math.round((s.pos / s.total) * 100) : 0;
  const modeLabel = isTeach ? '설명 연습' : '인출 카드';

  let promptHtml;
  if (isTeach) {
    promptHtml = `
      <div class="prompt-card">
        <p class="prompt-label">개념을 내 말로 설명해 보세요</p>
        <h3 class="concept-text">${esc(card.answer)}</h3>
        <p class="lede">핵심 원리, 이유, 예시를 떠올려 설명해 보세요.</p>
        ${s.revealed ? '' : `
        <div class="explain-box">
          <label class="field-label" for="explain-input">내 설명 <span class="optional">(원문과 비교해 볼 수 있어요)</span></label>
          <textarea id="explain-input" class="textarea" data-field="explanation" rows="5" aria-invalid="${s.error ? 'true' : 'false'}" placeholder="아는 만큼 내 말로 적어 보세요. 막히면 '모르겠어요'라고 적어도 좋아요.">${esc(s.explanation)}</textarea>
          ${s.error ? `<p class="error-plain" role="alert">${esc(s.error)}</p>` : ''}
        </div>`}
      </div>`;
  } else {
    promptHtml = `
      <div class="prompt-card">
        <p class="prompt-label">빈칸에 들어갈 말은?</p>
        <p class="prompt-text">${esc(card.prompt)}</p>
        ${s.revealed ? `<p class="answer-line">정답: <strong>${esc(card.answer)}</strong></p>` : ''}
      </div>`;
  }

  let actionsHtml;
  if (!s.revealed) {
    actionsHtml = isTeach
      ? `<div class="stack">
          <button type="button" class="btn btn-primary btn-block" data-action="reveal">설명 마치고 원문 보기</button>
          <button type="button" class="btn btn-ghost btn-block" data-action="reveal-skip">생각나지 않아요 · 바로 원문 보기</button>
        </div>`
      : `<button type="button" class="btn btn-primary btn-block" data-action="reveal">정답 보기</button>`;
  } else {
    actionsHtml = `
      <div class="source-card">
        <p class="label">원문 노트</p>
        <p class="quote">${esc(card.source)}</p>
        ${isTeach ? `<p class="label">내 설명</p><p class="quote">${s.explanation.trim() ? esc(s.explanation.trim()) : '설명을 적지 않고 바로 확인했어요.'}</p>` : ''}
      </div>
      <p class="small muted">스스로 채점하면 다음 복습 날짜가 정해집니다.</p>
      <div class="ratings" role="group" aria-label="스스로 채점하기">
        ${RATINGS.map((rating) => `
          <button type="button" class="rate-btn rate-${rating}" data-action="rate" data-rating="${rating}">
            <span>${RATING_KO[rating]}</span>
            <small>${intervalLabel(card, rating, today)}</small>
          </button>`).join('')}
      </div>`;
  }

  return `
  <div class="practice-top">
    <div class="practice-meta">
      <span class="chip ${isTeach ? 'chip-teach' : 'chip-recall'}">${modeLabel}</span>
      <span>${esc(deck.title)}</span>
    </div>
    <button type="button" class="btn btn-ghost btn-small" data-action="quit-session">그만하기</button>
  </div>
  <div class="progress" role="progressbar" aria-label="복습 진행 상황" aria-valuemin="0" aria-valuemax="${s.total}" aria-valuenow="${s.pos}">
    <span style="width:${pct}%"></span>
  </div>
  <p class="small muted">진행 ${s.pos + 1} / ${s.total} · 채점 완료 ${s.done}장 · '다시'를 고른 카드는 뒤에 한 번 더 나옵니다.</p>
  ${promptHtml}
  <div class="stack">${actionsHtml}</div>`;
}

function renderStartPanel({ state, ui, today }) {
  const decks = state.decks;
  const scopeId = decks.some((d) => d.id === ui.startDeckId) ? ui.startDeckId : 'all';
  const scopeDeck = scopeId === 'all' ? null : decks.find((d) => d.id === scopeId);
  const cards = scopeDeck ? scopeDeck.cards : decks.flatMap((d) => d.cards);
  const due = getDueCards(cards, today);
  const newCount = due.filter(isNewCard).length;
  const streak = computeStreak(state.history, today);
  const next = nextDueDate(cards, today);
  const mode = ui.startMode === 'teach' ? 'teach' : 'recall';
  const duePreview = due.slice(0, 5).map((card) => {
    const parent = decks.find((d) => d.cards.includes(card));
    return `<li class="due-item"><span>${esc(card.prompt)}</span><span class="chip">${isNewCard(card) ? '새 카드' : '복습'}${scopeDeck ? '' : ` · ${esc(parent ? parent.title : '')}`}</span></li>`;
  }).join('');

  return `
  <div class="page-head">
    <div>
      <h2 class="page-title">오늘의 복습</h2>
      <p class="page-sub">${formatDateKo(today)} · ${streak.reviewedToday ? '오늘 이미 학습했어요' : '오늘의 첫 복습을 시작해 보세요'}</p>
    </div>
  </div>
  <div class="stat-grid">
    <div class="stat"><span class="stat-value">${due.length}</span><span class="stat-label">복습 대기</span></div>
    <div class="stat"><span class="stat-value">${newCount}</span><span class="stat-label">새 카드</span></div>
    <div class="stat"><span class="stat-value">${streak.current}</span><span class="stat-label">연속 학습일</span></div>
  </div>
  <div class="panel stack">
    <h3 class="section-title">복습 설정</h3>
    <div class="field">
      <label class="field-label" for="scope-select">복습 범위</label>
      <select class="select" id="scope-select" data-action="deck-scope">
        <option value="all" ${scopeId === 'all' ? 'selected' : ''}>전체 묶음 (${decks.length}개 · ${decks.reduce((n, d) => n + d.cards.length, 0)}장)</option>
        ${decks.map((deck) => `<option value="${esc(deck.id)}" ${scopeId === deck.id ? 'selected' : ''}>${esc(deck.title)} (${deck.cards.length}장)</option>`).join('')}
      </select>
    </div>
    <div class="field" role="radiogroup" aria-labelledby="mode-label">
      <p class="field-label" id="mode-label">연습 방식</p>
      <div class="mode-group">
        <label class="mode-option">
          <input type="radio" name="practice-mode" value="recall" data-field="mode" ${mode === 'recall' ? 'checked' : ''}>
          <span><strong>인출 카드</strong><small>핵심 용어를 가린 빈칸을 채우며 기억을 꺼냅니다. 빠르게 반복하기 좋아요.</small></span>
        </label>
        <label class="mode-option">
          <input type="radio" name="practice-mode" value="teach" data-field="mode" ${mode === 'teach' ? 'checked' : ''}>
          <span><strong>설명 연습</strong><small>개념을 내 말로 적고 원문과 비교합니다. 이해가 빈틈없는지 확인하기 좋아요.</small></span>
        </label>
      </div>
    </div>
    ${due.length ? `
      <button type="button" class="btn btn-primary btn-block" data-action="start-session">${mode === 'teach' ? '설명 연습' : '복습'} 시작 (${due.length}장)</button>
      <button type="button" class="btn btn-ghost btn-block" data-action="start-all">예정과 상관없이 이 범위 전체 ${cards.length}장 복습</button>
    ` : `
      <div class="panel panel-accent stack">
        <p><strong>오늘 복습할 카드가 없습니다.</strong></p>
        <p class="small muted">${next ? `다음 복습 예정일은 ${formatDateKo(next)}입니다.` : '아직 예정된 복습이 없습니다.'} 기다리지 않고 전체 카드를 다시 복습해도 좋아요.</p>
        <div><button type="button" class="btn btn-soft" data-action="start-all">전체 ${cards.length}장 복습하기</button></div>
      </div>
    `}
  </div>
  ${due.length ? `
  <div class="panel panel-flat stack">
    <div class="row-between">
      <h3 class="section-title">복습 대기 카드</h3>
      <span class="chip">${due.length}장</span>
    </div>
    <ul class="due-list">${duePreview}</ul>
    ${due.length > 5 ? `<p class="small muted">외 ${due.length - 5}장이 더 기다리고 있어요.</p>` : ''}
  </div>` : ''}`;
}

export function renderToday({ state, ui, today }) {
  if (ui.session) return renderPractice({ state, ui, today });
  if (!state.decks.length) return renderEmptyToday(ui);
  return renderStartPanel({ state, ui, today });
}
