import * as THREE from "three";

/**
 * Materials for the hero car.
 *
 * The model ships with a single flat setup: every part is `metallic 0.2 /
 * roughness 0.8`, so the leather, the tyres, the chrome and the body all read as
 * the same matte grey plastic whatever colour the player picks. Car paint is also
 * two layers, not one: a tinted base under a clear coat, and the coat is what
 * carries the sky. Without the coat a low sun is a bright spot on the bonnet
 * instead of a highlight that runs along the shoulder line.
 */
export interface CarMaterialSet {
  body: THREE.MeshPhysicalMaterial;
  glass: THREE.MeshPhysicalMaterial;
  chrome: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  plastic: THREE.MeshStandardMaterial;
  carbon: THREE.MeshStandardMaterial;
  leather: THREE.MeshStandardMaterial;
  leatherRed: THREE.MeshStandardMaterial;
  interior: THREE.MeshStandardMaterial;
  carpet: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  lamp: THREE.MeshStandardMaterial;
  lens: THREE.MeshPhysicalMaterial;
  blue: THREE.MeshStandardMaterial;
  yellow: THREE.MeshStandardMaterial;
}

const FABRIC_SCALE = [3, 3];

export function createCarMaterials(color: string): CarMaterialSet {
  const paint = new THREE.Color(color);
  const materials: CarMaterialSet = {
    // Tinted base + clear coat. The coat roughness is what decides whether the
    // sun is a dot or a line: 0.05 spreads it just enough to read as lacquer.
    body: new THREE.MeshPhysicalMaterial({
      color: paint,
      // Measured, not guessed. At 0.35 metalness (the old value) the body is a sky
      // mirror: under a sunset it came out at chroma 6/100, white with a hint of
      // pink, brighter than the sky it was reflecting. 0.25 keeps the flake at
      // chroma 18-20 and lets the coat do the rest.
      metalness: 0.25,
      roughness: 0.28,
      clearcoat: 1,
      clearcoatRoughness: 0.038,
      envMapIntensity: 1.55,
      sheen: 0.18,
      sheenRoughness: 0.6,
      sheenColor: paint.clone().lerp(new THREE.Color("#ffffff"), 0.25),
    }),
    // Glass is not paint: almost no diffuse, and it takes its colour from the sky.
    // The old glass was metalness 0.9 at roughness 0.04 -- a black mirror that went
    // opaque at sunset instead of picking up the horizon.
    glass: new THREE.MeshPhysicalMaterial({
      color: "#111820",
      metalness: 0.16,
      roughness: 0.04,
      clearcoat: 1,
      clearcoatRoughness: 0.018,
      envMapIntensity: 2.25,
      transparent: true,
      opacity: 0.74,
    }),
    chrome: new THREE.MeshStandardMaterial({ color: "#e8ebee", metalness: 1, roughness: 0.08, envMapIntensity: 1.6 }),
    metal: new THREE.MeshStandardMaterial({ color: "#a8adb4", metalness: 0.92, roughness: 0.32, envMapIntensity: 1.2 }),
    // Underbody, grilles and the black trim: still plastic, but dark and satin
    // rather than the same 0.8-roughness grey as everything else.
    plastic: new THREE.MeshStandardMaterial({ color: "#1b1d20", metalness: 0.15, roughness: 0.55 }),
    carbon: new THREE.MeshStandardMaterial({ color: "#22262b", metalness: 0.5, roughness: 0.34, envMapIntensity: 1.1 }),
    leather: new THREE.MeshStandardMaterial({ color: "#1c1d22", roughness: 0.62, metalness: 0.05 }),
    leatherRed: new THREE.MeshStandardMaterial({ color: "#4d1f20", roughness: 0.58, metalness: 0.05 }),
    interior: new THREE.MeshStandardMaterial({ color: "#15161a", roughness: 0.7, metalness: 0.05 }),
    // Carpet is the one thing in the car with visible grain: a noise map breaks
    // up the flat fill without a second texture file.
    carpet: new THREE.MeshStandardMaterial({ color: "#2a2b2e", roughness: 0.95, metalness: 0, map: fabricGrain() ?? undefined }),
    rubber: new THREE.MeshStandardMaterial({ color: "#141414", roughness: 0.92, metalness: 0.02 }),
    lamp: new THREE.MeshStandardMaterial({ color: "#260204", emissive: "#d90814", emissiveIntensity: 1.8, toneMapped: false }),
    lens: new THREE.MeshPhysicalMaterial({
      color: "#dce8f6",
      metalness: 0.08,
      roughness: 0.05,
      clearcoat: 1,
      transparent: true,
      opacity: 0.42,
      envMapIntensity: 2.1,
    }),
    blue: new THREE.MeshStandardMaterial({ color: "#1e90ff", roughness: 0.4 }),
    // Enamel crest/trim yellow: dielectric (metalness: 0) with non-zero blue avoids mobile IBL/shader green collapse.
    yellow: new THREE.MeshStandardMaterial({ color: "#f2be22", roughness: 0.34, metalness: 0 }),
  };
  for (const [key, material] of Object.entries(materials)) {
    material.name = key;
  }
  return materials;
}

