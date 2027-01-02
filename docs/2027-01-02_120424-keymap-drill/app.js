import {
  PLATFORMS, MAX_LEVEL,
  keyFromCode, chordFromEvent, normalizeChord, normalizeForPlatform, matchKey,
  resolveChord, formatKeys, hintFor,
  nextProgress, deckStats, buildQueue, createSession, currentItemId, isSessionDone,
  answerSession, summarizeSession, updateStreak, currentStreak, formatDuration,
  newId, validateCustomDeck, validateSingleItem,
} from './logic.js';
import { builtInDecks } from './decks.js';

const STORAGE_KEY = 'keymap-drill-v1';
const SESSION_SIZE = 10;
const MAX_ITEMS = 30;
const AUTO_NEXT_MS = 750;

const ERROR_TEXT = {
  name_required: '덱 이름을 입력해 주세요.',
  name_too_long: '덱 이름은 30자 이하로 입력해 주세요.',
  name_duplicate: '같은 이름의 덱이 이미 있어요. 다른 이름을 써 주세요.',
  desc_too_long: '설명은 80자 이하로 입력해 주세요.',
  no_items: '단축키를 하나 이상 추가해야 덱을 저장할 수 있어요.',
  too_many_items: '단축키는 한 덱에 30개까지 넣을 수 있어요.',
  item_label_required: '단축키 이름을 입력해 주세요.',
  item_label_too_long: '단축키 이름은 60자 이하로 입력해 주세요.',
  item_chord_invalid: "키 조합을 알아볼 수 없어요. 예: Mod+Shift+P ('키로 입력'을 쓰면 더 정확해요).",
  item_chord_duplicate: '같은 키 조합이 이미 이 덱에 들어 있어요.',
  deck_missing: '덱을 찾을 수 없어요. 홈으로 돌아가 다시 시도해 주세요.',
};

const FLAME_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="#fff7ea" d="M12.4 2.2c.4 2.6 1.8 3.9 3.2 5.5 1.3 1.5 2.4 3.1 2.4 5.5A6 6 0 0 1 6 13.2c0-2 .8-3.6 2.2-5.2.2 1.7 1.1 2.8 2.3 3.4-.6-3.2-.1-6.5 1.9-9.2z"/></svg>';
const CHECK_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="10" fill="#0e7a55"/><path d="M7.5 12.5l3 3 6-6.5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const root = document.getElementById('app');

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function platformName(platform) {
  return platform === 'mac' ? 'Mac' : 'Windows';
}

function detectPlatform() {
  const ua = (navigator.userAgentData && navigator.userAgentData.platform)
    || navigator.platform || navigator.userAgent || '';
  return /mac/i.test(ua) ? 'mac' : 'win';
}

function defaultState() {
  return {
    version: 1,
    platform: detectPlatform(),
    progress: {},
    streak: { count: 0, lastDate: null },
    customDecks: [],
  };
}

function sanitizeProgress(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [deckId, byItem] of Object.entries(raw)) {
    if (!byItem || typeof byItem !== 'object') continue;
    const clean = {};
    for (const [itemId, rec] of Object.entries(byItem)) {
      if (!rec || typeof rec !== 'object') continue;
      const seen = Math.max(0, Number(rec.seen) || 0);
      if (!seen) continue;
      clean[itemId] = {
        level: Math.min(MAX_LEVEL, Math.max(0, Number(rec.level) || 0)),
        seen,
        correct: Math.max(0, Number(rec.correct) || 0),
        wrong: Math.max(0, Number(rec.wrong) || 0),
        dueAt: Number(rec.dueAt) || 0,
        lastSeenAt: Number(rec.lastSeenAt) || 0,
      };
    }
    out[deckId] = clean;
  }
  return out;
}

function sanitizeCustomDecks(raw) {
  if (!Array.isArray(raw)) return [];
  const decks = [];
  for (const d of raw) {
    if (!d || typeof d !== 'object' || typeof d.id !== 'string' || typeof d.name !== 'string') continue;
    if (!Array.isArray(d.items)) continue;
    const items = [];
    for (const it of d.items) {
      if (!it || typeof it.id !== 'string' || typeof it.label !== 'string') continue;
      const chord = normalizeChord(it.keys);
      if (!chord || !it.label.trim()) continue;
      items.push({ id: it.id, label: it.label.trim(), keys: chord });
    }
    if (!items.length) continue;
    decks.push({
      id: d.id,
      name: d.name,
      mark: makeMark(d.name),
      tone: 'ink',
      tagline: '내 덱',
      custom: true,
      description: typeof d.description === 'string' ? d.description : '',
      items,
    });
  }
  return decks;
}

function loadState() {
  const base = defaultState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return base;
    return {
      version: 1,
      platform: PLATFORMS.includes(data.platform) ? data.platform : base.platform,
      progress: sanitizeProgress(data.progress),
      streak: data.streak && typeof data.streak === 'object'
        ? { count: Math.max(0, Number(data.streak.count) || 0), lastDate: typeof data.streak.lastDate === 'string' ? data.streak.lastDate : null }
        : base.streak,
      customDecks: sanitizeCustomDecks(data.customDecks),
    };
  } catch {
    return base;
  }
}

