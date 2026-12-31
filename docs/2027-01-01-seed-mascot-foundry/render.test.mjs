import test from "node:test";
import assert from "node:assert/strict";
import { createState, setPaletteColor } from "./logic.js";
import {
  BOB, BLINK, GRID, IDLE_FRAMES, buildGrid, renderPixels, renderSpriteSheet,
} from "./render.js";

function countOpaque(data) {
  let n = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 0) n++;
  return n;
}

function hasColor(data, rgb) {
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] === rgb[0] && data[i + 1] === rgb[1] && data[i + 2] === rgb[2] && data[i + 3] === 255) return true;
  }
  return false;
}

test("buildGrid returns a 16x16 grid of keys", () => {
  const state = createState("별빛 두부 7");
  const grid = buildGrid({ parts: state.parts, frame: 0 });
  assert.equal(grid.length, GRID);
  assert.ok(grid.every((row) => row.length === GRID));
  const keys = new Set(grid.flat());
  assert.ok(keys.has("b"));
  assert.ok(keys.has("d"));
  assert.ok(!keys.has(undefined));
  // corners stay transparent so the sprite has breathing room
  assert.equal(grid[0][0], 0);
  assert.equal(grid[0][GRID - 1], 0);
  assert.equal(grid[GRID - 1][0], 0);
  assert.equal(grid[GRID - 1][GRID - 1], 0);
  for (let y = 0; y < GRID; y++) {
    assert.equal(grid[y][0], 0);
    assert.equal(grid[y][GRID - 1], 0);
  }
});

test("renderPixels is deterministic, transparent background, RGBA", () => {
  const state = createState("포근한 고양이 123");
  const a = renderPixels(state, 0);
  const b = renderPixels(state, 0);
  assert.ok(a instanceof Uint8ClampedArray);
  assert.equal(a.length, GRID * GRID * 4);
  assert.deepEqual(a, b);
  assert.equal(a[3], 0, "top-left pixel is transparent");
  assert.equal(a[(GRID - 1) * GRID * 4 + 4 * (GRID - 1) + 3], 0, "bottom-right transparent");
  assert.ok(countOpaque(a) > 60, "sprite has plenty of visible pixels");
  assert.equal(a[0], 0);
});

test("palette edits are reflected in rendered pixels", () => {
  const state = setPaletteColor(createState("용감한 참새 456"), 0, "#ff0000");
  const px = renderPixels(state, 0);
  assert.ok(hasColor(px, [255, 0, 0]), "body pixels use the edited color");
  assert.ok(hasColor(px, [255, 255, 255]), "eye highlight stays white");
  const other = renderPixels(createState("용감한 참새 456"), 0);
  assert.notDeepEqual(px, other);
  // palette[4] draws the outline
  const detail = setPaletteColor(createState("용감한 참새 456"), 4, "#00ff00");
  assert.ok(hasColor(renderPixels(detail, 0), [0, 255, 0]));
});

test("all 625 part combinations render a valid outlined sprite", () => {
  const base = createState("씨앗 조합");
  let count = 0;
  for (let head = 0; head < 5; head++) {
    for (let eyes = 0; eyes < 5; eyes++) {
      for (let ears = 0; ears < 5; ears++) {
        for (let body = 0; body < 5; body++) {
          const state = { ...base, parts: { head, eyes, ears, body } };
          for (let frame = 0; frame < IDLE_FRAMES; frame++) {
            const px = renderPixels(state, frame);
            const opaque = countOpaque(px);
            assert.ok(opaque > 50, `combo ${head}/${eyes}/${ears}/${body} frame ${frame}`);
            assert.ok(opaque < GRID * GRID - 4, "some margin remains");
          }
          count++;
        }
      }
    }
  }
  assert.equal(count, 625);
});

test("every eye style shows eye-colored pixels", () => {
  const base = setPaletteColor(createState("눈 확인"), 2, "#00ffff");
  for (let eyes = 0; eyes < 5; eyes++) {
    const px = renderPixels({ ...base, parts: { ...base.parts, eyes } }, 0);
    assert.ok(hasColor(px, [0, 255, 255]), `eye style ${eyes}`);
    if (eyes === 1 || eyes === 3 || eyes === 4) {
      assert.ok(hasColor(px, [255, 255, 255]), `eye style ${eyes} has highlight`);
    }
  }
});

test("idle frames animate and blink", () => {
  const state = createState("졸린 두부 55");
  const frames = Array.from({ length: IDLE_FRAMES }, (_, f) => renderPixels(state, f));
  assert.deepEqual(BOB, [0, -1, -1, 0]);
  assert.deepEqual(BLINK, [false, false, true, false]);
  assert.notDeepEqual(frames[0], frames[1], "bob frame moves");
  assert.notDeepEqual(frames[1], frames[2], "blink frame differs");
  assert.notDeepEqual(frames[0], frames[2]);
  assert.notDeepEqual(frames[0], frames[1]);
  for (const frame of frames) assert.ok(countOpaque(frame) > 60);
  assert.deepEqual(renderPixels(state, 4), frames[0], "frame index wraps");
  assert.deepEqual(renderPixels(state, -1), frames[3], "negative frame index wraps");
});

test("renderSpriteSheet lays four frames side by side", () => {
  const state = createState("별빛 두부 7");
  const sheet = renderSpriteSheet(state);
  assert.equal(sheet.width, GRID * IDLE_FRAMES);
  assert.equal(sheet.height, GRID);
  assert.equal(sheet.data.length, sheet.width * sheet.height * 4);
  for (let f = 0; f < IDLE_FRAMES; f++) {
    const frame = renderPixels(state, f);
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        const src = (y * GRID + x) * 4;
        const dst = (y * sheet.width + f * GRID + x) * 4;
        for (let c = 0; c < 4; c++) {
          assert.equal(sheet.data[dst + c], frame[src + c]);
        }
      }
    }
  }
  const transparentColumn = (x) => {
    for (let y = 0; y < GRID; y++) if (sheet.data[(y * sheet.width + x) * 4 + 3] !== 0) return false;
    return true;
  };
  assert.ok(transparentColumn(0), "first column is transparent margin");
  assert.ok(transparentColumn(sheet.width - 1), "last column is transparent margin");
});

test("missing or broken palette falls back safely", () => {
  const state = createState("안전한 렌더");
  const broken = { ...state, palette: ["not-a-color", null, undefined, "#111", "#22"] };
  const px = renderPixels(broken, 0);
  assert.ok(countOpaque(px) > 60);
  const empty = renderPixels({ parts: {}, palette: [] }, 0);
  assert.ok(countOpaque(empty) > 60);
});
