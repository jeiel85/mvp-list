// Pure astronomy helpers. No DOM, no network: everything takes plain numbers.
// Low-precision solar/lunar algorithms (Meeus approximations + Schlyter lunar
// model) are accurate to a few minutes / ~arcminutes, which is plenty for
// planning an observing night.

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const J1970 = 2440587.5;
const J2000 = 2451545.0;
const MS_DAY = 86400000;
export const TZ_MS = 60000;

export const mod360 = (x) => ((x % 360) + 360) % 360;
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export function jdFromMs(ms) {
  return ms / MS_DAY + J1970;
}
export function msFromJd(jd) {
  return (jd - J1970) * MS_DAY;
}
export function localToJd(y, m, d, h, min, tzMin) {
  return jdFromMs(Date.UTC(y, m - 1, d, h, min) - tzMin * TZ_MS);
}
export function jdToLocalParts(jd, tzMin) {
  const dt = new Date(msFromJd(jd) + tzMin * TZ_MS);
  return {
    y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(),
    h: dt.getUTCHours(), min: dt.getUTCMinutes(), weekday: dt.getUTCDay(),
  };
}
export function tzOffsetFor(y, m, d, dateObj = new Date()) {
  const probe = new Date(y, m - 1, d, 12, 0, 0);
  const offset = -probe.getTimezoneOffset();
  if (Number.isFinite(offset)) return offset;
  return -dateObj.getTimezoneOffset();
}

export function sunPosition(jd) {
  const T = (jd - J2000) / 36525;
  const L0 = mod360(280.46646 + T * (36000.76983 + T * 0.0003032));
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C = (1.914602 - T * (0.004817 + 0.000014 * T)) * Math.sin(M * RAD)
    + (0.019993 - 0.000101 * T) * Math.sin(2 * M * RAD)
    + 0.000289 * Math.sin(3 * M * RAD);
  const trueLong = L0 + C;
  const omega = 125.04 - 1934.136 * T;
  const lambda = trueLong - 0.00569 - 0.00478 * Math.sin(omega * RAD);
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(omega * RAD);
  const ra = Math.atan2(Math.cos(eps * RAD) * Math.sin(lambda * RAD), Math.cos(lambda * RAD)) * DEG;
  const dec = Math.asin(Math.sin(eps * RAD) * Math.sin(lambda * RAD)) * DEG;
  const y = Math.tan((eps * RAD) / 2) ** 2;
  const eqTime = 4 * DEG * (
    y * Math.sin(2 * L0 * RAD) - 2 * e * Math.sin(M * RAD)
    + 4 * e * y * Math.sin(M * RAD) * Math.cos(2 * L0 * RAD)
    - 0.5 * y * y * Math.sin(4 * L0 * RAD) - 1.25 * e * e * Math.sin(2 * M * RAD)
  );
  const distanceAU = (1.000001018 * (1 - e * e)) / (1 + e * Math.cos((M + C) * RAD));
  return { ra: mod360(ra), dec, lambda: mod360(lambda), eqTime, distanceAU };
}

export function gmstDeg(jd) {
  const T = (jd - J2000) / 36525;
  return mod360(280.46061837 + 360.98564736629 * (jd - J2000)
    + 0.000387933 * T * T - (T * T * T) / 38710000);
}

function altitudeAt(ra, dec, jd, lat, lon) {
  const lst = mod360(gmstDeg(jd) + lon);
  const H = mod360(lst - ra) * RAD;
  return Math.asin(
    Math.sin(lat * RAD) * Math.sin(dec * RAD)
    + Math.cos(lat * RAD) * Math.cos(dec * RAD) * Math.cos(H)
  ) * DEG;
}

export function sunAltitude(jd, lat, lon) {
  const s = sunPosition(jd);
  return altitudeAt(s.ra, s.dec, jd, lat, lon);
}

function kepler(M, e) {
  let E = mod360(M) * RAD + e * Math.sin(mod360(M) * RAD) * (1 + e * Math.cos(mod360(M) * RAD));
  for (let i = 0; i < 8; i++) {
    const dE = (E - e * Math.sin(E) - mod360(M) * RAD) / (1 - e * Math.cos(E));
    E -= dE;
    if (Math.abs(dE) < 1e-9) break;
  }
  return E;
}

