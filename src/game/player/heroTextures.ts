import * as THREE from "three";

export interface TextureTriplet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface HeroTexturePack {
  head: TextureTriplet;
  bodySkin: TextureTriplet;
  eyeball: THREE.CanvasTexture;
  tank: TextureTriplet;
  shorts: TextureTriplet;
  cap: TextureTriplet;
  sneaker: TextureTriplet;
  watchDial: THREE.CanvasTexture;
  dispose: () => void;
}

function makePrng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  return [canvas, ctx];
}

function toTexture(canvas: HTMLCanvasElement, color: boolean, repeat = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeat, 1);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createHeadSkinTextures(): TextureTriplet {
  const w = 1024;
  const h = 1024;
  const [albedoC, aCtx] = makeCanvas(w, h);
  const [bumpC, bCtx] = makeCanvas(512, 512);
  const [roughC, rCtx] = makeCanvas(512, 512);
  const rng = makePrng(7319);

  // Base warm sun-kissed skin gradient (slightly warmer at face front u=0.5, cooler at nape)
  const baseGrad = aCtx.createLinearGradient(0, 0, w, 0);
  baseGrad.addColorStop(0.0, "#c88f6f");
  baseGrad.addColorStop(0.28, "#d49c7b");
  baseGrad.addColorStop(0.50, "#daa381");
  baseGrad.addColorStop(0.72, "#d49c7b");
  baseGrad.addColorStop(1.0, "#c88f6f");
  aCtx.fillStyle = baseGrad;
  aCtx.fillRect(0, 0, w, h);

  // Subtle vertical sun/shadow shading (forehead warmer, under-chin & jaw underside shaded)
  const vertGrad = aCtx.createLinearGradient(0, 0, 0, h);
  vertGrad.addColorStop(0.0, "rgba(180,120,90,0.12)");
  vertGrad.addColorStop(0.32, "rgba(255,215,185,0.08)");
  vertGrad.addColorStop(0.65, "rgba(255,220,195,0.0)");
  vertGrad.addColorStop(0.84, "rgba(115,65,45,0.22)");
  vertGrad.addColorStop(1.0, "rgba(95,55,40,0.34)");
  aCtx.fillStyle = vertGrad;
  aCtx.fillRect(0, 0, w, h);

  // Subtle sun-kissed blush across cheeks & nose bridge (v = 0.45..0.55 => canvasY = 0.45..0.55 * h)
  const blushSpots = [
    [0.50, 0.51, 0.055, "rgba(210,105,78,0.16)"],  // nose bridge
    [0.415, 0.515, 0.065, "rgba(204,98,74,0.13)"], // right cheek
    [0.585, 0.515, 0.065, "rgba(204,98,74,0.13)"], // left cheek
  ] as const;
  for (const [ux, vy, rad, color] of blushSpots) {
    const gx = ux * w;
    const gy = vy * h;
    const g = aCtx.createRadialGradient(gx, gy, 2, gx, gy, rad * w);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(200,100,75,0)");
    aCtx.fillStyle = g;
    aCtx.fillRect(gx - rad * w, gy - rad * w, rad * w * 2, rad * w * 2);
  }

  // Eye socket depth & subtle upper eyelash crease (u = 0.4475 / 0.5525, v = 0.54 => canvasY = 0.46)
  for (const ux of [0.4475, 0.5525]) {
    const ex = ux * w;
    const ey = 0.46 * h;
    const sock = aCtx.createRadialGradient(ex, ey, 4, ex, ey, 36);
    sock.addColorStop(0, "rgba(85,48,36,0.34)");
    sock.addColorStop(0.65, "rgba(110,65,48,0.16)");
    sock.addColorStop(1, "rgba(110,65,48,0)");
    aCtx.fillStyle = sock;
    aCtx.beginPath();
    aCtx.ellipse(ex, ey, 38, 22, 0, 0, Math.PI * 2);
    aCtx.fill();

    // Lash line
    aCtx.strokeStyle = "rgba(42,26,20,0.68)";
    aCtx.lineWidth = 3.2;
    aCtx.beginPath();
    aCtx.moveTo(ex - 20, ey + 2);
    aCtx.quadraticCurveTo(ex, ey - 7, ex + 20, ey + 2);
    aCtx.stroke();
  }

  // Nostril underside shadow (v = 0.395 => canvasY = 0.605)
  for (const dx of [-10, 10]) {
    aCtx.fillStyle = "rgba(75,38,26,0.45)";
    aCtx.beginPath();
    aCtx.ellipse(w * 0.5 + dx, h * 0.608, 6.5, 4.2, dx > 0 ? -0.25 : 0.25, 0, Math.PI * 2);
    aCtx.fill();
  }

  // Philtrum subtle groove
  const phil = aCtx.createLinearGradient(w * 0.49, h * 0.61, w * 0.51, h * 0.61);
  phil.addColorStop(0, "rgba(120,72,54,0)");
  phil.addColorStop(0.5, "rgba(110,62,45,0.16)");
  phil.addColorStop(1, "rgba(120,72,54,0)");
  aCtx.fillStyle = phil;
  aCtx.fillRect(w * 0.486, h * 0.612, w * 0.028, h * 0.055);

  // Sculpted lips (v = 0.285..0.33 => canvasY = 0.67..0.715)
  aCtx.fillStyle = "rgba(176,94,82,0.78)";
  aCtx.beginPath();
  aCtx.moveTo(w * 0.464, h * 0.692);
  aCtx.quadraticCurveTo(w * 0.486, h * 0.672, w * 0.500, h * 0.680);
  aCtx.quadraticCurveTo(w * 0.514, h * 0.672, w * 0.536, h * 0.692);
  aCtx.quadraticCurveTo(w * 0.500, h * 0.718, w * 0.464, h * 0.692);
  aCtx.fill();
  // Lip parting seam
  aCtx.strokeStyle = "rgba(78,34,30,0.72)";
  aCtx.lineWidth = 2.4;
  aCtx.beginPath();
  aCtx.moveTo(w * 0.464, h * 0.692);
  aCtx.quadraticCurveTo(w * 0.500, h * 0.697, w * 0.536, h * 0.692);
  aCtx.stroke();

  // Crisp 5-o'clock beard stubble & trimmed mustache along jaw/chin (v = 0.14..0.38 => canvasY = 0.62..0.86)
  aCtx.fillStyle = "rgba(38,26,20,0.10)";
  aCtx.beginPath();
  aCtx.ellipse(w * 0.50, h * 0.785, w * 0.135, h * 0.09, 0, 0, Math.PI * 2);
  aCtx.fill();

  // Fine stubble follicles
  for (let i = 0; i < 4200; i++) {
    const u = 0.34 + rng() * 0.32;
    const cy = 0.63 + rng() * 0.24;
    const distFromCenter = Math.abs(u - 0.5);
    // Exclude lips and upper cheeks
    const inLip = distFromCenter < 0.044 && cy > 0.665 && cy < 0.722;
    const inMustache = distFromCenter < 0.045 && cy >= 0.632 && cy <= 0.672;
    const inJaw = distFromCenter < 0.14 && cy > 0.722 && cy < 0.855 - distFromCenter * 0.55;
    if (inLip || (!inMustache && !inJaw)) continue;
    aCtx.fillStyle = rng() > 0.35 ? "rgba(42,28,22,0.34)" : "rgba(68,46,34,0.22)";
    aCtx.fillRect(u * w, cy * h, 1.5, 2.2);
  }

  // Skin micro-pore bump & oil/matte roughness map
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = "#989898"; // ~0.60 base skin roughness
  rCtx.fillRect(0, 0, 512, 512);

  // Slightly shinier nose bridge, brow & cheekbones; matte stubble jaw
  const sheenSpots = [
    [0.5, 0.35, 0.12, "rgba(110,110,110,0.45)"], // forehead
    [0.5, 0.51, 0.05, "rgba(95,95,95,0.55)"],   // nose tip/bridge
    [0.42, 0.51, 0.06, "rgba(115,115,115,0.4)"], // cheeks
    [0.58, 0.51, 0.06, "rgba(115,115,115,0.4)"],
  ] as const;
  for (const [ux, vy, rad, col] of sheenSpots) {
    const g = rCtx.createRadialGradient(ux * 512, vy * 512, 2, ux * 512, vy * 512, rad * 512);
    g.addColorStop(0, col);
    g.addColorStop(1, "rgba(152,152,152,0)");
    rCtx.fillStyle = g;
    rCtx.fillRect(0, 0, 512, 512);
  }

  for (let i = 0; i < 16000; i++) {
    const px = rng() * 512;
    const py = rng() * 512;
    const tone = rng() > 0.5 ? 116 : 138;
    bCtx.fillStyle = `rgb(${tone},${tone},${tone})`;
    bCtx.fillRect(px, py, 1.3, 1.3);
  }

  return {
    map: toTexture(albedoC, true),
    bumpMap: toTexture(bumpC, false),
    roughnessMap: toTexture(roughC, false),
  };
}

