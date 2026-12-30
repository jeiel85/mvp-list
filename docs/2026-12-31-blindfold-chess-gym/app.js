import {
  createInitialState, parseMove, applyMove, sanOfMove, getStatus, capturedPieces,
  listPieces, chooseOpponentMove, formatMoveInput, squareName, colorOf, typeOf, opponent,
  PIECE_KO,
} from './engine.js';
import { GAMES, getGame } from './games.js';
import {
  defaultStats, normalizeStats, recordAttempt, recordSession, accuracyPercent,
  computeStreak, recentDays, dateKey, formatSessionDate, STATS_KEY,
} from './stats.js';

const DIFFICULTY = {
  easy: { label: '쉬움', list: true, peeks: 3, note: '기물 목록 제공 · 엿보기 3회' },
  medium: { label: '보통', list: true, peeks: 2, note: '기물 목록 제공 · 엿보기 2회' },
  hard: { label: '어려움', list: false, peeks: 1, note: '기물 목록 없음 · 엿보기 1회' },
};
const OPPONENTS = {
  random: { label: '무작위', note: '아무 합법 수나 둡니다' },
  greedy: { label: '탐욕', note: '잡기·승급·체크를 노립니다' },
};
const COLOR_KO = { w: '백', b: '흑' };
const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };

const ui = {
  tab: 'play',
  playSettings: { difficulty: 'easy', opponent: 'random', playerColor: 'w' },
  play: null,
  replay: null,
  stats: loadStats(),
  statsClearPending: false,
  focusAfterRender: null,
};

function esc(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function loadStats() {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    return raw ? normalizeStats(JSON.parse(raw)) : defaultStats();
  } catch (error) {
    return defaultStats();
  }
}

function persistStats() {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(ui.stats));
  } catch (error) {
    // 저장 공간을 쓸 수 없어도 훈련은 계속 진행합니다.
  }
}

function renderBoardHTML(state) {
  const cells = [];
  for (let rank = 7; rank >= 0; rank -= 1) {
    for (let file = 0; file < 8; file += 1) {
      const idx = rank * 8 + file;
      const piece = state.board[idx];
      const light = (file + rank) % 2 === 1;
      const label = piece
        ? `${COLOR_KO[colorOf(piece)]} ${PIECE_KO[typeOf(piece)]}`
        : '빈 칸';
      const glyph = piece
        ? `<span class="piece ${colorOf(piece)}" aria-hidden="true">${GLYPH[typeOf(piece)]}</span>`
        : '';
      cells.push(`<div class="sq ${light ? 'light' : 'dark'}" title="${squareName(idx)} ${label}">${glyph}</div>`);
    }
  }
  return `<div class="board" role="img" aria-label="현재 체스판">${cells.join('')}</div>`;
}

function renderMoveListHTML(moves) {
  if (!moves.length) return '<p class="muted small">아직 둔 수가 없습니다.</p>';
  const lastIndex = moves.length - 1;
  const rows = [];
  for (let i = 0; i < moves.length; i += 2) {
    const white = moves[i];
    const black = moves[i + 1];
    const whiteCls = white && i === lastIndex ? ' last' : '';
    const blackCls = black && i + 1 === lastIndex ? ' last' : '';
    rows.push(`<li><span class="move-no">${Math.floor(i / 2) + 1}.</span>`
      + `<span class="san ${white ? white.color : 'w'}${whiteCls}">${white ? esc(white.san) : '…'}</span>`
      + `<span class="san ${black ? black.color : 'b'}${blackCls}">${black ? esc(black.san) : ''}</span></li>`);
  }
  return `<ol class="moves" aria-label="지금까지의 기보">${rows.join('')}</ol>`;
}

function renderCapList(list, pieceColor) {
  if (!list.length) return '<span class="muted small">없음</span>';
  const label = list.map((t) => PIECE_KO[t]).join(', ');
  return `<span class="cap-list" aria-label="${esc(label)}">${list.map((t) => (
    `<span class="cap-piece ${pieceColor}" aria-hidden="true" title="${PIECE_KO[t]}">${GLYPH[t]}</span>`
  )).join('')}</span>`;
}

function renderCapturedHTML(captured, playerColor) {
  const mine = playerColor === 'w' ? captured.w : captured.b;
  const theirs = playerColor === 'w' ? captured.b : captured.w;
  const theirColor = opponent(playerColor);
  return `<div class="captures">`
    + `<div class="capture-block"><span class="capture-label">내가 잡은 기물</span>${renderCapList(mine, theirColor)}</div>`
    + `<div class="capture-block"><span class="capture-label">상대가 잡은 기물</span>${renderCapList(theirs, playerColor)}</div>`
    + `</div>`;
}

function renderPieceListHTML(state) {
  const columns = listPieces(state).map(({ color, groups }) => {
    const body = groups.length === 0
      ? '<p class="muted small">남은 기물이 없습니다.</p>'
      : groups.map((group) => `<div class="piece-row">`
        + `<span class="piece-type"><span class="glyph ${color}" aria-hidden="true">${GLYPH[group.type]}</span>${group.label}</span>`
        + `<span class="squares">${group.squares.join(' ')}</span></div>`).join('');
    return `<div class="piece-column"><h4><span class="dot ${color}" aria-hidden="true"></span>${COLOR_KO[color]} 기물</h4>${body}</div>`;
  }).join('');
  return `<section class="aid-card" aria-label="기물 목록">`
    + `<div class="aid-head"><h3>기물 목록</h3><span class="muted small">현재 위치 기준 · 수를 두면 자동 갱신</span></div>`
    + `<div class="piece-columns">${columns}</div></section>`;
}

