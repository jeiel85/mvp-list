import test from "node:test";
import assert from "node:assert/strict";
import {
  detectFormat, parseChat, formatLabel, extractSenders, guessMe, yearsOf,
  formatHour, formatGap,
} from "./parser.js";
import {
  tokenize, wordStats, emojiStats, analyze, buildInsights, comparePeriods, periodStats, buildCardText, dateLabel,
} from "./logic.js";
import { buildSampleChat, SAMPLE_OPTIONS, SAMPLE_ME } from "./sample.js";

const ts = (y, mo, d, h, mi = 0) => new Date(y, mo - 1, d, h, mi, 0, 0).getTime();

test("detectFormat: 카카오/왓츠앱/텔레그램/직접/알수없음", () => {
  assert.equal(detectFormat("2024년 5월 3일 금요일\n[나] [오후 3:24] 안녕"), "kakao");
  assert.equal(detectFormat("2024-05-03 15:24:00, 민지 : 안녕"), "kakao");
  assert.equal(detectFormat("2024. 3. 5. 오후 3:24 - 민지: 안녕"), "whatsapp");
  assert.equal(detectFormat("3/5/24, 3:24 PM - 민지: hi"), "whatsapp");
  assert.equal(detectFormat("민지, [05.03.2024 15:24]\n안녕"), "telegram");
  assert.equal(detectFormat("[2024-05-03 23:02] 나: 안녕"), "manual");
  assert.equal(detectFormat("민지: 안녕\n나: 반가워"), "manual");
  assert.equal(detectFormat("아무 형식도 아닌 텍스트"), "unknown");
  assert.equal(formatLabel("kakao"), "카카오톡");
});

test("parseChat: 카카오톡 모바일(날짜 헤더, 오전/오후, 멀티라인, 시스템 메시지)", () => {
  const raw = [
    "2024년 5월 3일 금요일",
    "[나] [오후 11:02] 안녕",
    "[민지] [오후 11:05] 안녕하세요! 뭐 해?",
    "[나] [오전 12:10] 그냥 누워 있어 ㅋㅋㅋ",
    "[나] [오전 12:11] 오늘 진짜 피곤했어",
    "긴 메시지 둘째 줄",
    "민지 님이 들어왔습니다",
    "2024년 5월 4일 토요일",
    "[나] [오후 12:30] 점심 뭐 먹지?",
  ].join("\n");
  const r = parseChat(raw);
  assert.equal(r.ok, true);
  assert.equal(r.format, "kakao");
  assert.equal(r.messages.length, 5);
  assert.equal(r.systemSkipped, 1);
  assert.equal(r.continuationCount, 1);
  assert.equal(r.messages[0].ts, ts(2024, 5, 3, 23, 2));
  assert.equal(r.messages[2].ts, ts(2024, 5, 3, 0, 10));
  assert.equal(r.messages[3].text, "오늘 진짜 피곤했어\n긴 메시지 둘째 줄");
  assert.equal(r.messages[4].ts, ts(2024, 5, 4, 12, 30));
  assert.deepEqual(extractSenders(r.messages), [{ name: "나", count: 4 }, { name: "민지", count: 1 }]);
  assert.equal(guessMe(r.messages), "나");
});

test("parseChat: 카카오톡 PC 형식", () => {
  const raw = "2024-05-03 15:24:00, 민지 : 안녕하세요\n2024-05-03 15:25:10, 나 : 네 반가워요\n";
  const r = parseChat(raw);
  assert.equal(r.format, "kakao");
  assert.equal(r.messages.length, 2);
  assert.equal(r.messages[0].sender, "민지");
  assert.equal(r.messages[0].ts, ts(2024, 5, 3, 15, 24));
  assert.equal(r.messages[1].text, "네 반가워요");
});

test("parseChat: 왓츠앱(점 표기와 미국식 표기)", () => {
  const kr = "2024. 3. 5. 오후 3:24 - 민지: 안녕하세요\n2024. 3. 6. 오전 9:05 - 나: 네 반가워요";
  const a = parseChat(kr);
  assert.equal(a.format, "whatsapp");
  assert.equal(a.messages.length, 2);
  assert.equal(a.messages[0].ts, ts(2024, 3, 5, 15, 24));
  assert.equal(a.messages[1].ts, ts(2024, 3, 6, 9, 5));

  const us = "[3/5/24, 3:24:10 PM] 민지: hello\n[3/5/24, 3:25:00 PM] 나: hi there";
  const b = parseChat(us);
  assert.equal(b.format, "whatsapp");
  assert.equal(b.messages.length, 2);
  assert.equal(b.messages[0].ts, ts(2024, 3, 5, 15, 24));
  assert.equal(b.messages[0].sender, "민지");
  assert.equal(b.messages[1].text, "hi there");
});

