// LTE 하향링크 자원 격자 모델과 순수 함수들.
// 격자 한 칸 = 1 RB(12 부반송파) × 1 OFDM 심볼 = 12 RE.

export const NUM_SUBFRAMES = 10;
export const SYMBOLS_PER_SUBFRAME = 14;
export const NUM_RBS = 25;
export const SUBCARRIERS_PER_RB = 12;
export const RE_PER_CELL = SUBCARRIERS_PER_RB;
export const TOTAL_CELLS = NUM_SUBFRAMES * SYMBOLS_PER_SUBFRAME * NUM_RBS;
export const RES_PER_SUBFRAME = SYMBOLS_PER_SUBFRAME * NUM_RBS * RE_PER_CELL;
export const RES_PER_FRAME = RES_PER_SUBFRAME * NUM_SUBFRAMES;

export const CHANNELS = Object.freeze([
  Object.freeze({
    id: 'pdcch', name: 'PDCCH', role: '하향링크 제어',
    color: '#5b9dff', dark: '#1e3a6e',
    desc: '제어 채널. 서브프레임 앞쪽 심볼에 DCI(스케줄링 정보)를 싣습니다.',
  }),
  Object.freeze({
    id: 'pdsch', name: 'PDSCH', role: '하향링크 데이터',
    color: '#35c98a', dark: '#14523a',
    desc: '사용자 데이터 채널. 제어 영역 뒤의 남은 자원에 놓입니다.',
  }),
  Object.freeze({
    id: 'pbch', name: 'PBCH', role: '방송 채널',
    color: '#f2a93b', dark: '#694411',
    desc: '셀 접속에 필요한 마스터 정보. 중앙 6 RB, 심볼 7~10에 놓입니다.',
  }),
  Object.freeze({
    id: 'sync', name: 'PSS/SSS', role: '동기 신호',
    color: '#b98cff', dark: '#42256e',
    desc: '셀 탐색용 동기 신호. 중앙 6 RB, 심볼 5·6에 놓입니다.',
  }),
  Object.freeze({
    id: 'interference', name: '간섭', role: '셀 간 간섭',
    color: '#ff7b7b', dark: '#6b2222',
    desc: '이웃 셀에서 들어와 우리 자원을 오염시키는 간섭입니다.',
  }),
]);

export const ERASE_ID = 'erase';
export const MODULATIONS = Object.freeze(['QPSK', '16QAM', '64QAM']);

const CHANNEL_MAP = new Map(CHANNELS.map((c, i) => [c.id, c]));
const CHANNEL_CODE = new Map(CHANNELS.map((c, i) => [c.id, i + 1]));

export function getChannel(id) {
  return CHANNEL_MAP.get(id) || null;
}

export function channelCode(id) {
  if (id === ERASE_ID) return 0;
  const code = CHANNEL_CODE.get(id);
  if (code === undefined) throw new Error(`알 수 없는 채널입니다: ${id}`);
  return code;
}

export function channelIdFromCode(code) {
  return code >= 1 && code <= CHANNELS.length ? CHANNELS[code - 1].id : null;
}

export function cellIndex(subframe, symbol, rb) {
  if (
    !Number.isInteger(subframe) || subframe < 0 || subframe >= NUM_SUBFRAMES ||
    !Number.isInteger(symbol) || symbol < 0 || symbol >= SYMBOLS_PER_SUBFRAME ||
    !Number.isInteger(rb) || rb < 0 || rb >= NUM_RBS
  ) {
    throw new RangeError('격자 좌표가 범위를 벗어났습니다.');
  }
  return (subframe * SYMBOLS_PER_SUBFRAME + symbol) * NUM_RBS + rb;
}

export function createEmptyGrid() {
  return new Uint8Array(TOTAL_CELLS);
}

export function channelIdAt(grid, subframe, symbol, rb) {
  if (
    subframe < 0 || subframe >= NUM_SUBFRAMES ||
    symbol < 0 || symbol >= SYMBOLS_PER_SUBFRAME ||
    rb < 0 || rb >= NUM_RBS
  ) return null;
  return channelIdFromCode(grid[cellIndex(subframe, symbol, rb)]);
}

