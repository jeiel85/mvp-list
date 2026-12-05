import test from "node:test";
import assert from "node:assert/strict";
import {
  LIMITS,
  GAUGES,
  CROSS_GAUGES,
  crossCountGauge,
  resolveGauge,
  PALETTE_PRESETS,
  clampInt,
  validateText,
  cropBitmap,
  scaleBitmap,
  resampleBitmap,
  layoutChart,
  colorize,
  rowRuns,
  buildInstructions,
  computeStats,
  estimateYarn,
  createProject,
  projectGaugeLabel,
  addProject,
  removeProject,
  parseProjects,
} from "./logic.js";
import { decomposeHangul, isHangulSyllable } from "./hangul.js";

test("validateText trims and collapses whitespace", () => {
  assert.deepEqual(validateText("  봄   민지  "), {
    ok: true,
    text: "봄 민지",
    message: "",
  });
});

test("validateText rejects empty input with a clear Korean message", () => {
  const result = validateText("   ");
  assert.equal(result.ok, false);
  assert.match(result.message, /문구를 입력/);
});

test("validateText counts characters, not UTF-16 units", () => {
  assert.equal(validateText("가".repeat(24)).ok, true);
  const tooLong = validateText("가".repeat(25));
  assert.equal(tooLong.ok, false);
  assert.match(tooLong.message, /24자 이내/);
});

test("validateText rejects unsupported characters with a clear message", () => {
  const result = validateText("봄😀");
  assert.equal(result.ok, false);
  assert.match(result.message, /지원하지 않는 글자 ‘😀’/);
  assert.equal(validateText("Hello, 2026!").ok, true);
});

test("clampInt falls back and bounds values", () => {
  assert.equal(clampInt("48", 16, 120, 48), 48);
  assert.equal(clampInt("2", 16, 120, 48), 16);
  assert.equal(clampInt("999", 16, 120, 48), 120);
  assert.equal(clampInt("nope", 6, 22, 12), 12);
});

test("cropBitmap removes empty borders and handles blank input", () => {
  const cropped = cropBitmap([
    [0, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 0],
  ]);
  assert.deepEqual(cropped, [
    [1, 0],
    [0, 1],
  ]);
  assert.deepEqual(cropBitmap([[0, 0]]), []);
  assert.deepEqual(cropBitmap([]), []);
});

test("scaleBitmap uses nearest neighbour and exact dimensions", () => {
  const scaled = scaleBitmap(
    [
      [1, 0],
      [0, 1],
    ],
    4,
    4,
  );
  assert.deepEqual(scaled, [
    [1, 1, 0, 0],
    [1, 1, 0, 0],
    [0, 0, 1, 1],
    [0, 0, 1, 1],
  ]);
});

test("layoutChart centers the motif with padding", () => {
  const chart = layoutChart(
    [
      [1, 1, 1],
      [1, 1, 1],
    ],
    { cols: 16, letterHeight: 6, padding: 2 },
  );
  assert.equal(chart.ok, true);
  assert.equal(chart.cols, 16);
  assert.equal(chart.rows, 10);
  assert.equal(chart.motifW, 9);
  assert.equal(chart.motifH, 6);
  assert.equal(chart.x, 3);
  assert.equal(chart.cells[2][3], 1);
  assert.equal(chart.cells[1][3], 0);
  assert.equal(chart.cells[7][8], 1);
  assert.equal(chart.cells[8][3], 0);
});

test("layoutChart shrinks motifs that are too wide", () => {
  const bitmap = Array.from({ length: 4 }, () => Array(60).fill(1));
  const chart = layoutChart(bitmap, { cols: 20, letterHeight: 20, padding: 2 });
  assert.equal(chart.ok, true);
  assert.ok(chart.motifW <= 16);
  assert.equal(chart.motifW, 16);
  assert.equal(chart.rows, chart.motifH + 4);
});

test("layoutChart reports blank bitmaps instead of throwing", () => {
  const chart = layoutChart([], { cols: 40 });
  assert.equal(chart.ok, false);
  assert.match(chart.message, /바꾸지 못했어요/);
});

