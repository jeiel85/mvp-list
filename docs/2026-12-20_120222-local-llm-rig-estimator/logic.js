export const QUANTS = [
  { id: 'fp16', label: 'FP16 (원본)', bytes: 2.0 },
  { id: 'q8_0', label: 'Q8_0', bytes: 1.06 },
  { id: 'q6_k', label: 'Q6_K', bytes: 0.82 },
  { id: 'q5_k_m', label: 'Q5_K_M', bytes: 0.71 },
  { id: 'q4_k_m', label: 'Q4_K_M (균형)', bytes: 0.585 },
  { id: 'iq4_xs', label: 'IQ4_XS', bytes: 0.52 },
  { id: 'q3_k_m', label: 'Q3_K_M', bytes: 0.49 },
  { id: 'q2_k', label: 'Q2_K (최소)', bytes: 0.37 },
];

export const KV_QUANTS = [
  { id: 'f16', label: 'FP16 (기본)', bytes: 2 },
  { id: 'q8_0', label: 'Q8_0 (절반)', bytes: 1 },
  { id: 'q4_0', label: 'Q4_0 (약 1/4)', bytes: 0.55 },
];

export const MODELS = [
  { id: 'llama-3.1-8b', name: 'Llama 3.1 8B Instruct', totalB: 8.03, activeB: 8.03, layers: 32, kvHeads: 8, headDim: 128, note: 'Dense · 입문용' },
  { id: 'mistral-7b', name: 'Mistral 7B Instruct v0.3', totalB: 7.24, activeB: 7.24, layers: 32, kvHeads: 8, headDim: 128, note: 'Dense · 가벼움' },
  { id: 'gemma-3-27b', name: 'Gemma 3 27B', totalB: 27.0, activeB: 27.0, layers: 62, kvHeads: 16, headDim: 128, note: 'Dense · KV 캐시 큼' },
  { id: 'qwen2.5-32b', name: 'Qwen2.5 32B Instruct', totalB: 32.5, activeB: 32.5, layers: 64, kvHeads: 8, headDim: 128, note: 'Dense' },
  { id: 'llama-3.3-70b', name: 'Llama 3.3 70B Instruct', totalB: 70.6, activeB: 70.6, layers: 80, kvHeads: 8, headDim: 128, note: 'Dense · 24GB 한 장으론 부족' },
  { id: 'mixtral-8x7b', name: 'Mixtral 8x7B Instruct', totalB: 46.7, activeB: 12.9, layers: 32, kvHeads: 8, headDim: 128, note: 'MoE 8x7B · 활성 12.9B' },
  { id: 'qwen3-30b-a3b', name: 'Qwen3 30B-A3B', totalB: 30.5, activeB: 3.3, layers: 48, kvHeads: 4, headDim: 128, note: 'MoE · 활성 3.3B' },
  { id: 'gpt-oss-120b', name: 'gpt-oss-120b', totalB: 117, activeB: 5.1, layers: 36, kvHeads: 8, headDim: 64, note: 'MoE · 활성 5.1B' },
  { id: 'llama-4-scout', name: 'Llama 4 Scout 17B-16E', totalB: 109, activeB: 17, layers: 48, kvHeads: 8, headDim: 128, note: 'MoE · 활성 17B' },
  { id: 'deepseek-v3', name: 'DeepSeek V3/R1 671B', totalB: 671, activeB: 37, layers: 61, kvHeads: 1, headDim: 576, note: 'MoE · MLA KV 근사' },
  { id: 'custom', name: '직접 입력…', note: '아래에 파라미터를 직접 적으세요' },
];

export const GPUS = [
  { id: 'rtx-3060-12', name: 'RTX 3060 12GB', vramGB: 12, bandwidth: 360 },
  { id: 'rtx-4060ti-16', name: 'RTX 4060 Ti 16GB', vramGB: 16, bandwidth: 288 },
  { id: 'rtx-4070tis-16', name: 'RTX 4070 Ti Super 16GB', vramGB: 16, bandwidth: 672 },
  { id: 'rtx-3090-24', name: 'RTX 3090 24GB', vramGB: 24, bandwidth: 936 },
  { id: 'rtx-4090-24', name: 'RTX 4090 24GB', vramGB: 24, bandwidth: 1008 },
  { id: 'rtx-5090-32', name: 'RTX 5090 32GB', vramGB: 32, bandwidth: 1792 },
  { id: 'rx-7900xtx-24', name: 'Radeon RX 7900 XTX 24GB', vramGB: 24, bandwidth: 960 },
  { id: 'm2-max-64', name: 'Apple M2 Max 64GB (통합)', vramGB: 64, bandwidth: 400 },
  { id: 'm4-max-128', name: 'Apple M4 Max 128GB (통합)', vramGB: 128, bandwidth: 546 },
  { id: 'custom', name: '직접 입력…', note: 'VRAM 용량과 대역폭을 적으세요' },
];

