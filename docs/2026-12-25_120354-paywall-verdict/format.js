// Formatting and export helpers. Pure functions, no DOM, no storage.

const nf0 = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });

function isNum(n) {
  return typeof n === 'number' && Number.isFinite(n);
}

export function formatNumber(n, digits = 0) {
  if (!isNum(n)) return '–';
  return (digits === 0 ? nf0 : nf1).format(n);
}

export function formatKRW(n) {
  if (!isNum(n)) return '–';
  const rounded = Math.round(n);
  return `${rounded < 0 ? '-' : ''}${nf0.format(Math.abs(rounded))}원`;
}

export function formatSignedKRW(n) {
  if (!isNum(n)) return '–';
  return n > 0 ? `+${formatKRW(n)}` : formatKRW(n);
}

// p is a probability fraction in [0, 1]. Never shows a misleading "100.0%"
// for values just below one, nor a flat "0.0%" for tiny positive chances.
export function formatPct(p) {
  if (!isNum(p)) return '–';
  const raw = p * 100;
  let shown = raw;
  if (raw > 99.9 && raw < 100) shown = 99.9;
  if (raw > 0 && raw < 0.1) shown = 0.1;
  return `${shown.toFixed(1)}%`;
}

export function formatPValue(p) {
  if (!isNum(p)) return '–';
  if (p < 0.001) return '<0.001';
  return p.toFixed(3);
}

export function formatDateTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '–';
  return d.toLocaleString('ko-KR', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  });
}

const VERDICT_KO = { SHIP: '배포', HOLD: '유지', ROLL_BACK: '되돌리기' };
const MODE_KO = { visitors: '방문자→결제', trials: '체험→유료 전환' };

export function csvEscape(value) {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function historyToCSV(entries) {
  const header = [
    '저장시각', '판정', 'B 승리 확률(%)', '1000명당 기대 매출 변화(원)', 'p-value', '실험 유형',
    'A 방문자/체험', 'A 전환/결제', 'A 결제 금액(원)',
    'B 방문자/체험', 'B 전환/결제', 'B 결제 금액(원)',
    '하루 방문자', '메모',
  ];
  const rows = (entries || []).map((e) => {
    const i = e.input || {};
    return [
      e.savedAt,
      VERDICT_KO[e.verdict] || e.verdict,
      isNum(e.probB) ? (e.probB * 100).toFixed(1) : '',
      isNum(e.liftPer1000) ? Math.round(e.liftPer1000) : '',
      isNum(e.pValue) ? (e.pValue < 0.001 ? '<0.001' : e.pValue.toFixed(4)) : '',
      MODE_KO[e.mode] || e.mode || '',
      i.aVisitors, i.aConversions, i.aPrice,
      i.bVisitors, i.bConversions, i.bPrice,
      i.dailyVisitors, e.note || '',
    ];
  });
  const lines = [header, ...rows].map((row) => row.map(csvEscape).join(','));
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

export function historyToJSON(entries, now = new Date()) {
  return JSON.stringify({
    app: 'paywall-verdict',
    version: 1,
    exportedAt: now.toISOString(),
    entries: entries || [],
  }, null, 2);
}
