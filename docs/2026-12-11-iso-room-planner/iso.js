import {
  FURNITURE_TYPES,
  computeFloorPolygon,
  furnitureCorners,
  furnitureSize,
  wallCorners,
} from './logic.js';

const COS30 = Math.cos(Math.PI / 6);
const SIN30 = 0.5;

export function projectPoint(x, y, z = 0) {
  return {
    x: (x - y) * COS30,
    y: (x + y) * SIN30 - z,
  };
}

function shade(hex, amount) {
  const value = hex.replace('#', '');
  const parts = [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16));
  return `#${parts
    .map((channel) => Math.max(0, Math.min(255, channel + amount)).toString(16).padStart(2, '0'))
    .join('')}`;
}

function pushPrism(faces, corners, z0, z1, color, opacity = 1) {
  if (!corners || corners.length < 3) return;
  const bottom = corners.map((p) => ({ ...projectPoint(p.x, p.y, z0), z: z0, sx: p.x, sy: p.y }));
  const top = corners.map((p) => ({ ...projectPoint(p.x, p.y, z1), z: z1, sx: p.x, sy: p.y }));
  const sideFaces = [];
  for (let i = 0; i < corners.length; i += 1) {
    const j = (i + 1) % corners.length;
    const dx = corners[j].x - corners[i].x;
    const dy = corners[j].y - corners[i].y;
    if (-dy + dx <= 1e-9) continue;
    sideFaces.push({
      points: [bottom[i], bottom[j], top[j], top[i]],
      fill: i % 2 === 0 ? shade(color, -18) : shade(color, -34),
      opacity,
      depth: (bottom[i].sx + bottom[j].sx + top[j].sx + top[i].sx) / 4 +
        (bottom[i].sy + bottom[j].sy + top[j].sy + top[i].sy) / 4 +
        (z0 + z0 + z1 + z1) / 4,
    });
  }
  sideFaces.push({
    points: top,
    fill: shade(color, 14),
    opacity,
    depth: (top.reduce((sum, p) => sum + p.sx + p.sy, 0) / top.length + z1) + 0.001,
  });
  faces.push(...sideFaces);
}

