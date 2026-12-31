import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SEED, PART_NAMES, VARIANTS, changeSeed, cleanSeed, cloneState, createState,
  decodeState, derivePalette, deriveVariant, encodeState, hashString, hexToRgb, hslToHex,
  isHexColor, mulberry32, normalizeHex, randomSeed, rerollAll, rerollPart, sanitizeState,
  serializeState, setPaletteColor, setPart, toggleLock,
} from "./logic.js";

test("hashString and mulberry32 are deterministic", () => {
  assert.equal(hashString("씨앗"), hashString("씨앗"));
  assert.notEqual(hashString("씨앗"), hashString("씨앗2"));
  const a = mulberry32(42);
  const b = mulberry32(42);
  const seqA = Array.from({ length: 5 }, () => a());
  const seqB = Array.from({ length: 5 }, () => b());
  assert.deepEqual(seqA, seqB);
  assert.ok(seqA.every((v) => v >= 0 && v < 1));
  assert.notDeepEqual(seqA, Array.from({ length: 5 }, () => mulberry32(43)()));
});

test("deriveVariant is stable, in range, and varies with counter", () => {
  for (const part of ["head", "eyes", "ears", "body"]) {
    const n = VARIANTS[part].length;
    const v = deriveVariant("포근한 두부 42", part, 0);
    assert.equal(v, deriveVariant("포근한 두부 42", part, 0));
    assert.ok(Number.isInteger(v) && v >= 0 && v < n);
    const seen = new Set();
    for (let c = 0; c < 20; c++) seen.add(deriveVariant("포근한 두부 42", part, c));
    assert.ok(seen.size > 1, part + " should vary across counters");
  }
  assert.throws(() => deriveVariant("x", "unknown", 0));
});

test("derivePalette yields five valid colors and is seed dependent", () => {
  const p1 = derivePalette("별빛 두부 7", 0);
  const p2 = derivePalette("별빛 두부 7", 0);
  assert.equal(p1.length, 5);
  assert.ok(p1.every(isHexColor));
  assert.deepEqual(p1, p2);
  const joined = new Set(["별빛 두부 7", "포근한 고양이 123", "용감한 참새 456", "느긋한 감자 999"]
    .map((s) => derivePalette(s, 0).join(",")));
  assert.ok(joined.size > 1);
  assert.notDeepEqual(derivePalette("별빛 두부 7", 0), derivePalette("별빛 두부 7", 1));
});

test("hslToHex and hex helpers", () => {
  assert.equal(hslToHex(0, 100, 50), "#ff0000");
  assert.equal(hslToHex(120, 100, 50), "#00ff00");
  assert.equal(hslToHex(240, 100, 50), "#0000ff");
  assert.deepEqual(hexToRgb("#ff8000"), [255, 128, 0]);
  assert.equal(normalizeHex("#ABC"), "#aabbcc");
  assert.equal(normalizeHex("nope", "#123456"), "#123456");
  assert.equal(isHexColor("#112233"), true);
  assert.equal(isHexColor("112233"), false);
});

test("cleanSeed trims, collapses whitespace and caps length", () => {
  assert.equal(cleanSeed("  포근한   두부  "), "포근한 두부");
  assert.equal(cleanSeed(""), "");
  assert.equal(cleanSeed(null), "");
  assert.equal(cleanSeed("가".repeat(100)).length, 40);
});

test("createState is deterministic and complete", () => {
  const a = createState("포근한 두부 42");
  const b = createState("포근한 두부 42");
  assert.deepEqual(a, b);
  assert.equal(a.seed, "포근한 두부 42");
  assert.equal(a.palette.length, 5);
  for (const part of PART_NAMES) {
    assert.equal(a.locks[part], false);
    assert.equal(a.counters[part], 0);
  }
  assert.deepEqual(createState("  ").parts, createState(DEFAULT_SEED).parts);
});

