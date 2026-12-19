import {
  RATINGS, HISTORY_LIMIT, todayStr, getDueCards, scheduleCard, createDeck, defaultId,
  validateImport, parseImport, exportState, mergeImport, findCard, computeStreak,
} from './logic.js';
import { renderToday, EXAMPLE_NOTE } from './ui.js';
import { renderDecks, renderStats, renderPrint } from './ui-decks.js';

const STORAGE_KEY = 'recall-coach-state-v1';

function emptyState() {
  return { decks: [], history: [] };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.decks)) return emptyState();
    if (!parsed.decks.length) {
      return { decks: [], history: Array.isArray(parsed.history) ? parsed.history : [] };
    }
    const checked = validateImport(parsed, todayStr());
    return checked.ok ? { decks: checked.decks, history: checked.history } : emptyState();
  } catch {
    return emptyState();
  }
}

let state = loadState();

const ui = {
  view: 'today',
  form: { title: '', text: '', error: '' },
  formOpen: false,
  importError: '',
  startDeckId: 'all',
  startMode: 'recall',
  session: null,
  printDeckId: null,
  confirmDeleteId: null,
  confirmReset: false,
};

let toastTimer = null;

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ decks: state.decks, history: state.history }));
  } catch {
    showToast('브라우저 저장 공간을 쓸 수 없어 변경 내용이 저장되지 않았습니다.');
  }
}

