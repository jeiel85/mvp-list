import {
  TOKENS,
  BRAND_PRESETS,
  STORAGE_KEY,
  MAX_SAVED,
  validateHex,
  generatePalette,
  applyOverrides,
  tokenContrasts,
  pairsForToken,
  exportCSS,
  exportJSON,
  parseSavedPalettes,
  simulateColorblind,
  hslToHex,
} from "./logic.js";

const $ = (id) => document.getElementById(id);

const state = {
  brand: "#4f46e5",
  theme: "light",
  base: generatePalette("#4f46e5"),
  overrides: { light: {}, dark: {} },
  view: null,
  saved: [],
  nudgeToken: "text",
  nudgeDelta: 0,
};

const MODE_LABEL = { light: "라이트 모드", dark: "다크 모드" };

function recompute() {
  state.view = applyOverrides(state.base, state.overrides);
}

function tokens() {
  return state.view[state.theme];
}

function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("is-on");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove("is-on"), 2400);
}

function showError(el, message) {
  el.textContent = message || "";
  el.hidden = !message;
}

function renderPresets() {
  const list = $("preset-list");
  list.replaceChildren();
  for (const preset of BRAND_PRESETS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "preset";
    b.dataset.preset = preset.value;
    b.setAttribute("aria-label", `${preset.name} 색 적용 (${preset.value})`);
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.style.background = preset.value;
    dot.setAttribute("aria-hidden", "true");
    b.append(dot, document.createTextNode(preset.name));
    list.append(b);
  }
}

function renderThemeButtons() {
  document.querySelectorAll("[data-theme-btn]").forEach((btn) => {
    const on = btn.dataset.themeBtn === state.theme;
    btn.setAttribute("aria-pressed", String(on));
    btn.classList.toggle("is-on", on);
  });
}

function renderPreview() {
  const t = tokens();
  const view = $("preview");
  const map = {
    bg: t.background,
    surface: t.surface,
    raised: t.surfaceRaised,
    text: t.text,
    muted: t.textMuted,
    border: t.border,
    primary: t.primary,
    "on-primary": t.onPrimary,
    success: t.success,
    warning: t.warning,
    danger: t.danger,
    focus: t.focus,
  };
  for (const [key, value] of Object.entries(map)) {
    view.style.setProperty(`--p-${key}`, value);
  }
  $("preview-kicker").textContent = MODE_LABEL[state.theme];
  const ratio = tokenContrasts(t).find(
    (p) => p.fg === "text" && p.bg === "background",
  );
  if (ratio) {
    $("preview-note").textContent =
      `본문 / 배경 대비 ${ratio.ratio.toFixed(2)}:1 · ${ratio.grade}`;
  }
}

function renderContrast() {
  const t = tokens();
  const list = $("contrast-list");
  list.innerHTML = tokenContrasts(t)
    .map(
      (p) => `
      <div class="contrast-row">
        <span class="pair-swatch" aria-hidden="true">
          <i style="background:${t[p.fg]}"></i><i style="background:${t[p.bg]}"></i>
        </span>
        <div class="contrast-label">${p.label}<small>${p.ratio.toFixed(2)}:1</small></div>
        <span class="badge ${p.level}">${p.grade}</span>
      </div>`,
    )
    .join("");
}

function renderTokens() {
  const t = tokens();
  $("token-list").innerHTML = TOKENS.map(
    (token) => `
    <div class="token-row">
      <span class="swatch" style="background:${t[token.key]}" aria-hidden="true"></span>
      <div class="token-meta">
        <strong>${token.label}</strong>
        <code>--color-${token.key}</code>
      </div>
      <code class="token-hex">${t[token.key]}</code>
      <button type="button" class="btn tiny" data-action="copy-token"
        data-token="${token.key}"
        aria-label="${token.label} 색상 ${t[token.key]} 복사">복사</button>
    </div>`,
  ).join("");
}

