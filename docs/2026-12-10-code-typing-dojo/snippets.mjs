// Built-in practice snippets. Each one is short enough to finish in a
// sitting and deliberately full of brackets, quotes, arrows and dots.

export const SNIPPETS = [
  {
    id: "js-destructure",
    title: "구조 분해와 기본값",
    lang: "javascript",
    level: "쉬움",
    code: [
      'const { name = "guest", age = 0 } = user;',
      'const tags = [...oldTags, "new"];',
      "console.log(`${name} (${age})`, tags.length);",
    ].join("\n"),
  },
  {
    id: "js-reduce",
    title: "배열 필터와 합계",
    lang: "javascript",
    level: "쉬움",
    code: [
      "const scores = [72, 95, 88, 61, 100];",
      "const passed = scores.filter((score) => score >= 80);",
      "const total = passed.reduce((sum, score) => sum + score, 0);",
      "console.log(total / passed.length);",
    ].join("\n"),
  },
  {
    id: "js-object",
    title: "객체 불변 업데이트",
    lang: "javascript",
    level: "보통",
    code: [
      "function updateUser(user, patch) {",
      "  return { ...user, ...patch, updatedAt: Date.now() };",
      "}",
      'const next = updateUser({ id: 1, name: "Mina" }, { name: "Nari" });',
      "console.log(next);",
    ].join("\n"),
  },
  {
    id: "js-async",
    title: "비동기 요청 처리",
    lang: "javascript",
    level: "보통",
    code: [
      "async function loadTodos(url) {",
      "  const res = await fetch(url);",
      "  if (!res.ok) throw new Error(`HTTP ${res.status}`);",
      "  const data = await res.json();",
      "  return data?.items ?? [];",
      "}",
    ].join("\n"),
  },
  {
    id: "js-optional",
    title: "옵셔널 체이닝",
    lang: "javascript",
    level: "보통",
    code: [
      'const city = user?.profile?.address?.city ?? "unknown";',
      'const initial = user?.name?.trim().charAt(0).toUpperCase() || "?";',
      'console.log({ city, initial });',
    ].join("\n"),
  },
  {
    id: "js-delegate",
    title: "이벤트 위임",
    lang: "javascript",
    level: "어려움",
    code: [
      'document.querySelector("#list")?.addEventListener("click", (event) => {',
      '  const item = event.target.closest("[data-id]");',
      "  if (!item) return;",
      "  const { id } = item.dataset;",
      "  console.log(`clicked: ${id}`);",
      "});",
    ].join("\n"),
  },
  {
    id: "py-dict",
    title: "딕셔너리 컴프리헨션",
    lang: "python",
    level: "쉬움",
    code: [
      'words = ["apple", "ant", "banana", "avocado"]',
      "groups = {w[0]: [] for w in words}",
      "for word in words:",
      "    groups[word[0]].append(word)",
      'print(groups["a"])',
    ].join("\n"),
  },
  {
    id: "py-fstring",
    title: "f-string 정렬",
    lang: "python",
    level: "쉬움",
    code: [
      'name = "Mina"',
      "score = 93.456",
      'print(f"{name:>8}: {score:.2f}")',
      "print(f\"{'total':<8}|{42:03d}\")",
    ].join("\n"),
  },
  {
    id: "py-slice",
    title: "리스트 슬라이스",
    lang: "python",
    level: "보통",
    code: [
      "nums = [3, 1, 4, 1, 5, 9, 2, 6]",
      "evens = [n for n in nums if n % 2 == 0]",
      "print(nums[::-1][:3], evens)",
    ].join("\n"),
  },
  {
    id: "py-except",
    title: "예외 처리",
    lang: "python",
    level: "보통",
    code: [
      "def parse_int(value, default=0):",
      "    try:",
      "        return int(value.strip())",
      "    except (ValueError, AttributeError):",
      "        return default",
      "",
      'print(parse_int(" 42 "), parse_int(None))',
    ].join("\n"),
  },
  {
    id: "py-class",
    title: "클래스와 메서드",
    lang: "python",
    level: "어려움",
    code: [
      "class Counter:",
      "    def __init__(self, start=0):",
      "        self.value = start",
      "",
      "    def bump(self, step=1):",
      "        self.value += step",
      "        return self.value",
    ].join("\n"),
  },
  {
    id: "py-merge",
    title: "딕셔너리 병합",
    lang: "python",
    level: "보통",
    code: [
      'defaults = {"debug": False, "retries": 3}',
      'overrides = {"retries": 5, "timeout": 10}',
      "config = {**defaults, **overrides}",
      'print(config["retries"], config.get("timeout", 0))',
    ].join("\n"),
  },
];

export const LANGUAGE_LABELS = {
  javascript: "JavaScript",
  python: "Python",
};