test("rerollPart changes only the target part and increments its counter", () => {
  const base = createState("용감한 참새 456");
  for (const part of ["head", "eyes", "ears", "body"]) {
    const next = rerollPart(base, part);
    assert.notEqual(next.parts[part], base.parts[part], part + " should change");
    assert.ok(next.counters[part] >= 1, "counter advances");
    for (const other of ["head", "eyes", "ears", "body"]) {
      if (other !== part) {
        assert.equal(next.parts[other], base.parts[other]);
        assert.equal(next.counters[other], 0);
      }
    }
    assert.deepEqual(next.palette, base.palette);
    assert.deepEqual(base, createState("용감한 참새 456"), "input state must not mutate");
  }
  const pal = rerollPart(base, "palette");
  assert.notDeepEqual(pal.palette, base.palette);
  assert.deepEqual(pal.parts, base.parts);
  assert.ok(pal.counters.palette >= 1);
});

test("rerollPart never repeats the current variant on the next shuffle", () => {
  let state = createState("반짝이는 도토리 321");
  for (let i = 0; i < 30; i++) {
    const prev = state;
    state = rerollPart(state, "ears");
    assert.notEqual(state.parts.ears, prev.parts.ears);
  }
  assert.throws(() => rerollPart(state, "tail"));
});

test("rerollAll respects locks", () => {
  let state = createState("느긋한 감자 789");
  state = toggleLock(toggleLock(state, "head"), "palette");
  assert.equal(state.locks.head, true);
  assert.equal(state.locks.palette, true);
  const next = rerollAll(state);
  assert.equal(next.parts.head, state.parts.head);
  assert.deepEqual(next.palette, state.palette);
  assert.equal(next.locks.head, true);
  assert.equal(next.locks.palette, true);
  assert.notEqual(next.parts.eyes, state.parts.eyes);
  assert.notEqual(next.parts.ears, state.parts.ears);
  assert.notEqual(next.parts.body, state.parts.body);

  const unlocked = createState("느긋한 감자 789");
  const all = rerollAll(unlocked);
  for (const part of ["head", "eyes", "ears", "body"]) {
    assert.notEqual(all.parts[part], unlocked.parts[part], part);
  }
  assert.notDeepEqual(all.palette, unlocked.palette);
});

test("changeSeed resets unlocked parts and keeps locked ones", () => {
  const base = toggleLock(createState("별빛 두부 7"), "ears");
  const next = changeSeed(base, "  새로운   씨앗  ");
  assert.equal(next.seed, "새로운 씨앗");
  const fresh = createState("새로운 씨앗");
  assert.equal(next.parts.ears, base.parts.ears);
  assert.equal(next.parts.head, fresh.parts.head);
  assert.equal(next.parts.eyes, fresh.parts.eyes);
  assert.equal(next.parts.body, fresh.parts.body);
  assert.deepEqual(next.palette, fresh.palette);
  assert.equal(next.locks.ears, true);
  assert.equal(changeSeed(base, "   "), null);
});

test("toggleLock, setPart and setPaletteColor are pure and validated", () => {
  const base = createState("별빛 두부 7");
  const locked = toggleLock(base, "eyes");
  assert.equal(locked.locks.eyes, true);
  assert.equal(toggleLock(locked, "eyes").locks.eyes, false);
  assert.equal(base.locks.eyes, false);

  assert.equal(setPart(base, "head", 2).parts.head, 2);
  assert.equal(setPart(base, "head", -1).parts.head, VARIANTS.head.length - 1);
  assert.equal(setPart(base, "head", 99).parts.head, 99 % VARIANTS.head.length);
  assert.equal(setPart(base, "head", "bad"), base);
  assert.throws(() => setPart(base, "palette", 0));

  const recolored = setPaletteColor(base, 0, "#FF0000");
  assert.equal(recolored.palette[0], "#ff0000");
  assert.equal(base.palette[0] === "#FF0000", false);
  assert.equal(setPaletteColor(base, 0, "red"), base);
  assert.equal(setPaletteColor(base, 9, "#ff0000"), base);
  assert.equal(setPaletteColor(base, 1.5, "#ff0000"), base);

  const originalHead = base.parts.head;
  const originalColor = base.palette[0];
  const copy = cloneState(base);
  copy.parts.head = (originalHead + 1) % VARIANTS.head.length;
  copy.palette[0] = "#000000";
  assert.equal(base.parts.head, originalHead);
  assert.equal(base.palette[0], originalColor);
  assert.notEqual(copy.palette[0], base.palette[0]);
});