function saveState() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
      version: 1,
      platform: state.platform,
      progress: state.progress,
      streak: state.streak,
      customDecks: state.customDecks,
    }));
  } catch {
    /* storage may be full or blocked; the session still works in memory */
  }
}

let state = loadState();

const ui = {
  view: 'home',
  deckId: null,
  session: null,
  sessionDeckId: null,
  feedback: null,
  hintShown: false,
  timer: null,
  editor: null,
  draft: { label: '', keys: '' },
  capture: null,
  armedDelete: false,
  toast: '',
  toastTimer: null,
  summary: null,
  focusSel: null,
};

function allDecks() {
  return [...builtInDecks, ...state.customDecks];
}

function getDeck(id) {
  return allDecks().find((deck) => deck.id === id) || null;
}

function progressFor(deckId) {
  return state.progress[deckId] || {};
}

function makeMark(name) {
  const clean = String(name || '').trim();
  return clean ? clean.slice(0, 2).toUpperCase() : 'MY';
}

function setToast(message) {
  ui.toast = message;
  clearTimeout(ui.toastTimer);
  ui.toastTimer = setTimeout(() => {
    ui.toast = '';
    if (ui.view !== 'editor') render();
  }, 3200);
}

function keycaps(chord, platform, opts = {}) {
  const labels = formatKeys(chord, platform);
  const box = ['keys', opts.tone || ''].filter(Boolean).join(' ');
  const size = opts.size ? ` ${opts.size}` : '';
  if (!labels.length) {
    return `<span class="${box}"><span class="key main${size}">${esc(chord || '?')}</span></span>`;
  }
  const inner = labels.map((label, i) => (
    `<span class="key${i === labels.length - 1 ? ' main' : ''}${size}">${esc(label)}</span>`
  )).join('');
  return `<span class="${box}">${inner}</span>`;
}

function deckCard(deck, now) {
  const stats = deckStats(deck.items, progressFor(deck.id), now);
  return `
  <article class="deck-card">
    <div class="deck-top">
      <span class="deck-mark tone-${esc(deck.tone)}" aria-hidden="true">${esc(deck.mark)}</span>
      <div class="deck-title">
        <h3>${esc(deck.name)}</h3>
        <p class="deck-tag">${esc(deck.tagline)} · ${deck.items.length}개 단축키</p>
      </div>
      ${deck.custom ? '<span class="badge">내 덱</span>' : ''}
    </div>
    <p class="deck-desc">${esc(deck.description || '설명 없이 만든 덱이에요.')}</p>
    <div class="meter" role="progressbar" aria-label="${esc(deck.name)} 숙련도" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${stats.mastery}"><span style="width:${stats.mastery}%"></span></div>
    <p class="deck-stats">연습 대기 <b>${stats.due + stats.fresh}</b> · 마스터 <b>${stats.mastered}</b> · 숙련도 <b>${stats.mastery}%</b></p>
    <div class="deck-actions">
      <button type="button" class="btn primary" data-action="start" data-deck="${esc(deck.id)}">연습 시작</button>
      <button type="button" class="btn ghost" data-action="sheet" data-deck="${esc(deck.id)}">치트시트</button>
      ${deck.custom ? `<button type="button" class="btn ghost" data-action="edit" data-deck="${esc(deck.id)}">편집</button>` : ''}
    </div>
  </article>`;
}

function renderHome() {
  const now = Date.now();
  const platform = state.platform;
  const streak = currentStreak(state.streak, now);
  const streakTitle = streak > 0 ? `연속 학습 ${streak}일째` : '아직 연속 기록이 없어요';
  const streakNote = streak > 0
    ? '오늘도 5분, 손이 기억하게 만들어요.'
    : '한 세션만 풀면 오늘의 기록이 시작돼요.';
  return `
    <header class="topbar">
      <div class="brand">
        <span class="brand-mark" aria-hidden="true"><span></span><span></span></span>
        <div>
          <h1 tabindex="-1">키맵 드릴</h1>
          <p>단축키를 손으로 익히는 5분</p>
        </div>
      </div>
      <div class="segmented" role="group" aria-label="플랫폼 선택">
        <button type="button" class="seg-btn ${platform === 'mac' ? 'is-active' : ''}" data-action="set-platform" data-platform="mac" aria-pressed="${platform === 'mac'}">Mac</button>
        <button type="button" class="seg-btn ${platform === 'win' ? 'is-active' : ''}" data-action="set-platform" data-platform="win" aria-pressed="${platform === 'win'}">Windows</button>
      </div>
    </header>
    <section class="streak" aria-label="연속 학습 기록">
      <span class="streak-icon" aria-hidden="true">${FLAME_SVG}</span>
      <div class="streak-text"><strong>${streakTitle}</strong><span>${streakNote}</span></div>
    </section>
    <main>
      <div class="section-head">
        <h2>연습할 덱</h2>
        <p>한 세션에 최대 ${SESSION_SIZE}문제</p>
      </div>
      <div class="deck-list">${allDecks().map((deck) => deckCard(deck, now)).join('')}</div>
      <div class="home-foot">
        <button type="button" class="btn dashed block" data-action="new-deck">+ 새 덱 만들기</button>
        <p class="home-note">진도와 연속 기록은 이 브라우저에만 저장돼요. 지금 ${platformName(platform)} 키 기준으로 보여 주고 있어요.<br>실제 키 입력은 키보드가 있는 기기에서 연습할 수 있고, 터치만 있다면 힌트와 정답 보기로 진행해요.</p>
      </div>
    </main>`;
}

