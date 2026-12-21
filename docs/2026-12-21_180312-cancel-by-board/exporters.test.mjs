import test from 'node:test';
import assert from 'node:assert/strict';
import { createItem, markCancelled } from './logic.js';
import {
  icsEscapeText,
  formatUtcStamp,
  formatIcsDuration,
  foldIcsLine,
  buildICS,
  buildCancellationText,
} from './exporters.js';

const NOW = new Date(2026, 11, 21, 12, 0, 0);

function item(overrides = {}, id = 'it_1') {
  return createItem(
    {
      name: '구름 노트',
      chargeAt: '2026-12-25T09:30',
      price: '9900',
      cycle: 'monthly',
      leadMinutes: '1440',
      email: 'me@example.com',
      cancelUrl: 'https://example.com/cancel',
      checklistText: '해지 페이지 찾기\n해지 요청 보내기',
      ...overrides,
    },
    { now: NOW, id },
  ).item;
}

function unfold(ics) {
  return ics.replace(/\r\n[ \t]/g, '');
}

test('icsEscapeText escapes backslash, newline, semicolon and comma', () => {
  assert.equal(icsEscapeText('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
  assert.equal(icsEscapeText(null), '');
});

test('formatUtcStamp and formatIcsDuration produce iCalendar values', () => {
  assert.equal(formatUtcStamp(new Date(Date.UTC(2026, 0, 2, 3, 4, 5))), '20260102T030405Z');
  assert.equal(formatIcsDuration(0), 'PT0M');
  assert.equal(formatIcsDuration(60), 'PT1H');
  assert.equal(formatIcsDuration(90), 'PT1H30M');
  assert.equal(formatIcsDuration(360), 'PT6H');
  assert.equal(formatIcsDuration(1440), 'P1D');
  assert.equal(formatIcsDuration(4320), 'P3D');
  assert.equal(formatIcsDuration(10080), 'P7D');
  assert.equal(formatIcsDuration(1500), 'P1DT1H');
  assert.equal(formatIcsDuration(-5), 'PT0M');
});

test('foldIcsLine keeps every folded line within 75 octets and survives unfolding', () => {
  const line = `DESCRIPTION:${'가나다라마바사아자차'.repeat(12)},end`;
  const folded = foldIcsLine(line);
  for (const part of folded.split('\r\n')) {
    assert.ok(new TextEncoder().encode(part).length <= 75, `line too long: ${part}`);
  }
  assert.ok(folded.includes('\r\n '));
  assert.equal(folded.replace(/\r\n /g, ''), line);
  assert.equal(foldIcsLine('SHORT:1'), 'SHORT:1');
});

test('buildICS emits a valid VCALENDAR with event, UTC times and reminder alarm', () => {
  const ics = buildICS([item()], { now: NOW });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(ics.includes('VERSION:2.0'));
  assert.ok(ics.includes('PRODID:'));
  const start = new Date(2026, 11, 25, 9, 30);
  assert.ok(ics.includes(`DTSTART:${formatUtcStamp(start)}`));
  assert.ok(ics.includes(`DTEND:${formatUtcStamp(new Date(start.getTime() + 30 * 60000))}`));
  assert.ok(ics.includes(`DTSTAMP:${formatUtcStamp(NOW)}`));
  assert.ok(unfold(ics).includes('SUMMARY:결제 예정: 구름 노트 (9\\,900원)'));
  assert.ok(ics.includes('BEGIN:VALARM'));
  assert.ok(ics.includes('ACTION:DISPLAY'));
  assert.ok(ics.includes('TRIGGER:-P1D'));
  assert.ok(unfold(ics).includes('DESCRIPTION:구름 노트 결제 1일 전 알림'));
  assert.ok(ics.includes('UID:it_1@cancel-by-board.local'));
  assert.ok(ics.includes('URL:https://example.com/cancel'));
  assert.ok(unfold(ics).includes('해지 페이지: https://example.com/cancel'));
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 1);
  assert.equal((ics.match(/BEGIN:VALARM/g) || []).length, 1);
});

test('buildICS uses the per-item lead time and excludes cancelled items', () => {
  const soon = item({ name: '음악', leadMinutes: '60', cancelUrl: '', chargeAt: '2026-12-22T08:00' }, 'it_2');
  const gone = markCancelled(item({ name: '해지한 것' }, 'it_3'), NOW);
  const ics = buildICS([soon, gone], { now: NOW });
  assert.ok(ics.includes('TRIGGER:-PT1H'));
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 1);
  assert.ok(!ics.includes('해지한 것'));
  assert.ok(!ics.includes('URL:'));
});

test('buildICS escapes special characters and folds long Korean lines', () => {
  const tricky = item({ name: '노트, 플러스; 특가\\할인', checklistText: '첫 번째 할 일입니다 정말로 길게 적어 봅니다\n두 번째' }, 'it_4');
  const ics = buildICS([tricky], { now: NOW });
  for (const line of ics.split('\r\n')) {
    assert.ok(new TextEncoder().encode(line).length <= 75, `line too long: ${line}`);
  }
  const flat = unfold(ics);
  assert.ok(flat.includes('SUMMARY:결제 예정: 노트\\, 플러스\\; 특가\\\\할인 (9\\,900원)'));
  assert.ok(flat.includes('[ ] 첫 번째 할 일입니다 정말로 길게 적어 봅니다\\n[ ] 두 번째'));
  assert.ok(flat.includes('계정 이메일: me@example.com'));
});

test('buildICS handles an empty list and skips invalid dates', () => {
  const ics = buildICS([], { now: NOW });
  assert.ok(ics.includes('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('END:VCALENDAR'));
  assert.ok(!ics.includes('BEGIN:VEVENT'));
  const broken = buildICS([{ id: 'x', name: '깨짐', chargeAt: 'nope', status: 'active' }], { now: NOW });
  assert.ok(!broken.includes('BEGIN:VEVENT'));
});

test('buildCancellationText fills the editable placeholders into a ready-to-send message', () => {
  const text = buildCancellationText({
    serviceName: '구름 노트',
    email: 'me@example.com',
    dateText: '2026년 12월 21일',
    chargeDateText: '2026년 12월 25일 (금) 오전 9:30',
    planText: '매월 구독',
    priceText: '9,900원',
    account: 'gureum01',
    extra: '가입한 카드도 삭제해 주세요.',
  });
  assert.ok(text.includes('제목: [구름 노트] 구독 해지 요청'));
  assert.ok(text.includes('서비스: 구름 노트'));
  assert.ok(text.includes('요금제: 매월 구독'));
  assert.ok(text.includes('계정/아이디: gureum01'));
  assert.ok(text.includes('계정 이메일: me@example.com'));
  assert.ok(text.includes('요청일: 2026년 12월 21일'));
  assert.ok(text.includes('결제 예정일: 2026년 12월 25일 (금) 오전 9:30'));
  assert.ok(text.includes('결제 예정 금액: 9,900원'));
  assert.ok(text.includes('추가 요청: 가입한 카드도 삭제해 주세요.'));
  assert.ok(text.includes('환불'));
});

test('buildCancellationText keeps visible placeholders for missing fields', () => {
  const text = buildCancellationText({});
  assert.ok(text.includes('(서비스 이름)'));
  assert.ok(text.includes('(가입한 이메일)'));
  assert.ok(text.includes('(요청일)'));
  assert.ok(text.includes('(결제 예정일)'));
  assert.ok(!text.includes('계정/아이디'));
  assert.ok(!text.includes('추가 요청'));
});
