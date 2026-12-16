import test from "node:test";
import assert from "node:assert/strict";

import {
  analyze,
  applyEvent,
  enabledEvents,
  initialSim,
  parse,
  randomWalk,
  undoSim,
} from "./logic.js";
import { buildSvg, layout } from "./layout.js";

const BASIC = `state A
state B
start A
A -> B : go
B -> A : back`;

test("parse reads states, initial state and transitions", () => {
  const model = parse(BASIC);
  assert.deepEqual(model.states.map((s) => s.name), ["A", "B"]);
  assert.equal(model.initial, "A");
  assert.equal(model.transitions.length, 2);
  assert.deepEqual(model.transitions[0], { from: "A", to: "B", event: "go", line: 4 });
  assert.deepEqual(model.errors, []);
});

test("parse supports Korean names, full-line and inline comments", () => {
  const model = parse(`# 설명
state 로그인됨 # 상태
start 로그인됨
로그인됨 -> 로그인됨 : 새로고침`);
  assert.deepEqual(model.states.map((s) => s.name), ["로그인됨"]);
  assert.equal(model.initial, "로그인됨");
  assert.equal(model.transitions[0].event, "새로고침");
  assert.equal(model.errors.length, 0);
});

test("parse pins unknown syntax to its line", () => {
  const model = parse("state A\n이건 문법이 아님\nstart A");
  assert.equal(model.errors.length, 1);
  assert.equal(model.errors[0].line, 2);
  assert.match(model.errors[0].message, /알 수 없는 문법/);
});

test("parse rejects duplicate state declarations", () => {
  const model = parse("state A\nstate A\nstart A");
  assert.equal(model.states.length, 1);
  assert.equal(model.errors.length, 1);
  assert.equal(model.errors[0].line, 2);
  assert.match(model.errors[0].message, /이미 선언/);
});

test("parse reports undeclared states and drops the transition", () => {
  const model = parse("state A\nstart A\nA -> B : go");
  assert.equal(model.transitions.length, 0);
  assert.equal(model.errors.length, 1);
  assert.equal(model.errors[0].line, 3);
  assert.match(model.errors[0].message, /B/);
});

test("parse reports a missing start state", () => {
  const model = parse("state A");
  assert.equal(model.initial, null);
  assert.equal(model.errors.length, 1);
  assert.equal(model.errors[0].line, 0);
  assert.match(model.errors[0].message, /시작 상태가 없습니다/);
});

test("parse reports an unknown start state", () => {
  const model = parse("state A\nstart B");
  assert.equal(model.initial, null);
  assert.equal(model.errors[0].line, 2);
  assert.match(model.errors[0].message, /B/);
});

test("parse rejects invalid event names", () => {
  const model = parse("state A\nstart A\nA -> A : !!bad");
  assert.equal(model.transitions.length, 0);
  assert.equal(model.errors[0].line, 3);
});

test("parse of empty input gives a friendly error", () => {
  const model = parse("   \n# nothing");
  assert.equal(model.states.length, 0);
  assert.match(model.errors[0].message, /상태가 하나도 없습니다/);
});

test("analyze finds unreachable states", () => {
  const model = parse(BASIC + "\nstate C");
  const warnings = analyze(model);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].type, "unreachable");
  assert.match(warnings[0].message, /C/);
});

test("analyze finds reachable dead ends", () => {
  const model = parse("state A\nstate B\nstart A\nA -> B : go");
  const warnings = analyze(model);
  assert.ok(warnings.some((w) => w.type === "dead-end" && w.message.includes("B")));
});

test("analyze flags duplicate event transitions to different targets", () => {
  const model = parse("state A\nstate B\nstate C\nstart A\nA -> B : go\nA -> C : go");
  const warnings = analyze(model);
  const duplicate = warnings.find((w) => w.type === "duplicate");
  assert.ok(duplicate);
  assert.equal(duplicate.line, 6);
  assert.match(duplicate.message, /go/);
});

test("enabledEvents returns one option per event", () => {
  const model = parse("state A\nstate B\nstart A\nA -> B : go\nA -> B : go");
  assert.deepEqual(enabledEvents(model, "A"), [{ event: "go", to: "B", line: 4 }]);
  assert.deepEqual(enabledEvents(model, "B"), []);
  assert.deepEqual(enabledEvents(model, null), []);
});

test("applyEvent advances state and appends a log entry", () => {
  const model = parse(BASIC);
  const result = applyEvent(model, initialSim(model), "go");
  assert.equal(result.ok, true);
  assert.equal(result.sim.current, "B");
  assert.deepEqual(result.sim.log, [{ from: "A", to: "B", event: "go", line: 4 }]);
});

test("applyEvent refuses events that are not enabled without mutating", () => {
  const model = parse(BASIC);
  const sim = initialSim(model);
  const result = applyEvent(model, sim, "back");
  assert.equal(result.ok, false);
  assert.match(result.error, /실행할 수 없습니다/);
  assert.deepEqual(result.sim, sim);
});

test("undoSim walks back one step and removes the log entry", () => {
  const model = parse(BASIC);
  const after = applyEvent(model, initialSim(model), "go").sim;
  assert.deepEqual(undoSim(after), { current: "A", log: [] });
  assert.deepEqual(undoSim(initialSim(model)), { current: "A", log: [] });
});

test("randomWalk is deterministic for a seed and stays on valid transitions", () => {
  const model = parse(BASIC);
  const first = randomWalk(model, 7, 12);
  const second = randomWalk(model, 7, 12);
  assert.deepEqual(first, second);
  assert.equal(first.taken, 12);
  assert.equal(first.sim.log.length, 12);
  for (const entry of first.sim.log) {
    assert.ok(model.transitions.some((t) => t.from === entry.from && t.to === entry.to && t.event === entry.event));
  }
});

test("randomWalk stops at a dead end and reports why", () => {
  const model = parse("state A\nstate B\nstart A\nA -> B : go");
  const result = randomWalk(model, 3, 10);
  assert.equal(result.taken, 1);
  assert.equal(result.sim.current, "B");
  assert.match(result.stopped, /가능한 이벤트가 없어/);
});

test("layout positions every state finitely and keeps every edge", () => {
  const model = parse(`state A
state B
state C
start A
A -> B : go
B -> A : back
A -> A : tick
A -> B : again
A -> C : skip`);
  const geo = layout(model);
  assert.equal(geo.nodes.length, 3);
  assert.equal(geo.edges.length, 5);
  for (const node of geo.nodes) {
    assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y));
  }
  for (const edge of geo.edges) {
    assert.match(edge.path, /^M /);
    assert.ok(Number.isFinite(edge.labelX) && Number.isFinite(edge.labelY));
  }
  assert.ok(geo.width >= 560);
  assert.ok(geo.height > 0);
});

test("buildSvg highlights the current state and escapes event text", () => {
  const model = {
    states: [{ name: "A", line: 1 }, { name: "B", line: 2 }],
    initial: "A",
    transitions: [{ from: "A", to: "B", event: "<go>", line: 4 }],
    errors: [],
  };
  const svg = buildSvg(model, { current: "A", enabled: [{ event: "<go>", to: "B" }] });
  assert.match(svg, /<svg /);
  assert.match(svg, /class="node current initial"/);
  assert.match(svg, /&lt;go&gt;/);
  assert.doesNotMatch(svg, /<text[^>]*><go>/);
  assert.match(svg, /edge active/);
});

test("buildSvg renders an empty diagram without throwing", () => {
  const model = parse("");
  const svg = buildSvg(model, { current: null });
  assert.match(svg, /<svg /);
  assert.doesNotMatch(svg, /class="node/);
});
