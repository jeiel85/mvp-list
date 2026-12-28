// Browser download helpers. No network access: blobs and object URLs only.

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.append(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 2000);
}

export async function svgToPngBlob(svgMarkup, size) {
  const svgBlob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svgBlob);
  try {
    const img = new Image();
    img.width = size;
    img.height = size;
    await new Promise((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("SVG 이미지를 읽지 못해 PNG로 바꾸지 못했습니다."));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("이 브라우저에서는 캔버스를 사용할 수 없습니다.");
    ctx.drawImage(img, 0, 0, size, size);
    const png = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!png) throw new Error("PNG 변환에 실패했습니다. 크기를 줄여 다시 시도해 보세요.");
    return png;
  } finally {
    URL.revokeObjectURL(url);
  }
}
