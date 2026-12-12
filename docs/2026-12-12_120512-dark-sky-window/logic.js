// Pure application logic: validation, saved-location handling and Korean
// formatting. Kept separate from the DOM so it can be tested with node:test.
import { jdToLocalParts } from './astro.js';

export const STORAGE_KEY = 'byeolbit.locations.v1';
export const WEEKDAYS_KO = ['일', '월', '화', '수', '목', '금', '토'];

export const QUICK_LOCATIONS = [
  { name: '서울 (도심 예시)', lat: 37.5665, lon: 126.978, quick: true },
  { name: '영월 (강원)', lat: 37.183, lon: 128.461, quick: true },
  { name: '영양 (경북)', lat: 36.666, lon: 129.113, quick: true },
];

export function validateLocation(input = {}) {
  const name = String(input.name ?? '').trim();
  const latRaw = String(input.lat ?? '').trim();
  const lonRaw = String(input.lon ?? '').trim();
  const errors = {};
  if (!name) errors.name = '관측지 이름을 입력해 주세요.';
  else if (name.length > 30) errors.name = '이름은 30자 이하로 입력해 주세요.';

  const lat = Number(latRaw);
  if (!latRaw) errors.lat = '위도를 입력해 주세요.';
  else if (!Number.isFinite(lat)) errors.lat = '위도는 숫자로 입력해 주세요.';
  else if (lat < -90 || lat > 90) errors.lat = '위도는 -90에서 90 사이여야 합니다.';

  const lon = Number(lonRaw);
  if (!lonRaw) errors.lon = '경도를 입력해 주세요.';
  else if (!Number.isFinite(lon)) errors.lon = '경도는 숫자로 입력해 주세요.';
  else if (lon < -180 || lon > 180) errors.lon = '경도는 -180에서 180 사이여야 합니다.';

  const ok = Object.keys(errors).length === 0;
  return {
    ok,
    errors,
    value: ok ? { name, lat: round4(lat), lon: round4(lon) } : null,
  };
}

export function round4(x) {
  return Math.round(x * 10000) / 10000;
}

