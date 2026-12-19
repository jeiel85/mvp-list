import {
  RATINGS, formatDateKo, getDueCards, computeStreak, dailyCounts, ratingCounts,
} from './logic.js';
import { esc, renderDeckForm, fileInputHtml, RATING_KO } from './ui.js';

export function renderDecks({ state, ui, today }) {
  const decks = state.decks;
  const totalCards = decks.reduce((n, d) => n + d.cards.length, 0);
  const totalDue = getDueCards(decks.flatMap((d) => d.cards), today).length;

  const deckHtml = decks.map((deck) => {
    const due = getDueCards(deck.cards, today).length;
    const created = formatDateKo(String(deck.createdAt || '').slice(0, 10));
    const cards = deck.cards.map((card, i) => {
      const dueLabel = card.due <= today ? '오늘 복습' : `${formatDateKo(card.due)} 복습`;
      const ratingLabel = card.lastRating ? RATING_KO[card.lastRating] : '새 카드';
      return `<li class="card-item">
        <p class="prompt">${i + 1}. ${esc(card.prompt)}</p>
        <p class="answer">정답: ${esc(card.answer)}</p>
        <p class="meta">${dueLabel} · 마지막 평가: ${ratingLabel} · 원문: ${esc(card.source)}</p>
      </li>`;
    }).join('');
    return `
    <article class="deck-card">
      <div class="row-between">
        <h3 class="deck-title">${esc(deck.title)}</h3>
        <span class="chip">${deck.cards.length}장</span>
      </div>
      <p class="deck-meta">오늘 복습 ${due}장 · ${created ? `${created} 생성` : '생성일 정보 없음'}</p>
      <div class="deck-actions">
        ${due > 0 ? `
          <button type="button" class="btn btn-primary btn-small" data-action="start-deck" data-deck-id="${esc(deck.id)}" data-mode="recall">오늘 복습</button>
          <button type="button" class="btn btn-soft btn-small" data-action="start-deck" data-deck-id="${esc(deck.id)}" data-mode="teach">설명 연습</button>
        ` : ''}
        <button type="button" class="btn btn-small" data-action="start-deck-all" data-deck-id="${esc(deck.id)}" data-mode="recall">전체 카드 복습</button>
        <button type="button" class="btn btn-small" data-action="open-print" data-deck-id="${esc(deck.id)}">인쇄 시트</button>
        <button type="button" class="btn btn-small" data-action="export-deck" data-deck-id="${esc(deck.id)}">JSON 내보내기</button>
        <button type="button" class="btn btn-danger btn-small" data-action="ask-delete" data-deck-id="${esc(deck.id)}">삭제</button>
      </div>
      ${ui.confirmDeleteId === deck.id ? `
        <div class="confirm-box" role="group" aria-label="삭제 확인">
          <p>‘${esc(deck.title)}’ 묶음과 카드 ${deck.cards.length}장을 정말 삭제할까요? 카드는 복구할 수 없습니다.</p>
          <div class="btn-row">
            <button type="button" class="btn btn-danger-solid btn-small" data-action="delete-deck" data-deck-id="${esc(deck.id)}">삭제 확인</button>
            <button type="button" class="btn btn-small" data-action="cancel-delete">취소</button>
          </div>
        </div>` : ''}
      <details class="cards-details">
        <summary>카드 ${deck.cards.length}장 자세히 보기</summary>
        <ul class="card-items">${cards}</ul>
      </details>
    </article>`;
  }).join('');

  return `
  <div class="page-head">
    <div>
      <h2 class="page-title">카드 관리</h2>
      <p class="page-sub">묶음 ${decks.length}개 · 카드 ${totalCards}장 · 오늘 복습 ${totalDue}장</p>
    </div>
  </div>
  <div class="panel panel-flat stack">
    <div class="row-between">
      <h3 class="section-title">노트와 파일</h3>
      <div class="btn-row">
        <button type="button" class="btn btn-small ${ui.formOpen ? '' : 'btn-soft'}" data-action="toggle-form" aria-expanded="${ui.formOpen ? 'true' : 'false'}">${ui.formOpen ? '입력창 닫기' : '새 카드 묶음 만들기'}</button>
        <button type="button" class="btn btn-small" data-action="export-all">전체 JSON 내보내기</button>
        ${fileInputHtml('JSON 가져오기')}
      </div>
    </div>
    <p class="small muted">JSON 내보내기는 과목별 백업이나 기기 옮기기에 쓸 수 있어요. 가져온 묶음은 기존 카드에 더해집니다.</p>
    ${ui.importError ? `<p class="error-text" role="alert">${esc(ui.importError)}</p>` : ''}
  </div>
  ${ui.formOpen ? `
  <div class="panel stack">
    <h3 class="section-title">새 카드 묶음 만들기</h3>
    ${renderDeckForm(ui)}
  </div>` : ''}
  ${decks.length ? `<div class="stack">${deckHtml}</div>` : `
  <div class="panel empty-note stack">
    <p><strong>아직 카드 묶음이 없습니다.</strong></p>
    <p>노트를 붙여넣어 첫 묶음을 만들거나, 내보낸 JSON 파일을 가져와 보세요.</p>
    <div class="row" style="justify-content:center">
      <button type="button" class="btn btn-soft btn-small" data-action="toggle-form">노트 붙여넣기</button>
    </div>
  </div>`}`;
}

