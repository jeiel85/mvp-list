import test from "node:test";
import assert from "node:assert/strict";
import { parseTrackText, checkFilename, MAX_FILE_BYTES } from "./parse.js";
import { buildDemoGpx, DEMO_NAME } from "./geo.js";

function makeEl(tag, attrs) {
  const el = {
    nodeType: 1,
    tagName: tag,
    localName: tag.split(":").pop(),
    localNameRaw: undefined,
    attrs,
    children: [],
    text: "",
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null;
    },
    get textContent() {
      return this.text + this.children.map((c) => c.textContent).join("");
    },
    getElementsByTagName(name) {
      const out = [];
      const wantAll = name === "*";
      const visit = (node) => {
        for (const c of node.children) {
          if (wantAll || c.tagName === name) out.push(c);
          visit(c);
        }
      };
      visit(this);
      return out;
    },
  };
  el.localName = tag.split(":").pop();
  return el;
}

function fakeDoc(xml) {
  const doc = makeEl("#document", {});
  const stack = [doc];
  const re = /<(\/?)([A-Za-z_][\w:.-]*)([^>]*?)(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(xml))) {
    if (m[5] !== undefined) {
      stack[stack.length - 1].text += m[5];
      continue;
    }
    if (m[1]) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const attrs = {};
    const attrRe = /([\w:.-]+)\s*=\s*"([^"]*)"/g;
    let am;
    while ((am = attrRe.exec(m[3] || ""))) attrs[am[1]] = am[2];
    const el = makeEl(m[2], attrs);
    stack[stack.length - 1].children.push(el);
    if (!m[4]) stack.push(el);
  }
  doc.documentElement = doc.children[0] || null;
  return doc;
}

const parser = { parseFromString: (xml) => fakeDoc(xml) };

const GPX = `<?xml version="1.0"?>
<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><name>아침 능선</name><trkseg>
    <trkpt lat="37.5000" lon="127.0000"><ele>100</ele><time>2026-01-01T00:00:00Z</time></trkpt>
    <trkpt lat="37.5010" lon="127.0000"><ele>112</ele></trkpt>
    <trkpt lat="37.5020" lon="127.0005"><ele>125</ele></trkpt>
  </trkseg></trk>
</gpx>`;

const TCX = `<TrainingCenterDatabase>
  <Activities><Activity Sport="Running"><Lap><Track>
    <Trackpoint><Time>2026-01-01T00:00:00Z</Time><Position><LatitudeDegrees>37.5</LatitudeDegrees><LongitudeDegrees>127</LongitudeDegrees></Position><AltitudeMeters>50</AltitudeMeters></Trackpoint>
    <Trackpoint><Position><LatitudeDegrees>37.501</LatitudeDegrees><LongitudeDegrees>127</LongitudeDegrees></Position><AltitudeMeters>58</AltitudeMeters></Trackpoint>
    <Trackpoint><Time>2026-01-01T00:01:00Z</Time></Trackpoint>
    <Trackpoint><Position><LatitudeDegrees>37.502</LatitudeDegrees><LongitudeDegrees>127.0005</LongitudeDegrees></Position><AltitudeMeters>70</AltitudeMeters></Trackpoint>
  </Track></Lap></Activity></Activities>
</TrainingCenterDatabase>`;

test("parseTrackText reads GPX trkpt points, names and computes a profile", () => {
  const res = parseTrackText(GPX, { filename: "ignored.gpx", parser });
  assert.equal(res.ok, true);
  assert.equal(res.kind, "GPX");
  assert.equal(res.name, "아침 능선");
  assert.equal(res.profile.rawPointCount, 3);
  assert.ok(res.profile.totalDistM > 200 && res.profile.totalDistM < 300);
  assert.equal(res.profile.sourcePoints[0].ele, 100);
  assert.equal(res.profile.maxEle, 125);
});

test("parseTrackText falls back to rtept and to the filename when no track name exists", () => {
  const rte = `<gpx><rte><rtept lat="0" lon="0"><ele>10</ele></rtept><rtept lat="0.001" lon="0"><ele>20</ele></rtept></rte></gpx>`;
  const a = parseTrackText(rte, { filename: "my_route.gpx", parser });
  assert.equal(a.ok, true);
  assert.equal(a.name, "my_route");
  assert.equal(a.profile.rawPointCount, 2);
  const noExt = parseTrackText(rte, { filename: "", parser });
  assert.equal(noExt.name, "이름 없는 경로");
});

