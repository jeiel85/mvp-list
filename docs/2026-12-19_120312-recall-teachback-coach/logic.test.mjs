import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLANK, RATINGS, todayStr, addDays, diffDays, splitSentences, pickKeyTerm, makeCloze,
  buildCards, createDeck, getDueCards, nextDueDate, scheduleCard, intervalLabel,
  computeStreak, dailyCounts, ratingCounts, validateImport, parseImport, exportState,
  mergeImport, formatDateKo, isNewCard, findCard,
} from './logic.js';

const TODAY = '2026-12-19';
const NOW = new Date(2026, 11, 19, 9, 30, 0);

const SAMPLE = [
  '인지심리학은 사람이 정보를 어떻게 저장하고 꺼내 쓰는지 연구하는 학문이다.',
  '작업기억은 현재 동시에 다룰 수 있는 정보의 양이 매우 제한적이다.',
  '장기기억은 반복적인 인출 연습을 통해 더 오래 유지된다.',
].join('\n');

test('todayStr / addDays / diffDays handle month and year boundaries', () => {
  assert.equal(todayStr(NOW), '2026-12-19');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
  assert.equal(diffDays('2026-12-17', '2026-12-19'), 2);
  assert.equal(diffDays('2026-12-19', '2026-12-17'), -2);
});

test('splitSentences splits lines, bullets and terminal punctuation', () => {
  const text = [
    '- 첫 번째 문장입니다. 두 번째 문장입니다!',
    '3) 세 번째 문장입니다?',
    '',
    '   ',
    '짧음',
    '마지막 문장입니다.',
  ].join('\n');
  assert.deepEqual(splitSentences(text), [
    '첫 번째 문장입니다.',
    '두 번째 문장입니다!',
    '세 번째 문장입니다?',
    '마지막 문장입니다.',
  ]);
  assert.deepEqual(splitSentences(''), []);
  assert.deepEqual(splitSentences(null), []);
});

test('splitSentences keeps decimal numbers and joins repeated spaces', () => {
  const result = splitSentences('물의   끓는점은   100.5도이다. 상온은 25도이다.');
  assert.equal(result.length, 2);
  assert.equal(result[0], '물의 끓는점은 100.5도이다.');
});

test('pickKeyTerm strips Korean particles and skips stopwords', () => {
  assert.equal(pickKeyTerm('광합성은 식물이 빛 에너지를 이용해 양분을 만드는 과정이다.').term, '광합성');
  assert.equal(pickKeyTerm('작업기억은 현재 동시에 다룰 수 있는 정보의 양이 매우 제한적이다.').term, '작업기억');
  assert.equal(pickKeyTerm('The mitochondria is the powerhouse of the cell.').term, 'mitochondria');
  assert.equal(pickKeyTerm('the and of to'), null);
  assert.equal(pickKeyTerm('123 456.'), null);
});

test('makeCloze hides every occurrence of the term', () => {
  assert.equal(
    makeCloze('광합성은 식물이 빛으로 광합성을 하는 과정이다.', '광합성'),
    `${BLANK}은 식물이 빛으로 ${BLANK}을 하는 과정이다.`,
  );
  assert.equal(
    makeCloze('Photosynthesis uses light; photosynthesis makes sugar.', 'photosynthesis'),
    `${BLANK} uses light; ${BLANK} makes sugar.`,
  );
  assert.equal(makeCloze('blankless sentence', 'missing'), 'blankless sentence');
});

test('buildCards turns sentences into recall cards and skips unusable lines', () => {
  const text = `${SAMPLE}\n\nthe and of to\n${SAMPLE.split('\n')[0]}\nㅋㅋㅋ`;
  const cards = buildCards(text, { idPrefix: 'd1', today: TODAY, nowIso: NOW.toISOString() });
  assert.equal(cards.length, 3);
  assert.equal(cards[0].id, 'd1-c1');
  assert.equal(cards[0].answer, '인지심리학');
  assert.equal(cards[0].prompt, `${BLANK}은 사람이 정보를 어떻게 저장하고 꺼내 쓰는지 연구하는 학문이다.`);
  assert.ok(!cards[0].prompt.includes('인지심리학'));
  assert.ok(cards[0].source.startsWith('인지심리학은'));
  assert.equal(cards[0].due, TODAY);
  assert.equal(cards[0].interval, 0);
  assert.equal(isNewCard(cards[0]), true);
  assert.equal(new Set(cards.map((c) => c.id)).size, 3);
});

