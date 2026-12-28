import test from "node:test";
import assert from "node:assert/strict";
import {
  STORAGE_KEY,
  DEFAULT_NAME,
  MAX_OFFLINE_MS,
  REACTION_MS,
  RATES,
  CARE,
  clamp01,
  createDefaultState,
  advance,
  feed,
  pat,
  toggleSleep,
  getReaction,
  deriveMood,
  derivePose,
  poseLabel,
  getBubbleText,
  sanitizeName,
  rename,
  setSetting,
  describeNeeds,
  loadState,
  serializeState,
} from "./logic.js";

const T0 = 1_700_000_000_000;
const HOUR = 3_600_000;
const approx = (actual, expected, eps = 1e-9) => {
  assert.ok(Math.abs(actual - expected) <= eps, `${actual} !~ ${expected}`);
};

test("기본 상태는 평온하게 시작한다", () => {
  const state = createDefaultState(T0);
  assert.equal(state.name, DEFAULT_NAME);
  assert.equal(state.sleeping, false);
  assert.equal(state.lastTick, T0);
  assert.equal(state.lastAction, null);
  assert.deepEqual(state.settings, { sound: true, calm: false });
  assert.ok(state.fullness > 0.5 && state.mood > 0.5);
  const calm = createDefaultState(T0, { calm: true, sound: false });
  assert.deepEqual(calm.settings, { sound: false, calm: true });
});

test("1시간 동안 돌봄 수치가 조금씩만 변한다", () => {
  const state = createDefaultState(T0);
  const later = advance(state, T0 + HOUR);
  approx(later.fullness, state.fullness + RATES.awake.fullness);
  approx(later.mood, state.mood + RATES.awake.mood);
  approx(later.sleepiness, state.sleepiness + RATES.awake.sleepiness);
  assert.equal(later.lastTick, T0 + HOUR);
});

test("오프라인 경과는 최대 3시간까지만 반영된다", () => {
  const state = createDefaultState(T0);
  const threeHours = advance(state, T0 + MAX_OFFLINE_MS);
  const oneDay = advance(state, T0 + 24 * HOUR);
  const oneWeek = advance(state, T0 + 7 * 24 * HOUR);
  assert.deepEqual({ ...oneDay, lastTick: 0 }, { ...threeHours, lastTick: 0 });
  assert.deepEqual({ ...oneWeek, lastTick: 0 }, { ...threeHours, lastTick: 0 });
  assert.equal(oneDay.lastTick, T0 + 24 * HOUR);
  approx(threeHours.fullness, state.fullness + RATES.awake.fullness * 3);
});

test("아주 오래 지나도 수치는 0~1 범위를 벗어나지 않는다", () => {
  let state = createDefaultState(T0);
  for (let i = 0; i < 200; i += 1) {
    state = advance(state, state.lastTick + 3 * HOUR);
    assert.ok(state.fullness >= 0 && state.fullness <= 1);
    assert.ok(state.mood >= 0 && state.mood <= 1);
    assert.ok(state.sleepiness >= 0 && state.sleepiness <= 1);
  }
  assert.equal(state.fullness, 0);
  assert.equal(state.mood, 0);
  assert.equal(state.sleepiness, 1);
  assert.equal(state.sleeping, false);
  const keys = Object.keys(state).join(",");
  assert.doesNotMatch(keys, /dead|fail|score/);
  assert.equal(deriveMood(state), "sleepy");
});

test("잠자는 동안에는 수치가 거의 변하지 않는다", () => {
  const awake = createDefaultState(T0);
  const asleep = { ...awake, sleeping: true, sleepiness: 1 };
  const awakeLater = advance(awake, T0 + HOUR);
  const asleepLater = advance(asleep, T0 + HOUR);
  assert.ok(asleepLater.fullness > awakeLater.fullness);
  assert.ok(asleepLater.mood > awakeLater.mood);
  approx(asleepLater.fullness, asleep.fullness + RATES.asleep.fullness);
  assert.equal(asleepLater.sleepiness, 1);
  assert.equal(asleepLater.sleeping, true);
});

test("미래 시각이 저장돼 있어도 수치가 망가지지 않는다", () => {
  const state = createDefaultState(T0);
  const earlier = advance(state, T0 - 5 * HOUR);
  approx(earlier.fullness, state.fullness);
  approx(earlier.mood, state.mood);
  approx(earlier.sleepiness, state.sleepiness);
  assert.equal(earlier.lastTick, T0 - 5 * HOUR);
});

