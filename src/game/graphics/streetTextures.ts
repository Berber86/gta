import * as THREE from "three";
import { Random } from "./random";

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  const context = element.getContext("2d");
  if (!context) throw new Error("Canvas texture is unavailable");
  return [element, context];
}

function texture(element: HTMLCanvasElement): THREE.CanvasTexture {
  const result = new THREE.CanvasTexture(element);
  result.colorSpace = THREE.SRGBColorSpace;
  result.anisotropy = 8;
  return result;
}

/** Road-paint arrow with transparent, worn edges. */
export function arrowTexture(seed = 71): THREE.CanvasTexture {
  const [element, ctx] = canvas(128, 256);
  ctx.fillStyle = "#e5e2d8";
  ctx.beginPath();
  ctx.moveTo(64, 12);
  ctx.lineTo(112, 92);
  ctx.lineTo(83, 92);
  ctx.lineTo(83, 241);
  ctx.lineTo(45, 241);
  ctx.lineTo(45, 92);
  ctx.lineTo(16, 92);
  ctx.closePath();
  ctx.fill();
  const random = new Random(seed);
  ctx.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 700; i++) {
    ctx.fillStyle = `rgba(0,0,0,${random.range(0.1, 0.55)})`;
    ctx.fillRect(random.range(0, 128), random.range(0, 256), random.range(0.4, 2.3), random.range(1, 5));
  }
  ctx.globalCompositeOperation = "source-over";
  return texture(element);
}

/** Grate uses an alpha background so its slots remain visibly dark. */
export function drainTexture(): THREE.CanvasTexture {
  const [element, ctx] = canvas(128, 256);
  ctx.fillStyle = "#383d3d";
  ctx.fillRect(0, 0, 128, 256);
  ctx.strokeStyle = "#9a9e99";
  ctx.lineWidth = 7;
  ctx.strokeRect(4, 4, 120, 248);
  ctx.fillStyle = "#777f7c";
  for (let y = 25; y < 240; y += 25) {
    ctx.fillRect(10, y, 108, 7);
  }
  ctx.fillStyle = "#505a58";
  ctx.fillRect(61, 10, 6, 236);
  return texture(element);
}

/** A simple road sign is a canvas texture, not a distance-dependent CSS label. */
export function speedSignTexture(): THREE.CanvasTexture {
  const [element, ctx] = canvas(128, 128);
  ctx.clearRect(0, 0, 128, 128);
  ctx.fillStyle = "#ede9dd";
  ctx.beginPath();
  ctx.roundRect(9, 4, 110, 120, 8);
  ctx.fill();
  ctx.strokeStyle = "#343b3c";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = "#273133";
  ctx.textAlign = "center";
  ctx.font = "bold 17px Arial, sans-serif";
  ctx.fillText("SPEED", 64, 29);
  ctx.fillText("LIMIT", 64, 48);
  ctx.font = "bold 53px Arial, sans-serif";
  ctx.fillText("35", 64, 103);
  return texture(element);
}

/** Yellow diamond pedestrian-crossing warning sign (`images.jpg` street detail). */
export function warningSignTexture(): THREE.CanvasTexture {
  const [element, ctx] = canvas(128, 128);
  ctx.clearRect(0, 0, 128, 128);
  ctx.save();
  ctx.translate(64, 64);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = "#e8b326";
  ctx.strokeStyle = "#222426";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(-42, -42, 84, 84, 7);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Simple bold crossing pictogram
  ctx.fillStyle = "#1b1d1f";
  ctx.beginPath();
  ctx.arc(64, 38, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 5.5;
  ctx.lineCap = "round";
  ctx.strokeStyle = "#1b1d1f";
  ctx.beginPath();
  ctx.moveTo(64, 46);
  ctx.lineTo(63, 66);
  ctx.lineTo(52, 85);
  ctx.moveTo(63, 66);
  ctx.lineTo(74, 85);
  ctx.moveTo(52, 56);
  ctx.lineTo(75, 53);
  ctx.stroke();
  // Dashed crosswalk lines below feet
  ctx.fillRect(42, 91, 10, 4);
  ctx.fillRect(59, 91, 10, 4);
  ctx.fillRect(76, 91, 10, 4);
  return texture(element);
}

/** A small collection of paper and leaf silhouettes for sidewalk clutter. */
export function debrisTexture(seed = 711): THREE.CanvasTexture {
  const [element, ctx] = canvas(128, 128);
  const random = new Random(seed);
  for (let i = 0; i < 14; i++) {
    ctx.save();
    ctx.translate(random.range(10, 118), random.range(10, 118));
    ctx.rotate(random.range(0, Math.PI));
    ctx.fillStyle = random.chance(0.5) ? "rgba(197,184,156,.8)" : "rgba(114,106,69,.8)";
    ctx.beginPath();
    ctx.ellipse(0, 0, random.range(3, 8), random.range(1, 3), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  return texture(element);
}