export const OVERHEAD_GB = 0.7;
export const RAM_BANDWIDTH = 40;
export const RAM_USABLE_RATIO = 0.9;
export const SPEED_LOW_RATIO = 0.72;
export const DISCLAIMER = '이 값은 공개 스펙 기반 이론 추정치입니다. 실제 속도와 메모리 사용량은 추론 엔진, 커널, 드라이버, 양자화 구현에 따라 크게 달라질 수 있습니다.';

export const DEFAULT_CONFIG = {
  modelPreset: 'qwen3-30b-a3b',
  quant: 'q4_k_m',
  kvQuant: 'f16',
  context: 8192,
  batch: 1,
  gpuPreset: 'rtx-3090-24',
  ramGB: 32,
  efficiency: 0.55,
  customModel: { name: '사용자 모델', totalB: 14, activeB: 14, layers: 40, kvHeads: 8, headDim: 128 },
  customGpu: { name: '사용자 GPU', vramGB: 24, bandwidth: 900 },
};

const findById = (list, id) => list.find((x) => x.id === id) || null;
export const getQuant = (id) => findById(QUANTS, id);
export const getKvQuant = (id) => findById(KV_QUANTS, id);
export const getGpu = (id) => findById(GPUS, id);

export function resolveModel(config) {
  const preset = findById(MODELS, config.modelPreset);
  if (preset && preset.id !== 'custom') {
    return { name: preset.name, totalB: preset.totalB, activeB: preset.activeB, layers: preset.layers, kvHeads: preset.kvHeads, headDim: preset.headDim, note: preset.note || '' };
  }
  const c = config.customModel || {};
  return { name: (c.name || '사용자 모델').trim() || '사용자 모델', totalB: c.totalB, activeB: c.activeB, layers: c.layers, kvHeads: c.kvHeads, headDim: c.headDim, note: '사용자 입력' };
}

