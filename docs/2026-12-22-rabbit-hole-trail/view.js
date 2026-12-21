import { TAGS, tagById, computeStats } from "./logic.js";
import { edgePath } from "./layout.js";
import { el, svgEl, clear, formatWhen, appendHighlighted } from "./dom.js";

export function renderTagOptions(container, selected = "lead") {
  clear(container);
  for (const tag of TAGS) {
    const input = el("input", {
      type: "radio",
      name: "tag",
      value: tag.id,
      checked: selected === tag.id,
    });
    const label = el("label", { class: `tag-option tag-${tag.id}` }, [
      input,
      el("span", {}, [el("strong", { text: tag.label }), el("small", { text: tag.hint })]),
    ]);
    container.appendChild(label);
  }
}

export function renderTagFilter(select) {
  clear(select);
  select.appendChild(el("option", { value: "all", text: "모든 태그" }));
  for (const tag of TAGS) select.appendChild(el("option", { value: tag.id, text: tag.label }));
}

export function renderTrailSelect(select, state) {
  clear(select);
  if (!state.trails.length) {
    select.appendChild(el("option", { value: "", text: "트레일 없음" }));
    select.disabled = true;
    return;
  }
  select.disabled = false;
  for (const trail of state.trails) {
    select.appendChild(
      el("option", {
        value: trail.id,
        text: `${trail.title} (${trail.findings.length})`,
      }),
    );
  }
  const active = state.activeTrailId ?? state.trails[0].id;
  select.value = state.trails.some((t) => t.id === active) ? active : state.trails[0].id;
}

export function renderSearchTrailFilter(select, state) {
  const previous = select.value || "all";
  clear(select);
  select.appendChild(el("option", { value: "all", text: "모든 트레일" }));
  for (const trail of state.trails) {
    select.appendChild(el("option", { value: trail.id, text: trail.title }));
  }
  select.value = state.trails.some((t) => t.id === previous) ? previous : "all";
}

export function renderParentOptions(select, trail, { editingId = null, selectedId } = {}) {
  const previous = select.value;
  clear(select);
  select.appendChild(el("option", { value: "", text: "새 갈래로 시작 (연결 없음)" }));
  trail.findings.forEach((finding, index) => {
    if (finding.id === editingId) return;
    select.appendChild(
      el("option", {
        value: finding.id,
        text: `${index + 1}. ${finding.title.slice(0, 56)}`,
      }),
    );
  });
  const candidates = new Set([...select.options].map((o) => o.value));
  const wanted = selectedId !== undefined ? selectedId : previous;
  if (wanted && candidates.has(wanted)) {
    select.value = wanted;
  } else {
    const fallback = editingId
      ? trail.findings.find((f) => f.id === editingId)?.parentId ?? ""
      : (trail.findings.at(-1)?.id ?? "");
    select.value = candidates.has(fallback) ? fallback : "";
  }
}

function nodeLabel(node, tag) {
  const titleX = node.x + 18;
  const titleStart = node.y - (node.title.lines.length > 1 ? 17 : 5);
  const children = [];
  node.title.lines.forEach((line, index) => {
    children.push(
      svgEl("text", {
        x: titleX,
        y: titleStart + index * 18,
        class: "node-title",
        "font-size": 17.5,
        "font-weight": 700,
        fill: "#2b2620",
        text: line,
      }),
    );
  });
  const noteY = titleStart + node.title.lines.length * 18 + 1;
  if (node.note.lines.length) {
    children.push(
      svgEl("text", {
        x: titleX,
        y: noteY,
        "font-size": 14.5,
        fill: "#6f6659",
        text: node.note.lines[0],
      }),
    );
  }
  const metaY = noteY + (node.note.lines.length ? 15 : 11);
  children.push(
    svgEl("text", {
      x: titleX,
      y: metaY,
      "font-size": 13,
      "font-weight": 600,
      fill: tag.color,
      text: `${node.finding.domain} · ${tag.label}`,
    }),
  );
  return children;
}

export function renderMap(svg, trail, layout, selectedId) {
  clear(svg);
  svg.setAttribute("viewBox", `0 0 ${layout.width} ${layout.height}`);
  svg.setAttribute("role", "group");
  svg.setAttribute("aria-labelledby", "map-title");
  svg.setAttribute("aria-describedby", "map-desc");

  const title = svgEl("title", { id: "map-title" });
  title.textContent = `${trail.title} 탐색 궤적`;
  svg.appendChild(title);

  for (const edge of layout.edges) {
    svg.appendChild(
      svgEl("path", {
        d: edgePath(edge),
        fill: "none",
        stroke: "#c9bcaa",
        "stroke-width": 1.6,
      }),
    );
  }

  for (const node of layout.nodes) {
    const tag = tagById(node.finding.tag);
    const group = svgEl("g", {
      class: `map-node tag-${tag.id}${node.id === selectedId ? " is-selected" : ""}`,
      "data-id": node.id,
      tabindex: "0",
      role: "button",
      "aria-label": `${node.index + 1}번째 발견: ${node.finding.title}. ${tag.label}. Enter를 누르면 선택합니다.`,
    });
    if (node.id === selectedId) {
      group.appendChild(
        svgEl("rect", {
          x: 6,
          y: node.y - 31,
          width: layout.width - 12,
          height: 70,
          rx: 9,
          fill: "#f0e0cc",
          opacity: 0.7,
        }),
      );
    }
    group.appendChild(
      svgEl("rect", {
        class: "node-hit",
        x: 4,
        y: node.y - 33,
        width: layout.width - 8,
        height: 74,
        rx: 9,
        fill: "transparent",
      }),
    );
    group.appendChild(
      svgEl("circle", {
        cx: node.x,
        cy: node.y,
        r: 11,
        fill: "#fdfaf4",
        stroke: tag.color,
        "stroke-width": 2,
        class: "node-ring",
      }),
    );
    group.appendChild(svgEl("circle", { cx: node.x, cy: node.y, r: 7.5, fill: tag.color }));
    group.appendChild(
      svgEl("text", {
        x: node.x,
        y: node.y + 3,
        "text-anchor": "middle",
        "font-size": 11,
        "font-weight": 700,
        fill: "#ffffff",
        text: String(node.index + 1),
      }),
    );
    const label = svgEl("g", { class: "node-label" }, nodeLabel(node, tag));
    group.appendChild(label);
    group.appendChild(
      svgEl("circle", {
        class: "node-handle",
        cx: node.x,
        cy: node.y,
        r: 24,
        fill: "transparent",
      }),
    );
    svg.appendChild(group);
  }
}

