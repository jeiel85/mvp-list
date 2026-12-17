import {
  MAX_PAYLOAD_BYTES,
  SYMBOL_SECONDS,
  PREAMBLE_SYMBOLS,
  END_SYMBOLS,
  SYNC_INDEX,
  SYNC_FREQ,
  TONE_COUNT,
  ANALYSIS_TONES,
  toneFrequency,
  buildFrame,
  bytesFromNibbles,
  crc16,
  decodeUtf8,
  describeError,
} from './logic.js';

const AMPLITUDE = 0.6;
const FADE_SECONDS = 0.004;
const HOP_SECONDS = 0.005;
const MIN_CONFIDENCE = 2.2;
const MIN_ENERGY = 0.8;
const SYNC_TOLERANCE = 2;
const MIN_SYNC_RUN = 6;
const MIN_SYNC_SPAN_SECONDS = 2.5;
const SYNC_EVENT_SPAN_SECONDS = 2;
const TONE_NUM = TONE_COUNT + 1;

function writeTone(out, offset, length, freq, sampleRate) {
  const ramp = Math.max(1, Math.min(Math.round(sampleRate * FADE_SECONDS), Math.floor(length / 4)));
  const omega = (2 * Math.PI * freq) / sampleRate;
  for (let n = 0; n < length; n++) {
    let env = 1;
    if (n < ramp) env = n / ramp;
    else if (n >= length - ramp) env = (length - 1 - n) / ramp;
    out[offset + n] = AMPLITUDE * env * Math.sin(omega * n);
  }
}

export function encodeMessage(text, sampleRate) {
  if (!Number.isFinite(sampleRate) || sampleRate < 8000) {
    throw new RangeError('sampleRate must be at least 8000');
  }
  const { nibbles, byteLength } = buildFrame(text);
  const symbolSamples = Math.round(sampleRate * SYMBOL_SECONDS);
  const totalSymbols = PREAMBLE_SYMBOLS + nibbles.length + END_SYMBOLS;
  const out = new Float32Array(totalSymbols * symbolSamples);
  let offset = 0;
  writeTone(out, offset, PREAMBLE_SYMBOLS * symbolSamples, SYNC_FREQ, sampleRate);
  offset += PREAMBLE_SYMBOLS * symbolSamples;
  for (let i = 0; i < nibbles.length; i++) {
    writeTone(out, offset, symbolSamples, toneFrequency(nibbles[i]), sampleRate);
    offset += symbolSamples;
  }
  writeTone(out, offset, END_SYMBOLS * symbolSamples, SYNC_FREQ, sampleRate);
  return {
    samples: out,
    sampleRate,
    byteLength,
    nibbleCount: nibbles.length,
    symbolSamples,
    totalSymbols,
    durationSec: out.length / sampleRate,
  };
}

