// Tiny Robot Coffee Buddy — procedural art entry for make.fun
// Draws one square PNG (1024x1024) of the cutest tiny robot buddy
// holding a cup of coffee. Node stdlib only (node:fs, node:zlib).
import { writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";

const W = 1024;
const H = 1024;

// ---- tiny rasterizer -------------------------------------------------
type RGB = [number, number, number];

const buf = new Uint8Array(W * H * 4); // RGBA, starts transparent black

function setPx(x: number, y: number, c: RGB, a = 255): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 4;
  if (a === 255) {
    buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; buf[i + 3] = 255;
    return;
  }
  const inv = 255 - a;
  buf[i] = (c[0] * a + buf[i] * inv) / 255 | 0;
  buf[i + 1] = (c[1] * a + buf[i + 1] * inv) / 255 | 0;
  buf[i + 2] = (c[2] * a + buf[i + 2] * inv) / 255 | 0;
  buf[i + 3] = 255;
}

function disc(cx: number, cy: number, r: number, c: RGB, a = 255): void {
  const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(W - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(H - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      if (dx * dx + dy * dy <= r * r) setPx(x, y, c, a);
    }
  }
}

function rect(x0: number, y0: number, x1: number, y1: number, c: RGB, a = 255): void {
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(H, Math.ceil(y1)); y++)
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(W, Math.ceil(x1)); x++)
      setPx(x, y, c, a);
}

// Rounded rectangle via distance to inner box.
function rrect(cx: number, cy: number, w: number, h: number, r: number, c: RGB, a = 255): void {
  const x0 = Math.max(0, Math.floor(cx - w / 2)), x1 = Math.min(W - 1, Math.ceil(cx + w / 2));
  const y0 = Math.max(0, Math.floor(cy - h / 2)), y1 = Math.min(H - 1, Math.ceil(cy + h / 2));
  const ix0 = cx - w / 2 + r, ix1 = cx + w / 2 - r;
  const iy0 = cy - h / 2 + r, iy1 = cy + h / 2 - r;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const qx = Math.max(ix0 - px, 0, px - ix1);
      const qy = Math.max(iy0 - py, 0, py - iy1);
      if (qx * qx + qy * qy <= r * r) setPx(x, y, c, a);
    }
  }
}

// Thick line segment (capsule) — used for arms, antenna, steam.
function capsule(x0: number, y0: number, x1: number, y1: number, th: number, c: RGB, a = 255): void {
  const dx = x1 - x0, dy = y1 - y0;
  const len2 = dx * dx + dy * dy;
  const r = th / 2;
  const bx0 = Math.max(0, Math.floor(Math.min(x0, x1) - r));
  const bx1 = Math.min(W - 1, Math.ceil(Math.max(x0, x1) + r));
  const by0 = Math.max(0, Math.floor(Math.min(y0, y1) - r));
  const by1 = Math.min(H - 1, Math.ceil(Math.max(y0, y1) + r));
  for (let y = by0; y <= by1; y++) {
    for (let x = bx0; x <= bx1; x++) {
      const px = x + 0.5, py = y + 0.5;
      let t = len2 === 0 ? 0 : ((px - x0) * dx + (py - y0) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const nx = px - (x0 + t * dx), ny = py - (y0 + t * dy);
      if (nx * nx + ny * ny <= r * r) setPx(x, y, c, a);
    }
  }
}

// Filled ellipse.
function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, a = 255): void {
  const x0 = Math.max(0, Math.floor(cx - rx)), x1 = Math.min(W - 1, Math.ceil(cx + rx));
  const y0 = Math.max(0, Math.floor(cy - ry)), y1 = Math.min(H - 1, Math.ceil(cy + ry));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
      if (dx * dx + dy * dy <= 1) setPx(x, y, c, a);
    }
  }
}