export function renderFindings(list, trail, selectedId) {
  clear(list);
  trail.findings.forEach((finding, index) => {
    const tag = tagById(finding.tag);
    const parent = finding.parentId
      ? trail.findings.find((f) => f.id === finding.parentId)
      : null;
    const card = el("li", {
      class: `finding-card tag-${tag.id}${finding.id === selectedId ? " is-selected" : ""}`,
      dataset: { id: finding.id },
    });
    const top = el("div", { class: "finding-top" }, [
      el("span", { class: "tag-chip", text: tag.label }),
      el("span", { text: `${index + 1}번째` }),
      el("span", { text: finding.domain }),
      el("span", { text: formatWhen(finding.createdAt) }),
    ]);
    const heading = el("h3", {}, [
      el("a", {
        href: finding.url,
        target: "_blank",
        rel: "noopener noreferrer",
        text: finding.title,
      }),
    ]);
    const note = finding.note ? el("p", { class: "finding-note", text: finding.note }) : null;
    const parentLine = parent
      ? el("p", {
          class: "finding-parent",
          text: `↳ ${trail.findings.indexOf(parent) + 1}번째 “${parent.title}”에서 이어짐`,
        })
      : null;
    const actions = el("div", { class: "finding-actions" }, [
      el("button", {
        type: "button",
        class: "small ghost",
        dataset: { action: "edit", id: finding.id },
        text: "수정",
      }),
      el("button", {
        type: "button",
        class: "small ghost danger-text",
        dataset: { action: "delete", id: finding.id },
        "aria-label": `${finding.title} 삭제`,
        text: "삭제",
      }),
    ]);
    card.append(top, heading);
    if (note) card.appendChild(note);
    if (parentLine) card.appendChild(parentLine);
    card.appendChild(actions);
    list.appendChild(card);
  });
}

export function renderStats(trail, refs) {
  const stats = computeStats(trail);
  refs.total.textContent = `${stats.total}개`;
  clear(refs.tags);
  for (const tag of TAGS) {
    const count = stats.byTag[tag.id];
    const percent = stats.total ? Math.round((count / stats.total) * 100) : 0;
    refs.tags.appendChild(
      el("div", { class: `stat-row tag-${tag.id}` }, [
        el("span", { class: "stat-label", text: tag.label }),
        el("span", { class: "stat-track" }, [
          el("span", {
            class: "stat-fill",
            style: { width: `${percent}%` },
            "aria-hidden": "true",
          }),
        ]),
        el("span", { class: "stat-num", text: String(count) }),
      ]),
    );
  }
  clear(refs.domains);
  for (const item of stats.byDomain) {
    refs.domains.appendChild(
      el("span", { class: "domain-pill" }, [
        el("strong", { text: item.domain }),
        ` ${item.count}`,
      ]),
    );
  }
  refs.empty.hidden = stats.total > 0;
}

export function renderSearchResults(refs, state, results, query) {
  clear(refs.results);
  refs.count.textContent = `${results.length}개`;
  if (!state.trails.length) {
    refs.empty.textContent = "저장된 트레일이 없어요. 먼저 트레일을 만들어 보세요.";
    refs.empty.hidden = false;
    return;
  }
  if (!results.length) {
    refs.empty.textContent = "조건에 맞는 발견이 없어요. 검색어나 필터를 바꿔 보세요.";
    refs.empty.hidden = false;
    return;
  }
  refs.empty.hidden = true;
  for (const result of results) {
    const tag = tagById(result.finding.tag);
    const title = el("div", { class: "search-result-title" });
    appendHighlighted(title, result.finding.title, query);
    const meta = el("div", {
      class: "search-result-meta",
      text: `${result.trailTitle} · ${result.finding.domain} · ${tag.label}`,
    });
    const main = el("div", { class: "search-result-main" }, [title, meta]);
    if (result.finding.note) {
      const note = el("div", { class: "search-result-meta" });
      appendHighlighted(note, result.finding.note.slice(0, 110), query);
      main.appendChild(note);
    }
    const open = el("button", {
      type: "button",
      class: "small ghost",
      dataset: { action: "open", trail: result.trailId, id: result.finding.id },
      text: "열기",
    });
    refs.results.appendChild(el("div", { class: "search-result" }, [main, open]));
  }
}
