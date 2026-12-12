import test from "node:test";
import assert from "node:assert/strict";
import {
  TOKENS,
  CONTRAST_PAIRS,
  parseHex,
  normalizeHex,
  validateHex,
  rgbToHex,
  contrastRatio,
  contrastGrade,
  mix,
  shiftColor,
  generatePalette,
  applyOverrides,
  tokenContrasts,
  pairsForToken,
  exportCSS,
  exportJSON,
  parseSavedPalettes,
  simulateColorblind,
  hslToHex,
  ensureContrast,
  relativeLuminance,
} from "./logic.js";

const KEYS = TOKENS.map((t) => t.key);

test("parseHex accepts 3/6 digit hex with or without hash", () => {
  assert.deepEqual(parseHex("#abc"), { r: 170, g: 187, b: 204 });
  assert.deepEqual(parseHex("4f46e5"), { r: 79, g: 70, b: 229 });
  assert.equal(parseHex("#12345"), null);
  assert.equal(parseHex("nope"), null);
  assert.equal(parseHex(null), null);
});

test("normalizeHex and rgbToHex normalize casing", () => {
  assert.equal(normalizeHex("#ABC"), "#aabbcc");
  assert.equal(rgbToHex({ r: 255, g: 0, b: 16 }), "#ff0010");
  assert.equal(normalizeHex("zzz"), null);
});

test("validateHex returns friendly Korean errors", () => {
  assert.equal(validateHex("").ok, false);
  assert.match(validateHex("").error, /입력/);
  assert.equal(validateHex("#12").ok, false);
  assert.match(validateHex("#12").error, /6자리/);
  assert.deepEqual(validateHex(" #4F46E5 "), { ok: true, value: "#4f46e5" });
});

test("relative luminance and contrast ratio extremes", () => {
  assert.equal(relativeLuminance("#000000"), 0);
  assert.equal(relativeLuminance("#ffffff"), 1);
  assert.equal(contrastRatio("#000000", "#ffffff"), 21);
  assert.equal(contrastRatio("#777777", "#777777"), 1);
});

test("contrastGrade maps WCAG thresholds", () => {
  assert.equal(contrastGrade(21).grade, "AAA");
  assert.equal(contrastGrade(7).grade, "AAA");
  assert.equal(contrastGrade(4.5).grade, "AA");
  assert.equal(contrastGrade(3).grade, "AA 큰 글자");
  assert.equal(contrastGrade(2.99).grade, "미달");
  assert.equal(contrastGrade(0).ok, false);
});

test("mix interpolates and clamps", () => {
  assert.equal(mix("#000000", "#ffffff", 0.5), "#808080");
  assert.equal(mix("#000000", "#ffffff", -1), "#000000");
  assert.equal(mix("#000000", "#ffffff", 3), "#ffffff");
  assert.equal(mix("zzz", "#ffffff", 0.5), null);
});

test("shiftColor darkens, lightens and is identity at zero", () => {
  const light = shiftColor("#808080", 50);
  const dark = shiftColor("#808080", -50);
  assert.ok(relativeLuminance(light) > relativeLuminance("#808080"));
  assert.ok(relativeLuminance(dark) < relativeLuminance("#808080"));
  assert.equal(shiftColor("#aabbcc", 0), "#aabbcc");
  assert.equal(shiftColor("nope", 10), null);
});

