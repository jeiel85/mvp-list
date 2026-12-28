// Pure logic for 미니 패널 설계실. No DOM, no storage: safe to unit test in Node.

export const APP_VERSION = 1;
export const STORAGE_KEY = 'tiny-touch-panel-lab:v1';
export const MIN_TOUCH = 44;
export const MIN_FONT = 10;
export const MIN_WIDGET = 16;
export const MAX_TEXT = 40;
export const MAX_UNIT = 8;
export const MAX_WIDGETS_PER_PAGE = 200;
export const DEVICE_LIMITS = { min: 64, max: 800, gridMin: 4, gridMax: 32 };
export const CONTRAST_MIN = 4.5;
export const DEFAULT_BG = '#0b0f14';
export const MIN_FONT_SIZE = 8;
export const MAX_FONT_SIZE = 72;

export const DEVICE_PRESETS = [
  { id: 'panel-320x240', label: '320 × 240 · 소형 가로', w: 320, h: 240, shape: 'rect' },
  { id: 'panel-480x320', label: '480 × 320 · 넓은 가로', w: 480, h: 320, shape: 'rect' },
  { id: 'panel-240x240-round', label: '240 × 240 · 원형', w: 240, h: 240, shape: 'round' },
];

export const WIDGET_TYPES = [
  { type: 'label', label: '라벨', hint: '제목·구역 이름' },
  { type: 'button', label: '버튼', hint: '한 번 누르는 동작' },
  { type: 'toggle', label: '토글', hint: '켜기/끄기 스위치' },
  { type: 'sensor', label: '센서 값', hint: '온도·습도 같은 수치' },
  { type: 'slider', label: '슬라이더', hint: '밝기·볼륨 조절' },
  { type: 'gauge', label: '게이지', hint: '원형 눈금 표시' },
  { type: 'chart', label: '미니 차트', hint: '최근 흐름 그래프' },
];

export const VALUE_TYPES = ['toggle', 'sensor', 'slider', 'gauge'];
export const INTERACTIVE_TYPES = ['button', 'toggle', 'slider'];
const TYPE_LABELS = Object.fromEntries(WIDGET_TYPES.map((t) => [t.type, t.label]));

export const WIDGET_DEFAULTS = {
  label: { w: 104, h: 28, fontSize: 16, text: '라벨', unit: '', value: 0, fg: '#e8eef5', bg: '#111821', accent: '#38bdf8' },
  button: { w: 116, h: 48, fontSize: 16, text: '버튼', unit: '', value: 0, fg: '#ffffff', bg: '#1d4ed8', accent: '#bfdbfe' },
  toggle: { w: 136, h: 48, fontSize: 15, text: '조명', unit: '', value: false, fg: '#e8eef5', bg: '#1c2530', accent: '#22c55e' },
  sensor: { w: 112, h: 72, fontSize: 13, text: '온도', unit: '°C', value: 23.5, fg: '#e8eef5', bg: '#111821', accent: '#7dd3fc' },
  slider: { w: 168, h: 60, fontSize: 14, text: '밝기', unit: '%', value: 60, fg: '#e8eef5', bg: '#1c2530', accent: '#38bdf8' },
  gauge: { w: 120, h: 120, fontSize: 14, text: '습도', unit: '%', value: 55, fg: '#e8eef5', bg: '#111821', accent: '#34d399' },
  chart: { w: 184, h: 100, fontSize: 13, text: '전력', unit: 'W', value: 0, fg: '#e8eef5', bg: '#111821', accent: '#f59e0b' },
};

export function clamp(value, lo, hi) {
  return Math.min(Math.max(value, lo), Math.max(lo, hi));
}

export function snap(value, grid = 1) {
  const g = Number.isFinite(grid) && grid > 0 ? grid : 1;
  const snapped = Math.round(value / g) * g;
  return snapped === 0 ? 0 : snapped;
}

export function typeLabel(type) {
  return TYPE_LABELS[type] || type;
}

export function widgetName(widget) {
  const text = String(widget.text || '').trim();
  return text || typeLabel(widget.type);
}

