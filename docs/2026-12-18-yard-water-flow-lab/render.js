(function (root) {
  'use strict';

  const L = root.YardLogic;
  if (!L) return;

  const FONT = 'system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  const LOW = [214, 196, 148];
  const HIGH = [86, 122, 86];

  function mixColor(a, b, t, shade) {
    const factor = typeof shade === 'number' ? shade : 1;
    const r = Math.round(Math.min(255, Math.max(0, (a[0] + (b[0] - a[0]) * t) * factor)));
    const g = Math.round(Math.min(255, Math.max(0, (a[1] + (b[1] - a[1]) * t) * factor)));
    const bl = Math.round(Math.min(255, Math.max(0, (a[2] + (b[2] - a[2]) * t) * factor)));
    return 'rgb(' + r + ',' + g + ',' + bl + ')';
  }

  function terrainColor(elev, shade) {
    const t = L.clamp((elev - 20) / 40, 0, 1);
    return mixColor(LOW, HIGH, t, shade);
  }

  function objectBaseFill(type) {
    if (type === 'swale') return 'rgba(20, 92, 98, 0.32)';
    if (type === 'berm') return 'rgba(170, 112, 52, 0.34)';
    if (type === 'rainGarden') return 'rgba(38, 134, 96, 0.36)';
    if (type === 'hard') return 'rgba(92, 96, 104, 0.52)';
    return null;
  }

  function drawObjectPattern(ctx, type, cx, cy, cw, ch) {
    const size = Math.min(cw, ch);
    ctx.save();
    if (type === 'swale') {
      ctx.strokeStyle = 'rgba(205, 243, 242, 0.75)';
      ctx.lineWidth = Math.max(1, size * 0.12);
      ctx.beginPath();
      ctx.moveTo(cx - cw * 0.26, cy);
      ctx.lineTo(cx + cw * 0.26, cy);
      ctx.stroke();
    } else if (type === 'berm') {
      ctx.fillStyle = 'rgba(255, 226, 172, 0.82)';
      ctx.beginPath();
      ctx.moveTo(cx, cy - ch * 0.22);
      ctx.lineTo(cx + cw * 0.22, cy + ch * 0.18);
      ctx.lineTo(cx - cw * 0.22, cy + ch * 0.18);
      ctx.closePath();
      ctx.fill();
    } else if (type === 'rainGarden') {
      ctx.strokeStyle = 'rgba(226, 252, 236, 0.85)';
      ctx.fillStyle = 'rgba(226, 252, 236, 0.45)';
      ctx.lineWidth = Math.max(1, size * 0.09);
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (type === 'hard') {
      ctx.strokeStyle = 'rgba(238, 238, 232, 0.45)';
      ctx.lineWidth = Math.max(1, size * 0.08);
      ctx.beginPath();
      ctx.moveTo(cx - cw * 0.24, cy + ch * 0.24);
      ctx.lineTo(cx + cw * 0.24, cy - ch * 0.24);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawGrid(ctx, ox, oy, width, height, yard, options) {
    const opts = options || {};
    const cols = yard.cols;
    const rows = yard.rows;
    const cw = width / cols;
    const ch = height / rows;
    const eff = L.computeEffectiveElevations(yard);
    const shade = new Float64Array(cols * rows);
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < cols; x += 1) {
        const left = eff[y * cols + (x > 0 ? x - 1 : x)];
        const right = eff[y * cols + (x < cols - 1 ? x + 1 : x)];
        const up = eff[(y > 0 ? y - 1 : y) * cols + x];
        const down = eff[(y < rows - 1 ? y + 1 : y) * cols + x];
        shade[y * cols + x] = L.clamp(1 + (right - left) * 0.09 + (down - up) * 0.09, 0.72, 1.24);
      }
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, width, height);
    ctx.clip();
    ctx.fillStyle = '#d8cba8';
    ctx.fillRect(ox, oy, width, height);

    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < cols; x += 1) {
        const i = y * cols + x;
        const px = ox + x * cw;
        const py = oy + y * ch;
        ctx.fillStyle = terrainColor(eff[i], shade[i]);
        ctx.fillRect(px - 0.25, py - 0.25, cw + 0.5, ch + 0.5);
        const baseFill = objectBaseFill(yard.objects[i]);
        if (baseFill) {
          ctx.fillStyle = baseFill;
          ctx.fillRect(px - 0.25, py - 0.25, cw + 0.5, ch + 0.5);
        }
      }
    }

    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < cols; x += 1) {
        const depth = yard.water[y * cols + x];
        if (depth <= 0.08) continue;
        const alpha = Math.min(0.8, Math.pow(depth / 26, 0.55));
        ctx.fillStyle = 'rgba(38, 113, 170, ' + alpha.toFixed(3) + ')';
        ctx.fillRect(ox + x * cw - 0.25, oy + y * ch - 0.25, cw + 0.5, ch + 0.5);
        if (depth >= 8) {
          ctx.fillStyle = 'rgba(210, 240, 255, ' + Math.min(0.5, alpha * 0.45).toFixed(3) + ')';
          ctx.beginPath();
          ctx.ellipse(ox + (x + 0.5) * cw, oy + (y + 0.5) * ch, cw * 0.22, ch * 0.16, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < cols; x += 1) {
        const type = yard.objects[y * cols + x];
        if (!type) continue;
        drawObjectPattern(ctx, type, ox + (x + 0.5) * cw, oy + (y + 0.5) * ch, cw, ch);
      }
    }

    const gridAlpha = typeof opts.gridAlpha === 'number' ? opts.gridAlpha : 0;
    if (gridAlpha > 0) {
      ctx.strokeStyle = 'rgba(30, 48, 40, ' + gridAlpha + ')';
      ctx.lineWidth = Math.max(0.5, cw * 0.035);
      ctx.beginPath();
      for (let x = 1; x < cols; x += 1) {
        ctx.moveTo(ox + x * cw, oy);
        ctx.lineTo(ox + x * cw, oy + height);
      }
      for (let y = 1; y < rows; y += 1) {
        ctx.moveTo(ox, oy + y * ch);
        ctx.lineTo(ox + width, oy + y * ch);
      }
      ctx.stroke();
    }

    if (opts.cursor) {
      const cx = ox + opts.cursor.x * cw;
      const cy = oy + opts.cursor.y * ch;
      ctx.lineWidth = Math.max(2, cw * 0.14);
      ctx.strokeStyle = opts.focused ? '#fff8e8' : 'rgba(255, 248, 232, 0.75)';
      ctx.strokeRect(cx, cy, cw, ch);
      ctx.lineWidth = Math.max(1, cw * 0.06);
      ctx.strokeStyle = '#173c40';
      ctx.strokeRect(cx, cy, cw, ch);
    }

    ctx.restore();
  }

  function drawYard(canvas, options) {
    if (!canvas || !options || !options.yard) return;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(1, rect.width || 320);
    const cssH = cssW * (options.yard.rows / options.yard.cols);
    const dpr = Math.min(root.devicePixelRatio || 1, 2);
    const bw = Math.max(1, Math.round(cssW * dpr));
    const bh = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width !== bw) canvas.width = bw;
    if (canvas.height !== bh) canvas.height = bh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    drawGrid(ctx, 0, 0, cssW, cssH, options.yard, {
      gridAlpha: 0.1,
      cursor: options.cursor,
      focused: options.focused
    });
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function drawMetricCard(ctx, x, y, w, h, label, value, sub) {
    ctx.save();
    roundRectPath(ctx, x, y, w, h, 18);
    ctx.fillStyle = '#fbf8f0';
    ctx.fill();
    ctx.strokeStyle = '#d8cfbc';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#5c6b60';
    ctx.font = '600 20px ' + FONT;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(label, x + 24, y + 22);
    ctx.fillStyle = '#1f3b3d';
    ctx.font = '700 40px ' + FONT;
    ctx.fillText(value, x + 24, y + 54);
    ctx.fillStyle = '#6a776d';
    ctx.font = '400 18px ' + FONT;
    ctx.fillText(sub, x + 24, y + 104);
    ctx.restore();
  }

  function renderPlanCanvas(yard, summary, meta) {
    const info = meta || {};
    const s = summary || {
      rainL: 0, retainedL: 0, infiltratedL: 0, runoffL: 0,
      retentionPct: 0, presetMm: 25
    };
    const width = 1200;
    const height = 1120;
    const canvas = root.document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#f4efe4';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#2f6f6c';
    ctx.fillRect(0, 0, width, 14);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#1f2f29';
    ctx.font = '700 44px ' + FONT;
    ctx.fillText('마당 물길 계획서', 60, 86);
    ctx.fillStyle = '#5c6b60';
    ctx.font = '400 21px ' + FONT;
    ctx.fillText('24×16 격자 · 한 칸 0.5m · 높낮이와 물길 배치도', 60, 124);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#2f6f6c';
    ctx.font = '700 24px ' + FONT;
    ctx.fillText((info.presetLabel || '보통 비') + ' · ' + s.presetMm + 'mm', width - 60, 84);
    ctx.fillStyle = '#6a776d';
    ctx.font = '400 19px ' + FONT;
    ctx.fillText(info.dateText || '', width - 60, 118);
    ctx.textAlign = 'left';

    const gx = 60;
    const gy = 158;
    const gw = 1080;
    const gh = 720;
    drawGrid(ctx, gx, gy, gw, gh, yard, { gridAlpha: 0.16 });
    ctx.strokeStyle = '#24322b';
    ctx.lineWidth = 3;
    ctx.strokeRect(gx, gy, gw, gh);

    ctx.textAlign = 'right';
    ctx.fillStyle = s.simulated ? '#2f6f6c' : '#8a7d68';
    ctx.font = '600 18px ' + FONT;
    ctx.fillText(s.simulated ? '비 시뮬레이션 결과' : '아직 비를 뿌리지 않은 계획', width - 60, 908);
    ctx.textAlign = 'left';

    const cardY = 922;
    const cardW = 258;
    const gap = 16;
    drawMetricCard(ctx, 60, cardY, cardW, 146, '총 강우량', L.formatLiters(s.rainL),
      '강우 프리셋 ' + s.presetMm + 'mm');
    drawMetricCard(ctx, 60 + (cardW + gap), cardY, cardW, 146, '마당에 머문 물',
      L.formatLiters(s.retainedL), '보유율 ' + L.formatPercent(s.retentionPct));
    drawMetricCard(ctx, 60 + (cardW + gap) * 2, cardY, cardW, 146, '흙으로 스며든 물',
      L.formatLiters(s.infiltratedL), '지표에 고인 물 ' + L.formatLiters(s.surfaceL));
    drawMetricCard(ctx, 60 + (cardW + gap) * 3, cardY, cardW, 146, '마당 밖 유출수',
      L.formatLiters(s.runoffL), '유출률 ' + L.formatPercent(s.runoffPct));

    ctx.fillStyle = '#7a857c';
    ctx.font = '400 17px ' + FONT;
    ctx.fillText('마당 물길 실험실 · 브라우저 안에서만 저장되는 개인 계획도', 60, 1100);
    ctx.textAlign = 'right';
    ctx.fillText(info.footerRight || '', width - 60, 1100);
    return canvas;
  }

  function exportPlanBlob(yard, summary, meta) {
    return new Promise(function (resolve, reject) {
      try {
        const canvas = renderPlanCanvas(yard, summary, meta);
        if (typeof canvas.toBlob !== 'function') {
          reject(new Error('이 브라우저에서는 PNG 내보내기를 지원하지 않습니다.'));
          return;
        }
        canvas.toBlob(function (blob) {
          if (blob) resolve(blob);
          else reject(new Error('PNG 이미지를 만들지 못했습니다.'));
        }, 'image/png');
      } catch (error) {
        reject(error);
      }
    });
  }

  root.YardRender = {
    drawYard,
    renderPlanCanvas,
    exportPlanBlob,
    terrainColor
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
