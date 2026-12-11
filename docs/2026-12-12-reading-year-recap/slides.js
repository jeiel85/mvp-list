import { formatNumber } from "./logic.js";

const esc = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

function introSlide(summary) {
  const top = summary.topAuthors[0];
  const lead = top
    ? `${esc(top.name)} 작가의 책을 ${top.count}권 읽으며 가장 자주 만났어요.`
    : "한 권 한 권 쌓인 기록을 한 편의 이야기로 정리했어요.";
  return `<div class="slide-inner slide-intro">
    <p class="eyebrow">나의 독서 결산</p>
    <p class="year-display">${summary.year}</p>
    <h2 class="slide-title">${formatNumber(summary.totalBooks)}권의 책과<br>한 해를 보냈어요</h2>
    <p class="slide-lead">${lead}</p>
    <div class="intro-stamp" aria-hidden="true"><span>${formatNumber(summary.totalBooks)}</span><small>권</small></div>
  </div>`;
}

function numbersSlide(summary) {
  return `<div class="slide-inner">
    <p class="eyebrow">숫자로 보기</p>
    <h2 class="slide-title">한 해의 숫자</h2>
    <div class="stat-grid">
      <div class="stat"><span class="stat-value">${formatNumber(summary.totalBooks)}</span><span class="stat-label">완독한 책</span></div>
      <div class="stat"><span class="stat-value">${formatNumber(summary.totalPages)}</span><span class="stat-label">읽은 쪽</span></div>
      <div class="stat"><span class="stat-value">${formatNumber(summary.pagesPerBook)}</span><span class="stat-label">책 한 권 평균 쪽</span></div>
      <div class="stat"><span class="stat-value">${formatNumber(summary.uniqueAuthors)}</span><span class="stat-label">만난 작가</span></div>
    </div>
    <p class="footnote">${summary.monthsActive ? `${summary.monthsActive}개월 동안 책을 펼쳤어요.` : "내년에는 첫 장을 펼쳐 볼까요?"}</p>
  </div>`;
}

function authorsSlide(summary) {
  const max = Math.max(1, ...summary.topAuthors.map((author) => author.count));
  const items = summary.topAuthors.map((author, index) => {
    const width = Math.max(8, Math.round((author.count / max) * 100));
    return `<li>
      <div class="bar-row">
        <span class="rank">${index + 1}</span>
        <span class="bar-name">${esc(author.name)}</span>
        <span class="bar-count">${author.count}권</span>
      </div>
      <div class="bar-track" aria-hidden="true"><span class="bar-fill" style="--w:${width}%"></span></div>
    </li>`;
  }).join("");
  return `<div class="slide-inner">
    <p class="eyebrow">작가</p>
    <h2 class="slide-title">가장 자주 만난 작가</h2>
    ${items ? `<ol class="bar-list">${items}</ol>` : `<div class="empty-inline"><p>저자 정보가 없어요.</p></div>`}
    <p class="footnote">좋아하는 작가의 다음 책을 미리 찾아보셔도 좋아요.</p>
  </div>`;
}

function ratingsSlide(summary) {
  if (!summary.ratedCount) {
    return `<div class="slide-inner">
      <p class="eyebrow">별점</p>
      <h2 class="slide-title">별점으로 돌아보기</h2>
      <div class="empty-inline">
        <p>아직 별점을 남긴 책이 없어요.</p>
        <p>마음에 든 책에 별을 남기면 다음 결산이 더 풍성해져요.</p>
      </div>
    </div>`;
  }
  const filled = Math.round(summary.averageRating);
  const stars = "★".repeat(filled) + "☆".repeat(Math.max(0, 5 - filled));
  const rows = [5, 4, 3, 2, 1].map((score) => {
    const count = summary.ratingBuckets[score] || 0;
    const max = Math.max(1, ...Object.values(summary.ratingBuckets));
    const width = count ? Math.max(6, Math.round((count / max) * 100)) : 0;
    return `<li>
      <span class="rating-label">${score}점</span>
      <span class="rating-track" aria-hidden="true"><span style="--w:${width}%"></span></span>
      <span class="rating-count">${count}</span>
    </li>`;
  }).join("");
  return `<div class="slide-inner">
    <p class="eyebrow">별점</p>
    <h2 class="slide-title">별점으로 돌아보기</h2>
    <div class="rating-hero">
      <p class="rating-number"><strong>${summary.averageRating}</strong><span>/ 5</span></p>
      <p class="stars" aria-hidden="true">${stars}</p>
      <p class="rating-note">${summary.ratedCount}권에 별점을 남겼어요.</p>
    </div>
    <ul class="rating-dist" aria-label="별점 분포">${rows}</ul>
  </div>`;
}