// Filled triangle (scanline) — used for hearts.
function triangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB, a = 255): void {
  const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
  const maxY = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
  for (let y = minY; y <= maxY; y++) {
    const pts: number[] = [];
    const edges: Array<[number, number, number, number]> = [[x0, y0, x1, y1], [x1, y1, x2, y2], [x2, y2, x0, y0]];
    for (const [ax, ay, bx, by] of edges) {
      if ((ay <= y + 0.5 && by > y + 0.5) || (by <= y + 0.5 && ay > y + 0.5)) {
        pts.push(ax + ((y + 0.5 - ay) / (by - ay)) * (bx - ax));
      }
    }
    if (pts.length < 2) continue;
    const xa = Math.max(0, Math.floor(Math.min(...pts)));
    const xb = Math.min(W - 1, Math.ceil(Math.max(...pts)));
    for (let x = xa; x <= xb; x++) setPx(x, y, c, a);
  }
}

// A proper little heart: two top discs + a downward triangle.
function heart(cx: number, cy: number, s: number, c: RGB, a = 220): void {
  disc(cx - s * 0.42, cy - s * 0.18, s * 0.52, c, a);
  disc(cx + s * 0.42, cy - s * 0.18, s * 0.52, c, a);
  triangle(cx - s * 0.88, cy - s * 0.05, cx + s * 0.88, cy - s * 0.05, cx, cy + s * 0.95, c, a);
}

// Smooth vertical gradient background.
function vgrad(top: RGB, bottom: RGB): void {
  for (let y = 0; y < H; y++) {
    const t = y / (H - 1);
    const c: RGB = [
      Math.round(top[0] + (bottom[0] - top[0]) * t),
      Math.round(top[1] + (bottom[1] - top[1]) * t),
      Math.round(top[2] + (bottom[2] - top[2]) * t),
    ];
    for (let x = 0; x < W; x++) setPx(x, y, c);
  }
}

// ---- minimal PNG encoder (stdlib zlib) -------------------------------
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length);
  return out;
}

