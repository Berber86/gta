import * as THREE from "three";
import { SHOP_SIGNS, SHOP_STYLES, type ShopKind, type ShopStyle } from "./layout";
import { BOARD_ATLAS, BOARD_KINDS, boardRect, type BoardKind } from "./boards";
import { Random } from "../graphics/random";

interface Surface {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
}

function surface(width: number, height: number): Surface {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not create storefront texture");
  return { canvas, ctx, width, height };
}

function asTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function rect(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function ellipse(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, rx: number, ry: number) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawRoom({ ctx, width: w, height: h }: Surface, style: ShopStyle) {
  // Deep recessed ceiling and shaded back wall for real architectural depth
  const wall = ctx.createLinearGradient(0, 0, 0, h);
  wall.addColorStop(0.0, "#242725");
  wall.addColorStop(0.18, "#4c4a42");
  wall.addColorStop(0.66, "#7b705c");
  wall.addColorStop(1.0, "#312e29");
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, w, h);

  // Perspective return side walls + tiled / hardwood recessed floor
  ctx.fillStyle = "rgba(18,22,22,.56)";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w * 0.08, h * 0.14);
  ctx.lineTo(w * 0.08, h * 0.75);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(w, 0);
  ctx.lineTo(w * 0.92, h * 0.14);
  ctx.lineTo(w * 0.92, h * 0.75);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#3c3932";
  ctx.beginPath();
  ctx.moveTo(w * 0.08, h * 0.75);
  ctx.lineTo(w * 0.92, h * 0.75);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Back wall wainscot paneling & fascia trim
  rect(ctx, style.background, w * 0.085, h * 0.14, w * 0.83, h * 0.045);
  rect(ctx, "rgba(255,244,225,0.08)", w * 0.085, h * 0.56, w * 0.83, 5);
  rect(ctx, "rgba(28,25,21,0.34)", w * 0.085, h * 0.57, w * 0.83, h * 0.18);

  // Architectural conical pendant fixtures with soft downward warm wash (not giant flat discs)
  for (let i = 0; i < 6; i++) {
    const x = w * (0.16 + i * 0.136);
    const glow = ctx.createRadialGradient(x, h * 0.24, 4, x, h * 0.30, 82);
    glow.addColorStop(0, "rgba(255,224,160,0.28)");
    glow.addColorStop(0.5, "rgba(255,210,138,0.09)");
    glow.addColorStop(1, "rgba(255,200,120,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(x - 84, h * 0.12, 168, 170);

    rect(ctx, "#232624", x - 1.5, 0, 3, h * 0.13);
    ctx.fillStyle = "#2b2f2d";
    ctx.beginPath();
    ctx.moveTo(x - 5, h * 0.13);
    ctx.lineTo(x + 5, h * 0.13);
    ctx.lineTo(x + 14, h * 0.185);
    ctx.lineTo(x - 14, h * 0.185);
    ctx.closePath();
    ctx.fill();
    ellipse(ctx, "#ffdca0", x, h * 0.188, 6.5, 3.2);
  }
}

function drawShelves(ctx: CanvasRenderingContext2D, style: ShopStyle, random: Random, w: number) {
  const x0 = w * 0.11;
  const shelfWidth = w * 0.78;
  rect(ctx, "#463d33", x0, 102, shelfWidth, 224);
  for (let row = 0; row < 4; row++) {
    const y = 148 + row * 52;
    rect(ctx, "#2b2621", x0, y, shelfWidth, 8);
    const cols = Math.floor(shelfWidth / 40);
    for (let column = 0; column < cols; column++) {
      const x = x0 + 16 + column * 40;
      const itemHeight = 18 + random.range(0, 18);
      const color = [style.accent, "#ccb28f", "#66776f", "#a06d54"][random.integer(0, 4)];
      rect(ctx, color, x, y - itemHeight, 12 + random.range(0, 7), itemHeight);
      rect(ctx, "rgba(245,232,204,.38)", x + 2, y - itemHeight + 4, 7, 3);
    }
  }
}

function drawCafe(ctx: CanvasRenderingContext2D, style: ShopStyle, w: number) {
  // Chalkboard menu & framed prints on back wall
  for (const bx of [w * 0.22, w * 0.45, w * 0.70]) {
    rect(ctx, "#2b302d", bx, 114, 210, 108);
    rect(ctx, "#665542", bx - 5, 109, 220, 6);
    for (let row = 0; row < 4; row++) {
      rect(ctx, "rgba(242,232,210,0.45)", bx + 18, 132 + row * 20, 110 + ((row * 37) % 60), 4);
    }
  }
  // Long wood & slate espresso bar spanning the room
  const barX = w * 0.12;
  const barW = w * 0.76;
  rect(ctx, "#4a382b", barX, 256, barW, 118);
  rect(ctx, "#b89068", barX - 8, 248, barW + 16, 12);
  // Espresso machine & glass pastry display
  rect(ctx, "#2e3434", w * 0.23, 198, 170, 50);
  rect(ctx, "#a8aba6", w * 0.245, 208, 140, 24);
  rect(ctx, "rgba(182,212,214,0.34)", w * 0.56, 200, 190, 48);
  rect(ctx, "#d8c2a0", w * 0.57, 222, 170, 5);
  // Counter mugs & canisters
  for (const x of [w * 0.37, w * 0.43, w * 0.49, w * 0.72, w * 0.78]) {
    rect(ctx, "#dcd1be", x - 9, 226, 18, 22);
    ellipse(ctx, style.accent, x, 226, 8, 3);
  }
  // Bar stools along foreground
  for (let i = 0; i < 6; i++) {
    const x = w * (0.20 + i * 0.12);
    rect(ctx, "#2b2622", x - 4, 344, 8, 72);
    rect(ctx, "#a88864", x - 22, 336, 44, 10);
  }
}

function drawMarket(ctx: CanvasRenderingContext2D, style: ShopStyle, random: Random, w: number) {
  drawShelves(ctx, style, random, w);
  for (let i = 0; i < 6; i++) {
    const x = w * 0.13 + i * (w * 0.13);
    rect(ctx, "#7e5e44", x, 316, 180, 64);
    rect(ctx, "#aa8058", x, 310, 180, 9);
    for (let j = 0; j < 9; j++) {
      const color = ["#b8513d", "#c9a34e", "#76914a"][j % 3];
      ellipse(ctx, color, x + 16 + j * 18, 306 - (j % 2) * 4, 7, 7);
    }
  }
}

function drawBooks(ctx: CanvasRenderingContext2D, style: ShopStyle, random: Random, w: number) {
  drawShelves(ctx, style, random, w);
  for (const tx of [w * 0.25, w * 0.60]) {
    rect(ctx, "#6d5039", tx, 338, 300, 12);
    rect(ctx, "#3f3229", tx + 18, 350, 10, 68);
    rect(ctx, "#3f3229", tx + 272, 350, 10, 68);
    for (let i = 0; i < 6; i++) rect(ctx, ["#b09774", "#62706e", "#a26b52"][i % 3], tx + 28 + i * 42, 326 - (i % 2) * 5, 32, 10);
  }
}

function drawFlorist(ctx: CanvasRenderingContext2D, random: Random, w: number) {
  // Back botanical wall shelving & hanging ferns
  rect(ctx, "#3d4c41", w * 0.12, 128, w * 0.76, 110);
  for (let i = 0; i < 12; i++) {
    const x = w * 0.16 + i * (w * 0.062);
    rect(ctx, "#695240", x - 14, 212, 28, 22);
    for (let b = 0; b < 5; b++) {
      ellipse(ctx, b % 2 ? "#4a6c43" : "#628652", x + random.signed(12), 198 + random.signed(10), 11, 13);
    }
  }
  // Tiered cedar flower display bench
  rect(ctx, "#725944", w * 0.11, 324, w * 0.78, 56);
  rect(ctx, "#8c6f56", w * 0.11, 314, w * 0.78, 12);
  for (let i = 0; i < 20; i++) {
    const x = w * 0.14 + i * (w * 0.037);
    const vaseCol = i % 3 === 0 ? "#b89a78" : i % 3 === 1 ? "#6f7f75" : "#a8705b";
    rect(ctx, vaseCol, x - 9, 280, 18, 34);
    rect(ctx, "#4e643c", x - 1.5, 240, 3, 40);
    for (let j = 0; j < 4; j++) {
      const color = ["#cfa09a", "#dcc798", "#cc896e", "#bba9b8"][random.integer(0, 4)];
      ellipse(ctx, color, x + random.signed(9), 240 + random.signed(10), 6, 8);
    }
  }
}

