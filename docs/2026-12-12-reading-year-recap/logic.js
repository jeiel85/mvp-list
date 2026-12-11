export class CsvImportError extends Error {
  constructor(message) {
    super(message);
    this.name = "CsvImportError";
  }
}

const DATE_FIELDS = ["Date Read", "Last Date Read", "Dates Read", "Finished At", "Read Date"];
const AUTHOR_FIELDS = ["Author", "Authors"];
const PAGES_FIELDS = ["Number of Pages", "Pages", "Page Count"];
const RATING_FIELDS = ["My Rating", "Star Rating", "Rating"];
const STATUS_FIELDS = ["Exclusive Shelf", "Read Status", "Status"];
const TAG_FIELDS = ["Bookshelves", "Tags", "Shelves"];
const SYSTEM_TAGS = new Set(["read", "currently-reading", "to-read", "did-not-finish", "읽음", "읽는 중", "읽을 예정"]);
const KNOWN_HEADERS = new Set([
  "title", "author", "authors", "my rating", "star rating", "rating",
  "number of pages", "pages", "page count", "exclusive shelf", "read status",
  "status", "date read", "last date read", "dates read", "finished at",
  "read date", "bookshelves", "tags", "shelves",
]);

const clean = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
const norm = (value) => clean(value).replace(/^\uFEFF/, "").toLowerCase();

function buildColumns(headers) {
  const index = new Map();
  headers.forEach((header, i) => {
    const key = norm(header);
    if (key && !index.has(key)) index.set(key, i);
  });
  return (...names) => {
    for (const name of names) {
      const i = index.get(norm(name));
      if (i !== undefined) return i;
    }
    return -1;
  };
}

export function parseCsv(text) {
  if (typeof text !== "string") throw new CsvImportError("CSV 내용을 읽지 못했어요.");
  const source = text.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  const pushField = () => { row.push(field); field = ""; };
  const pushRow = () => {
    pushField();
    if (row.some((cell) => cell.trim() !== "")) rows.push(row);
    row = [];
  };
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else field += ch;
    } else if (ch === '"') {
      if (field === "") quoted = true;
      else field += ch;
    } else if (ch === ",") pushField();
    else if (ch === "\n") pushRow();
    else if (ch === "\r") {
      if (source[i + 1] === "\n") i++;
      pushRow();
    } else field += ch;
  }
  if (field !== "" || row.length > 0) pushRow();
  return rows;
}

export function decodeCsvBuffer(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let text = new TextDecoder("utf-8").decode(bytes);
  if (text.includes("\uFFFD")) {
    try {
      const alternative = new TextDecoder("euc-kr").decode(bytes);
      if (!alternative.includes("\uFFFD")) text = alternative;
    } catch { /* keep utf-8 */ }
  }
  return text.replace(/^\uFEFF/, "");
}

export function detectSource(headers) {
  const set = new Set(headers.map(norm));
  const has = (...names) => names.some((name) => set.has(norm(name)));
  if (has("exclusive shelf", "my rating", "date read", "bookshelves")) return "goodreads";
  if (has("read status", "star rating", "last date read", "dates read", "authors")) return "storygraph";
  return "unknown";
}

function findHeaderRow(rows) {
  let bestIndex = 0;
  let bestScore = -1;
  rows.slice(0, 8).forEach((row, i) => {
    const score = row.reduce((sum, cell) => sum + (KNOWN_HEADERS.has(norm(cell)) ? 1 : 0), 0);
    if (score > bestScore) { bestScore = score; bestIndex = i; }
  });
  return bestScore >= 2 ? bestIndex : 0;
}

export function extractDates(value) {
  const text = String(value ?? "");
  const dates = [];
  const re = /(\d{4})[/.\-](\d{1,2})[/.\-](\d{1,2})/g;
  let match;
  while ((match = re.exec(text))) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year >= 1900 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      dates.push({ year, month, day });
    }
  }
  return dates;
}

