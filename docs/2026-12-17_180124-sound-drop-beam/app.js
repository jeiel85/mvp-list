import {
  capacityInfo,
  validateText,
  formatDuration,
  addHistory,
  removeHistory,
  parseHistory,
  serializeHistory,
  formatRelativeTime,
  makeHistoryId,
  micErrorMessage,
} from './logic.js';
import { encodeMessage, createStreamDecoder, decodeSamples } from './dsp.js';
import { isAudioSupported, ensureAudioContext, playSamples, startMic } from './audio.js';

const STORAGE_KEY = 'sound-drop-beam.history.v1';
const SAMPLE_TEXT = '소리 쪽지 루프백 테스트 123';

const $ = (id) => document.getElementById(id);
const els = {
  message: $('message'),
  capacityBadge: $('capacity-badge'),
  capacityFill: $('capacity-fill'),
  capacityText: $('capacity-text'),
  validation: $('validation-msg'),
  sendBtn: $('send-btn'),
  selftestBtn: $('selftest-btn'),
  waveCanvas: $('wave-canvas'),
  sendProgress: $('send-progress'),
  sendProgressFill: $('send-progress-fill'),
  sendStatus: $('send-status'),
  listenBtn: $('listen-btn'),
  stopListenBtn: $('stop-listen-btn'),
  listenPill: $('listen-pill'),
  levelMeter: $('level-meter'),
  levelFill: $('level-fill'),
  receiveProgress: $('receive-progress'),
  receiveProgressFill: $('receive-progress-fill'),
  receiveStatus: $('receive-status'),
  resultCard: $('result-card'),
  resultText: $('result-text'),
  resultMeta: $('result-meta'),
  copyResultBtn: $('copy-result-btn'),
  clearResultBtn: $('clear-result-btn'),
  historyCount: $('history-count'),
  historyList: $('history-list'),
  historyEmpty: $('history-empty'),
  clearHistoryBtn: $('clear-history-btn'),
  toast: $('toast'),
};

let history = loadHistory();
let playback = null;
let sendStarting = false;
let listening = false;
let listenStarting = false;
let micHandle = null;
let micDecoder = null;
let micSession = 0;
let lastResult = null;
let toastTimer = 0;

function loadHistory() {
  try {
    return parseHistory(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return [];
  }
}

function saveHistory() {
  try {
    window.localStorage.setItem(STORAGE_KEY, serializeHistory(history));
    return true;
  } catch {
    toast('기록을 저장하지 못했어요. 브라우저 저장소가 막혀 있을 수 있어요.');
    return false;
  }
}

function toast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    els.toast.hidden = true;
  }, 2400);
}

function setStatus(el, text, tone = '') {
  el.textContent = text;
  el.className = tone ? `status ${tone}` : 'status';
}

function setProgress(fillEl, barEl, ratio) {
  const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
  fillEl.style.width = `${pct}%`;
  barEl.setAttribute('aria-valuenow', String(pct));
}

function drawWave(samples) {
  const canvas = els.waveCanvas;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  ctx.fillStyle = '#12231f';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, H / 2);
  ctx.lineTo(W, H / 2);
  ctx.stroke();
  if (!samples || samples.length === 0) return;
  ctx.strokeStyle = '#6fe3c8';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  const step = samples.length / W;
  for (let x = 0; x < W; x++) {
    const from = Math.floor(x * step);
    const to = Math.max(from + 1, Math.floor((x + 1) * step));
    let min = 1;
    let max = -1;
    for (let i = from; i < to && i < samples.length; i++) {
      const v = samples[i];
      if (v < min) min = v;
      if (v > max) max = v;
    }
    if (min > max) continue;
    const y1 = H / 2 - max * H * 0.45;
    const y2 = H / 2 - min * H * 0.45;
    ctx.moveTo(x + 0.5, y1);
    ctx.lineTo(x + 0.5, Math.max(y2, y1 + 0.8));
  }
  ctx.stroke();
}

function showValidation(result) {
  els.validation.textContent = result.message;
  els.validation.hidden = false;
  els.message.classList.add('invalid');
  els.message.setAttribute('aria-invalid', 'true');
}

function clearValidation() {
  els.validation.hidden = true;
  els.validation.textContent = '';
  els.message.classList.remove('invalid');
  els.message.removeAttribute('aria-invalid');
}

function refreshCapacity() {
  const text = els.message.value;
  const info = capacityInfo(text);
  els.capacityBadge.textContent = `${info.bytes} / ${info.max}바이트`;
  els.capacityBadge.classList.toggle('over', info.over);
  els.capacityFill.style.width = `${Math.round(info.ratio * 100)}%`;
  els.capacityFill.classList.toggle('warn', !info.over && info.ratio > 0.8);
  els.capacityFill.classList.toggle('over', info.over);
  els.capacityText.textContent = `${info.bytes}바이트 · 약 ${formatDuration(info.durationSec)} 소리`;
  if (info.over) showValidation(validateText(text));
  else if (!els.validation.hidden && validateText(text).ok) clearValidation();
}

