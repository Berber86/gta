import * as THREE from "three";

let cachedShadowTexture: THREE.CanvasTexture | null | undefined;
let cachedShadowGeo: THREE.PlaneGeometry | null = null;

/**
 * Shared soft radial contact shadow texture for grounding characters on
 * sidewalks, asphalt, and interior shop floors across all quality tiers.
 */
export function getCharacterContactShadowTexture(): THREE.CanvasTexture | null {
  if (cachedShadowTexture !== undefined) return cachedShadowTexture;
  if (typeof document === "undefined") {
    cachedShadowTexture = null;
    return null;
  }
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d");
  if (!ctx) {
    cachedShadowTexture = null;
    return null;
  }
  const g = ctx.createRadialGradient(32, 32, 3, 32, 32, 31);
  g.addColorStop(0.0, "rgba(14,11,8,0.92)");
  g.addColorStop(0.35, "rgba(14,11,8,0.68)");
  g.addColorStop(0.70, "rgba(14,11,8,0.26)");
  g.addColorStop(1.0, "rgba(14,11,8,0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  cachedShadowTexture = tex;
  return tex;
}

export function getCharacterContactShadowGeometry(): THREE.PlaneGeometry {
  if (!cachedShadowGeo) {
    cachedShadowGeo = new THREE.PlaneGeometry(1, 1);
    cachedShadowGeo.rotateX(-Math.PI / 2);
  }
  return cachedShadowGeo;
}

export interface CharacterContactShadow {
  mesh: THREE.Mesh;
  dispose: () => void;
}

/**
 * Lightweight elliptical contact shadow disc anchored at y = 0.007 in character space.
 */
export function createCharacterContactShadow(
  width = 0.52,
  depth = 0.46,
  opacity = 0.44,
): CharacterContactShadow {
  const tex = getCharacterContactShadowTexture();
  const mat = new THREE.MeshBasicMaterial({
    color: 0x16120e,
    map: tex,
    transparent: true,
    opacity: tex ? opacity : 0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(getCharacterContactShadowGeometry(), mat);
  mesh.name = "ContactShadow";
  mesh.position.set(0, 0.007, 0.01);
  mesh.scale.set(width, 1, depth);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 1;
  return {
    mesh,
    dispose: () => {
      mat.dispose();
    },
  };
}
