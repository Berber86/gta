import * as THREE from "three";
import {
  createHeadAlbedoMap,
  createHumanEyeTexture,
  createSharedSkinReliefMaps,
} from "../characters/skinTextures.ts";

export interface NpcMaterialMaps {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface NpcTextureAtlas {
  faceClean: THREE.CanvasTexture;
  faceFemale: THREE.CanvasTexture;
  faceStubble: THREE.CanvasTexture;
  skinNormal: THREE.CanvasTexture;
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

function buildHairMaps(): NpcMaterialMaps {
  const [ac, aCtx] = makeCanvas(256, 256);
  const [bc, bCtx] = makeCanvas(256, 256);
  const [rc, rCtx] = makeCanvas(256, 256);
  const rng = makePrng(5142);

  aCtx.fillStyle = "#ececec";
  aCtx.fillRect(0, 0, 256, 256);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 256, 256);
  rCtx.fillStyle = "#7e7e7e";
  rCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 420; i++) {
    const x = rng() * 256;
    const w = 0.9 + rng() * 1.6;
    const bright = rng() > 0.48;
    aCtx.fillStyle = bright ? "rgba(255,255,255,0.14)" : "rgba(45,42,40,0.13)";
    aCtx.fillRect(x, 0, w, 256);
    bCtx.fillStyle = bright ? "#9a9a9a" : "#666666";
    bCtx.fillRect(x, 0, w, 256);
    rCtx.fillStyle = bright ? "#6e6e6e" : "#8e8e8e";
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

  aCtx.fillStyle = "#f4f4f4";
  aCtx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = kind === "leather" ? "#888888" : kind === "suit" ? "#c8c8c8" : "#dfdfdf";
  rCtx.fillRect(0, 0, 512, 512);

  if (kind === "cotton") {
    for (let x = 0; x < 512; x += 4) {
      aCtx.fillStyle = x % 8 === 0 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.045)";
      aCtx.fillRect(x, 0, 2, 512);
      bCtx.fillStyle = x % 8 === 0 ? "#959595" : "#6d6d6d";
      bCtx.fillRect(x, 0, 2, 512);
    }
  } else if (kind === "denim") {
    for (let i = -512; i < 1024; i += 6) {
      aCtx.strokeStyle = "rgba(0,0,0,0.06)";
      aCtx.lineWidth = 2;
      aCtx.beginPath();
      aCtx.moveTo(i, 0);
      aCtx.lineTo(i + 512, 512);
      aCtx.stroke();
      bCtx.strokeStyle = i % 12 === 0 ? "#9a9a9a" : "#666666";
      bCtx.lineWidth = 2;
      bCtx.beginPath();
      aCtx.moveTo(i, 0);
      bCtx.moveTo(i, 0);
      bCtx.lineTo(i + 512, 512);
      bCtx.stroke();
    }
  } else if (kind === "suit") {
    for (let y = 0; y < 512; y += 8) {
      for (let x = 0; x < 512; x += 8) {
        const alt = ((x + y) / 8) % 2 === 0;
        aCtx.fillStyle = alt ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.04)";
        aCtx.fillRect(x, y, 4, 8);
        bCtx.fillStyle = alt ? "#8e8e8e" : "#727272";
        bCtx.fillRect(x, y, 4, 8);
      }
    }
  } else {
    for (let i = 0; i < 4500; i++) {
      const px = rng() * 512;
      const py = rng() * 512;
      const r = 1.4 + rng() * 1.4;
      aCtx.fillStyle = rng() > 0.5 ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.045)";
      aCtx.beginPath();
      aCtx.arc(px, py, r, 0, Math.PI * 2);
      aCtx.fill();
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

  const faceClean = createHeadAlbedoMap({
    baseHex: "#ffffff",
    feminine: false,
    stubble: false,
    seed: 2117,
  });
  const faceFemale = createHeadAlbedoMap({
    baseHex: "#ffffff",
    feminine: true,
    stubble: false,
    seed: 3187,
  });
  const faceStubble = createHeadAlbedoMap({
    baseHex: "#ffffff",
    feminine: false,
    stubble: 0.22,
    seed: 4199,
  });
  const { normalMap: skinNormal, roughnessMap: skinRoughness } = createSharedSkinReliefMaps();
  const iris = createHumanEyeTexture("#5a4431", 256);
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
    faceFemale,
    faceStubble,
    skinNormal,
    skinBump: skinNormal,
    skinRoughness,
    iris,
    hair,
    cotton,
    denim,
    suit,
    leather,
    dispose: () => {
      faceClean.dispose();
      faceFemale.dispose();
      faceStubble.dispose();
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
