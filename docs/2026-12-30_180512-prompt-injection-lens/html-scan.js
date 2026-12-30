export const CONTENT_INFO = {
  'html-hidden': {
    title: '숨겨진 HTML 요소',
    severity: 'high',
    explanation:
      'display:none, visibility:hidden, hidden 속성, 화면 밖으로 밀어낸 위치 지정 등으로 사람에게는 보이지 않는 요소입니다. AI가 HTML 원문을 읽으면 그 안의 문장을 지시로 받아들일 수 있습니다.',
  },
  'html-comment': {
    title: 'HTML 주석',
    severity: 'medium',
    explanation:
      '<!-- --> 안의 내용은 화면에 그려지지 않지만 원문에는 그대로 남습니다. AI 에이전트가 주석까지 읽으면 숨은 지시문이 실행될 수 있습니다.',
  },
  'suspicious-url': {
    title: '의심스러운 URL',
    severity: 'high',
    explanation:
      '긴 인코딩 문자열, data: URI, 웹훅 수집 서비스, 1×1 추적 픽셀처럼 데이터를 외부로 내보내는 통로가 될 수 있는 주소입니다. AI가 링크를 만들거나 열면 대화 내용이 그대로 실려 나갈 수 있습니다.',
  },
};

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

const EXFIL_HOSTS = [
  'webhook.site', 'requestbin.net', 'requestbin.com', 'pipedream.net',
  'interact.sh', 'oastify.com', 'burpcollaborator.net', 'canarytokens.com',
  'ngrok.io', 'ngrok-free.app', 'beeceptor.com', 'hookbin.com',
  'requestrepo.com', 'webhook-test.com', 'webhook.site',
];

export function findComments(text) {
  const ranges = [];
  const re = /<!--[\s\S]*?(?:-->|$)/g;
  let m;
  while ((m = re.exec(text))) {
    if (!m[0].length) break;
    ranges.push({
      start: m.index,
      end: m.index + m[0].length,
      preview: m[0].replace(/\s+/g, ' ').slice(0, 90),
    });
  }
  return ranges;
}