test("rowRuns groups identical neighbours", () => {
  assert.deepEqual(rowRuns([0, 0, 1, 1, 1, 0]), [
    { colorIndex: 0, length: 2 },
    { colorIndex: 1, length: 3 },
    { colorIndex: 0, length: 1 },
  ]);
});

test("colorize assigns background and two color bands", () => {
  const cells = [
    [1, 0],
    [1, 0],
    [1, 0],
    [1, 0],
  ];
  const colors = PALETTE_PRESETS[0].colors.slice(0, 3);
  const result = colorize(cells, colors);
  assert.deepEqual(result.counts, [4, 2, 2]);
  assert.deepEqual(result.cells, [
    [1, 0],
    [1, 0],
    [2, 0],
    [2, 0],
  ]);
});

test("colorize keeps every motif stitch in the single accent color", () => {
  const result = colorize([[1, 0, 1]], PALETTE_PRESETS[3].colors);
  assert.deepEqual(result.cells, [[1, 0, 1]]);
  assert.deepEqual(result.counts, [1, 2]);
});

test("buildInstructions reads knitting bottom-up and right-to-left", () => {
  const cells = [
    [1, 0],
    [0, 1],
  ];
  const colors = PALETTE_PRESETS[3].colors;
  const instructions = buildInstructions(cells, colors, "knit");
  assert.equal(instructions.length, 2);
  assert.equal(instructions[0].text, "1단: 1코 먹 · 1코 한지");
  assert.equal(instructions[1].text, "2단: 1코 한지 · 1코 먹");
});

test("buildInstructions reads cross-stitch top-down and left-to-right", () => {
  const cells = [
    [1, 0],
    [0, 1],
  ];
  const instructions = buildInstructions(cells, PALETTE_PRESETS[3].colors, "cross");
  assert.equal(instructions[0].text, "1단: 1코 먹 · 1코 한지");
  assert.equal(instructions[1].text, "2단: 1코 한지 · 1코 먹");
});

test("computeStats calculates gauge dimensions and color counts", () => {
  const cells = Array.from({ length: 30 }, () => Array(22).fill(0));
  cells[0][0] = 1;
  const stats = computeStats(cells, PALETTE_PRESETS[3].colors, GAUGES[1]);
  assert.equal(stats.rows, 30);
  assert.equal(stats.cols, 22);
  assert.equal(stats.totalStitches, 660);
  assert.equal(stats.widthCm, 10);
  assert.equal(stats.heightCm, 10);
  assert.deepEqual(stats.counts, [659, 1]);
});

test("computeStats survives a missing gauge", () => {
  const stats = computeStats([[1]], PALETTE_PRESETS[3].colors, null);
  assert.ok(stats.widthCm > 0);
  assert.ok(stats.heightCm > 0);
});

test("createProject normalizes invalid settings", () => {
  const project = createProject(
    {
      name: "  ",
      text: " 봄 ",
      cols: "9999",
      letterHeight: "1",
      mode: "weird",
      gaugeId: "nope",
      palette: [{ hex: "#111111", name: "" }],
    },
    "p1",
    "2026-12-03T00:00:00.000Z",
  );
  assert.equal(project.name, "봄");
  assert.equal(project.text, " 봄 ");
  assert.equal(project.cols, LIMITS.colsMax);
  assert.equal(project.letterHeight, LIMITS.letterMin);
  assert.equal(project.mode, "knit");
  assert.equal(project.gaugeId, "dk");
  assert.deepEqual(project.palette, [{ hex: "#111111", name: "" }]);
});

test("addProject puts newest first, replaces duplicates, and caps size", () => {
  const base = [{ id: "a" }, { id: "b" }];
  const added = addProject(base, { id: "c" }, 2);
  assert.deepEqual(added.map((p) => p.id), ["c", "a"]);
  const replaced = addProject(base, { id: "b" }, 10);
  assert.deepEqual(replaced.map((p) => p.id), ["b", "a"]);
});

test("removeProject deletes only the requested id", () => {
  assert.deepEqual(removeProject([{ id: "a" }, { id: "b" }], "a"), [{ id: "b" }]);
  assert.deepEqual(removeProject(null, "x"), []);
});