test('buildCards caps very long notes', () => {
  const lines = Array.from({ length: 140 }, (_, i) => `개념${i}은 중요한 학습 주제입니다.`);
  const cards = buildCards(lines.join('\n'), { idPrefix: 'x', today: TODAY });
  assert.equal(cards.length, 100);
});

test('createDeck validates empty notes and falls back for a blank title', () => {
  const bad = createDeck({ title: '제목', text: '   ', id: 'd1', now: NOW });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /문장/);

  const noTerms = createDeck({ title: '제목', text: 'the and of to', id: 'd1', now: NOW });
  assert.equal(noTerms.ok, false);

  const good = createDeck({ title: '   ', text: SAMPLE, id: 'd1', now: NOW });
  assert.equal(good.ok, true);
  assert.equal(good.deck.id, 'd1');
  assert.equal(good.deck.title, `오늘의 노트 ${TODAY}`);
  assert.equal(good.deck.cards.length, 3);
  assert.equal(good.deck.createdAt, NOW.toISOString());

  const titled = createDeck({ title: '  생물 3장  ', text: SAMPLE, id: 'd2', now: NOW });
  assert.equal(titled.deck.title, '생물 3장');
});

test('getDueCards returns due and new cards sorted by due date', () => {
  const cards = [
    { id: 'a', due: '2026-12-20' },
    { id: 'b', due: '2026-12-18' },
    { id: 'c', due: '2026-12-19' },
    { id: 'd', due: undefined },
    { id: 'e', due: '2026-12-17' },
  ];
  assert.deepEqual(getDueCards(cards, TODAY).map((c) => c.id), ['e', 'b', 'c', 'd']);
  assert.deepEqual(getDueCards([], TODAY), []);
  assert.equal(nextDueDate(cards, TODAY), '2026-12-20');
  assert.equal(nextDueDate([{ due: '2026-12-18' }], TODAY), null);
});

const baseCard = { id: 'c1', prompt: 'p', answer: 'a', source: 's', interval: 0, reps: 0, lapses: 0, due: TODAY };

test('scheduleCard again resets the card to today and counts a lapse', () => {
  const reviewed = { ...baseCard, interval: 12, reps: 4, lapses: 1 };
  const next = scheduleCard(reviewed, 'again', TODAY);
  assert.equal(next.interval, 0);
  assert.equal(next.reps, 0);
  assert.equal(next.lapses, 2);
  assert.equal(next.due, TODAY);
  assert.equal(next.lastRating, 'again');
  assert.equal(next.lastReviewedAt, TODAY);
  assert.equal(isNewCard(next), false);
  assert.equal(reviewed.interval, 12, 'does not mutate the input card');
});

test('scheduleCard hard grows slowly and never goes below one day', () => {
  const fresh = scheduleCard(baseCard, 'hard', TODAY);
  assert.equal(fresh.interval, 1);
  assert.equal(fresh.due, '2026-12-20');
  assert.equal(fresh.reps, 1);
  const grown = scheduleCard({ ...baseCard, interval: 10, reps: 3 }, 'hard', TODAY);
  assert.equal(grown.interval, 12);
  assert.equal(grown.reps, 4);
  assert.equal(grown.lapses, 0);
});

