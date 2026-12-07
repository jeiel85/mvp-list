// 모형 로켓 설계 계산 로직 — DOM과 분리된 순수 함수 모음.

export const NOSE_SHAPES = {
  ogive: { label: "오지브", cpFactor: 0.466, areaFactor: 0.55, cgFactor: 0.5 },
  cone: { label: "원뿔", cpFactor: 2 / 3, areaFactor: 0.5, cgFactor: 0.75 },
  parabolic: { label: "포물선", cpFactor: 0.5, areaFactor: 0.52, cgFactor: 0.55 },
};

export const PRESETS = [
  {
    id: "starter",
    label: "입문자용 A호기",
    description: "안정성이 확인된 짧은 입문용 설계",
    design: {
      name: "입문자용 A호기",
      nose: { shape: "ogive", length: 9, mass: 18 },
      body: { length: 30, diameter: 2.6, mass: 45 },
      fins: { count: 3, rootChord: 7, tipChord: 3, span: 6, sweep: 3, mass: 4 },
      motor: { thrust: 12, burnTime: 1.8, mass: 32, propellant: 14 },
      dragCd: 0.6,
    },
  },
  {
    id: "long",
    label: "긴 연소 실험기",
    description: "연소 시간이 긴 모터로 천천히 상승",
    design: {
      name: "긴 연소 실험기",
      nose: { shape: "cone", length: 12, mass: 22 },
      body: { length: 42, diameter: 3, mass: 62 },
      fins: { count: 4, rootChord: 8, tipChord: 4, span: 7, sweep: 4, mass: 5 },
      motor: { thrust: 14, burnTime: 3.2, mass: 40, propellant: 20 },
      dragCd: 0.55,
    },
  },
  {
    id: "unstable",
    label: "날개 없는 위험 설계",
    description: "안정성 경고를 확인하는 예시",
    design: {
      name: "날개 없는 위험 설계",
      nose: { shape: "parabolic", length: 10, mass: 20 },
      body: { length: 28, diameter: 2.4, mass: 48 },
      fins: { count: 0, rootChord: 6, tipChord: 3, span: 5, sweep: 2, mass: 3 },
      motor: { thrust: 20, burnTime: 1.4, mass: 30, propellant: 12 },
      dragCd: 0.7,
    },
  },
];

export const DEFAULTS = PRESETS[0].design;

const FIELDS = [
  "nose.length",
  "nose.mass",
  "body.length",
  "body.diameter",
  "body.mass",
  "fins.count",
  "fins.rootChord",
  "fins.tipChord",
  "fins.span",
  "fins.sweep",
  "fins.mass",
  "motor.thrust",
  "motor.burnTime",
  "motor.mass",
  "motor.propellant",
  "dragCd",
];

const LABELS = {
  "nose.length": "노즈 길이",
  "nose.mass": "노즈 무게",
  "body.length": "동체 길이",
  "body.diameter": "동체 지름",
  "body.mass": "동체 무게",
  "fins.count": "날개 개수",
  "fins.rootChord": "날개 뿌리 길이",
  "fins.tipChord": "날개 끝 길이",
  "fins.span": "날개 높이",
  "fins.sweep": "날개 후퇴",
  "fins.mass": "날개 한 장 무게",
  "motor.thrust": "모터 평균 추력",
  "motor.burnTime": "연소 시간",
  "motor.mass": "모터 전체 무게",
  "motor.propellant": "추진제 무게",
  dragCd: "항력 계수",
};

const RANGES = {
  "nose.length": [1, 100],
  "nose.mass": [0, 1000],
  "body.length": [1, 200],
  "body.diameter": [0.5, 30],
  "body.mass": [0, 5000],
  "fins.count": [0, 8],
  "fins.rootChord": [0.5, 50],
  "fins.tipChord": [0, 50],
  "fins.span": [0, 50],
  "fins.sweep": [0, 50],
  "fins.mass": [0, 500],
  "motor.thrust": [0.1, 500],
  "motor.burnTime": [0.1, 60],
  "motor.mass": [0.5, 5000],
  "motor.propellant": [0, 5000],
  dragCd: [0.05, 2],
};

export function cloneDesign(design) {
  return JSON.parse(JSON.stringify(design));
}

const num = (value, fallback) => {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
};

