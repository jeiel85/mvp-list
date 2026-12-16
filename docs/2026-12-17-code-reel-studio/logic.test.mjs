import test from "node:test";
import assert from "node:assert/strict";
import {
  ASPECTS,
  ASPECT_ORDER,
  DEFAULT_SETTINGS,
  LANGUAGES,
  SAMPLE_CODE,
  THEMES,
  caretPosition,
  computeView,
  durationMs,
  exportFilename,
  formatDuration,
  layoutCode,
  normalizeCode,
  parseSaved,
  serializeSaved,
  tokenize,
  tokensUpTo,
  validateCode,
  validateSettings,
} from "./logic.js";

const textOf = (line) => line.map((t) => t.text).join("");

test("normalizeCode converts line endings and expands tabs", () => {
  assert.equal(normalizeCode("a\r\n\tb\rc"), "a\n  b\nc");
  assert.equal(normalizeCode(null), "");
});

test("JavaScript tokenizer colors keywords, numbers, strings and comments", () => {
  const code = 'const x = 42; // hi\nconsole.log("ok");';
  const lines = tokenize(code, "javascript");
  assert.equal(lines.length, 2);
  assert.equal(textOf(lines[0]), "const x = 42; // hi");
  assert.equal(textOf(lines[1]), 'console.log("ok");');
  assert.ok(lines[0].some((t) => t.type === "keyword" && t.text === "const"));
  assert.ok(lines[0].some((t) => t.type === "number" && t.text === "42"));
  assert.ok(lines[0].some((t) => t.type === "comment" && t.text === "// hi"));
  assert.ok(lines[1].some((t) => t.type === "string" && t.text === '"ok"'));
  assert.ok(lines[1].some((t) => t.type === "function" && t.text === "log"));
});

test("JavaScript block comments keep state across lines", () => {
  const lines = tokenize("/* one\ntwo */ let a = 1;", "javascript");
  assert.equal(lines.length, 2);
  assert.equal(lines[0][0].type, "comment");
  assert.equal(lines[1][0].type, "comment");
  assert.equal(lines[1][0].text, "two */");
  assert.ok(lines[1].some((t) => t.type === "keyword" && t.text === "let"));
});

test("Python tokenizer handles comments, defs and triple-quoted strings", () => {
  const lines = tokenize('# note\ndef greet(name):\n    return """doc\nline"""', "python");
  assert.equal(lines.length, 4);
  assert.equal(lines[0][0].type, "comment");
  assert.ok(lines[1].some((t) => t.type === "keyword" && t.text === "def"));
  assert.ok(lines[1].some((t) => t.type === "function" && t.text === "greet"));
  assert.equal(lines[2][0].type, "plain");
  assert.ok(lines[2].some((t) => t.type === "keyword" && t.text === "return"));
  assert.equal(lines[3][0].type, "string");
  assert.equal(lines[3][0].text, 'line"""');
});

test("plain text mode leaves every line unstyled", () => {
  const lines = tokenize('const x = "a"; // b', "plain");
  assert.equal(lines.length, 1);
  assert.ok(lines[0].every((t) => t.type === "plain"));
  assert.equal(textOf(lines[0]), 'const x = "a"; // b');
});

test("layoutCode wraps long lines and tracks global start offsets", () => {
  const tokens = [[{ text: "abcdef", type: "plain" }, { text: "gh", type: "keyword" }]];
  const { segments, lineFirstRow, cols } = layoutCode(tokens, 4);
  assert.equal(cols, 4);
  assert.equal(segments.length, 2);
  assert.equal(textOf(segments[0].tokens), "abcd");
  assert.equal(textOf(segments[1].tokens), "efgh");
  assert.equal(segments[1].tokens[1].type, "keyword");
  assert.equal(segments[0].start, 0);
  assert.equal(segments[1].start, 4);
  assert.deepEqual(lineFirstRow, [0]);
});

test("layoutCode keeps empty lines and offsets newline characters", () => {
  const tokens = [
    [{ text: "abc", type: "plain" }],
    [],
    [{ text: "de", type: "plain" }],
  ];
  const { segments, lineFirstRow } = layoutCode(tokens, 20);
  assert.equal(segments.length, 3);
  assert.deepEqual(lineFirstRow, [0, 1, 2]);
  assert.deepEqual(segments[1].tokens, []);
  assert.equal(segments[0].start, 0);
  assert.equal(segments[1].start, 4);
  assert.equal(segments[2].start, 5);
});

test("layoutCode does not add a phantom row on an exact wrap", () => {
  const { segments, lineFirstRow } = layoutCode([[{ text: "abcdefgh", type: "plain" }]], 4);
  assert.equal(segments.length, 2);
  assert.deepEqual(lineFirstRow, [0]);
});

