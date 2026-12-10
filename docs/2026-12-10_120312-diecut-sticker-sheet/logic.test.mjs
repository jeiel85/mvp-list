import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SETTINGS,
  clamp,
  paperDimensions,
  mmToPx,
  sheetPixelSize,
  computeLayout,
  sanitizeSettings,
  validateProjectName,
  makeProjectRecord,
  parseProjectRecord,
  formatFileName,
} from "./logic.js";
import {
  shapeOutline,
  normalizePoints,
  simplifyPoints,
  scaleOutline,
  hexToRgb,
  rgbToHex,
  removeBackgroundPixels,
  pickBackgroundColor,
} from "./art.js";

test("clamp는 범위를 지키고 NaN을 최솟값으로 처리한다", () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-5, 0, 10), 0);
  assert.equal(clamp(50, 0, 10), 10);
  assert.equal(clamp("nope", 2, 10), 2);
});

test("용지 크기와 mm→px 변환이 A4 300DPI 기준으로 맞는다", () => {
  assert.equal(paperDimensions("a4").widthMm, 210);
  assert.equal(paperDimensions("없는용지").id, "a4");
  assert.equal(mmToPx(25.4, 300), 300);
  assert.deepEqual(sheetPixelSize("a4", 300), { width: 2480, height: 3508 });
});

test("레이아웃은 요청 개수를 용량 안에서 채우고 격자 간격을 지킨다", () => {
  const layout = computeLayout({
    paper: "a4",
    stickerSizeMm: 50,
    spacingMm: 4,
    count: 30,
    seed: 7,
  });
  assert.ok(layout.count > 0);
  assert.ok(layout.count <= layout.capacity);
  assert.equal(layout.stickers.length, layout.count);
  assert.ok(layout.cols >= 1 && layout.rows >= 1);
  for (const s of layout.stickers) {
    assert.ok(s.xMm - s.sizeMm / 2 >= 7.9);
    assert.ok(s.yMm - s.sizeMm / 2 >= 7.9);
    assert.ok(s.xMm + s.sizeMm / 2 <= 202.1);
    assert.ok(s.yMm + s.sizeMm / 2 <= 289.1);
  }
});

test("레이아웃은 개수를 용량까지만 줄이고 초과 요청을 기록한다", () => {
  const layout = computeLayout({ paper: "a4", stickerSizeMm: 90, spacingMm: 10, count: 30 });
  assert.ok(layout.count < 30);
  assert.equal(layout.count, layout.capacity);
  assert.equal(layout.requested, 30);
});

test("같은 시드는 같은 회전 결과를, 다른 시드는 다른 결과를 만든다", () => {
  const base = { count: 8, jitterDeg: 20, rotationDeg: 0, seed: 123 };
  const a = computeLayout(base).stickers.map((s) => s.rotationDeg);
  const b = computeLayout(base).stickers.map((s) => s.rotationDeg);
  const c = computeLayout({ ...base, seed: 999 }).stickers.map((s) => s.rotationDeg);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});

test("회전 흔들림이 0이면 설정 각도만 적용된다", () => {
  const layout = computeLayout({ count: 4, rotationDeg: 30, jitterDeg: 0 });
  for (const s of layout.stickers) assert.equal(s.rotationDeg, 30);
});

test("원형 외곽선은 단위 원 안에 있고 점이 충분하다", () => {
  const outline = shapeOutline("circle");
  assert.ok(outline.length >= 16);
  for (const [x, y] of outline) {
    assert.ok(Math.abs(x) <= 0.5001);
    assert.ok(Math.abs(y) <= 0.5001);
  }
});

test("별 외곽선은 꼭짓점 10개를 가진다", () => {
  assert.equal(shapeOutline("star").length, 10);
});

test("하트 외곽선 좌표는 유한하고 단위 상자 안에 든다", () => {
  const heart = shapeOutline("heart");
  assert.ok(heart.length >= 40);
  for (const [x, y] of heart) {
    assert.ok(Number.isFinite(x) && Number.isFinite(y));
    assert.ok(Math.abs(x) <= 0.5001 && Math.abs(y) <= 0.5001);
  }
});

test("normalizePoints는 점을 중앙 정렬하고 가장 긴 변을 1로 맞춘다", () => {
  const n = normalizePoints([
    [10, 10],
    [30, 10],
    [30, 20],
    [10, 20],
  ]);
  assert.ok(n);
  const xs = n.map((p) => p[0]);
  const ys = n.map((p) => p[1]);
  assert.ok(Math.abs((Math.min(...xs) + Math.max(...xs)) / 2) < 1e-9);
  assert.ok(Math.abs((Math.min(...ys) + Math.max(...ys)) / 2) < 1e-9);
  assert.equal(Math.max(...xs) - Math.min(...xs), 1);
  assert.equal(normalizePoints([[0, 0], [1, 1]]), null);
});