export function renderStats({ state, ui, today }) {
  const history = state.history;
  const streak = computeStreak(history, today);
  const counts = dailyCounts(history, today, 7);
  const rcounts = ratingCounts(history);
  const totalCards = state.decks.reduce((n, d) => n + d.cards.length, 0);
  const totalDue = getDueCards(state.decks.flatMap((d) => d.cards), today).length;
  const todayReviews = history.filter((h) => h.date === today).length;
  const maxCount = Math.max(1, ...counts.map((c) => c.count));
  const totalRated = RATINGS.reduce((n, r) => n + rcounts[r], 0);
  const chartLabel = counts.map((c) => `${c.date === today ? '오늘' : c.date.slice(5)} ${c.count}회`).join(', ');

  const bars = counts.map((c) => {
    const height = c.count ? Math.max(8, Math.round((c.count / maxCount) * 84)) : 4;
    const label = c.date === today ? '오늘' : c.date.slice(5).replace('-', '/');
    return `<div class="chart-col ${c.date === today ? 'today' : ''}">
      <span class="chart-count">${c.count}</span>
      <div class="chart-bar ${c.count ? '' : 'zero'}" style="height:${height}px"></div>
      <span class="chart-label">${label}</span>
    </div>`;
  }).join('');

  const dist = RATINGS.map((rating) => {
    const pct = totalRated ? Math.round((rcounts[rating] / totalRated) * 100) : 0;
    return `<div class="dist-row">
      <span>${RATING_KO[rating]}</span>
      <div class="dist-track"><div class="dist-fill ${rating}" style="width:${pct}%"></div></div>
      <span class="dist-count">${rcounts[rating]}</span>
    </div>`;
  }).join('');

  const deckTitle = (id) => {
    const deck = state.decks.find((d) => d.id === id);
    return deck ? deck.title : '삭제된 묶음';
  };
  const recent = history.slice(-8).reverse().map((h) => `
    <li class="history-item">
      <div>
        <span class="concept">${esc(h.answer || h.prompt || '개념')}</span>
        <span class="chip">${RATING_KO[h.rating] || h.rating}</span>
        ${h.mode === 'teach' ? '<span class="chip chip-teach">설명</span>' : ''}
      </div>
      <span class="meta">${esc(deckTitle(h.deckId))} · ${esc(h.date)}</span>
    </li>`).join('');

  return `
  <div class="page-head">
    <div>
      <h2 class="page-title">학습 기록</h2>
      <p class="page-sub">${formatDateKo(today)} 기준 · 이 브라우저에만 저장된 기록입니다</p>
    </div>
  </div>
  <div class="panel stack">
    <div class="stat-grid">
      <div class="stat"><span class="stat-value">${streak.current}일</span><span class="stat-label">연속 학습</span></div>
      <div class="stat"><span class="stat-value">${streak.best}일</span><span class="stat-label">최고 기록</span></div>
      <div class="stat"><span class="stat-value">${streak.activeDays}일</span><span class="stat-label">학습한 날</span></div>
    </div>
    <div class="stat-grid">
      <div class="stat"><span class="stat-value">${todayReviews}</span><span class="stat-label">오늘 채점</span></div>
      <div class="stat"><span class="stat-value">${history.length}</span><span class="stat-label">전체 채점</span></div>
      <div class="stat"><span class="stat-value">${totalCards}</span><span class="stat-label">전체 카드</span></div>
    </div>
    <p class="small muted">지금 복습 대기 중인 카드는 ${totalDue}장입니다.</p>
  </div>
  <div class="panel stack">
    <h3 class="section-title">최근 7일 복습량</h3>
    <div class="chart-wrap">
      <div class="chart" role="img" aria-label="최근 7일 복습 횟수: ${esc(chartLabel)}">${bars}</div>
    </div>
  </div>
  <div class="panel stack">
    <h3 class="section-title">스스로 채점한 결과</h3>
    ${totalRated ? `<div class="dist">${dist}</div><p class="small muted">전체 ${totalRated}회 채점 기준입니다.</p>` : '<p class="small muted">아직 채점 기록이 없습니다. 복습을 마치면 여기에 쌓입니다.</p>'}
  </div>
  <div class="panel stack">
    <h3 class="section-title">최근 복습 기록</h3>
    ${history.length ? `<ul class="history-list">${recent}</ul>${history.length > 8 ? '<p class="small muted">최근 8건만 보여 줍니다.</p>' : ''}` : '<p class="small muted">첫 복습을 마치면 최근 기록이 표시됩니다.</p>'}
  </div>
  <div class="panel panel-flat stack">
    <h3 class="section-title">데이터 관리</h3>
    <p class="small muted">모든 데이터는 이 브라우저의 저장 공간에만 있습니다. 브라우저 저장 데이터를 지우면 함께 사라지니, 중요한 묶음은 JSON으로 내보내 두세요.</p>
    ${ui.confirmReset ? `
      <div class="confirm-box" role="group" aria-label="전체 삭제 확인">
        <p>모든 카드 묶음과 학습 기록을 지울까요? 되돌릴 수 없습니다.</p>
        <div class="btn-row">
          <button type="button" class="btn btn-danger-solid btn-small" data-action="reset-data">모두 지우기</button>
          <button type="button" class="btn btn-small" data-action="cancel-reset">취소</button>
        </div>
      </div>` : `
      <div><button type="button" class="btn btn-danger btn-small" data-action="ask-reset">모든 데이터 지우기</button></div>`}
  </div>`;
}