test("tokensUpTo reveals only the typed prefix", () => {
  const tokens = [[{ text: "abcdef", type: "plain" }, { text: "gh", type: "keyword" }]];
  const { segments } = layoutCode(tokens, 4);
  assert.deepEqual(tokensUpTo(segments[1], 5).map((t) => t.text), ["e"]);
  assert.deepEqual(tokensUpTo(segments[1], 6).map((t) => t.text), ["ef"]);
  assert.deepEqual(tokensUpTo(segments[1], 2), []);
});

test("caretPosition follows typed characters across newlines", () => {
  const code = "ab\ncd\nef";
  assert.deepEqual(caretPosition(code, 0), { line: 0, col: 0 });
  assert.deepEqual(caretPosition(code, 2), { line: 0, col: 2 });
  assert.deepEqual(caretPosition(code, 3), { line: 1, col: 0 });
  assert.deepEqual(caretPosition(code, 5), { line: 1, col: 2 });
  assert.deepEqual(caretPosition(code, 6), { line: 2, col: 0 });
  assert.deepEqual(caretPosition(code, 999), { line: 2, col: 2 });
});

test("computeView auto-scrolls to keep the caret visible", () => {
  const segments = Array.from({ length: 10 }, (_, i) => ({ line: i, start: i, tokens: [] }));
  assert.equal(computeView(segments, 0, 3).startRow, 0);
  assert.equal(computeView(segments, 5, 3).startRow, 3);
  assert.equal(computeView(segments, 9, 3).startRow, 7);
  const beyond = computeView(segments, 12, 3);
  assert.equal(beyond.totalRows, 13);
  assert.equal(beyond.startRow, 10);
  assert.equal(beyond.endRow, 13);
});

test("validateCode rejects empty and oversized input", () => {
  assert.equal(validateCode("   ").ok, false);
  assert.match(validateCode("").message, /먼저/);
  assert.equal(validateCode("x".repeat(20001)).ok, false);
  const good = validateCode("const a = 1;");
  assert.equal(good.ok, true);
  assert.equal(good.code, "const a = 1;");
});

test("validateSettings clamps numbers and falls back for unknown values", () => {
  const defaults = validateSettings(null);
  assert.deepEqual(defaults, { ...DEFAULT_SETTINGS });
  const odd = validateSettings({
    theme: "nope", language: "nope", aspect: "nope",
    fontSize: 99, speed: -3, lineNumbers: "yes",
  });
  assert.equal(odd.theme, DEFAULT_SETTINGS.theme);
  assert.equal(odd.language, DEFAULT_SETTINGS.language);
  assert.equal(odd.aspect, DEFAULT_SETTINGS.aspect);
  assert.equal(odd.fontSize, 32);
  assert.equal(odd.speed, 4);
  assert.equal(odd.lineNumbers, true);
  const custom = validateSettings({ theme: "paper", language: "python", aspect: "vertical", fontSize: 22, speed: 30, lineNumbers: false });
  assert.deepEqual(custom, { theme: "paper", language: "python", aspect: "vertical", fontSize: 22, speed: 30, lineNumbers: false });
});

test("saved-state parsing is defensive and round-trips", () => {
  assert.equal(parseSaved("not json"), null);
  assert.equal(parseSaved("[]"), null);
  assert.equal(parseSaved(""), null);
  const raw = serializeSaved("let a = 1;", { ...DEFAULT_SETTINGS, theme: "dusk" });
  const parsed = parseSaved(raw);
  assert.equal(parsed.code, "let a = 1;");
  assert.equal(parsed.settings.theme, "dusk");
  assert.deepEqual(parsed.settings, { ...DEFAULT_SETTINGS, theme: "dusk" });
});

test("duration helpers produce readable estimates", () => {
  assert.equal(durationMs("abc", 10, 0), 300);
  assert.equal(durationMs("", 10), 700);
  assert.equal(formatDuration(700), "1초");
  assert.equal(formatDuration(65000), "1분 5초");
  assert.equal(formatDuration(120000), "2분");
});

test("exportFilename is stable for a given date", () => {
  assert.equal(exportFilename(new Date(2026, 11, 17, 9, 5)), "code-reel-20261217-0905.webm");
});

test("themes, aspects and languages are complete", () => {
  for (const theme of Object.values(THEMES)) {
    for (const key of ["plain", "keyword", "string", "comment", "number", "function", "operator", "punctuation"]) {
      assert.match(theme.tokens[key], /^#[0-9a-f]{6}$/i);
    }
  }
  assert.deepEqual(ASPECT_ORDER, Object.keys(ASPECTS));
  assert.equal(ASPECTS.vertical.width, 720);
  assert.equal(ASPECTS.vertical.height, 1280);
  assert.deepEqual(LANGUAGES.map((l) => l.id), ["javascript", "python", "plain"]);
});

test("sample code validates and tokenizes", () => {
  assert.equal(validateCode(SAMPLE_CODE).ok, true);
  const lines = tokenize(SAMPLE_CODE, "javascript");
  assert.ok(lines.length > 5);
  assert.ok(lines.some((line) => line.some((t) => t.type === "keyword")));
});
