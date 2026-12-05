// Tiny Web Audio piano-ish synth. No samples, no network requests.

let context = null;
let soundEnabled = true;

export function setSoundEnabled(value) {
  soundEnabled = Boolean(value);
}

export function getSoundEnabled() {
  return soundEnabled;
}

function getContext() {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!context) {
    try {
      context = new AC();
    } catch {
      return null;
    }
  }
  if (context.state === "suspended") {
    context.resume().catch(() => {});
  }
  return context;
}

export function primeAudio() {
  getContext();
}

export function midiToFrequency(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function playMidi(midi) {
  if (!soundEnabled) return;
  const ac = getContext();
  if (!ac) return;
  try {
    const start = ac.currentTime + 0.01;
    const frequency = midiToFrequency(midi);
    const master = ac.createGain();
    master.gain.setValueAtTime(0.0001, start);
    master.gain.exponentialRampToValueAtTime(0.16, start + 0.012);
    master.gain.exponentialRampToValueAtTime(0.0001, start + 1.15);
    master.connect(ac.destination);

    const fundamental = ac.createOscillator();
    fundamental.type = "triangle";
    fundamental.frequency.setValueAtTime(frequency, start);
    fundamental.connect(master);
    fundamental.start(start);
    fundamental.stop(start + 1.2);

    const overtone = ac.createOscillator();
    const overtoneGain = ac.createGain();
    overtone.type = "sine";
    overtone.frequency.setValueAtTime(frequency * 2, start);
    overtoneGain.gain.setValueAtTime(0.0001, start);
    overtoneGain.gain.exponentialRampToValueAtTime(0.05, start + 0.012);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.55);
    overtone.connect(overtoneGain);
    overtoneGain.connect(ac.destination);
    overtone.start(start);
    overtone.stop(start + 0.6);
  } catch {
    // Audio is a bonus: never break the practice flow because of a synth error.
  }
}