test("간식을 주면 배가 부르고 잠에서 깬다", () => {
  const base = { ...createDefaultState(T0), fullness: 0.2, sleeping: true, sleepiness: 1 };
  const next = feed(base, T0);
  assert.equal(next.sleeping, false);
  approx(next.fullness, 0.2 + CARE.snackFullness);
  approx(next.mood, base.mood + CARE.snackMood);
  approx(next.sleepiness, CARE.wakeFromFeedSleepiness + CARE.snackSleepiness);
  assert.equal(next.lastAction, "snack");
  assert.equal(getReaction(next, T0), "snack");
});

test("간식을 많이 줘도 배부름은 1을 넘지 않는다", () => {
  const state = { ...createDefaultState(T0), fullness: 0.9 };
  const next = feed(state, T0);
  assert.equal(next.fullness, 1);
});

test("쓰다듬으면 기분이 좋아진다", () => {
  const state = { ...createDefaultState(T0), mood: 0.5, sleepiness: 0.3 };
  const next = pat(state, T0);
  approx(next.mood, 0.5 + CARE.patMood);
  approx(next.sleepiness, 0.3 + CARE.patSleepiness);
  assert.equal(getReaction(next, T0), "pat");
  assert.equal(derivePose(next, T0), "happy");
});

test("쓰다듬기는 잠든 아기를 깨우지 않는다", () => {
  const state = { ...createDefaultState(T0), sleeping: true, sleepiness: 1, mood: 0.5 };
  const next = pat(state, T0);
  assert.equal(next.sleeping, true);
  assert.equal(next.sleepiness, 1);
  approx(next.mood, 0.5 + CARE.patSleepingMood);
  assert.equal(next.lastAction, "pat");
});

test("재우기: 잠들고 졸림이 가득 찬다", () => {
  const state = { ...createDefaultState(T0), sleepiness: 0.2 };
  const next = toggleSleep(state, T0);
  assert.equal(next.sleeping, true);
  assert.equal(next.sleepiness, 1);
  assert.equal(next.lastAction, "sleep");
  assert.equal(getReaction(next, T0), "sleep");
  assert.equal(derivePose(next, T0), "sleeping");
});

test("깨우기: 졸림이 낮아지고 기분이 조금 올라간다", () => {
  const state = { ...createDefaultState(T0), sleeping: true, sleepiness: 1, mood: 0.4 };
  const next = toggleSleep(state, T0);
  assert.equal(next.sleeping, false);
  approx(next.sleepiness, CARE.wakeSleepiness);
  approx(next.mood, 0.4 + CARE.wakeMood);
  assert.equal(next.lastAction, "wake");
  assert.equal(derivePose(next, T0), "happy");
});

test("돌봄 반응은 2.4초 뒤에 잦아든다", () => {
  const state = pat(createDefaultState(T0), T0);
  assert.equal(getReaction(state, T0 + REACTION_MS), "pat");
  assert.equal(getReaction(state, T0 + REACTION_MS + 1), null);
  assert.equal(derivePose(state, T0 + REACTION_MS + 1), "idle");
  assert.equal(getReaction(state, T0 - 1), null);
});

test("deriveMood는 잠, 졸림, 배고픔, 심심함, 평온을 구분한다", () => {
  const base = createDefaultState(T0);
  assert.equal(deriveMood({ ...base, sleeping: true, sleepiness: 0 }), "sleeping");
  assert.equal(deriveMood({ ...base, sleepiness: 0.72 }), "sleepy");
  assert.equal(deriveMood({ ...base, sleepiness: 0.2, fullness: 0.35 }), "hungry");
  assert.equal(deriveMood({ ...base, sleepiness: 0.2, fullness: 0.8, mood: 0.35 }), "lonely");
  assert.equal(deriveMood({ ...base, sleepiness: 0.2, fullness: 0.8, mood: 0.8 }), "content");
  assert.equal(deriveMood({ ...base, sleeping: true, sleepiness: 0.2, fullness: 0.01 }), "sleeping");
});

test("derivePose는 현재 표정과 반응을 고른다", () => {
  const base = createDefaultState(T0);
  assert.equal(derivePose({ ...base, sleeping: true }, T0), "sleeping");
  assert.equal(derivePose(feed(base, T0), T0), "eating");
  assert.equal(derivePose(pat(base, T0), T0), "happy");
  assert.equal(derivePose({ ...base, sleepiness: 0.8 }, T0), "sleepy");
  assert.equal(derivePose({ ...base, fullness: 0.2, sleepiness: 0.2 }, T0), "droopy");
  assert.equal(derivePose({ ...base, mood: 0.2, sleepiness: 0.2 }, T0), "droopy");
  assert.equal(derivePose(base, T0), "idle");
  assert.ok(poseLabel("sleeping").includes("잠"));
  assert.ok(poseLabel("idle").length > 0);
});

