import test from "node:test";
import assert from "node:assert/strict";
import { readCaptureTime } from "./exif.js";

function ascii(text) {
  const out = [];
  for (let i = 0; i < text.length; i++) out.push(text.charCodeAt(i) & 0xff);
  return out;
}

function buildTiff({
  little = true,
  dateText = "2026:05:17 15:30:00",
  subsec = null,
  includeIfd0Date = false,
  omitExifIfd = false,
} = {}) {
  const dateBytes = ascii(dateText + "\0");
  const subBytes = subsec == null ? null : ascii(subsec + "\0");
  const ifd0Offset = 8;
  const ifd0Entries = [];
  if (includeIfd0Date) {
    ifd0Entries.push({ tag: 0x0132, type: 2, count: dateBytes.length });
  }
  if (!omitExifIfd) {
    ifd0Entries.push({ tag: 0x8769, type: 4, count: 1, pointer: true });
  }
  const ifd0Size = 2 + ifd0Entries.length * 12 + 4;
  const exifOffset = ifd0Offset + ifd0Size;
  const exifEntries = [];
  if (!omitExifIfd) {
    exifEntries.push({ tag: 0x9003, type: 2, count: dateBytes.length, data: "date" });
    if (subBytes) {
      exifEntries.push({ tag: 0x9291, type: 2, count: subBytes.length, data: "sub" });
    }
  }
  const exifSize = omitExifIfd ? 0 : 2 + exifEntries.length * 12 + 4;

  let cursor = exifOffset + exifSize;
  const dateOffset = cursor;
  cursor += dateBytes.length;
  const subOffset = cursor;
  if (subBytes) cursor += subBytes.length;

  const bytes = new Uint8Array(cursor);
  const view = new DataView(bytes.buffer);
  const u16 = (pos, value) => view.setUint16(pos, value, little);
  const u32 = (pos, value) => view.setUint32(pos, value, little);

  u16(0, little ? 0x4949 : 0x4d4d);
  u16(2, 0x002a);
  u32(4, ifd0Offset);

  u16(ifd0Offset, ifd0Entries.length);
  let pos = ifd0Offset + 2;
  for (const entry of ifd0Entries) {
    u16(pos, entry.tag);
    u16(pos + 2, entry.type);
    u32(pos + 4, entry.count);
    u32(pos + 8, entry.pointer ? exifOffset : dateOffset);
    pos += 12;
  }
  u32(pos, 0);

  if (!omitExifIfd) {
    u16(exifOffset, exifEntries.length);
    let p = exifOffset + 2;
    for (const entry of exifEntries) {
      u16(p, entry.tag);
      u16(p + 2, entry.type);
      u32(p + 4, entry.count);
      const dataBytes = entry.data === "sub" ? subBytes : dateBytes;
      if (dataBytes.length <= 4) bytes.set(dataBytes, p + 8);
      else u32(p + 8, entry.data === "sub" ? subOffset : dateOffset);
      p += 12;
    }
    u32(p, 0);
  }

  bytes.set(dateBytes, dateOffset);
  if (subBytes) bytes.set(subBytes, subOffset);
  return bytes;
}

function jpegWithExif(tiff) {
  const header = ascii("Exif\0\0");
  const length = 2 + header.length + tiff.length;
  const out = new Uint8Array(2 + 2 + 2 + header.length + tiff.length + 2);
  let pos = 0;
  out[pos++] = 0xff;
  out[pos++] = 0xd8;
  out[pos++] = 0xff;
  out[pos++] = 0xe1;
  out[pos++] = (length >> 8) & 0xff;
  out[pos++] = length & 0xff;
  out.set(header, pos);
  pos += header.length;
  out.set(tiff, pos);
  pos += tiff.length;
  out[pos++] = 0xff;
  out[pos] = 0xd9;
  return out.buffer;
}

const expected = new Date(2026, 4, 17, 15, 30, 0, 0).getTime();

test("reads DateTimeOriginal from a big-endian Exif block", () => {
  const buffer = jpegWithExif(buildTiff({ little: false }));
  assert.equal(readCaptureTime(buffer), expected);
});

test("reads DateTimeOriginal from a little-endian Exif block", () => {
  const buffer = jpegWithExif(buildTiff({ little: true }));
  assert.equal(readCaptureTime(buffer), expected);
});

test("reads sub-second time and adds milliseconds", () => {
  const buffer = jpegWithExif(buildTiff({ subsec: "250" }));
  assert.equal(readCaptureTime(buffer), expected + 250);
});

test("falls back to DateTime in IFD0 when there is no Exif IFD", () => {
  const buffer = jpegWithExif(
    buildTiff({ includeIfd0Date: true, omitExifIfd: true, dateText: "2024:12:31 23:59:58" })
  );
  assert.equal(readCaptureTime(buffer), new Date(2024, 11, 31, 23, 59, 58).getTime());
});

test("returns null without an EXIF APP1 segment", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  assert.equal(readCaptureTime(jpeg.buffer), null);
});

test("returns null when the date is missing", () => {
  const buffer = jpegWithExif(buildTiff({ dateText: "not a date" }));
  assert.equal(readCaptureTime(buffer), null);
});

test("returns null on malformed or truncated data", () => {
  assert.equal(readCaptureTime(null), null);
  assert.equal(readCaptureTime(new ArrayBuffer(0)), null);
  const good = new Uint8Array(jpegWithExif(buildTiff()));
  const truncated = good.buffer.slice(0, 20);
  assert.equal(readCaptureTime(truncated), null);
  assert.equal(readCaptureTime(new Uint8Array([0x00, 0x01, 0x02, 0x03]).buffer), null);
});