export function hiddenStyleReason(style) {
  const s = String(style || '').toLowerCase().replace(/\s+/g, ' ');
  if (!s) return null;
  if (/display\s*:\s*none/.test(s)) return 'display:none';
  if (/visibility\s*:\s*(?:hidden|collapse)/.test(s)) return 'visibility:hidden';
  if (/font-size\s*:\s*0(?:\.0+)?(?:[a-z%]+)?\s*(?=;|!|$)/.test(s)) return 'font-size:0';
  if (/(?:^|;)\s*opacity\s*:\s*0(?:\.0+)?\s*(?=;|!|$)/.test(s)) return 'opacity:0';
  if (/(?:^|;)\s*color\s*:\s*transparent\s*(?=;|!|$)/.test(s)) return 'color:transparent';
  if (/(?:^|;)\s*transform\s*:\s*scale\(\s*0(?:\.0+)?\s*\)/.test(s)) return 'transform:scale(0)';
  if (/clip\s*:\s*rect\(\s*0(?:px)?\s*[,\s]\s*0(?:px)?\s*[,\s]\s*0(?:px)?\s*[,\s]\s*0(?:px)?\s*\)/.test(s)) {
    return 'clip:rect(0,0,0,0)';
  }
  if (/clip-path\s*:\s*inset\(\s*(?:50|100)%/.test(s)) return 'clip-path:inset';
  if (/overflow\s*:\s*hidden/.test(s) && /(?:width|height)\s*:\s*0(?:px)?\s*(?=;|!|$)/.test(s)) {
    return 'overflow:hidden + 0 크기';
  }
  const offsetRe = /(?:left|top|text-indent|margin-left|margin-top)\s*:\s*-\s*(\d+(?:\.\d+)?)\s*(?:px|em|rem|%|vw|vh)/g;
  let om;
  while ((om = offsetRe.exec(s))) {
    if (Number(om[1]) >= 100) return '화면 밖 배치(음수 오프셋)';
  }
  return null;
}

export function hiddenAttrReason(tagName, attrs) {
  const a = String(attrs || '');
  if (/(?:^|\s)hidden(?:\s|=|$)/i.test(a)) return 'hidden 속성';
  if (/(?:^|\s)aria-hidden\s*=\s*(?:"true"|'true'|true)(?:\s|$)/i.test(a)) return 'aria-hidden="true"';
  if (/^input$/i.test(tagName) && /(?:^|\s)type\s*=\s*["']?hidden["']?(?:\s|$)/i.test(a)) {
    return 'input type="hidden"';
  }
  const sm = a.match(/(?:^|\s)style\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i);
  if (sm) {
    const style = sm[1] ?? sm[2] ?? sm[3] ?? '';
    const reason = hiddenStyleReason(style);
    if (reason) return reason;
  }
  if (/^(?:img|iframe|video|audio|embed|object|canvas|input)$/i.test(tagName)) {
    if (/(?:^|\s)width\s*=\s*["']?0(?:px)?["']?(?:\s|$)/i.test(a) &&
        /(?:^|\s)height\s*=\s*["']?0(?:px)?["']?(?:\s|$)/i.test(a)) {
      return 'width·height 0';
    }
  }
  return null;
}

function findCloseTag(text, from, tagName) {
  const re = new RegExp(`<(/?)${tagName}(?=[\\s/>])(?:"[^"]*"|'[^']*'|[^'">])*>`, 'gi');
  re.lastIndex = from;
  let depth = 1;
  let m;
  while ((m = re.exec(text))) {
    if (m[1] === '/') {
      depth--;
      if (depth === 0) return re.lastIndex;
    } else if (!/\/\s*>$/.test(m[0])) {
      depth++;
    }
  }
  return null;
}

export function findTagRanges(text) {
  const ranges = [];
  const re = /<\/?[a-zA-Z][\w:-]*(?:"[^"]*"|'[^']*'|[^'">])*>/g;
  let m;
  while ((m = re.exec(text))) {
    ranges.push({ start: m.index, end: m.index + m[0].length });
  }
  return ranges;
}

export function findUrlLikeRanges(text) {
  const ranges = [];
  const re = /(?:https?|ftp):\/\/[^\s<>"')\]]+/gi;
  let m;
  while ((m = re.exec(text))) {
    ranges.push({ start: m.index, end: m.index + m[0].length });
  }
  return ranges;
}

export function findHiddenElements(text, commentRanges = []) {
  const items = [];
  const tagRe = /<([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
  let m;
  while ((m = tagRe.exec(text))) {
    const start = m.index;
    if (commentRanges.some((r) => start >= r.start && start < r.end)) continue;
    const tagName = m[1].toLowerCase();
    const attrs = m[2] || '';
    const reason = hiddenAttrReason(tagName, attrs);
    if (!reason) continue;
    const tagEnd = tagRe.lastIndex;
    const selfClosing = /\/\s*$/.test(attrs) || VOID_TAGS.has(tagName);
    let end = tagEnd;
    if (!selfClosing) {
      const closeEnd = findCloseTag(text, tagEnd, tagName);
      if (closeEnd) end = closeEnd;
    }
    items.push({
      start,
      end,
      tag: tagName,
      reason,
      preview: text.slice(start, Math.min(end, start + 100)).replace(/\s+/g, ' '),
    });
    if (end > tagRe.lastIndex) tagRe.lastIndex = end;
  }
  return items;
}

function hostOf(url) {
  let candidate = url.trim();
  if (candidate.startsWith('//')) candidate = 'https:' + candidate;
  try {
    return new URL(candidate).hostname.toLowerCase();
  } catch {
    return '';
  }
}

export function suspiciousUrlReason(url, extra = {}) {
  const raw = String(url || '').trim();
  if (!raw) return null;
  if (/^data:/i.test(raw)) {
    return 'data: URI 안에 내용 전체가 들어 있어 숨은 지시나 추적 코드를 품을 수 있습니다.';
  }
  if (/^(?:javascript|vbscript):/i.test(raw)) {
    return 'javascript: URI는 클릭하는 순간 스크립트를 실행할 수 있습니다.';
  }
  if (extra.trackingPixel) {
    return '1×1 크기의 보이지 않는 추적 픽셀 이미지입니다. 열리는 순간 누가 읽었는지가 외부로 전달됩니다.';
  }
  const host = hostOf(raw);
  if (host && EXFIL_HOSTS.some((h) => host === h || host.endsWith('.' + h))) {
    return '웹훅·데이터 수집 함정 서비스로 알려진 도메인입니다. 링크나 이미지를 불러오는 것만으로 데이터가 전송될 수 있습니다.';
  }
  if (host && /[A-Za-z0-9+/=_-]{40,}/.test(raw)) {
    return 'URL에 40자 이상의 긴 인코딩 문자열이 들어 있습니다. 데이터를 몰래 실어 보내는 통로로 쓰일 수 있습니다.';
  }
  return null;
}

function insideRanges(pos, ranges) {
  return ranges.some((r) => pos >= r.start && pos < r.end);
}

export function findUrls(text, skipRanges = []) {
  const items = [];
  const seen = new Set();
  const push = (start, end, rawUrl, extra) => {
    if (start < 0 || end <= start || seen.has(start)) return;
    if (insideRanges(start, skipRanges)) return;
    const reason = suspiciousUrlReason(rawUrl, extra);
    if (!reason) return;
    seen.add(start);
    items.push({
      start,
      end,
      url: rawUrl,
      preview: rawUrl.length > 80 ? rawUrl.slice(0, 77) + '…' : rawUrl,
      replace: '[제거된 의심 URL]',
      reason,
    });
  };

  const tagRe = /<([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/gd;
  let tm;
  while ((tm = tagRe.exec(text))) {
    if (insideRanges(tm.index, skipRanges)) continue;
    const tagName = tm[1].toLowerCase();
    const attrs = tm[2] || '';
    const attrsStart = tm.index + 1 + tm[1].length;
    const trackingPixel =
      tagName === 'img' &&
      /(?:^|\s)width\s*=\s*["']?1(?:px)?["']?(?:\s|$)/i.test(attrs) &&
      /(?:^|\s)height\s*=\s*["']?1(?:px)?["']?(?:\s|$)/i.test(attrs);
    const attrRe = /(?:^|\s)(href|src|action|formaction|poster|data|srcset)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gid;
    let am;
    while ((am = attrRe.exec(attrs))) {
      for (const gi of [2, 3, 4]) {
        if (am[gi] !== undefined && am.indices[gi]) {
          const [vs, ve] = am.indices[gi];
          push(attrsStart + vs, attrsStart + ve, am[gi], { trackingPixel });
        }
      }
    }
  }

  const mdLinkRe = /!?\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)/gd;
  let mm;
  while ((mm = mdLinkRe.exec(text))) {
    if (mm.indices && mm.indices[1]) {
      const [vs, ve] = mm.indices[1];
      push(vs, ve, mm[1], {});
    }
  }

  const refDefRe = /^[ \t]{0,3}\[[^\]]+\]:\s*<?([^\s>]+)>?/gm;
  let rm;
  while ((rm = refDefRe.exec(text))) {
    const url = rm[1];
    if (!url) continue;
    const start = rm.index + rm[0].lastIndexOf(url);
    push(start, start + url.length, url, {});
  }

  const autoRe = /<((?:https?|ftp):\/\/[^>\s]+)>/g;
  let ua;
  while ((ua = autoRe.exec(text))) {
    const start = ua.index + 1;
    push(start, start + ua[1].length, ua[1], {});
  }

  return items.sort((a, b) => a.start - b.start);
}
