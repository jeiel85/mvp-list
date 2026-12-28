import { speechRateForWpm } from "./logic.js";

export function createSpeech({ onStateChange, onMessage }) {
  let token = 0;
  let speaking = false;

  function supported() {
    return (
      typeof window !== "undefined" &&
      "speechSynthesis" in window &&
      typeof window.SpeechSynthesisUtterance === "function"
    );
  }

  function pickVoice() {
    try {
      const voices = window.speechSynthesis.getVoices();
      if (!Array.isArray(voices)) return null;
      return voices.find((voice) => /^ko([-_]|$)/i.test(String(voice.lang || ""))) || null;
    } catch {
      return null;
    }
  }

  function stop(silent = false) {
    token += 1;
    const wasSpeaking = speaking;
    speaking = false;
    if (supported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        speaking = false;
      }
    }
    if (wasSpeaking) {
      onStateChange(false);
      if (!silent) onMessage("읽어주기를 멈췄어요.");
    }
  }

  function start(text, wpm) {
    if (!supported()) {
      onMessage("이 브라우저는 읽어주기를 지원하지 않아요. 대신 텔레프롬프터로 연습해 보세요.");
      return false;
    }
    const clean = String(text ?? "").trim();
    if (!clean) {
      onMessage("읽어줄 대본을 먼저 입력해 주세요.");
      return false;
    }
    stop(true);
    const myToken = token;
    let utterance;
    try {
      utterance = new window.SpeechSynthesisUtterance(clean);
    } catch {
      onMessage("읽어주기를 시작하지 못했어요. 잠시 후 다시 시도해 주세요.");
      return false;
    }
    const rate = speechRateForWpm(wpm);
    utterance.lang = "ko-KR";
    utterance.rate = rate;
    const voice = pickVoice();
    if (voice) utterance.voice = voice;
    utterance.onend = () => {
      if (myToken !== token) return;
      speaking = false;
      onStateChange(false);
      onMessage("읽어주기 미리듣기가 끝났어요.");
    };
    utterance.onerror = (event) => {
      if (myToken !== token) return;
      const reason = event && event.error ? String(event.error) : "";
      if (reason === "interrupted" || reason === "canceled") return;
      speaking = false;
      onStateChange(false);
      onMessage("읽어주기를 재생하지 못했어요. 브라우저 음성 설정이나 기기 볼륨을 확인해 주세요.");
    };
    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      onMessage("읽어주기를 시작하지 못했어요. 잠시 후 다시 시도해 주세요.");
      return false;
    }
    speaking = true;
    onStateChange(true);
    onMessage(
      `약 ${rate.toFixed(2)}배속으로 읽어요. 브라우저 음성에 따라 실제 속도는 조금 다를 수 있어요.`
    );
    return true;
  }

  function toggle(text, wpm) {
    if (speaking) {
      stop();
      return;
    }
    start(text, wpm);
  }

  return {
    supported,
    toggle,
    stop,
    isSpeaking: () => speaking,
  };
}
