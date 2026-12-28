// Pure calculation and validation logic for 페이월 판정소.
// Decision metric: expected revenue per visitor (conversion rate x price).
import { formatPct, formatSignedKRW, formatPValue, formatKRW } from './format.js';

export const MIN_VISITORS_PER_VARIANT = 30;
export const MIN_TOTAL_CONVERSIONS = 10;
export const SHIP_THRESHOLD = 0.95;
export const ROLLBACK_THRESHOLD = 0.05;

const Z_POWER = { 0.8: 0.8416, 0.9: 1.2816 };
const Z_CONF = { 0.9: 1.6449, 0.95: 1.96, 0.99: 2.5758 };

export const VERDICT_META = {
  SHIP: { ko: '배포', en: 'SHIP', tone: 'ship' },
  HOLD: { ko: '유지', en: 'HOLD', tone: 'hold' },
  ROLL_BACK: { ko: '되돌리기', en: 'ROLL BACK', tone: 'rollback' },
};

export const MODE_LABELS = {
  visitors: { visitors: '방문자 수', conversions: '결제 수', conversionShort: '결제', price: '결제 금액' },
  trials: { visitors: '체험 시작 수', conversions: '유료 전환 수', conversionShort: '유료 전환', price: '결제 금액' },
};

// Abramowitz & Stegun 7.1.26, max error ~1.5e-7.
export function erf(x) {
  if (x === 0) return 0;
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) * Math.exp(-ax * ax);
  return sign * y;
}

export function normalCdf(x) {
  if (x === Infinity) return 1;
  if (x === -Infinity) return 0;
  return 0.5 * (1 + erf(x / Math.SQRT2));
}

function isBlank(v) {
  return v === null || v === undefined || String(v).trim() === '';
}

// Accepts numbers or strings with thousands separators and spaces.
export function parseNumber(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  if (typeof raw !== 'string') return NaN;
  const cleaned = raw.replace(/[\s,]/g, '');
  if (cleaned === '' || !/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(cleaned)) return NaN;
  return Number(cleaned);
}

function readCount(raw, label, errors, key, min) {
  if (isBlank(raw)) {
    errors[key] = `${label}를 입력해 주세요.`;
    return NaN;
  }
  const n = parseNumber(raw);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < min) {
    errors[key] = `${label}를 ${min} 이상의 정수로 입력해 주세요.`;
    return NaN;
  }
  return n;
}

function readPrice(raw, label, errors, key) {
  if (isBlank(raw)) {
    errors[key] = `${label}을 입력해 주세요.`;
    return NaN;
  }
  const n = parseNumber(raw);
  if (!Number.isFinite(n) || n < 0) {
    errors[key] = `${label}을 0 이상의 숫자로 입력해 주세요.`;
    return NaN;
  }
  return n;
}

// raw: { mode, aVisitors, aConversions, aPrice, bVisitors, bConversions, bPrice, dailyVisitors }
export function validateExperiment(raw = {}) {
  const errors = {};
  const mode = raw.mode === 'trials' ? 'trials' : 'visitors';
  const L = MODE_LABELS[mode];

  const aVisitors = readCount(raw.aVisitors, `A ${L.visitors}`, errors, 'aVisitors', 1);
  const bVisitors = readCount(raw.bVisitors, `B ${L.visitors}`, errors, 'bVisitors', 1);
  const aConversions = readCount(raw.aConversions, `A ${L.conversions}`, errors, 'aConversions', 0);
  const bConversions = readCount(raw.bConversions, `B ${L.conversions}`, errors, 'bConversions', 0);
  const aPrice = readPrice(raw.aPrice, `A ${L.price}`, errors, 'aPrice');
  const bPrice = readPrice(raw.bPrice, `B ${L.price}`, errors, 'bPrice');
  const dailyVisitors = readCount(raw.dailyVisitors, '하루 평균 전체 방문자 수', errors, 'dailyVisitors', 1);

  if (Number.isFinite(aConversions) && Number.isFinite(aVisitors) && aConversions > aVisitors) {
    errors.aConversions = `A ${L.conversions}는 A ${L.visitors}보다 클 수 없어요.`;
  }
  if (Number.isFinite(bConversions) && Number.isFinite(bVisitors) && bConversions > bVisitors) {
    errors.bConversions = `B ${L.conversions}는 B ${L.visitors}보다 클 수 없어요.`;
  }

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    value: { mode, aVisitors, aConversions, aPrice, bVisitors, bConversions, bPrice, dailyVisitors },
  };
}

function metrics(visitors, conversions, price) {
  const rate = visitors > 0 ? conversions / visitors : 0;
  const revenuePerVisitor = rate * price;
  return { visitors, conversions, price, rate, revenuePerVisitor, revenuePer1000: revenuePerVisitor * 1000 };
}

function sampleForMeans(sigmaA2, sigmaB2, diff, zAlpha, zBeta) {
  const need = ((zAlpha + zBeta) ** 2 * (sigmaA2 + sigmaB2)) / (diff * diff);
  return Number.isFinite(need) ? Math.ceil(need) : null;
}

