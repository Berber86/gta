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
  const [bumpC, bCtx] = makeCanvas(1024, 1024);
  const [roughC, rCtx] = makeCanvas(1024, 1024);
  const rng = makePrng(7319);

  // Olive-tan carrier; T-zone slightly warmer, jaw cooler so the skull isn't one fill
  const skin = aCtx.createLinearGradient(0, 0, 0, h);
  skin.addColorStop(0.0, "#c4a07e");
  skin.addColorStop(0.42, "#c9a47f");
  skin.addColorStop(0.70, "#c29a76");
  skin.addColorStop(1.0, "#b89070");
  aCtx.fillStyle = skin;
  aCtx.fillRect(0, 0, w, h);

  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 1024, 1024);
  rCtx.fillStyle = "#d4d4d4";
  rCtx.fillRect(0, 0, 1024, 1024);

  // Oily T-zone (forehead / nose / chin) — darker roughness = glossier
  const tzone = rCtx.createRadialGradient(w * 0.5, h * 0.42, 20, w * 0.5, h * 0.48, w * 0.28);
  tzone.addColorStop(0, "rgba(70,70,70,0.55)");
  tzone.addColorStop(1, "rgba(70,70,70,0)");
  rCtx.fillStyle = tzone;
  rCtx.fillRect(0, 0, 1024, 1024);

  // Pores + melanin grain
  for (let i = 0; i < 28000; i++) {
    const px = rng() * 1024;
    const py = rng() * 1024;
    const warm = rng() > 0.55;
    aCtx.fillStyle = warm ? "rgba(255,220,190,0.05)" : "rgba(110,62,40,0.055)";
    aCtx.fillRect(px, py, 1.2, 1.2);
    const tone = warm ? 142 : 110;
    bCtx.fillStyle = `rgb(${tone},${tone},${tone})`;
    bCtx.fillRect(px, py, 1.1, 1.1);
  }

  // Freckles across the midface UV band
  for (let i = 0; i < 220; i++) {
    const px = 280 + rng() * 460;
    const py = 280 + rng() * 280;
    aCtx.fillStyle = `rgba(120,70,48,${0.12 + rng() * 0.18})`;
    aCtx.beginPath();
    aCtx.arc(px, py, 0.8 + rng() * 1.4, 0, Math.PI * 2);
    aCtx.fill();
  }

  // Lip band: slightly glossier (darker roughness) and cooler albedo
  rCtx.fillStyle = "rgba(48,48,48,0.45)";
  rCtx.fillRect(0, h * 0.62, w, h * 0.06);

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
  grad.addColorStop(0.0, "#c49674");
  grad.addColorStop(0.5, "#cba17d");
  grad.addColorStop(1.0, "#be8f6e");
  aCtx.fillStyle = grad;
  aCtx.fillRect(0, 0, 512, 512);

  // Subtle tonal warmth, collarbone/pectoral occlusion & muscle definition
  const clavShade = aCtx.createRadialGradient(256, 220, 12, 256, 220, 180);
  clavShade.addColorStop(0, "rgba(255,222,194,0.12)");
  clavShade.addColorStop(0.65, "rgba(180,115,82,0.06)");
  clavShade.addColorStop(1, "rgba(110,62,42,0.14)");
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
  // Natural dry matte skin roughness (~0.83) — avoids shiny latex/plastic highlights under sunset lights
  rCtx.fillStyle = "#d4d4d4";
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

  // Clean natural off-white sclera so eye corners read crisply inside almond eyelids
  ctx.fillStyle = "#efeae4";
  ctx.fillRect(0, 0, w, h);

  // Subtle sclera limb shading & capillary warmth toward the back/corners
  const scleraShade = ctx.createLinearGradient(0, h * 0.18, 0, h);
  scleraShade.addColorStop(0.0, "rgba(239,234,228,0)");
  scleraShade.addColorStop(0.45, "rgba(182,154,144,0.12)");
  scleraShade.addColorStop(1.0, "rgba(140,104,96,0.32)");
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

  // Iris band (0..0.28 * h from pole): crisp hazel-brown iris + dark limbal ring + visible sclera margin
  const irisRows = Math.round(h * 0.28);
  for (let y = 0; y <= irisRows; y++) {
    const t = y / irisRows;
    if (t < 0.36) {
      // Crisp deep black pupil
      ctx.fillStyle = "#08090c";
    } else if (t > 0.84) {
      // Dark collagen condensation limbal ring
      ctx.fillStyle = "#18100c";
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
    ctx.fillStyle = x % 6 === 0 ? "rgba(156,110,72,0.28)" : "rgba(18,12,8,0.34)";
    ctx.fillRect(x, Math.round(irisRows * 0.38), 1.4, Math.round(irisRows * 0.46));
  }

  // Subtle corner corneal catchlight at upper-left iris edge
  ctx.fillStyle = "rgba(255,252,246,0.58)";
  ctx.beginPath();
  ctx.arc(w * 0.35, irisRows * 0.46, 3.0, 0, Math.PI * 2);
  ctx.fill();

  return toTexture(c, true);
}