function encodePNG(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(H * (1 + W * 4));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 4)] = 0; // filter: none
    Buffer.from(buf.buffer, y * W * 4, W * 4).copy(raw, y * (1 + W * 4) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---- the scene: a tiny robot buddy with its coffee -------------------
// Palette: warm cream + honey + terracotta + soft teal accents.
const CREAM: RGB = [255, 244, 224];
const CREAM_D: RGB = [250, 228, 196];
const HONEY: RGB = [244, 180, 96];
const TERRA: RGB = [214, 110, 72];
const TERRA_D: RGB = [186, 84, 52];
const TEAL: RGB = [96, 178, 168];
const TEAL_D: RGB = [66, 140, 130];
const INK: RGB = [58, 44, 38];
const BLUSH: RGB = [246, 150, 130];
const COFFEE: RGB = [122, 74, 42];
const LATTE: RGB = [214, 164, 110];
const WHITE: RGB = [255, 253, 248];
const STEAM: RGB = [255, 255, 255];

function drawScene(): void {
  // Warm morning gradient sky.
  vgrad([255, 236, 205], [255, 214, 176]);

  // Big soft sun glow behind the robot (spotlight so it is the subject).
  disc(512, 500, 330, [255, 226, 178], 110);
  disc(512, 500, 300, [255, 232, 196], 130);

  // Floating sparkles / coffee beans in the air.
  const sparkles: Array<[number, number, number]> = [
    [180, 210, 10], [840, 180, 12], [880, 420, 9], [150, 480, 8],
    [790, 760, 10], [220, 780, 9], [700, 130, 8], [330, 130, 7],
  ];
  for (const [x, y, r] of sparkles) disc(x, y, r, HONEY, 170);
  // Two little coffee beans.
  ellipse(918, 798, 16, 22, COFFEE, 220);
  capsule(910, 782, 926, 814, 5, LATTE, 230);
  ellipse(150, 660, 13, 18, COFFEE, 200);
  capsule(144, 646, 156, 674, 4, LATTE, 220);

  // Ground shadow under the robot.
  ellipse(512, 872, 250, 42, [214, 140, 90], 90);

  // ---- robot ----
  // Antenna with glowing tip.
  capsule(512, 250, 512, 300, 14, TEAL_D);
  disc(512, 238, 26, HONEY);
  disc(512, 238, 14, [255, 214, 140]);

  // Little ear discs.
  disc(308, 470, 26, TEAL);
  disc(716, 470, 26, TEAL);
  disc(308, 470, 14, TEAL_D);
  disc(716, 470, 14, TEAL_D);

  // Head: big round dome, cream with a teal cap on top.
  disc(512, 470, 205, CREAM);
  // Teal cap on top of the head.
  ellipse(512, 330, 150, 62, TEAL);
  ellipse(512, 300, 150, 40, TEAL);

  // Body: rounded capsule below the head.
  rrect(512, 700, 330, 240, 90, CREAM);
  // Belly panel.
  rrect(512, 720, 210, 150, 60, CREAM_D);
  // Belly buttons.
  disc(512, 690, 16, TERRA);
  disc(512, 740, 16, HONEY);
  disc(512, 790, 16, TEAL);

  // Little feet.
  ellipse(430, 838, 62, 30, TEAL_D);
  ellipse(594, 838, 62, 30, TEAL_D);

  // Left arm: waving hello.
  capsule(330, 640, 240, 520, 34, CREAM);
  disc(240, 520, 26, CREAM);
  // Waving hand fingers.
  capsule(228, 500, 200, 470, 16, CREAM);
  capsule(244, 496, 226, 460, 16, CREAM);
  capsule(260, 496, 252, 458, 16, CREAM);

  // Face: big happy eyes.
  disc(438, 470, 42, INK); // left eye
  disc(586, 470, 42, INK); // right eye
  disc(452, 454, 15, WHITE); // sparkle left
  disc(600, 454, 15, WHITE); // sparkle right
  disc(430, 484, 7, WHITE);
  disc(578, 484, 7, WHITE);
  // Rosy cheeks.
  ellipse(372, 540, 34, 22, BLUSH, 210);
  ellipse(652, 540, 34, 22, BLUSH, 210);
  // Smile: a wide happy arc (drawn as a thick curve of dots).
  for (let a = 0.15 * Math.PI; a <= 0.85 * Math.PI; a += 0.02) {
    const x = 512 + Math.cos(a) * 62;
    const y = 540 + Math.sin(a) * 42;
    disc(x, y, 9, INK);
  }

  // ---- coffee cup, held in the robot's right arm ----
  // Arm reaching to the cup.
  capsule(694, 640, 780, 700, 34, CREAM);
  disc(780, 700, 24, CREAM);
  // Cup body: warm terracotta with a cream band.
  rrect(812, 690, 150, 150, 26, TERRA);
  rrect(812, 660, 150, 46, 22, WHITE);
  // Latte heart on the cup.
  heart(812, 712, 34, WHITE, 255);
  // Cup handle.
  capsule(890, 660, 928, 690, 20, TERRA_D);
  capsule(928, 690, 890, 740, 20, TERRA_D);
  // Steam curls rising from the cup: thin, wavy, soft.
  capsule(782, 636, 766, 606, 8, STEAM, 190);
  capsule(766, 606, 786, 574, 8, STEAM, 160);
  capsule(786, 574, 772, 548, 8, STEAM, 130);
  capsule(842, 636, 858, 606, 8, STEAM, 190);
  capsule(858, 606, 840, 574, 8, STEAM, 160);
  capsule(840, 574, 854, 550, 8, STEAM, 130);
  capsule(812, 640, 806, 606, 8, STEAM, 150);
  capsule(806, 606, 816, 578, 8, STEAM, 120);

  // A few tiny hearts floating near the robot, for warmth.
  heart(250, 330, 26, TERRA);
  heart(800, 300, 20, TERRA);
}

function main(): void {
  drawScene();
  mkdirSync("/output", { recursive: true });
  writeFileSync("/output/entry.png", encodePNG());
  console.log("wrote /output/entry.png");
}

main();
