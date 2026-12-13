import { LANES, STEPS_PER_BAR, TOTAL_STEPS, encodeWav, midiToFreq, stepSeconds } from "./logic.js";

const noiseCache = new WeakMap();

function noiseBuffer(ctx) {
  const cached = noiseCache.get(ctx);
  if (cached) return cached;
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.6));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseCache.set(ctx, buffer);
  return buffer;
}

function createMasterChain(ctx) {
  const master = ctx.createGain();
  master.gain.value = 0.78;
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -18;
  compressor.knee.value = 24;
  compressor.ratio.value = 6;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.2;
  master.connect(compressor);
  compressor.connect(ctx.destination);
  return master;
}

function triggerKick(ctx, destination, time, level) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(155, time);
  osc.frequency.exponentialRampToValueAtTime(48, time + 0.13);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, level), time + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.42);
  osc.connect(gain);
  gain.connect(destination);
  osc.start(time);
  osc.stop(time + 0.45);
}

function triggerSnare(ctx, destination, time, level) {
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 1900;
  filter.Q.value = 0.8;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, level), time + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.2);
  noise.connect(filter);
  filter.connect(gain);
  gain.connect(destination);
  noise.start(time);
  noise.stop(time + 0.22);

  const body = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  body.type = "triangle";
  body.frequency.setValueAtTime(185, time);
  bodyGain.gain.setValueAtTime(0.0001, time);
  bodyGain.gain.exponentialRampToValueAtTime(Math.max(0.0001, level * 0.45), time + 0.004);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);
  body.connect(bodyGain);
  bodyGain.connect(destination);
  body.start(time);
  body.stop(time + 0.13);
}

function triggerHat(ctx, destination, time, level) {
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = 7200;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, level * 0.5), time + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);
  noise.connect(filter);
  filter.connect(gain);
  gain.connect(destination);
  noise.start(time);
  noise.stop(time + 0.07);
}

function triggerBass(ctx, destination, time, level, midi) {
  const frequency = midiToFreq(midi);
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(frequency, time);
  filter.type = "lowpass";
  filter.Q.value = 7;
  filter.frequency.setValueAtTime(950, time);
  filter.frequency.exponentialRampToValueAtTime(210, time + 0.18);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, level), time + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.24);
  osc.connect(filter);
  filter.connect(gain);
  gain.connect(destination);
  osc.start(time);
  osc.stop(time + 0.26);

  const sub = ctx.createOscillator();
  const subGain = ctx.createGain();
  sub.type = "sine";
  sub.frequency.setValueAtTime(frequency / 2, time);
  subGain.gain.setValueAtTime(0.0001, time);
  subGain.gain.exponentialRampToValueAtTime(Math.max(0.0001, level * 0.5), time + 0.01);
  subGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);
  sub.connect(subGain);
  subGain.connect(destination);
  sub.start(time);
  sub.stop(time + 0.24);
}

export function triggerLane(ctx, destination, lane, kit, bar, time) {
  const config = kit.lanes[lane];
  if (!config || config.muted) return;
  const level = config.volume;
  if (lane === "kick") triggerKick(ctx, destination, time, level);
  else if (lane === "snare") triggerSnare(ctx, destination, time, level);
  else if (lane === "hat") triggerHat(ctx, destination, time, level);
  else if (lane === "bass") triggerBass(ctx, destination, time, level, kit.bassNotes[bar]);
}

export function scheduleWholeKit(ctx, destination, kit, startTime) {
  const duration = stepSeconds(kit.bpm);
  for (let index = 0; index < TOTAL_STEPS; index += 1) {
    const bar = Math.floor(index / STEPS_PER_BAR);
    const step = index % STEPS_PER_BAR;
    const time = startTime + index * duration;
    for (const lane of LANES) {
      if (kit.lanes[lane].steps[bar][step]) {
        triggerLane(ctx, destination, lane, kit, bar, time);
      }
    }
  }
  return TOTAL_STEPS * duration;
}

export async function renderKitToWav(kit, sampleRate = 44100) {
  const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  if (!Offline) {
    throw new Error("이 브라우저는 WAV 내보내기를 지원하지 않습니다.");
  }
  const duration = TOTAL_STEPS * stepSeconds(kit.bpm) + 1.4;
  const frames = Math.ceil(duration * sampleRate);
  const ctx = new Offline(2, frames, sampleRate);
  const master = createMasterChain(ctx);
  scheduleWholeKit(ctx, master, kit, 0.05);
  const rendered = await ctx.startRendering();
  return encodeWav(
    [rendered.getChannelData(0), rendered.getChannelData(1)],
    rendered.sampleRate,
  );
}

export class LoopPlayer {
  constructor({ getKit, onStep, onStateChange } = {}) {
    this.getKit = getKit ?? (() => null);
    this.onStep = onStep ?? (() => {});
    this.onStateChange = onStateChange ?? (() => {});
    this.ctx = null;
    this.master = null;
    this.timer = null;
    this.highlightTimers = [];
    this.nextTime = 0;
    this.index = 0;
    this.playing = false;
    this.starting = false;
  }

  get isPlaying() {
    return this.playing;
  }

  get context() {
    return this.ctx;
  }

  async start() {
    if (this.playing || this.starting) return;
    this.starting = true;
    try {
      const AudioCtor = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AudioCtor) {
        throw new Error("이 브라우저는 Web Audio를 지원하지 않습니다.");
      }
      if (!this.ctx) {
        this.ctx = new AudioCtor();
        this.master = createMasterChain(this.ctx);
      }
      if (this.ctx.state === "suspended") {
        await this.ctx.resume();
      }
      if (!this.starting) return;
      this.playing = true;
      this.index = 0;
      this.nextTime = this.ctx.currentTime + 0.08;
      this.timer = setInterval(() => this.tick(), 25);
      this.onStateChange(true);
    } finally {
      this.starting = false;
    }
  }

  stop() {
    const wasStarting = this.starting;
    this.starting = false;
    if (!this.playing && !this.timer) {
      if (wasStarting) this.onStateChange(false);
      return;
    }
    this.playing = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    for (const id of this.highlightTimers) clearTimeout(id);
    this.highlightTimers = [];
    this.onStateChange(false);
  }

  tick() {
    if (!this.playing || !this.ctx) return;
    const kit = this.getKit();
    if (!kit) return;
    const duration = stepSeconds(kit.bpm);
    while (this.nextTime < this.ctx.currentTime + 0.12) {
      const bar = Math.floor(this.index / STEPS_PER_BAR);
      const step = this.index % STEPS_PER_BAR;
      for (const lane of LANES) {
        if (kit.lanes[lane].steps[bar][step]) {
          triggerLane(this.ctx, this.master, lane, kit, bar, this.nextTime);
        }
      }
      this.queueHighlight(bar, step, this.nextTime);
      this.nextTime += duration;
      this.index = (this.index + 1) % TOTAL_STEPS;
    }
  }

  queueHighlight(bar, step, time) {
    const delay = Math.max(0, (time - this.ctx.currentTime) * 1000);
    const id = setTimeout(() => {
      this.highlightTimers = this.highlightTimers.filter((item) => item !== id);
      this.onStep(bar, step);
    }, delay);
    this.highlightTimers.push(id);
    if (this.highlightTimers.length > 256) {
      const oldest = this.highlightTimers.shift();
      clearTimeout(oldest);
    }
  }
}