function stopPlayback(message) {
  if (!playback) return;
  const handle = playback;
  playback = null;
  try {
    handle.stop();
  } catch {
    /* ignore */
  }
  els.sendBtn.textContent = '소리로 보내기';
  setProgress(els.sendProgressFill, els.sendProgress, 0);
  drawWave(null);
  if (message) setStatus(els.sendStatus, message, '');
}

async function onSend() {
  if (playback) {
    stopPlayback('보내기를 멈췄어요. 다시 보내려면 버튼을 눌러 주세요.');
    return;
  }
  if (sendStarting) return;
  const text = els.message.value;
  const validation = validateText(text);
  if (!validation.ok) {
    showValidation(validation);
    setStatus(els.sendStatus, validation.message, 'error');
    els.message.focus();
    return;
  }
  clearValidation();
  if (!isAudioSupported()) {
    setStatus(els.sendStatus, '이 브라우저에서는 소리 재생을 지원하지 않아요. 최신 브라우저에서 열어 주세요.', 'error');
    return;
  }
  sendStarting = true;
  try {
    const context = ensureAudioContext();
    const msg = encodeMessage(text, context.sampleRate);
    setProgress(els.sendProgressFill, els.sendProgress, 0);
    drawWave(msg.samples);
    setStatus(
      els.sendStatus,
      `보내는 중… ${msg.byteLength}바이트, ${formatDuration(msg.durationSec)}짜리 소리예요. 받는 기기를 스피커 가까이 대세요.`,
      'warn'
    );
    els.sendBtn.textContent = '보내는 중… (다시 누르면 멈춤)';
    const handle = await playSamples(msg.samples, context.sampleRate, {
      onWave: (wave) => drawWave(wave),
      onProgress: (ratio, remaining) => {
        setProgress(els.sendProgressFill, els.sendProgress, ratio);
        if (ratio < 1) {
          setStatus(els.sendStatus, `보내는 중… ${Math.round(ratio * 100)}% · 남은 시간 ${formatDuration(remaining)}`, 'warn');
        }
      },
      onEnded: () => {
        playback = null;
        setProgress(els.sendProgressFill, els.sendProgress, 1);
        drawWave(msg.samples);
        setStatus(
          els.sendStatus,
          `보냈어요. ${msg.byteLength}바이트를 ${formatDuration(msg.durationSec)} 만에 다 보냈어요. 받는 쪽 화면에 내용이 떴는지 확인하세요.`,
          'ok'
        );
        els.sendBtn.textContent = '소리로 보내기';
        addToHistory('sent', text);
      },
    });
    playback = handle;
  } catch {
    playback = null;
    els.sendBtn.textContent = '소리로 보내기';
    setStatus(els.sendStatus, '소리를 재생하지 못했어요. 화면을 한 번 누른 뒤 다시 시도하거나 소리 출력 장치를 확인해 주세요.', 'error');
  } finally {
    sendStarting = false;
  }
}

function onSelfTest() {
  stopPlayback(playback ? '자체 테스트를 시작하려고 보내기를 멈췄어요.' : null);
  let text = els.message.value;
  let usedSample = false;
  const validation = validateText(text);
  if (!validation.ok) {
    if (validation.code === 'empty') {
      text = SAMPLE_TEXT;
      usedSample = true;
    } else {
      showValidation(validation);
      setStatus(els.sendStatus, validation.message, 'error');
      return;
    }
  }
  clearValidation();
  try {
    const msg = encodeMessage(text, 48000);
    const result = decodeSamples(msg.samples, 48000);
    drawWave(msg.samples);
    if (result.ok && result.text === text) {
      setProgress(els.sendProgressFill, els.sendProgress, 1);
      setStatus(
        els.sendStatus,
        `루프백 성공! ${msg.byteLength}바이트를 ${formatDuration(msg.durationSec)} 신호로 만들었다가 그대로 복원했어요.${usedSample ? ' (입력이 비어 있어 예시 문장으로 시험했어요)' : ''}`,
        'ok'
      );
    } else {
      setProgress(els.sendProgressFill, els.sendProgress, 0);
      setStatus(els.sendStatus, `루프백 실패: ${result.error ? result.error.message : '복원한 내용이 원문과 달라요.'}`, 'error');
    }
  } catch {
    setProgress(els.sendProgressFill, els.sendProgress, 0);
    setStatus(els.sendStatus, '자체 테스트를 실행하지 못했어요.', 'error');
  }
}

