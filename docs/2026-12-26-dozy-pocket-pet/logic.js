export const STORAGE_KEY = "kkubeok-pocket-pet-v1";
export const DEFAULT_NAME = "몽글이";
export const MAX_NAME_LENGTH = 10;
export const MAX_OFFLINE_MS = 3 * 60 * 60 * 1000;
export const REACTION_MS = 2400;

export const RATES = Object.freeze({
  awake: Object.freeze({ fullness: -0.11, mood: -0.08, sleepiness: 0.07 }),
  asleep: Object.freeze({ fullness: -0.02, mood: -0.015, sleepiness: 0 }),
});

export const CARE = Object.freeze({
  snackFullness: 0.36,
  snackMood: 0.06,
  snackSleepiness: 0.05,
  wakeFromFeedSleepiness: 0.3,
  patMood: 0.3,
  patSleepiness: 0.06,
  patSleepingMood: 0.08,
  wakeSleepiness: 0.28,
  wakeMood: 0.06,
});

export function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

export function createDefaultState(now = Date.now(), options = {}) {
  return {
    version: 1,
    name: DEFAULT_NAME,
    fullness: 0.72,
    mood: 0.74,
    sleepiness: 0.3,
    sleeping: false,
    lastTick: now,
    lastAction: null,
    lastActionAt: 0,
    settings: {
      sound: options.sound !== false,
      calm: options.calm === true,
    },
  };
}

export function advance(state, now = Date.now()) {
  const raw = now - state.lastTick;
  const elapsed = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), MAX_OFFLINE_MS) : 0;
  const hours = elapsed / 3600000;
  const rates = state.sleeping ? RATES.asleep : RATES.awake;
  return {
    ...state,
    fullness: clamp01(state.fullness + rates.fullness * hours),
    mood: clamp01(state.mood + rates.mood * hours),
    sleepiness: clamp01(state.sleepiness + rates.sleepiness * hours),
    lastTick: now,
  };
}

export function feed(state, now = Date.now()) {
  const base = advance(state, now);
  const wakeSleepiness = base.sleeping ? CARE.wakeFromFeedSleepiness : base.sleepiness;
  return {
    ...base,
    sleeping: false,
    fullness: clamp01(base.fullness + CARE.snackFullness),
    mood: clamp01(base.mood + CARE.snackMood),
    sleepiness: clamp01(wakeSleepiness + CARE.snackSleepiness),
    lastAction: "snack",
    lastActionAt: now,
  };
}

export function pat(state, now = Date.now()) {
  const base = advance(state, now);
  if (base.sleeping) {
    return {
      ...base,
      mood: clamp01(base.mood + CARE.patSleepingMood),
      lastAction: "pat",
      lastActionAt: now,
    };
  }
  return {
    ...base,
    mood: clamp01(base.mood + CARE.patMood),
    sleepiness: clamp01(base.sleepiness + CARE.patSleepiness),
    lastAction: "pat",
    lastActionAt: now,
  };
}

export function toggleSleep(state, now = Date.now()) {
  const base = advance(state, now);
  if (base.sleeping) {
    return {
      ...base,
      sleeping: false,
      sleepiness: CARE.wakeSleepiness,
      mood: clamp01(base.mood + CARE.wakeMood),
      lastAction: "wake",
      lastActionAt: now,
    };
  }
  return {
    ...base,
    sleeping: true,
    sleepiness: 1,
    lastAction: "sleep",
    lastActionAt: now,
  };
}

export function getReaction(state, now = Date.now()) {
  if (!state.lastAction || !state.lastActionAt) return null;
  const age = now - state.lastActionAt;
  if (!Number.isFinite(age) || age < 0 || age > REACTION_MS) return null;
  return state.lastAction;
}

export function deriveMood(state) {
  if (state.sleeping) return "sleeping";
  if (state.sleepiness >= 0.72) return "sleepy";
  if (state.fullness <= 0.35) return "hungry";
  if (state.mood <= 0.35) return "lonely";
  return "content";
}

export function derivePose(state, now = Date.now()) {
  const reaction = getReaction(state, now);
  if (state.sleeping) return "sleeping";
  if (reaction === "snack") return "eating";
  if (reaction === "pat" || reaction === "wake" || reaction === "rename") return "happy";
  const mood = deriveMood(state);
  if (mood === "sleepy") return "sleepy";
  if (mood === "hungry" || mood === "lonely") return "droopy";
  return "idle";
}

export function poseLabel(pose) {
  switch (pose) {
    case "sleeping":
      return "새근새근 잠자는";
    case "eating":
      return "간식을 냠냠 먹는";
    case "happy":
      return "기분 좋게 웃는";
    case "sleepy":
      return "조금 졸려 하는";
    case "droopy":
      return "조금 시무룩한";
    default:
      return "편안히 앉아 있는";
  }
}

