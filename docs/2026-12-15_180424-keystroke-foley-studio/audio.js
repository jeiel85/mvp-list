// Web Audio synthesis: live keystrokes, offline track rendering, WAV playback.
import { clamp, sanitizeProfile } from "./logic.js";

const noiseCache = new WeakMap();
let liveContext = null;
let liveMaster = null;
let liveSource = null;

function noiseBuffer(ctx) {
  const cached = noiseCache.get(ctx);
  if (cached) return cached;
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.5));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  noiseCache.set(ctx, buffer);
  return buffer;
}

function makeCompressor(ctx) {
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.knee.value = 18;
  comp.ratio.value = 5;
  comp.attack.value = 0.002;
  comp.release.value = 0.18;
  return comp;
}

function scheduleKeystroke(ctx, output, rawProfile, event = {}) {
  const profile = sanitizeProfile(rawProfile);
  const start = Math.max(0, Number(event.time) || 0);
  const velocity = clamp(event.velocity ?? 0.82, 0.2, 1.2);
  const pitch = clamp(event.pitch ?? 1, 0.7, 1.4);
  const amp = Math.max(0.0002, profile.gain * velocity);
  const decay = Math.max(0.03, profile.decay * (0.85 + (1 - velocity) * 0.3));

  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer(ctx);
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = (900 + profile.tone * 4200) * pitch;
  band.Q.value = 0.9 + profile.click * 1.8;
  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.0001, start);
  noiseGain.gain.exponentialRampToValueAtTime(
    Math.max(0.0002, amp * (0.2 + profile.noise * 0.8)),
    start + 0.003
  );
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, start + decay);
  noise.connect(band).connect(noiseGain).connect(output);
  noise.start(start);
  noise.stop(start + decay + 0.03);

  const thump = ctx.createOscillator();
  thump.type = "sine";
  const base = (70 + (1 - profile.tone) * 90) * pitch;
  thump.frequency.setValueAtTime(base * 1.7, start);
  thump.frequency.exponentialRampToValueAtTime(
    Math.max(38, base * 0.6),
    start + decay * 0.9
  );
  const thumpGain = ctx.createGain();
  const thumpAmp = Math.max(0.0002, amp * profile.thump * 0.55);
  thumpGain.gain.setValueAtTime(0.0001, start);
  thumpGain.gain.exponentialRampToValueAtTime(thumpAmp, start + 0.004);
  thumpGain.gain.exponentialRampToValueAtTime(0.0001, start + decay * 1.2);
  thump.connect(thumpGain).connect(output);
  thump.start(start);
  thump.stop(start + decay * 1.25 + 0.03);

  if (profile.click > 0.02) {
    const click = ctx.createOscillator();
    click.type = "square";
    click.frequency.value = (1700 + profile.tone * 2800) * pitch;
    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(
      Math.max(0.0002, amp * profile.click * 0.1),
      start
    );
    clickGain.gain.exponentialRampToValueAtTime(
      0.0001,
      start + 0.012 + profile.click * 0.02
    );
    click.connect(clickGain).connect(output);
    click.start(start);
    click.stop(start + 0.06);
  }

  if (profile.id === "typewriter") {
    const ping = ctx.createOscillator();
    ping.type = "triangle";
    ping.frequency.value = 2350 * pitch;
    const pingGain = ctx.createGain();
    pingGain.gain.setValueAtTime(Math.max(0.0002, amp * 0.055), start + 0.004);
    pingGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
    ping.connect(pingGain).connect(output);
    ping.start(start + 0.004);
    ping.stop(start + 0.25);
  }
}

function addRoomTone(ctx, output, duration, amount = 1) {
  const seconds = Math.max(0.5, duration);
  const length = Math.floor(ctx.sampleRate * 2);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let brown = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    brown = (brown + 0.02 * white) / 1.02;
    data[i] = clamp(brown * 3.2, -1, 1);
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 480;
  const gain = ctx.createGain();
  gain.gain.value = 0.035 * clamp(amount, 0, 2);
  source.connect(filter).connect(gain).connect(output);
  source.start(0);
  source.stop(seconds);
}

export function getLiveContext() {
  if (!liveContext) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    liveContext = new Ctor();
    liveMaster = ctxMaster(liveContext);
  }
  if (liveContext.state === "suspended") {
    liveContext.resume().catch(() => {});
  }
  return liveContext;
}

function ctxMaster(ctx) {
  const master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(makeCompressor(ctx)).connect(ctx.destination);
  return master;
}

export function playKeystroke(rawProfile, event = {}) {
  const ctx = getLiveContext();
  if (!ctx) return false;
  try {
    scheduleKeystroke(ctx, liveMaster, rawProfile, {
      time: ctx.currentTime + 0.01,
      velocity: event.velocity,
      pitch: event.pitch,
    });
    return true;
  } catch {
    return false;
  }
}

export function playPreview(rawProfile, count = 6) {
  const ctx = getLiveContext();
  if (!ctx) return false;
  try {
    const start = ctx.currentTime + 0.05;
    for (let i = 0; i < count; i++) {
      scheduleKeystroke(ctx, liveMaster, rawProfile, {
        time: start + i * 0.17,
        velocity: 0.65 + Math.random() * 0.35,
        pitch: 0.95 + Math.random() * 0.1,
      });
    }
    return true;
  } catch {
    return false;
  }
}

export async function renderTrack(rawProfile, events, options = {}) {
  const profile = sanitizeProfile(rawProfile);
  const sampleRate = Math.round(clamp(options.sampleRate ?? 44100, 8000, 96000));
  const lastMs = (events || []).reduce(
    (max, e) => Math.max(max, Number(e.time) || 0),
    0
  );
  const duration = clamp(
    options.duration ?? lastMs / 1000 + profile.decay * 2 + 0.6,
    0.5,
    180
  );
  const length = Math.max(1, Math.ceil(duration * sampleRate));
  const Ctor =
    window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!Ctor) throw new Error("이 브라우저는 오프라인 렌더링을 지원하지 않습니다.");
  const ctx = new Ctor(1, length, sampleRate);
  const master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(makeCompressor(ctx)).connect(ctx.destination);

  if (options.roomTone) addRoomTone(ctx, master, duration, options.roomAmount ?? 1);

  for (const event of events || []) {
    scheduleKeystroke(ctx, master, profile, {
      time: (Number(event.time) || 0) / 1000,
      velocity: event.velocity,
      pitch: event.pitch,
    });
  }

  const rendered = await ctx.startRendering();
  return {
    samples: new Float32Array(rendered.getChannelData(0)),
    sampleRate,
    duration,
  };
}

export function stopPlayback() {
  if (liveSource) {
    try {
      liveSource.stop();
    } catch {
      // already stopped
    }
    liveSource = null;
  }
}

export function playSamples(samples, sampleRate) {
  const ctx = getLiveContext();
  if (!ctx || !samples || samples.length === 0) return false;
  stopPlayback();
  try {
    const buffer = ctx.createBuffer(1, samples.length, sampleRate);
    buffer.getChannelData(0).set(samples);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(liveMaster);
    source.onended = () => {
      if (liveSource === source) liveSource = null;
    };
    source.start();
    liveSource = source;
    return true;
  } catch {
    return false;
  }
}
