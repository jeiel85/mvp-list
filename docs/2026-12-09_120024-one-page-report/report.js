// One-page report composition drawn entirely on a canvas (1080 × 1350).
import { formatNumber, formatCompact } from "./format.js";
import { drawChartIn, drawPlaceholder, hexToRgba, readableInk, FONT_STACK, fitText } from "./chart.js";

export const REPORT_W = 1080;
export const REPORT_H = 1350;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawMetric(ctx, x, y, w, label, value) {
  ctx.fillStyle = "#f4f6f4";
  roundRect(ctx, x, y, w, 102, 16);
  ctx.fill();
  ctx.fillStyle = "#6b7280";
  ctx.font = `500 16px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(label, x + 22, y + 20);
  let size = 28;
  ctx.font = `700 ${size}px ${FONT_STACK}`;
  while (size > 17 && ctx.measureText(value).width > w - 44) {
    size -= 1;
    ctx.font = `700 ${size}px ${FONT_STACK}`;
  }
  ctx.fillStyle = "#16201d";
  ctx.fillText(value, x + 22, y + 50);
}

function drawHeader(ctx, config) {
  const accent = config.accent || "#0f766e";
  const brand = config.brand || "리포트 한 장";
  const mark = config.logoText || brand.slice(0, 2) || "한";
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(116, 116, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = readableInk(accent);
  ctx.font = `700 ${mark.length > 1 ? 22 : 27}px ${FONT_STACK}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(fitText(ctx, mark, 54), 116, 118);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#1f2933";
  ctx.font = `700 25px ${FONT_STACK}`;
  ctx.fillText(fitText(ctx, brand, 480), 166, 110);
  ctx.fillStyle = "#8b918c";
  ctx.font = `500 14px ${FONT_STACK}`;
  ctx.fillText("PERFORMANCE REPORT", 166, 134);
  const date = new Date().toLocaleDateString("ko-KR", { year: "numeric", month: "long", day: "numeric" });
  ctx.textAlign = "right";
  ctx.fillStyle = "#8b918c";
  ctx.font = `500 15px ${FONT_STACK}`;
  ctx.fillText(date, 992, 112);
  ctx.textAlign = "left";
}

function drawEmptyReport(ctx, config) {
  drawHeader(ctx, config);
  ctx.fillStyle = "#1f2933";
  ctx.font = `700 46px ${FONT_STACK}`;
  ctx.fillText("리포트 미리보기", 80, 260);
  drawPlaceholder(ctx, 80, 330, 920, 700, "CSV를 불러오면 한 장 리포트가 여기에 그려집니다", false);
  ctx.fillStyle = "#8b918c";
  ctx.font = `400 15px ${FONT_STACK}`;
  ctx.fillText("데이터는 이 브라우저 안에서만 처리됩니다.", 80, 1298);
}

