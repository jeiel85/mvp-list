export const LANGUAGES = [
  { id: "javascript", labelKo: "JavaScript" },
  { id: "python", labelKo: "Python" },
  { id: "plain", labelKo: "일반 텍스트" },
];

export const ASPECTS = {
  wide: { id: "wide", labelKo: "가로 16:9", width: 1280, height: 720 },
  square: { id: "square", labelKo: "정사각 1:1", width: 1000, height: 1000 },
  vertical: { id: "vertical", labelKo: "세로 9:16", width: 720, height: 1280 },
};
export const ASPECT_ORDER = ["wide", "square", "vertical"];

export const THEMES = {
  midnight: {
    nameKo: "한밤",
    bg: "#0b1220",
    fg: "#e6edf7",
    gutter: "#4b6180",
    cursor: "#7dd3fc",
    accent: "#38bdf8",
    tokens: {
      plain: "#e6edf7", keyword: "#c084fc", string: "#86efac", comment: "#64748b",
      number: "#fbbf24", function: "#7dd3fc", operator: "#f472b6", punctuation: "#94a3b8",
    },
  },
  studio: {
    nameKo: "스튜디오",
    bg: "#11130f",
    fg: "#eef2e4",
    gutter: "#5f6b50",
    cursor: "#d7ff5f",
    accent: "#b6f04a",
    tokens: {
      plain: "#eef2e4", keyword: "#d7ff5f", string: "#ffcf70", comment: "#707a62",
      number: "#ff9d7a", function: "#7fe3d4", operator: "#f59bd1", punctuation: "#a7b398",
    },
  },
  paper: {
    nameKo: "종이",
    bg: "#f7f3e8",
    fg: "#26231c",
    gutter: "#a39a86",
    cursor: "#c2410c",
    accent: "#c2410c",
    tokens: {
      plain: "#26231c", keyword: "#9d174d", string: "#166534", comment: "#8a8271",
      number: "#b45309", function: "#1d4ed8", operator: "#7c3aed", punctuation: "#57534e",
    },
  },
  dusk: {
    nameKo: "노을",
    bg: "#1a1026",
    fg: "#f5e9ff",
    gutter: "#7a6395",
    cursor: "#ffb86b",
    accent: "#ff9d5c",
    tokens: {
      plain: "#f5e9ff", keyword: "#ff9d5c", string: "#9be7a8", comment: "#81709a",
      number: "#ffd166", function: "#8ecbff", operator: "#ff7eb6", punctuation: "#b9a6cf",
    },
  },
};

export const DEFAULT_SETTINGS = Object.freeze({
  theme: "midnight",
  language: "javascript",
  fontSize: 18,
  speed: 20,
  aspect: "wide",
  lineNumbers: true,
});

export const LIMITS = Object.freeze({
  minFontSize: 12,
  maxFontSize: 32,
  minSpeed: 4,
  maxSpeed: 60,
  maxChars: 20000,
  holdMs: 700,
});

export const SAMPLE_CODE = `// 코드 릴 공방 예제
function sumEven(numbers) {
  return numbers
    .filter((n) => n % 2 === 0)
    .reduce((acc, n) => acc + n, 0);
}

const values = [1, 2, 3, 4, 8, 13];
console.log(sumEven(values)); // 14`;

const JS_KEYWORDS = new Set([
  "const", "let", "var", "function", "return", "if", "else", "for", "while", "do",
  "switch", "case", "break", "continue", "new", "class", "extends", "super", "this",
  "import", "export", "from", "default", "async", "await", "try", "catch", "finally",
  "throw", "typeof", "instanceof", "in", "of", "delete", "void", "yield", "static",
  "true", "false", "null", "undefined",
]);
const PY_KEYWORDS = new Set([
  "def", "class", "return", "if", "elif", "else", "for", "while", "break", "continue",
  "import", "from", "as", "pass", "try", "except", "finally", "with", "lambda", "yield",
  "global", "nonlocal", "assert", "del", "raise", "in", "is", "not", "and", "or",
  "None", "True", "False", "async", "await", "self",
]);
const KEYWORDS = { javascript: JS_KEYWORDS, python: PY_KEYWORDS, plain: new Set() };
const LINE_COMMENT = { javascript: "//", python: "#" };

