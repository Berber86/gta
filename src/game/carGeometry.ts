import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type VehicleBodyClass = "sedan" | "suv" | "coupe";

export interface VehicleDimensions {
  width: number;
  wheelPositions: [number, number, number][];
  roofPanelPos: [number, number, number];
  roofPanelSize: [number, number, number];
  grillePos: [number, number, number];
  grilleSize: [number, number, number];
  headlightPos: [number, number, number];
  taillightY: number;
  taillightZ: number;
  highBrakePos: [number, number, number];
  plateFrontPos: [number, number, number];
  plateRearPos: [number, number, number];
  exhaustZ: number;
  mirrorPos: [number, number, number];
  finPos: [number, number, number];
}

/**
 * All vehicle geometries follow the repository convention:
 *   +Z = front bumper / nose, -Z = rear trunk / tail, +Y = up.
 */
const VEHICLE_DIMS: Record<VehicleBodyClass, VehicleDimensions> = {
  sedan: {
    width: 1.9,
    wheelPositions: [
      [-0.9, 0.345, 1.5],
      [0.9, 0.345, 1.5],
      [-0.9, 0.345, -1.5],
      [0.9, 0.345, -1.5],
    ],
    roofPanelPos: [0, 1.485, -0.03],
    roofPanelSize: [1.42, 0.05, 1.0],
    grillePos: [0, 0.62, 2.49],
    grilleSize: [0.92, 0.26, 0.06],
    headlightPos: [0.66, 0.70, 2.47],
    taillightY: 0.82,
    taillightZ: -2.47,
    highBrakePos: [0, 1.41, -0.92],
    plateFrontPos: [0, 0.44, 2.50],
    plateRearPos: [0, 0.60, -2.48],
    exhaustZ: -2.44,
    mirrorPos: [1.0, 1.08, 0.78],
    finPos: [0, 1.53, -0.42],
  },
  suv: {
    width: 2.04,
    wheelPositions: [
      [-0.97, 0.38, 1.58],
      [0.97, 0.38, 1.58],
      [-0.97, 0.38, -1.56],
      [0.97, 0.38, -1.56],
    ],
    roofPanelPos: [0, 1.77, -0.35],
    roofPanelSize: [1.56, 0.05, 2.15],
    grillePos: [0, 0.80, 2.60],
    grilleSize: [1.26, 0.38, 0.06],
    headlightPos: [0.74, 0.90, 2.58],
    taillightY: 0.98,
    taillightZ: -2.58,
    highBrakePos: [0, 1.72, -2.14],
    plateFrontPos: [0, 0.48, 2.61],
    plateRearPos: [0, 0.74, -2.59],
    exhaustZ: -2.54,
    mirrorPos: [1.07, 1.24, 0.84],
    finPos: [0, 1.82, -1.45],
  },
  coupe: {
    width: 1.96,
    wheelPositions: [
      [-0.93, 0.34, 1.48],
      [0.93, 0.34, 1.48],
      [-0.93, 0.34, -1.48],
      [0.93, 0.34, -1.48],
    ],
    roofPanelPos: [0, 1.38, -0.08],
    roofPanelSize: [1.38, 0.045, 0.86],
    grillePos: [0, 0.54, 2.50],
    grilleSize: [1.14, 0.24, 0.06],
    headlightPos: [0.70, 0.64, 2.47],
    taillightY: 0.77,
    taillightZ: -2.47,
    highBrakePos: [0, 1.31, -0.96],
    plateFrontPos: [0, 0.40, 2.51],
    plateRearPos: [0, 0.56, -2.48],
    exhaustZ: -2.44,
    mirrorPos: [1.02, 1.00, 0.72],
    finPos: [0, 1.41, -0.44],
  },
};

export function getVehicleDimensions(variant: VehicleBodyClass = "sedan"): VehicleDimensions {
  return VEHICLE_DIMS[variant];
}

/**
 * Extrude a side-profile shape sideways, bevel it, then taper the upper cabin
 * (tumblehome) and weld coincident vertices for smooth clearcoat highlights.
 */