test('scheduleCard good and easy follow expanding intervals', () => {
  const good1 = scheduleCard(baseCard, 'good', TODAY);
  assert.equal(good1.interval, 1);
  const good2 = scheduleCard(good1, 'good', TODAY);
  assert.equal(good2.interval, 2);
  const good3 = scheduleCard(good2, 'good', TODAY);
  assert.equal(good3.interval, 4);
  assert.equal(good3.due, '2026-12-23');

  const easy1 = scheduleCard(baseCard, 'easy', TODAY);
  assert.equal(easy1.interval, 4);
  assert.equal(easy1.due, '2026-12-23');
  const easy2 = scheduleCard(easy1, 'easy', TODAY);
  assert.equal(easy2.interval, 12);
  assert.equal(easy2.reps, 2);
});

test('scheduleCard rejects unknown ratings and intervalLabel prints Korean labels', () => {
  assert.throws(() => scheduleCard(baseCard, 'perfect', TODAY), /알 수 없는 평가/);
  assert.equal(intervalLabel(baseCard, 'again', TODAY), '오늘 다시');
  assert.equal(intervalLabel(baseCard, 'good', TODAY), '1일 후');
  assert.equal(intervalLabel(baseCard, 'easy', TODAY), '4일 후');
  assert.deepEqual(RATINGS, ['again', 'hard', 'good', 'easy']);
});

test('computeStreak handles today, yesterday grace, gaps and best streak', () => {
  const h = (...dates) => dates.map((date) => ({ date, rating: 'good' }));
  assert.deepEqual(computeStreak([], TODAY), { current: 0, best: 0, activeDays: 0, reviewedToday: false });
  assert.deepEqual(
    computeStreak(h('2026-12-17', '2026-12-18', '2026-12-19'), TODAY),
    { current: 3, best: 3, activeDays: 3, reviewedToday: true },
  );
  assert.deepEqual(
    computeStreak(h('2026-12-17', '2026-12-18'), TODAY),
    { current: 2, best: 2, activeDays: 2, reviewedToday: false },
  );
  assert.deepEqual(
    computeStreak(h('2026-12-15', '2026-12-16', '2026-12-18', '2026-12-19'), TODAY),
    { current: 2, best: 2, activeDays: 4, reviewedToday: true },
  );
  assert.deepEqual(
    computeStreak(h('2026-12-10', '2026-12-11', '2026-12-12', '2026-12-18', '2026-12-19', 'bad-date'), TODAY),
    { current: 2, best: 3, activeDays: 5, reviewedToday: true },
  );
  const future = computeStreak(h('2026-12-20'), TODAY);
  assert.equal(future.current, 0);
  assert.equal(future.reviewedToday, false);
});

test('dailyCounts and ratingCounts summarize history', () => {
  const history = [
    { date: '2026-12-13', rating: 'again' },
    { date: '2026-12-18', rating: 'good' },
    { date: '2026-12-19', rating: 'good' },
    { date: '2026-12-19', rating: 'easy' },
    { date: '2026-12-19', rating: 'bogus' },
    { date: '2026-12-01', rating: 'hard' },
  ];
  const counts = dailyCounts(history, TODAY, 7);
  assert.equal(counts.length, 7);
  assert.equal(counts[0].date, '2026-12-13');
  assert.equal(counts[0].count, 1);
  assert.equal(counts[5].count, 1);
  assert.equal(counts[6].count, 3);
  assert.deepEqual(ratingCounts(history), { again: 1, hard: 1, good: 2, easy: 1 });
});