const EYE_OFF_SVG = '<svg viewBox="0 0 48 48" width="46" height="46" aria-hidden="true" focusable="false">'
  + '<path d="M6 24c5-8 11-12 18-12s13 4 18 12c-5 8-11 12-18 12S11 32 6 24Z" fill="none" stroke="currentColor" stroke-width="3"/>'
  + '<circle cx="24" cy="24" r="5" fill="none" stroke="currentColor" stroke-width="3"/>'
  + '<path d="M9 39 39 9" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>';

function playStatusInfo(p) {
  const me = p.settings.playerColor;
  const st = p.status;
  if (st.over) {
    if (st.result === 'checkmate') {
      const won = st.winner === me;
      return {
        tone: won ? 'win' : 'loss',
        title: won ? '체크메이트! 내가 이겼습니다' : '체크메이트 — 상대가 이겼습니다',
        sub: won ? '상대 왕이 움직일 곳이 없습니다.' : '내 왕이 갇혔습니다. 새 대국으로 다시 도전해 보세요.',
      };
    }
    return { tone: 'draw', title: '스테일메이트 — 무승부입니다', sub: '둘 수 있는 합법 수가 없지만 체크 상태는 아닙니다.' };
  }
  if (st.turn !== me) {
    return { tone: 'live', title: `상대 차례 (${COLOR_KO[opponent(me)]})`, sub: '상대가 수를 고르는 중입니다.' };
  }
  if (st.inCheck) {
    return { tone: 'check', title: `체크! 내 왕이 공격받고 있습니다 (${COLOR_KO[me]})`, sub: '왕을 안전한 칸으로 옮기거나 공격을 막거나 잡으세요.' };
  }
  return { tone: 'live', title: `내 차례 (${COLOR_KO[me]})`, sub: '판을 떠올리며 다음 수를 입력하세요.' };
}

