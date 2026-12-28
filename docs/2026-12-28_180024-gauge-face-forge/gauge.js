// Pure gauge logic: config schema, validation, geometry, SVG output helpers.
// No DOM access here so everything can be unit tested with node:test.

export const BASE_SIZE = 512;
export const SWEEP_CYCLE_MS = 5600;

export const DEFAULT_CONFIG = Object.freeze({
  min: 0,
  max: 160,
  decimals: 0,
  unit: "km/h",
  startAngle: -135,
  sweep: 270,
  majorCount: 8,
  minorPerMajor: 4,
  labelEvery: 1,
  labelSize: 26,
  tickColor: "#dfe7f2",
  tickWidth: 4,
  majorLen: 30,
  minorLen: 14,
  labelColor: "#f2f6fb",
  bgColor: "#0f141c",
  bezelColor: "#2a3645",
  bezelWidth: 12,
  trackColor: "#27313f",
  trackWidth: 12,
  trackRadius: 86,
  showValueArc: true,
  valueColor: "#38bdf8",
  warnEnabled: true,
  warnFrom: 128,
  warnColor: "#ef4444",
  needleColor: "#fb5a3c",
  needleLen: 78,
  needleTail: 16,
  needleWidth: 16,
  hubRadius: 22,
  hubColor: "#e6edf7",
  showReadout: true,
  readoutSize: 64,
  readoutColor: "#f2f6fb",
});

export const CONFIG_KEYS = Object.freeze(Object.keys(DEFAULT_CONFIG));

const COLOR_KEYS = Object.freeze([
  "tickColor", "labelColor", "bgColor", "bezelColor", "trackColor", "valueColor",
  "warnColor", "needleColor", "hubColor", "readoutColor",
]);

export const FONT_STACK =
  "system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans KR', sans-serif";

const round2 = (n) => Math.round(n * 100) / 100;

export function clamp(value, lo, hi) {
  const n = Number.isFinite(value) ? value : lo;
  return Math.min(hi, Math.max(lo, n));
}

export function formatValue(value, decimals) {
  const d = clamp(Math.trunc(Number.isFinite(decimals) ? decimals : 0), 0, 3);
  const n = Number.isFinite(value) ? value : 0;
  const text = n.toFixed(d);
  return /^-0(\.0+)?$/.test(text) ? text.slice(1) : text;
}

export function escapeXml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// Angles: 0deg = 12 o'clock, positive = clockwise.
export function polar(cx, cy, r, angleDeg) {
  const rad = (angleDeg * Math.PI) / 180;
  return [round2(cx + r * Math.sin(rad)), round2(cy - r * Math.cos(rad))];
}

export function arcPath(cx, cy, r, startDeg, endDeg) {
  if (!Number.isFinite(r) || r <= 0) return "";
  const delta = endDeg - startDeg;
  if (!Number.isFinite(delta) || delta < 0.05) return "";
  const [x0, y0] = polar(cx, cy, r, startDeg);
  const [x1, y1] = polar(cx, cy, r, endDeg);
  const large = delta > 180 ? 1 : 0;
  return `M ${x0} ${y0} A ${round2(r)} ${round2(r)} 0 ${large} 1 ${x1} ${y1}`;
}

