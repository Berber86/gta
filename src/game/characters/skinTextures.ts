import * as THREE from "three";

function makePrng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0 || 1e-6));
  return t * t * (3 - 2 * t);
}

function gaussian(x: number, mu: number, sigma: number): number {
  const d = (x - mu) / (sigma || 1e-6);
  return Math.exp(-0.5 * d * d);
}

/**
 * Parses a CSS `#rrggbb` string directly into perceptual sRGB [0..1] components
 * (avoiding Three.js r152+ `new THREE.Color(hex)` sRGB->Linear conversion!).
 */
export function parseHexSrgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  const full =
    clean.length === 3
      ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
      : clean.padEnd(6, "0");
  const n = parseInt(full.slice(0, 6), 16);
  if (!Number.isFinite(n)) return [0.84, 0.62, 0.48];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function hash2(ix: number, iy: number, seed: number): number {
  let h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export interface SharedSkinReliefMaps {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

let cachedRelief: SharedSkinReliefMaps | null = null;

/**
 * Generates shared tileable tangent-space skin micro-pore normal & roughness maps.
 */
export function createSharedSkinReliefMaps(size = 256): SharedSkinReliefMaps {
  if (cachedRelief) return cachedRelief;

  const rng = makePrng(4099);
  const height = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    height[i] = 0.5 + (rng() - 0.5) * 0.14;
  }

  for (let p = 0; p < 1800; p++) {
    const cx = Math.floor(rng() * size);
    const cy = Math.floor(rng() * size);
    const depth = 0.18 + rng() * 0.18;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const w = dx === 0 && dy === 0 ? 1.0 : 0.34;
        const x = (cx + dx + size) % size;
        const y = (cy + dy + size) % size;
        height[y * size + x] -= depth * w;
      }
    }
  }

  const normalData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);
  const strength = 2.0;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (height[y * size + xp] - height[y * size + xm]) * strength;
      const dy = (height[yp * size + x] - height[ym * size + x]) * strength;
      const invLen = 1 / Math.hypot(-dx, -dy, 1);
      const idx = (y * size + x) * 4;
      normalData[idx] = Math.round(((-dx * invLen) * 0.5 + 0.5) * 255);
      normalData[idx + 1] = Math.round(((-dy * invLen) * 0.5 + 0.5) * 255);
      normalData[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      normalData[idx + 3] = 255;

      const rVal = Math.max(152, Math.min(226, Math.round((0.70 + (0.5 - height[y * size + x]) * 0.24) * 255)));
      roughData[idx] = rVal;
      roughData[idx + 1] = rVal;
      roughData[idx + 2] = rVal;
      roughData[idx + 3] = 255;
    }
  }

  if (typeof document !== "undefined") {
    const nCanvas = document.createElement("canvas");
    nCanvas.width = size;
    nCanvas.height = size;
    const nCtx = nCanvas.getContext("2d")!;
    nCtx.putImageData(new ImageData(new Uint8ClampedArray(normalData.buffer), size, size), 0, 0);
    const normalTex = new THREE.CanvasTexture(nCanvas);
    normalTex.colorSpace = THREE.NoColorSpace;
    normalTex.wrapS = THREE.RepeatWrapping;
    normalTex.wrapT = THREE.RepeatWrapping;
    normalTex.repeat.set(5, 5);
    normalTex.needsUpdate = true;

    const rCanvas = document.createElement("canvas");
    rCanvas.width = size;
    rCanvas.height = size;
    const rCtx = rCanvas.getContext("2d")!;
    rCtx.putImageData(new ImageData(new Uint8ClampedArray(roughData.buffer), size, size), 0, 0);
    const roughTex = new THREE.CanvasTexture(rCanvas);
    roughTex.colorSpace = THREE.NoColorSpace;
    roughTex.wrapS = THREE.RepeatWrapping;
    roughTex.wrapT = THREE.RepeatWrapping;
    roughTex.repeat.set(5, 5);
    roughTex.needsUpdate = true;

    cachedRelief = { normalMap: normalTex, roughnessMap: roughTex };
    return cachedRelief;
  }

  const normalTex = new THREE.DataTexture(normalData, size, size, THREE.RGBAFormat);
  normalTex.colorSpace = THREE.NoColorSpace;
  normalTex.wrapS = THREE.RepeatWrapping;
  normalTex.wrapT = THREE.RepeatWrapping;
  normalTex.repeat.set(5, 5);
  normalTex.needsUpdate = true;

  const roughTex = new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat);
  roughTex.colorSpace = THREE.NoColorSpace;
  roughTex.wrapS = THREE.RepeatWrapping;
  roughTex.wrapT = THREE.RepeatWrapping;
  roughTex.repeat.set(5, 5);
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
 * Pure perceptual-sRGB pixel generator for facial skin & anatomical landmarks,
 * aligned 1:1 with `createUnifiedHeadNeckTorsoGeometry` cylindrical UVs:
 * - u = 0.5 at front +Z
 * - ny = py / h = 1 - v:
 *   brow = 0.370, eye socket/lash = 0.446, nasal tip = 0.566, nostrils = 0.591,
 *   upper lip = 0.654, mouth fissure = 0.674, lower lip = 0.700, chin sulcus = 0.752,
 *   pure uniform base-skin band at ny >= 0.905 (v <= 0.095) so neck/torso/eyelids match limbs seamlessly!
 */
