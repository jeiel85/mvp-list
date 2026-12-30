const EMOJI_RE = /\p{Extended_Pictographic}/u;

export function isEmojiCodePoint(cp) {
  if (!Number.isInteger(cp) || cp < 0 || cp > 0x10ffff) return false;
  try {
    return EMOJI_RE.test(String.fromCodePoint(cp));
  } catch {
    return false;
  }
}

export const UNICODE_INFO = {
  'zero-width': {
    title: '제로폭 문자',
    severity: 'medium',
    explanation:
      '화면에는 폭이 없어 눈에 보이지 않지만 복사·붙여넣기할 때 단어 사이에 남습니다. 검색과 비교를 방해하고, 여러 문자를 이어 붙여 숨은 데이터를 실어 나를 수 있습니다.',
  },
  'invisible-format': {
    title: '보이지 않는 서식 문자',
    severity: 'medium',
    explanation:
      '소프트 하이픈, 워드 조이너, 보이지 않는 수학 연산자처럼 원래는 조판용이지만 화면에 드러나지 않아 숨은 표식이나 은닉 채널로 악용될 수 있습니다.',
  },
  'blank-filler': {
    title: '빈칸처럼 보이는 채움 문자',
    severity: 'medium',
    explanation:
      '한글 채움 문자 등은 공백처럼 보이지만 실제로는 글자입니다. 눈에 띄지 않는 자리표시자로 지시문을 끼워 넣는 데 쓰일 수 있습니다.',
  },
  'bidi-override': {
    title: '양방향 텍스트 덮어쓰기 제어문자',
    severity: 'high',
    explanation:
      'RLO/LRO 같은 제어문자는 뒤따르는 글자의 표시 순서를 뒤집습니다. 예를 들어 실행 파일 이름이 사진 파일처럼 보이게 속일 수 있습니다.',
  },
  'bidi-isolate': {
    title: '양방향 텍스트 격리 제어문자',
    severity: 'medium',
    explanation:
      'LRI/RLI/FSI/PDI는 주변과 분리된 방향으로 글자를 배치합니다. 사람이 읽는 순서와 실제 저장된 문자 순서가 달라질 수 있습니다.',
  },
  'bidi-mark': {
    title: '양방향 방향 표시 문자',
    severity: 'low',
    explanation:
      'LRM/RLM/ALM은 보이지 않는 방향 표시입니다. 아랍어·히브리어 등에서는 정상적으로 쓰이지만, 다른 문자 사이에 숨어 들어가면 텍스트 순서를 교묘하게 바꿀 수 있습니다.',
  },
  'tag-char': {
    title: '유니코드 태그 문자 (보이지 않는 ASCII 밀수)',
    severity: 'high',
    explanation:
      'U+E0000대의 태그 문자는 화면에 전혀 보이지 않지만 그 안에 영문 ASCII 문장을 통째로 숨길 수 있습니다. 사람에게는 빈칸이지만 AI에게는 지시문으로 읽힙니다.',
  },
  'variation-selector': {
    title: '변형 선택자 밀수 의심',
    severity: 'high',
    explanation:
      '이모지 뒤에 붙는 정상적인 변형 선택자와 달리, 일반 글자 뒤에 여러 개가 연달아 붙거나 보충 변형 선택자(U+E0100대)가 쓰이면 보이지 않는 비트를 밀어 넣는 데 악용될 수 있습니다.',
  },
  control: {
    title: '제어 문자',
    severity: 'medium',
    explanation:
      '탭·줄바꿈·캐리지 리턴을 제외한 제어 문자는 터미널·에디터 표시를 깨뜨리거나 보이지 않는 구분자로 쓰일 수 있습니다.',
  },
};

const BIDI_NAMES = {
  0x202a: 'LRE',
  0x202b: 'RLE',
  0x202c: 'PDF',
  0x202d: 'LRO',
  0x202e: 'RLO',
  0x2066: 'LRI',
  0x2067: 'RLI',
  0x2068: 'FSI',
  0x2069: 'PDI',
  0x200e: 'LRM',
  0x200f: 'RLM',
  0x061c: 'ALM',
};

