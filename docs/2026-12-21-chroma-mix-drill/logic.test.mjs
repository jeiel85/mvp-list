import test from "node:test";
import assert from "node:assert/strict";
import {
  cmykToRgb,
  cmykToHex,
  rgbToLab,
  deltaE2000,
  deltaEForCmyk,
  scoreFromDeltaE,
  scoreLabel,
  targetFor,
  isTierUnlocked,
  unlockHint,
  addDays,
  computeStreak,
  summarize,
  formatKoreanDate,
  toDateStr,
  TIERS,
  MEMORY_PREVIEW_MS,
} from "./logic.js";

test("cmykToRgb mixes subtractively and clamps inputs", () => {
  assert.deepEqual(cmykToRgb({ c: 0, m: 0, y: 0, k: 0 }), { r: 255, g: 255, b: 255 });
  assert.deepEqual(cmykToRgb({ c: 100, m: 100, y: 100, k: 0 }), { r: 0, g: 0, b: 0 });
  assert.deepEqual(cmykToRgb({ c: 100, m: 0, y: 0, k: 0 }), { r: 0, g: 255, b: 255 });
  assert.deepEqual(cmykToRgb({ c: 0, m: 100, y: 0, k: 0 }), { r: 255, g: 0, b: 255 });
  assert.deepEqual(cmykToRgb({ c: 0, m: 0, y: 100, k: 0 }), { r: 255, g: 255, b: 0 });
  assert.deepEqual(cmykToRgb({ c: 0, m: 0, y: 0, k: 100 }), { r: 0, g: 0, b: 0 });
  assert.deepEqual(cmykToRgb({ c: -20, m: 150, y: 50, k: 0 }), { r: 255, g: 0, b: 128 });
});

