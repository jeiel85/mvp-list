export const PRESETS = {
  icon: {
    id: 'icon',
    label: '아이콘',
    desc: '24px 아이콘에 맞게 소수점 1자리로 정리하고 접근성 텍스트는 유지합니다.',
    precision: 1,
    removeTitle: false,
    removeDefaults: false,
    removeEmptyGroups: false,
    removeSizeAttrs: false,
  },
  illustration: {
    id: 'illustration',
    label: '일러스트',
    desc: '곡선이 많은 일러스트를 위해 소수점 2자리를 유지합니다.',
    precision: 2,
    removeTitle: false,
    removeDefaults: false,
    removeEmptyGroups: false,
    removeSizeAttrs: false,
  },
  aggressive: {
    id: 'aggressive',
    label: '공격적',
    desc: '기본값 속성, 빈 그룹, title/desc, 루트 width/height까지 제거합니다.',
    precision: 1,
    removeTitle: true,
    removeDefaults: true,
    removeEmptyGroups: true,
    removeSizeAttrs: true,
  },
};

const NUM_ATTRS = [
  'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry',
  'width', 'height', 'offset', 'opacity', 'fill-opacity', 'stroke-opacity',
  'stroke-width', 'stroke-dashoffset', 'stroke-miterlimit', 'font-size',
  'stop-opacity', 'dx', 'dy', 'refX', 'refY', 'markerWidth', 'markerHeight',
];

const LIST_ATTRS = ['points', 'transform', 'gradientTransform', 'stroke-dasharray'];

