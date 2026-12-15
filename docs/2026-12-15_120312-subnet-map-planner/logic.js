// Pure logic for the subnet map planner. No DOM, no storage, no network.

export const MAX_ADDRESS = 4294967295;
export const MAX_ALLOCATIONS = 120;

export const PALETTE = [
  { name: "청록", hex: "#2dd4bf" },
  { name: "주황", hex: "#fb923c" },
  { name: "보라", hex: "#a78bfa" },
  { name: "라임", hex: "#a3e635" },
  { name: "분홍", hex: "#f472b6" },
  { name: "하늘", hex: "#38bdf8" },
  { name: "노랑", hex: "#facc15" },
  { name: "인디고", hex: "#818cf8" },
];

export function colorForIndex(index) {
  const i = Number.isInteger(index) && index >= 0 ? index : 0;
  return PALETTE[i % PALETTE.length];
}

export function parseIpv4(value) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text) return null;
  const parts = text.split(".");
  if (parts.length !== 4) return null;
  let result = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    if (part.length > 1 && part[0] === "0") return null;
    const octet = Number(part);
    if (octet > 255) return null;
    result = result * 256 + octet;
  }
  return result;
}

export function formatIpv4(number) {
  if (!Number.isInteger(number) || number < 0 || number > MAX_ADDRESS) {
    throw new RangeError("IPv4 범위를 벗어난 값입니다.");
  }
  const a = Math.floor(number / 16777216);
  const b = Math.floor(number / 65536) % 256;
  const c = Math.floor(number / 256) % 256;
  const d = number % 256;
  return `${a}.${b}.${c}.${d}`;
}

export function prefixSize(prefix) {
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
    throw new RangeError("프리픽스는 0에서 32 사이여야 합니다.");
  }
  return 2 ** (32 - prefix);
}

export function cidrOf(network, prefix) {
  return `${formatIpv4(network)}/${prefix}`;
}

export function parseCidr(value) {
  if (typeof value !== "string" || !value.trim()) {
    return { ok: false, error: "CIDR을 입력하세요. 예: 192.168.0.0/16" };
  }
  const match = /^(.+?)\s*\/\s*(\d{1,2})$/.exec(value.trim());
  if (!match) {
    return { ok: false, error: "CIDR 형식이 아닙니다. 예: 192.168.0.0/16" };
  }
  const address = parseIpv4(match[1]);
  if (address === null) {
    return { ok: false, error: "IPv4 주소가 올바르지 않습니다. 각 자리는 0~255입니다." };
  }
  const prefix = Number(match[2]);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
    return { ok: false, error: "프리픽스는 0에서 32 사이여야 합니다." };
  }
  const size = prefixSize(prefix);
  const network = address - (address % size);
  const broadcast = network + size - 1;
  return {
    ok: true,
    input: value.trim(),
    network,
    prefix,
    broadcast,
    size,
    cidr: cidrOf(network, prefix),
    normalized: address !== network,
  };
}

export function hostInfo(prefix) {
  if (prefix === 32) return { total: 1, usable: 1, note: "단일 호스트(/32)" };
  if (prefix === 31) return { total: 2, usable: 2, note: "점대점 링크(/31)" };
  const total = prefixSize(prefix);
  return { total, usable: total - 2, note: "" };
}

export function suggestPrefix(parentPrefix) {
  if (!Number.isInteger(parentPrefix) || parentPrefix < 0 || parentPrefix > 32) {
    return 24;
  }
  return Math.max(parentPrefix, Math.min(32, 24));
}

export function validateAllocation({ parent, name, ip, prefix, allocations = [] }) {
  const errors = {};
  const trimmed = typeof name === "string" ? name.trim() : "";
  if (!trimmed) {
    errors.name = "서브넷 이름을 입력하세요.";
  } else if (trimmed.length > 40) {
    errors.name = "이름은 40자 이하로 입력하세요.";
  } else if (
    allocations.some((item) => item.name.trim().toLowerCase() === trimmed.toLowerCase())
  ) {
    errors.name = "같은 이름의 서브넷이 이미 있습니다.";
  }

  const address = parseIpv4(ip);
  const prefixNumber = Number(prefix);
  const prefixValid =
    Number.isInteger(prefixNumber) && prefixNumber >= parent.prefix && prefixNumber <= 32;

  if (!prefixValid) {
    errors.prefix = `프리픽스는 /${parent.prefix}부터 /32 사이여야 합니다.`;
  }
  if (address === null) {
    errors.ip = "올바른 IPv4 주소를 입력하세요. 예: 192.168.10.0";
  }

  if (address !== null && prefixValid) {
    const size = prefixSize(prefixNumber);
    const network = address - (address % size);
    if (network !== address) {
      errors.ip = `/${prefixNumber}의 시작 주소는 ${formatIpv4(network)}입니다. 이 주소로 맞춰 주세요.`;
    } else if (address < parent.network || network + size - 1 > parent.broadcast) {
      errors.ip = `상위 대역 ${parent.cidr} 안에 들어오지 않습니다.`;
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const size = prefixSize(prefixNumber);
  return {
    ok: true,
    errors: {},
    allocation: {
      name: trimmed,
      start: address,
      prefix: prefixNumber,
      size,
      cidr: cidrOf(address, prefixNumber),
    },
  };
}

export function analyzePlan(parent, allocations = []) {
  const items = allocations.map((allocation, index) => {
    const size = prefixSize(allocation.prefix);
    const end = allocation.start + size - 1;
    const hosts = hostInfo(allocation.prefix);
    return {
      ...allocation,
      index,
      size,
      end,
      cidr: cidrOf(allocation.start, allocation.prefix),
      usable: hosts.usable,
      hostNote: hosts.note,
      outOfRange: allocation.start < parent.network || end > parent.broadcast,
      overlappingIds: [],
    };
  });

  const overlaps = [];
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      const a = items[i];
      const b = items[j];
      if (Math.max(a.start, b.start) <= Math.min(a.end, b.end)) {
        a.overlappingIds.push(b.id);
        b.overlappingIds.push(a.id);
        overlaps.push({
          aId: a.id,
          bId: b.id,
          ids: [a.id, b.id],
          message: `«${a.name}» ${a.cidr} 와 «${b.name}» ${b.cidr} 가 겹칩니다.`,
        });
      }
    }
  }

  const outOfRange = items.filter((item) => item.outOfRange);
  const warnings = [
    ...overlaps.map((overlap) => ({ type: "overlap", ids: overlap.ids, message: overlap.message })),
    ...outOfRange.map((item) => ({
      type: "outside",
      ids: [item.id],
      message: `«${item.name}» ${item.cidr} 가 상위 대역 ${parent.cidr} 밖으로 나갑니다.`,
    })),
  ];
  const conflictIds = [...new Set(warnings.flatMap((warning) => warning.ids))];

  return {
    items,
    overlaps,
    outOfRange,
    warnings,
    conflictIds,
    hasConflicts: warnings.length > 0,
  };
}
