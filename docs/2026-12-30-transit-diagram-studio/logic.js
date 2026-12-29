export const GRID = 24;
export const STORAGE_KEY = 'transit-diagram-studio-v1';
export const DEFAULT_WIDTH = 6;
export const MIN_WIDTH = 3;
export const MAX_WIDTH = 14;
export const MIN_VIEW_WIDTH = 240;
export const MAX_VIEW_WIDTH = 8000;
export const PALETTE = ['#2563eb', '#dc2626', '#059669', '#d97706', '#7c3aed', '#0891b2', '#db2777', '#475569'];

export const TEMPLATES = [
  { id: 'blank', name: '빈 지도', desc: '아무것도 없는 상태에서 직접 그립니다.', projectName: '새 노선도' },
  { id: 'campus', name: '캠퍼스 안내도', desc: '셔틀과 지선 두 개로 캠퍼스 동선을 안내합니다.', projectName: '캠퍼스 안내도' },
  { id: 'city', name: '작은 도시 노선도', desc: '환승역이 있는 3개 노선 도시 지도입니다.', projectName: '작은 도시 노선도' },
];

const TEMPLATE_DATA = {
  blank: {
    title: '',
    stations: [],
    lines: [{ name: '1호선', color: '#2563eb', width: 6, stations: [] }],
  },
  campus: {
    title: '캠퍼스 안내도',
    stations: [
      ['정문', 120, 480],
      ['중앙도서관', 312, 480],
      ['학생회관', 456, 336],
      ['과학관', 600, 336],
      ['공학관', 744, 336],
      ['후문', 888, 336],
      ['기숙사', 888, 192],
      ['예술관', 216, 384],
    ],
    lines: [
      { name: '캠퍼스 셔틀', color: '#2563eb', width: 7, stations: ['정문', '중앙도서관', '학생회관', '과학관', '공학관', '후문', '기숙사'] },
      { name: '예술관 지선', color: '#db2777', width: 5, stations: ['정문', '예술관', '중앙도서관', '학생회관'] },
    ],
  },
  city: {
    title: '작은 도시 노선도',
    stations: [
      ['서부차고지', 96, 336],
      ['시청', 240, 336],
      ['중앙역', 384, 336],
      ['대학로', 528, 336],
      ['동부병원', 672, 336],
      ['종합터미널', 816, 336],
      ['북부공원', 384, 144],
      ['시장', 384, 528],
      ['남산', 528, 528],
      ['공항', 96, 144],
      ['하늘공원', 672, 528],
    ],
    lines: [
      { name: '1호선', color: '#2563eb', width: 7, stations: ['서부차고지', '시청', '중앙역', '대학로', '동부병원', '종합터미널'] },
      { name: '2호선', color: '#059669', width: 6, stations: ['북부공원', '중앙역', '시장', '남산', '대학로'] },
      { name: '3호선', color: '#d97706', width: 6, stations: ['공항', '북부공원', '대학로', '남산', '하늘공원'] },
    ],
  },
};

function clampNumber(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, n));
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function isHexColor(value) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
}

export function normalizeColor(value, fallback = PALETTE[0]) {
  return isHexColor(value) ? value.toLowerCase() : fallback;
}

export function snap(value) {
  const snapped = Math.round(Number(value) / GRID) * GRID;
  return snapped === 0 ? 0 : snapped;
}

export function snapPoint(point = {}) {
  return { x: snap(point.x || 0), y: snap(point.y || 0) };
}

export function validateName(value, { label = '이름', max = 30, required = true } = {}) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (required && text.length === 0) return { ok: false, value: '', error: `${label}: 꼭 입력해야 합니다.` };
  if (text.length > max) return { ok: false, value: text.slice(0, max), error: `${label}: ${max}자 이하로 입력하세요.` };
  return { ok: true, value: text, error: '' };
}

export function makeId(prefix, usedIds = []) {
  const used = new Set(usedIds);
  let n = 1;
  while (used.has(`${prefix}${n}`)) n += 1;
  return `${prefix}${n}`;
}

export function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

