let sharedContext = null;

export function isAudioSupported() {
  return typeof window !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext);
}

export function ensureAudioContext() {
  if (sharedContext) return sharedContext;
  if (!isAudioSupported()) {
    const error = new Error('audio-unsupported');
    error.name = 'NotSupportedError';
    throw error;
  }
  const Ctor = window.AudioContext || window.webkitAudioContext;
  sharedContext = new Ctor();
  return sharedContext;
}

export async function resumeAudio() {
  const context = ensureAudioContext();
  if (context.state === 'suspended') {
    await context.resume();
  }
  return context;
}

export async function playSamples(samples, sampleRate, callbacks = {}) {
  const context = await resumeAudio();
  const buffer = context.createBuffer(1, samples.length, sampleRate);
  buffer.copyToChannel(samples, 0);
  const source = context.createBufferSource();
  source.buffer = buffer;
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);
  analyser.connect(context.destination);

  const wave = new Float32Array(analyser.fftSize);
  const duration = samples.length / sampleRate;
  const startedAt = context.currentTime;
  let stopped = false;
  let raf = 0;

  const tick = () => {
    if (stopped) return;
    if (typeof callbacks.onWave === 'function') {
      analyser.getFloatTimeDomainData(wave);
      callbacks.onWave(wave);
    }
    if (typeof callbacks.onProgress === 'function') {
      const elapsed = Math.max(0, context.currentTime - startedAt);
      callbacks.onProgress(Math.min(1, elapsed / duration), Math.max(0, duration - elapsed));
    }
    raf = window.requestAnimationFrame(tick);
  };

  source.onended = () => {
    if (stopped) return;
    stopped = true;
    window.cancelAnimationFrame(raf);
    try {
      source.disconnect();
      analyser.disconnect();
    } catch {
      /* already disconnected */
    }
    if (typeof callbacks.onProgress === 'function') callbacks.onProgress(1, 0);
    if (typeof callbacks.onEnded === 'function') callbacks.onEnded();
  };

  source.start();
  raf = window.requestAnimationFrame(tick);

  return {
    sampleRate,
    stop() {
      if (stopped) return;
      stopped = true;
      window.cancelAnimationFrame(raf);
      try {
        source.stop();
      } catch {
        /* source already stopped */
      }
      try {
        source.disconnect();
        analyser.disconnect();
      } catch {
        /* already disconnected */
      }
    },
  };
}

export async function startMic({ onSamples, onLevel } = {}) {
  const context = await resumeAudio();
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    const error = new Error('mic-unsupported');
    error.name = 'NotSupportedError';
    throw error;
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
    },
  });

  let stopped = false;
  let source;
  let processor;
  let mute;
  try {
    source = context.createMediaStreamSource(stream);
    if (typeof context.createScriptProcessor !== 'function') {
      const error = new Error('processor-unsupported');
      error.name = 'NotSupportedError';
      throw error;
    }
    processor = context.createScriptProcessor(4096, 1, 1);
    mute = context.createGain();
    mute.gain.value = 0;
    processor.onaudioprocess = (event) => {
      if (stopped) return;
      const input = event.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
      const rms = Math.sqrt(sum / input.length);
      if (typeof onLevel === 'function') onLevel(rms);
      if (typeof onSamples === 'function') onSamples(new Float32Array(input));
    };
    source.connect(processor);
    processor.connect(mute);
    mute.connect(context.destination);
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop());
    throw error;
  }

  return {
    sampleRate: context.sampleRate,
    stop() {
      if (stopped) return;
      stopped = true;
      try {
        processor.onaudioprocess = null;
        source.disconnect();
        processor.disconnect();
        mute.disconnect();
      } catch {
        /* already disconnected */
      }
      stream.getTracks().forEach((track) => track.stop());
    },
  };
}
