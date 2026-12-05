export const HANGUL_START = 0xac00;
export const HANGUL_END = 0xd7a3;

const VERTICAL_VOWELS = new Set([0, 1, 2, 3, 4, 5, 6, 7, 20]);
const MIXED_VOWELS = new Map([
  [9, [8, 0]],
  [10, [8, 1]],
  [11, [8, 20]],
  [14, [13, 4]],
  [15, [13, 5]],
  [16, [13, 20]],
  [19, [18, 20]],
]);

const FINAL_SINGLE = {
  1: 0, 2: 1, 4: 2, 7: 3, 8: 5, 16: 6, 17: 7, 19: 9, 20: 10,
  21: 11, 22: 12, 23: 14, 24: 15, 25: 16, 26: 17, 27: 18,
};

const FINAL_PAIR = {
  3: [0, 9], 5: [2, 12], 6: [2, 18], 9: [5, 0], 10: [5, 6],
  11: [5, 7], 12: [5, 9], 13: [5, 16], 14: [5, 17], 15: [5, 18],
  18: [7, 9],
};

export function isHangulSyllable(char) {
  const code = char.charCodeAt(0);
  return code >= HANGUL_START && code <= HANGUL_END;
}

export function decomposeHangul(char) {
  if (typeof char !== "string" || char.length === 0 || !isHangulSyllable(char)) {
    return null;
  }
  const offset = char.charCodeAt(0) - HANGUL_START;
  return {
    initial: Math.floor(offset / 588),
    medial: Math.floor((offset % 588) / 28),
    final: offset % 28,
  };
}

function box(x, y, w, h, size, originX, originY) {
  return {
    x: originX + x * size,
    y: originY + y * size,
    w: w * size,
    h: h * size,
  };
}

