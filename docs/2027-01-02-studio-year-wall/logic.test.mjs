import test from "node:test";
import assert from "node:assert/strict";
import {
  COLORS,
  VACATION_COLOR,
  HOLIDAY_PRESETS,
  isLeapYear,
  daysInMonth,
  daysInYear,
  toISO,
  parseISO,
  addDaysISO,
  weekdayOfISO,
  dayIndexInYear,
  isoFromIndex,
  formatDate,
  formatRange,
  formatWeeks,
  getHolidayMap,
  holidayPresetNotice,
  clipItemToYear,
  itemsInYear,
  computeCapacity,
  assignLanes,
  moveRange,
  resizeRange,
  commitRange,
  createEmptyState,
  nextItemId,
  validateDraft,
  normalizeState,
  serializeExport,
  parseImport,
  createSampleItems,
  clearYearItems,
} from "./logic.js";

const item = (id, start, end, type = "project", color = COLORS[0].value) => ({
  id,
  type,
  name: "작업 " + id,
  color,
  start,
  end,
});

test("leap years and month lengths", () => {
  assert.equal(isLeapYear(2027), false);
  assert.equal(isLeapYear(2028), true);
  assert.equal(isLeapYear(2000), true);
  assert.equal(isLeapYear(1900), false);
  assert.equal(daysInMonth(2027, 2), 28);
  assert.equal(daysInMonth(2028, 2), 29);
  assert.equal(daysInMonth(2027, 4), 30);
  assert.equal(daysInYear(2027), 365);
  assert.equal(daysInYear(2028), 366);
});

test("parseISO validates real dates", () => {
  assert.deepEqual(parseISO("2027-02-28"), { year: 2027, month: 2, day: 28 });
  assert.equal(parseISO("2027-02-29"), null);
  assert.equal(parseISO("2027-13-01"), null);
  assert.equal(parseISO("2027-1-1"), null);
  assert.equal(parseISO(""), null);
  assert.equal(parseISO(null), null);
  assert.ok(parseISO("2028-02-29"));
});

test("addDaysISO crosses months and years", () => {
  assert.equal(addDaysISO("2027-12-31", 1), "2028-01-01");
  assert.equal(addDaysISO("2027-03-01", -1), "2027-02-28");
  assert.equal(addDaysISO("2028-03-01", -1), "2028-02-29");
  assert.equal(addDaysISO("2027-01-01", 0), "2027-01-01");
  assert.equal(addDaysISO("bad", 1), null);
});

test("weekday and index conversions use UTC and stay in the year", () => {
  assert.equal(weekdayOfISO("2027-01-01"), 5);
  assert.equal(weekdayOfISO("2027-01-03"), 0);
  assert.equal(dayIndexInYear("2027-01-01", 2027), 0);
  assert.equal(dayIndexInYear("2027-12-31", 2027), 364);
  assert.equal(dayIndexInYear("2028-01-01", 2027), null);
  assert.equal(isoFromIndex(2027, 0), "2027-01-01");
  assert.equal(isoFromIndex(2028, 59), "2028-02-29");
  assert.equal(isoFromIndex(2027, 999), "2027-12-31");
  assert.equal(dayIndexInYear(isoFromIndex(2027, 200), 2027), 200);
});

test("date formatting and weeks", () => {
  assert.equal(formatDate("2027-01-04"), "1월 4일");
  assert.equal(formatRange("2027-01-04", "2027-01-04"), "1월 4일");
  assert.equal(formatRange("2027-01-04", "2027-02-12"), "1월 4일 – 2월 12일");
  assert.equal(formatWeeks(249), "49.8");
  assert.equal(formatWeeks(0), "0.0");
});