function buildTemplate(data) {
  const idByName = new Map();
  const stations = data.stations.map(([name, x, y], i) => {
    const id = `s${i + 1}`;
    idByName.set(name, id);
    return { id, name, x, y, interchange: false };
  });
  const lines = data.lines.map((line, i) => ({
    id: `l${i + 1}`,
    name: line.name,
    color: line.color,
    width: line.width,
    stationIds: line.stations.map((name) => idByName.get(name)).filter(Boolean),
  }));
  return { title: data.title, stations, lines };
}

export function createProject({ id = 'p1', name, template = 'blank', now = 0 } = {}) {
  const spec = TEMPLATES.find((t) => t.id === template) || TEMPLATES[0];
  const built = buildTemplate(TEMPLATE_DATA[spec.id] || TEMPLATE_DATA.blank);
  const checked = validateName(name ?? spec.projectName, { label: '프로젝트 이름', max: 40 });
  return {
    id: String(id || 'p1'),
    name: checked.ok ? checked.value : spec.projectName,
    title: built.title,
    stations: built.stations,
    lines: built.lines,
    updatedAt: Number.isFinite(Number(now)) ? Number(now) : 0,
  };
}

export function projectBounds(project) {
  const stations = Array.isArray(project?.stations) ? project.stations : [];
  if (stations.length === 0) return { minX: 0, minY: 0, maxX: 960, maxY: 640 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of stations) {
    const x = Number(s.x);
    const y = Number(s.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 960, maxY: 640 };
  return { minX, minY, maxX, maxY };
}

export function addStation(project, { x = 0, y = 0, name, lineId, id } = {}) {
  const nx = Number.isFinite(Number(x)) ? snap(x) : 0;
  const ny = Number.isFinite(Number(y)) ? snap(y) : 0;
  const used = project.stations.map((s) => s.id);
  const sid = id && !used.includes(String(id)) ? String(id) : makeId('s', used);
  let label;
  if (typeof name === 'string' && name.trim()) {
    const checked = validateName(name, { label: '역 이름', max: 30 });
    label = checked.ok ? checked.value : `역 ${project.stations.length + 1}`;
  } else {
    const names = new Set(project.stations.map((s) => s.name));
    let n = project.stations.length + 1;
    while (names.has(`역 ${n}`)) n += 1;
    label = `역 ${n}`;
  }
  const station = { id: sid, name: label, x: nx, y: ny, interchange: false };
  const lines = project.lines.some((l) => l.id === lineId)
    ? project.lines.map((l) => (l.id === lineId && !l.stationIds.includes(sid) ? { ...l, stationIds: [...l.stationIds, sid] } : l))
    : project.lines;
  return { ...project, stations: [...project.stations, station], lines };
}

export function moveStation(project, stationId, x, y) {
  if (!Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) return project;
  const nx = snap(x);
  const ny = snap(y);
  let changed = false;
  const stations = project.stations.map((s) => {
    if (s.id !== stationId || (s.x === nx && s.y === ny)) return s;
    changed = true;
    return { ...s, x: nx, y: ny };
  });
  return changed ? { ...project, stations } : project;
}

export function renameStation(project, stationId, name) {
  const checked = validateName(name, { label: '역 이름', max: 30 });
  if (!checked.ok) return project;
  let changed = false;
  const stations = project.stations.map((s) => {
    if (s.id !== stationId || s.name === checked.value) return s;
    changed = true;
    return { ...s, name: checked.value };
  });
  return changed ? { ...project, stations } : project;
}

export function setInterchange(project, stationId, forced) {
  let changed = false;
  const stations = project.stations.map((s) => {
    if (s.id !== stationId) return s;
    const next = Boolean(forced);
    if (Boolean(s.interchange) === next) return s;
    changed = true;
    return { ...s, interchange: next };
  });
  return changed ? { ...project, stations } : project;
}

export function removeStation(project, stationId) {
  if (!project.stations.some((s) => s.id === stationId)) return project;
  return {
    ...project,
    stations: project.stations.filter((s) => s.id !== stationId),
    lines: project.lines.map((l) => (l.stationIds.includes(stationId) ? { ...l, stationIds: l.stationIds.filter((id) => id !== stationId) } : l)),
  };
}

export function addLine(project, { id, name, color, width } = {}) {
  const used = project.lines.map((l) => l.id);
  const lid = id && !used.includes(String(id)) ? String(id) : makeId('l', used);
  const names = new Set(project.lines.map((l) => l.name));
  let n = project.lines.length + 1;
  while (names.has(`노선 ${n}`)) n += 1;
  const checked = typeof name === 'string' ? validateName(name, { label: '노선 이름', max: 20 }) : { ok: false };
  const col = isHexColor(color) ? color.toLowerCase() : PALETTE[project.lines.length % PALETTE.length];
  const w = Math.round(clampNumber(width, MIN_WIDTH, MAX_WIDTH) ?? DEFAULT_WIDTH);
  const line = { id: lid, name: checked.ok ? checked.value : `노선 ${n}`, color: col, width: w, stationIds: [] };
  return { ...project, lines: [...project.lines, line] };
}

export function removeLine(project, lineId) {
  if (project.lines.length <= 1) return project;
  if (!project.lines.some((l) => l.id === lineId)) return project;
  return { ...project, lines: project.lines.filter((l) => l.id !== lineId) };
}

export function updateLine(project, lineId, patch = {}) {
  let changed = false;
  const lines = project.lines.map((l) => {
    if (l.id !== lineId) return l;
    const next = { ...l };
    if ('name' in patch) {
      const checked = validateName(patch.name, { label: '노선 이름', max: 20 });
      if (checked.ok && checked.value !== l.name) {
        next.name = checked.value;
        changed = true;
      }
    }
    if ('color' in patch && isHexColor(patch.color)) {
      const col = patch.color.toLowerCase();
      if (col !== l.color) {
        next.color = col;
        changed = true;
      }
    }
    if ('width' in patch) {
      const w = clampNumber(patch.width, MIN_WIDTH, MAX_WIDTH);
      if (w !== null) {
        const rounded = Math.round(w);
        if (rounded !== l.width) {
          next.width = rounded;
          changed = true;
        }
      }
    }
    return next;
  });
  return changed ? { ...project, lines } : project;
}

export function addStationToLine(project, lineId, stationId) {
  if (!project.stations.some((s) => s.id === stationId)) return project;
  if (!project.lines.some((l) => l.id === lineId)) return project;
  let changed = false;
  const lines = project.lines.map((l) => {
    if (l.id !== lineId || l.stationIds.includes(stationId)) return l;
    changed = true;
    return { ...l, stationIds: [...l.stationIds, stationId] };
  });
  return changed ? { ...project, lines } : project;
}

export function removeStationFromLine(project, lineId, stationId) {
  let changed = false;
  const lines = project.lines.map((l) => {
    if (l.id !== lineId || !l.stationIds.includes(stationId)) return l;
    changed = true;
    return { ...l, stationIds: l.stationIds.filter((id) => id !== stationId) };
  });
  return changed ? { ...project, lines } : project;
}

export function toggleStationInLine(project, lineId, stationId, member) {
  return member ? addStationToLine(project, lineId, stationId) : removeStationFromLine(project, lineId, stationId);
}

export function moveStationInLine(project, lineId, index, delta) {
  const line = project.lines.find((l) => l.id === lineId);
  if (!line) return project;
  const target = index + delta;
  if (index < 0 || index >= line.stationIds.length || target < 0 || target >= line.stationIds.length) return project;
  const ids = [...line.stationIds];
  [ids[index], ids[target]] = [ids[target], ids[index]];
  return { ...project, lines: project.lines.map((l) => (l.id === lineId ? { ...l, stationIds: ids } : l)) };
}

export function stationMemberships(project, stationId) {
  return project.lines.filter((l) => l.stationIds.includes(stationId));
}

export function isInterchange(station, lines) {
  if (!station) return false;
  if (station.interchange) return true;
  return lines.filter((l) => l.stationIds.includes(station.id)).length >= 2;
}

export function zoomView(view, factor, anchor = null, limits = {}) {
  const minW = limits.minW ?? MIN_VIEW_WIDTH;
  const maxW = limits.maxW ?? MAX_VIEW_WIDTH;
  const f = Number(factor);
  if (!Number.isFinite(f) || f <= 0) return view;
  const nextW = Math.min(maxW, Math.max(minW, view.w / f));
  const scale = nextW / view.w;
  const ax = anchor && Number.isFinite(anchor.x) ? anchor.x : view.x + view.w / 2;
  const ay = anchor && Number.isFinite(anchor.y) ? anchor.y : view.y + view.h / 2;
  return {
    x: ax - (ax - view.x) * scale,
    y: ay - (ay - view.y) * scale,
    w: nextW,
    h: view.h * scale,
  };
}

const XML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };

export function escapeXml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => XML_ESCAPES[ch]);
}

export function octilinearPoints(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  const diag = Math.min(Math.abs(dx), Math.abs(dy));
  const corner = { x: a.x + sx * diag, y: a.y + sy * diag };
  if (diag === 0 || (corner.x === b.x && corner.y === b.y)) {
    return [{ x: a.x, y: a.y }, { x: b.x, y: b.y }];
  }
  return [{ x: a.x, y: a.y }, corner, { x: b.x, y: b.y }];
}

export function lineSegments(project, line) {
  const byId = new Map(project.stations.map((s) => [s.id, s]));
  const points = line.stationIds.map((id) => byId.get(id)).filter(Boolean);
  const segments = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    segments.push({ from: points[i], to: points[i + 1], points: octilinearPoints(points[i], points[i + 1]) });
  }
  return segments;
}

export function linePathD(project, line) {
  const segments = lineSegments(project, line);
  if (segments.length === 0) return '';
  const merged = [];
  for (const seg of segments) {
    for (const point of seg.points) {
      const last = merged[merged.length - 1];
      if (!last || last.x !== point.x || last.y !== point.y) merged.push(point);
    }
  }
  return merged.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
}

export function buildExportLayout(project, { showTitle = true, showLegend = true, showCredit = true } = {}) {
  const bounds = projectBounds(project);
  const titleText = String(project.title || project.name || '').trim();
  const hasTitle = showTitle && titleText.length > 0;
  const lines = Array.isArray(project.lines) ? project.lines : [];
  const showLeg = showLegend && lines.length > 0;
  const cols = lines.length > 6 ? 2 : 1;
  const rows = showLeg ? Math.ceil(lines.length / cols) : 0;
  const longest = (project.stations || []).reduce((m, s) => Math.max(m, String(s.name || '').length), 0);
  const padX = 72;
  const rightPad = Math.max(padX, 32 + longest * 16);
  const topPad = padX + (hasTitle ? 64 : 0);
  const legendBlock = showLeg ? rows * 26 + 16 : 0;
  const bottomPad = padX + legendBlock + (showCredit ? 24 : 0);
  const minX = bounds.minX - padX;
  const minY = bounds.minY - topPad;
  const maxX = bounds.maxX + rightPad;
  const maxY = bounds.maxY + bottomPad;
  const titleWidth = hasTitle ? 80 + Array.from(titleText).length * 30 : 0;
  const longestLine = lines.reduce((m, l) => Math.max(m, Array.from(String(l.name || '')).length), 0);
  const legendWidth = showLeg ? 40 + (cols - 1) * 250 + 38 + longestLine * 16 + 40 : 0;
  const w = Math.max(360, maxX - minX, titleWidth, legendWidth);
  const h = Math.max(260, maxY - minY);
  const viewBox = { x: minX, y: minY, w, h };
  const layout = {
    viewBox,
    title: hasTitle ? { x: minX + 40, y: minY + 78, text: titleText } : null,
    legend: showLeg ? { x: minX + 40, y: minY + h - padX - (showCredit ? 24 : 0) - (rows - 1) * 26, cols, rows } : null,
    credit: showCredit ? { x: minX + w - 32, y: minY + h - 22 } : null,
  };
  return layout;
}