/* ---------- drill ---------- */

function renderDrill() {
  const deck = getDeck(ui.sessionDeckId);
  const itemId = currentItemId(ui.session);
  const item = deck && itemId ? deck.items.find((it) => it.id === itemId) : null;
  if (!deck || !item) {
    return `
      <section class="view">
        <header class="view-head"><button type="button" class="btn ghost small" data-action="home">← 홈</button></header>
        <div class="missed-card"><h3>연습할 단축키가 없어요</h3><p class="result-note">홈으로 돌아가 덱을 다시 골라 주세요.</p></div>
      </section>`;
  }
  const platform = state.platform;
  const target = resolveChord(item, platform);
  const s = ui.session;
  const fb = ui.feedback;
  const shownIndex = Math.min(s.index + 1, s.queue.length);
  const pct = s.queue.length ? Math.round((Math.min(s.index, s.queue.length) / s.queue.length) * 100) : 0;

  let zone;
  let controls;
  if (!fb) {
    zone = `
      <div class="capture-idle">
        <span class="pulse-dot" aria-hidden="true"></span>
        <p><strong>키 입력을 기다리는 중</strong><span>보조키를 누른 채 마지막 키를 함께 누르면 돼요.</span></p>
      </div>`;
    controls = `
      <div class="drill-controls">
        <button type="button" class="btn" data-action="hint" aria-expanded="${ui.hintShown}">${ui.hintShown ? '힌트 숨기기' : '힌트 보기'}</button>
        <button type="button" class="btn" data-action="reveal">정답 보기</button>
      </div>
      ${ui.hintShown ? `<div class="hint-box" role="note"><strong>힌트</strong>${esc(hintFor(item, platform))}</div>` : ''}`;
  } else if (fb.type === 'correct') {
    zone = `
      <p class="result-title good">정답이에요!</p>
      ${keycaps(fb.target, platform, { size: 'lg', tone: 'correct' })}`;
    controls = '<p class="auto-note">잠시 후 다음 문제로 넘어가요. Enter를 눌러도 돼요.</p>';
  } else if (fb.type === 'wrong') {
    zone = `
      <p class="result-title bad">아쉬워요, 정답은 이거예요</p>
      <div class="result-row">
        <div><span class="result-cap">누른 키</span>${keycaps(fb.pressed, platform, { size: 'lg', tone: 'pressed' })}</div>
        <div><span class="result-cap">정답</span>${keycaps(fb.target, platform, { size: 'lg', tone: 'answer' })}</div>
      </div>`;
    controls = '<div class="drill-controls"><button type="button" class="btn primary block" data-action="next">다음 문제</button></div>';
  } else {
    zone = `
      <p class="result-title bad">정답을 확인했어요</p>
      <p class="result-note">이 단축키는 이번 세션 끝에 한 번 더 나와요.</p>
      ${keycaps(fb.target, platform, { size: 'lg', tone: 'answer' })}`;
    controls = '<div class="drill-controls"><button type="button" class="btn primary block" data-action="next">다음 문제</button></div>';
  }

  const zoneState = !fb ? '' : fb.type === 'correct' ? ' is-correct' : fb.type === 'wrong' ? ' is-wrong' : ' is-revealed';

  return `
    <section class="view drill">
      <header class="drill-top">
        <button type="button" class="btn ghost small" data-action="quit-drill">← 그만두기</button>
        <div class="drill-meta">
          <span class="pill">${esc(deck.name)}</span>
          <span class="pill soft">${platformName(platform)} 기준</span>
        </div>
      </header>
      <div class="progress-row">
        <div class="meter" role="progressbar" aria-label="세션 진행률" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>
        <span class="progress-text">${shownIndex} / ${s.queue.length}</span>
      </div>
      <div class="prompt-card">
        <p class="eyebrow">이 동작의 단축키는?</p>
        <h2 class="prompt-label" id="drill-prompt" tabindex="-1">${esc(item.label)}</h2>
        <p class="prompt-sub">마우스 없이, 키보드에서 바로 눌러 보세요.</p>
        <div class="capture-zone${zoneState}" role="status" aria-live="polite">${zone}</div>
        ${controls}
      </div>
      <p class="drill-foot">보조키만 누르고 있을 때는 아직 답으로 세지 않아요. ${platform === 'mac' ? 'Mac에서는 ⌘가 Mod예요.' : 'Windows에서는 Ctrl이 Mod예요.'}</p>
    </section>`;
}