export function renderPrint({ state, ui, today }) {
  const deck = state.decks.find((d) => d.id === ui.printDeckId);
  if (!deck) {
    return `<div class="panel stack">
      <h2 class="section-title">인쇄할 카드 묶음을 찾을 수 없습니다</h2>
      <p class="lede">묶음이 삭제되었을 수 있어요.</p>
      <div><button type="button" class="btn btn-primary" data-action="close-print">카드 관리로 돌아가기</button></div>
    </div>`;
  }
  const problems = deck.cards.map((card, i) => `
    <li class="sheet-problem">
      <span class="num">${i + 1}.</span>${esc(card.prompt)}
      <div class="answer-lines" aria-hidden="true"><span></span><span></span></div>
    </li>`).join('');
  const answers = deck.cards.map((card, i) => `
    <li class="sheet-answer"><strong>${i + 1}. ${esc(card.answer)}</strong><br>${esc(card.source)}</li>`).join('');

  return `
  <div class="print-toolbar no-print">
    <div class="practice-meta">
      <span class="chip chip-recall">인쇄용 복습 시트</span>
      <span>${esc(deck.title)}</span>
    </div>
    <div class="btn-row">
      <button type="button" class="btn btn-primary" data-action="print-sheet">인쇄하기</button>
      <button type="button" class="btn" data-action="close-print">돌아가기</button>
    </div>
  </div>
  <article class="sheet">
    <h2 class="sheet-title">${esc(deck.title)}</h2>
    <p class="sheet-meta">되새김 설명 코치 · 복습 시트 · ${formatDateKo(today)} · 카드 ${deck.cards.length}장</p>
    <h3 class="sheet-h">문제</h3>
    <ol class="sheet-list">${problems}</ol>
    <div class="sheet-answers">
      <h3 class="sheet-h">정답과 원문</h3>
      <ol class="sheet-list">${answers}</ol>
    </div>
    <p class="sheet-foot">빈칸을 먼저 떠올린 뒤 정답과 원문을 확인하세요. 채점은 앱의 오늘 복습에서 기록할 수 있습니다.</p>
  </article>`;
}