export function parseReadDate(value) {
  const dates = extractDates(value);
  if (!dates.length) return null;
  return dates.sort((a, b) => a.year - b.year || a.month - b.month || a.day - b.day).at(-1);
}

function normalizeStatus(value) {
  const status = norm(value);
  if (!status) return "unknown";
  if (status.includes("currently")) return "currently-reading";
  if (status.includes("did not finish") || status.includes("dnf") || status.includes("abandon")) return "did-not-finish";
  if (status === "read" || status.includes("finished")) return "read";
  if (status.includes("to-read") || status.includes("to read") || status.includes("want")) return "to-read";
  return status.replace(/\s+/g, "-");
}

function toInt(value) {
  const match = String(value ?? "").replace(/[,\s]/g, "").match(/\d+(?:\.\d+)?/);
  if (!match) return 0;
  const number = Number(match[0]);
  return Number.isFinite(number) && number > 0 ? Math.round(number) : 0;
}

function toRating(value) {
  const match = String(value ?? "").replace(",", ".").match(/\d+(?:\.\d+)?/);
  const number = match ? Number(match[0]) : Number.NaN;
  if (!Number.isFinite(number) || number <= 0) return 0;
  return Math.min(5, Math.round(number * 4) / 4);
}

const splitList = (value) => String(value ?? "").split(/[,;]/).map(clean).filter(Boolean);

export function importCsv(text) {
  const rows = parseCsv(text);
  if (!rows.length) throw new CsvImportError("빈 파일이에요. CSV 내용을 확인해 주세요.");
  const headerRow = findHeaderRow(rows);
  const headers = rows[headerRow];
  const source = detectSource(headers);
  if (source === "unknown") {
    throw new CsvImportError("굿리즈 또는 스토리그래프에서 내보낸 CSV인지 확인해 주세요.");
  }
  const col = buildColumns(headers);
  const titleI = col("Title");
  if (titleI < 0) throw new CsvImportError("'Title' 열을 찾지 못했어요. 원본 CSV를 다시 내려받아 주세요.");
  const authorI = col(...AUTHOR_FIELDS);
  const pagesI = col(...PAGES_FIELDS);
  const ratingI = col(...RATING_FIELDS);
  const statusI = col(...STATUS_FIELDS);
  const tagI = col(...TAG_FIELDS);
  const dateIndexes = DATE_FIELDS.map((name) => col(name)).filter((i) => i >= 0);
  const books = [];
  let skipped = 0;
  let undatedRead = 0;

  for (const row of rows.slice(headerRow + 1)) {
    const title = clean(row[titleI]);
    if (!title) { skipped++; continue; }
    const status = normalizeStatus(statusI >= 0 ? row[statusI] : "");
    let readDate = null;
    for (const i of dateIndexes) {
      const parsed = parseReadDate(row[i]);
      if (parsed) { readDate = parsed; break; }
    }
    if (status === "read" && !readDate) undatedRead++;
    const tags = tagI >= 0 ? [...new Set(splitList(row[tagI]))] : [];
    books.push({
      title,
      author: clean(authorI >= 0 ? row[authorI] : "") || "작자 미상",
      pages: pagesI >= 0 ? toInt(row[pagesI]) : 0,
      rating: ratingI >= 0 ? toRating(row[ratingI]) : 0,
      status,
      readDate,
      tags,
    });
  }
  if (!books.length) throw new CsvImportError("책을 찾지 못했어요. 'Title' 열이 채워져 있는지 확인해 주세요.");
  if (!books.some((book) => book.readDate)) {
    throw new CsvImportError("완독 날짜가 있는 책이 없어요. 굿리즈의 'Date Read'처럼 읽은 날짜 열을 포함해 다시 내보내 주세요.");
  }
  return { source, books, skipped, undatedRead };
}

export function getYearOptions(books) {
  return [...new Set(books.filter((book) => book.readDate).map((book) => book.readDate.year))]
    .sort((a, b) => b - a);
}

function splitAuthors(value) {
  const parts = String(value ?? "").split(/\s*(?:,|;|&|\band\b)\s*/u).map(clean).filter(Boolean);
  return parts.length ? parts : ["작자 미상"];
}

