export const LANES = Object.freeze(["kick", "snare", "hat", "bass"]);
export const STEPS_PER_BAR = 16;
export const BARS_PER_LOOP = 8;
export const TOTAL_STEPS = STEPS_PER_BAR * BARS_PER_LOOP;
export const BPM_MIN = 60;
export const BPM_MAX = 200;
export const KIT_VERSION = 1;

export const NOTE_OPTIONS = Object.freeze([28, 31, 33, 36, 38, 40, 43]);
export const NOTE_LABELS = Object.freeze({
  28: "E1",
  31: "G1",
  33: "A1",
  36: "C2",
  38: "D2",
  40: "E2",
  43: "G2",
});
export const LANE_LABELS = Object.freeze({
  kick: "킥",
  snare: "스네어",
  hat: "햇",
  bass: "베이스",
});

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function inRange(value, max) {
  return Number.isInteger(value) && value >= 0 && value < max;
}

function emptySteps() {
  return Array.from({ length: BARS_PER_LOOP }, () =>
    Array.from({ length: STEPS_PER_BAR }, () => false),
  );
}

export function createEmptyKit() {
  return {
    name: "내 키트",
    bpm: 128,
    lanes: {
      kick: { volume: 0.9, muted: false, steps: emptySteps() },
      snare: { volume: 0.55, muted: false, steps: emptySteps() },
      hat: { volume: 0.4, muted: false, steps: emptySteps() },
      bass: { volume: 0.6, muted: false, steps: emptySteps() },
    },
    bassNotes: Array.from({ length: BARS_PER_LOOP }, () => 28),
  };
}

export function cloneKit(kit) {
  return JSON.parse(JSON.stringify(kit));
}

export function clampBpm(value, fallback = 128) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(BPM_MIN, Math.min(BPM_MAX, Math.round(number)));
}

export function parseBpm(raw) {
  const text = String(raw ?? "").trim();
  if (text === "") {
    return { ok: false, error: "BPM을 입력해 주세요." };
  }
  const number = Number(text);
  if (!Number.isFinite(number) || !Number.isInteger(number)) {
    return { ok: false, error: "BPM은 정수로 입력해 주세요." };
  }
  if (number < BPM_MIN || number > BPM_MAX) {
    return {
      ok: false,
      error: `BPM은 ${BPM_MIN}에서 ${BPM_MAX} 사이여야 합니다.`,
    };
  }
  return { ok: true, value: number };
}

export function setBpm(kit, bpm) {
  const next = cloneKit(kit);
  next.bpm = clampBpm(bpm, kit.bpm);
  return next;
}

