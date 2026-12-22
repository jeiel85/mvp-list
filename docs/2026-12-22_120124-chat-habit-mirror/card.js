// 캔버스 그리기(히트맵, 연말 결산 카드). 외부 폰트·이미지 없이 시스템 폰트만 사용한다.
import { formatNumber, formatHour, formatGap } from "./parser.js";

const FONT = '"Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';
const DAY = ["일", "월", "화", "수", "목", "금", "토"];
const HEAT = "#f1ece4";
const HEAT_RGB = "226, 85, 43";

function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function drawHeatmap(canvas, a) {
  if (!canvas || !a) return false;
  const rect = canvas.getBoundingClientRect();
  const W = Math.round(rect.width);
  const H = Math.round(rect.height || 190);
  if (W < 40) return false;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);

  const L = 26, T = 20, R = 4, B = 6;
  const gw = W - L - R, gh = H - T - B;
  const cw = gw / 24, ch = gh / 7, gap = Math.max(1.5, Math.min(3, cw * 0.2));
  let max = 0;
  for (let w = 0; w < 7; w++) for (let h = 0; h < 24; h++) max = Math.max(max, a.matrix[w][h]);

  ctx.font = `600 10px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#6b7280";
  for (let h = 0; h < 24; h += 3) {
    const x = L + (h + 0.5) * cw;
    if (x > W - 8) continue;
    ctx.fillText(String(h), x, T / 2);
  }
  ctx.textAlign = "right";
  for (let w = 0; w < 7; w++) {
    ctx.fillStyle = w === 0 ? "#b93f1c" : w === 6 ? "#0f766e" : "#6b7280";
    ctx.fillText(DAY[w], L - 7, T + (w + 0.5) * ch);
  }
  for (let w = 0; w < 7; w++) {
    for (let h = 0; h < 24; h++) {
      const c = a.matrix[w][h];
      const t = max ? c / max : 0;
      ctx.fillStyle = c ? `rgba(${HEAT_RGB}, ${(0.14 + 0.86 * t).toFixed(3)})` : HEAT;
      rr(ctx, L + h * cw + gap / 2, T + w * ch + gap / 2, Math.max(1, cw - gap), Math.max(1, ch - gap), Math.min(4, cw / 3));
      ctx.fill();
    }
  }
  return max > 0;
}

function wrapText(ctx, text, maxWidth, maxLines) {
  const lines = [];
  let line = "";
  for (const ch of String(text)) {
    if (ch === "\n") { lines.push(line); line = ""; continue; }
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = ch === " " ? "" : ch;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const cut = lines.slice(0, maxLines);
    cut[maxLines - 1] = cut[maxLines - 1].replace(/.$/, "…");
    return cut;
  }
  return lines;
}

function fitText(ctx, text, maxWidth, startSize, weight) {
  let size = startSize;
  do {
    ctx.font = `${weight} ${size}px ${FONT}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 4;
  } while (size > 24);
  return size;
}

function tile(ctx, x, y, w, h, label, value, sub) {
  ctx.fillStyle = "rgba(255,255,255,0.065)";
  rr(ctx, x, y, w, h, 26);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.13)";
  ctx.lineWidth = 2;
  rr(ctx, x, y, w, h, 26);
  ctx.stroke();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#aeb9cb";
  ctx.font = `600 26px ${FONT}`;
  ctx.fillText(label, x + 34, y + 52);
  ctx.fillStyle = "#ffffff";
  const size = fitText(ctx, value, w - 68, 56, 800);
  ctx.font = `800 ${size}px ${FONT}`;
  ctx.fillText(value, x + 34, y + 122);
  ctx.fillStyle = "#97a3b7";
  ctx.font = `500 24px ${FONT}`;
  ctx.fillText(sub, x + 34, y + 158);
}

