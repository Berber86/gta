import * as THREE from "three";
import { Random } from "../graphics/random";
import type { WearKind } from "./wearLayout";

function createCanvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to create road wear texture");
  return [canvas, context];
}

function grain(ctx: CanvasRenderingContext2D, random: Random, count: number) {
  for (let i = 0; i < count; i++) {
    const x = random.range(12, 244);
    const y = random.range(12, 244);
    ctx.fillStyle = random.chance(0.5) ? "rgba(190,184,174,.12)" : "rgba(15,17,18,.13)";
    const size = random.range(0.5, 2.5);
    ctx.fillRect(x, y, size, size);
  }
}

function paintPatch(ctx: CanvasRenderingContext2D, random: Random) {
  ctx.beginPath();
  const corners = [
    [35, 25], [120, 19], [218, 31], [235, 89], [225, 210],
    [171, 229], [61, 220], [26, 174], [24, 70],
  ];
  corners.forEach(([x, y], index) => {
    const px = x + random.signed(6);
    const py = y + random.signed(6);
    if (index === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.fillStyle = "rgba(44,45,44,.85)";
  ctx.fill();
  ctx.strokeStyle = "rgba(18,19,20,.7)";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.save();
  ctx.clip();
  grain(ctx, random, 1800);
  ctx.restore();
}

function jaggedLine(ctx: CanvasRenderingContext2D, random: Random, startX: number, startY: number, endY: number, branches: boolean) {
  let x = startX;
  let y = startY;
  ctx.beginPath();
  ctx.moveTo(x, y);
  while (y < endY) {
    x = Math.max(24, Math.min(232, x + random.signed(20)));
    y += random.range(9, 24);
    ctx.lineTo(x, Math.min(y, endY));
  }
  ctx.stroke();
  if (!branches) return;
  for (let i = 0; i < 5; i++) {
    const branchY = random.range(startY + 15, endY - 15);
    const side = random.chance(0.5) ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(startX, branchY);
    ctx.lineTo(startX + side * random.range(18, 36), branchY + random.range(8, 20));
    ctx.lineTo(startX + side * random.range(36, 55), branchY + random.range(20, 35));
    ctx.stroke();
  }
}

function paintCrack(ctx: CanvasRenderingContext2D, random: Random) {
  ctx.strokeStyle = "rgba(12,13,14,.76)";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  jaggedLine(ctx, random, 128, 12, 244, true);
  ctx.strokeStyle = "rgba(178,175,162,.22)";
  ctx.lineWidth = 1;
  jaggedLine(ctx, random, 132, 15, 240, false);
}

function paintTire(ctx: CanvasRenderingContext2D, random: Random) {
  for (const center of [78, 178]) {
    const gradient = ctx.createLinearGradient(center - 25, 0, center + 25, 0);
    gradient.addColorStop(0, "rgba(17,19,20,0)");
    gradient.addColorStop(0.5, "rgba(17,19,20,.52)");
    gradient.addColorStop(1, "rgba(17,19,20,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(center - 25, 3, 50, 250);
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = "rgba(111,109,99,.1)";
      ctx.fillRect(center + random.signed(15), random.range(0, 256), random.range(1, 4), random.range(4, 20));
    }
  }
}

function paintStain(ctx: CanvasRenderingContext2D) {
  const gradient = ctx.createRadialGradient(128, 128, 3, 128, 128, 105);
  gradient.addColorStop(0, "rgba(22,23,22,.8)");
  gradient.addColorStop(0.5, "rgba(28,27,24,.45)");
  gradient.addColorStop(1, "rgba(28,27,24,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);
}

function paintSeam(ctx: CanvasRenderingContext2D, random: Random) {
  ctx.strokeStyle = "rgba(20,21,22,.7)";
  ctx.lineWidth = 8;
  ctx.lineCap = "round";
  jaggedLine(ctx, random, 128, 10, 246, false);
  ctx.strokeStyle = "rgba(91,86,78,.4)";
  ctx.lineWidth = 2;
  jaggedLine(ctx, random, 128, 14, 241, false);
}

export function createWearTexture(kind: WearKind): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas();
  const random = new Random(2134 + ["patch", "crack", "tire", "stain", "seam"].indexOf(kind) * 19);
  switch (kind) {
    case "patch": paintPatch(ctx, random); break;
    case "crack": paintCrack(ctx, random); break;
    case "tire": paintTire(ctx, random); break;
    case "stain": paintStain(ctx); break;
    case "seam": paintSeam(ctx, random); break;
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
