export const $ = (id) => document.getElementById(id);

export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, val] of Object.entries(props || {})) {
    if (val === null || val === undefined || val === false) continue;
    if (key === "class") {
      node.className = val;
    } else if (key === "text") {
      node.textContent = String(val);
    } else if (key === "style") {
      for (const [prop, value] of Object.entries(val)) {
        if (prop.startsWith("--")) node.style.setProperty(prop, value);
        else node.style[prop] = value;
      }
    } else if (key === "dataset") {
      for (const [prop, value] of Object.entries(val)) {
        if (value !== null && value !== undefined) node.dataset[prop] = String(value);
      }
    } else if (key === "aria") {
      for (const [prop, value] of Object.entries(val)) {
        if (value !== null && value !== undefined) node.setAttribute(`aria-${prop}`, String(value));
      }
    } else if (key === "value") {
      node.value = val;
    } else if (key.startsWith("on") && typeof val === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), val);
    } else if (val === true) {
      node.setAttribute(key, "");
    } else {
      node.setAttribute(key, String(val));
    }
  }
  appendChildren(node, children);
  return node;
}

export function appendChildren(node, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}
