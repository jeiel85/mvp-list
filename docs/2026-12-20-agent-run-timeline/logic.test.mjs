import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseSessionText, summarize, filterEvents, availableTools,
  formatDuration, formatTokens, formatOffset, formatClock,
  makeSampleSession, summarizeText, eventTitle, typeLabel, parseTimestamp,
  exportFileName, MAX_EVENTS, MAX_FILE_BYTES,
} from "./logic.js";

const jsonl = [
  JSON.stringify({ type: "meta", name: "결제 모듈 수정", agent: "codex", model: "m1" }),
  JSON.stringify({ ts: "2026-12-18T09:00:00.000Z", type: "message", role: "user", text: "결제 버그 확인", tokens_in: 100, duration_ms: 1000 }),
  JSON.stringify({ ts: "2026-12-18T09:00:03.000Z", type: "tool", tool: "Read", detail: "pay.js", tokens_in: 200, tokens_out: 30 }),
  JSON.stringify({ ts: "2026-12-18T09:00:06.000Z", type: "tool", tool: "Bash", detail: "npm test", duration_ms: 4000, tokens_in: 50, tokens_out: 20 }),
  JSON.stringify({ ts: "2026-12-18T09:00:11.000Z", type: "message", role: "assistant", text: "수정 완료", tokens_in: 80, tokens_out: 40, duration_ms: 1500 }),
].join("\n");

test("parseSessionText: JSONL with meta, sorting and derived durations", () => {
  const res = parseSessionText(jsonl, "log.jsonl");
  assert.equal(res.ok, true);
  const s = res.session;
  assert.equal(s.name, "결제 모듈 수정");
  assert.equal(s.agent, "codex");
  assert.equal(s.model, "m1");
  assert.equal(s.events.length, 4);
  assert.equal(s.events[0].type, "message");
  assert.equal(s.events[1].durationMs, 3000, "missing duration derives from next event");
  assert.equal(s.events[1].end, s.events[2].start);
  assert.equal(s.events[2].durationMs, 4000);
  assert.equal(s.events[3].durationMs, 1500);
});

test("parseSessionText: JSON object with events and name fallback", () => {
  const text = JSON.stringify({
    name: "세션 A", agent: "agent-x", model: "m",
    events: [
      { ts: 1700000000000, type: "tool", tool: "Edit", detail: "a.js" },
      { ts: 1700000002000, type: "tool", tool: "Read", detail: "b.js", duration_ms: 500 },
    ],
  });
  const res = parseSessionText(text, "ignored.json");
  assert.equal(res.ok, true);
  assert.equal(res.session.name, "세션 A");
  assert.equal(res.session.events.length, 2);
  assert.equal(res.session.events[0].tool, "Edit");
  assert.equal(res.session.events[0].durationMs, 2000);

  const noName = parseSessionText(JSON.stringify([{ ts: 1, type: "message", text: "hi" }]), "my-session.jsonl");
  assert.equal(noName.ok, true);
  assert.equal(noName.session.name, "my-session");
  assert.equal(noName.session.agent, "알 수 없음");
});

test("parseSessionText: timestamp aliases and seconds handling", () => {
  const res = parseSessionText(JSON.stringify([
    { timestamp: "2026-12-18T09:00:00Z", type: "tool", name: "Grep" },
    { time: 1797584401, type: "message", content: "설명" },
    { at: "1797584403000", type: "thinking", text: "생각" },
  ]));
  assert.equal(res.ok, true);
  assert.equal(res.session.events[0].tool, "Grep");
  assert.equal(res.session.events[1].start, 1797584401000);
  assert.equal(res.session.events[1].text, "설명");
  assert.equal(res.session.events[2].type, "thinking");
  assert.equal(res.session.events[2].start, 1797584403000);
});

test("parseSessionText: accepted shape errors are clear Korean messages", () => {
  assert.match(parseSessionText("   ").error, /비어/);
  assert.match(parseSessionText('{"foo": 1}').error, /이벤트 배열/);
  assert.match(parseSessionText('{"events": []}').error, /이벤트가 없습니다/);
  assert.match(parseSessionText("[1, 2]").error, /객체가 아닙니다/);
  assert.match(parseSessionText('{"events":[{"type":"tool","tool":"Read"}]}').error, /시각\(ts\)/);
  assert.match(parseSessionText('{"events":[{"ts":1,"type":"tool"}]}').error, /도구 이름/);
});

test("parseSessionText: invalid JSONL reports the line number", () => {
  const text = [
    JSON.stringify({ ts: 1, type: "message", text: "ok" }),
    "{ broken",
  ].join("\n");
  const res = parseSessionText(text, "x.jsonl");
  assert.equal(res.ok, false);
  assert.match(res.error, /2번째 줄/);
});

test("parseSessionText: numeric-only text is parsed as JSONL", () => {
  const res = parseSessionText("42", "x.txt");
  assert.equal(res.ok, false);
  assert.match(res.error, /객체가 아닙니다/);
});

test("parseSessionText: rejects too many events", () => {
  const events = Array.from({ length: MAX_EVENTS + 1 }, (_, i) => ({ ts: i, type: "message", text: "x" }));
  const res = parseSessionText(JSON.stringify(events));
  assert.equal(res.ok, false);
  assert.match(res.error, /너무 많습니다/);
});

test("parseSessionText: tool tokens total fallback and negative duration clamp", () => {
  const res = parseSessionText(JSON.stringify([
    { ts: 1000, type: "tool", tool: "X", tokens: 55, duration_ms: -3 },
    { ts: 2000, type: "tool", tool: "X", tokens_in: 7, tokens_out: 3 },
  ]));
  assert.equal(res.ok, true);
  assert.equal(res.session.events[0].durationMs, 0);
  assert.equal(res.session.events[0].tokensOut, 55);
  assert.equal(res.session.events[1].tokensIn, 7);
  assert.equal(res.session.events[1].tokensOut, 3);
});