export function validateConfig(cfg) {
  const errors = {};
  if (!cfg || typeof cfg !== "object") return { ok: false, errors: { _: "설정이 올바르지 않습니다." } };
  const check = (key, lo, hi, msg, integer = false) => {
    const v = cfg[key];
    if (typeof v !== "number" || !Number.isFinite(v) || v < lo || v > hi || (integer && !Number.isInteger(v))) {
      errors[key] = msg;
    }
  };
  check("min", -100000, 100000, "최솟값은 -100000에서 100000 사이여야 합니다.");
  check("max", -100000, 100000, "최댓값은 -100000에서 100000 사이여야 합니다.");
  if (!errors.min && !errors.max && cfg.max <= cfg.min) errors.max = "최댓값은 최솟값보다 커야 합니다.";
  check("decimals", 0, 3, "소수 자릿수는 0~3 사이의 정수여야 합니다.", true);
  if (typeof cfg.unit !== "string" || cfg.unit.length > 12) errors.unit = "단위는 12자 이하로 입력하세요.";
  check("startAngle", -360, 360, "시작 각도는 -360~360도 사이여야 합니다.");
  check("sweep", 30, 350, "스윕 각도는 30~350도 사이여야 합니다.");
  check("majorCount", 2, 24, "큰 눈금 수는 2~24 사이의 정수여야 합니다.", true);
  check("minorPerMajor", 0, 10, "작은 눈금 수는 0~10 사이의 정수여야 합니다.", true);
  check("labelEvery", 0, 24, "숫자 표시 간격은 0~24 사이의 정수여야 합니다.", true);
  if (!errors.labelEvery && !errors.majorCount && cfg.labelEvery > cfg.majorCount) {
    errors.labelEvery = "숫자 표시 간격은 큰 눈금 수 이하여야 합니다.";
  }
  check("labelSize", 8, 64, "숫자 크기는 8~64 사이여야 합니다.");
  check("tickWidth", 1, 12, "눈금 두께는 1~12 사이여야 합니다.");
  check("majorLen", 4, 80, "큰 눈금 길이는 4~80 사이여야 합니다.");
  check("minorLen", 0, 60, "작은 눈금 길이는 0~60 사이여야 합니다.");
  check("bezelWidth", 0, 40, "테두리 두께는 0~40 사이여야 합니다.");
  check("trackWidth", 2, 40, "호 두께는 2~40 사이여야 합니다.");
  check("trackRadius", 50, 95, "호 반지름은 50~95 사이여야 합니다.");
  check("warnFrom", -100000, 100000, "경고 시작값은 -100000에서 100000 사이여야 합니다.");
  check("needleLen", 20, 96, "바늘 길이는 20~96 사이여야 합니다.");
  check("needleTail", 0, 40, "바늘 꼬리 길이는 0~40 사이여야 합니다.");
  check("needleWidth", 2, 40, "바늘 너비는 2~40 사이여야 합니다.");
  check("hubRadius", 4, 40, "중앙 축 반지름은 4~40 사이여야 합니다.");
  check("readoutSize", 20, 140, "중앙 숫자 크기는 20~140 사이여야 합니다.");
  for (const key of COLOR_KEYS) {
    if (typeof cfg[key] !== "string" || !/^#[0-9a-f]{6}$/i.test(cfg[key])) {
      errors[key] = "색상은 #RRGGBB 형식이어야 합니다.";
    }
  }
  return { ok: Object.keys(errors).length === 0, errors };
}

// Merge unknown/older stored data with defaults and repair invalid fields.
export function coerceConfig(raw) {
  const out = { ...DEFAULT_CONFIG };
  if (raw && typeof raw === "object") {
    for (const key of CONFIG_KEYS) {
      const dv = DEFAULT_CONFIG[key];
      const v = raw[key];
      if (v === undefined || v === null) continue;
      if (typeof v === typeof dv) out[key] = v;
    }
  }
  for (let pass = 0; pass < 3; pass++) {
    if (out.max <= out.min) {
      out.min = DEFAULT_CONFIG.min;
      out.max = DEFAULT_CONFIG.max;
    }
    const { ok, errors } = validateConfig(out);
    if (ok) return out;
    for (const key of Object.keys(errors)) {
      if (key in DEFAULT_CONFIG) out[key] = DEFAULT_CONFIG[key];
    }
  }
  return { ...DEFAULT_CONFIG };
}

export function templateConfigs() {
  return [
    { key: "speed", label: "속도계", config: { ...DEFAULT_CONFIG } },
    {
      key: "battery",
      label: "배터리 잔량",
      config: {
        ...DEFAULT_CONFIG, min: 0, max: 100, unit: "%", startAngle: -120, sweep: 240,
        majorCount: 5, minorPerMajor: 2, labelEvery: 1, warnEnabled: false, valueColor: "#34d399",
        needleColor: "#f8fafc", bgColor: "#0c1714", bezelColor: "#1f3b33", trackColor: "#1d332c",
        tickColor: "#d7f5e6", labelColor: "#eafff5", hubColor: "#d7f5e6", needleLen: 74,
      },
    },
    {
      key: "tach",
      label: "타코미터",
      config: {
        ...DEFAULT_CONFIG, min: 0, max: 8000, unit: "RPM", startAngle: -140, sweep: 280,
        majorCount: 8, minorPerMajor: 2, labelEvery: 1, warnFrom: 6500, warnColor: "#ff3b30",
        needleColor: "#ffb020", valueColor: "#ffb020", bgColor: "#0d0f14", trackColor: "#2a2d36",
        majorLen: 34, labelSize: 28,
      },
    },
    {
      key: "boost",
      label: "터보 부스트",
      config: {
        ...DEFAULT_CONFIG, min: -1, max: 2, decimals: 1, unit: "bar", startAngle: -120, sweep: 240,
        majorCount: 6, minorPerMajor: 2, labelEvery: 1, warnFrom: 1.5, warnColor: "#ff7a18",
        needleColor: "#c084fc", valueColor: "#a855f7", trackColor: "#2c2540", bgColor: "#120e1f",
        bezelColor: "#3a2f5c", tickColor: "#e9e3ff", labelColor: "#f3efff", hubColor: "#ede9fe",
      },
    },
  ];
}

