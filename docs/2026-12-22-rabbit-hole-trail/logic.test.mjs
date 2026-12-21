import test from "node:test";
import assert from "node:assert/strict";
import {
  makeEmptyState,
  normalizeUrl,
  validateTrailTitle,
  createTrail,
  renameTrail,
  deleteTrail,
  setActiveTrail,
  getTrail,
  addFinding,
  updateFinding,
  deleteFinding,
  reorderFinding,
  moveFinding,
  computeStats,
  filterFindings,
  toMarkdown,
  parseState,
  serializeState,
  TAGS,
  LIMITS,
} from "./logic.js";
import { layoutTrail, wrapText, indexAtY, edgePath } from "./layout.js";
import { makeSampleState } from "./sample.js";

const NOW = "2026-12-22T09:00:00.000Z";

function builder() {
  let counter = 0;
  const nid = () => `id-${++counter}`;
  const trailId = "trail-a";
  let state = createTrail(makeEmptyState(), { title: "트레일 A", id: trailId, now: NOW }).state;
  function add(partial = {}) {
    const res = addFinding(
      state,
      trailId,
      {
        url: "https://example.com/a",
        title: "기본 발견",
        note: "",
        tag: "lead",
        parentId: null,
        ...partial,
      },
      { id: nid(), now: NOW },
    );
    assert.equal(res.ok, true, JSON.stringify(res.errors));
    state = res.state;
    return res.finding.id;
  }
  return {
    add,
    nid,
    trailId,
    get state() {
      return state;
    },
    set state(value) {
      state = value;
    },
    trail() {
      return getTrail(state, trailId);
    },
    finding(id) {
      return getTrail(state, trailId).findings.find((f) => f.id === id);
    },
  };
}

test("normalizeUrl accepts bare domains, strips www, and rejects bad input", () => {
  assert.deepEqual(normalizeUrl("example.com/a?b=1"), {
    ok: true,
    url: "https://example.com/a?b=1",
    domain: "example.com",
  });
  const withWww = normalizeUrl("http://www.Example.com/path");
  assert.equal(withWww.ok, true);
  assert.equal(withWww.url, "http://www.example.com/path");
  assert.equal(withWww.domain, "example.com");

  const empty = normalizeUrl("   ");
  assert.equal(empty.ok, false);
  assert.match(empty.error, /주소/);
  for (const bad of ["javascript:alert(1)", "ftp://example.com/x", "not a url", "mailto:a@b.com", "not%20a%20url", "intranet"]) {
    assert.equal(normalizeUrl(bad).ok, false, bad);
  }
  assert.equal(normalizeUrl("http://[::1]:8080/x").ok, true);
});

test("createTrail validates titles and makes the new trail active", () => {
  const empty = makeEmptyState();
  assert.equal(createTrail(empty, { title: "   ", id: "t1", now: NOW }).ok, false);
  assert.equal(empty.trails.length, 0);

  const res = createTrail(empty, { title: "  도시의   밤  ", id: "t1", now: NOW });
  assert.equal(res.ok, true);
  assert.equal(res.state.activeTrailId, "t1");
  assert.equal(res.trail.title, "도시의 밤");
  assert.deepEqual(res.trail.findings, []);
  assert.equal(empty.trails.length, 0);

  const long = validateTrailTitle("가".repeat(120));
  assert.equal(long.ok, true);
  assert.equal(long.title.length, LIMITS.trailTitle);
});

test("renameTrail and deleteTrail keep state consistent", () => {
  let state = createTrail(makeEmptyState(), { title: "하나", id: "t1", now: NOW }).state;
  state = createTrail(state, { title: "둘", id: "t2", now: NOW }).state;
  assert.equal(state.activeTrailId, "t2");

  const bad = renameTrail(state, "t2", " ");
  assert.equal(bad.ok, false);
  assert.equal(getTrail(state, "t2").title, "둘");

  const renamed = renameTrail(state, "t2", " 둘째  트레일 ");
  assert.equal(renamed.ok, true);
  assert.equal(getTrail(renamed.state, "t2").title, "둘째 트레일");
  assert.equal(getTrail(state, "t2").title, "둘");

  const afterDelete = deleteTrail(state, "t2");
  assert.equal(afterDelete.activeTrailId, "t1");
  assert.equal(afterDelete.trails.length, 1);

  const none = deleteTrail(afterDelete, "t1");
  assert.equal(none.activeTrailId, null);
  assert.deepEqual(none.trails, []);

  assert.equal(setActiveTrail(state, "missing"), state);
  assert.equal(setActiveTrail(state, "t1").activeTrailId, "t1");
});

