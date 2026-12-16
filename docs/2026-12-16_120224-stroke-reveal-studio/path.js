// Pure SVG path length estimation. No DOM, no dependencies.

const TOKEN_RE = /([a-zA-Z])|([-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?)/g;

function distance(x1, y1, x2, y2) {
  return Math.hypot(x2 - x1, y2 - y1);
}

function sampleCubic(x0, y0, x1, y1, x2, y2, x3, y3, steps) {
  let length = 0;
  let px = x0;
  let py = y0;
  for (let k = 1; k <= steps; k++) {
    const t = k / steps;
    const mt = 1 - t;
    const a = mt * mt * mt;
    const b = 3 * mt * mt * t;
    const c = 3 * mt * t * t;
    const d = t * t * t;
    const x = a * x0 + b * x1 + c * x2 + d * x3;
    const y = a * y0 + b * y1 + c * y2 + d * y3;
    length += distance(px, py, x, y);
    px = x;
    py = y;
  }
  return length;
}

function sampleQuad(x0, y0, x1, y1, x2, y2, steps) {
  let length = 0;
  let px = x0;
  let py = y0;
  for (let k = 1; k <= steps; k++) {
    const t = k / steps;
    const mt = 1 - t;
    const x = mt * mt * x0 + 2 * mt * t * x1 + t * t * x2;
    const y = mt * mt * y0 + 2 * mt * t * y1 + t * t * y2;
    length += distance(px, py, x, y);
    px = x;
    py = y;
  }
  return length;
}

function sampleArc(x1, y1, rx, ry, rotDeg, largeArc, sweep, x2, y2, steps) {
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (rx === 0 || ry === 0) return distance(x1, y1, x2, y2);
  const phi = (rotDeg * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cos * dx + sin * dy;
  const y1p = -sin * dx + cos * dy;
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
  }
  const sign = largeArc !== sweep ? 1 : -1;
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const coef = sign * Math.sqrt(Math.max(0, num / den));
  const cxp = coef * ((rx * y1p) / ry);
  const cyp = coef * ((-ry * x1p) / rx);
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const ux = (x1p - cxp) / rx;
  const uy = (y1p - cyp) / ry;
  const vx = (-x1p - cxp) / rx;
  const vy = (-y1p - cyp) / ry;
  const theta = Math.atan2(uy, ux);
  let delta = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  if (sweep && delta < 0) delta += 2 * Math.PI;
  let length = 0;
  let px = x1;
  let py = y1;
  for (let k = 1; k <= steps; k++) {
    const t = theta + delta * (k / steps);
    const x = cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin;
    const y = cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos;
    length += distance(px, py, x, y);
    px = x;
    py = y;
  }
  return length;
}

// Estimates the geometric length of an SVG path `d` attribute.
export function estimatePathLength(d) {
  if (!d) return 0;
  const tokens = [];
  TOKEN_RE.lastIndex = 0;
  let match;
  while ((match = TOKEN_RE.exec(String(d)))) {
    if (match[1]) tokens.push(match[1]);
    else tokens.push(Number.parseFloat(match[2]));
  }

  let i = 0;
  let command = null;
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let lastCtrl = null;
  let lastCmd = "";
  let total = 0;
  let guard = 0;
  const read = () => (typeof tokens[i] === "number" ? tokens[i++] : NaN);

  while (i < tokens.length && guard++ < 20000) {
    if (typeof tokens[i] === "string") {
      command = tokens[i++];
      if (command.toLowerCase() === "z") {
        total += distance(cx, cy, sx, sy);
        cx = sx;
        cy = sy;
        lastCtrl = null;
        lastCmd = "Z";
        command = null;
      }
      continue;
    }
    if (!command) {
      i++;
      continue;
    }

    const C = command.toUpperCase();
    const rel = command !== C;

    if (C === "M") {
      const x = read();
      const y = read();
      if (Number.isNaN(x) || Number.isNaN(y)) break;
      cx = rel ? cx + x : x;
      cy = rel ? cy + y : y;
      sx = cx;
      sy = cy;
      lastCtrl = null;
      lastCmd = "M";
      command = rel ? "l" : "L";
    } else if (C === "L") {
      const x = read();
      const y = read();
      if (Number.isNaN(x) || Number.isNaN(y)) break;
      const nx = rel ? cx + x : x;
      const ny = rel ? cy + y : y;
      total += distance(cx, cy, nx, ny);
      cx = nx;
      cy = ny;
      lastCtrl = null;
      lastCmd = "L";
    } else if (C === "H") {
      const x = read();
      if (Number.isNaN(x)) break;
      const nx = rel ? cx + x : x;
      total += Math.abs(nx - cx);
      cx = nx;
      lastCtrl = null;
      lastCmd = "H";
    } else if (C === "V") {
      const y = read();
      if (Number.isNaN(y)) break;
      const ny = rel ? cy + y : y;
      total += Math.abs(ny - cy);
      cy = ny;
      lastCtrl = null;
      lastCmd = "V";
    } else if (C === "C") {
      const x1 = read();
      const y1 = read();
      const x2 = read();
      const y2 = read();
      const x = read();
      const y = read();
      if ([x1, y1, x2, y2, x, y].some(Number.isNaN)) break;
      const ax = rel ? cx + x1 : x1;
      const ay = rel ? cy + y1 : y1;
      const bx = rel ? cx + x2 : x2;
      const by = rel ? cy + y2 : y2;
      const nx = rel ? cx + x : x;
      const ny = rel ? cy + y : y;
      total += sampleCubic(cx, cy, ax, ay, bx, by, nx, ny, 16);
      lastCtrl = [bx, by];
      cx = nx;
      cy = ny;
      lastCmd = "C";
    } else if (C === "S") {
      const x2 = read();
      const y2 = read();
      const x = read();
      const y = read();
      if ([x2, y2, x, y].some(Number.isNaN)) break;
      let ax = cx;
      let ay = cy;
      if (lastCtrl && (lastCmd === "C" || lastCmd === "S")) {
        ax = 2 * cx - lastCtrl[0];
        ay = 2 * cy - lastCtrl[1];
      }
      const bx = rel ? cx + x2 : x2;
      const by = rel ? cy + y2 : y2;
      const nx = rel ? cx + x : x;
      const ny = rel ? cy + y : y;
      total += sampleCubic(cx, cy, ax, ay, bx, by, nx, ny, 16);
      lastCtrl = [bx, by];
      cx = nx;
      cy = ny;
      lastCmd = "S";
    } else if (C === "Q") {
      const x1 = read();
      const y1 = read();
      const x = read();
      const y = read();
      if ([x1, y1, x, y].some(Number.isNaN)) break;
      const ax = rel ? cx + x1 : x1;
      const ay = rel ? cy + y1 : y1;
      const nx = rel ? cx + x : x;
      const ny = rel ? cy + y : y;
      total += sampleQuad(cx, cy, ax, ay, nx, ny, 16);
      lastCtrl = [ax, ay];
      cx = nx;
      cy = ny;
      lastCmd = "Q";
    } else if (C === "T") {
      const x = read();
      const y = read();
      if (Number.isNaN(x) || Number.isNaN(y)) break;
      let ax = cx;
      let ay = cy;
      if (lastCtrl && (lastCmd === "Q" || lastCmd === "T")) {
        ax = 2 * cx - lastCtrl[0];
        ay = 2 * cy - lastCtrl[1];
      }
      const nx = rel ? cx + x : x;
      const ny = rel ? cy + y : y;
      total += sampleQuad(cx, cy, ax, ay, nx, ny, 16);
      lastCtrl = [ax, ay];
      cx = nx;
      cy = ny;
      lastCmd = "T";
    } else if (C === "A") {
      const rx = read();
      const ry = read();
      const rot = read();
      const large = read();
      const sweep = read();
      const x = read();
      const y = read();
      if ([rx, ry, rot, large, sweep, x, y].some(Number.isNaN)) break;
      const nx = rel ? cx + x : x;
      const ny = rel ? cy + y : y;
      total += sampleArc(cx, cy, rx, ry, rot, large, sweep, nx, ny, 24);
      cx = nx;
      cy = ny;
      lastCtrl = null;
      lastCmd = "A";
    } else {
      i++;
    }
  }

  return total;
}