export function normalizeCode(rawCode) {
  return String(rawCode ?? "").replace(/\r\n?/g, "\n").replace(/\t/g, "  ");
}

function pushText(lines, type, text) {
  const parts = String(text).split("\n");
  for (let k = 0; k < parts.length; k++) {
    if (k > 0) lines.push([]);
    if (parts[k].length) lines[lines.length - 1].push({ text: parts[k], type });
  }
}

export function tokenize(rawCode, language = "javascript") {
  const code = normalizeCode(rawCode);
  const lang = KEYWORDS[language] ? language : "plain";
  if (lang === "plain") {
    return code.split("\n").map((line) => (line ? [{ text: line, type: "plain" }] : []));
  }
  const keywords = KEYWORDS[lang];
  const lineComment = LINE_COMMENT[lang] || null;
  const lines = [[]];
  let i = 0;
  while (i < code.length) {
    const ch = code[i];
    if (ch === "\n") { lines.push([]); i++; continue; }
    if (ch === " " || ch === "\t") {
      let j = i + 1;
      while (j < code.length && (code[j] === " " || code[j] === "\t")) j++;
      pushText(lines, "plain", code.slice(i, j));
      i = j; continue;
    }
    if (lang === "python" && (code.startsWith('"""', i) || code.startsWith("'''", i))) {
      const quote = code.slice(i, i + 3);
      const end = code.indexOf(quote, i + 3);
      const stop = end === -1 ? code.length : end + 3;
      pushText(lines, "string", code.slice(i, stop));
      i = stop; continue;
    }
    if (lang === "javascript" && code.startsWith("/*", i)) {
      const end = code.indexOf("*/", i + 2);
      const stop = end === -1 ? code.length : end + 2;
      pushText(lines, "comment", code.slice(i, stop));
      i = stop; continue;
    }
    if (lineComment && code.startsWith(lineComment, i)) {
      let end = code.indexOf("\n", i);
      if (end === -1) end = code.length;
      pushText(lines, "comment", code.slice(i, end));
      i = end; continue;
    }
    if (ch === '"' || ch === "'" || (lang === "javascript" && ch === "`")) {
      let j = i + 1;
      while (j < code.length) {
        if (code[j] === "\\") { j += 2; continue; }
        if (code[j] === ch) { j++; break; }
        if (ch !== "`" && code[j] === "\n") break;
        j++;
      }
      pushText(lines, "string", code.slice(i, j));
      i = j; continue;
    }
    const num = /^(?:0[xX][0-9a-fA-F]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(code.slice(i));
    if (num) { pushText(lines, "number", num[0]); i += num[0].length; continue; }
    const id = /^[A-Za-z_$][\w$]*/.exec(code.slice(i));
    if (id) {
      const word = id[0];
      let type = keywords.has(word) ? "keyword" : "plain";
      if (type === "plain") {
        let k = i + word.length;
        while (k < code.length && (code[k] === " " || code[k] === "\t")) k++;
        if (code[k] === "(") type = "function";
      }
      pushText(lines, type, word);
      i += word.length; continue;
    }
    if ("(){}[]".includes(ch)) { pushText(lines, "punctuation", ch); i++; continue; }
    if ("+-*/%=!<>&|^~?:;,.".includes(ch)) { pushText(lines, "operator", ch); i++; continue; }
    pushText(lines, "plain", ch);
    i++;
  }
  return lines;
}

export function layoutCode(tokenLines, maxCols = 48) {
  const cols = Math.max(4, Math.floor(Number(maxCols) || 48));
  const segments = [];
  const lineFirstRow = [];
  let globalIndex = 0;
  for (let li = 0; li < tokenLines.length; li++) {
    lineFirstRow[li] = segments.length;
    const tokens = tokenLines[li] || [];
    let segTokens = [];
    let col = 0;
    let consumed = 0;
    let segStart = globalIndex;
    for (const tok of tokens) {
      let offset = 0;
      const text = tok.text;
      while (offset < text.length) {
        const take = Math.min(cols - col, text.length - offset);
        segTokens.push({ text: text.slice(offset, offset + take), type: tok.type });
        offset += take;
        consumed += take;
        col += take;
        if (col >= cols) {
          segments.push({ line: li, start: segStart, tokens: segTokens });
          segTokens = [];
          col = 0;
          segStart = globalIndex + consumed;
        }
      }
    }
    if (tokens.length === 0 || segTokens.length > 0) {
      segments.push({ line: li, start: segStart, tokens: segTokens });
    }
    globalIndex += tokens.reduce((n, t) => n + t.text.length, 0) + 1;
  }
  return { segments, lineFirstRow, cols };
}

export function caretPosition(rawCode, typedCount) {
  const code = normalizeCode(rawCode);
  const n = Math.max(0, Math.min(code.length, Math.floor(Number(typedCount) || 0)));
  let line = 0;
  let lineStart = 0;
  for (let i = 0; i < n; i++) {
    if (code[i] === "\n") { line++; lineStart = i + 1; }
  }
  return { line, col: n - lineStart };
}

export function computeView(segments, caretRow, visibleRows) {
  const rows = Math.max(1, Math.floor(Number(visibleRows) || 1));
  const safeCaret = Math.max(0, Math.floor(Number(caretRow) || 0));
  const totalRows = Math.max(segments.length, safeCaret + 1);
  const maxStart = Math.max(0, totalRows - rows);
  let startRow = safeCaret >= rows ? safeCaret - rows + 1 : 0;
  startRow = Math.max(0, Math.min(startRow, maxStart));
  return { startRow, endRow: Math.min(totalRows, startRow + rows), totalRows };
}

export function tokensUpTo(segment, typedCount) {
  if (!segment) return [];
  const limit = Math.max(0, Math.floor(Number(typedCount) || 0) - segment.start);
  const out = [];
  let left = limit;
  for (const tok of segment.tokens) {
    if (left <= 0) break;
    if (tok.text.length <= left) { out.push(tok); left -= tok.text.length; }
    else { out.push({ text: tok.text.slice(0, left), type: tok.type }); left = 0; }
  }
  return out;
}

export function durationMs(rawCode, charsPerSec, holdMs = LIMITS.holdMs) {
  const code = normalizeCode(rawCode);
  const cps = Math.max(1, Number(charsPerSec) || 1);
  return Math.ceil((code.length / cps) * 1000) + Math.max(0, Number(holdMs) || 0);
}

export function formatDuration(ms) {
  const total = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  if (total < 60) return `${total}초`;
  const m = Math.floor(total / 60);
  const s = total % 60;
  return s ? `${m}분 ${s}초` : `${m}분`;
}

export function validateCode(rawCode) {
  if (typeof rawCode !== "string") return { ok: false, message: "코드를 읽을 수 없습니다." };
  const code = rawCode.replace(/\r\n?/g, "\n");
  if (!code.trim()) return { ok: false, message: "먼저 코드를 붙여넣어 주세요." };
  if (code.length > LIMITS.maxChars) {
    return { ok: false, message: `코드가 너무 깁니다. ${LIMITS.maxChars.toLocaleString("ko-KR")}자 이하로 줄여 주세요.` };
  }
  return { ok: true, code };
}

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function validateSettings(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    theme: Object.prototype.hasOwnProperty.call(THEMES, src.theme) ? src.theme : DEFAULT_SETTINGS.theme,
    language: LANGUAGES.some((l) => l.id === src.language) ? src.language : DEFAULT_SETTINGS.language,
    fontSize: clampInt(src.fontSize, LIMITS.minFontSize, LIMITS.maxFontSize, DEFAULT_SETTINGS.fontSize),
    speed: clampInt(src.speed, LIMITS.minSpeed, LIMITS.maxSpeed, DEFAULT_SETTINGS.speed),
    aspect: Object.prototype.hasOwnProperty.call(ASPECTS, src.aspect) ? src.aspect : DEFAULT_SETTINGS.aspect,
    lineNumbers: typeof src.lineNumbers === "boolean" ? src.lineNumbers : DEFAULT_SETTINGS.lineNumbers,
  };
}

export function parseSaved(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object" || Array.isArray(data)) return null;
    return {
      code: typeof data.code === "string" ? data.code.slice(0, LIMITS.maxChars) : "",
      settings: validateSettings(data.settings),
    };
  } catch {
    return null;
  }
}

export function serializeSaved(rawCode, settings) {
  return JSON.stringify({
    code: String(rawCode ?? "").slice(0, LIMITS.maxChars),
    settings: validateSettings(settings),
  });
}

export function exportFilename(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `code-reel-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.webm`;
}