const DEFAULT_ATTRS = [
  ['fill', /^(#000000|#000|black)$/i],
  ['stroke', /^none$/i],
  ['opacity', /^1(\.0+)?$/],
  ['fill-opacity', /^1(\.0+)?$/],
  ['stroke-opacity', /^1(\.0+)?$/],
  ['stroke-width', /^1(\.0+)?$/],
  ['stroke-linecap', /^butt$/i],
  ['stroke-linejoin', /^miter$/i],
  ['stroke-dasharray', /^none$/i],
  ['fill-rule', /^nonzero$/i],
  ['clip-rule', /^nonzero$/i],
  ['font-style', /^normal$/i],
  ['font-weight', /^normal$/i],
];

const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function byteLength(text) {
  return new TextEncoder().encode(text).length;
}

export function formatNumber(value, precision) {
  const rounded = Number(Number(value).toFixed(precision));
  if (!Number.isFinite(rounded) || rounded === 0) return '0';
  let s = String(rounded);
  if (s.includes('e')) s = rounded.toFixed(precision).replace(/0+$/, '').replace(/\.$/, '');
  return s.replace(/^(-?)0\./, '$1.');
}

const NUMBER_RE = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;

export function roundNumbersInString(text, precision) {
  return text.replace(NUMBER_RE, (m) => {
    const n = Number(m);
    if (!Number.isFinite(n)) return m;
    return formatNumber(n, precision);
  });
}

export function optimizePathData(d, precision) {
  const tokens = [];
  let i = 0;
  let cmd = null;
  let argIndex = 0;
  while (i < d.length) {
    const ch = d[i];
    if (/\s|,/.test(ch)) { i += 1; continue; }
    if (/[a-zA-Z]/.test(ch)) {
      if (!'MmZzLlHhVvCcSsQqTtAa'.includes(ch)) return d;
      cmd = ch;
      argIndex = 0;
      tokens.push({ type: 'cmd', text: ch });
      i += 1;
      continue;
    }
    const isArc = cmd === 'a' || cmd === 'A';
    if (isArc && (argIndex % 7 === 3 || argIndex % 7 === 4)) {
      if (ch === '0' || ch === '1') {
        tokens.push({ type: 'flag', text: ch });
        argIndex += 1;
        i += 1;
        continue;
      }
      return d;
    }
    const m = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/.exec(d.slice(i));
    if (!m) return d;
    const n = Number(m[0]);
    if (!Number.isFinite(n)) return d;
    tokens.push({ type: 'num', text: formatNumber(n, precision) });
    argIndex += 1;
    i += m[0].length;
  }
  let out = '';
  let prev = null;
  for (const token of tokens) {
    if (token.type === 'cmd') {
      out += token.text;
    } else {
      if (prev && prev.type !== 'cmd') {
        const canJoin = token.text.startsWith('-') ||
          (prev.type === 'flag' && token.type === 'flag') ||
          (token.text.startsWith('.') && prev.type === 'num' && prev.text.includes('.') && !/[eE]/.test(prev.text));
        if (!canJoin) out += ' ';
      }
      out += token.text;
    }
    prev = token;
  }
  return out;
}

function tagEnd(svg, start) {
  let quote = null;
  for (let i = start; i < svg.length; i += 1) {
    const ch = svg[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

function parseOpeningTag(tag) {
  const m = /^<\s*([A-Za-z_][\w:.-]*)/.exec(tag);
  if (!m) return null;
  return { name: m[1], selfClosing: /\/\s*>$/.test(tag) };
}

function scanTopLevel(inner) {
  const items = [];
  let i = 0;
  let textStart = 0;
  const pushText = (end) => {
    if (end > textStart) items.push({ raw: inner.slice(textStart, end) });
  };
  while (i < inner.length) {
    const lt = inner.indexOf('<', i);
    if (lt === -1) break;
    if (inner.startsWith('<!--', lt)) {
      const close = inner.indexOf('-->', lt + 4);
      i = close === -1 ? inner.length : close + 3;
      continue;
    }
    const end = tagEnd(inner, lt);
    if (end === -1) break;
    const open = parseOpeningTag(inner.slice(lt, end + 1));
    if (!open) { i = end + 1; continue; }
    pushText(lt);
    let itemEnd = end + 1;
    if (!open.selfClosing) {
      const closeRe = new RegExp(`</\\s*${open.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*>`, 'g');
      closeRe.lastIndex = end + 1;
      const cm = closeRe.exec(inner);
      if (cm) itemEnd = cm.index + cm[0].length;
    }
    items.push({ raw: inner.slice(lt, itemEnd) });
    textStart = itemEnd;
    i = itemEnd;
  }
  pushText(inner.length);
  return items;
}

function collectRefs(svg) {
  const refs = new Set();
  let m;
  const urlRe = /url\(\s*['"]?#([^)'"\s]+)/g;
  while ((m = urlRe.exec(svg))) refs.add(m[1]);
  const hrefRe = /href\s*=\s*["']#([^"']+)["']/g;
  while ((m = hrefRe.exec(svg))) refs.add(m[1]);
  const styleRe = /<style\b[^>]*>([\s\S]*?)<\/style>/g;
  while ((m = styleRe.exec(svg))) {
    const idRe = /#([A-Za-z_][\w-]*)/g;
    let im;
    while ((im = idRe.exec(m[1]))) refs.add(im[1]);
  }
  return refs;
}

function getAttr(tag, name) {
  const re = new RegExp(`\\s${name}\\s*=\\s*(["'])([\\s\\S]*?)\\1`);
  const m = re.exec(tag);
  return m ? m[2] : null;
}

function removeUnusedDefs(svg) {
  const refs = collectRefs(svg);
  return svg.replace(/<defs\b[^>]*>([\s\S]*?)<\/defs>/g, (whole, inner) => {
    const items = scanTopLevel(inner);
    let changed = false;
    const kept = items.map((item) => {
      if (!item.raw.trimStart().startsWith('<')) return item.raw;
      const id = getAttr(item.raw, 'id');
      if (id && !refs.has(id)) { changed = true; return ''; }
      return item.raw;
    });
    const nextInner = kept.join('');
    if (!nextInner.replace(/\s+/g, '')) return '';
    if (!changed) return whole;
    return whole.replace(inner, nextInner);
  });
}

function stripUnsafe(svg) {
  return svg
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script\b[^>]*\/\s*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
    .replace(/(href\s*=\s*["'])\s*javascript:[^"']*/gi, '$1#');
}

function collapseWhitespace(svg) {
  const protectedBlocks = [];
  const protectRe = /<(style|text)\b[\s\S]*?<\/\1\s*>/gi;
  let masked = svg.replace(protectRe, (block) => {
    protectedBlocks.push(block);
    return `\u0000${protectedBlocks.length - 1}\u0000`;
  });
  masked = masked.replace(/>\s+</g, '><');
  masked = masked.replace(/\s+/g, ' ');
  masked = masked.replace(/^ | $/g, '');
  masked = masked.replace(/\u0000(\d+)\u0000/g, (_, idx) => protectedBlocks[Number(idx)]);
  return masked.replace(/>\s+</g, '><').trim();
}

function roundAttributeNumbers(svg, precision) {
  let out = svg.replace(/([\s<])d\s*=\s*(["'])([\s\S]*?)\2/g, (whole, lead, q, val) => {
    if (!/[a-zA-Z]/.test(val)) return whole;
    return `${lead}d=${q}${optimizePathData(val, precision)}${q}`;
  });
  const attrNames = NUM_ATTRS.join('|');
  out = out.replace(new RegExp(`(\\s(?:${attrNames})\\s*=\\s*)(["'])([^"']*)\\2`, 'g'), (whole, lead, q, val) => {
    if (!NUMBER_RE.test(val)) { NUMBER_RE.lastIndex = 0; return whole; }
    NUMBER_RE.lastIndex = 0;
    return `${lead}${q}${roundNumbersInString(val, precision)}${q}`;
  });
  const listNames = LIST_ATTRS.join('|');
  out = out.replace(new RegExp(`(\\s(?:${listNames})\\s*=\\s*)(["'])([^"']*)\\2`, 'g'), (whole, lead, q, val) => {
    return `${lead}${q}${roundNumbersInString(val, precision)}${q}`;
  });
  return out;
}

function removeDefaults(svg) {
  let out = svg;
  for (const [name, valueRe] of DEFAULT_ATTRS) {
    const re = new RegExp(`\\s${name}\\s*=\\s*(["'])([\\s\\S]*?)\\1`, 'g');
    out = out.replace(re, (whole, q, val) => (valueRe.test(val) ? '' : whole));
  }
  return out;
}

function removeEmptyGroups(svg) {
  let out = svg;
  let prev;
  do {
    prev = out;
    out = out.replace(/<g\b[^>]*>\s*<\/g\s*>/g, '');
  } while (out !== prev);
  return out;
}

function removeSizeAttrs(svg) {
  return svg.replace(/<svg\b[^>]*>/, (tag) => {
    if (!/\sviewBox\s*=/.test(tag)) return tag;
    return tag.replace(/\s(width|height)\s*=\s*(["'])[^"']*\2/g, '');
  });
}

function removeMetadata(svg, removeTitle) {
  let out = svg.replace(/<metadata\b[^>]*>[\s\S]*?<\/metadata\s*>/gi, '');
  out = out.replace(/<metadata\b[^>]*\/\s*>/gi, '');
  out = out.replace(/<desc\b[^>]*>[\s\S]*?<\/desc\s*>/gi, '');
  if (removeTitle) out = out.replace(/<title\b[^>]*>[\s\S]*?<\/title\s*>/gi, '');
  return out;
}

function removeEditorCruft(svg) {
  const editorPrefixes = 'inkscape|sodipodi|rdf|cc|dc|sketch|illustrator|i|graph';
  let out = svg.replace(new RegExp(`<(${editorPrefixes}):[\\w.-]+\\b[^>]*\\/>`, 'gi'), '');
  out = out.replace(new RegExp(`<(${editorPrefixes}):[\\w.-]+\\b[^>]*>[\\s\\S]*?<\\/\\1:[\\w.-]+\\s*>`, 'gi'), '');
  out = out.replace(new RegExp(`\\s(${editorPrefixes}):[\\w.-]+\\s*=\\s*("[^"]*"|'[^']*')`, 'gi'), '');
  out = out.replace(new RegExp(`\\sxmlns:(${editorPrefixes})\\s*=\\s*("[^"]*"|'[^']*')`, 'gi'), '');
  out = out.replace(/\s(enable-background|xml:space)\s*=\s*("[^"]*"|'[^']*')/gi, '');
  return out;
}

function removeXmlProlog(svg) {
  return svg.replace(/<\?xml[\s\S]*?\?>/gi, '').replace(/<!DOCTYPE[\s\S]*?>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
}

export function optimizeSvg(input, presetId = 'icon') {
  const preset = PRESETS[presetId] || PRESETS.icon;
  const original = String(input ?? '');
  let current = original.trim();
  const transforms = [];
  const run = (label, fn) => {
    const before = current;
    const beforeBytes = byteLength(before);
    let next;
    try {
      next = fn(before);
    } catch {
      next = before;
    }
    if (typeof next !== 'string' || next === before) return;
    const saved = beforeBytes - byteLength(next);
    current = next;
    if (saved > 0) transforms.push({ label, saved });
  };

  run('XML 선언·주석 제거', removeXmlProlog);
  run('스크립트·이벤트 핸들러 제거', stripUnsafe);
  run('메타데이터 정리', (s) => removeMetadata(s, preset.removeTitle));
  run('편집기 전용 정보 제거', removeEditorCruft);
  run('사용하지 않는 defs 제거', removeUnusedDefs);
  run('공백 정리', collapseWhitespace);
  run(`숫자 정밀도 ${preset.precision}자리로 반올림`, (s) => roundAttributeNumbers(s, preset.precision));
  if (preset.removeDefaults) run('기본값 속성 제거', removeDefaults);
  if (preset.removeEmptyGroups) run('빈 그룹 제거', removeEmptyGroups);
  if (preset.removeSizeAttrs) run('루트 width/height 제거', removeSizeAttrs);

  const optimized = current;
  const originalBytes = byteLength(original);
  const optimizedBytes = byteLength(optimized);
  return {
    svg: optimized,
    preset: preset.id,
    transforms,
    originalBytes,
    optimizedBytes,
    savedBytes: originalBytes - optimizedBytes,
    savedPercent: originalBytes === 0 ? 0 : Math.round(((originalBytes - optimizedBytes) / originalBytes) * 1000) / 10,
  };
}
