// UI field schema and DOM builders for the editor form.

export const FIELD_GROUPS = [
  {
    key: "scale",
    fields: [
      { key: "min", label: "최솟값", type: "number", step: "any" },
      { key: "max", label: "최댓값", type: "number", step: "any" },
      { key: "decimals", label: "소수 자릿수", type: "number", step: 1, hint: "0~3" },
      { key: "unit", label: "단위", type: "text", placeholder: "km/h", maxLength: 12 },
      { key: "startAngle", label: "시작 각도 (°)", type: "number", step: 1, hint: "0 = 12시, +는 시계 방향" },
      { key: "sweep", label: "스윕 각도 (°)", type: "number", step: 1, hint: "30~350" },
      { key: "majorCount", label: "큰 눈금 수", type: "number", step: 1, hint: "2~24칸" },
      { key: "minorPerMajor", label: "작은 눈금 수", type: "number", step: 1, hint: "큰 눈금 사이, 0~10" },
      { key: "labelEvery", label: "숫자 표시 간격", type: "number", step: 1, hint: "큰 눈금 몇 개마다 표시 (0 = 숨김)" },
      { key: "labelSize", label: "숫자 크기", type: "number", step: 1 },
    ],
  },
  {
    key: "needle",
    fields: [
      { key: "showReadout", label: "중앙 숫자 표시", type: "checkbox" },
      { key: "readoutSize", label: "중앙 숫자 크기", type: "number", step: 1 },
      { key: "showValueArc", label: "현재 값 호 표시", type: "checkbox" },
      { key: "needleLen", label: "바늘 길이 (%)", type: "number", step: 1, hint: "20~96" },
      { key: "needleTail", label: "바늘 꼬리 길이", type: "number", step: 1 },
      { key: "needleWidth", label: "바늘 너비", type: "number", step: 1 },
      { key: "hubRadius", label: "중앙 축 반지름", type: "number", step: 1 },
    ],
  },
  {
    key: "lines",
    fields: [
      { key: "tickWidth", label: "눈금 두께", type: "number", step: 1 },
      { key: "majorLen", label: "큰 눈금 길이", type: "number", step: 1 },
      { key: "minorLen", label: "작은 눈금 길이", type: "number", step: 1 },
      { key: "trackWidth", label: "호 두께", type: "number", step: 1 },
      { key: "trackRadius", label: "호 반지름 (%)", type: "number", step: 1, hint: "50~95" },
      { key: "bezelWidth", label: "테두리 두께", type: "number", step: 1, hint: "0이면 테두리 없음" },
      { key: "warnEnabled", label: "경고 구간 표시", type: "checkbox" },
      { key: "warnFrom", label: "경고 시작값", type: "number", step: "any", hint: "이 값부터 최댓값까지 경고색" },
    ],
  },
  {
    key: "colors",
    fields: [
      { key: "bgColor", label: "배경", type: "color" },
      { key: "bezelColor", label: "테두리", type: "color" },
      { key: "trackColor", label: "호 바탕", type: "color" },
      { key: "valueColor", label: "현재 값 호", type: "color" },
      { key: "warnColor", label: "경고 호", type: "color" },
      { key: "tickColor", label: "눈금", type: "color" },
      { key: "labelColor", label: "눈금 숫자", type: "color" },
      { key: "needleColor", label: "바늘", type: "color" },
      { key: "hubColor", label: "중앙 축", type: "color" },
      { key: "readoutColor", label: "중앙 글자", type: "color" },
    ],
  },
];

export function readField(field, input) {
  if (field.type === "checkbox") return input.checked;
  if (field.type === "number") {
    return input.value.trim() === "" ? NaN : input.valueAsNumber;
  }
  return input.value;
}

export function writeField(entry, value) {
  const { field, input } = entry;
  if (field.type === "checkbox") {
    input.checked = Boolean(value);
  } else if (field.type === "color") {
    input.value = typeof value === "string" ? value : "#000000";
    if (entry.hex) entry.hex.textContent = value;
  } else {
    input.value = value === undefined || value === null ? "" : String(value);
  }
}

export function buildFields(container, fields, onInput) {
  const map = new Map();
  for (const f of fields) {
    const wrap = document.createElement("div");
    const wide = f.wide || f.type === "checkbox";
    wrap.className = `field${wide ? " wide" : ""}${f.type === "checkbox" ? " check" : ""}`;

    const id = `f-${f.key}`;
    const err = document.createElement("p");
    err.className = "ferr";
    err.id = `e-${f.key}`;
    err.hidden = true;

    const input = document.createElement("input");
    input.id = id;
    input.name = f.key;
    let hex = null;

    if (f.type === "checkbox") {
      input.type = "checkbox";
      const label = document.createElement("label");
      label.htmlFor = id;
      const text = document.createElement("span");
      text.textContent = f.label;
      label.append(input, text);
      wrap.append(label, err);
      input.setAttribute("aria-describedby", err.id);
    } else {
      const label = document.createElement("label");
      label.htmlFor = id;
      label.textContent = f.label;
      const control = document.createElement("div");
      control.className = "control";

      if (f.type === "color") {
        input.type = "color";
        hex = document.createElement("span");
        hex.className = "hex";
        control.append(input, hex);
      } else if (f.type === "number") {
        input.type = "number";
        input.inputMode = "decimal";
        input.step = f.step === undefined ? "any" : String(f.step);
        control.append(input);
      } else {
        input.type = "text";
        input.autocomplete = "off";
        input.spellcheck = false;
        input.maxLength = f.maxLength || 40;
        if (f.placeholder) input.placeholder = f.placeholder;
        control.append(input);
      }

      wrap.append(label, control);
      const described = [];
      if (f.hint) {
        const hint = document.createElement("p");
        hint.className = "fhint";
        hint.id = `h-${f.key}`;
        hint.textContent = f.hint;
        wrap.append(hint);
        described.push(hint.id);
      }
      described.push(err.id);
      input.setAttribute("aria-describedby", described.join(" "));
      wrap.append(err);
    }

    input.addEventListener("input", () => onInput(f, input));
    container.append(wrap);
    map.set(f.key, { input, err, hex, field: f });
  }
  return map;
}
