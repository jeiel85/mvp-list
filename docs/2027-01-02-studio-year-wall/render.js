import * as L from "./logic.js";
import { h, clear, appendChildren } from "./dom.js";

export const LANE_H = 34;

const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"];
const TYPE_KO = { project: "프로젝트", vacation: "휴무" };

function pct(fraction, digits = 4) {
  return `${(fraction * 100).toFixed(digits)}%`;
}

function spanDays(item) {
  return item.endIdx - item.startIdx + 1;
}

export function renderCapacityMetrics(container, cap) {
  clear(container);
  const metrics = [
    {
      cls: "",
      label: "작업 가능 주간",
      value: L.formatWeeks(cap.workingDays),
      unit: "주",
      sub: `${cap.workingDays}일 · 주말·공휴일 제외`,
    },
    {
      cls: "metric-free",
      label: "남은 자유 주간",
      value: L.formatWeeks(cap.freeDays),
      unit: "주",
      sub: `${cap.freeDays}일 남음`,
    },
    {
      cls: "",
      label: "프로젝트 배정",
      value: L.formatWeeks(cap.projectDays),
      unit: "주",
      sub: `${cap.projectDays}일`,
    },
    {
      cls: "",
      label: "휴무 사용",
      value: L.formatWeeks(cap.vacationDays),
      unit: "주",
      sub: `${cap.vacationDays}일`,
    },
    {
      cls: "",
      label: "제외된 날",
      value: String(cap.weekendDays + cap.holidayWeekdays),
      unit: "일",
      sub: `주말 ${cap.weekendDays}일 · 공휴일 ${cap.holidayWeekdays}일`,
    },
  ];
  const frag = document.createDocumentFragment();
  for (const m of metrics) {
    frag.append(
      h(
        "li",
        { class: `metric ${m.cls}`.trim() },
        h("span", { class: "metric-label", text: m.label }),
        h("span", { class: "metric-value" }, m.value, h("small", { text: m.unit })),
        h("span", { class: "metric-sub", text: m.sub })
      )
    );
  }
  container.append(frag);
}

export function renderMonthOverview(container, cap) {
  clear(container);
  const frag = document.createDocumentFragment();
  for (const m of cap.months) {
    const title = `${m.month}월: 작업 가능 ${m.workingDays}일, 자유 ${m.freeDays}일 (${L.formatWeeks(m.freeDays)}주)`;
    frag.append(
      h(
        "li",
        { class: `month-chip${m.freeDays === 0 ? " is-full" : ""}`, title },
        h("span", { class: "mc-month", text: `${m.month}월` }),
        h("span", { class: "mc-weeks", text: `${L.formatWeeks(m.freeDays)}주` }),
        h("span", { class: "mc-days", text: `자유 ${m.freeDays}일` })
      )
    );
  }
  container.append(frag);
}

export function renderLegend(container, yearItems, cap) {
  clear(container);
  const projects = yearItems.filter((item) => item.type === "project");
  const vacations = yearItems.filter((item) => item.type === "vacation");
  if (projects.length === 0) {
    container.append(
      h("span", { class: "legend-empty", text: "프로젝트가 없으면 여기에 색상 범례가 표시됩니다." })
    );
  }
  for (const item of projects) {
    container.append(
      h(
        "span",
        { class: "legend-item", role: "listitem" },
        h("span", { class: "legend-swatch", style: { "--swatch": item.color, background: item.color }, "aria-hidden": "true" }),
        h("span", { text: item.name }),
        h("span", { class: "legend-meta", text: `· ${L.formatRange(item.start, item.end)} · ${spanDays(item)}일` })
      )
    );
  }
  container.append(
    h(
      "span",
      { class: "legend-item", role: "listitem" },
      h("span", { class: "legend-swatch swatch-vacation", "aria-hidden": "true" }),
      h("span", { text: "휴무" }),
      h("span", { class: "legend-meta", text: `· ${vacations.length}개 · ${cap.vacationDays}일` })
    ),
    h(
      "span",
      { class: "legend-item", role: "listitem" },
      h("span", { class: "legend-swatch swatch-weekend", "aria-hidden": "true" }),
      h("span", { text: "주말" })
    ),
    h(
      "span",
      { class: "legend-item", role: "listitem" },
      h("span", { class: "legend-swatch swatch-holiday", "aria-hidden": "true" }),
      h("span", { text: "공휴일" }),
      h("span", { class: "legend-meta", text: cap.holidayWeekdays ? `· ${cap.holidayWeekdays}일` : "· 미적용" })
    )
  );
}

