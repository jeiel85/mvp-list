export const MATERIALS = {
  PLA: { label: "PLA", density: 1.24, pricePerKg: 25000 },
  PETG: { label: "PETG", density: 1.27, pricePerKg: 32000 },
  ABS: { label: "ABS", density: 1.04, pricePerKg: 28000 },
  TPU: { label: "TPU", density: 1.21, pricePerKg: 45000 },
  ASA: { label: "ASA", density: 1.07, pricePerKg: 35000 }
};

const NUMBER_FIELDS = [
  { key: "nozzle", label: "노즐 지름", min: 0.1, max: 2, integer: false },
  { key: "layerHeight", label: "레이어 높이", min: 0.04, max: 1.2, integer: false },
  { key: "walls", label: "벽 수", min: 1, max: 10, integer: true },
  { key: "infill", label: "채움률", min: 0, max: 100, integer: false },
  { key: "speed", label: "출력 속도", min: 5, max: 300, integer: false },
  { key: "filamentDiameter", label: "필라멘트 지름", min: 1, max: 4, integer: false },
  { key: "pricePerKg", label: "필라멘트 단가", min: 0, max: 10000000, integer: false },
  { key: "machineHourly", label: "장비 시간당 요금", min: 0, max: 1000000, integer: false },
  { key: "wastePercent", label: "손실 보정", min: 0, max: 100, integer: false },
  { key: "quantity", label: "수량", min: 1, max: 1000, integer: true },
  { key: "marginPercent", label: "마진율", min: 0, max: 500, integer: false }
];

export const DEFAULT_SETTINGS = {
  material: "PLA",
  nozzle: 0.4,
  layerHeight: 0.2,
  walls: 2,
  infill: 20,
  speed: 60,
  filamentDiameter: 1.75,
  pricePerKg: 25000,
  machineHourly: 1500,
  wastePercent: 5,
  quantity: 1,
  marginPercent: 30
};

export function parseSTL(input) {
  if (typeof input === "string") {
    return { vertices: parseAsciiSTL(input), format: "ascii" };
  }
  if (!(input instanceof ArrayBuffer) && !ArrayBuffer.isView(input)) {
    throw new Error("STL 데이터 형식을 읽을 수 없습니다.");
  }
  const bytes = input instanceof ArrayBuffer
    ? new Uint8Array(input)
    : new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  if (bytes.length >= 84) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = view.getUint32(80, true);
    if (count > 0 && 84 + count * 50 === bytes.length) {
      return { vertices: parseBinarySTL(bytes), format: "binary" };
    }
  }
  let text = "";
  try {
    text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  } catch {
    text = "";
  }
  if (/facet\s+normal/i.test(text) && /vertex\s+/i.test(text)) {
    return { vertices: parseAsciiSTL(text), format: "ascii" };
  }
  throw new Error("STL 파일이 아니거나 손상되었습니다. ASCII 또는 바이너리 STL을 넣어 주세요.");
}

export function parseAsciiSTL(text) {
  const values = [];
  const re = /vertex\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)/gi;
  let match;
  while ((match = re.exec(text)) !== null) {
    values.push(Number(match[1]), Number(match[2]), Number(match[3]));
  }
  if (values.length === 0) {
    throw new Error("ASCII STL에서 정점을 찾지 못했습니다.");
  }
  if (values.length % 9 !== 0) {
    throw new Error("삼각형 정점 수가 맞지 않아 STL을 읽을 수 없습니다.");
  }
  const vertices = new Float32Array(values);
  if (!hasFiniteValues(vertices)) {
    throw new Error("STL에 숫자가 아닌 좌표가 있습니다.");
  }
  return vertices;
}

export function parseBinarySTL(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint32(80, true);
  if (count === 0) throw new Error("바이너리 STL에 삼각형이 없습니다.");
  const vertices = new Float32Array(count * 9);
  let offset = 84;
  for (let i = 0; i < count; i += 1) {
    offset += 12;
    for (let j = 0; j < 9; j += 1) {
      vertices[i * 9 + j] = view.getFloat32(offset, true);
      offset += 4;
    }
    offset += 2;
  }
  if (!hasFiniteValues(vertices)) {
    throw new Error("STL에 숫자가 아닌 좌표가 있습니다.");
  }
  return vertices;
}

function hasFiniteValues(array) {
  for (let i = 0; i < array.length; i += 1) {
    if (!Number.isFinite(array[i])) return false;
  }
  return true;
}

export function computeGeometry(vertices) {
  const triangleCount = Math.floor(vertices.length / 9);
  if (triangleCount === 0) throw new Error("모델에 삼각형이 없습니다.");
  let volume6 = 0;
  let area = 0;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < triangleCount; i += 1) {
    const o = i * 9;
    const ax = vertices[o], ay = vertices[o + 1], az = vertices[o + 2];
    const bx = vertices[o + 3], by = vertices[o + 4], bz = vertices[o + 5];
    const cx = vertices[o + 6], cy = vertices[o + 7], cz = vertices[o + 8];
    volume6 += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    area += 0.5 * Math.hypot(nx, ny, nz);
    for (const [x, y, z] of [[ax, ay, az], [bx, by, bz], [cx, cy, cz]]) {
      if (x < min[0]) min[0] = x;
      if (y < min[1]) min[1] = y;
      if (z < min[2]) min[2] = z;
      if (x > max[0]) max[0] = x;
      if (y > max[1]) max[1] = y;
      if (z > max[2]) max[2] = z;
    }
  }
  const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  return {
    triangleCount,
    volume: Math.abs(volume6) / 6,
    surfaceArea: area,
    bbox: { min, max, size },
    center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2]
  };
}