test("addFinding validates URL, falls back title to domain, and builds a chain", () => {
  const b = builder();
  const missing = addFinding(
    b.state,
    b.trailId,
    { url: "  ", title: "x", note: "", tag: "lead", parentId: null },
    { id: "x1", now: NOW },
  );
  assert.equal(missing.ok, false);
  assert.match(missing.errors.url, /URL/);
  assert.equal(b.trail().findings.length, 0);

  const a = b.add({ url: "nature.com/paper", title: "", note: "첫 메모", tag: "gold" });
  const finding = b.finding(a);
  assert.equal(finding.url, "https://nature.com/paper");
  assert.equal(finding.domain, "nature.com");
  assert.equal(finding.title, "nature.com");
  assert.equal(finding.tag, "gold");

  const bId = b.add({ url: "https://sub.example.org/x", title: "다음", parentId: a, tag: "weird" });
  assert.equal(b.finding(bId).parentId, a);
  assert.equal(b.finding(bId).tag, "lead");

  const orphan = addFinding(
    b.state,
    b.trailId,
    { url: "https://example.net/", title: "고아", note: "", tag: "lead", parentId: "nope" },
    { id: "x2", now: NOW },
  );
  assert.equal(orphan.ok, false);
  assert.match(orphan.errors.parentId, /찾지/);

  const noTrail = addFinding(b.state, "missing", { url: "example.com", title: "", note: "", tag: "lead", parentId: null }, { id: "x3", now: NOW });
  assert.equal(noTrail.ok, false);
  assert.match(noTrail.errors.form, /트레일/);
});

test("updateFinding rejects cycles and self-parenting, and accepts edits", () => {
  const b = builder();
  const a = b.add({ title: "A" });
  const c = b.add({ title: "C", parentId: a });
  const d = b.add({ title: "D", parentId: c });

  const cycle = updateFinding(b.state, b.trailId, a, { url: "https://example.com/a", title: "A", note: "", tag: "lead", parentId: d });
  assert.equal(cycle.ok, false);
  assert.match(cycle.errors.parentId, /고리/);
  assert.equal(b.finding(a).parentId, null);

  const self = updateFinding(b.state, b.trailId, c, { url: "https://example.com/a", title: "C", note: "", tag: "lead", parentId: c });
  assert.equal(self.ok, false);
  assert.match(self.errors.parentId, /자기/);

  const badUrl = updateFinding(b.state, b.trailId, c, { url: "javascript:1", title: "C", note: "", tag: "lead", parentId: a });
  assert.equal(badUrl.ok, false);
  assert.ok(badUrl.errors.url);

  const ok = updateFinding(b.state, b.trailId, c, { url: "sub.example.org/x", title: "  ", note: " 새 메모 ", tag: "gold", parentId: a });
  assert.equal(ok.ok, true);
  const updated = getTrail(ok.state, b.trailId).findings.find((f) => f.id === c);
  assert.equal(updated.url, "https://sub.example.org/x");
  assert.equal(updated.domain, "sub.example.org");
  assert.equal(updated.title, "sub.example.org");
  assert.equal(updated.note, "새 메모");
  assert.equal(updated.tag, "gold");
  assert.equal(updated.createdAt, NOW);
  assert.equal(b.finding(c).title, "C");
});

test("deleteFinding removes a node and reparents its children to its parent", () => {
  const b = builder();
  const a = b.add({ title: "A" });
  const c = b.add({ title: "C", parentId: a });
  const d = b.add({ title: "D", parentId: c });
  const e = b.add({ title: "E", parentId: a });

  let state = deleteFinding(b.state, b.trailId, c);
  let trail = getTrail(state, b.trailId);
  assert.deepEqual(trail.findings.map((f) => f.id), [a, d, e]);
  assert.equal(trail.findings.find((f) => f.id === d).parentId, a);
  assert.equal(trail.findings.find((f) => f.id === e).parentId, a);

  state = deleteFinding(state, b.trailId, a);
  trail = getTrail(state, b.trailId);
  assert.equal(trail.findings.find((f) => f.id === d).parentId, null);
  assert.equal(trail.findings.find((f) => f.id === e).parentId, null);

  assert.equal(deleteFinding(state, "missing", d), state);
  assert.equal(deleteFinding(state, b.trailId, "missing"), state);
});

