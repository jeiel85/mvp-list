import test from "node:test";
import assert from "node:assert/strict";
import { parseCidr, parseIpv4 } from "./logic.js";
import {
  buildGrid,
  cellLabel,
  columnsFor,
  defaultDepth,
  examplePlan,
  exportFileName,
  maxDepth,
  parsePlan,
  planToJson,
  planToText,
} from "./plan.js";

const parent16 = parseCidr("192.168.0.0/16");

test("depth and column helpers", () => {
  assert.equal(maxDepth(16), 8);
  assert.equal(maxDepth(28), 4);
  assert.equal(defaultDepth(16), 4);
  assert.equal(defaultDepth(30), 2);
  assert.equal(columnsFor(1), 1);
  assert.equal(columnsFor(4), 4);
  assert.equal(columnsFor(16), 4);
  assert.equal(columnsFor(64), 8);
  assert.equal(columnsFor(256), 16);
});

test("cell labels show only the octets that change", () => {
  assert.equal(cellLabel(parseIpv4("192.168.10.0"), 16, 24), "10");
  assert.equal(cellLabel(parseIpv4("192.168.16.0"), 16, 20), "16");
  assert.equal(cellLabel(parseIpv4("10.16.0.0"), 12, 20), "16.0");
  assert.equal(cellLabel(parseIpv4("10.0.0.0"), 8, 16), "0");
});

test("buildGrid lays out the parent range and clips coverages", () => {
  const allocations = [
    { id: "a", name: "관리망", start: parseIpv4("192.168.10.0"), prefix: 24 },
  ];
  const grid = buildGrid(parent16, 8, allocations);
  assert.equal(grid.depth, 8);
  assert.equal(grid.cellPrefix, 24);
  assert.equal(grid.count, 256);
  assert.equal(grid.cols, 16);
  const cell = grid.cells.find((item) => item.network === parseIpv4("192.168.10.0"));
  assert.equal(cell.label, "10");
  assert.equal(cell.cidr, "192.168.10.0/24");
  assert.equal(cell.covers.length, 1);
  assert.equal(cell.covers[0].ratio, 1);
  assert.equal(cell.conflict, false);
});

test("buildGrid marks partial coverage and conflicts", () => {
  const allocations = [
    { id: "a", name: "A", start: parseIpv4("192.168.10.0"), prefix: 24 },
    { id: "b", name: "B", start: parseIpv4("192.168.10.128"), prefix: 25 },
  ];
  const grid = buildGrid(parent16, 7, allocations, ["a"]);
  const cell = grid.cells.find((item) => item.network === parseIpv4("192.168.10.0"));
  assert.equal(grid.cellPrefix, 23);
  assert.equal(cell.covers.length, 2);
  assert.equal(cell.covers[0].ratio, 0.5);
  assert.equal(cell.covers[1].ratio, 0.25);
  assert.equal(cell.conflict, true);
});

test("buildGrid clamps depth to the parent size", () => {
  assert.equal(buildGrid(parent16, 99).depth, 8);
  assert.equal(buildGrid(parent16, -3).depth, 0);
  assert.equal(buildGrid(parseCidr("10.0.0.0/30"), 9).depth, 2);
});

test("example plan is valid, warning free and colorful", () => {
  const plan = examplePlan();
  assert.equal(plan.allocations.length, 6);
  assert.equal(plan.title, "홈랩 기본 계획");
  const json = planToJson(plan);
  assert.equal(json.summary.subnetCount, 6);
  assert.equal(json.summary.warningCount, 0);
  assert.equal(json.allocations[0].name, "관리망");
  assert.equal(json.allocations[0].usableHosts, 254);
});

test("planToJson reports overlap and out-of-range status", () => {
  const plan = {
    title: "점검용",
    parent: "192.168.0.0/24",
    allocations: [
      { id: "a", name: "A", start: parseIpv4("192.168.0.0"), prefix: 25 },
      { id: "b", name: "B", start: parseIpv4("192.168.0.64"), prefix: 26 },
      { id: "c", name: "C", start: parseIpv4("192.168.1.0"), prefix: 24 },
    ],
  };
  const json = planToJson(plan);
  const statuses = json.allocations.map((item) => item.status);
  assert.deepEqual(statuses, ["overlap", "overlap", "out-of-range"]);
  assert.equal(json.summary.warningCount, 2);
});

