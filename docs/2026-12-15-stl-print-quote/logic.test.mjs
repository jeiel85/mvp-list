import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SETTINGS,
  MATERIALS,
  buildQuoteSummary,
  computeGeometry,
  estimatePrint,
  formatDuration,
  formatKRW,
  makeSampleSTL,
  parseAsciiSTL,
  parseSTL,
  validateSettings
} from "./logic.js";

function binaryFromAscii(text, header = "test binary") {
  const vertices = parseAsciiSTL(text);
  const count = vertices.length / 9;
  const buffer = new ArrayBuffer(84 + count * 50);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < header.length && i < 80; i += 1) bytes[i] = header.charCodeAt(i);
  view.setUint32(80, count, true);
  let offset = 84;
  for (let i = 0; i < count; i += 1) {
    offset += 12;
    for (let j = 0; j < 9; j += 1) {
      view.setFloat32(offset, vertices[i * 9 + j], true);
      offset += 4;
    }
    offset += 2;
  }
  return buffer;
}

function validSettings(overrides = {}) {
  const result = validateSettings({ ...DEFAULT_SETTINGS, ...overrides });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  return result.values;
}

test("ASCII STL 파싱과 기하 계산이 맞는다", () => {
  const parsed = parseSTL(makeSampleSTL(30, 20, 10));
  assert.equal(parsed.format, "ascii");
  const geometry = computeGeometry(parsed.vertices);
  assert.equal(geometry.triangleCount, 12);
  assert.ok(Math.abs(geometry.volume - 6000) < 1e-6);
  assert.ok(Math.abs(geometry.surfaceArea - 2200) < 1e-4);
  assert.deepEqual(geometry.bbox.size.map((v) => Math.round(v)), [30, 20, 10]);
});

test("바이너리 STL을 읽고 solid로 시작하는 헤더도 구분한다", () => {
  const buffer = binaryFromAscii(makeSampleSTL(10, 10, 10), "solid fake header");
  const parsed = parseSTL(buffer);
  assert.equal(parsed.format, "binary");
  const geometry = computeGeometry(parsed.vertices);
  assert.equal(geometry.triangleCount, 12);
  assert.ok(Math.abs(geometry.volume - 1000) < 1e-4);
});

test("손상된 입력은 한국어 오류를 낸다", () => {
  assert.throws(() => parseSTL(new TextEncoder().encode("hello")), /STL/);
  assert.throws(() => parseAsciiSTL("solid x\nvertex 1 2 3"), /정점 수/);
});

test("기본 설정은 유효하다", () => {
  const result = validateSettings(DEFAULT_SETTINGS);
  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, {});
  assert.equal(result.values.material, "PLA");
});

test("설정 검증은 범위와 정수를 확인한다", () => {
  const bad = validateSettings({
    ...DEFAULT_SETTINGS,
    material: "WOOD",
    walls: 1.5,
    infill: 140,
    quantity: 0,
    layerHeight: 0.5,
    nozzle: 0.4
  });
  assert.equal(bad.ok, false);
  assert.match(bad.errors.material, /재료/);
  assert.match(bad.errors.walls, /정수/);
  assert.match(bad.errors.infill, /사이/);
  assert.match(bad.errors.quantity, /사이/);
  assert.match(bad.errors.layerHeight, /노즐/);
  const blank = validateSettings({ ...DEFAULT_SETTINGS, speed: "" });
  assert.equal(blank.ok, false);
  assert.match(blank.errors.speed, /숫자/);
});

test("견적 계산: 부피·무게·시간·가격이 양수이고 관계가 맞는다", () => {
  const geometry = computeGeometry(parseAsciiSTL(makeSampleSTL(40, 40, 40)));
  const low = estimatePrint(geometry, validSettings({ infill: 10, marginPercent: 0 }));
  const high = estimatePrint(geometry, validSettings({ infill: 80, marginPercent: 0 }));
  assert.ok(low.weightG > 0);
  assert.ok(low.filamentM > 0);
  assert.ok(low.hours > 0);
  assert.ok(high.weightG > low.weightG);
  assert.ok(high.unitPrice > low.unitPrice);
  assert.ok(low.materialCost > 0);
  assert.ok(low.machineCost > 0);
  assert.ok(Math.abs(low.totalPrice - low.unitPrice) < 1e-9);
  assert.equal(low.layerCount, 200);
});

test("수량과 마진이 총액에 반영된다", () => {
  const geometry = computeGeometry(parseAsciiSTL(makeSampleSTL()));
  const base = validSettings({ marginPercent: 0, quantity: 1 });
  const once = estimatePrint(geometry, base);
  const many = estimatePrint(geometry, validSettings({ marginPercent: 0, quantity: 4 }));
  assert.ok(Math.abs(many.totalPrice - once.unitPrice * 4) < 1e-9);
  const margin = estimatePrint(geometry, validSettings({ marginPercent: 100, quantity: 1 }));
  assert.ok(Math.abs(margin.unitPrice - margin.cost * 2) < 1e-9);
});

test("레이어 높이가 높으면 같은 모델이 더 빨리 끝난다", () => {
  const geometry = computeGeometry(parseAsciiSTL(makeSampleSTL()));
  const fine = estimatePrint(geometry, validSettings({ layerHeight: 0.1 }));
  const coarse = estimatePrint(geometry, validSettings({ layerHeight: 0.3 }));
  assert.ok(coarse.hours < fine.hours);
  assert.ok(coarse.layerCount < fine.layerCount);
});

test("모델이 없으면 계산하지 않는다", () => {
  assert.equal(estimatePrint(null, validSettings()), null);
  assert.equal(estimatePrint({ volume: 0 }, validSettings()), null);
});

test("표시 형식과 견적 요약이 맞는다", () => {
  assert.equal(formatDuration(45), "1분");
  assert.equal(formatDuration(3600), "1시간 0분");
  assert.equal(formatDuration(5430), "1시간 31분");
  assert.equal(formatKRW(25000), "25,000원");
  const geometry = computeGeometry(parseAsciiSTL(makeSampleSTL(20, 20, 20)));
  const settings = validSettings();
  const estimate = estimatePrint(geometry, settings);
  const quote = buildQuoteSummary({
    geometry, estimate, settings, customer: "홍길동", project: "미니 큐브", date: "2026-12-15"
  });
  assert.equal(quote.customer, "홍길동");
  assert.equal(quote.date, "2026-12-15");
  assert.equal(quote.specs.length, 7);
  assert.equal(quote.priceLines.length, 4);
  assert.match(quote.total, /원$/);
});

test("재료 정보가 계산에 반영된다", () => {
  const geometry = computeGeometry(parseAsciiSTL(makeSampleSTL()));
  const pla = estimatePrint(geometry, validSettings({ material: "PLA" }));
  const tpu = estimatePrint(geometry, validSettings({ material: "TPU", pricePerKg: MATERIALS.TPU.pricePerKg }));
  assert.ok(tpu.weightG < pla.weightG);
  assert.ok(tpu.materialCost > pla.materialCost);
});
