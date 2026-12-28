// Export panel: size validation, SVG download and PNG rasterisation.

import { buildGaugeSVG, exportFileName } from "./gauge.js";
import { downloadBlob, svgToPngBlob } from "./exporter.js";

export function setupExportPanel({ els, getConfig, getValue, getBaseName, notify }) {
  function currentSize() {
    const raw = els.size.valueAsNumber;
    let msg = "";
    if (els.size.value.trim() === "" || !Number.isFinite(raw) || !Number.isInteger(raw)) {
      msg = "내보내기 크기는 정수로 입력하세요.";
    } else if (raw < 64 || raw > 2048) {
      msg = "내보내기 크기는 64~2048px 사이여야 합니다.";
    }
    els.sizeErr.textContent = msg;
    els.sizeErr.hidden = !msg;
    els.size.setAttribute("aria-invalid", msg ? "true" : "false");
    return msg ? null : raw;
  }

  function makeSvg(size) {
    return buildGaugeSVG(getConfig(), getValue(), { size, transparent: els.transparent.checked });
  }

  function exportSvg() {
    const size = currentSize();
    if (!size) {
      notify("내보내기 크기를 확인하세요.", "error");
      return;
    }
    try {
      const svg = makeSvg(size);
      const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${svg}`], {
        type: "image/svg+xml;charset=utf-8",
      });
      const name = exportFileName(getBaseName(), size, "svg");
      downloadBlob(blob, name);
      notify(`SVG(${size}×${size}) ‘${name}’ 파일을 내보냈습니다.`, "ok");
    } catch {
      notify("SVG를 만들지 못했습니다. 설정값을 확인하세요.", "error");
    }
  }

  async function exportPng() {
    const size = currentSize();
    if (!size) {
      notify("내보내기 크기를 확인하세요.", "error");
      return;
    }
    els.png.disabled = true;
    try {
      const blob = await svgToPngBlob(makeSvg(size), size);
      const name = exportFileName(getBaseName(), size, "png");
      downloadBlob(blob, name);
      notify(`PNG(${size}×${size}) ‘${name}’ 파일을 내보냈습니다.`, "ok");
    } catch (err) {
      notify(err && err.message ? err.message : "PNG를 만들지 못했습니다.", "error");
    } finally {
      els.png.disabled = false;
    }
  }

  els.size.addEventListener("input", () => {
    if (els.size.value.trim() !== "") {
      currentSize();
    } else {
      els.sizeErr.hidden = true;
      els.size.removeAttribute("aria-invalid");
    }
  });
  els.svg.addEventListener("click", exportSvg);
  els.png.addEventListener("click", exportPng);

  return { exportSvg, exportPng, currentSize };
}
