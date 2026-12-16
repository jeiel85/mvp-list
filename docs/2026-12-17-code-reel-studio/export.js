import { exportFilename } from "./logic.js";

export function recordingSupported() {
  return typeof window !== "undefined"
    && typeof window.MediaRecorder === "function"
    && typeof HTMLCanvasElement !== "undefined"
    && typeof HTMLCanvasElement.prototype.captureStream === "function";
}

function pickMimeType() {
  if (!recordingSupported()) return "";
  const candidates = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // Ignore browsers that throw on unknown codec strings.
    }
  }
  return "";
}

export function startRecording(canvas, { onDone, onError } = {}) {
  if (!recordingSupported()) {
    onError?.("이 브라우저는 WebM 녹화를 지원하지 않습니다. 최신 Chrome이나 Edge에서 시도해 주세요.");
    return null;
  }

  let stream;
  try {
    stream = canvas.captureStream(30);
  } catch {
    onError?.("캔버스 녹화를 시작하지 못했습니다.");
    return null;
  }

  const stopTracks = () => {
    try {
      stream.getTracks().forEach((track) => track.stop());
    } catch {
      // Stream may already be closed.
    }
  };

  const mimeType = pickMimeType();
  let recorder;
  try {
    recorder = mimeType
      ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 })
      : new MediaRecorder(stream);
  } catch {
    stopTracks();
    onError?.("녹화기를 만들지 못했습니다. 다른 브라우저에서 시도해 주세요.");
    return null;
  }

  const chunks = [];
  let settled = false;

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) chunks.push(event.data);
  };

  recorder.onerror = () => {
    if (settled) return;
    settled = true;
    stopTracks();
    onError?.("녹화 중 오류가 발생했습니다. 다시 시도해 주세요.");
  };

  recorder.onstop = () => {
    stopTracks();
    if (settled) return;
    settled = true;
    const blob = new Blob(chunks, { type: mimeType || "video/webm" });
    if (!blob.size) {
      onError?.("녹화된 데이터가 없습니다. 다시 시도해 주세요.");
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = exportFilename(new Date());
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    onDone?.(blob);
  };

  try {
    recorder.start(250);
  } catch {
    stopTracks();
    onError?.("녹화를 시작하지 못했습니다.");
    return null;
  }

  return {
    stop() {
      try {
        if (recorder.state !== "inactive") recorder.stop();
      } catch {
        stopTracks();
      }
    },
  };
}
