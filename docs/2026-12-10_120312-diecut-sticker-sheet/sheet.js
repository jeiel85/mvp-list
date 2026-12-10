// 시트 미리보기와 300 DPI PNG 내보내기.
import { computeLayout, sheetPixelSize, formatFileName } from "./logic.js";
import { drawSheet, drawEmptySheet } from "./render.js";

const PREVIEW_WIDTH = 680;

export function layoutFor(settings) {
  return computeLayout({
    paper: settings.paper,
    stickerSizeMm: settings.stickerMm,
    spacingMm: settings.spacingMm,
    count: settings.count,
    rotationDeg: settings.rotationDeg,
    jitterDeg: settings.jitterDeg,
    seed: 11,
  });
}

function noteFor(layout, settings, hasImage, customPoints) {
  let note;
  if (!hasImage) {
    note = `사진을 넣으면 시트가 나타납니다 · 최대 ${layout.capacity}개 배치 가능`;
  } else if (layout.requested > layout.capacity) {
    note = `요청한 ${layout.requested}개 중 ${layout.count}개만 들어가요. 크기나 간격을 줄여 보세요.`;
  } else {
    note = `${layout.paper.label} · 스티커 ${layout.count}개 (${layout.cols}열 × ${layout.rows}행)`;
  }
  if (settings.shape === "custom" && customPoints.length < 3) {
    note += " · 외곽선이 없어 원형으로 표시";
  }
  return note;
}

export function renderPreview({ canvas, image, settings, customPoints, noteEl }) {
  const layout = layoutFor(settings);
  const w = PREVIEW_WIDTH;
  const h = Math.round((w * layout.paper.heightMm) / layout.paper.widthMm);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  if (image) {
    drawSheet(canvas, { image, layout, settings, customPoints, preview: true });
  } else {
    drawEmptySheet(canvas, "사진을 넣어 주세요", "사진을 넣으면 이 시트에 스티커가 배치됩니다");
  }
  if (noteEl) noteEl.textContent = noteFor(layout, settings, Boolean(image), customPoints);
}

export function makeExportCanvas({ image, settings, customPoints }) {
  const layout = layoutFor(settings);
  const size = sheetPixelSize(settings.paper, 300);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  drawSheet(canvas, { image, layout, settings, customPoints, preview: false });
  return { canvas, width: size.width, height: size.height };
}

export async function exportPng({ image, settings, customPoints, name }) {
  const { canvas, width, height } = makeExportCanvas({ image, settings, customPoints });
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG 생성 실패"))), "image/png");
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = formatFileName(name || "스티커-시트", settings.paper);
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  return { width, height };
}
