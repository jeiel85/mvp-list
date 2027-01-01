export const COLORS = [
  { id: "indigo", value: "#4338ca", label: "남보라" },
  { id: "rose", value: "#be123c", label: "장미" },
  { id: "amber", value: "#b45309", label: "호박" },
  { id: "emerald", value: "#047857", label: "초록" },
  { id: "violet", value: "#7c3aed", label: "보라" },
  { id: "blue", value: "#0369a1", label: "파랑" },
];

export const VACATION_COLOR = "#475569";

export const HOLIDAY_PRESETS = [
  { id: "none", label: "없음 (주말만 제외)" },
  { id: "kr-2027", label: "대한민국 공휴일 (2027)" },
  { id: "kr-2027-yearend", label: "대한민국 공휴일 + 연말 휴무 (2027)" },
];

const KR_2027_HOLIDAYS = [
  ["2027-01-01", "신정"],
  ["2027-02-05", "설날 연휴"],
  ["2027-02-06", "설날"],
  ["2027-02-07", "설날 연휴"],
  ["2027-02-08", "대체공휴일"],
  ["2027-03-01", "삼일절"],
  ["2027-05-05", "어린이날"],
  ["2027-05-13", "부처님오신날"],
  ["2027-06-06", "현충일"],
  ["2027-08-15", "광복절"],
  ["2027-08-16", "대체공휴일"],
  ["2027-09-14", "추석 연휴"],
  ["2027-09-15", "추석"],
  ["2027-09-16", "추석 연휴"],
  ["2027-10-03", "개천절"],
  ["2027-10-04", "대체공휴일"],
  ["2027-10-09", "한글날"],
  ["2027-10-11", "대체공휴일"],
  ["2027-12-25", "성탄절"],
];

const YEAR_END_2027 = [
  ["2027-12-29", "연말 휴무"],
  ["2027-12-30", "연말 휴무"],
  ["2027-12-31", "연말 휴무"],
];

export function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year, month) {
  const table = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return table[month - 1];
}

export function daysInYear(year) {
  return isLeapYear(year) ? 366 : 365;
}

const pad2 = (n) => String(n).padStart(2, "0");

export function toISO(year, month, day) {
  return `${String(year).padStart(4, "0")}-${pad2(month)}-${pad2(day)}`;
}

