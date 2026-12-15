// Pure logic for the keystroke foley studio. No DOM, no Web Audio here.

export const MAX_SCRIPT_CHARS = 2000;
export const MAX_EVENTS = 3000;

export const DEFAULT_PROFILE = {
  id: "linear",
  name: "리니어 도크",
  tone: 0.38,
  noise: 0.55,
  gain: 0.72,
  pitchVar: 0.45,
  decay: 0.085,
  click: 0.12,
  thump: 0.85,
};

export const PROFILES = [
  {
    ...DEFAULT_PROFILE,
    id: "linear",
    name: "리니어 도크",
    tagline: "깊고 부드러운 저음",
    tone: 0.38,
    noise: 0.55,
    gain: 0.72,
    pitchVar: 0.45,
    decay: 0.085,
    click: 0.12,
    thump: 0.85,
  },
  {
    ...DEFAULT_PROFILE,
    id: "tactile",
    name: "택타일 범프",
    tagline: "또각, 손맛이 들리는 소리",
    tone: 0.55,
    noise: 0.45,
    gain: 0.78,
    pitchVar: 0.5,
    decay: 0.07,
    click: 0.26,
    thump: 0.68,
  },
  {
    ...DEFAULT_PROFILE,
    id: "clicky",
    name: "클리키",
    tagline: "경쾌하고 또렷한 찰칵",
    tone: 0.78,
    noise: 0.35,
    gain: 0.7,
    pitchVar: 0.35,
    decay: 0.055,
    click: 0.78,
    thump: 0.45,
  },
  {
    ...DEFAULT_PROFILE,
    id: "typewriter",
    name: "타자기",
    tagline: "묵직한 금속 타건",
    tone: 0.62,
    noise: 0.3,
    gain: 0.82,
    pitchVar: 0.7,
    decay: 0.12,
    click: 0.5,
    thump: 0.98,
  },
];

export function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function sanitizeProfile(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const base = DEFAULT_PROFILE;
  const pick = (key, fallback, min, max) => {
    if (source[key] === undefined) return fallback;
    const n = Number(source[key]);
    return Number.isFinite(n) ? clamp(n, min, max) : fallback;
  };
  return {
    id: typeof source.id === "string" && source.id ? source.id.slice(0, 40) : base.id,
    name:
      typeof source.name === "string" && source.name.trim()
        ? source.name.trim().slice(0, 40)
        : base.name,
    tone: pick("tone", base.tone, 0, 1),
    noise: pick("noise", base.noise, 0, 1),
    gain: pick("gain", base.gain, 0, 1),
    pitchVar: pick("pitchVar", base.pitchVar, 0, 1),
    decay: pick("decay", base.decay, 0.03, 0.35),
    click: pick("click", base.click, 0, 1),
    thump: pick("thump", base.thump, 0, 1),
  };
}

