export function createAudioEngine() {
  let ctx = null;
  let master = null;
  let muted = false;
  let calm = false;

  function masterLevel() {
    if (muted) return 0;
    return calm ? 0.55 : 0.85;
  }

  function ensureContext() {
    if (ctx) return ctx;
    const AC =
      typeof window !== "undefined" ? window.AudioContext || window.webkitAudioContext : null;
    if (!AC) return null;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = masterLevel();
      master.connect(ctx.destination);
    } catch {
      ctx = null;
      master = null;
    }
    return ctx;
  }

  function unlock() {
    const c = ensureContext();
    if (!c) return false;
    if (c.state === "suspended") {
      try {
        c.resume().catch(() => {});
      } catch {
        return false;
      }
    }
    return true;
  }

  function note(freq, at, duration, options = {}) {
    if (!ctx || !master) return;
    const { type = "sine", gain = 0.06, attack = 0.015, slideTo = null } = options;
    try {
      const start = ctx.currentTime + at;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
      env.gain.setValueAtTime(0.0001, start);
      env.gain.exponentialRampToValueAtTime(gain, start + attack);
      env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(env);
      env.connect(master);
      osc.start(start);
      osc.stop(start + duration + 0.08);
    } catch {
      // 소리 하나가 실패해도 화면은 계속 동작해야 한다.
    }
  }

  const lullaby = [
    [659.25, 0, 0.5],
    [783.99, 0.34, 0.5],
    [659.25, 0.68, 0.5],
    [523.25, 1.02, 0.55],
    [587.33, 1.36, 0.5],
    [659.25, 1.7, 0.5],
    [587.33, 2.04, 0.5],
    [523.25, 2.38, 0.95],
  ];

  function play(name) {
    if (muted) return;
    const c = ensureContext();
    if (!c) return;
    if (c.state === "suspended") {
      try {
        c.resume().catch(() => {});
      } catch {
        return;
      }
    }
    if (master) {
      try {
        master.gain.setTargetAtTime(masterLevel(), c.currentTime, 0.02);
      } catch {
        master.gain.value = masterLevel();
      }
    }
    switch (name) {
      case "snack":
        note(330, 0, 0.09, { type: "sine", gain: 0.04, slideTo: 440 });
        note(659.25, 0.06, 0.26, { type: "triangle", gain: 0.075 });
        note(880, 0.17, 0.34, { type: "triangle", gain: 0.06 });
        note(1318.5, 0.17, 0.3, { type: "sine", gain: 0.025 });
        break;
      case "pat":
        note(783.99, 0, 0.5, { type: "sine", gain: 0.055 });
        note(1046.5, 0.07, 0.55, { type: "sine", gain: 0.045 });
        note(1567.98, 0.07, 0.45, { type: "sine", gain: 0.02 });
        break;
      case "sleep":
        note(261.63, 0, 3.3, { type: "sine", gain: 0.026, attack: 0.6 });
        for (const [freq, at, dur] of lullaby) {
          note(freq, 0.05 + at, dur, { type: "triangle", gain: 0.05, attack: 0.04 });
          note(freq / 2, 0.05 + at, dur, { type: "sine", gain: 0.024, attack: 0.05 });
        }
        break;
      case "wake":
        note(523.25, 0, 0.22, { type: "triangle", gain: 0.06 });
        note(659.25, 0.12, 0.3, { type: "triangle", gain: 0.055 });
        note(783.99, 0.24, 0.38, { type: "sine", gain: 0.03 });
        break;
      case "chime":
        note(1046.5, 0, 0.32, { type: "sine", gain: 0.04 });
        note(1318.5, 0.07, 0.4, { type: "sine", gain: 0.035 });
        break;
      case "toggle":
        note(880, 0, 0.13, { type: "sine", gain: 0.035 });
        break;
      default:
        break;
    }
  }

  function setMuted(value) {
    muted = Boolean(value);
    if (master && ctx) {
      try {
        master.gain.setTargetAtTime(masterLevel(), ctx.currentTime, 0.03);
      } catch {
        master.gain.value = masterLevel();
      }
    }
  }

  function setCalm(value) {
    calm = Boolean(value);
    if (master && ctx) {
      try {
        master.gain.setTargetAtTime(masterLevel(), ctx.currentTime, 0.05);
      } catch {
        master.gain.value = masterLevel();
      }
    }
  }

  return {
    unlock,
    play,
    setMuted,
    setCalm,
    isSupported: () =>
      typeof window !== "undefined" &&
      Boolean(window.AudioContext || window.webkitAudioContext),
  };
}