function renderPlayHTML() {
  const p = ui.play;
  const s = ui.playSettings;
  const fields = `<div class="setup-grid">
      <label class="field"><span>훈련 난이도</span>
        <select id="play-difficulty" data-setting="difficulty">
          <option value="easy" ${s.difficulty === 'easy' ? 'selected' : ''}>쉬움 — ${DIFFICULTY.easy.note}</option>
          <option value="medium" ${s.difficulty === 'medium' ? 'selected' : ''}>보통 — ${DIFFICULTY.medium.note}</option>
          <option value="hard" ${s.difficulty === 'hard' ? 'selected' : ''}>어려움 — ${DIFFICULTY.hard.note}</option>
        </select>
      </label>
      <label class="field"><span>상대 강도</span>
        <select id="play-opponent" data-setting="opponent">
          <option value="random" ${s.opponent === 'random' ? 'selected' : ''}>무작위 — ${OPPONENTS.random.note}</option>
          <option value="greedy" ${s.opponent === 'greedy' ? 'selected' : ''}>탐욕 — ${OPPONENTS.greedy.note}</option>
        </select>
      </label>
      <label class="field"><span>내 진영</span>
        <select id="play-color" data-setting="playerColor">
          <option value="w" ${s.playerColor === 'w' ? 'selected' : ''}>백 — 내가 먼저 둡니다</option>
          <option value="b" ${s.playerColor === 'b' ? 'selected' : ''}>흑 — 상대가 먼저 둡니다</option>
        </select>
      </label>
    </div>
    <p class="hint small" id="difficulty-note">${DIFFICULTY[s.difficulty].note}. 설정 변경은 다음 대국부터 적용됩니다.</p>`;

  if (!p) {
    return `<section class="card setup" aria-label="대국 설정">
      <div class="card-head"><h2>블라인드 대국</h2><span class="badge">나 vs 간단한 상대</span></div>
      <p class="lead">판과 기물을 보지 않고 기보와 기물 목록만으로 수를 둡니다.</p>
      ${fields}
      <div class="setup-foot">
        <span class="hint small">준비되면 대국을 시작하세요. 설정은 언제든 바꿀 수 있습니다.</span>
        <button type="button" class="btn primary" data-action="play-start">대국 시작</button>
      </div>
    </section>
      <section class="empty-state" aria-label="대국 안내">
        <div class="empty-icon" aria-hidden="true">♞</div>
        <h3>아직 대국이 없습니다</h3>
        <p>난이도와 상대를 고른 뒤 <strong>대국 시작</strong>을 누르세요. 판은 가려진 채 기보만 보입니다.</p>
        <ul class="tips">
          <li>좌표 <code>e2e4</code> 또는 기보 <code>Nf3</code>, <code>O-O</code>로 수를 둡니다.</li>
          <li>막히면 기물 목록을 켜거나 판 엿보기를 쓸 수 있습니다.</li>
          <li>상대의 수는 기보에 자동으로 기록됩니다.</li>
        </ul>
      </section>`;
  }

  const info = playStatusInfo(p);
  const difficulty = DIFFICULTY[p.settings.difficulty] || DIFFICULTY.easy;
  const compactSetup = `<section class="card compact-setup" aria-label="대국 설정">
    <div class="compact-setup-row">
      <div><p class="eyebrow">현재 대국</p><p class="compact-summary">${difficulty.label} 난이도 · 상대 ${OPPONENTS[p.settings.opponent].label} · 내 진영 ${COLOR_KO[p.settings.playerColor]}</p></div>
      <button type="button" class="btn primary" data-action="play-start">새 대국 시작</button>
    </div>
    <details class="setup-details">
      <summary>다음 대국 설정 바꾸기</summary>
      <div class="setup-details-body">${fields}</div>
    </details>
  </section>`;
  const boardArea = p.peekVisible
    ? `<div class="board-wrap">${renderBoardHTML(p.state)}<p class="board-caption">엿보기 사용 중 — 다음 수를 두면 다시 가려집니다.</p></div>`
    : `<div class="blind-cover" role="img" aria-label="가려진 체스판">${EYE_OFF_SVG}<p class="blind-title">판과 기물은 가려져 있습니다</p><p class="blind-sub">기보와 기물 목록만으로 다음 수를 계산하세요.</p></div>`;

  const listControl = difficulty.list
    ? `<button type="button" class="btn" data-action="play-toggle-list">${p.pieceListVisible ? '기물 목록 숨기기' : '기물 목록 보기'}</button>`
    : '<span class="muted small">어려움 난이도는 기물 목록을 제공하지 않습니다.</span>';

  const pieceList = difficulty.list && p.pieceListVisible ? renderPieceListHTML(p.state) : '';

  return `${compactSetup}
    <section class="card status-card tone-${info.tone}" aria-live="polite">
      <div class="status-top"><div><p class="eyebrow">대국 상태</p><h3 class="status-title">${info.title}</h3><p class="status-sub">${info.sub}</p></div></div>
      <p class="status-meta">${p.state.fullmove}번째 수 · ${difficulty.label} 난이도 · 상대 ${OPPONENTS[p.settings.opponent].label} · ${p.moves.length}수 진행</p>
      ${p.status.over ? '<button type="button" class="btn primary" data-action="play-start">새 대국 시작</button>' : ''}
    </section>
    <div class="board-area">${boardArea}</div>
    <div class="aid-controls">
      <button type="button" class="btn" data-action="play-peek" ${!p.peekVisible && p.peeksLeft === 0 ? 'disabled' : ''}>${p.peekVisible ? '판 다시 가리기' : `판 엿보기 (${p.peeksLeft}회 남음)`}</button>
      ${listControl}
    </div>
    ${pieceList}
    <section class="card" aria-label="잡은 기물">
      <div class="card-head"><h3>잡은 기물</h3><span class="muted small">기물 개수 차이</span></div>
      ${renderCapturedHTML(capturedPieces(p.state), p.settings.playerColor)}
    </section>
    <section class="card input-card" aria-label="수 입력">
      <form data-form="play" class="move-form" novalidate>
        <label for="play-input" class="field-label">다음 수 입력</label>
        <div class="input-row">
          <input id="play-input" class="move-input" type="text" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="예: e2e4, Nf3, O-O" value="${esc(p.input)}" aria-describedby="play-input-help play-error" ${p.status.over ? 'disabled' : ''}>
          <button type="submit" class="btn primary" ${p.status.over ? 'disabled' : ''}>두기</button>
        </div>
        <p id="play-input-help" class="hint small">좌표(e2e4) 또는 기보(Nf3, Bxf7+, O-O). 승급은 e7e8q처럼 적습니다.</p>
        <p id="play-error" class="error" role="alert">${p.error ? esc(p.error) : ''}</p>
        <p class="notice" role="status">${p.notice ? esc(p.notice) : ''}</p>
      </form>
    </section>
    <section class="card" aria-label="기보">
      <div class="card-head"><h3>기보</h3><span class="muted small">${p.moves.length}수</span></div>
      ${renderMoveListHTML(p.moves)}
    </section>`;
}

function replayHintInfo(p) {
  const game = p ? getGame(p.gameId) : null;
  if (!game || p.completed) return null;
  const san = game.moves[p.ply];
  if (!san) return null;
  const parsed = parseMove(p.state, san);
  if (!parsed.ok) return { san, error: parsed.error };
  const move = parsed.move;
  return {
    san,
    move,
    pieceKo: PIECE_KO[typeOf(move.piece)],
    from: squareName(move.from),
    to: squareName(move.to),
    input: formatMoveInput(move),
  };
}

function renderGameCardsHTML(activeId) {
  return `<div class="game-list">${GAMES.map((game) => {
    const active = game.id === activeId;
    return `<button type="button" class="game-option${active ? ' is-active' : ''}" data-action="replay-select" data-game-id="${game.id}" aria-pressed="${active}">
      <span class="game-meta">${game.year} · ${esc(game.event)}</span>
      <span class="game-title">${esc(game.title)}</span>
      <span class="game-players">${esc(game.players)}</span>
      <span class="game-summary">${esc(game.summary)}</span>
      <span class="game-foot">백 ${Math.ceil(game.moves.length / 2)}수 재현 · ${active ? '선택됨' : '도전하기'}</span>
    </button>`;
  }).join('')}</div>`;
}