export function resolveGpu(config) {
  const preset = findById(GPUS, config.gpuPreset);
  if (preset && preset.id !== 'custom') return { name: preset.name, vramGB: preset.vramGB, bandwidth: preset.bandwidth };
  const c = config.customGpu || {};
  return { name: (c.name || '사용자 GPU').trim() || '사용자 GPU', vramGB: c.vramGB, bandwidth: c.bandwidth };
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const inRange = (v, lo, hi) => isNum(v) && v >= lo && v <= hi;

export function validateConfig(config) {
  const errors = [];
  const add = (field, message) => errors.push({ field, message });
  const model = resolveModel(config);
  const gpu = resolveGpu(config);
  const isCustomModel = config.modelPreset === 'custom';

  if (!isCustomModel && !findById(MODELS, config.modelPreset)) add('modelPreset', '모델을 목록에서 선택하세요.');
  if (isCustomModel) {
    if (!inRange(model.totalB, 0.1, 2000)) add('totalB', '전체 파라미터는 0.1B~2000B 사이 숫자여야 합니다.');
    if (!inRange(model.activeB, 0.1, 2000)) add('activeB', '활성 파라미터는 0.1B~2000B 사이 숫자여야 합니다.');
    if (isNum(model.totalB) && isNum(model.activeB) && model.activeB > model.totalB) add('activeB', '활성 파라미터는 전체 파라미터보다 클 수 없습니다.');
    if (!inRange(model.layers, 1, 256) || !Number.isInteger(model.layers)) add('layers', '레이어 수는 1~256 사이 정수여야 합니다.');
    if (!inRange(model.kvHeads, 1, 256) || !Number.isInteger(model.kvHeads)) add('kvHeads', 'KV 헤드 수는 1~256 사이 정수여야 합니다.');
    if (!inRange(model.headDim, 8, 1024)) add('headDim', '헤드 차원은 8~1024 사이 숫자여야 합니다.');
  }
  if (!getQuant(config.quant)) add('quant', '양자화 방식을 선택하세요.');
  if (!getKvQuant(config.kvQuant)) add('kvQuant', 'KV 캐시 양자화를 선택하세요.');
  if (!inRange(config.context, 128, 1048576)) add('context', '컨텍스트 길이는 128~1,048,576 토큰 사이여야 합니다.');
  if (!inRange(config.batch, 1, 64) || !Number.isInteger(config.batch)) add('batch', '배치 크기는 1~64 사이 정수여야 합니다.');
  if (!inRange(config.ramGB, 1, 4096)) add('ramGB', '시스템 RAM은 1~4096GB 사이여야 합니다.');
  if (!inRange(config.efficiency, 0.15, 0.95)) add('efficiency', '효율 계수는 0.15~0.95 사이여야 합니다.');
  if (config.gpuPreset === 'custom') {
    if (!inRange(gpu.vramGB, 1, 1024)) add('vramGB', 'GPU VRAM은 1~1024GB 사이여야 합니다.');
    if (!inRange(gpu.bandwidth, 10, 20000)) add('bandwidth', '메모리 대역폭은 10~20,000GB/s 사이여야 합니다.');
  } else if (!findById(GPUS, config.gpuPreset)) {
    add('gpuPreset', 'GPU를 목록에서 선택하세요.');
  }
  return { ok: errors.length === 0, errors };
}

const GB = 1e9;

export function estimate(config) {
  const model = resolveModel(config);
  const gpu = resolveGpu(config);
  const q = getQuant(config.quant) || QUANTS[4];
  const kvq = getKvQuant(config.kvQuant) || KV_QUANTS[0];
  const ctx = config.context;
  const batch = config.batch;
  const eff = config.efficiency;
  const ramGB = config.ramGB;
  const isMoE = model.activeB < model.totalB;

  const weightsGB = (model.totalB * GB * q.bytes) / GB;
  const activeWeightsGB = (model.activeB * GB * q.bytes) / GB;
  const kvPerTokenBytes = 2 * model.layers * model.kvHeads * model.headDim * kvq.bytes;
  const kvPerTokenGB = kvPerTokenBytes / GB;
  const kvGB = kvPerTokenGB * ctx * batch;
  const overheadGB = OVERHEAD_GB;
  const totalGB = weightsGB + kvGB + overheadGB;
  const vramGB = gpu.vramGB;
  const headroomGB = vramGB - totalGB;
  const overflowGB = Math.max(0, -headroomGB);
  const ramBudgetGB = ramGB * RAM_USABLE_RATIO;
  const fitsVRAM = headroomGB >= 0;
  const fitsSystem = fitsVRAM || overflowGB <= ramBudgetGB;

  let mode = 'full';
  let effectiveBandwidth = gpu.bandwidth;
  let offloadRatio = 0;
  if (!fitsVRAM && fitsSystem) {
    mode = 'offload';
    offloadRatio = overflowGB / totalGB;
    if (isMoE && activeWeightsGB + kvGB + overheadGB <= vramGB) {
      effectiveBandwidth = gpu.bandwidth * 0.8;
    } else {
      effectiveBandwidth = gpu.bandwidth * (1 - offloadRatio) + RAM_BANDWIDTH * offloadRatio;
    }
  } else if (!fitsVRAM) {
    mode = 'impossible';
    effectiveBandwidth = 0;
  }

  const perTokenBytes = activeWeightsGB * GB + kvPerTokenBytes;
  const speedHigh = effectiveBandwidth * eff * GB / perTokenBytes;
  const speedLow = speedHigh * SPEED_LOW_RATIO;

  let verdict;
  if (mode === 'impossible') {
    verdict = { level: 'bad', label: '실행 불가', detail: `VRAM과 RAM을 합쳐도 ${Math.round(totalGB - vramGB - ramBudgetGB)}GB 부족합니다. 양자화를 낮추거나 컨텍스트를 줄이세요.` };
  } else if (mode === 'offload') {
    verdict = { level: 'warn', label: 'VRAM 초과 · RAM 오프로드', detail: `약 ${round(overflowGB, 1)}GB를 시스템 RAM으로 넘겨야 합니다. 속도가 크게 낮아지고 로딩이 느려집니다.` };
  } else if (headroomGB < Math.max(1.5, vramGB * 0.08)) {
    verdict = { level: 'warn', label: '빠듯하게 적재', detail: `여유가 ${round(headroomGB, 1)}GB뿐입니다. 컨텍스트를 늘리거나 다른 프로그램과 함께 쓰면 초과할 수 있습니다.` };
  } else {
    verdict = { level: 'good', label: 'VRAM에 여유 있게 적재', detail: `약 ${round(headroomGB, 1)}GB 여유가 남습니다. 컨텍스트를 더 늘리거나 KV 캐시를 FP16으로 둘 수 있습니다.` };
  }
  if (mode === 'offload' && isMoE && activeWeightsGB + kvGB + overheadGB <= vramGB) {
    verdict.detail += ' 활성 전문가가 VRAM에 남는 MoE라면 속도 타격은 상대적으로 작을 수 있습니다.';
  }

  return {
    model, gpu, quant: q, kvQuant: kvq, context: ctx, batch, efficiency: eff, ramGB, isMoE,
    weightsGB, activeWeightsGB, kvPerTokenBytes, kvGB, overheadGB, totalGB, vramGB,
    headroomGB, overflowGB, ramBudgetGB, fitsVRAM, fitsSystem, mode, effectiveBandwidth, offloadRatio,
    speed: { low: speedLow, high: speedHigh }, verdict, disclaimer: DISCLAIMER,
  };
}

export function round(n, digits = 1) {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

export function formatGB(n) {
  if (!isNum(n)) return '—';
  if (Math.abs(n) < 0.095) return '0GB';
  return `${round(n, n < 10 ? 2 : 1)}GB`;
}

export function formatSpeed(n) {
  if (!isNum(n) || n <= 0) return '—';
  return n >= 10 ? `${Math.round(n)}` : `${round(n, 1)}`;
}

export function formatSpeedRange(speed) {
  if (speed.high <= 0) return '실행 불가';
  return `${formatSpeed(speed.low)}–${formatSpeed(speed.high)} tok/s`;
}

export function slotLabel(config) {
  const model = resolveModel(config);
  const gpu = resolveGpu(config);
  const q = getQuant(config.quant);
  return `${model.name} · ${gpu.name} · ${q ? q.label.split(' ')[0] : config.quant}`;
}

export function makeSlot(config, id) {
  return { id, label: slotLabel(config), config: cloneConfig(config) };
}

export function cloneConfig(config) {
  return JSON.parse(JSON.stringify(config));
}

const toBase64Url = (text) => {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromBase64Url = (str) => {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  return new TextDecoder().decode(bytes);
};

function mergeConfig(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const base = cloneConfig(DEFAULT_CONFIG);
  const merged = {
    ...base,
    modelPreset: typeof raw.modelPreset === 'string' ? raw.modelPreset : base.modelPreset,
    quant: typeof raw.quant === 'string' ? raw.quant : base.quant,
    kvQuant: typeof raw.kvQuant === 'string' ? raw.kvQuant : base.kvQuant,
    gpuPreset: typeof raw.gpuPreset === 'string' ? raw.gpuPreset : base.gpuPreset,
    context: isNum(raw.context) ? raw.context : base.context,
    batch: isNum(raw.batch) ? raw.batch : base.batch,
    ramGB: isNum(raw.ramGB) ? raw.ramGB : base.ramGB,
    efficiency: isNum(raw.efficiency) ? raw.efficiency : base.efficiency,
    customModel: { ...base.customModel, ...(raw.customModel || {}) },
    customGpu: { ...base.customGpu, ...(raw.customGpu || {}) },
  };
  const cmName = raw.customModel && typeof raw.customModel.name === 'string' ? raw.customModel.name.slice(0, 60) : base.customModel.name;
  const cgName = raw.customGpu && typeof raw.customGpu.name === 'string' ? raw.customGpu.name.slice(0, 60) : base.customGpu.name;
  merged.customModel.name = cmName;
  merged.customGpu.name = cgName;
  return merged;
}

export function encodeState(state) {
  const payload = { v: 1, config: state.config };
  if (Array.isArray(state.compare) && state.compare.length) {
    payload.compare = state.compare.slice(0, 3).map((s) => ({ id: s.id, config: s.config }));
  }
  return toBase64Url(JSON.stringify(payload));
}

export function decodeState(str) {
  if (typeof str !== 'string' || !str || str.length > 8000) return null;
  try {
    const raw = JSON.parse(fromBase64Url(str));
    if (!raw || raw.v !== 1) return null;
    const config = mergeConfig(raw.config);
    if (!config || !validateConfig(config).ok) return null;
    const compare = Array.isArray(raw.compare)
      ? raw.compare.slice(0, 3).map((s, i) => {
          const c = mergeConfig(s && s.config);
          if (!c || !validateConfig(c).ok) return null;
          return { id: typeof s?.id === 'string' ? s.id : `s${i}`, label: slotLabel(c), config: c };
        }).filter(Boolean)
      : [];
    return { config, compare };
  } catch {
    return null;
  }
}

export function buildShareUrl(baseUrl, state) {
  return `${baseUrl.split('#')[0]}#s=${encodeState(state)}`;
}

export function buildConfigSummary(config) {
  const model = resolveModel(config);
  const gpu = resolveGpu(config);
  const q = getQuant(config.quant);
  const kvq = getKvQuant(config.kvQuant);
  return {
    model: model.name,
    parameters: `${model.totalB}B 전체 / ${model.activeB}B 활성${model.activeB < model.totalB ? ' (MoE)' : ' (Dense)'}`,
    quantization: q ? q.label : String(config.quant),
    kvQuant: kvq ? kvq.label : String(config.kvQuant),
    context: `${config.context.toLocaleString('ko-KR')} 토큰`,
    batch: `${config.batch}`,
    gpu: `${gpu.name} (${gpu.vramGB}GB, ${gpu.bandwidth}GB/s)`,
    ram: `${config.ramGB}GB`,
    efficiency: `${Math.round(config.efficiency * 100)}%`,
  };
}

export function buildExportObject(state) {
  const result = estimate(state.config);
  const slots = (state.compare || []).slice(0, 3).map((slot) => {
    const r = estimate(slot.config);
    return {
      label: slot.label,
      summary: buildConfigSummary(slot.config),
      weightsGB: round(r.weightsGB, 2),
      kvCacheGB: round(r.kvGB, 2),
      totalGB: round(r.totalGB, 2),
      vramGB: r.vramGB,
      verdict: r.verdict.label,
      tokensPerSecond: { low: round(r.speed.low, 1), high: round(r.speed.high, 1) },
    };
  });
  return {
    generator: '로컬 모델 적재소',
    generatedAt: new Date().toISOString(),
    summary: buildConfigSummary(state.config),
    result: {
      weightsGB: round(result.weightsGB, 2),
      activeWeightsGB: round(result.activeWeightsGB, 2),
      kvCachePerTokenKB: round(result.kvPerTokenBytes / 1024, 1),
      kvCacheGB: round(result.kvGB, 2),
      runtimeOverheadGB: result.overheadGB,
      totalGB: round(result.totalGB, 2),
      vramGB: result.vramGB,
      headroomGB: round(result.headroomGB, 2),
      overflowGB: round(result.overflowGB, 2),
      mode: result.mode,
      verdict: result.verdict.label,
      verdictDetail: result.verdict.detail,
      tokensPerSecond: { low: round(result.speed.low, 1), high: round(result.speed.high, 1) },
    },
    comparison: slots,
    disclaimer: DISCLAIMER,
  };
}

export function buildExportText(state) {
  const exp = buildExportObject(state);
  const r = exp.result;
  const s = exp.summary;
  const speed = formatSpeedRange(r.tokensPerSecond);
  const lines = [
    '[로컬 모델 적재소] 추정 결과',
    `모델: ${s.model} (${s.parameters})`,
    `양자화: ${s.quantization} · KV 캐시 ${s.kvQuant}`,
    `컨텍스트: ${s.context} · 배치 ${s.batch}`,
    `GPU: ${s.gpu} · 시스템 RAM ${s.ram} · 효율 ${s.efficiency}`,
    '',
    `가중치: ${formatGB(r.weightsGB)}`,
    `KV 캐시: ${formatGB(r.kvCacheGB)} (토큰당 ${r.kvCachePerTokenKB}KB)`,
    `런타임 오버헤드: ${formatGB(r.runtimeOverheadGB)}`,
    `필요 메모리 합계: ${formatGB(r.totalGB)} / GPU VRAM ${formatGB(r.vramGB)}`,
    `판정: ${r.verdict} — ${r.verdictDetail}`,
    `예상 토큰 속도: ${speed}`,
  ];
  if (exp.comparison.length) {
    lines.push('', '비교 구성:');
    for (const c of exp.comparison) {
      const sp = formatSpeedRange(c.tokensPerSecond);
      lines.push(`- ${c.label}: ${c.totalGB}GB / ${c.vramGB}GB · ${c.verdict} · ${sp}`);
    }
  }
  lines.push('', `※ ${DISCLAIMER}`);
  return lines.join('\n');
}
