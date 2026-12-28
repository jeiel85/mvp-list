export const GRADE_BANDS = [
  { id: "steepdown", max: -10, label: "급내리막", color: "#1d4ed8" },
  { id: "down", max: -3, label: "내리막", color: "#0ea5e9" },
  { id: "flat", max: 3, label: "평탄", color: "#8a94a6" },
  { id: "up", max: 10, label: "오르막", color: "#d97706" },
  { id: "steepup", max: Infinity, label: "급오르막", color: "#c81e1e" },
];

const EARTH_RADIUS_M = 6371000;
const D2R = Math.PI / 180;

export function haversine(a, b) {
  const dLat = (b.lat - a.lat) * D2R;
  const dLon = (b.lon - a.lon) * D2R;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * D2R) * Math.cos(b.lat * D2R) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function gradeBand(gradePct) {
  const g = Number.isFinite(gradePct) ? gradePct : 0;
  return GRADE_BANDS.find((b) => g < b.max) || GRADE_BANDS[GRADE_BANDS.length - 1];
}

const lerp = (a, b, t) => a + (b - a) * t;

export function buildProfile(rawPoints, { stepM = 25 } = {}) {
  if (!Array.isArray(rawPoints)) {
    return { ok: false, error: "경로 데이터를 읽을 수 없어요." };
  }
  const pts = [];
  for (const p of rawPoints) {
    if (!p) continue;
    const lat = Number(p.lat);
    const lon = Number(p.lon);
    const ele = Number(p.ele);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    if (!Number.isFinite(ele)) continue;
    const prev = pts[pts.length - 1];
    if (
      prev &&
      Math.abs(prev.lat - lat) < 1e-7 &&
      Math.abs(prev.lon - lon) < 1e-7 &&
      Math.abs(prev.ele - ele) < 1e-9
    ) {
      continue;
    }
    pts.push({ lat, lon, ele });
  }
  if (pts.length < 2) {
    return {
      ok: false,
      error: "고도(ele)가 있는 지점이 2개 미만이에요. 고도가 포함된 GPX/TCX인지 확인해 주세요.",
    };
  }
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + haversine(pts[i - 1], pts[i]));
  }
  const totalDistM = cum[cum.length - 1];
  if (!(totalDistM >= 1)) {
    return { ok: false, error: "경로의 총 거리가 0m예요. 좌표를 확인해 주세요." };
  }

  const n = Math.max(2, Math.ceil(totalDistM / stepM));
  const actualStep = totalDistM / n;
  const samples = [];
  let seg = 0;
  for (let i = 0; i <= n; i++) {
    const d = i * actualStep;
    while (seg < pts.length - 2 && cum[seg + 1] < d) seg++;
    const span = cum[seg + 1] - cum[seg];
    const t = span > 0 ? Math.min(1, Math.max(0, (d - cum[seg]) / span)) : 0;
    samples.push({
      lat: lerp(pts[seg].lat, pts[seg + 1].lat, t),
      lon: lerp(pts[seg].lon, pts[seg + 1].lon, t),
      ele: lerp(pts[seg].ele, pts[seg + 1].ele, t),
      distM: d,
      eleSmooth: 0,
      gradePct: 0,
    });
  }

  for (let i = 0; i < samples.length; i++) {
    let sum = 0;
    let cnt = 0;
    for (let k = Math.max(0, i - 2); k <= Math.min(samples.length - 1, i + 2); k++) {
      sum += samples[k].ele;
      cnt++;
    }
    samples[i].eleSmooth = sum / cnt;
  }

  let ascentM = 0;
  let descentM = 0;
  for (let i = 1; i < samples.length; i++) {
    const delta = samples[i].eleSmooth - samples[i - 1].eleSmooth;
    if (delta > 0) ascentM += delta;
    else descentM -= delta;
  }
  for (let i = 0; i < samples.length - 1; i++) {
    samples[i].gradePct = ((samples[i + 1].eleSmooth - samples[i].eleSmooth) / actualStep) * 100;
  }
  samples[samples.length - 1].gradePct = samples[samples.length - 2].gradePct;

  let minEle = Infinity;
  let maxEle = -Infinity;
  for (const p of pts) {
    if (p.ele < minEle) minEle = p.ele;
    if (p.ele > maxEle) maxEle = p.ele;
  }

  return {
    ok: true,
    points: samples,
    totalDistM,
    ascentM,
    descentM,
    minEle,
    maxEle,
    startEle: samples[0].eleSmooth,
    endEle: samples[samples.length - 1].eleSmooth,
    stepM: actualStep,
    rawPointCount: pts.length,
    sourcePoints: pts,
    rawPoints: pts.map((p) => ({ lat: p.lat, lon: p.lon, ele: p.ele })),
  };
}

