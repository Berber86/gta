import * as THREE from "three";

export interface DetailedSkinMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function makePrng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

function toTex(c: HTMLCanvasElement, color: boolean): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/**
 * Generates shared tangent-space pore normal map and zonal T-zone roughness map
 * matching the canonical cylindrical head UV (u=0.5 front +Z, eye canvasY=0.425, lips=0.658).
 */
export function createSharedSkinReliefMaps(): {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 512;
  const [nC, nCtx] = makeCanvas(w, h);
  const [rC, rCtx] = makeCanvas(w, h);
  const rng = makePrng(8831);

  // Tangent-space normal base (128, 128, 255)
  const nImg = nCtx.createImageData(w, h);
  const nd = nImg.data;
  const heights = new Float32Array(w * h);

  for (let i = 0; i < w * h; i++) {
    heights[i] = (rng() - 0.5) * 0.55;
  }
  // Smooth 1-tap horizontal & vertical pore noise + fine facial grain
  for (let y = 0; y < h; y++) {
    const yn = (y + 1) % h;
    const yp = (y + h - 1) % h;
    for (let x = 0; x < w; x++) {
      const xn = (x + 1) % w;
      const xp = (x + w - 1) % w;
      const idx = y * w + x;
      const dx = (heights[y * w + xn] - heights[y * w + xp]) * 0.55;
      const dy = (heights[yn * w + x] - heights[yp * w + x]) * 0.55;
      const nx = Math.max(-1, Math.min(1, -dx));
      const ny = Math.max(-1, Math.min(1, -dy));
      const nz = Math.sqrt(Math.max(0.1, 1 - nx * nx - ny * ny));
      const p = idx * 4;
      nd[p] = Math.round((nx * 0.5 + 0.5) * 255);
      nd[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nd[p + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nd[p + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  // Subtle lip vertical crease lines & subtle upper-lid fold normal
  nCtx.strokeStyle = "rgba(116, 108, 245, 0.35)";
  nCtx.lineWidth = 1.2;
  for (let lx = w * 0.468; lx <= w * 0.532; lx += 2.5) {
    nCtx.beginPath();
    nCtx.moveTo(lx, h * 0.648);
    nCtx.lineTo(lx + (rng() - 0.5) * 1.2, h * 0.674);
    nCtx.stroke();
  }

  // Zonal roughness map: matte cheeks/jaw/neck (~0.86), subtle natural T-zone (~0.62)
  rCtx.fillStyle = "#dcdcdc"; // ~0.86 matte velvety skin
  rCtx.fillRect(0, 0, w, h);

  // Forehead, nose bridge, upper cheek sheen gradient (never greasy plastic)
  for (const [ux, vy, rx, ry, hex] of [
    [0.50, 0.30, 0.085, 0.055, "rgba(164,164,164,0.65)"], // forehead
    [0.50, 0.51, 0.018, 0.085, "rgba(156,156,156,0.75)"], // nose bridge & tip
    [0.435, 0.505, 0.036, 0.028, "rgba(176,176,176,0.5)"], // left cheekbone
    [0.565, 0.505, 0.036, 0.028, "rgba(176,176,176,0.5)"], // right cheekbone
    [0.50, 0.665, 0.032, 0.015, "rgba(148,148,148,0.65)"], // lower lip
  ] as const) {
    const g = rCtx.createRadialGradient(ux * w, vy * h, 2, ux * w, vy * h, Math.max(rx, ry) * w);
    g.addColorStop(0, hex);
    g.addColorStop(1, "rgba(220,220,220,0)");
    rCtx.fillStyle = g;
    rCtx.beginPath();
    rCtx.ellipse(ux * w, vy * h, rx * w, ry * h, 0, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Fine pore roughness jitter
  for (let i = 0; i < 6500; i++) {
    const px = rng() * w;
    const py = rng() * h;
    rCtx.fillStyle = rng() > 0.5 ? "rgba(235,235,235,0.22)" : "rgba(182,182,182,0.20)";
    rCtx.fillRect(px, py, 1.5, 1.5);
  }

  return {
    normalMap: toTex(nC, false),
    roughnessMap: toTex(rC, false),
  };
}

export interface HeadAlbedoOptions {
  /** Base skin hex (for hero baked skin) or "#ffffff" when tinted by material.color. */
  baseHex: string;
  feminine: boolean;
  stubble: boolean;
  seed?: number;
}

/**
 * Generates an expressive, non-plastic facial albedo texture aligned to the canonical cylindrical UV:
 * - u=0.5 front (+Z)
 * - eyes at u=0.448/0.552, canvasY=0.425
 * - brows at canvasY=0.365
 * - nose tip at canvasY=0.562, nostrils at 0.586
 * - mouth crease at canvasY=0.658
 * - ears at u=0.233/0.767, canvasY=0.50
 */
export function createHeadAlbedoMap(opts: HeadAlbedoOptions): THREE.CanvasTexture {
  const w = 1024;
  const h = 1024;
  const [c, ctx] = makeCanvas(w, h);
  const rng = makePrng(opts.seed ?? (opts.stubble ? 5119 : 2917));

  ctx.fillStyle = opts.baseHex;
  ctx.fillRect(0, 0, w, h);

  // Subtle organic epidermal color variation (no uniform toy plastic tone)
  for (let i = 0; i < 220; i++) {
    const cx = rng() * w;
    const cy = rng() * h;
    const r = 18 + rng() * 52;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    const warm = rng() > 0.45;
    g.addColorStop(0, warm ? "rgba(218,128,104,0.036)" : "rgba(148,108,88,0.032)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }

  // Forehead slight warm tint & soft under-chin / neck transition shadow
  const vert = ctx.createLinearGradient(0, 0, 0, h);
  vert.addColorStop(0.0, "rgba(198,176,164,0.14)");
  vert.addColorStop(0.28, "rgba(255,235,222,0.04)");
  vert.addColorStop(0.76, "rgba(255,255,255,0)");
  vert.addColorStop(0.90, "rgba(155,118,104,0.16)");
  vert.addColorStop(1.0, "rgba(255,255,255,0)"); // Keep bottom neck edge neutral so it meets body seamlessly!
  ctx.fillStyle = vert;
  ctx.fillRect(0, 0, w, h);

  // Cool subcutaneous tone along lower jaw & upper lip for masculine faces; softer rose warmth for feminine
  if (!opts.feminine) {
    const jawCool = ctx.createRadialGradient(w * 0.5, h * 0.72, 24, w * 0.5, h * 0.72, 140);
    jawCool.addColorStop(0, "rgba(130,136,138,0.14)");
    jawCool.addColorStop(0.65, "rgba(135,138,136,0.08)");
    jawCool.addColorStop(1, "rgba(135,138,136,0)");
    ctx.fillStyle = jawCool;
    ctx.fillRect(w * 0.34, h * 0.56, w * 0.32, h * 0.28);
  }

  // Vascular warmth on cheekbones, nose tip, and ears (subtle realistic skin perfusion)
  for (const [ux, vy, r, alpha] of [
    [0.50, 0.545, 0.038, 0.14],
    [0.422, 0.510, 0.056, opts.feminine ? 0.17 : 0.12],
    [0.578, 0.510, 0.056, opts.feminine ? 0.17 : 0.12],
    [0.233, 0.505, 0.038, 0.16],
    [0.767, 0.505, 0.038, 0.16],
  ] as const) {
    const g = ctx.createRadialGradient(ux * w, vy * h, 2, ux * w, vy * h, r * w);
    g.addColorStop(0, `rgba(218,120,104,${alpha})`);
    g.addColorStop(1, "rgba(218,120,104,0)");
    ctx.fillStyle = g;
    ctx.fillRect((ux - r) * w, (vy - r) * h, r * 2 * w, r * 2 * h);
  }

  // Deep orbital shadow & upper-lid crease + lower-lid tone (frames eyes naturally like real faces)
  for (const s of [-1, 1]) {
    const ex = (0.5 + s * 0.052) * w;
    const ey = 0.425 * h;
    const orb = ctx.createRadialGradient(ex, ey, 4, ex, ey, 36);
    orb.addColorStop(0, "rgba(92,70,62,0.42)");
    orb.addColorStop(0.55, "rgba(128,100,90,0.22)");
    orb.addColorStop(1, "rgba(128,100,90,0)");
    ctx.fillStyle = orb;
    ctx.beginPath();
    ctx.ellipse(ex, ey, 36, 24, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft supratarsal eyelid crease arc
    ctx.strokeStyle = "rgba(104,76,66,0.34)";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(ex - s * 22, ey - 8);
    ctx.quadraticCurveTo(ex, ey - 17, ex + s * 24, ey - 7);
    ctx.stroke();

    // Subtle dark upper lash-line rim
    ctx.strokeStyle = "rgba(48,34,28,0.58)";
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(ex - s * 20, ey - 2);
    ctx.quadraticCurveTo(ex, ey - 9, ex + s * 20, ey - 1);
    ctx.stroke();
  }

  // Natural multi-stroke eyebrows painted softly into skin (no floating plastic tubes!)
  ctx.lineCap = "round";
  for (const s of [-1, 1]) {
    const bx0 = (0.5 + s * 0.025) * w;
    const by0 = 0.372 * h;
    const bx1 = (0.5 + s * 0.082) * w;
    const by1 = (opts.feminine ? 0.366 : 0.376) * h;
    const archY = (opts.feminine ? 0.352 : 0.364) * h;

    // Soft brow shadow base
    ctx.strokeStyle = opts.feminine ? "rgba(68,48,38,0.36)" : "rgba(56,40,32,0.48)";
    ctx.lineWidth = opts.feminine ? 7.5 : 10.5;
    ctx.beginPath();
    ctx.moveTo(bx0, by0);
    ctx.quadraticCurveTo((bx0 + bx1) * 0.5, archY, bx1, by1);
    ctx.stroke();

    // Individual fine hair strokes
    for (let k = 0; k < 28; k++) {
      const t = k / 27;
      const omt = 1 - t;
      const px = omt * omt * bx0 + 2 * omt * t * ((bx0 + bx1) * 0.5) + t * t * bx1;
      const py = omt * omt * by0 + 2 * omt * t * archY + t * t * by1;
      ctx.strokeStyle = k % 2 === 0 ? "rgba(42,29,22,0.62)" : "rgba(74,52,38,0.45)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(px, py + (opts.feminine ? 2 : 4));
      ctx.lineTo(px + s * 4.5, py - (opts.feminine ? 3.5 : 5));
      ctx.stroke();
    }
  }

  // Nasal bridge subtle specular lift + alar crease + nostrils
  const noseHi = ctx.createLinearGradient(w * 0.49, h * 0.40, w * 0.51, h * 0.56);
  noseHi.addColorStop(0, "rgba(255,244,236,0.18)");
  noseHi.addColorStop(1, "rgba(255,244,236,0)");
  ctx.fillStyle = noseHi;
  ctx.fillRect(w * 0.493, h * 0.40, w * 0.014, h * 0.16);

  ctx.strokeStyle = "rgba(128,96,86,0.18)";
  ctx.lineWidth = 3.5;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(w * (0.5 + s * 0.020), h * 0.578);
    ctx.quadraticCurveTo(w * (0.5 + s * 0.038), h * 0.626, w * (0.5 + s * 0.042), h * 0.665);
    ctx.stroke();

    ctx.fillStyle = "rgba(88,62,56,0.48)";
    ctx.beginPath();
    ctx.ellipse(w * (0.5 + s * 0.011), h * 0.584, 5.2, 3.4, s * -0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  // Natural understated lips (avoid bright doll lipstick)
  const upperLipColor = opts.feminine ? "rgba(176,104,102,0.64)" : "rgba(154,102,94,0.52)";
  const lowerLipColor = opts.feminine ? "rgba(198,128,122,0.58)" : "rgba(176,120,110,0.48)";
  ctx.fillStyle = upperLipColor;
  ctx.beginPath();
  ctx.moveTo(w * 0.466, h * 0.658);
  ctx.quadraticCurveTo(w * 0.488, h * 0.642, w * 0.500, h * 0.648);
  ctx.quadraticCurveTo(w * 0.512, h * 0.642, w * 0.534, h * 0.658);
  ctx.quadraticCurveTo(w * 0.500, h * 0.662, w * 0.466, h * 0.658);
  ctx.fill();

  ctx.fillStyle = lowerLipColor;
  ctx.beginPath();
  ctx.moveTo(w * 0.468, h * 0.659);
  ctx.quadraticCurveTo(w * 0.500, h * 0.680, w * 0.532, h * 0.659);
  ctx.quadraticCurveTo(w * 0.500, h * 0.662, w * 0.468, h * 0.659);
  ctx.fill();

  ctx.strokeStyle = "rgba(96,60,56,0.62)";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(w * 0.466, h * 0.658);
  ctx.quadraticCurveTo(w * 0.500, h * 0.662, w * 0.534, h * 0.658);
  ctx.stroke();

  // Mentolabial crease under lower lip
  const chinShade = ctx.createRadialGradient(w * 0.5, h * 0.692, 2, w * 0.5, h * 0.692, 24);
  chinShade.addColorStop(0, "rgba(120,92,82,0.22)");
  chinShade.addColorStop(1, "rgba(120,92,82,0)");
  ctx.fillStyle = chinShade;
  ctx.fillRect(w * 0.46, h * 0.67, w * 0.08, h * 0.04);

  // Subtle realistic designer stubble for masculine faces
  if (opts.stubble && !opts.feminine) {
    for (let i = 0; i < 4800; i++) {
      const sx = w * (0.37 + rng() * 0.26);
      const sy = h * (0.61 + rng() * 0.21);
      const dx = (sx - w * 0.5) / (w * 0.13);
      const dy = (sy - h * 0.72) / (h * 0.11);
      if (dx * dx + dy * dy > 1.05) continue;
      // Clear lip area & upper cheek
      if (Math.abs(sx - w * 0.5) < w * 0.036 && sy > h * 0.642 && sy < h * 0.678) continue;
      if (sy < h * 0.635 && Math.abs(sx - w * 0.5) < w * 0.045) continue;
      ctx.fillStyle = rng() > 0.4 ? "rgba(44,34,28,0.24)" : "rgba(72,56,46,0.16)";
      ctx.fillRect(sx, sy, 1.4, 2.2);
    }
  }

  return toTex(c, true);
}

/**
 * Generates an anatomical sclera + iris + pupil eyeball map with heavy upper-lid AO shadow
 * so eyes never read as bright glowing white marble balls.
 */
export function createHumanEyeTexture(irisHex = "#543c2a"): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const [c, ctx] = makeCanvas(w, h);
  const rng = makePrng(3307);

  // Warm shaded natural sclera (never pure #ffffff)
  ctx.fillStyle = "#cdc5ba";
  ctx.fillRect(0, 0, w, h);

  // Peripheral orbital ambient shadow
  const scleraShade = ctx.createLinearGradient(0, h * 0.18, 0, h);
  scleraShade.addColorStop(0.0, "rgba(205,197,186,0)");
  scleraShade.addColorStop(0.40, "rgba(146,126,118,0.26)");
  scleraShade.addColorStop(1.0, "rgba(96,74,68,0.52)");
  ctx.fillStyle = scleraShade;
  ctx.fillRect(0, h * 0.18, w, h * 0.82);

  // Fine subtle capillaries
  ctx.strokeStyle = "rgba(154,72,64,0.14)";
  ctx.lineWidth = 0.9;
  for (let i = 0; i < 14; i++) {
    const x = rng() * w;
    ctx.beginPath();
    ctx.moveTo(x, h * 0.92);
    ctx.quadraticCurveTo(x + (rng() - 0.5) * 14, h * 0.55, x + (rng() - 0.5) * 18, h * 0.28);
    ctx.stroke();
  }

  // Parse irisHex
  const col = new THREE.Color(irisHex);
  const ir = Math.round(col.r * 255);
  const ig = Math.round(col.g * 255);
  const ib = Math.round(col.b * 255);

  const irisRows = Math.round(h * 0.34);
  for (let y = 0; y <= irisRows; y++) {
    const t = y / irisRows;
    if (t < 0.38) {
      ctx.fillStyle = "#08090c";
    } else if (t > 0.86) {
      ctx.fillStyle = `rgb(${Math.round(ir * 0.28)},${Math.round(ig * 0.26)},${Math.round(ib * 0.24)})`;
    } else {
      const s = 0.78 + 0.22 * Math.sin((t - 0.38) * 16);
      ctx.fillStyle = `rgb(${Math.round(ir * s)},${Math.round(ig * s)},${Math.round(ib * s)})`;
    }
    ctx.fillRect(0, y, w, 1);
  }

  for (let x = 0; x < w; x += 3) {
    ctx.fillStyle = x % 6 === 0 ? "rgba(210,165,118,0.24)" : "rgba(16,12,8,0.32)";
    ctx.fillRect(x, Math.round(irisRows * 0.40), 1.4, Math.round(irisRows * 0.44));
  }

  // Crisp realistic corneal catchlight
  ctx.fillStyle = "rgba(255,252,246,0.72)";
  ctx.beginPath();
  ctx.arc(w * 0.35, irisRows * 0.46, 3.0, 0, Math.PI * 2);
  ctx.fill();

  return toTex(c, true);
}