test("parseChat: 왓츠앱 시스템 안내 줄은 건너뛴다", () => {
  const raw = [
    "2024. 3. 5. 오후 3:24 - 민지: 안녕",
    "2024. 3. 5. 오후 3:25 - 민지님이 그룹에 추가됨",
    "2024. 3. 5. 오후 3:26 - 나: 반가워",
    "2024. 3. 5. 오후 3:27 - 메시지와 통화는 종단간 암호화됩니다.",
  ].join("\n");
  const r = parseChat(raw);
  assert.equal(r.format, "whatsapp");
  assert.equal(r.messages.length, 2);
  assert.equal(r.systemSkipped, 2);
  assert.equal(r.continuationCount, 0);
});

test("parseChat: 텔레그램(헤더 + 여러 줄 메시지)", () => {
  const raw = "민지, [05.03.2024 15:24]\n안녕!\n오늘 뭐 해?\n\n나, [05.03.2024 15:30]\n그냥 쉬어 ㅋㅋ";
  const r = parseChat(raw);
  assert.equal(r.format, "telegram");
  assert.equal(r.messages.length, 2);
  assert.equal(r.messages[0].text, "안녕!\n오늘 뭐 해?");
  assert.equal(r.messages[0].ts, ts(2024, 3, 5, 15, 24));
  assert.equal(r.messages[1].sender, "나");
  assert.equal(r.messages[1].text, "그냥 쉬어 ㅋㅋ");
});

test("parseChat: 직접 입력(시간 없음 / 시간 있음)", () => {
  const a = parseChat("민지: 안녕\n나: 반가워\n나: 오늘 뭐 해?");
  assert.equal(a.ok, true);
  assert.equal(a.format, "manual");
  assert.equal(a.messages.length, 3);
  assert.equal(a.untimed, 3);
  assert.equal(a.messages[0].ts, null);

  const b = parseChat("[2024-05-03 23:02] 나: 안녕\n2024-05-04 09:00 민지: 좋은 아침");
  assert.equal(b.messages.length, 2);
  assert.equal(b.messages[0].ts, ts(2024, 5, 3, 23, 2));
  assert.equal(b.messages[1].ts, ts(2024, 5, 4, 9, 0));
});

test("parseChat: 알아볼 수 없는 텍스트는 오류 메시지를 돌려준다", () => {
  const r = parseChat("그냥 아무 말이나 적은 텍스트\n둘째 줄도 있음");
  assert.equal(r.ok, false);
  assert.equal(r.messages.length, 0);
  assert.match(r.error, /찾지 못했어요/);
  assert.deepEqual(yearsOf(r.messages), []);
});

test("formatHour / formatGap / dateLabel", () => {
  assert.equal(formatHour(0), "자정");
  assert.equal(formatHour(3), "새벽 3시");
  assert.equal(formatHour(9), "오전 9시");
  assert.equal(formatHour(12), "낮 12시");
  assert.equal(formatHour(14), "오후 2시");
  assert.equal(formatHour(23), "밤 11시");
  assert.equal(formatGap(30 * 1000), "1분 미만");
  assert.equal(formatGap(45 * 60000), "45분");
  assert.equal(formatGap(2 * 3600000 + 10 * 60000), "2시간 10분");
  assert.equal(formatGap(3 * 86400000 + 4 * 3600000), "3일 4시간");
  assert.equal(dateLabel(ts(2025, 12, 22, 0, 0)), "2025년 12월 22일");
});

test("tokenize / wordStats / emojiStats: 조사·존댓말 정리, 불용어 제거, 이모지 집계", () => {
  assert.deepEqual(tokenize("진짜요? 진짜! 진짜 그리고 Hello hello"), ["진짜", "진짜", "진짜", "hello", "hello"]);
  assert.deepEqual(tokenize("친구에게 연락이 왔어요"), ["친구에게", "연락", "왔어"]);
  const ws = wordStats(["커피 한 잔 하자", "커피 한 잔 마시자", "커피 한 잔", "진짜 좋다"]);
  assert.equal(ws.words[0].word, "커피");
  assert.equal(ws.words[0].count, 3);
  assert.equal(ws.phrases[0].word, "커피 한");
  assert.equal(ws.phrases[0].count, 3);
  assert.equal(ws.phrases.find((p) => p.word === "한 잔").count, 3);
  assert.equal(ws.phrases.some((p) => p.count < 2), false);
  const emo = emojiStats(["좋아 😊😊", "최고 👍", "없음"]);
  assert.equal(emo.total, 3);
  assert.deepEqual(emo.top[0], { emoji: "😊", count: 2 });
});