test("Korean holiday presets", () => {
  const none = getHolidayMap(2027, "none");
  assert.equal(none.size, 0);
  const kr = getHolidayMap(2027, "kr-2027");
  assert.equal(kr.size, 19);
  assert.equal(kr.get("2027-02-08"), "대체공휴일");
  assert.equal(kr.get("2027-05-13"), "부처님오신날");
  assert.equal(kr.get("2027-12-25"), "성탄절");
  const yep = getHolidayMap(2027, "kr-2027-yearend");
  assert.equal(yep.size, 22);
  assert.equal(yep.get("2027-12-31"), "연말 휴무");
  assert.equal(getHolidayMap(2028, "kr-2027").size, 0);
  assert.equal(holidayPresetNotice(2027, "none"), "");
  assert.match(holidayPresetNotice(2028, "kr-2027"), /2028년에는/);
  assert.equal(HOLIDAY_PRESETS.length, 3);
});

test("capacity for 2027 with no holidays", () => {
  const cap = computeCapacity(2027, "none", []);
  assert.equal(cap.totalDays, 365);
  assert.equal(cap.weekendDays, 104);
  assert.equal(cap.workingDays, 261);
  assert.equal(cap.workingWeeks, 261 / 5);
  assert.equal(cap.freeDays, 261);
  assert.equal(cap.holidayEntries, 0);
  assert.equal(cap.months.length, 12);
  const sumWorking = cap.months.reduce((s, m) => s + m.workingDays, 0);
  assert.equal(sumWorking, 261);
});

test("capacity for 2027 Korean holidays and year-end preset", () => {
  const kr = computeCapacity(2027, "kr-2027", []);
  assert.equal(kr.holidayEntries, 19);
  assert.equal(kr.holidayWeekdays, 12);
  assert.equal(kr.workingDays, 249);
  assert.equal(kr.freeDays, 249);
  const yep = computeCapacity(2027, "kr-2027-yearend", []);
  assert.equal(yep.holidayEntries, 22);
  assert.equal(yep.holidayWeekdays, 15);
  assert.equal(yep.workingDays, 246);
  const other = computeCapacity(2028, "kr-2027", []);
  assert.equal(other.totalDays, 366);
  assert.equal(other.holidayWeekdays, 0);
});

test("capacity counts only working days and unions project/vacation overlap", () => {
  const items = [
    item("p-1", "2027-05-03", "2027-05-07"),
    item("v-1", "2027-05-03", "2027-05-07", "vacation", VACATION_COLOR),
    item("p-2", "2027-05-08", "2027-05-09"),
  ];
  const cap = computeCapacity(2027, "kr-2027", items);
  assert.equal(cap.workingDays, 249);
  assert.equal(cap.projectDays, 4);
  assert.equal(cap.vacationDays, 4);
  assert.equal(cap.busyDays, 4);
  assert.equal(cap.freeDays, 245);
  const may = cap.months[4];
  assert.equal(may.month, 5);
  assert.equal(may.workingDays, 19);
  assert.equal(may.projectDays, 4);
  assert.equal(may.vacationDays, 4);
  assert.equal(may.busyDays, 4);
  assert.equal(may.freeDays, 15);
  const sumFree = cap.months.reduce((s, m) => s + m.freeDays, 0);
  assert.equal(sumFree, 245);
});

test("clipping items to the year", () => {
  const cross = item("p-1", "2026-12-20", "2027-01-10");
  const clipped = clipItemToYear(cross, 2027);
  assert.equal(clipped.start, "2027-01-01");
  assert.equal(clipped.end, "2027-01-10");
  assert.equal(clipped.clippedStart, true);
  assert.equal(clipped.clippedEnd, false);
  assert.equal(clipped.startIdx, 0);
  assert.equal(clipped.rawStart, "2026-12-20");
  assert.equal(clipItemToYear(item("old", "2026-01-01", "2026-12-31"), 2027), null);
  const list = itemsInYear(
    [item("b", "2027-03-01", "2027-03-05"), item("a", "2027-01-01", "2027-01-02"), item("x", "2026-05-01", "2026-05-02")],
    2027
  );
  assert.deepEqual(list.map((i) => i.id), ["a", "b"]);
});