test("cmykToHex produces uppercase six-digit hex", () => {
  assert.equal(cmykToHex({ c: 0, m: 0, y: 0, k: 0 }), "#FFFFFF");
  assert.equal(cmykToHex({ c: 100, m: 0, y: 0, k: 0 }), "#00FFFF");
  assert.match(cmykToHex({ c: 23, m: 47, y: 61, k: 9 }), /^#[0-9A-F]{6}$/);
});

test("rgbToLab gives known reference values", () => {
  const white = rgbToLab({ r: 255, g: 255, b: 255 });
  assert.ok(Math.abs(white.L - 100) < 0.01);
  assert.ok(Math.abs(white.a) < 0.01);
  assert.ok(Math.abs(white.b) < 0.01);
  const black = rgbToLab({ r: 0, g: 0, b: 0 });
  assert.ok(Math.abs(black.L) < 0.01);
  const red = rgbToLab({ r: 255, g: 0, b: 0 });
  assert.ok(Math.abs(red.L - 53.24) < 0.1);
  assert.ok(Math.abs(red.a - 80.09) < 0.1);
  assert.ok(Math.abs(red.b - 67.2) < 0.2);
});

test("deltaE2000 matches Sharma reference pairs", () => {
  const pairs = [
    [{ L: 50, a: 2.6772, b: -79.7751 }, { L: 50, a: 0, b: -82.7485 }, 2.0425],
    [{ L: 50, a: 3.1571, b: -77.2803 }, { L: 50, a: 0, b: -82.7485 }, 2.8615],
    [{ L: 50, a: 2.8361, b: -74.02 }, { L: 50, a: 0, b: -82.7485 }, 3.4412],
    [{ L: 50, a: -1.3802, b: -84.2814 }, { L: 50, a: 0, b: -82.7485 }, 1.0],
    [{ L: 60.2574, a: -34.0099, b: 36.2677 }, { L: 60.4626, a: -34.1751, b: 39.4387 }, 1.2644],
    [{ L: 2.0776, a: 0.0795, b: -1.135 }, { L: 0.9033, a: -0.0636, b: -0.5514 }, 0.9082],
  ];
  for (const [a, b, expected] of pairs) {
    assert.ok(Math.abs(deltaE2000(a, b) - expected) < 0.0002, `expected ${expected}`);
  }
});

test("deltaE is zero for identical colors and symmetric otherwise", () => {
  const a = { c: 30, m: 55, y: 20, k: 10 };
  const b = { c: 70, m: 15, y: 60, k: 5 };
  assert.equal(deltaEForCmyk(a, a), 0);
  assert.ok(Math.abs(deltaEForCmyk(a, b) - deltaEForCmyk(b, a)) < 1e-9);
  assert.ok(deltaEForCmyk(a, b) > 0);
});

test("scoreFromDeltaE maps perceptually and stays in 0..100", () => {
  assert.equal(scoreFromDeltaE(0), 100);
  assert.equal(scoreFromDeltaE(1), 95);
  assert.ok(scoreFromDeltaE(5) > scoreFromDeltaE(15));
  assert.ok(scoreFromDeltaE(15) > scoreFromDeltaE(40));
  assert.equal(scoreFromDeltaE(1000), 0);
  assert.equal(scoreFromDeltaE(Number.NaN), 0);
  assert.equal(scoreFromDeltaE(-3), 100);
  for (const dE of [0, 0.5, 2, 4.3, 12, 30, 90]) {
    const s = scoreFromDeltaE(dE);
    assert.ok(s >= 0 && s <= 100 && Number.isInteger(s));
  }
});

test("scoreLabel returns Korean feedback tiers", () => {
  assert.equal(scoreLabel(100), "완벽에 가까워요");
  assert.equal(scoreLabel(90), "아주 좋아요");
  assert.equal(scoreLabel(75), "꽤 잘 맞췄어요");
  assert.equal(scoreLabel(55), "조금 더 가까워질 수 있어요");
  assert.equal(scoreLabel(10), "다시 도전해 볼까요");
});

test("targetFor is deterministic per tier and date, and varies across days", () => {
  for (const tier of TIERS) {
    const a = targetFor(tier.id, "2026-12-21");
    const b = targetFor(tier.id, "2026-12-21");
    assert.deepEqual(a, b);
    assert.match(a.hex, /^#[0-9A-F]{6}$/);
    for (const ch of ["c", "m", "y", "k"]) {
      assert.ok(Number.isInteger(a[ch]) && a[ch] >= 0 && a[ch] <= 100);
    }
    assert.equal(a.hex, cmykToHex(a));
    assert.notDeepEqual(a, targetFor(tier.id, "2026-12-22"));
  }
  assert.notDeepEqual(targetFor("basic", "2026-12-21"), targetFor("mid", "2026-12-21"));
});

test("pro tier targets are vivid (one low channel, two high)", () => {
  for (let d = 1; d <= 28; d++) {
    const t = targetFor("pro", `2026-01-${String(d).padStart(2, "0")}`);
    const vals = [t.c, t.m, t.y].sort((x, y) => x - y);
    assert.ok(vals[0] <= 28);
    assert.ok(vals[1] >= 55);
    assert.ok(vals[2] >= 55);
    assert.ok(t.k <= 4);
  }
});

test("tiers unlock in order based on best score", () => {
  assert.equal(isTierUnlocked("basic", []), true);
  assert.equal(isTierUnlocked("mid", []), false);
  assert.equal(isTierUnlocked("pro", []), false);
  assert.equal(isTierUnlocked("mid", [{ tierId: "basic", score: 59 }]), false);
  assert.equal(isTierUnlocked("mid", [{ tierId: "basic", score: 60 }]), true);
  assert.equal(isTierUnlocked("pro", [{ tierId: "basic", score: 100 }]), false);
  assert.equal(isTierUnlocked("pro", [{ tierId: "mid", score: 69 }]), false);
  assert.equal(isTierUnlocked("pro", [{ tierId: "mid", score: 70 }]), true);
  assert.match(unlockHint("mid", [{ tierId: "basic", score: 42 }]), /60점 이상/);
  assert.match(unlockHint("mid", [{ tierId: "basic", score: 42 }]), /현재 최고 42점/);
  assert.equal(unlockHint("mid", [{ tierId: "basic", score: 80 }]), "잠금이 풀렸어요");
  assert.equal(unlockHint("basic", []), "");
});

test("date helpers handle month and year boundaries", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(addDays("2024-03-01", -1), "2024-02-29");
  assert.equal(formatKoreanDate("2026-12-21"), "12월 21일 월요일");
  assert.equal(formatKoreanDate("2026-12-20"), "12월 20일 일요일");
  const local = toDateStr(new Date(2026, 0, 5));
  assert.equal(local, "2026-01-05");
});

test("computeStreak counts consecutive days ending today or yesterday", () => {
  const today = "2026-12-21";
  assert.equal(computeStreak([], today), 0);
  assert.equal(computeStreak(["2026-12-21"], today), 1);
  assert.equal(computeStreak(["2026-12-21", "2026-12-20", "2026-12-19"], today), 3);
  assert.equal(computeStreak(["2026-12-21", "2026-12-20", "2026-12-20", "2026-12-18"], today), 2);
  assert.equal(computeStreak(["2026-12-20", "2026-12-19"], today), 2);
  assert.equal(computeStreak(["2026-12-19"], today), 0);
  assert.equal(computeStreak(["2026-12-21", "2026-11-30", "2026-12-01"], today), 1);
  assert.equal(computeStreak(["2026-12-31", "2026-12-30"], "2027-01-01"), 2);
});

test("summarize aggregates attempts and per-tier bests", () => {
  const attempts = [
    { date: "2026-12-21", tierId: "basic", score: 80 },
    { date: "2026-12-20", tierId: "basic", score: 60 },
    { date: "2026-12-20", tierId: "mid", score: 75 },
  ];
  const s = summarize(attempts, "2026-12-21");
  assert.equal(s.total, 3);
  assert.equal(s.best, 80);
  assert.equal(s.average, 71.7);
  assert.equal(s.streak, 2);
  assert.equal(s.todayDone, true);
  assert.deepEqual(s.bestByTier, { basic: 80, mid: 75, pro: 0 });
  const empty = summarize([], "2026-12-21");
  assert.deepEqual(empty, {
    total: 0,
    best: 0,
    average: 0,
    streak: 0,
    bestByTier: { basic: 0, mid: 0, pro: 0 },
    todayDone: false,
  });
  assert.equal(MEMORY_PREVIEW_MS, 3000);
});
