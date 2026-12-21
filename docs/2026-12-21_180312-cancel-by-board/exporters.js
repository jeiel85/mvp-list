import { CYCLE_LABELS, formatWon, formatLead } from './logic.js';

export function icsEscapeText(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

export function formatUtcStamp(input) {
  const date = input instanceof Date ? input : new Date(input);
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${date.getUTCFullYear()}${p(date.getUTCMonth() + 1)}${p(date.getUTCDate())}T${p(date.getUTCHours())}${p(date.getUTCMinutes())}${p(date.getUTCSeconds())}Z`;
}

export function formatIcsDuration(minutes) {
  const m = Math.max(0, Math.round(Number(minutes) || 0));
  if (m === 0) return 'PT0M';
  const days = Math.floor(m / 1440);
  const hours = Math.floor((m % 1440) / 60);
  const mins = m % 60;
  let out = 'P';
  if (days > 0) out += `${days}D`;
  if (hours > 0 || mins > 0) {
    out += 'T';
    if (hours > 0) out += `${hours}H`;
    if (mins > 0) out += `${mins}M`;
  }
  return out;
}

export function foldIcsLine(line) {
  const enc = new TextEncoder();
  const parts = [];
  let cur = '';
  let bytes = 0;
  for (const ch of String(line)) {
    const size = enc.encode(ch).length;
    const limit = parts.length === 0 ? 75 : 74;
    if (cur !== '' && bytes + size > limit) {
      parts.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += size;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

export function buildICS(items = [], { now = new Date() } = {}) {
  const stamp = formatUtcStamp(now);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//해지 마감판//구독 결제 알림//KO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:해지 마감판 - 구독 결제일',
  ];
  for (const it of items) {
    if (!it || it.status === 'cancelled') continue;
    const start = new Date(it.chargeAt);
    if (Number.isNaN(start.getTime())) continue;
    const end = new Date(start.getTime() + 30 * 60000);
    const checklist = Array.isArray(it.checklist) ? it.checklist : [];
    const desc = [`${CYCLE_LABELS[it.cycle] || '구독'} · ${formatWon(it.price)}`];
    for (const c of checklist) {
      const entry = typeof c === 'string' ? { text: c, done: false } : c;
      if (entry && entry.text) desc.push(`${entry.done ? '[완료]' : '[ ]'} ${entry.text}`);
    }
    if (it.email) desc.push(`계정 이메일: ${it.email}`);
    if (it.cancelUrl) desc.push(`해지 페이지: ${it.cancelUrl}`);
    const lead = Math.max(0, Number(it.leadMinutes) || 0);
    const uid = String(it.id || 'item').replace(/[^A-Za-z0-9_.-]/g, '_');
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${uid}@cancel-by-board.local`);
    lines.push(`DTSTAMP:${stamp}`);
    lines.push(`DTSTART:${formatUtcStamp(start)}`);
    lines.push(`DTEND:${formatUtcStamp(end)}`);
    lines.push(`SUMMARY:${icsEscapeText(`결제 예정: ${it.name} (${formatWon(it.price)})`)}`);
    lines.push(`DESCRIPTION:${icsEscapeText(desc.join('\n'))}`);
    if (it.cancelUrl && /^https?:\/\//i.test(it.cancelUrl)) lines.push(`URL:${it.cancelUrl}`);
    lines.push('BEGIN:VALARM');
    lines.push('ACTION:DISPLAY');
    lines.push(`TRIGGER:-${formatIcsDuration(lead)}`);
    lines.push(`DESCRIPTION:${icsEscapeText(`${it.name} 결제 ${formatLead(lead)} 알림`)}`);
    lines.push('END:VALARM');
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}

export function buildCancellationText(fields = {}) {
  const service = String(fields.serviceName ?? '').trim() || '(서비스 이름)';
  const email = String(fields.email ?? '').trim() || '(가입한 이메일)';
  const requestDate = String(fields.dateText ?? '').trim() || '(요청일)';
  const chargeDate = String(fields.chargeDateText ?? '').trim() || '(결제 예정일)';
  const plan = String(fields.planText ?? '').trim() || '구독';
  const price = String(fields.priceText ?? '').trim() || '(결제 예정 금액)';
  const account = String(fields.account ?? '').trim();
  const extra = String(fields.extra ?? '').trim();
  const lines = [
    `제목: [${service}] 구독 해지 요청`,
    '',
    `${service} 고객지원팀 담당자님, 안녕하세요.`,
    '',
    '아래 계정에서 이용 중인 구독(무료체험 포함)을 지금 해지해 주세요.',
    '',
    `- 서비스: ${service}`,
    `- 요금제: ${plan}`,
  ];
  if (account) lines.push(`- 계정/아이디: ${account}`);
  lines.push(`- 계정 이메일: ${email}`);
  lines.push(`- 요청일: ${requestDate}`);
  lines.push(`- 결제 예정일: ${chargeDate}`);
  lines.push(`- 결제 예정 금액: ${price}`);
  if (extra) lines.push(`- 추가 요청: ${extra}`);
  lines.push(
    '',
    '해지가 접수되면 확인 메일을 보내 주시고, 해지 처리된 날짜와 이후 추가 결제가 없다는 점을 함께 안내해 주세요.',
    '아직 결제가 진행되지 않았다면 이번 결제(갱신)를 취소해 주시고, 이미 결제되었다면 전액 환불을 요청드립니다.',
    '무료체험이 자동으로 유료 구독으로 전환되지 않도록 확실히 처리해 주세요.',
    '',
    '감사합니다.',
    '',
    '[내 이름]',
  );
  return lines.join('\n');
}
