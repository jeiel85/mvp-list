import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_NOTE, MAX_TEXT, createDefaultState, cleanLine, validateChoreText,
  validateHouseholdName, addChore, toggleChore, removeChore, clearDoneChores,
  choreProgress, setMeal, setHouseholdName, setNote, parseISODate, daysUntil,
  formatCountdown, countdownTone, addCountdown, removeCountdown, sortCountdowns,
  formatDateShort, formatClockParts, formatDateLabel, toISODate, dimLevel,
  pixelShiftAt, SHIFT_STEPS, normalizeState, serializeState, parseImportedState,
} from "./logic.js";

test("default state has empty panels and safe settings", () => {
  const state = createDefaultState();
  assert.equal(state.householdName, "우리 집");
  assert.deepEqual(state.chores, []);
  assert.deepEqual(state.countdowns, []);
  assert.deepEqual(state.photos, []);
  assert.equal(state.note, "");
  assert.equal(state.settings.nightDim, true);
  assert.equal(state.settings.pixelShift, true);
  assert.equal(state.settings.slideshowSeconds, 12);
});

test("cleanLine trims, collapses whitespace and clamps length", () => {
  assert.equal(cleanLine("  장보기   목록  "), "장보기 목록");
  assert.equal(cleanLine("가".repeat(200)).length, MAX_TEXT);
  assert.equal(cleanLine(42), "");
});

test("cleanBlock keeps newlines and clamps to note limit", () => {
  const state = setNote(createDefaultState(), "첫 줄\r\n둘째 줄");
  assert.equal(state.note, "첫 줄\n둘째 줄");
  assert.equal(setNote(createDefaultState(), "가".repeat(1000)).note.length, MAX_NOTE);
});

test("chore validation rejects empty and accepts trimmed text", () => {
  assert.equal(validateChoreText("   ").ok, false);
  assert.equal(validateChoreText("설거지").value, "설거지");
});

test("addChore creates an undone chore with unique ids", () => {
  let state = createDefaultState();
  const first = addChore(state, "설거지", "민수");
  assert.equal(first.ok, true);
  state = first.state;
  const second = addChore(state, "분리수거");
  assert.equal(second.ok, true);
  state = second.state;
  assert.equal(state.chores.length, 2);
  assert.notEqual(state.chores[0].id, state.chores[1].id);
  assert.equal(state.chores[0].assignee, "민수");
  assert.equal(state.chores[0].done, false);
});

test("addChore reports an error and keeps the old state on empty text", () => {
  const state = createDefaultState();
  const result = addChore(state, "  ");
  assert.equal(result.ok, false);
  assert.match(result.error, /입력/);
  assert.equal(result.state, state);
});

test("toggleChore flips only the target chore", () => {
  let state = addChore(createDefaultState(), "청소").state;
  state = addChore(state, "빨래").state;
  const id = state.chores[0].id;
  state = toggleChore(state, id);
  assert.equal(state.chores[0].done, true);
  assert.equal(state.chores[1].done, false);
  state = toggleChore(state, id);
  assert.equal(state.chores[0].done, false);
});

test("removeChore and clearDoneChores clean up lists", () => {
  let state = addChore(createDefaultState(), "청소").state;
  state = addChore(state, "빨래").state;
  state = toggleChore(state, state.chores[0].id);
  state = clearDoneChores(state);
  assert.deepEqual(state.chores.map((c) => c.text), ["빨래"]);
  state = removeChore(state, state.chores[0].id);
  assert.deepEqual(state.chores, []);
});

test("choreProgress computes counts and percentage", () => {
  assert.deepEqual(choreProgress([]), { total: 0, done: 0, label: "0/0", percent: 0 });
  let state = addChore(createDefaultState(), "청소").state;
  state = addChore(state, "빨래").state;
  state = toggleChore(state, state.chores[0].id);
  assert.deepEqual(choreProgress(state.chores), { total: 2, done: 1, label: "1/2", percent: 50 });
});

