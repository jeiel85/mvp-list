// Browser-only export helpers. No network access is used anywhere.
export function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}

export function downloadText(filename, text, mime = 'text/plain;charset=utf-8') {
  downloadBlob(filename, new Blob([text], { type: mime }));
}

export function svgToPngBlob(svg, widthPx, heightPx) {
  return new Promise((resolve, reject) => {
    const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(widthPx));
        canvas.height = Math.max(1, Math.round(heightPx));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('이 브라우저에서는 이미지 변환을 지원하지 않습니다.');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('PNG 파일을 만들지 못했습니다.'));
        }, 'image/png');
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('카드 이미지를 불러오지 못해 PNG를 만들 수 없습니다.'));
    };
    img.src = url;
  });
}

export function mountPrintSheet(svg) {
  const root = document.getElementById('print-root');
  if (root) root.innerHTML = svg;
}

export function clearPrintSheet() {
  const root = document.getElementById('print-root');
  if (root) root.innerHTML = '';
}

export function triggerPrint() {
  try {
    window.print();
  } catch {
    // Some embedded browsers block printing; the SVG export button still works.
  }
}