function setLevel(rms) {
  const pct = Math.max(0, Math.min(100, Math.round(Math.sqrt(Math.min(1, Math.max(0, rms))) * 180)));
  els.levelFill.style.width = `${pct}%`;
  els.levelMeter.setAttribute('aria-valuenow', String(pct));
}

function setListeningUi(active) {
  els.listenPill.textContent = active ? '듣는 중' : '대기 중';
  els.listenPill.classList.toggle('live', active);
  els.listenPill.classList.toggle('soft', !active);
}

function stopListening(options = {}) {
  const wasActive = listening || listenStarting || !!micHandle;
  const wasListening = listening;
  micSession += 1;
  const handle = micHandle;
  const decoder = micDecoder;
  micHandle = null;
  micDecoder = null;
  listening = false;
  listenStarting = false;
  if (handle) {
    try {
      handle.stop();
    } catch {
      /* ignore */
    }
  }
  setListeningUi(false);
  setLevel(0);
  if (!wasActive || options.keepStatus) return;
  if (decoder && wasListening) {
    const events = decoder.finish();
    const error = events.find((event) => event.type === 'error');
    if (error && error.code === 'truncated') {
      setProgress(els.receiveProgressFill, els.receiveProgress, 0);
      setStatus(els.receiveStatus, `수신이 중간에 끊겼어요. ${error.message}`, 'error');
      return;
    }
    if (error && error.code === 'no-sync') {
      setStatus(els.receiveStatus, '듣기를 멈췄어요. 시작 동기 신호를 찾지 못했어요. 보내는 기기 가까이에서 다시 시도해 주세요.', 'warn');
      return;
    }
  }
  setStatus(els.receiveStatus, '듣기를 멈췄어요.', '');
}

function onReceiveResult(event) {
  lastResult = { text: event.text, byteLength: event.byteLength };
  els.resultText.textContent = event.text;
  els.resultMeta.textContent = `${event.byteLength}바이트 · ${formatDuration(event.durationSec)}짜리 소리에서 복원`;
  els.resultCard.hidden = false;
  addToHistory('received', event.text);
  stopListening({ keepStatus: true });
  setProgress(els.receiveProgressFill, els.receiveProgress, 1);
  setStatus(
    els.receiveStatus,
    `쪽지를 받았어요! ${event.byteLength}바이트, 체크섬 확인 통과. 아래 ‘복사하기’로 옮겨 담으세요.`,
    'ok'
  );
}

function handleReceiveEvents(events) {
  for (const event of events) {
    if (event.type === 'sync') {
      setStatus(els.receiveStatus, '시작 동기 신호를 감지했어요! 이어서 데이터를 듣는 중…', 'warn');
    } else if (event.type === 'locked') {
      setStatus(els.receiveStatus, '신호를 따라가는 중… 곧 내용이 나와요.', 'warn');
    } else if (event.type === 'progress') {
      const ratio = event.total ? event.done / event.total : 0;
      setProgress(els.receiveProgressFill, els.receiveProgress, ratio);
      setStatus(els.receiveStatus, `받는 중… ${Math.round(ratio * 100)}% (${event.done}/${event.total} 심볼)`, 'warn');
    } else if (event.type === 'result') {
      onReceiveResult(event);
      break;
    } else if (event.type === 'error') {
      if (event.code === 'no-sync') continue;
      setProgress(els.receiveProgressFill, els.receiveProgress, 0);
      setStatus(els.receiveStatus, `받지 못했어요. ${event.message}`, 'error');
    }
  }
}

async function onListen() {
  if (listening || listenStarting) {
    toast('이미 듣고 있어요. 새로 들으려면 먼저 듣기를 중지해 주세요.');
    return;
  }
  stopPlayback(playback ? '듣기를 시작하려고 보내기를 멈췄어요.' : null);
  listenStarting = true;
  const session = (micSession += 1);
  setProgress(els.receiveProgressFill, els.receiveProgress, 0);
  setStatus(els.receiveStatus, '마이크 권한을 확인하는 중…', '');
  try {
    const context = ensureAudioContext();
    const decoder = createStreamDecoder(context.sampleRate);
    const handle = await startMic({
      onSamples: (chunk) => {
        if (session !== micSession) return;
        handleReceiveEvents(decoder.push(chunk));
      },
      onLevel: (rms) => {
        if (session !== micSession) return;
        setLevel(rms);
      },
    });
    if (session !== micSession) {
      handle.stop();
      return;
    }
    micDecoder = decoder;
    micHandle = handle;
    listening = true;
    listenStarting = false;
    setListeningUi(true);
    setStatus(els.receiveStatus, '듣는 중… 시작 동기 신호(약 0.3초 ‘삐-’ 소리)를 기다리고 있어요. 상대가 보내기를 누르게 하세요.', 'warn');
  } catch (error) {
    if (session !== micSession) return;
    listenStarting = false;
    listening = false;
    micHandle = null;
    micDecoder = null;
    setListeningUi(false);
    setLevel(0);
    setStatus(els.receiveStatus, micErrorMessage(error && error.name), 'error');
  }
}