export function drawCard(canvas, a) {
  if (!canvas || !a || !a.hasData) return false;
  const W = 1080, H = 1350, P = 84;
  const dpr = 1;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#131b2c");
  bg.addColorStop(1, "#202c45");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(930, 40, 20, 930, 40, 520);
  glow.addColorStop(0, "rgba(226, 85, 43, 0.55)");
  glow.addColorStop(1, "rgba(226, 85, 43, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 760);
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(980, 120, 190, 0, Math.PI * 2);
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#ffb59b";
  ctx.font = `700 27px ${FONT}`;
  ctx.fillText("말버릇 거울 · YEAR IN REVIEW", P, 112);

  ctx.fillStyle = "#ffffff";
  const titleLines = a.year === "all" ? [`${a.me}의 대화 결산`] : [`${a.year}년,`, `${a.me}의 말버릇`];
  let y = 212;
  for (const tl of titleLines) {
    const size = fitText(ctx, tl, W - P * 2, 92, 900);
    ctx.font = `900 ${size}px ${FONT}`;
    ctx.fillText(tl, P, y);
    y += Math.round(size * 1.14);
  }
  ctx.fillStyle = "#bcc7d8";
  ctx.font = `500 29px ${FONT}`;
  const range = a.hasTime ? `${a.year === "all" ? "전체 기간" : a.year + "년"} · ${dtShort(a.spanStart)} ~ ${dtShort(a.spanEnd)}` : "날짜 정보 없는 대화";
  ctx.fillText(range, P, y + 14);

  const tw = (W - P * 2 - 24) / 2, th = 168, ty = 470;
  const kk = a.habits.find((h) => h.key === "kk");
  tile(ctx, P, ty, tw, th, "내가 보낸 메시지", `${formatNumber(a.myCount)}개`, `전체 ${formatNumber(a.allCount)}개${a.hasTime ? ` · 활동한 날 ${formatNumber(a.activeDays)}일` : ""}`);
  tile(ctx, P + tw + 24, ty, tw, th, "가장 활발한 때", a.hasTime ? `${DAY[a.topWeekday]}요일 ${formatHour(a.topHour)}` : "시간 정보 없음", a.hasTime ? `밤(22~5시) 메시지 ${a.nightRatio}%` : "시간이 적힌 형식이면 보여요");
  tile(ctx, P, ty + th + 24, tw, th, "최다 단어", a.topWord ? a.topWord.word : "—", a.topWord ? `${formatNumber(a.topWord.count)}번 사용` : "반복된 단어가 없어요");
  const habitVal = kk && kk.msgs ? `${kk.rate}%` : a.topEmoji ? `${a.topEmoji.emoji} ${a.topEmoji.count}번` : "—";
  const habitSub = kk && kk.msgs ? `메시지 ${formatNumber(kk.msgs)}개에서 ㅋㅋ` : a.topEmoji ? "가장 좋아하는 이모지" : "웃음 표현이 없어요";
  tile(ctx, P + tw + 24, ty + th + 24, tw, th, kk && kk.msgs ? "ㅋㅋ 습관" : "최애 이모지", habitVal, habitSub);

  ctx.fillStyle = "#ffb59b";
  ctx.font = `700 26px ${FONT}`;
  ctx.fillText("이번 기간의 나", P, 900);
  const insights = (a.insights || []).slice(0, 3);
  let iy = 958;
  ctx.font = `500 31px ${FONT}`;
  for (const ins of insights) {
    ctx.fillStyle = "#e2552b";
    ctx.beginPath();
    ctx.arc(P + 8, iy - 10, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#eef2f8";
    ctx.font = `500 31px ${FONT}`;
    const lines = wrapText(ctx, ins, W - P * 2 - 40, 2);
    for (const ln of lines) {
      ctx.fillText(ln, P + 34, iy);
      iy += 46;
    }
    iy += 14;
    if (iy > 1120) break;
  }
  if (a.longestSilence && a.hasTime) {
    ctx.fillStyle = "#97a3b7";
    ctx.font = `500 26px ${FONT}`;
    ctx.fillText(`가장 긴 침묵 ${formatGap(a.longestSilence.ms)} · ${a.longestSilence.fromDate} ~ ${a.longestSilence.toDate}`, P, 1196);
  }

  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(P, 1246);
  ctx.lineTo(W - P, 1246);
  ctx.stroke();
  ctx.fillStyle = "#8e9ab0";
  ctx.font = `500 24px ${FONT}`;
  ctx.fillText("모든 분석은 내 브라우저 안에서만 이뤄졌어요", P, 1296);
  ctx.textAlign = "right";
  ctx.fillStyle = "#ffb59b";
  ctx.font = `700 24px ${FONT}`;
  ctx.fillText("말버릇 거울", W - P, 1296);
  return true;
}

function dtShort(ts) {
  if (!Number.isFinite(ts)) return "-";
  const d = new Date(ts);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}