export function createStreamDecoder(sampleRate) {
  if (!Number.isFinite(sampleRate) || sampleRate < 8000) {
    throw new RangeError('sampleRate must be at least 8000');
  }
  const T = Math.round(sampleRate * SYMBOL_SECONDS);
  const W = T;
  const H = Math.max(1, Math.round(sampleRate * HOP_SECONDS));
  const minRunSpan = MIN_SYNC_SPAN_SECONDS * T;

  const win = new Float64Array(W);
  for (let n = 0; n < W; n++) {
    win[n] = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / (W - 1));
  }
  const cosTable = [];
  const sinTable = [];
  for (let t = 0; t < TONE_NUM; t++) {
    const omega = (2 * Math.PI * ANALYSIS_TONES[t]) / sampleRate;
    const cs = new Float64Array(W);
    const sn = new Float64Array(W);
    for (let n = 0; n < W; n++) {
      cs[n] = win[n] * Math.cos(omega * n);
      sn[n] = win[n] * Math.sin(omega * n);
    }
    cosTable.push(cs);
    sinTable.push(sn);
  }

  let data = new Float32Array(0);
  let count = 0;
  let state = 'search';
  let nextEnd = W;
  let nextSymEnd = 0;
  let symbols = [];
  let totalNeeded = null;
  let runFirstEnd = -1;
  let runLastEnd = -1;
  let runCount = 0;
  let misses = 0;
  let syncEmitted = false;
  let decodedCount = 0;

  function append(chunk) {
    const len = chunk.length;
    if (len === 0) return;
    if (count + len > data.length) {
      const cap = Math.max(8192, data.length * 2, count + len);
      const grown = new Float32Array(cap);
      grown.set(data.subarray(0, count));
      data = grown;
    }
    if (chunk instanceof Float32Array) {
      data.set(chunk, count);
    } else {
      for (let i = 0; i < len; i++) data[count + i] = chunk[i];
    }
    count += len;
  }

  function classify(end) {
    const start = end - W;
    let best = -1;
    let bestE = 0;
    let secondE = 0;
    for (let t = 0; t < TONE_NUM; t++) {
      const cs = cosTable[t];
      const sn = sinTable[t];
      let re = 0;
      let im = 0;
      for (let n = 0; n < W; n++) {
        const x = data[start + n];
        re += x * cs[n];
        im += x * sn[n];
      }
      const e = re * re + im * im;
      if (e > bestE) {
        secondE = bestE;
        bestE = e;
        best = t;
      } else if (e > secondE) {
        secondE = e;
      }
    }
    const confident = bestE > MIN_ENERGY && bestE > secondE * MIN_CONFIDENCE;
    return { tone: confident ? best : -1, confident };
  }

  function resetRun() {
    runFirstEnd = -1;
    runLastEnd = -1;
    runCount = 0;
    misses = 0;
    syncEmitted = false;
  }

  function resetAfterFrame(cut) {
    const safeCut = Math.max(0, Math.min(cut, count));
    if (safeCut > 0) {
      data.copyWithin(0, safeCut, count);
      count -= safeCut;
    }
    state = 'search';
    nextEnd = W;
    nextSymEnd = 0;
    symbols = [];
    totalNeeded = null;
    resetRun();
  }

  function fail(code, events, cut) {
    events.push({ type: 'error', code, message: describeError(code) });
    resetAfterFrame(cut);
  }

  function handleSearch(conf, end, events) {
    if (conf.tone === SYNC_INDEX) {
      if (runCount === 0) runFirstEnd = end;
      runLastEnd = end;
      runCount += 1;
      misses = 0;
      if (
        !syncEmitted &&
        runCount >= MIN_SYNC_RUN &&
        runLastEnd - runFirstEnd >= SYNC_EVENT_SPAN_SECONDS * T
      ) {
        syncEmitted = true;
        events.push({ type: 'sync' });
      }
      return;
    }
    if (runCount === 0) return;
    misses += 1;
    if (misses <= SYNC_TOLERANCE) return;
    const span = runLastEnd - runFirstEnd;
    const valid = runCount >= MIN_SYNC_RUN && span >= minRunSpan;
    if (valid) {
      const mid = (runFirstEnd + runLastEnd) / 2;
      const dataStart = mid + (PREAMBLE_SYMBOLS * T - W) / 2;
      state = 'data';
      symbols = [];
      totalNeeded = null;
      nextSymEnd = Math.max(Math.round(dataStart + T), end);
      events.push({ type: 'locked' });
    }
    resetRun();
  }

  function finishFrame(events, cut) {
    let bad = false;
    for (let i = 0; i < symbols.length; i++) {
      if (symbols[i] < 0 || symbols[i] > 15) {
        bad = true;
        break;
      }
    }
    if (bad) {
      fail('bad-signal', events, cut);
      return;
    }
    const bytes = bytesFromNibbles(symbols);
    const len = bytes[0];
    if (bytes.length !== len + 3) {
      fail('bad-signal', events, cut);
      return;
    }
    const expected = crc16(bytes.subarray(0, 1 + len));
    const actual = (bytes[1 + len] << 8) | bytes[2 + len];
    if (expected !== actual) {
      fail('checksum', events, cut);
      return;
    }
    let text;
    try {
      text = decodeUtf8(bytes.subarray(1, 1 + len));
    } catch {
      fail('encoding', events, cut);
      return;
    }
    decodedCount += 1;
    events.push({
      type: 'result',
      text,
      byteLength: len,
      durationSec: (PREAMBLE_SYMBOLS + totalNeeded + END_SYMBOLS) * SYMBOL_SECONDS,
    });
    resetAfterFrame(cut);
  }

  function handleData(sym, events, end) {
    symbols.push(sym);
    const done = symbols.length;
    if (totalNeeded === null && done >= 2) {
      const hi = symbols[0];
      const lo = symbols[1];
      if (hi < 0 || lo < 0) {
        fail('bad-signal', events, end);
        return;
      }
      const lenByte = hi * 16 + lo;
      if (lenByte < 1 || lenByte > MAX_PAYLOAD_BYTES) {
        fail('bad-signal', events, end);
        return;
      }
      totalNeeded = 2 * (1 + lenByte + 2);
    }
    if (totalNeeded !== null) {
      events.push({ type: 'progress', done, total: totalNeeded });
      if (done >= totalNeeded) finishFrame(events, end);
    }
  }

  function process(events) {
    while (true) {
      if (state === 'search') {
        if (nextEnd > count) return;
        const conf = classify(nextEnd);
        handleSearch(conf, nextEnd, events);
        if (state === 'search') {
          nextEnd += H;
        } else {
          nextEnd = Math.max(nextEnd, W);
        }
      } else {
        if (nextSymEnd > count) return;
        const end = nextSymEnd;
        const conf = classify(end);
        nextSymEnd += T;
        const sym = conf.confident && conf.tone >= 0 && conf.tone < TONE_COUNT ? conf.tone : -1;
        handleData(sym, events, end);
      }
    }
  }

  return {
    get state() {
      return state;
    },
    get sampleRate() {
      return sampleRate;
    },
    push(chunk) {
      const events = [];
      append(chunk);
      process(events);
      return events;
    },
    finish() {
      const events = [];
      if (state === 'data') {
        events.push({ type: 'error', code: 'truncated', message: describeError('truncated') });
        state = 'search';
        symbols = [];
        totalNeeded = null;
        count = 0;
        nextEnd = W;
        resetRun();
      } else if (decodedCount === 0) {
        events.push({ type: 'error', code: 'no-sync', message: describeError('no-sync') });
      }
      return events;
    },
    reset() {
      state = 'search';
      nextEnd = W;
      nextSymEnd = 0;
      symbols = [];
      totalNeeded = null;
      decodedCount = 0;
      count = 0;
      resetRun();
    },
  };
}

export function decodeSamples(samples, sampleRate) {
  const decoder = createStreamDecoder(sampleRate);
  const events = decoder.push(samples).concat(decoder.finish());
  const results = events.filter((event) => event.type === 'result');
  const errors = events.filter((event) => event.type === 'error');
  if (results.length > 0) {
    return { ok: true, text: results[0].text, results, events, error: null };
  }
  return { ok: false, text: null, results: [], events, error: errors[0] || null };
}