function showToast(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

function render() {
  const today = todayStr();
  const allCards = state.decks.flatMap((d) => d.cards);
  const dueCount = getDueCards(allCards, today).length;
  const streakDays = computeStreak(state.history, today).current;

  const streakEl = document.getElementById('streak-badge');
  const dueEl = document.getElementById('due-badge');
  if (streakEl) streakEl.textContent = `연속 ${streakDays}일`;
  if (dueEl) dueEl.textContent = `오늘 ${dueCount}장`;

  document.querySelectorAll('.tab').forEach((tab) => {
    const active = tab.dataset.view === ui.view || (ui.view === 'print' && tab.dataset.view === 'decks');
    if (active) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });

  const views = {
    today: { el: document.getElementById('view-today'), html: renderToday({ state, ui, today }) },
    decks: { el: document.getElementById('view-decks'), html: renderDecks({ state, ui, today }) },
    stats: { el: document.getElementById('view-stats'), html: renderStats({ state, ui, today }) },
    print: { el: document.getElementById('view-print'), html: ui.view === 'print' ? renderPrint({ state, ui, today }) : '' },
  };
  Object.entries(views).forEach(([name, { el, html }]) => {
    if (!el) return;
    el.innerHTML = html;
    el.hidden = ui.view !== name;
  });
}

function focusField(field) {
  const el = document.querySelector(`#view-${ui.view} [data-field="${field}"]`);
  if (el && typeof el.focus === 'function') el.focus();
}

function currentScope() {
  return state.decks.some((d) => d.id === ui.startDeckId) ? ui.startDeckId : 'all';
}

function startSession(deckId, mode, scope = 'due') {
  const today = todayStr();
  const deck = state.decks.find((d) => d.id === deckId);
  const allCards = deckId === 'all' || !deck ? state.decks.flatMap((d) => d.cards) : deck.cards.slice();
  const cards = scope === 'all' ? allCards : getDueCards(allCards, today);
  if (!cards.length) {
    if (scope === 'all') showToast('복습할 카드가 없습니다. 먼저 노트로 카드를 만들어 주세요.');
    else if (deckId === 'all' || !deck) showToast('오늘 복습할 카드가 없습니다. 다음 복습 예정일을 확인해 보세요.');
    else showToast('이 묶음은 오늘 복습할 카드가 없습니다.');
    return;
  }
  ui.startDeckId = deckId === 'all' || !deck ? 'all' : deckId;
  ui.startMode = mode === 'teach' ? 'teach' : 'recall';
  ui.session = {
    deckId: ui.startDeckId,
    mode: ui.startMode,
    queue: cards.map((c) => c.id),
    pos: 0,
    total: cards.length,
    revealed: false,
    explanation: '',
    error: '',
    done: 0,
    results: { again: 0, hard: 0, good: 0, easy: 0 },
    finished: false,
  };
  ui.view = 'today';
  ui.confirmDeleteId = null;
  render();
  window.scrollTo(0, 0);
}

function handleRate(rating) {
  const s = ui.session;
  if (!s || s.finished || !RATINGS.includes(rating)) return;
  const found = findCard(state.decks, s.queue[s.pos]);
  if (!found) {
    ui.session = null;
    render();
    showToast('카드를 찾을 수 없어 복습을 종료했습니다.');
    return;
  }
  const today = todayStr();
  const updated = scheduleCard(found.card, rating, today);
  found.deck.cards = found.deck.cards.map((c) => (c.id === updated.id ? updated : c));
  state.history.push({
    date: today,
    at: new Date().toISOString(),
    deckId: found.deck.id,
    cardId: updated.id,
    rating,
    mode: s.mode,
    answer: updated.answer,
    prompt: updated.prompt,
    explanation: s.mode === 'teach' ? String(s.explanation || '').trim().slice(0, 1000) : '',
  });
  if (state.history.length > HISTORY_LIMIT) state.history = state.history.slice(-HISTORY_LIMIT);
  s.results[rating] += 1;
  s.done += 1;
  if (rating === 'again') s.queue.push(updated.id);
  s.pos += 1;
  s.total = s.queue.length;
  s.revealed = false;
  s.explanation = '';
  s.error = '';
  if (s.pos >= s.queue.length) s.finished = true;
  saveState();
  render();
}

function handleReveal() {
  const s = ui.session;
  if (!s || s.finished || s.revealed) return;
  if (s.mode === 'teach') {
    const ta = document.getElementById('explain-input');
    if (ta) s.explanation = ta.value;
    if (String(s.explanation || '').trim().length < 5) {
      s.error = '설명을 5자 이상 적거나, 아래의 "생각나지 않아요 · 바로 원문 보기"를 눌러 주세요.';
      render();
      const again = document.getElementById('explain-input');
      if (again) again.focus();
      return;
    }
    s.error = '';
  }
  s.revealed = true;
  render();
}

function handleCreateDeck(form) {
  const titleInput = form.querySelector('[data-field="title"]');
  const textInput = form.querySelector('[data-field="text"]');
  const title = titleInput ? titleInput.value : ui.form.title;
  const text = textInput ? textInput.value : ui.form.text;
  ui.form = { title, text, error: '' };
  if (!text.trim()) {
    ui.form.error = '노트 내용을 붙여넣어 주세요. 강의 노트나 요약을 한 문장씩 적으면 됩니다.';
    render();
    focusField('text');
    return;
  }
  if (title.trim().length > 60) {
    ui.form.error = '제목은 60자 이내로 적어 주세요.';
    render();
    focusField('title');
    return;
  }
  const result = createDeck({ title, text, id: defaultId('deck'), now: new Date() });
  if (!result.ok) {
    ui.form.error = result.error;
    render();
    focusField('text');
    return;
  }
  state.decks.push(result.deck);
  saveState();
  ui.form = { title: '', text: '', error: '' };
  ui.formOpen = false;
  ui.session = null;
  ui.startDeckId = 'all';
  ui.view = 'today';
  render();
  window.scrollTo(0, 0);
  showToast(`카드 ${result.deck.cards.length}장을 만들었어요. 바로 복습해 보세요.`);
}

function downloadFile(filename, text) {
  try {
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  } catch {
    showToast('파일을 만들지 못했습니다. 브라우저 설정을 확인해 주세요.');
  }
}

function safeFileName(title) {
  const clean = String(title || '').replace(/[^0-9A-Za-z가-힣_-]+/g, '_').replace(/^_+|_+$/g, '');
  return (clean || 'cards').slice(0, 40);
}

function readFileText(file) {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

async function handleImportFile(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  if (file.size > 2000000) {
    ui.importError = '파일이 너무 큽니다. 2MB 이하의 JSON 파일을 선택해 주세요.';
    render();
    return;
  }
  let text = '';
  try {
    text = await readFileText(file);
  } catch {
    ui.importError = '파일을 읽지 못했습니다. 다시 시도해 주세요.';
    render();
    return;
  }
  const parsed = parseImport(text, todayStr());
  if (!parsed.ok) {
    ui.importError = parsed.error;
    render();
    return;
  }
  const merged = mergeImport(state, parsed);
  state = { decks: merged.decks, history: merged.history };
  ui.importError = '';
  ui.formOpen = false;
  saveState();
  render();
  showToast(merged.remapped
    ? `카드 묶음 ${merged.addedDecks}개를 가져왔어요. 겹치는 묶음 ${merged.remapped}개는 새 묶음으로 추가했습니다.`
    : `카드 묶음 ${merged.addedDecks}개를 가져왔어요.`);
}

document.addEventListener('click', (event) => {
  const target = event.target instanceof Element ? event.target : null;
  const btn = target ? target.closest('[data-action]') : null;
  if (!btn) return;
  const action = btn.dataset.action;
  const deckId = btn.dataset.deckId || '';

  if (action === 'nav') {
    const view = btn.dataset.view;
    if (!['today', 'decks', 'stats'].includes(view)) return;
    ui.view = view;
    ui.confirmDeleteId = null;
    ui.confirmReset = false;
    render();
    window.scrollTo(0, 0);
  } else if (action === 'toggle-form') {
    ui.formOpen = !ui.formOpen;
    ui.form.error = '';
    render();
    if (ui.formOpen) focusField('text');
  } else if (action === 'fill-example') {
    ui.form.title = EXAMPLE_NOTE.title;
    ui.form.text = EXAMPLE_NOTE.text;
    ui.form.error = '';
    render();
    focusField('text');
  } else if (action === 'start-session') {
    startSession(currentScope(), ui.startMode, 'due');
  } else if (action === 'start-all') {
    startSession(currentScope(), ui.startMode, 'all');
  } else if (action === 'start-deck') {
    startSession(deckId, btn.dataset.mode, 'due');
  } else if (action === 'start-deck-all') {
    startSession(deckId, btn.dataset.mode || 'recall', 'all');
  } else if (action === 'reveal') {
    handleReveal();
  } else if (action === 'reveal-skip') {
    if (ui.session && !ui.session.revealed) {
      ui.session.error = '';
      ui.session.revealed = true;
      render();
    }
  } else if (action === 'rate') {
    handleRate(btn.dataset.rating);
  } else if (action === 'quit-session') {
    const hadDone = ui.session && ui.session.done > 0;
    ui.session = null;
    render();
    showToast(hadDone ? '복습을 멈췄어요. 채점한 카드는 저장되어 있습니다.' : '복습을 멈췄어요.');
  } else if (action === 'close-session') {
    ui.session = null;
    render();
    window.scrollTo(0, 0);
  } else if (action === 'ask-delete') {
    ui.confirmDeleteId = deckId;
    render();
  } else if (action === 'cancel-delete') {
    ui.confirmDeleteId = null;
    render();
  } else if (action === 'delete-deck') {
    const deck = state.decks.find((d) => d.id === deckId);
    if (!deck) return;
    state.decks = state.decks.filter((d) => d.id !== deckId);
    ui.confirmDeleteId = null;
    if (ui.session) ui.session = null;
    if (ui.printDeckId === deckId) ui.printDeckId = null;
    if (ui.startDeckId === deckId) ui.startDeckId = 'all';
    saveState();
    render();
    showToast(`‘${deck.title}’ 묶음을 삭제했어요.`);
  } else if (action === 'export-deck') {
    const deck = state.decks.find((d) => d.id === deckId);
    if (!deck) return;
    const data = exportState({ decks: [deck], history: state.history.filter((h) => h.deckId === deck.id) });
    downloadFile(`${safeFileName(deck.title)}.json`, data);
    showToast(`‘${deck.title}’ 묶음을 JSON 파일로 내보냈어요.`);
  } else if (action === 'export-all') {
    downloadFile(`되새김-코치-전체-${todayStr()}.json`, exportState(state));
    showToast('전체 카드 묶음과 기록을 JSON 파일로 내보냈어요.');
  } else if (action === 'open-print') {
    if (!state.decks.some((d) => d.id === deckId)) return;
    ui.printDeckId = deckId;
    ui.view = 'print';
    render();
    window.scrollTo(0, 0);
  } else if (action === 'close-print') {
    ui.view = 'decks';
    render();
  } else if (action === 'print-sheet') {
    try {
      window.print();
    } catch {
      showToast('이 브라우저에서는 인쇄 창을 열 수 없습니다.');
    }
  } else if (action === 'ask-reset') {
    ui.confirmReset = true;
    render();
  } else if (action === 'cancel-reset') {
    ui.confirmReset = false;
    render();
  } else if (action === 'reset-data') {
    state = emptyState();
    ui.session = null;
    ui.form = { title: '', text: '', error: '' };
    ui.formOpen = false;
    ui.importError = '';
    ui.confirmReset = false;
    ui.printDeckId = null;
    ui.startDeckId = 'all';
    ui.startMode = 'recall';
    saveState();
    render();
    showToast('모든 데이터를 지웠습니다.');
  }
});

document.addEventListener('submit', (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const form = target.closest('[data-form="create-deck"]');
  if (!form) return;
  event.preventDefault();
  handleCreateDeck(form);
});

document.addEventListener('input', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const field = target.dataset.field;
  if (field === 'title' || field === 'text') {
    if (target.closest('[data-form="create-deck"]')) ui.form[field] = target.value;
  } else if (field === 'explanation' && ui.session) {
    ui.session.explanation = target.value;
    if (ui.session.error && target.value.trim().length >= 5) {
      ui.session.error = '';
      target.setAttribute('aria-invalid', 'false');
      const err = target.parentElement ? target.parentElement.querySelector('.error-plain') : null;
      if (err) err.remove();
    }
  }
});

document.addEventListener('change', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.matches('[data-action="import-file"]')) {
    handleImportFile(target).catch(() => {
      ui.importError = '파일을 가져오는 중 문제가 생겼습니다. 다시 시도해 주세요.';
      render();
    });
  } else if (target.matches('[data-action="deck-scope"]')) {
    ui.startDeckId = target.value || 'all';
    render();
  } else if (target.matches('[data-field="mode"]')) {
    ui.startMode = target.value === 'teach' ? 'teach' : 'recall';
  }
});

render();