test("reorderFinding and moveFinding clamp to the list bounds", () => {
  const b = builder();
  const a = b.add({ title: "A" });
  const c = b.add({ title: "C" });
  const d = b.add({ title: "D" });

  const movedToFront = reorderFinding(b.state, b.trailId, d, 0);
  assert.deepEqual(getTrail(movedToFront, b.trailId).findings.map((f) => f.title), ["D", "A", "C"]);

  const oneStep = moveFinding(movedToFront, b.trailId, d, 5);
  assert.deepEqual(getTrail(oneStep, b.trailId).findings.map((f) => f.title), ["A", "D", "C"]);

  const atEnd = moveFinding(oneStep, b.trailId, d, 1);
  assert.deepEqual(getTrail(atEnd, b.trailId).findings.map((f) => f.title), ["A", "C", "D"]);

  const back = moveFinding(atEnd, b.trailId, d, -1);
  assert.deepEqual(getTrail(back, b.trailId).findings.map((f) => f.title), ["A", "D", "C"]);
  assert.equal(moveFinding(back, b.trailId, d, 0), back);
  assert.equal(moveFinding(movedToFront, b.trailId, d, -1), movedToFront);
  assert.equal(moveFinding(atEnd, b.trailId, d, 99), atEnd);
  assert.equal(moveFinding(back, b.trailId, a, -1), back);
  assert.equal(reorderFinding(back, b.trailId, a, 0), back);
  assert.equal(reorderFinding(back, "missing", a, 0), back);
  const clampedEnd = reorderFinding(back, b.trailId, a, 99);
  assert.deepEqual(getTrail(clampedEnd, b.trailId).findings.map((f) => f.title), ["D", "C", "A"]);
  assert.equal(getTrail(b.state, b.trailId).findings[0].id, a);
});

test("computeStats counts tags and sorts domains by frequency", () => {
  const b = builder();
  b.add({ url: "https://a.example.com/1", tag: "gold" });
  b.add({ url: "https://b.example.com/2", tag: "gold" });
  b.add({ url: "https://b.example.com/3", tag: "dead-end" });
  b.add({ url: "https://c.example.org/4", tag: "question" });
  b.add({ url: "https://a.example.com/5", tag: "lead" });

  const stats = computeStats(b.trail());
  assert.equal(stats.total, 5);
  assert.deepEqual(stats.byTag, { question: 1, lead: 1, "dead-end": 1, gold: 2 });
  assert.deepEqual(stats.byDomain, [
    { domain: "a.example.com", count: 2 },
    { domain: "b.example.com", count: 2 },
    { domain: "c.example.org", count: 1 },
  ]);

  const empty = computeStats(createTrail(makeEmptyState(), { title: "빈 트레일", id: "t", now: NOW }).trail);
  assert.equal(empty.total, 0);
  assert.deepEqual(empty.byDomain, []);
  assert.equal(empty.byTag.gold, 0);
});

test("filterFindings searches across trails and filters by tag and trail", () => {
  let state = createTrail(makeEmptyState(), { title: "트레일 A", id: "ta", now: NOW }).state;
  state = addFinding(state, "ta", { url: "https://ocean.example.com/whales", title: "고래 이동 경로", note: "위성 추적 자료", tag: "gold", parentId: null }, { id: "f1", now: NOW }).state;
  state = addFinding(state, "ta", { url: "https://city.example.org/lights", title: "도시 조명", note: "빛 공해", tag: "lead", parentId: null }, { id: "f2", now: NOW }).state;
  state = createTrail(state, { title: "트레일 B", id: "tb", now: NOW }).state;
  state = addFinding(state, "tb", { url: "https://ocean.example.com/plankton", title: "플랑크톤", note: "고래 먹이", tag: "question", parentId: null }, { id: "f3", now: NOW }).state;

  const all = filterFindings(state);
  assert.equal(all.length, 3);
  assert.deepEqual(all.map((r) => r.finding.id), ["f1", "f2", "f3"]);

  const whale = filterFindings(state, { query: "  고래 " });
  assert.deepEqual(whale.map((r) => r.finding.id), ["f1", "f3"]);
  assert.equal(whale[0].trailTitle, "트레일 A");

  const byDomain = filterFindings(state, { query: "OCEAN.EXAMPLE.COM" });
  assert.deepEqual(byDomain.map((r) => r.finding.id), ["f1", "f3"]);

  const byTag = filterFindings(state, { tag: "gold" });
  assert.deepEqual(byTag.map((r) => r.finding.id), ["f1"]);

  const byTrail = filterFindings(state, { trailId: "tb" });
  assert.deepEqual(byTrail.map((r) => r.finding.id), ["f3"]);

  const none = filterFindings(state, { query: "고래", tag: "dead-end" });
  assert.deepEqual(none, []);

  assert.equal(filterFindings(makeEmptyState(), { query: "x" }).length, 0);
});

