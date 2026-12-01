import * as THREE from "three";

export interface DetailedSkinMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function makePrng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

let cachedRelief: {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} | null = null;

/**
 * Shared tangent-space micro-pore normal map and T-zone roughness map.
 * Works both in browser Canvas2D and headless Node test environments.
 */
export function createSharedSkinReliefMaps(size = 256): {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  if (cachedRelief) return cachedRelief;

  const height = new Float32Array(size * size);
  const rough = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const h1 = hash2(x, y);
      const h2 = hash2(Math.floor(x * 0.5), Math.floor(y * 0.5));
      const pore = h1 > 0.84 ? -0.40 : (h1 - 0.5) * 0.22;
      height[y * size + x] = pore + (h2 - 0.5) * 0.16;

      const u = x / size;
      const v = y / size;
      const tZone = Math.exp(-Math.pow((u - 0.5) / 0.14, 2)) * (v > 0.36 && v < 0.80 ? 1 : 0);
      const rVal = Math.round((0.58 - tZone * 0.14 + (h1 - 0.5) * 0.05) * 255);
      const o = (y * size + x) * 4;
      rough[o] = rVal;
      rough[o + 1] = rVal;
      rough[o + 2] = rVal;
      rough[o + 3] = 255;
    }
  }

  const normalData = new Uint8Array(size * size * 4);
  const strength = 1.2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;
      const dx = (height[y * size + xp] - height[y * size + xm]) * strength;
      const dy = (height[yp * size + x] - height[ym * size + x]) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      const o = (y * size + x) * 4;
      normalData[o] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      normalData[o + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      normalData[o + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      normalData[o + 3] = 255;
    }
  }

  const normalTex = new THREE.DataTexture(normalData, size, size, THREE.RGBAFormat);
  normalTex.wrapS = THREE.RepeatWrapping;
  normalTex.wrapT = THREE.RepeatWrapping;
  normalTex.repeat.set(4, 4);
  normalTex.needsUpdate = true;

  const roughTex = new THREE.DataTexture(rough, size, size, THREE.RGBAFormat);
  roughTex.wrapS = THREE.ClampToEdgeWrapping;
  roughTex.wrapT = THREE.ClampToEdgeWrapping;
  roughTex.needsUpdate = true;

  cachedRelief = {
    normalMap: normalTex as unknown as THREE.CanvasTexture,
    roughnessMap: roughTex as unknown as THREE.CanvasTexture,
  };
  return cachedRelief;
}

export interface HeadAlbedoOptions {
  baseHex?: string;
  baseColor?: string;
  feminine: boolean;
  stubble?: boolean | number;
  seed?: number;
  size?: number;
}

/**
 * Generates a realistic 3-zone facial color variation & landmark map aligned 1:1 with
 * createUnifiedHeadNeckTorsoGeometry() UVs:
 * - u = 0.5 at front +Z, eye level cy = 0.436*h, nose tip cy = 0.570*h, nostrils cy = 0.603*h, lips cy = 0.655..0.700*h
 * - Pure uniform base-skin band at cy >= 0.93*h (v <= 0.07) so neck/torso/limb UVs never inherit facial shadows
 */