export function computeRecap(books, year) {
  const targetYear = Number(year);
  const read = books.filter((book) => book.readDate && book.readDate.year === targetYear);
  const totalBooks = read.length;
  let totalPages = 0;
  let ratingSum = 0;
  let ratedCount = 0;
  const authorMap = new Map();
  const shelfMap = new Map();
  const monthly = Array.from({ length: 12 }, () => ({ count: 0, pages: 0 }));
  const ratingBuckets = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let longest = null;
  let bestRated = null;

  for (const book of read) {
    const pages = book.pages > 0 ? book.pages : 0;
    totalPages += pages;
    if (book.rating > 0) {
      ratingSum += book.rating;
      ratedCount++;
      ratingBuckets[Math.min(5, Math.max(1, Math.round(book.rating)))]++;
    }
    for (const name of splitAuthors(book.author)) {
      const author = authorMap.get(name) || { name, count: 0, pages: 0 };
      author.count++;
      author.pages += pages;
      authorMap.set(name, author);
    }
    for (const tag of book.tags || []) {
      if (!tag || SYSTEM_TAGS.has(norm(tag))) continue;
      const shelf = shelfMap.get(tag) || { name: tag, count: 0 };
      shelf.count++;
      shelfMap.set(tag, shelf);
    }
    monthly[book.readDate.month - 1].count++;
    monthly[book.readDate.month - 1].pages += pages;
    if (pages > 0 && (!longest || pages > longest.pages)) {
      longest = { title: book.title, pages, author: book.author };
    }
    if (book.rating > 0 && (!bestRated || book.rating > bestRated.rating
      || (book.rating === bestRated.rating && pages > bestRated.pages))) {
      bestRated = { title: book.title, author: book.author, rating: book.rating, pages };
    }
  }

  const topAuthors = [...authorMap.values()]
    .sort((a, b) => b.count - a.count || b.pages - a.pages || a.name.localeCompare(b.name, "ko"))
    .slice(0, 5);
  const topShelves = [...shelfMap.values()]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ko"))
    .slice(0, 6);
  const bestMonth = monthly.reduce(
    (best, current, i) => (current.count > best.count ? { month: i + 1, ...current } : best),
    { month: 1, count: 0, pages: 0 },
  );
  const monthsActive = monthly.filter((month) => month.count > 0).length;

  return {
    year: targetYear,
    totalBooks,
    totalPages,
    pagesPerBook: totalBooks ? Math.round(totalPages / totalBooks) : 0,
    uniqueAuthors: authorMap.size,
    averageRating: ratedCount ? Math.round((ratingSum / ratedCount) * 10) / 10 : 0,
    ratedCount,
    ratingBuckets,
    topAuthors,
    topShelves,
    monthly,
    monthsActive,
    bestMonth,
    longest,
    bestRated,
  };
}

export function formatNumber(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "0";
  const rounded = Math.round(number * 10) / 10;
  const [integer, decimal] = String(rounded).split(".");
  return integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (decimal ? `.${decimal}` : "");
}

export function recapToText(summary) {
  const lines = [`${summary.year}년 읽기 결산`, `${formatNumber(summary.totalBooks)}권 · ${formatNumber(summary.totalPages)}쪽`];
  if (summary.topAuthors[0]) lines.push(`가장 많이 읽은 작가: ${summary.topAuthors[0].name} (${summary.topAuthors[0].count}권)`);
  if (summary.ratedCount) lines.push(`평균 별점: ${summary.averageRating}점 (${summary.ratedCount}권)`);
  if (summary.bestMonth.count) lines.push(`가장 많이 읽은 달: ${summary.bestMonth.month}월 (${summary.bestMonth.count}권)`);
  if (summary.longest) lines.push(`가장 두꺼운 책: ${summary.longest.title} (${formatNumber(summary.longest.pages)}쪽)`);
  lines.push("— 읽기 결산");
  return lines.join("\n");
}
