export const LIBRARY_LIMIT = 12;
export const NAME_MAX = 50;
const MAX_STORED_POINTS = 3000;

export function compactPoints(points, max = MAX_STORED_POINTS) {
  const valid = (Array.isArray(points) ? points : [])
    .filter(
      (p) =>
        p &&
        Number.isFinite(p.lat) &&
        Number.isFinite(p.lon) &&
        Number.isFinite(p.ele) &&
        Math.abs(p.lat) <= 90 &&
        Math.abs(p.lon) <= 180
    )
    .map((p) => ({
      lat: +p.lat.toFixed(6),
      lon: +p.lon.toFixed(6),
      ele: +p.ele.toFixed(1),
    }));
  if (valid.length <= max) return valid;
  const out = [];
  const gaps = max - 1;
  for (let i = 0; i < gaps; i++) {
    out.push(valid[Math.round((i * (valid.length - 1)) / gaps)]);
  }
  out.push(valid[valid.length - 1]);
  return out;
}

export function validateName(name) {
  const s = String(name ?? "").trim().replace(/\s+/g, " ");
  if (!s) return { ok: false, error: "경로 이름을 입력해 주세요." };
  if (s.length > NAME_MAX) {
    return { ok: false, error: `경로 이름은 ${NAME_MAX}자 이하로 입력해 주세요.` };
  }
  return { ok: true, name: s };
}

export function validateLibrary(raw, now = Date.now()) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const e of raw) {
    if (!e || typeof e !== "object") continue;
    const v = validateName(e.name);
    if (!v.ok) continue;
    const points = compactPoints(Array.isArray(e.points) ? e.points : []);
    if (points.length < 2) continue;
    const createdAt = Number.isFinite(e.createdAt) ? e.createdAt : now;
    const updatedAt = Number.isFinite(e.updatedAt) ? e.updatedAt : createdAt;
    let id = typeof e.id === "string" && e.id ? e.id.slice(0, 40) : `r-legacy-${out.length}`;
    if (out.some((x) => x.id === id)) id = `${id}-${out.length}`;
    out.push({
      id,
      name: v.name,
      source: typeof e.source === "string" ? e.source.slice(0, 12) : "GPX",
      createdAt,
      updatedAt,
      points,
    });
    if (out.length >= LIBRARY_LIMIT) break;
  }
  return out;
}

export function saveRoute(library, { name, source, points, now = Date.now() }) {
  const v = validateName(name);
  if (!v.ok) return { ok: false, error: v.error };
  const compact = compactPoints(points);
  if (compact.length < 2) {
    return { ok: false, error: "저장할 경로 데이터가 부족해요." };
  }
  const lib = Array.isArray(library) ? library : [];
  const dupIdx = lib.findIndex((e) => e.name === v.name);
  const src = String(source || "GPX").slice(0, 12);
  if (dupIdx >= 0) {
    const prev = lib[dupIdx];
    const entry = { ...prev, name: v.name, source: src, points: compact, updatedAt: now };
    const next = lib.slice();
    next[dupIdx] = entry;
    return { ok: true, updated: true, entry, library: next };
  }
  if (lib.length >= LIBRARY_LIMIT) {
    return {
      ok: false,
      error: `경로함에는 최대 ${LIBRARY_LIMIT}개까지 저장할 수 있어요. 오래된 경로를 삭제해 주세요.`,
    };
  }
  const base = `r${now.toString(36)}`;
  let id = base;
  let k = 1;
  while (lib.some((e) => e.id === id)) id = `${base}-${++k}`;
  const entry = { id, name: v.name, source: src, points: compact, createdAt: now, updatedAt: now };
  return { ok: true, updated: false, entry, library: [entry, ...lib] };
}

export function removeRoute(library, id) {
  return (Array.isArray(library) ? library : []).filter((e) => e.id !== id);
}

export function compareRows(a, b) {
  const defs = [
    { key: "dist", label: "총 거리", a: a.totalDistM, b: b.totalDistM },
    { key: "ascent", label: "누적 상승", a: a.ascentM, b: b.ascentM },
    { key: "descent", label: "누적 하강", a: a.descentM, b: b.descentM },
    { key: "minEle", label: "최저 고도", a: a.minEle, b: b.minEle },
    { key: "maxEle", label: "최고 고도", a: a.maxEle, b: b.maxEle },
    { key: "steepGrade", label: "가장 가파른 300m 경사", a: a.steepGrade, b: b.steepGrade },
    { key: "steepGain", label: "가장 가파른 300m 상승", a: a.steepGain, b: b.steepGain },
    { key: "climbs", label: "오르막 개수", a: a.climbs, b: b.climbs },
    { key: "time", label: "예상 시간", a: a.estimateMin, b: b.estimateMin },
  ];
  return defs.map((r) => ({
    ...r,
    diff: r.a != null && r.b != null ? r.b - r.a : null,
  }));
}
