import { recapToText } from "./logic.js";
import { drawPoster } from "./poster.js";

export function createActions({ state, dom, toast, showUploadView, storageKey }) {
  function resetApp() {
    const okay = window.confirm("저장된 독서 기록을 지우고 새 파일을 올릴까요?");
    if (!okay) return;
    try { localStorage.removeItem(storageKey); } catch { /* storage may be blocked */ }
    state.source = null;
    state.books = [];
    state.year = null;
    showUploadView();
    toast("기록을 지웠어요. 새 CSV를 올려 주세요.");
  }

  function exportPoster() {
    if (!state.summary) return;
    try {
      drawPoster(dom.canvas, state.summary);
      const link = document.createElement("a");
      link.href = dom.canvas.toDataURL("image/png");
      link.download = `읽기-결산-${state.summary.year}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast("포스터 PNG를 저장했어요.");
    } catch {
      toast("포스터를 만들지 못했어요. 잠시 후 다시 시도해 주세요.", "error");
    }
  }

  function fallbackCopy(text) {
    try {
      const field = document.createElement("textarea");
      field.value = text;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.appendChild(field);
      field.select();
      const copied = document.execCommand("copy");
      field.remove();
      return copied;
    } catch {
      return false;
    }
  }

  async function copySummary() {
    if (!state.summary) return;
    const text = recapToText(state.summary);
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        toast("요약 텍스트를 복사했어요.");
        return;
      }
      throw new Error("clipboard unavailable");
    } catch {
      const copied = fallbackCopy(text);
      toast(
        copied ? "요약 텍스트를 복사했어요." : "복사하지 못했어요. 화면의 내용을 길게 눌러 복사해 주세요.",
        copied ? "info" : "error",
      );
    }
  }

  return { resetApp, exportPoster, copySummary };
}
