const W = 1000;
const H = 1460;

export function renderQuoteCard(summary) {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("이 브라우저에서는 이미지를 만들 수 없습니다.");

  ctx.fillStyle = "#f4f1e9";
  ctx.fillRect(0, 0, W, H);

  const gradient = ctx.createLinearGradient(0, 0, W, 260);
  gradient.addColorStop(0, "#075b57");
  gradient.addColorStop(1, "#0e8a82");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, 250);

  drawMark(ctx, 64, 66, 52);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 34px 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";
  ctx.fillText("출력 견적소", 132, 92);
  ctx.fillStyle = "rgba(255,255,255,0.72)";
  ctx.font = "500 19px 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";
  ctx.fillText("STL 기반 3D 프린팅 원가 견적", 132, 122);

  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.font = "600 20px 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(summary.date, W - 64, 92);
  ctx.fillStyle = "rgba(255,255,255,0.66)";
  ctx.font = "500 17px 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";
  ctx.fillText("QUOTATION", W - 64, 120);
  ctx.textAlign = "left";

  ctx.fillStyle = "#16292b";
  ctx.font = "800 44px 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";
  ctx.fillText(summary.title, 64, 340);

  const infoY = 380;
  roundRect(ctx, 64, infoY, 420, 96, 18, "#ffffff");
  roundRect(ctx, 504, infoY, 432, 96, 18, "#ffffff");
  labelValue(ctx, "고객", summary.customer, 92, infoY + 38);
  labelValue(ctx, "프로젝트", summary.project, 532, infoY + 38);

  ctx.fillStyle = "#16292b";
  ctx.font = "700 22px 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";
  ctx.fillText("모델 정보", 64, 530);

  const specY = 552;
  const colW = 420;
  summary.specs.forEach(([label, value], index) => {
    const col = index % 2;
    const row = Math.floor(index / 2);
    const x = 64 + col * 444;
    const y = specY + row * 74;
    roundRect(ctx, x, y, colW, 62, 14, "#ffffff");
    ctx.fillStyle = "#6b7c7d";
    ctx.font = "600 17px 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";
    ctx.fillText(label, x + 22, y + 26);
    ctx.fillStyle = "#16292b";
    ctx.font = "700 21px 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(clip(ctx, value, colW - 120), x + colW - 22, y + 42);
    ctx.textAlign = "left";
  });

  const priceTop = specY + Math.ceil(summary.specs.length / 2) * 74 + 38;
  ctx.fillStyle = "#16292b";
  ctx.font = "700 22px 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";
  ctx.fillText("견적 내역", 64, priceTop);

  let y = priceTop + 24;
  summary.priceLines.forEach(([label, value]) => {
    roundRect(ctx, 64, y, 872, 62, 14, "#ffffff");
    ctx.fillStyle = "#405556";
    ctx.font = "600 20px 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";
    ctx.fillText(label, 90, y + 39);
    ctx.fillStyle = "#16292b";
    ctx.font = "700 21px 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(value, W - 90, y + 39);
    ctx.textAlign = "left";
    y += 72;
  });

  const totalY = y + 14;
  roundRect(ctx, 64, totalY, 872, 118, 20, "#0b6f69");
  ctx.fillStyle = "rgba(255,255,255,0.78)";
  ctx.font = "600 20px 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";
  ctx.fillText("총 견적가 (부가세 별도)", 92, totalY + 42);
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 44px 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(summary.total, W - 92, totalY + 82);
  ctx.textAlign = "left";

  ctx.fillStyle = "#6b7c7d";
  ctx.font = "500 17px 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";
  ctx.fillText("이 견적은 입력한 설정으로 계산한 추정치이며, 서포트·실패 재출력 비용은 포함하지 않습니다.", 64, H - 96);
  ctx.fillStyle = "#8b9a99";
  ctx.font = "500 15px 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";
  ctx.fillText("출력 견적소 · 브라우저에서 만든 견적 · 파일은 외부로 전송되지 않았습니다", 64, H - 66);

  return canvas;
}

export function downloadQuoteCard(summary, filename) {
  const canvas = renderQuoteCard(summary);
  return new Promise((resolve, reject) => {
    if (!canvas.toBlob) {
      reject(new Error("이 브라우저에서는 PNG 저장을 지원하지 않습니다."));
      return;
    }
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("PNG 이미지를 만들지 못했습니다."));
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.rel = "noopener";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      resolve();
    }, "image/png");
  });
}

function drawMark(ctx, x, y, size) {
  const s = size;
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(s / 2, 0);
  ctx.lineTo(s, s * 0.28);
  ctx.lineTo(s, s * 0.72);
  ctx.lineTo(s / 2, s);
  ctx.lineTo(0, s * 0.72);
  ctx.lineTo(0, s * 0.28);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, s * 0.28);
  ctx.lineTo(s / 2, s * 0.55);
  ctx.lineTo(s, s * 0.28);
  ctx.moveTo(s / 2, s * 0.55);
  ctx.lineTo(s / 2, s);
  ctx.stroke();
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r, fill) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

function labelValue(ctx, label, value, x, y) {
  ctx.fillStyle = "#6b7c7d";
  ctx.font = "600 16px 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";
  ctx.fillText(label, x, y);
  ctx.fillStyle = "#16292b";
  ctx.font = "700 24px 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";
  ctx.fillText(clip(ctx, value, 330), x, y + 32);
}

function clip(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let result = text;
  while (result.length > 1 && ctx.measureText(result + "…").width > maxWidth) {
    result = result.slice(0, -1);
  }
  return result + "…";
}
