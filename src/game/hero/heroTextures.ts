import * as THREE from "three";

/**
 * Minimal 2D canvas subset so `paintHeroFace` can be verified directly in Node
 * unit tests without requiring a browser DOM.
 */
export interface HeroCanvasContextLike {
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

function createCanvas2D(width: number, height: number): {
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

function solidDataTexture(hex: string, srgb = true): THREE.DataTexture {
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

function buildNormalMap(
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
      const dx = (hR - hL) * strength;
      const dy = (hU - hD) * strength;
      const nx = -dx;
      const ny = -dy;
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

function seededNoise(i: number): number {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/* ----------------------------------------------------- 1. Hero Face Painter */

/**
 * Paints the hero's full-colour tanned face map aligned to `createHeroHeadGeometry()` UVs:
 *   u = 0.50 is dead-centre front (+Z);
 *   eyes sit at u = 0.50 ± 0.055, py = 0.435 * h;
 *   brows at py = 0.352 * h;
 *   nose tip at py = 0.561 * h;
 *   mouth at py = 0.688 * h;
 *   jawline/chin stubble across py = 0.61..0.95 * h.
 */
export function paintHeroFace(ctx: HeroCanvasContextLike, w = 1024, h = 512): void {
  // 1. Warm golden-bronze tanned skin base
  ctx.fillStyle = "#c88963";
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical warmth bands: sunlit forehead/cheekbones, richer jaw/neck shadow
  const bands: ReadonlyArray<{ y0: number; y1: number; color: string }> = [
    { y0: 0.0, y1: 0.26, color: "rgba(92, 58, 40, 0.22)" }, // scalp / cap shadow
    { y0: 0.26, y1: 0.40, color: "rgba(232, 174, 134, 0.18)" }, // sunlit forehead & brow
    { y0: 0.44, y1: 0.58, color: "rgba(205, 118, 92, 0.14)" }, // sun-kissed cheeks & nose warmth
    { y0: 0.78, y1: 1.0, color: "rgba(112, 68, 46, 0.22)" }, // under-jaw & chin depth
  ];
  for (const band of bands) {
    ctx.fillStyle = band.color;
    ctx.fillRect(0, band.y0 * h, w, (band.y1 - band.y0) * h);
  }

  // Sunlit cheekbone highlights & T-zone sheen
  ctx.fillStyle = "rgba(245, 198, 162, 0.22)";
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.ellipse((0.5 + side * 0.078) * w, 0.505 * h, 0.036 * w, 0.048 * h, side * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Cropped dark espresso hair fade along crown, temples, sideburns & nape
  ctx.fillStyle = "#241b16";
  ctx.fillRect(0, 0, w, 0.20 * h);
  // Nape & back-of-head tapered crop (u < 0.24 and u > 0.76)
  ctx.fillRect(0, 0.18 * h, 0.24 * w, 0.44 * h);
  ctx.fillRect(0.76 * w, 0.18 * h, 0.24 * w, 0.44 * h);
  // Temple & sideburn barbershop fade (u ~ 0.34 and 0.66)
  ctx.fillStyle = "rgba(38, 28, 22, 0.72)";
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.ellipse((0.5 + side * 0.175) * w, 0.40 * h, 0.022 * w, 0.14 * h, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Hair tuft visible through the backwards cap's forehead cutout (u ~ 0.50, py ~ 0.22*h)
  ctx.fillStyle = "#231a15";
  ctx.beginPath();
  ctx.ellipse(0.5 * w, 0.215 * h, 0.068 * w, 0.048 * h, 0, 0, Math.PI * 2);
  ctx.fill();

  // 3. Masculine 5-o'clock beard & moustache stubble shadow + crisp follicles
  ctx.fillStyle = "rgba(46, 35, 29, 0.20)";
  ctx.beginPath();
  ctx.ellipse(0.5 * w, 0.79 * h, 0.155 * w, 0.155 * h, 0, 0, Math.PI * 2);
  ctx.fill();

  // Clear natural cheek skin above the beard line so the jaw contour looks sharp!
  ctx.fillStyle = "#c98a64";
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.ellipse((0.5 + side * 0.092) * w, 0.60 * h, 0.056 * w, 0.082 * h, side * -0.28, 0, Math.PI * 2);
    ctx.fill();
  }

  // Upper-lip moustache shadow & soul-patch accent
  ctx.fillStyle = "rgba(42, 31, 25, 0.24)";
  ctx.beginPath();
  ctx.ellipse(0.5 * w, 0.642 * h, 0.048 * w, 0.024 * h, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0.5 * w, 0.742 * h, 0.018 * w, 0.022 * h, 0, 0, Math.PI * 2);
  ctx.fill();

  // Individual micro-stubble hair follicles across jaw, chin & moustache
  ctx.strokeStyle = "rgba(36, 26, 21, 0.34)";
  ctx.lineWidth = Math.max(1, w * 0.0011);
  ctx.lineCap = "round";
  for (let i = 0; i < 1800; i++) {
    const r1 = seededNoise(i * 3 + 1);
    const r2 = seededNoise(i * 3 + 2);
    const r3 = seededNoise(i * 3 + 3);
    const u = 0.345 + r1 * 0.31;
    const v = 0.625 + r2 * 0.30;
    const dxCenter = Math.abs(u - 0.5);
    // Keep cheekbones & lips clean of follicles
    if (v < 0.71 && dxCenter > 0.052 && dxCenter < 0.132) continue;
    if (v > 0.662 && v < 0.718 && dxCenter < 0.044) continue;
    const px = u * w;
    const py = v * h;
    const len = h * (0.004 + r3 * 0.004);
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + (u - 0.5) * len * 0.5, py + len);
    ctx.stroke();
  }

  // 4. Orbital brow shadow, crisp eyebrows & expressive realistic eyes
  for (const side of [-1, 1] as const) {
    const ex = (0.5 + side * 0.0555) * w;
    const ey = 0.435 * h;
    const eyeRx = 0.0215 * w;
    const eyeRy = 0.0205 * h;

    // Orbital socket shading beneath brow ridge
    ctx.fillStyle = "rgba(116, 70, 48, 0.30)";
    ctx.beginPath();
    ctx.ellipse(ex, ey - eyeRy * 0.35, eyeRx * 1.45, eyeRy * 1.75, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sclera (warm off-white so it reads naturally in bright sun)
    ctx.fillStyle = "#ede8e0";
    ctx.beginPath();
    ctx.ellipse(ex, ey, eyeRx, eyeRy, side * -0.04, 0, Math.PI * 2);
    ctx.fill();

    // Upper-lid cast shadow across the top of the eyeball
    ctx.fillStyle = "rgba(140, 124, 114, 0.38)";
    ctx.beginPath();
    ctx.ellipse(ex, ey - eyeRy * 0.42, eyeRx * 0.96, eyeRy * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    // Outer limbal ring & warm hazel-brown iris
    const irisR = Math.min(eyeRx * 0.54, eyeRy * 0.92);
    ctx.fillStyle = "#26180f";
    ctx.beginPath();
    ctx.arc(ex, ey - eyeRy * 0.04, irisR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#68462a";
    ctx.beginPath();
    ctx.arc(ex, ey - eyeRy * 0.04, irisR * 0.80, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#865c38";
    ctx.beginPath();
    ctx.arc(ex, ey + eyeRy * 0.05, irisR * 0.52, 0, Math.PI * 2);
    ctx.fill();

    // Pupil
    ctx.fillStyle = "#0b0b0e";
    ctx.beginPath();
    ctx.arc(ex, ey - eyeRy * 0.04, irisR * 0.38, 0, Math.PI * 2);
    ctx.fill();

    // Dual corneal specular catchlights
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(ex - irisR * 0.28, ey - irisR * 0.32, Math.max(1.4, irisR * 0.19), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
    ctx.beginPath();
    ctx.arc(ex + irisR * 0.26, ey + irisR * 0.24, Math.max(1.0, irisR * 0.11), 0, Math.PI * 2);
    ctx.fill();

    // Crisp upper lash line & eyelid crease
    ctx.strokeStyle = "#1d1410";
    ctx.lineWidth = Math.max(2, h * 0.0065);
    ctx.beginPath();
    ctx.moveTo(ex - eyeRx * 1.04, ey + eyeRy * 0.10);
    ctx.quadraticCurveTo(ex, ey - eyeRy * 1.25, ex + eyeRx * 1.05, ey + eyeRy * 0.12);
    ctx.stroke();

    ctx.strokeStyle = "rgba(96, 56, 38, 0.55)";
    ctx.lineWidth = Math.max(1.2, h * 0.003);
    ctx.beginPath();
    ctx.moveTo(ex - eyeRx * 0.95, ey - eyeRy * 0.55);
    ctx.quadraticCurveTo(ex, ey - eyeRy * 1.65, ex + eyeRx * 0.95, ey - eyeRy * 0.45);
    ctx.stroke();

    // Subtle lower waterline
    ctx.strokeStyle = "rgba(110, 66, 48, 0.45)";
    ctx.beginPath();
    ctx.moveTo(ex - eyeRx * 0.92, ey + eyeRy * 0.22);
    ctx.quadraticCurveTo(ex, ey + eyeRy * 1.12, ex + eyeRx * 0.94, ey + eyeRy * 0.20);
    ctx.stroke();

    // Defined masculine dark-brown eyebrow with angled tail
    const bxInner = (0.5 + side * 0.025) * w;
    const bxArch = (0.5 + side * 0.062) * w;
    const bxOuter = (0.5 + side * 0.088) * w;
    const byInner = 0.364 * h;
    const byArch = 0.344 * h;
    const byOuter = 0.368 * h;
    ctx.strokeStyle = "#221813";
    ctx.lineWidth = Math.max(4, h * 0.019);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(bxInner, byInner);
    ctx.quadraticCurveTo(bxArch, byArch, bxOuter, byOuter);
    ctx.stroke();
  }

  // 5. 3D Nose bridge highlight, lateral contour & nostrils
  ctx.fillStyle = "rgba(128, 76, 52, 0.26)";
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.ellipse((0.5 + side * 0.017) * w, 0.505 * h, 0.006 * w, 0.068 * h, side * 0.06, 0, Math.PI * 2);
    ctx.fill();
  }
  // Nasal bridge & tip sun highlight
  ctx.fillStyle = "rgba(248, 206, 174, 0.32)";
  ctx.beginPath();
  ctx.ellipse(0.5 * w, 0.505 * h, 0.0065 * w, 0.058 * h, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0.5 * w, 0.560 * h, 0.009 * w, 0, Math.PI * 2);
  ctx.fill();

  // Shaded nostrils under the 3D nose tip
  ctx.fillStyle = "#4b291d";
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.ellipse((0.5 + side * 0.0125) * w, 0.583 * h, 0.0055 * w, 0.0075 * h, side * 0.42, 0, Math.PI * 2);
    ctx.fill();
  }

  // 6. Sculpted masculine lips & chin crease
  const my = 0.688 * h;
  const mouthHalfW = 0.036 * w;
  // Upper lip
  ctx.fillStyle = "#985b49";
  ctx.beginPath();
  ctx.moveTo(0.5 * w - mouthHalfW, my);
  ctx.quadraticCurveTo(0.5 * w - mouthHalfW * 0.35, my - 0.018 * h, 0.5 * w, my - 0.011 * h);
  ctx.quadraticCurveTo(0.5 * w + mouthHalfW * 0.35, my - 0.018 * h, 0.5 * w + mouthHalfW, my);
  ctx.closePath();
  ctx.fill();

  // Lower lip
  ctx.fillStyle = "#ad6b57";
  ctx.beginPath();
  ctx.moveTo(0.5 * w - mouthHalfW * 0.94, my);
  ctx.quadraticCurveTo(0.5 * w, my + 0.028 * h, 0.5 * w + mouthHalfW * 0.94, my);
  ctx.closePath();
  ctx.fill();

  // Subtle lower-lip sun sheen
  ctx.fillStyle = "rgba(242, 186, 166, 0.28)";
  ctx.beginPath();
  ctx.ellipse(0.5 * w, my + 0.010 * h, mouthHalfW * 0.42, 0.005 * h, 0, 0, Math.PI * 2);
  ctx.fill();

  // Lip parting line
  ctx.strokeStyle = "#4d271e";
  ctx.lineWidth = Math.max(1.5, h * 0.0045);
  ctx.beginPath();
  ctx.moveTo(0.5 * w - mouthHalfW, my + 0.001 * h);
  ctx.quadraticCurveTo(0.5 * w, my + 0.004 * h, 0.5 * w + mouthHalfW, my + 0.001 * h);
  ctx.stroke();

  // Mentolabial chin shadow
  ctx.fillStyle = "rgba(92, 54, 38, 0.26)";
  ctx.beginPath();
  ctx.ellipse(0.5 * w, 0.728 * h, 0.024 * w, 0.010 * h, 0, 0, Math.PI * 2);
  ctx.fill();
}

/* ------------------------------------------- 2. Material Texture Set Bundle */

export interface HeroTextureSet {
  faceMap: THREE.Texture;
  eyeMap: THREE.Texture;
  skinMap: THREE.Texture;
  skinNormalMap: THREE.DataTexture;
  tankMap: THREE.Texture;
  tankNormalMap: THREE.DataTexture;
  shortsMap: THREE.Texture;
  shortsNormalMap: THREE.DataTexture;
  capMap: THREE.Texture;
  capNormalMap: THREE.DataTexture;
  dispose(): void;
}

export function createHeroTextures(): HeroTextureSet {
  const owned: THREE.Texture[] = [];
  const register = <T extends THREE.Texture>(t: T): T => {
    owned.push(t);
    return t;
  };

  // 1. Hero Face Diffuse (1024 x 512)
  const faceSurface = createCanvas2D(1024, 512);
  let faceMap: THREE.Texture;
  if (faceSurface) {
    paintHeroFace(faceSurface.ctx, 1024, 512);
    const tex = new THREE.CanvasTexture(faceSurface.canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    faceMap = register(tex);
  } else {
    faceMap = register(solidDataTexture("#c88963"));
  }

  // 2. Warm Sun-Tanned Body Skin Diffuse + Micro-Pore Normal Map
  const skinSurface = createCanvas2D(256, 256);
  let skinMap: THREE.Texture;
  if (skinSurface) {
    const { ctx } = skinSurface;
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, "#cf916b");
    grad.addColorStop(0.45, "#c78760");
    grad.addColorStop(1, "#b87953");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    // Subtle sun-warmth along anterior aspect (u ~ 0.5)
    const frontGlow = ctx.createRadialGradient(128, 110, 10, 128, 110, 110);
    frontGlow.addColorStop(0, "rgba(238, 178, 138, 0.20)");
    frontGlow.addColorStop(1, "rgba(180, 112, 78, 0)");
    ctx.fillStyle = frontGlow;
    ctx.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(skinSurface.canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    skinMap = register(tex);
  } else {
    skinMap = register(solidDataTexture("#c78760"));
  }

  const skinNormalMap = register(
    buildNormalMap(
      128,
      128,
      (u, v) => Math.sin(u * Math.PI * 64) * Math.cos(v * Math.PI * 64) * 0.15,
      0.6,
    ),
  );

  // 3. Cream / Off-White Ribbed Cotton Tank Top Diffuse + Vertical Rib Normal Map
  const tankSurface = createCanvas2D(512, 512);
  let tankMap: THREE.Texture;
  if (tankSurface) {
    const { ctx } = tankSurface;
    ctx.fillStyle = "#e1dcd0";
    ctx.fillRect(0, 0, 512, 512);

    // Fine vertical 2x2 rib-knit shading lines
    for (let x = 0; x < 512; x += 4) {
      ctx.fillStyle = x % 8 === 0 ? "rgba(255, 252, 245, 0.34)" : "rgba(168, 160, 146, 0.22)";
      ctx.fillRect(x, 0, 2, 512);
    }

    // Subtle chest highlights & natural lower-waist drape shadows (matching images.jpg!)
    const chestLight = ctx.createRadialGradient(256, 155, 16, 256, 155, 145);
    chestLight.addColorStop(0, "rgba(255, 253, 248, 0.32)");
    chestLight.addColorStop(1, "rgba(205, 198, 184, 0)");
    ctx.fillStyle = chestLight;
    ctx.fillRect(0, 0, 512, 512);

    // Diagonal cotton tension creases near the waist hem
    ctx.strokeStyle = "rgba(150, 143, 130, 0.28)";
    ctx.lineWidth = 6;
    for (let i = 0; i < 5; i++) {
      const y0 = 370 + i * 24;
      ctx.beginPath();
      ctx.moveTo(150 + i * 14, y0);
      ctx.quadraticCurveTo(256, y0 + 18, 360 - i * 10, y0 - 6);
      ctx.stroke();
    }

    // Bound ribbed neckline & armhole trim band at top + twin needle hem stitch at bottom
    ctx.fillStyle = "#eae5da";
    ctx.fillRect(0, 0, 512, 22);
    ctx.fillRect(0, 494, 512, 18);
    ctx.strokeStyle = "rgba(145, 138, 125, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 23);
    ctx.lineTo(512, 23);
    ctx.moveTo(0, 492);
    ctx.lineTo(512, 492);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(tankSurface.canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tankMap = register(tex);
  } else {
    tankMap = register(solidDataTexture("#e1dcd0"));
  }

  const tankNormalMap = register(
    buildNormalMap(
      256,
      256,
      (u, v) => {
        const rib = Math.cos(u * Math.PI * 2 * 96) * 0.45;
        const drape = v < 0.32 ? Math.sin((u * 6 + v * 3) * Math.PI * 2) * (0.32 - v) * 1.4 : 0;
        return rib + drape;
      },
      2.2,
    ),
  );

  // 4. Sun-Washed Military Olive Twill Cargo Shorts Diffuse + Diagonal Twill Normal Map
  const shortsSurface = createCanvas2D(512, 512);
  let shortsMap: THREE.Texture;
  if (shortsSurface) {
    const { ctx } = shortsSurface;
    ctx.fillStyle = "#4b5440";
    ctx.fillRect(0, 0, 512, 512);

    // Subtle washed cotton grain & sun-faded thigh fronts
    const thighFade = ctx.createRadialGradient(256, 230, 20, 256, 230, 210);
    thighFade.addColorStop(0, "rgba(128, 138, 108, 0.24)");
    thighFade.addColorStop(1, "rgba(42, 48, 36, 0.18)");
    ctx.fillStyle = thighFade;
    ctx.fillRect(0, 0, 512, 512);

    // Double-stitched side seams (u = 0.25 & u = 0.75), centre fly J-stitch (u = 0.5) & cuff stitch
    ctx.strokeStyle = "rgba(38, 43, 32, 0.65)";
    ctx.lineWidth = 2;
    for (const sx of [126, 130, 382, 386]) {
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, 512);
      ctx.stroke();
    }
    // Front fly J-stitch
    ctx.beginPath();
    ctx.moveTo(256, 20);
    ctx.lineTo(256, 170);
    ctx.moveTo(268, 24);
    ctx.lineTo(268, 145);
    ctx.quadraticCurveTo(268, 172, 256, 176);
    ctx.stroke();

    // Bottom cargo cuff topstitch
    ctx.beginPath();
    ctx.moveTo(0, 488);
    ctx.lineTo(512, 488);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(shortsSurface.canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    shortsMap = register(tex);
  } else {
    shortsMap = register(solidDataTexture("#4b5440"));
  }

  const shortsNormalMap = register(
    buildNormalMap(
      256,
      256,
      (u, v) => {
        const twill = Math.sin((u * 120 + v * 120) * Math.PI * 2) * 0.30;
        const creases = Math.sin(v * Math.PI * 14 + Math.cos(u * Math.PI * 4)) * 0.22;
        return twill + creases;
      },
      2.0,
    ),
  );

  // 5. Sun-Faded Espresso-Charcoal Backwards Cap Canvas
  const capSurface = createCanvas2D(256, 256);
  let capMap: THREE.Texture;
  if (capSurface) {
    const { ctx } = capSurface;
    ctx.fillStyle = "#3b3530";
    ctx.fillRect(0, 0, 256, 256);
    // Sun-washed crown fade
    const crownFade = ctx.createRadialGradient(128, 90, 12, 128, 90, 120);
    crownFade.addColorStop(0, "rgba(116, 104, 94, 0.26)");
    crownFade.addColorStop(1, "rgba(32, 28, 25, 0.22)");
    ctx.fillStyle = crownFade;
    ctx.fillRect(0, 0, 256, 256);
    // 6-panel stitched seam lines
    ctx.strokeStyle = "rgba(28, 24, 21, 0.65)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const px = Math.round((i / 6) * 256);
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, 256);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(capSurface.canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    capMap = register(tex);
  } else {
    capMap = register(solidDataTexture("#3b3530"));
  }

  const capNormalMap = register(
    buildNormalMap(
      128,
      128,
      (u, v) => (Math.sin(u * Math.PI * 160) + Math.cos(v * Math.PI * 160)) * 0.25,
      1.5,
    ),
  );

  // High-detail 3D wet-cornea eyeball texture (sclera, limbal ring, hazel-amber iris, pupil & catchlight).
  const eyeSize = 128;
  const eyePixels = new Uint8Array(eyeSize * eyeSize * 4);
  for (let y = 0; y < eyeSize; y++) {
    for (let x = 0; x < eyeSize; x++) {
      const u = (x + 0.5) / eyeSize - 0.5;
      const v = (y + 0.5) / eyeSize - 0.5;
      const dist = Math.hypot(u, v);
      const angle = Math.atan2(v, u);
      let r = 242;
      let g = 238;
      let b = 233;
      // Outer sclera vascular warmth + top-eyelid ambient occlusion
      const edge = Math.max(0, Math.min(1, (dist - 0.24) / 0.24));
      r -= edge * 14;
      g -= edge * 24;
      b -= edge * 28;
      if (v > 0.14) {
        const lidShade = Math.min(1, (v - 0.14) / 0.22);
        r *= 1 - lidShade * 0.22;
        g *= 1 - lidShade * 0.24;
        b *= 1 - lidShade * 0.24;
      }
      // Warm hazel-brown striated iris + dark limbal ring + deep jet pupil
      const irisRadius = 0.235;
      const pupilRadius = 0.095;
      if (dist < irisRadius) {
        const radial = dist / irisRadius;
        const limbal = Math.pow(Math.max(0, (radial - 0.74) / 0.26), 1.45);
        const striation = 0.84 + 0.16 * Math.sin(angle * 28 + radial * 7) * Math.cos(angle * 13);
        const collarette = Math.exp(-(((radial - 0.48) / 0.16) ** 2)) * 0.24;
        r = (96 + collarette * 64) * striation * (1 - limbal * 0.68);
        g = (66 + collarette * 44) * striation * (1 - limbal * 0.68);
        b = (38 + collarette * 18) * striation * (1 - limbal * 0.68);
        if (dist < pupilRadius) {
          const p = Math.min(1, Math.max(0, (pupilRadius - dist) / 0.018));
          r = r * (1 - p) + 10 * p;
          g = g * (1 - p) + 10 * p;
          b = b * (1 - p) + 13 * p;
        }
      }
      // Crisp sky catchlight
      const spec = Math.hypot(u - 0.072, v - 0.078);
      if (spec < 0.038) {
        const s = Math.cos((spec / 0.038) * (Math.PI / 2));
        r = r + (255 - r) * s * 0.94;
        g = g + (255 - g) * s * 0.94;
        b = b + (255 - b) * s * 0.96;
      }
      const idx = (y * eyeSize + x) * 4;
      eyePixels[idx] = Math.max(0, Math.min(255, Math.round(r)));
      eyePixels[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      eyePixels[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      eyePixels[idx + 3] = 255;
    }
  }
  const eyeMap = new THREE.DataTexture(eyePixels, eyeSize, eyeSize, THREE.RGBAFormat);
  eyeMap.colorSpace = THREE.SRGBColorSpace;
  eyeMap.magFilter = THREE.LinearFilter;
  eyeMap.minFilter = THREE.LinearMipmapLinearFilter;
  eyeMap.generateMipmaps = true;
  eyeMap.needsUpdate = true;
  register(eyeMap);

  return {
    faceMap,
    eyeMap,
    skinMap,
    skinNormalMap,
    tankMap,
    tankNormalMap,
    shortsMap,
    shortsNormalMap,
    capMap,
    capNormalMap,
    dispose() {
      for (const t of owned) t.dispose();
    },
  };
}