test("toMarkdown lists numbered sources with links, notes, tags, and parent lines", () => {
  const b = builder();
  const a = b.add({ title: "첫 자료", url: "https://first.example.com/a", note: "인용할 표 있음", tag: "gold" });
  b.add({ title: "이어진 자료", url: "https://second.example.org/b", note: "", tag: "lead", parentId: a });

  const md = toMarkdown(b.trail());
  assert.match(md, /^# 트레일 A/m);
  assert.match(md, /발견 2개/);
  assert.match(md, /금광 1/);
  assert.match(md, /단서 1/);
  assert.match(md, /1\. \*\*첫 자료\*\* — first\.example\.com/);
  assert.match(md, /- 링크: <https:\/\/first\.example\.com\/a>/);
  assert.match(md, /- 태그: 금광/);
  assert.match(md, /- 메모: 인용할 표 있음/);
  assert.match(md, /2\. \*\*이어진 자료\*\* — second\.example\.org/);
  assert.match(md, /- 이어짐: 첫 자료/);

  const emptyTrail = createTrail(makeEmptyState(), { title: "빈 트레일", id: "t", now: NOW }).trail;
  assert.match(toMarkdown(emptyTrail), /아직 저장한 발견이 없습니다/);
  for (const tag of TAGS) assert.ok(md.includes(tag.label) || md.includes(tag.id));
});

test("parseState round-trips state and drops corrupt entries", () => {
  const b = builder();
  const a = b.add({ title: "A", note: "메모", tag: "gold" });
  b.add({ title: "B", parentId: a, tag: "question" });
  const round = parseState(serializeState(b.state));
  assert.deepEqual(round, b.state);

  assert.deepEqual(parseState("not json"), makeEmptyState());
  assert.deepEqual(parseState(null), makeEmptyState());
  assert.deepEqual(parseState('{"trails": []}'), makeEmptyState());

  const raw = {
    version: 1,
    activeTrailId: "missing",
    trails: [
      {
        id: "t1",
        title: "  제목  ",
        createdAt: NOW,
        findings: [
          { id: "f1", url: "example.com/x", title: " ", note: " 메모 ", tag: "weird", parentId: "nope", createdAt: NOW },
          { id: "f2", url: "javascript:alert(1)", title: "나쁜 주소", note: "", tag: "gold", parentId: null, createdAt: NOW },
          { id: "f1", url: "https://dup.example.com", title: "중복", note: "", tag: "gold", parentId: null, createdAt: NOW },
        ],
      },
      { id: "t1", title: "중복 트레일", createdAt: NOW, findings: [] },
      { id: "t2", title: "", createdAt: NOW, findings: [] },
    ],
  };
  const parsed = parseState(raw);
  assert.equal(parsed.trails.length, 1);
  assert.equal(parsed.activeTrailId, "t1");
  assert.equal(parsed.trails[0].title, "제목");
  assert.equal(parsed.trails[0].findings.length, 1);
  assert.deepEqual(parsed.trails[0].findings[0], {
    id: "f1",
    url: "https://example.com/x",
    domain: "example.com",
    title: "example.com",
    note: "메모",
    tag: "lead",
    parentId: null,
    createdAt: NOW,
  });
});

test("sample state is valid, connected, and acyclic", () => {
  let n = 0;
  const sample = makeSampleState({ newId: () => `s-${++n}`, now: NOW });
  assert.equal(sample.trails.length, 2);
  assert.equal(sample.trails[0].findings.length, 7);
  assert.equal(sample.trails[1].findings.length, 3);
  const ids = new Set();
  for (const trail of sample.trails) {
    assert.ok(trail.title.length > 0);
    for (const f of trail.findings) {
      assert.ok(!ids.has(f.id));
      ids.add(f.id);
      assert.equal(normalizeUrl(f.url).ok, true);
      assert.equal(normalizeUrl(f.url).url, f.url);
      assert.ok(TAGS.some((t) => t.id === f.tag));
      assert.ok(f.note.length <= LIMITS.note);
      if (f.parentId) {
        const parent = trail.findings.find((p) => p.id === f.parentId);
        assert.ok(parent, `missing parent for ${f.id}`);
        let cursor = parent;
        let guard = 0;
        while (cursor && guard++ < 20) {
          assert.notEqual(cursor.id, f.id);
          cursor = trail.findings.find((p) => p.id === cursor.parentId);
        }
      }
    }
  }
  assert.deepEqual(parseState(JSON.stringify(sample)), sample);
});

test("layoutTrail orders nodes by time and indents by parent depth", () => {
  let n = 0;
  const sample = makeSampleState({ newId: () => `s-${++n}`, now: NOW });
  const trail = sample.trails[0];
  const layout = layoutTrail(trail);
  assert.equal(layout.nodes.length, 7);
  assert.equal(layout.edges.length, 6);
  assert.equal(layout.width, 380);
  assert.equal(layout.height, layout.top + 7 * layout.rowHeight + 18);
  layout.nodes.forEach((node, index) => {
    assert.equal(node.index, index);
    assert.equal(node.id, trail.findings[index].id);
    assert.equal(node.y, layout.top + index * layout.rowHeight);
    assert.ok(node.title.lines.length >= 1);
  });
  const [a1, a2, a3, a4, a5, a6, a7] = layout.nodes;
  assert.equal(a1.depth, 0);
  assert.equal(a2.depth, 1);
  assert.ok(a2.x > a1.x);
  assert.equal(a3.depth, 2);
  assert.equal(a4.depth, 2);
  assert.equal(a3.x, a4.x);
  assert.ok(a5.depth >= 3 && a5.x <= 26 + 5 * 14);
  assert.ok(a6.depth >= a5.depth);
  assert.ok(a7.depth >= a6.depth);
  assert.ok(a7.x <= 26 + 5 * 14);
  for (const edge of layout.edges) {
    const parent = layout.nodes.find((node) => node.x === edge.x1 && node.y === edge.y1);
    const child = layout.nodes.find((node) => node.x === edge.x2 && node.y === edge.y2);
    assert.ok(parent && child);
    assert.equal(child.finding.parentId, parent.id);
  }
  const empty = layoutTrail(createTrail(makeEmptyState(), { title: "빈", id: "e", now: NOW }).trail);
  assert.equal(empty.nodes.length, 0);
  assert.equal(empty.edges.length, 0);
  assert.equal(empty.height, 180);
});

test("wrapText wraps Korean and Latin text, clips, and reports truncation", () => {
  assert.deepEqual(wrapText("", 10), { lines: [], truncated: false });
  assert.deepEqual(wrapText("  짧은   메모 ", 20), { lines: ["짧은 메모"], truncated: false });
  assert.deepEqual(wrapText("abcdefgh", 4, 2), { lines: ["abcd", "efgh"], truncated: false });

  const clipped = wrapText("가나다라마바사", 3, 2);
  assert.equal(clipped.truncated, true);
  assert.equal(clipped.lines.length, 2);
  assert.ok(clipped.lines.every((line) => line.length <= 4));
  assert.ok(clipped.lines[1].endsWith("…"));

  const one = wrapText("abc def", 3, 1);
  assert.deepEqual(one, { lines: ["abc…"], truncated: true });

  const longWord = wrapText("abcdefghij", 4, 2);
  assert.equal(longWord.truncated, true);
  assert.equal(longWord.lines.length, 2);
  assert.ok(longWord.lines[1].endsWith("…"));

  const latin = wrapText("a bcdefgh", 4, 3);
  assert.ok(latin.lines[0] === "a");
  assert.ok(latin.lines.join("").replace("…", "").length <= 4 + 4 + 4);

  const exactWords = wrapText("one two three", 7, 2);
  assert.equal(exactWords.lines.length, 2);
});

test("indexAtY maps pointer heights to node indices and clamps", () => {
  let n = 0;
  const sample = makeSampleState({ newId: () => `s-${++n}`, now: NOW });
  const layout = layoutTrail(sample.trails[0]);
  assert.equal(indexAtY(layout, -100), 0);
  assert.equal(indexAtY(layout, layout.top), 0);
  assert.equal(indexAtY(layout, layout.top + layout.rowHeight), 1);
  assert.equal(indexAtY(layout, layout.top + layout.rowHeight * 1.4), 1);
  assert.equal(indexAtY(layout, 99999), 6);
  assert.equal(indexAtY(layout, 0), 0);

  const straight = edgePath({ x1: 10, y1: 20, x2: 10, y2: 80 });
  assert.equal(straight, "M 10 20 L 10 80");
  const curved = edgePath({ x1: 10, y1: 20, x2: 40, y2: 120 });
  assert.match(curved, /^M 10 20 C /);
  assert.ok(curved.endsWith("40 120"));
});