function renderGameSwitchHTML(activeId) {
  return `<div class="game-switch" role="group" aria-label="기보 빠른 선택">${GAMES.map((game) => {
    const active = game.id === activeId;
    return `<button type="button" class="switch-option${active ? ' is-active' : ''}" data-action="replay-select" data-game-id="${game.id}" aria-pressed="${active}">
      <span class="switch-title">${esc(game.title)}</span>
      <span class="switch-year">${game.year} · 백 ${Math.ceil(game.moves.length / 2)}수</span>
    </button>`;
  }).join('')}</div>`;
}

function renderReplayHTML() {
  const p = ui.replay;
  const game = p ? getGame(p.gameId) : null;

  if (!p || !game) {
    return `<section class="card replay-picker" aria-label="기보 선택">
      <div class="card-head"><h2>기보 복기 훈련</h2><span class="badge">공개 기보 3선</span></div>
      <p class="lead">역사적인 명국을 판 없이 한 수씩 재현합니다. 백의 수만 직접 입력하면 흑의 응수는 자동으로 진행됩니다.</p>
      ${renderGameCardsHTML(null)}
    </section>
      <section class="empty-state" aria-label="복기 안내">
        <div class="empty-icon" aria-hidden="true">♜</div>
        <h3>도전할 기보를 골라 보세요</h3>
        <p>위에서 기보를 누르면 첫 수부터 시작합니다. 막히면 두 단계 힌트를 보거나 정답 수를 대신 둘 수 있습니다.</p>
        <ol class="tips ordered">
          <li>차례와 기물 위치를 떠올린 뒤 좌표나 기보로 수를 입력합니다.</li>
          <li>틀린 수는 기록에 남지만 계속 도전할 수 있습니다.</li>
          <li>마지막 수까지 재현하면 완주 기록이 저장됩니다.</li>
        </ol>
      </section>`;
  }

  const total = game.moves.length;
  const heroMovesTotal = game.moves.filter((_, i) => (i % 2 === 0 ? 'w' : 'b') === game.hero).length;
  const done = p.movesPlayed.filter((m) => m.color === game.hero).length;
  const currentMoveNo = Math.floor(p.ply / 2) + 1;
  const hint = replayHintInfo(p);

  let statusBlock;
  if (p.completed) {
    const acc = p.attempts ? Math.round((p.correct / p.attempts) * 100) : null;
    statusBlock = `<section class="card status-card tone-win" aria-live="polite">
      <p class="eyebrow">복기 완료</p>
      <h3 class="status-title">완주했습니다!</h3>
      <p class="status-sub">${game.year}년 ${esc(game.title)}의 ${total}수를 모두 재현했습니다.</p>
      <p class="status-meta">정확도 ${acc === null ? '—' : `${acc}%`} · 직접 입력 ${p.correct}수 · 시도 ${p.attempts}회</p>
      <button type="button" class="btn primary" data-action="replay-restart">같은 기보 다시 도전</button>
    </section>`;
  } else {
    statusBlock = `<section class="card status-card tone-live" aria-live="polite">
      <p class="eyebrow">${game.title} · ${done + 1} / ${heroMovesTotal}번째 백 수</p>
      <h3 class="status-title">${COLOR_KO[game.hero]} ${currentMoveNo}번째 수 — 내가 둡니다</h3>
      <p class="status-sub">${p.state.turn === game.hero ? '기보의 다음 수를 떠올려 입력하세요.' : '상대 응수를 반영하는 중입니다.'}</p>
      <div class="progress-track" role="progressbar" aria-label="복기 진행" aria-valuemin="0" aria-valuemax="${heroMovesTotal}" aria-valuenow="${done}"><span style="width:${Math.round((done / heroMovesTotal) * 100)}%"></span></div>
    </section>`;
  }

  let hintLines = '';
  if (hint && p.hintLevel >= 1) {
    if (hint.error) hintLines += '<p class="error">기보를 읽는 중 문제가 발생했습니다.</p>';
    else {
      hintLines += `<p><strong>힌트 1</strong> 기물: ${hint.pieceKo} · 도착 칸: ${hint.to}</p>`;
      if (p.hintLevel >= 2) hintLines += `<p><strong>힌트 2</strong> 출발 칸: ${hint.from} · 표기: ${esc(hint.san)} · 좌표: ${hint.input}</p>`;
    }
  }
  const hintBox = hintLines ? `<div class="hint-box" role="status">${hintLines}</div>` : '';

  const drillControls = p.completed ? '' : `
    <div class="aid-controls">
      <button type="button" class="btn" data-action="replay-hint" ${p.hintLevel >= 2 ? 'disabled' : ''}>${p.hintLevel === 0 ? '힌트 보기' : p.hintLevel === 1 ? '힌트 더 보기' : '힌트 모두 확인'}</button>
      <button type="button" class="btn" data-action="replay-solve">정답 수 대신 두기</button>
    </div>
    ${hintBox}
    <section class="card input-card" aria-label="복기 수 입력">
      <form data-form="replay" class="move-form" novalidate>
        <label for="replay-input" class="field-label">기보의 다음 수 입력</label>
        <div class="input-row">
          <input id="replay-input" class="move-input" type="text" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="예: Bd6, c5d6, O-O" value="${esc(p.input)}" aria-describedby="replay-input-help replay-error">
          <button type="submit" class="btn primary">이 수 두기</button>
        </div>
        <p id="replay-input-help" class="hint small">좌표(c5d6)와 기보(Bd6, Bxf7+, O-O)를 모두 받습니다. 정답 수를 대신 두면 시도 횟수에 불리하게 반영됩니다.</p>
        <p id="replay-error" class="error" role="alert">${p.error ? esc(p.error) : ''}</p>
      </form>
    </section>`;

  const picker = `<section class="card replay-picker compact-picker" aria-label="기보 선택">
    <div class="card-head"><h2>기보 복기 훈련</h2><span class="badge">공개 기보 3선</span></div>
    ${renderGameSwitchHTML(game.id)}
  </section>`;

  const gameBrief = `<section class="card game-brief" aria-label="기보 소개">
    <div class="card-head"><div><p class="eyebrow">${game.year} · ${esc(game.event)}</p><h3>${esc(game.title)}</h3></div><span class="badge">${esc(game.result)}</span></div>
    <p class="players">${esc(game.players)}</p>
    <p>${esc(game.summary)}</p>
    <p class="focus"><strong>관전 포인트</strong> ${esc(game.focus)}</p>
  </section>`;

  return `${picker}
    ${statusBlock}
    <p class="notice drill-notice" role="status">${p.notice ? esc(p.notice) : ''}</p>
    ${drillControls}
    ${gameBrief}
    <section class="card" aria-label="복기 기보">
      <div class="card-head"><h3>지금까지의 기보</h3><span class="muted small">${p.movesPlayed.length} / ${total}수</span></div>
      ${renderMoveListHTML(p.movesPlayed)}
    </section>`;
}