/**
 * A 64 px grain, tiled. Cheap, generated once, and it is the difference between a
 * carpet and a dark rectangle seen through the windscreen.
 */
let grain: THREE.Texture | null = null;
function fabricGrain(): THREE.Texture | null {
  if (grain) return grain;
  // Materials are also built in Node for tests, where there is no canvas.
  if (typeof document === "undefined") return null;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, size, size);
  // One dark speck and one light speck per weave cell, so the product is a fabric
  // rather than static.
  let seed = 9;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const v = 205 + Math.floor(rnd() * 50);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  grain = new THREE.CanvasTexture(canvas);
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  grain.repeat.set(FABRIC_SCALE[0], FABRIC_SCALE[1]);
  grain.anisotropy = 2;
  return grain;
}

/**
 * Which material replaces which part, in two tables, because the export names
 * parts one way and materials another: the four rims are nodes called `rim_fl`
 * and so on that all share one `metal_gray` material, while the wheel
 * assemblies are called `wheel` and share the same material. Matching the node
 * first and falling back to the material covers both without listing every
 * node in the file.
 */
export const CAR_PARTS: Record<string, keyof CarMaterialSet> = {
  body: "body",
  glass: "glass",
  // The rims get polished chrome rather than the shared dull grey of the brakes
  // and wheel hubs they sit against.
  rim_fl: "chrome",
  rim_fr: "chrome",
  rim_rl: "chrome",
  rim_rr: "chrome",
  tire: "rubber",
  grills: "plastic",
  wipers: "plastic",
  // The cockpit: the wheel is leather over carbon over a metal column, and the
  // centre badge keeps the badge yellow rather than turning into a grey disc.
  steering_leather: "leather",
  steering_carbon: "carbon",
  steering_column: "plastic",
  steering_metal: "metal",
  steering_centre: "yellow",
  steering_trim: "leatherRed",
  interior_light: "interior",
};

/** Keyed by the material names inside `ferrari.glb`. */
export const GLB_MATERIALS: Record<string, keyof CarMaterialSet> = {
  Body_Color: "body",
  Glass_Gray: "glass",
  Projector_Glass: "lens",
  metal_chrome: "chrome",
  metal_gray: "metal",
  plastic_gray: "plastic",
  Carbon_Fiber: "carbon",
  Tires: "rubber",
  Taillight_Glass: "lamp",
  Turn_Signal_LED: "lamp",
  Leather: "leather",
  Leather_red: "leatherRed",
  Interior_dark: "interior",
  Interior_light: "interior",
  Carpet: "carpet",
  _0098_DodgerBlue: "blue",
  Ferrari_Yellow: "yellow",
};

/** The material a part gets, or null when neither its node nor its surface is known. */
export function materialFor(part: string, sourceMaterial?: string | null): keyof CarMaterialSet | null {
  return CAR_PARTS[part] ?? (sourceMaterial ? GLB_MATERIALS[sourceMaterial] : undefined) ?? null;
}