test("lane assignment separates overlaps and shares adjacent ranges", () => {
  const clipped = itemsInYear(
    [
      item("a", "2027-01-01", "2027-01-10"),
      item("b", "2027-01-11", "2027-01-20"),
      item("c", "2027-01-05", "2027-01-15"),
      item("d", "2027-01-01", "2027-01-03"),
    ],
    2027
  );
  const { placed, laneCount } = assignLanes(clipped);
  const laneOf = Object.fromEntries(placed.map((p) => [p.id, p.lane]));
  assert.equal(laneCount, 2);
  assert.equal(laneOf.a, 0);
  assert.equal(laneOf.b, 0);
  assert.equal(laneOf.c, 1);
  assert.equal(laneOf.d, 1);
  assert.deepEqual(placed.map((p) => p.lane), [0, 0, 1, 1]);
  assert.equal(assignLanes([]).laneCount, 0);
});

test("moveRange keeps duration and clamps to the year", () => {
  assert.deepEqual(moveRange(10, 20, 5, 2027), { startIdx: 15, endIdx: 25 });
  assert.deepEqual(moveRange(10, 20, -100, 2027), { startIdx: 0, endIdx: 10 });
  assert.deepEqual(moveRange(350, 360, 100, 2027), { startIdx: 354, endIdx: 364 });
  assert.deepEqual(moveRange(0, 364, 3, 2027), { startIdx: 0, endIdx: 364 });
});

test("resizeRange clamps and keeps at least one day", () => {
  assert.deepEqual(resizeRange(10, 20, "end", 5, 2027), { startIdx: 10, endIdx: 25 });
  assert.deepEqual(resizeRange(10, 20, "end", -50, 2027), { startIdx: 10, endIdx: 10 });
  assert.deepEqual(resizeRange(10, 20, "start", -5, 2027), { startIdx: 5, endIdx: 20 });
  assert.deepEqual(resizeRange(10, 20, "start", 50, 2027), { startIdx: 20, endIdx: 20 });
  assert.deepEqual(resizeRange(0, 364, "end", 10, 2027), { startIdx: 0, endIdx: 364 });
});

test("commitRange preserves out-of-year parts at boundaries", () => {
  const clipped = clipItemToYear(item("p-1", "2026-12-20", "2027-01-10"), 2027);
  const moved = commitRange(clipped, { startIdx: 2, endIdx: 12 }, 2027);
  assert.equal(moved.start, "2027-01-03");
  assert.equal(moved.end, "2027-01-13");
  const atEdge = commitRange(clipped, { startIdx: 0, endIdx: 9 }, 2027);
  assert.equal(atEdge.start, "2026-12-20");
  assert.equal(atEdge.end, "2027-01-10");
});

test("validateDraft reports clear field errors", () => {
  const base = { name: "리뉴얼", type: "project", color: COLORS[0].value, start: "2027-03-01", end: "2027-03-10" };
  assert.equal(validateDraft(base, 2027).ok, true);
  const empty = validateDraft({ type: "project" }, 2027);
  assert.equal(empty.ok, false);
  assert.ok(empty.errors.name);
  assert.ok(empty.errors.start);
  assert.ok(empty.errors.end);
  assert.ok(empty.errors.color);
  assert.equal(empty.value, null);
  const reversed = validateDraft({ ...base, start: "2027-03-10", end: "2027-03-01" }, 2027);
  assert.match(reversed.errors.end, /이후/);
  const wrongYear = validateDraft({ ...base, start: "2026-12-01", end: "2027-01-05" }, 2027);
  assert.match(wrongYear.errors.start, /2027년/);
  const weekend = validateDraft({ ...base, name: "  주말 작업  ", type: "vacation", color: "#bad", start: "2027-05-08", end: "2027-05-09" }, 2027);
  assert.equal(weekend.ok, true);
  assert.equal(weekend.value.name, "주말 작업");
  assert.equal(weekend.value.color, VACATION_COLOR);
  assert.match(validateDraft({ ...base, name: "가".repeat(41) }, 2027).errors.name, /40자/);
});

