import test from "node:test";
import assert from "node:assert/strict";
import {
  CsvImportError,
  computeRecap,
  decodeCsvBuffer,
  detectSource,
  extractDates,
  formatNumber,
  getYearOptions,
  importCsv,
  parseCsv,
  parseReadDate,
  recapToText,
} from "./logic.js";

const goodreadsCsv = `Title,Author,Number of Pages,My Rating,Exclusive Shelf,Date Read,Bookshelves
"별, 그리고 우리",문소라,356,5,read,2026/03/08,"소설, 로맨스"
작은 회고록,정하늘,248,4,read,2026/02/19,에세이
아직 오지 않은 봄,문소라,360,0,to-read,,소설
작년의 정원,정하늘,252,4,read,2025/12/12,에세이
`;

test("parseCsv handles quoted commas and escaped quotes", () => {
  const rows = parseCsv('a,b\n"x, y","he said ""hi"""\n');
  assert.deepEqual(rows, [["a", "b"], ["x, y", 'he said "hi"']]);
});

test("parseCsv keeps quoted newlines inside one field", () => {
  const rows = parseCsv('a,b\n"line1\nline2",c');
  assert.deepEqual(rows, [["a", "b"], ["line1\nline2", "c"]]);
});

test("parseCsv strips BOM and skips blank lines", () => {
  const rows = parseCsv("\uFEFFa,b\r\n\r\n1,2\r\n");
  assert.deepEqual(rows, [["a", "b"], ["1", "2"]]);
});

test("parseCsv rejects non-text input", () => {
  assert.throws(() => parseCsv(null), CsvImportError);
});

test("detectSource recognises Goodreads, StoryGraph and unknown headers", () => {
  assert.equal(detectSource(["Title", "Author", "My Rating", "Exclusive Shelf"]), "goodreads");
  assert.equal(detectSource(["Title", "Authors", "Star Rating", "Read Status"]), "storygraph");
  assert.equal(detectSource(["Name", "Comment"]), "unknown");
});

test("parseReadDate returns the latest date in a range", () => {
  assert.deepEqual(parseReadDate("2026/04/01-2026/04/05"), { year: 2026, month: 4, day: 5 });
  assert.deepEqual(parseReadDate("2026-01-09"), { year: 2026, month: 1, day: 9 });
  assert.equal(parseReadDate("아직 읽지 않음"), null);
});

test("extractDates ignores impossible months", () => {
  assert.deepEqual(extractDates("2026/13/01 and 2026/02/03"), [{ year: 2026, month: 2, day: 3 }]);
});

test("importCsv normalises a Goodreads export", () => {
  const result = importCsv(goodreadsCsv);
  assert.equal(result.source, "goodreads");
  assert.equal(result.books.length, 4);
  assert.equal(result.skipped, 0);
  assert.equal(result.undatedRead, 0);
  const first = result.books[0];
  assert.equal(first.title, "별, 그리고 우리");
  assert.equal(first.author, "문소라");
  assert.equal(first.pages, 356);
  assert.equal(first.rating, 5);
  assert.equal(first.status, "read");
  assert.deepEqual(first.readDate, { year: 2026, month: 3, day: 8 });
  assert.deepEqual(first.tags, ["소설", "로맨스"]);
  assert.equal(result.books[2].status, "to-read");
  assert.equal(result.books[2].readDate, null);
});

test("importCsv normalises a StoryGraph export and date ranges", () => {
  const csv = `Title,Authors,Pages,Star Rating,Read Status,Last Date Read,Dates Read,Tags
작은 행성의 밤,오세린,352,4.5,read,2026/03/02,,SF
파도 아래 우편함,문소라,324,5,read,,2026/04/01-2026/04/05,"소설, 힐링"
`;
  const result = importCsv(csv);
  assert.equal(result.source, "storygraph");
  assert.equal(result.books.length, 2);
  assert.equal(result.books[0].rating, 4.5);
  assert.equal(result.books[0].pages, 352);
  assert.deepEqual(result.books[1].readDate, { year: 2026, month: 4, day: 5 });
});

test("importCsv reports clear errors for unusable files", () => {
  assert.throws(() => importCsv(""), (error) => error instanceof CsvImportError && /빈 파일/.test(error.message));
  assert.throws(() => importCsv("Name,Comment\nA,B"), (error) => error instanceof CsvImportError && /굿리즈/.test(error.message));
  assert.throws(
    () => importCsv("Title,Author,Exclusive Shelf,Date Read\n책,작가,read,\n"),
    (error) => error instanceof CsvImportError && /완독 날짜/.test(error.message),
  );
});

