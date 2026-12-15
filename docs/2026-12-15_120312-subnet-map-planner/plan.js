// Grid building, plan serialization and starter plans.
import {
  MAX_ADDRESS,
  MAX_ALLOCATIONS,
  analyzePlan,
  cidrOf,
  formatIpv4,
  parseCidr,
  prefixSize,
} from "./logic.js";

// Kept separate from logic.js so the grid maths stays easy to test.
export function maxDepth(parentPrefix) {
  return Math.min(8, Math.max(0, 32 - parentPrefix));
}

export function defaultDepth(parentPrefix) {
  return Math.min(4, maxDepth(parentPrefix));
}

export function columnsFor(count) {
  if (count <= 1) return 1;
  if (count <= 4) return count;
  if (count <= 16) return 4;
  if (count <= 64) return 8;
  return 16;
}

export function cellLabel(network, parentPrefix, cellPrefix) {
  const octets = [
    Math.floor(network / 16777216),
    Math.floor(network / 65536) % 256,
    Math.floor(network / 256) % 256,
    network % 256,
  ];
  const start = Math.min(3, Math.floor(parentPrefix / 8));
  const end = Math.min(3, Math.max(start, Math.floor((Math.max(cellPrefix, parentPrefix) - 1) / 8)));
  return octets.slice(start, end + 1).join(".");
}

export function buildGrid(parent, depth, allocations = [], conflictIds = []) {
  const max = maxDepth(parent.prefix);
  const requested = Number.isInteger(depth) ? depth : defaultDepth(parent.prefix);
  const resolvedDepth = Math.max(0, Math.min(requested, max));
  const cellPrefix = parent.prefix + resolvedDepth;
  const count = 2 ** resolvedDepth;
  const cellSize = prefixSize(cellPrefix);
  const conflictSet = new Set(conflictIds);
  const cells = [];

  for (let index = 0; index < count; index += 1) {
    const network = parent.network + index * cellSize;
    const covers = [];
    allocations.forEach((allocation, allocationIndex) => {
      if (!Number.isInteger(allocation.start) || !Number.isInteger(allocation.prefix)) return;
      const end = allocation.start + prefixSize(allocation.prefix) - 1;
      const low = Math.max(network, allocation.start);
      const high = Math.min(network + cellSize - 1, end);
      if (low <= high) {
        covers.push({
          id: allocation.id,
          name: allocation.name,
          index: allocationIndex,
          ratio: (high - low + 1) / cellSize,
        });
      }
    });
    covers.sort((a, b) => b.ratio - a.ratio);
    cells.push({
      index,
      network,
      cidr: cidrOf(network, cellPrefix),
      label: cellLabel(network, parent.prefix, cellPrefix),
      covers,
      conflict: covers.length > 1 || covers.some((cover) => conflictSet.has(cover.id)),
    });
  }

  return {
    depth: resolvedDepth,
    cellPrefix,
    count,
    cols: columnsFor(count),
    maxDepth: max,
    cells,
  };
}

export function planToJson(plan) {
  const parent = parseCidr(plan.parent);
  if (!parent.ok) throw new Error(parent.error);
  const analysis = analyzePlan(parent, plan.allocations);
  return {
    app: "서브넷 지도판",
    version: 1,
    title: plan.title,
    parent: parent.cidr,
    summary: {
      subnetCount: analysis.items.length,
      warningCount: analysis.warnings.length,
      hostTotal: analysis.items.reduce((sum, item) => sum + item.usable, 0),
    },
    allocations: analysis.items.map((item) => ({
      name: item.name,
      cidr: item.cidr,
      start: formatIpv4(item.start),
      end: formatIpv4(item.end),
      prefixLength: item.prefix,
      usableHosts: item.usable,
      hostNote: item.hostNote || undefined,
      status: item.outOfRange
        ? "out-of-range"
        : item.overlappingIds.length > 0
          ? "overlap"
          : "ok",
    })),
  };
}

