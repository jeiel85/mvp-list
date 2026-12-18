import { formatNumber, escapeHTML } from './csv.js';

export function compactNumber(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '';
  const abs = Math.abs(n);
  const trim = (x) => String(Math.round(x * 10) / 10);
  if (abs >= 1e12) return trim(n / 1e12) + '조';
  if (abs >= 1e8) return trim(n / 1e8) + '억';
  if (abs >= 1e4) return trim(n / 1e4) + '만';
  return formatNumber(n);
}

export function buildChartSpec(result, options = {}) {
  const groupCol = result.columns.find((c) => c.role === 'group');
  if (!groupCol) {
    return { type: 'bar', points: [], truncated: false, empty: '그룹 열을 선택하면 막대 또는 선 차트가 그려집니다.' };
  }
  const numericCols = result.columns.filter((c) => c.role === 'agg' && c.type === 'number');
  if (!numericCols.length) {
    return { type: 'bar', points: [], truncated: false, empty: '차트로 그리려면 숫자 집계(개수·합계·평균 등)가 필요합니다.' };
  }
  const metric = numericCols.find((c) => c.key === options.metricKey) || numericCols[0];
  const wanted = options.type === 'bar' || options.type === 'line' ? options.type : null;
  const type = wanted || (groupCol.type === 'date' ? 'line' : 'bar');
  let points = result.rows
    .map((row) => ({
      label: row[groupCol.key] === '' ? '(빈 값)' : String(row[groupCol.key]),
      value: typeof row[metric.key] === 'number' ? row[metric.key] : null,
    }))
    .filter((p) => p.value != null);

  let truncated = false;
  if (type === 'bar') {
    points = [...points].sort((a, b) => b.value - a.value);
    if (points.length > 15) {
      points = points.slice(0, 15);
      truncated = true;
    }
  } else {
    if (points.length > 60) {
      points = points.slice(0, 60);
      truncated = true;
    }
  }

  return {
    type,
    metricKey: metric.key,
    metricLabel: metric.label,
    groupLabel: groupCol.name,
    points,
    truncated,
    empty: points.length ? null : '조건에 맞는 값이 없어 차트를 그릴 수 없습니다.',
  };
}

function niceStep(range, targetTicks) {
  const raw = range / Math.max(1, targetTicks);
  if (!(raw > 0)) return 1;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
  return step * mag;
}

function truncateLabel(label, max) {
  return label.length > max ? label.slice(0, max) + '…' : label;
}

export function renderChartSVG(spec) {
  if (!spec || !spec.points || !spec.points.length) return '';
  const W = 640;
  const H = 300;
  const padL = 64;
  const padR = 18;
  const padT = 34;
  const padB = 74;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const values = spec.points.map((p) => p.value);
  const dataMin = Math.min(...values);
  const dataMax = Math.max(...values);
  const step = niceStep(Math.max(dataMax - Math.min(0, dataMin), 1), 4);
  const yMin = dataMin < 0 ? Math.floor(dataMin / step) * step : 0;
  let yMax = Math.ceil(dataMax / step) * step;
  if (yMax <= yMin) yMax = yMin + step;
  const y = (v) => padT + plotH * (1 - (v - yMin) / (yMax - yMin));
  const zeroY = y(0);
  const tickCount = Math.max(1, Math.round((yMax - yMin) / step));
  const parts = [];
  const aria = `${spec.metricLabel || '값'} — ${spec.groupLabel || '그룹'}별 ${spec.type === 'line' ? '선' : '막대'} 차트`;

  parts.push(`<svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHTML(aria)}" xmlns="http://www.w3.org/2000/svg">`);
  for (let i = 0; i <= tickCount; i++) {
    const v = yMin + step * i;
    const ty = y(v);
    parts.push(`<line class="chart-grid" x1="${padL}" y1="${ty.toFixed(1)}" x2="${padL + plotW}" y2="${ty.toFixed(1)}"></line>`);
    parts.push(`<text class="chart-tick" x="${padL - 8}" y="${(ty + 5).toFixed(1)}" text-anchor="end">${escapeHTML(compactNumber(v))}</text>`);
  }
  parts.push(`<line class="chart-zero" x1="${padL}" y1="${zeroY.toFixed(1)}" x2="${padL + plotW}" y2="${zeroY.toFixed(1)}"></line>`);

  const pts = spec.points;
  if (spec.type === 'bar') {
    const slot = plotW / pts.length;
    const barW = Math.min(46, Math.max(6, slot * 0.62));
    pts.forEach((p, i) => {
      const x = padL + slot * i + (slot - barW) / 2;
      const top = Math.min(y(p.value), zeroY);
      const h = Math.max(1, Math.abs(zeroY - y(p.value)));
      const fill = p.value < 0 ? 'chart-bar chart-bar-neg' : 'chart-bar';
      parts.push(`<g><rect class="${fill}" x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="4"><title>${escapeHTML(p.label)}: ${escapeHTML(formatNumber(p.value))}</title></rect></g>`);
      if (pts.length <= 8) {
        parts.push(`<text class="chart-value" x="${(x + barW / 2).toFixed(1)}" y="${(top - 7).toFixed(1)}" text-anchor="middle">${escapeHTML(compactNumber(p.value))}</text>`);
      }
      const maxLen = pts.length > 8 ? 6 : 9;
      const lx = padL + slot * i + slot / 2;
      parts.push(`<text class="chart-xlabel" x="${lx.toFixed(1)}" y="${padT + plotH + 18}" text-anchor="end" transform="rotate(-32 ${lx.toFixed(1)} ${padT + plotH + 18})">${escapeHTML(truncateLabel(p.label, maxLen))}</text>`);
    });
  } else {
    const n = pts.length;
    const px = (i) => (n === 1 ? padL + plotW / 2 : padL + (plotW * i) / (n - 1));
    const coords = pts.map((p, i) => [px(i), y(p.value)]);
    const line = coords.map(([cx, cy]) => `${cx.toFixed(1)},${cy.toFixed(1)}`).join(' ');
    const area = `${px(0).toFixed(1)},${zeroY.toFixed(1)} ${line} ${px(n - 1).toFixed(1)},${zeroY.toFixed(1)}`;
    parts.push(`<polygon class="chart-area" points="${area}"></polygon>`);
    parts.push(`<polyline class="chart-line" points="${line}" fill="none"></polyline>`);
    const labelStep = Math.max(1, Math.ceil(n / 6));
    pts.forEach((p, i) => {
      const [cx, cy] = coords[i];
      parts.push(`<g><circle class="chart-dot" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4"><title>${escapeHTML(p.label)}: ${escapeHTML(formatNumber(p.value))}</title></circle></g>`);
      if (n <= 6) {
        parts.push(`<text class="chart-value" x="${cx.toFixed(1)}" y="${(cy - 9).toFixed(1)}" text-anchor="middle">${escapeHTML(compactNumber(p.value))}</text>`);
      }
      if (i % labelStep === 0 || i === n - 1) {
        parts.push(`<text class="chart-xlabel" x="${cx.toFixed(1)}" y="${padT + plotH + 18}" text-anchor="end" transform="rotate(-32 ${cx.toFixed(1)} ${padT + plotH + 18})">${escapeHTML(truncateLabel(p.label, 9))}</text>`);
      }
    });
  }
  parts.push('</svg>');
  return parts.join('');
}
