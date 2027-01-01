function hash(x, y) {
  let n = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
  n = (n ^ (n >>> 13)) * 1274126177;
  n = n ^ (n >>> 16);
  return ((n >>> 0) % 1000) / 1000;
}

function lerp(a, b, t) {
  return Math.round(a + (b - a) * t);
}

function mix(c1, c2, t) {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
}

function shade(c, d) {
  return [Math.max(0, Math.min(255, c[0] + d)), Math.max(0, Math.min(255, c[1] + d)), Math.max(0, Math.min(255, c[2] + d))];
}

export function makeSampleSprite() {
  const W = 40;
  const H = 40;
  const data = new Uint8ClampedArray(W * H * 4);
  const set = (x, y, c, a = 255) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const o = (y * W + x) * 4;
    data[o] = c[0];
    data[o + 1] = c[1];
    data[o + 2] = c[2];
    data[o + 3] = a;
  };
  const rect = (x0, y0, x1, y1, c) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, c);
  };

  for (let y = 0; y < 27; y++) {
    const c = mix([10, 16, 42], [38, 58, 100], y / 26);
    rect(0, y, W - 1, y, y % 5 === 4 ? shade(c, -3) : c);
  }
  const stars = [
    [2, 2, 150], [7, 4, 210], [12, 1, 170], [18, 3, 230], [24, 1, 140], [29, 4, 200],
    [35, 2, 180], [38, 6, 120], [5, 9, 130], [22, 7, 160], [33, 9, 220], [15, 7, 120],
  ];
  for (const [x, y, v] of stars) set(x, y, [v, Math.min(255, v + 12), 255]);

  for (let x = 0; x < W; x++) {
    const ridge1 = 14 + Math.round(2 * Math.sin(x * 0.4) + 1.2 * Math.sin(x * 0.17 + 1.3));
    for (let y = ridge1; y <= 26; y++) set(x, y, [21, 44, 46]);
    const ridge2 = 19 + Math.round(1.6 * Math.sin(x * 0.5 + 2.1));
    for (let y = ridge2; y <= 26; y++) set(x, y, [19, 50, 42]);
  }

  for (let y = 27; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const n = (hash(x, y) - 0.5) * 18;
      const depth = (y - 27) * 0.9;
      set(x, y, shade([48, 82, 52], n - depth));
    }
  }

  for (let y = 29; y < H; y++) {
    const half = 1.4 + (y - 29) * 0.2;
    for (let x = 0; x < W; x++) {
      const d = Math.abs(x - 20.3);
      if (d <= half) {
        const edge = d > half - 0.95;
        const n = (hash(x * 3, y * 5) - 0.5) * 20;
        set(x, y, shade(edge ? [84, 76, 62] : [120, 108, 86], n));
      }
    }
  }

  const tufts = [[9, 31], [11, 35], [15, 33], [27, 34], [24, 37], [14, 38], [28, 38], [8, 37], [37, 35], [34, 38]];
  for (const [x, y] of tufts) {
    set(x, y, [80, 122, 70]);
    set(x + 1, y, [66, 106, 60]);
    set(x - 1, y - 1, [92, 134, 78]);
  }

  const foliage = (cx, cy, r, base, light, dark) => {
    for (let y = Math.floor(cy - r) - 1; y <= Math.ceil(cy + r) + 1; y++) {
      for (let x = Math.floor(cx - r) - 1; x <= Math.ceil(cx + r) + 1; x++) {
        if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) > r) continue;
        const side = (x + 0.5 - cx) + (y + 0.5 - cy);
        let c = base;
        if (side < -r * 0.35 && hash(x, y) > 0.25) c = light;
        else if (side > r * 0.45) c = dark;
        set(x, y, c);
      }
    }
  };

  rect(4, 20, 5, 29, [72, 48, 31]);
  set(4, 20, [92, 64, 42]);
  set(5, 20, [56, 36, 24]);
  foliage(5, 15.5, 5.2, [24, 72, 48], [40, 100, 62], [15, 50, 36]);
  foliage(8, 18.5, 3.4, [24, 72, 48], [38, 94, 58], [15, 50, 36]);
  foliage(3, 19, 3.2, [22, 66, 44], [36, 92, 58], [14, 46, 34]);

  foliage(33, 29.5, 3.4, [28, 76, 50], [46, 108, 66], [18, 54, 38]);
  foliage(35.5, 31.5, 2.7, [26, 70, 48], [42, 100, 62], [17, 50, 36]);
  foliage(31, 31.5, 2.2, [26, 70, 48], [42, 100, 62], [17, 50, 36]);

  rect(24, 4, 26, 10, [92, 84, 96]);
  for (let y = 4; y <= 10; y++) {
    if (y % 2 === 0) set(26, y, [70, 64, 76]);
    if (y === 4) set(25, y, [126, 116, 128]);
  }

  rect(13, 15, 27, 29, [168, 120, 68]);
  for (let x = 13; x <= 27; x++) {
    for (let y = 15; y <= 29; y++) {
      let c = [168, 120, 68];
      if (x >= 24) c = [142, 100, 56];
      else if (x % 4 === 0) c = [152, 106, 60];
      if (y % 5 === 0 && x < 24) c = shade(c, -8);
      set(x, y, c);
    }
  }

  for (let y = 8; y <= 15; y++) {
    const half = Math.round(3 + (y - 8) * 1.15);
    for (let x = 20 - half; x <= 20 + half; x++) {
      let c = x < 20 ? [146, 64, 54] : [108, 42, 38];
      if ((y === 8 || y === 12) && x !== 20 - half) c = shade(c, -10);
      if (Math.abs(x - 20) === half || y === 15) c = [78, 32, 30];
      else if (y % 2 === 0 && x % 5 === 0) c = shade(c, 8);
      set(x, y, c);
    }
  }

  rect(18, 21, 21, 29, [60, 38, 24]);
  rect(19, 22, 20, 29, [92, 58, 32]);
  set(19, 25, [70, 43, 24]);
  set(20, 27, [226, 178, 80]);
  set(20, 25, [70, 43, 24]);

  for (const wx of [14, 23]) {
    rect(wx, 18, wx + 3, 21, [66, 42, 26]);
    rect(wx + 1, 19, wx + 2, 20, [255, 206, 112]);
    set(wx + 1, 19, [255, 234, 168]);
    rect(wx - 1, 22, wx + 4, 22, [82, 54, 32]);
  }

  rect(29, 17, 32, 20, [80, 56, 36]);
  rect(30, 18, 31, 19, [255, 204, 104]);
  set(30, 18, [255, 238, 176]);
  set(29, 16, [58, 40, 28]);
  set(30, 16, [58, 40, 28]);
  set(31, 16, [58, 40, 28]);
  set(32, 16, [58, 40, 28]);
  rect(30, 21, 31, 29, [72, 52, 36]);
  for (let y = 21; y <= 29; y++) set(30, y, [92, 68, 46]);

  return { width: W, height: H, data };
}
