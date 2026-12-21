import { layoutTrail, edgePath } from "./layout.js";
import { computeStats, tagById } from "./logic.js";

const PAPER = "#fbf7ef";
const INK = "#2b2620";
const MUTED = "#6f6659";
const LINE = "#d9cfbf";
const HEADER = 150;
const FOOTER = 76;
const SCALE = 2.2;

export function drawTrailCanvas(trail) {
  const layout = layoutTrail(trail);
  const stats = computeStats(trail);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(layout.width * SCALE);
  canvas.height = Math.round((HEADER + layout.height + FOOTER) * SCALE);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("캔버스를 만들 수 없어요.");
  ctx.scale(SCALE, SCALE);

  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, layout.width, HEADER + layout.height + FOOTER);

  ctx.fillStyle = "#8a5a2b";
  ctx.font = '700 11px system-ui, -apple-system, "Malgun Gothic", sans-serif';
  ctx.fillText("토끼굴 지도 · 탐색 궤적", 20, 30);

  ctx.fillStyle = INK;
  ctx.font = '700 21px system-ui, -apple-system, "Malgun Gothic", sans-serif';
  const title = trail.title.length > 24 ? trail.title.slice(0, 23) + "…" : trail.title;
  ctx.fillText(title, 20, 58);

  ctx.fillStyle = MUTED;
  ctx.font = '400 11px system-ui, -apple-system, "Malgun Gothic", sans-serif';
  ctx.fillText(
    `발견 ${stats.total}개 · 금광 ${stats.byTag.gold} · 단서 ${stats.byTag.lead} · 질문 ${stats.byTag.question} · 막다른 길 ${stats.byTag["dead-end"]}`,
    20,
    78,
  );
  const domains = stats.byDomain
    .slice(0, 3)
    .map((d) => `${d.domain} ${d.count}`)
    .join("  ·  ");
  if (domains) ctx.fillText(`출처: ${domains}`, 20, 94);

  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(20, 110);
  ctx.lineTo(layout.width - 20, 110);
  ctx.stroke();

  ctx.save();
  ctx.translate(0, HEADER);

  ctx.strokeStyle = "#c9bcaa";
  ctx.lineWidth = 1.5;
  for (const edge of layout.edges) {
    const p = new Path2D(edgePath(edge));
    ctx.stroke(p);
  }

  for (const node of layout.nodes) {
    const tag = tagById(node.finding.tag);
    ctx.beginPath();
    ctx.arc(node.x, node.y, 9, 0, Math.PI * 2);
    ctx.fillStyle = tag.color;
    ctx.fill();
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = '700 9px system-ui, -apple-system, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(node.index + 1), node.x, node.y + 0.5);

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = INK;
    ctx.font = '600 12px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    const textX = node.x + 18;
    node.title.lines.forEach((line, i) => {
      ctx.fillText(line, textX, node.y - 12 + i * 14);
    });
    const afterTitle = node.y - 12 + node.title.lines.length * 14;
    if (node.note.lines.length) {
      ctx.fillStyle = MUTED;
      ctx.font = '400 10.5px system-ui, -apple-system, "Malgun Gothic", sans-serif';
      ctx.fillText(node.note.lines[0], textX, afterTitle + 1);
    }
    ctx.fillStyle = tag.color;
    ctx.font = '600 9.5px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText(
      `${node.finding.domain} · ${tag.label}`,
      textX,
      afterTitle + (node.note.lines.length ? 15 : 3),
    );
  }

  ctx.restore();

  const footerY = HEADER + layout.height + 30;
  ctx.fillStyle = MUTED;
  ctx.font = '400 10px system-ui, -apple-system, "Malgun Gothic", sans-serif';
  ctx.fillText("토끼굴 지도로 정리 · 브라우저에만 저장된 기록", 20, footerY);
  ctx.textAlign = "right";
  ctx.fillText(new Date(trail.createdAt).toLocaleDateString("ko-KR"), layout.width - 20, footerY);
  ctx.textAlign = "left";
  return canvas;
}

function dataUrlToBlob(dataUrl) {
  const [head, body] = dataUrl.split(",");
  const mime = /data:([^;]+)/.exec(head)?.[1] || "image/png";
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export function trailToPngBlob(trail) {
  const canvas = drawTrailCanvas(trail);
  return new Promise((resolve, reject) => {
    if (typeof canvas.toBlob !== "function") {
      try {
        resolve(dataUrlToBlob(canvas.toDataURL("image/png")));
      } catch (error) {
        reject(error);
      }
      return;
    }
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else {
        try {
          resolve(dataUrlToBlob(canvas.toDataURL("image/png")));
        } catch (error) {
          reject(error);
        }
      }
    }, "image/png");
  });
}

export function safeFilename(title, extension) {
  const base = String(title ?? "trail")
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `${base || "trail"}.${extension}`;
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