test('validateImport accepts exported state and rejects malformed input', () => {
  const created = createDeck({ title: '생물', text: SAMPLE, id: 'd1', now: NOW }).deck;
  const history = [{
    date: TODAY, at: NOW.toISOString(), deckId: 'd1', cardId: 'd1-c1', rating: 'good',
    mode: 'teach', answer: '인지심리학', prompt: 'p', explanation: '내 설명',
  }];
  const json = exportState({ decks: [created], history }, NOW.toISOString());
  const parsed = parseImport(json, TODAY, NOW.toISOString());
  assert.equal(parsed.ok, true);
  assert.equal(parsed.decks.length, 1);
  assert.equal(parsed.decks[0].title, '생물');
  assert.equal(parsed.decks[0].cards.length, 3);
  assert.equal(parsed.history.length, 1);
  assert.equal(parsed.history[0].mode, 'teach');

  assert.equal(parseImport('{not json', TODAY).ok, false);
  assert.match(parseImport('{not json', TODAY).error, /JSON/);
  assert.equal(parseImport('[]', TODAY).ok, false);
  assert.equal(parseImport('{"decks":"nope"}', TODAY).ok, false);
  assert.equal(validateImport(null, TODAY).ok, false);
  assert.equal(validateImport({ decks: [{ title: '빈 묶음', cards: [] }] }, TODAY).ok, false);
  assert.equal(validateImport({ decks: [{ cards: [{ prompt: 'p' }] }] }, TODAY).ok, false);
});

test('validateImport sanitizes cards, history and bare deck arrays', () => {
  const data = [{
    id: 'raw',
    title: '  가져온 노트  ',
    cards: [
      { prompt: '빈칸은 _____이다.', answer: '개념', due: 'not-a-date', interval: -5, reps: 'x', lapses: 2, lastRating: 'weird' },
      { prompt: '', answer: '없음' },
      null,
    ],
  }];
  const res = validateImport(data, TODAY, NOW.toISOString());
  assert.equal(res.ok, true);
  assert.equal(res.decks[0].title, '가져온 노트');
  assert.equal(res.decks[0].cards.length, 1);
  const card = res.decks[0].cards[0];
  assert.equal(card.due, TODAY);
  assert.equal(card.interval, 0);
  assert.equal(card.reps, 0);
  assert.equal(card.lapses, 2);
  assert.equal(card.lastRating, null);
  assert.equal(card.id, 'raw-c1');
  assert.equal(card.source, '빈칸은 _____이다.');
});

test('mergeImport remaps colliding decks and their cards and history', () => {
  const imported = {
    decks: [{
      id: 'd1', title: '겹치는 묶음', createdAt: NOW.toISOString(), sourceText: '',
      cards: [{ id: 'd1-c1', prompt: 'p', answer: 'a', source: 's', due: TODAY, interval: 0, reps: 0, lapses: 0 }],
    }, {
      id: 'd9', title: '새 묶음', createdAt: NOW.toISOString(), sourceText: '',
      cards: [{ id: 'd9-c1', prompt: 'p2', answer: 'a2', source: 's2', due: TODAY, interval: 0, reps: 0, lapses: 0 }],
    }],
    history: [{ date: TODAY, rating: 'good', deckId: 'd1', cardId: 'd1-c1' }],
  };
  const state = { decks: [{ id: 'd1', title: '기존', cards: [] }], history: [] };
  const merged = mergeImport(state, imported, () => 'd-new');
  assert.equal(merged.addedDecks, 2);
  assert.equal(merged.remapped, 1);
  assert.deepEqual(merged.decks.map((d) => d.id), ['d1', 'd-new', 'd9']);
  assert.equal(merged.decks[1].cards[0].id, 'd-new-c1');
  assert.equal(merged.history[0].deckId, 'd-new');
  assert.equal(merged.history.length, 1);
  assert.equal(state.decks.length, 1, 'does not mutate existing state');
});

test('findCard locates a card and its deck by id', () => {
  const decks = [
    { id: 'd1', cards: [{ id: 'd1-c1' }, { id: 'd1-c2' }] },
    { id: 'd2', cards: [{ id: 'd2-c1' }] },
  ];
  assert.deepEqual(findCard(decks, 'd2-c1'), { deck: decks[1], card: decks[1].cards[0] });
  assert.equal(findCard(decks, 'missing'), null);
  assert.equal(findCard([], 'x'), null);
});

test('formatDateKo formats valid dates and ignores invalid ones', () => {
  assert.equal(formatDateKo('2026-12-19'), '2026년 12월 19일');
  assert.equal(formatDateKo('nope'), '');
});
