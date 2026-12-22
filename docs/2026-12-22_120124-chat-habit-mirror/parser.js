// 대화 내보내기 텍스트를 브라우저 안에서만 파싱하는 순수 함수 모음.
export const WEEKDAYS = ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"];

const DATE_KO = /^-*\s*(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*(?:[월화수목금토일]요일)?\s*-*$/;
const KAKAO_BRACKET = /^\[(.{1,40}?)\]\s*\[(오전|오후)?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\]\s?(.*)$/;
const KAKAO_PC = /^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{2})(?::\d{2})?,\s*(.{1,40}?)\s*:\s(.*)$/;
const WA_DOT = /^\[?(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?\s*(오전|오후)?\s*(\d{1,2}):(\d{2})(?::\d{2})?\]?\s*(?:[-–]\s*)?(.{1,40}?)\s*:\s(.*)$/;
const WA_US = /^\[?(\d{1,2})\/(\d{1,2})\/(\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?\]?\s*(?:[-–]\s*)?(.{1,40}?)\s*:\s(.*)$/i;
const TELE_HEADER = /^(.{1,40}?),\s*\[(\d{1,2})\.(\d{1,2})\.(\d{4})\s+(\d{1,2}):(\d{2})\]$/;
const TELE_INLINE = /^\[(\d{1,2})\.(\d{1,2})\.(\d{4})\s+(\d{1,2}):(\d{2})\]\s*(.{1,40}?)\s*[:：]\s*(.*)$/;
const ISO_MANUAL = /^\[?(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::\d{2})?\]?\s*(.{1,40}?)\s*[:：]\s(.*)$/;
const MANUAL_SENDER = /^(.{1,20}?)\s*[:：]\s(.+)$/;
const SYSTEM = /(님이 들어왔습니다|님이 나갔습니다|님을 초대했습니다|님과 카카오톡 대화|대화를 저장한 날짜|메시지를 가렸습니다|삭제된 메시지입니다|그룹에 추가됨|메시지를 삭제했습니다|보안 코드가 변경|그룹 설명을 변경|그룹 아이콘을 변경|종단간 암호화|^<Media omitted>|^<첨부 파일 생략>|^사진$|^사진 \d+$|^동영상$|^이모티콘$|^파일$|^음성메시지$)/;

const FORMAT_LABEL = {
  kakao: "카카오톡", whatsapp: "왓츠앱", telegram: "텔레그램", manual: "직접 입력 형식", unknown: "알 수 없음",
};

export function formatLabel(fmt) {
  return FORMAT_LABEL[fmt] || fmt;
}

export function detectFormat(text) {
  const t = String(text || "");
  if (/^\s*\d{4}년\s*\d{1,2}월\s*\d{1,2}일\s*[월화수목금토일]요일/m.test(t)) return "kakao";
  if (/^\[.{1,40}\]\s*\[(?:오전|오후)?\s*\d{1,2}:\d{2}/m.test(t)) return "kakao";
  if (/^\s*\d{4}-\d{1,2}-\d{1,2}\s+\d{1,2}:\d{2}(?::\d{2})?,\s*.+?\s*:\s/m.test(t)) return "kakao";
  if (/^\s*\[?\d{1,2}\.\d{1,2}\.\d{4}\s+\d{1,2}:\d{2}\]/m.test(t)) return "telegram";
  if (/^\s*.{1,40}?,\s*\[\d{1,2}\.\d{1,2}\.\d{4}\s+\d{1,2}:\d{2}\]\s*$/m.test(t)) return "telegram";
  if (/^\s*\[?\d{4}\.\s*\d{1,2}\.\s*\d{1,2}\.?/m.test(t)) return "whatsapp";
  if (/^\s*\[?\d{1,2}\/\d{1,2}\/\d{2,4},/m.test(t)) return "whatsapp";
  if (/^\s*\[?\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/m.test(t)) return "manual";
  if (/^.{1,20}?\s*[:：]\s+\S/m.test(t)) return "manual";
  return "unknown";
}

function to24(h, ap) {
  const n = Number(h);
  const a = String(ap || "").toLowerCase();
  if (a === "오전" || a === "am") return n === 12 ? 0 : n;
  if (a === "오후" || a === "pm") return n === 12 ? 12 : n + 12;
  return n;
}

function makeTs(y, mo, d, h, mi) {
  const Y = Number(y), M = Number(mo), D = Number(d), H = Number(h), Mi = Number(mi || 0);
  if (H > 23 || Mi > 59) return null;
  const dt = new Date(Y, M - 1, D, H, Mi, 0, 0);
  if (dt.getFullYear() !== Y || dt.getMonth() !== M - 1 || dt.getDate() !== D) return null;
  return dt.getTime();
}

function clean(s) {
  return String(s == null ? "" : s).replace(/^[\uFEFF\u200B]+/, "");
}

// parseChat(text, {format: 'auto'|'kakao'|'whatsapp'|'telegram'|'manual'})
// 반환: { ok, format, messages, systemSkipped, continuationCount, untimed, lineCount, error? }
export function parseChat(text, opts = {}) {
  const raw = String(text == null ? "" : text).replace(/\r\n?/g, "\n");
  const lines = raw.split("\n");
  const requested = opts.format || "auto";
  const format = requested === "auto" ? detectFormat(raw) : requested;
  const messages = [];
  let currentDate = null;
  let last = null;
  let pending = null;
  let systemSkipped = 0;
  let continuationCount = 0;

  const pushMsg = (ts, sender, body) => {
    const t = clean(body).trim();
    if (!t) return;
    const msg = { ts: Number.isFinite(ts) ? ts : null, sender: clean(sender).trim() || "알 수 없음", text: t };
    messages.push(msg);
    last = msg;
  };
  const flushPending = () => {
    if (!pending) return;
    pushMsg(pending.ts, pending.sender, pending.lines.join("\n"));
    pending = null;
  };

  for (const rawLine of lines) {
    let line = clean(rawLine).replace(/[\u200B\uFEFF]/g, "").replace(/\s+$/, "");
    if (pending) {
      const th = line.match(TELE_HEADER);
      if (th) {
        flushPending();
        pending = { sender: th[1], ts: makeTs(th[4], th[3], th[2], th[5], th[6]), lines: [] };
        continue;
      }
      if (!line.trim()) { if (pending.lines.length) pending.lines.push(""); continue; }
      pending.lines.push(line);
      continue;
    }
    if (!line.trim()) continue;

    let m = line.match(DATE_KO);
    if (m) {
      const ts = makeTs(m[1], m[2], m[3], 0, 0);
      if (ts != null) currentDate = { y: Number(m[1]), mo: Number(m[2]), d: Number(m[3]) };
      last = null;
      continue;
    }
    m = line.match(KAKAO_BRACKET);
    if (m) {
      const ap = m[2]; const h = to24(m[3], ap); const mi = m[4];
      let ts = null;
      if (currentDate) ts = makeTs(currentDate.y, currentDate.mo, currentDate.d, h, mi);
      const body = m[6];
      if (SYSTEM.test(body.trim()) || SYSTEM.test(m[1].trim())) { systemSkipped++; last = null; continue; }
      pushMsg(ts, m[1], body);
      continue;
    }
    m = line.match(KAKAO_PC);
    if (m) {
      const ts = makeTs(m[1], m[2], m[3], m[4], m[5]);
      if (SYSTEM.test(m[7].trim())) { systemSkipped++; last = null; continue; }
      pushMsg(ts, m[6], m[7]);
      continue;
    }
    m = line.match(WA_DOT);
    if (m) {
      const ts = makeTs(m[1], m[2], m[3], to24(m[5], m[4]), m[6]);
      if (SYSTEM.test(m[8].trim())) { systemSkipped++; last = null; continue; }
      pushMsg(ts, m[7], m[8]);
      continue;
    }
    m = line.match(WA_US);
    if (m) {
      let y = Number(m[3]); if (y < 100) y += y >= 70 ? 1900 : 2000;
      const ts = makeTs(y, m[1], m[2], to24(m[4], m[6]), m[5]);
      if (SYSTEM.test(m[8].trim())) { systemSkipped++; last = null; continue; }
      pushMsg(ts, m[7], m[8]);
      continue;
    }
    m = line.match(TELE_HEADER);
    if (m) {
      pending = { sender: m[1], ts: makeTs(m[4], m[3], m[2], m[5], m[6]), lines: [] };
      continue;
    }
    m = line.match(TELE_INLINE);
    if (m) {
      const ts = makeTs(m[3], m[2], m[1], m[4], m[5]);
      pushMsg(ts, m[6], m[7]);
      continue;
    }
    m = line.match(ISO_MANUAL);
    if (m) {
      const ts = makeTs(m[1], m[2], m[3], m[4], m[5]);
      pushMsg(ts, m[6], m[7]);
      continue;
    }
    m = line.match(MANUAL_SENDER);
    if (m) {
      if (/^https?$/i.test(m[1].trim())) { if (last) { last.text += "\n" + line; continuationCount++; } continue; }
      pushMsg(null, m[1], m[2]);
      continue;
    }
    if (SYSTEM.test(line.trim())) { systemSkipped++; last = null; continue; }
    if (last) { last.text += "\n" + line; continuationCount++; }
  }
  flushPending();

  const untimed = messages.filter((x) => x.ts == null).length;
  const ok = messages.length > 0;
  return {
    ok, format, messages, systemSkipped, continuationCount, untimed, lineCount: lines.length,
    error: ok ? null : "대화 메시지를 한 줄도 찾지 못했어요. 형식 도우미를 확인하거나 ‘직접 입력’ 형식으로 붙여넣어 보세요.",
  };
}

export function extractSenders(messages) {
  const counts = new Map();
  for (const m of messages || []) counts.set(m.sender, (counts.get(m.sender) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));
}

export function guessMe(messages) {
  const top = extractSenders(messages)[0];
  return top ? top.name : "";
}

export function yearsOf(messages) {
  const set = new Set();
  for (const m of messages || []) {
    if (Number.isFinite(m.ts)) set.add(new Date(m.ts).getFullYear());
  }
  return [...set].sort((a, b) => a - b);
}

export function formatHour(h) {
  const n = Number(h);
  if (n === 0) return "자정";
  if (n < 5) return `새벽 ${n}시`;
  if (n < 12) return `오전 ${n}시`;
  if (n === 12) return "낮 12시";
  if (n < 18) return `오후 ${n - 12}시`;
  return `밤 ${n - 12}시`;
}

export function formatGap(ms) {
  if (!Number.isFinite(ms) || ms < 0) return "-";
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return "1분 미만";
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const rem = mins % 60;
  if (days > 0) return hours > 0 ? `${days}일 ${hours}시간` : `${days}일`;
  if (hours > 0) return rem > 0 ? `${hours}시간 ${rem}분` : `${hours}시간`;
  return `${rem}분`;
}

export function formatNumber(n) {
  return Number(n || 0).toLocaleString("ko-KR");
}
