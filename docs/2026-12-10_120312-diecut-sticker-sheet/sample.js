// 인터넷 없이도 바로 둘러볼 수 있게 그리는 샘플 그림.
// 단색 배경이라 '배경색 지우기' 기능을 연습하기에도 좋다.
export function makeSampleCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = 800;
  canvas.height = 800;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.fillStyle = "#e8dcc9";
  ctx.fillRect(0, 0, 800, 800);

  ctx.save();
  ctx.translate(400, 420);

  // 귀
  ctx.fillStyle = "#efac72";
  ctx.strokeStyle = "#5f4433";
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(-170, -120);
  ctx.lineTo(-225, -255);
  ctx.lineTo(-58, -198);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(170, -120);
  ctx.lineTo(225, -255);
  ctx.lineTo(58, -198);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 얼굴
  const body = ctx.createLinearGradient(0, -180, 0, 220);
  body.addColorStop(0, "#f9c58f");
  body.addColorStop(1, "#eda168");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, -40, 220, 205, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 볼
  ctx.fillStyle = "rgba(224, 96, 74, 0.42)";
  ctx.beginPath();
  ctx.ellipse(-130, 30, 40, 24, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(130, 30, 40, 24, 0.2, 0, Math.PI * 2);
  ctx.fill();

  // 눈
  ctx.fillStyle = "#4a3326";
  ctx.beginPath();
  ctx.ellipse(-78, -76, 17, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(78, -76, 17, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff8ee";
  ctx.beginPath();
  ctx.arc(-72, -83, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(84, -83, 5, 0, Math.PI * 2);
  ctx.fill();

  // 코와 입
  ctx.fillStyle = "#b9532f";
  ctx.beginPath();
  ctx.moveTo(-16, -18);
  ctx.lineTo(16, -18);
  ctx.lineTo(0, -2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#5f4433";
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, -2);
  ctx.quadraticCurveTo(-2, 28, -32, 32);
  ctx.moveTo(0, -2);
  ctx.quadraticCurveTo(2, 28, 32, 32);
  ctx.stroke();

  // 몸통
  ctx.fillStyle = "#f6bd86";
  ctx.strokeStyle = "#5f4433";
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.ellipse(0, 285, 168, 115, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 목도리
  ctx.fillStyle = "#3f8a80";
  ctx.beginPath();
  ctx.ellipse(0, 190, 150, 36, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#2f7f75";
  ctx.beginPath();
  ctx.roundRect(74, 198, 62, 94, 16);
  ctx.fill();

  // 작은 별 장식
  drawStar(ctx, -260, -300, 26, "#d96b45");
  drawStar(ctx, 265, -285, 18, "#d96b45");
  drawStar(ctx, 258, 295, 13, "#3f8a80");
  drawStar(ctx, -270, 260, 15, "#3f8a80");

  ctx.restore();
  return canvas;
}

function drawStar(ctx, x, y, r, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const outer = i % 2 === 0;
    const radius = outer ? r : r * 0.42;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = Math.cos(a) * radius;
    const py = Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