test("parseTrackText handles prefixed GPX tags", () => {
  const prefixed = `<g:gpx xmlns:g="http://www.topografix.com/GPX/1/1"><g:trk><g:name>접두사</g:name><g:trkseg>
    <g:trkpt lat="1" lon="1"><g:ele>300</g:ele></g:trkpt>
    <g:trkpt lat="1.001" lon="1"><g:ele>330</g:ele></g:trkpt>
  </g:trkseg></g:trk></g:gpx>`;
  const res = parseTrackText(prefixed, { filename: "p.gpx", parser });
  assert.equal(res.ok, true);
  assert.equal(res.name, "접두사");
  assert.equal(res.profile.rawPointCount, 2);
});

test("parseTrackText reads TCX Trackpoints and skips those without a position", () => {
  const res = parseTrackText(TCX, { filename: "morning-ride.tcx", parser });
  assert.equal(res.ok, true);
  assert.equal(res.kind, "TCX");
  assert.equal(res.name, "morning-ride");
  assert.equal(res.profile.rawPointCount, 3);
  assert.equal(res.profile.ascentM > 15, true);
});

test("parseTrackText rejects empty, oversized, malformed and unsupported input with Korean messages", () => {
  const empty = parseTrackText("   ", { parser });
  assert.equal(empty.ok, false);
  assert.match(empty.error, /비어/);
  const big = parseTrackText("a".repeat(MAX_FILE_BYTES + 1), { parser });
  assert.equal(big.ok, false);
  assert.match(big.error, /8MB/);
  const broken = parseTrackText(`<parsererror>bad</parsererror>`, { parser });
  assert.equal(broken.ok, false);
  assert.match(broken.error, /XML 형식/);
  const html = parseTrackText(`<html><body>hello</body></html>`, { parser });
  assert.equal(html.ok, false);
  assert.match(html.error, /GPX 또는 TCX/);
  const throwing = {
    parseFromString() {
      throw new Error("boom");
    },
  };
  const threw = parseTrackText(GPX, { parser: throwing });
  assert.equal(threw.ok, false);
  assert.match(threw.error, /XML/);
  assert.equal(typeof parseTrackText, "function");
});

test("parseTrackText reports missing track points, missing elevation and too few points", () => {
  const noPoints = parseTrackText(`<gpx><metadata><name>x</name></metadata></gpx>`, { parser });
  assert.equal(noPoints.ok, false);
  assert.match(noPoints.error, /trkpt/);
  const noEle = parseTrackText(
    `<gpx><trk><trkseg><trkpt lat="0" lon="0"/><trkpt lat="0.001" lon="0"/></trkseg></trk></gpx>`,
    { parser }
  );
  assert.equal(noEle.ok, false);
  assert.match(noEle.error, /고도/);
  const onePoint = parseTrackText(
    `<gpx><trk><trkseg><trkpt lat="0" lon="0"><ele>5</ele></trkpt></trkseg></trk></gpx>`,
    { parser }
  );
  assert.equal(onePoint.ok, false);
  const tcxBad = parseTrackText(
    `<TrainingCenterDatabase><Trackpoint><Position><LatitudeDegrees>0</LatitudeDegrees><LongitudeDegrees>0</LongitudeDegrees></Position></Trackpoint></TrainingCenterDatabase>`,
    { parser }
  );
  assert.equal(tcxBad.ok, false);
});

test("the built-in demo GPX parses through the same GPX path", () => {
  const res = parseTrackText(buildDemoGpx(), { filename: "demo.gpx", parser });
  assert.equal(res.ok, true);
  assert.equal(res.kind, "GPX");
  assert.equal(res.name, DEMO_NAME);
  assert.equal(res.profile.rawPointCount, 321);
  assert.ok(res.profile.totalDistM > 5400);
});

test("checkFilename accepts gpx/tcx, allows unknown extensions to be parsed, and rejects others", () => {
  assert.equal(checkFilename("a.gpx").ok, true);
  assert.equal(checkFilename("A.TCX").ok, true);
  assert.equal(checkFilename("track").ok, true);
  assert.equal(checkFilename("").ok, true);
  for (const bad of ["route.kml", "photo.jpg", "data.txt", "track.geojson"]) {
    const r = checkFilename(bad);
    assert.equal(r.ok, false, bad);
    assert.match(r.error, /GPX/);
  }
});
