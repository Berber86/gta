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
  const w = 512;
  const h = 512;
  const [albedoC, aCtx] = makeCanvas(w, h);
  const [bumpC, bCtx] = makeCanvas(512, 512);
  const [roughC, rCtx] = makeCanvas(512, 512);
  const rng = makePrng(7319);

  // Warm sun-kissed athletic skin carrier with subtle subsurface warmth variation
  const headGrad = aCtx.createLinearGradient(0, 0, 0, h);
  headGrad.addColorStop(0.0, "#d7a07e");
  headGrad.addColorStop(0.55, "#d8a17f");
  headGrad.addColorStop(1.0, "#d49b79");
  aCtx.fillStyle = headGrad;
  aCtx.fillRect(0, 0, w, h);

  // Subtle epidermal pore warmth & olive-rose mottling so flat areas never look like plastic
  for (let i = 0; i < 160; i++) {
    const cx = rng() * w;
    const cy = rng() * h;
    const r = 10 + rng() * 28;
    const g = aCtx.createRadialGradient(cx, cy, 0, cx, cy, r);
    const warm = rng() > 0.45;
    g.addColorStop(0, warm ? "rgba(218,132,108,0.032)" : "rgba(148,96,68,0.028)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    aCtx.fillStyle = g;
    aCtx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }

  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 512, 512);
  // Matte dry human skin roughness (~0.85 so roughness: 1.0 never renders plastic/greasy!)
  rCtx.fillStyle = "#d8d8d8";
  rCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 12000; i++) {
    const px = rng() * 512;
    const py = rng() * 512;
    aCtx.fillStyle = rng() > 0.5 ? "rgba(255,222,196,0.035)" : "rgba(130,74,50,0.04)";
    aCtx.fillRect(px, py, 2, 2);
    const tone = rng() > 0.5 ? 118 : 138;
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

  // Match createHeadSkinTextures (#d9a280, roughness #d0d0d0) at the collar/neck so the
  // throat and nape meet the head without a tone or sheen step.
  const grad = aCtx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, "#d9a280");
  grad.addColorStop(0.65, "#d9a280");
  grad.addColorStop(1.0, "#d59c7a");
  aCtx.fillStyle = grad;
  aCtx.fillRect(0, 0, 512, 512);

  // Subtle tonal warmth near mid-torso without darkening the upper neck/traps
  const clavShade = aCtx.createRadialGradient(256, 285, 16, 256, 285, 165);
  clavShade.addColorStop(0, "rgba(255,222,194,0.06)");
  clavShade.addColorStop(0.65, "rgba(180,115,82,0.025)");
  clavShade.addColorStop(1, "rgba(110,62,42,0.0)");
  aCtx.fillStyle = clavShade;
  aCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 4200; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    aCtx.fillStyle = rng() > 0.5 ? "rgba(255,220,192,0.014)" : "rgba(130,74,50,0.015)";
    aCtx.fillRect(x, y, 1.5, 1.5);
  }

  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 256, 256);
  // Match head skin matte roughness (#d0d0d0) seamlessly
  rCtx.fillStyle = "#d0d0d0";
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
  // Polar-mapped texture matching SphereGeometry rotated +PI/2 around X:
  // top rows (y = 0) sit squarely on the forward +Z apex of the eyeball.
  const w = 256;
  const h = 128;
  const [c, ctx] = makeCanvas(w, h);
  const rng = makePrng(1402);

  // Clean natural shaded off-white sclera (prevents harsh doll stare)
  ctx.fillStyle = "#dbd4cb";
  ctx.fillRect(0, 0, w, h);

  // Subtle sclera limb shading & capillary warmth toward the back/corners
  const scleraShade = ctx.createLinearGradient(0, h * 0.18, 0, h);
  scleraShade.addColorStop(0.0, "rgba(219,212,203,0)");
  scleraShade.addColorStop(0.42, "rgba(168,140,130,0.20)");
  scleraShade.addColorStop(1.0, "rgba(122,90,82,0.42)");
  ctx.fillStyle = scleraShade;
  ctx.fillRect(0, h * 0.18, w, h * 0.82);

  // Subtle sclera capillaries
  ctx.strokeStyle = "rgba(166,76,66,0.14)";
  ctx.lineWidth = 1.0;
  for (let i = 0; i < 16; i++) {
    const x = rng() * w;
    ctx.beginPath();
    ctx.moveTo(x, h * 0.92);
    ctx.quadraticCurveTo(x + (rng() - 0.5) * 14, h * 0.52, x + (rng() - 0.5) * 18, h * 0.24);
    ctx.stroke();
  }

  // Iris band (0..0.33 * h from pole): crisp hazel-brown iris + amber inner ring + dark limbal ring
  const irisRows = Math.round(h * 0.33);
  for (let y = 0; y <= irisRows; y++) {
    const t = y / irisRows;
    if (t < 0.35) {
      // Crisp deep black pupil
      ctx.fillStyle = "#08090c";
    } else if (t > 0.85) {
      // Dark collagen condensation limbal ring
      ctx.fillStyle = "#160f0b";
    } else if (t < 0.50) {
      // Warm amber-hazel inner collarette
      const s = 0.86 + 0.14 * Math.sin((t - 0.35) * 28);
      ctx.fillStyle = `rgb(${Math.round(124 * s)},${Math.round(86 * s)},${Math.round(52 * s)})`;
    } else {
      // Textured warm hazel-brown stroma
      const s = 0.72 + 0.26 * Math.sin((t - 0.36) * 14);
      const r = Math.round(98 * s);
      const g = Math.round(68 * s);
      const b = Math.round(46 * s);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
    }
    ctx.fillRect(0, y, w, 1);
  }

  // Radial iris fibers
  for (let x = 0; x < w; x += 3) {
    ctx.fillStyle = x % 6 === 0 ? "rgba(168,120,76,0.32)" : "rgba(18,12,8,0.36)";
    ctx.fillRect(x, Math.round(irisRows * 0.38), 1.4, Math.round(irisRows * 0.46));
  }

  // Sharp upper-left corneal catchlight + subtle secondary bounce dot
  ctx.fillStyle = "rgba(255,253,248,0.72)";
  ctx.beginPath();
  ctx.arc(w * 0.35, irisRows * 0.46, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,252,246,0.34)";
  ctx.beginPath();
  ctx.arc(w * 0.68, irisRows * 0.68, 1.8, 0, Math.PI * 2);
  ctx.fill();

  return toTexture(c, true);
}

