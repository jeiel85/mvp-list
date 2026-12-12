// Pure markup builders. They return strings so the DOM wiring stays small and
// the shapes can be reused without a framework.
import {
  formatClock, formatDateKo, formatDuration, bestWindowLabel, scoreGrade, toIsoDate,
} from './logic.js';

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

const samePlace = (a, b) => a && b
  && Math.abs(a.lat - b.lat) < 1e-6 && Math.abs(a.lon - b.lon) < 1e-6;

export function quickMarkup(quick, current) {
  return quick.map((loc) => {
    const active = samePlace(loc, current);
    return `<button type="button" class="chip" data-quick="${escapeHtml(loc.name)}"
      aria-pressed="${active}">${escapeHtml(loc.name)}</button>`;
  }).join('');
}

export function savedMarkup(locations, current) {
  if (!locations.length) {
    return `<li class="empty">아직 저장한 관측지가 없습니다. 위에서 이름과 좌표를 입력해 저장하거나, 내 위치를 사용해 보세요.</li>`;
  }
  return locations.map((loc) => {
    const active = samePlace(loc, current);
    return `<li class="saved-item">
      <button type="button" class="saved-pick" data-id="${escapeHtml(loc.id)}"
        aria-pressed="${active}">
        <strong>${escapeHtml(loc.name)}</strong>
        <small>위도 ${loc.lat} · 경도 ${loc.lon}${active ? ' · 선택됨' : ''}</small>
      </button>
      <button type="button" class="saved-del" data-del="${escapeHtml(loc.id)}"
        aria-label="${escapeHtml(loc.name)} 관측지 삭제">삭제</button>
    </li>`;
  }).join('');
}

export function timelineMarkup(info) {
  const W = 600;
  const x0 = 12;
  const x1 = 588;
  const span = Math.max(1e-9, info.endJd - info.startJd);
  const X = (jd) => x0 + ((jd - info.startJd) / span) * (x1 - x0);
  const parts = [
    `<title id="timeline-title">${escapeHtml(formatDateKo(info.date.y, info.date.m, info.date.d))} 밤하늘 타임라인</title>`,
    `<desc id="timeline-desc">${escapeHtml(timelineDescription(info))}</desc>`,
    `<rect x="0" y="0" width="${W}" height="100" fill="#070c1c" rx="8"></rect>`,
  ];

  for (const seg of info.segments) {
    const x = X(seg.startJd);
    const w = Math.max(0.8, X(seg.endJd) - x);
    parts.push(`<rect class="seg seg-${seg.kind}" x="${x.toFixed(2)}" y="10"
      width="${w.toFixed(2)}" height="44"></rect>`);
  }

  for (const moonSeg of moonSegments(info)) {
    const x = X(moonSeg.startJd);
    const w = Math.max(0.8, X(moonSeg.endJd) - x);
    parts.push(`<rect class="moonbar" x="${x.toFixed(2)}" y="60"
      width="${w.toFixed(2)}" height="6" rx="3"
      opacity="${(0.35 + info.moonIllum * 0.55).toFixed(2)}"></rect>`);
  }

  for (const jd of [info.duskJd, info.dawnJd]) {
    if (jd == null) continue;
    const x = X(jd);
    parts.push(`<line class="mark-line" x1="${x.toFixed(2)}" y1="8" x2="${x.toFixed(2)}" y2="56"></line>`);
  }

  parts.push(`<text class="axis" x="${x0}" y="86">${escapeHtml(formatClock(info.startJd, info.tzMin))}</text>`);
  parts.push(`<text class="axis" x="${W / 2}" y="86" text-anchor="middle">${escapeHtml(formatDuration(info.darkHours))} 어둠</text>`);
  parts.push(`<text class="axis" x="${x1}" y="86" text-anchor="end">${escapeHtml(formatClock(info.endJd, info.tzMin))}</text>`);
  parts.push(`<text class="axis" x="${x0}" y="70" opacity="0.75">달</text>`);
  return parts.join('');
}

function moonSegments(info) {
  const out = [];
  let current = null;
  for (const s of info.samples) {
    if (s.moonAlt > 0) {
      if (!current) current = { startJd: s.jd, endJd: s.jd };
      else current.endJd = s.jd;
    } else if (current) {
      out.push(current);
      current = null;
    }
  }
  if (current) out.push(current);
  return out;
}

function timelineDescription(info) {
  const bits = [];
  if (info.sunsetJd != null) bits.push(`일몰 ${formatClock(info.sunsetJd, info.tzMin)}`);
  if (info.duskJd != null) bits.push(`천문 박명 종료 ${formatClock(info.duskJd, info.tzMin)}`);
  bits.push(`달 조명 ${Math.round(info.moonIllum * 100)}퍼센트`);
  if (info.best) bits.push(`추천 관측창 ${bestWindowLabel(info)}`);
  if (info.sunriseJd != null) bits.push(`일출 ${formatClock(info.sunriseJd, info.tzMin)}`);
  return bits.join(', ');
}

export function statMarkup(info) {
  const stats = [
    ['일몰', formatClock(info.sunsetJd, info.tzMin)],
    ['천문 박명 종료', formatClock(info.duskJd, info.tzMin)],
    ['일출', formatClock(info.sunriseJd, info.tzMin)],
    ['어두운 시간', formatDuration(info.darkHours)],
    ['월출', formatClock(info.moonriseJd, info.tzMin)],
    ['월몰', formatClock(info.moonsetJd, info.tzMin)],
    ['달 조명', `${Math.round(info.moonIllum * 100)}%`],
    ['달 위상', info.moonPhase],
  ];
  return stats.map(([label, value]) => `<div class="stat"><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('');
}

export function planSubtitle(info) {
  if (!info.best) return '천문 박명이 끝나는 어두운 창이 없습니다.';
  const duration = formatDuration((info.best.endJd - info.best.startJd) * 24);
  return info.bestMoonFree ? `${duration} · 달빛 없는 구간` : `${duration} · 달빛이 일부 있는 구간`;
}

export function outlookMarkup(nights, selected) {
  if (!nights.length) return `<li class="empty">전망을 계산하지 못했습니다.</li>`;
  return nights.map((n) => {
    const active = n.date.y === selected.y && n.date.m === selected.m && n.date.d === selected.d;
    const grade = scoreGrade(n.score);
    const label = formatDateKo(n.date.y, n.date.m, n.date.d);
    const windowText = n.hasDark && n.best
      ? bestWindowLabel(n)
      : '완전한 어둠 없음';
    const iso = toIsoDate(n.date.y, n.date.m, n.date.d);
    return `<li class="outlook-item">
      <button type="button" class="outlook-btn" data-date="${iso}"
        aria-pressed="${active}" aria-label="${escapeHtml(label)} ${n.score}점 ${grade.label}, ${escapeHtml(windowText)}">
        <span class="outlook-date">${escapeHtml(label)}</span>
        <span class="outlook-score">${n.score}점 · ${escapeHtml(grade.label)}</span>
        <span class="outlook-window">${escapeHtml(windowText)}</span>
        <span class="outlook-bar" aria-hidden="true"><span style="width:${n.score}%"></span></span>
      </button>
    </li>`;
  }).join('');
}
