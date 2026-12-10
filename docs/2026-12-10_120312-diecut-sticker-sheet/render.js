// 캔버스 그리기 도우미. 상태를 바꾸지 않고 받은 값만 그린다.
import { shapeOutline, scaleOutline } from "./art.js";
import { clamp, mmToPx } from "./logic.js";

const KOREAN_FONT = '"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';

function tracePath(ctx, outline, sizePx) {
  ctx.beginPath();
  outline.forEach(([x, y], i) => {
    const px = x * sizePx;
    const py = y * sizePx;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
}

function drawCover(ctx, image, sizePx) {
  const iw = image.width || image.naturalWidth || 1;
  const ih = image.height || image.naturalHeight || 1;
  const side = Math.min(iw, ih);
  const sx = (iw - side) / 2;
  const sy = (ih - side) / 2;
  ctx.drawImage(image, sx, sy, side, side, -sizePx / 2, -sizePx / 2, sizePx, sizePx);
}

export function drawSticker(ctx, image, sticker, settings, customPoints) {
  const sizePx = sticker.sizeMm * (ctx.canvas.width / settings.paperWidthMm);
  const outline = shapeOutline(settings.shape, customPoints);
  const borderRatio = clamp(settings.borderMm / settings.stickerMm, 0, 0.4);
  const inner = scaleOutline(outline, 1 - borderRatio * 2);

  ctx.save();
  ctx.translate(sticker.xMm * (ctx.canvas.width / settings.paperWidthMm), sticker.yMm * (ctx.canvas.height / settings.paperHeightMm));
  ctx.rotate((sticker.rotationDeg * Math.PI) / 180);

  tracePath(ctx, outline, sizePx);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  ctx.save();
  tracePath(ctx, inner, sizePx);
  ctx.clip();
  if (image) drawCover(ctx, image, sizePx);
  else {
    ctx.fillStyle = "#f2d7c2";
    ctx.fillRect(-sizePx / 2, -sizePx / 2, sizePx, sizePx);
  }
  ctx.restore();

  if (settings.cutLines) {
    tracePath(ctx, outline, sizePx);
    ctx.setLineDash([Math.max(1, sizePx * 0.04), Math.max(1, sizePx * 0.03)]);
    ctx.lineWidth = Math.max(1, sizePx * 0.006);
    ctx.strokeStyle = "rgba(80, 64, 52, 0.42)";
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

export function drawSheet(canvas, options) {
  const { image, layout, settings, customPoints = [], preview = false } = options;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  const w = canvas.width;
  const h = canvas.height;
  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);

  if (preview) {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#fffdf9");
    grad.addColorStop(1, "#f8f2e9");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  const renderSettings = {
    ...settings,
    paperWidthMm: layout.paper.widthMm,
    paperHeightMm: layout.paper.heightMm,
  };
  for (const sticker of layout.stickers) {
    if (preview) {
      ctx.save();
      ctx.shadowColor = "rgba(96, 70, 48, 0.22)";
      ctx.shadowBlur = Math.max(2, w * 0.006);
      ctx.shadowOffsetY = Math.max(1, w * 0.002);
      drawSticker(ctx, image, sticker, renderSettings, customPoints);
      ctx.restore();
    } else {
      drawSticker(ctx, image, sticker, renderSettings, customPoints);
    }
  }
  ctx.restore();
  return true;
}

export function drawEmptySheet(canvas, title, hint) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.save();
  ctx.fillStyle = "#fbf7f1";
  ctx.fillRect(0, 0, w, h);
  const r = Math.min(w, h) * 0.18;
  ctx.strokeStyle = "#dccbb8";
  ctx.setLineDash([Math.max(3, w * 0.012), Math.max(3, w * 0.009)]);
  ctx.lineWidth = Math.max(2, w * 0.004);
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.42, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.textAlign = "center";
  ctx.fillStyle = "#6d5b4b";
  ctx.font = `600 ${Math.max(14, Math.round(w * 0.032))}px ${KOREAN_FONT}`;
  ctx.fillText(title, w / 2, h * 0.68);
  ctx.fillStyle = "#9b8877";
  ctx.font = `${Math.max(11, Math.round(w * 0.021))}px ${KOREAN_FONT}`;
  ctx.fillText(hint, w / 2, h * 0.73);
  ctx.restore();
}

export function drawSourcePreview(canvas, image) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#f4ede2";
  ctx.fillRect(0, 0, w, h);
  if (!image) return;
  const iw = image.width || 1;
  const ih = image.height || 1;
  const scale = Math.min(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

export function exportScale(paper, dpi = 300) {
  return {
    width: mmToPx(paper.widthMm, dpi),
    height: mmToPx(paper.heightMm, dpi),
  };
}