function buildBar(item, year, selectedId) {
  const n = L.daysInYear(year);
  const typeLabel = TYPE_KO[item.type] || "일정";
  const days = spanDays(item);
  return h(
    "div",
    {
      class: `bar ${item.type === "vacation" ? "bar-vacation" : "bar-project"}${item.id === selectedId ? " is-selected" : ""}`,
      role: "button",
      tabindex: "0",
      dataset: { id: item.id },
      "aria-label": `${typeLabel} ${item.name}, ${item.start}부터 ${item.end}까지 ${days}일. Enter로 편집, 화살표로 이동.`,
      title: `${item.name} · ${L.formatRange(item.start, item.end)}`,
      style: {
        left: pct(item.startIdx / n),
        width: pct(days / n),
        top: `${item.lane * LANE_H + 4}px`,
        "--bar-color": item.color,
      },
    },
    h("span", { class: "bar-handle start", "aria-hidden": "true" }),
    h("span", { class: "bar-label", text: item.name }),
    h("span", { class: "bar-handle end", "aria-hidden": "true" })
  );
}

export function renderWall(refs, state, selectedId, widthPx) {
  const { wall, monthsEl, dayBgEl, bodyEl, projectLanesEl, vacationLanesEl, projectCountEl, vacationCountEl } = refs;
  const year = state.year;
  const n = L.daysInYear(year);
  const holidayMap = L.getHolidayMap(year, state.holidayPreset);
  const yearItems = L.itemsInYear(state.items, year);
  const projectLanes = L.assignLanes(yearItems.filter((i) => i.type === "project"));
  const vacationLanes = L.assignLanes(yearItems.filter((i) => i.type === "vacation"));
  const cap = L.computeCapacity(year, state.holidayPreset, state.items);

  wall.style.width = `${widthPx}px`;

  clear(monthsEl);
  clear(dayBgEl);
  clear(projectLanesEl);
  clear(vacationLanesEl);
  bodyEl.querySelectorAll(".today-line").forEach((el) => el.remove());

  const monthFrag = document.createDocumentFragment();
  for (let m = 1; m <= 12; m++) {
    const dim = L.daysInMonth(year, m);
    const monthCap = cap.months[m - 1];
    const freeText = monthCap.freeDays === 0 ? "꽉 참" : `여유 ${monthCap.freeDays}일`;
    monthFrag.append(
      h(
        "div",
        {
          class: "month-block",
          style: { width: pct(dim / n) },
          title: `${m}월 · 자유 ${monthCap.freeDays}일 (${L.formatWeeks(monthCap.freeDays)}주)`,
        },
        h("span", { class: "month-name", text: `${m}월` }),
        h("span", { class: `month-free${monthCap.freeDays === 0 ? " is-zero" : ""}`, text: freeText })
      )
    );
  }
  monthsEl.append(monthFrag);

  const dayFrag = document.createDocumentFragment();
  for (let i = 0; i < n; i++) {
    const iso = L.isoFromIndex(year, i);
    const wd = L.weekdayOfISO(iso);
    const holidayName = holidayMap.get(iso);
    const parsed = L.parseISO(iso);
    const weekend = wd === 0 || wd === 6;
    const classes = ["day"];
    if (weekend) classes.push("weekend");
    if (holidayName) classes.push("holiday");
    if (parsed.day === 1 && i > 0) classes.push("month-start");
    const label = `${parsed.month}월 ${parsed.day}일 (${WEEKDAY_KO[wd]})${holidayName ? ` · ${holidayName}` : ""}`;
    dayFrag.append(
      h("div", {
        class: classes.join(" "),
        title: label,
        style: { left: pct(i / n), width: pct(1 / n) },
      })
    );
  }
  dayBgEl.append(dayFrag);

  const todayIdx = L.dayIndexInYear(new Date().toISOString().slice(0, 10), year);
  if (todayIdx !== null) {
    bodyEl.append(
      h(
        "div",
        { class: "today-line", style: { left: pct((todayIdx + 0.5) / n) }, "aria-hidden": "true" },
        h("span", { text: "오늘" })
      )
    );
  }

  projectCountEl.textContent = `프로젝트 ${projectLanes.placed.length}개`;
  vacationCountEl.textContent = `휴무 ${vacationLanes.placed.length}개`;
  projectLanesEl.style.height = projectLanes.laneCount ? `${projectLanes.laneCount * LANE_H + 8}px` : "58px";
  vacationLanesEl.style.height = vacationLanes.laneCount ? `${vacationLanes.laneCount * LANE_H + 8}px` : "58px";

  if (projectLanes.laneCount === 0) {
    projectLanesEl.append(
      h("p", { class: "wall-empty", text: "아직 프로젝트가 없습니다. 아래 폼에서 추가하거나 빈 벽을 드래그해 보세요." })
    );
  } else {
    const frag = document.createDocumentFragment();
    for (const item of projectLanes.placed) frag.append(buildBar(item, year, selectedId));
    projectLanesEl.append(frag);
  }

  if (vacationLanes.laneCount === 0) {
    vacationLanesEl.append(
      h("p", { class: "wall-empty", text: "등록된 휴무가 없습니다. 휴가나 휴무 기간을 추가해 보세요." })
    );
  } else {
    const frag = document.createDocumentFragment();
    for (const item of vacationLanes.placed) frag.append(buildBar(item, year, selectedId));
    vacationLanesEl.append(frag);
  }
}