function createTankTextures(): TextureTriplet {
  const [albedoC, aCtx] = makeCanvas(512, 512);
  const [bumpC, bCtx] = makeCanvas(512, 512);
  const [roughC, rCtx] = makeCanvas(512, 512);
  const rng = makePrng(5510);

  // Tailored heathered charcoal-slate cotton rib tank top: sharp silhouette
  // contrast against warm skin and interior plaster, with subtle vertical
  // knit wales and soft natural heathering.
  const grad = aCtx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, "#3b4048");
  grad.addColorStop(0.5, "#343940");
  grad.addColorStop(1.0, "#2d3238");
  aCtx.fillStyle = grad;
  aCtx.fillRect(0, 0, 512, 512);

  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = "#e6e6e6";
  rCtx.fillRect(0, 0, 512, 512);

  // Vertical ribbed knit wales with subtle hand-wobble.
  let x = 0;
  while (x < 512) {
    const w = 1 + (rng() > 0.72 ? 1 : 0);
    const tone = rng() > 0.45 ? "rgba(255,255,255,0.032)" : "rgba(12,14,18,0.065)";
    aCtx.fillStyle = tone;
    aCtx.fillRect(x, 0, w, 512);
    bCtx.fillStyle = rng() > 0.5 ? "#878787" : "#787878";
    bCtx.fillRect(x, 0, w, 512);
    x += w + 1 + Math.floor(rng() * 2);
  }

  // Slow irregular shade drift in folds.
  for (let i = 0; i < 24; i++) {
    const cx = rng() * 512;
    const cy = rng() * 512;
    const r = 30 + rng() * 90;
    const g = aCtx.createRadialGradient(cx, cy, 0, cx, cy, r);
    const dark = rng() > 0.5;
    g.addColorStop(0, dark ? "rgba(14,16,20,0.09)" : "rgba(180,190,205,0.05)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    aCtx.fillStyle = g;
    aCtx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }

  // Heather cotton grain.
  for (let i = 0; i < 12000; i++) {
    const px = rng() * 512;
    const py = rng() * 512;
    aCtx.fillStyle = rng() > 0.5 ? "rgba(210,218,228,0.045)" : "rgba(12,14,18,0.055)";
    aCtx.fillRect(px, py, 1, 1);
    const tone = rng() > 0.5 ? 125 : 135;
    bCtx.fillStyle = `rgb(${tone},${tone},${tone})`;
    bCtx.fillRect(px, py, 1, 1);
    rCtx.fillStyle = rng() > 0.5 ? "#e0e0e0" : "#ededed";
    rCtx.fillRect(px, py, 1, 1);
  }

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

  // Tailored charcoal-slate nubuck sneaker with warm sand-olive heel accent
  aCtx.fillStyle = "#484d54";
  aCtx.fillRect(0, 0, 512, 512);

  // Subtle warm olive-sand heel & collar accent band (top & rear UV)
  aCtx.fillStyle = "#5a5f50";
  aCtx.fillRect(0, 0, 512, 72);
  aCtx.fillStyle = "#363a40";
  aCtx.fillRect(0, 180, 512, 26);

  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = "#c8c8c8"; // matte nubuck suede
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
