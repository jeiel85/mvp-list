import { buildProfile } from "./geo.js";

export const MAX_FILE_BYTES = 8 * 1024 * 1024;

const fail = (error) => ({ ok: false, error });

function toArray(list) {
  return list ? Array.from(list) : [];
}

function localNameOf(el) {
  if (!el) return "";
  return String(el.localName || el.nodeName || el.tagName || "").split(":").pop();
}

export function tagsIn(root, name) {
  const want = name.toLowerCase();
  if (!root) return [];
  if (typeof root.getElementsByTagName === "function") {
    const direct = toArray(root.getElementsByTagName(name)).filter(
      (el) => el !== root && localNameOf(el).toLowerCase() === want
    );
    if (direct.length) return direct;
    const all = toArray(root.getElementsByTagName("*"));
    return all.filter((el) => el !== root && localNameOf(el).toLowerCase() === want);
  }
  return [];
}

function childrenOf(el) {
  if (!el) return [];
  if (el.children) return Array.from(el.children);
  return Array.from(el.childNodes || []).filter((n) => n.nodeType === 1);
}

function childByTag(el, name) {
  const want = name.toLowerCase();
  return childrenOf(el).find((c) => localNameOf(c).toLowerCase() === want) || null;
}

function childText(el, name) {
  const c = childByTag(el, name);
  if (!c) return "";
  return String(c.textContent || "").trim();
}

function attr(el, name) {
  if (!el || typeof el.getAttribute !== "function") return null;
  const v = el.getAttribute(name);
  return v === null || v === undefined ? null : String(v);
}

function baseName(filename) {
  const f = String(filename || "").trim().split(/[\\/]/).pop() || "";
  return f.replace(/\.[^.]+$/, "").trim();
}

export function checkFilename(filename) {
  const f = String(filename || "").trim();
  if (!f) return { ok: true };
  const dot = f.lastIndexOf(".");
  if (dot < 0) return { ok: true };
  const ext = f.slice(dot + 1).toLowerCase();
  if (ext === "gpx" || ext === "tcx") return { ok: true };
  return { ok: false, error: "GPX(.gpx) 또는 TCX(.tcx) 파일만 불러올 수 있어요." };
}

function readGpx(doc, root) {
  const trkpts = tagsIn(doc, "trkpt");
  const rtepts = trkpts.length ? [] : tagsIn(doc, "rtept");
  const nodes = trkpts.length ? trkpts : rtepts;
  if (!nodes.length) {
    return { ok: false, error: "GPX 파일에서 트랙 포인트(trkpt)를 찾지 못했어요." };
  }
  const points = nodes.map((node) => ({
    lat: parseFloat(attr(node, "lat")),
    lon: parseFloat(attr(node, "lon")),
    ele: parseFloat(childText(node, "ele")),
  }));
  const trk = tagsIn(doc, "trk")[0] || tagsIn(doc, "rte")[0];
  let name = trk ? childText(trk, "name") : "";
  if (!name) name = childText(root, "name");
  return { ok: true, points, name };
}

function readTcx(doc) {
  const nodes = tagsIn(doc, "Trackpoint");
  if (!nodes.length) {
    return { ok: false, error: "TCX 파일에서 트랙 포인트(Trackpoint)를 찾지 못했어요." };
  }
  const points = [];
  for (const node of nodes) {
    const pos = childByTag(node, "Position");
    if (!pos) continue;
    points.push({
      lat: parseFloat(childText(pos, "LatitudeDegrees")),
      lon: parseFloat(childText(pos, "LongitudeDegrees")),
      ele: parseFloat(childText(node, "AltitudeMeters")),
    });
  }
  return { ok: true, points, name: "" };
}

export function parseTrackText(text, { filename = "", parser = null } = {}) {
  if (typeof text !== "string" || !text.trim()) {
    return fail("파일이 비어 있어요.");
  }
  if (text.length > MAX_FILE_BYTES) {
    return fail("파일이 너무 커요. 8MB 이하의 GPX/TCX 파일을 사용해 주세요.");
  }
  if (!parser) {
    if (typeof DOMParser === "undefined") {
      return fail("이 환경에서는 XML 파서를 사용할 수 없어요.");
    }
    parser = new DOMParser();
  }
  let doc;
  try {
    doc = parser.parseFromString(text, "application/xml");
  } catch {
    return fail("XML을 읽지 못했어요. 파일이 손상되었을 수 있어요.");
  }
  if (!doc || !doc.documentElement) {
    return fail("XML 루트 요소를 찾지 못했어요.");
  }
  if (tagsIn(doc, "parsererror").length) {
    return fail("XML 형식이 올바르지 않아요. 파일이 손상되었거나 GPX/TCX가 아니에요.");
  }

  const root = doc.documentElement;
  const rootName = localNameOf(root).toLowerCase();
  const hasGpx = tagsIn(doc, "trkpt").length > 0 || tagsIn(doc, "rtept").length > 0;
  const hasTcx = tagsIn(doc, "Trackpoint").length > 0;
  let kind;
  let read;
  if (rootName === "gpx" || hasGpx) {
    kind = "GPX";
    read = readGpx(doc, root);
  } else if (rootName === "trainingcenterdatabase" || hasTcx) {
    kind = "TCX";
    read = readTcx(doc);
  } else {
    return fail("GPX 또는 TCX 형식이 아니에요. 파일 내용을 확인해 주세요.");
  }
  if (!read.ok) return fail(read.error);

  const built = buildProfile(read.points);
  if (!built.ok) return fail(built.error);

  const name = read.name || baseName(filename) || "이름 없는 경로";
  return {
    ok: true,
    kind,
    name,
    filename: String(filename || ""),
    profile: built,
  };
}
