// 분석 결과를 화면에 그리는 모듈. 사용자 데이터는 항상 textContent로만 넣는다.
import { formatNumber, formatHour, formatGap, formatLabel } from "./parser.js";
import { dateLabel } from "./logic.js";
import { drawHeatmap, drawCard } from "./card.js";

const $ = (id) => document.getElementById(id);

function h(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else node.setAttribute(k, v);
  }
  for (const c of [].concat(children)) {
    if (c == null) continue;
    node.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return node;
}
function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
function msg(node, text) { node.textContent = text || ""; node.hidden = !text; }
export function dtShort(ts) {
  if (!Number.isFinite(ts)) return "-";
  const d = new Date(ts);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

function toggle(node, text) { msg(node, text); }

function renderHeader(a, ctx) {
  const { parsed, state, storageFailed } = ctx;
  $("report-meta").textContent = `${formatLabel(parsed.format)} · ${state.source || "가져온 대화"}`;
  $("report-title").textContent = a.year === "all" ? `${a.me}의 대화 결산` : `${a.year}년, ${a.me}의 말버릇 결산`;
  const sub = [`내 메시지 ${formatNumber(a.myCount)}개`, `전체 ${formatNumber(a.allCount)}개`];
  if (a.hasTime) sub.push(`활동한 날 ${formatNumber(a.activeDays)}일`);
  if (parsed.untimed) sub.push(`시간 정보 없는 메시지 ${formatNumber(parsed.untimed)}개`);
  $("report-sub").textContent = sub.join(" · ");

  const notes = [];
  if (storageFailed) notes.push("브라우저 저장 공간이 부족해 이번 화면에서만 결과를 보여 드려요. 탭을 닫으면 사라져요.");
  if (state.meAuto) notes.push(`내 이름을 비워 두어 메시지가 가장 많은 ‘${a.me}’을(를) ‘나’로 정했어요.`);
  if (state.yearFallback) notes.push("선택한 기간에는 ‘나’의 메시지가 없어 전체 기간으로 보여 드려요.");
  if (a.myCount < 5) notes.push("메시지가 적어 일부 지표가 비어 보일 수 있어요. 대화를 더 넣으면 더 정확해져요.");
  toggle($("report-note"), notes.join(" "));
  $("me-report-input").value = state.me || "";
}

function renderCards(a) {
  const box = $("stat-cards");
  clear(box);
  const cards = [
    { label: "내가 보낸 메시지", value: `${formatNumber(a.myCount)}개`, sub: `전체 ${formatNumber(a.allCount)}개 중` },
    a.hasTime
      ? { label: "활동한 날", value: `${formatNumber(a.activeDays)}일`, sub: `하루 평균 ${(a.myCount / Math.max(1, a.activeDays)).toFixed(1)}개` }
      : { label: "활동한 날", value: "—", sub: "날짜·시간 정보가 없어요" },
    { label: "평균 메시지 길이", value: `${a.avgLen}자`, sub: `모두 합쳐 ${formatNumber(a.charCount)}자` },
    a.hasTime
      ? { label: "가장 활발한 시간", value: `${a.dayShort[a.topWeekday]} ${formatHour(a.topHour)}`, sub: `밤 메시지 ${a.nightRatio}%`, accent: true, small: true }
      : { label: "가장 활발한 시간", value: "—", sub: "시간이 적힌 대화가 필요해요", accent: true, small: true },
  ];
  for (const c of cards) {
    box.append(h("div", { class: `stat-card${c.accent ? " accent" : ""}` }, [
      h("span", { class: "stat-label", text: c.label }),
      h("strong", { class: `stat-value${c.small ? " small" : ""}`, text: c.value }),
      h("span", { class: "stat-sub", text: c.sub }),
    ]));
  }
}

function renderRhythm(a) {
  const canvas = $("heatmap");
  const hasHeat = a.hasTime ? drawHeatmap(canvas, a) : false;
  $("heatmap-wrap").hidden = !hasHeat;
  $("rhythm-empty").hidden = hasHeat;
  const facts = $("rhythm-facts");
  clear(facts);
  if (!hasHeat) return;
  const top = a.hourCounts.map((c, hour) => ({ c, hour })).filter((x) => x.c > 0).sort((x, y) => y.c - x.c).slice(0, 3);
  const lines = [
    `가장 활발한 시간: ${top.map((x) => `${formatHour(x.hour)} (${formatNumber(x.c)}개)`).join(" · ")}`,
    `가장 활발한 요일: ${a.dayShort[a.topWeekday]}요일 (${formatNumber(a.weekdayCounts[a.topWeekday])}개)`,
    `밤(22시~새벽 5시)에 보낸 메시지가 ${a.nightRatio}%예요.`,
  ];
  if (a.timedCount < a.myCount) lines.push(`시간 정보가 있는 내 메시지 ${formatNumber(a.timedCount)}개를 기준으로 그렸어요.`);
  for (const line of lines) facts.append(h("li", { text: line }));
}

function renderChips(container, emptyNode, items) {
  clear(container);
  items.forEach((it, i) => {
    container.append(h("span", { class: `chip${i < 3 ? " rank" : ""}` }, [
      h("b", { text: it.label }), h("span", { class: "count", text: it.count }),
    ]));
  });
  container.hidden = items.length === 0;
  if (emptyNode) emptyNode.hidden = items.length > 0;
}

function renderHabits(a) {
  renderChips($("word-chips"), $("words-empty"), a.words.map((w) => ({ label: w.word, count: `${formatNumber(w.count)}번` })));
  renderChips($("phrase-chips"), $("phrases-empty"), a.phrases.map((p) => ({ label: p.word, count: `${formatNumber(p.count)}번` })));
  renderChips($("emoji-list"), $("emoji-empty"), a.emojis.map((e) => ({ label: e.emoji, count: `× ${formatNumber(e.count)}` })));

  const list = $("habit-list");
  clear(list);
  for (const hb of a.habits.filter((x) => x.key !== "emoji")) {
    const teal = hb.key !== "kk" && hb.key !== "hh";
    const fill = h("div", { class: `habit-fill${teal ? " teal" : ""}` });
    fill.style.cssText = `width:${Math.max(0, Math.min(100, hb.rate))}%; min-width:${hb.msgs ? "2px" : "0"};`;
    const value = hb.msgs ? `${hb.rate}% · 메시지 ${formatNumber(hb.msgs)}개` : "사용 안 함";
    list.append(h("li", { class: "habit-row" }, [
      h("div", { class: "habit-top" }, [h("b", { text: hb.label }), h("span", { text: value })]),
      h("div", { class: "habit-track", role: "presentation" }, [fill]),
    ]));
  }

  const bq = $("longest-msg");
  clear(bq);
  if (a.longestMessage) {
    bq.append(document.createTextNode(a.longestMessage.text));
    const lm = a.longestMessage;
    const meta = `— ${lm.sender}${Number.isFinite(lm.ts) ? ", " + dateLabel(lm.ts) : ""} · ${formatNumber(String(lm.text).length)}자`;
    bq.append(h("cite", { text: meta }));
  }

  const sil = $("longest-silence");
  clear(sil);
  if (a.longestSilence) {
    sil.append(h("strong", { text: formatGap(a.longestSilence.ms) }));
    sil.append(h("div", { class: "dates", text: `${a.longestSilence.fromDate} → ${a.longestSilence.toDate}` }));
    sil.append(h("p", { class: "hint", text: "이 사이에 내 메시지가 끊겼어요." }));
  } else {
    sil.append(h("p", { class: "hint", text: a.hasTime ? "침묵을 재려면 시간 정보가 있는 내 메시지가 2개 이상 필요해요." : "날짜·시간 정보가 없어 침묵을 잴 수 없어요." }));
  }
}

function pctDelta(v) {
  if (v == null) return { text: "새로 생김", cls: "delta-up" };
  if (v === 0) return { text: "그대로", cls: "delta-same" };
  return { text: `${v > 0 ? "+" : ""}${v}%`, cls: v > 0 ? "delta-up" : "delta-down" };
}
function ppDelta(v) {
  if (!v) return { text: "그대로", cls: "delta-same" };
  return { text: `${v > 0 ? "+" : ""}${v}%p`, cls: v > 0 ? "delta-up" : "delta-down" };
}

function renderCompare(c) {
  const sub = $("compare-sub");
  const body = $("compare-body");
  clear(body);
  if (!c.ok) {
    sub.textContent = "그때와 지금을 비교하려면 메시지가 조금 더 필요해요.";
    body.append(h("div", { class: "empty" }, [h("p", { text: c.reason })]));
    return;
  }
  sub.textContent = c.mode === "years"
    ? `${c.a.label}과 ${c.b.label}을 비교했어요. 기간 길이가 달라 주당 메시지도 함께 봐요.`
    : `선택한 기간 안에서 대화를 앞부분(${dateLabel(c.a.startTs)}~${dateLabel(c.a.endTs)})과 뒷부분(${dateLabel(c.b.startTs)}~${dateLabel(c.b.endTs)})으로 나눠 비교했어요.`;
  const d = c.deltas;
  const rows = [
    { label: "메시지 수", a: `${formatNumber(c.a.count)}개`, b: `${formatNumber(c.b.count)}개`, d: pctDelta(d.countPct) },
    { label: "주당 메시지", a: `${c.a.perWeek}개`, b: `${c.b.perWeek}개`, d: pctDelta(d.perWeekPct) },
    { label: "평균 길이", a: `${c.a.avgLen}자`, b: `${c.b.avgLen}자`, d: pctDelta(d.avgLenPct) },
    { label: "이모지 쓴 메시지", a: `${c.a.emojiRate}%`, b: `${c.b.emojiRate}%`, d: ppDelta(d.emojiDiff) },
    { label: "ㅋㅋ 쓴 메시지", a: `${c.a.laughRate}%`, b: `${c.b.laughRate}%`, d: ppDelta(d.laughDiff) },
    { label: "밤 메시지", a: `${c.a.nightRate}%`, b: `${c.b.nightRate}%`, d: ppDelta(d.nightDiff) },
  ];
  const thead = h("thead", {}, [h("tr", {}, [
    h("th", { scope: "col", text: "지표" }),
    h("th", { scope: "col", text: c.a.label }),
    h("th", { scope: "col", text: c.b.label }),
    h("th", { scope: "col", text: "변화" }),
  ])]);
  const tbody = h("tbody", {}, rows.map((r) => h("tr", {}, [
    h("th", { scope: "row", text: r.label }),
    h("td", { text: r.a }),
    h("td", { text: r.b }),
    h("td", { class: r.d.cls, text: r.d.text }),
  ])));
  body.append(h("table", { class: "compare" }, [h("caption", { class: "sr-only", text: "그때와 지금 비교표" }), thead, tbody]));
}

export function renderReportView(a, compare, ctx) {
  renderHeader(a, ctx);
  renderCards(a);
  renderRhythm(a);
  renderHabits(a);
  renderCompare(compare);
  msg($("card-info"), "");
  drawCard($("card-canvas"), a);
  $("data-summary").textContent = `출처: ${ctx.state.source || "가져온 대화"} · 형식: ${formatLabel(ctx.parsed.format)} · 전체 ${formatNumber(a.allCount)}개 메시지 중 ‘${a.me}’ ${formatNumber(a.myCount)}개를 분석했어요.`;
  const chips = $("sender-chips");
  clear(chips);
  for (const s of a.senders) {
    chips.append(h("span", { class: "chip" }, [
      h("b", { text: `${s.name}${s.name === a.me ? " (나)" : ""}` }),
      h("span", { class: "count", text: `${formatNumber(s.count)}개` }),
    ]));
  }
  msg($("data-info"), "");
}
