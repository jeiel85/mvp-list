import {
  FURNITURE_TYPES,
  computeFloorPolygon,
  furnitureCorners,
  furnitureSize,
  wallCorners,
  wallLength,
} from './logic.js';
import { buildIsoScene } from './iso.js';

export const COLORS = {
  paper: '#fbf7ef',
  gridMinor: '#e8e0d2',
  gridMajor: '#d8cdbb',
  wall: '#5c5044',
  wallEdge: '#40372e',
  selected: '#d9722b',
  text: '#3f362c',
  muted: '#8a7c6b',
  floor: '#efe6d7',
};

export function prepareCanvas(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const width = Math.max(1, canvas.clientWidth);
  const height = Math.max(1, canvas.clientHeight);
  const pixelWidth = Math.round(width * dpr);
  const pixelHeight = Math.round(height * dpr);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, width, height };
}

export function planBounds(state) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const grow = (x, y) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  for (const wall of state.walls) {
    grow(wall.x1, wall.y1);
    grow(wall.x2, wall.y2);
  }
  for (const item of state.furniture) {
    for (const corner of furnitureCorners(item)) grow(corner.x, corner.y);
  }
  if (!Number.isFinite(minX)) return { minX: -2, minY: -1.5, maxX: 2, maxY: 1.5 };
  const pad = 0.3;
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

export function fitView(bounds, width, height, padding = 34) {
  const bw = Math.max(0.5, bounds.maxX - bounds.minX);
  const bh = Math.max(0.5, bounds.maxY - bounds.minY);
  const scale = Math.max(6, Math.min(220, Math.min((width - padding * 2) / bw, (height - padding * 2) / bh)));
  return {
    scale,
    offsetX: width / 2 - ((bounds.minX + bounds.maxX) / 2) * scale,
    offsetY: height / 2 - ((bounds.minY + bounds.maxY) / 2) * scale,
  };
}

export function fitIsoView(bounds, width, height, padding = 28) {
  const bw = Math.max(1, bounds.maxX - bounds.minX);
  const bh = Math.max(1, bounds.maxY - bounds.minY);
  const scale = Math.max(8, Math.min(200, Math.min((width - padding * 2) / bw, (height - padding * 2) / bh)));
  return {
    scale,
    offsetX: width / 2 - ((bounds.minX + bounds.maxX) / 2) * scale,
    offsetY: height / 2 - ((bounds.minY + bounds.maxY) / 2) * scale,
  };
}

function worldToScreen(point, view) {
  return { x: view.offsetX + point.x * view.scale, y: view.offsetY + point.y * view.scale };
}

function screenToWorld(point, view) {
  return { x: (point.x - view.offsetX) / view.scale, y: (point.y - view.offsetY) / view.scale };
}

export function screenPointToWorld(canvas, event, view) {
  const rect = canvas.getBoundingClientRect();
  return screenToWorld({ x: event.clientX - rect.left, y: event.clientY - rect.top }, view);
}

function drawGrid(ctx, state, view, width, height) {
  const step = 0.5;
  const min = screenToWorld({ x: 0, y: 0 }, view);
  const max = screenToWorld({ x: width, y: height }, view);
  ctx.lineWidth = 1;
  for (let x = Math.floor(min.x / step) * step; x <= max.x; x += step) {
    const screenX = view.offsetX + x * view.scale;
    const isMajor = Math.abs(x - Math.round(x)) < 1e-6;
    ctx.strokeStyle = isMajor ? COLORS.gridMajor : COLORS.gridMinor;
    ctx.beginPath();
    ctx.moveTo(screenX, 0);
    ctx.lineTo(screenX, height);
    ctx.stroke();
  }
  for (let y = Math.floor(min.y / step) * step; y <= max.y; y += step) {
    const screenY = view.offsetY + y * view.scale;
    const isMajor = Math.abs(y - Math.round(y)) < 1e-6;
    ctx.strokeStyle = isMajor ? COLORS.gridMajor : COLORS.gridMinor;
    ctx.beginPath();
    ctx.moveTo(0, screenY);
    ctx.lineTo(width, screenY);
    ctx.stroke();
  }
}

function drawEmptyMessage(ctx, width, height, lines) {
  ctx.fillStyle = COLORS.muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const startY = height / 2 - (lines.length - 1) * 13;
  lines.forEach((line, index) => {
    ctx.font = index === 0 ? '600 15px sans-serif' : '13px sans-serif';
    ctx.fillText(line, width / 2, startY + index * 26);
  });
}