export function generateHeadAlbedoPixels(opts: HeadAlbedoOptions): Uint8ClampedArray {
  const w = opts.size ?? 512;
  const h = opts.size ?? 512;
  const seed = opts.seed ?? 7319;
  const baseStr = opts.baseHex ?? opts.baseColor ?? "#d8a07e";
  const [br, bg, bb] = parseHexSrgb(baseStr);
  const fem = opts.feminine;
  const stubbleAmt = typeof opts.stubble === "number" ? opts.stubble : opts.stubble ? 0.30 : 0;

  const out = new Uint8ClampedArray(w * h * 4);

  for (let py = 0; py < h; py++) {
    const ny = (py + 0.5) / h; // 0 = crown top, 1 = torso/neck bottom
    // Mask out all facial tinting smoothly below chin (ny >= 0.885 -> 100% pure base color by 0.915!)
    const faceZone = 1 - smoothstep(0.875, 0.912, ny);

    for (let px = 0; px < w; px++) {
      const u = (px + 0.5) / w;
      const du = u - 0.5;
      const ax = Math.abs(du);

      let r = br;
      let g = bg;
      let b = bb;

      if (faceZone > 0.0005) {
        // Subtle dermal micro-variation & pores across face
        const pore = (valueNoise2(u * 150, ny * 150, seed) - 0.5) * 0.022;
        const mottle = (valueNoise2(u * 38, ny * 38, seed + 17) - 0.5) * 0.018;
        r += (pore + mottle) * faceZone;
        g += (pore + mottle * 0.82) * faceZone;
        b += (pore + mottle * 0.70) * faceZone;

        // Zone 1: Sun-warmed golden forehead, temples & nasal bridge highlight
        const foreGlow = gaussian(ny, 0.29, 0.09) * gaussian(ax, 0, 0.14) * 0.028;
        const bridgeHi = gaussian(ax, 0, 0.0085) * smoothstep(0.41, 0.45, ny) * (1 - smoothstep(0.54, 0.58, ny)) * 0.045;
        const cheekBoneHi = gaussian(ax, 0.072, 0.024) * gaussian(ny, 0.495, 0.032) * (fem ? 0.028 : 0.020);
        const hi = (foreGlow + bridgeHi + cheekBoneHi) * faceZone;
        r += hi * 1.05;
        g += hi * 0.96;
        b += hi * 0.84;

        // Zone 2: Subtle oxygenated malar cheek, nasal tip & ear helix warmth
        const cheekWarm = gaussian(ax, 0.088, 0.038) * gaussian(ny, 0.535, 0.046) * (fem ? 0.048 : 0.028);
        const noseWarm = gaussian(ax, 0, 0.024) * gaussian(ny, 0.568, 0.024) * 0.032;
        const warmAmt = (cheekWarm + noseWarm) * faceZone;
        r += warmAmt * 0.65;
        g -= warmAmt * 0.28;
        b -= warmAmt * 0.36;

        // Supraorbital brow under-shadow & soft recessed orbital socket crease (eye center ax = 0.055, ny = 0.446)
        const socketAO = gaussian(ax, 0.055, 0.024) * gaussian(ny, 0.438, 0.026) * (fem ? 0.12 : 0.16);
        const tearTrough = gaussian(ax, 0.046, 0.018) * gaussian(ny, 0.476, 0.010) * 0.065;
        // Crisp dark upper lash-line crease & medial canthus shadow framing open eyes!
        const lashLine = gaussian(ax, 0.055, 0.019) * gaussian(ny, 0.432, 0.0065) * (fem ? 0.24 : 0.18);
        const orbShade = (socketAO + tearTrough + lashLine) * faceZone;
        r *= 1 - orbShade * 0.78;
        g *= 1 - orbShade * 0.88;
        b *= 1 - orbShade * 0.92;

        // Nostril openings & subnasale shadow (ny = 0.591, ax = 0.019) + subtle alar crease
        const nostrilHole = gaussian(ax, 0.0175, 0.0052) * gaussian(ny, 0.592, 0.0048) * 0.52;
        const subNasale = gaussian(ax, 0, 0.022) * gaussian(ny, 0.598, 0.008) * 0.14;
        const alarCrease = gaussian(ax, 0.030, 0.0055) * gaussian(ny, 0.580, 0.014) * 0.11;
        const nasolabial = gaussian(ax - (ny - 0.58) * 0.22, 0.034, 0.0055) * smoothstep(0.57, 0.60, ny) * (1 - smoothstep(0.66, 0.70, ny)) * (fem ? 0.035 : 0.065);
        const noseAO = (nostrilHole + subNasale + alarCrease + nasolabial) * faceZone;
        r *= 1 - noseAO * 0.84;
        g *= 1 - noseAO * 0.92;
        b *= 1 - noseAO * 0.95;

        // Philtrum columns & central dimple (ny = 0.605..0.648)
        const philtrumDip = gaussian(ax, 0, 0.0055) * gaussian(ny, 0.628, 0.016) * 0.06;
        const philtrumRidge = gaussian(ax, 0.0085, 0.0032) * gaussian(ny, 0.630, 0.016) * 0.024;
        r += (philtrumRidge - philtrumDip * 0.7) * faceZone;
        g += (philtrumRidge * 0.92 - philtrumDip * 0.82) * faceZone;
        b += (philtrumRidge * 0.85 - philtrumDip * 0.88) * faceZone;

        // Zone 3: Masculine 5-o'clock beard/mustache/jawline stubble matching GTA-VI Jason reference!
        if (stubbleAmt > 0.01 && !fem) {
          const jawEnvelope =
            smoothstep(0.60, 0.67, ny) *
            (1 - smoothstep(0.845, 0.885, ny)) *
            (1 - smoothstep(0.105, 0.155, ax));
          // Exclude the vermilion lips themselves
          const lipHole = gaussian(ax, 0, 0.028) * gaussian(ny, 0.676, 0.023) * 1.35;
          // Mustache bar between subnasale and upper lip (ny = 0.608..0.646)
          const stache = gaussian(ax, 0, 0.026) * gaussian(ny, 0.628, 0.014) * 1.15;
          // Soul patch & chin/jawline density
          const chinDensity = gaussian(ax, 0, 0.048) * gaussian(ny, 0.795, 0.045) * 0.65;
          const beardMask = clamp01(Math.max(jawEnvelope + chinDensity * 0.4, stache) - lipHole) * stubbleAmt;

          if (beardMask > 0.005) {
            // Cool olive-slate subsurface follicle tint + crisp directional micro-hairs
            const follicleNoise = valueNoise2(u * 340, ny * 260, seed + 91);
            const hairDot = follicleNoise > 0.64 ? (follicleNoise - 0.64) * 2.7 : 0;
            const shade = beardMask * (0.14 + hairDot * 0.34);
            r = r * (1 - shade * 0.92) + 0.13 * shade * 0.15;
            g = g * (1 - shade * 0.88) + 0.12 * shade * 0.15;
            b = b * (1 - shade * 0.82) + 0.11 * shade * 0.15;
          }
        }

        // Sculpted anatomical upper & lower vermilion lips + oral fissure + corner commissures!
        const mouthHalfW = fem ? 0.029 : 0.031;
        if (ax < mouthHalfW * 1.25 && ny > 0.635 && ny < 0.725) {
          const mx = Math.min(1, ax / mouthHalfW);
          const arch = Math.cos(mx * Math.PI * 0.5);
          // Cupid's bow M-curve on upper lip border
          const cupidsDip = gaussian(ax, 0, 0.0048) * 0.0045;
          const upperTop = 0.650 + (1 - arch) * 0.022 + cupidsDip;
          const fissureY = 0.674 + (1 - arch) * 0.0025;
          const lowerBot = 0.674 + arch * (fem ? 0.027 : 0.024);

          // Subtle vertical vermilion lip lines
          const lipStria = (valueNoise2(u * 420, ny * 90, seed + 53) - 0.5) * 0.035;

          if (ny >= upperTop - 0.004 && ny <= fissureY + 0.002 && mx < 1.02) {
            const wLip =
              smoothstep(upperTop - 0.004, upperTop + 0.004, ny) *
              (1 - smoothstep(0.92, 1.02, mx)) *
              (fem ? 0.62 : 0.44);
            const lr = fem ? 0.66 : br * 0.80 + 0.06;
            const lg = fem ? 0.33 : bg * 0.64 + 0.02;
            const lb = fem ? 0.34 : bb * 0.64 + 0.03;
            r = r + (lr + lipStria - r) * wLip;
            g = g + (lg + lipStria * 0.6 - g) * wLip;
            b = b + (lb + lipStria * 0.6 - b) * wLip;
          } else if (ny > fissureY && ny <= lowerBot + 0.005 && mx < 0.98) {
            const wLip =
              (1 - smoothstep(lowerBot - 0.005, lowerBot + 0.005, ny)) *
              (1 - smoothstep(0.86, 0.98, mx)) *
              (fem ? 0.58 : 0.40);
            const specBand = gaussian(ny, fissureY + 0.011, 0.0045) * arch * (fem ? 0.075 : 0.045);
            const lr = (fem ? 0.73 : br * 0.87 + 0.06) + specBand;
            const lg = (fem ? 0.39 : bg * 0.71 + 0.03) + specBand * 0.85;
            const lb = (fem ? 0.39 : bb * 0.70 + 0.04) + specBand * 0.82;
            r = r + (lr + lipStria - r) * wLip;
            g = g + (lg + lipStria * 0.6 - g) * wLip;
            b = b + (lb + lipStria * 0.6 - b) * wLip;
          }

          // Crisp dark oral fissure line & mouth corner commissure dimples
          const fissureLine = gaussian(ny, fissureY, 0.0020) * (1 - smoothstep(0.88, 1.04, mx)) * 0.48;
          const cornerAO = gaussian(mx, 0.96, 0.09) * gaussian(ny, fissureY, 0.0045) * 0.24;
          const fDark = (fissureLine + cornerAO) * faceZone;
          r *= 1 - fDark * 0.82;
          g *= 1 - fDark * 0.92;
          b *= 1 - fDark * 0.94;
        }

        // Mentolabial crease shadow between lower lip and chin pad (ny = 0.745)
        const chinCrease = gaussian(ax, 0, 0.024) * gaussian(ny, 0.738, 0.012) * 0.095 * faceZone;
        r *= 1 - chinCrease * 0.82;
        g *= 1 - chinCrease * 0.90;
        b *= 1 - chinCrease * 0.93;
      }

      const o = (py * w + px) * 4;
      out[o] = Math.round(clamp01(r) * 255);
      out[o + 1] = Math.round(clamp01(g) * 255);
      out[o + 2] = Math.round(clamp01(b) * 255);
      out[o + 3] = 255;
    }
  }

  return out;
}

