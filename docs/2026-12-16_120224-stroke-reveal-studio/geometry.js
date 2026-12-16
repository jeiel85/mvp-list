// Pure helpers for reading an SVG string: attributes, drawable elements,
// inherited paint, sanitising and a small analysis summary.
import { estimatePathLength } from "./path.js";

export const DRAWABLE_TAGS = new Set([
  "path", "circle", "rect", "line", "polyline", "polygon", "ellipse",
]);

export function parseAttributes(text) {
  const attrs = {};
  const re = /([a-zA-Z_:][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let match;
  while ((match = re.exec(text || ""))) {
    attrs[match[1].toLowerCase()] = match[3] !== undefined ? match[3] : match[4];
  }
  return attrs;
}

export function parseStyle(text) {
  const out = {};
  if (!text) return out;
  for (const part of String(text).split(";")) {
    const at = part.indexOf(":");
    if (at < 0) continue;
    const key = part.slice(0, at).trim().toLowerCase();
    const value = part.slice(at + 1).trim();
    if (key) out[key] = value;
  }
  return out;
}

function isPaint(value) {
  if (typeof value !== "string") return false;
  const v = value.trim().toLowerCase();
  return v !== "" && v !== "none" && v !== "transparent";
}

function numberAttr(attrs, key) {
  const n = Number.parseFloat(attrs[key]);
  return Number.isFinite(n) ? n : 0;
}

function distance(x1, y1, x2, y2) {
  return Math.hypot(x2 - x1, y2 - y1);
}

function pointsLength(text, close) {
  const nums = [];
  const re = /[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g;
  let match;
  while ((match = re.exec(text || ""))) nums.push(Number.parseFloat(match[0]));
  if (nums.length < 4) return 0;
  let length = 0;
  for (let k = 2; k + 1 < nums.length; k += 2) {
    length += distance(nums[k - 2], nums[k - 1], nums[k], nums[k + 1]);
  }
  if (close) {
    length += distance(nums[nums.length - 2], nums[nums.length - 1], nums[0], nums[1]);
  }
  return length;
}

export function estimateElementLength(tag, attrs) {
  switch (tag) {
    case "path":
      return estimatePathLength(attrs.d || "");
    case "line":
      return distance(
        numberAttr(attrs, "x1"), numberAttr(attrs, "y1"),
        numberAttr(attrs, "x2"), numberAttr(attrs, "y2"),
      );
    case "circle":
      return 2 * Math.PI * Math.abs(numberAttr(attrs, "r"));
    case "ellipse": {
      const rx = Math.abs(numberAttr(attrs, "rx"));
      const ry = Math.abs(numberAttr(attrs, "ry"));
      if (!rx || !ry) return 0;
      return Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
    }
    case "rect":
      return 2 * (Math.abs(numberAttr(attrs, "width")) + Math.abs(numberAttr(attrs, "height")));
    case "polyline":
      return pointsLength(attrs.points, false);
    case "polygon":
      return pointsLength(attrs.points, true);
    default:
      return 0;
  }
}

// Walks tags in order so a stroke/fill on a parent <g> is inherited by
// its children, which is how most hand-written logos are structured.
export function extractDrawables(svgText) {
  const drawables = [];
  const stack = [{ stroke: null, fill: null }];
  const re = /<\s*(\/?)\s*([a-zA-Z][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  let match;
  while ((match = re.exec(String(svgText)))) {
    const closing = match[1] === "/";
    const tag = match[2].toLowerCase();
    const rawAttrs = match[3] || "";
    const selfClosing = /\/\s*$/.test(rawAttrs);

    if (closing) {
      if (tag !== "svg" && stack.length > 1) stack.pop();
      continue;
    }

    const attrs = parseAttributes(rawAttrs.replace(/\/\s*$/, ""));
    const parent = stack[stack.length - 1];
    const style = parseStyle(attrs.style);
    const ownStroke = attrs.stroke !== undefined ? attrs.stroke : style.stroke;
    const ownFill = attrs.fill !== undefined ? attrs.fill : style.fill;
    const stroke = ownStroke !== undefined ? ownStroke : parent.stroke;
    const fill = ownFill !== undefined ? ownFill : parent.fill;

    if (DRAWABLE_TAGS.has(tag)) {
      drawables.push({
        tag,
        attrs,
        index: drawables.length,
        stroke: stroke ?? null,
        fill: fill ?? null,
        hasStroke: isPaint(stroke),
        hasFill: isPaint(fill),
        length: estimateElementLength(tag, attrs),
      });
    }

    if (!selfClosing) {
      stack.push({ stroke: stroke ?? null, fill: fill ?? null });
    }
  }
  return drawables;
}

export function sanitizeSvg(raw) {
  let s = String(raw ?? "").trim();
  if (!s) return "";

  s = s.replace(/<\s*script\b[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, "");
  s = s.replace(/<\s*script\b[^>]*\/?>/gi, "");
  for (const tag of ["foreignObject", "iframe", "object", "embed", "audio", "video", "image", "link", "meta"]) {
    s = s.replace(new RegExp(`<\\s*${tag}\\b[^>]*>[\\s\\S]*?<\\s*\\/\\s*${tag}\\s*>`, "gi"), "");
    s = s.replace(new RegExp(`<\\s*${tag}\\b[^>]*\\/?>`, "gi"), "");
  }
  s = s.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  s = s.replace(/\spathLength\s*=\s*("[^"]*"|'[^']*')/gi, "");
  s = s.replace(/@import[^;]+;/gi, "");
  s = s.replace(/url\(\s*(["']?)(?:https?:)?\/\/[^)]*\)/gi, "none");
  s = s.replace(/\s(href|xlink:href)\s*=\s*("|')\s*(?:https?:)?\/\/[^"']*\2/gi, "");
  s = s.replace(/\s(href|xlink:href)\s*=\s*("|')\s*javascript:[^"']*\2/gi, "");
  return s;
}

export function analyzeSvg(raw) {
  const svg = sanitizeSvg(raw);
  if (!svg) return { ok: false, error: "SVG 내용이 비어 있습니다." };
  if (!/<svg\b/i.test(svg)) return { ok: false, error: "<svg> 태그를 찾지 못했습니다." };
  if (!/<\/svg\s*>/i.test(svg)) return { ok: false, error: "</svg> 닫는 태그가 없습니다." };

  const drawables = extractDrawables(svg);
  if (!drawables.length) {
    return { ok: false, error: "그릴 수 있는 도형(path, circle 등)을 찾지 못했습니다." };
  }
  const strokeCount = drawables.filter((d) => d.hasStroke).length;
  if (strokeCount === 0) {
    return { ok: false, error: "stroke가 있는 선을 찾지 못했습니다. stroke 속성을 확인해 주세요." };
  }
  const fillCount = drawables.filter((d) => d.hasFill).length;
  const totalLength = drawables.reduce((sum, d) => sum + d.length, 0);
  const viewBoxMatch = svg.match(/<svg\b[^>]*\bviewBox\s*=\s*("([^"]*)"|'([^']*)')/i);
  const viewBox = viewBoxMatch ? (viewBoxMatch[2] ?? viewBoxMatch[3] ?? "") : "";
  return { ok: true, svg, drawables, strokeCount, fillCount, totalLength, viewBox };
}