export function hasValueField(type) {
  return VALUE_TYPES.includes(type);
}

export function isInteractive(type) {
  return INTERACTIVE_TYPES.includes(type);
}

export function newId(prefix, taken = []) {
  const used = new Set(taken);
  let n = 1;
  while (used.has(`${prefix}-${n}`)) n += 1;
  return `${prefix}-${n}`;
}

export function defaultDevice() {
  return { w: 320, h: 240, shape: 'rect', grid: 8, bg: DEFAULT_BG };
}

// ---------- colors & text measurement ----------

export function normalizeHex(input, fallback = null) {
  if (typeof input !== 'string') return fallback;
  let s = input.trim().toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(s)) s = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return /^#[0-9a-f]{6}$/.test(s) ? s : fallback;
}

export function parseHex(hex) {
  const s = normalizeHex(hex);
  if (!s) return null;
  return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
}

export function luminance(hex) {
  const rgb = parseHex(hex);
  if (!rgb) return 0;
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a, b) {
  if (!parseHex(a) || !parseHex(b)) return 0;
  const la = luminance(a);
  const lb = luminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

export function hexToRgba(hex, alpha = 1) {
  const rgb = parseHex(hex) || [255, 255, 255];
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

// Rough sans-serif advance widths in em units; deliberately conservative for Hangul.
export function estimateTextWidth(text, fontSize) {
  let units = 0;
  for (const ch of String(text ?? '')) {
    const code = ch.codePointAt(0);
    if (ch === ' ') units += 0.3;
    else if (code > 0x2e80) units += 1.0;
    else if (/[ilI.,:;'|!]/.test(ch)) units += 0.3;
    else if (/[A-Z@#%&MW]/.test(ch)) units += 0.68;
    else units += 0.56;
  }
  return units * fontSize;
}

// ---------- widget geometry ----------

export function clampWidget(widget, device, grid = 1) {
  const w = clamp(snap(widget.w, grid), MIN_WIDGET, device.w);
  const h = clamp(snap(widget.h, grid), MIN_WIDGET, device.h);
  const x = clamp(snap(widget.x, grid), 0, device.w - w);
  const y = clamp(snap(widget.y, grid), 0, device.h - h);
  return { ...widget, x, y, w, h };
}

export function overlapArea(a, b) {
  const ow = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oh = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return ow > 0 && oh > 0 ? ow * oh : 0;
}

export function rectsOverlap(a, b) {
  return overlapArea(a, b) > 0;
}

export function insideDevice(widget, device) {
  if (widget.x < -0.01 || widget.y < -0.01 || widget.x + widget.w > device.w + 0.01 || widget.y + widget.h > device.h + 0.01) {
    return false;
  }
  if (device.shape !== 'round') return true;
  const r = Math.min(device.w, device.h) / 2;
  const cx = device.w / 2;
  const cy = device.h / 2;
  const corners = [
    [widget.x, widget.y],
    [widget.x + widget.w, widget.y],
    [widget.x, widget.y + widget.h],
    [widget.x + widget.w, widget.y + widget.h],
  ];
  return corners.every(([x, y]) => Math.hypot(x - cx, y - cy) <= r + 1);
}

export function findFreeSpot(widgets, device, w, h, grid = 8) {
  const maxX = Math.max(0, device.w - w);
  const maxY = Math.max(0, device.h - h);
  const step = Math.max(grid, 8);
  const fits = (rect) => insideDevice(rect, device) && !widgets.some((o) => rectsOverlap(rect, o));
  for (let y = grid; y <= maxY; y += step) {
    for (let x = grid; x <= maxX; x += step) {
      const rect = { x: snap(x, grid), y: snap(y, grid), w, h };
      if (fits(rect)) return { x: rect.x, y: rect.y };
    }
  }
  // The screen is crowded: pick the spot that overlaps existing widgets the least.
  let best = null;
  for (let y = 0; y <= maxY; y += step) {
    for (let x = 0; x <= maxX; x += step) {
      const rect = { x: snap(x, grid), y: snap(y, grid), w, h };
      if (!insideDevice(rect, device)) continue;
      let overlap = 0;
      for (const other of widgets) overlap += overlapArea(rect, other);
      if (!best || overlap < best.overlap) best = { x: rect.x, y: rect.y, overlap };
    }
  }
  if (best) return { x: best.x, y: best.y };
  return { x: 0, y: 0 };
}

export function createWidget(type, overrides = {}) {
  const spec = WIDGET_DEFAULTS[type];
  if (!spec) throw new Error(`알 수 없는 위젯 종류예요: ${type}`);
  const widget = {
    id: overrides.id || `${type}-1`,
    type,
    x: overrides.x ?? 8,
    y: overrides.y ?? 8,
    w: overrides.w ?? spec.w,
    h: overrides.h ?? spec.h,
    text: overrides.text ?? spec.text,
    unit: overrides.unit ?? spec.unit,
    value: overrides.value ?? spec.value,
    fontSize: overrides.fontSize ?? spec.fontSize,
    fg: normalizeHex(overrides.fg, spec.fg),
    bg: normalizeHex(overrides.bg, spec.bg),
    accent: normalizeHex(overrides.accent, spec.accent),
  };
  if (type === 'toggle') widget.value = Boolean(widget.value);
  if (type === 'slider' || type === 'gauge') widget.value = clamp(Number(widget.value) || 0, 0, 100);
  if (type === 'sensor') widget.value = Number.isFinite(Number(widget.value)) ? Number(widget.value) : 0;
  return widget;
}

export function addWidget(widgets, type, device, grid = 8, overrides = {}) {
  const base = createWidget(type, overrides);
  const id = newId(type, widgets.map((w) => w.id));
  const w = Math.min(base.w, device.w);
  const h = Math.min(base.h, device.h);
  const spot = findFreeSpot(widgets, device, w, h, grid);
  const x = overrides.x ?? spot.x;
  const y = overrides.y ?? spot.y;
  const next = clampWidget({ ...base, id, w, h, x, y }, device, grid);
  return [...widgets, next];
}

export function updateWidget(widgets, id, patch, device = null, grid = 1) {
  const index = widgets.findIndex((w) => w.id === id);
  if (index < 0) return widgets;
  return widgets.map((w, i) => {
    if (i !== index) return w;
    const next = { ...w, ...patch, id: w.id, type: w.type };
    return device ? clampWidget(next, device, grid) : next;
  });
}

export function removeWidget(widgets, id) {
  return widgets.filter((w) => w.id !== id);
}

// Pulls a widget's right/bottom edge back inside the device without moving its origin.
export function fitWidgetInDevice(widgets, id, device) {
  const w = widgets.find((x) => x.id === id);
  if (!w) return widgets;
  const nw = Math.min(w.w, Math.max(MIN_WIDGET, device.w - w.x));
  const nh = Math.min(w.h, Math.max(MIN_WIDGET, device.h - w.y));
  if (nw === w.w && nh === w.h) return widgets;
  return widgets.map((x) => (x.id === id ? { ...x, w: nw, h: nh } : x));
}

export function duplicateWidget(widgets, id, device, grid = 8) {
  const src = widgets.find((w) => w.id === id);
  if (!src) return widgets;
  const copyId = newId(src.type, widgets.map((w) => w.id));
  let copy = clampWidget({ ...src, id: copyId, x: src.x + grid * 2, y: src.y + grid * 2 }, device, grid);
  if (widgets.some((o) => rectsOverlap(o, copy))) {
    const spot = findFreeSpot(widgets, device, copy.w, copy.h, grid);
    copy = clampWidget({ ...copy, ...spot }, device, grid);
  }
  return [...widgets, copy];
}

export function moveWidget(widgets, id, direction) {
  const index = widgets.findIndex((w) => w.id === id);
  if (index < 0) return widgets;
  const target = direction === 'forward' ? index + 1 : direction === 'backward' ? index - 1 : index;
  if (target < 0 || target >= widgets.length || target === index) return widgets;
  const next = [...widgets];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

// ---------- widget values & text layout ----------

export function chartSeries(widget) {
  const seed = [...String(widget.id || 'chart')].reduce((a, ch) => (a * 31 + ch.codePointAt(0)) >>> 0, 7);
  const out = [];
  let x = seed % 97;
  for (let i = 0; i < 12; i += 1) {
    x = (x * 73 + 41) % 101;
    const wave = Math.sin((i / 11) * Math.PI * 1.5) * 18;
    out.push(clamp(30 + x * 0.45 + wave, 4, 100));
  }
  return out;
}

export function formatValue(widget) {
  const unit = widget.unit || '';
  const num = Number(widget.value);
  switch (widget.type) {
    case 'toggle':
      return widget.value ? '켜짐' : '꺼짐';
    case 'slider':
    case 'gauge':
      return `${Math.round(clamp(Number.isFinite(num) ? num : 0, 0, 100))}${unit}`;
    case 'sensor': {
      if (!Number.isFinite(num)) return `--${unit}`;
      const rounded = Math.abs(num) >= 100 ? Math.round(num * 10) / 10 : Number(num.toFixed(1));
      return `${rounded}${unit}`;
    }
    case 'chart': {
      const series = chartSeries(widget);
      return `${Math.round(series[series.length - 1])}${unit}`;
    }
    default:
      return unit;
  }
}

// Text areas in widget-local device pixels, shared by the renderer and the overflow lint.
export function widgetTextLayout(widget) {
  const { w, h, fontSize, type } = widget;
  const safeFont = clamp(Number(fontSize) || 12, MIN_FONT_SIZE, MAX_FONT_SIZE);
  switch (type) {
    case 'label':
      return {
        main: { text: widget.text, fontSize: safeFont, align: 'left', x: 8, y: 4, w: w - 16, h: h - 8 },
        value: null,
      };
    case 'button':
      return {
        main: { text: widget.text, fontSize: safeFont, align: 'center', x: 10, y: 6, w: w - 20, h: h - 12 },
        value: null,
      };
    case 'toggle': {
      const trackW = 40;
      return {
        main: { text: widget.text, fontSize: safeFont, align: 'left', x: 12, y: 8, w: w - 12 - 8 - trackW - 12, h: h - 16 },
        value: null,
        trackW,
      };
    }
    case 'sensor': {
      const valueFont = Math.max(12, Math.round(safeFont * 2));
      const labelH = safeFont + 4;
      const valueY = 6 + labelH + 2;
      return {
        main: { text: widget.text, fontSize: safeFont, align: 'left', x: 10, y: 6, w: w - 20, h: labelH },
        value: {
          text: formatValue(widget),
          fontSize: valueFont,
          align: 'left',
          x: 10,
          y: valueY,
          w: w - 20,
          h: Math.max(10, h - valueY - 6),
        },
      };
    }
    case 'slider': {
      const valueText = formatValue(widget);
      const valueW = Math.min(w * 0.5, estimateTextWidth(valueText, safeFont) + 4);
      return {
        main: { text: widget.text, fontSize: safeFont, align: 'left', x: 12, y: 6, w: Math.max(8, w - 24 - valueW - 6), h: safeFont + 4 },
        value: { text: valueText, fontSize: safeFont, align: 'right', x: w - 12 - valueW, y: 6, w: valueW, h: safeFont + 4 },
        track: { x: 12, y: h - 18, w: Math.max(8, w - 24), h: 10 },
      };
    }
    case 'gauge': {
      const labelH = safeFont + 4;
      const valueFont = clamp(Math.round(Math.min(w, h) * 0.22), 12, 40);
      return {
        main: { text: widget.text, fontSize: safeFont, align: 'center', x: 8, y: 6, w: w - 16, h: labelH },
        value: {
          text: formatValue(widget),
          fontSize: valueFont,
          align: 'center',
          x: 8,
          y: Math.round(h * 0.46),
          w: w - 16,
          h: Math.round(valueFont * 1.2),
        },
        labelH,
      };
    }
    case 'chart': {
      const titleH = safeFont + 4;
      const valueText = formatValue(widget);
      const valueW = Math.min(w * 0.45, estimateTextWidth(valueText, safeFont) + 4);
      return {
        main: { text: widget.text, fontSize: safeFont, align: 'left', x: 10, y: 6, w: Math.max(8, w - 20 - valueW - 6), h: titleH },
        value: { text: valueText, fontSize: safeFont, align: 'right', x: w - 10 - valueW, y: 6, w: valueW, h: titleH },
        plotY: 6 + titleH + 6,
      };
    }
    default:
      return {
        main: { text: widget.text || '', fontSize: safeFont, align: 'left', x: 8, y: 4, w: w - 16, h: h - 8 },
        value: null,
      };
  }
}

export function findOverflow(widget) {
  const layout = widgetTextLayout(widget);
  for (const part of [layout.main, layout.value]) {
    if (!part) continue;
    const needW = estimateTextWidth(part.text, part.fontSize);
    if (needW > part.w + 0.5 || part.fontSize > part.h + 0.5) {
      return {
        part: part === layout.main ? 'main' : 'value',
        needW: Math.round(needW),
        availableW: Math.round(part.w),
      };
    }
  }
  return null;
}

// ---------- lint ----------

export function lintWidgets(widgets, device) {
  const issues = [];
  const seen = new Set();
  const push = (issue) => {
    if (seen.has(issue.key)) return;
    seen.add(issue.key);
    issues.push(issue);
  };
  for (const w of widgets) {
    const name = widgetName(w);
    if (isInteractive(w.type) && (w.w < MIN_TOUCH || w.h < MIN_TOUCH)) {
      push({
        key: `touch:${w.id}`,
        code: 'touch',
        severity: 'error',
        widgetIds: [w.id],
        message: `‘${name}’ 터치 영역이 작아요 (${w.w}×${w.h}px, 44×44px 이상 권장)`,
      });
    }
    const overflow = findOverflow(w);
    if (overflow) {
      push({
        key: `overflow:${w.id}:${overflow.part}`,
        code: 'overflow',
        severity: 'error',
        widgetIds: [w.id],
        message: `‘${name}’ 글자가 위젯 밖으로 넘칠 수 있어요 (필요 ${overflow.needW}px / 여유 ${overflow.availableW}px)`,
      });
    }
    if (!insideDevice(w, device)) {
      const where = device.shape === 'round' ? '원형 화면' : '화면';
      push({
        key: `bounds:${w.id}`,
        code: 'bounds',
        severity: 'error',
        widgetIds: [w.id],
        message: `‘${name}’ 위젯이 ${where} 밖으로 나가 잘려요`,
      });
    }
    const ratio = contrastRatio(w.fg, w.bg);
    if (ratio < CONTRAST_MIN) {
      push({
        key: `contrast:${w.id}:fg`,
        code: 'contrast',
        severity: 'error',
        widgetIds: [w.id],
        message: `‘${name}’ 글자 대비가 낮아요 (${ratio.toFixed(2)}:1, 4.5:1 이상 권장)`,
      });
    }
    if (['sensor', 'slider', 'gauge', 'chart'].includes(w.type)) {
      const valueRatio = contrastRatio(w.accent, w.bg);
      if (valueRatio < CONTRAST_MIN) {
        push({
          key: `contrast:${w.id}:accent`,
          code: 'contrast',
          severity: 'error',
          widgetIds: [w.id],
          message: `‘${name}’ 값 글자 대비가 낮아요 (${valueRatio.toFixed(2)}:1, 4.5:1 이상 권장)`,
        });
      }
    }
    if (w.fontSize < MIN_FONT) {
      push({
        key: `font:${w.id}`,
        code: 'font',
        severity: 'warn',
        widgetIds: [w.id],
        message: `‘${name}’ 글자가 작아요 (${w.fontSize}px, 10px 이상 권장)`,
      });
    }
  }
  for (let i = 0; i < widgets.length; i += 1) {
    for (let j = i + 1; j < widgets.length; j += 1) {
      if (rectsOverlap(widgets[i], widgets[j])) {
        push({
          key: `overlap:${widgets[i].id}:${widgets[j].id}`,
          code: 'overlap',
          severity: 'warn',
          widgetIds: [widgets[i].id, widgets[j].id],
          message: `‘${widgetName(widgets[i])}’와 ‘${widgetName(widgets[j])}’ 위젯이 겹쳐요`,
        });
      }
    }
  }
  return issues;
}

export function summarizeLint(issues) {
  const byCode = {};
  let errors = 0;
  let warnings = 0;
  for (const issue of issues) {
    byCode[issue.code] = (byCode[issue.code] || 0) + 1;
    if (issue.severity === 'error') errors += 1;
    else warnings += 1;
  }
  return { total: issues.length, errors, warnings, byCode };
}

// ---------- pages & project ----------

export function createPage(name = '페이지 1', takenIds = [], widgets = []) {
  return { id: newId('page', takenIds), name: name || '페이지 1', widgets };
}

export function createProject(device = defaultDevice(), pageName = '페이지 1') {
  return { version: APP_VERSION, device: { ...device }, pages: [createPage(pageName)] };
}

export function getPage(project, pageId) {
  return project.pages.find((p) => p.id === pageId) || project.pages[0];
}

export function addPage(project, name = '') {
  const taken = project.pages.map((p) => p.id);
  let n = project.pages.length + 1;
  const names = new Set(project.pages.map((p) => p.name));
  while (!name && names.has(`페이지 ${n}`)) n += 1;
  const page = createPage(name || `페이지 ${n}`, taken);
  return { ...project, pages: [...project.pages, page] };
}

export function removePage(project, pageId) {
  if (project.pages.length <= 1) return project;
  const pages = project.pages.filter((p) => p.id !== pageId);
  return pages.length === project.pages.length ? project : { ...project, pages };
}

export function renamePage(project, pageId, name) {
  const clean = String(name ?? '').trim().slice(0, 30);
  if (!clean) return project;
  return { ...project, pages: project.pages.map((p) => (p.id === pageId ? { ...p, name: clean } : p)) };
}

export function validateDevice(input = {}) {
  const errors = [];
  const w = Number(input.w);
  const h = Number(input.h);
  const grid = Number(input.grid);
  const { min, max, gridMin, gridMax } = DEVICE_LIMITS;
  if (!Number.isInteger(w) || w < min || w > max) errors.push(`가로 크기는 ${min}~${max} 사이 정수여야 해요.`);
  if (!Number.isInteger(h) || h < min || h > max) errors.push(`세로 크기는 ${min}~${max} 사이 정수여야 해요.`);
  if (!Number.isInteger(grid) || grid < gridMin || grid > gridMax) errors.push(`격자 크기는 ${gridMin}~${gridMax} 사이 정수여야 해요.`);
  if (errors.length) return { ok: false, errors, device: null };
  return {
    ok: true,
    errors: [],
    device: {
      w,
      h,
      shape: input.shape === 'round' ? 'round' : 'rect',
      grid,
      bg: normalizeHex(input.bg, DEFAULT_BG),
    },
  };
}

export function applyDevice(project, patch) {
  const check = validateDevice({ ...project.device, ...patch });
  if (!check.ok) return { ok: false, errors: check.errors, project };
  const device = check.device;
  const pages = project.pages.map((p) => ({
    ...p,
    widgets: p.widgets.map((w) => clampWidget(w, device, device.grid)),
  }));
  return { ok: true, errors: [], project: { ...project, device, pages } };
}

// ---------- import / export ----------

function normalizeWidget(raw, index, device, grid, takenIds) {
  if (!raw || typeof raw !== 'object') throw new Error(`${index + 1}번째 위젯 데이터가 올바르지 않아요.`);
  const spec = WIDGET_DEFAULTS[raw.type];
  if (!spec) throw new Error(`알 수 없는 위젯 종류예요: ${String(raw.type ?? '없음')}`);
  const id = typeof raw.id === 'string' && raw.id.trim() && !takenIds.has(raw.id)
    ? raw.id.trim().slice(0, 40)
    : newId(raw.type, [...takenIds]);
  takenIds.add(id);
  const num = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
  const widget = {
    id,
    type: raw.type,
    x: num(raw.x, 8),
    y: num(raw.y, 8),
    w: num(raw.w, spec.w),
    h: num(raw.h, spec.h),
    text: String(raw.text ?? spec.text).slice(0, MAX_TEXT),
    unit: String(raw.unit ?? spec.unit).slice(0, MAX_UNIT),
    value: raw.value ?? spec.value,
    fontSize: clamp(Math.round(num(raw.fontSize, spec.fontSize)), MIN_FONT_SIZE, MAX_FONT_SIZE),
    fg: normalizeHex(raw.fg, spec.fg),
    bg: normalizeHex(raw.bg, spec.bg),
    accent: normalizeHex(raw.accent, spec.accent),
  };
  if (raw.type === 'toggle') widget.value = Boolean(widget.value);
  if (raw.type === 'slider' || raw.type === 'gauge') widget.value = clamp(num(widget.value, 0), 0, 100);
  if (raw.type === 'sensor') widget.value = num(widget.value, 0);
  if (raw.type === 'label' || raw.type === 'button' || raw.type === 'chart') widget.value = spec.value;
  return clampWidget(widget, device, grid);
}

export function normalizeProject(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('프로젝트 JSON 형식이 아니에요. 최상위가 객체여야 해요.');
  }
  const base = defaultDevice();
  const deviceIn = raw.device && typeof raw.device === 'object' ? raw.device : {};
  const candidate = {
    w: deviceIn.w ?? base.w,
    h: deviceIn.h ?? base.h,
    shape: deviceIn.shape ?? base.shape,
    grid: deviceIn.grid ?? base.grid,
    bg: deviceIn.bg ?? base.bg,
  };
  const check = validateDevice(candidate);
  if (!check.ok) throw new Error(check.errors[0]);
  const device = check.device;
  if (!Array.isArray(raw.pages) || raw.pages.length === 0) {
    throw new Error('페이지가 하나 이상 있어야 해요.');
  }
  const pageIds = new Set();
  const pages = raw.pages.slice(0, 20).map((rawPage, pageIndex) => {
    const p = rawPage && typeof rawPage === 'object' ? rawPage : {};
    const id = typeof p.id === 'string' && p.id.trim() && !pageIds.has(p.id) ? p.id.trim().slice(0, 40) : newId('page', [...pageIds]);
    pageIds.add(id);
    const name = String(p.name ?? '').trim().slice(0, 30) || `페이지 ${pageIndex + 1}`;
    const widgetIds = new Set();
    const rawWidgets = Array.isArray(p.widgets) ? p.widgets.slice(0, MAX_WIDGETS_PER_PAGE) : [];
    const widgets = rawWidgets.map((w, i) => normalizeWidget(w, i, device, device.grid, widgetIds));
    return { id, name, widgets };
  });
  return { version: APP_VERSION, device, pages };
}

export function parseProjectJSON(text) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('불러올 JSON을 붙여넣어 주세요.');
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('JSON 문법이 올바르지 않아요. 괄호와 쉼표를 확인하세요.');
  }
  return normalizeProject(raw);
}

export function serializeProject(project) {
  return JSON.stringify(project, null, 2);
}

export function projectHasContent(project) {
  return project.pages.some((p) => p.widgets.length > 0);
}

export function deviceCaption(device) {
  const shape = device.shape === 'round' ? '원형' : '사각형';
  return `${device.w} × ${device.h} · ${shape} · 격자 ${device.grid}px`;
}

export function matchPreset(device) {
  const preset = DEVICE_PRESETS.find((p) => p.w === device.w && p.h === device.h && p.shape === device.shape);
  return preset ? preset.id : 'custom';
}