function startSession(deckId, opts = {}) {
  const deck = getDeck(deckId);
  if (!deck || !deck.items.length) {
    setToast('이 덱에는 연습할 단축키가 없어요.');
    render();
    return;
  }
  clearTimeout(ui.timer);
  ui.timer = null;
  clearTimeout(ui.toastTimer);
  ui.toast = '';
  const now = Date.now();
  const ids = opts.onlyIds
    ? opts.onlyIds.filter((id) => deck.items.some((it) => it.id === id))
    : buildQueue(deck.items, progressFor(deck.id), now, SESSION_SIZE);
  if (!ids.length) {
    setToast('지금 연습할 단축키가 없어요.');
    render();
    return;
  }
  ui.session = createSession(ids, now);
  ui.sessionDeckId = deck.id;
  ui.feedback = null;
  ui.hintShown = false;
  ui.capture = null;
  ui.armedDelete = false;
  ui.view = 'drill';
  ui.focusSel = '#drill-prompt';
  render();
}

function answerCurrent(kind, pressed) {
  if (ui.view !== 'drill' || !ui.session || ui.feedback) return;
  const deck = getDeck(ui.sessionDeckId);
  const itemId = currentItemId(ui.session);
  const item = deck && deck.items.find((it) => it.id === itemId);
  if (!item) return;
  const correct = kind === 'correct';
  const now = Date.now();
  const prev = progressFor(deck.id)[itemId];
  state.progress[deck.id] = {
    ...progressFor(deck.id),
    [itemId]: nextProgress(prev, correct, now),
  };
  state.streak = updateStreak(state.streak, now);
  saveState();
  ui.session = answerSession(ui.session, correct, now);
  ui.feedback = { type: kind, pressed: pressed || null, target: resolveChord(item, state.platform) };
  ui.hintShown = false;
  if (!correct) ui.focusSel = '[data-action="next"]';
  render();
  if (correct) {
    clearTimeout(ui.timer);
    ui.timer = setTimeout(() => {
      ui.timer = null;
      if (ui.view === 'drill' && ui.feedback && ui.feedback.type === 'correct') nextQuestion();
    }, AUTO_NEXT_MS);
  }
}

function nextQuestion() {
  clearTimeout(ui.timer);
  ui.timer = null;
  if (!ui.session) return;
  ui.feedback = null;
  ui.hintShown = false;
  if (isSessionDone(ui.session)) {
    finishSession();
    return;
  }
  ui.focusSel = '#drill-prompt';
  render();
}

function finishSession() {
  if (!ui.session) {
    goHome();
    return;
  }
  clearTimeout(ui.timer);
  ui.timer = null;
  const deck = getDeck(ui.sessionDeckId);
  const summary = summarizeSession(ui.session, Date.now());
  const missedItems = deck
    ? summary.missed.map((id) => deck.items.find((it) => it.id === id)).filter(Boolean)
    : [];
  ui.summary = {
    ...summary,
    missedItems,
    deckId: deck ? deck.id : null,
    deckName: deck ? deck.name : '알 수 없는 덱',
    platform: state.platform,
  };
  ui.session = null;
  ui.sessionDeckId = null;
  ui.feedback = null;
  ui.view = 'summary';
  ui.focusSel = '#summary-title';
  render();
}

function quitDrill() {
  clearTimeout(ui.timer);
  ui.timer = null;
  if (!ui.session || ui.session.answers.length === 0) {
    goHome();
    return;
  }
  finishSession();
}

function renderSummary() {
  const sum = ui.summary;
  if (!sum) return renderHome();
  const platform = sum.platform;
  const streak = currentStreak(state.streak, Date.now());
  const missedHtml = sum.missedItems.length
    ? `<section class="missed-card">
        <h3>다시 볼 단축키 <span class="count-badge">${sum.missedItems.length}</span></h3>
        <ul class="missed-list">
          ${sum.missedItems.map((it) => `<li><span class="missed-label">${esc(it.label)}</span>${keycaps(resolveChord(it, platform), platform, { size: 'sm' })}</li>`).join('')}
        </ul>
      </section>`
    : `<section class="missed-card is-clear">
        <h3>${CHECK_SVG}틀린 단축키가 없어요</h3>
        <p>이번 세션은 모두 첫 시도에 맞혔어요. 다음 복습 때 다시 만나요.</p>
      </section>`;
  const retryBtn = sum.missedItems.length
    ? `<button type="button" class="btn primary block" data-action="retry-missed">틀린 것만 다시 연습</button>`
    : `<button type="button" class="btn primary block" data-action="start" data-deck="${esc(sum.deckId || '')}">같은 덱 한 번 더</button>`;
  return `
    <section class="view summary">
      <div class="summary-hero">
        <p class="eyebrow">세션 완료</p>
        <h2 id="summary-title" tabindex="-1">오늘의 드릴 결과</h2>
        <p class="summary-deck">${esc(sum.deckName)} · ${sum.uniqueCount}문제</p>
        <div class="score-row">
          <div class="score-main">
            <span class="score-num">${sum.accuracy}%</span>
            <span class="score-cap">첫 시도 정답률</span>
          </div>
          <dl class="score-grid">
            <div><dt>처음부터 맞힌 단축키</dt><dd>${sum.firstTryCorrect} / ${sum.uniqueCount}</dd></div>
            <div><dt>총 시도</dt><dd>${sum.totalAnswers}번</dd></div>
            <div><dt>걸린 시간</dt><dd>${formatDuration(sum.elapsedMs)}</dd></div>
            <div><dt>연속 학습</dt><dd>${streak}일</dd></div>
          </dl>
        </div>
      </div>
      ${missedHtml}
      <div class="summary-actions">
        ${retryBtn}
        <button type="button" class="btn block" data-action="home">홈으로</button>
      </div>
    </section>`;
}