test("상태 문구는 인사, 반응, 돌봄 안내를 담는다", () => {
  const base = createDefaultState(T0);
  assert.equal(getBubbleText(base, T0), `안녕! 내 이름은 ${DEFAULT_NAME}`);
  const renamed = rename(base, "토리", T0);
  assert.equal(getBubbleText(renamed.state, T0), "안녕! 내 이름은 토리");
  assert.equal(getBubbleText(feed(base, T0), T0), "냠냠! 맛있어");
  assert.equal(getBubbleText(pat(base, T0), T0), "기분이 좋아!");
  assert.equal(getBubbleText({ ...base, sleeping: true, lastAction: "sleep", lastActionAt: T0 }, T0), "새근새근…");
  assert.equal(getBubbleText({ ...base, sleepiness: 0.9 }, T0), "조금 졸려요…");
  assert.equal(getBubbleText({ ...base, fullness: 0.2, sleepiness: 0.2 }, T0), "배가 조금 고파요");
  assert.equal(getBubbleText({ ...base, mood: 0.2, sleepiness: 0.2 }, T0), "같이 놀고 싶어요");
  assert.equal(getBubbleText({ ...base, lastAction: "pat", lastActionAt: T0 }, T0 + REACTION_MS + 10), "같이 놀아서 즐거워!");
});

test("이름 검증: 올바른 이름은 다듬어서 통과한다", () => {
  assert.deepEqual(sanitizeName("  토리  "), { ok: true, value: "토리", error: "" });
  assert.equal(sanitizeName("몽글   몽글").value, "몽글 몽글");
  assert.equal(sanitizeName("Pet 12").ok, true);
  assert.equal(sanitizeName("가나다라마바사아자차").ok, true);
  assert.equal(sanitizeName("콩이").value, "콩이");
});

test("이름 검증: 빈 이름, 긴 이름, 특수문자는 이유를 알려 준다", () => {
  assert.match(sanitizeName("").error, /한 글자 이상/);
  assert.match(sanitizeName("   ").error, /한 글자 이상/);
  assert.match(sanitizeName("가나다라마바사아자차카").error, /10글자/);
  assert.match(sanitizeName("토리!").error, /한글, 영문, 숫자/);
  assert.match(sanitizeName("<b>토리</b>").error, /한글, 영문, 숫자/);
  assert.match(sanitizeName("토리🐶").error, /한글, 영문, 숫자/);
  assert.equal(sanitizeName(undefined).ok, false);
  assert.equal(sanitizeName(null).ok, false);
});

test("rename은 성공할 때만 이름을 바꾼다", () => {
  const base = createDefaultState(T0);
  const good = rename(base, "  콩이 ", T0);
  assert.equal(good.ok, true);
  assert.equal(good.state.name, "콩이");
  assert.equal(good.state.lastAction, "rename");
  assert.equal(base.name, DEFAULT_NAME);
  const bad = rename(base, "!!", T0);
  assert.equal(bad.ok, false);
  assert.equal(bad.state, base);
  assert.match(bad.error, /한글/);
});

test("setSetting은 sound와 calm만 바꾸고 원본을 보존한다", () => {
  const base = createDefaultState(T0);
  const muted = setSetting(base, "sound", false);
  assert.equal(muted.settings.sound, false);
  assert.equal(base.settings.sound, true);
  assert.equal(setSetting(base, "calm", 1).settings.calm, true);
  assert.equal(setSetting(base, "unknown", true), base);
  assert.deepEqual(base.settings, { sound: true, calm: false });
});

test("describeNeeds는 세 가지 돌봄 지표를 백분율과 말로 보여 준다", () => {
  const state = { ...createDefaultState(T0), fullness: 0.82, mood: 0.5, sleepiness: 0.2 };
  const needs = describeNeeds(state);
  assert.deepEqual(needs.map((n) => n.key), ["fullness", "mood", "sleepiness"]);
  assert.equal(needs[0].percent, 82);
  assert.equal(needs[0].word, "배불러요");
  assert.equal(needs[1].percent, 50);
  assert.equal(needs[1].word, "괜찮아요");
  assert.equal(needs[2].word, "개운해요");
  assert.equal(describeNeeds({ ...state, mood: 0.1 })[1].word, "조금 심심해요");
  assert.equal(describeNeeds({ ...state, sleepiness: 0.9 })[2].word, "졸려요");
});

test("loadState: 저장값이 없거나 깨졌으면 기본 상태로 시작한다", () => {
  for (const stored of [null, undefined, "", "{oops", "[]", "null", "42"]) {
    const state = loadState(stored, T0);
    assert.deepEqual(state, createDefaultState(T0));
  }
  const calm = loadState(null, T0, { calm: true, sound: false });
  assert.deepEqual(calm.settings, { sound: false, calm: true });
});

