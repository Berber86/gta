import * as THREE from "three";

export interface NpcMaterialMaps {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface NpcTextureAtlas {
  faceClean: THREE.CanvasTexture;
  faceStubble: THREE.CanvasTexture;
  skinBump: THREE.CanvasTexture;
  skinRoughness: THREE.CanvasTexture;
  iris: THREE.CanvasTexture;
  hair: NpcMaterialMaps;
  cotton: NpcMaterialMaps;
  denim: NpcMaterialMaps;
  suit: NpcMaterialMaps;
  leather: NpcMaterialMaps;
  dispose: () => void;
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

function toTex(c: HTMLCanvasElement, color: boolean, repeat = 1): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = repeat > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/**
 * Neutral near-white base skin detail map so multiplying by any `outfit.skin` hex
 * produces natural facial warmth, orbital depth, lips, blush, and optional 5-o'clock stubble.
 * UV convention from `npcLoftRings`: u=0.5 front (+Z), v=0.54 eyes (canvasY=0.46), v=0.31 lips (canvasY=0.69).
 */
function buildFaceDetailTexture(withStubble: boolean): THREE.CanvasTexture {
  const w = 1024;
  const h = 1024;
  const [c, ctx] = makeCanvas(w, h);
  const rng = makePrng(withStubble ? 4199 : 2117);

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);

  // Sub-chin shadow & forehead warmth
  const vert = ctx.createLinearGradient(0, 0, 0, h);
  vert.addColorStop(0.0, "rgba(215,200,192,0.16)");
  vert.addColorStop(0.75, "rgba(255,255,255,0)");
  vert.addColorStop(0.88, "rgba(150,120,108,0.20)");
  vert.addColorStop(1.0, "rgba(120,92,82,0.34)");
  ctx.fillStyle = vert;
  ctx.fillRect(0, 0, w, h);

  // Soft healthy rose blush on cheeks, nose tip, & subtle temple/ear warmth
  for (const [ux, vy, r, alpha] of [
    [0.50, 0.525, 0.048, 0.16],
    [0.415, 0.525, 0.068, 0.14],
    [0.585, 0.525, 0.068, 0.14],
  ] as const) {
    const g = ctx.createRadialGradient(ux * w, vy * h, 2, ux * w, vy * h, r * w);
    g.addColorStop(0, `rgba(235,148,138,${alpha})`);
    g.addColorStop(1, "rgba(235,148,138,0)");
    ctx.fillStyle = g;
    ctx.fillRect((ux - r) * w, (vy - r) * h, r * 2 * w, r * 2 * h);
  }

  // Subtle nasal bridge highlight & soft nasolabial fold shading
  const noseHi = ctx.createLinearGradient(w * 0.488, h * 0.44, w * 0.512, h * 0.58);
  noseHi.addColorStop(0, "rgba(255,255,255,0.22)");
  noseHi.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = noseHi;
  ctx.fillRect(w * 0.490, h * 0.44, w * 0.020, h * 0.14);

  ctx.strokeStyle = "rgba(138,108,98,0.16)";
  ctx.lineWidth = 4.5;
  ctx.lineCap = "round";
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(w * (0.5 + s * 0.024), h * 0.595);
    ctx.quadraticCurveTo(w * (0.5 + s * 0.042), h * 0.648, w * (0.5 + s * 0.046), h * 0.695);
    ctx.stroke();
  }