export function renderMapInner(project, opts = {}) {
  const mode = opts.mode === 'export' ? 'export' : 'screen';
  const vb = opts.viewBox || buildExportLayout(project).viewBox;
  const lines = project.lines || [];
  const orderedLines = mode === 'screen' && opts.activeLineId
    ? [...lines].sort((a, b) => Number(a.id === opts.activeLineId) - Number(b.id === opts.activeLineId))
    : lines;
  const parts = [];

  if (mode === 'screen' && opts.grid !== false) {
    parts.push('<defs><pattern id="dot-grid" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#dbe3ee"/></pattern></defs>');
  }
  parts.push(`<rect x="${vb.x}" y="${vb.y}" width="${vb.w}" height="${vb.h}" fill="#ffffff" />`);
  if (mode === 'screen' && opts.grid !== false) {
    parts.push(`<rect x="${vb.x}" y="${vb.y}" width="${vb.w}" height="${vb.h}" fill="url(#dot-grid)" pointer-events="none" />`);
  }

  parts.push('<g font-family="\'Apple SD Gothic Neo\',\'Malgun Gothic\',\'Noto Sans KR\',sans-serif">');

  for (const line of orderedLines) {
    const d = linePathD(project, line);
    if (!d) continue;
    parts.push(`<path d="${d}" fill="none" stroke="${escapeXml(line.color)}" stroke-width="${line.width}" stroke-linecap="round" stroke-linejoin="round" pointer-events="none" />`);
  }

  for (const station of project.stations) {
    const memberships = stationMemberships(project, station.id);
    const interchange = isInterchange(station, project.lines);
    const radius = interchange ? 8 : 5.5;
    const stroke = interchange ? '#0f172a' : (memberships[0]?.color || '#334155');
    const selected = mode === 'screen' && opts.selectedStationId === station.id;
    parts.push('<g class="station" data-station-id="' + escapeXml(station.id) + '">');
    parts.push(`<circle cx="${station.x}" cy="${station.y}" r="19" fill="transparent" />`);
    if (selected) {
      parts.push(`<circle cx="${station.x}" cy="${station.y}" r="18" fill="none" stroke="#f97316" stroke-width="3" stroke-dasharray="5 4" pointer-events="none" />`);
    }
    parts.push(`<circle cx="${station.x}" cy="${station.y}" r="${radius}" fill="#ffffff" stroke="${escapeXml(stroke)}" stroke-width="3" pointer-events="none" />`);
    parts.push('</g>');
  }

  for (const station of project.stations) {
    const interchange = isInterchange(station, project.lines);
    const selected = mode === 'screen' && opts.selectedStationId === station.id;
    const fill = selected ? '#c2410c' : '#0f172a';
    parts.push(`<text x="${station.x + 14}" y="${station.y + 5}" font-size="15" font-weight="${interchange ? 700 : 500}" fill="${fill}" stroke="#ffffff" stroke-width="4" stroke-linejoin="round" paint-order="stroke" pointer-events="none">${escapeXml(station.name)}</text>`);
  }

  if (opts.layout) {
    const { title, legend, credit } = opts.layout;
    if (title) {
      parts.push(`<text x="${title.x}" y="${title.y}" font-size="30" font-weight="800" fill="#0f172a">${escapeXml(title.text)}</text>`);
    }
    if (legend) {
      const rows = legend.rows || 1;
      lines.slice(0, 14).forEach((line, i) => {
        const col = Math.floor(i / rows);
        const row = i % rows;
        const x = legend.x + col * 250;
        const y = legend.y + row * 26;
        parts.push(`<line x1="${x}" y1="${y - 5}" x2="${x + 28}" y2="${y - 5}" stroke="${escapeXml(line.color)}" stroke-width="6" stroke-linecap="round" />`);
        parts.push(`<text x="${x + 38}" y="${y}" font-size="16" fill="#1e293b">${escapeXml(line.name)}</text>`);
      });
    }
    if (credit) {
      parts.push(`<text x="${credit.x}" y="${credit.y}" font-size="13" fill="#94a3b8" text-anchor="end">노선도 공방</text>`);
    }
  }
  parts.push('</g>');
  return parts.join('');
}