function renderNudge() {
  const t = tokens();
  const token = TOKENS.find((item) => item.key === state.nudgeToken) || TOKENS[0];
  state.nudgeToken = token.key;
  $("nudge-token").value = token.key;
  $("nudge-range").value = String(state.nudgeDelta);
  $("nudge-value").textContent =
    state.nudgeDelta === 0
      ? "0"
      : state.nudgeDelta > 0
        ? `+${state.nudgeDelta}`
        : String(state.nudgeDelta);

  const pairs = pairsForToken(token.key, t);
  if (!pairs.length) {
    $("nudge-contrast").innerHTML =
      `<p class="help">이 토큰은 대비 기준 조합이 없는 장식 색입니다. 밝기만 조절됩니다.</p>`;
    return;
  }
  $("nudge-contrast").innerHTML = pairs
    .map(
      (p) => `
      <div class="nudge-row">
        <span>${p.label} · ${p.ratio.toFixed(2)}:1</span>
        <span class="badge ${p.level}">${p.grade}</span>
      </div>`,
    )
    .join("");
}

function renderAll() {
  recompute();
  renderThemeButtons();
  renderPreview();
  renderContrast();
  renderTokens();
  renderNudge();
  drawCvd();
}

const CVD_ROWS = [
  ["none", "정상 시야"],
  ["protanopia", "적록색약 (적)"],
  ["deuteranopia", "적록색약 (녹)"],
  ["tritanopia", "청황색약"],
];
const CVD_KEYS = [
  "background", "surface", "text", "primary", "onPrimary",
  "success", "warning", "danger", "border", "focus",
];

function drawCvd() {
  const canvas = $("cvd-canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "#f8f7f2";
  ctx.fillRect(0, 0, W, H);
  const left = 112;
  const top = 16;
  const rowH = (H - top * 2) / CVD_ROWS.length;
  const sw = (W - left - 14) / CVD_KEYS.length;
  const t = tokens();

  CVD_ROWS.forEach(([type, label], row) => {
    const y = top + row * rowH;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#1c2430";
    ctx.font = "700 14px sans-serif";
    ctx.fillText(label, 10, y + rowH / 2 - 7);
    ctx.fillStyle = "#6b7280";
    ctx.font = "11px sans-serif";
    ctx.fillText(type === "none" ? "원본" : "시뮬레이션", 10, y + rowH / 2 + 12);
    CVD_KEYS.forEach((key, i) => {
      const x = left + i * sw;
      ctx.fillStyle = simulateColorblind(t[key], type);
      ctx.fillRect(x + 2, y + 6, sw - 5, rowH - 12);
      ctx.strokeStyle = "rgba(28,36,48,0.14)";
      ctx.strokeRect(x + 2.5, y + 6.5, sw - 6, rowH - 13);
    });
  });
}

function downloadSummary() {
  const name = ($("palette-name").value.trim() || "나의 팔레트").slice(0, 40);
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");
  const light = state.view.light;
  const dark = state.view.dark;
  const keys = TOKENS.map((t) => t.key);

  ctx.fillStyle = light.background;
  ctx.fillRect(0, 0, 1200, 630);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = light.textMuted;
  ctx.font = "700 22px sans-serif";
  ctx.fillText("대비 팔레트 공방", 64, 70);
  ctx.fillStyle = light.text;
  ctx.font = "800 54px sans-serif";
  ctx.fillText(name, 64, 142);
  ctx.fillStyle = light.primary;
  ctx.fillRect(64, 172, 150, 42);
  ctx.fillStyle = light.onPrimary;
  ctx.font = "700 20px sans-serif";
  ctx.fillText(state.brand, 82, 200);

  [
    ["라이트", light],
    ["다크", dark],
  ].forEach(([label, mode], row) => {
    const y = 286 + row * 148;
    ctx.fillStyle = light.text;
    ctx.font = "700 20px sans-serif";
    ctx.fillText(label, 64, y);
    keys.forEach((key, i) => {
      const x = 146 + i * 84;
      ctx.fillStyle = mode[key];
      ctx.fillRect(x, y - 28, 72, 72);
      ctx.strokeStyle = "rgba(0,0,0,0.14)";
      ctx.strokeRect(x + 0.5, y - 27.5, 71, 71);
      ctx.fillStyle = light.textMuted;
      ctx.font = "10px sans-serif";
      ctx.fillText(key.slice(0, 12), x, y + 60);
    });
  });

  const ratio = tokenContrasts(light).find(
    (p) => p.fg === "text" && p.bg === "background",
  );
  ctx.fillStyle = light.textMuted;
  ctx.font = "16px sans-serif";
  ctx.fillText(
    `본문 대비 ${ratio ? ratio.ratio.toFixed(2) + ":1 " + ratio.grade : "-"} · ` +
      new Date().toLocaleDateString("ko-KR"),
    64,
    588,
  );

  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/png");
  link.download = "contrast-palette-summary.png";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function legacyCopy(text) {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "-1000px";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand("copy");
  area.remove();
  if (!ok) throw new Error("copy failed");
}

async function copyText(text, okMessage) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      toast(okMessage);
      return;
    }
  } catch {
    // Permission denied: try the classic path below.
  }
  try {
    legacyCopy(text);
    toast(okMessage);
  } catch {
    toast("복사하지 못했습니다. 값을 직접 선택해 주세요.");
  }
}

