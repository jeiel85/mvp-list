export const KINDS = {
  npc: { name: "NPC", hint: "인물의 동기와 비밀까지 한 번에" },
  location: { name: "장소", hint: "분위기와 위험 요소를 함께 뽑습니다" },
  hook: { name: "사건 훅", hint: "의뢰와 반전이 있는 한 줄 사건" },
};

export const DEFAULT_TABLES = {
  npc: {
    name: { label: "이름", entries: ["아린", "도현", "세라", "마른", "유진", "카일", "노아", "하람", "이든", "소윤", "벡스", "미르"] },
    role: { label: "역할", entries: ["떠돌이 약사", "폐광 감독관", "몰락한 귀족", "밀수선 선원", "도시 경비대원", "떠돌이 점성술사", "사냥꾼", "사원의 기록관", "낡은 도서관 사서", "용병 대장", "길드 계약자", "잊힌 신의 사제"] },
    trait: { label: "성격", entries: ["말끝을 흐린다", "웃을 때 눈이 움직이지 않는다", "손을 계속 만지작거린다", "남의 말을 끝까지 듣는다", "지나치게 공손하다", "농담을 진지하게 받아들인다", "향신료 냄새가 진동한다", "낡은 장갑을 벗지 않는다", "항상 주변을 살핀다", "목소리가 작고 또렷하다"] },
    look: { label: "겉모습", entries: ["한쪽 귀에 은반지", "눈 밑의 오래된 흉터", "해진 여행 망토", "허리춤의 낡은 지도 통", "손끝의 잉크 자국", "목에 걸린 뼈 부적", "비에 젖은 장화", "표범 무늬 스카프"] },
    want: { label: "원하는 것", entries: ["잃어버린 가족을 찾고 싶다", "빚을 갚아 자유로워지고 싶다", "금지된 기록을 손에 넣고 싶다", "옛 이름을 되찾고 싶다", "도시를 떠날 돈을 모으고 있다", "자신의 실수를 숨기고 싶다", "스승의 죽음에 대한 진실을 알고 싶다", "옛 친구 한 명을 찾고 있다"] },
    secret: { label: "비밀", entries: ["정체를 숨긴 왕실 혈족이다", "최근에 본 것이 사람이 아니었다", "계약서의 서명을 위조했다", "죽은 줄 알았던 사람과 매일 편지를 주고받는다", "지하 통로의 입구를 알고 있다", "저주받은 물건을 몸에 지니고 있다", "배신을 대가로 돈을 받았다", "기억의 일부를 스스로 지웠다"] },
  },
  location: {
    name: { label: "이름", entries: ["재의 항구", "은빛 우물", "낮은 종탑", "검은 등대", "서리 시장", "오래된 샘", "붉은 다리", "조용한 예배당", "잊힌 계단", "이끼 정원"] },
    type: { label: "유형", entries: ["안개 낀 항구", "버려진 관측소", "지하 골목 시장", "오래된 온천 마을", "무너진 수도교", "별빛이 새는 동굴", "세금 창고", "폐쇄된 극장", "국경의 다리", "잊힌 성소"] },
    mood: { label: "분위기", entries: ["축축하고 조용하다", "기름과 향신료 냄새가 섞여 있다", "웃음소리가 멀리서 들린다", "공기가 차갑고 금속 맛이 난다", "햇빛이 닿지 않는다", "종소리가 가끔 울린다", "물소리가 모든 소리를 덮는다", "누군가 지켜보는 느낌이 든다"] },
    feature: { label: "특징", entries: ["바닥에 이상한 표식이 새겨져 있다", "주민들이 낯선 이에게 말을 걸지 않는다", "한쪽 벽이 최근에 새로 칠해졌다", "촛불이 저절로 꺼진다", "오래된 게시판에 찢긴 전단이 붙어 있다", "문이 안쪽에서 잠겨 있다", "계단이 지도와 반대 방향으로 이어진다", "조용한 동물들이 사람을 피하지 않는다"] },
    danger: { label: "위험", entries: ["밤이 되면 길이 바뀐다", "경비병이 대가를 요구한다", "바닥 아래에서 무언가 움직인다", "독한 연기가 주기적으로 퍼진다", "함정의 위치를 아는 사람은 하나뿐이다", "문을 닫으면 돌아올 수 없다", "값비싼 물건이 눈앞에서 사라진다", "주민의 규칙을 어기면 쫓겨난다"] },
  },
  hook: {
    type: { label: "사건 유형", entries: ["실종", "배신", "강탈", "금지된 거래", "오래된 빚", "의뢰인 사칭", "봉인 해제", "축제의 비극"] },
    patron: { label: "의뢰인", entries: ["늙은 등대지기", "시장의 서기", "가면 쓴 상인", "걱정 많은 어부", "젊은 사냥꾼", "이름을 밝히지 않은 여행자", "사원의 신관", "술집 주인"] },
    goal: { label: "목표", entries: ["잃어버린 물건을 되찾아라", "사람을 설득해 따라오게 하라", "밤새 문을 지켜라", "거래를 중개하라", "흔적을 지워라", "증언을 확보하라", "봉인을 확인하라", "소문의 출처를 찾아라"] },
    obstacle: { label: "장애물", entries: ["시간이 얼마 없다", "장소는 권력자의 소유다", "모두가 거짓말을 한다", "대가를 먼저 치러야 한다", "누군가 먼저 움직였다", "길이 하나뿐이다", "증인이 침묵을 지킨다", "소지품을 빼앗긴다"] },
    twist: { label: "반전", entries: ["의뢰인이 사건의 원인이다", "목표물은 이미 파괴되었다", "증인은 죽은 사람이다", "진짜 장소는 지도에 없다", "대가는 기억이다", "쌍둥이가 바꿔치기되었다", "봉인은 이미 열렸다", "모두가 같은 꿈을 꾼다"] },
  },
};