function drawDiner(ctx: CanvasRenderingContext2D, w: number) {
  // Retro menu boards & chrome diner trim
  for (const bx of [w * 0.24, w * 0.62]) {
    rect(ctx, "#473d38", bx, 136, 260, 88);
    rect(ctx, "#c6ae8a", bx + 12, 146, 236, 68);
    rect(ctx, "#8c4a3c", bx + 22, 162, 150, 6);
    rect(ctx, "#52463d", bx + 22, 180, 190, 6);
  }
  // Long diner counter + chrome edge + red diner stools
  rect(ctx, "#8c5740", w * 0.11, 268, w * 0.78, 108);
  rect(ctx, "#dec7a8", w * 0.105, 258, w * 0.79, 13);
  for (let i = 0; i < 10; i++) {
    const x = w * 0.16 + i * (w * 0.074);
    rect(ctx, "#727572", x - 4, 344, 8, 72);
    ellipse(ctx, "#b85246", x, 342, 18, 7);
  }
}

function torsoPath(ctx: CanvasRenderingContext2D, x: number, shoulder: number, s: number) {
  const halfTop = s * 0.185;
  const waist = shoulder + s * 0.33;
  const halfWaist = s * 0.155;
  const hem = shoulder + s * 0.78;
  const halfHem = s * 0.17;
  ctx.beginPath();
  ctx.moveTo(x - halfTop * 0.5, shoulder - s * 0.035);
  ctx.quadraticCurveTo(x - halfTop, shoulder + s * 0.01, x - halfTop, shoulder + s * 0.055);
  ctx.lineTo(x - halfWaist * 1.04, waist);
  ctx.lineTo(x - halfHem, hem);
  ctx.quadraticCurveTo(x, hem + s * 0.03, x + halfHem, hem);
  ctx.lineTo(x + halfWaist * 1.04, waist);
  ctx.lineTo(x + halfTop, shoulder + s * 0.055);
  ctx.quadraticCurveTo(x + halfTop, shoulder + s * 0.01, x + halfTop * 0.5, shoulder - s * 0.035);
  ctx.quadraticCurveTo(x, shoulder - s * 0.075, x - halfTop * 0.5, shoulder - s * 0.035);
  ctx.closePath();
}

/**
 * A headless tailoring dummy: gradient-shaded volume, lapels, placket and a
 * weighted stand. Flat hanger glyphs read as stickers on glass.
 */
function mannequin(
  ctx: CanvasRenderingContext2D,
  x: number,
  base: number,
  s: number,
  coat: string,
  trim: string,
  accent: string,
) {
  const shoulder = base - s;
  const hem = shoulder + s * 0.78;
  // Soft contact shadow so the dummy stands on the plinth.
  ellipse(ctx, "rgba(12,11,10,.40)", x, base + s * 0.012, s * 0.23, s * 0.042);
  // Weighted base and spindle, thinner than the torso so it reads as a stand.
  ellipse(ctx, "#4a423a", x, base - s * 0.012, s * 0.105, s * 0.024);
  rect(ctx, "#8a8071", x - s * 0.013, hem - s * 0.02, s * 0.026, Math.max(base - hem, s * 0.06) + s * 0.01);
  // Neck stub, then the torso.
  rect(ctx, trim, x - s * 0.032, shoulder - s * 0.085, s * 0.064, s * 0.10);
  ellipse(ctx, accent, x, shoulder - s * 0.085, s * 0.036, s * 0.012);
  torsoPath(ctx, x, shoulder, s);
  ctx.fillStyle = coat;
  ctx.fill();
  const shade = ctx.createLinearGradient(x - s * 0.19, 0, x + s * 0.19, 0);
  shade.addColorStop(0, "rgba(8,10,12,.46)");
  shade.addColorStop(0.40, "rgba(8,10,12,0)");
  shade.addColorStop(0.74, "rgba(255,246,232,.15)");
  shade.addColorStop(1, "rgba(6,8,10,.34)");
  ctx.fillStyle = shade;
  ctx.fill();
  // Lapels, placket and buttons: small facets instead of one flat silhouette.
  ctx.fillStyle = "rgba(16,18,20,.34)";
  ctx.beginPath();
  ctx.moveTo(x - s * 0.13, shoulder + s * 0.05);
  ctx.lineTo(x - s * 0.03, shoulder + s * 0.20);
  ctx.lineTo(x - s * 0.115, shoulder + s * 0.23);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x + s * 0.13, shoulder + s * 0.05);
  ctx.lineTo(x + s * 0.03, shoulder + s * 0.20);
  ctx.lineTo(x + s * 0.115, shoulder + s * 0.23);
  ctx.closePath();
  ctx.fill();
  rect(ctx, "rgba(255,246,232,.10)", x - s * 0.008, shoulder + s * 0.22, s * 0.016, s * 0.34);
  for (let i = 0; i < 3; i++) {
    ellipse(ctx, accent, x + s * 0.022, shoulder + s * (0.28 + i * 0.085), s * 0.013, s * 0.013);
  }
  rect(ctx, "rgba(6,8,10,.28)", x - s * 0.14, shoulder + s * 0.30, s * 0.10, s * 0.012);
}

function drawTailor(ctx: CanvasRenderingContext2D, style: ShopStyle, random: Random, w: number) {
  // Recessed bolt shelving on the left of the vitrine.
  rect(ctx, "#332f2a", w * 0.085, 104, w * 0.20, 132);
  for (const shelfY of [152, 214]) {
    rect(ctx, "#584c3f", w * 0.09, shelfY, w * 0.19, 7);
    for (let i = 0; i < 5; i++) {
      const x = w * 0.098 + i * (w * 0.0375);
      const bolt = ["#54606b", "#8a7157", "#3f4a44", style.accent, "#6b5b6e"][(i + (shelfY === 214 ? 2 : 0)) % 5];
      rect(ctx, bolt, x, shelfY - 52, w * 0.030, 52);
      ellipse(ctx, bolt, x + w * 0.015, shelfY - 52, w * 0.015, 6);
      rect(ctx, "rgba(255,240,214,.16)", x + 3, shelfY - 46, 4, 40);
    }
  }
  // Brass-framed fitting mirror on the right wall.
  rect(ctx, "#7c6438", w * 0.735, 112, w * 0.135, 190);
  const glass = ctx.createLinearGradient(w * 0.735, 112, w * 0.87, 302);
  glass.addColorStop(0, "#5c6a6b");
  glass.addColorStop(0.55, "#44504f");
  glass.addColorStop(1, "#6d7b78");
  ctx.fillStyle = glass;
  ctx.fillRect(w * 0.743, 120, w * 0.119, 174);
  ctx.fillStyle = "rgba(226,240,236,.12)";
  ctx.beginPath();
  ctx.moveTo(w * 0.75, 120);
  ctx.lineTo(w * 0.78, 120);
  ctx.lineTo(w * 0.762, 294);
  ctx.lineTo(w * 0.75, 294);
  ctx.closePath();
  ctx.fill();

  // Stone plinth the dummies stand on, with a lit front edge and shadow gap.
  rect(ctx, "#463f36", w * 0.085, 380, w * 0.53, 36);
  rect(ctx, "rgba(238,226,205,.16)", w * 0.085, 380, w * 0.53, 5);
  rect(ctx, "rgba(10,10,10,.32)", w * 0.085, 412, w * 0.53, 5);

  // Warm pool behind each dummy separates it from the back wall.
  const coats = ["#3f4a5c", "#6d5a48", "#2f3a36", style.accent];
  [0.155, 0.265, 0.375, 0.485].forEach((fraction, index) => {
    const x = w * fraction + random.signed(5);
    const pool = ctx.createRadialGradient(x, 250, 10, x, 258, 118);
    pool.addColorStop(0, "rgba(255,226,176,.22)");
    pool.addColorStop(0.55, "rgba(255,216,158,.07)");
    pool.addColorStop(1, "rgba(255,206,140,0)");
    ctx.fillStyle = pool;
    ctx.fillRect(x - 120, 120, 240, 268);
    mannequin(ctx, x, 380, 250 + (index % 2) * 14, coats[index], "#cdbfa6", style.accent);
  });

  // Tailor's bench beyond the plinth: folded cloth, tape measure, shears.
  rect(ctx, "#5c4b39", w * 0.845, 300, w * 0.115, 11);
  for (const bx of [w * 0.855, w * 0.945]) rect(ctx, "#3d322a", bx, 311, 8, 62);
  for (let i = 0; i < 4; i++) {
    rect(ctx, ["#4a5663", "#7d6a55", "#3d4842", "#6d5a6b"][i], w * 0.852, 284 - i * 6, w * 0.10, 6);
  }
  rect(ctx, "rgba(255,246,232,.14)", w * 0.852, 284, w * 0.10, 1.5);
  ctx.strokeStyle = "#c9b489";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w * 0.855, 296);
  ctx.quadraticCurveTo(w * 0.885, 288, w * 0.915, 296);
  ctx.stroke();
  ctx.strokeStyle = "#c9c2b4";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(w * 0.925, 300);
  ctx.lineTo(w * 0.952, 278);
  ctx.moveTo(w * 0.929, 300);
  ctx.lineTo(w * 0.958, 282);
  ctx.stroke();
  ellipse(ctx, "#9d968a", w * 0.9385, 299, 4.5, 4.5);

  // Low tailoring riser in front, so the plinth edge is not a bare band.
  rect(ctx, "#3a352f", w * 0.60, 372, w * 0.10, 30);
  rect(ctx, "rgba(238,226,205,.10)", w * 0.60, 372, w * 0.10, 4);
}

