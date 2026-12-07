// Minimal, dependency-free EXIF reader for JPEG files.
// Only capture time is needed, so we walk the TIFF structure just far enough
// to find DateTimeOriginal (0x9003) / DateTime (0x0132) and SubSecTimeOriginal.

const EXIF_HEADER = 0x45786966; // "Exif"
const TAG_DATETIME = 0x0132;
const TAG_EXIF_IFD = 0x8769;
const TAG_DATETIME_ORIGINAL = 0x9003;
const TAG_SUBSEC_ORIGINAL = 0x9291;

function readAscii(view, tiffStart, entryPos, little, totalLength) {
  const count = view.getUint32(entryPos + 4, little);
  if (!count || count > 256) return null;
  const inline = count <= 4;
  const start = inline ? entryPos + 8 : tiffStart + view.getUint32(entryPos + 8, little);
  if (start < 0 || start + count > totalLength) return null;
  let out = "";
  for (let i = 0; i < count; i++) {
    const code = view.getUint8(start + i);
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return out.trim() || null;
}

function parseExifDate(text) {
  if (!text) return null;
  const m = /^(\d{4})[:\-](\d{2})[:\-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(text.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m.map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 60) return null;
  const date = new Date(y, mo - 1, d, h, mi, s, 0);
  return Number.isFinite(date.getTime()) ? date.getTime() : null;
}

function parseSubSeconds(text) {
  if (!text) return 0;
  const digits = text.replace(/[^0-9]/g, "").slice(0, 3);
  if (!digits) return 0;
  return Number((digits + "00").slice(0, 3));
}

function findEntry(view, ifdOffset, tags, little, totalLength, tiffStart) {
  if (ifdOffset + 2 > totalLength) return null;
  const count = view.getUint16(ifdOffset, little);
  if (count > 512) return null;
  const found = {};
  for (let i = 0; i < count; i++) {
    const entry = ifdOffset + 2 + i * 12;
    if (entry + 12 > totalLength) break;
    const tag = view.getUint16(entry, little);
    if (!tags.includes(tag)) continue;
    const type = view.getUint16(entry + 2, little);
    if (tag === TAG_EXIF_IFD && type === 4) {
      const pointer = view.getUint32(entry + 8, little);
      found.pointer = tiffStart + pointer;
    } else if (type === 2) {
      found[tag] = readAscii(view, tiffStart, entry, little, totalLength);
    }
  }
  return found;
}

function parseTiff(view, tiffStart, segmentEnd) {
  const totalLength = Math.min(view.byteLength, segmentEnd);
  if (tiffStart + 8 > totalLength) return null;
  const order = view.getUint16(tiffStart);
  let little;
  if (order === 0x4949) little = true;
  else if (order === 0x4d4d) little = false;
  else return null;
  if (view.getUint16(tiffStart + 2, little) !== 0x002a) return null;
  const ifd0 = tiffStart + view.getUint32(tiffStart + 4, little);
  if (ifd0 + 2 > totalLength) return null;

  const tags = [TAG_DATETIME, TAG_EXIF_IFD];
  const first = findEntry(view, ifd0, tags, little, totalLength, tiffStart);
  if (!first) return null;

  let dateText = first[TAG_DATETIME] || null;
  let subText = null;

  if (first.pointer) {
    const exif = findEntry(
      view,
      first.pointer,
      [TAG_DATETIME_ORIGINAL, TAG_SUBSEC_ORIGINAL],
      little,
      totalLength,
      tiffStart
    );
    if (exif) {
      dateText = exif[TAG_DATETIME_ORIGINAL] || dateText;
      subText = exif[TAG_SUBSEC_ORIGINAL] || null;
    }
  }

  const base = parseExifDate(dateText);
  if (base == null) return null;
  return base + parseSubSeconds(subText);
}

// Returns a local-time epoch in ms, or null when no usable EXIF date exists.
export function readCaptureTime(buffer) {
  if (!buffer || typeof buffer.byteLength !== "number") return null;
  const view = new DataView(buffer);
  if (view.byteLength < 4) return null;
  if (view.getUint16(0) !== 0xffd8) return null;

  let offset = 2;
  while (offset + 4 <= view.byteLength) {
    if (view.getUint8(offset) !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = view.getUint8(offset + 1);
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    if (marker === 0xda || marker === 0xd9) break;
    if (offset + 4 > view.byteLength) break;
    const length = view.getUint16(offset + 2);
    if (length < 2) break;
    const end = offset + 2 + length;
    if (marker === 0xe1 && offset + 10 <= view.byteLength) {
      const isExif =
        view.getUint32(offset + 4) === EXIF_HEADER && view.getUint16(offset + 8) === 0;
      if (isExif) {
        const time = parseTiff(view, offset + 10, end);
        if (time != null) return time;
      }
    }
    offset = end;
  }
  return null;
}