function renderStatsHTML() {
  const stats = ui.stats;
  const today = new Date();
  const streak = computeStreak(stats, today);
  const acc = accuracyPercent(stats);
  const todayStats = stats.days[dateKey(today)] || { attempts: 0, correct: 0, sessions: 0 };
  const totalSessions = Object.values(stats.days).reduce((sum, day) => sum + (day.sessions || 0), 0);
  const days = recentDays(stats, today, 7);

  const dayChips = days.map((day) => `<li class="day-chip${day.active ? ' is-active' : ''}${day.isToday ? ' is-today' : ''}" title="${day.key} · ${day.active ? `시도 ${day.attempts}수` : '기록 없음'}">
      <span class="day-label">${day.label}</span>
      <span class="day-num">${day.dayNumber}</span>
      <span class="day-dot" aria-hidden="true"></span>
      <span class="sr-only">${day.isToday ? '오늘, ' : ''}${day.active ? `훈련 ${day.attempts}수` : '기록 없음'}</span>
    </li>`).join('');

  const historyItems = stats.history.map((item) => `<li class="history-item">
      <div class="history-top">
        <span class="mode-badge ${item.mode}">${item.mode === 'replay' ? '기보 복기' : '블라인드 대국'}</span>
        <span class="history-result">${esc(item.result || '완료')}</span>
        <time datetime="${esc(item.date)}">${formatSessionDate(item.date)}</time>
      </div>
      <p class="history-title">${esc(item.title)}</p>
      <p class="history-detail">${esc(item.detail)}</p>
      <div class="history-meta"><span>${item.moves}수</span><span>정확도 ${item.accuracy === null ? '—' : `${item.accuracy}%`}</span></div>
    </li>`).join('');

  const historyBlock = stats.history.length
    ? `<ul class="history-list" aria-label="세션 기록">${historyItems}</ul>`
    : `<div class="empty-state compact">
        <div class="empty-icon" aria-hidden="true">◌</div>
        <h3>아직 기록이 없습니다</h3>
        <p>대국을 끝까지 두거나 기보 복기를 완주하면 여기에 세션이 쌓입니다.</p>
      </div>`;

  return `<section class="card" aria-label="훈련 요약">
      <div class="card-head"><h2>훈련 기록</h2><span class="badge">이 브라우저에만 저장</span></div>
      <div class="stat-grid">
        <div class="stat-card"><span class="stat-label">연속 훈련</span><span class="stat-value">${streak}일</span><span class="stat-sub">${streak > 0 ? '오늘도 기록 중입니다' : '오늘 한 수 두면 시작됩니다'}</span></div>
        <div class="stat-card"><span class="stat-label">전체 정확도</span><span class="stat-value">${acc === null ? '—' : `${acc}%`}</span><span class="stat-sub">성공 ${stats.totalCorrect} / 시도 ${stats.totalAttempts}</span></div>
        <div class="stat-card"><span class="stat-label">오늘 시도</span><span class="stat-value">${todayStats.attempts}수</span><span class="stat-sub">오늘 완료 ${todayStats.sessions}세션</span></div>
        <div class="stat-card"><span class="stat-label">완료한 훈련</span><span class="stat-value">${totalSessions}회</span><span class="stat-sub">최근 기록 ${stats.history.length}개 보관</span></div>
      </div>
      <div class="week-strip"><h3>최근 7일</h3><ul class="day-list">${dayChips}</ul></div>
      <div class="stats-actions">
        <button type="button" class="btn${ui.statsClearPending ? ' danger' : ''}" data-action="stats-clear">${ui.statsClearPending ? '한 번 더 누르면 모두 지워집니다' : '기록 지우기'}</button>
        ${ui.statsClearPending ? '<span class="hint small">기록은 되돌릴 수 없습니다.</span>' : '<span class="hint small">기록은 이 기기의 localStorage에만 있습니다.</span>'}
      </div>
    </section>
    <section class="card" aria-label="세션 히스토리">
      <div class="card-head"><h3>세션 히스토리</h3><span class="muted small">최근 ${stats.history.length}개</span></div>
      ${historyBlock}
    </section>`;
}