function stroke(ctx, points, b, lw) {
  ctx.beginPath();
  points.forEach(([px, py], index) => {
    const x = b.x + px * b.w;
    const y = b.y + py * b.h;
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.lineWidth = lw;
  ctx.lineCap = "square";
  ctx.lineJoin = "miter";
  ctx.stroke();
}

function circle(ctx, b, cx, cy, rx, ry, lw) {
  ctx.beginPath();
  ctx.ellipse(
    b.x + cx * b.w,
    b.y + cy * b.h,
    rx * b.w,
    ry * b.h,
    0,
    0,
    Math.PI * 2,
  );
  ctx.lineWidth = lw;
  ctx.stroke();
}

function split(b, ratio = 0.47) {
  const gap = b.w * 0.06;
  const leftW = (b.w - gap) * ratio;
  const rightW = b.w - gap - leftW;
  return [
    { x: b.x, y: b.y, w: leftW, h: b.h },
    { x: b.x + leftW + gap, y: b.y, w: rightW, h: b.h },
  ];
}

function drawConsonant(ctx, id, b, lw) {
  switch (id) {
    case 0:
      stroke(ctx, [[0.08, 0.08], [0.92, 0.08], [0.92, 0.92]], b, lw);
      return;
    case 1:
    case 4:
    case 8:
    case 10:
    case 13: {
      const base = { 1: 0, 4: 3, 8: 7, 10: 9, 13: 12 }[id];
      const [left, right] = split(b);
      drawConsonant(ctx, base, left, lw * 0.9);
      drawConsonant(ctx, base, right, lw * 0.9);
      return;
    }
    case 2:
      stroke(ctx, [[0.12, 0.06], [0.12, 0.88], [0.92, 0.88]], b, lw);
      return;
    case 3:
      stroke(ctx, [[0.92, 0.08], [0.08, 0.08], [0.08, 0.9], [0.92, 0.9]], b, lw);
      return;
    case 5:
      stroke(
        ctx,
        [[0.08, 0.08], [0.92, 0.08], [0.92, 0.44], [0.08, 0.44],
          [0.08, 0.8], [0.92, 0.8], [0.92, 0.94]],
        b,
        lw,
      );
      return;
    case 6:
      stroke(
        ctx,
        [[0.1, 0.08], [0.9, 0.08], [0.9, 0.92], [0.1, 0.92], [0.1, 0.08]],
        b,
        lw,
      );
      return;
    case 7:
      stroke(
        ctx,
        [[0.08, 0.08], [0.08, 0.92], [0.92, 0.92], [0.92, 0.08]],
        b,
        lw,
      );
      stroke(ctx, [[0.08, 0.5], [0.92, 0.5]], b, lw);
      return;
    case 9:
      stroke(ctx, [[0.5, 0.06], [0.08, 0.94]], b, lw);
      stroke(ctx, [[0.5, 0.06], [0.92, 0.94]], b, lw);
      return;
    case 11:
      circle(ctx, b, 0.5, 0.5, 0.4, 0.4, lw);
      return;
    case 12:
      stroke(ctx, [[0.08, 0.14], [0.92, 0.14]], b, lw);
      stroke(ctx, [[0.5, 0.14], [0.08, 0.92]], b, lw);
      stroke(ctx, [[0.5, 0.14], [0.92, 0.92]], b, lw);
      return;
    case 14:
      stroke(ctx, [[0.38, 0.02], [0.62, 0.02]], b, lw);
      stroke(ctx, [[0.5, 0.02], [0.5, 0.14]], b, lw);
      stroke(ctx, [[0.08, 0.2], [0.92, 0.2]], b, lw);
      stroke(ctx, [[0.5, 0.2], [0.08, 0.94]], b, lw);
      stroke(ctx, [[0.5, 0.2], [0.92, 0.94]], b, lw);
      return;
    case 15:
      stroke(ctx, [[0.08, 0.08], [0.92, 0.08], [0.92, 0.92]], b, lw);
      stroke(ctx, [[0.08, 0.5], [0.92, 0.5]], b, lw);
      return;
    case 16:
      stroke(ctx, [[0.92, 0.08], [0.08, 0.08], [0.08, 0.9], [0.92, 0.9]], b, lw);
      stroke(ctx, [[0.08, 0.5], [0.92, 0.5]], b, lw);
      return;
    case 17:
      stroke(ctx, [[0.05, 0.08], [0.95, 0.08]], b, lw);
      stroke(ctx, [[0.05, 0.92], [0.95, 0.92]], b, lw);
      stroke(ctx, [[0.3, 0.08], [0.3, 0.92]], b, lw);
      stroke(ctx, [[0.7, 0.08], [0.7, 0.92]], b, lw);
      return;
    case 18:
      stroke(ctx, [[0.36, 0.02], [0.64, 0.02]], b, lw);
      stroke(ctx, [[0.08, 0.2], [0.92, 0.2]], b, lw);
      circle(ctx, b, 0.5, 0.64, 0.3, 0.26, lw);
      return;
    default:
      stroke(ctx, [[0.2, 0.2], [0.8, 0.8]], b, lw);
  }
}

function drawVerticalVowel(ctx, vowel, b, lw) {
  switch (vowel) {
    case 0:
      stroke(ctx, [[0.45, 0.02], [0.45, 0.98]], b, lw);
      stroke(ctx, [[0.45, 0.5], [0.95, 0.5]], b, lw);
      return;
    case 1:
      stroke(ctx, [[0.38, 0.02], [0.38, 0.98]], b, lw);
      stroke(ctx, [[0.38, 0.5], [0.72, 0.5]], b, lw);
      stroke(ctx, [[0.9, 0.02], [0.9, 0.98]], b, lw);
      return;
    case 2:
      stroke(ctx, [[0.45, 0.02], [0.45, 0.98]], b, lw);
      stroke(ctx, [[0.45, 0.3], [0.95, 0.3]], b, lw);
      stroke(ctx, [[0.45, 0.7], [0.95, 0.7]], b, lw);
      return;
    case 3:
      stroke(ctx, [[0.34, 0.02], [0.34, 0.98]], b, lw);
      stroke(ctx, [[0.34, 0.3], [0.7, 0.3]], b, lw);
      stroke(ctx, [[0.34, 0.7], [0.7, 0.7]], b, lw);
      stroke(ctx, [[0.9, 0.02], [0.9, 0.98]], b, lw);
      return;
    case 4:
      stroke(ctx, [[0.58, 0.02], [0.58, 0.98]], b, lw);
      stroke(ctx, [[0.05, 0.5], [0.58, 0.5]], b, lw);
      return;
    case 5:
      stroke(ctx, [[0.5, 0.02], [0.5, 0.98]], b, lw);
      stroke(ctx, [[0.08, 0.5], [0.5, 0.5]], b, lw);
      stroke(ctx, [[0.88, 0.02], [0.88, 0.98]], b, lw);
      return;
    case 6:
      stroke(ctx, [[0.58, 0.02], [0.58, 0.98]], b, lw);
      stroke(ctx, [[0.05, 0.3], [0.58, 0.3]], b, lw);
      stroke(ctx, [[0.05, 0.7], [0.58, 0.7]], b, lw);
      return;
    case 7:
      stroke(ctx, [[0.5, 0.02], [0.5, 0.98]], b, lw);
      stroke(ctx, [[0.08, 0.3], [0.5, 0.3]], b, lw);
      stroke(ctx, [[0.08, 0.7], [0.5, 0.7]], b, lw);
      stroke(ctx, [[0.88, 0.02], [0.88, 0.98]], b, lw);
      return;
    default:
      stroke(ctx, [[0.5, 0.02], [0.5, 0.98]], b, lw);
  }
}

function drawHorizontalVowel(ctx, vowel, b, lw) {
  switch (vowel) {
    case 8:
      stroke(ctx, [[0.02, 0.8], [0.98, 0.8]], b, lw);
      stroke(ctx, [[0.5, 0.8], [0.5, 0.06]], b, lw);
      return;
    case 12:
      stroke(ctx, [[0.02, 0.8], [0.98, 0.8]], b, lw);
      stroke(ctx, [[0.32, 0.8], [0.32, 0.06]], b, lw);
      stroke(ctx, [[0.68, 0.8], [0.68, 0.06]], b, lw);
      return;
    case 13:
      stroke(ctx, [[0.02, 0.2], [0.98, 0.2]], b, lw);
      stroke(ctx, [[0.5, 0.2], [0.5, 0.94]], b, lw);
      return;
    case 17:
      stroke(ctx, [[0.02, 0.2], [0.98, 0.2]], b, lw);
      stroke(ctx, [[0.32, 0.2], [0.32, 0.94]], b, lw);
      stroke(ctx, [[0.68, 0.2], [0.68, 0.94]], b, lw);
      return;
    default:
      stroke(ctx, [[0.02, 0.5], [0.98, 0.5]], b, lw);
  }
}

function drawFinal(ctx, final, b, lw) {
  const single = FINAL_SINGLE[final];
  if (single !== undefined) {
    drawConsonant(ctx, single, b, lw * 0.92);
    return;
  }
  const pair = FINAL_PAIR[final];
  if (!pair) return;
  const [left, right] = split(b, 0.54);
  drawConsonant(ctx, pair[0], left, lw * 0.82);
  drawConsonant(ctx, pair[1], right, lw * 0.82);
}

export function drawHangul(ctx, char, x, y, size) {
  const parts = decomposeHangul(char);
  if (!parts) return false;
  const { initial, medial, final } = parts;
  const lw = Math.max(1.2, size * 0.065);
  const hasFinal = final > 0;

  if (VERTICAL_VOWELS.has(medial)) {
    if (hasFinal) {
      drawConsonant(ctx, initial, box(0.03, 0.04, 0.52, 0.54, size, x, y), lw);
      drawVerticalVowel(ctx, medial, box(0.56, 0.03, 0.4, 0.62, size, x, y), lw * 0.92);
      drawFinal(ctx, final, box(0.18, 0.68, 0.64, 0.29, size, x, y), lw);
    } else {
      drawConsonant(ctx, initial, box(0.03, 0.1, 0.52, 0.8, size, x, y), lw);
      drawVerticalVowel(ctx, medial, box(0.56, 0.04, 0.4, 0.9, size, x, y), lw * 0.92);
    }
    return true;
  }

  if (MIXED_VOWELS.has(medial)) {
    const [horizontal, vertical] = MIXED_VOWELS.get(medial);
    if (hasFinal) {
      drawConsonant(ctx, initial, box(0.02, 0.03, 0.48, 0.42, size, x, y), lw);
      drawHorizontalVowel(ctx, horizontal, box(0.04, 0.46, 0.88, 0.2, size, x, y), lw * 0.9);
      drawVerticalVowel(ctx, vertical, box(0.6, 0.03, 0.36, 0.64, size, x, y), lw * 0.88);
      drawFinal(ctx, final, box(0.18, 0.68, 0.64, 0.29, size, x, y), lw);
    } else {
      drawConsonant(ctx, initial, box(0.02, 0.03, 0.48, 0.46, size, x, y), lw);
      drawHorizontalVowel(ctx, horizontal, box(0.04, 0.55, 0.88, 0.22, size, x, y), lw * 0.9);
      drawVerticalVowel(ctx, vertical, box(0.6, 0.03, 0.36, 0.9, size, x, y), lw * 0.88);
    }
    return true;
  }

  if (hasFinal) {
    drawConsonant(ctx, initial, box(0.13, 0.02, 0.74, 0.38, size, x, y), lw);
    drawHorizontalVowel(ctx, medial, box(0.04, 0.4, 0.9, 0.28, size, x, y), lw * 0.9);
    drawFinal(ctx, final, box(0.18, 0.68, 0.64, 0.29, size, x, y), lw);
  } else {
    drawConsonant(ctx, initial, box(0.13, 0.04, 0.74, 0.44, size, x, y), lw);
    drawHorizontalVowel(ctx, medial, box(0.04, 0.5, 0.9, 0.42, size, x, y), lw * 0.9);
  }
  return true;
}
