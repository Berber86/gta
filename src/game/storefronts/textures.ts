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
  const wall = ctx.createLinearGradient(0, 0, 0, h);
  wall.addColorStop(0, "#6d7169");
  wall.addColorStop(0.64, "#a1947b");
  wall.addColorStop(1, "#4a4540");
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, w, h);
  // A darker side wall and a perspective floor suggest depth behind glass.
  ctx.fillStyle = "rgba(33,39,40,.42)";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w * 0.13, h * 0.14);
  ctx.lineTo(w * 0.13, h * 0.72);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#514e46";
  ctx.beginPath();
  ctx.moveTo(w * 0.13, h * 0.72);
  ctx.lineTo(w * 0.9, h * 0.72);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();
  rect(ctx, style.background, w * 0.15, h * 0.18, w * 0.73, h * 0.04);
  for (let i = 0; i < 4; i++) {
    const x = w * (0.24 + i * 0.19);
    rect(ctx, "#393e3b", x, h * 0.05, 3, h * 0.13);
    ellipse(ctx, "#ffe7b0", x + 1, h * 0.18, 14, 5);
    ellipse(ctx, "rgba(255,218,147,.2)", x + 1, h * 0.19, 27, 12);
  }
}

function drawShelves(ctx: CanvasRenderingContext2D, style: ShopStyle, random: Random) {
  const x0 = 140;
  const shelfWidth = 710;
  rect(ctx, "#51483d", x0, 105, shelfWidth, 220);
  for (let row = 0; row < 4; row++) {
    const y = 150 + row * 52;
    rect(ctx, "#332e29", x0, y, shelfWidth, 8);
    for (let column = 0; column < 18; column++) {
      const x = x0 + 12 + column * 38;
      const itemHeight = 18 + random.range(0, 17);
      const color = [style.accent, "#d0b693", "#708078", "#a47258"][random.integer(0, 4)];
      rect(ctx, color, x, y - itemHeight, 13 + random.range(0, 8), itemHeight);
      rect(ctx, "rgba(245,232,204,.42)", x + 2, y - itemHeight + 4, 9, 3);
    }
  }
}

function drawCafe(ctx: CanvasRenderingContext2D, style: ShopStyle) {
  rect(ctx, "#594334", 150, 250, 705, 88);
  rect(ctx, "#a57d5a", 145, 244, 715, 12);
  rect(ctx, "#353a37", 230, 197, 150, 47);
  rect(ctx, "#a8a49a", 248, 207, 115, 25);
  for (const x of [475, 560, 645]) {
    ellipse(ctx, "#e2d8c5", x, 230, 20, 7);
    rect(ctx, "#e2d8c5", x - 14, 210, 28, 18);
    ellipse(ctx, style.accent, x, 210, 14, 4);
  }
  for (const x of [240, 770]) {
    rect(ctx, "#342e29", x, 338, 9, 66);
    ellipse(ctx, "#b99c78", x, 337, 38, 8);
  }
}

function drawMarket(ctx: CanvasRenderingContext2D, style: ShopStyle, random: Random) {
  drawShelves(ctx, style, random);
  for (let i = 0; i < 4; i++) {
    const x = 170 + i * 174;
    rect(ctx, "#89674a", x, 318, 145, 55);
    rect(ctx, "#b68a60", x, 314, 145, 8);
    for (let j = 0; j < 7; j++) {
      const color = ["#bd5541", "#d1aa54", "#7d984f"][j % 3];
      ellipse(ctx, color, x + 15 + j * 18, 311 - (j % 2) * 5, 9, 8);
    }
  }
}

function drawBooks(ctx: CanvasRenderingContext2D, style: ShopStyle, random: Random) {
  drawShelves(ctx, style, random);
  rect(ctx, "#795a40", 325, 340, 330, 12);
  rect(ctx, "#493a30", 345, 352, 10, 65);
  rect(ctx, "#493a30", 625, 352, 10, 65);
  for (let i = 0; i < 6; i++) rect(ctx, ["#b49c78", "#6a7775", "#a87158"][i % 3], 355 + i * 41, 328 - i % 2 * 5, 35, 9);
}