function retryMissed() {
  const sum = ui.summary;
  if (!sum || !sum.missedItems.length) return;
  startSession(sum.deckId, { onlyIds: sum.missedItems.map((it) => it.id) });
}

/* ---------- cheat sheet ---------- */

function renderSheet() {
  const deck = getDeck(ui.deckId);
  if (!deck) return renderHome();
  const platform = state.platform;
  const rows = deck.items.map((it, i) => `
    <li>
      <span class="sheet-num">${String(i + 1).padStart(2, '0')}</span>
      <span class="sheet-label">${esc(it.label)}</span>
      ${keycaps(resolveChord(it, platform), platform, { size: 'sm' })}
    </li>`).join('');
  return `
    <section class="view sheet-view">
      <header class="view-head no-print">
        <button type="button" class="btn ghost small" data-action="home">← 홈</button>
        <span class="spacer"></span>
        <span class="pill">${platformName(platform)} 기준</span>
        <button type="button" class="btn ghost small" data-action="toggle-platform">${platform === 'mac' ? 'Windows로 보기' : 'Mac으로 보기'}</button>
      </header>
      <div class="sheet">
        <div class="sheet-head">
          <p class="sheet-kicker">키맵 드릴 · 치트시트</p>
          <h2 id="sheet-title" tabindex="-1">${esc(deck.name)}</h2>
          <p class="sheet-sub">${esc(deck.description || deck.tagline)} · ${deck.items.length}개 단축키 · ${platformName(platform)}</p>
        </div>
        <ol class="sheet-list">${rows}</ol>
        <p class="sheet-foot">인쇄해서 모니터 옆에 붙여 두고, 키맵 드릴에서 손으로 확인해 보세요.</p>
      </div>
      <div class="sheet-actions no-print">
        <button type="button" class="btn primary" data-action="print">인쇄하기</button>
        <button type="button" class="btn" data-action="start" data-deck="${esc(deck.id)}">이 덱 연습하기</button>
        <button type="button" class="btn ghost" data-action="home">홈으로</button>
      </div>
    </section>`;
}

function openSheet(deckId) {
  if (!getDeck(deckId)) return;
  ui.deckId = deckId;
  ui.view = 'sheet';
  ui.focusSel = '#sheet-title';
  render();
}

/* ---------- custom deck editor ---------- */

function renderEditor() {
  const ed = ui.editor;
  if (!ed) return renderHome();
  const platform = state.platform;
  const existing = !!ed.id;
  const itemsHtml = ed.items.length
    ? `<ul class="edit-list">${ed.items.map((it) => `
        <li>
          <div class="item-text">
            <strong>${esc(it.label)}</strong>
            ${keycaps(it.keys, platform, { size: 'sm' })}
          </div>
          <button type="button" class="btn ghost small" data-action="remove-item" data-id="${esc(it.id)}" aria-label="${esc(it.label)} 삭제">삭제</button>
        </li>`).join('')}</ul>`
    : `<div class="empty-state">아직 담긴 단축키가 없어요.<br>위에서 이름과 키 조합을 넣고 <b>단축키 추가</b>를 눌러 주세요.</div>`;
  const confirmHtml = existing && ui.armedDelete
    ? `<section class="missed-card" role="alertdialog" aria-label="덱 삭제 확인">
        <h3>정말 삭제할까요?</h3>
        <p class="result-note">이 덱과 연습 기록이 함께 사라져요. 되돌릴 수 없어요.</p>
        <div class="summary-actions">
          <button type="button" class="btn danger" data-action="confirm-delete">삭제하기</button>
          <button type="button" class="btn" data-action="cancel-delete">취소</button>
        </div>
      </section>`
    : '';
  return `
    <section class="view editor">
      <header class="view-head">
        <button type="button" class="btn ghost small" data-action="home">← 홈</button>
        <h2 id="editor-title" tabindex="-1">${existing ? '덱 편집' : '새 덱 만들기'}</h2>
      </header>
      <form class="panel" id="editor-form" novalidate>
        <div class="field">
          <label for="deck-name">덱 이름</label>
          <input id="deck-name" type="text" maxlength="30" value="${esc(ed.name)}" placeholder="예: 매일 쓰는 마크다운 편집기" autocomplete="off" enterkeyhint="next">
          <p class="helper">최대 30자. 다른 덱과 겹치지 않는 이름이어야 해요.</p>
        </div>
        <div class="field">
          <label for="deck-desc">한 줄 설명 <span class="optional">(선택)</span></label>
          <input id="deck-desc" type="text" maxlength="80" value="${esc(ed.description)}" placeholder="예: 문서 쓰면서 자주 쓰는 단축키 모음" autocomplete="off">
          <p class="helper">최대 80자.</p>
        </div>
        <div class="field">
          <label for="item-label">단축키 이름</label>
          <input id="item-label" type="text" maxlength="60" value="${esc(ui.draft.label)}" placeholder="예: 파일 저장" autocomplete="off">
        </div>
        <div class="field">
          <label for="item-keys">키 조합</label>
          <div class="input-row">
            <input id="item-keys" class="mono" type="text" maxlength="60" value="${esc(ui.draft.keys)}" placeholder="예: Mod+Shift+P" autocomplete="off" autocapitalize="off" spellcheck="false">
            <button type="button" class="btn" id="capture-btn" data-action="capture" aria-pressed="false">키로 입력</button>
          </div>
          <p class="helper">Mod는 Mac에서 ⌘, Windows에서 Ctrl이 돼요. '키로 입력'을 누른 뒤 실제 키를 눌러도 입력할 수 있어요.</p>
          <p class="capture-status" id="capture-status" role="status"></p>
        </div>
        <button type="button" class="btn block" data-action="add-item">단축키 추가</button>
        <p class="form-error" id="editor-error" role="alert"></p>
      </form>
      <section class="panel">
        <div class="panel-head"><h3>담긴 단축키</h3><span class="count-badge">${ed.items.length}개</span></div>
        ${itemsHtml}
      </section>
      <div class="editor-actions">
        <button type="button" class="btn primary block" data-action="save-deck">덱 저장</button>
        <button type="button" class="btn block" data-action="home">취소</button>
        ${existing ? '<button type="button" class="btn danger block" data-action="delete-deck">이 덱 삭제</button>' : ''}
      </div>
      ${confirmHtml}
    </section>`;
}