export function mulberry32(seed) {
  let a = Number(seed) >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function scriptToKeystrokes(text, options = {}) {
  const source = String(text ?? "");
  const chars = Array.from(source);
  const cpm = clamp(options.cpm ?? 360, 60, 1200);
  const seed = (Number(options.seed) || 1) >>> 0;
  const profile = sanitizeProfile(options.profile);
  const rand = mulberry32(seed);
  const interval = 60000 / cpm;
  const events = [];
  let time = 0;
  let truncated = chars.length > MAX_SCRIPT_CHARS;
  const limit = Math.min(chars.length, MAX_SCRIPT_CHARS);

  for (let i = 0; i < limit; i++) {
    if (events.length >= MAX_EVENTS) {
      truncated = true;
      break;
    }
    const ch = chars[i];
    if (ch === "\r") continue;
    if (ch === "\n") {
      time += interval * 2.2;
      continue;
    }
    if (ch === "\t") {
      time += interval * 1.4;
      continue;
    }
    const jitter = 0.65 + rand() * 0.7;
    time += interval * jitter;
    const velocity = clamp(
      0.55 + rand() * 0.45 + (ch === " " ? 0.08 : 0),
      0.35,
      1.15
    );
    const pitch = 1 + (rand() * 2 - 1) * 0.12 * profile.pitchVar;
    events.push({ time: Math.round(time), char: ch, velocity, pitch });
    if (".,!?;:".includes(ch)) time += interval * (0.9 + rand() * 0.8);
    else if (ch === " ") time += interval * 0.25;
  }

  const tail = profile.decay * 2 + 0.5;
  const duration = events.length
    ? events[events.length - 1].time / 1000 + tail
    : 0;

  return {
    events,
    duration,
    charCount: limit,
    truncated,
  };
}

export function waveformPeaks(samples, buckets = 120) {
  const count = Math.max(1, Math.floor(buckets));
  const peaks = new Array(count).fill(0);
  if (!samples || samples.length === 0) return peaks;
  const size = samples.length / count;
  for (let b = 0; b < count; b++) {
    const start = Math.floor(b * size);
    const end = Math.max(start + 1, Math.floor((b + 1) * size));
    let peak = 0;
    for (let i = start; i < end && i < samples.length; i++) {
      const v = Math.abs(samples[i]);
      if (v > peak) peak = v;
    }
    peaks[b] = Math.min(1, peak);
  }
  return peaks;
}

export function previewPeaks(profile, buckets = 64, seed = 11) {
  const p = sanitizeProfile(profile);
  const count = Math.max(8, Math.floor(buckets));
  const rand = mulberry32(seed);
  const hits = [];
  let t = 0;
  for (let i = 0; i < 10; i++) {
    t += 0.13 + rand() * 0.09;
    hits.push({ time: t, velocity: 0.6 + rand() * 0.4 });
  }
  const total = t + 0.35;
  const peaks = new Array(count).fill(0);
  let max = 0.0001;
  for (let b = 0; b < count; b++) {
    const time = (b / (count - 1)) * total;
    let sum = 0.015;
    for (const hit of hits) {
      if (time >= hit.time) {
        const amp = hit.velocity * Math.exp(-(time - hit.time) / (p.decay * 2.1));
        sum += amp * (0.6 + p.noise * 0.4);
      }
    }
    peaks[b] = sum;
    if (sum > max) max = sum;
  }
  return peaks.map((v) => Math.min(1, v / max));
}

export function formatDuration(seconds) {
  const s = Math.max(0, Number(seconds) || 0);
  const minutes = Math.floor(s / 60);
  const rest = s - minutes * 60;
  return `${minutes}:${rest.toFixed(1).padStart(4, "0")}`;
}

export function wavByteSize(sampleCount) {
  return 44 + Math.max(0, Math.floor(sampleCount) || 0) * 2;
}

function writeAscii(view, offset, text) {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

export function encodeWav(samples, sampleRate = 44100) {
  const sr = Math.round(clamp(sampleRate, 8000, 192000));
  const count = samples ? samples.length : 0;
  const buffer = new ArrayBuffer(44 + count * 2);
  const view = new DataView(buffer);
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + count * 2, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, count * 2, true);
  let offset = 44;
  for (let i = 0; i < count; i++) {
    const s = clamp(samples[i], -1, 1);
    const v = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
    view.setInt16(offset, v, true);
    offset += 2;
  }
  return new Uint8Array(buffer);
}

export function sanitizePreset(raw) {
  if (!raw || typeof raw !== "object") return null;
  const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 40) : "";
  if (!name) return null;
  const id =
    typeof raw.id === "string" && raw.id.trim()
      ? raw.id.trim().slice(0, 64)
      : "";
  if (!id) return null;
  const createdAt = Number.isFinite(Number(raw.createdAt))
    ? Number(raw.createdAt)
    : 0;
  return { id, name, createdAt, profile: sanitizeProfile(raw.profile) };
}

export function parsePresets(json) {
  if (typeof json !== "string" || !json) return [];
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    return [];
  }
  const list = Array.isArray(data) ? data : data && data.presets;
  if (!Array.isArray(list)) return [];
  return list
    .map(sanitizePreset)
    .filter(Boolean)
    .slice(0, 30);
}
