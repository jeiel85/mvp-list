const COLORS = {
  wave: "#3b525d",
  waveInLoop: "#8db3c2",
  loopFill: "rgba(86, 214, 165, 0.10)",
  a: "#56d6a5",
  b: "#f2b24c",
  playhead: "#f5f8fa",
  label: "#0a0f12",
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function createWaveform(canvas, handlers = {}) {
  const state = {
    peaks: null,
    duration: 0,
    a: 0,
    b: 0,
    current: 0,
    loopOn: true,
    dragging: null,
    frame: 0,
  };

  const ctx = canvas.getContext("2d");

  const onSeek = handlers.onSeek || (() => {});
  const onMarker = handlers.onMarker || (() => {});
  const onMarkerCommit = handlers.onMarkerCommit || (() => {});

  function timeFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || state.duration <= 0) return 0;
    return clamp((event.clientX - rect.left) / rect.width, 0, 1) * state.duration;
  }

  function xForTime(time) {
    const rect = canvas.getBoundingClientRect();
    if (state.duration <= 0) return 0;
    return clamp(time / state.duration, 0, 1) * rect.width;
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const width = Math.max(1, Math.floor(rect.width * dpr));
    const height = Math.max(1, Math.floor(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  }

  function drawLabel(x, text, color) {
    const width = canvas.getBoundingClientRect().width;
    const left = clamp(x < width - 24 ? x + 3 : x - 21, 2, Math.max(2, width - 22));
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(left, 5, 18, 17, 5);
    ctx.fill();
    ctx.fillStyle = COLORS.label;
    ctx.font = "700 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, left + 9, 14);
  }

  function draw() {
    state.frame = 0;
    const rect = canvas.getBoundingClientRect();
    const width = rect.width;
    const height = rect.height;
    if (width <= 0 || height <= 0) return;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);

    ctx.fillStyle = "#0a0f12";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "rgba(255, 255, 255, 0.045)";
    ctx.fillRect(0, height / 2, width, 1);

    if (state.duration <= 0) {
      ctx.fillStyle = "#61757f";
      ctx.font = "500 13px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("곡을 열면 파형이 나타납니다", width / 2, height / 2 - 10);
      return;
    }

    if (state.loopOn && state.b > state.a) {
      const startX = xForTime(state.a);
      const endX = xForTime(state.b);
      ctx.fillStyle = COLORS.loopFill;
      ctx.fillRect(startX, 0, Math.max(1, endX - startX), height);
    }

    const peaks = state.peaks;
    const middle = height / 2;
    const maxHalf = height * 0.42;
    if (peaks && peaks.length) {
      const barWidth = width / peaks.length;
      for (let i = 0; i < peaks.length; i += 1) {
        const peak = peaks[i];
        const barHeight = Math.max(1, peak * maxHalf * 2);
        const barX = i * barWidth;
        const time = ((i + 0.5) / peaks.length) * state.duration;
        const inLoop = !state.loopOn || (time >= state.a && time <= state.b);
        ctx.fillStyle = inLoop ? COLORS.waveInLoop : COLORS.wave;
        ctx.fillRect(barX, middle - barHeight / 2, Math.max(1, barWidth * 0.72), barHeight);
      }
    } else {
      ctx.strokeStyle = "rgba(141, 179, 194, 0.35)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, middle);
      for (let x = 0; x <= width; x += 6) {
        const y = middle + Math.sin(x / 18) * Math.sin(x / 7) * 12;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    if (state.loopOn) {
      const ax = xForTime(state.a);
      const bx = xForTime(state.b);
      ctx.lineWidth = 2;
      ctx.strokeStyle = COLORS.a;
      ctx.beginPath();
      ctx.moveTo(ax, 0);
      ctx.lineTo(ax, height);
      ctx.stroke();
      ctx.strokeStyle = COLORS.b;
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.lineTo(bx, height);
      ctx.stroke();
      drawLabel(ax, "A", COLORS.a);
      drawLabel(bx, "B", COLORS.b);
    }

    const playX = xForTime(state.current);
    ctx.strokeStyle = COLORS.playhead;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(playX, 0);
    ctx.lineTo(playX, height);
    ctx.stroke();
    ctx.fillStyle = COLORS.playhead;
    ctx.beginPath();
    ctx.arc(playX, height - 1.5, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  function scheduleDraw() {
    if (state.frame) return;
    state.frame = requestAnimationFrame(draw);
  }

  function setData(next) {
    if (next.peaks !== undefined) state.peaks = next.peaks;
    if (next.duration !== undefined) state.duration = Math.max(0, Number(next.duration) || 0);
    if (next.a !== undefined) state.a = Number(next.a) || 0;
    if (next.b !== undefined) state.b = Number(next.b) || 0;
    if (next.current !== undefined) state.current = Number(next.current) || 0;
    if (next.loopOn !== undefined) state.loopOn = Boolean(next.loopOn);
    resize();
    scheduleDraw();
  }

  function setPlayhead(time) {
    state.current = Number(time) || 0;
    scheduleDraw();
  }

  function markerAt(event) {
    const rect = canvas.getBoundingClientRect();
    const x = clamp(event.clientX - rect.left, 0, rect.width);
    const ax = xForTime(state.a);
    const bx = xForTime(state.b);
    const da = Math.abs(x - ax);
    const db = Math.abs(x - bx);
    if (state.loopOn && Math.min(da, db) <= 20) return da <= db ? "a" : "b";
    return null;
  }

  function handlePointerDown(event) {
    if (state.duration <= 0) return;
    event.preventDefault();
    const near = markerAt(event);
    if (near) {
      state.dragging = near;
      canvas.setPointerCapture?.(event.pointerId);
      onMarker(near, timeFromEvent(event));
      return;
    }
    onSeek(timeFromEvent(event));
  }

  function handlePointerMove(event) {
    if (!state.dragging) return;
    event.preventDefault();
    onMarker(state.dragging, timeFromEvent(event));
  }

  function handlePointerUp(event) {
    if (!state.dragging) return;
    state.dragging = null;
    canvas.releasePointerCapture?.(event.pointerId);
    onMarkerCommit();
  }

  function handleKeyDown(event) {
    if (state.duration <= 0) return;
    const step = event.shiftKey ? 5 : 1;
    let next = null;
    if (event.key === "ArrowLeft") next = state.current - step;
    else if (event.key === "ArrowRight") next = state.current + step;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = state.duration;
    if (next === null) return;
    event.preventDefault();
    onSeek(clamp(next, 0, state.duration));
  }

  canvas.addEventListener("pointerdown", handlePointerDown);
  canvas.addEventListener("pointermove", handlePointerMove);
  canvas.addEventListener("pointerup", handlePointerUp);
  canvas.addEventListener("pointercancel", handlePointerUp);
  canvas.addEventListener("keydown", handleKeyDown);

  const observer = typeof ResizeObserver !== "undefined"
    ? new ResizeObserver(() => { resize(); scheduleDraw(); })
    : null;
  if (observer) observer.observe(canvas);
  else window.addEventListener("resize", () => { resize(); scheduleDraw(); });

  return {
    setData,
    setPlayhead,
    redraw: scheduleDraw,
  };
}
