import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULTS,
  PRESETS,
  cloneDesign,
  normalizeDesign,
  validateDesign,
  geometry,
  massProperties,
  stability,
  simulateFlight,
  finTemplatePoints,
  finTemplateSvg,
  formatNumber,
} from "./logic.js";

const design = () => cloneDesign(DEFAULTS);

test("기본 설계는 유효하다", () => {
  const result = validateDesign(design());
  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
});

test("모든 예시 설계가 유효하다", () => {
  for (const preset of PRESETS) {
    assert.equal(validateDesign(preset.design).ok, true, preset.id);
  }
});

test("숫자가 아닌 입력과 범위 밖 입력을 거부한다", () => {
  const bad = design();
  bad.body.diameter = Number.NaN;
  bad.body.length = 0;
  const result = validateDesign(bad);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.field === "body.diameter"));
  assert.ok(result.errors.some((e) => e.field === "body.length"));
  assert.match(result.errors[0].message, /입력/);
});

test("추진제 무게가 모터 전체 무게보다 크면 거부한다", () => {
  const bad = design();
  bad.motor.propellant = bad.motor.mass + 5;
  const result = validateDesign(bad);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.field === "motor.propellant"));
});

test("날개 개수는 정수여야 한다", () => {
  const bad = design();
  bad.fins.count = 3.5;
  const result = validateDesign(bad);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.field === "fins.count"));
});

test("전체 길이와 지름을 계산한다", () => {
  const d = design();
  const geo = geometry(d);
  assert.equal(geo.lengthCm, d.nose.length + d.body.length);
  assert.equal(geo.diameterCm, d.body.diameter);
  assert.ok(geo.cpCm > 0 && geo.cpCm < geo.lengthCm + d.fins.rootChord);
});

test("기본 설계는 안정 범위에 들어온다", () => {
  const s = stability(design());
  assert.ok(s.cpCm > s.cgCm);
  assert.equal(s.status, "stable");
  assert.ok(s.marginCalibers >= 1 && s.marginCalibers <= 2.5);
  assert.equal(s.unstable, false);
});

test("안정 여유는 (압력중심 - 무게중심) / 지름이다", () => {
  const s = stability(design());
  const expected = (s.cpCm - s.cgCm) / s.diameterCm;
  assert.ok(Math.abs(s.marginCalibers - expected) < 1e-9);
});

test("날개가 없으면 불안정하다", () => {
  const d = design();
  d.fins.count = 0;
  const s = stability(d);
  assert.equal(s.status, "unstable");
  assert.ok(s.marginCalibers < 0.5);
});

test("노즈를 무겁게 하면 무게중심이 앞으로 가고 안정 여유가 커진다", () => {
  const light = design();
  const heavy = design();
  heavy.nose.mass += 80;
  const a = stability(light);
  const b = stability(heavy);
  assert.ok(b.cgCm < a.cgCm);
  assert.ok(b.marginCalibers > a.marginCalibers);
});

test("날개 높이를 키우면 압력중심이 뒤로 간다", () => {
  const small = design();
  const big = design();
  big.fins.span += 4;
  assert.ok(geometry(big).cpCm > geometry(small).cpCm);
});

test("무게 계산이 맞는다", () => {
  const d = design();
  const mp = massProperties(d);
  const expectedDry = d.nose.mass + d.body.mass + d.fins.count * d.fins.mass;
  assert.equal(mp.dryMassG, expectedDry);
  assert.equal(mp.launchMassG, expectedDry + d.motor.mass);
  assert.equal(mp.burnoutMassG, mp.launchMassG - d.motor.propellant);
  assert.ok(mp.cgCm > 0 && mp.cgCm < geometry(d).lengthCm);
});

test("비행 시뮬레이션이 유한한 고도와 속도를 낸다", () => {
  const result = simulateFlight(design());
  assert.equal(result.ok, true);
  assert.ok(Number.isFinite(result.apogeeM));
  assert.ok(result.apogeeM > 10);
  assert.ok(result.maxVelocityMs > 0);
  assert.ok(result.timeToApogeeS > 0);
  assert.ok(result.flightTimeS >= result.timeToApogeeS);
  assert.ok(result.series.length > 20);
  assert.ok(result.series.every((p) => Number.isFinite(p.t) && Number.isFinite(p.altitude)));
});

test("추력이 클수록 더 높이 올라간다", () => {
  const low = design();
  const high = design();
  low.motor.thrust = 8;
  high.motor.thrust = 20;
  assert.ok(simulateFlight(high).apogeeM > simulateFlight(low).apogeeM);
});

test("로켓이 무거울수록 더 낮게 올라간다", () => {
  const light = design();
  const heavy = design();
  heavy.body.mass += 250;
  assert.ok(simulateFlight(heavy).apogeeM < simulateFlight(light).apogeeM);
});

test("추력이 너무 약하면 경고를 준다", () => {
  const weak = design();
  weak.motor.thrust = 0.3;
  const result = simulateFlight(weak);
  assert.equal(result.ok, true);
  assert.ok(result.twr < 1.1);
  assert.ok(result.warnings.some((w) => w.includes("추력")));
});

test("잘못된 입력은 시뮬레이션하지 않는다", () => {
  const bad = design();
  bad.motor.thrust = 0;
  const result = simulateFlight(bad);
  assert.equal(result.ok, false);
  assert.deepEqual(result.series, []);
});

test("날개 도면은 1:1 mm 치수와 경로를 포함한다", () => {
  const d = design();
  const tpl = finTemplatePoints(d);
  assert.equal(tpl.rootChordMm, d.fins.rootChord * 10);
  assert.equal(tpl.spanMm, d.fins.span * 10);
  assert.equal(tpl.points.length, 4);
  const svg = finTemplateSvg(d);
  assert.match(svg, /^<svg /);
  assert.match(svg, /<path d="M/);
  assert.match(svg, /viewBox=/);
  assert.ok(svg.includes("mm"));
});

test("불러온 데이터는 기본값으로 보정된다", () => {
  const bad = { name: "  테스트  ", nose: { length: "12" }, fins: { count: "4" } };
  const n = normalizeDesign(bad);
  assert.equal(n.name, "테스트");
  assert.equal(n.nose.length, 12);
  assert.equal(n.fins.count, 4);
  assert.equal(n.body.length, DEFAULTS.body.length);
  assert.equal(n.nose.shape, DEFAULTS.nose.shape);
});

test("숫자 표시 형식이 안정적이다", () => {
  assert.equal(formatNumber(1234.56, 1), "1,234.6");
  assert.equal(formatNumber(0.04, 2), "0.04");
  assert.equal(formatNumber(Number.NaN), "–");
});
