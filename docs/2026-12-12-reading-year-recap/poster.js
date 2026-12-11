import { formatNumber } from "./logic.js";

const W = 1080;
const H = 1440;
const INK = "#2b241e";
const MUTED = "#75675a";
const CREAM = "#fffaf0";
const CORAL = "#d9593a";
const TEAL = "#1e6f68";

function roundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function ellipsize(ctx, text, maxWidth) {
  let value = String(text ?? "");
  if (ctx.measureText(value).width <= maxWidth) return value;
  while (value.length > 1 && ctx.measureText(`${value}…`).width > maxWidth) {
    value = value.slice(0, -1);
  }
  return `${value}…`;
}

export function drawPoster(canvas, summary) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas를 사용할 수 없습니다.");
  ctx.textBaseline = "alphabetic";

  const background = ctx.createLinearGradient(0, 0, W, H);
  background.addColorStop(0, "#f7f0e2");
  background.addColorStop(0.55, "#f2e7d5");
  background.addColorStop(1, "#ecdfca");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = CORAL;
  ctx.beginPath();
  ctx.arc(1000, 120, 260, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = TEAL;
  ctx.beginPath();
  ctx.arc(40, 1370, 300, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = "rgba(43, 36, 30, 0.22)";
  ctx.lineWidth = 2;
  ctx.strokeRect(54, 54, W - 108, H - 108);

  ctx.fillStyle = INK;
  ctx.font = '700 34px "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
  ctx.fillText("읽기 결산", 96, 132);
  ctx.fillStyle = CORAL;
  ctx.fillRect(96, 152, 74, 6);

  ctx.fillStyle = INK;
  ctx.font = '700 186px Georgia, "Times New Roman", serif';
  ctx.fillText(String(summary.year), 88, 352);

  ctx.fillStyle = MUTED;
  ctx.font = '600 34px "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
  ctx.fillText("한 해의 책 기록", 96, 402);

  ctx.fillStyle = CREAM;
  roundedRect(ctx, 84, 436, 912, 216, 30);
  ctx.fill();
  ctx.strokeStyle = "rgba(43, 36, 30, 0.10)";
  ctx.lineWidth = 2;
  ctx.stroke();

  const stats = [
    [formatNumber(summary.totalBooks), "완독한 책"],
    [formatNumber(summary.totalPages), "읽은 쪽"],
    [summary.ratedCount ? `${summary.averageRating}` : "—", "평균 별점"],
  ];
  ctx.textAlign = "center";
  stats.forEach(([value, label], index) => {
    const center = 236 + index * 304;
    ctx.fillStyle = INK;
    ctx.font = '700 66px Georgia, "Times New Roman", serif';
    ctx.fillText(value, center, 524);
    ctx.fillStyle = MUTED;
    ctx.font = '600 26px "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
    ctx.fillText(label, center, 572);
  });
  ctx.textAlign = "left";
  ctx.strokeStyle = "rgba(43, 36, 30, 0.12)";
  [420, 724].forEach((x) => {
    ctx.beginPath();
    ctx.moveTo(x, 478);
    ctx.lineTo(x, 610);
    ctx.stroke();
  });

  ctx.fillStyle = CORAL;
  ctx.font = '800 24px "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
  ctx.fillText("가장 자주 만난 작가", 96, 720);

  const authors = summary.topAuthors.slice(0, 3);
  if (!authors.length) {
    ctx.fillStyle = MUTED;
    ctx.font = '600 30px "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
    ctx.fillText("저자 정보가 없어요.", 96, 790);
  }
  const maxCount = Math.max(1, ...authors.map((author) => author.count));
  authors.forEach((author, index) => {
    const rowY = 778 + index * 66;
    ctx.fillStyle = INK;
    ctx.font = '700 32px "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
    ctx.fillText(ellipsize(ctx, author.name, 640), 96, rowY);
    ctx.textAlign = "right";
    ctx.fillStyle = MUTED;
    ctx.font = '600 26px "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
    ctx.fillText(`${author.count}권`, 984, rowY);
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(43, 36, 30, 0.10)";
    roundedRect(ctx, 96, rowY + 14, 888, 8, 4);
    ctx.fill();
    ctx.fillStyle = index === 0 ? CORAL : TEAL;
    roundedRect(ctx, 96, rowY + 14, Math.max(18, (author.count / maxCount) * 888), 8, 4);
    ctx.fill();
  });

  ctx.fillStyle = INK;
  ctx.font = '800 24px "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
  ctx.fillText("월별 독서", 96, 1012);

  const maxMonth = Math.max(1, ...summary.monthly.map((month) => month.count));
  const chartBottom = 1228;
  summary.monthly.forEach((month, index) => {
    const x = 96 + index * 74;
    const height = month.count ? Math.max(12, Math.round((month.count / maxMonth) * 136)) : 6;
    ctx.fillStyle = month.count ? (index === summary.bestMonth.month - 1 ? CORAL : TEAL) : "rgba(43, 36, 30, 0.12)";
    roundedRect(ctx, x, chartBottom - height, 46, height, 10);
    ctx.fill();
    if (month.count) {
      ctx.fillStyle = INK;
      ctx.textAlign = "center";
      ctx.font = '700 22px "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
      ctx.fillText(String(month.count), x + 23, chartBottom - height - 12);
      ctx.textAlign = "left";
    }
    ctx.fillStyle = MUTED;
    ctx.textAlign = "center";
    ctx.font = '600 20px "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
    ctx.fillText(String(index + 1), x + 23, 1262);
    ctx.textAlign = "left";
  });

  ctx.strokeStyle = "rgba(43, 36, 30, 0.18)";
  ctx.beginPath();
  ctx.moveTo(96, 1310);
  ctx.lineTo(984, 1310);
  ctx.stroke();

  ctx.fillStyle = MUTED;
  ctx.font = '600 22px "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
  ctx.fillText("기록은 이 브라우저 안에만 머물렀어요 · 읽기 결산", 96, 1352);
  ctx.textAlign = "right";
  ctx.fillStyle = TEAL;
  ctx.font = '700 22px "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
  ctx.fillText("책과 함께한 한 해", 984, 1352);
  ctx.textAlign = "left";
}
