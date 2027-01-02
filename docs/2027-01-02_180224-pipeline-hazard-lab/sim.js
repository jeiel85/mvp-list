import { simulateInOrder } from "./logic.js";
import { simulateOoO } from "./ooo.js";

export function simulateProgram(instructions, config = {}) {
  if (config.mode === "ooo") return simulateOoO(instructions, config);
  return simulateInOrder(instructions, {
    forwarding: config.forwarding !== false,
    stalls: config.stalls !== false,
  });
}