function openEditor(deckId) {
  const deck = deckId ? state.customDecks.find((d) => d.id === deckId) : null;
  if (deckId && !deck) {
    setToast('편집할 덱을 찾을 수 없어요.');
    render();
    return;
  }
  ui.editor = deck
    ? { id: deck.id, name: deck.name, description: deck.description || '', items: deck.items.map((it) => ({ ...it })) }
    : { id: null, name: '', description: '', items: [] };
  ui.draft = { label: '', keys: '' };
  ui.capture = null;
  ui.armedDelete = false;
  ui.view = 'editor';
  ui.focusSel = '#editor-title';
  render();
}

function syncEditorFromDom() {
  if (!ui.editor || ui.view !== 'editor') return;
  const name = document.getElementById('deck-name');
  const desc = document.getElementById('deck-desc');
  const label = document.getElementById('item-label');
  const keys = document.getElementById('item-keys');
  if (name) ui.editor.name = name.value;
  if (desc) ui.editor.description = desc.value;
  if (label) ui.draft.label = label.value;
  if (keys) ui.draft.keys = keys.value;
}

function showEditorError(code) {
  const el = document.getElementById('editor-error');
  if (el) el.textContent = ERROR_TEXT[code] || '입력 내용을 다시 확인해 주세요.';
}

function updateCaptureUI() {
  const btn = document.getElementById('capture-btn');
  const status = document.getElementById('capture-status');
  if (!btn || !status) return;
  const on = !!ui.capture;
  btn.textContent = on ? '키를 누르세요… (취소)' : '키로 입력';
  btn.classList.toggle('is-capturing', on);
  btn.setAttribute('aria-pressed', String(on));
  status.textContent = on
    ? '지금 키보드에서 단축키를 누르세요. 보조키만 누르면 아직 입력되지 않아요.'
    : '';
}

function toggleCapture() {
  if (!ui.editor) return;
  ui.capture = ui.capture ? null : 'item';
  updateCaptureUI();
}

function addItem() {
  syncEditorFromDom();
  if (!ui.editor) return;
  ui.capture = null;
  updateCaptureUI();
  if (ui.editor.items.length >= MAX_ITEMS) {
    showEditorError('too_many_items');
    return;
  }
  const raw = { label: ui.draft.label.trim(), keys: ui.draft.keys.trim() };
  const canonical = normalizeForPlatform(raw.keys, state.platform) || raw.keys;
  const errors = validateSingleItem({ label: raw.label, keys: canonical }, ui.editor.items);
  if (errors.length) {
    showEditorError(errors[0]);
    return;
  }
  const ids = ui.editor.items.map((it) => it.id);
  ui.editor.items.push({ id: newId('item', ids), label: raw.label, keys: canonical });
  ui.draft = { label: '', keys: '' };
  ui.focusSel = '#item-label';
  render();
}

function removeItem(itemId) {
  syncEditorFromDom();
  if (!ui.editor) return;
  ui.capture = null;
  ui.editor.items = ui.editor.items.filter((it) => it.id !== itemId);
  render();
}