test("setMeal updates a known slot and ignores unknown slots", () => {
  let state = setMeal(createDefaultState(), "dinner", " 된장찌개 ");
  assert.equal(state.meals.dinner, "된장찌개");
  const unchanged = setMeal(state, "dessert", "케이크");
  assert.equal(unchanged, state);
  assert.equal(unchanged.meals.dessert, undefined);
});

test("setHouseholdName validates empty names", () => {
  const state = createDefaultState();
  assert.equal(setHouseholdName(state, "").ok, false);
  const result = setHouseholdName(state, " 하늘 가족 ");
  assert.equal(result.ok, true);
  assert.equal(result.state.householdName, "하늘 가족");
});

test("parseISODate accepts real dates and rejects impossible ones", () => {
  assert.deepEqual(parseISODate("2026-12-25"), { year: 2026, month: 12, day: 25 });
  assert.deepEqual(parseISODate("2024-02-29"), { year: 2024, month: 2, day: 29 });
  assert.equal(parseISODate("2026-02-29"), null);
  assert.equal(parseISODate("2026-13-01"), null);
  assert.equal(parseISODate("2026-1-1"), null);
  assert.equal(parseISODate("hello"), null);
  assert.equal(parseISODate(null), null);
});

test("daysUntil counts calendar days across months", () => {
  assert.equal(daysUntil("2026-12-25", "2026-12-13"), 12);
  assert.equal(daysUntil("2026-12-13", "2026-12-13"), 0);
  assert.equal(daysUntil("2027-01-01", "2026-12-31"), 1);
  assert.equal(daysUntil("2026-12-01", "2026-12-13"), -12);
  assert.equal(daysUntil("bad", "2026-12-13"), null);
});

test("formatCountdown and countdownTone label days correctly", () => {
  assert.equal(formatCountdown(0), "D-DAY");
  assert.equal(formatCountdown(12), "D-12");
  assert.equal(formatCountdown(-3), "D+3");
  assert.equal(formatCountdown(null), "날짜 확인");
  assert.equal(countdownTone(0), "today");
  assert.equal(countdownTone(5), "soon");
  assert.equal(countdownTone(-1), "past");
  assert.equal(countdownTone(30), "future");
});

test("addCountdown validates title and date", () => {
  const base = createDefaultState();
  assert.equal(addCountdown(base, "", "2026-12-25").ok, false);
  assert.equal(addCountdown(base, "크리스마스", "2026-02-30").ok, false);
  const result = addCountdown(base, "크리스마스", "2026-12-25");
  assert.equal(result.ok, true);
  assert.equal(result.state.countdowns[0].title, "크리스마스");
  const removed = removeCountdown(result.state, result.state.countdowns[0].id);
  assert.deepEqual(removed.countdowns, []);
});

test("sortCountdowns puts upcoming first and past last", () => {
  let state = createDefaultState();
  state = addCountdown(state, "과거", "2026-12-01").state;
  state = addCountdown(state, "먼 미래", "2027-03-01").state;
  state = addCountdown(state, "오늘", "2026-12-13").state;
  state = addCountdown(state, "가까운 미래", "2026-12-20").state;
  const sorted = sortCountdowns(state.countdowns, "2026-12-13");
  assert.deepEqual(sorted.map((item) => item.title), ["오늘", "가까운 미래", "먼 미래", "과거"]);
});

test("formatDateShort uses Korean weekday labels", () => {
  assert.equal(formatDateShort("2026-12-13"), "2026. 12. 13. (일)");
  assert.equal(formatDateShort("2026-12-25"), "2026. 12. 25. (금)");
  assert.equal(formatDateShort("nope"), "");
});

test("clock and date formatting are Korean and 12-hour", () => {
  assert.deepEqual(formatClockParts(new Date(2026, 11, 13, 0, 5)), {
    period: "오전", hour: 12, minute: "05", text: "오전 12:05",
  });
  assert.deepEqual(formatClockParts(new Date(2026, 11, 13, 12, 0)), {
    period: "오후", hour: 12, minute: "00", text: "오후 12:00",
  });
  assert.equal(formatClockParts(new Date(2026, 11, 13, 15, 9)).text, "오후 3:09");
  assert.equal(formatDateLabel(new Date(2026, 11, 13)), "2026년 12월 13일 일요일");
});

