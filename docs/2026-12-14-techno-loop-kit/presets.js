import { LANES, NOTE_OPTIONS, createEmptyKit } from "./logic.js";

function row(text) {
  const clean = text.replace(/\s/g, "");
  if (clean.length !== 16 || /[^x.]/.test(clean)) {
    throw new Error(`패턴 행은 x와 .로 된 16글자여야 합니다: ${text}`);
  }
  return [...clean].map((char) => char === "x");
}

function buildSteps(base, overrides = {}) {
  return Array.from({ length: 8 }, (_, bar) => row(overrides[bar] ?? base));
}

function makeKit({ name, bpm, rows, bassNotes, overrides = {}, volumes = {} }) {
  const kit = createEmptyKit();
  kit.name = name;
  kit.bpm = bpm;
  for (const lane of LANES) {
    kit.lanes[lane].steps = buildSteps(rows[lane], overrides[lane] ?? {});
    if (typeof volumes[lane] === "number") {
      kit.lanes[lane].volume = volumes[lane];
    }
  }
  kit.bassNotes = bassNotes.map((note) => (NOTE_OPTIONS.includes(note) ? note : 28));
  return kit;
}

const volumes = { kick: 0.92, snare: 0.5, hat: 0.38, bass: 0.62 };

export const PRESETS = [
  {
    id: "berlin-dawn",
    name: "베를린 새벽",
    hint: "단단한 4박 킥과 오프비트 햇",
    kit: makeKit({
      name: "베를린 새벽",
      bpm: 134,
      rows: {
        kick: "x...x...x...x...",
        snare: "....x.......x...",
        hat: "..x...x...x...x.",
        bass: "x..x..x...x..x..",
      },
      bassNotes: [28, 28, 31, 28, 33, 31, 28, 28],
      overrides: {
        hat: {
          3: "..x.x.x.x.x.x.x.",
          7: "..x.x.x.x.x.x.x.",
        },
        snare: { 7: "....x.......x.xx" },
        kick: { 7: "x...x...x...x..x" },
      },
      volumes,
    }),
  },
  {
    id: "detroit-drive",
    name: "디트로이트 드라이브",
    hint: "느슨한 스네어와 굴러가는 베이스",
    kit: makeKit({
      name: "디트로이트 드라이브",
      bpm: 124,
      rows: {
        kick: "x...x...x...x...",
        snare: "....x.......x..x",
        hat: ".x.x.x.x.x.x.x.x",
        bass: "x.....x.x.....x.",
      },
      bassNotes: [28, 31, 28, 33, 28, 31, 36, 33],
      overrides: {
        snare: { 4: "....x..x....x..." },
        hat: { 6: ".x.x.x.x.x.x.xxx" },
      },
      volumes: { kick: 0.9, snare: 0.56, hat: 0.32, bass: 0.66 },
    }),
  },
  {
    id: "hard-groove",
    name: "하드 그루브",
    hint: "빠른 BPM, 오프비트 베이스",
    kit: makeKit({
      name: "하드 그루브",
      bpm: 146,
      rows: {
        kick: "x...x...x...x...",
        snare: "....x.......x...",
        hat: "x.x.x.x.x.x.x.x.",
        bass: "..x...x...x...x.",
      },
      bassNotes: [28, 28, 28, 31, 28, 28, 33, 31],
      overrides: {
        hat: { 7: "x.x.x.x.x.x.xxxx" },
        kick: { 3: "x...x...x...x..x", 7: "x...x...x...x..x" },
      },
      volumes: { kick: 0.95, snare: 0.5, hat: 0.34, bass: 0.58 },
    }),
  },
  {
    id: "minimal-click",
    name: "미니멀 클릭",
    hint: "여백이 많은 미니멀 루프",
    kit: makeKit({
      name: "미니멀 클릭",
      bpm: 120,
      rows: {
        kick: "x...x...x...x...",
        snare: "........x.......",
        hat: "..x...x...x...x.",
        bass: "x...x...x...x...",
      },
      bassNotes: [28, 28, 28, 28, 31, 31, 28, 28],
      overrides: {
        hat: { 5: "..x...x...x.x.x." },
        kick: { 6: "x...x...x.....x." },
      },
      volumes: { kick: 0.88, snare: 0.44, hat: 0.36, bass: 0.54 },
    }),
  },
];

export function getPreset(id) {
  return PRESETS.find((preset) => preset.id === id) ?? null;
}
