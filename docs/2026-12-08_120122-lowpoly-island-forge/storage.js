import { parseWorld, serializeWorld } from "./logic.js";

export const STORAGE_KEY = "lowpoly-world-forge:v1";

export function loadSavedWorld() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { world: null, corrupt: false, blocked: false };
    const world = parseWorld(raw);
    if (!world) {
      localStorage.removeItem(STORAGE_KEY);
      return { world: null, corrupt: true, blocked: false };
    }
    return { world, corrupt: false, blocked: false };
  } catch {
    return { world: null, corrupt: false, blocked: true };
  }
}

export function storeWorld(world, savedAt) {
  try {
    localStorage.setItem(STORAGE_KEY, serializeWorld(world, savedAt));
    return true;
  } catch {
    return false;
  }
}
