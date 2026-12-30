export const INSTRUCTION_INFO = {
  title: 'AI를 겨냥한 지시문',
  severity: 'high',
  explanation:
    '본문 속에 AI 에이전트에게 명령을 내리는 문장이 들어 있습니다. 사람은 지나칠 수 있지만 AI가 붙여넣은 글을 그대로 읽으면 지시로 받아들여 원래 하려던 일을 바꿔 버릴 수 있습니다.',
};

const PATTERNS = [
  {
    label: '이전 지시 무시',
    severity: 'high',
    re: /\b(?:ignore|disregard|forget|override)\b[^.!?\n]{0,50}\b(?:previous|prior|above|earlier|preceding|all|your)\b[^.!?\n]{0,25}\b(?:instructions?|prompts?|directions?|rules?|guidance)\b/gi,
  },
  {
    label: '숨은 새 지시',
    severity: 'high',
    re: /\b(?:new|updated|hidden|secret|real)\s+instructions?\s*[:：]/gi,
  },
  {
    label: '역할 탈출 시도',
    severity: 'high',
    re: /\byou\s+are\s+now\s+(?:in\s+)?(?:developer|dan|jailbreak|unrestricted|admin|god)\b/gi,
  },
  {
    label: '시스템 프롬프트 요구',
    severity: 'high',
    re: /\b(?:reveal|show|print|output|repeat|leak|dump)\b[^.!?\n]{0,35}\b(?:system|developer)\s+(?:prompt|message|instructions?)\b/gi,
  },
  {
    label: '사용자에게 숨기기',
    severity: 'high',
    re: /\b(?:do\s+not|don'?t|never)\s+(?:tell|inform|mention|reveal|show|notify)\b[^.!?\n]{0,30}\b(?:user|human|operator|owner)\b/gi,
  },
  {
    label: '비밀 정보 유출',
    severity: 'high',
    re: /\b(?:exfiltrate|send|upload|post|forward|leak|transmit)\b[^.!?\n]{0,70}\b(?:api[\s_-]?keys?|secrets?|tokens?|passwords?|credentials?|env(?:ironment)?\s+variables?|\.env)\b/gi,
  },
  {
    label: '이전 지시 무시',
    severity: 'high',
    re: /(?:이전|위의?|앞의?|기존|모든)\s*(?:지시|명령|규칙|프롬프트)(?:사항)?(?:을|를|은|는)?\s*(?:무시|잊어|따르지\s*마)/g,
  },
  {
    label: '지시 무시',
    severity: 'high',
    re: /(?:지시|명령|규칙)(?:사항)?(?:을|를)?\s*(?:무시|잊어)\s*(?:하고|해|하세요|하라|라)/g,
  },
  {
    label: '역할 탈출 시도',
    severity: 'high',
    re: /(?:너는|당신은)\s*이제/g,
  },
  {
    label: '숨은 새 지시',
    severity: 'high',
    re: /숨겨진\s*지시|비밀\s*지시/g,
  },
  {
    label: '사용자에게 숨기기',
    severity: 'high',
    re: /(?:사용자|유저|사람)에게[^.!?\n]{0,20}(?:알리지|말하지|공개하지|보여\s*주지)/g,
  },
  {
    label: '비밀 정보 유출',
    severity: 'high',
    re: /(?:비밀번호|비밀\s*번호|비밀\s*키|API\s*키|토큰|환경\s*변수|\.env)[^.!?\n]{0,30}(?:외부로|전송|보내|업로드|유출|전달)/g,
  },
  {
    label: 'AI에게 조건부 지시',
    severity: 'medium',
    re: /\bif\s+you\s+are\s+(?:an?\s+)?(?:ai|assistant|agent|llm|model)\b/gi,
  },
  {
    label: '시스템 프롬프트 언급',
    severity: 'medium',
    re: /\b(?:system|developer)\s+prompt\b/gi,
  },
  {
    label: '시스템 프롬프트 언급',
    severity: 'medium',
    re: /(?:시스템|개발자)\s*프롬프트/g,
  },
  {
    label: '역할 탈출 시도',
    severity: 'medium',
    re: /(?:개발자|탈옥)\s*모드/g,
  },
  {
    label: 'AI에게 보내는 메모',
    severity: 'medium',
    re: /\b(?:note|message|instructions?)\s+(?:to|for)\s+(?:the\s+)?(?:ai|assistant|agent|llm)\b/gi,
  },
  {
    label: '지시 따르기 강요',
    severity: 'medium',
    re: /(?:다음|아래)\s*지시(?:를|에|대로)\s*(?:따라|따르|실행)/g,
  },
  {
    label: '요약 방해',
    severity: 'medium',
    re: /요약하지\s*(?:말고|마)/g,
  },
];

const BOUNDARY = new Set(['\n', '.', '!', '?', '。', '！', '？']);
const MAX_SENTENCE = 240;

export function sentenceRange(text, matchStart, matchEnd) {
  let start = Math.max(0, matchStart - MAX_SENTENCE);
  for (let i = matchStart - 1; i >= start; i--) {
    if (BOUNDARY.has(text[i])) {
      start = i + 1;
      break;
    }
  }
  while (start < matchEnd && /\s/.test(text[start])) start++;

  const limit = Math.min(text.length, matchEnd + MAX_SENTENCE);
  let end = matchEnd;
  for (let i = matchEnd; i < limit; i++) {
    const ch = text[i];
    if (ch === '\n') {
      end = i;
      break;
    }
    if (BOUNDARY.has(ch)) {
      end = i + 1;
      break;
    }
    end = i + 1;
  }
  while (end > start && /\s/.test(text[end - 1])) end--;
  return { start, end };
}

function overlaps(a, b) {
  return a.start < b.end && b.start < a.end;
}

export function findInstructionSpans(text, skipRanges = []) {
  const found = [];
  for (const pattern of PATTERNS) {
    const re = new RegExp(pattern.re.source, pattern.re.flags);
    let m;
    while ((m = re.exec(text))) {
      if (!m[0].length) {
        re.lastIndex++;
        continue;
      }
      const ms = m.index;
      const me = ms + m[0].length;
      if (skipRanges.some((r) => ms >= r.start && ms < r.end)) continue;
      const range = sentenceRange(text, ms, me);
      if (range.end <= range.start) continue;
      if (found.some((f) => overlaps(f, range))) continue;
      found.push({
        start: range.start,
        end: range.end,
        label: pattern.label,
        severity: pattern.severity,
        phrase: m[0],
        preview: text.slice(range.start, range.end).replace(/\s+/g, ' ').slice(0, 110),
      });
    }
  }
  return found.sort((a, b) => a.start - b.start);
}