function extrudeProfile(
  shape: THREE.Shape,
  width: number,
  bevel: number,
  taperFrom: number,
  taperAmount: number,
  segs = 5,
  bevelThickness = bevel,
) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2,
    bevelEnabled: true,
    bevelThickness,
    bevelSize: bevel,
    bevelSegments: segs,
    curveSegments: 14,
  });
  // shape x (+forward) -> world +Z, extrusion -> world X
  g.rotateY(-Math.PI / 2);
  g.translate((width - bevel * 2) / 2, 0, 0);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > taperFrom) {
      const t = (y - taperFrom) / 0.6;
      pos.setX(i, pos.getX(i) * (1 - taperAmount * Math.min(t, 1.2)));
    }
  }
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  const merged = mergeVertices(g, 1e-3);
  merged.computeVertexNormals();
  return merged;
}

function mergeParts(parts: THREE.BufferGeometry[]) {
  const positions: number[] = [];
  const indices: number[] = [];
  let offset = 0;
  for (const part of parts) {
    const pos = part.getAttribute("position");
    const index = part.getIndex();
    for (let i = 0; i < pos.count; i++) positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
    if (index) for (let i = 0; i < index.count; i++) indices.push(offset + index.getX(i));
    else for (let i = 0; i < pos.count; i++) indices.push(offset + i);
    offset += pos.count;
    part.dispose();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function buildBodyProfile(variant: VehicleBodyClass): THREE.Shape {
  const s = new THREE.Shape();
  if (variant === "suv") {
    // Commanding full-size American SUV / crew-cab silhouette (+X = front nose, -X = tailgate).
    s.moveTo(-2.46, 0.44);
    s.lineTo(-2.56, 0.72);
    s.quadraticCurveTo(-2.58, 1.04, -2.42, 1.18); // muscular tailgate lower belt
    s.lineTo(1.24, 1.16); // commanding high SUV beltline
    s.quadraticCurveTo(2.05, 1.12, 2.46, 1.02); // flat bluff hood
    s.quadraticCurveTo(2.60, 0.90, 2.56, 0.64); // bold front grille nose
    s.lineTo(2.48, 0.42);
    s.lineTo(2.14, 0.34);
    // Front wheel arch
    s.absarc(1.58, 0.38, 0.50, 0, Math.PI, false);
    s.lineTo(-1.06, 0.34);
    // Rear wheel arch
    s.absarc(-1.56, 0.38, 0.50, 0, Math.PI, false);
    s.lineTo(-2.22, 0.34);
    s.closePath();
    return s;
  }

  if (variant === "coupe") {
    // Low-slung luxury fastback coupe silhouette (matching the white coupe in `images (1).jpg`).
    s.moveTo(-2.32, 0.38);
    s.lineTo(-2.44, 0.58);
    s.quadraticCurveTo(-2.48, 0.82, -2.34, 0.94); // integrated ducktail rear deck
    s.lineTo(-1.62, 0.98);
    s.lineTo(1.18, 0.94); // low athletic GT beltline
    s.quadraticCurveTo(1.92, 0.86, 2.34, 0.74); // long sculpted GT hood
    s.quadraticCurveTo(2.52, 0.64, 2.48, 0.48); // shark-nose front fascia
    s.lineTo(2.38, 0.32);
    s.lineTo(2.02, 0.27);
    s.absarc(1.48, 0.33, 0.46, 0, Math.PI, false);
    s.lineTo(-1.02, 0.27);
    s.absarc(-1.48, 0.33, 0.46, 0, Math.PI, false);
    s.lineTo(-2.12, 0.27);
    s.closePath();
    return s;
  }

  // Proven executive sports sedan silhouette.
  s.moveTo(-2.3, 0.42);
  s.lineTo(-2.42, 0.62);
  s.quadraticCurveTo(-2.46, 0.86, -2.3, 0.96);
  s.lineTo(-1.5, 1.04);
  s.lineTo(-0.95, 1.04);
  s.lineTo(1.2, 1.0);
  s.quadraticCurveTo(1.9, 0.92, 2.3, 0.82);
  s.quadraticCurveTo(2.5, 0.72, 2.46, 0.56);
  s.lineTo(2.4, 0.38);
  s.lineTo(2.05, 0.3);
  s.lineTo(1.98, 0.3);
  s.absarc(1.5, 0.34, 0.47, 0, Math.PI, false);
  s.lineTo(0.9, 0.3);
  s.lineTo(-0.95, 0.3);
  s.absarc(-1.5, 0.34, 0.47, 0, Math.PI, false);
  s.lineTo(-2.1, 0.3);
  s.closePath();
  return s;
}

function buildGlassProfile(variant: VehicleBodyClass): THREE.Shape {
  const s = new THREE.Shape();
  if (variant === "suv") {
    s.moveTo(-2.34, 1.14);
    s.quadraticCurveTo(-2.18, 1.62, -1.92, 1.74); // full-length SUV tailgate glass
    s.lineTo(0.56, 1.75); // commanding flat roof
    s.quadraticCurveTo(1.02, 1.50, 1.30, 1.14); // windshield
    s.closePath();
    return s;
  }
  if (variant === "coupe") {
    s.moveTo(-1.68, 0.94);
    s.quadraticCurveTo(-0.96, 1.32, -0.44, 1.36); // sweeping fastback rear window
    s.lineTo(0.38, 1.37);
    s.quadraticCurveTo(0.88, 1.20, 1.22, 0.94); // raked coupe windshield
    s.closePath();
    return s;
  }
  s.moveTo(-1.52, 1.0);
  s.quadraticCurveTo(-0.95, 1.38, -0.5, 1.46);
  s.lineTo(0.45, 1.47);
  s.quadraticCurveTo(0.95, 1.3, 1.25, 1.0);
  s.closePath();
  return s;
}

const bodyCache = new Map<VehicleBodyClass, THREE.BufferGeometry>();
const glassCache = new Map<VehicleBodyClass, THREE.BufferGeometry>();
const trimCache = new Map<VehicleBodyClass, THREE.BufferGeometry>();

export function getCarBody(variant: VehicleBodyClass = "sedan"): THREE.BufferGeometry {
  let cached = bodyCache.get(variant);
  if (!cached) {
    if (variant === "suv") {
      cached = extrudeProfile(buildBodyProfile("suv"), 2.04, 0.048, 0.96, 0.05, 5, 0.07);
    } else if (variant === "coupe") {
      cached = extrudeProfile(buildBodyProfile("coupe"), 1.96, 0.045, 0.74, 0.065, 5, 0.07);
    } else {
      cached = extrudeProfile(buildBodyProfile("sedan"), 1.9, 0.045, 0.78, 0.06, 5, 0.07);
    }
    bodyCache.set(variant, cached);
  }
  return cached;
}

export function getCarGlass(variant: VehicleBodyClass = "sedan"): THREE.BufferGeometry {
  let cached = glassCache.get(variant);
  if (!cached) {
    if (variant === "suv") {
      cached = extrudeProfile(buildGlassProfile("suv"), 1.88, 0.05, 1.16, 0.13, 4, 0.05);
    } else if (variant === "coupe") {
      cached = extrudeProfile(buildGlassProfile("coupe"), 1.78, 0.05, 0.94, 0.17, 4, 0.05);
    } else {
      cached = extrudeProfile(buildGlassProfile("sedan"), 1.74, 0.05, 1.0, 0.16, 4, 0.05);
    }
    glassCache.set(variant, cached);
  }
  return cached;
}

/**
 * Door shut lines, rocker sill and bonnet/boot seams sitting a few millimetres
 * proud of the extruded flank (`maxX + ~3 mm`) so they never bury or float.
 */
export function getCarTrim(variant: VehicleBodyClass = "sedan"): THREE.BufferGeometry {
  let cached = trimCache.get(variant);
  if (cached) return cached;

  const body = getCarBody(variant);
  const pos = body.getAttribute("position");
  let maxX = 0;
  for (let i = 0; i < pos.count; i++) maxX = Math.max(maxX, Math.abs(pos.getX(i)));
  const flankX = maxX + 0.003;

  const parts: THREE.BufferGeometry[] = [];
  const doorCuts = variant === "coupe" ? [-0.36, 0.76] : [-0.62, 0.72];
  const doorH = variant === "suv" ? 0.56 : variant === "coupe" ? 0.40 : 0.44;
  const doorY = variant === "suv" ? 0.66 : variant === "coupe" ? 0.52 : 0.55;
  const sillY = variant === "suv" ? 0.44 : variant === "coupe" ? 0.36 : 0.40;

  const addFlank = (x: number) => {
    const side = Math.sign(x);
    for (const z of doorCuts) {
      const g = new THREE.PlaneGeometry(0.01, doorH);
      g.rotateY(side > 0 ? Math.PI / 2 : -Math.PI / 2);
      g.translate(x, doorY, z);
      parts.push(g);
    }
    const sill = new THREE.PlaneGeometry(1.5, 0.025);
    sill.rotateY(side > 0 ? Math.PI / 2 : -Math.PI / 2);
    sill.translate(x, sillY, 0.05);
    parts.push(sill);
  };
  addFlank(flankX);
  addFlank(-flankX);

  const seams: ReadonlyArray<readonly [number, number, number]> =
    variant === "suv"
      ? [
          [1.16, 1.32, 1.68],
          [1.16, -2.26, 1.74],
        ]
      : variant === "coupe"
        ? [
            [0.95, 1.24, 1.62],
            [0.98, -1.66, 1.68],
          ]
        : [
            [1.03, 1.26, 1.56],
            [1.05, -1.29, 1.7],
          ];
  for (const [y, z, width] of seams) {
    const seam = new THREE.PlaneGeometry(width, 0.014);
    seam.rotateX(-Math.PI / 2);
    seam.translate(0, y, z);
    parts.push(seam);
  }

  cached = mergeParts(parts);
  trimCache.set(variant, cached);
  return cached;
}

/* ---------------- Procedural US / Sunset State License Plate Texture ---------------- */

const PLATE_LETTERS = "ABCDEFGHJKLMNPRSTUVWXYZ";
const plateTextureCache = new Map<number, THREE.Texture>();

export function formatLicensePlateCode(seed: number): string {
  const s = Math.abs(Math.trunc(seed)) + 1;
  const d1 = (s * 7) % 10;
  const d2 = (s * 3 + 4) % 10;
  const l1 = PLATE_LETTERS[(s * 11) % PLATE_LETTERS.length];
  const l2 = PLATE_LETTERS[(s * 17 + 5) % PLATE_LETTERS.length];
  const l3 = PLATE_LETTERS[(s * 23 + 9) % PLATE_LETTERS.length];
  const d3 = (s * 13 + 2) % 10;
  const d4 = (s * 19 + 6) % 10;
  const d5 = (s * 29 + 1) % 10;
  return `${d1}${d2}${l1}${l2}${l3}${d3}${d4}${d5}`;
}

export function getLicensePlateTexture(seed = 1): THREE.Texture {
  const bucket = Math.abs(Math.trunc(seed)) % 24;
  const existing = plateTextureCache.get(bucket);
  if (existing) return existing;

  const code = formatLicensePlateCode(bucket + 40);
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const bg = ctx.createLinearGradient(0, 0, 0, 128);
      bg.addColorStop(0, "#f5f6f8");
      bg.addColorStop(0.5, "#ffffff");
      bg.addColorStop(1, "#dfe3ea");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 256, 128);

      ctx.strokeStyle = "#222832";
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, 248, 120);

      ctx.fillStyle = "#c83e37";
      ctx.font = "italic bold 20px Georgia, serif";
      ctx.textAlign = "center";
      ctx.fillText("Sunset State", 128, 31);

      ctx.fillStyle = "#1f5aa6";
      ctx.fillRect(18, 14, 28, 15);
      ctx.fillStyle = "#e09f24";
      ctx.fillRect(210, 14, 28, 15);

      ctx.fillStyle = "#172642";
      ctx.font = "bold 46px 'Arial Narrow', Impact, sans-serif";
      ctx.fillText(code, 128, 90);

      ctx.fillStyle = "#526079";
      ctx.font = "bold 12px sans-serif";
      ctx.fillText("SUNSET BOULEVARD", 128, 113);

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      plateTextureCache.set(bucket, tex);
      return tex;
    }
  }

  const fallback = new THREE.DataTexture(new Uint8Array([244, 246, 250, 255]), 1, 1, THREE.RGBAFormat);
  fallback.colorSpace = THREE.SRGBColorSpace;
  fallback.needsUpdate = true;
  plateTextureCache.set(bucket, fallback);
  return fallback;
}
