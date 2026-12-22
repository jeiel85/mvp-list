// 내장 예시 대화(카카오톡 내보내기 형식과 동일). 결정적 난수로 매번 같은 내용을 만든다.
export const SAMPLE_ME = "나";
export const SAMPLE_OPTIONS = { format: "kakao", me: SAMPLE_ME };

const DAY_KO = ["일", "월", "화", "수", "목", "금", "토"];

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ME_2025 = [
  "오늘도 수고했어", "내일 보자!", "고마워 정말", "밥은 먹었어?", "좋은 아침이에요",
  "주말에 시간 돼?", "그건 좀 아닌 것 같아", "확인했어요", "일정 정리해서 보내 줄게",
  "생각보다 괜찮네", "조금만 더 힘내자", "날씨가 좋아졌으면 좋겠다", "이번 주는 바쁠 것 같아",
  "사진 보내 줄게", "다음에 또 얘기하자", "도와줘서 고마워", "천천히 해도 돼",
];
const ME_2026 = [
  "진짜 대박", "완전 공감", "아 진짜?", "ㅋㅋㅋㅋ 아니 이게 뭐야", "오케이 좋아", "그니까",
  "해볼게 해볼게", "일단 해보자!", "이건 못 참지 ㅋㅋ", "너무 좋다 진짜", "오늘도 화이팅",
  "커피 한 잔 하자", "레전드다 진짜", "대박 대박", "아 잠깐만 ㅋㅋㅋ", "그래서 결론이 뭐야?",
  "나도 그거 생각했어 ㅋㅋ", "좋아 좋아 좋아", "이거 진짜 웃기다 ㅋㅋㅋ", "오늘은 일찍 자야지",
];
const MINJI = [
  "ㅋㅋㅋ 그렇구나", "나도 그래", "오 진짜?", "좋아 좋아", "언제 볼까?", "고생했어!",
  "맞아맞아", "그거 재밌겠다", "사진 찍어 둘게", "주말에 보자 😊", "헐 대박", "그러게 ㅋㅋ",
];
const DOYUN = [
  "확인!", "나중에 연락할게", "오케이", "그건 좋은 생각이야", "ㅋㅋㅋㅋ 웃기다", "나도 갈래",
  "좋아 그렇게 하자", "잠깐만 기다려 줘", "그건 좀 어려울 것 같아", "자료 찾아볼게 👍",
];
const LONG = "오늘 있었던 일을 정리해 보면 아침부터 회의가 세 개나 있었고 점심도 겨우 먹었는데 저녁에 갑자기 일이 생겨서 조금 늦어질 것 같아. 기다리게 해서 미안하고 도착하면 바로 연락할게!";
const EMOJIS_2026 = [" 😂", " 🔥", " 🥹", " 🙌", " ☕", " 🎉", ""];

function hourToKorean(h) {
  if (h === 0) return { ap: "오전", h: 12 };
  if (h < 12) return { ap: "오전", h };
  if (h === 12) return { ap: "오후", h: 12 };
  return { ap: "오후", h: h - 12 };
}

function pick(arr, rnd) {
  return arr[Math.floor(rnd() * arr.length)];
}

export function buildSampleChat() {
  const rnd = mulberry32(20261222);
  const lines = [];
  const years = [
    { year: 2025, endMonth: 11, endDay: 30, density: 0.1, mePool: ME_2025 },
    { year: 2026, endMonth: 11, endDay: 30, density: 0.22, mePool: ME_2026 },
  ];
  const quiet = new Set(["2025-7-18", "2025-7-19", "2025-7-20", "2025-7-21", "2025-7-22", "2025-7-23", "2026-7-28", "2026-7-29", "2026-7-30", "2026-7-31", "2026-8-1", "2026-8-2", "2026-8-3", "2026-8-4", "2026-8-5"]);
  const hourPool = [0, 1, 8, 9, 12, 13, 18, 19, 20, 21, 22, 22, 23, 23, 23];

  for (const cfg of years) {
    for (let month = 1; month <= 12; month++) {
      const lastDay = month === 12 ? 31 : new Date(cfg.year, month, 0).getDate();
      if (month > cfg.endMonth) break;
      const maxDay = month === cfg.endMonth ? cfg.endDay : lastDay;
      for (let day = 1; day <= maxDay; day++) {
        const key = `${cfg.year}-${month}-${day}`;
        if (quiet.has(key)) continue;
        if (rnd() > cfg.density) continue;
        const date = new Date(cfg.year, month - 1, day);
        lines.push(`${cfg.year}년 ${month}월 ${day}일 ${DAY_KO[date.getDay()]}요일`);
        const count = 2 + Math.floor(rnd() * 5);
        let speaker = rnd() < 0.55 ? SAMPLE_ME : rnd() < 0.5 ? "민지" : "도윤";
        for (let i = 0; i < count; i++) {
          const hour = pick(hourPool, rnd);
          const minute = Math.floor(rnd() * 60);
          const t = hourToKorean(hour);
          const stamp = `${t.ap} ${t.h}:${String(minute).padStart(2, "0")}`;
          let text;
          if (speaker === SAMPLE_ME) {
            text = pick(cfg.mePool, rnd);
            if (cfg.year === 2026 && rnd() < 0.35) text += pick(EMOJIS_2026, rnd);
            if (cfg.year === 2026 && rnd() < 0.3) text += " ㅋㅋㅋ";
            if (rnd() < 0.02) text = LONG;
          } else if (speaker === "민지") {
            text = pick(MINJI, rnd);
          } else {
            text = pick(DOYUN, rnd);
          }
          lines.push(`[${speaker}] [${stamp}] ${text}`);
          if (rnd() < 0.62) speaker = SAMPLE_ME;
          else speaker = rnd() < 0.55 ? "민지" : "도윤";
        }
      }
    }
  }
  return lines.join("\n") + "\n";
}