test("planToText renders a readable address table", () => {
  const plan = examplePlan();
  const text = planToText(plan);
  assert.match(text, /서브넷 지도판/);
  assert.match(text, /상위 대역: 192\.168\.0\.0\/20/);
  assert.match(text, /관리망 \| 192\.168\.0\.0\/24/);
  assert.match(text, /192\.168\.0\.255/);
  assert.match(text, /경고: 0건/);
});

test("planToText handles an empty plan and includes warnings", () => {
  const empty = planToText({ title: "빈 계획", parent: "10.0.0.0/24", allocations: [] });
  assert.match(empty, /아직 배치된 서브넷이 없습니다/);

  const conflicted = planToText({
    title: "충돌",
    parent: "10.0.0.0/24",
    allocations: [
      { id: "a", name: "A", start: parseIpv4("10.0.0.0"), prefix: 25 },
      { id: "b", name: "B", start: parseIpv4("10.0.0.0"), prefix: 26 },
    ],
  });
  assert.match(conflicted, /\[경고\]/);
  assert.match(conflicted, /겹칩니다/);
});

test("parsePlan round-trips exported JSON", () => {
  const plan = examplePlan();
  const exported = JSON.stringify(planToJson(plan));
  const restored = parsePlan(exported);
  assert.equal(restored.ok, true);
  assert.equal(restored.plan.allocations.length, 6);
  assert.equal(restored.plan.parent, "192.168.0.0/20");
  assert.equal(restored.plan.title, "홈랩 기본 계획");
  assert.equal(restored.plan.allocations[0].cidr, undefined);
  assert.equal(restored.plan.allocations[0].start, parseIpv4("192.168.0.0"));
});

test("parsePlan accepts local snapshot shape and normalizes ids", () => {
  const restored = parsePlan({
    title: "로컬",
    parent: "192.168.0.0/16",
    depth: 3,
    allocations: [
      { id: "same", name: "A", start: 1, prefix: 24 },
      { id: "same", name: "B", start: 0, prefix: 24 },
    ],
  });
  assert.equal(restored.ok, false);
  assert.match(restored.error, /경계/);

  const ok = parsePlan({
    title: "로컬",
    parent: "192.168.0.0/16",
    depth: 3,
    allocations: [
      { id: "same", name: "A", start: parseIpv4("192.168.10.0"), prefix: 24 },
      { id: "same", name: "B", start: parseIpv4("192.168.20.0"), prefix: 24 },
    ],
  });
  assert.equal(ok.ok, true);
  assert.notEqual(ok.plan.allocations[0].id, ok.plan.allocations[1].id);
  assert.equal(ok.plan.depth, 3);
});

test("parsePlan rejects broken input with clear errors", () => {
  assert.match(parsePlan("{nope").error, /JSON/);
  assert.match(parsePlan(null).error, /계획 데이터/);
  assert.match(parsePlan({ parent: "nope" }).error, /상위 대역/);
  assert.match(parsePlan({ parent: "10.0.0.0/24", allocations: "x" }).error, /목록/);
  const unnamed = parsePlan({
    parent: "10.0.0.0/24",
    allocations: [{ name: "", start: 0, prefix: 24 }],
  });
  assert.match(unnamed.error, /이름/);
});

test("parsePlan clamps depth to the parent prefix", () => {
  const parsed = parsePlan({ parent: "10.0.0.0/30", depth: 8, allocations: [] });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.plan.depth, 2);
});

test("export file names are safe and honor the title", () => {
  assert.equal(exportFileName("홈랩 기본/계획", "json"), "홈랩-기본-계획.json");
  assert.equal(exportFileName("  ", "txt"), "subnet-plan.txt");
  assert.match(exportFileName("a:b*c?", "txt"), /^a-b-c\.txt$/);
});