test("encodeState / decodeState round-trip and change with edits", () => {
  let state = createState("포근한 고양이 123");
  state = setPart(state, "body", 3);
  state = setPaletteColor(state, 2, "#12ab34");
  state = toggleLock(state, "body");
  state = rerollPart(state, "eyes");
  const hash = encodeState(state);
  assert.match(hash, /^[A-Za-z0-9_-]+$/);
  const decoded = decodeState("#" + hash);
  assert.deepEqual(decoded, state);
  assert.deepEqual(decodeState(hash), state);

  assert.notEqual(encodeState(changeSeed(state, "다른 씨앗")), hash);
  assert.notEqual(encodeState(setPart(state, "head", (state.parts.head + 1) % 5)), hash);
  assert.notEqual(encodeState(setPaletteColor(state, 0, "#000000")), hash);
  assert.notEqual(encodeState(toggleLock(state, "head")), hash);
});

test("decodeState rejects junk and sanitizes damaged payloads", () => {
  assert.equal(decodeState(""), null);
  assert.equal(decodeState("#"), null);
  assert.equal(decodeState("!!!not-base64!!!"), null);
  assert.equal(decodeState("#" + Buffer.from("not json").toString("base64url")), null);
  assert.equal(sanitizeState(null), null);
  assert.equal(sanitizeState("x"), null);

  const raw = {
    v: 1,
    s: "  망가진   씨앗  ",
    p: [-3, 99, 2.9, "x"],
    pal: ["#ff0000", "bad", "#abc", null, "#00ff00"],
    l: [1, 0, true, 0, "yes"],
    c: [-5, 7.8, "x", 2, 3],
  };
  const clean = sanitizeState(raw);
  assert.equal(clean.seed, "망가진 씨앗");
  assert.equal(clean.parts.head, VARIANTS.head.length - 3);
  assert.equal(clean.parts.eyes, 99 % VARIANTS.eyes.length);
  assert.equal(clean.parts.ears, 2);
  assert.equal(clean.parts.body, deriveVariant("망가진 씨앗", "body", 0));
  const fallbackPalette = derivePalette("망가진 씨앗", 0);
  assert.equal(clean.palette[0], "#ff0000");
  assert.equal(clean.palette[1], fallbackPalette[1]);
  assert.equal(clean.palette[2], "#aabbcc");
  assert.equal(clean.palette[3], fallbackPalette[3]);
  assert.equal(clean.palette[4], "#00ff00");
  assert.equal(clean.locks.head, true);
  assert.equal(clean.locks.ears, true);
  assert.equal(clean.locks.body, false);
  assert.equal(clean.locks.palette, false);
  assert.equal(clean.counters.head, 0);
  assert.equal(clean.counters.eyes, 7);
  assert.equal(clean.counters.ears, 0);
  assert.equal(clean.counters.palette, 3);

  const defaults = sanitizeState({});
  assert.equal(defaults.seed, DEFAULT_SEED);
  assert.deepEqual(serializeState(defaults).p, ["head", "eyes", "ears", "body"].map((k) => defaults.parts[k]));
});

test("randomSeed is deterministic with an injected rand and keeps 3-digit number", () => {
  const seq = [0, 0, 0];
  let i = 0;
  const rand = () => seq[i++ % seq.length];
  assert.equal(randomSeed(() => 0), "포근한 두부 100");
  assert.equal(randomSeed(rand), "포근한 두부 100");
  assert.equal(randomSeed(() => 0.999999), "새침한 참새 999");
  const generated = randomSeed();
  assert.match(generated, /^[가-힣]+ [가-힣]+ \d{3}$/);
});
