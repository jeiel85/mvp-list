// 직접 그린 외곽선 입력을 담당한다. 상태는 바깥에서 받은 state를 그대로 쓴다.
import { normalizePoints, simplifyPoints } from "./art.js";

export function setupCustomOutline({ canvas, toggleBtn, clearBtn, hint, state, setStatus, onChange }) {
  function updateUi() {
    const has = state.customPoints.length >= 3;
    toggleBtn.textContent = state.drawing ? "그리기 끝내기" : has ? "다시 그리기" : "그리기 시작";
    toggleBtn.setAttribute("aria-pressed", String(state.drawing));
    canvas.classList.toggle("drawing", state.drawing);
    if (state.drawing) {
      hint.textContent = "캔버스에 손가락이나 마우스로 닫힌 모양을 그리세요.";
    } else if (has) {
      hint.textContent = "외곽선이 적용됐어요. 다시 그리려면 ‘다시 그리기’를 누르세요.";
    } else {
      hint.textContent = "‘그리기 시작’을 누른 뒤 캔버스에 닫힌 모양을 그려 주세요. 세 점 이상이면 적용됩니다.";
    }
  }

  function draw() {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    const size = Math.min(w, h) * 0.78;
    if (state.customPoints.length >= 3) {
      ctx.beginPath();
      state.customPoints.forEach(([x, y], i) => {
        const px = w / 2 + x * size;
        const py = h / 2 + y * size;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fillStyle = "rgba(201, 80, 47, 0.14)";
      ctx.fill();
      ctx.strokeStyle = "#c9502f";
      ctx.lineWidth = 3;
      ctx.lineJoin = "round";
      ctx.stroke();
    }
    if (state.rawPoints.length > 1) {
      ctx.beginPath();
      state.rawPoints.forEach(([x, y], i) => {
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = "#2f7f75";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke();
    }
  }

  function point(event) {
    const rect = canvas.getBoundingClientRect();
    return [
      ((event.clientX - rect.left) / rect.width) * canvas.width,
      ((event.clientY - rect.top) / rect.height) * canvas.height,
    ];
  }

  function addPoint(event) {
    if (!state.drawing) return;
    const p = point(event);
    const last = state.rawPoints[state.rawPoints.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) >= 3) {
      state.rawPoints.push(p);
      draw();
    }
  }

  function finish() {
    state.drawing = false;
    const normalized = normalizePoints(simplifyPoints(state.rawPoints, 4));
    if (state.rawPoints.length === 0) {
      // no stroke: keep previous outline
    } else if (normalized && normalized.length >= 3) {
      state.customPoints = normalized;
      setStatus("직접 그린 외곽선을 적용했어요.");
    } else {
      setStatus("외곽선을 알아보지 못했어요. 조금 크게 그려 주세요.", true);
    }
    state.rawPoints = [];
    updateUi();
    draw();
    onChange();
  }

  toggleBtn.addEventListener("click", () => {
    if (state.drawing) {
      finish();
      return;
    }
    state.drawing = true;
    state.rawPoints = [];
    updateUi();
    draw();
    setStatus("캔버스에 외곽선을 그려 주세요.");
  });

  clearBtn.addEventListener("click", () => {
    state.customPoints = [];
    state.rawPoints = [];
    state.drawing = false;
    updateUi();
    draw();
    onChange();
    setStatus("직접 그린 외곽선을 지웠어요.");
  });

  canvas.addEventListener("pointerdown", (event) => {
    if (!state.drawing) return;
    event.preventDefault();
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    addPoint(event);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!state.drawing) return;
    if (event.pointerType === "mouse" && event.buttons === 0) return;
    addPoint(event);
  });
  canvas.addEventListener("pointerup", (event) => {
    if (!state.drawing) return;
    addPoint(event);
    finish();
  });
  canvas.addEventListener("pointercancel", () => {
    if (state.drawing) finish();
  });

  return { updateUi, draw };
}