export function createHeadAlbedoMap(opts: HeadAlbedoOptions): THREE.CanvasTexture {
  const w = opts.size ?? 512;
  const h = opts.size ?? 512;
  const baseStr = opts.baseHex ?? opts.baseColor ?? "#d49a77";

  if (typeof document === "undefined") {
    const c = new THREE.Color(baseStr);
    const data = new Uint8Array([
      Math.round(c.r * 255),
      Math.round(c.g * 255),
      Math.round(c.b * 255),
      255,
    ]);
    const dt = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    dt.colorSpace = THREE.SRGBColorSpace;
    dt.needsUpdate = true;
    return dt as unknown as THREE.CanvasTexture;
  }

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const rng = makePrng(opts.seed ?? 7319);

  const base = new THREE.Color(baseStr);
  const toCss = (c: THREE.Color, a = 1) =>
    `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${a})`;

  ctx.fillStyle = toCss(base);
  ctx.fillRect(0, 0, w, h);

  // Zone 1: Golden/warm forehead & nose bridge
  const warm = base.clone().offsetHSL(0.008, 0.05, 0.016);
  const gFore = ctx.createRadialGradient(w * 0.5, h * 0.30, w * 0.02, w * 0.5, h * 0.30, w * 0.24);
  gFore.addColorStop(0, toCss(warm, 0.34));
  gFore.addColorStop(1, toCss(warm, 0));
  ctx.fillStyle = gFore;
  ctx.fillRect(0, 0, w, h * 0.88);

  // Zone 2: Oxygenated cheek, malar & nasal tip warmth
  const red = base.clone().offsetHSL(-0.018, 0.14, -0.024);
  for (const sx of [0.405, 0.595]) {
    const gCheek = ctx.createRadialGradient(w * sx, h * 0.53, w * 0.01, w * sx, h * 0.53, w * 0.085);
    gCheek.addColorStop(0, toCss(red, opts.feminine ? 0.30 : 0.18));
    gCheek.addColorStop(1, toCss(red, 0));
    ctx.fillStyle = gCheek;
    ctx.fillRect(0, 0, w, h * 0.88);
  }
  const gNose = ctx.createRadialGradient(w * 0.5, h * 0.57, w * 0.005, w * 0.5, h * 0.57, w * 0.048);
  gNose.addColorStop(0, toCss(red, 0.22));
  gNose.addColorStop(1, toCss(red, 0));
  ctx.fillStyle = gNose;
  ctx.fillRect(0, 0, w, h * 0.88);

  // Zone 3: Masculine jaw/chin 5-o'clock tone & fine micro-stubble (strictly above neck band!)
  const stubbleAmt =
    typeof opts.stubble === "number" ? opts.stubble : opts.stubble ? 0.26 : 0;
  if (stubbleAmt > 0.01 && !opts.feminine) {
    const cool = base.clone().offsetHSL(0.04, -0.08, -0.09);
    const gJaw = ctx.createRadialGradient(w * 0.5, h * 0.74, w * 0.02, w * 0.5, h * 0.74, w * 0.15);
    gJaw.addColorStop(0, toCss(cool, stubbleAmt * 0.55));
    gJaw.addColorStop(0.75, toCss(cool, stubbleAmt * 0.28));
    gJaw.addColorStop(1, toCss(cool, 0));
    ctx.fillStyle = gJaw;
    ctx.fillRect(0, 0, w, h * 0.88);

    ctx.fillStyle = "rgba(32, 26, 22, 0.13)";
    for (let i = 0; i < 1100; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng());
      const px = w * (0.5 + Math.cos(a) * r * 0.135);
      const py = h * (0.73 + Math.sin(a) * r * 0.092);
      if (Math.hypot((px - w * 0.5) / (w * 0.055), (py - h * 0.675) / (h * 0.030)) < 1.0) continue;
      if (py < h * 0.87) ctx.fillRect(px, py, 1.1, 1.1);
    }
  }

  // Recessed orbital crease & lash-line shadow (cy = 0.436*h)
  const dark = base.clone().multiplyScalar(0.56);
  for (const sx of [0.440, 0.560]) {
    const gSock = ctx.createRadialGradient(w * sx, h * 0.436, w * 0.006, w * sx, h * 0.436, w * 0.040);
    gSock.addColorStop(0, toCss(dark, 0.34));
    gSock.addColorStop(0.65, toCss(dark, 0.13));
    gSock.addColorStop(1, toCss(dark, 0));
    ctx.fillStyle = gSock;
    ctx.fillRect(0, 0, w, h * 0.88);
  }

  // Subtle nasal bridge highlight & nostril AO (cy = 0.603*h)
  const hi = base.clone().offsetHSL(0, -0.02, 0.05);
  const gBridge = ctx.createLinearGradient(0, h * 0.42, 0, h * 0.57);
  gBridge.addColorStop(0, toCss(hi, 0.16));
  gBridge.addColorStop(1, toCss(hi, 0.24));
  ctx.fillStyle = gBridge;
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.495, w * 0.009, h * 0.068, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(32, 16, 12, 0.44)";
  for (const sx of [0.484, 0.516]) {
    ctx.beginPath();
    ctx.ellipse(w * sx, h * 0.603, w * 0.0070, h * 0.0045, sx < 0.5 ? -0.28 : 0.28, 0, Math.PI * 2);
    ctx.fill();
  }

  // Natural anatomical lips aligned with sculpted lip relief (cy = 0.655*h..0.700*h)
  const lipUpper = base.clone().lerp(new THREE.Color(opts.feminine ? "#a85252" : "#965850"), opts.feminine ? 0.56 : 0.40);
  const lipLower = base.clone().lerp(new THREE.Color(opts.feminine ? "#ba6260" : "#a4645c"), opts.feminine ? 0.54 : 0.38);

  ctx.fillStyle = toCss(lipUpper, 0.76);
  ctx.beginPath();
  ctx.moveTo(w * 0.465, h * 0.674);
  ctx.quadraticCurveTo(w * 0.486, h * 0.649, w * 0.50, h * 0.656);
  ctx.quadraticCurveTo(w * 0.514, h * 0.649, w * 0.535, h * 0.674);
  ctx.quadraticCurveTo(w * 0.50, h * 0.677, w * 0.465, h * 0.674);
  ctx.fill();

  ctx.fillStyle = toCss(lipLower, 0.72);
  ctx.beginPath();
  ctx.moveTo(w * 0.467, h * 0.675);
  ctx.quadraticCurveTo(w * 0.50, h * 0.703, w * 0.533, h * 0.675);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "rgba(44, 20, 18, 0.50)";
  ctx.lineWidth = Math.max(1.2, h * 0.003);
  ctx.beginPath();
  ctx.moveTo(w * 0.466, h * 0.674);
  ctx.quadraticCurveTo(w * 0.50, h * 0.678, w * 0.534, h * 0.674);
  ctx.stroke();

  // Pure base-skin band along bottom (v <= 0.07) for torso/limb/eyelid UVs
  const gClean = ctx.createLinearGradient(0, h * 0.88, 0, h * 0.95);
  gClean.addColorStop(0, toCss(base, 0));
  gClean.addColorStop(1, toCss(base, 1));
  ctx.fillStyle = gClean;
  ctx.fillRect(0, h * 0.88, w, h * 0.12);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Realistic human iris/sclera/limbal-ring/catchlight texture mapped to planar corneal UVs on createAdultEyeGeometry().
 */