function createBodySkinTextures(): TextureTriplet {
  const [albedoC, aCtx] = makeCanvas(512, 512);
  const [bumpC, bCtx] = makeCanvas(256, 256);
  const [roughC, rCtx] = makeCanvas(256, 256);
  const rng = makePrng(9021);

  const grad = aCtx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, "#cf9573");
  grad.addColorStop(0.5, "#d89f7d");
  grad.addColorStop(1.0, "#cb906e");
  aCtx.fillStyle = grad;
  aCtx.fillRect(0, 0, 512, 512);

  // Subtle tonal warmth & muscle/skin micro-variation
  for (let i = 0; i < 4500; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    aCtx.fillStyle = rng() > 0.5 ? "rgba(255,220,192,0.035)" : "rgba(130,74,50,0.04)";
    aCtx.fillRect(x, y, 3, 3);
  }

  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 256, 256);
  rCtx.fillStyle = "#929292";
  rCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 7000; i++) {
    const px = rng() * 256;
    const py = rng() * 256;
    const v = 120 + Math.floor(rng() * 18);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.fillRect(px, py, 1.2, 1.2);
  }

  return {
    map: toTexture(albedoC, true),
    bumpMap: toTexture(bumpC, false),
    roughnessMap: toTexture(roughC, false),
  };
}

function createEyeballTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const rng = makePrng(1402);

  // Off-white warm sclera
  ctx.fillStyle = "#f2ede6";
  ctx.fillRect(0, 0, 256, 256);

  // Soft outer shade
  const shade = ctx.createRadialGradient(128, 128, 30, 128, 128, 128);
  shade.addColorStop(0, "rgba(242,237,230,0)");
  shade.addColorStop(0.75, "rgba(208,185,175,0.22)");
  shade.addColorStop(1, "rgba(170,130,120,0.45)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 256, 256);

  // Iris centered on UV (0.5, 0.5) — SphereGeometry front at +Z is mapped cleanly via rotation
  const cx = 128;
  const cy = 128;
  const irisR = 48;

  const irisGrad = ctx.createRadialGradient(cx, cy, 14, cx, cy, irisR);
  irisGrad.addColorStop(0.0, "#9b7e48");
  irisGrad.addColorStop(0.45, "#5a6b4f");
  irisGrad.addColorStop(0.85, "#364639");
  irisGrad.addColorStop(1.0, "#1c2420");
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fill();

  // Radial iris stroma fibers
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * Math.PI * 2 + rng() * 0.04;
    const r0 = 16 + rng() * 6;
    const r1 = irisR - 3 - rng() * 4;
    ctx.strokeStyle = rng() > 0.45 ? "rgba(176,162,110,0.28)" : "rgba(35,48,38,0.34)";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }

  // Crisp pupil + specular glint dot
  ctx.fillStyle = "#0b0d0e";
  ctx.beginPath();
  ctx.arc(cx, cy, 17.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(255,255,255,0.65)";
  ctx.beginPath();
  ctx.arc(cx + 8, cy - 8, 4.2, 0, Math.PI * 2);
  ctx.fill();

  return toTexture(c, true);
}