  // Eye socket ambient shading & lash rim
  for (const ux of [0.4475, 0.5525]) {
    const ex = ux * w;
    const ey = 0.46 * h;
    const sock = ctx.createRadialGradient(ex, ey, 4, ex, ey, 38);
    sock.addColorStop(0, "rgba(116,98,90,0.34)");
    sock.addColorStop(0.65, "rgba(148,132,124,0.15)");
    sock.addColorStop(1, "rgba(148,132,124,0)");
    ctx.fillStyle = sock;
    ctx.beginPath();
    ctx.ellipse(ex, ey, 38, 22, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Nostril crevice shadow & subtle philtrum
  ctx.fillStyle = "rgba(148,120,108,0.14)";
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.648, 5.0, 14.0, 0, 0, Math.PI * 2);
  ctx.fill();

  for (const dx of [-10, 10]) {
    ctx.fillStyle = "rgba(110,85,78,0.44)";
    ctx.beginPath();
    ctx.ellipse(w * 0.5 + dx, h * 0.606, 6.2, 4.0, dx > 0 ? -0.25 : 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  // Lips (sculpted Cupid's bow + shadowed upper lip + soft lower lip + crisp parting crease)
  ctx.fillStyle = "rgba(188,124,120,0.72)";
  ctx.beginPath();
  ctx.moveTo(w * 0.463, h * 0.692);
  ctx.quadraticCurveTo(w * 0.486, h * 0.672, w * 0.500, h * 0.680);
  ctx.quadraticCurveTo(w * 0.514, h * 0.672, w * 0.537, h * 0.692);
  ctx.quadraticCurveTo(w * 0.500, h * 0.696, w * 0.463, h * 0.692);
  ctx.fill();

  ctx.fillStyle = "rgba(216,154,148,0.68)";
  ctx.beginPath();
  ctx.moveTo(w * 0.466, h * 0.693);
  ctx.quadraticCurveTo(w * 0.500, h * 0.720, w * 0.534, h * 0.693);
  ctx.quadraticCurveTo(w * 0.500, h * 0.696, w * 0.466, h * 0.693);
  ctx.fill();

  ctx.strokeStyle = "rgba(116,72,68,0.68)";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(w * 0.464, h * 0.692);
  ctx.quadraticCurveTo(w * 0.500, h * 0.697, w * 0.536, h * 0.692);
  ctx.stroke();

  // Soft mentolabial shadow beneath lower lip for chin definition
  const chinShade = ctx.createRadialGradient(w * 0.5, h * 0.724, 2, w * 0.5, h * 0.724, 26);
  chinShade.addColorStop(0, "rgba(135,108,96,0.22)");
  chinShade.addColorStop(1, "rgba(135,108,96,0)");
  ctx.fillStyle = chinShade;
  ctx.fillRect(w * 0.46, h * 0.70, w * 0.08, h * 0.05);

  if (withStubble) {
    ctx.fillStyle = "rgba(95,86,82,0.12)";
    ctx.beginPath();
    ctx.ellipse(w * 0.50, h * 0.785, w * 0.132, h * 0.088, 0, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 4200; i++) {
      const u = 0.34 + rng() * 0.32;
      const cy = 0.63 + rng() * 0.24;
      const d = Math.abs(u - 0.5);
      const inLip = d < 0.044 && cy > 0.665 && cy < 0.722;
      const inMustache = d < 0.045 && cy >= 0.632 && cy <= 0.672;
      const inJaw = d < 0.14 && cy > 0.722 && cy < 0.855 - d * 0.55;
      if (inLip || (!inMustache && !inJaw)) continue;
      ctx.fillStyle = rng() > 0.35 ? "rgba(75,68,64,0.34)" : "rgba(105,94,88,0.22)";
      ctx.fillRect(u * w, cy * h, 1.5, 2.2);
    }
  }

  return toTex(c, true);
}

function buildSkinMicroMaps(): { bump: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const [bc, bCtx] = makeCanvas(512, 512);
  const [rc, rCtx] = makeCanvas(512, 512);
  const rng = makePrng(7781);

  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = "#989898";
  rCtx.fillRect(0, 0, 512, 512);

  for (const [ux, vy, rad, col] of [
    [0.5, 0.35, 0.12, "rgba(110,110,110,0.45)"],
    [0.5, 0.51, 0.05, "rgba(92,92,92,0.55)"],
    [0.42, 0.51, 0.06, "rgba(116,116,116,0.4)"],
    [0.58, 0.51, 0.06, "rgba(116,116,116,0.4)"],
  ] as const) {
    const g = rCtx.createRadialGradient(ux * 512, vy * 512, 2, ux * 512, vy * 512, rad * 512);
    g.addColorStop(0, col);
    g.addColorStop(1, "rgba(152,152,152,0)");
    rCtx.fillStyle = g;
    rCtx.fillRect(0, 0, 512, 512);
  }

  for (let i = 0; i < 14000; i++) {
    const tone = rng() > 0.5 ? 116 : 138;
    bCtx.fillStyle = `rgb(${tone},${tone},${tone})`;
    bCtx.fillRect(rng() * 512, rng() * 512, 1.3, 1.3);
  }

  return { bump: toTex(bc, false), rough: toTex(rc, false) };
}

function buildIrisTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const rng = makePrng(9912);
  // Neutral bright radial fiber pattern so material color tints iris naturally
  ctx.fillStyle = "#d8d8d8";
  ctx.fillRect(0, 0, 256, 256);

  const g = ctx.createRadialGradient(128, 128, 22, 128, 128, 124);
  g.addColorStop(0.0, "#f5ecd8");
  g.addColorStop(0.38, "#e2d4bc");
  g.addColorStop(0.65, "#bfbfbf");
  g.addColorStop(0.88, "#5c5c5c");
  g.addColorStop(1.0, "#2f2f2f");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 140; i++) {
    const a = (i / 140) * Math.PI * 2 + rng() * 0.03;
    ctx.strokeStyle = rng() > 0.45 ? "rgba(255,255,255,0.48)" : "rgba(42,42,42,0.38)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 26, 128 + Math.sin(a) * 26);
    ctx.lineTo(128 + Math.cos(a) * 118, 128 + Math.sin(a) * 118);
    ctx.stroke();
  }

  // Crisp subtle catchlight on upper-left quadrant
  ctx.fillStyle = "rgba(255,255,255,0.68)";
  ctx.beginPath();
  ctx.arc(92, 92, 11, 0, Math.PI * 2);
  ctx.fill();
  return toTex(c, true);
}

function buildHairMaps(): NpcMaterialMaps {
  const [ac, aCtx] = makeCanvas(256, 256);
  const [bc, bCtx] = makeCanvas(256, 256);
  const [rc, rCtx] = makeCanvas(256, 256);
  const rng = makePrng(5142);

  aCtx.fillStyle = "#ececec";
  aCtx.fillRect(0, 0, 256, 256);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 256, 256);
  rCtx.fillStyle = "#7a7a7a";
  rCtx.fillRect(0, 0, 256, 256);