export function renderItemList(container, yearItems, selectedId) {
  clear(container);
  const frag = document.createDocumentFragment();
  for (const item of yearItems) {
    const days = spanDays(item);
    const clipped = item.clippedStart || item.clippedEnd;
    const meta = `${TYPE_KO[item.type]} · ${L.formatRange(item.start, item.end)} · ${days}일${clipped ? " · 연도 경계에서 잘림" : ""}`;
    frag.append(
      h(
        "li",
        { class: `item-row${item.id === selectedId ? " is-selected" : ""}` },
        h("span", {
          class: `item-dot${item.type === "vacation" ? " is-vacation" : ""}`,
          style: item.type === "vacation" ? {} : { background: item.color },
          "aria-hidden": "true",
        }),
        h(
          "span",
          { class: "item-main" },
          h("span", { class: "item-name", text: item.name }),
          h("span", { class: "item-meta", text: meta })
        ),
        h(
          "span",
          { class: "item-actions" },
          h("button", {
            type: "button",
            class: "btn btn-small",
            dataset: { action: "edit", id: item.id },
            "aria-label": `${item.name} 편집`,
            text: "편집",
          }),
          h("button", {
            type: "button",
            class: "btn btn-small btn-ghost",
            dataset: { action: "delete", id: item.id },
            "aria-label": `${item.name} 삭제`,
            text: "삭제",
          })
        )
      )
    );
  }
  container.append(frag);
}

function formatPrintDate(iso) {
  const p = L.parseISO(iso);
  return p ? `${p.year}년 ${p.month}월 ${p.day}일` : iso;
}

export function renderPrintHead(container, state, cap, todayISO, presetLabel) {
  clear(container);
  const studio = state.studioName.trim() || "작업실";
  appendChildren(container, [
    h(
      "div",
      { class: "print-head-top" },
      h(
        "div",
        { class: "print-title" },
        h("p", { class: "print-title-kicker", text: "STUDIO YEAR WALL · 작업실 연간 벽" }),
        h("h1", { class: "print-title-name" }, studio, " ", h("span", { text: `${state.year}` })),
        h("p", {
          class: "print-title-sub",
          text: `${presetLabel} · 인쇄일 ${formatPrintDate(todayISO)}`,
        })
      ),
      h(
        "div",
        { class: "print-stats" },
        h("div", {
          class: "print-free",
          text: `남은 자유 ${L.formatWeeks(cap.freeDays)}주 (${cap.freeDays}일)`,
        }),
        h("div", {
          text: `작업 가능 ${L.formatWeeks(cap.workingDays)}주 (${cap.workingDays}일) · 프로젝트 ${cap.projectDays}일 · 휴무 ${cap.vacationDays}일`,
        }),
        h("div", {
          text: `제외: 주말 ${cap.weekendDays}일 · 공휴일 ${cap.holidayWeekdays}일`,
        })
      )
    ),
    h(
      "div",
      { class: "print-month-strip", "aria-hidden": "true" },
      cap.months.map((m) =>
        h(
          "div",
          { class: `print-month-cell${m.freeDays === 0 ? " is-zero" : ""}` },
          h("b", { text: `${m.month}월` }),
          h("span", { text: `${L.formatWeeks(m.freeDays)}주` }),
          h("small", { text: `자유 ${m.freeDays}일` })
        )
      )
    ),
  ]);
}
