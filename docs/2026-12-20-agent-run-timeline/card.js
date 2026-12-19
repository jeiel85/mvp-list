import {
  summarize, formatDuration, formatTokens, formatDate, formatClock,
  colorForEvent, TYPE_COLORS,
} from "./logic.js";

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapLines(ctx, text, maxWidth, maxLines) {
  const lines = [];
  let line = "";
  for (const ch of String(text || "")) {
    if (ch === "\n") {
      lines.push(line);
      line = "";
      continue;
    }
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = ch;
      if (lines.length === maxLines) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (lines.length === maxLines && lines.join("").length < String(text || "").length) {
    let last = lines[maxLines - 1];
    while (last.length > 1 && ctx.measureText(last + "…").width > maxWidth) last = last.slice(0, -1);
    lines[maxLines - 1] = last + "…";
  }
  return lines;
}

function fitText(ctx, text, maxWidth) {
  let t = String(text ?? "");
  if (ctx.measureText(t).width <= maxWidth) return t;
  while (t.length > 1 && ctx.measureText(t + "…").width > maxWidth) t = t.slice(0, -1);
  return t + "…";
}

function drawStat(ctx, x, y, w, h, label, value, sub, accent) {
  ctx.fillStyle = "#fffdf7";
  roundRect(ctx, x, y, w, h, 22);
  ctx.fill();
  ctx.strokeStyle = "#ddd4c2";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = accent;
  roundRect(ctx, x + 22, y + 22, 34, 6, 3);
  ctx.fill();
  ctx.fillStyle = "#5c6b67";
  ctx.font = '600 20px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
  ctx.fillText(label, x + 22, y + 58);
  ctx.fillStyle = "#1b2927";
  ctx.font = '800 40px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
  ctx.fillText(fitText(ctx, value, w - 44), x + 22, y + 108);
  ctx.fillStyle = "#5c6b67";
  ctx.font = '500 18px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
  ctx.fillText(fitText(ctx, sub, w - 44), x + 22, y + 138);
}

export function drawSummaryCard(canvas, session, summaryInput) {
  const W = 1080;
  const H = 1350;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas context unavailable");
  const summary = summaryInput || summarize(session?.events || []);
  const events = session?.events || [];
  const PAD = 72;
  const contentW = W - PAD * 2;

  ctx.fillStyle = "#f4efe4";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#d9f0eb";
  ctx.beginPath();
  ctx.arc(W - 40, 40, 190, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f6e3bf";
  ctx.beginPath();
  ctx.arc(-30, H - 30, 150, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#143d38";
  roundRect(ctx, PAD, 62, 44, 44, 12);
  ctx.fill();
  ctx.fillStyle = "#7dd3c7";
  roundRect(ctx, PAD + 10, 73, 20, 5, 2.5);
  ctx.fill();
  ctx.fillStyle = "#f4b860";
  roundRect(ctx, PAD + 14, 82, 20, 5, 2.5);
  ctx.fill();
  ctx.fillStyle = "#c4b5fd";
  roundRect(ctx, PAD + 10, 91, 12, 5, 2.5);
  ctx.fill();
  ctx.fillStyle = "#1b2927";
  ctx.font = '800 28px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
  ctx.fillText("에이전트 타임라인", PAD + 58, 96);
  ctx.fillStyle = "#0b574f";
  ctx.font = '700 20px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
  ctx.textAlign = "right";
  ctx.fillText("세션 요약 카드", W - PAD, 94);
  ctx.textAlign = "left";

  ctx.fillStyle = "#1b2927";
  ctx.font = '800 52px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
  const titleLines = wrapLines(ctx, session?.name || "에이전트 세션", contentW, 2);
  let y = 186;
  for (const line of titleLines) {
    ctx.fillText(line, PAD, y);
    y += 64;
  }
  y -= 20;
  const startLabel = summary.start != null ? formatDate(summary.start) : "";
  const metaParts = [session?.agent, session?.model, startLabel].filter((v) => v && v !== "알 수 없음");
  ctx.fillStyle = "#5c6b67";
  ctx.font = '500 22px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
  ctx.fillText(fitText(ctx, metaParts.join("  ·  ") || "가져온 세션 로그", contentW), PAD, y);
  y += 34;

  const gap = 16;
  const tileW = (contentW - gap * 3) / 4;
  const tileH = 160;
  const toolType = summary.byType.tool || { count: 0, ms: 0 };
  drawStat(ctx, PAD, y, tileW, tileH, "총 소요 시간", formatDuration(summary.spanMs), `${formatClock(summary.start)} 시작`, "#0f766e");
  drawStat(ctx, PAD + (tileW + gap), y, tileW, tileH, "도구 호출", `${summary.toolCount}회`, formatDuration(toolType.ms), "#b45309");
  drawStat(ctx, PAD + (tileW + gap) * 2, y, tileW, tileH, "토큰 합계", formatTokens(summary.totalTokens), `입력 ${formatTokens(summary.tokensIn)} · 출력 ${formatTokens(summary.tokensOut)}`, "#7c3aed");
  drawStat(ctx, PAD + (tileW + gap) * 3, y, tileW, tileH, "이벤트", `${summary.eventCount}개`, `도구 ${toolType.count} · 메시지 ${(summary.byType.message || {}).count || 0}`, "#1d4ed8");
  y += tileH + 44;

  ctx.fillStyle = "#1b2927";
  ctx.font = '800 30px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
  ctx.fillText("도구별 사용량", PAD, y);
  ctx.fillStyle = "#5c6b67";
  ctx.font = '600 20px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
  ctx.textAlign = "right";
  ctx.fillText("소요 시간 기준 상위 도구", W - PAD, y);
  ctx.textAlign = "left";
  y += 26;

  const topTools = summary.tools.slice(0, 6);
  const maxToolMs = Math.max(1, ...topTools.map((t) => t.ms));
  if (topTools.length === 0) {
    ctx.fillStyle = "#5c6b67";
    ctx.font = '500 24px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
    ctx.fillText("이 세션에는 도구 호출이 없습니다.", PAD, y + 48);
    y += 100;
  } else {
    for (const t of topTools) {
      const rowY = y + 26;
      const color = colorForEvent({ type: "tool", tool: t.tool });
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(PAD + 10, rowY + 14, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#1b2927";
      ctx.font = '700 24px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
      ctx.fillText(fitText(ctx, t.tool, 260), PAD + 30, rowY + 22);
      const barX = PAD + 310;
      const barW = 360;
      ctx.fillStyle = "#e4dac6";
      roundRect(ctx, barX, rowY + 8, barW, 14, 7);
      ctx.fill();
      ctx.fillStyle = color;
      roundRect(ctx, barX, rowY + 8, Math.max(14, (t.ms / maxToolMs) * barW), 14, 7);
      ctx.fill();
      ctx.fillStyle = "#33423f";
      ctx.font = '600 20px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
      ctx.textAlign = "right";
      ctx.fillText(`${t.count}회 · ${formatDuration(t.ms)} · ${formatTokens(t.tokens)} 토큰`, W - PAD, rowY + 22);
      ctx.textAlign = "left";
      y = rowY + 48;
    }
  }

  const stripTitleY = Math.max(y + 40, 900);
  ctx.fillStyle = "#1b2927";
  ctx.font = '800 30px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
  ctx.fillText("활동 흐름", PAD, stripTitleY);
  const bandY = stripTitleY + 26;
  const bandH = 86;
  ctx.fillStyle = "#fffdf7";
  roundRect(ctx, PAD, bandY, contentW, bandH, 18);
  ctx.fill();
  ctx.strokeStyle = "#ddd4c2";
  ctx.lineWidth = 2;
  ctx.stroke();
  if (summary.spanMs > 0) {
    for (const ev of events) {
      const x = PAD + 12 + ((ev.start - summary.start) / summary.spanMs) * (contentW - 24);
      const w = Math.max(6, ((ev.durationMs || 0) / summary.spanMs) * (contentW - 24));
      ctx.globalAlpha = 0.82;
      ctx.fillStyle = colorForEvent(ev);
      roundRect(ctx, x, bandY + 18, Math.min(w, PAD + contentW - 12 - x), bandH - 36, 5);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else {
    ctx.fillStyle = "#5c6b67";
    ctx.font = '500 20px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
    ctx.fillText("기간 정보가 없는 세션입니다.", PAD + 20, bandY + 52);
  }
  ctx.fillStyle = "#5c6b67";
  ctx.font = '600 18px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
  if (summary.start != null) {
    ctx.fillText(formatClock(summary.start), PAD, bandY + bandH + 30);
    ctx.textAlign = "right";
    ctx.fillText(formatClock(summary.end), W - PAD, bandY + bandH + 30);
    ctx.textAlign = "left";
  }
  ctx.fillStyle = "#d97706";
  ctx.fillRect(PAD, 1244, contentW, 2);
  ctx.fillStyle = "#5c6b67";
  ctx.font = '500 20px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
  ctx.fillText("로그는 이 브라우저 안에서만 처리되었습니다.", PAD, 1290);
  ctx.textAlign = "right";
  ctx.fillText("에이전트 타임라인 · 오프라인 요약", W - PAD, 1290);
  ctx.textAlign = "left";
  return { width: W, height: H };
}

export const CARD_TYPE_COLORS = TYPE_COLORS;