  // Fine longitudinal hair strands & silky roughness variation
  for (let i = 0; i < 420; i++) {
    const x = rng() * 256;
    const w = 0.9 + rng() * 1.6;
    const bright = rng() > 0.48;
    aCtx.fillStyle = bright ? "rgba(255,255,255,0.16)" : "rgba(45,42,40,0.14)";
    aCtx.fillRect(x, 0, w, 256);
    bCtx.fillStyle = bright ? "#9c9c9c" : "#646464";
    bCtx.fillRect(x, 0, w, 256);
    rCtx.fillStyle = bright ? "#6c6c6c" : "#8c8c8c";
    rCtx.fillRect(x, 0, w, 256);
  }

  return {
    map: toTex(ac, true, 2),
    bumpMap: toTex(bc, false, 2),
    roughnessMap: toTex(rc, false, 2),
  };
}

function buildFabricMaps(kind: "cotton" | "denim" | "suit" | "leather"): NpcMaterialMaps {
  const [ac, aCtx] = makeCanvas(512, 512);
  const [bc, bCtx] = makeCanvas(512, 512);
  const [rc, rCtx] = makeCanvas(512, 512);
  const rng = makePrng(kind.length * 1337 + kind.charCodeAt(0));

  // White-neutral base so multiplying by outfit color retains rich fabric contrast without muddying dark shades
  aCtx.fillStyle = "#f4f4f4";
  aCtx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = kind === "leather" ? "#888888" : kind === "suit" ? "#c8c8c8" : "#dfdfdf";
  rCtx.fillRect(0, 0, 512, 512);

  if (kind === "cotton") {
    for (let x = 0; x < 512; x += 4) {
      aCtx.fillStyle = x % 8 === 0 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)";
      aCtx.fillRect(x, 0, 2, 512);
      bCtx.fillStyle = x % 8 === 0 ? "#969696" : "#6c6c6c";
      bCtx.fillRect(x, 0, 2, 512);
    }
    for (let i = 0; i < 6500; i++) {
      aCtx.fillStyle = rng() > 0.5 ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.04)";
      aCtx.fillRect(rng() * 512, rng() * 512, 2, 2);
    }
  } else if (kind === "denim") {
    for (let i = -512; i < 1024; i += 6) {
      aCtx.strokeStyle = "rgba(0,0,0,0.065)";
      aCtx.lineWidth = 2;
      aCtx.beginPath();
      aCtx.moveTo(i, 0);
      aCtx.lineTo(i + 512, 512);
      aCtx.stroke();
      bCtx.strokeStyle = i % 12 === 0 ? "#9a9a9a" : "#666666";
      bCtx.lineWidth = 2;
      bCtx.beginPath();
      bCtx.moveTo(i, 0);
      bCtx.lineTo(i + 512, 512);
      bCtx.stroke();
    }
    for (let i = 0; i < 7000; i++) {
      aCtx.fillStyle = rng() > 0.5 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)";
      aCtx.fillRect(rng() * 512, rng() * 512, 3, 2);
    }
  } else if (kind === "suit") {
    for (let y = 0; y < 512; y += 8) {
      for (let x = 0; x < 512; x += 8) {
        const alt = ((x + y) / 8) % 2 === 0;
        aCtx.fillStyle = alt ? "rgba(255,255,255,0.045)" : "rgba(0,0,0,0.045)";
        aCtx.fillRect(x, y, 4, 8);
        bCtx.fillStyle = alt ? "#8e8e8e" : "#727272";
        bCtx.fillRect(x, y, 4, 8);
      }
    }
  } else {
    // Pebbled leather grain
    for (let i = 0; i < 5500; i++) {
      const px = rng() * 512;
      const py = rng() * 512;
      const r = 1.4 + rng() * 1.4;
      aCtx.fillStyle = rng() > 0.5 ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.05)";
      aCtx.beginPath();
      aCtx.arc(px, py, r, 0, Math.PI * 2);
      aCtx.fill();
      const bv = rng() > 0.5 ? 142 : 112;
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.beginPath();
      bCtx.arc(px, py, r, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  return {
    map: toTex(ac, true, kind === "cotton" ? 1 : 2),
    bumpMap: toTex(bc, false, kind === "cotton" ? 1 : 2),
    roughnessMap: toTex(rc, false, kind === "cotton" ? 1 : 2),
  };
}

let cachedAtlas: NpcTextureAtlas | null = null;

export function getNpcTextureAtlas(): NpcTextureAtlas | null {
  if (typeof document === "undefined") return null;
  if (cachedAtlas) return cachedAtlas;

  const faceClean = buildFaceDetailTexture(false);
  const faceStubble = buildFaceDetailTexture(true);
  const { bump: skinBump, rough: skinRoughness } = buildSkinMicroMaps();
  const iris = buildIrisTexture();
  const hair = buildHairMaps();
  const cotton = buildFabricMaps("cotton");
  const denim = buildFabricMaps("denim");
  const suit = buildFabricMaps("suit");
  const leather = buildFabricMaps("leather");

  const disposeMaps = (m: NpcMaterialMaps) => {
    m.map.dispose();
    m.bumpMap.dispose();
    m.roughnessMap.dispose();
  };

  cachedAtlas = {
    faceClean,
    faceStubble,
    skinBump,
    skinRoughness,
    iris,
    hair,
    cotton,
    denim,
    suit,
    leather,
    dispose: () => {
      faceClean.dispose();
      faceStubble.dispose();
      skinBump.dispose();
      skinRoughness.dispose();
      iris.dispose();
      disposeMaps(hair);
      disposeMaps(cotton);
      disposeMaps(denim);
      disposeMaps(suit);
      disposeMaps(leather);
      cachedAtlas = null;
    },
  };
  return cachedAtlas;
}