export function normalizeDesign(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const n = r.nose && typeof r.nose === "object" ? r.nose : {};
  const b = r.body && typeof r.body === "object" ? r.body : {};
  const f = r.fins && typeof r.fins === "object" ? r.fins : {};
  const m = r.motor && typeof r.motor === "object" ? r.motor : {};
  const shape = NOSE_SHAPES[n.shape] ? n.shape : DEFAULTS.nose.shape;
  return {
    name: typeof r.name === "string" && r.name.trim() ? r.name.trim().slice(0, 40) : DEFAULTS.name,
    nose: {
      shape,
      length: num(n.length, DEFAULTS.nose.length),
      mass: num(n.mass, DEFAULTS.nose.mass),
    },
    body: {
      length: num(b.length, DEFAULTS.body.length),
      diameter: num(b.diameter, DEFAULTS.body.diameter),
      mass: num(b.mass, DEFAULTS.body.mass),
    },
    fins: {
      count: Math.round(num(f.count, DEFAULTS.fins.count)),
      rootChord: num(f.rootChord, DEFAULTS.fins.rootChord),
      tipChord: num(f.tipChord, DEFAULTS.fins.tipChord),
      span: num(f.span, DEFAULTS.fins.span),
      sweep: num(f.sweep, DEFAULTS.fins.sweep),
      mass: num(f.mass, DEFAULTS.fins.mass),
    },
    motor: {
      thrust: num(m.thrust, DEFAULTS.motor.thrust),
      burnTime: num(m.burnTime, DEFAULTS.motor.burnTime),
      mass: num(m.mass, DEFAULTS.motor.mass),
      propellant: num(m.propellant, DEFAULTS.motor.propellant),
    },
    dragCd: num(r.dragCd, DEFAULTS.dragCd),
  };
}

export function validateDesign(design) {
  const d = design && typeof design === "object" ? design : {};
  const read = (path) =>
    path.split(".").reduce((node, key) => (node && typeof node === "object" ? node[key] : undefined), d);
  const errors = [];
  for (const field of FIELDS) {
    const value = read(field);
    const [min, max] = RANGES[field];
    if (typeof value !== "number" || !Number.isFinite(value)) {
      errors.push({ field, message: `${LABELS[field]}을(를) 숫자로 입력하세요.` });
    } else if (value < min || value > max) {
      errors.push({
        field,
        message: `${LABELS[field]}은(는) ${min}~${max} 범위로 입력하세요.`,
      });
    }
  }
  const count = read("fins.count");
  if (typeof count === "number" && Number.isFinite(count) && !Number.isInteger(count)) {
    errors.push({ field: "fins.count", message: "날개 개수는 정수로 입력하세요." });
  }
  const motorMass = read("motor.mass");
  const propellant = read("motor.propellant");
  if (
    typeof motorMass === "number" && Number.isFinite(motorMass) &&
    typeof propellant === "number" && Number.isFinite(propellant) &&
    propellant > motorMass
  ) {
    errors.push({
      field: "motor.propellant",
      message: "추진제 무게는 모터 전체 무게보다 클 수 없습니다.",
    });
  }
  const rootChord = read("fins.rootChord");
  const tipChord = read("fins.tipChord");
  if (
    typeof rootChord === "number" && Number.isFinite(rootChord) &&
    typeof tipChord === "number" && Number.isFinite(tipChord) &&
    rootChord > 0 && tipChord > rootChord * 2 + 0.001
  ) {
    errors.push({
      field: "fins.tipChord",
      message: "날개 끝 길이가 뿌리 길이의 두 배를 넘습니다. 도면을 확인하세요.",
    });
  }
  const shape = d.nose && d.nose.shape;
  if (shape !== undefined && shape !== null && !NOSE_SHAPES[shape]) {
    errors.push({ field: "nose.shape", message: "노즈 모양을 다시 선택하세요." });
  }
  return { ok: errors.length === 0, errors };
}