// 사각형 영역을 한 채널로 칠한 새 격자를 돌려준다. 범위 밖은 잘라낸다.
export function paintRect(grid, subframe, symbolA, symbolB, rbA, rbB, channelId) {
  const code = channelCode(channelId);
  const next = new Uint8Array(grid);
  if (subframe < 0 || subframe >= NUM_SUBFRAMES || !Number.isInteger(subframe)) return next;
  const sym0 = Math.max(0, Math.min(symbolA, symbolB));
  const sym1 = Math.min(SYMBOLS_PER_SUBFRAME - 1, Math.max(symbolA, symbolB));
  const rb0 = Math.max(0, Math.min(rbA, rbB));
  const rb1 = Math.min(NUM_RBS - 1, Math.max(rbA, rbB));
  for (let sym = sym0; sym <= sym1; sym++) {
    for (let rb = rb0; rb <= rb1; rb++) {
      next[cellIndex(subframe, sym, rb)] = code;
    }
  }
  return next;
}

export function setCell(grid, subframe, symbol, rb, channelId) {
  return paintRect(grid, subframe, symbol, symbol, rb, rb, channelId);
}

export function gridStats(grid, subframe = null) {
  const subframes = subframe === null
    ? Array.from({ length: NUM_SUBFRAMES }, (_, i) => i)
    : [subframe];
  const byChannel = {};
  for (const ch of CHANNELS) byChannel[ch.id] = { cells: 0, re: 0 };
  let cells = 0;
  for (const sf of subframes) {
    if (sf < 0 || sf >= NUM_SUBFRAMES) continue;
    for (let sym = 0; sym < SYMBOLS_PER_SUBFRAME; sym++) {
      for (let rb = 0; rb < NUM_RBS; rb++) {
        const id = channelIdFromCode(grid[cellIndex(sf, sym, rb)]);
        if (!id) continue;
        cells++;
        byChannel[id].cells++;
        byChannel[id].re += RE_PER_CELL;
      }
    }
  }
  const totalCells = subframes.length * SYMBOLS_PER_SUBFRAME * NUM_RBS;
  const totalRE = totalCells * RE_PER_CELL;
  const allocatedRE = cells * RE_PER_CELL;
  return {
    totalCells,
    allocatedCells: cells,
    totalRE,
    allocatedRE,
    freeRE: totalRE - allocatedRE,
    utilization: totalRE === 0 ? 0 : allocatedRE / totalRE,
    byChannel,
  };
}

export const PRESETS = Object.freeze([
  Object.freeze({
    id: 'pbch', name: 'PBCH', title: 'PBCH · 동기 블록',
    desc: '서브프레임 0 중앙 6 RB에 PSS/SSS(심볼 5·6)와 PBCH(심볼 7~10)를 놓고, 서브프레임 5에는 동기 신호만 둡니다.',
    modulation: 'QPSK', focusSymbol: 7,
  }),
  Object.freeze({
    id: 'pdcch', name: 'PDCCH', title: 'PDCCH · 제어 영역',
    desc: '모든 서브프레임의 앞 3개 심볼을 PDCCH로 채웁니다. 데이터를 넣을 빈자리가 남습니다.',
    modulation: 'QPSK', focusSymbol: 0,
  }),
  Object.freeze({
    id: 'pdsch', name: 'PDSCH', title: 'PDSCH · 가득 찬 프레임',
    desc: '모든 서브프레임에서 앞 2개 심볼은 PDCCH, 나머지 12개 심볼은 PDSCH로 채운 100% 활용 예시입니다.',
    modulation: '16QAM', focusSymbol: 4,
  }),
  Object.freeze({
    id: 'cell-edge', name: '셀 경계', title: '셀 경계 · 간섭이 있는 프레임',
    desc: '앞 3개 심볼은 PDCCH, 가장자리 6 RB에만 PDSCH를 두고, 가운데 19 RB는 이웃 셀 간섭으로 표시합니다.',
    modulation: 'QPSK', focusSymbol: 5,
  }),
]);

export function fillRectInPlace(grid, subframe, sym0, sym1, rb0, rb1, channelId) {
  const code = channelCode(channelId);
  for (let sym = sym0; sym <= sym1; sym++) {
    for (let rb = rb0; rb <= rb1; rb++) {
      grid[cellIndex(subframe, sym, rb)] = code;
    }
  }
  return grid;
}

