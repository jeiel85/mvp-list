function byte(value) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

export async function makeSampleFiles() {
  const files = [];
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 2400;
    canvas.height = 1500;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const image = ctx.createImageData(canvas.width, canvas.height);
      const data = image.data;
      let seed = 20261219;
      const rnd = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      let i = 0;
      for (let y = 0; y < canvas.height; y++) {
        const ty = y / canvas.height;
        for (let x = 0; x < canvas.width; x++) {
          const tx = x / canvas.width;
          const noise = (rnd() - 0.5) * 108;
          data[i++] = byte(38 + 190 * tx + noise);
          data[i++] = byte(72 + 128 * ty + noise * 0.9);
          data[i++] = byte(178 - 92 * ty + noise * 0.8);
          data[i++] = 255;
        }
      }
      ctx.putImageData(image, 0, 0);
      ctx.fillStyle = 'rgba(255, 253, 248, 0.94)';
      ctx.fillRect(70, 610, 1180, 300);
      ctx.fillStyle = '#16694f';
      ctx.font = 'bold 132px system-ui, sans-serif';
      ctx.fillText('용량 맞춤소', 104, 770);
      ctx.fillStyle = '#1c2522';
      ctx.font = '50px system-ui, sans-serif';
      ctx.fillText('SAMPLE PHOTO · 2400 × 1500', 108, 856);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95));
      if (blob) {
        files.push(new File([blob], 'sample-photo.jpg', { type: 'image/jpeg', lastModified: 1700000000000 }));
      }
    }
  } catch {
    // the text sample below still works without canvas
  }

  const memo = '용량 맞춤소 예시 메모\n업로드 제한에 걸릴 때 파일을 브라우저 안에서 줄여 보세요.\n'.repeat(420)
    + JSON.stringify({ note: '압축 테스트', items: Array.from({ length: 80 }, (_, k) => ({ id: k, label: `항목 ${k}`, ok: k % 2 === 0 })) });
  files.push(new File([memo], 'sample-memo.txt', { type: 'text/plain', lastModified: 1700000000000 }));
  return files;
}