export function moonPosition(jd) {
  const d = jd - 2451543.5;
  const N = 125.1228 - 0.0529538083 * d;
  const inc = 5.1454;
  const w = 318.0634 + 0.1643573223 * d;
  const a = 60.2666;
  const e = 0.0549;
  const M = 115.3654 + 13.0649929509 * d;
  const E = kepler(M, e);
  const xv = a * (Math.cos(E) - e);
  const yv = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const v = Math.atan2(yv, xv);
  const rGeo = Math.hypot(xv, yv);
  const vw = v + w * RAD;
  const cN = Math.cos(N * RAD), sN = Math.sin(N * RAD);
  const ci = Math.cos(inc * RAD), si = Math.sin(inc * RAD);
  const xh = rGeo * (cN * Math.cos(vw) - sN * Math.sin(vw) * ci);
  const yh = rGeo * (sN * Math.cos(vw) + cN * Math.sin(vw) * ci);
  const zh = rGeo * Math.sin(vw) * si;
  let lon = Math.atan2(yh, xh) * DEG;
  let lat = Math.atan2(zh, Math.hypot(xh, yh)) * DEG;
  let dist = rGeo;

  const Ls = mod360(280.460 + 0.9856474 * d);
  const Ms = mod360(357.528 + 0.9856003 * d);
  const Lm = mod360(N + w + M);
  const Mm = mod360(M);
  const D = mod360(Lm - Ls);
  const F = mod360(Lm - N);

  lon += -1.274 * Math.sin((Mm - 2 * D) * RAD)
    + 0.658 * Math.sin(2 * D * RAD) - 0.186 * Math.sin(Ms * RAD)
    - 0.059 * Math.sin((2 * Mm - 2 * D) * RAD)
    - 0.057 * Math.sin((Mm - 2 * D + Ms) * RAD)
    + 0.053 * Math.sin((Mm + 2 * D) * RAD)
    + 0.046 * Math.sin((2 * D - Ms) * RAD)
    + 0.041 * Math.sin((Mm - Ms) * RAD) - 0.035 * Math.sin(D * RAD)
    - 0.031 * Math.sin((Mm + Ms) * RAD) - 0.015 * Math.sin((2 * F - 2 * D) * RAD)
    + 0.011 * Math.sin((Mm - 4 * D) * RAD);
  lat += -0.173 * Math.sin((F - 2 * D) * RAD)
    - 0.055 * Math.sin((Mm - F - 2 * D) * RAD)
    - 0.046 * Math.sin((Mm + F - 2 * D) * RAD)
    + 0.033 * Math.sin((F + 2 * D) * RAD)
    + 0.017 * Math.sin((2 * Mm + F) * RAD);
  dist += -0.58 * Math.cos((Mm - 2 * D) * RAD) - 0.46 * Math.cos(2 * D * RAD);

  const obl = (23.4393 - 3.563e-7 * d) * RAD;
  const xq = Math.cos(lon * RAD) * Math.cos(lat * RAD);
  const yq = Math.sin(lon * RAD) * Math.cos(lat * RAD);
  const zq = Math.sin(lat * RAD);
  const xe = xq;
  const ye = yq * Math.cos(obl) - zq * Math.sin(obl);
  const ze = yq * Math.sin(obl) + zq * Math.cos(obl);
  return {
    ra: mod360(Math.atan2(ye, xe) * DEG),
    dec: Math.asin(ze) * DEG,
    lon: mod360(lon),
    lat,
    distanceEarthRadii: dist,
  };
}

export function moonAltitude(jd, lat, lon) {
  const m = moonPosition(jd);
  const geo = altitudeAt(m.ra, m.dec, jd, lat, lon);
  const parallax = Math.asin(clamp(1 / m.distanceEarthRadii, -1, 1)) * DEG;
  return geo - parallax * Math.cos(geo * RAD);
}

export function angularSeparation(ra1, dec1, ra2, dec2) {
  const c = Math.sin(dec1 * RAD) * Math.sin(dec2 * RAD)
    + Math.cos(dec1 * RAD) * Math.cos(dec2 * RAD) * Math.cos((ra1 - ra2) * RAD);
  return Math.acos(clamp(c, -1, 1)) * DEG;
}

