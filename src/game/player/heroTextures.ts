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
  tex.wrapT = repeat > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeat, repeat > 1 ? repeat : 1);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createHeadSkinTextures(relief: {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}): TextureTriplet {
  const map = createHeadAlbedoMap({
    baseHex: "#d69d7a",
    feminine: false,
    stubble: 0.36,
    seed: 7319,
    size: 1024,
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
  // Exact 1:1 sRGB match with createHeadSkinTextures baseHex (#d69d7a) so shoulder/neck/arm transitions are 100% seamless!
  aCtx.fillStyle = "#d69d7a";
  aCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2000; i++) {
    aCtx.fillStyle = rng() > 0.5 ? "rgba(255,226,204,0.016)" : "rgba(140,86,58,0.016)";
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
  return createHumanEyeTexture("#4f3a27", 256);
}

function createTankTextures(): TextureTriplet {
  const [albedoC, aCtx] = makeCanvas(512, 512);
  const [bumpC, bCtx] = makeCanvas(512, 512);
  const [roughC, rCtx] = makeCanvas(512, 512);
  const rng = makePrng(5510);

  // Sun-bleached off-white / warm cream 2x2 ribbed athletic cotton tank top matching images.jpg reference!
  const grad = aCtx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, "#efebe0");
  grad.addColorStop(0.55, "#e8e3d6");
  grad.addColorStop(1.0, "#dfd9ca");
  aCtx.fillStyle = grad;
  aCtx.fillRect(0, 0, 512, 512);

  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = "#e4e4e4";
  rCtx.fillRect(0, 0, 512, 512);

  // Fine vertical 2x2 cotton rib knit wales
  for (let x = 0; x < 512; x += 5) {
    aCtx.fillStyle = "rgba(255, 253, 248, 0.24)";
    aCtx.fillRect(x, 0, 2, 512);
    aCtx.fillStyle = "rgba(110, 100, 86, 0.11)";
    aCtx.fillRect(x + 2, 0, 1.5, 512);
    bCtx.fillStyle = "#949494";
    bCtx.fillRect(x, 0, 2, 512);
    bCtx.fillStyle = "#6c6c6c";
    bCtx.fillRect(x + 2, 0, 2, 512);
  }

  // Subtle cotton slub texture
  for (let i = 0; i < 8000; i++) {
    const px = rng() * 512;
    const py = rng() * 512;
    aCtx.fillStyle = rng() > 0.5 ? "rgba(255,255,255,0.04)" : "rgba(95,85,72,0.035)";
    aCtx.fillRect(px, py, 1.5, 1.5);
  }

  return {
    map: toTexture(albedoC, true, 3),
    bumpMap: toTexture(bumpC, false, 3),
    roughnessMap: toTexture(roughC, false, 3),
  };
}

function createShortsTextures(): TextureTriplet {
  const [albedoC, aCtx] = makeCanvas(512, 512);
  const [bumpC, bCtx] = makeCanvas(512, 512);
  const [roughC, rCtx] = makeCanvas(512, 512);
  const rng = makePrng(3184);

  // Weathered olive-drab cotton twill cargo shorts matching images.jpg reference
  aCtx.fillStyle = "#4b553d";
  aCtx.fillRect(0, 0, 512, 512);

  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = "#dcdcdc";
  rCtx.fillRect(0, 0, 512, 512);

  for (let i = -512; i < 1024; i += 6) {
    aCtx.strokeStyle = "rgba(255,250,235,0.038)";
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

  for (let i = 0; i < 7500; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    aCtx.fillStyle = rng() > 0.5 ? "rgba(130,140,104,0.06)" : "rgba(30,36,22,0.06)";
    aCtx.fillRect(x, y, 3, 2);
  }

  return {
    map: toTexture(albedoC, true, 2),
    bumpMap: toTexture(bumpC, false, 2),
    roughnessMap: toTexture(roughC, false, 2),
  };
}

function createCapTextures(): TextureTriplet {
  const [albedoC, aCtx] = makeCanvas(512, 512);
  const [bumpC, bCtx] = makeCanvas(512, 512);
  const [roughC, rCtx] = makeCanvas(512, 512);
  const rng = makePrng(8821);

  // Sun-washed khaki-taupe duck canvas cap matching images.jpg reference
  aCtx.fillStyle = "#625142";
  aCtx.fillRect(0, 0, 512, 512);

  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = "#dedede";
  rCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 8500; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    aCtx.fillStyle = rng() > 0.5 ? "rgba(255,235,215,0.045)" : "rgba(28,20,14,0.05)";
    aCtx.fillRect(x, y, 2, 2);
    const b = rng() > 0.5 ? 140 : 116;
    bCtx.fillStyle = `rgb(${b},${b},${b})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  aCtx.strokeStyle = "rgba(150,128,106,0.42)";
  aCtx.lineWidth = 2;
  aCtx.setLineDash([5, 4]);
  for (let k = 0; k < 6; k++) {
    const sx = (k / 6) * 512;
    aCtx.beginPath();
    aCtx.moveTo(sx, 0);
    aCtx.lineTo(sx, 512);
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

  aCtx.fillStyle = "#464b47";
  aCtx.fillRect(0, 0, 512, 512);
  aCtx.fillStyle = "#595f52";
  aCtx.fillRect(0, 0, 512, 72);

  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = "#c8c8c8";
  rCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 5500; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    aCtx.fillStyle = rng() > 0.5 ? "rgba(255,255,255,0.04)" : "rgba(40,40,36,0.04)";
    aCtx.fillRect(x, y, 2, 2);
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
    if (t.bumpMap !== relief.normalMap) t.bumpMap.dispose();
    if (t.roughnessMap !== relief.roughnessMap) t.roughnessMap.dispose();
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