const MAX_ENTRIES = 50;
const MAX_ENTRY_LENGTH = 80;
const MAX_TAGS = 5;
const MAX_TAG_LENGTH = 20;

export function hashSeed(input) {
  const text = String(input ?? "");
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomSeed() {
  const bytes = new Uint32Array(2);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
    return `${bytes[0].toString(36)}${bytes[1].toString(36)}`;
  }
  return `${Date.now().toString(36)}${Math.floor(Math.random() * 1e9).toString(36)}`;
}

function cloneDefaults() {
  const out = {};
  for (const kind of Object.keys(DEFAULT_TABLES)) {
    out[kind] = {};
    for (const [key, field] of Object.entries(DEFAULT_TABLES[kind])) {
      out[kind][key] = { label: field.label, entries: [...field.entries] };
    }
  }
  return out;
}

export function resolveTables(custom) {
  const tables = cloneDefaults();
  if (!custom || typeof custom !== "object" || !custom.tables) return tables;
  for (const [kind, fields] of Object.entries(custom.tables)) {
    if (!tables[kind] || !fields || typeof fields !== "object") continue;
    for (const [key, entries] of Object.entries(fields)) {
      if (!tables[kind][key] || !Array.isArray(entries) || entries.length === 0) continue;
      if (!entries.every((entry) => typeof entry === "string" && entry.trim())) continue;
      tables[kind][key] = { label: tables[kind][key].label, entries: entries.map((e) => e.trim()) };
    }
  }
  return tables;
}

function pick(rng, entries) {
  return entries[Math.floor(rng() * entries.length)];
}

function fieldValue(kind, key, seed, nonce, tables) {
  const entries = tables[kind][key].entries;
  const rng = mulberry32(hashSeed(`${seed}|${kind}|${key}|${nonce}`));
  return pick(rng, entries);
}

function titleFor(kind, fields) {
  const byKey = Object.fromEntries(fields.map((field) => [field.key, field.value]));
  if (kind === "npc") return `${byKey.name}, ${byKey.role}`;
  if (kind === "location") return byKey.name;
  return `${byKey.type} — ${byKey.patron}`;
}

export function generateCard(kind, seedInput, custom) {
  if (!KINDS[kind]) throw new Error("알 수 없는 카드 종류입니다.");
  const seed = String(seedInput || randomSeed()).trim() || randomSeed();
  const tables = resolveTables(custom);
  const fields = Object.keys(tables[kind]).map((key) => ({
    key,
    label: tables[kind][key].label,
    value: fieldValue(kind, key, seed, 0, tables),
  }));
  const nonces = Object.fromEntries(fields.map((field) => [field.key, 0]));
  return { kind, seed, title: titleFor(kind, fields), fields, nonces };
}

