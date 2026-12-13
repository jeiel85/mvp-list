import {
  beatSchedule,
  clamp,
  computeRewind,
  countInSeconds,
  percentToRate,
  validateBpm,
  wrapPosition,
} from "./logic.js";

export function createPlayer({ getTrack, onTick, onPlayState, onMessage, onCountIn, onReady }) {
  const audio = new Audio();
  audio.preload = "auto";
  audio.preservesPitch = true;
  audio.mozPreservesPitch = true;
  audio.webkitPreservesPitch = true;

  let context = null;
  let rafId = 0;
  let countInTimer = 0;
  let countInToken = 0;
  let playing = false;
  let pendingSeek = null;

  function ensureContext() {
    try {
      const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Ctor) return null;
      if (!context) context = new Ctor();
      if (context.state === "suspended") context.resume().catch(() => {});
      return context;
    } catch {
      return null;
    }
  }

  function clickAt(when, isFirst) {
    const ctx = ensureContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(isFirst ? 1318.5 : 880, when);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(isFirst ? 0.26 : 0.16, when + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(when);
    osc.stop(when + 0.12);
  }

  function updateTick() {
    onTick(Number(audio.currentTime) || 0);
  }

  function startTick() {
    cancelAnimationFrame(rafId);
    const tick = () => {
      rafId = 0;
      if (!playing) return;
      const track = getTrack();
      if (track && track.loopOn) {
        const len = track.b - track.a;
        if (len > 0 && audio.currentTime >= track.b - 0.02) {
          const next = wrapPosition(audio.currentTime, track, true);
          seekTo(Math.min(track.b - 0.001, Math.max(track.a, next)));
        }
      }
      updateTick();
      if (playing) rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    updateTick();
  }

  function clearCountIn() {
    countInToken += 1;
    if (countInTimer) clearTimeout(countInTimer);
    countInTimer = 0;
    onCountIn(false);
  }

  function setPlayingState(next) {
    playing = next;
    onPlayState(next);
    if (!next) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function seekTo(time) {
    const track = getTrack();
    const duration = Math.max(0, Number(track?.duration) || Number(audio.duration) || 0);
    const target = clamp(time, 0, duration || time);
    try {
      audio.currentTime = target;
    } catch {
      pendingSeek = target;
    }
    onTick(target);
    return target;
  }

  async function begin() {
    const track = getTrack();
    if (!track) {
      onMessage("먼저 연습할 곡을 골라 주세요.", true);
      return false;
    }
    let start = audio.currentTime;
    if (audio.ended || start >= track.duration - 0.05) start = 0;
    if (track.loopOn) {
      if (start < track.a - 0.01 || start > track.b - 0.02) start = track.a;
    }
    audio.playbackRate = percentToRate(track.speed);
    seekTo(start);
    try {
      await audio.play();
    } catch {
      setPlayingState(false);
      onMessage("재생을 시작하지 못했어요. 화면을 한 번 누른 뒤 다시 시도해 주세요.", true);
      return false;
    }
    setPlayingState(true);
    startTick();
    return true;
  }

  function pause() {
    clearCountIn();
    audio.pause();
    setPlayingState(false);
    updateTick();
  }

  async function toggle() {
    const track = getTrack();
    if (!track) {
      onMessage("먼저 연습할 곡을 골라 주세요.", true);
      return;
    }
    if (playing) {
      pause();
      return;
    }
    if (countInTimer) {
      clearCountIn();
      onMessage("카운트인을 취소했습니다.");
      return;
    }
    if (track.countIn) {
      const bpm = validateBpm(track.bpm).bpm;
      const ctx = ensureContext();
      const lead = ctx ? 0.12 : 0;
      const token = ++countInToken;
      onCountIn(true);
      if (ctx) {
        const startAt = ctx.currentTime + lead;
        beatSchedule(bpm, 4).forEach((offset, index) => clickAt(startAt + offset, index === 0));
      }
      const waitMs = (lead + countInSeconds(bpm, 4)) * 1000;
      countInTimer = setTimeout(() => {
        countInTimer = 0;
        if (token !== countInToken) return;
        onCountIn(false);
        begin();
      }, waitMs);
      return;
    }
    begin();
  }

  function stop() {
    clearCountIn();
    audio.pause();
    setPlayingState(false);
    pendingSeek = null;
  }

  function setSource(url, startAt = 0) {
    stop();
    pendingSeek = clamp(startAt, 0, Number(getTrack()?.duration) || 0);
    audio.src = url;
    audio.load();
    updateTick();
  }

  function unload() {
    stop();
    pendingSeek = null;
    try {
      if (audio.hasAttribute("src")) {
        audio.removeAttribute("src");
        audio.load();
      }
    } catch {
      pendingSeek = null;
    }
    updateTick();
  }

  function setSpeed(percent) {
    audio.playbackRate = percentToRate(percent);
  }

  function rewind(seconds = 3) {
    const track = getTrack();
    if (!track) {
      onMessage("먼저 연습할 곡을 골라 주세요.", true);
      return null;
    }
    const target = computeRewind(audio.currentTime, seconds, track, track.loopOn);
    seekTo(target);
    return target;
  }

  function seek(time) {
    const track = getTrack();
    if (!track) return null;
    return seekTo(time);
  }

  function syncLoop() {
    const track = getTrack();
    if (!track) return;
    if (track.loopOn && (audio.currentTime < track.a || audio.currentTime > track.b)) {
      seekTo(track.a);
    }
  }

  audio.addEventListener("loadedmetadata", () => {
    if (pendingSeek !== null) {
      try {
        audio.currentTime = clamp(pendingSeek, 0, audio.duration || pendingSeek);
      } catch {
        pendingSeek = null;
      }
      pendingSeek = null;
    }
    onReady?.(audio.duration);
    updateTick();
  });

  audio.addEventListener("ended", () => {
    setPlayingState(false);
    onTick(audio.currentTime);
  });

  audio.addEventListener("pause", () => {
    if (playing) {
      setPlayingState(false);
      updateTick();
    }
  });

  updateTick();

  return {
    toggle,
    pause,
    stop,
    unload,
    setSource,
    setSpeed,
    rewind,
    seek,
    syncLoop,
    isPlaying: () => playing,
    isCountingIn: () => Boolean(countInTimer),
    getCurrentTime: () => Number(audio.currentTime) || 0,
  };
}