function drawFlorist(ctx: CanvasRenderingContext2D, random: Random) {
  rect(ctx, "#806650", 145, 325, 700, 17);
  for (let i = 0; i < 14; i++) {
    const x = 165 + i * 47;
    rect(ctx, i % 2 ? "#bca080" : "#8c7058", x - 11, 286, 22, 39);
    rect(ctx, "#61754b", x - 2, 241, 4, 45);
    for (let j = 0; j < 3; j++) {
      const color = ["#d7a5a0", "#e0cc9e", "#d49075", "#c3b2c1"][random.integer(0, 4)];
      ellipse(ctx, color, x + random.signed(12), 240 + random.signed(12), 8, 8);
    }
  }
}

function drawDiner(ctx: CanvasRenderingContext2D) {
  rect(ctx, "#9b654b", 145, 270, 710, 75);
  rect(ctx, "#e4ceb1", 135, 261, 730, 12);
  for (let i = 0; i < 6; i++) {
    const x = 200 + i * 105;
    rect(ctx, "#777a76", x, 345, 8, 60);
    ellipse(ctx, "#bd584c", x + 4, 345, 27, 7);
  }
  rect(ctx, "#554943", 250, 178, 150, 70);
  rect(ctx, "#c8b18e", 260, 187, 130, 50);
  rect(ctx, "#51483e", 620, 172, 145, 83);
}

function drawTailor(ctx: CanvasRenderingContext2D, style: ShopStyle) {
  rect(ctx, "#5a4a40", 170, 105, 10, 240);
  rect(ctx, "#5a4a40", 835, 105, 10, 240);
  rect(ctx, "#75614e", 170, 106, 675, 10);
  for (let i = 0; i < 9; i++) {
    const x = 215 + i * 68;
    ctx.strokeStyle = "#b6a585";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, 118);
    ctx.lineTo(x - 20, 142);
    ctx.lineTo(x + 20, 142);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = ["#536572", "#897b6b", "#4a5551", style.accent][i % 4];
    ctx.beginPath();
    ctx.moveTo(x - 26, 146);
    ctx.lineTo(x + 26, 146);
    ctx.lineTo(x + 35, 260);
    ctx.lineTo(x - 35, 260);
    ctx.closePath();
    ctx.fill();
  }
  rect(ctx, "#98846e", 300, 340, 420, 17);
}

function paintDisplay(kind: ShopKind, target: Surface, style: ShopStyle, seed: number) {
  const { ctx, width: w, height: h } = target;
  const random = new Random(seed);
  drawRoom(target, style);
  switch (kind) {
    case "cafe": drawCafe(ctx, style); break;
    case "market": drawMarket(ctx, style, random); break;
    case "books": drawBooks(ctx, style, random); break;
    case "florist": drawFlorist(ctx, random); break;
    case "diner": drawDiner(ctx); break;
    case "tailor": drawTailor(ctx, style); break;
  }
  // Restrained glass tint and highlights tie the illustration to the outside world.
  rect(ctx, "rgba(51,83,91,.18)", 0, 0, w, h);
  ctx.fillStyle = "rgba(212,232,230,.11)";
  ctx.beginPath();
  ctx.moveTo(w * 0.04, 0);
  ctx.lineTo(w * 0.28, 0);
  ctx.lineTo(w * 0.06, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w * 0.72, 0);
  ctx.lineTo(w * 0.78, 0);
  ctx.lineTo(w * 0.56, h);
  ctx.lineTo(w * 0.50, h);
  ctx.closePath();
  ctx.fill();
}

function paintSign(target: Surface, style: ShopStyle) {
  const { ctx, width, height } = target;
  rect(ctx, style.background, 0, 0, width, height);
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

/** One reusable pair per store type, shared across all city blocks. */
export function createStoreTextures(): { windows: THREE.CanvasTexture[]; signs: THREE.CanvasTexture[] } {
  const windows: THREE.CanvasTexture[] = [];
  const signs: THREE.CanvasTexture[] = [];
  SHOP_STYLES.forEach((style, index) => {
    const display = surface(1024, 512);
    paintDisplay(style.kind, display, style, 849 + index * 11);
    windows.push(asTexture(display.canvas));
    const sign = surface(768, 160);
    paintSign(sign, style);
    signs.push(asTexture(sign.canvas));
  });
  return { windows, signs };
}
