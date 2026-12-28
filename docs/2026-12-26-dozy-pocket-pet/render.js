const GRID = 32;
const CELL = 20;

const PALETTE = {
  day: {
    bg: "#FBF1DF",
    bgAccent: "#F5E3C7",
    floor: "#EDD8B8",
    rug: "#C7E8D8",
    rugEdge: "#A5D7C0",
    shadow: "rgba(90, 70, 50, 0.16)",
    sun: "#FFD77A",
    ray: "#F5BD57",
    cloud: "#FFFFFF",
    flowerA: "#F7A8B8",
    flowerB: "#FFE08A",
    stem: "#7FBF8A",
    body: "#A5DEC7",
    bodyShade: "#8BCFB5",
    outline: "#3E7C69",
    belly: "#F0FBF5",
    bellyLine: "#BFE5D3",
    earInner: "#FFC4CF",
    cheek: "#FF9FB2",
    eye: "#2F3B3F",
    white: "#FFFFFF",
    mouth: "#3D4B4A",
    sprout: "#5FAE63",
    sproutLight: "#8ED182",
    sproutOutline: "#3E7C69",
    heart: "#FF7E9D",
    crumb: "#F2A65A",
    zzz: "#7C88C9",
  },
  night: {
    bg: "#232A4A",
    bgAccent: "#2C355C",
    floor: "#1B2140",
    rug: "#39477A",
    rugEdge: "#4A5A93",
    shadow: "rgba(8, 10, 25, 0.35)",
    star: "#F4E7B0",
    starDim: "#AEB6DE",
    moon: "#FFE9A8",
    body: "#9AD6C2",
    bodyShade: "#82C6B0",
    outline: "#2F6355",
    belly: "#E9F7F1",
    bellyLine: "#B4DECE",
    earInner: "#F7AFBD",
    cheek: "#FF9FB2",
    eye: "#243137",
    white: "#FFFFFF",
    mouth: "#2F3F40",
    sprout: "#59A25C",
    sproutLight: "#82C778",
    sproutOutline: "#2F6355",
    heart: "#FF8FA9",
    crumb: "#F2A65A",
    zzz: "#CBD3FF",
    blanket: "#5B6DB0",
    blanketEdge: "#8C9EDD",
    blanketStar: "#F4E7B0",
  },
};

const STARS = [
  [3, 3, 1],
  [6, 6, 0.7],
  [10, 2, 0.8],
  [13, 6, 0.6],
  [19, 2, 0.9],
  [30, 10, 0.7],
  [2, 9, 0.6],
  [11, 9, 0.5],
  [20, 7, 0.6],
  [31, 2, 0.5],
];

function rect(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function ellipse(ctx, cx, cy, rx, ry, color) {
  ctx.fillStyle = color;
  const x0 = Math.floor(cx - rx);
  const x1 = Math.ceil(cx + rx);
  const y0 = Math.floor(cy - ry);
  const y1 = Math.ceil(cy + ry);
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const nx = (x + 0.5 - cx) / rx;
      const ny = (y + 0.5 - cy) / ry;
      if (nx * nx + ny * ny <= 1) ctx.fillRect(x, y, 1, 1);
    }
  }
}

function layeredEllipse(ctx, cx, cy, rx, ry, outline, fill, ring = 0.95) {
  const orx = rx + ring;
  const ory = ry + ring;
  const x0 = Math.floor(cx - orx);
  const x1 = Math.ceil(cx + orx);
  const y0 = Math.floor(cy - ory);
  const y1 = Math.ceil(cy + ory);
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const dxO = (x + 0.5 - cx) / orx;
      const dyO = (y + 0.5 - cy) / ory;
      if (dxO * dxO + dyO * dyO > 1) continue;
      const dxI = (x + 0.5 - cx) / rx;
      const dyI = (y + 0.5 - cy) / ry;
      ctx.fillStyle = dxI * dxI + dyI * dyI <= 1 ? fill : outline;
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

function drawCloud(ctx, x, y, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 4, 1);
  ctx.fillRect(x - 1, y + 1, 6, 2);
  ctx.fillRect(x + 1, y + 3, 4, 1);
}