function createTankTextures(): TextureTriplet {
  const [albedoC, aCtx] = makeCanvas(512, 512);
  const [bumpC, bCtx] = makeCanvas(512, 512);
  const [roughC, rCtx] = makeCanvas(512, 512);
  const rng = makePrng(5510);

  // Worn stone-oatmeal jersey — dirtier, greyer, like a tank that's been lived in
  const grad = aCtx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, "#d4cdc0");
  grad.addColorStop(0.48, "#c9c1b3");
  grad.addColorStop(1.0, "#b7ae9e");
  aCtx.fillStyle = grad;
  aCtx.fillRect(0, 0, 512, 512);

  // Organic heather jersey — fine grain only. A regular 4 px rib read as a
  // mannequin cage on camera, so the knit is noise, not a grid.
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = "#e8e8e8";
  rCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 18000; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const warm = rng() > 0.5;
    aCtx.fillStyle = warm ? "rgba(255,250,240,0.07)" : "rgba(96,88,74,0.07)";
    aCtx.fillRect(x, y, 1.6 + rng(), 1.4 + rng());
    const bv = warm ? 138 : 118;
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 1.4, 1.4);
  }

  // Irregular gravity folds (not parallel stripes)
  for (let crease = 0; crease < 7; crease++) {
    const cy = 70 + crease * 62 + rng() * 18;
    const amp = 10 + rng() * 14;
    aCtx.beginPath();
    aCtx.moveTo(0, cy);
    for (let x = 0; x <= 512; x += 16) {
      aCtx.lineTo(x, cy + Math.sin(x * 0.035 + crease) * amp);
    }
    aCtx.strokeStyle = `rgba(92,82,68,${0.10 + rng() * 0.08})`;
    aCtx.lineWidth = 6 + rng() * 5;
    aCtx.stroke();
  }

  // Sweat / dirt stains under arms and down the sternum (GTA tank is never laundry-fresh)
  for (const [ux, uy, rx, ry, a] of [
    [0.18, 0.28, 70, 90, 0.16],
    [0.82, 0.28, 70, 90, 0.16],
    [0.50, 0.42, 50, 110, 0.12],
    [0.36, 0.72, 80, 50, 0.10],
    [0.62, 0.78, 70, 40, 0.09],
  ] as const) {
    const g = aCtx.createRadialGradient(ux * 512, uy * 512, 4, ux * 512, uy * 512, rx);
    g.addColorStop(0, `rgba(92,78,58,${a})`);
    g.addColorStop(1, "rgba(92,78,58,0)");
    aCtx.fillStyle = g;
    aCtx.fillRect(ux * 512 - rx, uy * 512 - ry, rx * 2, ry * 2);
  }

  // Double-needle stitched bottom hem line
  aCtx.strokeStyle = "rgba(116,106,90,0.40)";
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