const sampleMsgs = () => [
  { ts: ts(2024, 1, 1, 9, 0), sender: "나", text: "좋은 아침이에요" },
  { ts: ts(2024, 1, 1, 9, 5), sender: "민지", text: "안녕" },
  { ts: ts(2024, 1, 1, 23, 0), sender: "나", text: "진짜 좋은 하루였어 ㅋㅋ" },
  { ts: ts(2024, 1, 3, 10, 0), sender: "나", text: "진짜 좋은 아침!" },
  { ts: ts(2024, 1, 3, 10, 1), sender: "나", text: "진짜 좋은 하루 보내 😊" },
  { ts: ts(2024, 1, 3, 10, 2), sender: "나", text: "진짜 오늘 하루 정말 길고 피곤했지만 그래도 좋은 일이 있었어 ㅋㅋㅋ" },
];

test("analyze: 기본 통계, 히트맵, 말버릇, 최장 메시지와 침묵", () => {
  const a = analyze(sampleMsgs(), { year: 2024 });
  assert.equal(a.hasData, true);
  assert.equal(a.hasTime, true);
  assert.equal(a.me, "나");
  assert.equal(a.myCount, 5);
  assert.equal(a.allCount, 6);
  assert.equal(a.activeDays, 2);
  assert.equal(a.hourCounts[10], 3);
  assert.equal(a.hourCounts[23], 1);
  assert.equal(a.topHour, 10);
  assert.equal(a.topWeekday, 3); // 2024-01-01 월요일 2개, 01-03 수요일 3개
  assert.equal(a.matrix[1][9], 1);
  assert.equal(a.matrix[1][23], 1);
  assert.equal(a.matrix[3][10], 3);
  assert.equal(a.matrix[0][10], 0);
  assert.equal(a.nightRatio, 20);
  assert.equal(a.topWord.word, "좋은");
  assert.equal(a.topWord.count, 5);
  assert.equal(a.words.find((w) => w.word === "진짜").count, 4);
  assert.equal(a.emojiTotal, 1);
  assert.equal(a.topEmoji.emoji, "😊");
  assert.match(a.longestMessage.text, /길고 피곤했지만/);
  assert.equal(a.longestSilence.ms, ts(2024, 1, 3, 10, 0) - ts(2024, 1, 1, 23, 0));
  assert.equal(a.longestSilence.fromDate, "2024년 1월 1일");
  assert.equal(a.longestSilence.toDate, "2024년 1월 3일");
  const kk = a.habits.find((h) => h.key === "kk");
  assert.equal(kk.msgs, 2);
  assert.equal(kk.rate, 40);
  assert.ok(a.insights.length >= 2);
  assert.match(a.insights.join(" "), /좋은/);
  assert.match(buildCardText(a), /2024년 말버릇 결산/);
});

test("analyze: 연도 필터와 시간 정보가 없는 대화", () => {
  const mixed = [...sampleMsgs(), { ts: ts(2025, 6, 1, 20, 0), sender: "나", text: "2025년 메시지" }];
  assert.deepEqual(yearsOf(mixed), [2024, 2025]);
  const only2025 = analyze(mixed, { year: 2025 });
  assert.equal(only2025.myCount, 1);
  assert.equal(only2025.topHour, 20);
  assert.equal(analyze(mixed).myCount, 6);

  const untimed = analyze([{ ts: null, sender: "나", text: "시간 없는 메시지 ㅋㅋ" }], { year: "all" });
  assert.equal(untimed.hasData, true);
  assert.equal(untimed.hasTime, false);
  assert.equal(untimed.myCount, 1);
  assert.equal(untimed.topHour, null);
  assert.match(untimed.insights.join(" "), /ㅋㅋ/);
});

test("comparePeriods: 해가 다르면 첫 해 vs 선택한 해", () => {
  const mk = (year, n) => Array.from({ length: n }, (_, i) => ({ ts: ts(year, 3, 1 + i, 12, 0), sender: "나", text: i % 2 ? "ㅋㅋ 좋아" : "안녕" }));
  const msgs = [...mk(2024, 3), ...mk(2025, 6)];
  const c = comparePeriods(msgs, { me: "나", year: 2025 });
  assert.equal(c.ok, true);
  assert.equal(c.mode, "years");
  assert.equal(c.a.label, "2024년");
  assert.equal(c.b.label, "2025년");
  assert.equal(c.a.count, 3);
  assert.equal(c.b.count, 6);
  assert.equal(c.deltas.countPct, 100);
  const all = comparePeriods(msgs, { me: "나", year: "all" });
  assert.equal(all.b.label, "2025년");
  assert.equal(all.ok, true);
});