test("toISODate pads local date parts", () => {
  assert.equal(toISODate(new Date(2026, 0, 2, 23, 59)), "2026-01-02");
});

test("dimLevel is zero by day and grows through the evening", () => {
  assert.equal(dimLevel(12), 0);
  assert.equal(dimLevel(18), 0);
  assert.equal(dimLevel(7), 0);
  assert.ok(dimLevel(20) > 0 && dimLevel(20) < dimLevel(22));
  assert.equal(dimLevel(23), 0.35);
  assert.equal(dimLevel(3), 0.35);
  assert.equal(dimLevel(6.5), dimLevel(6.5));
  assert.ok(dimLevel(6.5) > 0 && dimLevel(6.5) < 0.35);
});

test("pixelShiftAt cycles within a small safe range", () => {
  for (let i = 0; i < SHIFT_STEPS.length * 2; i += 1) {
    const point = pixelShiftAt(i);
    assert.ok(Math.abs(point.x) <= 2);
    assert.ok(Math.abs(point.y) <= 2);
  }
  assert.deepEqual(pixelShiftAt(0), { x: 0, y: 0 });
  assert.deepEqual(pixelShiftAt(SHIFT_STEPS.length), { x: 0, y: 0 });
  assert.deepEqual(pixelShiftAt(-1), pixelShiftAt(SHIFT_STEPS.length - 1));
});

test("normalizeState repairs imported shapes and clamps limits", () => {
  const state = normalizeState({
    householdName: "  ", meals: { breakfast: "죽", extra: "무시" },
    chores: [
      { id: 5, text: "청소", done: true },
      { id: 5, text: "빨래" },
      { text: "  " },
      null,
    ],
    countdowns: [
      { id: 2, title: "생일", date: "2026-12-20" },
      { title: "나쁜 날", date: "2026-02-30" },
    ],
    note: "메모", photos: ["data:image/png;base64,AAAA", "https://example.com/a.png"],
    settings: { nightDim: false, pixelShift: "yes", slideshowSeconds: 99 },
  });
  assert.equal(state.householdName, "우리 집");
  assert.equal(state.meals.breakfast, "죽");
  assert.equal(state.meals.extra, undefined);
  assert.equal(state.chores.length, 2);
  assert.notEqual(state.chores[0].id, state.chores[1].id);
  assert.equal(state.countdowns.length, 1);
  assert.deepEqual(state.photos, ["data:image/png;base64,AAAA"]);
  assert.equal(state.settings.nightDim, false);
  assert.equal(state.settings.pixelShift, true);
  assert.equal(state.settings.slideshowSeconds, 12);
});

test("normalizeState falls back to defaults for junk input", () => {
  assert.deepEqual(normalizeState(null), createDefaultState());
  assert.deepEqual(normalizeState([1, 2, 3]), createDefaultState());
  assert.deepEqual(normalizeState("text"), createDefaultState());
});

test("parseImportedState handles invalid files without throwing", () => {
  assert.equal(parseImportedState("").ok, false);
  assert.equal(parseImportedState("{oops").ok, false);
  assert.equal(parseImportedState("[]").ok, false);
  assert.equal(parseImportedState('{"foo":1}').ok, false);
  assert.match(parseImportedState("null").error, /백업/);
});

test("export and import round-trip a full dashboard", () => {
  let state = createDefaultState();
  state = setHouseholdName(state, "하늘 가족").state;
  state = setMeal(state, "breakfast", "토스트");
  state = setNote(state, "우유 사기");
  state = addChore(state, "설거지", "민수").state;
  state = addCountdown(state, "크리스마스", "2026-12-25").state;
  state = { ...state, photos: ["data:image/jpeg;base64,BBBB"] };
  state = { ...state, settings: { ...state.settings, slideshowSeconds: 20 } };
  const restored = parseImportedState(serializeState(state));
  assert.equal(restored.ok, true);
  assert.deepEqual(restored.state, state);
});