export function moonIllumination(jd) {
  const s = sunPosition(jd);
  const m = moonPosition(jd);
  const moonAU = (m.distanceEarthRadii * 6371) / 149597870.7;
  const sunAU = s.distanceAU;
  const elong = angularSeparation(s.ra, s.dec, m.ra, m.dec) * RAD;
  const c = Math.sqrt(Math.max(0, moonAU * moonAU + sunAU * sunAU
    - 2 * moonAU * sunAU * Math.cos(elong)));
  let cosPhase = (moonAU * moonAU + c * c - sunAU * sunAU) / (2 * moonAU * c);
  cosPhase = clamp(cosPhase, -1, 1);
  const elongDeg = angularSeparation(s.ra, s.dec, m.ra, m.dec);
  return {
    fraction: clamp((1 + cosPhase) / 2, 0, 1),
    waxing: mod360(m.lon - s.lambda) < 180,
    elongationDeg: elongDeg,
  };
}

// Generic altitude-threshold crossing finder with bisection refinement.
export function findCrossings(altFn, jdStart, jdEnd, threshold, stepMinutes = 5) {
  const step = stepMinutes / 1440;
  const n = Math.ceil((jdEnd - jdStart) / step);
  const out = [];
  let prevT = jdStart;
  let prev = altFn(jdStart) - threshold;
  for (let i = 1; i <= n; i++) {
    const t = Math.min(jdStart + i * step, jdEnd);
    const cur = altFn(t) - threshold;
    if ((prev < 0 && cur >= 0) || (prev > 0 && cur <= 0)) {
      let lo = prevT, hi = t, loV = prev;
      const rising = prev < 0;
      for (let k = 0; k < 40; k++) {
        const mid = (lo + hi) / 2;
        const mv = altFn(mid) - threshold;
        if ((rising && mv < 0) || (!rising && mv > 0)) {
          lo = mid; loV = mv;
        } else {
          hi = mid;
        }
      }
      out.push({ jd: (lo + hi) / 2, type: rising ? 'up' : 'down' });
    }
    prevT = t;
    prev = cur;
  }
  return out;
}

function pickCrossings(crossings, startJd, endJd) {
  return crossings.filter((c) => c.jd >= startJd - 1e-6 && c.jd <= endJd + 1e-6);
}