test("generatePalette is deterministic and complete", () => {
  const a = generatePalette("#4f46e5");
  const b = generatePalette("4F46E5");
  assert.deepEqual(a, b);
  for (const mode of ["light", "dark"]) {
    assert.deepEqual(Object.keys(a[mode]).sort(), [...KEYS].sort());
    for (const key of KEYS) assert.match(a[mode][key], /^#[0-9a-f]{6}$/);
  }
});

test("generated text pairs meet their WCAG targets", () => {
  for (const brand of ["#4f46e5", "#0e7490", "#fde047", "#111111", "#e5e7eb"]) {
    const p = generatePalette(brand);
    for (const mode of ["light", "dark"]) {
      const t = p[mode];
      assert.ok(contrastRatio(t.text, t.background) >= 7, `${brand} ${mode} text`);
      assert.ok(
        contrastRatio(t.textMuted, t.surface) >= 4.5,
        `${brand} ${mode} muted`,
      );
      assert.ok(
        contrastRatio(t.onPrimary, t.primary) >= 4.5,
        `${brand} ${mode} onPrimary`,
      );
      assert.ok(
        contrastRatio(t.primary, t.background) >= 3,
        `${brand} ${mode} primary`,
      );
      for (const key of ["success", "warning", "danger"]) {
        assert.ok(
          contrastRatio(t[key], t.surface) >= 4.5,
          `${brand} ${mode} ${key}`,
        );
      }
    }
  }
});

test("ensureContrast reaches target without breaking hex format", () => {
  const out = ensureContrast("#dddddd", "#ffffff", 4.5);
  assert.match(out, /^#[0-9a-f]{6}$/);
  assert.ok(contrastRatio(out, "#ffffff") >= 4.5);
});

test("applyOverrides changes only nudged tokens", () => {
  const base = generatePalette("#4f46e5");
  const out = applyOverrides(base, { light: { text: 20 } });
  assert.notEqual(out.light.text, base.light.text);
  assert.equal(out.light.textMuted, base.light.textMuted);
  assert.equal(out.dark.text, base.dark.text);
  assert.equal(base.light.text, generatePalette("#4f46e5").light.text);
  const untouched = applyOverrides(base, { light: { text: 0 } });
  assert.equal(untouched.light.text, base.light.text);
});

test("tokenContrasts and pairsForToken expose ratios and grades", () => {
  const tokens = generatePalette("#4f46e5").light;
  const rows = tokenContrasts(tokens);
  assert.equal(rows.length, CONTRAST_PAIRS.length);
  for (const row of rows) {
    assert.ok(row.ratio > 0);
    assert.ok(["AAA", "AA", "AA 큰 글자", "미달"].includes(row.grade));
  }
  assert.ok(pairsForToken("text", tokens).some((p) => p.bg === "background"));
});

test("exportCSS contains both mode blocks and every token", () => {
  const p = generatePalette("#4f46e5");
  const css = exportCSS(p, "테스트 팔레트");
  assert.match(css, /:root \{/);
  assert.match(css, /\[data-theme="dark"\] \{/);
  assert.match(css, /테스트 팔레트/);
  for (const t of TOKENS) {
    assert.ok(css.includes(`--color-${t.key}: ${p.light[t.key]};`));
    assert.ok(css.includes(`--color-${t.key}: ${p.dark[t.key]};`));
  }
});

test("exportJSON is valid JSON with both modes", () => {
  const p = generatePalette("#0e7490");
  const parsed = JSON.parse(exportJSON(p, "바다"));
  assert.equal(parsed.name, "바다");
  assert.deepEqual(parsed.modes.light, p.light);
  assert.deepEqual(parsed.modes.dark, p.dark);
});

test("parseSavedPalettes rejects garbage and sanities valid records", () => {
  assert.deepEqual(parseSavedPalettes("not json"), []);
  assert.deepEqual(parseSavedPalettes(null), []);
  assert.deepEqual(parseSavedPalettes({}), []);
  const p = generatePalette("#7e22ce");
  const raw = JSON.stringify([
    { id: "a", name: " 보라 밤 ", brand: "#7E22CE", createdAt: "2026-01-01", ...p },
    { id: "b", name: "", brand: "#7e22ce", ...p },
    { id: "c", name: "깨진", brand: "nope", ...p },
    { id: "d", name: "토큰 없음", brand: "#7e22ce", light: {}, dark: {} },
  ]);
  const saved = parseSavedPalettes(raw);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].name, "보라 밤");
  assert.equal(saved[0].brand, "#7e22ce");
  assert.equal(saved[0].light.text, p.light.text);
});

test("color-blind simulation returns valid colors", () => {
  for (const type of ["protanopia", "deuteranopia", "tritanopia", "achromatopsia", "none"]) {
    assert.match(simulateColorblind("#be123c", type), /^#[0-9a-f]{6}$/);
  }
  const gray = parseHex(simulateColorblind("#be123c", "achromatopsia"));
  assert.equal(gray.r, gray.g);
  assert.equal(gray.g, gray.b);
  assert.equal(simulateColorblind("zzz", "protanopia"), null);
  assert.match(simulateColorblind("#be123c", "unknown"), /^#[0-9a-f]{6}$/);
});

test("hslToHex converts primary hues", () => {
  assert.equal(hslToHex(0, 100, 50), "#ff0000");
  assert.equal(hslToHex(120, 100, 50), "#00ff00");
  assert.equal(hslToHex(-120, 100, 50), "#0000ff");
});
