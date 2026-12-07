import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_GAP_MS,
  KEEP,
  REJECT,
  countDecisions,
  formatClock,
  formatGap,
  groupBursts,
  laplacianVariance,
  makePhotoId,
  pickBestShot,
  relativeSharpness,
  suggestBurst,
  toCsv,
} from "./logic.js";

const photo = (id, takenAt, sharpness = 10) => ({ id, name: `${id}.jpg`, takenAt, sharpness });

test("makePhotoId is stable and distinguishes files", () => {
  const a = makePhotoId({ name: "a.jpg", size: 100, lastModified: 123 });
  const b = makePhotoId({ name: "a.jpg", size: 100, lastModified: 123 });
  const c = makePhotoId({ name: "a.jpg", size: 101, lastModified: 123 });
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.match(a, /^p_[0-9a-z]+$/);
});

test("groupBursts sorts by time and splits on the threshold", () => {
  const photos = [
    photo("d", 5000),
    photo("b", 400),
    photo("a", 0),
    photo("c", 1000),
  ];
  const groups = groupBursts(photos, 2000);
  assert.deepEqual(
    groups.map((group) => group.map((item) => item.id)),
    [["a", "b", "c"], ["d"]]
  );
});

test("groupBursts includes the exact threshold gap", () => {
  const groups = groupBursts([photo("a", 0), photo("b", 2000)], DEFAULT_GAP_MS);
  assert.equal(groups.length, 1);
  const groups2 = groupBursts([photo("a", 0), photo("b", 2001)], DEFAULT_GAP_MS);
  assert.equal(groups2.length, 2);
});

test("pickBestShot chooses the sharpest frame", () => {
  assert.equal(
    pickBestShot([photo("a", 0, 12), photo("b", 500, 80), photo("c", 900, 30)]),
    "b"
  );
});

test("pickBestShot breaks ties with the earliest frame", () => {
  assert.equal(
    pickBestShot([photo("late", 900, 50), photo("early", 100, 50)]),
    "early"
  );
  assert.equal(pickBestShot([]), null);
});

test("suggestBurst keeps the best and rejects the rest without mutating", () => {
  const group = [photo("a", 0, 5), photo("b", 400, 90), photo("c", 800, 15)];
  const original = {};
  const result = suggestBurst(group, original);
  assert.equal(result.bestId, "b");
  assert.deepEqual(result.decisions, { a: REJECT, b: KEEP, c: REJECT });
  assert.deepEqual(original, {});
});

test("countDecisions separates keep, reject and pending", () => {
  const photos = [photo("a", 0), photo("b", 1), photo("c", 2), photo("d", 3)];
  const counts = countDecisions(photos, { a: KEEP, b: REJECT, c: "weird" });
  assert.deepEqual(counts, { keep: 1, reject: 1, pending: 2 });
});

test("relativeSharpness scales to 1..100", () => {
  assert.equal(relativeSharpness(50, 100), 50);
  assert.equal(relativeSharpness(100, 100), 100);
  assert.equal(relativeSharpness(0, 100), 0);
  assert.equal(relativeSharpness(1, 100), 1);
  assert.equal(relativeSharpness(500, 100), 100);
});

test("laplacianVariance is zero on a flat image and positive on edges", () => {
  const flat = new Uint8Array(25).fill(120);
  assert.ok(laplacianVariance(flat, 5, 5) < 1e-9);
  const checker = new Uint8Array(25);
  for (let i = 0; i < checker.length; i++) checker[i] = i % 2 ? 255 : 0;
  assert.ok(laplacianVariance(checker, 5, 5) > 1000);
  assert.equal(laplacianVariance(new Uint8Array(0), 0, 0), 0);
});

test("toCsv exports escaped rows with statuses", () => {
  const photos = [
    { id: "a", name: 'wedding, "final".jpg', takenAt: new Date(2026, 4, 17, 9, 5, 3).getTime(), sharpness: 42.6 },
    { id: "b", name: "plain.jpg", takenAt: new Date(2026, 4, 17, 9, 5, 4).getTime(), sharpness: 7 },
  ];
  const csv = toCsv(photos, { a: KEEP, b: REJECT });
  const lines = csv.split("\r\n");
  assert.equal(lines[0], "filename,status,taken_at,sharpness");
  assert.equal(lines[1], '"wedding, ""final"".jpg",keep,2026-05-17 09:05:03,43');
  assert.equal(lines[2], "plain.jpg,reject,2026-05-17 09:05:04,7");
});

test("toCsv marks undecided photos as pending", () => {
  const csv = toCsv([photo("a", 0)], {});
  assert.match(csv, /a\.jpg,pending,/);
});

test("format helpers are predictable", () => {
  const time = new Date(2026, 0, 2, 3, 4, 5).getTime();
  assert.equal(formatClock(time), "03:04:05");
  assert.equal(formatClock(NaN), "--:--:--");
  assert.equal(formatGap(500), "500ms");
  assert.equal(formatGap(2000), "2초");
  assert.equal(formatGap(1500), "1.5초");
});