function paceSlide(summary) {
  const max = Math.max(1, ...summary.monthly.map((month) => month.count));
  const columns = summary.monthly.map((month, index) => {
    const height = month.count ? Math.max(10, Math.round((month.count / max) * 100)) : 0;
    return `<div class="month-col">
      <div class="month-bar" style="--h:${height}%" title="${index + 1}월 ${month.count}권">
        <span>${month.count || ""}</span>
      </div>
      <span class="month-label">${index + 1}</span>
    </div>`;
  }).join("");
  const best = summary.bestMonth;
  return `<div class="slide-inner">
    <p class="eyebrow">페이스</p>
    <h2 class="slide-title">${best.count ? `${best.month}월에 가장 많이 읽었어요` : "한 해의 독서 페이스"}</h2>
    <div class="month-chart" role="img" aria-label="월별 완독 권수 그래프">${columns}</div>
    <div class="pace-note">
      <span><strong>${formatNumber(summary.totalBooks / 12)}</strong>권</span>
      <span>월평균 완독</span>
      <span><strong>${summary.monthsActive}</strong>개월</span>
      <span>책을 든 달</span>
    </div>
  </div>`;
}

function highlightsSlide(summary) {
  const cards = [];
  if (summary.longest) {
    cards.push(`<div class="highlight-card">
      <span class="tag">가장 두꺼운 책</span>
      <strong>${esc(summary.longest.title)}</strong>
      <span>${formatNumber(summary.longest.pages)}쪽</span>
    </div>`);
  }
  if (summary.bestRated) {
    cards.push(`<div class="highlight-card">
      <span class="tag">가장 높은 별점</span>
      <strong>${esc(summary.bestRated.title)}</strong>
      <span>${summary.bestRated.rating}점</span>
    </div>`);
  }
  const shelves = summary.topShelves.map((shelf) => (
    `<li>${esc(shelf.name)}<span>${shelf.count}</span></li>`
  )).join("");
  return `<div class="slide-inner">
    <p class="eyebrow">기억</p>
    <h2 class="slide-title">기억에 남는 책</h2>
    ${cards.length ? `<div class="highlight-grid">${cards.join("")}</div>` : `<div class="empty-inline"><p>책 정보가 조금 더 있으면 하이라이트를 만들 수 있어요.</p></div>`}
    ${shelves ? `<ul class="shelf-cloud" aria-label="많이 붙인 서재 태그">${shelves}</ul>` : ""}
  </div>`;
}

function finaleSlide(summary) {
  return `<div class="slide-inner slide-finale">
    <p class="eyebrow">마무리</p>
    <h2 class="slide-title">${summary.year}년의 독서를<br>한 장에 담았어요</h2>
    <p class="slide-lead">${formatNumber(summary.totalBooks)}권 · ${formatNumber(summary.totalPages)}쪽${summary.ratedCount ? ` · 평균 ${summary.averageRating}점` : ""}</p>
    <div class="mini-poster" aria-hidden="true">
      <span class="mini-year">${summary.year}</span>
      <strong>${formatNumber(summary.totalBooks)}</strong>
      <span>권의 책</span>
      <small>읽기 결산</small>
    </div>
    <p class="footnote">아래 <b>포스터 PNG 저장</b>을 누르면 고해상도 이미지로 내려받아요.<br>기록은 이 브라우저에만 저장되고 어디에도 전송되지 않아요.</p>
  </div>`;
}

export function buildSlides(summary) {
  return [
    { label: "표지", html: introSlide(summary) },
    { label: "숫자", html: numbersSlide(summary) },
    { label: "작가", html: authorsSlide(summary) },
    { label: "별점", html: ratingsSlide(summary) },
    { label: "페이스", html: paceSlide(summary) },
    { label: "기억", html: highlightsSlide(summary) },
    { label: "마무리", html: finaleSlide(summary) },
  ];
}
