// 벽화 현장기록 — 예시 벽면(오프라인 생성 이미지). 외부 이미지·네트워크를 쓰지 않는다.
import * as L from './logic.js';

function rect(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function circle(ctx, cx, cy, r, color) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function paintWall(canvas, variant) {
  const W = canvas.width;
  const H = canvas.height;
  const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, variant === 0 ? '#efe2ca' : '#e8e4da');
  g.addColorStop(1, variant === 0 ? '#d3bf9f' : '#c6c0b3');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = variant === 0 ? 'rgba(120,96,64,0.16)' : 'rgba(80,80,76,0.14)';
  ctx.lineWidth = Math.max(1, W * 0.002);
  const bh = H / 16;
  for (let row = 0; row <= 16; row += 1) {
    const y = row * bh;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
    const offset = row % 2 === 0 ? 0 : W / 16;
    for (let x = offset; x < W; x += W / 8) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + bh);
      ctx.stroke();
    }
  }

  if (variant === 0) {
    ctx.beginPath();
    ctx.moveTo(0, H * 0.72);
    ctx.quadraticCurveTo(W * 0.25, H * 0.5, W * 0.52, H * 0.76);
    ctx.quadraticCurveTo(W * 0.78, H * 0.94, W, H * 0.66);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fillStyle = '#4f9d86';
    ctx.fill();

    circle(ctx, W * 0.24, H * 0.27, H * 0.16, '#f2a13b');
    for (let i = 0; i < 10; i += 1) {
      const a = (Math.PI * 2 * i) / 10;
      ctx.beginPath();
      ctx.moveTo(W * 0.24 + Math.cos(a) * H * 0.2, H * 0.27 + Math.sin(a) * H * 0.2);
      ctx.lineTo(W * 0.24 + Math.cos(a) * H * 0.26, H * 0.27 + Math.sin(a) * H * 0.26);
      ctx.strokeStyle = '#f2a13b';
      ctx.lineWidth = H * 0.018;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    ctx.fillStyle = '#26323f';
    ctx.beginPath();
    ctx.ellipse(W * 0.66, H * 0.66, W * 0.07, H * 0.19, 0, 0, Math.PI * 2);
    ctx.fill();
    circle(ctx, W * 0.655, H * 0.42, H * 0.1, '#26323f');
    ctx.beginPath();
    ctx.moveTo(W * 0.6, H * 0.36);
    ctx.lineTo(W * 0.62, H * 0.26);
    ctx.lineTo(W * 0.645, H * 0.34);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(W * 0.68, H * 0.34);
    ctx.lineTo(W * 0.705, H * 0.25);
    ctx.lineTo(W * 0.72, H * 0.36);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#26323f';
    ctx.lineWidth = H * 0.024;
    ctx.beginPath();
    ctx.moveTo(W * 0.71, H * 0.8);
    ctx.quadraticCurveTo(W * 0.8, H * 0.86, W * 0.78, H * 0.7);
    ctx.stroke();

    rect(ctx, W * 0.84, H * 0.68, W * 0.09, H * 0.14, '#b8523f');
    circle(ctx, W * 0.885, H * 0.6, H * 0.09, '#e2668d');
    circle(ctx, W * 0.885, H * 0.6, H * 0.035, '#f7d55c');
  } else {
    const wash = ctx.createLinearGradient(0, 0, W, H);
    wash.addColorStop(0, 'rgba(250,248,240,0.62)');
    wash.addColorStop(1, 'rgba(238,236,228,0.5)');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, W, H);

    circle(ctx, W * 0.22, H * 0.3, H * 0.14, '#c94f7c');
    circle(ctx, W * 0.22, H * 0.3, H * 0.065, '#f6d264');

    for (let i = 0; i < 4; i += 1) {
      ctx.beginPath();
      ctx.moveTo(W * 0.46, H * (0.24 + i * 0.16));
      ctx.bezierCurveTo(W * 0.6, H * (0.08 + i * 0.16), W * 0.78, H * (0.38 + i * 0.16), W * 0.94, H * (0.2 + i * 0.16));
      ctx.lineTo(W * 0.94, H * (0.34 + i * 0.16));
      ctx.bezierCurveTo(W * 0.78, H * (0.5 + i * 0.16), W * 0.6, H * (0.22 + i * 0.16), W * 0.46, H * (0.38 + i * 0.16));
      ctx.closePath();
      ctx.fillStyle = ['#2f7fa3', '#3fa0b0', '#28658c', '#57b4b8'][i];
      ctx.fill();
    }

    ctx.strokeStyle = '#1f4d66';
    ctx.lineWidth = H * 0.02;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(W * 0.06, H * 0.78);
    ctx.quadraticCurveTo(W * 0.2, H * 0.66, W * 0.34, H * 0.78);
    ctx.quadraticCurveTo(W * 0.48, H * 0.9, W * 0.62, H * 0.78);
    ctx.stroke();

    for (let i = 0; i < 5; i += 1) {
      circle(ctx, W * (0.12 + i * 0.09), H * (0.88 - (i % 2) * 0.04), H * 0.026, '#f0c34d');
    }
    rect(ctx, W * 0.72, H * 0.78, W * 0.18, H * 0.06, '#1f4d66');
  }
}

