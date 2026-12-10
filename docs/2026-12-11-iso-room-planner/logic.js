export const FURNITURE_TYPES = {
  bed: { label: '침대', w: 1.5, d: 2.0, h: 0.5, color: '#9db7c8' },
  desk: { label: '책상', w: 1.2, d: 0.6, h: 0.75, color: '#c8a878' },
  sofa: { label: '소파', w: 1.8, d: 0.85, h: 0.8, color: '#8fa58a' },
  shelf: { label: '선반', w: 0.9, d: 0.35, h: 1.8, color: '#a88f7a' },
};

export const SNAP_GRID = 0.25;
export const MIN_WALKWAY = 0.6;
export const MIN_WALL_LENGTH = 0.25;
export const DEFAULT_STATE = {
  wallHeight: 2.4,
  wallThickness: 0.12,
  furnitureType: 'bed',
  snapEnabled: true,
};

let idCounter = 0;
export function makeId(prefix = 'id') {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`;
}

export function createEmptyState() {
  return {
    walls: [],
    furniture: [],
    wallHeight: DEFAULT_STATE.wallHeight,
    wallThickness: DEFAULT_STATE.wallThickness,
    furnitureType: DEFAULT_STATE.furnitureType,
    snapEnabled: DEFAULT_STATE.snapEnabled,
  };
}

export function round(value, places = 3) {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

export function snapValue(value, grid = SNAP_GRID) {
  return Math.round(value / grid) * grid;
}

export function snapPoint(point, enabled = true, grid = SNAP_GRID) {
  if (!enabled) return { x: round(point.x, 3), y: round(point.y, 3) };
  return { x: round(snapValue(point.x, grid), 3), y: round(snapValue(point.y, grid), 3) };
}

export function wallLength(wall) {
  return Math.hypot(wall.x2 - wall.x1, wall.y2 - wall.y1);
}

export function totalWallLength(walls) {
  return walls.reduce((sum, wall) => sum + wallLength(wall), 0);
}

export function wallCorners(wall) {
  const len = wallLength(wall);
  if (len < 1e-6) return [];
  const nx = (-(wall.y2 - wall.y1) / len) * (wall.thickness / 2);
  const ny = ((wall.x2 - wall.x1) / len) * (wall.thickness / 2);
  return [
    { x: wall.x1 + nx, y: wall.y1 + ny },
    { x: wall.x2 + nx, y: wall.y2 + ny },
    { x: wall.x2 - nx, y: wall.y2 - ny },
    { x: wall.x1 - nx, y: wall.y1 - ny },
  ];
}

export function furnitureSize(furniture) {
  const type = FURNITURE_TYPES[furniture.type] || FURNITURE_TYPES.bed;
  return {
    w: typeof furniture.w === 'number' ? furniture.w : type.w,
    d: typeof furniture.d === 'number' ? furniture.d : type.d,
    h: typeof furniture.h === 'number' ? furniture.h : type.h,
  };
}

export function furnitureCorners(furniture) {
  const { w, d } = furnitureSize(furniture);
  const rad = ((furniture.rotation || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const hw = w / 2;
  const hd = d / 2;
  return [
    { x: -hw, y: -hd },
    { x: hw, y: -hd },
    { x: hw, y: hd },
    { x: -hw, y: hd },
  ].map((p) => ({
    x: round(furniture.x + p.x * cos - p.y * sin, 4),
    y: round(furniture.y + p.x * sin + p.y * cos, 4),
  }));
}

export function pointInPolygon(point, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i];
    const b = polygon[j];
    if ((a.y > point.y) !== (b.y > point.y)) {
      const x = ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x;
      if (point.x < x) inside = !inside;
    }
  }
  return inside;
}

export function distancePointToSegment(point, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) return Math.hypot(point.x - a.x, point.y - a.y);
  let t = ((point.x - a.x) * dx + (point.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
}

export function segmentDistance(a, b, c, d) {
  const denominator = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
  if (Math.abs(denominator) > 1e-12) {
    const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / denominator;
    const u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / denominator;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return 0;
  }
  return Math.min(
    distancePointToSegment(a, c, d),
    distancePointToSegment(b, c, d),
    distancePointToSegment(c, a, b),
    distancePointToSegment(d, a, b),
  );
}

function polygonEdges(polygon) {
  return polygon.map((point, index) => [point, polygon[(index + 1) % polygon.length]]);
}

export function polygonDistance(polyA, polyB) {
  if (!polyA.length || !polyB.length) return Infinity;
  if (polyA.some((p) => pointInPolygon(p, polyB))) return 0;
  if (polyB.some((p) => pointInPolygon(p, polyA))) return 0;
  let best = Infinity;
  for (const [a, b] of polygonEdges(polyA)) {
    for (const [c, d] of polygonEdges(polyB)) {
      best = Math.min(best, segmentDistance(a, b, c, d));
    }
  }
  return best;
}

export function polygonArea(polygon) {
  let sum = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

function keyOf(point, epsilon = 0.05) {
  return `${Math.round(point.x / epsilon)}:${Math.round(point.y / epsilon)}`;
}

export function computeFloorPolygon(walls) {
  const valid = walls.filter((wall) => wallLength(wall) > 1e-4);
  if (valid.length < 3) return null;
  const vertexMap = new Map();
  const points = [];
  const adjacency = [];
  const lookup = (point) => {
    const key = keyOf(point);
    if (!vertexMap.has(key)) {
      vertexMap.set(key, points.length);
      points.push({ x: point.x, y: point.y });
      adjacency.push([]);
    }
    return vertexMap.get(key);
  };
  const edges = valid.map((wall) => {
    const a = lookup({ x: wall.x1, y: wall.y1 });
    const b = lookup({ x: wall.x2, y: wall.y2 });
    if (a !== b) {
      adjacency[a].push(b);
      adjacency[b].push(a);
    }
    return [a, b];
  });
  const used = new Set();
  edges.forEach(([a, b]) => {
    if (a !== b) {
      used.add(a);
      used.add(b);
    }
  });
  if (used.size < 3 || used.size !== points.length) return null;
  for (const neighbors of adjacency) {
    if (neighbors.length !== 2) return null;
  }
  const order = [0];
  let prev = -1;
  let current = 0;
  for (let step = 0; step < points.length; step += 1) {
    const neighbors = adjacency[current];
    const next = neighbors[0] === prev ? neighbors[1] : neighbors[0];
    if (next === 0) {
      return order.length >= 3 && step === points.length - 1
        ? order.map((index) => points[index])
        : null;
    }
    if (order.includes(next)) return null;
    order.push(next);
    prev = current;
    current = next;
  }
  return null;
}

export function analyze(state) {
  const warnings = [];
  const furniture = state.furniture.map((item) => ({ item, corners: furnitureCorners(item) }));
  for (const { item, corners } of furniture) {
    for (const wall of state.walls) {
      const a = { x: wall.x1, y: wall.y1 };
      const b = { x: wall.x2, y: wall.y2 };
      let distance = Infinity;
      for (const [c, d] of polygonEdges(corners)) {
        distance = Math.min(distance, segmentDistance(c, d, a, b));
      }
      const gap = distance - (wall.thickness || 0) / 2;
      if (gap <= 0.001) {
        warnings.push({
          level: 'error',
          text: `${FURNITURE_TYPES[item.type]?.label || '가구'}가 벽과 겹칩니다.`,
        });
      }
    }
  }
  for (let i = 0; i < furniture.length; i += 1) {
    for (let j = i + 1; j < furniture.length; j += 1) {
      const a = furniture[i];
      const b = furniture[j];
      const gap = polygonDistance(a.corners, b.corners);
      if (gap <= 0.001) {
        warnings.push({
          level: 'error',
          text: `${FURNITURE_TYPES[a.item.type]?.label || '가구'}와 ${
            FURNITURE_TYPES[b.item.type]?.label || '가구'
          }가 겹칩니다.`,
        });
      } else if (gap < MIN_WALKWAY) {
        warnings.push({
          level: 'warn',
          text: `가구 사이 통로가 ${Math.round(gap * 100)}cm입니다. 60cm 이상을 권장합니다.`,
        });
      }
    }
  }
  const floorPolygon = computeFloorPolygon(state.walls);
  return {
    area: floorPolygon ? polygonArea(floorPolygon) : null,
    floorPolygon,
    wallLength: totalWallLength(state.walls),
    furnitureCount: state.furniture.length,
    warnings: warnings.slice(0, 8),
    warningCount: warnings.length,
  };
}

export function hitTest(state, point, tolerance) {
  for (let i = state.walls.length - 1; i >= 0; i -= 1) {
    const wall = state.walls[i];
    if (Math.hypot(point.x - wall.x1, point.y - wall.y1) <= tolerance) {
      return { kind: 'wall', id: wall.id, part: 'start' };
    }
    if (Math.hypot(point.x - wall.x2, point.y - wall.y2) <= tolerance) {
      return { kind: 'wall', id: wall.id, part: 'end' };
    }
  }
  for (let i = state.furniture.length - 1; i >= 0; i -= 1) {
    const item = state.furniture[i];
    const corners = furnitureCorners(item);
    if (pointInPolygon(point, corners)) return { kind: 'furniture', id: item.id };
  }
  for (let i = state.walls.length - 1; i >= 0; i -= 1) {
    const wall = state.walls[i];
    const distance = distancePointToSegment(point, { x: wall.x1, y: wall.y1 }, { x: wall.x2, y: wall.y2 });
    if (distance <= (wall.thickness || 0) / 2 + tolerance) {
      return { kind: 'wall', id: wall.id, part: 'body' };
    }
  }
  return null;
}

export function moveWall(wall, dx, dy) {
  return { ...wall, x1: wall.x1 + dx, y1: wall.y1 + dy, x2: wall.x2 + dx, y2: wall.y2 + dy };
}

export function rotateFurniture(furniture, step = 90) {
  const current = furniture.rotation || 0;
  const next = ((current + step) % 360 + 360) % 360;
  return { ...furniture, rotation: next };
}

export function sanitizeState(raw) {
  const state = createEmptyState();
  if (!raw || typeof raw !== 'object') return state;
  const clampNumber = (value, fallback, min, max) =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.max(min, Math.min(max, value))
      : fallback;
  state.wallHeight = clampNumber(raw.wallHeight, state.wallHeight, 0.5, 5);
  state.wallThickness = clampNumber(raw.wallThickness, state.wallThickness, 0.04, 0.6);
  state.furnitureType = FURNITURE_TYPES[raw.furnitureType] ? raw.furnitureType : state.furnitureType;
  state.snapEnabled = typeof raw.snapEnabled === 'boolean' ? raw.snapEnabled : state.snapEnabled;
  const seen = new Set();
  if (Array.isArray(raw.walls)) {
    raw.walls.slice(0, 250).forEach((wall) => {
      if (!wall || typeof wall !== 'object') return;
      if (!['x1', 'y1', 'x2', 'y2'].every((key) => Number.isFinite(wall[key]))) return;
      const values = ['x1', 'y1', 'x2', 'y2'].map((key) => clampNumber(wall[key], 0, -80, 80));
      const length = Math.hypot(values[2] - values[0], values[3] - values[1]);
      if (length < 0.05) return;
      let id = typeof wall.id === 'string' && wall.id ? wall.id : makeId('wall');
      if (seen.has(id)) id = makeId('wall');
      seen.add(id);
      state.walls.push({
        id,
        x1: round(values[0], 3),
        y1: round(values[1], 3),
        x2: round(values[2], 3),
        y2: round(values[3], 3),
        height: clampNumber(wall.height, state.wallHeight, 0.5, 5),
        thickness: clampNumber(wall.thickness, state.wallThickness, 0.04, 0.6),
      });
    });
  }
  if (Array.isArray(raw.furniture)) {
    raw.furniture.slice(0, 150).forEach((item) => {
      if (!item || typeof item !== 'object' || !FURNITURE_TYPES[item.type]) return;
      let id = typeof item.id === 'string' && item.id ? item.id : makeId('furn');
      if (seen.has(id)) id = makeId('furn');
      seen.add(id);
      const type = FURNITURE_TYPES[item.type];
      state.furniture.push({
        id,
        type: item.type,
        x: round(clampNumber(item.x, 0, -80, 80), 3),
        y: round(clampNumber(item.y, 0, -80, 80), 3),
        w: round(clampNumber(item.w, type.w, 0.2, 8), 3),
        d: round(clampNumber(item.d, type.d, 0.2, 8), 3),
        rotation: clampNumber(item.rotation, 0, 0, 359),
      });
    });
  }
  return state;
}

export function exampleState() {
  const state = createEmptyState();
  state.walls = [
    { id: 'ex-1', x1: 0, y1: 0, x2: 4.5, y2: 0, height: 2.4, thickness: 0.12 },
    { id: 'ex-2', x1: 4.5, y1: 0, x2: 4.5, y2: 3.6, height: 2.4, thickness: 0.12 },
    { id: 'ex-3', x1: 4.5, y1: 3.6, x2: 0, y2: 3.6, height: 2.4, thickness: 0.12 },
    { id: 'ex-4', x1: 0, y1: 3.6, x2: 0, y2: 0, height: 2.4, thickness: 0.12 },
  ];
  state.furniture = [
    { id: 'ex-f1', type: 'bed', x: 1.0, y: 1.15, w: 1.5, d: 2.0, rotation: 0 },
    { id: 'ex-f2', type: 'desk', x: 3.5, y: 0.7, w: 1.2, d: 0.6, rotation: 0 },
    { id: 'ex-f3', type: 'sofa', x: 3.3, y: 3.0, w: 1.8, d: 0.85, rotation: 0 },
  ];
  return state;
}

export function formatLength(value) {
  return `${value.toFixed(2)} m`;
}

export function formatArea(value) {
  return `${value.toFixed(2)} m²`;
}
