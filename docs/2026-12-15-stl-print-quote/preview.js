const MAX_PREVIEW_TRIANGLES = 6000;
const DEFAULT_YAW = -0.62;
const DEFAULT_PITCH = 0.42;

export function createPreview(canvas) {
  const ctx = canvas.getContext("2d");
  let vertices = null;
  let geometry = null;
  let yaw = DEFAULT_YAW;
  let pitch = DEFAULT_PITCH;
  let zoom = 1;
  let drag = null;
  let frame = 0;

  function size() {
    return {
      w: canvas.clientWidth || 320,
      h: canvas.clientHeight || 240,
      dpr: Math.min(window.devicePixelRatio || 1, 2)
    };
  }

  function resize() {
    const { w, h, dpr } = size();
    const width = Math.max(1, Math.round(w * dpr));
    const height = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  }

  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      draw();
    });
  }

  function draw() {
    if (!ctx) return;
    resize();
    const { w, h, dpr } = size();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!geometry || !vertices) return;

    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const [cx, cy, cz] = geometry.center;
    const maxDim = Math.max(geometry.bbox.size[0], geometry.bbox.size[1], geometry.bbox.size[2]) || 1;
    const norm = 1 / maxDim;
    const dist = 2.9;
    const focal = fitFocal(w, h) * zoom;
    const light = normalize([-0.38, 0.52, 0.76]);
    const count = geometry.triangleCount;

    function fitFocal(width, height) {
      let maxX = 0;
      let maxY = 0;
      const [minX, minY, minZ] = geometry.bbox.min;
      const [maxXBox, maxYBox, maxZBox] = geometry.bbox.max;
      for (const x of [minX, maxXBox]) {
        for (const y of [minY, maxYBox]) {
          for (const z of [minZ, maxZBox]) {
            const vx = (x - cx) * norm;
            const vy = (z - cz) * norm;
            const vz = (y - cy) * norm;
            const x1 = vx * cosY + vz * sinY;
            const z1 = -vx * sinY + vz * cosY;
            const y1 = vy * cosP - z1 * sinP;
            const z2 = vy * sinP + z1 * cosP;
            const perspective = dist / Math.max(0.35, dist - z2);
            maxX = Math.max(maxX, Math.abs(x1 * perspective));
            maxY = Math.max(maxY, Math.abs(y1 * perspective));
          }
        }
      }
      return Math.min(
        (width * 0.46) / Math.max(maxX, 1e-6),
        (height * 0.46) / Math.max(maxY, 1e-6)
      );
    }

    const stride = Math.max(1, Math.ceil(count / MAX_PREVIEW_TRIANGLES));
    const faces = [];

    for (let i = 0; i < count; i += stride) {
      const o = i * 9;
      const a = project(vertices[o], vertices[o + 1], vertices[o + 2]);
      const b = project(vertices[o + 3], vertices[o + 4], vertices[o + 5]);
      const c = project(vertices[o + 6], vertices[o + 7], vertices[o + 8]);
      const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
      const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      const shade = Math.abs((nx * light[0] + ny * light[1] + nz * light[2]) / len);
      const t = 0.22 + 0.78 * Math.pow(shade, 0.8);
      faces.push({
        a, b, c,
        depth: (a.z + b.z + c.z) / 3,
        fill: `rgb(${Math.round(16 + 140 * t)},${Math.round(95 + 135 * t)},${Math.round(90 + 130 * t)})`
      });
    }

    faces.sort((first, second) => first.depth - second.depth);
    for (const face of faces) {
      ctx.beginPath();
      ctx.moveTo(face.a.sx, face.a.sy);
      ctx.lineTo(face.b.sx, face.b.sy);
      ctx.lineTo(face.c.sx, face.c.sy);
      ctx.closePath();
      ctx.fillStyle = face.fill;
      ctx.fill();
      ctx.strokeStyle = "rgba(5, 54, 52, 0.18)";
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }

    function project(x, y, z) {
      const vx = (x - cx) * norm;
      const vy = (z - cz) * norm;
      const vz = (y - cy) * norm;
      const x1 = vx * cosY + vz * sinY;
      const z1 = -vx * sinY + vz * cosY;
      const y1 = vy * cosP - z1 * sinP;
      const z2 = vy * sinP + z1 * cosP;
      const perspective = dist / Math.max(0.35, dist - z2);
      return {
        x: x1,
        y: y1,
        z: z2,
        sx: w / 2 + x1 * focal * perspective,
        sy: h / 2 - y1 * focal * perspective
      };
    }
  }

  function normalize(v) {
    const length = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / length, v[1] / length, v[2] / length];
  }

  function setModel(nextVertices, nextGeometry) {
    vertices = nextVertices;
    geometry = nextGeometry;
    yaw = DEFAULT_YAW;
    pitch = DEFAULT_PITCH;
    zoom = 1;
    schedule();
  }

  function clear() {
    vertices = null;
    geometry = null;
    zoom = 1;
    schedule();
  }

  function resetView() {
    yaw = DEFAULT_YAW;
    pitch = DEFAULT_PITCH;
    zoom = 1;
    schedule();
  }

  function zoomBy(factor) {
    if (!geometry) return;
    zoom = Math.min(4, Math.max(0.45, zoom * factor));
    schedule();
  }

  function pointerDown(event) {
    if (!geometry) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, yaw, pitch };
    canvas.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  }

  function pointerMove(event) {
    if (!drag || drag.id !== event.pointerId) return;
    yaw = drag.yaw + (event.clientX - drag.x) * 0.012;
    pitch = Math.max(-1.4, Math.min(1.4, drag.pitch + (event.clientY - drag.y) * 0.012));
    schedule();
  }

  function pointerUp(event) {
    if (drag && drag.id === event.pointerId) drag = null;
  }

  function wheel(event) {
    if (!geometry) return;
    event.preventDefault();
    zoomBy(event.deltaY < 0 ? 1.12 : 0.89);
  }

  function keyDown(event) {
    if (!geometry) return;
    const step = 0.14;
    if (event.key === "ArrowLeft") yaw -= step;
    else if (event.key === "ArrowRight") yaw += step;
    else if (event.key === "ArrowUp") pitch = Math.max(-1.4, pitch - step);
    else if (event.key === "ArrowDown") pitch = Math.min(1.4, pitch + step);
    else if (event.key === "+" || event.key === "=") zoomBy(1.12);
    else if (event.key === "-" || event.key === "_") zoomBy(0.89);
    else if (event.key === "Home") resetView();
    else return;
    event.preventDefault();
    schedule();
  }

  canvas.addEventListener("pointerdown", pointerDown);
  canvas.addEventListener("pointermove", pointerMove);
  canvas.addEventListener("pointerup", pointerUp);
  canvas.addEventListener("pointercancel", pointerUp);
  canvas.addEventListener("wheel", wheel, { passive: false });
  canvas.addEventListener("keydown", keyDown);

  let observer = null;
  if (typeof ResizeObserver !== "undefined") {
    observer = new ResizeObserver(schedule);
    observer.observe(canvas);
  }
  window.addEventListener("resize", schedule);
  schedule();

  return {
    setModel,
    clear,
    resetView,
    zoomBy,
    redraw: schedule,
    destroy() {
      if (frame) cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", schedule);
      canvas.removeEventListener("pointerdown", pointerDown);
      canvas.removeEventListener("pointermove", pointerMove);
      canvas.removeEventListener("pointerup", pointerUp);
      canvas.removeEventListener("pointercancel", pointerUp);
      canvas.removeEventListener("wheel", wheel);
      canvas.removeEventListener("keydown", keyDown);
    }
  };
}