export function rerollField(card, key, custom) {
  if (!card || !KINDS[card.kind]) throw new Error("다시 뽑을 카드가 없습니다.");
  if (!card.fields.some((field) => field.key === key)) return card;
  const tables = resolveTables(custom);
  const nonce = (card.nonces?.[key] ?? 0) + 1;
  const value = fieldValue(card.kind, key, card.seed, nonce, tables);
  const fields = card.fields.map((field) => (field.key === key ? { ...field, value } : field));
  return { ...card, fields, nonces: { ...card.nonces, [key]: nonce }, title: titleFor(card.kind, fields) };
}

export function formatCardText(card) {
  if (!card) return "";
  const head = `[${KINDS[card.kind]?.name ?? "카드"}] ${card.title}`;
  const lines = card.fields.map((field) => `${field.label}: ${field.value}`);
  return `${head}\n${lines.join("\n")}\n\n시드: ${card.seed}`;
}

export function validateTags(input) {
  const tags = String(input ?? "")
    .split(/[,\s#]+/)
    .map((tag) => tag.trim())
    .filter(Boolean);
  const unique = [...new Set(tags)];
  if (unique.length > MAX_TAGS) {
    return { ok: false, tags: unique.slice(0, MAX_TAGS), error: `태그는 최대 ${MAX_TAGS}개까지 저장할 수 있습니다.` };
  }
  const tooLong = unique.find((tag) => tag.length > MAX_TAG_LENGTH);
  if (tooLong) {
    return { ok: false, tags: unique, error: `태그는 ${MAX_TAG_LENGTH}자 이하로 적어 주세요.` };
  }
  return { ok: true, tags: unique, error: "" };
}

export function validateCustomData(data) {
  const errors = [];
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, errors: ["JSON은 객체 형태여야 합니다."], value: null };
  }
  const source = data.tables;
  if (!source || typeof source !== "object" || Array.isArray(source)) {
    return { ok: false, errors: ["tables 객체가 필요합니다."], value: null };
  }
  const tables = {};
  for (const [kind, fields] of Object.entries(source)) {
    if (!KINDS[kind]) {
      errors.push(`알 수 없는 카드 종류: ${kind}`);
      continue;
    }
    if (!fields || typeof fields !== "object" || Array.isArray(fields)) {
      errors.push(`${kind}.tables 값은 객체여야 합니다.`);
      continue;
    }
    tables[kind] = {};
    for (const [key, entries] of Object.entries(fields)) {
      if (!DEFAULT_TABLES[kind][key]) {
        errors.push(`${kind}에 없는 항목: ${key}`);
        continue;
      }
      if (!Array.isArray(entries) || entries.length === 0) {
        errors.push(`${kind}.${key}는 비어 있지 않은 배열이어야 합니다.`);
        continue;
      }
      if (entries.length > MAX_ENTRIES) {
        errors.push(`${kind}.${key}는 최대 ${MAX_ENTRIES}개까지 넣을 수 있습니다.`);
        continue;
      }
      const cleaned = [];
      let bad = false;
      for (const entry of entries) {
        if (typeof entry !== "string" || !entry.trim()) {
          errors.push(`${kind}.${key}에는 비어 있지 않은 문자열만 넣어 주세요.`);
          bad = true;
          break;
        }
        if (entry.trim().length > MAX_ENTRY_LENGTH) {
          errors.push(`${kind}.${key} 항목은 ${MAX_ENTRY_LENGTH}자 이하로 적어 주세요.`);
          bad = true;
          break;
        }
        cleaned.push(entry.trim());
      }
      if (!bad) tables[kind][key] = cleaned;
    }
    if (Object.keys(tables[kind]).length === 0) delete tables[kind];
  }
  if (errors.length) return { ok: false, errors, value: null };
  return { ok: true, errors: [], value: { version: 1, tables } };
}

export function parseCustomJson(text) {
  let data;
  try {
    data = JSON.parse(String(text ?? ""));
  } catch (error) {
    return { ok: false, errors: ["JSON 문법을 확인해 주세요."], value: null };
  }
  return validateCustomData(data);
}

export function serializeCustom(custom) {
  const tables = custom && custom.tables ? custom.tables : {};
  return JSON.stringify({ version: 1, tables }, null, 2);
}

export function countCustomFields(custom) {
  if (!custom || !custom.tables) return 0;
  let count = 0;
  for (const fields of Object.values(custom.tables)) {
    if (fields && typeof fields === "object") count += Object.keys(fields).length;
  }
  return count;
}

export function fieldTextLines(kind) {
  return Object.entries(DEFAULT_TABLES[kind]).map(([key, field]) => ({ key, label: field.label, entries: field.entries }));
}