export function planToText(plan) {
  const parent = parseCidr(plan.parent);
  if (!parent.ok) throw new Error(parent.error);
  const analysis = analyzePlan(parent, plan.allocations);
  const lines = [
    "서브넷 지도판 · 계획 주소 표",
    `계획 이름: ${plan.title || "제목 없음"}`,
    `상위 대역: ${parent.cidr}`,
    `서브넷: ${analysis.items.length}개 · 경고: ${analysis.warnings.length}건`,
    "",
  ];

  if (analysis.items.length === 0) {
    lines.push("아직 배치된 서브넷이 없습니다.");
  } else {
    lines.push("이름 | CIDR | 시작 주소 | 끝 주소 | 사용 가능");
    lines.push("-".repeat(72));
    for (const item of analysis.items) {
      const status = item.outOfRange
        ? " (범위 밖)"
        : item.overlappingIds.length > 0
          ? " (겹침)"
          : "";
      const hosts = item.hostNote ? `${item.usable} (${item.hostNote})` : String(item.usable);
      lines.push(
        `${item.name}${status} | ${item.cidr} | ${formatIpv4(item.start)} | ${formatIpv4(item.end)} | ${hosts}`,
      );
    }
  }

  if (analysis.warnings.length > 0) {
    lines.push("", "[경고]");
    for (const warning of analysis.warnings) lines.push(`- ${warning.message}`);
  }

  lines.push(
    "",
    "참고: /31은 점대점 링크로 2개, /32는 단일 호스트로 1개를 사용합니다.",
  );
  return lines.join("\n");
}

export function parsePlan(raw) {
  let data = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch {
      return { ok: false, error: "저장된 계획을 읽을 수 없습니다. JSON 형식이 아닙니다." };
    }
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, error: "계획 데이터가 올바르지 않습니다." };
  }

  const parent = parseCidr(typeof data.parent === "string" ? data.parent : "");
  if (!parent.ok) return { ok: false, error: `상위 대역: ${parent.error}` };

  const title =
    typeof data.title === "string" && data.title.trim()
      ? data.title.trim().slice(0, 40)
      : "내 네트워크";

  if (data.allocations !== undefined && !Array.isArray(data.allocations)) {
    return { ok: false, error: "서브넷 목록이 올바르지 않습니다." };
  }
  const list = data.allocations || [];
  if (list.length > MAX_ALLOCATIONS) {
    return { ok: false, error: `서브넷은 ${MAX_ALLOCATIONS}개까지 저장할 수 있습니다.` };
  }

  const allocations = [];
  const usedIds = new Set();
  for (let index = 0; index < list.length; index += 1) {
    const item = list[index];
    if (!item || typeof item !== "object") {
      return { ok: false, error: `${index + 1}번째 서브넷이 올바르지 않습니다.` };
    }
    const name = typeof item.name === "string" ? item.name.trim() : "";
    if (!name || name.length > 40) {
      return { ok: false, error: `${index + 1}번째 서브넷의 이름을 확인하세요.` };
    }

    const parsedCidr = typeof item.cidr === "string" ? parseCidr(item.cidr) : null;
    const start = Number.isInteger(item.start) ? item.start : parsedCidr?.ok ? parsedCidr.network : null;
    const prefix = Number.isInteger(item.prefix)
      ? item.prefix
      : parsedCidr?.ok
        ? parsedCidr.prefix
        : null;
    if (start === null || start < 0 || start > MAX_ADDRESS) {
      return { ok: false, error: `${index + 1}번째 서브넷의 시작 주소가 올바르지 않습니다.` };
    }
    if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
      return { ok: false, error: `${index + 1}번째 서브넷의 프리픽스가 올바르지 않습니다.` };
    }
    if (start % prefixSize(prefix) !== 0) {
      return { ok: false, error: `${index + 1}번째 서브넷이 프리픽스 경계에 맞지 않습니다.` };
    }
    let id = typeof item.id === "string" && item.id && !usedIds.has(item.id) ? item.id : null;
    if (!id) id = `restored-${index + 1}`;
    while (usedIds.has(id)) id = `${id}-x`;
    usedIds.add(id);
    allocations.push({ id, name, start, prefix });
  }

  const max = maxDepth(parent.prefix);
  let depth = Number.isInteger(data.depth) ? data.depth : defaultDepth(parent.prefix);
  depth = Math.max(0, Math.min(depth, max));

  return {
    ok: true,
    plan: { title, parent: parent.cidr, allocations, depth },
  };
}

export function exportFileName(title, extension) {
  const base = String(title || "")
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 50);
  return `${base || "subnet-plan"}.${extension}`;
}

export function examplePlan() {
  const parsed = parsePlan({
    title: "홈랩 기본 계획",
    parent: "192.168.0.0/20",
    depth: 4,
    allocations: [
      { id: "ex-admin", name: "관리망", cidr: "192.168.0.0/24" },
      { id: "ex-proxmox", name: "Proxmox", cidr: "192.168.1.0/24" },
      { id: "ex-docker", name: "도커·컨테이너", cidr: "192.168.2.0/23" },
      { id: "ex-iot", name: "IoT VLAN", cidr: "192.168.4.0/24" },
      { id: "ex-guest", name: "게스트 Wi-Fi", cidr: "192.168.5.0/24" },
      { id: "ex-nas", name: "NAS 백업", cidr: "192.168.6.0/26" },
    ],
  });
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.plan;
}