export function evaluateExperiment(v) {
  const mode = v.mode === 'trials' ? 'trials' : 'visitors';
  const a = metrics(v.aVisitors, v.aConversions, v.aPrice);
  const b = metrics(v.bVisitors, v.bConversions, v.bPrice);
  const dailyVisitors = v.dailyVisitors;
  const diff = b.revenuePerVisitor - a.revenuePerVisitor;
  const liftPer1000 = diff * 1000;
  const relativeLift = a.revenuePerVisitor > 0 ? diff / a.revenuePerVisitor : null;

  const varA = (a.price ** 2 * a.rate * (1 - a.rate)) / Math.max(1, a.visitors);
  const varB = (b.price ** 2 * b.rate * (1 - b.rate)) / Math.max(1, b.visitors);
  const se = Math.sqrt(varA + varB);
  const z = se > 0 ? diff / se : diff > 0 ? Infinity : diff < 0 ? -Infinity : 0;
  const probB = se > 0 ? normalCdf(z) : diff > 0 ? 1 : diff < 0 ? 0 : 0.5;
  const pValue = se > 0 ? Math.min(1, 2 * (1 - normalCdf(Math.abs(z)))) : diff === 0 ? 1 : 0;

  const bothFree = a.price === 0 && b.price === 0;
  const sufficient = a.visitors >= MIN_VISITORS_PER_VARIANT
    && b.visitors >= MIN_VISITORS_PER_VARIANT
    && a.conversions + b.conversions >= MIN_TOTAL_CONVERSIONS
    && !bothFree;

  let verdict = 'HOLD';
  let reason = '';
  let guidance = null;
  let remainingDays = null;

  if (bothFree) {
    reason = '두 요금제의 결제 금액이 모두 0원이면 매출 기준으로 판정할 수 없어요. 요금제 금액을 입력해 주세요.';
    guidance = '금액이 0원이면 전환율만으로 계산하게 되어, 수익성이 나빠지는 배포를 막을 수 없어요.';
  } else if (!sufficient) {
    verdict = 'HOLD';
    reason = `아직 판정하기에 표본이 부족해요. 지금은 A ${a.visitors}명·B ${b.visitors}명(각 최소 ${MIN_VISITORS_PER_VARIANT}명), `
      + `두 요금제 전환 합계 ${a.conversions + b.conversions}건(최소 ${MIN_TOTAL_CONVERSIONS}건)이에요. `
      + `참고로 B가 A보다 방문자 1명당 매출이 높을 확률은 ${formatPct(probB)}예요.`;
    guidance = '지금 숫자로 배포나 되돌리기를 결정하면 우연에 속을 수 있어요. 표본이 더 모인 뒤 다시 판정하세요.';
  } else if (probB >= SHIP_THRESHOLD) {
    verdict = 'SHIP';
    reason = `B가 A보다 방문자 1명당 매출이 높을 확률이 ${formatPct(probB)}예요(배포 기준 95% 이상). `
      + `1,000명당 기대 매출 변화는 ${formatSignedKRW(liftPer1000)}이고 p-value는 ${formatPValue(pValue)}로 우연으로 보기 어려워요. `
      + `B의 전환율은 ${formatPct(a.rate)} → ${formatPct(b.rate)}, 결제 금액은 ${formatKRW(a.price)} → ${formatKRW(b.price)}예요. 지금 배포하세요.`;
    guidance = '배포 후 최소 1주일은 가격을 다시 바꾸지 말고 실제 매출 추이를 지켜보세요.';
  } else if (probB <= ROLLBACK_THRESHOLD) {
    verdict = 'ROLL_BACK';
    const convNote = b.rate > a.rate
      ? `B의 전환율(${formatPct(b.rate)})은 A(${formatPct(a.rate)})보다 높지만 결제 금액 차이 때문에 `
      : `B의 전환율은 ${formatPct(a.rate)} → ${formatPct(b.rate)}, 결제 금액은 ${formatKRW(a.price)} → ${formatKRW(b.price)}이고 `;
    reason = `${convNote}B가 A보다 방문자 1명당 매출이 높을 확률은 ${formatPct(probB)}뿐이에요(되돌리기 기준 5% 이하). `
      + `1,000명당 기대 매출 변화는 ${formatSignedKRW(liftPer1000)}, p-value는 ${formatPValue(pValue)}예요. `
      + `B가 A보다 나쁠 가능성이 커요. 지금 요금제 A로 되돌리세요.`;
    guidance = 'B를 중단하고 A로 되돌린 뒤, 왜 졌는지(가격 부담인지 전환 흐름인지)를 기록해 두세요.';
  } else {
    verdict = 'HOLD';
    const sigmaA2 = a.price ** 2 * a.rate * (1 - a.rate);
    const sigmaB2 = b.price ** 2 * b.rate * (1 - b.rate);
    const nReq = diff === 0 ? null : sampleForMeans(sigmaA2, sigmaB2, diff, Z_CONF[0.95], Z_POWER[0.8]);
    if (nReq !== null) {
      const extra = Math.max(0, nReq - a.visitors) + Math.max(0, nReq - b.visitors);
      remainingDays = Math.ceil(extra / dailyVisitors);
    }
    reason = `B가 A보다 방문자 1명당 매출이 높을 확률은 ${formatPct(probB)}로 아직 애매해요(배포는 95% 이상, 되돌리기는 5% 이하). `
      + `1,000명당 기대 매출 변화는 ${formatSignedKRW(liftPer1000)}, p-value는 ${formatPValue(pValue)}예요. `
      + `전환율 ${formatPct(a.rate)} → ${formatPct(b.rate)}, 결제 금액 ${formatKRW(a.price)} → ${formatKRW(b.price)}.`;
    if (remainingDays === null || remainingDays > 3650) {
      guidance = '관찰된 매출 차이가 거의 없어 더 기다려도 결론이 나기 어려워요. 요금제를 더 다르게 바꿔 다시 실험해 보세요.';
      remainingDays = remainingDays === null ? null : remainingDays;
    } else if (remainingDays === 0) {
      guidance = `표본은 충분하지만 차이가 애매해요. 지금 배포하면 우연일 수 있으니 며칠 더 지켜보세요.`;
    } else if (remainingDays > 180) {
      guidance = `지금 차이를 확신 있게 가리려면 약 ${remainingDays}일이 더 필요해요. 사실상 차이가 없을 수 있으니 요금제를 더 과감하게 바꿔 보세요.`;
    } else {
      guidance = `지금 속도라면 이 차이를 95% 확신으로 확인하려면 약 ${remainingDays}일 더 필요해요. 조급하게 결정하지 말고 조금 더 모아 보세요.`;
    }
  }

  const upsidePerDay = Math.max(0, diff) * dailyVisitors;
  const rollbackLossPerMonthMax = Math.max(0, diff) * dailyVisitors * 30;
  const waiting = {
    upsidePerDay,
    upsidePerMonth: upsidePerDay * 30,
    rollbackLossPerMonthMax,
    rollbackLossPerMonthExpected: rollbackLossPerMonthMax * probB,
  };

  return {
    mode, a, b, diff, liftPer1000, relativeLift, se, z, probB, pValue,
    verdict, verdictLabel: VERDICT_META[verdict].ko,
    sufficient, reason, guidance, remainingDays, waiting,
  };
}

