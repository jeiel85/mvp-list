import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzePlan,
  colorForIndex,
  formatIpv4,
  hostInfo,
  parseCidr,
  parseIpv4,
  prefixSize,
  suggestPrefix,
  validateAllocation,
} from "./logic.js";

test("IPv4 parsing and formatting round-trip", () => {
  assert.equal(parseIpv4("0.0.0.0"), 0);
  assert.equal(parseIpv4("255.255.255.255"), 4294967295);
  assert.equal(parseIpv4("192.168.10.4"), 3232238084);
  assert.equal(formatIpv4(3232238084), "192.168.10.4");
  assert.equal(formatIpv4(0), "0.0.0.0");
  assert.equal(formatIpv4(4294967295), "255.255.255.255");
});

test("IPv4 parsing rejects malformed addresses", () => {
  for (const bad of ["192.168.1", "192.168.1.256", "192.168.1.-1", "192.168.01.1", "a.b.c.d", "", "  ", null, 12]) {
    assert.equal(parseIpv4(bad), null, String(bad));
  }
});

test("CIDR parsing normalizes host bits", () => {
  const result = parseCidr("192.168.1.5/24");
  assert.equal(result.ok, true);
  assert.equal(result.network, parseIpv4("192.168.1.0"));
  assert.equal(result.broadcast, parseIpv4("192.168.1.255"));
  assert.equal(result.size, 256);
  assert.equal(result.cidr, "192.168.1.0/24");
  assert.equal(result.normalized, true);
});

test("CIDR parsing supports a whole-space /0 parent", () => {
  const result = parseCidr("0.0.0.0/0");
  assert.equal(result.ok, true);
  assert.equal(result.size, 4294967296);
  assert.equal(result.broadcast, 4294967295);
});

test("CIDR parsing reports helpful errors", () => {
  assert.equal(parseCidr("192.168.1.0").ok, false);
  assert.match(parseCidr("192.168.1.0").error, /CIDR 형식/);
  assert.match(parseCidr("192.168.1.256/24").error, /IPv4/);
  assert.match(parseCidr("192.168.1.0/33").error, /프리픽스/);
  assert.match(parseCidr("").error, /입력/);
});

test("prefix sizes and host counts", () => {
  assert.equal(prefixSize(24), 256);
  assert.equal(prefixSize(16), 65536);
  assert.deepEqual(hostInfo(24), { total: 256, usable: 254, note: "" });
  assert.equal(hostInfo(31).usable, 2);
  assert.match(hostInfo(31).note, /점대점/);
  assert.equal(hostInfo(32).usable, 1);
  assert.equal(suggestPrefix(16), 24);
  assert.equal(suggestPrefix(28), 28);
});

const parent = parseCidr("192.168.0.0/16");

test("valid allocation is normalized", () => {
  const result = validateAllocation({
    parent,
    name: "  관리망 ",
    ip: "192.168.10.0",
    prefix: "24",
    allocations: [],
  });
  assert.equal(result.ok, true);
  assert.equal(result.allocation.name, "관리망");
  assert.equal(result.allocation.cidr, "192.168.10.0/24");
  assert.equal(result.allocation.size, 256);
});

test("allocation validation catches bad names and duplicates", () => {
  const empty = validateAllocation({ parent, name: " ", ip: "192.168.10.0", prefix: 24 });
  assert.equal(empty.ok, false);
  assert.match(empty.errors.name, /이름/);

  const long = validateAllocation({ parent, name: "가".repeat(41), ip: "192.168.10.0", prefix: 24 });
  assert.match(long.errors.name, /40자/);

  const duplicate = validateAllocation({
    parent,
    name: "관리망",
    ip: "192.168.20.0",
    prefix: 24,
    allocations: [{ id: "x", name: "관리망", start: parseIpv4("192.168.10.0"), prefix: 24 }],
  });
  assert.match(duplicate.errors.name, /같은 이름/);
});

test("allocation validation catches misalignment, range and prefix problems", () => {
  const misaligned = validateAllocation({ parent, name: "A", ip: "192.168.10.5", prefix: 24 });
  assert.match(misaligned.errors.ip, /192\.168\.10\.0/);

  const outside = validateAllocation({ parent, name: "B", ip: "192.169.0.0", prefix: 24 });
  assert.match(outside.errors.ip, /상위 대역/);

  const tooSmall = validateAllocation({ parent, name: "C", ip: "192.168.0.0", prefix: 12 });
  assert.match(tooSmall.errors.prefix, /16/);

  const tooBig = validateAllocation({ parent, name: "D", ip: "192.168.0.0", prefix: 33 });
  assert.match(tooBig.errors.prefix, /32/);

  const badIp = validateAllocation({ parent, name: "E", ip: "not-an-ip", prefix: 24 });
  assert.match(badIp.errors.ip, /IPv4/);
});

test("analyzePlan finds overlaps and out-of-range subnets", () => {
  const allocations = [
    { id: "a", name: "관리망", start: parseIpv4("192.168.10.0"), prefix: 24 },
    { id: "b", name: "백업", start: parseIpv4("192.168.10.128"), prefix: 25 },
    { id: "c", name: "옆동네", start: parseIpv4("10.0.0.0"), prefix: 8 },
  ];
  const analysis = analyzePlan(parent, allocations);
  assert.equal(analysis.items.length, 3);
  assert.equal(analysis.overlaps.length, 1);
  assert.deepEqual([...analysis.overlaps[0].ids].sort(), ["a", "b"]);
  assert.equal(analysis.outOfRange.length, 1);
  assert.equal(analysis.outOfRange[0].id, "c");
  assert.equal(analysis.warnings.length, 2);
  assert.equal(analysis.hasConflicts, true);
  assert.equal(analysis.conflictIds.length, 3);
  assert.equal(analysis.items[0].usable, 254);
});

test("adjacent subnets do not overlap", () => {
  const analysis = analyzePlan(parent, [
    { id: "a", name: "아래", start: parseIpv4("192.168.10.0"), prefix: 25 },
    { id: "b", name: "위", start: parseIpv4("192.168.10.128"), prefix: 25 },
  ]);
  assert.equal(analysis.overlaps.length, 0);
  assert.equal(analysis.hasConflicts, false);
});

test("palette cycles deterministically", () => {
  assert.equal(colorForIndex(0), colorForIndex(8));
  assert.notEqual(colorForIndex(0).hex, colorForIndex(1).hex);
});