function render() {
  document.querySelectorAll('[role="tab"][data-tab]').forEach((tab) => {
    const active = tab.dataset.tab === ui.tab;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  });
  const panels = [
    ['play', document.getElementById('panel-play'), renderPlayHTML],
    ['replay', document.getElementById('panel-replay'), renderReplayHTML],
    ['stats', document.getElementById('panel-stats'), renderStatsHTML],
  ];
  for (const [name, panel, view] of panels) {
    if (!panel) continue;
    const active = ui.tab === name;
    panel.hidden = !active;
    if (active) panel.innerHTML = view();
  }
  const focusId = ui.focusAfterRender;
  ui.focusAfterRender = null;
  if (focusId) {
    const el = document.getElementById(focusId);
    if (el && !el.disabled) {
      el.focus();
      if (typeof el.setSelectionRange === 'function') {
        try { el.setSelectionRange(el.value.length, el.value.length); } catch (error) { /* noop */ }
      }
    }
  }
}

function setTab(tab) {
  if (!['play', 'replay', 'stats'].includes(tab)) return;
  ui.tab = tab;
  ui.statsClearPending = false;
  render();
}

function playResultText(p) {
  if (p.status.result === 'checkmate') return p.status.winner === p.settings.playerColor ? '승리' : '패배';
  return '무승부';
}

function recordPlaySession(p, resultText) {
  if (!p || p.recorded) return;
  if (p.moves.length === 0 && resultText === '중단') return;
  p.recorded = true;
  const difficulty = DIFFICULTY[p.settings.difficulty] || DIFFICULTY.easy;
  const acc = p.attempts ? Math.round((p.correct / p.attempts) * 100) : null;
  ui.stats = recordSession(ui.stats, new Date(), {
    mode: 'play',
    title: '블라인드 대국',
    detail: `${difficulty.label} · 상대 ${OPPONENTS[p.settings.opponent].label} · ${p.moves.length}수`,
    result: resultText,
    moves: p.moves.length,
    accuracy: acc,
  });
  persistStats();
}

function startPlay() {
  if (ui.play) recordPlaySession(ui.play, '중단');
  const settings = { ...ui.playSettings };
  const def = DIFFICULTY[settings.difficulty] || DIFFICULTY.easy;
  let state = createInitialState();
  const moves = [];
  const p = {
    state,
    settings,
    peeksLeft: def.peeks,
    peekVisible: false,
    pieceListVisible: def.list,
    moves,
    status: getStatus(state),
    attempts: 0,
    correct: 0,
    recorded: false,
    input: '',
    error: '',
    notice: '',
  };
  if (settings.playerColor === 'b') {
    const oppMove = chooseOpponentMove(state, settings.opponent);
    if (oppMove) {
      const san = sanOfMove(state, oppMove);
      state = applyMove(state, oppMove);
      moves.push({ san, color: 'w' });
      p.state = state;
      p.notice = `상대의 첫 수: ${san}`;
    }
    p.status = getStatus(state);
  }
  ui.play = p;
  if (p.status.over) recordPlaySession(p, playResultText(p));
  ui.focusAfterRender = p.status.over ? null : 'play-input';
  render();
}

function submitPlay() {
  const p = ui.play;
  if (!p) return;
  if (p.status.over) {
    p.notice = '대국이 끝났습니다. 새 대국을 시작하세요.';
    p.error = '';
    render();
    return;
  }
  const me = p.settings.playerColor;
  if (p.state.turn !== me) {
    p.error = '아직 상대 차례입니다. 잠시 후 다시 시도하세요.';
    render();
    return;
  }
  const parsed = parseMove(p.state, p.input);
  if (!parsed.ok) {
    p.error = parsed.error;
    p.notice = '';
    if (parsed.code !== 'EMPTY') {
      p.attempts += 1;
      ui.stats = recordAttempt(ui.stats, new Date(), false);
      persistStats();
    }
    ui.focusAfterRender = 'play-input';
    render();
    return;
  }
  p.attempts += 1;
  p.correct += 1;
  ui.stats = recordAttempt(ui.stats, new Date(), true);
  persistStats();
  const before = p.state;
  const san = sanOfMove(before, parsed.move);
  p.state = applyMove(before, parsed.move);
  p.moves.push({ san, color: me });
  p.status = getStatus(p.state);
  p.peekVisible = false;
  p.input = '';
  p.error = '';
  p.notice = '';
  if (!p.status.over) {
    const oppMove = chooseOpponentMove(p.state, p.settings.opponent);
    if (oppMove) {
      const oppSan = sanOfMove(p.state, oppMove);
      p.state = applyMove(p.state, oppMove);
      p.moves.push({ san: oppSan, color: opponent(me) });
      p.notice = `상대는 ${oppSan}를 두었습니다.`;
    }
    p.status = getStatus(p.state);
  }
  if (p.status.over) recordPlaySession(p, playResultText(p));
  ui.focusAfterRender = p.status.over ? null : 'play-input';
  render();
}