test("loadState: 부분 저장값을 기본값과 합치고 범위를 정리한다", () => {
  const stored = {
    name: "토리",
    fullness: 5,
    mood: -3,
    sleepiness: "많이",
    sleeping: "true",
    lastTick: T0,
    settings: { sound: false, calm: "yes" },
  };
  const state = loadState(stored, T0);
  assert.equal(state.name, "토리");
  assert.equal(state.fullness, 1);
  assert.equal(state.mood, 0);
  assert.equal(state.sleepiness, createDefaultState(T0).sleepiness);
  assert.equal(state.sleeping, false);
  assert.equal(state.settings.sound, false);
  assert.equal(state.settings.calm, false);
  assert.equal(state.lastAction, null);
  const badName = loadState({ ...stored, name: "<script>", lastTick: undefined }, T0);
  assert.equal(badName.name, DEFAULT_NAME);
  assert.equal(badName.lastTick, T0);
});

test("loadState: 오프라인 경과를 반영하며 3시간에서 멈춘다", () => {
  const original = createDefaultState(T0);
  const stored = serializeState(original);
  const hourLater = loadState(stored, T0 + HOUR);
  assert.deepEqual(hourLater, advance(original, T0 + HOUR));
  const dayLater = loadState(stored, T0 + 24 * HOUR);
  const capped = loadState(stored, T0 + MAX_OFFLINE_MS);
  approx(dayLater.fullness, capped.fullness);
  approx(dayLater.mood, capped.mood);
  approx(dayLater.sleepiness, capped.sleepiness);
  assert.equal(dayLater.lastTick, T0 + 24 * HOUR);
  assert.equal(capped.lastTick, T0 + MAX_OFFLINE_MS);
  assert.ok(dayLater.fullness < original.fullness);
  assert.ok(dayLater.fullness >= 0);
});

test("serializeState와 loadState는 같은 시각이면 그대로 왕복한다", () => {
  let state = createDefaultState(T0);
  state = feed(state, T0 + 1000);
  state = pat(state, T0 + 2000);
  state = setSetting(state, "calm", true);
  const restored = loadState(serializeState(state), T0 + 2000);
  assert.deepEqual(restored, state);
  assert.equal(STORAGE_KEY, "kkubeok-pocket-pet-v1");
});

test("advance는 시간을 쪼개도 합쳐도 거의 같다", () => {
  const state = createDefaultState(T0);
  const oneStep = advance(state, T0 + HOUR);
  let stepped = state;
  for (let i = 1; i <= 3; i += 1) stepped = advance(stepped, T0 + i * 20 * 60_000);
  approx(stepped.fullness, oneStep.fullness, 1e-12);
  approx(stepped.mood, oneStep.mood, 1e-12);
  approx(stepped.sleepiness, oneStep.sleepiness, 1e-12);
});

test("잠든 채로 오래 오프라인이어도 평온하게 잠을 유지한다", () => {
  const stored = serializeState({ ...createDefaultState(T0), sleeping: true, sleepiness: 1 });
  const state = loadState(stored, T0 + 12 * HOUR);
  assert.equal(state.sleeping, true);
  assert.ok(state.fullness > 0.6);
  assert.ok(state.mood > 0.6);
  assert.equal(deriveMood(state), "sleeping");
  assert.equal(derivePose(state, T0 + 12 * HOUR), "sleeping");
  assert.equal(getBubbleText(state, T0 + 12 * HOUR), "새근새근…");
});

test("clamp01은 숫자를 0과 1 사이로 다듬는다", () => {
  assert.equal(clamp01(-1), 0);
  assert.equal(clamp01(2), 1);
  assert.equal(clamp01(0.4), 0.4);
  assert.equal(clamp01(Number.NaN), 0);
  assert.equal(clamp01("0.5"), 0);
});

test("어떤 수치 조합에서도 실패 상태가 나오지 않는다", () => {
  const allowedMoods = new Set(["sleeping", "sleepy", "hungry", "lonely", "content"]);
  const allowedPoses = new Set(["sleeping", "eating", "happy", "sleepy", "droopy", "idle"]);
  const base = createDefaultState(T0);
  for (const fullness of [0, 0.35, 0.7, 1]) {
    for (const mood of [0, 0.35, 0.7, 1]) {
      for (const sleepiness of [0, 0.7, 1]) {
        const state = { ...base, fullness, mood, sleepiness };
        assert.ok(allowedMoods.has(deriveMood(state)));
        assert.ok(allowedPoses.has(derivePose(state, T0)));
        assert.ok(getBubbleText(state, T0).length > 0);
      }
    }
  }
  assert.equal(MAX_OFFLINE_MS, 3 * HOUR);
});