test("comparePeriods: 한 해뿐이면 앞부분 vs 뒷부분, 부족하면 이유를 알려준다", () => {
  const mk = (n) => Array.from({ length: n }, (_, i) => ({ ts: ts(2025, 1, 1 + i, 12, 0), sender: "나", text: "안녕" }));
  const c = comparePeriods(mk(8), { me: "나", year: "all" });
  assert.equal(c.ok, true);
  assert.equal(c.mode, "halves");
  assert.equal(c.a.count, 4);
  assert.equal(c.b.count, 4);
  assert.equal(c.deltas.laughDiff, 0);
  const short = comparePeriods(mk(4), { me: "나", year: 2025 });
  assert.equal(short.ok, false);
  assert.match(short.reason, /부족/);
  const none = comparePeriods([], {});
  assert.equal(none.ok, false);
});

test("comparePeriods: 시간 정보가 없는 대화는 이유를 구체적으로 알려준다", () => {
  const untimed = Array.from({ length: 8 }, (_, i) => ({ ts: null, sender: "나", text: `메시지 ${i}` }));
  const c = comparePeriods(untimed, { me: "나", year: "all" });
  assert.equal(c.ok, false);
  assert.match(c.reason, /시간 정보/);
});

test("parseChat: 존재하지 않는 날짜는 시간 없음으로 두고, 여러 줄 메시지를 이어 붙인다", () => {
  const raw = "2024년 2월 30일 금요일\n[나] [오후 3:00] 첫 줄\n둘째 줄\n셋째 줄";
  const r = parseChat(raw);
  assert.equal(r.ok, true);
  assert.equal(r.messages.length, 1);
  assert.equal(r.messages[0].ts, null);
  assert.equal(r.messages[0].text, "첫 줄\n둘째 줄\n셋째 줄");
  assert.equal(r.continuationCount, 2);
});

test("periodStats: 주당 메시지, 이모지/ㅋㅋ/밤 비율", () => {
  const list = [
    { ts: ts(2025, 1, 1, 23, 0), sender: "나", text: "ㅋㅋ 😊😊" },
    { ts: ts(2025, 1, 8, 23, 0), sender: "나", text: "ㅋㅋ" },
    { ts: ts(2025, 1, 8, 12, 0), sender: "나", text: "낮" },
    { ts: ts(2025, 1, 8, 12, 1), sender: "민지", text: "남" },
  ];
  const s = periodStats(list, "나", "테스트");
  assert.equal(s.count, 3);
  assert.equal(s.perWeek, 3);
  assert.equal(s.emojiRate, 33.3);
  assert.equal(s.laughRate, 66.7);
  assert.equal(s.nightRate, 66.7);
});

test("buildInsights / buildCardText: 빈 데이터는 안전한 문구", () => {
  const empty = analyze([], {});
  assert.equal(empty.hasData, false);
  assert.match(buildInsights(empty)[0], /아직 분석할/);
  assert.equal(buildCardText(empty), "");
});

test("내장 예시 대화: 파싱·분석·비교가 모두 동작한다", () => {
  const raw = buildSampleChat();
  const parsed = parseChat(raw, SAMPLE_OPTIONS);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.format, "kakao");
  assert.ok(parsed.messages.length > 300, `메시지 수 ${parsed.messages.length}`);
  const names = extractSenders(parsed.messages).map((s) => s.name).sort();
  assert.deepEqual(names, ["나", "도윤", "민지"].sort());
  assert.ok(parsed.messages.some((m) => m.text.includes("\n") === false && m.text.length > 60));
  assert.deepEqual(yearsOf(parsed.messages), [2025, 2026]);

  const a = analyze(parsed.messages, { me: SAMPLE_ME, year: "all" });
  assert.equal(a.hasData, true);
  assert.ok(a.myCount > 80, `내 메시지 ${a.myCount}`);
  assert.ok(a.words.length > 0);
  assert.ok(a.habits.find((h) => h.key === "kk").msgs > 10);
  assert.ok(a.emojiTotal > 10);
  assert.ok(a.longestSilence.ms >= 7 * 86400000, `침묵 ${a.longestSilence.ms}`);
  assert.ok(a.topHour >= 0 && a.topHour < 24);

  const c = comparePeriods(parsed.messages, { me: SAMPLE_ME, year: "all" });
  assert.equal(c.ok, true);
  assert.equal(c.mode, "years");
  assert.equal(c.a.label, "2025년");
  assert.equal(c.b.label, "2026년");
  assert.ok(c.b.count > c.a.count);
  assert.match(buildCardText(analyze(parsed.messages, { me: SAMPLE_ME, year: 2026 })), /2026년 말버릇 결산/);
});
