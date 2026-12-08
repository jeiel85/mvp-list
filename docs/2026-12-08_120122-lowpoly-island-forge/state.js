import { GRID, generateHeights } from "./logic.js";

export const DEFAULT_ANGLE = -0.62;
const ADJ = ["고요한", "푸른", "반짝이는", "잠든", "작은", "먼", "노을빛", "이끼 낀", "바람 부는", "구름 위"];
const NOUN = ["여우", "고래", "등대", "화산", "항구", "숲", "모래언덕", "조약돌", "별", "해초"];

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

export function randomSeed() {
  return `${pick(ADJ)} ${pick(NOUN)}`;
}

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function createState() {
  return {
    seed: "",
    size: 0.72,
    water: 0.38,
    roughness: 0.5,
    theme: "jungle",
    angle: DEFAULT_ANGLE,
    zoom: 1,
    heights: null,
    history: [],
    hoverIndex: -1,
    cursorIndex: Math.floor((GRID * GRID) / 2),
    showCursor: false,
    tool: "raise",
    savedAt: null,
  };
}

export function generateForState(state) {
  state.heights = generateHeights(state.seed, {
    size: state.size,
    roughness: state.roughness,
  });
  state.hoverIndex = -1;
  state.cursorIndex = Math.floor((GRID * GRID) / 2);
}

export function applyWorldToState(state, world) {
  state.seed = world.seed;
  state.size = world.size;
  state.water = world.water;
  state.roughness = world.roughness;
  state.theme = world.theme;
  state.angle = wrapAngle(world.angle);
  state.zoom = world.zoom;
  state.heights = world.heights.slice();
  state.savedAt = world.savedAt;
  state.history = [];
  state.hoverIndex = -1;
  state.cursorIndex = Math.floor((GRID * GRID) / 2);
}

export function pushHistory(state) {
  state.history.push(state.heights.slice());
  if (state.history.length > 24) state.history.shift();
}

export function undoHistory(state) {
  if (!state.history.length) return false;
  state.heights = state.history.pop();
  return true;
}