test("nextItemId avoids collisions", () => {
  assert.equal(nextItemId([], "project"), "p-1");
  assert.equal(nextItemId([item("p-1", "2027-01-01", "2027-01-02"), item("p-3", "2027-01-01", "2027-01-02")], "project"), "p-2");
  assert.equal(nextItemId([item("v-1", "2027-01-01", "2027-01-02", "vacation")], "vacation"), "v-2");
});

test("normalizeState repairs and drops invalid items", () => {
  const { state, dropped } = normalizeState(
    {
      year: 2027,
      studioName: "  모노 스튜디오  ",
      holidayPreset: "kr-2027",
      items: [
        { id: "p-1", type: "project", name: "브랜드", color: "#not-a-color", start: "2027-01-04", end: "2027-02-01" },
        { type: "vacation", name: "휴가", start: "2027-05-03", end: "2027-05-07" },
        { type: "project", name: "", start: "2027-01-01", end: "2027-01-02" },
        { type: "project", name: "역순", start: "2027-02-01", end: "2027-01-01" },
        "nope",
      ],
    },
    2027
  );
  assert.equal(dropped, 3);
  assert.equal(state.studioName, "모노 스튜디오");
  assert.equal(state.holidayPreset, "kr-2027");
  assert.equal(state.items.length, 2);
  assert.equal(state.items[0].color, COLORS[0].value);
  assert.equal(state.items[1].type, "vacation");
  assert.equal(state.items[1].color, VACATION_COLOR);
  assert.equal(state.items[1].id, "v-1");
  const fallback = normalizeState({ year: 9999, holidayPreset: "weird" }, 2027);
  assert.equal(fallback.state.year, 2027);
  assert.equal(fallback.state.holidayPreset, "none");
  assert.deepEqual(createEmptyState(2027).items, []);
});

test("export and import round-trip", () => {
  const state = {
    ...createEmptyState(2027),
    studioName: "작업실",
    holidayPreset: "kr-2027",
    items: [item("p-1", "2027-01-04", "2027-02-01")],
  };
  const text = serializeExport(state, "2027-01-02T00:00:00.000Z");
  const parsed = parseImport(text);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.dropped, 0);
  assert.deepEqual(parsed.state, state);
  const raw = parseImport(JSON.stringify(state));
  assert.equal(raw.ok, true);
  assert.equal(raw.state.items.length, 1);
  assert.equal(parseImport("").ok, false);
  assert.equal(parseImport("{oops").ok, false);
  assert.equal(parseImport("[]").ok, false);
  assert.equal(parseImport('{"foo":1}').ok, false);
  const badItems = parseImport('{"year":2027,"items":"x"}');
  assert.equal(badItems.ok, false);
  const partly = parseImport(
    JSON.stringify({ year: 2027, items: [{ type: "project", name: "ok", start: "2027-01-01", end: "2027-01-02" }, { name: "bad" }] })
  );
  assert.equal(partly.ok, true);
  assert.equal(partly.dropped, 1);
});

test("sample items fit the year and have unique ids", () => {
  for (const year of [2027, 2028]) {
    const items = createSampleItems(year);
    assert.equal(items.length, 7);
    assert.equal(new Set(items.map((i) => i.id)).size, 7);
    for (const it of items) {
      const s = parseISO(it.start);
      const e = parseISO(it.end);
      assert.equal(s.year, year);
      assert.equal(e.year, year);
      assert.ok(it.end >= it.start);
    }
    assert.equal(assignLanes(itemsInYear(items, year)).laneCount, 1);
    assert.equal(assignLanes(itemsInYear(items.filter((i) => i.type === "project"), year)).laneCount, 1);
  }
});

test("clearYearItems removes only items touching the chosen year", () => {
  const items = [
    item("old", "2026-01-01", "2026-06-01"),
    item("cross", "2026-12-20", "2027-01-10"),
    item("this", "2027-03-01", "2027-03-10"),
    item("next", "2028-01-01", "2028-01-05"),
  ];
  assert.deepEqual(clearYearItems(items, 2027).map((i) => i.id), ["old", "next"]);
  assert.deepEqual(clearYearItems([], 2027), []);
});