function loadSaved() {
  try {
    state.saved = parseSavedPalettes(localStorage.getItem(STORAGE_KEY));
  } catch {
    state.saved = [];
  }
}

function persistSaved() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.saved));
    return true;
  } catch {
    return false;
  }
}

function formatDate(iso) {
  const date = new Date(iso);
  if (!iso || Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("ko-KR", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function renderSaved() {
  const list = $("saved-list");
  list.replaceChildren();
  if (!state.saved.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent =
      "아직 저장한 팔레트가 없습니다. 이름을 붙여 저장하면 여기서 다시 불러올 수 있습니다.";
    list.append(empty);
    return;
  }
  for (const item of state.saved) {
    const row = document.createElement("div");
    row.className = "saved-item";

    const info = document.createElement("div");
    info.className = "saved-info";
    const swatches = document.createElement("span");
    swatches.className = "saved-swatches";
    swatches.setAttribute("aria-hidden", "true");
    for (const mode of ["light", "dark"]) {
      for (const key of ["background", "primary", "text"]) {
        const dot = document.createElement("i");
        dot.style.background = item[mode][key];
        swatches.append(dot);
      }
    }
    const meta = document.createElement("span");
    const name = document.createElement("span");
    name.className = "saved-name";
    name.textContent = item.name;
    const date = document.createElement("span");
    date.className = "saved-date";
    date.textContent = formatDate(item.createdAt);
    meta.append(name, date);
    info.append(swatches, meta);

    const actions = document.createElement("div");
    actions.className = "saved-actions";
    const load = document.createElement("button");
    load.type = "button";
    load.className = "btn tiny";
    load.textContent = "불러오기";
    load.dataset.action = "load-saved";
    load.dataset.id = item.id;
    load.setAttribute("aria-label", `${item.name} 팔레트 불러오기`);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn tiny";
    remove.textContent = "삭제";
    remove.dataset.action = "delete-saved";
    remove.dataset.id = item.id;
    remove.setAttribute("aria-label", `${item.name} 팔레트 삭제`);
    actions.append(load, remove);
    row.append(info, actions);
    list.append(row);
  }
}

function applyBrand(raw, options = {}) {
  const check = validateHex(raw);
  if (!check.ok) {
    showError($("brand-error"), check.error);
    $("brand-input").setAttribute("aria-invalid", "true");
    return false;
  }
  showError($("brand-error"), "");
  $("brand-input").removeAttribute("aria-invalid");
  state.brand = check.value;
  state.base = generatePalette(check.value);
  state.overrides = { light: {}, dark: {} };
  state.nudgeDelta = 0;
  $("brand-input").value = check.value;
  $("brand-picker").value = check.value;
  renderAll();
  if (!options.quiet) toast(`${check.value} 색으로 팔레트를 만들었습니다.`);
  return true;
}

function setTheme(mode) {
  if (!["light", "dark"].includes(mode) || state.theme === mode) return;
  state.theme = mode;
  state.nudgeDelta = state.overrides[mode][state.nudgeToken] || 0;
  renderAll();
}

function saveCurrent() {
  const nameEl = $("palette-name");
  const name = nameEl.value.trim();
  if (!name) {
    showError($("save-error"), "팔레트 이름을 입력해 주세요.");
    nameEl.focus();
    return;
  }
  showError($("save-error"), "");
  recompute();
  const item = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: name.slice(0, 40),
    brand: state.brand,
    createdAt: new Date().toISOString(),
    light: { ...state.view.light },
    dark: { ...state.view.dark },
  };
  const previous = state.saved;
  state.saved = [item, ...previous].slice(0, MAX_SAVED);
  if (!persistSaved()) {
    state.saved = previous;
    showError(
      $("save-error"),
      "브라우저 저장 공간을 쓸 수 없습니다. 시크릿 모드인지 확인해 주세요.",
    );
    return;
  }
  $("save-status").textContent = `'${item.name}' 팔레트를 저장했습니다.`;
  nameEl.value = "";
  renderSaved();
  toast("팔레트를 저장했습니다.");
}

function loadPalette(id) {
  const item = state.saved.find((entry) => entry.id === id);
  if (!item) return;
  state.brand = item.brand;
  state.base = {
    light: { ...item.light },
    dark: { ...item.dark },
  };
  state.overrides = { light: {}, dark: {} };
  state.nudgeDelta = 0;
  $("brand-input").value = item.brand;
  $("brand-picker").value = item.brand;
  showError($("brand-error"), "");
  renderAll();
  toast(`'${item.name}' 팔레트를 불러왔습니다.`);
}

function deletePalette(id) {
  const item = state.saved.find((entry) => entry.id === id);
  if (!item) return;
  const previous = state.saved;
  state.saved = state.saved.filter((entry) => entry.id !== id);
  if (!persistSaved()) {
    state.saved = previous;
    toast("삭제를 저장하지 못했습니다.");
    return;
  }
  renderSaved();
  toast(`'${item.name}' 팔레트를 삭제했습니다.`);
}

document.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const themeBtn = event.target.closest("[data-theme-btn]");
  if (themeBtn) {
    setTheme(themeBtn.dataset.themeBtn);
    return;
  }
  const preset = event.target.closest("[data-preset]");
  if (preset) {
    applyBrand(preset.dataset.preset);
    return;
  }
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const action = button.dataset.action;

  if (action === "random-brand") {
    applyBrand(hslToHex(Math.random() * 360, 58 + Math.random() * 24, 36 + Math.random() * 12));
  } else if (action === "reset-nudge") {
    delete state.overrides[state.theme][state.nudgeToken];
    state.nudgeDelta = 0;
    renderAll();
    toast("이 토큰을 원래 색으로 되돌렸습니다.");
  } else if (action === "copy-token") {
    const key = button.dataset.token;
    const value = state.view[state.theme][key];
    if (value) copyText(`--color-${key}: ${value};`, `--color-${key} 복사됨`);
  } else if (action === "copy-css") {
    recompute();
    copyText(exportCSS(state.view, $("palette-name").value.trim() || "나의 팔레트"), "CSS를 복사했습니다.");
  } else if (action === "copy-json") {
    recompute();
    copyText(exportJSON(state.view, $("palette-name").value.trim() || "나의 팔레트"), "JSON을 복사했습니다.");
  } else if (action === "save-png") {
    try {
      downloadSummary();
      $("export-status").textContent = "요약 PNG를 저장했습니다.";
      toast("요약 PNG를 저장했습니다.");
    } catch {
      $("export-status").textContent = "이미지를 만들지 못했습니다.";
    }
  } else if (action === "load-saved") {
    loadPalette(button.dataset.id);
  } else if (action === "delete-saved") {
    deletePalette(button.dataset.id);
  }
});

