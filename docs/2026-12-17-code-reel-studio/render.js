import {
  ASPECTS,
  THEMES,
  caretPosition,
  computeView,
  layoutCode,
  normalizeCode,
  tokenize,
  tokensUpTo,
} from "./logic.js";

const FONT_STACK = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';
const BLINK_MS = 530;

let planCache = { key: "", plan: null };

function getPlan(ctx, opts, dims, charWidth, lineNumbers) {
  const key = [
    opts.code, opts.language, opts.fontSize, opts.aspect,
    lineNumbers ? 1 : 0, dims.width, dims.height,
  ].join("\u0001");
  if (planCache.key === key) return planCache.plan;
  const tokenLines = tokenize(opts.code, opts.language);
  const pad = Math.round(opts.fontSize * (dims.width / 800) * 1.5);
  const gutter = lineNumbers ? Math.max(2, String(tokenLines.length).length) * charWidth + Math.round(charWidth) : 0;
  const available = Math.max(charWidth * 8, dims.width - pad * 2 - gutter);
  const maxCols = Math.max(8, Math.floor(available / charWidth));
  const layout = layoutCode(tokenLines, maxCols);
  const plan = { ...layout, tokenLines, gutter, pad };
  planCache = { key, plan };
  return plan;
}

export function drawScene(canvas, opts) {
  const dims = ASPECTS[opts.aspect] || ASPECTS.wide;
  if (canvas.width !== dims.width || canvas.height !== dims.height) {
    canvas.width = dims.width;
    canvas.height = dims.height;
  }
  const ctx = canvas.getContext("2d");
  const theme = THEMES[opts.theme] || THEMES.midnight;
  const scale = dims.width / 800;
  const fontPx = Math.max(10, Math.round((Number(opts.fontSize) || 18) * scale));
  const lineHeight = Math.round(fontPx * 1.55);
  const pad = Math.round(fontPx * 1.5);

  ctx.font = `${fontPx}px ${FONT_STACK}`;
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  const charWidth = Math.max(1, ctx.measureText("M").width);
  const plan = getPlan(ctx, { ...opts, fontSize: Number(opts.fontSize) || 18 }, dims, charWidth, opts.lineNumbers !== false);

  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, dims.width, dims.height);

  const code = normalizeCode(opts.code);
  const total = code.length;
  const typed = Math.max(0, Math.min(total, Math.floor(Number(opts.typedCount) || 0)));
  const caret = caretPosition(code, typed);
  const lineFirst = plan.lineFirstRow[caret.line] ?? 0;
  const caretRow = lineFirst + Math.floor(caret.col / plan.cols);
  const visibleRows = Math.max(1, Math.floor((dims.height - pad * 2) / lineHeight));
  const view = computeView(plan.segments, caretRow, visibleRows);
  const x0 = pad + plan.gutter;

  if (opts.lineNumbers !== false) {
    ctx.textAlign = "right";
    ctx.fillStyle = theme.gutter;
    for (let row = view.startRow; row < view.endRow; row++) {
      const seg = plan.segments[row];
      if (!seg || plan.lineFirstRow[seg.line] !== row) continue;
      const y = pad + (row - view.startRow) * lineHeight;
      ctx.fillText(String(seg.line + 1), pad + plan.gutter - Math.round(charWidth * 0.8), y);
    }
    ctx.textAlign = "left";
  }

  for (let row = view.startRow; row < view.endRow; row++) {
    const seg = plan.segments[row];
    if (!seg) continue;
    const y = pad + (row - view.startRow) * lineHeight;
    let x = x0;
    for (const tok of tokensUpTo(seg, typed)) {
      ctx.fillStyle = theme.tokens[tok.type] || theme.fg;
      ctx.fillText(tok.text, x, y);
      x += ctx.measureText(tok.text).width;
    }
  }

  const blinkOn = Math.floor((Number(opts.blinkMs) || 0) / BLINK_MS) % 2 === 0;
  if (opts.showCursor !== false && blinkOn) {
    const rowOffset = caretRow - view.startRow;
    if (rowOffset >= 0 && rowOffset < visibleRows) {
      const colWithin = caret.col % plan.cols;
      const x = x0 + colWithin * charWidth;
      const y = pad + rowOffset * lineHeight;
      ctx.fillStyle = theme.cursor;
      ctx.fillRect(x, y + 2, Math.max(2, Math.round(charWidth)), lineHeight - 4);
    }
  }

  const trackY = dims.height - Math.max(8, Math.round(fontPx * 0.5));
  ctx.fillStyle = theme.gutter;
  ctx.globalAlpha = 0.35;
  ctx.fillRect(pad, trackY, dims.width - pad * 2, 3);
  ctx.globalAlpha = 1;
  if (total > 0) {
    ctx.fillStyle = theme.accent;
    ctx.fillRect(pad, trackY, Math.round((dims.width - pad * 2) * (typed / total)), 3);
  }

  return { cols: plan.cols, totalRows: plan.segments.length, lineCount: plan.tokenLines.length };
}