/**
 * Generates a realistic 3-zone facial color variation & landmark map aligned 1:1 with
 * `createUnifiedHeadNeckTorsoGeometry` UVs, using pure perceptual sRGB so head/neck/chest
 * match limb skin with zero color shift.
 */
export function createHeadAlbedoMap(opts: HeadAlbedoOptions): THREE.CanvasTexture {
  const w = opts.size ?? 512;
  const h = opts.size ?? 512;
  const baseStr = opts.baseHex ?? opts.baseColor ?? "#d8a07e";

  if (typeof document === "undefined") {
    const [r, g, b] = parseHexSrgb(baseStr);
    const data = new Uint8Array([Math.round(r * 255), Math.round(g * 255), Math.round(b * 255), 255]);
    const dt = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    dt.colorSpace = THREE.SRGBColorSpace;
    dt.needsUpdate = true;
    return dt as unknown as THREE.CanvasTexture;
  }

  const pixels = generateHeadAlbedoPixels({ ...opts, size: w });
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(w, h);
  img.data.set(pixels);
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Pure perceptual-sRGB corneal iris/pupil/limbal-ring/sclera/catchlight pixel generator.
 */
export function generateHumanEyePixels(irisColor = "#543d28", size = 256): Uint8ClampedArray {
  const [ir, ig, ib] = parseHexSrgb(irisColor);
  const out = new Uint8ClampedArray(size * size * 4);
  const cx = size * 0.5;
  const cy = size * 0.5;
  // Crisp 12 mm human iris spanning natural corneal proportion so eyes never look wide/pinpoint
  const irisR = size * 0.305;
  const pupilR = irisR * 0.39;

  for (let py = 0; py < size; py++) {
    const dy = py + 0.5 - cy;
    const ny = (py + 0.5) / size; // 0 = top under upper eyelid, 1 = bottom
    for (let px = 0; px < size; px++) {
      const dx = px + 0.5 - cx;
      const dist = Math.hypot(dx, dy);

      // Warm shaded human sclera (never radioactive paper-white; darker near outer/upper lid rim)
      const rim = clamp01(dist / (size * 0.5));
      let r = 0.94 - rim * rim * 0.14;
      let g = 0.92 - rim * rim * 0.18;
      let b = 0.90 - rim * rim * 0.20;

      // Soft medial/lateral corner caruncle warmth
      const corner = clamp01((Math.abs(dx) / (size * 0.42) - 0.55) * 2.2) * gaussian(dy / size, 0.02, 0.14);
      r += corner * 0.04;
      g -= corner * 0.05;
      b -= corner * 0.06;

      // Iris + dark limbal ring + radial stroma fibers + collarette ring + pupil
      if (dist < irisR * 1.05) {
        const irisMask = 1 - smoothstep(irisR * 0.94, irisR * 1.04, dist);
        const rn = dist / irisR;
        const ang = Math.atan2(dy, dx);
        const fiber =
          Math.sin(ang * 38 + Math.sin(ang * 7) * 1.4) * 0.08 +
          (valueNoise2(Math.cos(ang) * 18 + 20, Math.sin(ang) * 18 + 20, 771) - 0.5) * 0.12;
        const collarette = gaussian(rn, 0.54, 0.10) * 0.16;
        const limbal = 1 - smoothstep(0.76, 0.98, rn) * 0.78;

        let eyeR = (ir * (1.05 + collarette + fiber) + 0.04 * collarette) * limbal;
        let eyeG = (ig * (1.02 + collarette * 0.85 + fiber * 0.9) + 0.025 * collarette) * limbal;
        let eyeB = ib * (0.98 + collarette * 0.6 + fiber * 0.75) * limbal;

        // Crisp dark jet-black pupil with soft 1px anti-aliased edge
        const pupilMask = 1 - smoothstep(pupilR * 0.90, pupilR * 1.06, dist);
        eyeR = eyeR * (1 - pupilMask) + 0.028 * pupilMask;
        eyeG = eyeG * (1 - pupilMask) + 0.028 * pupilMask;
        eyeB = eyeB * (1 - pupilMask) + 0.035 * pupilMask;

        r = r + (eyeR - r) * irisMask;
        g = g + (eyeG - g) * irisMask;
        b = b + (eyeB - b) * irisMask;
      }

      // Upper eyelid cast shadow across top 36% of cornea for instant grounded realism
      const upperAO = clamp01((0.38 - ny) / 0.38);
      const lidShadow = upperAO * upperAO * 0.42;
      r *= 1 - lidShadow * 0.88;
      g *= 1 - lidShadow * 0.93;
      b *= 1 - lidShadow * 0.95;

      // Twin crisp corneal specular catchlights (upper-left primary sky window + subtle lower-right bounce)
      const c1 = 1 - smoothstep(irisR * 0.13, irisR * 0.21, Math.hypot(dx + irisR * 0.32, dy + irisR * 0.34));
      const c2 = (1 - smoothstep(irisR * 0.06, irisR * 0.12, Math.hypot(dx - irisR * 0.28, dy - irisR * 0.28))) * 0.55;
      const catchLight = clamp01(c1 * 0.96 + c2);
      r = r + (0.99 - r) * catchLight;
      g = g + (0.99 - g) * catchLight;
      b = b + (1.00 - b) * catchLight;

      const o = (py * size + px) * 4;
      out[o] = Math.round(clamp01(r) * 255);
      out[o + 1] = Math.round(clamp01(g) * 255);
      out[o + 2] = Math.round(clamp01(b) * 255);
      out[o + 3] = 255;
    }
  }

  return out;
}

/**
 * Realistic human iris/sclera/limbal-ring/catchlight texture mapped to planar corneal UVs on createAdultEyeGeometry().
 */
export function createHumanEyeTexture(irisColor = "#543d28", size = 256): THREE.CanvasTexture {
  if (typeof document === "undefined") {
    const data = new Uint8Array([238, 234, 228, 255]);
    const dt = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    dt.colorSpace = THREE.SRGBColorSpace;
    dt.needsUpdate = true;
    return dt as unknown as THREE.CanvasTexture;
  }

  const pixels = generateHumanEyePixels(irisColor, size);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  img.data.set(pixels);
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