export function makeSampleImages() {
  const out = [];
  for (const variant of [0, 1]) {
    const canvas = document.createElement('canvas');
    canvas.width = 1000;
    canvas.height = 640;
    paintWall(canvas, variant);
    out.push({ dataUrl: canvas.toDataURL('image/jpeg', 0.86), width: canvas.width, height: canvas.height });
  }
  return out;
}

export function buildSampleProject() {
  const [imgA, imgB] = makeSampleImages();
  const id = L.makeId('wall');
  const dateNow = new Date();
  const createdAt = new Date(dateNow.getFullYear(), dateNow.getMonth(), dateNow.getDate() - 5, 10, 0, 0).toISOString();
  const project = L.createProject({ title: '예시 벽면 · 골목 담장', location: '예시 마을 입구', note: '기능을 둘러보기 위해 앱이 직접 그린 예시 기록입니다. 자유롭게 패널을 고치거나 지워 보세요.' }, id, createdAt);
  project.isSample = true;

  const photoA = L.createPhoto({ id: `${id}-ph1`, label: '2023-05-14 기록', date: '2023-05-14', image: imgA.dataUrl, width: imgA.width, height: imgA.height });
  photoA.panels = [
    L.createPanel({ id: `${id}-ph1-p1`, rect: { x: 0.07, y: 0.12, w: 0.36, h: 0.56 }, label: '해 돋는 언덕' }),
    L.createPanel({ id: `${id}-ph1-p2`, rect: { x: 0.5, y: 0.26, w: 0.3, h: 0.5 }, label: '고양이와 화분' }),
  ];
  photoA.panels[0].artist = '한결';
  photoA.panels[0].year = '2019';
  photoA.panels[0].description = '마을 입구를 향해 해가 떠오르는 풍경. 주민들이 함께 초벌을 칠했다.';
  photoA.panels[0].condition = '좋음 · 색이 선명함';
  photoA.panels[1].artist = '모루';
  photoA.panels[1].year = '2021';
  photoA.panels[1].description = '골목 아이들이 자주 찾는 창가 자리의 고양이 그림.';
  photoA.panels[1].condition = '일부 바람 · 오른쪽 아래 긁힘';

  const photoB = L.createPhoto({ id: `${id}-ph2`, label: '2025-09-02 기록', date: '2025-09-02', image: imgB.dataUrl, width: imgB.width, height: imgB.height });
  photoB.panels = L.copyPanels(photoA.panels, `${id}-ph2`);
  photoB.panels[0].condition = '벽면 재도장으로 대부분 덧칠됨 · 윤곽만 남음';
  photoB.panels[1].condition = '새 그림으로 교체됨';
  const wave = L.createPanel({ id: `${id}-ph2-p3`, rect: { x: 0.47, y: 0.08, w: 0.46, h: 0.76 }, label: '새 벽화 — 파도' });
  wave.artist = '청록';
  wave.year = '2025';
  wave.description = '덧칠 후 새로 그린 파도와 해초 문양. 축제 기간에 완성했다.';
  wave.condition = '새로 그림 · 상태 좋음';
  photoB.panels.push(wave);

  project.photos = [photoA, photoB];
  project.updatedAt = dateNow.toISOString();
  return project;
}