export function parseISO(value) {
  if (typeof value !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

export function isoToUTC(value) {
  const p = parseISO(value);
  if (!p) return null;
  return Date.UTC(p.year, p.month - 1, p.day);
}

export function utcToISO(ms) {
  const d = new Date(ms);
  return toISO(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function addDaysISO(value, delta) {
  const ms = isoToUTC(value);
  if (ms === null || !Number.isFinite(delta)) return null;
  return utcToISO(ms + Math.round(delta) * 86400000);
}

export function weekdayOfISO(value) {
  const ms = isoToUTC(value);
  return ms === null ? null : new Date(ms).getUTCDay();
}

export function dayIndexInYear(value, year) {
  const ms = isoToUTC(value);
  if (ms === null) return null;
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year, 11, 31);
  if (ms < start || ms > end) return null;
  return Math.round((ms - start) / 86400000);
}

export function isoFromIndex(year, index) {
  const n = daysInYear(year);
  const idx = Math.max(0, Math.min(n - 1, Math.round(index)));
  return utcToISO(Date.UTC(year, 0, 1) + idx * 86400000);
}

export function monthOfIndex(year, index) {
  const iso = isoFromIndex(year, index);
  return parseISO(iso).month;
}

export function formatDate(iso) {
  const p = parseISO(iso);
  return p ? `${p.month}월 ${p.day}일` : "—";
}

export function formatRange(startIso, endIso) {
  if (startIso === endIso) return formatDate(startIso);
  return `${formatDate(startIso)} – ${formatDate(endIso)}`;
}

export function formatWeeks(days) {
  return (Math.max(0, days) / 5).toFixed(1);
}

export function getHolidayMap(year, presetId) {
  const map = new Map();
  if (year !== 2027) return map;
  if (presetId !== "kr-2027" && presetId !== "kr-2027-yearend") return map;
  for (const [date, name] of KR_2027_HOLIDAYS) map.set(date, name);
  if (presetId === "kr-2027-yearend") {
    for (const [date, name] of YEAR_END_2027) map.set(date, name);
  }
  return map;
}

export function holidayPresetNotice(year, presetId) {
  if (presetId === "none") return "";
  if (year !== 2027) {
    return `${year}년에는 공휴일 프리셋 데이터가 없어 주말만 제외하고 계산했습니다.`;
  }
  return "대한민국 2027년 공휴일 기준이며, 회사 사정에 따라 달라질 수 있습니다.";
}

export function clipItemToYear(item, year) {
  if (!item || typeof item !== "object") return null;
  const ys = `${year}-01-01`;
  const ye = `${year}-12-31`;
  if (typeof item.start !== "string" || typeof item.end !== "string") return null;
  if (item.start > ye || item.end < ys || item.start > item.end) return null;
  const start = item.start < ys ? ys : item.start;
  const end = item.end > ye ? ye : item.end;
  const startIdx = dayIndexInYear(start, year);
  const endIdx = dayIndexInYear(end, year);
  if (startIdx === null || endIdx === null) return null;
  return {
    ...item,
    start,
    end,
    startIdx,
    endIdx,
    clippedStart: start !== item.start,
    clippedEnd: end !== item.end,
    rawStart: item.start,
    rawEnd: item.end,
  };
}

export function itemsInYear(items, year) {
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => clipItemToYear(item, year))
    .filter(Boolean)
    .sort((a, b) => a.startIdx - b.startIdx || a.endIdx - b.endIdx);
}

export function computeCapacity(year, presetId, items) {
  const holidayMap = getHolidayMap(year, presetId);
  const totalDays = daysInYear(year);
  const working = new Array(totalDays).fill(false);
  const isWeekend = new Array(totalDays).fill(false);
  let weekendDays = 0;
  let holidayWeekdays = 0;
  let holidayEntries = 0;
  for (let i = 0; i < totalDays; i++) {
    const iso = isoFromIndex(year, i);
    const wd = weekdayOfISO(iso);
    const weekend = wd === 0 || wd === 6;
    const holiday = holidayMap.has(iso);
    if (holiday) holidayEntries++;
    isWeekend[i] = weekend;
    if (weekend) {
      weekendDays++;
    } else if (holiday) {
      holidayWeekdays++;
    } else {
      working[i] = true;
    }
  }
  const vacationMask = new Array(totalDays).fill(false);
  const projectMask = new Array(totalDays).fill(false);
  for (const item of itemsInYear(items, year)) {
    const mask = item.type === "vacation" ? vacationMask : projectMask;
    for (let i = item.startIdx; i <= item.endIdx; i++) {
      if (working[i]) mask[i] = true;
    }
  }
  const months = [];
  for (let m = 1; m <= 12; m++) {
    months.push({
      month: m,
      workingDays: 0,
      projectDays: 0,
      vacationDays: 0,
      busyDays: 0,
      freeDays: 0,
      freeWeeks: 0,
    });
  }
  let workingDays = 0;
  let projectDays = 0;
  let vacationDays = 0;
  let busyDays = 0;
  for (let i = 0; i < totalDays; i++) {
    const month = monthOfIndex(year, i);
    const entry = months[month - 1];
    if (!working[i]) continue;
    const isProject = projectMask[i];
    const isVacation = vacationMask[i];
    const isBusy = isProject || isVacation;
    workingDays++;
    entry.workingDays++;
    if (isProject) {
      projectDays++;
      entry.projectDays++;
    }
    if (isVacation) {
      vacationDays++;
      entry.vacationDays++;
    }
    if (isBusy) {
      busyDays++;
      entry.busyDays++;
    }
  }
  for (const entry of months) {
    entry.freeDays = entry.workingDays - entry.busyDays;
    entry.freeWeeks = entry.freeDays / 5;
  }
  const freeDays = workingDays - busyDays;
  return {
    year,
    totalDays,
    weekendDays,
    holidayEntries,
    holidayWeekdays,
    workingDays,
    workingWeeks: workingDays / 5,
    projectDays,
    projectWeeks: projectDays / 5,
    vacationDays,
    vacationWeeks: vacationDays / 5,
    busyDays,
    busyWeeks: busyDays / 5,
    freeDays,
    freeWeeks: freeDays / 5,
    months,
  };
}

export function assignLanes(clippedItems) {
  const sorted = [...clippedItems].sort(
    (a, b) => a.startIdx - b.startIdx || b.endIdx - a.endIdx || String(a.id).localeCompare(String(b.id))
  );
  const laneEnds = [];
  const placed = [];
  for (const item of sorted) {
    let lane = laneEnds.findIndex((end) => end < item.startIdx);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(item.endIdx);
    } else {
      laneEnds[lane] = item.endIdx;
    }
    placed.push({ ...item, lane });
  }
  placed.sort((a, b) => a.lane - b.lane || a.startIdx - b.startIdx || String(a.id).localeCompare(String(b.id)));
  return { placed, laneCount: laneEnds.length };
}

export function moveRange(startIdx, endIdx, deltaDays, year) {
  const n = daysInYear(year);
  const length = Math.max(1, endIdx - startIdx + 1);
  const maxStart = Math.max(0, n - length);
  const start = Math.max(0, Math.min(maxStart, startIdx + Math.round(deltaDays)));
  return { startIdx: start, endIdx: start + length - 1 };
}

export function resizeRange(startIdx, endIdx, edge, deltaDays, year) {
  const n = daysInYear(year);
  const delta = Math.round(deltaDays);
  if (edge === "start") {
    return { startIdx: Math.max(0, Math.min(endIdx, startIdx + delta)), endIdx };
  }
  return { startIdx, endIdx: Math.max(startIdx, Math.min(n - 1, endIdx + delta)) };
}

export function commitRange(item, range, year) {
  const last = daysInYear(year) - 1;
  const start =
    item.clippedStart && range.startIdx === 0 ? item.rawStart || item.start : isoFromIndex(year, range.startIdx);
  const end =
    item.clippedEnd && range.endIdx === last ? item.rawEnd || item.end : isoFromIndex(year, range.endIdx);
  return { ...item, start, end };
}

export const STORAGE_KEY = "studio-year-wall:v1";

export function createEmptyState(year) {
  return {
    version: 1,
    year: Number.isInteger(year) ? year : 2027,
    studioName: "",
    holidayPreset: "none",
    items: [],
  };
}

export function nextItemId(items, type) {
  const prefix = type === "vacation" ? "v" : "p";
  const used = new Set((Array.isArray(items) ? items : []).map((item) => item && item.id));
  let n = 1;
  while (used.has(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}

export function validateDraft(draft, year) {
  const errors = {};
  const name = typeof draft.name === "string" ? draft.name.trim() : "";
  const type = draft.type === "vacation" ? "vacation" : "project";
  if (!name) errors.name = "일정 이름을 입력하세요.";
  else if (name.length > 40) errors.name = "이름은 40자 이내로 입력하세요.";

  const s = parseISO(draft.start);
  const e = parseISO(draft.end);
  if (!draft.start) errors.start = "시작 날짜를 선택하세요.";
  else if (!s) errors.start = "올바른 시작 날짜를 입력하세요.";
  else if (s.year !== year) errors.start = `시작 날짜는 ${year}년 안에 있어야 합니다.`;

  if (!draft.end) errors.end = "종료 날짜를 선택하세요.";
  else if (!e) errors.end = "올바른 종료 날짜를 입력하세요.";
  else if (e.year !== year) errors.end = `종료 날짜는 ${year}년 안에 있어야 합니다.`;

  if (s && e && !errors.start && !errors.end && draft.end < draft.start) {
    errors.end = "종료 날짜는 시작 날짜와 같거나 이후여야 합니다.";
  }

  const colorValid = COLORS.some((c) => c.value === draft.color);
  if (type === "project" && !colorValid) errors.color = "프로젝트 색상을 선택하세요.";

  const ok = Object.keys(errors).length === 0;
  return {
    ok,
    errors,
    value: ok
      ? {
          name,
          type,
          color: type === "vacation" ? VACATION_COLOR : draft.color,
          start: draft.start,
          end: draft.end,
        }
      : null,
  };
}

export function normalizeState(input, fallbackYear) {
  const year =
    Number.isInteger(input && input.year) && input.year >= 2000 && input.year <= 2100
      ? input.year
      : fallbackYear;
  const state = createEmptyState(year);
  state.studioName =
    typeof input.studioName === "string" ? input.studioName.trim().slice(0, 60) : "";
  state.holidayPreset =
    input && HOLIDAY_PRESETS.some((p) => p.id === input.holidayPreset) ? input.holidayPreset : "none";
  const rawItems = input && Array.isArray(input.items) ? input.items : [];
  let dropped = 0;
  for (const raw of rawItems) {
    if (!raw || typeof raw !== "object") {
      dropped++;
      continue;
    }
    const type = raw.type === "vacation" ? "vacation" : raw.type === "project" ? "project" : null;
    const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 60) : "";
    const s = parseISO(raw.start);
    const e = parseISO(raw.end);
    if (!type || !name || !s || !e || raw.end < raw.start) {
      dropped++;
      continue;
    }
    const id =
      typeof raw.id === "string" && raw.id.trim()
        ? raw.id.trim().slice(0, 60)
        : nextItemId(state.items, type);
    const color =
      type === "vacation"
        ? VACATION_COLOR
        : COLORS.some((c) => c.value === raw.color)
          ? raw.color
          : COLORS[state.items.length % COLORS.length].value;
    state.items.push({
      id: state.items.some((it) => it.id === id) ? nextItemId(state.items, type) : id,
      type,
      name,
      color,
      start: raw.start,
      end: raw.end,
    });
  }
  return { state, dropped };
}

export function serializeExport(state, exportedAt = new Date().toISOString()) {
  return JSON.stringify(
    { app: "studio-year-wall", version: 1, exportedAt, state },
    null,
    2
  );
}

export function parseImport(text) {
  if (typeof text !== "string" || !text.trim()) {
    return { ok: false, error: "파일이 비어 있습니다." };
  }
  let data;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    return { ok: false, error: "JSON 파일을 읽을 수 없습니다. 형식을 확인하세요." };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, error: "일정 파일 형식이 아닙니다." };
  }
  const raw = data.state && typeof data.state === "object" && !Array.isArray(data.state) ? data.state : data;
  if (!Array.isArray(raw.items) && raw.year === undefined) {
    return { ok: false, error: "일정 파일 형식이 아닙니다. items 또는 year 항목이 필요합니다." };
  }
  if (raw.items !== undefined && !Array.isArray(raw.items)) {
    return { ok: false, error: "items는 배열이어야 합니다." };
  }
  const fallbackYear = new Date().getFullYear();
  const { state, dropped } = normalizeState(raw, fallbackYear);
  return { ok: true, state, dropped };
}

export function createSampleItems(year) {
  const mk = (n, type, name, color, m1, d1, m2, d2) => ({
    id: `${type === "vacation" ? "v" : "p"}-${n}`,
    type,
    name,
    color: type === "vacation" ? VACATION_COLOR : color,
    start: toISO(year, m1, d1),
    end: toISO(year, m2, d2),
  });
  return [
    mk(1, "project", "브랜드 리뉴얼", COLORS[0].value, 1, 11, 2, 19),
    mk(2, "project", "웹사이트 리디자인", COLORS[1].value, 2, 22, 4, 9),
    mk(1, "vacation", "봄 휴가", "", 5, 3, 5, 7),
    mk(3, "project", "패키지 디자인", COLORS[2].value, 5, 10, 6, 18),
    mk(2, "vacation", "여름 휴가", "", 8, 2, 8, 13),
    mk(4, "project", "전시 그래픽", COLORS[3].value, 9, 6, 10, 8),
    mk(5, "project", "연말 캠페인", COLORS[4].value, 11, 8, 12, 17),
  ];
}

export function clearYearItems(items, year) {
  return (Array.isArray(items) ? items : []).filter((item) => clipItemToYear(item, year) === null);
}