export function sampleAt(profile, distM) {
  const pts = profile.points;
  const total = profile.totalDistM;
  const d = Math.min(Math.max(Number.isFinite(distM) ? distM : 0, 0), total);
  let lo = 0;
  let hi = pts.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].distM <= d) lo = mid;
    else hi = mid;
  }
  const a = pts[lo];
  const b = pts[hi];
  const span = b.distM - a.distM;
  const t = span > 0 ? Math.min(1, Math.max(0, (d - a.distM) / span)) : 0;
  return {
    distM: d,
    ele: lerp(a.eleSmooth, b.eleSmooth, t),
    gradePct: a.gradePct || 0,
    index: lo,
  };
}

export function estimateTimeMin(distM, ascentM, speedKmh, ascentMinPer100m = 10) {
  if (!Number.isFinite(distM) || !Number.isFinite(speedKmh) || speedKmh <= 0) return null;
  const climb = (Number.isFinite(ascentM) ? Math.max(0, ascentM) : 0) / 100 * ascentMinPer100m;
  return (Math.max(0, distM) / 1000 / speedKmh) * 60 + climb;
}

export function buildSplits(profile, speedKmh) {
  const total = profile.totalDistM;
  if (!(total > 0)) return [];
  const pts = profile.points;
  const splits = [];
  let start = 0;
  let index = 1;
  while (start < total - 0.5) {
    const end = Math.min(start + 1000, total);
    const es = sampleAt(profile, start).ele;
    const ee = sampleAt(profile, end).ele;
    const seq = [es];
    for (const p of pts) {
      if (p.distM > start + 0.01 && p.distM < end - 0.01) seq.push(p.eleSmooth);
    }
    seq.push(ee);
    let gain = 0;
    let loss = 0;
    for (let i = 1; i < seq.length; i++) {
      const dlt = seq[i] - seq[i - 1];
      if (dlt > 0) gain += dlt;
      else loss -= dlt;
    }
    const distM = end - start;
    splits.push({
      index,
      startM: start,
      endM: end,
      distM,
      startEle: es,
      endEle: ee,
      gainM: gain,
      lossM: loss,
      avgGrade: ((ee - es) / distM) * 100,
      timeMin: estimateTimeMin(distM, gain, speedKmh),
    });
    start = end;
    index++;
  }
  return splits;
}

export function climbCategory(gainM, avgGradePct) {
  if (gainM >= 700 || (gainM >= 450 && avgGradePct >= 9) || (gainM >= 250 && avgGradePct >= 13)) {
    return { id: "hard", label: "도전급" };
  }
  if (gainM >= 350 || (gainM >= 220 && avgGradePct >= 9) || (gainM >= 120 && avgGradePct >= 8)) {
    return { id: "mid", label: "힘든 오르막" };
  }
  if (gainM >= 180 || avgGradePct >= 6) return { id: "steady", label: "오르막" };
  return { id: "easy", label: "완만한 오르막" };
}

