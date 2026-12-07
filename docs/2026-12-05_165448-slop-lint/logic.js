export const CATEGORIES = [
  { id: "cliche", label: "상투적 표현", color: "#c2410c", hint: "어디서나 보는 AI식 도입부" },
  { id: "hedge", label: "애매한 말", color: "#7c3aed", hint: "책임을 흐리는 완곡어" },
  { id: "buzz", label: "유행어", color: "#0e7490", hint: "뜻이 흐릿한 비즈니스 용어" },
  { id: "filler", label: "군더더기", color: "#b91c1c", hint: "빼도 뜻이 통하는 말" },
  { id: "connector", label: "접속사 남용", color: "#4d7c0f", hint: "문장을 기계적으로 잇는 말" },
];

const RULE_DATA = [
  ["cliche", "it's important to note that", "Note: ", 2],
  ["cliche", "it is important to note", "Note: ", 2],
  ["cliche", "it is worth noting that", "Note: ", 2],
  ["cliche", "in today's fast-paced world", "these days", 3],
  ["cliche", "in an ever-evolving landscape", "in a changing field", 3],
  ["cliche", "delve into", "look at", 2],
  ["cliche", "a tapestry of", "a mix of", 3],
  ["cliche", "navigate the complexities of", "handle", 3],
  ["cliche", "unlock the power of", "use", 3],
  ["cliche", "game-changer", "major change", 3],
  ["cliche", "at the end of the day", "ultimately", 2],
  ["cliche", "when it comes to", "for", 1],
  ["cliche", "a testament to", "shows", 3],
  ["cliche", "shed light on", "explain", 2],
  ["cliche", "pave the way for", "enable", 2],
  ["cliche", "it goes without saying that", "", 3],
  ["cliche", "needless to say", "", 2],
  ["cliche", "in conclusion", "To conclude", 1],
  ["hedge", "it could be argued that", "", 2],
  ["hedge", "may potentially", "may", 2],
  ["hedge", "might possibly", "might", 2],
  ["hedge", "to some extent", "", 2],
  ["hedge", "somewhat", "", 1],
  ["hedge", "arguably", "", 1],
  ["hedge", "relatively", "fairly", 1],
  ["hedge", "it seems that", "", 1],
  ["hedge", "there is a possibility that", "maybe", 2],
  ["hedge", "in some cases", "sometimes", 1],
  ["hedge", "more or less", "about", 1],
  ["hedge", "generally speaking", "generally", 1],
  ["buzz", "leverage", "use", 2],
  ["buzz", "synergy", "cooperation", 3],
  ["buzz", "robust", "strong", 2],
  ["buzz", "seamless", "smooth", 2],
  ["buzz", "cutting-edge", "new", 2],
  ["buzz", "innovative", "new", 1],
  ["buzz", "holistic", "complete", 2],
  ["buzz", "empower", "help", 2],
  ["buzz", "optimize", "improve", 1],
  ["buzz", "streamline", "simplify", 1],
  ["buzz", "paradigm shift", "big change", 3],
  ["buzz", "ecosystem", "system", 2],
  ["buzz", "actionable", "useful", 2],
  ["buzz", "deep dive", "close look", 2],
  ["buzz", "circle back", "follow up", 2],
  ["buzz", "move the needle", "make a difference", 2],
  ["buzz", "low-hanging fruit", "easy wins", 2],
  ["buzz", "best practices", "good methods", 1],
  ["filler", "매우", "", 1],
  ["filler", "정말", "", 1],
  ["filler", "굉장히", "", 1],
  ["filler", "다양한", "여러", 1],
  ["filler", "여러 가지", "여러", 1],
  ["filler", "라고 할 수 있다", "이다", 2],
  ["filler", "할 수 있다", "한다", 1],
  ["filler", "것이다", "이다", 1],
  ["filler", "에 대해", "", 1],
  ["filler", "에 있어서", "에서", 1],
  ["filler", "시사하는 바가 크다", "중요하다", 3],
  ["filler", "주목할 만하다", "눈에 띈다", 2],
  ["filler", "필수적이다", "필요하다", 2],
  ["filler", "폭넓은", "넓은", 1],
  ["filler", "긴밀한", "가까운", 1],
  ["filler", "매우 중요하다", "중요하다", 2],
  ["connector", "또한", "그리고", 1],
  ["connector", "따라서", "그래서", 1],
  ["connector", "그러나", "하지만", 1],
  ["connector", "게다가", "", 1],
  ["connector", "더욱이", "", 1],
  ["connector", "나아가", "", 1],
  ["connector", "한편", "", 1],
  ["connector", "결론적으로", "", 2],
  ["connector", "요약하자면", "", 2],
  ["connector", "예를 들어", "예컨대", 1],
];

export const DEFAULT_RULES = RULE_DATA.map(([category, phrase, replacement, weight], index) => ({
  id: `builtin-${index + 1}`,
  category,
  phrase,
  replacement,
  weight,
}));

export const DEFAULT_CATEGORY_IDS = CATEGORIES.map((category) => category.id);