function createTankTextures(): TextureTriplet {
  const [albedoC, aCtx] = makeCanvas(512, 512);
  const [bumpC, bCtx] = makeCanvas(512, 512);
  const [roughC, rCtx] = makeCanvas(512, 512);
  const rng = makePrng(5510);

  // Warm sun-washed stone/cream cotton jersey (mirrors & elevates reference tank)
  const grad = aCtx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, "#e7e1d4");
  grad.addColorStop(0.45, "#ded7c8");
  grad.addColorStop(1.0, "#d3cbb9");
  aCtx.fillStyle = grad;
  aCtx.fillRect(0, 0, 512, 512);

  // Fine vertical 1x1 knit rib texture
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = "#e0e0e0"; // ~0.88 cloth roughness
  rCtx.fillRect(0, 0, 512, 512);

  for (let x = 0; x < 512; x += 4) {
    const shade = x % 8 === 0 ? "rgba(255,255,255,0.045)" : "rgba(95,88,75,0.045)";
    aCtx.fillStyle = shade;
    aCtx.fillRect(x, 0, 2, 512);

    bCtx.fillStyle = x % 8 === 0 ? "#969696" : "#6c6c6c";
    bCtx.fillRect(x, 0, 2, 512);

    rCtx.fillStyle = x % 8 === 0 ? "#d6d6d6" : "#ececec";
    rCtx.fillRect(x, 0, 2, 512);
  }

  // Subtle cotton heather grain + gentle waist crease folds
  for (let i = 0; i < 9000; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    aCtx.fillStyle = rng() > 0.5 ? "rgba(255,252,244,0.06)" : "rgba(115,105,90,0.055)";
    aCtx.fillRect(x, y, 2, 2);
  }

  // Double-needle stitched bottom hem line
  aCtx.strokeStyle = "rgba(120,110,94,0.38)";
  aCtx.lineWidth = 2;
  aCtx.setLineDash([5, 3]);
  aCtx.beginPath();
  aCtx.moveTo(0, 488);
  aCtx.lineTo(512, 488);
  aCtx.stroke();

  bCtx.strokeStyle = "#b0b0b0";
  bCtx.lineWidth = 2;
  bCtx.setLineDash([5, 3]);
  bCtx.beginPath();
  bCtx.moveTo(0, 488);
  bCtx.lineTo(512, 488);
  bCtx.stroke();

  return {
    map: toTexture(albedoC, true),
    bumpMap: toTexture(bumpC, false),
    roughnessMap: toTexture(roughC, false),
  };
}

function createShortsTextures(): TextureTriplet {
  const [albedoC, aCtx] = makeCanvas(512, 512);
  const [bumpC, bCtx] = makeCanvas(512, 512);
  const [roughC, rCtx] = makeCanvas(512, 512);
  const rng = makePrng(3184);

  // Rich olive drab cargo cotton twill
  aCtx.fillStyle = "#485239";
  aCtx.fillRect(0, 0, 512, 512);

  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = "#dcdcdc";
  rCtx.fillRect(0, 0, 512, 512);

  // Diagonal 2/1 cotton twill weave
  for (let i = -512; i < 1024; i += 6) {
    aCtx.strokeStyle = "rgba(255,250,235,0.035)";
    aCtx.lineWidth = 2;
    aCtx.beginPath();
    aCtx.moveTo(i, 0);
    aCtx.lineTo(i + 512, 512);
    aCtx.stroke();

    bCtx.strokeStyle = i % 12 === 0 ? "#959595" : "#6d6d6d";
    bCtx.lineWidth = 2;
    bCtx.beginPath();
    bCtx.moveTo(i, 0);
    bCtx.lineTo(i + 512, 512);
    bCtx.stroke();
  }

  // Sun-faded fabric wash & crease texture
  for (let i = 0; i < 8000; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    aCtx.fillStyle = rng() > 0.5 ? "rgba(130,140,104,0.06)" : "rgba(32,38,24,0.06)";
    aCtx.fillRect(x, y, 3, 2);
  }

  // Tailored khaki topstitch seams along edges
  aCtx.strokeStyle = "rgba(138,142,102,0.52)";
  aCtx.lineWidth = 2;
  aCtx.setLineDash([6, 4]);
  for (const sy of [22, 490]) {
    aCtx.beginPath();
    aCtx.moveTo(0, sy);
    aCtx.lineTo(512, sy);
    aCtx.stroke();
  }

  return {
    map: toTexture(albedoC, true),
    bumpMap: toTexture(bumpC, false),
    roughnessMap: toTexture(roughC, false),
  };
}

