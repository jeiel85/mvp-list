// engine.js — Web Audio를 감싼 재생/처리 엔진. DOM은 건드리지 않고 onChange(reason)로만 알린다.
import { DEFAULT_SETTINGS, clamp, computePeaks, peakLevel, processStereo, sanitizeSettings } from './logic.js';
import { normalizeLoop, playbackPosition, resolveStartPosition } from './state.js';

export const MAX_FILE_BYTES = 100 * 1024 * 1024;
export const PEAK_BUCKETS = 360;

export function createEngine({ settings = DEFAULT_SETTINGS, onChange = () => {} } = {}) {
  const s = {
    ctx: null,
    source: null,
    left: null,
    right: null,
    sampleRate: 0,
    duration: 0,
    fileName: '',
    fileSize: 0,
    sourceChannels: 0,
    originalBuffer: null,
    processedBuffer: null,
    peaksOriginal: null,
    peaksProcessed: null,
    clipped: false,
    settings: sanitizeSettings(settings),
    bypass: false,
    playing: false,
    pausedPos: 0,
    anchorPos: 0,
    anchorTime: 0,
    loop: { start: null, end: null },
    loopOn: false,
    busy: false,
    busyLabel: '',
    loadToken: 0,
  };
  let rafId = 0;

  const emit = (reason) => onChange(reason, s);
  const hasAudio = () => !!s.left;

  function ensureCtx() {
    if (!s.ctx) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) throw new Error('no-webaudio');
      s.ctx = new Ctor();
    }
    return s.ctx;
  }

  // 콜백형/프로미스형 decodeAudioData를 모두 받아들인다.
  function decodeArrayBuffer(ctx, data) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const ok = (buffer) => { if (!settled) { settled = true; resolve(buffer); } };
      const fail = (err) => { if (!settled) { settled = true; reject(err instanceof Error ? err : new Error('decode')); } };
      try {
        const maybe = ctx.decodeAudioData(data, ok, fail);
        if (maybe && typeof maybe.then === 'function') maybe.then(ok, fail);
      } catch (err) {
        fail(err);
      }
    });
  }

  function activeLoop() {
    return normalizeLoop(s.loop.start, s.loop.end, s.duration);
  }

  function currentPosition() {
    if (!s.playing || !s.ctx) return s.pausedPos;
    const elapsed = Math.max(0, s.ctx.currentTime - s.anchorTime);
    return playbackPosition({ startPos: s.anchorPos, elapsed, loop: s.loopOn ? activeLoop() : null, duration: s.duration });
  }

  function stopSource() {
    const src = s.source;
    s.source = null;
    if (!src) return;
    src.onended = null;
    try { src.stop(); } catch { /* 이미 멈춘 소스 */ }
    try { src.disconnect(); } catch { /* 무시 */ }
  }

  function stopTicker() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  }

  function startTicker() {
    stopTicker();
    const step = () => {
      if (!s.playing) return;
      s.pausedPos = currentPosition();
      emit('tick');
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
  }

  // pos에서 소스를 새로 시작한다. 루프가 켜져 있으면 구간 안으로 끌어들인다.
  function startSource(pos) {
    stopSource();
    if (!hasAudio()) return;
    const ctx = ensureCtx();
    const loop = s.loopOn ? activeLoop() : null;
    const useLoop = !!(loop && loop.valid);
    const raw = Number.isFinite(pos) ? pos : s.pausedPos;
    const target = useLoop ? resolveStartPosition(raw, loop, s.duration) : clamp(raw, 0, s.duration);
    const buffer = s.bypass || !s.processedBuffer ? s.originalBuffer : s.processedBuffer;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    if (useLoop) {
      src.loop = true;
      src.loopStart = loop.start;
      src.loopEnd = loop.end;
    }
    const offset = Math.min(Math.max(0, target), Math.max(0, buffer.duration - 0.005));
    src.onended = () => {
      if (s.source !== src) return;
      s.source = null;
      if (useLoop) return;
      s.playing = false;
      s.pausedPos = 0;
      stopTicker();
      emit('transport');
    };
    src.connect(ctx.destination);
    s.source = src;
    s.anchorPos = offset;
    s.anchorTime = ctx.currentTime;
    src.start(0, offset);
  }

  async function play() {
    if (!hasAudio() || s.playing) return;
    const ctx = ensureCtx();
    if (ctx.state === 'suspended') {
      try { await ctx.resume(); } catch { /* 아래에서 상태를 확인한다 */ }
    }
    // 브라우저가 자동 재생을 막아 컨텍스트가 멈춰 있으면 재생한 척하지 않고 오류를 알린다.
    if (ctx.state !== 'running') throw new Error('audio-context-not-running');
    if (s.playing || !hasAudio()) return;
    let pos = s.pausedPos;
    if (pos >= s.duration - 0.01) pos = 0;
    s.playing = true;
    startSource(pos);
    startTicker();
    emit('transport');
  }

  function pause() {
    if (!s.playing) return;
    const pos = clamp(currentPosition(), 0, s.duration);
    stopSource();
    stopTicker();
    s.playing = false;
    s.pausedPos = pos;
    emit('transport');
  }

  async function togglePlay() {
    if (s.playing) pause();
    else await play();
  }

  function seek(pos) {
    if (!hasAudio()) return;
    const loop = s.loopOn ? activeLoop() : null;
    let target = clamp(Number.isFinite(pos) ? pos : 0, 0, s.duration);
    if (loop && loop.valid) target = resolveStartPosition(target, loop, s.duration);
    if (s.playing) startSource(target);
    s.pausedPos = target;
    emit('transport');
  }

  function seekBy(delta) {
    seek((s.playing ? currentPosition() : s.pausedPos) + (Number(delta) || 0));
  }

  // 처리된 버퍼를 다시 만든다. 재생 중이면 같은 위치에서 이어서 시작한다.
  function reprocess() {
    if (!hasAudio() || !s.processedBuffer) return;
    const pos = currentPosition();
    const wasPlaying = s.playing;
    if (wasPlaying) stopSource();
    const outL = s.processedBuffer.getChannelData(0);
    const outR = s.processedBuffer.getChannelData(1);
    processStereo(s.left, s.right, s.sampleRate, s.settings, {}, { left: outL, right: outR });
    s.peaksProcessed = computePeaks(outL, outR, PEAK_BUCKETS);
    s.clipped = peakLevel(s.peaksProcessed) >= 0.999;
    if (wasPlaying) startSource(pos);
  }

  function setSettings(raw) {
    const next = sanitizeSettings(raw);
    if (JSON.stringify(next) === JSON.stringify(s.settings)) return;
    s.settings = next;
    reprocess();
    emit('settings');
  }

  function setBypass(flag) {
    const next = !!flag;
    if (!hasAudio() || s.bypass === next) return;
    const pos = currentPosition();
    s.bypass = next;
    if (s.playing) startSource(pos);
    emit('transport');
  }

  // 루프 구간을 바꾸고, 유효해지면(원하면) 루프를 켠다. 재생 중이면 새 구간 기준으로 다시 시작한다.
  function applyLoop(next, { autoOn = false } = {}) {
    const pos = currentPosition();
    const wasPlaying = s.playing;
    s.loop = next;
    const n = activeLoop();
    if (!n.valid) s.loopOn = false;
    else if (autoOn) s.loopOn = true;
    if (wasPlaying) {
      stopSource();
      startSource(pos);
    }
    emit('loop');
  }

  function setLoopStart() {
    if (!hasAudio()) return;
    const pos = Math.round(currentPosition() * 100) / 100;
    const next = { start: pos, end: s.loop.end };
    if (next.end != null && next.end <= pos + 0.5) next.end = null;
    applyLoop(next, { autoOn: true });
  }

  function setLoopEnd() {
    if (!hasAudio()) return;
    const pos = Math.round(currentPosition() * 100) / 100;
    applyLoop({ start: s.loop.start, end: pos }, { autoOn: true });
  }

  function clearLoop() {
    if (!hasAudio()) return;
    applyLoop({ start: null, end: null }, { autoOn: false });
  }

  function toggleLoop() {
    if (!hasAudio() || !activeLoop().valid) return;
    const pos = currentPosition();
    s.loopOn = !s.loopOn;
    if (s.playing) {
      stopSource();
      startSource(pos);
    }
    emit('loop');
  }

  function installBuffer(decoded, file) {
    const ctx = ensureCtx();
    const len = decoded.length;
    const sr = decoded.sampleRate;
    const channels = decoded.numberOfChannels;
    const left = new Float32Array(len);
    const right = new Float32Array(len);
    left.set(decoded.getChannelData(0));
    right.set(channels > 1 ? decoded.getChannelData(1) : decoded.getChannelData(0));
    const originalBuffer = ctx.createBuffer(2, len, sr);
    originalBuffer.getChannelData(0).set(left);
    originalBuffer.getChannelData(1).set(right);
    const processedBuffer = ctx.createBuffer(2, len, sr);
    stopSource();
    stopTicker();
    s.left = left;
    s.right = right;
    s.sampleRate = sr;
    s.duration = len / sr;
    s.fileName = String(file.name || 'audio');
    s.fileSize = Number(file.size) || 0;
    s.sourceChannels = channels;
    s.originalBuffer = originalBuffer;
    s.processedBuffer = processedBuffer;
    s.peaksOriginal = computePeaks(left, right, PEAK_BUCKETS);
    s.playing = false;
    s.bypass = false;
    s.pausedPos = 0;
    s.anchorPos = 0;
    s.anchorTime = 0;
    s.loop = { start: null, end: null };
    s.loopOn = false;
    const outL = processedBuffer.getChannelData(0);
    const outR = processedBuffer.getChannelData(1);
    processStereo(left, right, sr, s.settings, {}, { left: outL, right: outR });
    s.peaksProcessed = computePeaks(outL, outR, PEAK_BUCKETS);
    s.clipped = peakLevel(s.peaksProcessed) >= 0.999;
  }

  // 파일을 디코딩해 새 트랙으로 올린다. 결과: { ok: true, meta } 또는 { ok: false, error }
  async function loadFile(file) {
    if (!file) return { ok: false, error: 'nofile' };
    if (s.busy) return { ok: false, error: 'busy' };
    if (!file.size) return { ok: false, error: 'empty-file' };
    if (file.size > MAX_FILE_BYTES) return { ok: false, error: 'too-large' };
    const token = ++s.loadToken;
    s.busy = true;
    s.busyLabel = `‘${file.name}’ 분석 중…`;
    emit('busy');
    try {
      const ctx = ensureCtx();
      const data = await file.arrayBuffer();
      const decoded = await decodeArrayBuffer(ctx, data);
      if (token !== s.loadToken) return { ok: false, error: 'stale' };
      if (!decoded || !decoded.length || !decoded.sampleRate) return { ok: false, error: 'decode-failed' };
      installBuffer(decoded, file);
      s.busy = false;
      s.busyLabel = '';
      emit('load');
      return { ok: true, meta: meta() };
    } catch (err) {
      s.busy = false;
      s.busyLabel = '';
      emit('busy');
      return { ok: false, error: 'decode-failed', detail: String((err && (err.name || err.message)) || '') };
    }
  }

  function meta() {
    return {
      name: s.fileName,
      size: s.fileSize,
      sampleRate: s.sampleRate,
      duration: s.duration,
      channels: s.sourceChannels,
      clipped: s.clipped,
    };
  }

  return {
    state: s,
    ensureCtx,
    hasAudio,
    activeLoop,
    position: currentPosition,
    meta,
    loadFile,
    play,
    pause,
    togglePlay,
    seek,
    seekBy,
    setSettings,
    setBypass,
    setLoopStart,
    setLoopEnd,
    clearLoop,
    toggleLoop,
  };
}