export function makeLocation(name, lat, lon, id = null) {
  return {
    id: id || `loc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    lat: round4(lat),
    lon: round4(lon),
  };
}

export function safeParseLocations(raw) {
  if (!raw) return [];
  let data;
  try {
    data = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  return data.filter((loc) => (
    loc && typeof loc.name === 'string' && loc.name.trim().length > 0
    && Number.isFinite(Number(loc.lat)) && Number.isFinite(Number(loc.lon))
    && Number(loc.lat) >= -90 && Number(loc.lat) <= 90
    && Number(loc.lon) >= -180 && Number(loc.lon) <= 180
  )).slice(0, 20).map((loc) => ({
    id: typeof loc.id === 'string' ? loc.id : makeLocation(loc.name, Number(loc.lat), Number(loc.lon)).id,
    name: loc.name.trim().slice(0, 30),
    lat: round4(Number(loc.lat)),
    lon: round4(Number(loc.lon)),
  }));
}

export function upsertLocation(list, loc, max = 12) {
  const existing = list.find((item) => (
    Math.abs(item.lat - loc.lat) < 1e-6 && Math.abs(item.lon - loc.lon) < 1e-6
  ));
  if (existing) {
    return list.map((item) => (item.id === existing.id ? { ...item, name: loc.name } : item));
  }
  return [loc, ...list].slice(0, max);
}

export function removeLocation(list, id) {
  return list.filter((item) => item.id !== id);
}

export function parseIsoDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ''));
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() + 1 !== m || check.getUTCDate() !== d) return null;
  return { y, m, d };
}

export function toIsoDate(y, m, d) {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function addDays(y, m, d, delta) {
  const dt = new Date(Date.UTC(y, m - 1, d) + delta * 86400000);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

export function formatDateKo(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `${m}월 ${d}일 (${WEEKDAYS_KO[dt.getUTCDay()]})`;
}

export function formatClock(jd, tzMin) {
  if (jd == null || !Number.isFinite(jd)) return '—';
  const p = jdToLocalParts(jd, tzMin);
  return `${String(p.h).padStart(2, '0')}:${String(p.min).padStart(2, '0')}`;
}

export function formatDuration(hours) {
  const total = Math.max(0, Math.round(hours * 60));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}분`;
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`;
}

export function scoreGrade(score) {
  if (score >= 80) return { label: '최상', tone: 'great', hint: '달빛이 거의 없어 은하수 촬영에 좋습니다.' };
  if (score >= 60) return { label: '좋음', tone: 'good', hint: '관측과 촬영을 하기 좋은 밤입니다.' };
  if (score >= 40) return { label: '보통', tone: 'fair', hint: '달빛이 일부 방해하지만 볼만합니다.' };
  if (score >= 20) return { label: '아쉬움', tone: 'poor', hint: '밝은 달이 떠 있어 어두운 대상은 어렵습니다.' };
  return { label: '나쁨', tone: 'bad', hint: '천문 박명이 끝나지 않거나 달빛이 강합니다.' };
}

export function moonSummary(info) {
  const pct = Math.round(info.moonIllum * 100);
  if (!info.hasDark) return '천문 박명이 끝나는 시간이 없어 완전한 어둠이 없습니다.';
  if (info.moonsetJd && !info.moonriseJd) {
    return `달이 ${formatClock(info.moonsetJd, info.tzMin)}에 지며 이후 어두워집니다. 조명 ${pct}%.`;
  }
  if (info.moonriseJd && !info.moonsetJd) {
    return `달이 ${formatClock(info.moonriseJd, info.tzMin)}에 떠서 밤 후반을 밝힙니다. 조명 ${pct}%.`;
  }
  if (info.moonriseJd && info.moonsetJd) {
    return `달이 ${formatClock(info.moonriseJd, info.tzMin)}~${formatClock(info.moonsetJd, info.tzMin)} 사이에 떠 있습니다. 조명 ${pct}%.`;
  }
  if (info.moonUpDuringNight) return `달이 관측 시간 내내 떠 있습니다. 조명 ${pct}%.`;
  if (pct <= 3) return '달이 삭에 가까워 밤새 어둡습니다.';
  return `달이 관측 시간 동안 지평선 아래에 있습니다. 조명 ${pct}%.`;
}

export function bestWindowLabel(info) {
  if (!info.best) return '완전한 어두운 창이 없습니다.';
  const start = formatClock(info.best.startJd, info.tzMin);
  const end = formatClock(info.best.endJd, info.tzMin);
  return info.bestMoonFree ? `${start} ~ ${end}` : `${start} ~ ${end} (달빛 있음)`;
}

export function buildPlan(info, location, tzMin = info.tzMin) {
  const dateLabel = formatDateKo(info.date.y, info.date.m, info.date.d);
  const grade = scoreGrade(info.score);
  const lines = [
    `별빛 시간창 관측 계획`,
    `관측지: ${location.name} (위도 ${location.lat}, 경도 ${location.lon})`,
    `날짜: ${dateLabel}`,
    `종합 점수: ${info.score}/100 (${grade.label})`,
    '',
  ];
  if (info.sunsetJd != null) lines.push(`일몰: ${formatClock(info.sunsetJd, tzMin)}`);
  if (info.duskJd != null) lines.push(`천문 박명 종료: ${formatClock(info.duskJd, tzMin)}`);
  else lines.push('천문 박명 종료: 해당 없음 (완전한 어둠 없음)');
  if (info.dawnJd != null) lines.push(`천문 박명 시작: ${formatClock(info.dawnJd, tzMin)}`);
  if (info.sunriseJd != null) lines.push(`일출: ${formatClock(info.sunriseJd, tzMin)}`);
  lines.push(`달: ${info.moonPhase}, 조명 ${Math.round(info.moonIllum * 100)}%`);
  if (info.moonriseJd != null) lines.push(`월출: ${formatClock(info.moonriseJd, tzMin)}`);
  if (info.moonsetJd != null) lines.push(`월몰: ${formatClock(info.moonsetJd, tzMin)}`);
  lines.push(`어두운 시간: ${formatDuration(info.darkHours)}`);
  lines.push(`추천 관측창: ${bestWindowLabel(info)}`);
  lines.push('');
  lines.push(`메모: ${grade.hint}`);
  lines.push(`달 상태: ${moonSummary(info)}`);
  lines.push('시간은 기기 시간대 기준이며, 계산값은 근사치입니다.');
  lines.push('현장의 구름·광공해·지형은 반영되지 않습니다.');
  return lines.join('\n');
}

export function countSaved(list) {
  return Array.isArray(list) ? list.length : 0;
}
