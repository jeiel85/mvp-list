export function formatInt(n) {
  if (!Number.isFinite(n)) return "–";
  const r = Math.round(n);
  const sign = r < 0 ? "-" : "";
  return sign + String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function formatKm(m, digits = 2) {
  if (!Number.isFinite(m)) return "–";
  return `${(m / 1000).toFixed(digits)} km`;
}

export function formatDistance(m, digits = 2) {
  if (!Number.isFinite(m)) return "–";
  if (m < 1000) return `${Math.round(m)} m`;
  return formatKm(m, digits);
}

export function formatEle(m) {
  return Number.isFinite(m) ? `${formatInt(m)} m` : "–";
}

export function formatGrade(pct, { signed = true } = {}) {
  if (!Number.isFinite(pct)) return "–";
  const v = Math.abs(pct) < 0.05 ? 0 : pct;
  if (!signed) return `${v.toFixed(1)}%`;
  return `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;
}

export function formatDuration(min) {
  if (!Number.isFinite(min)) return "–";
  const total = Math.max(0, Math.round(min));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}분`;
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`;
}

export function formatPace(speedKmh) {
  if (!Number.isFinite(speedKmh) || speedKmh <= 0) return "–";
  return `${(60 / speedKmh).toFixed(1)}분/km`;
}

function kmTick(m) {
  const km = m / 1000;
  if (Math.abs(km - Math.round(km)) < 0.05) return String(Math.round(km));
  return km.toFixed(1);
}

export function formatKmRange(startM, endM) {
  if (!Number.isFinite(startM) || !Number.isFinite(endM)) return "–";
  return `${kmTick(startM)}–${kmTick(endM)} km`;
}

export function formatDate(ts) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "–";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}. ${p(d.getMonth() + 1)}. ${p(d.getDate())}.`;
}

export function formatMetric(key, v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "–";
  switch (key) {
    case "dist":
      return formatKm(v, 2);
    case "ascent":
    case "descent":
    case "minEle":
    case "maxEle":
    case "steepGain":
      return `${formatInt(v)} m`;
    case "steepGrade":
      return formatGrade(v, { signed: true });
    case "climbs":
      return `${Math.round(v)}개`;
    case "time":
      return formatDuration(v);
    default:
      return String(v);
  }
}

export function formatDiff(key, d) {
  if (!Number.isFinite(d)) return "–";
  const eps = key === "dist" ? 5 : key === "steepGrade" ? 0.05 : 0.5;
  if (Math.abs(d) <= eps) return key === "time" ? "0분" : key === "climbs" ? "0개" : "0";
  const sign = d > 0 ? "+" : "-";
  const abs = Math.abs(d);
  switch (key) {
    case "dist":
      return `${sign}${(abs / 1000).toFixed(2)} km`;
    case "ascent":
    case "descent":
    case "minEle":
    case "maxEle":
    case "steepGain":
      return `${sign}${formatInt(abs)} m`;
    case "steepGrade":
      return `${sign}${abs.toFixed(1)}%p`;
    case "climbs":
      return `${sign}${Math.round(abs)}개`;
    case "time":
      return `${sign}${formatDuration(abs)}`;
    default:
      return `${sign}${abs}`;
  }
}
