// DOM rendering for cards, presets and small status lines.

import { formatBytes, formatByMime, parseMaxWidth, parseTargetKb, savingsPercent } from "./logic.mjs";

const STATUS_LABELS = {
  queued: "대기 중",
  working: "압축 준비 중…",
  done: "완료",
  warn: "목표보다 커요",
  error: "확인 필요",
};

const CARD_HTML = `
  <div class="previews">
    <figure class="thumb">
      <img class="before" alt="" decoding="async">
      <figcaption>원본</figcaption>
    </figure>
    <figure class="thumb">
      <img class="after" alt="압축 결과 미리보기" decoding="async" hidden>
      <span class="no-img after-placeholder">결과 대기</span>
      <figcaption>결과</figcaption>
    </figure>
  </div>
  <div class="card-body">
    <div class="card-head">
      <p class="fname"></p>
      <button type="button" class="icon-btn remove" aria-label="목록에서 빼기">✕</button>
    </div>
    <p class="meta"></p>
    <div class="target-row">
      <label class="field"><span>목표 KB</span><input class="card-target" type="number" inputmode="decimal" min="1" max="20000" step="1"></label>
      <label class="field"><span>최대 가로 (px)</span><input class="card-width" type="number" inputmode="numeric" min="40" max="8000" step="10" placeholder="원본"></label>
      <button type="button" class="btn btn-soft recompress">다시 압축</button>
    </div>
    <p class="item-status" aria-live="polite"></p>
    <p class="item-result"></p>
    <div class="card-actions"><button type="button" class="btn btn-strong download" disabled>내려받기</button></div>
  </div>`;

export function createCard(item, handlers) {
  const li = document.createElement("li");
  li.className = "card";
  li.innerHTML = CARD_HTML;

  const name = li.querySelector(".fname");
  name.textContent = item.file.name;
  name.title = item.file.name;
  const before = li.querySelector(".before");
  before.src = item.originalUrl;
  before.alt = `${item.file.name} 원본 미리보기`;
  li.querySelector(".card-target").value = item.targetKb;
  li.querySelector(".card-width").value = item.maxWidth ?? "";
  li.querySelector(".remove").setAttribute("aria-label", `${item.file.name} 목록에서 빼기`);

  li.querySelector(".remove").addEventListener("click", () => handlers.onRemove(item));
  li.querySelector(".recompress").addEventListener("click", () => handlers.onRecompress(item));
  li.querySelector(".download").addEventListener("click", () => handlers.onDownload(item));
  for (const input of li.querySelectorAll(".card-target, .card-width")) {
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        handlers.onRecompress(item);
      }
    });
  }
  item.el = li;
  updateCard(item);
  return li;
}

export function updateCard(item) {
  const el = item.el;
  if (!el) return;

  const dims = item.originalWidth ? `${item.originalWidth}×${item.originalHeight}` : "크기 확인 중";
  el.querySelector(".meta").textContent = `원본 ${dims} · ${formatBytes(item.originalBytes)}`;

  const status = el.querySelector(".item-status");
  status.textContent = item.message || STATUS_LABELS[item.status] || "대기 중";
  status.className = `item-status ${item.status}`;

  const resultEl = el.querySelector(".item-result");
  resultEl.replaceChildren();
  if (item.result) {
    const r = item.result;
    const saved = savingsPercent(item.originalBytes, r.blob.size);
    const savedText = saved >= 0 ? `${saved}% 절약` : `${Math.abs(saved)}% 늘어남`;
    const strong = document.createElement("strong");
    strong.textContent = `결과 ${r.width}×${r.height}`;
    const savedEl = document.createElement("strong");
    savedEl.textContent = savedText;
    resultEl.append(
      strong,
      document.createTextNode(` · ${formatBytes(r.blob.size)} · `),
      savedEl,
      document.createTextNode(r.hitTarget ? "" : " (목표 미달)")
    );
  }

  const after = el.querySelector(".after");
  const placeholder = el.querySelector(".after-placeholder");
  if (item.resultUrl) {
    after.src = item.resultUrl;
    after.alt = `${item.file.name} 압축 결과 미리보기`;
    after.hidden = false;
    placeholder.hidden = true;
  } else {
    after.hidden = true;
    placeholder.hidden = false;
  }
  el.querySelector(".download").disabled = !item.resultUrl;
}

export function renderPresets(els, presets, handlers, pendingDeleteId = "") {
  els.presetList.replaceChildren();
  for (const preset of presets) {
    const li = document.createElement("li");
    li.className = "preset-item";

    const info = document.createElement("span");
    info.className = "preset-info";
    const name = document.createElement("span");
    name.className = "preset-name";
    name.textContent = preset.name;
    const meta = document.createElement("span");
    meta.className = "preset-meta";
    const width = preset.maxWidth ? `${preset.maxWidth}px` : "원본 크기";
    meta.textContent = `${preset.targetKb}KB · ${width} · ${formatByMime(preset.format).label}`;
    info.append(name, meta);

    const actions = document.createElement("span");
    actions.className = "preset-actions";
    const apply = document.createElement("button");
    apply.type = "button";
    apply.className = "btn btn-soft";
    apply.textContent = "적용";
    apply.addEventListener("click", () => handlers.onApply(preset));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn btn-danger";
    const pending = pendingDeleteId === preset.id;
    remove.textContent = pending ? "한 번 더" : "삭제";
    remove.setAttribute(
      "aria-label",
      pending ? `${preset.name} 프리셋 정말 삭제` : `${preset.name} 프리셋 삭제`
    );
    remove.addEventListener("click", () => handlers.onDelete(preset));
    actions.append(apply, remove);

    li.append(info, actions);
    els.presetList.append(li);
  }
  els.presetEmpty.hidden = presets.length > 0;
}

export function showSettingsMessage(els, result) {
  const target = parseTargetKb(els.targetKb.value);
  const width = parseMaxWidth(els.maxWidth.value);
  els.targetKb.setAttribute("aria-invalid", String(!target.ok));
  els.maxWidth.setAttribute("aria-invalid", String(!width.ok));
  els.settingsMsg.className = "msg";
  if (!result.ok) {
    els.settingsMsg.textContent = result.errors[0];
    els.settingsMsg.classList.add("error");
  } else if (result.warnings.length) {
    els.settingsMsg.textContent = result.warnings[0];
    els.settingsMsg.classList.add("warn");
  } else {
    els.settingsMsg.textContent = "";
  }
}

export function updateCount(els, images) {
  els.emptyNote.hidden = images.length > 0;
  if (!images.length) {
    els.imageCount.textContent = "아직 추가한 사진이 없어요.";
    return;
  }
  const ready = images.filter((item) => item.result).length;
  const busy = images.filter((item) => item.status === "working" || item.status === "queued").length;
  els.imageCount.textContent = `${images.length}장 · 결과 ${ready}장${busy ? ` · 작업 중 ${busy}장` : ""}`;
}