function drawScene(ctx, palette, night, t, calm) {
  rect(ctx, 0, 0, GRID, GRID, palette.bg);
  ellipse(ctx, 3, 11, 8, 7, palette.bgAccent);
  ellipse(ctx, 30, 13, 7, 9, palette.bgAccent);

  if (night) {
    ellipse(ctx, 26.5, 5, 2.7, 2.7, palette.moon);
    ellipse(ctx, 28.2, 4.1, 2.3, 2.3, palette.bg);
    STARS.forEach(([x, y, base], index) => {
      ctx.globalAlpha = calm ? 0.85 * base : (0.55 + 0.4 * Math.sin(t * 1.5 + index * 1.9)) * base;
      rect(ctx, x, y, 1, 1, index % 3 === 0 ? palette.starDim : palette.star);
    });
    ctx.globalAlpha = 1;
  } else {
    rect(ctx, 26, 1, 2, 1, palette.ray);
    rect(ctx, 26, 8, 2, 1, palette.ray);
    rect(ctx, 23, 4, 1, 2, palette.ray);
    rect(ctx, 29, 4, 1, 2, palette.ray);
    ellipse(ctx, 26.5, 5, 2.2, 2.2, palette.sun);
    ctx.globalAlpha = 0.72;
    drawCloud(ctx, 4, 6, palette.cloud);
    drawCloud(ctx, 14, 3, palette.cloud);
    ctx.globalAlpha = 1;
  }

  rect(ctx, 0, 25, GRID, 7, palette.floor);
  rect(ctx, 0, 25, GRID, 0.5, palette.bgAccent);
  ellipse(ctx, 16, 28.2, 11, 3.3, palette.rugEdge);
  ellipse(ctx, 16, 28.2, 10.2, 2.6, palette.rug);

  if (!night) {
    rect(ctx, 3, 28, 1, 3, palette.stem);
    rect(ctx, 2, 27, 3, 1, palette.flowerA);
    rect(ctx, 3, 26, 1, 1, palette.flowerA);
    rect(ctx, 3, 27, 1, 1, palette.flowerB);
    rect(ctx, 28, 29, 1, 2, palette.stem);
    rect(ctx, 27, 28, 3, 1, palette.flowerA);
    rect(ctx, 28, 27, 1, 1, palette.flowerA);
    rect(ctx, 28, 28, 1, 1, palette.flowerB);
  }
}

function computeBob(pose, reactionAge, t, calm) {
  if (calm) return 0;
  if (pose === "sleeping") return Math.floor(t / 1.6) % 2;
  if (pose === "happy" && reactionAge >= 0 && reactionAge < 900) {
    return [0, -1, -2, -2, -1, 0][Math.floor(reactionAge / 120) % 6];
  }
  if (pose === "sleepy") return Math.floor(t / 2.2) % 2;
  if (pose === "eating") return Math.floor(t / 0.28) % 2;
  return Math.floor(t / 1.1) % 2;
}

function drawEyes(ctx, palette, pose, blink, fy) {
  const L = 12;
  const R = 18;
  const Y = 15 + fy;
  if (pose === "happy" || pose === "eating") {
    for (const x of [L, R]) {
      rect(ctx, x, Y + 1, 1, 1, palette.eye);
      rect(ctx, x + 1, Y, 1, 1, palette.eye);
      rect(ctx, x + 2, Y + 1, 1, 1, palette.eye);
    }
    return;
  }
  if (pose === "sleeping" || pose === "sleepy") {
    for (const x of [L, R]) rect(ctx, x, Y + 1, 2, 1, palette.eye);
    return;
  }
  if (pose === "droopy") {
    for (const x of [L, R]) {
      rect(ctx, x, Y + 1, 2, 2, palette.eye);
      rect(ctx, x, Y + 1, 2, 1, palette.white);
    }
    return;
  }
  if (blink) {
    for (const x of [L, R]) rect(ctx, x, Y + 1, 2, 1, palette.eye);
    return;
  }
  for (const x of [L, R]) {
    rect(ctx, x, Y, 2, 2, palette.eye);
    rect(ctx, x, Y, 1, 1, palette.white);
  }
}