export function validateSettings(raw) {
  const values = {};
  const errors = {};
  const materialKey = raw && raw.material in MATERIALS ? raw.material : "PLA";
  if (!raw || !(raw.material in MATERIALS)) {
    errors.material = "재료를 선택해 주세요.";
  }
  values.material = materialKey;
  for (const field of NUMBER_FIELDS) {
    const input = raw ? raw[field.key] : undefined;
    const num = typeof input === "number" ? input : Number(input);
    if (input === "" || input === null || input === undefined || !Number.isFinite(num)) {
      errors[field.key] = `${field.label}을(를) 숫자로 입력해 주세요.`;
      values[field.key] = DEFAULT_SETTINGS[field.key];
      continue;
    }
    if (field.integer && !Number.isInteger(num)) {
      errors[field.key] = `${field.label}은(는) 정수로 입력해 주세요.`;
    } else if (num < field.min || num > field.max) {
      errors[field.key] = `${field.label}은(는) ${field.min}~${field.max} 사이여야 합니다.`;
    }
    values[field.key] = num;
  }
  if (!errors.layerHeight && !errors.nozzle && values.layerHeight > values.nozzle) {
    errors.layerHeight = "레이어 높이는 노즐 지름보다 클 수 없습니다.";
  }
  if (Number.isFinite(values.walls) && !errors.walls && values.walls < 1) {
    errors.walls = "벽 수는 1 이상이어야 합니다.";
  }
  values.materialInfo = MATERIALS[values.material];
  return { ok: Object.keys(errors).length === 0, values, errors };
}

export function estimatePrint(geometry, settings) {
  if (!geometry || !(geometry.volume > 0)) return null;
  const s = settings;
  const layerCount = Math.max(1, Math.ceil(geometry.bbox.size[2] / s.layerHeight));
  const shellVolume = Math.min(geometry.volume, geometry.surfaceArea * s.nozzle * s.walls);
  const infillVolume = Math.max(0, geometry.volume - shellVolume) * (s.infill / 100);
  const materialVolume = shellVolume + infillVolume;
  const effectiveVolume = materialVolume * (1 + s.wastePercent / 100);
  const filamentMm = effectiveVolume / (Math.PI * Math.pow(s.filamentDiameter / 2, 2));
  const weightG = (effectiveVolume / 1000) * s.materialInfo.density;
  const flow = s.nozzle * s.layerHeight * s.speed;
  const seconds = effectiveVolume / flow + layerCount * 4 + 90;
  const hours = seconds / 3600;
  const materialCost = (weightG / 1000) * s.pricePerKg;
  const machineCost = hours * s.machineHourly;
  const cost = materialCost + machineCost;
  const unitPrice = cost * (1 + s.marginPercent / 100);
  return {
    layerCount,
    shellVolume,
    infillVolume,
    materialVolume,
    effectiveVolume,
    filamentMm,
    filamentM: filamentMm / 1000,
    weightG,
    seconds,
    hours,
    materialCost,
    machineCost,
    cost,
    unitPrice,
    totalPrice: unitPrice * s.quantity
  };
}

export function makeSampleSTL(w = 30, h = 30, d = 30) {
  const p = [
    [0, 0, 0], [w, 0, 0], [w, h, 0], [0, h, 0],
    [0, 0, d], [w, 0, d], [w, h, d], [0, h, d]
  ];
  const faces = [
    [0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7],
    [0, 1, 5], [0, 5, 4], [3, 7, 6], [3, 6, 2],
    [0, 4, 7], [0, 7, 3], [1, 2, 6], [1, 6, 5]
  ];
  const rows = ["solid sample_cube"];
  for (const face of faces) {
    rows.push("  facet normal 0 0 0", "    outer loop");
    for (const index of face) rows.push(`      vertex ${p[index].join(" ")}`);
    rows.push("    endloop", "  endfacet");
  }
  rows.push("endsolid sample_cube");
  return rows.join("\n");
}

const krw = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 1 });
const twoDecimal = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 2 });

export function formatKRW(value) {
  return Number.isFinite(value) ? `${krw.format(Math.round(value))}원` : "-";
}

export function formatNum(value, digits = 1) {
  if (!Number.isFinite(value)) return "-";
  if (digits >= 2) return twoDecimal.format(value);
  return oneDecimal.format(value);
}

export function buildQuoteSummary({ geometry, estimate, settings, customer, project, date }) {
  const material = settings.materialInfo.label;
  return {
    title: "3D 프린팅 견적서",
    customer: customer || "고객 미지정",
    project: project || "이름 없는 프로젝트",
    date: date || new Date().toISOString().slice(0, 10),
    specs: [
      ["재료", material],
      ["크기", geometry.bbox.size.map((v) => formatNum(v, 1)).join(" × ") + " mm"],
      ["부피", formatNum(geometry.volume / 1000, 1) + " cm³"],
      ["삼각형", geometry.triangleCount.toLocaleString("ko-KR") + "개"],
      ["필라멘트", formatNum(estimate.filamentM, 2) + " m"],
      ["무게", formatNum(estimate.weightG, 1) + " g"],
      ["출력 시간", formatDuration(estimate.seconds)]
    ],
    priceLines: [
      ["재료비", formatKRW(estimate.materialCost)],
      ["장비비", formatKRW(estimate.machineCost)],
      [`마진 ${formatNum(settings.marginPercent, 1)}%`, formatKRW(estimate.unitPrice - estimate.cost)],
      ["수량", `${settings.quantity}개`]
    ],
    total: formatKRW(estimate.totalPrice)
  };
}

export function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "-";
  const totalMinutes = Math.round(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours <= 0) return `${minutes}분`;
  return `${hours}시간 ${minutes}분`;
}