export function initialValue(config) {
  const span = config.max - config.min;
  const pow = 10 ** config.decimals;
  return Math.round((config.min + span * 0.4) * pow) / pow;
}

export function valueToAngle(config, value) {
  const v = clamp(value, config.min, config.max);
  const span = config.max - config.min;
  const frac = span > 0 ? (v - config.min) / span : 0;
  return config.startAngle + config.sweep * frac;
}

export function sweepValue(elapsedMs, config, cycleMs = SWEEP_CYCLE_MS) {
  const cycle = Number.isFinite(cycleMs) && cycleMs >= 30 ? cycleMs : SWEEP_CYCLE_MS;
  const t = Number.isFinite(elapsedMs) ? elapsedMs : 0;
  const p = (((t % cycle) + cycle) % cycle) / cycle;
  const tri = p <= 0.5 ? p * 2 : 2 - p * 2;
  return config.min + (config.max - config.min) * tri;
}

export function exportFileName(name, size, ext) {
  const clean = String(name ?? "")
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ")
    .replace(/\s+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 48);
  const safeExt = String(ext ?? "svg").replace(/[^a-z0-9]/gi, "") || "svg";
  return `${clean || "gauge"}-${size}.${safeExt}`;
}

export function gaugeGeometry(config, value, size = BASE_SIZE) {
  const c = config;
  const s = Number.isFinite(size) && size > 0 ? size : BASE_SIZE;
  const k = s / BASE_SIZE;
  const cx = s / 2;
  const cy = s / 2;
  const R = 232 * k;
  const v = clamp(value, c.min, c.max);
  const needleAngle = valueToAngle(c, v);
  const trackR = R * (c.trackRadius / 100);
  const valueArcPath = c.showValueArc ? arcPath(cx, cy, trackR, c.startAngle, needleAngle) : "";
  const warnStart = clamp(c.warnFrom, c.min, c.max);
  const warnArcPath =
    c.warnEnabled && warnStart < c.max
      ? arcPath(cx, cy, trackR, valueToAngle(c, warnStart), c.startAngle + c.sweep)
      : "";

  const ticks = [];
  const labels = [];
  const steps = c.minorPerMajor > 0 ? c.majorCount * c.minorPerMajor : c.majorCount;
  const tickOuter = R * 0.86;
  const labelR = Math.max(tickOuter - c.majorLen * k - (c.labelSize * k * 0.56 + 6 * k), R * 0.2);
  const span = c.max - c.min;

  for (let i = 0; i <= steps; i++) {
    const major = c.minorPerMajor > 0 ? i % c.minorPerMajor === 0 : true;
    const majorIndex = major ? (c.minorPerMajor > 0 ? i / c.minorPerMajor : i) : -1;
    const angle = c.startAngle + c.sweep * (i / steps);
    const len = (major ? c.majorLen : c.minorLen) * k;
    const [x1, y1] = polar(cx, cy, tickOuter, angle);
    const [x2, y2] = polar(cx, cy, Math.max(tickOuter - len, 0), angle);
    ticks.push({ major, x1, y1, x2, y2 });
    if (major && c.labelEvery > 0 && majorIndex % c.labelEvery === 0) {
      const [lx, ly] = polar(cx, cy, labelR, angle);
      labels.push({
        text: formatValue(c.min + span * (majorIndex / c.majorCount), c.decimals),
        x: lx,
        y: ly,
      });
    }
  }

  const longest = labels.reduce((max, l) => Math.max(max, l.text.length), 0);
  const labelFit = longest > 5 ? Math.max(0.6, 5 / longest) : 1;
  const labelFontSize = c.labelSize * k * labelFit;
  const valueText = formatValue(v, c.decimals);
  const fit = valueText.length > 6 ? 6 / valueText.length : 1;
  const valueFontSize = c.readoutSize * k * fit;
  const unitFontSize = Math.max(10 * k, valueFontSize * 0.34);
  const tipY = cy - (R * c.needleLen) / 100;
  const hw = (c.needleWidth * k) / 2;
  const tailY = cy + c.needleTail * k;
  const needlePoints = `${round2(cx)},${round2(tipY)} ${round2(cx + hw)},${round2(cy)} ${round2(cx)},${round2(tailY)} ${round2(cx - hw)},${round2(cy)}`;

  return {
    size: s, k, cx, cy, R, value: v, needleAngle,
    needleTransform: `rotate(${round2(needleAngle)} ${round2(cx)} ${round2(cy)})`,
    trackR, valueArcPath, warnArcPath, ticks, labels, needlePoints,
    labelFontSize, valueText, unitText: c.unit,
    valueFontSize, unitFontSize,
    valueY: cy + R * 0.25, unitY: cy + R * 0.45,
    bgR: 254 * k, bezelR: 246 * k, hubR: c.hubRadius * k,
  };
}

