export const MAX_INPUT_CHARS = 2_000_000;
export const HISTORY_KEY = 'svg-slim-lab.history.v1';
export const HISTORY_LIMIT = 8;

export function validateSvg(input) {
  const text = String(input ?? '').trim();
  if (!text) {
    return { ok: false, error: 'SVG 코드를 붙여넣거나 파일을 끌어다 놓으세요.' };
  }
  if (text.length > MAX_INPUT_CHARS) {
    return { ok: false, error: '입력이 너무 커요. 2MB 이하의 SVG만 처리할 수 있어요.' };
  }
  const open = /<svg\b[^>]*>/i.exec(text);
  if (!open) {
    return { ok: false, error: 'SVG가 아닌 것 같아요. <svg ...> 태그가 있는 코드를 넣어 주세요.' };
  }
  const afterOpen = text.slice(open.index + open[0].length);
  const selfClosing = /\/\s*>$/.test(open[0]);
  if (!selfClosing && !/<\/svg\s*>/i.test(afterOpen)) {
    return { ok: false, error: 'SVG가 닫히지 않았어요. </svg> 태그를 확인해 주세요.' };
  }
  return { ok: true, svg: text };
}

export function estimateGzipBytes(text) {
  const data = new TextEncoder().encode(String(text ?? ''));
  const n = data.length;
  if (n === 0) return 0;
  const head = new Map();
  let cost = 18;
  let i = 0;
  while (i < n) {
    let best = 0;
    if (i + 3 <= n) {
      const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
      const prev = head.get(key);
      head.set(key, i);
      if (prev !== undefined && i - prev <= 32768) {
        let len = 0;
        while (i + len < n && data[prev + len] === data[i + len] && len < 258) len += 1;
        if (len >= 3) best = len;
      }
    }
    if (best >= 3) {
      cost += 4;
      for (let k = 1; k < best && i + k + 3 <= n; k += 1) {
        const key = (data[i + k] << 16) | (data[i + k + 1] << 8) | data[i + k + 2];
        head.set(key, i + k);
      }
      i += best;
    } else {
      cost += 1;
      i += 1;
    }
  }
  return Math.min(n + 18, Math.max(20, Math.round(cost)));
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (Math.abs(n) < 1024) return `${n} B`;
  if (Math.abs(n) < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function savedPercent(originalBytes, optimizedBytes) {
  if (!originalBytes) return 0;
  const pct = ((originalBytes - optimizedBytes) / originalBytes) * 100;
  return Math.round(pct * 10) / 10;
}

export function suggestName(svg, now = new Date()) {
  const title = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(svg || '');
  if (title) {
    const clean = title[1].replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 32);
    if (clean) return clean;
  }
  const pad = (v) => String(v).padStart(2, '0');
  return `svg-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
}

export function safeFilename(name) {
  const base = String(name || 'optimized').replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '-').replace(/^-+|-+$/g, '');
  return `${base || 'optimized'}.svg`;
}

export function parseHistory(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item === 'object' && typeof item.svg === 'string' && item.svg.includes('<svg'))
      .slice(0, HISTORY_LIMIT)
      .map((item) => ({
        id: String(item.id || `${item.savedAt || 0}-${Math.random().toString(36).slice(2, 8)}`),
        name: String(item.name || 'svg'),
        savedAt: Number(item.savedAt) || 0,
        originalBytes: Number(item.originalBytes) || 0,
        optimizedBytes: Number(item.optimizedBytes) || 0,
        preset: ['icon', 'illustration', 'aggressive'].includes(item.preset) ? item.preset : 'icon',
        svg: item.svg,
      }));
  } catch {
    return [];
  }
}

export function addHistory(list, item, limit = HISTORY_LIMIT) {
  const next = [item, ...(Array.isArray(list) ? list : []).filter((old) => old && old.id !== item.id)];
  return next.slice(0, limit);
}

export function removeHistory(list, id) {
  return (Array.isArray(list) ? list : []).filter((item) => item.id !== id);
}

export function formatWhen(timestamp) {
  const d = new Date(Number(timestamp) || 0);
  if (Number.isNaN(d.getTime()) || !timestamp) return '';
  try {
    return new Intl.DateTimeFormat('ko-KR', {
      month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
    }).format(d);
  } catch {
    return d.toISOString().slice(5, 16).replace('T', ' ');
  }
}
