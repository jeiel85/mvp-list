import { CATEGORIES, DEFAULT_RULES, deleteRuleById, upsertRule } from "./logic.js";

const CATEGORY_LABEL = Object.fromEntries(CATEGORIES.map((category) => [category.id, category.label]));
const CATEGORY_ORDER = Object.fromEntries(CATEGORIES.map((category, index) => [category.id, index]));

export function createRulesPanel({ getRules, commitRules }) {
  const select = document.getElementById("ruleSelect");
  const form = document.getElementById("ruleForm");
  const phraseInput = document.getElementById("rulePhrase");
  const replacementInput = document.getElementById("ruleReplacement");
  const categorySelect = document.getElementById("ruleCategory");
  const weightSelect = document.getElementById("ruleWeight");
  const status = document.getElementById("ruleStatus");
  const count = document.getElementById("ruleCount");
  const saveButton = document.getElementById("saveRuleBtn");
  const deleteButton = document.getElementById("deleteRuleBtn");
  let editingId = null;

  categorySelect.replaceChildren(
    ...CATEGORIES.map((category) => {
      const option = document.createElement("option");
      option.value = category.id;
      option.textContent = category.label;
      return option;
    }),
  );

  function setStatus(message, tone = "info") {
    status.textContent = message;
    status.dataset.tone = tone;
  }

  function fillForm(rule) {
    phraseInput.value = rule ? rule.phrase : "";
    replacementInput.value = rule ? rule.replacement : "";
    categorySelect.value = rule ? rule.category : "cliche";
    weightSelect.value = rule ? String(rule.weight) : "2";
  }

  function refresh() {
    const rules = getRules();
    const sorted = [...rules].sort(
      (a, b) =>
        (CATEGORY_ORDER[a.category] ?? 99) - (CATEGORY_ORDER[b.category] ?? 99) ||
        a.phrase.localeCompare(b.phrase, "ko"),
    );
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = sorted.length ? "규칙을 선택하세요" : "규칙이 없습니다. 새로 추가하세요";
    const options = sorted.map((rule) => {
      const option = document.createElement("option");
      option.value = rule.id;
      option.textContent = `${CATEGORY_LABEL[rule.category] || rule.category} · ${rule.phrase}`;
      return option;
    });
    select.replaceChildren(placeholder, ...options);
    const stillExists = editingId && rules.some((rule) => rule.id === editingId);
    select.value = stillExists ? editingId : "";
    count.textContent = `규칙 ${rules.length}개`;
    deleteButton.disabled = !stillExists;
    saveButton.textContent = stillExists ? "선택 규칙 저장" : "새 규칙 추가";
  }

  function clearForm() {
    editingId = null;
    fillForm(null);
    select.value = "";
    deleteButton.disabled = true;
    saveButton.textContent = "새 규칙 추가";
  }

  select.addEventListener("change", () => {
    const rule = getRules().find((item) => item.id === select.value);
    if (!rule) {
      clearForm();
      setStatus("새 규칙을 입력하거나 목록에서 고르세요.");
      return;
    }
    editingId = rule.id;
    fillForm(rule);
    deleteButton.disabled = false;
    saveButton.textContent = "선택 규칙 저장";
    setStatus(`'${rule.phrase}' 규칙을 불러왔습니다. 고친 뒤 저장하세요.`);
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const result = upsertRule(
      getRules(),
      {
        phrase: phraseInput.value,
        replacement: replacementInput.value,
        category: categorySelect.value,
        weight: Number(weightSelect.value),
      },
      editingId,
    );
    if (!result.ok) {
      setStatus(result.errors.join(" "), "error");
      return;
    }
    const wasEditing = Boolean(editingId);
    editingId = result.rule.id;
    commitRules(result.rules);
    fillForm(result.rule);
    refresh();
    setStatus(wasEditing ? "규칙을 수정했습니다." : "새 규칙을 추가했습니다.", "ok");
  });

  deleteButton.addEventListener("click", () => {
    const rule = getRules().find((item) => item.id === editingId);
    if (!rule) {
      setStatus("먼저 목록에서 삭제할 규칙을 골라 주세요.", "error");
      return;
    }
    commitRules(deleteRuleById(getRules(), rule.id));
    clearForm();
    refresh();
    setStatus(`'${rule.phrase}' 규칙을 삭제했습니다.`, "ok");
  });

  document.getElementById("newRuleBtn").addEventListener("click", () => {
    clearForm();
    refresh();
    setStatus("새 규칙을 입력하세요. 표현은 필수입니다.");
    phraseInput.focus();
  });

  document.getElementById("resetRulesBtn").addEventListener("click", () => {
    commitRules(DEFAULT_RULES.map((rule) => ({ ...rule })));
    clearForm();
    refresh();
    setStatus("기본 규칙으로 되돌렸습니다. 직접 추가한 규칙은 사라집니다.", "ok");
  });

  refresh();
  return { refresh, clearForm };
}