export function sanitizeSlotName(raw) {
  const name = String(raw ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (name.length === 0) {
    return { ok: false, error: "저장할 키트 이름을 입력해 주세요." };
  }
  if (name.length > 24) {
    return { ok: false, error: "이름은 24자 이내로 입력해 주세요." };
  }
  return { ok: true, name };
}

export function setStep(kit, lane, bar, step, on) {
  if (!LANES.includes(lane) || !inRange(bar, BARS_PER_LOOP) || !inRange(step, STEPS_PER_BAR)) {
    throw new RangeError("잘못된 스텝 위치입니다.");
  }
  const next = cloneKit(kit);
  next.lanes[lane].steps[bar][step] = Boolean(on);
  return next;
}

export function toggleStep(kit, lane, bar, step) {
  const current = kit.lanes[lane].steps[bar][step];
  return setStep(kit, lane, bar, step, !current);
}

export function setLaneVolume(kit, lane, value) {
  if (!LANES.includes(lane)) throw new RangeError("잘못된 레인입니다.");
  const next = cloneKit(kit);
  next.lanes[lane].volume = Math.round(clamp01(Number(value) || 0) * 100) / 100;
  return next;
}

export function toggleLaneMute(kit, lane) {
  if (!LANES.includes(lane)) throw new RangeError("잘못된 레인입니다.");
  const next = cloneKit(kit);
  next.lanes[lane].muted = !next.lanes[lane].muted;
  return next;
}

export function clearBar(kit, bar) {
  if (!inRange(bar, BARS_PER_LOOP)) throw new RangeError("잘못된 마디입니다.");
  const next = cloneKit(kit);
  for (const lane of LANES) {
    next.lanes[lane].steps[bar] = Array.from({ length: STEPS_PER_BAR }, () => false);
  }
  return next;
}

export function copyBar(kit, from, to) {
  if (!inRange(from, BARS_PER_LOOP) || !inRange(to, BARS_PER_LOOP)) {
    throw new RangeError("잘못된 마디입니다.");
  }
  const next = cloneKit(kit);
  for (const lane of LANES) {
    next.lanes[lane].steps[to] = [...next.lanes[lane].steps[from]];
  }
  next.bassNotes[to] = next.bassNotes[from];
  return next;
}

export function setBarNote(kit, bar, midi) {
  if (!inRange(bar, BARS_PER_LOOP)) throw new RangeError("잘못된 마디입니다.");
  const note = Number(midi);
  const next = cloneKit(kit);
  next.bassNotes[bar] = NOTE_OPTIONS.includes(note) ? note : 28;
  return next;
}

export function normalizeKit(value) {
  if (!value || typeof value !== "object" || !value.lanes || typeof value.lanes !== "object") {
    return null;
  }
  const lanes = {};
  for (const lane of LANES) {
    const source = value.lanes[lane];
    if (!source || !Array.isArray(source.steps) || source.steps.length !== BARS_PER_LOOP) {
      return null;
    }
    const steps = [];
    for (let bar = 0; bar < BARS_PER_LOOP; bar += 1) {
      const row = source.steps[bar];
      if (!Array.isArray(row) || row.length !== STEPS_PER_BAR) return null;
      steps.push(row.map(Boolean));
    }
    const volume = Number(source.volume);
    lanes[lane] = {
      volume: Number.isFinite(volume) ? clamp01(volume) : 0.6,
      muted: Boolean(source.muted),
      steps,
    };
  }
  const notes =
    Array.isArray(value.bassNotes) && value.bassNotes.length === BARS_PER_LOOP
      ? value.bassNotes.map((note) => (NOTE_OPTIONS.includes(Number(note)) ? Number(note) : 28))
      : Array.from({ length: BARS_PER_LOOP }, () => 28);
  const name =
    typeof value.name === "string" && value.name.trim() !== ""
      ? value.name.trim().slice(0, 40)
      : "내 키트";
  return { name, bpm: clampBpm(value.bpm, 128), lanes, bassNotes: notes };
}

export function serializeKit(kit) {
  const normalized = normalizeKit(kit);
  if (!normalized) throw new Error("저장할 수 없는 키트입니다.");
  return JSON.stringify({ version: KIT_VERSION, kit: normalized });
}

export function deserializeKit(text) {
  try {
    const parsed = JSON.parse(String(text));
    const candidate = parsed && parsed.kit ? parsed.kit : parsed;
    const kit = normalizeKit(candidate);
    if (!kit) {
      return { ok: false, error: "키트 데이터 형식이 올바르지 않습니다." };
    }
    return { ok: true, kit };
  } catch {
    return { ok: false, error: "키트 데이터를 읽을 수 없습니다." };
  }
}

export function midiToFreq(midi) {
  return 440 * Math.pow(2, (Number(midi) - 69) / 12);
}

export function stepSeconds(bpm) {
  return 60 / clampBpm(bpm, 128) / 4;
}

export function encodeWav(channels, sampleRate = 44100) {
  if (!Array.isArray(channels) || channels.length === 0) {
    throw new Error("WAV로 만들 오디오 채널이 없습니다.");
  }
  const numChannels = channels.length;
  const frames = channels[0].length;
  const bytesPerSample = 2;
  const dataSize = frames * numChannels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset, text) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let frame = 0; frame < frames; frame += 1) {
    for (let channel = 0; channel < numChannels; channel += 1) {
      const sample = Math.max(-1, Math.min(1, Number(channels[channel][frame]) || 0));
      const int16 = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      view.setInt16(offset, Math.round(int16), true);
      offset += bytesPerSample;
    }
  }
  return buffer;
}

export function createRng(seed) {
  let state = Number(seed) >>> 0 || 1;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let r = Math.imul(state ^ (state >>> 15), 1 | state);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const PROGRESSIONS = [
  [0, 0, 2, 0, 3, 2, 0, 0],
  [0, 0, 2, 4, 3, 2, 0, 0],
  [0, 3, 0, 4, 0, 3, 2, 0],
  [0, 0, 0, 2, 3, 3, 2, 0],
];

export function generateKit(seed, options = {}) {
  const rng = createRng(seed);
  const kit = createEmptyKit();
  kit.bpm = clampBpm(options.bpm, 128);
  kit.name = options.name ?? "랜덤 키트";
  const progression = PROGRESSIONS[Math.floor(rng() * PROGRESSIONS.length)];

  for (let bar = 0; bar < BARS_PER_LOOP; bar += 1) {
    kit.bassNotes[bar] = NOTE_OPTIONS[progression[bar] % NOTE_OPTIONS.length];
    let bassCount = 0;
    for (let step = 0; step < STEPS_PER_BAR; step += 1) {
      let kick = step % 4 === 0 && rng() < 0.92;
      if (!kick && rng() < 0.05) kick = true;
      if (step === 0 || step === 8) kick = true;

      const snare = step === 4 || step === 12 ? rng() < 0.78 : rng() < 0.035;

      let hat = step % 2 === 1 ? rng() < 0.82 : rng() < 0.3;
      if ((bar === 3 || bar === 7) && step >= 12) hat = rng() < 0.9;

      let bass = rng() < 0.22;
      if (step === 0 && rng() < 0.85) bass = true;
      if (bass) bassCount += 1;

      kit.lanes.kick.steps[bar][step] = kick;
      kit.lanes.snare.steps[bar][step] = snare;
      kit.lanes.hat.steps[bar][step] = hat;
      kit.lanes.bass.steps[bar][step] = bass;
    }
    if (bassCount === 0) kit.lanes.bass.steps[bar][0] = true;
    if (!kit.lanes.kick.steps[bar].some(Boolean)) kit.lanes.kick.steps[bar][0] = true;
  }
  return kit;
}

export function rerollKit(kit, seed) {
  const next = generateKit(seed, { bpm: kit.bpm, name: kit.name });
  for (const lane of LANES) {
    next.lanes[lane].volume = kit.lanes[lane].volume;
    next.lanes[lane].muted = kit.lanes[lane].muted;
  }
  return next;
}