function saveDeck() {
  syncEditorFromDom();
  if (!ui.editor) return;
  ui.capture = null;
  const ed = ui.editor;
  const candidate = {
    id: ed.id,
    name: ed.name.trim(),
    description: ed.description.trim(),
    items: ed.items.map((it) => ({
      id: it.id,
      label: String(it.label).trim(),
      keys: normalizeForPlatform(it.keys, state.platform) || normalizeChord(it.keys) || it.keys,
    })),
  };
  const existingDecks = allDecks();
  const errors = validateCustomDeck(candidate, existingDecks, ed.id);
  if (errors.length) {
    render();
    showEditorError(errors[0]);
    return;
  }
  let saved;
  if (ed.id) {
    const idx = state.customDecks.findIndex((d) => d.id === ed.id);
    if (idx === -1) {
      render();
      showEditorError('deck_missing');
      return;
    }
    saved = {
      ...state.customDecks[idx],
      name: candidate.name,
      description: candidate.description,
      mark: makeMark(candidate.name),
      items: candidate.items,
    };
    state.customDecks[idx] = saved;
    const keepIds = new Set(candidate.items.map((it) => it.id));
    const prog = state.progress[saved.id];
    if (prog) {
      for (const key of Object.keys(prog)) if (!keepIds.has(key)) delete prog[key];
    }
  } else {
    const id = newId('deck', existingDecks.map((d) => d.id));
    saved = {
      id,
      name: candidate.name,
      description: candidate.description,
      mark: makeMark(candidate.name),
      tone: 'ink',
      tagline: '내 덱',
      custom: true,
      items: candidate.items,
    };
    state.customDecks.push(saved);
  }
  saveState();
  ui.editor = null;
  ui.draft = { label: '', keys: '' };
  ui.armedDelete = false;
  ui.view = 'home';
  ui.focusSel = '.brand h1';
  setToast(ed.id ? `'${saved.name}' 덱을 저장했어요.` : `'${saved.name}' 덱을 만들었어요. 이제 연습할 수 있어요!`);
  render();
}

function deleteDeck() {
  if (!ui.editor || !ui.editor.id) return;
  const deckId = ui.editor.id;
  const deck = state.customDecks.find((d) => d.id === deckId);
  state.customDecks = state.customDecks.filter((d) => d.id !== deckId);
  delete state.progress[deckId];
  saveState();
  ui.editor = null;
  ui.draft = { label: '', keys: '' };
  ui.capture = null;
  ui.armedDelete = false;
  ui.view = 'home';
  ui.focusSel = '.brand h1';
  setToast(deck ? `'${deck.name}' 덱을 삭제했어요.` : '덱을 삭제했어요.');
  render();
}

/* ---------- navigation & render ---------- */

function goHome() {
  clearTimeout(ui.timer);
  ui.timer = null;
  ui.view = 'home';
  ui.session = null;
  ui.sessionDeckId = null;
  ui.feedback = null;
  ui.hintShown = false;
  ui.editor = null;
  ui.capture = null;
  ui.armedDelete = false;
  ui.summary = null;
  ui.focusSel = '.brand h1';
  render();
}

function setPlatform(platform) {
  if (!PLATFORMS.includes(platform) || state.platform === platform) return;
  state.platform = platform;
  saveState();
  if (ui.view === 'home') {
    ui.focusSel = `[data-action="set-platform"][data-platform="${platform}"]`;
  }
  render();
}

function toggleHint() {
  if (ui.view !== 'drill' || ui.feedback || !ui.session) return;
  ui.hintShown = !ui.hintShown;
  ui.focusSel = '[data-action="hint"]';
  render();
}

function render() {
  let html;
  if (ui.view === 'drill') html = renderDrill();
  else if (ui.view === 'summary') html = renderSummary();
  else if (ui.view === 'sheet') html = renderSheet();
  else if (ui.view === 'editor') html = renderEditor();
  else html = renderHome();

  const active = document.activeElement;
  const keep = active && root.contains(active) && active.dataset && active.dataset.action
    ? { action: active.dataset.action, platform: active.dataset.platform, deck: active.dataset.deck, id: active.dataset.id }
    : null;

  root.innerHTML = html + (ui.toast ? `<div class="toast" role="status">${esc(ui.toast)}</div>` : '');

  if (ui.focusSel) {
    const el = root.querySelector(ui.focusSel);
    ui.focusSel = null;
    if (el) el.focus({ preventScroll: true });
    return;
  }
  if (keep) {
    const safeAction = keep.action.replace(/[^a-z-]/g, '');
    const again = [...root.querySelectorAll(`[data-action="${safeAction}"]`)].find((b) => (
      (keep.platform === undefined || b.dataset.platform === keep.platform)
      && (keep.deck === undefined || b.dataset.deck === keep.deck)
      && (keep.id === undefined || b.dataset.id === keep.id)
    ));
    if (again) again.focus({ preventScroll: true });
  }
}

/* ---------- keyboard capture ---------- */

