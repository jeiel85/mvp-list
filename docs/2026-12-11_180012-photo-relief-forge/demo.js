// Procedural demo photograph. Everything is drawn locally with canvas 2D so the
// app stays useful (and the smoke test stays meaningful) without a network.

export function createDemoImage() {
  const width = 720;
  const height = 540;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  const sky = ctx.createLinearGradient(0, 0, 0, height * 0.72);
  sky.addColorStop(0, "#3c4058");
  sky.addColorStop(0.42, "#8d6a69");
  sky.addColorStop(0.72, "#e3a86f");
  sky.addColorStop(1, "#f6d9a0");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(500, 208, 10, 500, 208, 190);
  glow.addColorStop(0, "rgba(255, 250, 230, 1)");
  glow.addColorStop(0.35, "rgba(255, 238, 191, 0.85)");
  glow.addColorStop(1, "rgba(255, 226, 168, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(300, 20, 420, 400);

  ctx.fillStyle = "#fffdf2";
  ctx.beginPath();
  ctx.arc(500, 208, 58, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(255, 244, 218, 0.34)";
  for (const [x, y, rx, ry] of [
    [128, 106, 94, 16],
    [232, 146, 128, 14],
    [612, 120, 84, 12],
    [392, 84, 70, 10],
  ]) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const ridge = (points, color) => {
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };

  ridge(
    [
      [0, 348],
      [92, 302],
      [178, 336],
      [268, 286],
      [352, 330],
      [452, 296],
      [548, 334],
      [640, 300],
      [720, 332],
    ],
    "#9b7c66",
  );
  ridge(
    [
      [0, 402],
      [104, 352],
      [204, 392],
      [318, 338],
      [420, 386],
      [538, 346],
      [626, 384],
      [720, 356],
    ],
    "#70594b",
  );
  ridge(
    [
      [0, 466],
      [110, 414],
      [214, 452],
      [330, 402],
      [444, 448],
      [566, 408],
      [656, 444],
      [720, 420],
    ],
    "#453830",
  );
  ridge(
    [
      [0, 540],
      [124, 492],
      [262, 524],
      [402, 486],
      [548, 522],
      [650, 494],
      [720, 516],
    ],
    "#231f1e",
  );

  // A tiny pavilion on the middle ridge.
  ctx.fillStyle = "#d7cab2";
  ctx.fillRect(556, 372, 46, 26);
  ctx.fillStyle = "#2b2522";
  ctx.beginPath();
  ctx.moveTo(544, 374);
  ctx.lineTo(579, 350);
  ctx.lineTo(614, 374);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#40342c";
  ctx.fillRect(566, 384, 10, 14);
  ctx.fillStyle = "rgba(255, 232, 186, 0.8)";
  ctx.fillRect(588, 382, 8, 8);

  // Grass-like strokes add fine height variation in the foreground.
  ctx.strokeStyle = "rgba(126, 104, 82, 0.4)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 90; i += 1) {
    const x = (i * 83) % width;
    const y = 486 + ((i * 37) % 46);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 5, y - 12, x + 12, y - 19);
    ctx.stroke();
  }

  return canvas;
}