export function buildPreset(id) {
  const preset = PRESETS.find((p) => p.id === id);
  if (!preset) throw new Error(`알 수 없는 프리셋입니다: ${id}`);
  const grid = createEmptyGrid();
  if (id === 'pbch') {
    for (const sf of [0, 5]) {
      fillRectInPlace(grid, sf, 5, 6, 10, 15, 'sync');
      if (sf === 0) fillRectInPlace(grid, sf, 7, 10, 10, 15, 'pbch');
    }
  } else if (id === 'pdcch') {
    for (let sf = 0; sf < NUM_SUBFRAMES; sf++) {
      fillRectInPlace(grid, sf, 0, 2, 0, NUM_RBS - 1, 'pdcch');
    }
  } else if (id === 'pdsch') {
    for (let sf = 0; sf < NUM_SUBFRAMES; sf++) {
      fillRectInPlace(grid, sf, 0, 1, 0, NUM_RBS - 1, 'pdcch');
      fillRectInPlace(grid, sf, 2, SYMBOLS_PER_SUBFRAME - 1, 0, NUM_RBS - 1, 'pdsch');
    }
  } else if (id === 'cell-edge') {
    for (let sf = 0; sf < NUM_SUBFRAMES; sf++) {
      fillRectInPlace(grid, sf, 0, 2, 0, NUM_RBS - 1, 'pdcch');
      fillRectInPlace(grid, sf, 3, SYMBOLS_PER_SUBFRAME - 1, 0, 2, 'pdsch');
      fillRectInPlace(grid, sf, 3, SYMBOLS_PER_SUBFRAME - 1, 22, 24, 'pdsch');
      fillRectInPlace(grid, sf, 3, SYMBOLS_PER_SUBFRAME - 1, 3, 21, 'interference');
    }
  }
  return { grid, modulation: preset.modulation, presetId: id, focusSymbol: preset.focusSymbol };
}

export function encodeGrid(grid) {
  if (!(grid instanceof Uint8Array) || grid.length !== TOTAL_CELLS) {
    throw new Error('그리드 크기가 올바르지 않습니다.');
  }
  return Array.from(grid).join('');
}

export function decodeGrid(text) {
  if (typeof text !== 'string' || text.length !== TOTAL_CELLS || !/^[0-5]+$/.test(text)) {
    throw new Error('저장된 그리드 데이터가 올바르지 않습니다.');
  }
  const grid = new Uint8Array(TOTAL_CELLS);
  for (let i = 0; i < TOTAL_CELLS; i++) grid[i] = text.charCodeAt(i) - 48;
  return grid;
}

export const SAVE_STORAGE_KEY = 'lte-frame-lab.saves.v1';
export const MAX_SAVES = 20;
export const MAX_NAME_LENGTH = 24;

export function validateSaveName(name) {
  const normalized = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (!normalized) return { ok: false, name: '', error: '저장 이름을 입력해 주세요.' };
  if ([...normalized].length > MAX_NAME_LENGTH) {
    return { ok: false, name: normalized, error: `이름은 ${MAX_NAME_LENGTH}자 이하로 입력해 주세요.` };
  }
  return { ok: true, name: normalized, error: '' };
}

export function createSaveEntry({ name, grid, modulation, now, id }) {
  const checked = validateSaveName(name);
  if (!checked.ok) throw new Error(checked.error);
  if (!MODULATIONS.includes(modulation)) throw new Error('지원하지 않는 변조 방식입니다.');
  let gridText;
  if (typeof grid === 'string') {
    decodeGrid(grid);
    gridText = grid;
  } else {
    gridText = encodeGrid(grid);
  }
  const stamp = Number.isFinite(now) ? now : Date.now();
  return {
    id: typeof id === 'string' && id ? id : `s${stamp.toString(36)}`,
    name: checked.name,
    grid: gridText,
    modulation,
    savedAt: stamp,
  };
}

export function parseSaves(raw) {
  try {
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    const out = [];
    for (const item of data) {
      if (!item || typeof item !== 'object') continue;
      const name = validateSaveName(item.name);
      if (!name.ok) continue;
      if (!MODULATIONS.includes(item.modulation)) continue;
      if (typeof item.savedAt !== 'number' || !Number.isFinite(item.savedAt)) continue;
      if (typeof item.grid !== 'string' || item.grid.length !== TOTAL_CELLS || !/^[0-5]+$/.test(item.grid)) continue;
      out.push({
        id: typeof item.id === 'string' && item.id ? item.id : `s${item.savedAt.toString(36)}`,
        name: name.name,
        grid: item.grid,
        modulation: item.modulation,
        savedAt: item.savedAt,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function upsertSave(saves, entry, limit = MAX_SAVES) {
  const rest = saves.filter((item) => item.name !== entry.name);
  return [entry, ...rest].slice(0, limit);
}

export function removeSave(saves, id) {
  return saves.filter((item) => item.id !== id);
}

export function formatCount(value) {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function formatPercent(fraction, digits = 1) {
  const pct = Math.max(0, Math.min(1, fraction)) * 100;
  return `${pct.toFixed(digits)}%`;
}