export function valuePatch(config, value, size = BASE_SIZE) {
  const g = gaugeGeometry(config, value, size);
  return {
    valueText: g.valueText,
    valueFontSize: g.valueFontSize,
    needleTransform: g.needleTransform,
    valueArcPath: g.valueArcPath,
    needleAngle: g.needleAngle,
    value: g.value,
  };
}

export function buildGaugeSVG(config, value, options = {}) {
  const { size = BASE_SIZE, transparent = false } = options;
  const g = gaugeGeometry(config, value, size);
  const c = config;
  const k = g.k;
  const out = [];
  const label = `원형 계기판: ${g.valueText}${c.unit ? ` ${c.unit}` : ""}`;
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${g.size} ${g.size}" width="${g.size}" height="${g.size}" role="img" aria-label="${escapeXml(label)}">`
  );
  if (!transparent) {
    out.push(`<circle cx="${round2(g.cx)}" cy="${round2(g.cy)}" r="${round2(g.bgR)}" fill="${c.bgColor}"/>`);
  }
  if (c.bezelWidth > 0) {
    out.push(`<circle cx="${round2(g.cx)}" cy="${round2(g.cy)}" r="${round2(g.bezelR)}" fill="none" stroke="${c.bezelColor}" stroke-width="${round2(c.bezelWidth * k)}"/>`);
  }
  if (c.trackWidth > 0) {
    out.push(`<path d="${arcPath(g.cx, g.cy, g.trackR, c.startAngle, c.startAngle + c.sweep)}" fill="none" stroke="${c.trackColor}" stroke-width="${round2(c.trackWidth * k)}" stroke-linecap="round"/>`);
  }
  if (c.showValueArc) {
    out.push(`<path data-role="valuearc" d="${g.valueArcPath}" fill="none" stroke="${c.valueColor}" stroke-width="${round2(c.trackWidth * k)}" stroke-linecap="round"/>`);
  }
  if (g.warnArcPath) {
    out.push(`<path d="${g.warnArcPath}" fill="none" stroke="${c.warnColor}" stroke-width="${round2(c.trackWidth * k)}" stroke-linecap="butt"/>`);
  }
  for (const t of g.ticks) {
    const w = c.tickWidth * k * (t.major ? 1 : 0.6);
    out.push(`<line x1="${t.x1}" y1="${t.y1}" x2="${t.x2}" y2="${t.y2}" stroke="${c.tickColor}" stroke-width="${round2(w)}" stroke-linecap="round"/>`);
  }
  for (const l of g.labels) {
    out.push(`<text x="${l.x}" y="${l.y}" fill="${c.labelColor}" font-family="${FONT_STACK}" font-size="${round2(g.labelFontSize)}" font-weight="600" text-anchor="middle" dominant-baseline="central">${escapeXml(l.text)}</text>`);
  }
  if (c.showReadout) {
    out.push(`<text data-role="value" x="${round2(g.cx)}" y="${round2(g.valueY)}" fill="${c.readoutColor}" font-family="${FONT_STACK}" font-size="${round2(g.valueFontSize)}" font-weight="700" text-anchor="middle" dominant-baseline="central">${escapeXml(g.valueText)}</text>`);
    if (c.unit.trim() !== "") {
      out.push(`<text x="${round2(g.cx)}" y="${round2(g.unitY)}" fill="${c.readoutColor}" font-family="${FONT_STACK}" font-size="${round2(g.unitFontSize)}" font-weight="600" text-anchor="middle" dominant-baseline="central" opacity="0.72">${escapeXml(c.unit)}</text>`);
    }
  }
  out.push(`<g data-role="needle" transform="${g.needleTransform}"><polygon points="${g.needlePoints}" fill="${c.needleColor}"/></g>`);
  out.push(`<circle cx="${round2(g.cx)}" cy="${round2(g.cy)}" r="${round2(g.hubR)}" fill="${c.hubColor}"/>`);
  out.push("</svg>");
  return out.join("");
}