test("simplifyPoints는 가까운 점을 덜어 낸다", () => {
  const points = [
    [0, 0],
    [1, 0],
    [2, 0],
    [40, 0],
    [41, 0],
  ];
  assert.equal(simplifyPoints(points, 5).length, 2);
  assert.equal(simplifyPoints(points, 0.5).length, 5);
});

test("scaleOutline은 중심을 유지한 채 크기를 줄인다", () => {
  const scaled = scaleOutline(
    [
      [0.5, 0],
      [0, 0.5],
    ],
    0.5,
  );
  assert.deepEqual(scaled, [
    [0.25, 0],
    [0, 0.25],
  ]);
});

test("hex 색 변환이 왕복한다", () => {
  assert.deepEqual(hexToRgb("#ff8000"), { r: 255, g: 128, b: 0 });
  assert.deepEqual(hexToRgb("#abc"), { r: 170, g: 187, b: 204 });
  assert.equal(hexToRgb("파랑"), null);
  assert.equal(rgbToHex({ r: 255, g: 128, b: 0 }), "#ff8000");
});

test("배경 제거는 가까운 색만 투명하게 만들고 원본을 바꾸지 않는다", () => {
  const input = new Uint8ClampedArray([250, 250, 250, 255, 10, 20, 30, 255]);
  const result = removeBackgroundPixels(input, { r: 250, g: 250, b: 250 }, 10);
  assert.equal(result.removed, 1);
  assert.equal(result.data[3], 0);
  assert.equal(result.data[7], 255);
  assert.equal(input[3], 255);
});

test("모서리 평균으로 배경색을 고른다", () => {
  const data = new Uint8ClampedArray([
    240, 240, 240, 255, 200, 200, 200, 255,
    100, 100, 100, 255, 220, 220, 220, 255,
  ]);
  const bg = pickBackgroundColor(data, 2, 2);
  assert.deepEqual(bg, { r: 190, g: 190, b: 190 });
  assert.deepEqual(pickBackgroundColor(null, 2, 2), { r: 255, g: 255, b: 255 });
});

test("설정 검증은 잘못된 값을 기본값과 범위로 되돌린다", () => {
  const s = sanitizeSettings({
    paper: "b5",
    shape: "triangle",
    stickerMm: 999,
    spacingMm: -4,
    borderMm: 999,
    count: 0,
    tolerance: 999,
    cutLines: false,
  });
  assert.equal(s.paper, DEFAULT_SETTINGS.paper);
  assert.equal(s.shape, "circle");
  assert.equal(s.stickerMm, 90);
  assert.equal(s.spacingMm, 0);
  assert.equal(s.borderMm, 12);
  assert.equal(s.count, 1);
  assert.equal(s.tolerance, 150);
  assert.equal(s.cutLines, false);
});

test("프로젝트 이름은 비어 있거나 너무 길면 거부한다", () => {
  assert.equal(validateProjectName("  ").ok, false);
  assert.equal(validateProjectName("가".repeat(41)).ok, false);
  assert.deepEqual(validateProjectName("  생일 스티커 "), { ok: true, value: "생일 스티커" });
});

test("프로젝트 레코드는 사진과 설정을 검증해 만든다", () => {
  const badImage = makeProjectRecord({ name: "테스트", imageDataUrl: "http://x/y.png" });
  assert.equal(badImage.ok, false);
  const good = makeProjectRecord({
    id: "p1",
    name: "테스트",
    imageDataUrl: "data:image/png;base64,abc",
    settings: { shape: "heart", count: 3 },
    bgColor: { r: 1, g: 2, b: 3 },
    createdAt: 42,
  });
  assert.equal(good.ok, true);
  assert.equal(good.project.id, "p1");
  assert.equal(good.project.settings.shape, "heart");
  assert.equal(good.project.settings.count, 3);
  assert.equal(good.project.createdAt, 42);
});

test("저장 레코드는 JSON 왕복과 손상된 입력 거부가 된다", () => {
  const built = makeProjectRecord({
    name: "왕복",
    imageDataUrl: "data:image/png;base64,abc",
    settings: { paper: "letter" },
    createdAt: 7,
  }).project;
  const parsed = parseProjectRecord(JSON.stringify(built));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.project.name, "왕복");
  assert.equal(parsed.project.settings.paper, "letter");
  assert.equal(parseProjectRecord("{oops").ok, false);
  assert.equal(parseProjectRecord({ name: "사진없음" }).ok, false);
});

test("내보내기 파일명은 금지 문자를 지우고 300dpi를 붙인다", () => {
  assert.equal(formatFileName("내 시트/최종", "a4"), "내-시트최종-a4-300dpi.png");
  assert.equal(formatFileName("   ", "letter"), "스티커-시트-letter-300dpi.png");
});
