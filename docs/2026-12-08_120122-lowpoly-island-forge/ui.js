import { THEMES } from "./logic.js";

export function buildThemeButtons(grid) {
  for (const theme of Object.values(THEMES)) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "theme-btn";
    button.dataset.theme = theme.id;
    button.setAttribute("aria-pressed", "false");
    const swatch = document.createElement("span");
    swatch.className = `swatch swatch-${theme.id}`;
    swatch.setAttribute("aria-hidden", "true");
    const label = document.createElement("span");
    label.textContent = theme.name;
    button.append(swatch, label);
    grid.append(button);
  }
}

export function showSeedError(errorEl, input, message) {
  errorEl.textContent = message;
  errorEl.hidden = false;
  input.setAttribute("aria-invalid", "true");
}

export function clearSeedError(errorEl, input) {
  errorEl.hidden = true;
  errorEl.textContent = "";
  input.removeAttribute("aria-invalid");
}

export function formatSavedAt(timestamp) {
  return new Date(timestamp).toLocaleString("ko-KR", {
    month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
  });
}