// Build one local night: sunset on Y-M-D through sunrise the next morning.
export function nightInfo(y, m, d, lat, lon, tzMin = 0, calcTzMin = tzMin) {
  const noon = localToJd(y, m, d, 12, 0, calcTzMin);
  const noonNext = noon + 1;
  const sunAlt = (jd) => sunAltitude(jd, lat, lon);
  const moonAlt = (jd) => moonAltitude(jd, lat, lon);

  const horizon = pickCrossings(findCrossings(sunAlt, noon, noonNext, -0.833, 5), noon, noonNext);
  const sunsetJd = horizon.find((c) => c.type === 'down')?.jd ?? null;
  const sunriseJd = horizon.find((c) => c.type === 'up')?.jd ?? null;

  const astro = pickCrossings(findCrossings(sunAlt, noon, noonNext, -18, 5), noon, noonNext);
  const duskJd = astro.find((c) => c.type === 'down')?.jd ?? null;
  const dawnJd = astro.find((c) => c.type === 'up')?.jd ?? null;

  let start = sunsetJd;
  let end = sunriseJd;
  if (start == null || end == null || end <= start) {
    if (duskJd != null && dawnJd != null && dawnJd > duskJd) {
      start = duskJd; end = dawnJd;
    } else {
      start = localToJd(y, m, d, 20, 0, calcTzMin);
      end = localToJd(y, m, d, 4, 0, calcTzMin);
      if (end <= start) end += 1;
    }
  }

  const moonCross = pickCrossings(findCrossings(moonAlt, start, end, -0.3, 5), start, end);
  const moonriseJd = moonCross.find((c) => c.type === 'up')?.jd ?? null;
  const moonsetJd = moonCross.find((c) => c.type === 'down')?.jd ?? null;

  const midJd = (start + end) / 2;
  const illumInfo = moonIllumination(midJd);
  const illum = illumInfo.fraction;
  const moonUpDuringNight = moonCross.some((c) => c.type === 'up') || moonAlt(start) > 0;

  const step = 5 / 1440;
  const count = Math.max(1, Math.ceil((end - start) / step));
  const samples = [];
  for (let i = 0; i <= count; i++) {
    const jd = start + (i / count) * (end - start);
    const sunA = sunAlt(jd);
    const moonA = moonAlt(jd);
    const altFactor = clamp(moonA / 45, 0.2, 1);
    const brightness = moonA > 0 ? illum * altFactor : 0;
    samples.push({ jd, sunAlt: sunA, moonAlt: moonA, brightness });
  }

  const darkSamples = samples.filter((s) => s.sunAlt < -18);
  const darkHours = darkSamples.length
    ? ((darkSamples[darkSamples.length - 1].jd - darkSamples[0].jd) * 24) : 0;
  const meanBrightness = darkSamples.length
    ? darkSamples.reduce((a, s) => a + s.brightness, 0) / darkSamples.length : 0;
  const lengthFactor = clamp(darkHours / 5, 0.25, 1);
  const score = darkSamples.length
    ? Math.round(clamp(100 * (1 - 0.88 * meanBrightness) * lengthFactor, 0, 100)) : 0;

  // Longest contiguous moon-free dark window (fallback: longest dark window).
  const ranges = [];
  let current = null;
  for (const s of samples) {
    const deep = s.sunAlt < -18 && s.brightness < 0.15;
    if (deep) {
      if (!current) current = { startJd: s.jd, endJd: s.jd };
      else current.endJd = s.jd;
    } else if (current) {
      ranges.push(current); current = null;
    }
  }
  if (current) ranges.push(current);
  let best = ranges.sort((a, b) => (b.endJd - b.startJd) - (a.endJd - a.startJd))[0] ?? null;
  let bestMoonFree = !!best;
  if (!best && darkSamples.length) {
    best = { startJd: darkSamples[0].jd, endJd: darkSamples[darkSamples.length - 1].jd };
    bestMoonFree = false;
  }

  const segments = [];
  for (const s of samples) {
    let kind = 'twilight';
    if (s.sunAlt < -18) {
      kind = s.brightness >= 0.35 ? 'moonlit' : s.brightness >= 0.15 ? 'soft-moon' : 'deep';
    } else if (s.sunAlt < -12) kind = 'astro-twilight';
    else if (s.sunAlt < -6) kind = 'nautical';
    else kind = 'civil';
    const last = segments[segments.length - 1];
    if (last && last.kind === kind) last.endJd = s.jd;
    else segments.push({ kind, startJd: s.jd, endJd: s.jd });
  }

  return {
    date: { y, m, d },
    tzMin,
    startJd: start,
    endJd: end,
    sunsetJd,
    sunriseJd,
    duskJd,
    dawnJd,
    moonriseJd,
    moonsetJd,
    moonIllum: illum,
    moonUpDuringNight,
    moonWaxing: illumInfo.waxing,
    moonPhase: phaseName(illum, illumInfo.waxing),
    darkHours,
    score,
    meanBrightness,
    best,
    bestMoonFree,
    segments,
    samples,
    hasDark: darkSamples.length > 0,
  };
}

export function phaseName(fraction, waxing) {
  if (fraction < 0.03) return '삭(신월)';
  if (fraction > 0.97) return '망(보름달)';
  if (fraction >= 0.47 && fraction <= 0.53) return waxing ? '상현달' : '하현달';
  if (waxing) return fraction < 0.5 ? '초승달' : '차오르는 달';
  return fraction > 0.5 ? '기우는 달' : '그믐달';
}

export function outlook(y, m, d, lat, lon, tzMin, nights = 7, calcTzMin = tzMin) {
  const out = [];
  const base = Date.UTC(y, m - 1, d, 12);
  for (let i = 0; i < nights; i++) {
    const dt = new Date(base + i * MS_DAY);
    out.push(nightInfo(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate(), lat, lon, tzMin, calcTzMin));
  }
  return out;
}
