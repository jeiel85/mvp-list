function newCanvas(width, height, background) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
  }
  return { canvas, ctx, width, height };
}

function rr(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function rect(ctx, x, y, w, h, r, color) {
  rr(ctx, x, y, w, h, r);
  ctx.fillStyle = color;
  ctx.fill();
}

function stroke(ctx, x, y, w, h, r, color, lineWidth) {
  rr(ctx, x, y, w, h, r);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function circle(ctx, x, y, r, color) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function gradient(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [offset, color] of stops) g.addColorStop(offset, color);
  return g;
}

function dashboardDark() {
  const { canvas, ctx, width: W, height: H } = newCanvas(1440, 900, "#0f1720");
  rect(ctx, 0, 0, W, 74, 0, "#16212d");
  circle(ctx, 46, 37, 14, "#22d3ee");
  rect(ctx, 78, 29, 120, 16, 8, "#334155");
  rect(ctx, 1160, 24, 110, 28, 14, "#fb923c");
  rect(ctx, 1290, 24, 100, 28, 14, "#243241");
  rect(ctx, 0, 74, 220, H - 74, 0, "#131c26");
  for (let i = 0; i < 7; i++) {
    rect(ctx, 24, 110 + i * 54, 172, 32, 9, i === 0 ? "#1f3345" : "#182430");
    rect(ctx, 40, 121 + i * 54, 10, 10, 5, i === 0 ? "#22d3ee" : "#3b4b5d");
    rect(ctx, 64, 122 + i * 54, 80 + (i % 3) * 16, 8, 4, i === 0 ? "#a5f3fc" : "#435668");
  }
  const cards = [["#22d3ee", "#0e2f3a", 38, 118], ["#fb923c", "#3a2418", 66, 42], ["#a78bfa", "#2a2140", 51, 77], ["#34d399", "#123028", 88, 24]];
  cards.forEach(([accent, bg, value, bar], i) => {
    const x = 260 + i * 290;
    rect(ctx, x, 108, 266, 150, 18, bg);
    rect(ctx, x + 22, 130, 96, 12, 6, "#8fa3b8");
    rect(ctx, x + 22, 162, 110, 26, 8, accent);
    rect(ctx, x + 22, 214, 180, 10, 5, "#223243");
    rect(ctx, x + 22, 214, bar, 10, 5, accent);
  });
  rect(ctx, 260, 286, 730, 360, 20, "#131e2a");
  const pts = [0.62, 0.48, 0.55, 0.32, 0.4, 0.22, 0.3, 0.16, 0.26];
  ctx.beginPath();
  pts.forEach((p, i) => {
    const x = 300 + i * 82;
    const y = 590 - p * 250;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = "#22d3ee";
  ctx.lineWidth = 6;
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.lineTo(956, 610);
  ctx.lineTo(300, 610);
  ctx.closePath();
  ctx.fillStyle = "rgba(34, 211, 238, 0.12)";
  ctx.fill();
  pts.forEach((p, i) => circle(ctx, 300 + i * 82, 590 - p * 250, 7, "#0f1720"));
  pts.forEach((p, i) => circle(ctx, 300 + i * 82, 590 - p * 250, 4, "#67e8f9"));
  rect(ctx, 1014, 286, 366, 360, 20, "#131e2a");
  const bars = ["#fb923c", "#a78bfa", "#22d3ee", "#34d399", "#f472b6", "#facc15"];
  bars.forEach((color, i) => {
    const x = 1050 + i * 52;
    const h = 80 + ((i * 57) % 190);
    rect(ctx, x, 600 - h, 32, h, 8, color);
  });
  rect(ctx, 260, 676, 1120, 178, 20, "#131e2a");
  for (let i = 0; i < 4; i++) {
    rect(ctx, 290, 706 + i * 34, 70, 8, 4, "#5f7388");
    rect(ctx, 390, 706 + i * 34, 340 - i * 30, 8, 4, "#2b3c4d");
    rect(ctx, 900, 706 + i * 34, 110, 8, 4, i === 1 ? "#fb923c" : "#2b3c4d");
    rect(ctx, 1080, 706 + i * 34, 110, 8, 4, i === 2 ? "#22d3ee" : "#2b3c4d");
  }
  return { name: "대시보드 다크", canvas };
}

function landingLight() {
  const { canvas, ctx, width: W, height: H } = newCanvas(1440, 1000, "#fbfaf7");
  circle(ctx, 70, 56, 18, "#18181b");
  rect(ctx, 100, 47, 86, 16, 8, "#18181b");
  for (let i = 0; i < 4; i++) rect(ctx, 940 + i * 88, 48, 60, 12, 6, "#a1a1aa");
  rect(ctx, 1300, 38, 96, 36, 18, "#4f46e5");
  rect(ctx, 110, 178, 410, 86, 12, "#18181b");
  rect(ctx, 110, 282, 330, 86, 12, "#18181b");
  rect(ctx, 110, 406, 470, 16, 8, "#a1a1aa");
  rect(ctx, 110, 438, 390, 16, 8, "#c7c7cf");
  rect(ctx, 110, 492, 180, 52, 14, "#4f46e5");
  rect(ctx, 310, 492, 150, 52, 14, "#ffffff");
  stroke(ctx, 310, 492, 150, 52, 14, "#d4d4d8", 3);
  circle(ctx, 1080, 390, 240, "#facc15");
  rect(ctx, 820, 280, 360, 240, 28, "#18181b");
  rect(ctx, 852, 312, 160, 18, 9, "#fbbf24");
  rect(ctx, 852, 352, 240, 12, 6, "#52525b");
  rect(ctx, 852, 378, 190, 12, 6, "#3f3f46");
  rect(ctx, 1000, 430, 200, 170, 26, "#e4e4e7");
  circle(ctx, 1130, 480, 26, "#ef4444");
  rect(ctx, 110, 680, 300, 180, 18, "#f4f4f5");
  rect(ctx, 440, 680, 300, 180, 18, "#eef2ff");
  rect(ctx, 770, 680, 300, 180, 18, "#fef9c3");
  rect(ctx, 1100, 680, 230, 180, 18, "#dcfce7");
  [0, 1, 2, 3].forEach((i) => {
    const x = 140 + i * 330;
    circle(ctx, x + 18, 716, 18, ["#4f46e5", "#18181b", "#facc15", "#16a34a"][i]);
    rect(ctx, x, 758, 150, 14, 7, "#3f3f46");
    rect(ctx, x, 786, 200, 10, 5, "#a1a1aa");
    rect(ctx, x, 808, 160, 10, 5, "#c7c7cf");
  });
  return { name: "랜딩 화이트", canvas };
}

function promoOrange() {
  const { canvas, ctx, width: W, height: H } = newCanvas(1200, 628, "#ff7a2f");
  ctx.fillStyle = gradient(ctx, 0, 0, W, H, [[0, "#ff8a3d"], [0.55, "#f05a28"], [1, "#c81e2e"]]);
  ctx.fillRect(0, 0, W, H);
  circle(ctx, 940, 314, 250, "#ffe9c9");
  circle(ctx, 940, 314, 172, "#ffd166");
  circle(ctx, 940, 314, 94, "#1d1a17");
  rect(ctx, 76, 92, 120, 30, 15, "#1d1a17");
  rect(ctx, 76, 210, 430, 62, 12, "#fff7ec");
  rect(ctx, 76, 288, 360, 62, 12, "#fff7ec");
  rect(ctx, 76, 386, 310, 16, 8, "#ffd9bf");
  rect(ctx, 76, 416, 250, 16, 8, "#ffc7a6");
  rect(ctx, 76, 482, 220, 58, 16, "#1d1a17");
  rect(ctx, 100, 503, 130, 14, 7, "#ffe9c9");
  return { name: "프로모션 오렌지", canvas };
}

function mobilePink() {
  const { canvas, ctx, width: W, height: H } = newCanvas(390, 844, "#ff7aa8");
  ctx.fillStyle = gradient(ctx, 0, 0, 0, H, [[0, "#ffb3cf"], [0.55, "#ff6e9c"], [1, "#e63e74"]]);
  ctx.fillRect(0, 0, W, H);
  rect(ctx, 24, 48, 70, 18, 9, "#ffffff");
  rect(ctx, 300, 48, 66, 18, 9, "rgba(255,255,255,0.5)");
  rect(ctx, 28, 104, 334, 300, 28, "#fff5f8");
  circle(ctx, 110, 180, 48, "#ff4d86");
  rect(ctx, 180, 154, 140, 20, 10, "#2a1420");
  rect(ctx, 180, 188, 108, 14, 7, "#c79aab");
  rect(ctx, 56, 264, 278, 54, 16, "#ff4d86");
  circle(ctx, 88, 292, 14, "#fff5f8");
  rect(ctx, 118, 284, 130, 16, 8, "#fff5f8");
  rect(ctx, 56, 338, 278, 40, 14, "#ffe1ea");
  rect(ctx, 28, 432, 160, 150, 22, "#ffffff");
  circle(ctx, 68, 476, 22, "#facc15");
  rect(ctx, 48, 520, 100, 12, 6, "#2a1420");
  rect(ctx, 48, 540, 70, 10, 5, "#c79aab");
  rect(ctx, 202, 432, 160, 150, 22, "#2a1420");
  circle(ctx, 242, 476, 22, "#4ade80");
  rect(ctx, 222, 520, 100, 12, 6, "#fff5f8");
  rect(ctx, 222, 540, 70, 10, 5, "#8b6a78");
  rect(ctx, 28, 610, 334, 140, 24, "rgba(255,255,255,0.32)");
  rect(ctx, 92, 676, 90, 14, 7, "#fff5f8");
  rect(ctx, 92, 700, 210, 10, 5, "rgba(255,255,255,0.7)");
  rect(ctx, 24, 780, 342, 44, 22, "rgba(42,20,32,0.72)");
  for (let i = 0; i < 4; i++) circle(ctx, 74 + i * 80, 802, 10, i === 0 ? "#ffb3cf" : "rgba(255,255,255,0.4)");
  return { name: "모바일 핑크", canvas };
}

function codeEditor() {
  const { canvas, ctx, width: W, height: H } = newCanvas(1600, 1000, "#1e1b2e");
  rect(ctx, 0, 0, W, 66, 0, "#171426");
  circle(ctx, 36, 33, 10, "#f87171");
  circle(ctx, 66, 33, 10, "#fbbf24");
  circle(ctx, 96, 33, 10, "#4ade80");
  rect(ctx, 600, 16, 400, 34, 10, "#241f38");
  rect(ctx, 640, 27, 150, 12, 6, "#7c6fa8");
  rect(ctx, 0, 66, 280, H - 66, 0, "#1a1729");
  rect(ctx, 0, 66, 280, 54, 0, "#262139");
  for (let i = 0; i < 11; i++) {
    rect(ctx, 32, 150 + i * 46, 12, 12, 6, i === 3 ? "#a78bfa" : "#4c4368");
    rect(ctx, 58, 152 + i * 46, 110 + ((i * 37) % 70), 10, 5, i === 3 ? "#d8ccff" : "#5e5380");
  }
  const colors = ["#c4b5fd", "#7dd3fc", "#86efac", "#fca5a5", "#fcd34d"];
  for (let i = 0; i < 17; i++) {
    const y = 112 + i * 46;
    rect(ctx, 330, y, 34, 12, 5, "#4c4368");
    const indent = [0, 0, 34, 68, 68, 34, 34, 68, 102, 68, 34, 0, 34, 68, 68, 34, 0][i];
    const segments = 2 + (i % 3);
    let x = 390 + indent;
    for (let s = 0; s < segments; s++) {
      const w = 70 + ((i * 53 + s * 71) % 170);
      rect(ctx, x, y, w, 14, 7, colors[(i + s) % colors.length]);
      x += w + 18;
    }
  }
  rect(ctx, 280, 700, W - 280, 300, 0, "#181527");
  rect(ctx, 320, 732, 320, 16, 8, "#7c6fa8");
  rect(ctx, 320, 764, 680, 12, 6, "#4c4368");
  rect(ctx, 320, 790, 520, 12, 6, "#4c4368");
  rect(ctx, 320, 842, 130, 38, 12, "#a78bfa");
  return { name: "코드 에디터", canvas };
}

function chartMint() {
  const { canvas, ctx, width: W, height: H } = newCanvas(1280, 800, "#e7f6ef");
  rect(ctx, 0, 0, W, 76, 0, "#ffffff");
  circle(ctx, 48, 38, 16, "#0f9d8a");
  rect(ctx, 78, 30, 140, 16, 8, "#123c34");
  rect(ctx, 1030, 24, 200, 30, 15, "#0f9d8a");
  rect(ctx, 44, 112, 560, 280, 24, "#ffffff");
  rect(ctx, 76, 144, 180, 18, 9, "#0f2f29");
  rect(ctx, 76, 174, 120, 10, 5, "#82b3a8");
  [92, 180, 148, 250, 210, 290, 168].forEach((h, i) => {
    const x = 84 + i * 70;
    rect(ctx, x, 360 - h, 42, h, 9, i === 3 ? "#f97360" : "#0f9d8a");
  });
  rect(ctx, 44, 420, 560, 300, 24, "#ffffff");
  rect(ctx, 76, 452, 200, 18, 9, "#0f2f29");
  const donut = [["#0f9d8a", 0.42], ["#f97360", 0.28], ["#fbbf24", 0.2], ["#93c5fd", 0.1]];
  let a0 = -Math.PI / 2;
  circle(ctx, 190, 612, 100, "#eaf4f0");
  donut.forEach(([color, frac]) => {
    ctx.beginPath();
    ctx.moveTo(190, 612);
    ctx.arc(190, 612, 100, a0, a0 + frac * Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    a0 += frac * Math.PI * 2;
  });
  circle(ctx, 190, 612, 54, "#ffffff");
  donut.forEach(([color], i) => {
    rect(ctx, 330, 540 + i * 38, 14, 14, 7, color);
    rect(ctx, 356, 542 + i * 38, 150 - i * 24, 10, 5, "#8ab8ad");
  });
  rect(ctx, 636, 112, 600, 608, 24, "#ffffff");
  rect(ctx, 668, 144, 220, 18, 9, "#0f2f29");
  rect(ctx, 668, 174, 150, 10, 5, "#82b3a8");
  for (let i = 0; i < 4; i++) {
    const y = 226 + i * 112;
    rect(ctx, 668, y, 536, 90, 16, i === 1 ? "#e6f6f0" : "#f7fbf9");
    rect(ctx, 690, y + 20, 50, 50, 14, ["#0f9d8a", "#f97360", "#fbbf24", "#93c5fd"][i]);
    rect(ctx, 760, y + 26, 180, 12, 6, "#123c34");
    rect(ctx, 760, y + 48, 260, 10, 5, "#a5c8c0");
    rect(ctx, 1090, y + 32, 78, 26, 13, "#d4efe6");
  }
  return { name: "차트 민트", canvas };
}

function portfolioCream() {
  const { canvas, ctx, width: W, height: H } = newCanvas(1440, 900, "#f1e7d6");
  ctx.font = "900 210px Georgia, serif";
  ctx.fillStyle = "#1d1a17";
  ctx.fillText("Aa", 84, 280);
  circle(ctx, 1160, 190, 130, "#d94a2b");
  rect(ctx, 84, 350, 560, 12, 6, "#1d1a17");
  rect(ctx, 84, 380, 430, 12, 6, "#8f8170");
  rect(ctx, 84, 410, 320, 12, 6, "#8f8170");
  for (let i = 0; i < 3; i++) {
    const x = 84 + i * 276;
    rect(ctx, x, 490, 252, 300, 14, ["#1d1a17", "#d94a2b", "#e2d4bd"][i]);
    circle(ctx, x + 126, 610, 58, ["#f1e7d6", "#1d1a17", "#d94a2b"][i]);
    rect(ctx, x + 28, 700, 130, 12, 6, ["#f1e7d6", "#f1e7d6", "#1d1a17"][i]);
    rect(ctx, x + 28, 724, 90, 10, 5, ["#b9ab96", "#c7785f", "#8f8170"][i]);
  }
  circle(ctx, 1210, 650, 150, "#1d1a17");
  ctx.strokeStyle = "#f1e7d6";
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(1210, 650, 78, 0, Math.PI * 1.5);
  ctx.stroke();
  rect(ctx, 1250, 420, 50, 50, 25, "#f2c14e");
  return { name: "포트폴리오 크림", canvas };
}

function appSquare() {
  const { canvas, ctx, width: W, height: H } = newCanvas(1080, 1080, "#facc15");
  circle(ctx, 900, 160, 190, "#2563eb");
  circle(ctx, 140, 920, 130, "#ffffff");
  rect(ctx, 120, 150, 620, 780, 44, "#ffffff");
  rect(ctx, 170, 210, 150, 26, 13, "#1d1a17");
  rect(ctx, 170, 270, 520, 180, 28, "#2563eb");
  circle(ctx, 230, 360, 36, "#facc15");
  circle(ctx, 310, 360, 36, "#ffffff");
  circle(ctx, 390, 360, 36, "#f97360");
  rect(ctx, 520, 320, 130, 18, 9, "#bfdbfe");
  rect(ctx, 520, 352, 100, 18, 9, "#bfdbfe");
  rect(ctx, 170, 490, 300, 24, 12, "#1d1a17");
  rect(ctx, 170, 536, 420, 16, 8, "#cbd5e1");
  rect(ctx, 170, 566, 360, 16, 8, "#cbd5e1");
  rect(ctx, 170, 640, 160, 160, 28, "#fef3c7");
  rect(ctx, 350, 640, 160, 160, 28, "#dbeafe");
  rect(ctx, 530, 640, 160, 160, 28, "#fee2e2");
  rect(ctx, 170, 838, 240, 56, 18, "#1d1a17");
  rect(ctx, 200, 858, 150, 16, 8, "#facc15");
  rect(ctx, 800, 420, 190, 420, 38, "#1d1a17");
  rect(ctx, 830, 470, 130, 20, 10, "#ffffff");
  rect(ctx, 830, 520, 130, 90, 18, "#2563eb");
  rect(ctx, 830, 634, 130, 88, 18, "#f97360");
  rect(ctx, 830, 746, 130, 24, 12, "#facc15");
  circle(ctx, 895, 810, 14, "#5f5a4a");
  return { name: "앱 스퀘어 옐로", canvas };
}

function articleTall() {
  const { canvas, ctx, width: W, height: H } = newCanvas(800, 1400, "#f6efe4");
  rect(ctx, 0, 0, W, 420, 0, "#b45f3a");
  circle(ctx, 590, 180, 150, "#f2c14e");
  rect(ctx, 70, 260, 420, 90, 18, "#2b1a12");
  rect(ctx, 70, 370, 260, 22, 11, "#f6c9a8");
  rect(ctx, 70, 486, 120, 18, 9, "#b45f3a");
  rect(ctx, 70, 546, 580, 34, 12, "#1d1a17");
  rect(ctx, 70, 596, 470, 34, 12, "#1d1a17");
  for (let i = 0; i < 7; i++) {
    rect(ctx, 70, 690 + i * 44, 660 - (i % 3) * 90, 14, 7, "#a89c8c");
  }
  rect(ctx, 70, 1010, 660, 200, 22, "#e6d8c3");
  circle(ctx, 150, 1110, 48, "#b45f3a");
  rect(ctx, 230, 1072, 240, 16, 8, "#5d5145");
  rect(ctx, 230, 1104, 360, 12, 6, "#8a7d6d");
  rect(ctx, 230, 1128, 300, 12, 6, "#8a7d6d");
  for (let i = 0; i < 3; i++) rect(ctx, 70, 1258 + i * 38, 660 - i * 130, 12, 6, "#b9ad9d");
  return { name: "아티클 베이지", canvas };
}

function galleryDark() {
  const { canvas, ctx, width: W, height: H } = newCanvas(1600, 900, "#141414");
  rect(ctx, 70, 70, 280, 44, 12, "#f5f5f5");
  rect(ctx, 70, 134, 200, 16, 8, "#7a7a7a");
  const tiles = [
    [70, 210, 380, 260, "#ff5c5c"], [470, 210, 250, 260, "#ffd166"],
    [740, 210, 320, 260, "#06d6a0"], [1080, 210, 450, 260, "#118ab2"],
    [70, 490, 260, 330, "#8338ec"], [350, 490, 340, 330, "#ff8fab"],
    [710, 490, 400, 330, "#f4a261"], [1130, 490, 400, 330, "#2a9d8f"],
  ];
  tiles.forEach(([x, y, w, h, color], i) => {
    rect(ctx, x, y, w, h, 22, color);
    circle(ctx, x + w / 2, y + h / 2, Math.min(w, h) * 0.28, "rgba(20,20,20,0.25)");
    rect(ctx, x + 22, y + h - 48, 120, 14, 7, "rgba(20,20,20,0.45)");
    if (i % 2 === 0) circle(ctx, x + w - 46, y + 46, 18, "rgba(255,255,255,0.55)");
  });
  return { name: "갤러리 다크", canvas };
}

function posterGreen() {
  const { canvas, ctx, width: W, height: H } = newCanvas(900, 1200, "#123c2b");
  circle(ctx, 660, 300, 250, "#b6f36a");
  circle(ctx, 660, 300, 120, "#123c2b");
  circle(ctx, 660, 300, 52, "#f2c14e");
  for (let i = 0; i < 6; i++) rect(ctx, 60, 80 + i * 52, 120, 4, 2, "rgba(246,239,228,0.28)");
  ctx.font = "900 190px Georgia, serif";
  ctx.fillStyle = "#f6efe4";
  ctx.fillText("02", 60, 980);
  rect(ctx, 60, 1030, 420, 20, 10, "#f6efe4");
  rect(ctx, 60, 1070, 300, 14, 7, "#8fbf9c");
  rect(ctx, 560, 760, 280, 330, 24, "#f6efe4");
  rect(ctx, 590, 796, 220, 150, 16, "#e8552d");
  rect(ctx, 590, 972, 160, 16, 8, "#123c2b");
  rect(ctx, 590, 1002, 110, 12, 6, "#8a8577");
  rect(ctx, 590, 1028, 200, 12, 6, "#c9c0b0");
  return { name: "포스터 그린", canvas };
}

function wireframeLight() {
  const { canvas, ctx, width: W, height: H } = newCanvas(1200, 900, "#f4f6f8");
  rect(ctx, 0, 0, W, 70, 0, "#ffffff");
  stroke(ctx, 40, 20, 90, 30, 10, "#3b82f6", 4);
  stroke(ctx, 880, 20, 120, 30, 15, "#cbd5e1", 3);
  stroke(ctx, 1020, 20, 140, 30, 15, "#3b82f6", 4);
  stroke(ctx, 40, 106, 1120, 330, 22, "#9db8df", 4);
  for (let i = 0; i < 5; i++) {
    ctx.setLineDash([12, 10]);
    stroke(ctx, 80 + i * 218, 150, 190, 240, 14, "#cbd5e1", 3);
    ctx.setLineDash([]);
    rect(ctx, 112 + i * 218, 340, 126, 14, 7, "#cfd8e3");
  }
  for (let i = 0; i < 3; i++) {
    const x = 40 + i * 386;
    stroke(ctx, x, 480, 348, 280, 18, "#b9c6d8", 4);
    rect(ctx, x + 28, 508, 130, 18, 9, "#d7dee8");
    rect(ctx, x + 28, 544, 280, 12, 6, "#e2e8f0");
    rect(ctx, x + 28, 570, 230, 12, 6, "#e2e8f0");
    rect(ctx, x + 28, 620, 290, 110, 12, "#e9eef4");
    stroke(ctx, x + 28, 780 - 40, 150, 40, 20, "#3b82f6", 3);
  }
  for (let i = 0; i < 4; i++) rect(ctx, 40 + i * 290, 810, 250, 14, 7, "#dbe3ec");
  rect(ctx, 40, 850, 180, 10, 5, "#e2e8f0");
  return { name: "와이어프레임", canvas };
}

export function createSampleCanvases() {
  return [
    dashboardDark(), landingLight(), promoOrange(), mobilePink(),
    codeEditor(), chartMint(), portfolioCream(), appSquare(),
    articleTall(), galleryDark(), posterGreen(), wireframeLight(),
  ];
}