export function codePointLabel(cp, extra) {
  const hex = cp.toString(16).toUpperCase().padStart(cp > 0xffff ? 5 : 4, '0');
  const name = BIDI_NAMES[cp] || extra;
  return name ? `U+${hex} ${name}` : `U+${hex}`;
}

export function isVariationSelector(cp) {
  return (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xe0100 && cp <= 0xe01ef);
}

export function isDisallowedControl(cp) {
  if (cp === 0x09 || cp === 0x0a || cp === 0x0d) return false;
  return (
    cp < 0x20 ||
    cp === 0x7f ||
    (cp >= 0x80 && cp <= 0x9f) ||
    (cp >= 0xfff9 && cp <= 0xfffb)
  );
}

export function classifyInvisible(cp) {
  if (cp === 0x200b || cp === 0x200c || cp === 0x200d || cp === 0x2060 || cp === 0xfeff) {
    return 'zero-width';
  }
  if (cp === 0x00ad || cp === 0x180e || (cp >= 0x2061 && cp <= 0x2064)) return 'invisible-format';
  if (cp === 0x3164 || cp === 0xffa0 || cp === 0x115f || cp === 0x1160) return 'blank-filler';
  if (cp >= 0x202a && cp <= 0x202e) return 'bidi-override';
  if (cp >= 0x2066 && cp <= 0x2069) return 'bidi-isolate';
  if (cp === 0x200e || cp === 0x200f || cp === 0x061c) return 'bidi-mark';
  if (cp >= 0xe0000 && cp <= 0xe007f) return 'tag-char';
  if (isDisallowedControl(cp)) return 'control';
  return null;
}

function describe(cp) {
  if (cp >= 0xe0020 && cp <= 0xe007e) {
    const ascii = String.fromCodePoint(cp - 0xe0000);
    if (ascii === '<') return `${codePointLabel(cp)} ('<')`;
    if (ascii === '>') return `${codePointLabel(cp)} ('>')`;
    if (ascii === '&') return `${codePointLabel(cp)} ('&')`;
    return `${codePointLabel(cp)} ('${ascii}')`;
  }
  return codePointLabel(cp);
}

export function scanUnicode(text) {
  const items = [];
  const cps = [];
  let offset = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    cps.push({ cp, start: offset, end: offset + ch.length });
    offset += ch.length;
  }

  for (let k = 0; k < cps.length; k++) {
    const cur = cps[k];

    if (isVariationSelector(cur.cp)) {
      let last = k;
      while (last + 1 < cps.length && isVariationSelector(cps[last + 1].cp)) last++;
      const runLength = last - k + 1;
      const prev = k > 0 ? cps[k - 1] : null;
      const next = last + 1 < cps.length ? cps[last + 1] : null;
      const prevEmoji = prev ? isEmojiCodePoint(prev.cp) : false;
      const keycap = Boolean(
        next && next.cp === 0x20e3 && prev && /[0-9#*]/.test(String.fromCodePoint(prev.cp)),
      );
      const smuggled =
        runLength >= 2 || cur.cp >= 0xe0100 || (!prevEmoji && !keycap);
      if (smuggled) {
        items.push({
          start: cur.start,
          end: cps[last].end,
          code: 'variation-selector',
          cp: cur.cp,
          preview: runLength > 1 ? `${describe(cur.cp)} 외 ${runLength - 1}개` : describe(cur.cp),
        });
      }
      k = last;
      continue;
    }

    if (cur.cp === 0x200d) {
      const prev = k > 0 ? cps[k - 1] : null;
      const next = k + 1 < cps.length ? cps[k + 1] : null;
      const prevEmojiish =
        prev &&
        (isEmojiCodePoint(prev.cp) ||
          (prev.cp === 0xfe0f && k >= 2 && isEmojiCodePoint(cps[k - 2].cp)));
      if (prevEmojiish && next && isEmojiCodePoint(next.cp)) continue;
    }

    const code = classifyInvisible(cur.cp);
    if (code) {
      items.push({
        start: cur.start,
        end: cur.end,
        code,
        cp: cur.cp,
        preview: describe(cur.cp),
      });
    }
  }
  return items;
}
