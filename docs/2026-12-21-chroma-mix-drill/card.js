// Canvas recipe card renderer. Pure drawing given a 2D context.

export const CARD_SIZE = 1080;

const FONT = '"Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';
const CHANNELS = [
  { key: "c", label: "C 청록", color: "#22D3EE" },
  { key: "m", label: "M 자홍", color: "#F472B6" },
  { key: "y", label: "Y 노랑", color: "#FACC15" },
  { key: "k", label: "K 검정", color: "#94A3B8" },
];

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function setFont(ctx, size, weight = 400) {
  ctx.font = `${weight} ${size}px ${FONT}`;
}

export function drawRecipeCard(ctx, data) {
  if (!ctx) return;
  const W = CARD_SIZE;
  const {
    dateStr = "",
    tierName = "",
    setKo = "",
    memory = false,
    target = { hex: "#FFFFFF" },
    mix = { hex: "#FFFFFF", c: 0, m: 0, y: 0, k: 0 },
    score = 0,
    deltaE = 0,
    rating = "",
  } = data || {};

  ctx.fillStyle = "#0E1116";
  ctx.fillRect(0, 0, W, W);

  roundRect(ctx, 36, 36, W - 72, W - 72, 44);
  ctx.fillStyle = "#171B23";
  ctx.fill();
  ctx.strokeStyle = "#2B313D";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#F5F7FA";
  setFont(ctx, 42, 800);
  ctx.fillText("색감 배합소", 96, 128);

  ctx.fillStyle = "#9AA4B5";
  setFont(ctx, 25, 500);
  const meta = [dateStr, tierName, setKo, memory ? "기억 모드" : "일반 모드"].filter(Boolean).join("  ·  ");
  ctx.textAlign = "right";
  ctx.fillText(meta, W - 96, 124);
  ctx.textAlign = "left";

  ctx.strokeStyle = "#262C37";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(96, 162);
  ctx.lineTo(W - 96, 162);
  ctx.stroke();

  ctx.fillStyle = "#F5F7FA";
  setFont(ctx, 150, 800);
  const scoreText = String(Math.round(score));
  ctx.fillText(scoreText, 92, 348);
  const scoreWidth = ctx.measureText(scoreText).width;
  ctx.fillStyle = "#9AA4B5";
  setFont(ctx, 44, 600);
  ctx.fillText("점", 92 + scoreWidth + 14, 348);

  ctx.fillStyle = "#F5C451";
  setFont(ctx, 36, 700);
  ctx.fillText(rating || "오늘의 배합", 96, 408);

  ctx.textAlign = "right";
  ctx.fillStyle = "#9AA4B5";
  setFont(ctx, 27, 500);
  ctx.fillText("지각 색차 CIEDE2000", W - 96, 250);
  ctx.fillStyle = "#F5F7FA";
  setFont(ctx, 46, 700);
  ctx.fillText(`ΔE ${Number(deltaE).toFixed(2)}`, W - 96, 306);
  ctx.fillStyle = "#9AA4B5";
  setFont(ctx, 25, 500);
  ctx.fillText("0에 가까울수록 정확해요", W - 96, 350);
  ctx.textAlign = "left";

  const swatchY = 470;
  const swatchH = 220;
  const swatchW = 420;
  const gap = 48;
  const leftX = 96;
  const rightX = leftX + swatchW + gap;

  ctx.fillStyle = "#9AA4B5";
  setFont(ctx, 27, 600);
  ctx.fillText("목표 색", leftX, swatchY - 18);
  ctx.fillText("내 배합", rightX, swatchY - 18);

  for (const [x, hex] of [
    [leftX, target.hex],
    [rightX, mix.hex],
  ]) {
    roundRect(ctx, x, swatchY, swatchW, swatchH, 28);
    ctx.fillStyle = hex;
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.fillStyle = "#F5F7FA";
  setFont(ctx, 34, 700);
  ctx.fillText(target.hex, leftX, swatchY + swatchH + 48);
  ctx.fillText(mix.hex, rightX, swatchY + swatchH + 48);

  const recipeY = 806;
  ctx.fillStyle = "#9AA4B5";
  setFont(ctx, 25, 600);
  ctx.fillText("내 배합 비율", 96, recipeY);

  const colW = 202;
  CHANNELS.forEach((ch, i) => {
    const x = 96 + i * (colW + 24);
    const value = Math.round(Number(mix[ch.key]) || 0);
    ctx.fillStyle = ch.color;
    roundRect(ctx, x, recipeY + 22, 14, 38, 7);
    ctx.fill();

    ctx.fillStyle = "#D7DEE8";
    setFont(ctx, 25, 600);
    ctx.fillText(ch.label, x + 26, recipeY + 50);

    ctx.fillStyle = "#F5F7FA";
    setFont(ctx, 34, 700);
    ctx.textAlign = "right";
    ctx.fillText(`${value}%`, x + colW, recipeY + 50);
    ctx.textAlign = "left";

    roundRect(ctx, x, recipeY + 72, colW, 14, 7);
    ctx.fillStyle = "#2B313D";
    ctx.fill();
    if (value > 0) {
      roundRect(ctx, x, recipeY + 72, Math.max(10, (colW * value) / 100), 14, 7);
      ctx.fillStyle = ch.color;
      ctx.fill();
    }
  });

  ctx.strokeStyle = "#262C37";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(96, 958);
  ctx.lineTo(W - 96, 958);
  ctx.stroke();

  ctx.fillStyle = "#7C8798";
  setFont(ctx, 23, 500);
  ctx.fillText("눈으로 배합하는 2분 색 감각 훈련 · CMYK 감산 배합", 96, 1006);
  ctx.textAlign = "right";
  ctx.fillText("색감 배합소", W - 96, 1006);
  ctx.textAlign = "left";
}