function drawMouth(ctx, palette, pose, t, fy, calm) {
  const x = 15;
  const y = 20 + fy;
  if (pose === "happy") {
    rect(ctx, x - 1, y, 1, 1, palette.mouth);
    rect(ctx, x, y + 1, 2, 1, palette.mouth);
    rect(ctx, x + 2, y, 1, 1, palette.mouth);
    return;
  }
  if (pose === "eating") {
    const open = calm ? false : Math.floor(t / 0.18) % 2 === 0;
    if (open) rect(ctx, x, y, 2, 2, palette.mouth);
    else rect(ctx, x, y + 1, 2, 1, palette.mouth);
    return;
  }
  if (pose === "sleeping" || pose === "sleepy") {
    rect(ctx, x, y + 1, 2, 1, palette.mouth);
    return;
  }
  if (pose === "droopy") {
    rect(ctx, x - 1, y + 1, 1, 1, palette.mouth);
    rect(ctx, x, y, 2, 1, palette.mouth);
    rect(ctx, x + 2, y + 1, 1, 1, palette.mouth);
    return;
  }
  rect(ctx, x, y + 1, 2, 1, palette.mouth);
}

function drawBlanket(ctx, palette, b) {
  const y = 22 + b;
  rect(ctx, 10, y, 12, 1, palette.blanketEdge);
  rect(ctx, 9, y + 1, 14, 3, palette.blanketEdge);
  rect(ctx, 10, y + 4, 12, 1, palette.blanketEdge);
  rect(ctx, 10, y + 1, 12, 3, palette.blanket);
  rect(ctx, 12, y + 2, 1, 1, palette.blanketStar);
  rect(ctx, 19, y + 1, 1, 1, palette.blanketStar);
  rect(ctx, 16, y + 3, 1, 1, palette.blanketStar);
}

function drawPet(ctx, palette, pose, b, t, blink, calm, night) {
  ellipse(ctx, 16, 26.4, 7.2, 1.5, palette.shadow);

  rect(ctx, 15, 8 + b, 2, 4, palette.sproutOutline);
  rect(ctx, 15, 8 + b, 1, 3, palette.sprout);
  rect(ctx, 12, 6 + b, 3, 2, palette.sproutOutline);
  rect(ctx, 12, 6 + b, 2, 1, palette.sproutLight);
  rect(ctx, 17, 6 + b, 3, 2, palette.sproutOutline);
  rect(ctx, 18, 6 + b, 2, 1, palette.sproutLight);

  layeredEllipse(ctx, 8.8, 11.6 + b, 2.2, 2.2, palette.outline, palette.body, 0.9);
  layeredEllipse(ctx, 23.2, 11.6 + b, 2.2, 2.2, palette.outline, palette.body, 0.9);
  ellipse(ctx, 8.8, 12.2 + b, 1, 1, palette.earInner);
  ellipse(ctx, 23.2, 12.2 + b, 1, 1, palette.earInner);

  const armLift = pose === "happy" ? -2 : pose === "sleeping" ? 1 : 0;
  layeredEllipse(ctx, 7.7, 19 + b + armLift, 1.5, 1.9, palette.outline, palette.body, 0.9);
  layeredEllipse(ctx, 24.3, 19 + b + armLift, 1.5, 1.9, palette.outline, palette.body, 0.9);

  layeredEllipse(ctx, 16, 17.5 + b, 7.4, 6.6, palette.outline, palette.body, 0.95);

  ellipse(ctx, 16, 20.2 + b, 5.7, 3.5, palette.bodyShade);
  ellipse(ctx, 16, 20.2 + b, 4.7, 3.1, palette.belly);
  ellipse(ctx, 14.6, 19.2 + b, 1.3, 0.9, palette.white);

  layeredEllipse(ctx, 11.6, 24.6 + b, 2, 1.4, palette.outline, palette.body, 0.85);
  layeredEllipse(ctx, 20.4, 24.6 + b, 2, 1.4, palette.outline, palette.body, 0.85);

  rect(ctx, 10, 18 + b, 2, 1, palette.cheek);
  rect(ctx, 20, 18 + b, 2, 1, palette.cheek);
  drawEyes(ctx, palette, pose, blink, b);
  drawMouth(ctx, palette, pose, t, b, calm);

  if (night && pose === "sleeping") drawBlanket(ctx, palette, b);
}

