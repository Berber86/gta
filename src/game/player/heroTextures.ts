import * as THREE from "three";
import {
  createHeadAlbedoMap,
  createHumanEyeTexture,
  createSharedSkinReliefMaps,
} from "../characters/skinTextures.ts";

export interface TextureTriplet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap?: THREE.CanvasTexture;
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

function createHeadSkinTextures(relief: {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}): TextureTriplet {
  const map = createHeadAlbedoMap({
    baseHex: "#d49a77",
    feminine: false,
    stubble: true,
    seed: 7319,
  });
  return {
    map,
    bumpMap: relief.normalMap,
    normalMap: relief.normalMap,
    roughnessMap: relief.roughnessMap,
  };
}

function createBodySkinTextures(relief: {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}): TextureTriplet {
  const [albedoC, aCtx] = makeCanvas(256, 256);
  const rng = makePrng(9021);
  aCtx.fillStyle = "#d49a77";
  aCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    aCtx.fillStyle = rng() > 0.5 ? "rgba(255,220,192,0.02)" : "rgba(130,74,50,0.02)";
    aCtx.fillRect(rng() * 256, rng() * 256, 2, 2);
  }
  return {
    map: toTexture(albedoC, true),
    bumpMap: relief.normalMap,
    normalMap: relief.normalMap,
    roughnessMap: relief.roughnessMap,
  };
}

function createEyeballTexture(): THREE.CanvasTexture {
  return createHumanEyeTexture("#5a402c");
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

  const relief = createSharedSkinReliefMaps();
  const head = createHeadSkinTextures(relief);
  const bodySkin = createBodySkinTextures(relief);
  const eyeball = createEyeballTexture();
  const tank = createTankTextures();
  const shorts = createShortsTextures();
  const cap = createCapTextures();
  const sneaker = createSneakerTextures();
  const watchDial = createWatchDialTexture();

  const disposeTriplet = (t: TextureTriplet) => {
    t.map.dispose();
    t.bumpMap.dispose();
    t.normalMap?.dispose();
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
