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

  const faceClean = createHeadAlbedoMap({
    baseHex: "#ffffff",
    feminine: false,
    stubble: false,
    seed: 2117,
  });
  const faceStubble = createHeadAlbedoMap({
    baseHex: "#ffffff",
    feminine: false,
    stubble: true,
    seed: 4199,
  });
  const { normalMap: skinNormal, roughnessMap: skinRoughness } = createSharedSkinReliefMaps();
  const iris = createHumanEyeTexture("#644e39");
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
      faceStubble.dispose();
      skinNormal.dispose();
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