export function geometry(design) {
  const d = normalizeDesign(design);
  const shape = NOSE_SHAPES[d.nose.shape] || NOSE_SHAPES.ogive;
  const lengthCm = d.nose.length + d.body.length;
  const diameterCm = d.body.diameter;
  const noseCpCm = d.nose.length * shape.cpFactor;
  const noseArea = shape.areaFactor * diameterCm * d.nose.length;
  const cr = d.fins.rootChord;
  const ct = d.fins.tipChord;
  const span = d.fins.span;
  const sweep = d.fins.sweep;
  const sumChord = cr + ct;
  const finArea = (sumChord / 2) * span;
  const rootLeCm = lengthCm - cr;
  const finCpLocal = sumChord > 0
    ? (span * (cr + 2 * ct)) / (3 * sumChord) +
      (sumChord - (cr * ct) / sumChord) / 6
    : 0;
  const finCpCm = rootLeCm + finCpLocal;
  const finCgLocal = sumChord > 0
    ? (cr * cr + cr * ct + ct * ct + sweep * (cr + 2 * ct)) / (3 * sumChord)
    : 0;
  const finCgCm = rootLeCm + finCgLocal;
  const finTotalArea = d.fins.count * finArea;
  const totalArea = noseArea + finTotalArea;
  const cpCm = totalArea > 0
    ? (noseArea * noseCpCm + finTotalArea * finCpCm) / totalArea
    : noseCpCm;
  return {
    lengthCm,
    diameterCm,
    noseCpCm,
    noseArea,
    finArea,
    finTotalArea,
    finCpCm,
    finCgCm,
    rootLeCm,
    totalArea,
    cpCm,
  };
}

export function massProperties(design) {
  const d = normalizeDesign(design);
  const shape = NOSE_SHAPES[d.nose.shape] || NOSE_SHAPES.ogive;
  const geo = geometry(d);
  const noseCg = d.nose.length * shape.cgFactor;
  const bodyCg = d.nose.length + d.body.length / 2;
  const motorCg = Math.min(geo.lengthCm, Math.max(d.nose.length, geo.lengthCm - 1.5));
  const dryMassG =
    d.nose.mass + d.body.mass + d.fins.count * d.fins.mass;
  const launchMassG = dryMassG + d.motor.mass;
  const dryMoment =
    d.nose.mass * noseCg +
    d.body.mass * bodyCg +
    d.fins.count * d.fins.mass * geo.finCgCm;
  const totalMoment = dryMoment + d.motor.mass * motorCg;
  const cgCm = launchMassG > 0 ? totalMoment / launchMassG : 0;
  return {
    dryMassG,
    launchMassG,
    burnoutMassG: Math.max(0, launchMassG - d.motor.propellant),
    cgCm,
    noseCg,
    bodyCg,
    motorCg,
  };
}

export function stability(design) {
  const d = normalizeDesign(design);
  const geo = geometry(d);
  const mp = massProperties(d);
  const marginCm = geo.cpCm - mp.cgCm;
  const marginCalibers = geo.diameterCm > 0 ? marginCm / geo.diameterCm : 0;
  let status;
  let label;
  let message;
  if (d.fins.count === 0 || marginCalibers < 0.5) {
    status = "unstable";
    label = "불안정";
    message = "압력중심이 무게중심보다 충분히 뒤에 있지 않습니다. 날개를 키우거나 무게를 앞으로 옮기세요.";
  } else if (marginCalibers < 1) {
    status = "marginal";
    label = "다소 불안정";
    message = "안정 여유가 1구경보다 작습니다. 바람이 있으면 흔들릴 수 있습니다.";
  } else if (marginCalibers <= 2.5) {
    status = "stable";
    label = "안정";
    message = "일반적인 모형 로켓의 권장 안정 범위(1~2구경)에 들어 있습니다.";
  } else {
    status = "overstable";
    label = "과안정";
    message = "안정 여유가 매우 큽니다. 바람에 의해 위쪽으로 치우칠 수 있습니다.";
  }
  return {
    ...geo,
    ...mp,
    marginCm,
    marginCalibers,
    status,
    label,
    message,
    unstable: marginCalibers < 1,
  };
}

export function formatNumber(value, digits = 1) {
  if (!Number.isFinite(value)) return "–";
  const rounded = Number(value.toFixed(digits));
  return new Intl.NumberFormat("ko-KR", { maximumFractionDigits: digits }).format(rounded);
}

const RHO = 1.225;
const G = 9.81;