function createCapTextures(): TextureTriplet {
  const [albedoC, aCtx] = makeCanvas(512, 512);
  const [bumpC, bCtx] = makeCanvas(512, 512);
  const [roughC, rCtx] = makeCanvas(512, 512);
  const rng = makePrng(8821);

  // Warm dark taupe-olive duck canvas (contrasting cleanly against dark brown hair)
  aCtx.fillStyle = "#685442";
  aCtx.fillRect(0, 0, 512, 512);

  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = "#dedede";
  rCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 9000; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    aCtx.fillStyle = rng() > 0.5 ? "rgba(255,235,215,0.045)" : "rgba(28,20,14,0.05)";
    aCtx.fillRect(x, y, 2, 2);
    const b = rng() > 0.5 ? 142 : 114;
    bCtx.fillStyle = `rgb(${b},${b},${b})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  // 6-panel stitched seams & brim concentric stitch lines
  aCtx.strokeStyle = "rgba(148,124,102,0.45)";
  aCtx.lineWidth = 2;
  aCtx.setLineDash([5, 4]);
  for (let k = 0; k < 6; k++) {
    const sx = (k / 6) * 512;
    aCtx.beginPath();
    aCtx.moveTo(sx, 0);
    aCtx.lineTo(sx, 512);
    aCtx.stroke();
  }
  for (const sy of [34, 52, 70]) {
    aCtx.beginPath();
    aCtx.moveTo(0, sy);
    aCtx.lineTo(512, sy);
    aCtx.stroke();
  }

  return {
    map: toTexture(albedoC, true),
    bumpMap: toTexture(bumpC, false),
    roughnessMap: toTexture(roughC, false),
  };
}

function createSneakerTextures(): TextureTriplet {
  const [albedoC, aCtx] = makeCanvas(512, 512);
  const [bumpC, bCtx] = makeCanvas(512, 512);
  const [roughC, rCtx] = makeCanvas(512, 512);
  const rng = makePrng(4471);

  // Chalk white tumbled leather with subtle slate/olive side quarter stripe
  aCtx.fillStyle = "#ece9e1";
  aCtx.fillRect(0, 0, 512, 512);

  // Subtle dark olive-charcoal heel & collar accent band (top & rear UV)
  aCtx.fillStyle = "#3f4638";
  aCtx.fillRect(0, 0, 512, 72);
  aCtx.fillStyle = "#626a58";
  aCtx.fillRect(0, 180, 512, 26);

  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = "#989898"; // tumbled leather semi-matte
  rCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 6000; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    aCtx.fillStyle = rng() > 0.5 ? "rgba(255,255,255,0.04)" : "rgba(80,75,65,0.035)";
    aCtx.fillRect(x, y, 2.5, 2.5);
    const v = rng() > 0.5 ? 136 : 120;
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  // Toe vamp ventilation micro-perforations
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 6; col++) {
      const px = 216 + col * 14;
      const py = 260 + row * 14;
      aCtx.fillStyle = "rgba(40,40,38,0.36)";
      aCtx.beginPath();
      aCtx.arc(px, py, 2.1, 0, Math.PI * 2);
      aCtx.fill();
      bCtx.fillStyle = "#303030";
      bCtx.beginPath();
      bCtx.arc(px, py, 2.1, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  return {
    map: toTexture(albedoC, true),
    bumpMap: toTexture(bumpC, false),
    roughnessMap: toTexture(roughC, false),
  };
}

function createWatchDialTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = "#161b22";
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 4;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 86, 128 + Math.sin(a) * 86);
    ctx.lineTo(128 + Math.cos(a) * 106, 128 + Math.sin(a) * 106);
    ctx.stroke();
  }

  // Hands
  ctx.strokeStyle = "#f8fafc";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(128, 128);
  ctx.lineTo(128 + 46, 128 - 28);
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(128, 128);
  ctx.lineTo(128 - 18, 128 - 68);
  ctx.stroke();

  return toTexture(c, true);
}

export function createHeroTextures(): HeroTexturePack | null {
  if (typeof document === "undefined") return null;

  const head = createHeadSkinTextures();
  const bodySkin = createBodySkinTextures();
  const eyeball = createEyeballTexture();
  const tank = createTankTextures();
  const shorts = createShortsTextures();
  const cap = createCapTextures();
  const sneaker = createSneakerTextures();
  const watchDial = createWatchDialTexture();

  const disposeTriplet = (t: TextureTriplet) => {
    t.map.dispose();
    t.bumpMap.dispose();
    t.roughnessMap.dispose();
  };

  return {
    head,
    bodySkin,
    eyeball,
    tank,
    shorts,
    cap,
    sneaker,
    watchDial,
    dispose: () => {
      disposeTriplet(head);
      disposeTriplet(bodySkin);
      eyeball.dispose();
      disposeTriplet(tank);
      disposeTriplet(shorts);
      disposeTriplet(cap);
      disposeTriplet(sneaker);
      watchDial.dispose();
    },
  };
}
