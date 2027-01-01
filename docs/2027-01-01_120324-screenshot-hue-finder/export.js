import { contactSheetLayout } from "./logic.js";

const FONT = '"Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';

function rrPath(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function fitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(out + "…").width > maxWidth) {
    out = out.slice(0, -1);
  }
  return out + "…";
}

export async function renderContactSheet({ items, query = "", paletteActive = false }) {
  const list = items || [];
  if (!list.length) throw new Error("empty");
  const thumbH = list.length <= 2 ? 260 : list.length <= 4 ? 200 : 168;
  const layout = contactSheetLayout(list.length, { width: 1240, thumbH });
  const { width: W, height: H, pad, cells } = layout;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no-canvas");

  ctx.fillStyle = "#f4f0e8";
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";

  ctx.fillStyle = "#e8552d";
  ctx.beginPath(); ctx.arc(pad + 11, 48, 11, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#f2c14e";
  ctx.beginPath(); ctx.arc(pad + 35, 48, 11, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#1e88e5";
  ctx.beginPath(); ctx.arc(pad + 59, 48, 11, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = "#1d1a17";
  ctx.font = `800 36px ${FONT}`;
  ctx.fillText("스크린샷 색 수색대", pad, 104);

  const mode = paletteActive
    ? "팔레트 유사도 순"
    : query
      ? `검색어: ${query}`
      : "전체 서랍";
  const dateText = new Date().toLocaleDateString("ko-KR");
  ctx.fillStyle = "#71675b";
  ctx.font = `600 15px ${FONT}`;
  const subtitle = fitText(ctx, `결과 ${list.length}장  ·  ${mode}  ·  ${dateText}`, W - pad * 2 - 280);
  ctx.fillText(subtitle, pad, 136);
  ctx.textAlign = "right";
  ctx.fillStyle = "#8a7f72";
  ctx.font = `700 13px ${FONT}`;
  ctx.fillText("LOCAL CONTACT SHEET", W - pad, 136);
  ctx.textAlign = "left";

  const images = await Promise.all(list.map((item) => loadImage(item.preview)));

  list.forEach((item, index) => {
    const cell = cells[index];
    const { x, y, w, h, thumbH: th } = cell;
    const img = images[index];

    ctx.save();
    rrPath(ctx, x, y, w, h, 16);
    ctx.fillStyle = "#fffdf8";
    ctx.fill();
    ctx.clip();

    ctx.fillStyle = "#ece4d7";
    ctx.fillRect(x, y, w, th);

    if (img && img.width && img.height) {
      const availW = w - 20;
      const availH = th - 20;
      const scale = Math.min(availW / img.width, availH / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, x + (w - dw) / 2, y + (th - dh) / 2, dw, dh);
    } else {
      ctx.fillStyle = "#9a8f80";
      ctx.font = `600 13px ${FONT}`;
      ctx.textAlign = "center";
      ctx.fillText("미리보기 없음", x + w / 2, y + th / 2 + 4);
      ctx.textAlign = "left";
    }

    const infoY = y + th;
    ctx.fillStyle = "#1d1a17";
    ctx.font = `700 15px ${FONT}`;
    ctx.fillText(fitText(ctx, item.name || "이름 없음", w - 28), x + 14, infoY + 24);

    const stats = item.stats || { brightness: 0, colorfulness: 0 };
    ctx.fillStyle = "#71675b";
    ctx.font = `500 11.5px ${FONT}`;
    const meta = `${item.width || "?"}×${item.height || "?"} · 밝기 ${Math.round(stats.brightness || 0)}%`;
    ctx.fillText(fitText(ctx, meta, w - 28), x + 14, infoY + 43);

    const swatches = (item.palette || []).slice(0, 6);
    const gap = 4;
    const sw = (w - 28 - gap * Math.max(0, swatches.length - 1)) / Math.max(1, swatches.length);
    swatches.forEach((s, i) => {
      const sx = x + 14 + i * (sw + gap);
      rrPath(ctx, sx, infoY + 54, sw, 20, 5);
      ctx.fillStyle = s.hex;
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.08)";
      ctx.lineWidth = 1;
      ctx.stroke();
    });
    ctx.restore();

    ctx.save();
    rrPath(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 16);
    ctx.strokeStyle = "#d9cfbf";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  });

  ctx.fillStyle = "#8a7f72";
  ctx.font = `500 11.5px ${FONT}`;
  ctx.fillText("모든 이미지 분석과 저장은 브라우저 안에서만 · 서버 전송 없음", pad, H - 24);
  ctx.textAlign = "right";
  ctx.fillText(`스크린샷 색 수색대 · ${list.length}장`, W - pad, H - 24);
  ctx.textAlign = "left";

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("toBlob-failed");
  return blob;
}