export function simulateFlight(design) {
  const d = normalizeDesign(design);
  const check = validateDesign(d);
  if (!check.ok) {
    return {
      ok: false,
      error: "입력값을 먼저 확인하세요.",
      series: [],
      warnings: [],
    };
  }
  const mp = massProperties(d);
  const areaM2 = Math.PI * Math.pow(d.body.diameter / 100 / 2, 2);
  const m0 = mp.launchMassG / 1000;
  const prop = Math.min(d.motor.propellant / 1000, m0);
  const burnoutMass = Math.max(m0 - prop, 0.0001);
  const mdot = d.motor.burnTime > 0 ? prop / d.motor.burnTime : 0;
  const dt = 0.01;
  let t = 0;
  let alt = 0;
  let vel = 0;
  let apogee = 0;
  let tApogee = 0;
  let vmax = 0;
  let flightTime = 0;
  let nextSample = 0.05;
  let iterations = 0;
  const series = [{ t: 0, altitude: 0, velocity: 0 }];

  while (t < 300 && iterations < 100000) {
    const burning = t < d.motor.burnTime;
    const mass = burning ? Math.max(m0 - mdot * t, burnoutMass) : burnoutMass;
    const thrust = burning ? d.motor.thrust : 0;
    const drag = 0.5 * RHO * d.dragCd * areaM2 * vel * Math.abs(vel);
    const accel = (thrust - drag) / Math.max(mass, 1e-9) - G;
    vel += accel * dt;
    alt += vel * dt;
    t += dt;
    iterations++;
    if (vel > vmax) vmax = vel;
    if (alt > apogee) {
      apogee = alt;
      tApogee = t;
    }
    if (t >= nextSample) {
      series.push({ t, altitude: Math.max(0, alt), velocity: vel });
      nextSample += 0.05;
    }
    if (t > 0.25 && alt <= 0 && vel < 0) {
      flightTime = t;
      series.push({ t, altitude: 0, velocity: vel });
      break;
    }
  }
  if (!flightTime) flightTime = t;

  const twr = m0 > 0 ? d.motor.thrust / (m0 * G) : 0;
  const warnings = [];
  if (twr < 1.1) {
    warnings.push("이륙 추력이 무게보다 작습니다. 모터 추력을 높이거나 로켓을 가볍게 만드세요.");
  } else if (twr < 1.5) {
    warnings.push("이륙 여유가 작습니다. 긴 발사대를 사용하세요.");
  }
  if (apogee < 5) {
    warnings.push("예상 고도가 5 m 미만입니다. 추력과 전체 무게를 다시 확인하세요.");
  }
  return {
    ok: true,
    apogeeM: apogee,
    maxVelocityMs: vmax,
    timeToApogeeS: tApogee,
    flightTimeS: flightTime,
    launchMassG: mp.launchMassG,
    burnoutMassG: burnoutMass * 1000,
    twr,
    warnings,
    series,
  };
}

export function finTemplatePoints(design) {
  const d = normalizeDesign(design);
  const cr = d.fins.rootChord;
  const ct = d.fins.tipChord;
  const span = d.fins.span;
  const sweep = d.fins.sweep;
  const margin = 9;
  const labelSpace = 14;
  const scale = 10;
  const widthMm = Math.max(cr, sweep + ct) * scale + margin * 2;
  const heightMm = span * scale + margin * 2 + labelSpace;
  const x0 = margin;
  const y0 = margin;
  return {
    widthMm,
    heightMm,
    rootChordMm: cr * scale,
    spanMm: span * scale,
    points: [
      [x0, y0],
      [x0 + cr * scale, y0],
      [x0 + (sweep + ct) * scale, y0 + span * scale],
      [x0 + sweep * scale, y0 + span * scale],
    ],
  };
}

const r1 = (value) => Math.round(value * 10) / 10;

export function finTemplateSvg(design) {
  const d = normalizeDesign(design);
  const tpl = finTemplatePoints(d);
  const path = tpl.points
    .map((p, i) => `${i === 0 ? "M" : "L"}${r1(p[0])} ${r1(p[1])}`)
    .join(" ") + " Z";
  const labelY = tpl.heightMm - 5;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${r1(tpl.widthMm)}mm" height="${r1(tpl.heightMm)}mm" viewBox="0 0 ${r1(tpl.widthMm)} ${r1(tpl.heightMm)}">`,
    `<title>날개 도면 1:1</title>`,
    `<rect x="0" y="0" width="${r1(tpl.widthMm)}" height="${r1(tpl.heightMm)}" fill="#ffffff"/>`,
    `<path d="${path}" fill="#f4b942" fill-opacity="0.35" stroke="#1f2933" stroke-width="0.8"/>`,
    `<text x="${r1(tpl.widthMm / 2)}" y="${r1(labelY)}" text-anchor="middle" font-family="sans-serif" font-size="4" fill="#1f2933">날개 1장 · 1:1 · 단위 mm</text>`,
    `<text x="${r1(tpl.widthMm / 2)}" y="${r1(tpl.heightMm - 0.8)}" text-anchor="middle" font-family="sans-serif" font-size="3" fill="#52606d">뿌리 ${r1(tpl.rootChordMm)} / 높이 ${r1(tpl.spanMm)}</text>`,
    `</svg>`,
  ].join("");
}