test("parseProjects ignores broken storage data", () => {
  assert.deepEqual(parseProjects("{not json"), []);
  assert.deepEqual(parseProjects("{}"), []);
  assert.deepEqual(parseProjects("null"), []);
  const good = [
    { id: "1", name: "봄", text: "봄", palette: [{ hex: "#fff" }, { hex: "#000" }] },
    { id: "2", name: "bad", palette: [] },
  ];
  assert.deepEqual(parseProjects(JSON.stringify(good)).map((p) => p.id), ["1"]);
});

test("every palette preset is usable (2-6 colors, hex codes)", () => {
  assert.ok(PALETTE_PRESETS.length >= 3);
  for (const preset of PALETTE_PRESETS) {
    assert.ok(preset.colors.length >= LIMITS.paletteMin);
    assert.ok(preset.colors.length <= LIMITS.paletteMax);
    for (const color of preset.colors) {
      assert.match(color.hex, /^#[0-9a-f]{6}$/i);
      assert.ok(color.name.length > 0);
    }
  }
});

test("resampleBitmap averages source blocks when shrinking", () => {
  const result = resampleBitmap(
    [
      [1, 1, 0, 0],
      [1, 1, 0, 0],
      [0, 0, 1, 1],
      [0, 0, 1, 1],
    ],
    2,
    2,
    0.3,
  );
  assert.deepEqual(result, [
    [1, 0],
    [0, 1],
  ]);
});

test("resampleBitmap thresholds sparse coverage", () => {
  const sparse = [[1, 0, 0, 0]];
  assert.deepEqual(resampleBitmap(sparse, 1, 1, 0.3), [[0]]);
  assert.deepEqual(resampleBitmap(sparse, 1, 1, 0.2), [[1]]);
});

test("decomposeHangul splits syllables into initial, medial and final", () => {
  assert.deepEqual(decomposeHangul("봄"), { initial: 7, medial: 8, final: 16 });
  assert.deepEqual(decomposeHangul("한"), { initial: 18, medial: 0, final: 4 });
  assert.deepEqual(decomposeHangul("가"), { initial: 0, medial: 0, final: 0 });
  assert.equal(decomposeHangul("A"), null);
  assert.equal(isHangulSyllable("힣"), true);
  assert.equal(isHangulSyllable("ㄱ"), false);
});

test("crossCountGauge converts fabric count to stitches per 10cm", () => {
  const gauge = crossCountGauge(14);
  assert.equal(gauge.id, "aida-14");
  assert.equal(gauge.count, 14);
  assert.ok(Math.abs(gauge.stitches - (14 / 2.54) * 10) < 0.001);
  assert.equal(gauge.stitches, gauge.rows);
  assert.equal(crossCountGauge(999).count, 32);
});

test("CROSS_GAUGES covers 11, 14, 16 and 18 count", () => {
  assert.deepEqual(CROSS_GAUGES.map((g) => g.count), [11, 14, 16, 18]);
});

test("resolveGauge picks a gauge for the current craft", () => {
  assert.equal(resolveGauge({ mode: "knit", gaugeId: "dk" }).id, "dk");
  assert.equal(resolveGauge({ mode: "cross", gaugeId: "aida-16" }).count, 16);
  assert.equal(resolveGauge({ mode: "cross", gaugeId: "dk" }).id, "aida-14");
  const customCross = resolveGauge({
    mode: "cross",
    gaugeId: "custom",
    custom: { count: 18 },
  });
  assert.equal(customCross.id, "custom");
  assert.equal(customCross.count, 18);
  const customKnit = resolveGauge({
    mode: "knit",
    gaugeId: "custom",
    custom: { stitches: 25, rows: 33 },
  });
  assert.equal(customKnit.stitches, 25);
  assert.equal(customKnit.rows, 33);
});

test("estimateYarn returns per-color and total meters for knit", () => {
  const cells = Array.from({ length: 10 }, () => Array(10).fill(0));
  const yarn = estimateYarn(cells, PALETTE_PRESETS[3].colors, GAUGES[1], "knit");
  assert.equal(yarn.cmPerStitch, 1.82);
  assert.deepEqual(yarn.counts, [100, 0]);
  assert.deepEqual(yarn.perColorMeters, [1.82, 0]);
  assert.equal(yarn.totalMeters, 1.82);
});

test("estimateYarn uses a longer path per cross-stitch", () => {
  const cells = Array.from({ length: 10 }, () => Array(10).fill(0));
  const gauge = crossCountGauge(14);
  const yarn = estimateYarn(cells, PALETTE_PRESETS[3].colors, gauge, "cross");
  assert.equal(yarn.cmPerStitch, 1.18);
  assert.equal(yarn.totalMeters, 1.18);
});

test("createProject stores cross gauge and custom gauge values", () => {
  const custom = createProject(
    {
      name: "별",
      text: "별",
      mode: "cross",
      gaugeId: "custom",
      customGauge: { stitches: 1, rows: 999, count: 18 },
      palette: [{ hex: "#fff", name: "배경" }, { hex: "#000", name: "먹" }],
    },
    "p2",
    "2026-12-03T00:00:00.000Z",
  );
  assert.equal(custom.gaugeId, "custom");
  assert.deepEqual(custom.customGauge, { stitches: 4, rows: 80, count: 18 });
  const fallback = createProject(
    { text: "별", mode: "cross", gaugeId: "nope", palette: [] },
    "p3",
    "2026-12-03T00:00:00.000Z",
  );
  assert.equal(fallback.gaugeId, "aida-14");
});

test("estimateYarn scales cross-stitch yarn by strand count", () => {
  const cells = Array.from({ length: 10 }, () => Array(10).fill(0));
  const gauge = crossCountGauge(14);
  const one = estimateYarn(cells, PALETTE_PRESETS[3].colors, gauge, "cross", {
    strands: 1,
  });
  const three = estimateYarn(cells, PALETTE_PRESETS[3].colors, gauge, "cross", {
    strands: 3,
  });
  assert.equal(one.strands, 1);
  assert.equal(one.cmPerStitch, 0.59);
  assert.equal(one.totalMeters, 0.59);
  assert.equal(three.strands, 3);
  assert.equal(three.cmPerStitch, 1.77);
  assert.equal(three.totalMeters, 1.77);
});

test("estimateYarn adds the requested allowance to every estimate", () => {
  const cells = Array.from({ length: 10 }, () => Array(10).fill(0));
  const yarn = estimateYarn(cells, PALETTE_PRESETS[3].colors, GAUGES[1], "knit", {
    allowance: 20,
  });
  assert.equal(yarn.allowancePercent, 20);
  assert.equal(yarn.baseTotalMeters, 1.82);
  assert.equal(yarn.totalMeters, 2.18);
  assert.deepEqual(yarn.perColorMeters, [2.18, 0]);
});

test("createProject stores and clamps strand count and allowance", () => {
  const project = createProject(
    {
      text: "별",
      mode: "cross",
      gaugeId: "aida-14",
      strands: 9,
      allowance: 99,
      palette: [{ hex: "#fff", name: "배경" }, { hex: "#000", name: "먹" }],
    },
    "p4",
    "2026-12-03T00:00:00.000Z",
  );
  assert.equal(project.strands, 3);
  assert.equal(project.allowance, 20);
  const fallback = createProject(
    { text: "별", mode: "knit", gaugeId: "dk" },
    "p5",
    "2026-12-03T00:00:00.000Z",
  );
  assert.equal(fallback.strands, 2);
  assert.equal(fallback.allowance, 10);
});

test("projectGaugeLabel describes the saved gauge, count and strands", () => {
  const knit = createProject(
    { text: "봄", mode: "knit", gaugeId: "dk" },
    "p6",
    "2026-12-03T00:00:00.000Z",
  );
  assert.equal(projectGaugeLabel(knit), GAUGES[1].name);
  const cross = createProject(
    {
      text: "별",
      mode: "cross",
      gaugeId: "custom",
      strands: 3,
      customGauge: { count: 18 },
    },
    "p7",
    "2026-12-03T00:00:00.000Z",
  );
  assert.equal(projectGaugeLabel(cross), "직접 입력 · 18카운트 · 3가닥");
  assert.equal(projectGaugeLabel(null), "");
});