export function drawReport(canvas, pivot, config, options = {}) {
  if (!canvas) return;
  const cfg = config || { accent: "#0f766e", title: "월간 성과 리포트" };
  const accent = cfg.accent || "#0f766e";
  canvas.width = REPORT_W;
  canvas.height = REPORT_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  canvas.setAttribute(
    "aria-label",
    pivot && pivot.groups.length
      ? `${cfg.title || "월간 성과 리포트"} 고객사용 리포트 미리보기`
      : "고객사용 리포트 미리보기. CSV를 불러오면 차트와 표가 채워집니다",
  );
  ctx.clearRect(0, 0, REPORT_W, REPORT_H);
  ctx.fillStyle = "#f1efe9";
  ctx.fillRect(0, 0, REPORT_W, REPORT_H);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(36, 36, REPORT_W - 72, REPORT_H - 72);
  ctx.fillStyle = accent;
  ctx.fillRect(36, 36, REPORT_W - 72, 8);

  if (!pivot || !pivot.groups.length) {
    drawEmptyReport(ctx, cfg);
    return;
  }

  drawHeader(ctx, cfg);
  const title = fitText(ctx, cfg.title || "월간 성과 리포트", 860);
  ctx.fillStyle = "#16201d";
  ctx.font = `700 46px ${FONT_STACK}`;
  ctx.fillText(title, 80, 250);
  ctx.fillStyle = "#6b7280";
  ctx.font = `500 19px ${FONT_STACK}`;
  ctx.fillText(fitText(ctx, cfg.client ? `${cfg.client} · 성과 요약` : "성과 요약", 760), 80, 292);
  ctx.fillStyle = accent;
  roundRect(ctx, 80, 318, 74, 6, 3);
  ctx.fill();

  ctx.fillStyle = "#374151";
  ctx.font = `600 18px ${FONT_STACK}`;
  ctx.fillText(fitText(ctx, `그룹별 성과 · ${pivot.groupLabel} × ${pivot.valueLabel}`, 900), 80, 366);
  const chartScale = 1.5;
  ctx.save();
  ctx.translate(80, 388);
  ctx.scale(chartScale, chartScale);
  drawChartIn(
    ctx,
    { x: 0, y: 0, w: 920 / chartScale, h: 408 / chartScale },
    pivot,
    cfg,
  );
  ctx.restore();

  const withValues = pivot.groups.filter((g) => g.value != null);
  const summaryAvg = withValues.length
    ? withValues.reduce((a, g) => a + g.value, 0) / withValues.length
    : null;
  const cards = [
    ["총 합계", formatNumber(pivot.total, pivot.agg === "avg" ? 2 : 0)],
    ["그룹 평균", formatNumber(summaryAvg, 2)],
    ["그룹 수", `${formatNumber(pivot.groupCount, 0)}개`],
    ["분석 행", `${formatNumber(pivot.usedRows, 0)}행`],
  ];
  const cardW = (920 - 48) / 4;
  cards.forEach(([label, value], i) => drawMetric(ctx, 80 + i * (cardW + 16), 826, cardW, label, value));

  ctx.fillStyle = "#374151";
  ctx.font = `600 18px ${FONT_STACK}`;
  ctx.fillText("집계 표", 80, 972);
  ctx.fillStyle = "#8b918c";
  ctx.font = `500 13px ${FONT_STACK}`;
  ctx.textAlign = "right";
  ctx.fillText(`정렬: ${pivot.sort === "value_desc" ? "값 큰 순" : pivot.sort === "value_asc" ? "값 작은 순" : pivot.sort === "name" ? "이름순" : "원본 순서"}`, 1000, 972);
  ctx.textAlign = "left";

  ctx.strokeStyle = "#d9dcd7";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(80, 1006.5);
  ctx.lineTo(1000, 1006.5);
  ctx.stroke();
  ctx.fillStyle = "#8b918c";
  ctx.font = `600 14px ${FONT_STACK}`;
  ctx.textBaseline = "middle";
  ctx.fillText("그룹", 80, 1032);
  ctx.textAlign = "right";
  ctx.fillText(fitText(ctx, pivot.valueHeader, 250), 760, 1032);
  if (pivot.agg !== "count") ctx.fillText("건수", 1000, 1032);
  ctx.textAlign = "left";

  const maxRows = 7;
  const shown = pivot.groups.slice(0, maxRows);
  shown.forEach((group, i) => {
    const rowY = 1056 + i * 36;
    ctx.fillStyle = "#26312d";
    ctx.font = `500 16px ${FONT_STACK}`;
    ctx.fillText(fitText(ctx, group.label, 500), 80, rowY + 18);
    ctx.textAlign = "right";
    ctx.fillStyle = "#374151";
    ctx.fillText(group.value == null ? "–" : formatNumber(group.value, 2), 760, rowY + 18);
    if (pivot.agg !== "count") {
      ctx.fillStyle = "#8b918c";
      ctx.fillText(`${group.count}건`, 1000, rowY + 18);
    }
    ctx.textAlign = "left";
    ctx.strokeStyle = "#f0f1ed";
    ctx.beginPath();
    ctx.moveTo(80, rowY + 35.5);
    ctx.lineTo(1000, rowY + 35.5);
    ctx.stroke();
  });
  if (pivot.groupCount > maxRows) {
    ctx.fillStyle = "#8b918c";
    ctx.font = `400 13px ${FONT_STACK}`;
    ctx.fillText(`외 ${pivot.groupCount - maxRows}개 그룹은 CSV로 내려받아 확인하세요.`, 80, 1306);
  }

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#8b918c";
  ctx.font = `400 13px ${FONT_STACK}`;
  ctx.fillText("리포트 한 장 · 데이터는 이 브라우저 안에서만 처리됩니다.", 80, 1326);
  ctx.textAlign = "right";
  ctx.fillStyle = hexToRgba(accent, 0.9);
  ctx.font = `600 13px ${FONT_STACK}`;
  ctx.fillText("1 / 1", 1000, 1326);
  ctx.textAlign = "left";
  if (!options.preview) {
    ctx.fillStyle = hexToRgba(accent, 0.06);
    ctx.fillRect(36, 44, REPORT_W - 72, 4);
  }
}

export function safeFilename(title, client) {
  const base = `${title || "리포트"}-${client || "요약"}`;
  return base
    .replace(/[\\/:*?"<>|]/g, "")
    .replace(/\s+/g, "-")
    .slice(0, 60) || "report";
}