function togglePeek() {
  const p = ui.play;
  if (!p || p.status.over) return;
  if (p.peekVisible) {
    p.peekVisible = false;
    p.notice = '판을 다시 가렸습니다.';
  } else if (p.peeksLeft <= 0) {
    p.notice = '엿보기 횟수를 모두 사용했습니다.';
  } else {
    p.peeksLeft -= 1;
    p.peekVisible = true;
    p.notice = '판을 보여 줍니다. 다음 수를 두면 다시 가려집니다.';
  }
  p.error = '';
  render();
}

function togglePieceList() {
  const p = ui.play;
  if (!p) return;
  const def = DIFFICULTY[p.settings.difficulty] || DIFFICULTY.easy;
  if (!def.list) p.notice = '이 난이도에서는 기물 목록을 제공하지 않습니다.';
  else {
    p.pieceListVisible = !p.pieceListVisible;
    p.notice = p.pieceListVisible ? '기물 목록을 켰습니다.' : '기물 목록을 숨겼습니다.';
  }
  render();
}

function recordAbandonedReplay(p) {
  if (!p || p.completed || p.recorded) return;
  const game = getGame(p.gameId);
  if (!game) return;
  const heroMovesPlayed = p.movesPlayed.filter((m) => m.color === game.hero).length;
  if (heroMovesPlayed === 0) return;
  p.recorded = true;
  const acc = p.attempts ? Math.round((p.correct / p.attempts) * 100) : null;
  ui.stats = recordSession(ui.stats, new Date(), {
    mode: 'replay',
    title: game.title,
    detail: `${game.year} · ${p.movesPlayed.length}수 진행`,
    result: '중단',
    moves: p.movesPlayed.length,
    accuracy: acc,
  });
  persistStats();
}

function startReplay(gameId) {
  const game = getGame(gameId);
  if (!game) return;
  if (ui.replay) recordAbandonedReplay(ui.replay);
  ui.replay = {
    gameId: game.id,
    state: createInitialState(),
    ply: 0,
    movesPlayed: [],
    hintLevel: 0,
    attempts: 0,
    correct: 0,
    completed: false,
    recorded: false,
    input: '',
    error: '',
    notice: '',
  };
  ui.tab = 'replay';
  ui.statsClearPending = false;
  ui.focusAfterRender = 'replay-input';
  render();
}

function completeReplay(p, game) {
  p.completed = true;
  p.input = '';
  p.error = '';
  p.notice = `완주! ${game.year}년 ${game.title}의 ${game.moves.length}수를 모두 재현했습니다.`;
  if (!p.recorded) {
    p.recorded = true;
    const acc = p.attempts ? Math.round((p.correct / p.attempts) * 100) : null;
    ui.stats = recordSession(ui.stats, new Date(), {
      mode: 'replay',
      title: game.title,
      detail: `${game.year} · ${game.moves.length}수 재현`,
      result: '완주',
      moves: game.moves.length,
      accuracy: acc,
    });
    persistStats();
  }
  ui.focusAfterRender = null;
}

function applyHeroAndReply(p, game, move, prefix = '') {
  const heroColor = game.hero;
  const before = p.state;
  const san = game.moves[p.ply];
  p.state = applyMove(before, move);
  p.movesPlayed.push({ san, color: heroColor });
  p.ply += 1;
  let replySan = null;
  if (p.ply < game.moves.length) {
    const expected = game.moves[p.ply];
    const parsed = parseMove(p.state, expected);
    if (!parsed.ok) {
      p.error = '기보를 불러오는 중 문제가 발생했습니다.';
      return;
    }
    p.state = applyMove(p.state, parsed.move);
    replySan = expected;
    p.movesPlayed.push({ san: replySan, color: opponent(heroColor) });
    p.ply += 1;
  }
  p.hintLevel = 0;
  p.input = '';
  p.error = '';
  if (p.ply >= game.moves.length) {
    completeReplay(p, game);
    return;
  }
  const replyColor = COLOR_KO[opponent(heroColor)];
  const base = replySan ? `${replyColor}의 응수: ${replySan}. 다음 수를 생각해 보세요.` : '다음 수를 생각해 보세요.';
  p.notice = prefix ? `${prefix} ${base}` : base;
}