export function findClimbs(
  profile,
  { minGainM = 80, minDistM = 400, minGrade = 3, dipTolM = 15 } = {}
) {
  const p = profile.points;
  const n = p.length;
  const climbs = [];
  let i = 0;
  while (i < n - 1) {
    while (i < n - 1 && p[i + 1].eleSmooth <= p[i].eleSmooth) i++;
    const s = i;
    let peak = i;
    let j = i + 1;
    while (j < n) {
      if (p[j].eleSmooth > p[peak].eleSmooth) peak = j;
      else if (p[peak].eleSmooth - p[j].eleSmooth > dipTolM) break;
      j++;
    }
    const gain = p[peak].eleSmooth - p[s].eleSmooth;
    const distM = p[peak].distM - p[s].distM;
    if (distM > 0 && gain >= minGainM && distM >= minDistM) {
      const avg = (gain / distM) * 100;
      if (avg >= minGrade) {
        climbs.push({
          index: climbs.length + 1,
          startM: p[s].distM,
          endM: p[peak].distM,
          distM,
          gainM: gain,
          avgGrade: avg,
          category: climbCategory(gain, avg),
        });
      }
    }
    if (j >= n) break;
    i = peak;
  }
  return climbs;
}

export function steepestSection(profile, windowM = 300) {
  const p = profile.points;
  const n = p.length;
  const total = profile.totalDistM;
  if (n < 2 || !(total > 0)) return null;
  const win = Math.min(windowM, total);
  let best = null;
  let j = 0;
  for (let i = 0; i < n - 1; i++) {
    if (j < i + 1) j = i + 1;
    while (j + 1 < n && p[j + 1].distM - p[i].distM <= win + 1e-6) j++;
    const dist = p[j].distM - p[i].distM;
    if (dist <= 0) continue;
    const gain = p[j].eleSmooth - p[i].eleSmooth;
    const grade = (gain / dist) * 100;
    if (!best || grade > best.gradePct) {
      best = {
        gradePct: grade,
        gainM: gain,
        startM: p[i].distM,
        endM: p[j].distM,
      };
    }
  }
  return best;
}

export function summarize(profile, speedKmh) {
  const climbs = findClimbs(profile);
  const steep = steepestSection(profile);
  return {
    totalDistM: profile.totalDistM,
    ascentM: profile.ascentM,
    descentM: profile.descentM,
    minEle: profile.minEle,
    maxEle: profile.maxEle,
    steepGrade: steep ? steep.gradePct : null,
    steepGain: steep ? steep.gainM : null,
    steepStartM: steep ? steep.startM : null,
    steepEndM: steep ? steep.endM : null,
    climbs: climbs.length,
    estimateMin: estimateTimeMin(profile.totalDistM, profile.ascentM, speedKmh),
  };
}

export const DEMO_NAME = "청솔능선 데모 코스";
const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function demoPoints() {
  const N = 320;
  const stepM = 17.5;
  const points = [];
  let lat = 37.9213;
  let lon = 128.5124;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const ele =
      420 +
      300 * smoothstep(0, 0.52, u) -
      170 * smoothstep(0.52, 0.8, u) +
      85 * smoothstep(0.8, 1, u) +
      5 * Math.sin(u * Math.PI * 11) +
      1.5 * Math.sin(u * Math.PI * 34);
    points.push({ lat: +lat.toFixed(6), lon: +lon.toFixed(6), ele: +ele.toFixed(1) });
    const heading =
      0.55 + 0.85 * Math.sin(u * Math.PI * 2.2 + 0.3) + 0.25 * Math.sin(u * Math.PI * 7);
    lat += (stepM * Math.cos(heading)) / 111320;
    lon += (stepM * Math.sin(heading)) / (111320 * Math.cos((lat * Math.PI) / 180));
  }
  return points;
}

export function buildDemoGpx(name = DEMO_NAME) {
  const pts = demoPoints();
  const head =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<gpx version="1.1" creator="경로 단면 스튜디오" xmlns="http://www.topografix.com/GPX/1/1">\n' +
    "  <trk>\n" +
    `    <name>${name}</name>\n` +
    "    <trkseg>\n";
  const body = pts
    .map((p) => `      <trkpt lat="${p.lat}" lon="${p.lon}"><ele>${p.ele}</ele></trkpt>`)
    .join("\n");
  return `${head}${body}\n    </trkseg>\n  </trk>\n</gpx>\n`;
}