function drawZ(ctx, x, y, color, big) {
  ctx.fillStyle = color;
  const xi = Math.round(x);
  const yi = Math.round(y);
  if (big) {
    ctx.fillRect(xi, yi, 3, 1);
    ctx.fillRect(xi + 1, yi + 1, 1, 1);
    ctx.fillRect(xi, yi + 2, 3, 1);
  } else {
    ctx.fillRect(xi, yi, 2, 1);
    ctx.fillRect(xi + 1, yi + 1, 1, 1);
    ctx.fillRect(xi, yi + 2, 2, 1);
  }
}

function drawHeart(ctx, x, y, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 1, 1);
  ctx.fillRect(x + 2, y, 1, 1);
  ctx.fillRect(x, y + 1, 3, 1);
  ctx.fillRect(x + 1, y + 2, 1, 1);
}

function drawParticles(ctx, palette, pose, b, t, reactionAge, calm, night) {
  if (pose === "sleeping") {
    if (calm) {
      drawZ(ctx, 24, 10 + b, palette.zzz, true);
      return;
    }
    for (let i = 0; i < 3; i += 1) {
      const age = (t * 0.5 + i / 3) % 1;
      ctx.globalAlpha = Math.max(0, 1 - age) * 0.95;
      drawZ(ctx, 23.5 + i * 1.2 + age * 2.4, 12 + b - age * 6 + i * 0.5, palette.zzz, i > 0);
    }
    ctx.globalAlpha = 1;
    return;
  }

  if (pose === "happy" && reactionAge >= 0 && reactionAge < 1500) {
    if (calm) {
      drawHeart(ctx, 25, 11 + b, palette.heart);
      return;
    }
    for (let i = 0; i < 3; i += 1) {
      const age = (reactionAge - i * 160) / 900;
      if (age <= 0 || age >= 1) continue;
      ctx.globalAlpha = 1 - age;
      drawHeart(ctx, Math.round(25 + i * 1.1 - age * 1.2), Math.round(12 + b - age * 6 + i * 0.6), palette.heart);
    }
    ctx.globalAlpha = 1;
    return;
  }

  if (pose === "eating" && reactionAge >= 0 && reactionAge < 1600) {
    if (calm) {
      rect(ctx, 18, 22 + b, 1, 1, palette.crumb);
      return;
    }
    for (let i = 0; i < 3; i += 1) {
      const phase = (t * 1.5 + i / 3) % 1;
      ctx.globalAlpha = Math.max(0, 1 - phase);
      rect(ctx, Math.round(17 + i * 0.8 + phase * 2), Math.round(20.5 + b + phase * 2.4), 1, 1, palette.crumb);
    }
    ctx.globalAlpha = 1;
  }
}

export function createPetRenderer(canvas) {
  let ctx = null;
  try {
    ctx = canvas.getContext("2d");
  } catch {
    ctx = null;
  }

  function draw(state, pose, nowMs, seconds) {
    if (!ctx || !state) return;
    const t = Number.isFinite(seconds) ? seconds : 0;
    const night = pose === "sleeping";
    const palette = night ? PALETTE.night : PALETTE.day;
    const calm = Boolean(state.settings && state.settings.calm);
    const reactionAge =
      state.lastActionAt && Number.isFinite(nowMs) ? nowMs - state.lastActionAt : -1;
    const b = computeBob(pose, reactionAge, t, calm);
    const blink = pose === "idle" && !calm && t % 3.6 > 3.44;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(CELL, 0, 0, CELL, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;

    drawScene(ctx, palette, night, t, calm);
    drawPet(ctx, palette, pose, b, t, blink, calm, night);
    drawParticles(ctx, palette, pose, b, t, reactionAge, calm, night);
    ctx.globalAlpha = 1;
  }

  return { draw };
}