function handleCaptureKey(e) {
  if (e.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.repeat) return;
  const chord = chordFromEvent(e, state.platform);
  if (!chord) {
    const mapped = keyFromCode(e.code);
    const isModifier = /^(Shift|Control|Alt|Meta)/.test(e.code || '');
    if (!mapped && !isModifier) {
      const status = document.getElementById('capture-status');
      if (status) status.textContent = '이 키는 인식할 수 없어요. 다른 키를 눌러 보세요.';
    }
    return;
  }
  ui.capture = null;
  ui.draft.keys = chord;
  const input = document.getElementById('item-keys');
  if (input) input.value = chord;
  updateCaptureUI();
  const status = document.getElementById('capture-status');
  if (status) status.textContent = `입력됨: ${chord} (${formatKeys(chord, state.platform).join(' + ')})`;
  if (input) input.focus({ preventScroll: true });
}

function handleDrillKey(e) {
  if (!ui.session || e.isComposing || e.keyCode === 229) return;
  if (ui.feedback) {
    const chord = chordFromEvent(e, state.platform);
    if (chord && e.repeat) {
      e.preventDefault();
      return;
    }
    if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') {
      e.preventDefault();
      nextQuestion();
    }
    return;
  }
  const chord = chordFromEvent(e, state.platform);
  if (!chord) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.repeat) return;
  const deck = getDeck(ui.sessionDeckId);
  const itemId = currentItemId(ui.session);
  const item = deck && itemId ? deck.items.find((it) => it.id === itemId) : null;
  if (!item) return;
  const target = resolveChord(item, state.platform);
  if (matchKey(chord, state.platform) === matchKey(target, state.platform)) {
    answerCurrent('correct', chord);
    return;
  }
  answerCurrent('wrong', chord);
}

function onKeydown(e) {
  const t = e.target;
  if (ui.view === 'editor' && t && ['deck-name', 'deck-desc', 'item-label', 'item-keys'].includes(t.id)) {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      if (t.id === 'item-label' || t.id === 'item-keys') addItem();
      else saveDeck();
      return;
    }
    if (ui.capture) return;
  }
  if (ui.view === 'drill') {
    handleDrillKey(e);
    return;
  }
  if (ui.view === 'editor' && ui.capture) handleCaptureKey(e);
}

/* ---------- input & click wiring ---------- */

function onInput(e) {
  if (!ui.editor) return;
  const t = e.target;
  if (t.id === 'deck-name') ui.editor.name = t.value;
  else if (t.id === 'deck-desc') ui.editor.description = t.value;
  else if (t.id === 'item-label') ui.draft.label = t.value;
  else if (t.id === 'item-keys') ui.draft.keys = t.value;
}

function onFocusIn(e) {
  if (ui.capture && ui.view === 'editor' && e.target && e.target.id !== 'capture-btn') {
    ui.capture = null;
    updateCaptureUI();
  }
}

function onSubmit(e) {
  if (!e.target || e.target.id !== 'editor-form') return;
  e.preventDefault();
  const activeId = document.activeElement && document.activeElement.id;
  if (activeId === 'deck-name' || activeId === 'deck-desc') saveDeck();
  else addItem();
}

function onClick(e) {
  const btn = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
  if (!btn || !root.contains(btn)) return;
  const action = btn.dataset.action;
  switch (action) {
    case 'set-platform':
      setPlatform(btn.dataset.platform);
      break;
    case 'toggle-platform':
      if (ui.view === 'sheet') {
        state.platform = state.platform === 'mac' ? 'win' : 'mac';
        saveState();
        ui.focusSel = '[data-action="toggle-platform"]';
        render();
      }
      break;
    case 'start':
      startSession(btn.dataset.deck);
      break;
    case 'sheet':
      openSheet(btn.dataset.deck);
      break;
    case 'edit':
      openEditor(btn.dataset.deck);
      break;
    case 'new-deck':
      openEditor(null);
      break;
    case 'home':
      goHome();
      break;
    case 'hint':
      toggleHint();
      break;
    case 'reveal':
      if (ui.view === 'drill' && ui.session && !ui.feedback) answerCurrent('revealed', null);
      break;
    case 'next':
      nextQuestion();
      break;
    case 'quit-drill':
      quitDrill();
      break;
    case 'retry-missed':
      retryMissed();
      break;
    case 'print':
      window.print();
      break;
    case 'capture':
      toggleCapture();
      break;
    case 'add-item':
      addItem();
      break;
    case 'remove-item':
      removeItem(btn.dataset.id);
      break;
    case 'save-deck':
      saveDeck();
      break;
    case 'delete-deck':
      if (ui.editor && ui.editor.id) {
        ui.armedDelete = true;
        ui.focusSel = '[data-action="confirm-delete"]';
        render();
      }
      break;
    case 'cancel-delete':
      ui.armedDelete = false;
      ui.focusSel = '[data-action="delete-deck"]';
      render();
      break;
    case 'confirm-delete':
      deleteDeck();
      break;
    default:
      break;
  }
}

function init() {
  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('focusin', onFocusIn);
  root.addEventListener('submit', onSubmit);
  document.addEventListener('keydown', onKeydown);
  render();
}

init();