function paintDisplay(kind: ShopKind, target: Surface, style: ShopStyle, seed: number) {
  const { ctx, width: w, height: h } = target;
  const random = new Random(seed);
  drawRoom(target, style);
  switch (kind) {
    case "cafe": drawCafe(ctx, style, w); break;
    case "market": drawMarket(ctx, style, random, w); break;
    case "books": drawBooks(ctx, style, random, w); break;
    case "florist": drawFlorist(ctx, random, w); break;
    case "diner": drawDiner(ctx, w); break;
    case "tailor": drawTailor(ctx, style, random, w); break;
  }
  // Restrained architectural window tint and diagonal daylight reflection streaks.
  rect(ctx, "rgba(38,64,72,.22)", 0, 0, w, h);
  ctx.fillStyle = "rgba(216,232,230,.09)";
  ctx.beginPath();
  ctx.moveTo(w * 0.04, 0);
  ctx.lineTo(w * 0.18, 0);
  ctx.lineTo(w * 0.06, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w * 0.64, 0);
  ctx.lineTo(w * 0.69, 0);
  ctx.lineTo(w * 0.56, h);
  ctx.lineTo(w * 0.51, h);
  ctx.closePath();
  ctx.fill();
}

function paintSign(target: Surface, style: ShopStyle, text?: { name: string; subtitle: string }) {
  const { ctx, width, height } = target;
  rect(ctx, style.background, 0, 0, width, height);
  // Subtle fascia top bevel highlight & bottom recess shadow
  const sheen = ctx.createLinearGradient(0, 0, 0, height);
  sheen.addColorStop(0, "rgba(255,248,234,0.12)");
  sheen.addColorStop(0.5, "rgba(0,0,0,0)");
  sheen.addColorStop(1, "rgba(14,16,18,0.22)");
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = style.accent;
  ctx.lineWidth = 3;
  ctx.strokeRect(6, 6, width - 12, height - 12);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = style.foreground;
  ctx.font = "bold 46px sans-serif";
  ctx.fillText(text?.name ?? style.name, width / 2, height * 0.40, width - 70);
  ctx.font = "19px sans-serif";
  ctx.fillText(text?.subtitle ?? style.subtitle, width / 2, height * 0.79, width - 80);
}

