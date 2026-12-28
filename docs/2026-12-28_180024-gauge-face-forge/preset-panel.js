// Preset panel: save / load / duplicate / delete + template shortcuts.
// Owns the preset list and its localStorage copy; the editor state stays in app.js.

import {
  STORAGE_KEY, deletePreset, duplicatePreset, getPreset, parsePresets, savePreset, serializePresets,
} from "./presets.js";

export function setupPresetPanel({ els, templates, getConfig, applyLoaded, onSaved, notify }) {
  let presets = readStored();
  let selectedId = "";

  function readStored() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      return raw ? parsePresets(raw) : [];
    } catch {
      return [];
    }
  }

  function persist() {
    try {
      window.localStorage.setItem(STORAGE_KEY, serializePresets(presets));
      return true;
    } catch {
      return false;
    }
  }

  function syncButtons() {
    const has = Boolean(getPreset(presets, selectedId));
    els.load.disabled = !has;
    els.dup.disabled = !has;
    els.del.disabled = !has;
  }

  function refresh() {
    const sel = els.select;
    sel.innerHTML = "";
    if (presets.length === 0) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "아직 저장된 프리셋이 없습니다";
      sel.append(opt);
      selectedId = "";
    } else {
      if (!getPreset(presets, selectedId)) selectedId = presets[0].id;
      for (const p of presets) {
        const opt = document.createElement("option");
        opt.value = p.id;
        opt.textContent = p.name;
        sel.append(opt);
      }
      sel.value = selectedId;
    }
    sel.disabled = presets.length === 0;
    els.emptyHint.hidden = presets.length > 0;
    syncButtons();
  }

  function handleSave() {
    const result = savePreset(presets, els.name.value, getConfig(), Date.now());
    if (!result.ok) {
      notify(result.error, "error");
      els.name.focus();
      return;
    }
    presets = result.list;
    selectedId = result.preset.id;
    els.name.value = result.preset.name;
    refresh();
    onSaved(result.preset.name);
    if (!persist()) {
      notify("브라우저 저장소를 쓸 수 없어 이번 세션에만 유지됩니다.", "error");
      return;
    }
    notify(
      result.overwrote
        ? `‘${result.preset.name}’ 프리셋을 덮어썼습니다.`
        : `‘${result.preset.name}’ 프리셋을 저장했습니다.`,
      "ok"
    );
  }

  function handleLoad() {
    const preset = getPreset(presets, selectedId);
    if (!preset) {
      notify("불러올 프리셋을 먼저 선택하세요.", "error");
      return;
    }
    els.name.value = preset.name;
    applyLoaded({ ...preset.config }, preset.name, preset.name);
    notify(`‘${preset.name}’ 프리셋을 불러왔습니다.`, "ok");
  }

  function handleDuplicate() {
    const result = duplicatePreset(presets, selectedId, Date.now());
    if (!result.ok) {
      notify(result.error, "error");
      return;
    }
    presets = result.list;
    selectedId = result.preset.id;
    refresh();
    const stored = persist();
    notify(
      stored ? `‘${result.preset.name}’ 복사본을 만들었습니다.` : "복사본을 만들었지만 저장소에는 기록하지 못했습니다.",
      stored ? "ok" : "error"
    );
  }

  function handleDelete() {
    const preset = getPreset(presets, selectedId);
    if (!preset) {
      notify("삭제할 프리셋을 먼저 선택하세요.", "error");
      return;
    }
    const ok = window.confirm(`‘${preset.name}’ 프리셋을 삭제할까요? 되돌릴 수 없습니다.`);
    if (!ok) return;
    const result = deletePreset(presets, preset.id);
    presets = result.list;
    selectedId = "";
    refresh();
    const stored = persist();
    notify(
      stored ? `‘${preset.name}’ 프리셋을 삭제했습니다.` : "삭제했지만 저장소에는 반영하지 못했습니다.",
      stored ? "ok" : "error"
    );
  }

  function buildTemplates() {
    for (const t of templates) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn chip-btn";
      btn.textContent = t.label;
      btn.dataset.template = t.key;
      btn.addEventListener("click", () => {
        els.name.value = t.label;
        applyLoaded({ ...t.config }, `${t.label} 템플릿`, t.label);
        notify(`‘${t.label}’ 템플릿을 불러왔습니다. 이름을 바꿔 저장해 보세요.`, "ok");
      });
      els.templates.append(btn);
    }
  }

  els.save.addEventListener("click", handleSave);
  els.load.addEventListener("click", handleLoad);
  els.dup.addEventListener("click", handleDuplicate);
  els.del.addEventListener("click", handleDelete);
  els.select.addEventListener("change", () => {
    selectedId = els.select.value;
    const picked = getPreset(presets, selectedId);
    if (picked) els.name.value = picked.name;
    syncButtons();
  });
  els.name.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleSave();
    }
  });

  buildTemplates();
  refresh();
  return { refresh };
}