function drawWallLabel(ctx, wall, view) {
  if (view.scale < 26) return;
  const length = wallLength(wall);
  if (length < 1.2) return;
  const mx = (wall.x1 + wall.x2) / 2;
  const my = (wall.y1 + wall.y2) / 2;
  const point = worldToScreen({ x: mx, y: my }, view);
  const text = `${length.toFixed(2)}m`;
  ctx.font = '10px sans-serif';
  const textWidth = ctx.measureText(text).width;
  ctx.fillStyle = 'rgba(251, 247, 239, 0.86)';
  ctx.fillRect(point.x - textWidth / 2 - 3, point.y - 7, textWidth + 6, 14);
  ctx.fillStyle = COLORS.muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, point.x, point.y + 0.5);
}

export function drawTopDown(ctx, state, view, selection, preview, width, height) {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = COLORS.paper;
  ctx.fillRect(0, 0, width, height);
  drawGrid(ctx, state, view, width, height);
  const floor = computeFloorPolygon(state.walls);
  if (floor) {
    ctx.beginPath();
    floor.forEach((point, index) => {
      const screen = worldToScreen(point, view);
      if (index === 0) ctx.moveTo(screen.x, screen.y);
      else ctx.lineTo(screen.x, screen.y);
    });
    ctx.closePath();
    ctx.fillStyle = COLORS.floor;
    ctx.fill();
  }
  for (const wall of state.walls) {
    const a = worldToScreen({ x: wall.x1, y: wall.y1 }, view);
    const b = worldToScreen({ x: wall.x2, y: wall.y2 }, view);
    const selected = selection && selection.kind === 'wall' && selection.id === wall.id;
    ctx.lineCap = 'square';
    ctx.strokeStyle = selected ? COLORS.selected : COLORS.wall;
    ctx.lineWidth = Math.max(2, (wall.thickness || 0.1) * view.scale);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    if (selected) {
      ctx.strokeStyle = COLORS.wallEdge;
      ctx.lineWidth = 1;
      ctx.stroke();
      for (const [point, part] of [[a, 'start'], [b, 'end']]) {
        ctx.beginPath();
        ctx.arc(point.x, point.y, 6, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = COLORS.selected;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = COLORS.selected;
        ctx.font = '9px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(part === 'start' ? 'A' : 'B', point.x, point.y);
      }
    }
    drawWallLabel(ctx, wall, view);
  }
  for (const item of state.furniture) {
    const corners = furnitureCorners(item).map((point) => worldToScreen(point, view));
    const selected = selection && selection.kind === 'furniture' && selection.id === item.id;
    ctx.beginPath();
    corners.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    ctx.closePath();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = FURNITURE_TYPES[item.type]?.color || '#c9bda9';
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = selected ? 2.5 : 1.2;
    ctx.strokeStyle = selected ? COLORS.selected : '#5a5044';
    ctx.stroke();
    const center = worldToScreen({ x: item.x, y: item.y }, view);
    const size = furnitureSize(item);
    if (view.scale * Math.min(size.w, size.d) > 26) {
      ctx.fillStyle = COLORS.text;
      ctx.font = `${selected ? '600 ' : ''}11px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(FURNITURE_TYPES[item.type]?.label || '가구', center.x, center.y);
    }
  }
  if (preview) {
    const a = worldToScreen({ x: preview.x1, y: preview.y1 }, view);
    const b = worldToScreen({ x: preview.x2, y: preview.y2 }, view);
    ctx.save();
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = COLORS.selected;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.restore();
    const length = Math.hypot(preview.x2 - preview.x1, preview.y2 - preview.y1);
    if (length > 0.1) {
      ctx.fillStyle = COLORS.selected;
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${length.toFixed(2)}m`, b.x, b.y - 12);
    }
  }
  if (!state.walls.length && !state.furniture.length) {
    drawEmptyMessage(ctx, width, height, [
      '아직 도면이 비어 있어요',
      '벽 그리기를 누르고 드래그해 방을 만들어 보세요',
    ]);
  }
}

export function drawIso(ctx, state, view, width, height) {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = COLORS.paper;
  ctx.fillRect(0, 0, width, height);
  const scene = buildIsoScene(state);
  if (!scene.faces.length) {
    drawEmptyMessage(ctx, width, height, [
      '입체 뷰가 비어 있어요',
      '벽을 그리면 즉시 3D로 솟아납니다',
    ]);
    return;
  }
  for (const face of scene.faces) {
    ctx.globalAlpha = face.opacity ?? 1;
    ctx.beginPath();
    face.points.forEach((point, index) => {
      const x = view.offsetX + point.x * view.scale;
      const y = view.offsetY + point.y * view.scale;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = face.fill;
    ctx.fill();
    ctx.strokeStyle = face.floor ? '#d3c6b2' : 'rgba(63, 54, 44, 0.18)';
    ctx.lineWidth = face.floor ? 1 : 0.7;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

export function isoViewFor(state, width, height) {
  return fitIsoView(buildIsoScene(state).bounds, width, height);
}
