export const MIN_LOOP_GAP = 0.25;
export const SPEED_MIN = 50;
export const SPEED_MAX = 125;
export const MAX_FILE_BYTES = 60 * 1024 * 1024;
export const MAX_PRESETS = 30;
export const MAX_NOTES = 8000;

const AUDIO_EXTENSIONS = ["mp3", "wav", "m4a", "aac", "ogg", "oga", "opus", "flac", "webm"];

export function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function formatTime(seconds, withTenths = true) {
  const safe = Math.max(0, Number(seconds) || 0);
  const tenths = Math.floor(safe * 10 + 1e-6);
  const minutes = Math.floor(tenths / 600);
  const secs = Math.floor((tenths % 600) / 10);
  const tenth = tenths % 10;
  const base = `${minutes}:${String(secs).padStart(2, "0")}`;
  return withTenths ? `${base}.${tenth}` : base;
}

export function formatBytes(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${Math.round(n)}B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)}KB`;
  return `${(n / (1024 * 1024)).toFixed(1)}MB`;
}

export function trackTitleFromFilename(filename) {
  const raw = String(filename || "").split(/[\\/]/).pop() || "";
  const withoutExt = raw.replace(/\.[a-z0-9]{1,5}$/i, "").trim();
  return withoutExt.slice(0, 120) || "이름 없는 곡";
}

export function validateAudioFile(file) {
  if (!file || typeof file !== "object") {
    return { ok: false, error: "오디오 파일을 선택하세요." };
  }
  const name = String(file.name || "");
  const size = Number(file.size) || 0;
  const type = String(file.type || "").toLowerCase();
  const ext = (name.match(/\.([a-z0-9]{1,5})$/i)?.[1] || "").toLowerCase();
  const looksAudio = type.startsWith("audio/") || AUDIO_EXTENSIONS.includes(ext);
  if (!looksAudio) {
    return { ok: false, error: "오디오 파일이 아니에요. MP3, WAV, M4A, OGG, FLAC 파일을 골라 주세요." };
  }
  if (size === 0) {
    return { ok: false, error: "비어 있는 파일이에요. 다른 파일을 골라 주세요." };
  }
  if (size > MAX_FILE_BYTES) {
    return { ok: false, error: `파일이 너무 커요. 60MB 이하만 저장할 수 있습니다. (${formatBytes(size)})` };
  }
  return { ok: true, error: "" };
}

export function normalizeLoop(a, b, duration) {
  const dur = Math.max(0, Number(duration) || 0);
  if (dur === 0) return { a: 0, b: 0 };
  const gap = Math.min(MIN_LOOP_GAP, dur);
  let start = clamp(a, 0, dur);
  let end = clamp(b, 0, dur);
  if (end - start < gap) {
    if (start + gap <= dur) end = start + gap;
    else start = Math.max(0, end - gap);
  }
  return { a: start, b: end };
}

export function setLoopPoint(which, value, loop, duration) {
  const dur = Math.max(0, Number(duration) || 0);
  const current = normalizeLoop(loop?.a, loop?.b, dur);
  const point = clamp(value, 0, dur);
  const gap = Math.min(MIN_LOOP_GAP, dur);
  if (which === "a") {
    return normalizeLoop(Math.min(point, current.b - gap), current.b, dur);
  }
  return normalizeLoop(current.a, Math.max(point, current.a + gap), dur);
}

export function loopLength(loop) {
  return Math.max(0, (Number(loop?.b) || 0) - (Number(loop?.a) || 0));
}

export function clampSpeed(percent) {
  return Math.round(clamp(percent, SPEED_MIN, SPEED_MAX));
}

export function stepSpeed(percent, delta) {
  return clampSpeed(clampSpeed(percent) + (Number(delta) || 0));
}

export function percentToRate(percent) {
  return clampSpeed(percent) / 100;
}

export function wrapPosition(position, loop, loopOn) {
  const pos = Math.max(0, Number(position) || 0);
  if (!loopOn) return pos;
  const a = Math.max(0, Number(loop?.a) || 0);
  const b = Math.max(a, Number(loop?.b) || 0);
  const len = b - a;
  if (len <= 0) return a;
  if (pos < b) return pos;
  return a + ((pos - b) % len);
}

export function computeRewind(position, seconds, loop, loopOn) {
  const target = Math.max(0, (Number(position) || 0) - Math.max(0, Number(seconds) || 0));
  if (loopOn) return Math.max(Math.max(0, Number(loop?.a) || 0), Math.min(target, Number(loop?.b) || target));
  return target;
}

export function validateBpm(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return { ok: false, bpm: 96, error: "BPM을 숫자로 입력하세요." };
  const rounded = Math.round(n);
  if (rounded < 40 || rounded > 240) {
    return { ok: false, bpm: clamp(rounded, 40, 240), error: "BPM은 40에서 240 사이여야 합니다." };
  }
  return { ok: true, bpm: rounded, error: "" };
}

export function beatSchedule(bpm, beats = 4) {
  const safeBpm = clamp(bpm, 40, 240);
  const count = Math.max(1, Math.min(16, Math.round(Number(beats) || 4)));
  const beatSeconds = 60 / safeBpm;
  return Array.from({ length: count }, (_, i) => i * beatSeconds);
}

export function countInSeconds(bpm, beats = 4) {
  const safeBpm = clamp(bpm, 40, 240);
  return (Math.max(1, Math.round(Number(beats) || 4)) * 60) / safeBpm;
}

export function validatePreset(name, loop) {
  const clean = String(name ?? "").trim().replace(/\s+/g, " ");
  if (!clean) return { ok: false, error: "프리셋 이름을 입력하세요." };
  if ([...clean].length > 30) return { ok: false, error: "이름은 30자 이내로 적어 주세요." };
  if (loopLength(loop) < MIN_LOOP_GAP - 1e-9) {
    return { ok: false, error: "반복 구간이 너무 짧습니다. A와 B를 0.25초 이상 벌려 주세요." };
  }
  return { ok: true, name: clean, error: "" };
}

export function addPreset(presets, preset, limit = MAX_PRESETS) {
  const list = Array.isArray(presets) ? presets : [];
  if (!preset || !preset.id) return list.slice();
  const next = [preset, ...list.filter((p) => p.id !== preset.id)];
  return next.slice(0, Math.max(1, limit));
}

export function removePreset(presets, id) {
  return (Array.isArray(presets) ? presets : []).filter((p) => p.id !== id);
}

export function sanitizeNotes(text) {
  return String(text ?? "").replace(/\r\n/g, "\n").slice(0, MAX_NOTES);
}

export function normalizePeaks(raw) {
  if (!Array.isArray(raw) || raw.length < 8) return null;
  const peaks = raw
    .slice(0, 4096)
    .map((v) => (Number.isFinite(Number(v)) ? clamp(Number(v), 0, 1) : 0));
  return peaks.some((v) => v > 0) ? peaks : null;
}

export function peaksFromChannels(channels, bins = 480) {
  const count = Math.max(1, Math.round(Number(bins) || 480));
  const list = (Array.isArray(channels) ? channels : []).filter((c) => c && c.length > 0);
  if (list.length === 0) return new Array(count).fill(0);
  const length = Math.max(...list.map((c) => c.length));
  const out = new Float64Array(count);
  const step = length / count;
  for (const channel of list) {
    for (let bin = 0; bin < count; bin += 1) {
      const start = Math.floor(bin * step);
      const end = Math.min(channel.length, Math.max(start + 1, Math.floor((bin + 1) * step)));
      let peak = 0;
      for (let i = start; i < end; i += 1) {
        const v = Math.abs(channel[i]);
        if (v > peak) peak = v;
      }
      if (peak > out[bin]) out[bin] = peak;
    }
  }
  const max = Math.max(...out);
  if (!(max > 0)) return new Array(count).fill(0);
  return Array.from(out, (v) => Math.min(1, v / max));
}

function writeAscii(view, offset, text) {
  for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
}

export function encodeWav(samples, sampleRate = 22050) {
  const source = samples instanceof Float32Array ? samples : Float32Array.from(samples || []);
  const rate = Math.round(clamp(sampleRate, 8000, 96000));
  const dataSize = source.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataSize, true);
  for (let i = 0; i < source.length; i += 1) {
    const v = Math.max(-1, Math.min(1, source[i]));
    view.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true);
  }
  return new Uint8Array(buffer);
}

export function synthesizeDemo({ sampleRate = 22050, bpm = 96, bars = 4 } = {}) {
  const rate = Math.round(clamp(sampleRate, 8000, 48000));
  const tempo = clamp(bpm, 40, 240);
  const barCount = Math.max(1, Math.min(16, Math.round(bars)));
  const beat = 60 / tempo;
  const total = Math.ceil(barCount * 4 * beat * rate);
  const out = new Float32Array(total);
  const chords = [
    [220.0, 261.63, 329.63],
    [174.61, 220.0, 261.63],
    [261.63, 329.63, 392.0],
    [196.0, 246.94, 293.66],
  ];
  const addTone = (freq, startSec, lengthSec, gain) => {
    const start = Math.floor(startSec * rate);
    const end = Math.min(total, Math.ceil((startSec + lengthSec) * rate));
    for (let i = start; i < end; i += 1) {
      const t = (i - start) / rate;
      const attack = Math.min(1, t / 0.006);
      const env = attack * Math.exp(-4.2 * t);
      const phase = 2 * Math.PI * freq * t;
      out[i] += gain * env * (Math.sin(phase) + 0.22 * Math.sin(phase * 2));
    }
  };
  for (let bar = 0; bar < barCount; bar += 1) {
    const chord = chords[bar % chords.length];
    const barStart = bar * 4 * beat;
    addTone(chord[0] / 2, barStart, beat * 1.8, 0.2);
    addTone(chord[0] / 2, barStart + 2 * beat, beat * 1.8, 0.16);
    for (let note = 0; note < 8; note += 1) {
      const freq = chord[note % 3] * (note % 4 === 3 ? 2 : 1);
      addTone(freq, barStart + note * (beat / 2), beat * 0.72, 0.12);
    }
  }
  let max = 0;
  for (const v of out) max = Math.max(max, Math.abs(v));
  if (max > 0.88) {
    const scale = 0.88 / max;
    for (let i = 0; i < out.length; i += 1) out[i] *= scale;
  }
  return out;
}

function normalizePreset(raw, duration) {
  if (!raw || typeof raw !== "object") return null;
  const id = typeof raw.id === "string" && raw.id ? raw.id : "";
  const name = String(raw.name ?? "").trim().slice(0, 30);
  if (!id || !name) return null;
  const rawLength = Number(raw.b) - Number(raw.a);
  if (!(rawLength >= MIN_LOOP_GAP - 1e-9)) return null;
  const loop = normalizeLoop(raw.a, raw.b, duration);
  if (loopLength(loop) < MIN_LOOP_GAP - 1e-9) return null;
  return {
    id,
    name,
    a: loop.a,
    b: loop.b,
    createdAt: Number(raw.createdAt) || 0,
  };
}

export function normalizeTrack(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  if (!id) return null;
  const duration = clamp(raw.duration, 0, 24 * 3600);
  const loop = normalizeLoop(raw.a, raw.b, duration);
  const presets = Array.isArray(raw.presets)
    ? raw.presets.map((p) => normalizePreset(p, duration)).filter(Boolean).slice(0, MAX_PRESETS)
    : [];
  return {
    id,
    name: String(raw.name ?? "").trim().slice(0, 120) || "이름 없는 곡",
    duration,
    size: Math.max(0, Number(raw.size) || 0),
    type: String(raw.type ?? ""),
    createdAt: Number(raw.createdAt) || 0,
    a: loop.a,
    b: loop.b,
    speed: clampSpeed(raw.speed ?? 100),
    countIn: raw.countIn !== false,
    loopOn: raw.loopOn !== false,
    bpm: validateBpm(raw.bpm ?? 96).bpm,
    presets,
    notes: sanitizeNotes(raw.notes),
    peaks: normalizePeaks(raw.peaks),
  };
}

export function replaceTrack(tracks, updated) {
  const list = Array.isArray(tracks) ? tracks : [];
  const next = normalizeTrack(updated);
  if (!next) return list.slice();
  return list.map((t) => (t.id === next.id ? next : t));
}

export function findTrack(tracks, id) {
  return (Array.isArray(tracks) ? tracks : []).find((t) => t.id === id) || null;
}