function localRect(item, part) {
  const rad = ((item.rotation || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const hw = part.w / 2;
  const hd = part.d / 2;
  return [
    { x: -hw, y: -hd },
    { x: -hw, y: hd },
    { x: hw, y: hd },
    { x: hw, y: -hd },
  ].map((p) => ({
    x: item.x + part.cx + p.x * cos - p.y * sin,
    y: item.y + part.cy + p.x * sin + p.y * cos,
  }));
}

function furnitureParts(item) {
  const type = FURNITURE_TYPES[item.type] || FURNITURE_TYPES.bed;
  const { w, d } = furnitureSize(item);
  const base = type.color;
  if (item.type === 'desk') {
    return [
      { cx: 0, cy: 0, w: w * 0.9, d: d * 0.82, z0: 0, z1: 0.66, color: shade(base, -22) },
      { cx: 0, cy: 0, w, d, z0: 0.66, z1: 0.75, color: base },
    ];
  }
  if (item.type === 'sofa') {
    return [
      { cx: 0, cy: 0, w, d, z0: 0, z1: 0.42, color: base },
      { cx: 0, cy: d / 2 - 0.11, w, d: 0.22, z0: 0.42, z1: 0.84, color: shade(base, 12) },
    ];
  }
  if (item.type === 'shelf') {
    return [
      { cx: 0, cy: 0, w, d, z0: 0, z1: 1.72, color: base },
      { cx: 0, cy: 0, w, d, z0: 1.72, z1: 1.8, color: shade(base, 24) },
    ];
  }
  return [
    { cx: 0, cy: 0, w, d, z0: 0, z1: 0.45, color: base },
    { cx: 0, cy: d / 2 - 0.28, w: w * 0.78, d: 0.42, z0: 0.45, z1: 0.58, color: '#f4efe4' },
  ];
}

export function buildIsoScene(state) {
  const faces = [];
  const floorPolygon = computeFloorPolygon(state.walls);
  if (floorPolygon) {
    const projected = floorPolygon.map((p) => projectPoint(p.x, p.y, 0));
    faces.push({
      points: projected,
      fill: '#e9dfcd',
      depth: -1000,
      floor: true,
    });
  }
  const wallPoints = state.walls.flatMap((wall) => [
    { x: wall.x1, y: wall.y1 },
    { x: wall.x2, y: wall.y2 },
  ]);
  const nearThreshold = wallPoints.length
    ? (Math.min(...wallPoints.map((p) => p.x)) + Math.max(...wallPoints.map((p) => p.x)) +
        Math.min(...wallPoints.map((p) => p.y)) + Math.max(...wallPoints.map((p) => p.y))) / 2
    : 0;
  const wallCount = state.walls.length;
  for (const wall of state.walls) {
    const score = (wall.x1 + wall.x2 + wall.y1 + wall.y2) / 2;
    const near = wallCount >= 3 && score >= nearThreshold;
    pushPrism(
      faces,
      wallCorners(wall),
      0,
      wall.height || state.wallHeight,
      '#d8cbb8',
      near ? 0.3 : 0.9,
    );
  }
  for (const item of state.furniture) {
    for (const part of furnitureParts(item)) {
      pushPrism(faces, localRect(item, part), part.z0, part.z1, part.color);
    }
  }
  faces.sort((a, b) => a.depth - b.depth);
  const bounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  let hasPoint = false;
  for (const face of faces) {
    for (const point of face.points) {
      if (!hasPoint) {
        bounds.minX = point.x;
        bounds.maxX = point.x;
        bounds.minY = point.y;
        bounds.maxY = point.y;
        hasPoint = true;
      } else {
        bounds.minX = Math.min(bounds.minX, point.x);
        bounds.minY = Math.min(bounds.minY, point.y);
        bounds.maxX = Math.max(bounds.maxX, point.x);
        bounds.maxY = Math.max(bounds.maxY, point.y);
      }
    }
  }
  if (!hasPoint) {
    Object.assign(bounds, { minX: -3, minY: -2, maxX: 3, maxY: 2 });
  }
  return { faces, bounds, floorPolygon };
}

function escapeXml(value) {
  return String(value).replace(/[<>&"']/g, (char) => {
    const map = { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' };
    return map[char];
  });
}

export function sceneToSvg(state, options = {}) {
  const scene = buildIsoScene(state);
  const padding = options.padding ?? 0.8;
  const width = Math.max(4, scene.bounds.maxX - scene.bounds.minX + padding * 2);
  const height = Math.max(3, scene.bounds.maxY - scene.bounds.minY + padding * 2);
  const viewX = scene.bounds.minX - padding;
  const viewY = scene.bounds.minY - padding;
  const title = escapeXml(options.title || '아이소 방 설계');
  const polygons = scene.faces
    .map((face) => {
      const points = face.points
        .map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`)
        .join(' ');
      const stroke = face.floor ? '#d3c6b2' : '#3f362c22';
      return `<polygon points="${points}" fill="${face.fill}" fill-opacity="${face.opacity ?? 1}" stroke="${stroke}" stroke-width="0.02" stroke-linejoin="round" />`;
    })
    .join('\n    ');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewX.toFixed(2)} ${viewY.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)}" width="${Math.round(width * 80)}" height="${Math.round(height * 80)}" role="img" aria-label="${title}">
  <title>${title}</title>
  <rect x="${viewX.toFixed(2)}" y="${viewY.toFixed(2)}" width="${width.toFixed(2)}" height="${height.toFixed(2)}" fill="#f7f2e9" />
    ${polygons}
  <text x="${(viewX + 0.35).toFixed(2)}" y="${(viewY + height - 0.3).toFixed(2)}" font-family="sans-serif" font-size="0.32" fill="#7a6a58">${title}</text>
</svg>`;
}

export function projectFurnitureCenter(furniture) {
  return projectPoint(furniture.x, furniture.y, furnitureSize(furniture).h);
}

export function furnitureOutline(furniture) {
  return furnitureCorners(furniture).map((corner) => projectPoint(corner.x, corner.y, 0));
}