export function createHumanEyeTexture(irisColor = "#4e3826", size = 256): THREE.CanvasTexture {
  if (typeof document === "undefined") {
    const data = new Uint8Array([238, 234, 228, 255]);
    const dt = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    dt.colorSpace = THREE.SRGBColorSpace;
    dt.needsUpdate = true;
    return dt as unknown as THREE.CanvasTexture;
  }

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  const cx = size * 0.5;
  const cy = size * 0.5;

  const scleraGrad = ctx.createRadialGradient(cx, cy, size * 0.16, cx, cy, size * 0.5);
  scleraGrad.addColorStop(0, "#f4f0ea");
  scleraGrad.addColorStop(0.76, "#ebe3db");
  scleraGrad.addColorStop(1, "#d5c4ba");
  ctx.fillStyle = scleraGrad;
  ctx.fillRect(0, 0, size, size);

  // Anatomical iris (~11.8 mm on 18.4 mm globe -> radius = 0.225 * size in planar corneal UV space)
  const irisR = size * 0.225;
  const baseIris = new THREE.Color(irisColor);
  const innerIris = baseIris.clone().offsetHSL(0.02, 0.10, 0.10);
  const limbalIris = baseIris.clone().multiplyScalar(0.32);

  const irisGrad = ctx.createRadialGradient(cx, cy, irisR * 0.22, cx, cy, irisR);
  irisGrad.addColorStop(0, `#${innerIris.getHexString()}`);
  irisGrad.addColorStop(0.68, `#${baseIris.getHexString()}`);
  irisGrad.addColorStop(0.90, `#${limbalIris.getHexString()}`);
  irisGrad.addColorStop(1, "#14100e");
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "rgba(255, 228, 190, 0.16)";
  ctx.lineWidth = Math.max(1, size * 0.004);
  for (let i = 0; i < 56; i++) {
    const a = (i / 56) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * irisR * 0.38, cy + Math.sin(a) * irisR * 0.38);
    ctx.lineTo(cx + Math.cos(a + 0.03) * irisR * 0.88, cy + Math.sin(a + 0.03) * irisR * 0.88);
    ctx.stroke();
  }

  ctx.fillStyle = "#070709";
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 0.42, 0, Math.PI * 2);
  ctx.fill();

  const lidAO = ctx.createLinearGradient(0, 0, 0, size * 0.42);
  lidAO.addColorStop(0, "rgba(22, 14, 12, 0.38)");
  lidAO.addColorStop(1, "rgba(22, 14, 12, 0)");
  ctx.fillStyle = lidAO;
  ctx.fillRect(0, 0, size, size * 0.42);

  ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
  ctx.beginPath();
  ctx.arc(cx - irisR * 0.34, cy - irisR * 0.36, irisR * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
  ctx.beginPath();
  ctx.arc(cx + irisR * 0.28, cy + irisR * 0.30, irisR * 0.08, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
