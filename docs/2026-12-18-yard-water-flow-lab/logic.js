(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.YardLogic = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const COLS = 24;
  const ROWS = 16;
  const CELL_AREA_M2 = 0.25;
  const RAIN_TICKS = 30;
  const TOTAL_TICKS = 48;
  const MIN_ELEV = 0;
  const MAX_ELEV = 120;
  const MAX_LAYOUTS = 10;
  const BRUSH_RADIUS = { small: 1, medium: 2, large: 3 };

  const RAIN_PRESETS = {
    light: { key: 'light', label: '이슬비', mm: 8 },
    medium: { key: 'medium', label: '보통 비', mm: 25 },
    storm: { key: 'storm', label: '집중호우', mm: 60 }
  };

  const OBJECT_INFO = {
    swale: {
      label: '고랑',
      elevDelta: -7,
      infilBase: 0.16,
      infilFrac: 0.035,
      flow: 0.34
    },
    berm: {
      label: '둔덕',
      elevDelta: 9,
      infilBase: 0.10,
      infilFrac: 0.02,
      flow: 0.5
    },
    rainGarden: {
      label: '빗물정원',
      elevDelta: -4,
      infilBase: 0.42,
      infilFrac: 0.08,
      flow: 0.36
    },
    hard: {
      label: '단단한 바닥',
      elevDelta: 0,
      infilBase: 0,
      infilFrac: 0,
      flow: 0.92
    }
  };

  const SOIL_INFO = {
    elevDelta: 0,
    infilBase: 0.10,
    infilFrac: 0.02,
    flow: 0.5
  };

  const TOOLS = ['raise', 'lower', 'smooth', 'swale', 'berm', 'rainGarden', 'hard', 'erase'];
  const OBJECT_TOOLS = ['swale', 'berm', 'rainGarden', 'hard'];
  const TOOL_LABELS = {
    raise: '높이기',
    lower: '낮추기',
    smooth: '고르기',
    swale: '고랑',
    berm: '둔덕',
    rainGarden: '빗물정원',
    hard: '단단한 바닥',
    erase: '지우개'
  };

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function round1(value) {
    return Math.round(value * 10) / 10;
  }

  function cellInfo(objectType) {
    return (objectType && OBJECT_INFO[objectType]) || SOIL_INFO;
  }

  function effectiveElevation(elev, objectType) {
    const info = cellInfo(objectType);
    return clamp(elev + info.elevDelta, 0, MAX_ELEV + 12);
  }

  function computeEffectiveElevations(yard) {
    const out = new Array(yard.elev.length);
    for (let i = 0; i < yard.elev.length; i += 1) {
      out[i] = effectiveElevation(yard.elev[i], yard.objects[i]);
    }
    return out;
  }

  function baseElevation(x, y) {
    const nx = x / (COLS - 1);
    const ny = y / (ROWS - 1);
    const slope = (15 * (1 - nx) + 9 * (1 - ny)) * 0.62;
    const basin = 8.5 * Math.exp(-(
      Math.pow((nx - 0.58) / 0.2, 2) + Math.pow((ny - 0.56) / 0.24, 2)
    ));
    const mound = 4 * Math.exp(-(
      Math.pow((nx - 0.2) / 0.17, 2) + Math.pow((ny - 0.24) / 0.16, 2)
    ));
    return clamp(33 + slope - basin + mound, 6, 100);
  }

  function createYard() {
    const n = COLS * ROWS;
    const elev = new Array(n);
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        elev[y * COLS + x] = round1(baseElevation(x, y));
      }
    }
    return {
      cols: COLS,
      rows: ROWS,
      elev,
      objects: new Array(n).fill(null),
      water: new Array(n).fill(0)
    };
  }

  function cloneYard(yard) {
    return {
      cols: yard.cols,
      rows: yard.rows,
      elev: yard.elev.slice(),
      objects: yard.objects.slice(),
      water: yard.water.slice()
    };
  }

  function emptyWater(yard) {
    return new Array(yard.cols * yard.rows).fill(0);
  }

  function yardToSnapshot(yard) {
    return {
      cols: COLS,
      rows: ROWS,
      elev: yard.elev.map(round1),
      objects: yard.objects.slice()
    };
  }

  function normalizeSnapshot(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.cols !== COLS || raw.rows !== ROWS) return null;
    if (!Array.isArray(raw.elev) || !Array.isArray(raw.objects)) return null;
    const n = COLS * ROWS;
    if (raw.elev.length !== n || raw.objects.length !== n) return null;
    const elev = new Array(n);
    const objects = new Array(n);
    for (let i = 0; i < n; i += 1) {
      const value = raw.elev[i];
      if (typeof value !== 'number' || !Number.isFinite(value)) return null;
      elev[i] = round1(clamp(value, MIN_ELEV, MAX_ELEV));
      const obj = raw.objects[i];
      if (obj === null || obj === undefined) {
        objects[i] = null;
      } else if (typeof obj === 'string' && OBJECT_INFO[obj]) {
        objects[i] = obj;
      } else {
        return null;
      }
    }
    return { cols: COLS, rows: ROWS, elev, objects };
  }

  function snapshotToYard(snapshot) {
    const normalized = normalizeSnapshot(snapshot);
    if (!normalized) return null;
    return {
      cols: COLS,
      rows: ROWS,
      elev: normalized.elev.slice(),
      objects: normalized.objects.slice(),
      water: new Array(COLS * ROWS).fill(0)
    };
  }

  function applyBrush(yard, options) {
    const opts = options || {};
    const tool = opts.tool;
    const x = Math.floor(Number(opts.x));
    const y = Math.floor(Number(opts.y));
    const n = yard.cols * yard.rows;
    const validTool = TOOLS.includes(tool);
    const validCoord = Number.isFinite(x) && Number.isFinite(y) &&
      x >= 0 && y >= 0 && x < yard.cols && y < yard.rows;
    if (!validTool || !validCoord) return cloneYard(yard);
    const next = {
      cols: yard.cols,
      rows: yard.rows,
      elev: yard.elev.slice(),
      objects: yard.objects.slice(),
      water: new Array(n).fill(0)
    };

    const radius = BRUSH_RADIUS[opts.size] || BRUSH_RADIUS.medium;
    const isObjectTool = OBJECT_TOOLS.includes(tool) || tool === 'erase';
    const effectiveRadius = isObjectTool ? Math.max(0.5, radius - 0.8) : radius;
    const limit = effectiveRadius + 0.5;

    for (let cy = 0; cy < yard.rows; cy += 1) {
      for (let cx = 0; cx < yard.cols; cx += 1) {
        const dx = cx - x;
        const dy = cy - y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > limit) continue;
        const i = cy * yard.cols + cx;
        const falloff = Math.max(0.2, 1 - dist / (effectiveRadius + 0.8));

        if (tool === 'raise' || tool === 'lower') {
          const sign = tool === 'raise' ? 1 : -1;
          next.elev[i] = round1(clamp(yard.elev[i] + sign * 4.5 * falloff, MIN_ELEV, MAX_ELEV));
        } else if (tool === 'smooth') {
          let total = 0;
          let count = 0;
          for (let oy = -1; oy <= 1; oy += 1) {
            for (let ox = -1; ox <= 1; ox += 1) {
              if (ox === 0 && oy === 0) continue;
              const nx = cx + ox;
              const ny = cy + oy;
              if (nx < 0 || ny < 0 || nx >= yard.cols || ny >= yard.rows) continue;
              total += yard.elev[ny * yard.cols + nx];
              count += 1;
            }
          }
          if (count > 0) {
            const average = total / count;
            next.elev[i] = round1(yard.elev[i] + (average - yard.elev[i]) * 0.5 * falloff);
          }
        } else if (tool === 'erase') {
          next.objects[i] = null;
        } else {
          next.objects[i] = tool;
        }
      }
    }
    return next;
  }

  function gridsEqual(a, b) {
    if (!a || !b) return false;
    for (let i = 0; i < a.elev.length; i += 1) {
      if (a.elev[i] !== b.elev[i] || a.objects[i] !== b.objects[i]) return false;
    }
    return true;
  }

  function createSim() {
    return { tick: 0, rainMm: 0, runoffMm: 0, infiltratedMm: 0, done: false };
  }

  function rainPreset(key) {
    return RAIN_PRESETS[key] || RAIN_PRESETS.medium;
  }

  function stepSimulation(yard, sim, presetKey) {
    const preset = rainPreset(presetKey);
    if (sim.done) return { yard, sim };
    const cols = yard.cols;
    const rows = yard.rows;
    const n = cols * rows;
    const water = yard.water.slice();
    const raining = sim.tick < RAIN_TICKS;
    const rainAdded = raining ? preset.mm / RAIN_TICKS : 0;
    if (raining) {
      for (let i = 0; i < n; i += 1) water[i] += rainAdded;
    }

    let infiltratedAdded = 0;
    for (let i = 0; i < n; i += 1) {
      const info = cellInfo(yard.objects[i]);
      const depth = water[i];
      if (depth <= 0) continue;
      const absorb = Math.min(depth, info.infilBase + depth * info.infilFrac);
      water[i] = depth - absorb;
      infiltratedAdded += absorb;
    }

    const eff = computeEffectiveElevations(yard);
    const head = new Float64Array(n);
    for (let i = 0; i < n; i += 1) head[i] = eff[i] * 10 + water[i];
    const delta = new Float64Array(n);
    const out = new Float64Array(n);
    let runoffAdded = 0;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];

    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < cols; x += 1) {
        const i = y * cols + x;
        const depth = water[i];
        if (depth <= 1e-7) continue;
        const info = cellInfo(yard.objects[i]);
        const targets = [];
        let totalDiff = 0;
        for (let d = 0; d < dirs.length; d += 1) {
          const nx = x + dirs[d][0];
          const ny = y + dirs[d][1];
          let diff;
          let target = -1;
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) {
            diff = head[i] - (eff[i] * 10 - 2);
          } else {
            target = ny * cols + nx;
            diff = head[i] - head[target];
          }
          if (diff > 0.02) {
            totalDiff += diff;
            targets.push({ target, diff });
          }
        }
        if (totalDiff <= 0) continue;
        const budget = depth * info.flow;
        for (let t = 0; t < targets.length; t += 1) {
          const amount = budget * (targets[t].diff / totalDiff);
          out[i] += amount;
          if (targets[t].target < 0) runoffAdded += amount;
          else delta[targets[t].target] += amount;
        }
      }
    }

    for (let i = 0; i < n; i += 1) {
      water[i] = Math.max(0, water[i] + delta[i] - out[i]);
    }

    const nextSim = {
      tick: sim.tick + 1,
      rainMm: sim.rainMm + rainAdded,
      runoffMm: sim.runoffMm + runoffAdded,
      infiltratedMm: sim.infiltratedMm + infiltratedAdded,
      done: sim.tick + 1 >= TOTAL_TICKS
    };
    return {
      yard: { cols, rows, elev: yard.elev, objects: yard.objects, water },
      sim: nextSim
    };
  }

  function simulateStorm(yard, presetKey) {
    let current = {
      cols: yard.cols,
      rows: yard.rows,
      elev: yard.elev.slice(),
      objects: yard.objects.slice(),
      water: emptyWater(yard)
    };
    let sim = createSim();
    for (let i = 0; i < TOTAL_TICKS; i += 1) {
      const result = stepSimulation(current, sim, presetKey);
      current = result.yard;
      sim = result.sim;
    }
    return { yard: current, sim, summary: waterSummary(current, sim, presetKey) };
  }

  function waterSummary(yard, sim, presetKey) {
    const preset = rainPreset(presetKey);
    const n = yard.cols * yard.rows;
    let waterSum = 0;
    let maxDepth = 0;
    let poolCells = 0;
    for (let i = 0; i < yard.water.length; i += 1) {
      const depth = yard.water[i];
      waterSum += depth;
      if (depth > maxDepth) maxDepth = depth;
      if (depth >= 3) poolCells += 1;
    }
    const rainL = sim.rainMm * n * CELL_AREA_M2;
    const surfaceL = waterSum * CELL_AREA_M2;
    const infiltratedL = sim.infiltratedMm * CELL_AREA_M2;
    const runoffL = sim.runoffMm * CELL_AREA_M2;
    const retainedL = Math.max(0, rainL - runoffL);
    const retentionPct = rainL > 0 ? clamp((retainedL / rainL) * 100, 0, 100) : 0;
    const runoffPct = rainL > 0 ? clamp((runoffL / rainL) * 100, 0, 100) : 0;
    return {
      rainL,
      surfaceL,
      infiltratedL,
      runoffL,
      retainedL,
      retentionPct,
      runoffPct,
      maxDepthMm: maxDepth,
      poolCells,
      simulated: sim.tick > 0,
      done: sim.done,
      tick: sim.tick,
      totalTicks: TOTAL_TICKS,
      presetMm: preset.mm
    };
  }

  function compareSummaries(before, current) {
    const safeBefore = before || {
      runoffL: 0, retainedL: 0, retentionPct: 0, infiltratedL: 0, surfaceL: 0
    };
    const safeCurrent = current || safeBefore;
    return {
      runoffDeltaL: safeCurrent.runoffL - safeBefore.runoffL,
      retainedDeltaL: safeCurrent.retainedL - safeBefore.retainedL,
      retentionDeltaPct: safeCurrent.retentionPct - safeBefore.retentionPct,
      infiltratedDeltaL: safeCurrent.infiltratedL - safeBefore.infiltratedL
    };
  }

  function validateLayoutRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (!name || name.length > 24) return null;
    const snapshot = normalizeSnapshot(raw.snapshot);
    if (!snapshot) return null;
    const savedAt = typeof raw.savedAt === 'string' ? raw.savedAt : '';
    return { name, savedAt, snapshot };
  }

  function parseLayouts(json) {
    if (typeof json !== 'string' || !json.trim()) return [];
    try {
      const parsed = JSON.parse(json);
      if (!Array.isArray(parsed)) return [];
      const result = [];
      for (let i = 0; i < parsed.length; i += 1) {
        const record = validateLayoutRecord(parsed[i]);
        if (!record) continue;
        if (result.some((item) => item.name === record.name)) continue;
        result.push(record);
        if (result.length >= MAX_LAYOUTS) break;
      }
      return result;
    } catch (error) {
      return [];
    }
  }

  function serializeLayouts(list) {
    const safe = Array.isArray(list) ? list.slice(0, MAX_LAYOUTS) : [];
    return JSON.stringify(safe);
  }

  function upsertLayout(list, name, snapshot, savedAtIso) {
    const safeList = Array.isArray(list) ? list : [];
    const clean = typeof name === 'string' ? name.trim() : '';
    if (!clean) {
      return { layouts: safeList.slice(), error: '마당 이름을 입력해 주세요.' };
    }
    if (clean.length > 24) {
      return { layouts: safeList.slice(), error: '마당 이름은 24자 이하로 입력해 주세요.' };
    }
    const normalized = normalizeSnapshot(snapshot);
    if (!normalized) {
      return { layouts: safeList.slice(), error: '지형 데이터를 저장할 수 없습니다.' };
    }
    const record = {
      name: clean,
      savedAt: typeof savedAtIso === 'string' ? savedAtIso : '',
      snapshot: normalized
    };
    const existed = safeList.some((item) => item.name === clean);
    const layouts = [record]
      .concat(safeList.filter((item) => item.name !== clean))
      .slice(0, MAX_LAYOUTS);
    return { layouts, action: existed ? 'updated' : 'created', record };
  }

  function removeLayout(list, name) {
    const safeList = Array.isArray(list) ? list : [];
    return safeList.filter((item) => item.name !== name);
  }

  function formatLiters(liters) {
    const rounded = Math.round(Number(liters) || 0);
    const sign = rounded < 0 ? '-' : '';
    const digits = String(Math.abs(rounded)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return sign + digits + ' L';
  }

  function formatSignedLiters(delta) {
    const rounded = Math.round(Number(delta) || 0);
    if (rounded === 0) return '0 L';
    return (rounded > 0 ? '+' : '-') + formatLiters(Math.abs(rounded));
  }

  function formatPercent(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return '0%';
    return Math.round(number) + '%';
  }

  function formatDateTime(iso) {
    const date = new Date(iso);
    if (!iso || Number.isNaN(date.getTime())) return '저장 시각 없음';
    const month = date.getMonth() + 1;
    const day = date.getDate();
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return month + '월 ' + day + '일 ' + hours + ':' + minutes;
  }

  const internal = {
    COLS, ROWS, CELL_AREA_M2, RAIN_TICKS, TOTAL_TICKS, MIN_ELEV, MAX_ELEV,
    MAX_LAYOUTS, BRUSH_RADIUS, RAIN_PRESETS, OBJECT_INFO, SOIL_INFO,
    TOOLS, OBJECT_TOOLS, TOOL_LABELS, clamp, round1, cellInfo, effectiveElevation,
    computeEffectiveElevations, baseElevation, createYard, cloneYard, emptyWater,
    yardToSnapshot, normalizeSnapshot, snapshotToYard, applyBrush, gridsEqual,
    createSim, rainPreset, stepSimulation, simulateStorm, waterSummary,
    compareSummaries, validateLayoutRecord, parseLayouts, serializeLayouts,
    upsertLayout, removeLayout, formatLiters, formatSignedLiters, formatPercent,
    formatDateTime
  };
  return internal;
});