$("brand-form").addEventListener("submit", (event) => {
  event.preventDefault();
  applyBrand($("brand-input").value);
});

$("save-form").addEventListener("submit", (event) => {
  event.preventDefault();
  saveCurrent();
});

$("brand-picker").addEventListener("input", (event) => {
  applyBrand(event.target.value, { quiet: true });
});
$("brand-picker").addEventListener("change", (event) => {
  applyBrand(event.target.value);
});

$("nudge-token").addEventListener("change", (event) => {
  state.nudgeToken = event.target.value;
  state.nudgeDelta = state.overrides[state.theme][state.nudgeToken] || 0;
  renderNudge();
});

$("nudge-range").addEventListener("input", (event) => {
  const delta = Number(event.target.value);
  state.nudgeDelta = Number.isFinite(delta) ? delta : 0;
  if (state.nudgeDelta === 0) {
    delete state.overrides[state.theme][state.nudgeToken];
  } else {
    state.overrides[state.theme][state.nudgeToken] = state.nudgeDelta;
  }
  renderAll();
});

function init() {
  loadSaved();
  renderPresets();
  renderSaved();
  const select = $("nudge-token");
  for (const token of TOKENS) {
    const option = document.createElement("option");
    option.value = token.key;
    option.textContent = `${token.label} (--color-${token.key})`;
    select.append(option);
  }
  select.value = state.nudgeToken;
  $("brand-input").value = state.brand;
  $("brand-picker").value = state.brand;
  renderAll();
}

init();