test("decodeCsvBuffer reads UTF-8 Korean text", () => {
  const bytes = new TextEncoder().encode("제목,저자\n달빛,윤서진");
  assert.match(decodeCsvBuffer(bytes), /달빛/);
});

test("getYearOptions returns unique years newest first", () => {
  const { books } = importCsv(goodreadsCsv);
  assert.deepEqual(getYearOptions(books), [2026, 2025]);
});

const makeBook = (overrides = {}) => ({
  title: "책",
  author: "작가",
  pages: 100,
  rating: 4,
  status: "read",
  readDate: { year: 2026, month: 1, day: 1 },
  tags: [],
  ...overrides,
});

test("computeRecap aggregates books, pages, authors, months and ratings", () => {
  const books = [
    makeBook({ title: "첫 책", author: "가, 나", pages: 100, rating: 4, tags: ["소설", "읽음"] }),
    makeBook({ title: "둘째 책", author: "가", pages: 300, rating: 5, readDate: { year: 2026, month: 3, day: 2 }, tags: ["소설", "에세이"] }),
    makeBook({ title: "셋째 책", author: "다", pages: 200, rating: 0, readDate: { year: 2026, month: 3, day: 8 }, tags: ["SF"] }),
    makeBook({ title: "작년 책", pages: 999, readDate: { year: 2025, month: 12, day: 1 } }),
  ];
  const recap = computeRecap(books, 2026);
  assert.equal(recap.year, 2026);
  assert.equal(recap.totalBooks, 3);
  assert.equal(recap.totalPages, 600);
  assert.equal(recap.pagesPerBook, 200);
  assert.equal(recap.uniqueAuthors, 3);
  assert.equal(recap.topAuthors[0].name, "가");
  assert.equal(recap.topAuthors[0].count, 2);
  assert.equal(recap.topAuthors[0].pages, 400);
  assert.equal(recap.averageRating, 4.5);
  assert.equal(recap.ratedCount, 2);
  assert.equal(recap.ratingBuckets[4], 1);
  assert.equal(recap.ratingBuckets[5], 1);
  assert.equal(recap.monthly[0].count, 1);
  assert.equal(recap.monthly[2].count, 2);
  assert.equal(recap.monthsActive, 2);
  assert.equal(recap.bestMonth.month, 3);
  assert.equal(recap.bestMonth.count, 2);
  assert.equal(recap.longest.title, "둘째 책");
  assert.equal(recap.longest.pages, 300);
  assert.equal(recap.bestRated.title, "둘째 책");
  assert.equal(recap.topShelves[0].name, "소설");
  assert.equal(recap.topShelves[0].count, 2);
  assert.ok(!recap.topShelves.some((shelf) => shelf.name === "읽음"));
});

test("computeRecap tolerates a year with no ratings", () => {
  const recap = computeRecap([makeBook({ rating: 0 })], 2026);
  assert.equal(recap.totalBooks, 1);
  assert.equal(recap.averageRating, 0);
  assert.equal(recap.ratedCount, 0);
  assert.equal(recap.bestRated, null);
});

test("computeRecap returns an empty shape for a missing year", () => {
  const recap = computeRecap([], 2026);
  assert.equal(recap.totalBooks, 0);
  assert.equal(recap.totalPages, 0);
  assert.equal(recap.pagesPerBook, 0);
  assert.equal(recap.bestMonth.count, 0);
  assert.deepEqual(recap.topAuthors, []);
});

test("formatNumber uses Korean-friendly grouping", () => {
  assert.equal(formatNumber(1234567), "1,234,567");
  assert.equal(formatNumber(4.26), "4.3");
  assert.equal(formatNumber(1.0), "1");
  assert.equal(formatNumber(Number.NaN), "0");
});

test("recapToText includes the key recap lines", () => {
  const recap = computeRecap([
    makeBook({ title: "첫 책", author: "가", pages: 100, rating: 5 }),
  ], 2026);
  const text = recapToText(recap);
  assert.match(text, /2026년 읽기 결산/);
  assert.match(text, /1권 · 100쪽/);
  assert.match(text, /가장 많이 읽은 작가: 가/);
  assert.match(text, /평균 별점: 5점/);
});