test("summarize: totals by tool, by type and tokens", () => {
  const { session } = parseSessionText(jsonl, "log.jsonl");
  const s = summarize(session.events);
  assert.equal(s.eventCount, 4);
  assert.equal(s.spanMs, 12500);
  assert.equal(s.tools.length, 2);
  assert.deepEqual(s.tools.map((t) => t.tool), ["Bash", "Read"]);
  assert.equal(s.tools[0].ms, 4000);
  assert.equal(s.tools[0].count, 1);
  assert.equal(s.tools[0].tokens, 70);
  assert.equal(s.toolCount, 2);
  assert.equal(s.tokensIn, 430);
  assert.equal(s.tokensOut, 90);
  assert.equal(s.totalTokens, 520);
  assert.equal(s.byType.message.count, 2);
  assert.equal(s.byType.tool.ms, 7000);
  assert.equal(s.byType.thinking, undefined);
  assert.equal(s.start, Date.parse("2026-12-18T09:00:00.000Z"));
});

test("summarize: empty list is safe", () => {
  const s = summarize([]);
  assert.equal(s.eventCount, 0);
  assert.equal(s.spanMs, 0);
  assert.equal(s.totalTokens, 0);
  assert.deepEqual(s.tools, []);
});

test("filterEvents: type, tool, query and combination", () => {
  const { session } = parseSessionText(jsonl, "log.jsonl");
  const ev = session.events;
  assert.equal(filterEvents(ev, {}).length, 4);
  assert.equal(filterEvents(ev, { type: "tool" }).length, 2);
  assert.equal(filterEvents(ev, { tool: "Read" }).length, 1);
  assert.equal(filterEvents(ev, { tool: "Read" })[0].detail, "pay.js");
  assert.equal(filterEvents(ev, { query: "결제" }).length, 1);
  assert.equal(filterEvents(ev, { query: "NPM TEST" }).length, 1, "query is case-insensitive");
  assert.equal(filterEvents(ev, { query: "없는단어" }).length, 0);
  assert.equal(filterEvents(ev, { type: "tool", query: "read" }).length, 1);
  assert.equal(filterEvents(ev, { type: "message", tool: "Read" }).length, 0);
  assert.equal(availableTools(ev).join(","), "Bash,Read");
});

test("format helpers", () => {
  assert.equal(formatDuration(0), "0ms");
  assert.equal(formatDuration(850), "850ms");
  assert.equal(formatDuration(2400), "2.4초");
  assert.equal(formatDuration(60000), "1분 0초");
  assert.equal(formatDuration(185000), "3분 5초");
  assert.equal(formatDuration(3720000), "1시간 2분");
  assert.equal(formatTokens(1234567), "1,234,567");
  assert.equal(formatTokens(0), "0");
  assert.equal(formatOffset(0), "0:00");
  assert.equal(formatOffset(65000), "1:05");
  assert.equal(formatOffset(3661000), "1:01:01");
  assert.match(formatClock(Date.UTC(2026, 0, 1, 12, 34, 56)), /^\d{2}:\d{2}:\d{2}$/);
  assert.equal(typeLabel("tool"), "도구");
  assert.equal(typeLabel("unknown"), "메시지");
  assert.equal(parseTimestamp("not a date"), null);
});

test("makeSampleSession: rich, valid and parseable", () => {
  const now = Date.UTC(2026, 11, 18, 9, 0, 0);
  const sample = makeSampleSession(now);
  assert.ok(sample.events.length >= 18);
  assert.equal(sample.events[0].start, now);
  const s = summarize(sample.events);
  assert.ok(s.spanMs > 60000);
  assert.ok(s.tools.length >= 6);
  assert.ok(s.totalTokens > 5000);
  const raw = {
    name: sample.name, agent: sample.agent, model: sample.model,
    events: sample.events.map((ev) => ({
      ts: ev.start, type: ev.type, tool: ev.tool, detail: ev.detail, text: ev.text,
      role: ev.role, duration_ms: ev.durationMs, tokens_in: ev.tokensIn, tokens_out: ev.tokensOut,
    })),
  };
  const res = parseSessionText(JSON.stringify(raw), "sample.json");
  assert.equal(res.ok, true);
  assert.equal(res.session.events.length, sample.events.length);
  assert.equal(res.session.events[0].start, now);
  for (const ev of sample.events) {
    assert.ok(ev.end >= ev.start);
    assert.ok(ev.durationMs >= 0);
  }
});

test("parseSessionText rejects oversized text and exportFileName is safe", () => {
  const res = parseSessionText("x".repeat(MAX_FILE_BYTES + 1));
  assert.equal(res.ok, false);
  assert.match(res.error, /5MB/);
  assert.equal(exportFileName("예시 세션 · 로그인/수정!"), "agent-timeline-예시-세션-로그인-수정.png");
  assert.equal(exportFileName("   "), "agent-timeline-session.png");
  assert.equal(exportFileName("a/b\\c"), "agent-timeline-a-b-c.png");
});

test("summarizeText and eventTitle", () => {
  const { session } = parseSessionText(jsonl, "log.jsonl");
  const text = summarizeText(session);
  assert.match(text, /결제 모듈 수정/);
  assert.match(text, /도구별 사용량/);
  assert.match(text, /Bash: 1회/);
  assert.match(eventTitle(session.events[1]), /Read · pay\.js/);
  const emptyText = summarizeText({ name: "빈 세션", events: [] });
  assert.match(emptyText, /도구 호출 없음/);
});