function paintAwning(base: string): THREE.CanvasTexture {
  const s = surface(256, 128);
  const { ctx, width, height } = s;
  rect(ctx, base, 0, 0, width, height);
  // Vertical woven stripe pattern + seam stitching + lower valance fold shadow
  for (let x = 0; x < width; x += 32) {
    rect(ctx, "rgba(255,248,236,0.14)", x + 2, 0, 14, height);
    rect(ctx, "rgba(20,18,16,0.16)", x, 0, 2, height);
  }
  const fold = ctx.createLinearGradient(0, 0, 0, height);
  fold.addColorStop(0, "rgba(255,250,240,0.08)");
  fold.addColorStop(0.75, "rgba(0,0,0,0)");
  fold.addColorStop(1, "rgba(18,14,12,0.32)");
  ctx.fillStyle = fold;
  ctx.fillRect(0, 0, width, height);
  const tex = asTexture(s.canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

/**
 * A roller shutter pulled part way down over a closed bay: ribbed steel, dust
 * in the ribs, rust bleeding out of the joints and a spray tag on the face.
 */
function paintShutter(base: string, tag: string, seed: number): THREE.CanvasTexture {
  const r = new Random(seed);
  const random = () => r.next();
  const s = surface(512, 512);
  const { ctx, width, height } = s;
  rect(ctx, base, 0, 0, width, height);
  // Horizontal ribs, light on the crown and dark in the trough.
  const rib = 13;
  for (let y = 0; y < height; y += rib) {
    rect(ctx, "rgba(255,252,244,0.10)", 0, y, width, 3);
    rect(ctx, "rgba(16,14,12,0.30)", 0, y + rib - 4, width, 4);
  }
  // Dust settles along the bottom edge and in a couple of bands.
  const dust = ctx.createLinearGradient(0, 0, 0, height);
  dust.addColorStop(0, "rgba(28,24,20,0.22)");
  dust.addColorStop(0.62, "rgba(0,0,0,0)");
  dust.addColorStop(1, "rgba(150,138,120,0.24)");
  ctx.fillStyle = dust;
  ctx.fillRect(0, 0, width, height);
  // Rust runs down from the joints.
  for (let i = 0; i < 14; i++) {
    const x = random() * width;
    const top = random() * height * 0.7;
    const length = 24 + random() * 120;
    const gradient = ctx.createLinearGradient(0, top, 0, top + length);
    gradient.addColorStop(0, "rgba(122,66,32,0.42)");
    gradient.addColorStop(1, "rgba(122,66,32,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(x, top, 2 + random() * 4, length);
  }
  // Subtle stencil stripe and architectural notice plate instead of bright squiggles.
  rect(ctx, "rgba(28,30,32,0.22)", 0, height * 0.48, width, 42);
  ctx.fillStyle = tag;
  ctx.globalAlpha = 0.28;
  ctx.fillRect(width * 0.14, height * 0.51, width * 0.72, 10);
  ctx.globalAlpha = 1;
  // A notice taped up at eye level, the way a closed shop explains itself.
  rect(ctx, "rgba(232,226,208,0.9)", width * 0.5 - 58, height * 0.66, 116, 74);
  for (let line = 0; line < 5; line++) {
    rect(ctx, "rgba(60,58,54,0.65)", width * 0.5 - 44, height * 0.66 + 12 + line * 12, 88 - (line % 2) * 26, 3);
  }
  // Bottom rail and a padlock.
  rect(ctx, "rgba(20,20,22,0.55)", 0, height - 22, width, 22);
  rect(ctx, "rgba(196,182,150,0.5)", width / 2 - 7, height - 34, 14, 16);
  const tex = asTexture(s.canvas);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Shop floor: boards running across the frontage, joints and a little wear.
 * Kept light and neutral so each room's own tint colours it.
 *
 * The canvas is 512 px square and covers two metres, so a board is 12.5 cm
 * wide and up to two metres long - the scale of real floorboards rather than
 * the fat planks a 256 px tile was giving. Every joint is drawn twice, at `x`
 * and `x - width`, so the tile wraps without a seam.
 */
function paintShopFloor(): THREE.CanvasTexture {
  const s = surface(512, 512);
  const { ctx, width, height } = s;
  rect(ctx, "#c3b8a6", 0, 0, width, height);
  const r = new Random(4409);
  const plank = 32;
  for (let y = 0; y < height; y += plank) {
    // Each board is a touch lighter or darker than its neighbour.
    // One lightness per board: pulling red, green and blue apart gave the
    // floor a pink-and-green cast, not a worn one.
    const tone = r.chance(0.5) ? 250 : 44;
    rect(ctx, `rgba(${tone},${tone - 6},${tone - 16},${0.02 + r.next() * 0.05})`, 0, y, width, plank - 1);
    rect(ctx, "rgba(44,34,24,0.52)", 0, y + plank - 3, width, 3);
    rect(ctx, "rgba(255,248,232,0.12)", 0, y, width, 1);
    // Grain: a couple of hairs per board, wandering the full length.
    for (let i = 0; i < 4; i++) {
      const gy = y + 3 + r.next() * (plank - 8);
      ctx.strokeStyle = `rgba(70,54,38,${0.08 + r.next() * 0.07})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(width * 0.3, gy + (r.next() - 0.5) * 3, width * 0.7, gy + (r.next() - 0.5) * 3, width, gy);
      ctx.stroke();
    }
    // Board ends, staggered so the joins never line up into a ladder.
    const seam = ((y / plank) % 4) * width * 0.25 + r.next() * width * 0.08;
    rect(ctx, "rgba(48,38,28,0.3)", seam, y, 2, plank);
    if (seam < 8) rect(ctx, "rgba(48,38,28,0.3)", seam + width, y, 2, plank);
  }
  // Fine dust and scuffs, wrapped the same way.
  for (let i = 0; i < 220; i++) {
    const x = r.next() * width;
    const y = r.next() * height;
    const size = 1 + r.next() * 3;
    ctx.fillStyle = r.chance(0.5) ? `rgba(255,250,238,${0.03 + r.next() * 0.05})` : `rgba(52,42,32,${0.03 + r.next() * 0.05})`;
    ctx.fillRect(x, y, size, size);
    if (x < 4) ctx.fillRect(x + width, y, size, size);
    if (y < 4) ctx.fillRect(x, y + height, size, size);
  }
  const tex = asTexture(s.canvas);
  tex.anisotropy = 8;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Interior plaster: mottled trowel work, light enough to take any tint.
 *
 * One metre of wall per tile at 256 px, and every blob is stamped nine times,
 * offset by the tile in each direction, so blobs that cross an edge come back
 * on the far side. The old baked-in damp band along the bottom was what made
 * the wall read as horizontal stripes repeating every 1.6 m; the skirting owns
 * that job now.
 */
function paintShopPlaster(): THREE.CanvasTexture {
  const s = surface(256, 256);
  const { ctx, width, height } = s;
  rect(ctx, "#c8c0b0", 0, 0, width, height);
  const r = new Random(7717);
  const blob = (x: number, y: number, radius: number, squash: number, angle: number, fill: string) => {
    ctx.fillStyle = fill;
    for (const ox of [-width, 0, width]) {
      for (const oy of [-height, 0, height]) {
        if (x + ox + radius < 0 || x + ox - radius > width) continue;
        if (y + oy + radius < 0 || y + oy - radius > height) continue;
        ctx.beginPath();
        ctx.ellipse(x + ox, y + oy, radius, radius * squash, angle, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  // Fine trowel speckle only. Anything broader than a few pixels turns into a
  // legible ring pattern once the tile repeats across a ten-metre wall.
  for (let i = 0; i < 820; i++) {
    const x = r.next() * width;
    const y = r.next() * height;
    const radius = 1 + r.next() * 4.5;
    const light = r.chance(0.5);
    const fill = light ? `rgba(255,252,244,${0.02 + r.next() * 0.05})` : `rgba(84,74,60,${0.02 + r.next() * 0.05})`;
    blob(x, y, radius, 0.5 + r.next(), r.next() * Math.PI, fill);
  }
  // Broad, faint sweep marks, wrapped like the blobs. Kept weak on purpose:
  // any stronger and the arcs line up into a wallpaper pattern.
  for (let i = 0; i < 7; i++) {
    const x = r.next() * width;
    const y = r.next() * height;
    const radius = 18 + r.next() * 26;
    const start = r.next() * Math.PI * 2;
    const sweep = 1.2 + r.next() * 1.6;
    ctx.strokeStyle = r.chance(0.5) ? `rgba(255,250,240,${0.015 + r.next() * 0.015})` : `rgba(92,82,68,${0.012 + r.next() * 0.015})`;
    ctx.lineWidth = 6 + r.next() * 10;
    for (const ox of [-width, 0, width]) {
      for (const oy of [-height, 0, height]) {
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, radius, start, start + sweep);
        ctx.stroke();
      }
    }
  }
  const tex = asTexture(s.canvas);
  tex.anisotropy = 8;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Neutral fine timber/stone grain for interior fixtures (counters, tabletops,
 * shelving, chairs). Kept bright and neutral (#ebe6dd base) so vertex colours
 * retain each trade's wood, stone, pastry, or book tint without darkening.
 */
function paintFixtureGrain(): THREE.CanvasTexture {
  const s = surface(256, 256);
  const { ctx, width, height } = s;
  rect(ctx, "#ece8e0", 0, 0, width, height);
  const r = new Random(9181);

  for (let y = 0; y < height; y += 8) {
    const shade = r.chance(0.5) ? "rgba(255,252,246,0.08)" : "rgba(62,48,34,0.07)";
    rect(ctx, shade, 0, y, width, 4 + r.next() * 4);
  }

  for (let i = 0; i < 95; i++) {
    const y = r.next() * height;
    const alpha = 0.05 + r.next() * 0.08;
    ctx.strokeStyle = r.chance(0.32)
      ? `rgba(255,252,244,${alpha * 0.85})`
      : `rgba(68,52,36,${alpha})`;
    ctx.lineWidth = 0.8 + r.next() * 1.1;
    const drift1 = (r.next() - 0.5) * 7;
    const drift2 = (r.next() - 0.5) * 7;
    for (const oy of [-height, 0, height]) {
      ctx.beginPath();
      ctx.moveTo(0, y + oy);
      ctx.bezierCurveTo(
        width * 0.33,
        y + oy + drift1,
        width * 0.66,
        y + oy + drift2,
        width,
        y + oy,
      );
      ctx.stroke();
    }
  }

  for (let i = 0; i < 650; i++) {
    const x = r.next() * width;
    const y = r.next() * height;
    const sz = 1 + r.next() * 1.6;
    ctx.fillStyle = r.chance(0.45)
      ? `rgba(255,253,248,${0.03 + r.next() * 0.05})`
      : `rgba(54,42,30,${0.03 + r.next() * 0.06})`;
    ctx.fillRect(x, y, sz, sz);
    if (x < 3) ctx.fillRect(x + width, y, sz, sz);
    if (y < 3) ctx.fillRect(x, y + height, sz, sz);
  }

  const tex = asTexture(s.canvas);
  tex.anisotropy = 8;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Paired roughness map for interior fixtures so lacquered wood, stone tops,
 * and shelving catch soft specular highlights under pendant lamps instead of
 * looking like uniform matte plastic.
 */
function paintFixtureRoughness(): THREE.CanvasTexture {
  const s = surface(256, 256);
  const { ctx, width, height } = s;
  rect(ctx, "#bdbdbd", 0, 0, width, height);
  const r = new Random(9203);
  for (let y = 0; y < height; y += 6) {
    const v = 158 + Math.round(r.next() * 58);
    rect(ctx, `rgba(${v},${v},${v},0.42)`, 0, y, width, 4 + r.next() * 3);
  }
  for (let i = 0; i < 90; i++) {
    const y = r.next() * height;
    const v = r.chance(0.5) ? 142 : 216;
    ctx.strokeStyle = `rgba(${v},${v},${v},0.28)`;
    ctx.lineWidth = 1 + r.next() * 1.4;
    const d1 = (r.next() - 0.5) * 6;
    const d2 = (r.next() - 0.5) * 6;
    for (const oy of [-height, 0, height]) {
      ctx.beginPath();
      ctx.moveTo(0, y + oy);
      ctx.bezierCurveTo(width * 0.33, y + oy + d1, width * 0.66, y + oy + d2, width, y + oy);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(s.canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Light from a shop window falling across the paving: warm at the wall, gone
 * within a couple of metres. Drawn once and repeated for every frontage.
 */
function paintShopSpill(): THREE.CanvasTexture {
  const s = surface(32, 128);
  const { ctx, width, height } = s;
  const spill = ctx.createLinearGradient(0, height, 0, 0);
  spill.addColorStop(0, "rgba(255,208,150,0.96)");
  spill.addColorStop(0.1, "rgba(255,194,130,0.8)");
  spill.addColorStop(0.34, "rgba(246,170,104,0.44)");
  spill.addColorStop(0.68, "rgba(226,142,82,0.16)");
  spill.addColorStop(1, "rgba(210,126,70,0)");
  ctx.fillStyle = spill;
  ctx.fillRect(0, 0, width, height);
  // A little falloff at the ends keeps neighbouring pools from stacking up at
  // the pier between two shops.
  const ends = ctx.createLinearGradient(0, 0, width, 0);
  ends.addColorStop(0, "rgba(0,0,0,0.5)");
  ends.addColorStop(0.12, "rgba(0,0,0,0)");
  ends.addColorStop(0.88, "rgba(0,0,0,0)");
  ends.addColorStop(1, "rgba(0,0,0,0.5)");
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = ends;
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = "source-over";
  const tex = asTexture(s.canvas);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * The scalloped hem of the awning: striped canvas with half-round cuts along the
 * bottom, drawn on transparent so the panel reads as fabric rather than a board.
 */
function paintValance(base: string): THREE.CanvasTexture {
  const s = surface(1024, 96);
  const { ctx, width, height } = s;
  rect(ctx, base, 0, 0, width, height);
  const stripes = 56;
  const stripe = width / stripes;
  for (let i = 0; i < stripes; i++) {
    rect(ctx, "rgba(255,248,236,0.16)", i * stripe + 1, 0, stripe * 0.45, height);
    rect(ctx, "rgba(20,18,16,0.18)", i * stripe, 0, 1.6, height);
  }
  // Shade under the awning edge, light on the fold.
  const fold = ctx.createLinearGradient(0, 0, 0, height);
  fold.addColorStop(0, "rgba(20,16,14,0.34)");
  fold.addColorStop(0.35, "rgba(0,0,0,0)");
  fold.addColorStop(1, "rgba(255,250,240,0.14)");
  ctx.fillStyle = fold;
  ctx.fillRect(0, 0, width, height);
  // Top rod.
  rect(ctx, "rgba(24,20,18,0.5)", 0, 0, width, 3);

  // Scallop the hem: half circles cut out of the bottom edge, one per scallop.
  const scallops = 14;
  const radius = width / scallops / 2;
  ctx.globalCompositeOperation = "destination-out";
  for (let i = 0; i < scallops; i++) {
    ctx.beginPath();
    ctx.arc(radius + i * radius * 2, height, radius, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
  // A stitched seam along the hem, following the scallops.
  ctx.strokeStyle = "rgba(250,244,230,0.3)";
  ctx.lineWidth = 1.4;
  for (let i = 0; i < scallops; i++) {
    ctx.beginPath();
    ctx.arc(radius + i * radius * 2, height - 5, radius - 4, Math.PI, 0);
    ctx.stroke();
  }
  const tex = asTexture(s.canvas);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * The cloth over the dressed café: broad green and cream panels, not the plain
 * weave every other shop hangs.
 *
 * A canvas awning is cut from cloths sewn together, so the stripes run down the
 * slope and repeat along the frontage. The box the awning is built from maps its
 * top face with u across the slope and v along the street, so the stripes are
 * drawn as horizontal bands and repeated on v: fourteen of them across a
 * ten-metre frontage, which is one panel every seventy centimetres.
 */
export function paintHeroAwning(): THREE.CanvasTexture {
  const s = surface(256, 256);
  const { ctx, width, height } = s;
  const GREEN = "#315645";
  const CREAM = "#e4d8bd";
  const half = height / 2;
  rect(ctx, CREAM, 0, 0, width, half);
  rect(ctx, GREEN, 0, half, width, half);
  // Where the two cloths are sewn together.
  rect(ctx, "rgba(22,18,15,0.34)", 0, half - 2, width, 5);
  rect(ctx, "rgba(250,244,230,0.22)", 0, half + 3, width, 2);
  // Weave: threads running down the slope, so the cloth reads at arm's length.
  for (let x = 0; x < width; x += 5) {
    rect(ctx, "rgba(18,16,14,0.06)", x, 0, 1, height);
    rect(ctx, "rgba(255,252,242,0.05)", x + 2, 0, 1, height);
  }
  // Light falls off towards the wall and the canvas sags a little between its
  // bars: a shallow band of shade across the slope, darkest at the wall.
  const slope = ctx.createLinearGradient(0, 0, width, 0);
  slope.addColorStop(0, "rgba(16,14,12,0.30)");
  slope.addColorStop(0.28, "rgba(16,14,12,0.05)");
  slope.addColorStop(0.82, "rgba(255,250,238,0.07)");
  slope.addColorStop(1, "rgba(16,14,12,0.18)");
  ctx.fillStyle = slope;
  ctx.fillRect(0, 0, width, height);
  const tex = asTexture(s.canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  // Eight panels of two cloths across a ten-metre frontage: a stripe every sixty
  // centimetres, which is what reads as an awning from across the road instead
  // of as a moiré band.
  tex.repeat.set(1, 8);
  return tex;
}

/**
 * The scalloped hem under that awning: the same two cloths, so the stripes of
 * the valance land on the stripes of the canvas above it.
 */
export function paintHeroValance(): THREE.CanvasTexture {
  const s = surface(512, 128);
  const { ctx, width, height } = s;
  const GREEN = "#315645";
  const CREAM = "#e4d8bd";
  const half = width / 2;
  // Green first: the awning above is mapped bottom-row-first, so this is the
  // order that puts a green stripe under a green stripe along the whole hem.
  rect(ctx, GREEN, 0, 0, half, height);
  rect(ctx, CREAM, half, 0, half, height);
  // The seam between the panels, and subtle woven threads.
  rect(ctx, "rgba(22,18,15,0.28)", half - 3, 0, 6, height);
  for (let x = 0; x < width; x += 8) rect(ctx, "rgba(18,16,14,0.05)", x, 0, 2, height);
  // Shade under the awning edge, soft highlight toward the hem.
  const fold = ctx.createLinearGradient(0, 0, 0, height);
  fold.addColorStop(0, "rgba(18,14,12,0.42)");
  fold.addColorStop(0.38, "rgba(0,0,0,0)");
  fold.addColorStop(1, "rgba(255,250,240,0.14)");
  ctx.fillStyle = fold;
  ctx.fillRect(0, 0, width, height);
  // Tension rod binding at the top.
  rect(ctx, "rgba(24,20,18,0.65)", 0, 0, width, 6);

  // Gentle shallow scalloped hem: rounded downward lobes with ~16px arch
  // depth instead of deep 64px cutouts that chew away the stripes at mobile DPR.
  const lobeBase = height - 18;
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  ctx.moveTo(0, lobeBase);
  ctx.quadraticCurveTo(half * 0.5, height + 14, half, lobeBase);
  ctx.quadraticCurveTo(half * 1.5, height + 14, width, lobeBase);
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();

  // Warm cream/gold braided trim tracing the scalloped bottom hem cleanly.
  ctx.globalCompositeOperation = "source-over";
  ctx.strokeStyle = "rgba(244,235,216,0.72)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, lobeBase - 2);
  ctx.quadraticCurveTo(half * 0.5, height + 11, half, lobeBase - 2);
  ctx.quadraticCurveTo(half * 1.5, height + 11, width, lobeBase - 2);
  ctx.stroke();

  const tex = asTexture(s.canvas);
  tex.wrapS = THREE.RepeatWrapping;
  // Clamp vertically so the transparent bottom hem never wraps onto the top edge.
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(8, 1);
  return tex;
}

/** One reusable pair per store type, shared across all city blocks. */
export function createStoreTextures(): {
  windows: THREE.CanvasTexture[];
  /** One fascia texture per trade and per name variant. */
  signs: THREE.CanvasTexture[][];
  awnings: Record<"awning-red" | "awning-green" | "awning-blue" | "awning-cream", THREE.CanvasTexture>;
  /** Scalloped hems, one per awning colour. */
  valances: Record<"awning-red" | "awning-green" | "awning-blue" | "awning-cream", THREE.CanvasTexture>;
  /** Roller shutters, tagged differently so a closed row does not repeat. */
  shutters: THREE.CanvasTexture[];
  /** Warm spill from the windows, laid on the paving. */
  spill: THREE.CanvasTexture;
  /** Shop interiors: boards underfoot, plaster on walls, and grain on fixtures. */
  floor: THREE.CanvasTexture;
  plaster: THREE.CanvasTexture;
  fixture: THREE.CanvasTexture;
  fixtureRoughness: THREE.CanvasTexture;
  /** Chalk menus, hanging signs and price cards, in one atlas. */
  boards: THREE.CanvasTexture;
  /** The hand-drawn fascia of the dressed café. */
  heroSign: THREE.CanvasTexture;
  /** The striped cloth and its scalloped hem, cut to match that fascia. */
  heroAwning: THREE.CanvasTexture;
  heroValance: THREE.CanvasTexture;
  /** Painted double-sided hanging blade sign for Coast Coffee. */
  heroBlade: THREE.CanvasTexture;
  /** Painted double-sided hanging blade signs per trade style. */
  tradeBlades: THREE.CanvasTexture[];
} {
  const windows: THREE.CanvasTexture[] = [];
  const signs: THREE.CanvasTexture[][] = [];
  SHOP_STYLES.forEach((style, index) => {
    const display = surface(2048, 512);
    paintDisplay(style.kind, display, style, 849 + index * 11);
    windows.push(asTexture(display.canvas));
    const variants = SHOP_SIGNS[index] ?? [{ name: style.name, subtitle: style.subtitle }];
    const perStyle: THREE.CanvasTexture[] = [];
    for (const text of variants) {
      // Fascia panels are about 7.4 m wide by 0.64 m high; matching that
      // aspect keeps the lettering from stretching across the shopfront.
      const sign = surface(1024, 96);
      paintSign(sign, style, text);
      perStyle.push(asTexture(sign.canvas));
    }
    signs.push(perStyle);
  });
  const awnings = {
    "awning-red": paintAwning("#8b5149"),
    "awning-green": paintAwning("#4a6555"),
    "awning-blue": paintAwning("#4b6471"),
    "awning-cream": paintAwning("#c4b49a"),
  };
  const valances = {
    "awning-red": paintValance("#8b5149"),
    "awning-green": paintValance("#4a6555"),
    "awning-blue": paintValance("#4b6471"),
    "awning-cream": paintValance("#c4b49a"),
  };
  const shutters = [
    paintShutter("#6d6a63", "#c8452f", 1201),
    paintShutter("#5f6660", "#2f7fa8", 1307),
    paintShutter("#6a5c52", "#d8a13a", 1409),
  ];
  return {
    windows,
    signs,
    awnings,
    valances,
    shutters,
    spill: paintShopSpill(),
    floor: paintShopFloor(),
    plaster: paintShopPlaster(),
    fixture: paintFixtureGrain(),
    fixtureRoughness: paintFixtureRoughness(),
    boards: paintShopBoards(),
    heroSign: paintHeroSign(),
    heroAwning: paintHeroAwning(),
    heroValance: paintHeroValance(),
    heroBlade: paintHeroBlade(),
    tradeBlades: SHOP_STYLES.map(paintTradeBlade),
  };
}

/**
 * Chalk, drawn as chalk and not as bars.
 *
 * A real stroke of chalk is a smear: it skips over the grain of the slate, it
 * never holds one width, and it leaves dust where it stopped. So every line
 * here is laid down several times at a couple of pixels of jitter and low
 * alpha, then joined by a scatter of dust. The letters are a monospace face
 * because the board is written by hand and hands are not fonts — but the
 * shape still has to say "flat white, three twenty" to somebody standing on
 * the pavement, and bars never did.
 */
function chalkStroke(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
  random: Random,
  passes = 3,
) {
  const length = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(2, Math.round(length / 18));
  for (let pass = 0; pass < passes; pass++) {
    ctx.beginPath();
    for (let step = 0; step <= steps; step++) {
      const t = step / steps;
      const wobble = (random.next() - 0.5) * 1.8;
      const px = x0 + (x1 - x0) * t - (y1 - y0) / length * wobble;
      const py = y0 + (y1 - y0) * t + (x1 - x0) / length * wobble;
      if (step === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.lineWidth = width * (0.5 + pass * 0.22);
    ctx.strokeStyle = `rgba(238, 240, 232, ${0.42 - pass * 0.09})`;
    ctx.lineCap = "round";
    ctx.stroke();
  }
}

/** Lettering, dusted: each line laid in with a slight lean and chalk grain. */
function chalkText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  random: Random,
  options: { align?: CanvasTextAlign; track?: number; weight?: number; alpha?: number } = {},
) {
  const { align = "left", track = 0, weight = 500, alpha = 0.82 } = options;
  ctx.save();
  ctx.font = `${weight} ${size}px "Courier New", ui-monospace, monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  // Three passes, each a hair off the last: the doubled edge is what reads as
  // chalk rather than as printed paint at this distance.
  for (let pass = 0; pass < 3; pass++) {
    const shade = pass === 0 ? 1 : 0.55;
    ctx.fillStyle = `rgba(236, 238, 230, ${alpha * shade})`;
    ctx.save();
    ctx.translate(x + (random.next() - 0.5) * 1.6, y + (random.next() - 0.5) * 1.4);
    ctx.rotate((random.next() - 0.5) * 0.012);
    if (track === 0) {
      ctx.fillText(text, 0, 0);
    } else {
      // Tracked caps: "C O F F E E" spaced by hand rather than by letterSpacing,
      // which not every canvas in the wild supports.
      const width = ctx.measureText(text).width + track * (text.length - 1);
      let cursor = align === "center" ? -width / 2 : align === "right" ? -width : 0;
      ctx.textAlign = "left";
      for (const letter of text) {
        ctx.fillText(letter, cursor, 0);
        cursor += ctx.measureText(letter).width + track;
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

/** A puff of dust where a stroke ended, and a few specks along it. */
function chalkDust(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, random: Random, count = 14) {
  for (let i = 0; i < count; i++) {
    const angle = random.next() * Math.PI * 2;
    const distance = Math.sqrt(random.next()) * radius;
    const size = 0.6 + random.next() * 1.6;
    ctx.fillStyle = `rgba(232, 236, 228, ${0.06 + random.next() * 0.12})`;
    ctx.beginPath();
    ctx.arc(x + Math.cos(angle) * distance, y + Math.sin(angle) * distance, size, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** A chalk cup, for the corner of a board that would otherwise be empty. */
function chalkCup(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, random: Random) {
  const half = size / 2;
  const outer = [
    [x - half, y - half],
    [x + half, y - half],
    [x + half * 0.72, y + half],
    [x - half * 0.72, y + half],
  ];
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(outer[i][0], outer[i][1]);
    ctx.lineTo(outer[i + 1][0], outer[i + 1][1]);
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = "rgba(236, 238, 230, 0.7)";
    ctx.lineCap = "round";
    ctx.stroke();
  }
  // Handle, drawn as one arc and then dusted.
  ctx.beginPath();
  ctx.arc(x + half * 0.9, y + half * 0.1, half * 0.36, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();
  // Steam: two curls, the second shorter, both fainter at the top.
  for (let i = 0; i < 2; i++) {
    const sx = x + (i - 0.5) * half * 0.5;
    ctx.beginPath();
    ctx.moveTo(sx, y - half);
    ctx.bezierCurveTo(sx - half * 0.28, y - half * 1.4, sx + half * 0.3, y - half * 1.8, sx, y - half * 2.1);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = "rgba(232, 236, 228, 0.32)";
    ctx.stroke();
  }
  chalkStroke(ctx, x - half * 0.9, y - half - 2, x + half * 0.9, y - half - 2, 1.6, random, 2);
  chalkDust(ctx, x, y, half * 1.6, random, 10);
}

/** The slate itself: near-black board with the sheen of one wiped over. */
function paintSlate(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, random: Random) {
  const board = ctx.createLinearGradient(x, y, x + w * 0.3, y + h);
  board.addColorStop(0, "#20262a");
  board.addColorStop(0.5, "#171c1f");
  board.addColorStop(1, "#141a1d");
  ctx.fillStyle = board;
  ctx.fillRect(x, y, w, h);
  // Old chalk, wiped off but never quite gone: broad pale smears at low alpha.
  for (let i = 0; i < 7; i++) {
    const sx = x + random.next() * w;
    const sy = y + random.next() * h;
    const radius = 30 + random.next() * 90;
    const smear = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius);
    smear.addColorStop(0, "rgba(214, 222, 214, 0.05)");
    smear.addColorStop(1, "rgba(214, 222, 214, 0)");
    ctx.fillStyle = smear;
    ctx.fillRect(sx - radius, sy - radius, radius * 2, radius * 2);
  }
  // A wooden lip along the bottom, so the slate has a thickness.
  ctx.fillStyle = "#4a3a2a";
  ctx.fillRect(x, y + h - 7, w, 7);
  ctx.fillStyle = "rgba(255, 236, 206, 0.16)";
  ctx.fillRect(x, y + h - 7, w, 2);
}

/** The chalk menu over the counter: a heading, two columns of prices. */
function paintMenuBoard(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const random = new Random(7717);
  paintSlate(ctx, x, y, w, h, random);
  chalkText(ctx, "COFFEE  &  BAKES", x + w / 2, y + h * 0.28, Math.round(h * 0.19), random, {
    align: "center",
    track: Math.round(h * 0.03),
    weight: 700,
  });
  chalkStroke(ctx, x + w * 0.06, y + h * 0.36, x + w * 0.72, y + h * 0.36, 2, random, 2);

  const rows: Array<[string, string]> = [
    ["FLAT WHITE", "3.20"],
    ["CORTADO", "2.90"],
    ["FILTER", "2.60"],
    ["PASTRY", "2.40"],
    ["SOUP OF THE DAY", "4.50"],
    ["CINNAMON BUN", "2.20"],
  ];
  // Small enough that the longest label and its price cannot meet in the
  // middle: "SOUP OF THE DAY" over "4.50" is the row that broke first.
  const size = Math.round(h * 0.1);
  rows.forEach(([label, price], i) => {
    const column = i < 3 ? 0 : 1;
    const line = i % 3;
    const left = x + w * (column === 0 ? 0.06 : 0.44);
    const baseline = y + h * (0.52 + line * 0.155);
    chalkText(ctx, label, left, baseline, size, random, { weight: 500 });
    chalkText(ctx, price, left + w * 0.315, baseline, size, random, { align: "right", weight: 700 });
    // Dotted leader, the way a café writes it.
    const dots = 3 + Math.floor(random.next() * 2);
    for (let d = 0; d < dots; d++) {
      const dx = left + w * 0.19 + (d / dots) * w * 0.08;
      ctx.beginPath();
      ctx.arc(dx, baseline - size * 0.25, 1.2, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(228, 232, 224, 0.5)";
      ctx.fill();
    }
  });
  chalkCup(ctx, x + w * 0.86, y + h * 0.5, h * 0.3, random);
  chalkText(ctx, "FROM 7", x + w * 0.86, y + h * 0.86, Math.round(h * 0.1), random, { align: "center" });
  chalkDust(ctx, x + w * 0.5, y + h * 0.5, Math.min(w, h) * 0.42, random, 26);
}

/** The sign hung in the window: one word, and the hours under it. */
function paintOpenSign(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const random = new Random(4483);
  paintSlate(ctx, x, y, w, h, random);
  chalkText(ctx, "OPEN", x + w / 2, y + h * 0.46, Math.round(h * 0.32), random, {
    align: "center",
    track: Math.round(h * 0.05),
    weight: 700,
  });
  chalkStroke(ctx, x + w * 0.16, y + h * 0.55, x + w * 0.84, y + h * 0.55, 2.4, random, 3);
  chalkText(ctx, "7 — 6", x + w / 2, y + h * 0.72, Math.round(h * 0.17), random, { align: "center" });
  chalkText(ctx, "CLOSED MONDAY", x + w / 2, y + h * 0.88, Math.round(h * 0.09), random, {
    align: "center",
    track: 1,
  });
  chalkCup(ctx, x + w * 0.16, y + h * 0.3, h * 0.2, random);
  chalkDust(ctx, x + w / 2, y + h / 2, Math.min(w, h) * 0.45, random, 22);
}

/** The card on the counter: today, in two lines and a price. */
function paintPriceCard(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const random = new Random(9151);
  paintSlate(ctx, x, y, w, h, random);
  chalkText(ctx, "TODAY", x + w / 2, y + h * 0.24, Math.round(h * 0.13), random, {
    align: "center",
    track: 2,
    weight: 700,
  });
  chalkText(ctx, "CINNAMON", x + w / 2, y + h * 0.5, Math.round(h * 0.17), random, {
    align: "center",
    weight: 700,
  });
  chalkText(ctx, "BUN", x + w / 2, y + h * 0.68, Math.round(h * 0.17), random, {
    align: "center",
    weight: 700,
  });
  chalkText(ctx, "2.40", x + w / 2, y + h * 0.9, Math.round(h * 0.14), random, {
    align: "center",
    weight: 500,
  });
  chalkStroke(ctx, x + w * 0.24, y + h * 0.33, x + w * 0.76, y + h * 0.33, 2, random, 2);
  chalkDust(ctx, x + w / 2, y + h / 2, Math.min(w, h) * 0.4, random, 18);
}

/**
 * One atlas for every board on the street, painted once at start-up.
 */
export function paintShopBoards(): THREE.CanvasTexture {
  const target = surface(BOARD_ATLAS.width, BOARD_ATLAS.height);
  const { ctx } = target;
  ctx.fillStyle = "#101417";
  ctx.fillRect(0, 0, BOARD_ATLAS.width, BOARD_ATLAS.height);
  const painters: Record<BoardKind, (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => void> = {
    menu: paintMenuBoard,
    open: paintOpenSign,
    card: paintPriceCard,
  };
  for (const kind of BOARD_KINDS) {
    const rect = boardRect(kind);
    painters[kind](ctx, rect.x, rect.y, rect.width, rect.height);
  }
  return asTexture(target.canvas);
}

/**
 * The fascia of the one café that is dressed by hand.
 *
 * Every other shop on the street gets a name from the shared per-trade texture;
 * this one gets a sign that was drawn rather than typeset: deep green enamel,
 * a brass double pinstripe, a coffee cup over a wave for the coast, serif
 * lettering with real tracking and the founding year in small caps. It is the
 * only hand-made texture in the city, and it is the one the player reads first.
 */
export function paintHeroSign(): THREE.CanvasTexture {
  const target = surface(2048, 160);
  const { ctx, width: w, height: h } = target;

  // Enamelled panel: darker at the top, a lit sheen across the middle.
  const body = ctx.createLinearGradient(0, 0, 0, h);
  body.addColorStop(0, "#1b332a");
  body.addColorStop(0.42, "#234437");
  body.addColorStop(0.62, "#2a4f40");
  body.addColorStop(1, "#152a22");
  ctx.fillStyle = body;
  ctx.fillRect(0, 0, w, h);

  // Brass pinstripe and a second finer rule inside it.
  const brass = "#c9a46a";
  ctx.strokeStyle = brass;
  ctx.lineWidth = 3;
  ctx.strokeRect(9, 9, w - 18, h - 18);
  ctx.strokeStyle = "rgba(201,164,106,0.45)";
  ctx.lineWidth = 1.2;
  ctx.strokeRect(17, 17, w - 34, h - 34);

  // Crest: a brass ring with a cup standing over a wave.
  const cx = 96;
  const cy = h / 2;
  ctx.strokeStyle = brass;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 52, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(201,164,106,0.35)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 60, 0, Math.PI * 2);
  ctx.stroke();
  // Cup and saucer.
  ctx.strokeStyle = "#f0e6d2";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(cx - 26, cy - 16);
  ctx.lineTo(cx + 16, cy - 16);
  ctx.quadraticCurveTo(cx + 14, cy + 14, cx - 6, cy + 14);
  ctx.quadraticCurveTo(cx - 24, cy + 14, cx - 26, cy - 16);
  ctx.stroke();
  // Handle.
  ctx.beginPath();
  ctx.arc(cx + 22, cy - 2, 12, -Math.PI / 2.2, Math.PI / 2.2);
  ctx.stroke();
  // Steam.
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(240,230,210,0.75)";
  for (const dx of [-12, 2]) {
    ctx.beginPath();
    ctx.moveTo(cx + dx, cy - 24);
    ctx.bezierCurveTo(cx + dx - 8, cy - 34, cx + dx + 8, cy - 40, cx + dx, cy - 50);
    ctx.stroke();
  }
  // Wave under the saucer.
  ctx.strokeStyle = brass;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - 30, cy + 28);
  ctx.quadraticCurveTo(cx - 15, cy + 38, cx, cy + 28);
  ctx.quadraticCurveTo(cx + 15, cy + 18, cx + 30, cy + 28);
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  /** Letters with a cast shadow, so the name sits on the enamel. */
  const embossed = (text: string, size: number, weight: number, centerX: number, baseline: number, spacing: number) => {
    ctx.font = `${weight} ${size}px Georgia, 'Times New Roman', serif`;
    const widths = [...text].map((ch) => ctx.measureText(ch).width);
    const total = widths.reduce((sum, value) => sum + value, 0) + spacing * (text.length - 1);
    const draw = (fill: string, dx: number, dy: number) => {
      ctx.fillStyle = fill;
      let x = centerX - total / 2;
      [...text].forEach((ch, i) => {
        ctx.fillText(ch, x + dx, baseline + dy);
        x += widths[i] + spacing;
      });
    };
    draw("rgba(6,14,11,0.55)", 2.5, 3);
    draw(text === "COAST COFFEE" ? "#f4ebd8" : brass, 0, 0);
    return { total, left: centerX - total / 2, right: centerX + total / 2 };
  };

  const center = w * 0.55;
  embossed("COAST COFFEE", 86, 700, center, h * 0.58, 7);
  const sub = embossed("COFFEE · BAKES · EST. 1998", 27, 600, center, h * 0.82, 5);

  // Gold hairlines running from the panel edges to the subtitle, which is what
  // fills the ends of a fascia this wide.
  ctx.strokeStyle = "rgba(201,164,106,0.55)";
  ctx.lineWidth = 2;
  for (const [from, to] of [[188, sub.left - 26], [sub.right + 26, w - 44]] as const) {
    if (to - from < 20) continue;
    ctx.beginPath();
    ctx.moveTo(from, h * 0.78);
    ctx.lineTo(to, h * 0.78);
    ctx.stroke();
  }

  const texture = asTexture(target.canvas);
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

/**
 * Painted double-sided hanging blade sign for Coast Coffee: forest-green
 * enamel, brass pinstripe border, cup emblem and legible lettering.
 */
export function paintHeroBlade(): THREE.CanvasTexture {
  const target = surface(256, 512);
  const { ctx, width: w, height: h } = target;
  const brass = "#c9a46a";

  const body = ctx.createLinearGradient(0, 0, 0, h);
  body.addColorStop(0, "#193128");
  body.addColorStop(0.45, "#234437");
  body.addColorStop(1, "#152921");
  ctx.fillStyle = body;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = brass;
  ctx.lineWidth = 6;
  ctx.strokeRect(12, 12, w - 24, h - 24);
  ctx.strokeStyle = "rgba(201,164,106,0.45)";
  ctx.lineWidth = 2;
  ctx.strokeRect(22, 22, w - 44, h - 44);

  // Brass emblem ring + coffee cup silhouette
  const cx = w / 2;
  const cy = 152;
  ctx.strokeStyle = brass;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, 62, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = "#f0e6d2";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(cx - 30, cy - 14);
  ctx.lineTo(cx + 18, cy - 14);
  ctx.quadraticCurveTo(cx + 16, cy + 20, cx - 6, cy + 20);
  ctx.quadraticCurveTo(cx - 28, cy + 20, cx - 30, cy - 14);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx + 26, cy + 2, 13, -Math.PI / 2.2, Math.PI / 2.2);
  ctx.stroke();

  ctx.lineWidth = 3.5;
  ctx.strokeStyle = "rgba(240,230,210,0.8)";
  for (const dx of [-14, 2]) {
    ctx.beginPath();
    ctx.moveTo(cx + dx, cy - 24);
    ctx.bezierCurveTo(cx + dx - 8, cy - 36, cx + dx + 8, cy - 44, cx + dx, cy - 56);
    ctx.stroke();
  }

  ctx.strokeStyle = brass;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - 32, cy + 32);
  ctx.quadraticCurveTo(cx - 16, cy + 42, cx, cy + 32);
  ctx.quadraticCurveTo(cx + 16, cy + 22, cx + 32, cy + 32);
  ctx.stroke();

  // Lettering
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#f4ebd8";
  ctx.font = "700 44px Georgia, 'Times New Roman', serif";
  ctx.fillText("COAST", cx, 294);
  ctx.font = "700 38px Georgia, 'Times New Roman', serif";
  ctx.fillText("COFFEE", cx, 346);

  ctx.strokeStyle = "rgba(201,164,106,0.55)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(46, 386);
  ctx.lineTo(w - 46, 386);
  ctx.stroke();

  ctx.fillStyle = brass;
  ctx.font = "600 22px Georgia, 'Times New Roman', serif";
  ctx.fillText("EST. 1998", cx, 422);

  const texture = asTexture(target.canvas);
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

/**
 * Painted double-sided hanging blade sign per shop trade so every shopfront on
 * the street carries crisp emblem signage instead of a blank box.
 */
export function paintTradeBlade(style: ShopStyle): THREE.CanvasTexture {
  const target = surface(256, 512);
  const { ctx, width: w, height: h } = target;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, style.background);
  grad.addColorStop(1, "#1c1f20");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = style.accent;
  ctx.lineWidth = 6;
  ctx.strokeRect(12, 12, w - 24, h - 24);
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 2;
  ctx.strokeRect(22, 22, w - 44, h - 44);

  const cx = w / 2;
  const cy = 165;
  ctx.strokeStyle = style.accent;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, 58, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = style.foreground;
  ctx.fillStyle = style.foreground;
  ctx.lineWidth = 5;
  if (style.kind === "cafe") {
    ctx.beginPath();
    ctx.moveTo(cx - 26, cy - 10);
    ctx.lineTo(cx + 18, cy - 10);
    ctx.quadraticCurveTo(cx + 14, cy + 20, cx - 4, cy + 20);
    ctx.quadraticCurveTo(cx - 24, cy + 20, cx - 26, cy - 10);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + 22, cy + 4, 11, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
  } else if (style.kind === "market") {
    ctx.beginPath();
    ctx.arc(cx, cy + 6, 24, 0, Math.PI);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx - 8, cy - 8, 9, 0, Math.PI * 2);
    ctx.arc(cx + 10, cy - 6, 8, 0, Math.PI * 2);
    ctx.fill();
  } else if (style.kind === "books") {
    ctx.beginPath();
    ctx.moveTo(cx - 32, cy - 16);
    ctx.lineTo(cx, cy - 8);
    ctx.lineTo(cx + 32, cy - 16);
    ctx.lineTo(cx + 32, cy + 20);
    ctx.lineTo(cx, cy + 26);
    ctx.lineTo(cx - 32, cy + 20);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy - 8);
    ctx.lineTo(cx, cy + 26);
    ctx.stroke();
  } else if (style.kind === "florist") {
    ctx.beginPath();
    ctx.moveTo(cx, cy + 26);
    ctx.lineTo(cx, cy - 8);
    ctx.stroke();
    for (const [dx, dy] of [[0, -22], [-14, -10], [14, -10]] as const) {
      ctx.beginPath();
      ctx.arc(cx + dx, cy + dy, 9, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (style.kind === "diner") {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const r = i % 2 === 0 ? 30 : 13;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(cx - 14, cy + 16, 10, 0, Math.PI * 2);
    ctx.arc(cx + 14, cy + 16, 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy + 8);
    ctx.lineTo(cx + 14, cy - 26);
    ctx.moveTo(cx + 8, cy + 8);
    ctx.lineTo(cx - 14, cy - 26);
    ctx.stroke();
  }

  const label: Record<ShopStyle["kind"], [string, string]> = {
    cafe: ["ESPRESSO", "ROASTERY"],
    market: ["MARKET", "GROCERY"],
    books: ["BOOKS", "PRINTS"],
    florist: ["FLOWERS", "BOTANICAL"],
    diner: ["DINER", "ALL DAY"],
    tailor: ["ATELIER", "TAILORING"],
  };
  const [title, sub] = label[style.kind];
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = style.foreground;
  ctx.font = "700 34px Georgia, 'Times New Roman', serif";
  ctx.fillText(title, cx, 314);
  ctx.strokeStyle = style.accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(46, 356);
  ctx.lineTo(w - 46, 356);
  ctx.stroke();
  ctx.fillStyle = style.accent;
  ctx.font = "600 22px Georgia, 'Times New Roman', serif";
  ctx.fillText(sub, cx, 394);

  const texture = asTexture(target.canvas);
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}