export function countWords(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function gradeFor(score) {
  if (score <= 0) {
    return { label: "아직 비어 있어요", tone: "empty", message: "검사할 글을 붙여넣으면 점수가 나타납니다." };
  }
  if (score < 20) {
    return { label: "깔끔해요", tone: "good", message: "기계적인 표현이 거의 보이지 않습니다." };
  }
  if (score < 40) {
    return { label: "조금 기계적", tone: "mild", message: "몇 군데만 다듬으면 훨씬 자연스러워집니다." };
  }
  if (score < 60) {
    return { label: "손볼 곳이 많아요", tone: "warn", message: "상투적인 표현이 눈에 띕니다. 제안을 참고해 보세요." };
  }
  if (score < 80) {
    return { label: "슬롭이 많아요", tone: "high", message: "AI 초안 특유의 표현이 많습니다. 문장을 직접 줄여 보세요." };
  }
  return { label: "AI 티가 강해요", tone: "severe", message: "표현을 걷어내고 내 말투로 다시 쓰는 편이 좋습니다." };
}

export function findMatches(text, rules = DEFAULT_RULES, enabledCategories = DEFAULT_CATEGORY_IDS) {
  const source = String(text || "");
  if (!source.trim()) return [];
  const lower = source.toLocaleLowerCase();
  const enabled = new Set(enabledCategories);
  const candidates = [];
  for (const rule of rules) {
    if (!enabled.has(rule.category)) continue;
    const needle = String(rule.phrase || "").toLocaleLowerCase();
    if (!needle) continue;
    let from = 0;
    while (from <= lower.length) {
      const start = lower.indexOf(needle, from);
      if (start === -1) break;
      candidates.push({ start, end: start + needle.length, rule });
      from = start + Math.max(1, needle.length);
    }
  }
  candidates.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start));
  const picked = [];
  for (const candidate of candidates) {
    const last = picked[picked.length - 1];
    if (last && candidate.start < last.end) continue;
    picked.push(candidate);
  }
  return picked.map(({ start, end, rule }) => ({
    start,
    end,
    phrase: source.slice(start, end),
    ruleId: rule.id,
    category: rule.category,
    replacement: rule.replacement,
    weight: rule.weight,
  }));
}

export function scoreFrom(weighted, words) {
  if (!weighted) return 0;
  const density = (Number(weighted) || 0) / Math.max(Number(words) || 0, 20);
  return Math.min(100, Math.round(100 * (1 - Math.exp(-density * 3.2))));
}

export function analyze(text, rules = DEFAULT_RULES, enabledCategories = DEFAULT_CATEGORY_IDS) {
  const source = String(text || "");
  const words = countWords(source);
  const matches = findMatches(source, rules, enabledCategories);
  const counts = Object.fromEntries(CATEGORIES.map((category) => [category.id, 0]));
  let weighted = 0;
  for (const match of matches) {
    counts[match.category] = (counts[match.category] || 0) + 1;
    weighted += Number(match.weight) || 0;
  }
  const score = source.trim() ? scoreFrom(weighted, words) : 0;
  const unique = new Set(matches.map((match) => match.phrase.toLocaleLowerCase())).size;
  return {
    text: source,
    words,
    chars: source.length,
    matches,
    counts,
    weighted,
    unique,
    score,
    grade: gradeFor(score),
  };
}

export function tidy(text) {
  return String(text || "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+([,.!?;:])/g, "$1")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .trim();
}

export function applyMatches(text, matches) {
  let output = String(text || "");
  const ordered = [...matches].sort((a, b) => b.start - a.start);
  for (const match of ordered) {
    output = output.slice(0, match.start) + (match.replacement || "") + output.slice(match.end);
  }
  return output;
}

export function cleanText(text, matches) {
  return tidy(applyMatches(text, matches));
}

export function nextRuleId(rules) {
  let max = 0;
  for (const rule of rules) {
    const found = /^custom-(\d+)$/.exec(String(rule.id));
    if (found) max = Math.max(max, Number(found[1]));
  }
  return `custom-${max + 1}`;
}

export function validateRule(input, rules, editingId = null) {
  const phrase = String(input.phrase || "").trim();
  const replacement = String(input.replacement || "").trim();
  const category = String(input.category || "");
  const weight = Number(input.weight);
  const errors = [];
  if (!phrase) errors.push("검사할 표현을 입력해 주세요.");
  if (phrase.length > 80) errors.push("표현은 80자 이하로 입력해 주세요.");
  if (replacement.length > 80) errors.push("대체 표현은 80자 이하로 입력해 주세요.");
  if (!CATEGORIES.some((item) => item.id === category)) errors.push("유형을 올바르게 선택해 주세요.");
  if (![1, 2, 3].includes(weight)) errors.push("가중치는 1, 2, 3 중 하나여야 합니다.");
  if (phrase) {
    const duplicate = rules.some(
      (rule) => rule.id !== editingId && String(rule.phrase).trim().toLocaleLowerCase() === phrase.toLocaleLowerCase(),
    );
    if (duplicate) errors.push("같은 표현이 이미 규칙에 있습니다.");
  }
  return { ok: errors.length === 0, errors, value: { phrase, replacement, category, weight } };
}

export function upsertRule(rules, input, editingId = null) {
  const checked = validateRule(input, rules, editingId);
  if (!checked.ok) return { ok: false, rules, errors: checked.errors };
  if (editingId && rules.some((rule) => rule.id === editingId)) {
    const next = rules.map((rule) => (rule.id === editingId ? { ...rule, ...checked.value } : rule));
    return { ok: true, rules: next, rule: next.find((rule) => rule.id === editingId), errors: [] };
  }
  const rule = { id: nextRuleId(rules), ...checked.value };
  return { ok: true, rules: [...rules, rule], rule, errors: [] };
}

export function deleteRuleById(rules, id) {
  return rules.filter((rule) => rule.id !== id);
}