export function getBubbleText(state, now = Date.now()) {
  const reaction = getReaction(state, now);
  if (state.sleeping) {
    return reaction === "pat" ? "새근새근… 괜찮아" : "새근새근…";
  }
  if (reaction === "snack") return "냠냠! 맛있어";
  if (reaction === "pat") return "기분이 좋아!";
  if (reaction === "wake") return "일어났어! 안녕";
  if (reaction === "rename") return `안녕! 내 이름은 ${state.name}`;
  const mood = deriveMood(state);
  if (!reaction && state.lastAction === null && mood === "content") {
    return `안녕! 내 이름은 ${state.name}`;
  }
  if (mood === "sleepy") return "조금 졸려요…";
  if (mood === "hungry") return "배가 조금 고파요";
  if (mood === "lonely") return "같이 놀고 싶어요";
  return "같이 놀아서 즐거워!";
}

export function sanitizeName(raw) {
  if (typeof raw !== "string") {
    return { ok: false, value: "", error: "이름을 한 글자 이상 적어 주세요." };
  }
  const value = raw.replace(/\s+/g, " ").trim();
  if (!value) {
    return { ok: false, value, error: "이름을 한 글자 이상 적어 주세요." };
  }
  if ([...value].length > MAX_NAME_LENGTH) {
    return { ok: false, value, error: `이름은 ${MAX_NAME_LENGTH}글자까지 쓸 수 있어요.` };
  }
  if (!/^[가-힣A-Za-z0-9 ]+$/.test(value)) {
    return { ok: false, value, error: "이름에는 한글, 영문, 숫자, 띄어쓰기만 쓸 수 있어요." };
  }
  return { ok: true, value, error: "" };
}

export function rename(state, raw, now = Date.now()) {
  const result = sanitizeName(raw);
  if (!result.ok) return { state, ok: false, error: result.error };
  return {
    state: {
      ...state,
      name: result.value,
      lastAction: "rename",
      lastActionAt: now,
    },
    ok: true,
    error: "",
  };
}

export function setSetting(state, key, value) {
  if (key !== "sound" && key !== "calm") return state;
  return {
    ...state,
    settings: { ...state.settings, [key]: Boolean(value) },
  };
}

function needWord(kind, value) {
  const level = value >= 0.65 ? "high" : value >= 0.35 ? "mid" : "low";
  if (kind === "fullness") {
    return { high: "배불러요", mid: "괜찮아요", low: "조금 고파요" }[level];
  }
  if (kind === "mood") {
    return { high: "신나요", mid: "괜찮아요", low: "조금 심심해요" }[level];
  }
  return { high: "졸려요", mid: "괜찮아요", low: "개운해요" }[level];
}

export function describeNeeds(state) {
  const items = [
    { key: "fullness", label: "배부름", value: state.fullness },
    { key: "mood", label: "기분", value: state.mood },
    { key: "sleepiness", label: "졸림", value: state.sleepiness },
  ];
  return items.map(({ key, label, value }) => ({
    key,
    label,
    percent: Math.round(clamp01(value) * 100),
    word: needWord(key, value),
  }));
}

export function loadState(stored, now = Date.now(), options = {}) {
  const fallback = createDefaultState(now, options);
  if (stored === null || stored === undefined || stored === "") return fallback;
  let data = stored;
  if (typeof stored === "string") {
    try {
      data = JSON.parse(stored);
    } catch {
      return fallback;
    }
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return fallback;
  const num = (value, fallbackValue) =>
    typeof value === "number" && Number.isFinite(value) ? clamp01(value) : fallbackValue;
  const nameCheck = sanitizeName(typeof data.name === "string" ? data.name : "");
  const settings = data.settings && typeof data.settings === "object" ? data.settings : {};
  const lastTick =
    typeof data.lastTick === "number" && Number.isFinite(data.lastTick) ? data.lastTick : now;
  const merged = {
    version: 1,
    name: nameCheck.ok ? nameCheck.value : fallback.name,
    fullness: num(data.fullness, fallback.fullness),
    mood: num(data.mood, fallback.mood),
    sleepiness: num(data.sleepiness, fallback.sleepiness),
    sleeping: data.sleeping === true,
    lastTick,
    lastAction: typeof data.lastAction === "string" ? data.lastAction : null,
    lastActionAt:
      typeof data.lastActionAt === "number" && Number.isFinite(data.lastActionAt)
        ? data.lastActionAt
        : 0,
    settings: {
      sound: typeof settings.sound === "boolean" ? settings.sound : fallback.settings.sound,
      calm: typeof settings.calm === "boolean" ? settings.calm : fallback.settings.calm,
    },
  };
  return advance(merged, now);
}

export function serializeState(state) {
  return JSON.stringify(state);
}
