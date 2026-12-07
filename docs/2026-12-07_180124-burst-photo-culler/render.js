// View helpers for the burst list. Pure string builders, easy to reason about.
import {
  KEEP,
  REJECT,
  formatClock,
  pickBestShot,
  relativeSharpness,
} from "./logic.js";

export function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function matchesFilter(photo, filter, decision) {
  if (filter === "keep") return decision === KEEP;
  if (filter === "reject") return decision === REJECT;
  if (filter === "pending") return decision !== KEEP && decision !== REJECT;
  return true;
}

export function visiblePhotos(groups, filter, decisions) {
  const out = [];
  for (const group of groups) {
    for (const photo of group) {
      if (matchesFilter(photo, filter, decisions[photo.id])) out.push(photo);
    }
  }
  return out;
}

function photoCard(photo, { decisions, selectedId, bestId, maxSharpness }) {
  const decision = decisions[photo.id] || "";
  const isBest = photo.id === bestId;
  const score = relativeSharpness(photo.sharpness, maxSharpness);
  const classes = ["photo-card"];
  if (decision === KEEP) classes.push("is-keep");
  if (decision === REJECT) classes.push("is-reject");
  if (photo.id === selectedId) classes.push("is-selected");
  if (isBest) classes.push("is-best");

  const badges = [];
  if (isBest) badges.push('<span class="badge best">추천</span>');
  if (decision === KEEP) badges.push('<span class="badge keep-badge">유지</span>');
  if (decision === REJECT) badges.push('<span class="badge reject-badge">제외</span>');

  const thumb = photo.thumb
    ? `<img src="${photo.thumb}" alt="" loading="lazy" decoding="async" />`
    : '<div class="thumb-placeholder">미리보기 없음</div>';

  const label = `${photo.name}, ${formatClock(photo.takenAt)}, 선명도 ${score}${
    isBest ? ", 추천 컷" : ""
  }`;

  return `
    <article class="${classes.join(" ")}" data-photo-id="${escapeHtml(photo.id)}"
      tabindex="-1" aria-label="${escapeHtml(label)}">
      <div class="photo-thumb">
        ${thumb}
        <div class="badges">${badges.join("")}</div>
      </div>
      <div class="photo-body">
        <p class="photo-name" title="${escapeHtml(photo.name)}">${escapeHtml(photo.name)}</p>
        <div class="photo-meta">
          <span>${formatClock(photo.takenAt)}</span>
          <span class="sharpness" title="흐림 판정 참고용 상대 선명도">
            <span class="sharpness-bar"><span style="width:${score}%"></span></span>
            ${score}
          </span>
        </div>
        <div class="photo-actions">
          <button type="button" class="keep" data-action="keep" data-id="${escapeHtml(photo.id)}"
            aria-pressed="${decision === KEEP}">유지</button>
          <button type="button" class="reject" data-action="reject" data-id="${escapeHtml(photo.id)}"
            aria-pressed="${decision === REJECT}">제외</button>
        </div>
      </div>
    </article>`;
}

export function buildBurstsHtml(groups, options) {
  const { decisions, filter, selectedId } = options;
  const maxSharpness = Math.max(
    0,
    ...groups.flatMap((group) => group.map((photo) => photo.sharpness || 0))
  );
  const chunks = [];
  groups.forEach((group, index) => {
    const shown = group.filter((photo) =>
      matchesFilter(photo, filter, decisions[photo.id])
    );
    if (!shown.length) return;
    const bestId = pickBestShot(group);
    const first = group[0];
    const cards = shown
      .map((photo) =>
        photoCard(photo, {
          decisions,
          selectedId,
          bestId,
          maxSharpness,
        })
      )
      .join("");
    chunks.push(`
      <section class="burst" aria-label="버스트 ${index + 1}">
        <div class="burst-head">
          <h3 class="burst-title">버스트 ${index + 1}
            <span class="burst-time">${formatClock(first.takenAt)} · ${group.length}장</span>
          </h3>
          <button type="button" class="best-button" data-action="best" data-burst="${index}"
            aria-label="버스트 ${index + 1}에서 베스트 컷만 남기기">베스트만 남기기</button>
        </div>
        <div class="photo-grid">${cards}</div>
      </section>`);
  });

  if (!chunks.length) {
    return `<div class="filter-empty">
      <p>이 필터에 해당하는 사진이 없습니다.</p>
      <p>다른 필터를 선택하거나 사진을 더 추가해 보세요.</p>
    </div>`;
  }
  return chunks.join("");
}