// ---- Pre-test planner ------------------------------------------------------

function readRatePct(raw, label, errors, key, min, max, minInclusive) {
  if (isBlank(raw)) {
    errors[key] = `${label}을 입력해 주세요.`;
    return NaN;
  }
  const n = parseNumber(raw);
  const okMin = minInclusive ? n >= min : n > min;
  if (!Number.isFinite(n) || !okMin || n > max) {
    errors[key] = `${label}은 ${minInclusive ? '0 이상 ' : '0보다 크고 '}${max} 이하의 숫자로 입력해 주세요.`;
    return NaN;
  }
  return n;
}

export function validatePlan(raw = {}) {
  const errors = {};
  const baselineRate = readRatePct(raw.baselineRate, '기준 전환율', errors, 'baselineRate', 0, 100, false);
  const mde = readRatePct(raw.mde, '최소 감지 상승폭', errors, 'mde', 0, 500, false);
  const dailyTraffic = readCount(raw.dailyTraffic, '하루 방문자 수', errors, 'dailyTraffic', 2);
  const confidence = parseNumber(raw.confidence ?? 0.95);
  const power = parseNumber(raw.power ?? 0.8);
  if (!(confidence in Z_CONF)) errors.confidence = '신뢰수준은 90·95·99% 중에서 선택해 주세요.';
  if (!(power in Z_POWER)) errors.power = '검정력은 80·90% 중에서 선택해 주세요.';

  if (Number.isFinite(baselineRate) && Number.isFinite(mde)) {
    const p2 = (baselineRate / 100) * (1 + mde / 100);
    if (p2 >= 1) errors.mde = '상승 후 전환율이 100%를 넘어요. 상승폭을 줄여 주세요.';
  }

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    value: { baselineRate, mde, dailyTraffic, confidence, power },
  };
}

export function planSample(v) {
  const p1 = v.baselineRate / 100;
  const p2 = p1 * (1 + v.mde / 100);
  const zAlpha = Z_CONF[v.confidence];
  const zBeta = Z_POWER[v.power];
  const nPerVariant = Math.ceil(
    ((zAlpha + zBeta) ** 2 * (p1 * (1 - p1) + p2 * (1 - p2))) / (p2 - p1) ** 2,
  );
  const total = nPerVariant * 2;
  const days = Math.ceil(total / v.dailyTraffic);
  return {
    ...v, p1, p2, zAlpha, zBeta,
    nPerVariant, total, days, weeks: days / 7,
    expectedConversionsBaseline: Math.ceil(nPerVariant * p1),
    expectedConversionsUplifted: Math.ceil(nPerVariant * p2),
  };
}
