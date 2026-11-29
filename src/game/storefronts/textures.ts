import * as THREE from "three";
import { SHOP_STYLES, type ShopKind, type ShopStyle } from "./layout";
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

function drawTailor(ctx: CanvasRenderingContext2D, style: ShopStyle, w: number) {
  // Twin garment racks + tailored suit jackets
  rect(ctx, "#4d3e34", w * 0.13, 105, 12, 248);
  rect(ctx, "#4d3e34", w * 0.87, 105, 12, 248);
  rect(ctx, "#6c5947", w * 0.13, 106, w * 0.74, 10);
  for (let i = 0; i < 14; i++) {
    const x = w * 0.17 + i * (w * 0.049);
    ctx.strokeStyle = "#b09e7e";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, 118);
    ctx.lineTo(x - 16, 142);
    ctx.lineTo(x + 16, 142);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = ["#4a5b68", "#7d7061", "#3e4844", style.accent][i % 4];
    ctx.beginPath();
    ctx.moveTo(x - 20, 146);
    ctx.lineTo(x + 20, 146);
    ctx.lineTo(x + 26, 262);
    ctx.lineTo(x - 26, 262);
    ctx.closePath();
    ctx.fill();
  }
  rect(ctx, "#8c7864", w * 0.28, 338, w * 0.44, 24);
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
    case "tailor": drawTailor(ctx, style, w); break;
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

function paintSign(target: Surface, style: ShopStyle) {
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
  ctx.lineWidth = 4;
  ctx.strokeRect(7, 7, width - 14, height - 14);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = style.foreground;
  ctx.font = "bold 68px sans-serif";
  ctx.fillText(style.name, width / 2, height * 0.43, width - 50);
  ctx.font = "24px sans-serif";
  ctx.fillText(style.subtitle, width / 2, height * 0.75, width - 60);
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

/** One reusable pair per store type, shared across all city blocks. */
export function createStoreTextures(): {
  windows: THREE.CanvasTexture[];
  signs: THREE.CanvasTexture[];
  awnings: Record<"awning-red" | "awning-green" | "awning-blue" | "awning-cream", THREE.CanvasTexture>;
} {
  const windows: THREE.CanvasTexture[] = [];
  const signs: THREE.CanvasTexture[] = [];
  SHOP_STYLES.forEach((style, index) => {
    const display = surface(2048, 512);
    paintDisplay(style.kind, display, style, 849 + index * 11);
    windows.push(asTexture(display.canvas));
    const sign = surface(768, 160);
    paintSign(sign, style);
    signs.push(asTexture(sign.canvas));
  });
  const awnings = {
    "awning-red": paintAwning("#8b5149"),
    "awning-green": paintAwning("#4a6555"),
    "awning-blue": paintAwning("#4b6471"),
    "awning-cream": paintAwning("#c4b49a"),
  };
  return { windows, signs, awnings };
}