function onStopListen() {
  if (!listening && !listenStarting) {
    setStatus(els.receiveStatus, '지금은 듣고 있지 않아요. ‘마이크로 듣기’를 누르면 시작해요.', '');
    return;
  }
  stopListening();
}

async function copyToClipboard(text, okMessage) {
  if (!text) {
    toast('복사할 내용이 없어요.');
    return;
  }
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      toast(okMessage);
      return;
    }
  } catch {
    /* fall back below */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    if (ok) {
      toast(okMessage);
      return;
    }
  } catch {
    /* fall through */
  }
  toast('복사하지 못했어요. 내용을 길게 눌러 직접 복사해 주세요.');
}

function addToHistory(direction, text) {
  const at = Date.now();
  const id = makeHistoryId(direction, at, Math.random().toString(36).slice(2, 8));
  history = addHistory(history, { id, direction, text, at });
  saveHistory();
  renderHistory();
}

function renderHistory() {
  const now = Date.now();
  els.historyList.textContent = '';
  els.historyCount.textContent = `${history.length}개`;
  els.historyEmpty.hidden = history.length > 0;
  for (const item of history) {
    const li = document.createElement('li');
    li.className = 'history-item';
    const main = document.createElement('div');
    main.className = 'history-main';
    const meta = document.createElement('div');
    meta.className = 'history-meta';
    const tag = document.createElement('span');
    tag.className = `tag ${item.direction}`;
    tag.textContent = item.direction === 'sent' ? '보냄' : '받음';
    const time = document.createElement('span');
    time.textContent = formatRelativeTime(item.at, now);
    meta.append(tag, time);
    const text = document.createElement('p');
    text.className = 'history-text';
    text.textContent = item.text;
    text.title = item.text;
    main.append(meta, text);
    const actions = document.createElement('div');
    actions.className = 'history-actions';
    const label = item.text.slice(0, 24);
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'icon-btn';
    copyBtn.textContent = '복사';
    copyBtn.setAttribute('aria-label', `기록 복사: ${label}`);
    copyBtn.addEventListener('click', () => copyToClipboard(item.text, '기록을 복사했어요.'));
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'icon-btn';
    delBtn.textContent = '삭제';
    delBtn.setAttribute('aria-label', `기록 삭제: ${label}`);
    delBtn.addEventListener('click', () => {
      history = removeHistory(history, item.id);
      saveHistory();
      renderHistory();
      toast('기록 한 개를 지웠어요.');
    });
    actions.append(copyBtn, delBtn);
    li.append(main, actions);
    els.historyList.append(li);
  }
}

function fillExample(button) {
  els.message.value = button.dataset.example || '';
  refreshCapacity();
  clearValidation();
  els.message.focus();
  toast('예시를 채웠어요. 필요하면 고쳐서 보내세요.');
}

function init() {
  drawWave(null);
  refreshCapacity();
  renderHistory();
  els.message.addEventListener('input', refreshCapacity);
  els.sendBtn.addEventListener('click', onSend);
  els.selftestBtn.addEventListener('click', onSelfTest);
  els.listenBtn.addEventListener('click', onListen);
  els.stopListenBtn.addEventListener('click', onStopListen);
  els.copyResultBtn.addEventListener('click', () => {
    if (!lastResult) {
      toast('복사할 내용이 없어요. 먼저 쪽지를 받아 주세요.');
      return;
    }
    copyToClipboard(lastResult.text, '받은 내용을 복사했어요.');
  });
  els.clearResultBtn.addEventListener('click', () => {
    if (!lastResult) {
      toast('지울 받은 내용이 없어요.');
      return;
    }
    lastResult = null;
    els.resultCard.hidden = true;
    els.resultText.textContent = '';
    els.resultMeta.textContent = '';
    toast('받은 내용을 지웠어요.');
  });
  els.clearHistoryBtn.addEventListener('click', () => {
    if (history.length === 0) {
      toast('지울 기록이 없어요.');
      return;
    }
    history = [];
    saveHistory();
    renderHistory();
    toast('기록을 모두 지웠어요.');
  });
  document.querySelectorAll('[data-example]').forEach((button) => {
    button.addEventListener('click', () => fillExample(button));
  });
  window.addEventListener('pagehide', () => {
    stopPlayback(null);
    stopListening({ keepStatus: true });
  });
}

init();