export function renderMapSvg(project, opts = {}) {
  const layout = buildExportLayout(project, opts);
  const ratio = Number.isFinite(opts.pixelRatio) && opts.pixelRatio > 0 ? opts.pixelRatio : 1;
  const width = Math.round(layout.viewBox.w * ratio);
  const height = Math.round(layout.viewBox.h * ratio);
  const vb = layout.viewBox;
  const inner = renderMapInner(project, { ...opts, mode: 'export', grid: false, viewBox: vb, layout });
  const label = escapeXml(String(project.title || project.name || '노선도').trim() || '노선도');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}" width="${width}" height="${height}" role="img" aria-label="${label}">${inner}</svg>`;
}

export function safeFileName(name) {
  const cleaned = String(name || '')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return cleaned || '노선도';
}

function sanitizeStation(raw, stations, used) {
  if (!raw || typeof raw !== 'object') return null;
  let id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : '';
  if (!id || used.has(id)) id = makeId('s', [...used]);
  used.add(id);
  const checked = validateName(typeof raw.name === 'string' ? raw.name : '', { label: '역 이름', max: 30 });
  const x = clampNumber(raw.x, -100000, 100000);
  const y = clampNumber(raw.y, -100000, 100000);
  return {
    id,
    name: checked.ok ? checked.value : `역 ${stations.length + 1}`,
    x: snap(x ?? 0),
    y: snap(y ?? 0),
    interchange: Boolean(raw.interchange),
  };
}

