// Formatting, scale, CSV export and template helpers.
import { AGGREGATES, SORTS, detectColumnTypes } from "./logic.js";

export function formatNumber(value, maxFrac = 2) {
  if (value == null || !Number.isFinite(value)) return "–";
  return new Intl.NumberFormat("ko-KR", { maximumFractionDigits: maxFrac }).format(value);
}

function trimDecimal(n) {
  return String(Number(n.toFixed(1)));
}

export function formatCompact(value) {
  if (value == null || !Number.isFinite(value)) return "–";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1e8) return `${sign}${trimDecimal(abs / 1e8)}억`;
  if (abs >= 1e4) return `${sign}${trimDecimal(abs / 1e4)}만`;
  if (abs >= 1000) return new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 }).format(value);
  return new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 1 }).format(value);
}

export function niceScale(min, max, tickCount = 5) {
  let lo = Number.isFinite(min) ? min : 0;
  let hi = Number.isFinite(max) ? max : 1;
  if (lo > 0) lo = 0;
  if (hi < 0) hi = 0;
  if (lo === hi) {
    if (hi === 0) hi = 1;
    else if (hi > 0) lo = 0;
    else hi = 0;
  }
  const span = hi - lo || 1;
  const rawStep = span / Math.max(1, tickCount - 1);
  const pow = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const err = rawStep / pow;
  const step = (err <= 1 ? 1 : err <= 2 ? 2 : err <= 5 ? 5 : 10) * pow;
  const niceLo = Math.floor(lo / step) * step;
  const niceHi = Math.ceil(hi / step) * step;
  const ticks = [];
  for (let v = niceLo; v <= niceHi + step / 2; v += step) {
    ticks.push(Math.abs(v) < step / 1e6 ? 0 : v);
  }
  return { min: niceLo, max: niceHi, ticks, step };
}

export function csvEscape(field) {
  const s = String(field ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function pivotToCSV(pivot) {
  const isCount = pivot.agg === "count";
  const lines = [isCount ? [pivot.groupLabel, "건수"] : [pivot.groupLabel, pivot.valueLabel, "건수"]];
  pivot.groups.forEach((g) => {
    if (isCount) {
      lines.push([g.label, String(g.count)]);
    } else {
      lines.push([g.label, g.value == null ? "" : String(Number(g.value.toFixed(4))), String(g.count)]);
    }
  });
  return lines.map((row) => row.map(csvEscape).join(",")).join("\r\n") + "\r\n";
}

export function defaultConfig(dataset) {
  const types = detectColumnTypes(dataset);
  const textCols = dataset.headers.filter((_, i) => types[i] === "text");
  const numCols = dataset.headers.filter((_, i) => types[i] === "number");
  const preferredGroup = textCols.find((h) => /채널|지역|카테고리|그룹|유형|channel|region|category|segment/i.test(h));
  const preferredValue = numCols.find((h) => /매출|수익|revenue|sales|amount|금액|구매/i.test(h));
  const groupBy = preferredGroup || textCols[0] || dataset.headers[0];
  const valueCol = preferredValue || numCols[numCols.length - 1] || "";
  return {
    groupBy,
    valueCol,
    agg: valueCol ? "sum" : "count",
    sort: "value_desc",
    chartType: "bar",
    filter: null,
    title: "월간 성과 리포트",
    client: "",
    brand: "",
    logoText: "",
    accent: "#0f766e",
  };
}

export function configFromTemplate(template) {
  const c = template.config || {};
  return {
    groupBy: String(c.groupBy || ""),
    valueCol: String(c.valueCol || ""),
    agg: AGGREGATES[c.agg] ? c.agg : "sum",
    sort: SORTS[c.sort] ? c.sort : "value_desc",
    chartType: c.chartType === "line" ? "line" : "bar",
    filter:
      c.filter && c.filter.column && c.filter.op
        ? { column: String(c.filter.column), op: String(c.filter.op), value: String(c.filter.value ?? "") }
        : null,
    title: String(c.title || "월간 성과 리포트").slice(0, 80),
    client: String(c.client || "").slice(0, 60),
    brand: String(c.brand || "").slice(0, 40),
    logoText: String(c.logoText || "").slice(0, 3),
    accent: /^#[0-9a-f]{6}$/i.test(c.accent) ? c.accent : "#0f766e",
  };
}
