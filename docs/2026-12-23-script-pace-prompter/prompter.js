import { formatClock } from "./logic.js";

const MIN_SPEED = 10;
const MAX_SPEED = 160;
const MIN_FONT = 24;
const MAX_FONT = 72;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function createPrompter({ onSettings, onClose } = {}) {
  const byId = (id) => document.getElementById(id);
  const dom = {
    root: byId("prompter"),
    timer: byId("ptTimer"),
    clockLabel: byId("ptClockLabel"),
    clock: byId("ptClock"),
    play: byId("ptPlay"),
    close: byId("ptClose"),
    stage: byId("ptStage"),
    inner: byId("ptText"),
    progressWrap: byId("ptProgress")?.parentElement || null,
    progress: byId("ptProgress"),
    slower: byId("ptSlower"),
    faster: byId("ptFaster"),
    speed: byId("ptSpeed"),
    speedOut: byId("ptSpeedOut"),
    fontDown: byId("ptFontDown"),
    fontUp: byId("ptFontUp"),
  };

  const state = {
    open: false,
    playing: false,
    raf: 0,
    elapsedMs: 0,
    lastTs: 0,
    scroll: 0,
    maxScroll: 0,
    targetSeconds: null,
    scrollSpeed: 40,
    fontSize: 36,
    previousFocus: null,
  };

  function applyScroll() {
    if (!dom.inner) return;
    dom.inner.style.transform = `translate3d(0, ${-state.scroll}px, 0)`;
  }

  function setPlayLabel() {
    if (!dom.play) return;
    dom.play.textContent = state.playing ? "일시정지" : "재생 시작";
    dom.play.setAttribute("aria-pressed", state.playing ? "true" : "false");
  }

  function updateClock() {
    if (!dom.clock) return;
    const elapsed = state.elapsedMs / 1000;
    if (state.targetSeconds) {
      const remaining = state.targetSeconds - elapsed;
      if (remaining >= 0) {
        dom.timer?.classList.remove("is-over");
        dom.clockLabel.textContent = "남은 시간";
        dom.clock.textContent = formatClock(Math.ceil(remaining));
      } else {
        dom.timer?.classList.add("is-over");
        dom.clockLabel.textContent = "초과 시간";
        dom.clock.textContent = `+${formatClock(Math.ceil(-remaining))}`;
      }
      if (dom.progress) {
        const pct = clamp((elapsed / state.targetSeconds) * 100, 0, 100);
        dom.progress.style.width = `${pct}%`;
      }
    } else {
      dom.timer?.classList.remove("is-over");
      dom.clockLabel.textContent = "경과 시간";
      dom.clock.textContent = formatClock(elapsed);
      if (dom.progress) dom.progress.style.width = "0%";
    }
  }

  function measure() {
    if (!state.open || !dom.inner || !dom.stage) return;
    const stageHeight = dom.stage.clientHeight;
    if (!stageHeight) return;
    dom.inner.style.paddingTop = `${Math.round(stageHeight * 0.46)}px`;
    const padBottom = Math.round(stageHeight * 0.58);
    dom.inner.style.paddingBottom = `${padBottom}px`;
    const contentHeight = dom.inner.offsetHeight;
    state.maxScroll = Math.max(0, contentHeight - padBottom - stageHeight * 0.5);
    if (state.scroll > state.maxScroll) {
      state.scroll = state.maxScroll;
      applyScroll();
    }
  }

  function tick(now) {
    if (!state.playing) return;
    if (!state.lastTs) state.lastTs = now;
    const dt = Math.min(120, Math.max(0, now - state.lastTs));
    state.lastTs = now;
    state.elapsedMs += dt;
    if (state.scroll < state.maxScroll) {
      state.scroll = Math.min(state.maxScroll, state.scroll + (state.scrollSpeed * dt) / 1000);
      applyScroll();
    }
    updateClock();
    state.raf = requestAnimationFrame(tick);
  }

  function pause() {
    state.playing = false;
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
    setPlayLabel();
  }

  function togglePlay() {
    if (!state.open) return;
    if (state.playing) {
      pause();
      return;
    }
    if (state.maxScroll > 0 && state.scroll >= state.maxScroll - 1) {
      state.scroll = 0;
      state.elapsedMs = 0;
      applyScroll();
      updateClock();
    }
    state.playing = true;
    state.lastTs = 0;
    setPlayLabel();
    state.raf = requestAnimationFrame(tick);
  }

  function syncSpeed() {
    state.scrollSpeed = clamp(Math.round(state.scrollSpeed / 5) * 5, MIN_SPEED, MAX_SPEED);
    if (dom.speed) dom.speed.value = String(state.scrollSpeed);
    if (dom.speedOut) dom.speedOut.textContent = String(state.scrollSpeed);
    onSettings?.({ scrollSpeed: state.scrollSpeed });
  }

  function syncFont() {
    state.fontSize = clamp(state.fontSize, MIN_FONT, MAX_FONT);
    if (dom.inner) dom.inner.style.fontSize = `${state.fontSize}px`;
    measure();
    onSettings?.({ fontSize: state.fontSize });
  }

  function open({ paragraphs = [], targetSeconds = null, scrollSpeed = 40, fontSize = 36 } = {}) {
    if (!dom.root) return;
    pause();
    state.open = true;
    state.elapsedMs = 0;
    state.lastTs = 0;
    state.scroll = 0;
    state.maxScroll = 0;
    state.targetSeconds =
      Number.isFinite(Number(targetSeconds)) && Number(targetSeconds) > 0 ? Number(targetSeconds) : null;
    state.scrollSpeed = clamp(Math.round(Number(scrollSpeed) || 40), MIN_SPEED, MAX_SPEED);
    state.fontSize = clamp(Math.round(Number(fontSize) || 36), MIN_FONT, MAX_FONT);
    state.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    dom.inner.innerHTML = "";
    paragraphs.forEach((paragraph, index) => {
      const line = document.createElement("p");
      const num = document.createElement("span");
      num.className = "pt-no";
      num.setAttribute("aria-hidden", "true");
      num.textContent = String(index + 1);
      line.appendChild(num);
      line.appendChild(document.createTextNode(paragraph.text));
      dom.inner.appendChild(line);
    });
    dom.inner.style.fontSize = `${state.fontSize}px`;
    if (dom.speed) dom.speed.value = String(state.scrollSpeed);
    if (dom.speedOut) dom.speedOut.textContent = String(state.scrollSpeed);
    if (dom.progressWrap) dom.progressWrap.hidden = !state.targetSeconds;
    applyScroll();
    setPlayLabel();
    updateClock();
    dom.root.hidden = false;
    document.body.classList.add("pt-open");
    requestAnimationFrame(() => {
      measure();
      dom.play?.focus();
    });
  }

  function close() {
    if (!state.open) return;
    pause();
    state.open = false;
    if (dom.root) dom.root.hidden = true;
    document.body.classList.remove("pt-open");
    const previous = state.previousFocus;
    state.previousFocus = null;
    if (previous && document.contains(previous)) {
      try {
        previous.focus();
      } catch {
        return;
      }
    }
    onClose?.();
  }

  function onKeydown(event) {
    if (!state.open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === " " || event.code === "Space") {
      const active = document.activeElement;
      const tag = active && active.tagName ? active.tagName : "";
      if (["BUTTON", "INPUT", "TEXTAREA", "SELECT", "A"].includes(tag)) return;
      event.preventDefault();
      togglePlay();
      return;
    }
    if (event.key === "Tab" && dom.root) {
      const focusables = Array.from(
        dom.root.querySelectorAll("button:not([disabled]), input:not([disabled])")
      ).filter((node) => node.offsetParent !== null);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !dom.root.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !dom.root.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  dom.play?.addEventListener("click", togglePlay);
  dom.close?.addEventListener("click", close);
  dom.slower?.addEventListener("click", () => {
    state.scrollSpeed -= 5;
    syncSpeed();
  });
  dom.faster?.addEventListener("click", () => {
    state.scrollSpeed += 5;
    syncSpeed();
  });
  dom.speed?.addEventListener("input", () => {
    state.scrollSpeed = Number(dom.speed.value);
    syncSpeed();
  });
  dom.fontDown?.addEventListener("click", () => {
    state.fontSize -= 4;
    syncFont();
  });
  dom.fontUp?.addEventListener("click", () => {
    state.fontSize += 4;
    syncFont();
  });
  document.addEventListener("keydown", onKeydown);
  window.addEventListener("resize", () => {
    if (state.open) measure();
  });

  return {
    open,
    close,
    togglePlay,
    isOpen: () => state.open,
    isPlaying: () => state.playing,
    getSettings: () => ({ scrollSpeed: state.scrollSpeed, fontSize: state.fontSize }),
  };
}