export function sanitizeProject(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const stations = [];
  const stationIds = new Set();
  for (const item of Array.isArray(raw.stations) ? raw.stations : []) {
    const station = sanitizeStation(item, stations, stationIds);
    if (station) stations.push(station);
  }
  const lines = [];
  const lineIds = new Set();
  for (const item of Array.isArray(raw.lines) ? raw.lines : []) {
    if (!item || typeof item !== 'object') continue;
    let id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : '';
    if (!id || lineIds.has(id)) id = makeId('l', [...lineIds]);
    lineIds.add(id);
    const checked = validateName(typeof item.name === 'string' ? item.name : '', { label: '노선 이름', max: 20 });
    const width = Math.round(clampNumber(item.width, MIN_WIDTH, MAX_WIDTH) ?? DEFAULT_WIDTH);
    const memberIds = [];
    for (const sid of Array.isArray(item.stationIds) ? item.stationIds : []) {
      if (stationIds.has(sid) && !memberIds.includes(sid)) memberIds.push(sid);
    }
    lines.push({
      id,
      name: checked.ok ? checked.value : `노선 ${lines.length + 1}`,
      color: normalizeColor(item.color, PALETTE[lines.length % PALETTE.length]),
      width,
      stationIds: memberIds,
    });
  }
  if (lines.length === 0) lines.push({ id: 'l1', name: '1호선', color: PALETTE[0], width: DEFAULT_WIDTH, stationIds: [] });
  const nameChecked = validateName(typeof raw.name === 'string' ? raw.name : '', { label: '프로젝트 이름', max: 40 });
  const title = typeof raw.title === 'string' ? raw.title.slice(0, 60) : '';
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : 'p1',
    name: nameChecked.ok ? nameChecked.value : '제목 없는 노선도',
    title,
    stations,
    lines,
    updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : 0,
  };
}

export function sanitizeStore(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.projects)) return null;
  const projects = [];
  const ids = new Set();
  for (const item of raw.projects) {
    const project = sanitizeProject(item);
    if (!project) continue;
    if (ids.has(project.id)) project.id = makeId('p', [...ids]);
    ids.add(project.id);
    projects.push(project);
  }
  if (projects.length === 0) return null;
  const activeId = projects.some((p) => p.id === raw.activeId) ? raw.activeId : projects[0].id;
  return { version: 1, activeId, projects };
}

export function parseStore(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    return sanitizeStore(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function createDefaultStore(now = 0) {
  const project = createProject({ id: 'p1', template: 'city', now });
  return { version: 1, activeId: project.id, projects: [project] };
}
