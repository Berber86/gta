import * as THREE from "three";

export interface CrowdCanvasContextLike {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  lineCap: CanvasLineCap;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number): void;
  ellipse(
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    rotation: number,
    startAngle: number,
    endAngle: number,
  ): void;
  fill(): void;
  stroke(): void;
  fillRect(x: number, y: number, w: number, h: number): void;
}

function makeCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  return { canvas, ctx };
}

function solidTexture(hex: string, srgb = true): THREE.DataTexture {
  const c = new THREE.Color(hex);
  const data = new Uint8Array([
    Math.round(c.r * 255),
    Math.round(c.g * 255),
    Math.round(c.b * 255),
    255,
  ]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildNormalTexture(
  width: number,
  height: number,
  heightFn: (u: number, v: number) => number,
  strength: number,
): THREE.DataTexture {
  const data = new Uint8Array(width * height * 4);
  const du = 1 / width;
  const dv = 1 / height;
  let ptr = 0;
  for (let y = 0; y < height; y++) {
    const v = y / height;
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const hL = heightFn((u - du + 1) % 1, v);
      const hR = heightFn((u + du) % 1, v);
      const hD = heightFn(u, Math.max(0, v - dv));
      const hU = heightFn(u, Math.min(1, v + dv));
      const nx = -(hR - hL) * strength;
      const ny = -(hU - hD) * strength;
      const nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      data[ptr++] = Math.round(((nx * inv) * 0.5 + 0.5) * 255);
      data[ptr++] = Math.round(((ny * inv) * 0.5 + 0.5) * 255);
      data[ptr++] = Math.round(((nz * inv) * 0.5 + 0.5) * 255);
      data[ptr++] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Neutral-complexion high-resolution facial shading map (1024 x 512) multiplied
 * by each pedestrian's `outfit.skin` instance colour. Aligned to `head` UVs:
 *   u = 0.50 is dead-centre front (+Z);
 *   3D eye sockets sit at u = 0.50 ± 0.065, py = 0.453 * h;
 *   3D brow ridge at py = 0.368 * h;
 *   3D nose tip at py = 0.566 * h, nostrils at py = 0.594 * h;
 *   3D sculpted lips at py = 0.708 * h.
 */
export function paintCrowdFace(ctx: CrowdCanvasContextLike, w = 1024, h = 512): void {
  // Neutral warm-ivory carrier so `instanceColor` reproduces fair, olive, bronze & deep skin cleanly.
  ctx.fillStyle = "#f4eee8";
  ctx.fillRect(0, 0, w, h);

  // Subsurface warmth zones: cheeks, nose bridge & ears carry subtle natural rose-warmth;
  // under-chin and scalp carry soft ambient occlusion.
  ctx.fillStyle = "rgba(182, 152, 136, 0.16)";
  ctx.fillRect(0, 0, w, 0.22 * h);
  ctx.fillStyle = "rgba(255, 248, 240, 0.24)";
  ctx.fillRect(0, 0.24 * h, w, 0.14 * h); // sunlit forehead
  ctx.fillStyle = "rgba(232, 174, 158, 0.16)";
  ctx.fillRect(0.34 * w, 0.46 * h, 0.32 * w, 0.14 * h); // malar cheek vitality
  ctx.fillStyle = "rgba(150, 122, 108, 0.22)";
  ctx.fillRect(0, 0.82 * h, w, 0.18 * h); // under-jaw AO

  // Cheekbone specular lift
  ctx.fillStyle = "rgba(255, 252, 248, 0.32)";
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.ellipse((0.5 + side * 0.086) * w, 0.515 * h, 0.038 * w, 0.046 * h, side * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }

  // Orbital socket shading, lash frames, eyelid creases & feathered eyebrows
  for (const side of [-1, 1] as const) {
    const ex = (0.5 + side * 0.065) * w;
    const ey = 0.453 * h;
    const rx = 0.023 * w;
    const ry = 0.024 * h;

    // Soft orbital depth around the 3D eyeball socket
    ctx.fillStyle = "rgba(138, 104, 90, 0.34)";
    ctx.beginPath();
    ctx.ellipse(ex, ey - ry * 0.18, rx * 1.48, ry * 1.65, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp dark upper lash frame & palpebral crease
    ctx.strokeStyle = "rgba(38, 28, 24, 0.82)";
    ctx.lineWidth = Math.max(2.2, h * 0.0072);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(ex - rx * 1.06, ey + ry * 0.14);
    ctx.quadraticCurveTo(ex, ey - ry * 1.28, ex + rx * 1.08, ey + ry * 0.12);
    ctx.stroke();

    ctx.strokeStyle = "rgba(112, 82, 70, 0.52)";
    ctx.lineWidth = Math.max(1.2, h * 0.0034);
    ctx.beginPath();
    ctx.moveTo(ex - rx * 0.96, ey - ry * 0.58);
    ctx.quadraticCurveTo(ex, ey - ry * 1.68, ex + rx * 0.96, ey - ry * 0.48);
    ctx.stroke();

    // Subtle lower lash waterline
    ctx.strokeStyle = "rgba(118, 88, 76, 0.44)";
    ctx.beginPath();
    ctx.moveTo(ex - rx * 0.94, ey + ry * 0.28);
    ctx.quadraticCurveTo(ex, ey + ry * 1.15, ex + rx * 0.94, ey + ry * 0.24);
    ctx.stroke();

    // Sculpted natural eyebrow with individual hair strokes along the 3D brow ridge
    const bxInner = (0.5 + side * 0.028) * w;
    const bxArch = (0.5 + side * 0.068) * w;
    const bxOuter = (0.5 + side * 0.098) * w;
    const byInner = 0.376 * h;
    const byArch = 0.352 * h;
    const byOuter = 0.378 * h;

    ctx.strokeStyle = "rgba(48, 36, 30, 0.76)";
    ctx.lineWidth = Math.max(3.6, h * 0.0155);
    ctx.beginPath();
    ctx.moveTo(bxInner, byInner);
    ctx.quadraticCurveTo(bxArch, byArch, bxOuter, byOuter);
    ctx.stroke();

    // Fine directional brow hairs
    ctx.strokeStyle = "rgba(32, 23, 19, 0.52)";
    ctx.lineWidth = Math.max(1, w * 0.0012);
    for (let s = 0; s <= 14; s++) {
      const t = s / 14;
      const hx = (1 - t) * (1 - t) * bxInner + 2 * (1 - t) * t * bxArch + t * t * bxOuter;
      const hy = (1 - t) * (1 - t) * byInner + 2 * (1 - t) * t * byArch + t * t * byOuter;
      ctx.beginPath();
      ctx.moveTo(hx, hy + h * 0.006);
      ctx.lineTo(hx + side * w * 0.004, hy - h * 0.007);
      ctx.stroke();
    }
  }

  // 3D Nose lateral wall shading, bridge highlight, alar crease & nostrils
  ctx.fillStyle = "rgba(148, 114, 98, 0.26)";
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.ellipse((0.5 + side * 0.019) * w, 0.512 * h, 0.0065 * w, 0.064 * h, side * 0.06, 0, Math.PI * 2);
    ctx.fill();
    // Alar wing crease
    ctx.beginPath();
    ctx.ellipse((0.5 + side * 0.023) * w, 0.580 * h, 0.006 * w, 0.016 * h, side * -0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(255, 253, 250, 0.40)";
  ctx.beginPath();
  ctx.ellipse(0.5 * w, 0.508 * h, 0.0065 * w, 0.056 * h, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0.5 * w, 0.566 * h, 0.0095 * w, 0, Math.PI * 2);
  ctx.fill();

  // Shaded nostrils
  ctx.fillStyle = "rgba(68, 46, 38, 0.78)";
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.ellipse((0.5 + side * 0.013) * w, 0.594 * h, 0.0055 * w, 0.0072 * h, side * 0.38, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle nasolabial fold hints & philtrum columns
  ctx.strokeStyle = "rgba(152, 116, 102, 0.24)";
  ctx.lineWidth = Math.max(1.5, w * 0.0022);
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo((0.5 + side * 0.026) * w, 0.586 * h);
    ctx.quadraticCurveTo((0.5 + side * 0.048) * w, 0.648 * h, (0.5 + side * 0.044) * w, 0.712 * h);
    ctx.stroke();
  }

  // Sculpted natural warm-rose lips aligned to the 3D upper & lower lip relief (py = 0.708 * h)
  const my = 0.708 * h;
  const mw = 0.036 * w;
  ctx.fillStyle = "rgba(182, 114, 104, 0.62)";
  ctx.beginPath();
  ctx.moveTo(0.5 * w - mw, my);
  ctx.quadraticCurveTo(0.5 * w - mw * 0.36, my - 0.020 * h, 0.5 * w, my - 0.012 * h);
  ctx.quadraticCurveTo(0.5 * w + mw * 0.36, my - 0.020 * h, 0.5 * w + mw, my);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "rgba(204, 134, 122, 0.58)";
  ctx.beginPath();
  ctx.moveTo(0.5 * w - mw * 0.94, my);
  ctx.quadraticCurveTo(0.5 * w, my + 0.030 * h, 0.5 * w + mw * 0.94, my);
  ctx.closePath();
  ctx.fill();

  // Lower-lip specular highlight & oral commissure line
  ctx.fillStyle = "rgba(255, 240, 236, 0.38)";
  ctx.beginPath();
  ctx.ellipse(0.5 * w, my + 0.011 * h, mw * 0.44, 0.0055 * h, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "rgba(88, 52, 46, 0.68)";
  ctx.lineWidth = Math.max(1.4, h * 0.0044);
  ctx.beginPath();
  ctx.moveTo(0.5 * w - mw, my + 0.001 * h);
  ctx.quadraticCurveTo(0.5 * w, my + 0.004 * h, 0.5 * w + mw, my + 0.001 * h);
  ctx.stroke();

  // Chin crease AO
  ctx.fillStyle = "rgba(136, 102, 88, 0.26)";
  ctx.beginPath();
  ctx.ellipse(0.5 * w, 0.760 * h, 0.024 * w, 0.011 * h, 0, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * High-detail 256 x 256 eyeball map projected planar-front onto the 3D eyeball
 * spheres: crisp ivory sclera, upper-lid shadow, dark limbal ring, radial iris
 * fibres, deep black pupil and dual specular catchlights.
 */
export function paintCrowdEye(ctx: CrowdCanvasContextLike, size = 256): void {
  const c = size * 0.5;
  ctx.fillStyle = "#f2eee7";
  ctx.fillRect(0, 0, size, size);

  // Subtle vascular warmth at inner/outer scleral periphery
  ctx.fillStyle = "rgba(218, 178, 168, 0.24)";
  ctx.beginPath();
  ctx.arc(c, c, size * 0.48, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f3efe9";
  ctx.beginPath();
  ctx.arc(c, c, size * 0.40, 0, Math.PI * 2);
  ctx.fill();

  // Upper eyelid soft AO shadow across top of sclera
  ctx.fillStyle = "rgba(128, 116, 110, 0.34)";
  ctx.fillRect(0, 0, size, size * 0.30);

  // Dark limbal ring
  const irisR = size * 0.235;
  ctx.fillStyle = "#221813";
  ctx.beginPath();
  ctx.arc(c, c, irisR, 0, Math.PI * 2);
  ctx.fill();

  // Neutral fibrous iris body tinted per-instance by `outfit.eyeColor` in shader
  ctx.fillStyle = "#b6b0a8";
  ctx.beginPath();
  ctx.arc(c, c, irisR * 0.85, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "rgba(228, 224, 218, 0.72)";
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * irisR * 0.36, c + Math.sin(a) * irisR * 0.36);
    ctx.lineTo(c + Math.cos(a) * irisR * 0.80, c + Math.sin(a) * irisR * 0.80);
    ctx.stroke();
  }

  // Deep pupil
  ctx.fillStyle = "#090a0d";
  ctx.beginPath();
  ctx.arc(c, c, irisR * 0.40, 0, Math.PI * 2);
  ctx.fill();

  // Primary & secondary corneal catchlights
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(c - irisR * 0.30, c - irisR * 0.32, irisR * 0.19, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255, 255, 255, 0.68)";
  ctx.beginPath();
  ctx.arc(c + irisR * 0.26, c + irisR * 0.26, irisR * 0.10, 0, Math.PI * 2);
  ctx.fill();
}

export interface CrowdTextureSet {
  faceMap: THREE.Texture;
  eyeMap: THREE.Texture;
  skinNormalMap: THREE.DataTexture;
  wovenNormalMap: THREE.DataTexture;
  twillNormalMap: THREE.DataTexture;
  hairNormalMap: THREE.DataTexture;
  leatherNormalMap: THREE.DataTexture;
  dispose(): void;
}

export function createCrowdTextures(): CrowdTextureSet {
  const owned: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(tex: T): T => {
    owned.push(tex);
    return tex;
  };

  const faceCanvas = makeCanvas(1024, 512);
  let faceMap: THREE.Texture;
  if (faceCanvas) {
    paintCrowdFace(faceCanvas.ctx, 1024, 512);
    const tex = new THREE.CanvasTexture(faceCanvas.canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    faceMap = track(tex);
  } else {
    faceMap = track(solidTexture("#f4eee8"));
  }

  const eyeCanvas = makeCanvas(256, 256);
  let eyeMap: THREE.Texture;
  if (eyeCanvas) {
    paintCrowdEye(eyeCanvas.ctx, 256);
    const tex = new THREE.CanvasTexture(eyeCanvas.canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    eyeMap = track(tex);
  } else {
    eyeMap = track(solidTexture("#f2eee7"));
  }

  const skinNormalMap = track(
    buildNormalTexture(
      128,
      128,
      (u, v) => Math.sin(u * Math.PI * 68) * Math.cos(v * Math.PI * 68) * 0.16,
      0.65,
    ),
  );

  // Fine woven cotton/linen shirt & drape folds normal map
  const wovenNormalMap = track(
    buildNormalTexture(
      256,
      256,
      (u, v) => {
        const weave = (Math.sin(u * Math.PI * 180) + Math.cos(v * Math.PI * 180)) * 0.22;
        const folds = Math.sin((u * 5 + v * 2.5) * Math.PI * 2) * 0.28;
        return weave + folds;
      },
      1.9,
    ),
  );

  // Diagonal 45-degree twill & crease normal map for tailored trousers, shorts & coats
  const twillNormalMap = track(
    buildNormalTexture(
      256,
      256,
      (u, v) => {
        const twill = Math.sin((u * 140 + v * 140) * Math.PI * 2) * 0.28;
        const creases = Math.sin(v * Math.PI * 16 + Math.cos(u * Math.PI * 4)) * 0.24;
        return twill + creases;
      },
      2.0,
    ),
  );

  // Directional hair-strand fibre normal map for silky sun highlights across crops, bobs & ponytails
  const hairNormalMap = track(
    buildNormalTexture(
      256,
      256,
      (u, v) =>
        Math.sin(u * Math.PI * 2 * 110 + Math.sin(v * Math.PI * 6) * 0.8) * 0.42 +
        Math.sin(u * Math.PI * 2 * 28) * 0.20,
      2.4,
    ),
  );

  // Fine pebbled calfskin leather normal map for shoes, belts & bags
  const leatherNormalMap = track(
    buildNormalTexture(
      128,
      128,
      (u, v) =>
        Math.sin(u * Math.PI * 96 + Math.cos(v * Math.PI * 48)) *
        Math.cos(v * Math.PI * 96 - Math.sin(u * Math.PI * 48)) *
        0.26,
      1.6,
    ),
  );

  return {
    faceMap,
    eyeMap,
    skinNormalMap,
    wovenNormalMap,
    twillNormalMap,
    hairNormalMap,
    leatherNormalMap,
    dispose() {
      for (const t of owned) t.dispose();
    },
  };
}