function submitReplay() {
  const p = ui.replay;
  if (!p) return;
  const game = getGame(p.gameId);
  if (!game) return;
  if (p.completed) {
    p.notice = '이미 완주한 기보입니다. 다시 도전해 보세요.';
    render();
    return;
  }
  const hint = replayHintInfo(p);
  if (!hint || hint.error || !hint.move) {
    p.error = '기보를 읽는 중 문제가 발생했습니다.';
    render();
    return;
  }
  const parsed = parseMove(p.state, p.input);
  if (!parsed.ok) {
    p.error = parsed.error;
    p.notice = '';
    if (parsed.code !== 'EMPTY') {
      p.attempts += 1;
      ui.stats = recordAttempt(ui.stats, new Date(), false);
      persistStats();
    }
    ui.focusAfterRender = 'replay-input';
    render();
    return;
  }
  const same = parsed.move.from === hint.move.from
    && parsed.move.to === hint.move.to
    && (parsed.move.promotion || null) === (hint.move.promotion || null);
  if (!same) {
    p.attempts += 1;
    ui.stats = recordAttempt(ui.stats, new Date(), false);
    persistStats();
    p.error = '그 수도 합법이지만 이 기보의 다음 수는 아닙니다. 힌트를 확인해 보세요.';
    p.notice = '';
    ui.focusAfterRender = 'replay-input';
    render();
    return;
  }
  p.attempts += 1;
  p.correct += 1;
  ui.stats = recordAttempt(ui.stats, new Date(), true);
  persistStats();
  applyHeroAndReply(p, game, parsed.move);
  ui.focusAfterRender = p.completed ? null : 'replay-input';
  render();
}

function showHint() {
  const p = ui.replay;
  if (!p || p.completed) return;
  p.hintLevel = Math.min(2, p.hintLevel + 1);
  p.error = '';
  ui.focusAfterRender = 'replay-input';
  render();
}

function solveReplay() {
  const p = ui.replay;
  if (!p || p.completed) return;
  const game = getGame(p.gameId);
  if (!game) return;
  const hint = replayHintInfo(p);
  if (!hint || hint.error || !hint.move) {
    p.error = '기보를 읽는 중 문제가 발생했습니다.';
    render();
    return;
  }
  p.attempts += 1;
  ui.stats = recordAttempt(ui.stats, new Date(), false);
  persistStats();
  applyHeroAndReply(p, game, hint.move, `정답 수 ${hint.san}를 대신 두었습니다.`);
  ui.focusAfterRender = p.completed ? null : 'replay-input';
  render();
}

function restartReplay() {
  const p = ui.replay;
  if (!p) return;
  startReplay(p.gameId);
}

function handleStatsClear() {
  if (!ui.statsClearPending) {
    ui.statsClearPending = true;
    render();
    return;
  }
  ui.statsClearPending = false;
  ui.stats = defaultStats();
  try { localStorage.removeItem(STATS_KEY); } catch (error) { /* noop */ }
  render();
}

function bindEvents() {
  const nav = document.querySelector('.tabs');
  if (nav) {
    nav.addEventListener('click', (event) => {
      const tab = event.target.closest('[data-tab]');
      if (tab) setTab(tab.dataset.tab);
    });
    nav.addEventListener('keydown', (event) => {
      const tabs = Array.from(nav.querySelectorAll('[data-tab]'));
      const index = tabs.indexOf(document.activeElement);
      if (index < 0) return;
      let next = null;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      if (next !== null) {
        event.preventDefault();
        setTab(tabs[next].dataset.tab);
        tabs[next].focus();
      }
    });
  }
  const main = document.getElementById('main');
  if (!main) return;
  main.addEventListener('click', (event) => {
    const el = event.target.closest('[data-action]');
    if (!el || el.disabled) return;
    const action = el.dataset.action;
    if (action === 'play-start') startPlay();
    else if (action === 'play-peek') togglePeek();
    else if (action === 'play-toggle-list') togglePieceList();
    else if (action === 'replay-select') startReplay(el.dataset.gameId);
    else if (action === 'replay-hint') showHint();
    else if (action === 'replay-solve') solveReplay();
    else if (action === 'replay-restart') restartReplay();
    else if (action === 'stats-clear') handleStatsClear();
  });
  main.addEventListener('submit', (event) => {
    if (event.target.matches('[data-form="play"]')) {
      event.preventDefault();
      submitPlay();
    } else if (event.target.matches('[data-form="replay"]')) {
      event.preventDefault();
      submitReplay();
    }
  });
  main.addEventListener('input', (event) => {
    if (event.target.id === 'play-input' && ui.play) ui.play.input = event.target.value;
    else if (event.target.id === 'replay-input' && ui.replay) ui.replay.input = event.target.value;
  });
  main.addEventListener('change', (event) => {
    const el = event.target;
    if (!el.dataset || !el.dataset.setting) return;
    const key = el.dataset.setting;
    if (!(key in ui.playSettings)) return;
    ui.playSettings[key] = el.value;
    const note = document.getElementById('difficulty-note');
    if (note) {
      const def = DIFFICULTY[ui.playSettings.difficulty] || DIFFICULTY.easy;
      note.textContent = `${def.note}. 설정 변경은 다음 대국부터 적용됩니다.`;
    }
  });
}

bindEvents();
render();
