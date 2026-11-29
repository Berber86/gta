import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createLoftedGeometry, paintVertexColor } from "../hero/heroGeometry.ts";
import type { BodyPart, PedestrianDetail } from "./appearance.ts";
import type { BodyMetrics, Point3, WalkPose } from "./anatomy.ts";

/**
 * High-detail sculpted instanced crowd geometry & full-3D biomechanical matrix solver.
 *
 * Local pedestrian frame:
 *   +Y = up
 *   +Z = anatomical front (face, chest, knees, toes)
 *   -Z = anatomical back (ponytail, backpack, glutes, calves, heels)
 *   +X = right-side limb slot in anatomy.ts (`arms.right`, `legs.right`)
 *   -X = left-side limb slot in anatomy.ts (`arms.left`, `legs.left`)
 */

export type MeshKind =
  | "head"
  | "eyes"
  | "hairCrop"
  | "hairBob"
  | "hairPonytail"
  | "hat"
  | "sunglasses"
  | "skinLimb"
  | "leftHand"
  | "rightHand"
  | "torso"
  | "collar"
  | "coat"
  | "pelvis"
  | "clothLimb"
  | "cuff"
  | "belt"
  | "shoe"
  | "bagBackpack"
  | "bagTote"
  | "bagShoulder"
  | "watch"
  | "phone";

export const MESH_KIND_LIST: readonly MeshKind[] = [
  "head",
  "eyes",
  "hairCrop",
  "hairBob",
  "hairPonytail",
  "hat",
  "sunglasses",
  "skinLimb",
  "leftHand",
  "rightHand",
  "torso",
  "collar",
  "coat",
  "pelvis",
  "clothLimb",
  "cuff",
  "belt",
  "shoe",
  "bagBackpack",
  "bagTote",
  "bagShoulder",
  "watch",
  "phone",
];

const DEFAULT_MESH_KINDS: Record<BodyPart, MeshKind> = {
  pelvis: "pelvis",
  abdomen: "torso",
  chest: "torso",
  collar: "collar",
  belt: "belt",
  neck: "skinLimb",
  head: "head",
  eyes: "eyes",
  hair: "hairCrop",
  hat: "hat",
  sunglasses: "sunglasses",
  leftUpperArm: "clothLimb",
  leftForearm: "clothLimb",
  leftHand: "leftHand",
  rightUpperArm: "clothLimb",
  rightForearm: "clothLimb",
  rightHand: "rightHand",
  leftThigh: "clothLimb",
  leftShin: "clothLimb",
  leftSock: "cuff",
  leftFoot: "shoe",
  rightThigh: "clothLimb",
  rightShin: "clothLimb",
  rightSock: "cuff",
  rightFoot: "shoe",
  coat: "coat",
  leftSleeveCuff: "cuff",
  rightSleeveCuff: "cuff",
  watch: "watch",
  phone: "phone",
  bag: "bagShoulder",
};

export function meshKindFor(part: BodyPart): MeshKind {
  return DEFAULT_MESH_KINDS[part];
}

/**
 * Exact upper bound on how many instances one pedestrian can emit into a given
 * `MeshKind`, ensuring `InstancedMesh` buffers never overflow or drop limbs.
 */
export function maxSlotsPerPerson(kind: MeshKind): number {
  switch (kind) {
    case "clothLimb":
      return 8; // 2 upper arms + 2 forearms + 2 thighs + 2 shins
    case "skinLimb":
      return 5; // neck + 2 bare forearms + 2 bare calves
    case "cuff":
      return 4; // 2 sleeve cuffs + 2 crew socks
    case "torso":
    case "shoe":
      return 2; // chest + abdomen; left + right shoe
    default:
      return 1;
  }
}

export interface Appearance {
  hairStyle: "crop" | "bob" | "ponytail" | "bald";
  bag: "none" | "tote" | "backpack" | "shoulder";
  hasCoat: boolean;
  coatLength: number;
  parts: readonly BodyPart[];
  archetype?: "masculine" | "feminine";
  bareForearms?: boolean;
  bareCalves?: boolean;
  sleeveStyle?: "long" | "rolled" | "short";
  hatStyle?: "none" | "cap";
  sunglasses?: boolean;
  watch?: boolean;
  holdingPhone?: boolean;
  /** Optional subtle head-turn offset toward nearby player (radians). */
  lookYawOffset?: number;
}

/** Resolves the exact sculpted MeshKind for this pedestrian's outfit & anatomy. */
export function resolveMeshKind(part: BodyPart, appearance: Appearance): MeshKind {
  switch (part) {
    case "hair":
      if (appearance.hairStyle === "bob") return "hairBob";
      if (appearance.hairStyle === "ponytail") return "hairPonytail";
      return "hairCrop";
    case "bag":
      if (appearance.bag === "backpack") return "bagBackpack";
      if (appearance.bag === "tote") return "bagTote";
      return "bagShoulder";
    case "leftForearm":
    case "rightForearm":
      return appearance.bareForearms ? "skinLimb" : "clothLimb";
    case "leftShin":
    case "rightShin":
      return appearance.bareCalves ? "skinLimb" : "clothLimb";
    default:
      return DEFAULT_MESH_KINDS[part];
  }
}

function prepareMergeParts(parts: THREE.BufferGeometry[], withColor = false): THREE.BufferGeometry[] {
  return parts.map((src) => {
    const g = src.index ? src.toNonIndexed() : src.clone();
    const count = g.getAttribute("position").count;
    if (!g.getAttribute("uv")) {
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    if (!g.getAttribute("normal")) {
      g.computeVertexNormals();
    }
    if (withColor && !g.getAttribute("color")) {
      paintVertexColor(g, "#ffffff");
    }
    src.dispose();
    return g;
  });
}

function fixZeroNormals(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const norm = geometry.getAttribute("normal") as THREE.BufferAttribute;
  const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < norm.count; i++) {
    const len = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
    if (len < 1e-4) {
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      const pLen = Math.hypot(px, py, pz) || 1;
      norm.setXYZ(i, px / pLen, py / pLen, pz / pLen);
    }
  }
  norm.needsUpdate = true;
  return geometry;
}

/* ------------------------------------------- Sculpted Unit Geometry Builders */

function buildCrowdHeadGeometry(radial: number): THREE.BufferGeometry {
  const head = createLoftedGeometry(
    [
      { y: -1.00, rx: 0.22, rzFront: 0.26, rzBack: 0.22, oz: 0.08 }, // under-chin
      { y: -0.88, rx: 0.42, rzFront: 0.62, rzBack: 0.48, oz: 0.11, lobes: [{ frequency: 4, amplitude: 0.022 }] }, // chin & jaw tip
      { y: -0.62, rx: 0.62, rzFront: 0.76, rzBack: 0.70, oz: 0.05, lobes: [{ frequency: 4, amplitude: 0.028 }] }, // jawline
      { y: -0.50, rx: 0.66, rzFront: 0.79, rzBack: 0.75, oz: 0.04 }, // mentolabial chin crease
      { y: -0.43, rx: 0.68, rzFront: 0.83, rzBack: 0.78, oz: 0.03 }, // 3D lower lip ring
      { y: -0.38, rx: 0.69, rzFront: 0.82, rzBack: 0.80, oz: 0.03 }, // oral parting valley
      { y: -0.33, rx: 0.70, rzFront: 0.83, rzBack: 0.81, oz: 0.03 }, // 3D upper lip / Cupid's bow ring
      { y: -0.21, rx: 0.73, rzFront: 0.85, rzBack: 0.85, oz: 0.025 }, // philtrum / subnasale
      { y: -0.08, rx: 0.76, rzFront: 0.87, rzBack: 0.90, oz: 0.02 }, // cheekbones & 3D nose tip
      { y: 0.04, rx: 0.76, rzFront: 0.86, rzBack: 0.92, oz: 0.01 }, // mid nasal bridge
      { y: 0.16, rx: 0.75, rzFront: 0.85, rzBack: 0.93, oz: 0.0 }, // orbital eye sockets
      { y: 0.34, rx: 0.74, rzFront: 0.90, rzBack: 0.94, oz: 0.01 }, // 3D brow ridge
      { y: 0.64, rx: 0.72, rzFront: 0.86, rzBack: 0.91, oz: -0.01 }, // forehead
      { y: 0.90, rx: 0.58, rzFront: 0.69, rzBack: 0.74, oz: -0.03 }, // upper cranium
      { y: 1.08, rx: 0.25, rzFront: 0.30, rzBack: 0.32, oz: -0.03 }, // crown
    ],
    { radialSegments: Math.max(20, radial + 10), capEnd: true },
  );

  // Sculpt 3D nose (bridge, tip & alar wings), recessed eye sockets and 3D upper/lower lips!
  const pos = head.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    if (z > 0.2) {
      // 1. 3D Nose bridge, tip & nostril wings: y in [-0.20, +0.32], |x| < 0.22
      if (y > -0.20 && y < 0.32 && Math.abs(x) < 0.22) {
        const ny = (y - -0.08) / 0.38;
        const profile = ny < 0 ? Math.max(0, 1 + ny / 0.32) : Math.max(0, 1 - ny * 0.74);
        const across = Math.cos((Math.min(1, Math.abs(x) / 0.19) * Math.PI) / 2);
        z += 0.185 * profile * across * across;
        // Subtle lateral alar nostril flare near y = -0.11, |x| ~ 0.13
        const alarDist = Math.min(Math.hypot(x - 0.125, y + 0.105), Math.hypot(x + 0.125, y + 0.105));
        if (alarDist < 0.075) {
          z += 0.042 * Math.cos((alarDist / 0.075) * (Math.PI / 2));
        }
      }

      // 2. Orbital eye-socket hollowing around x = ±0.33, y = +0.16 so 3D eyeballs nestle naturally!
      if (y > 0.0 && y < 0.32) {
        const eyeDist = Math.min(
          Math.hypot(x - 0.33, (y - 0.16) * 1.25),
          Math.hypot(x + 0.33, (y - 0.16) * 1.25),
        );
        if (eyeDist < 0.21) {
          z -= 0.085 * Math.cos((eyeDist / 0.21) * (Math.PI / 2));
        }
      }

      // 3. 3D Sculpted Upper & Lower Lips with oral parting valley around y = -0.38, |x| < 0.24!
      if (y > -0.52 && y < -0.25 && Math.abs(x) < 0.24) {
        const acrossLip = Math.cos(((Math.abs(x) / 0.24) * Math.PI) / 2);
        const upperLip = Math.exp(-(((y - -0.335) / 0.045) ** 2)) * 0.042;
        const lowerLip = Math.exp(-(((y - -0.425) / 0.052) ** 2)) * 0.048;
        const oralPart = Math.exp(-(((y - -0.380) / 0.018) ** 2)) * 0.024;
        z += (upperLip + lowerLip - oralPart) * acrossLip;
      }
    }
    pos.setZ(i, z);
  }

  // Sculpted 3D helical ears on ±X (pinned to neutral skin swatch u=0.14, v=0.50)
  const parts: THREE.BufferGeometry[] = [head];
  for (const side of [-1, 1] as const) {
    const ear = createLoftedGeometry(
      [
        { y: -0.22, rx: 0.045, rzFront: 0.08, rzBack: 0.09 },
        { y: -0.06, rx: 0.068, rzFront: 0.13, rzBack: 0.15 },
        { y: 0.10, rx: 0.075, rzFront: 0.14, rzBack: 0.17 },
        { y: 0.22, rx: 0.052, rzFront: 0.10, rzBack: 0.12 },
      ],
      { radialSegments: 10, capStart: true, capEnd: true },
    );
    ear.rotateY(side * -0.28);
    ear.rotateZ(side * 0.09);
    ear.translate(side * 0.76, 0.02, -0.07);
    const earUv = ear.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < earUv.count; i++) earUv.setXY(i, 0.14, 0.50);
    parts.push(ear);
  }

  const merged = mergeGeometries(prepareMergeParts(parts), false)!;
  merged.computeVertexNormals();
  fixZeroNormals(merged);
  merged.computeBoundingSphere();
  return merged;
}

/** Paired 3D wet-cornea eyeballs nestled inside the orbital sockets with planar front UVs. */
function buildCrowdEyesGeometry(radial: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const r = 0.148;
  for (const side of [-1, 1] as const) {
    const cx = side * 0.33;
    const cy = 0.16;
    const cz = 0.735;
    const eye = createLoftedGeometry(
      [
        { y: -r * 0.92, rx: r * 0.38, rzFront: r * 0.38, rzBack: r * 0.38 },
        { y: -r * 0.55, rx: r * 0.84, rzFront: r * 0.84, rzBack: r * 0.84 },
        { y: 0, rx: r, rzFront: r * 1.04, rzBack: r * 0.96 }, // subtle anterior corneal dome!
        { y: r * 0.55, rx: r * 0.84, rzFront: r * 0.84, rzBack: r * 0.84 },
        { y: r * 0.92, rx: r * 0.38, rzFront: r * 0.38, rzBack: r * 0.38 },
      ],
      { radialSegments: Math.max(12, radial), capStart: true, capEnd: true },
    );
    const pos = eye.getAttribute("position") as THREE.BufferAttribute;
    const uv = eye.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const ly = pos.getY(i);
      // Planar +Z UV projection so the iris & limbal ring sit circular and distortion-free!
      const u = Math.min(0.98, Math.max(0.02, 0.5 + lx / (2 * r)));
      const v = Math.min(0.98, Math.max(0.02, 0.5 + ly / (2 * r)));
      uv.setXY(i, u, v);
      pos.setXYZ(i, lx + cx, ly + cy, pos.getZ(i) + cz);
    }
    parts.push(eye);
  }
  const merged = mergeGeometries(prepareMergeParts(parts), false)!;
  merged.computeVertexNormals();
  fixZeroNormals(merged);
  merged.computeBoundingSphere();
  return merged;
}

/** Sculpted short barbershop fade with temple taper & lifted front quiff. */
function buildHairCropGeometry(radial: number): THREE.BufferGeometry {
  return createLoftedGeometry(
    [
      { y: -0.22, rx: 0.68, rzFront: 0.48, rzBack: 0.90, oz: -0.04 }, // nape fade
      { y: 0.14, rx: 0.78, rzFront: 0.56, rzBack: 0.97, oz: -0.02 }, // temple fade (clears eyes!)
      { y: 0.54, rx: 0.78, rzFront: 0.78, rzBack: 0.98, oz: -0.01 }, // upper temple
      {
        y: 0.76,
        rx: 0.77,
        rzFront: 0.95,
        rzBack: 0.96,
        oz: 0.01,
        lobes: [{ frequency: 7, amplitude: 0.018 }],
      }, // sculpted front quiff & textured locks!
      { y: 1.02, rx: 0.63, rzFront: 0.76, rzBack: 0.80, oz: -0.02, lobes: [{ frequency: 6, amplitude: 0.015 }] },
      { y: 1.18, rx: 0.24, rzFront: 0.28, rzBack: 0.30, oz: -0.02 },
    ],
    { radialSegments: Math.max(16, radial + 4), capEnd: true },
  );
}

/** Sculpted chin-length wavy bob framing the jaw & cheekbones while keeping the face clear. */
function buildHairBobGeometry(radial: number): THREE.BufferGeometry {
  const bob = createLoftedGeometry(
    [
      {
        y: -0.78,
        rx: 0.84,
        rzFront: 0.44,
        rzBack: 0.96,
        oz: -0.08,
        lobes: [{ frequency: 8, amplitude: 0.032 }],
      }, // wavy chin-length tips
      {
        y: -0.36,
        rx: 0.88,
        rzFront: 0.50,
        rzBack: 1.02,
        oz: -0.06,
        lobes: [{ frequency: 8, phase: 0.3, amplitude: 0.028 }],
      }, // cheek-framing waves
      { y: 0.12, rx: 0.86, rzFront: 0.54, rzBack: 1.04, oz: -0.04, lobes: [{ frequency: 7, amplitude: 0.022 }] },
      { y: 0.58, rx: 0.83, rzFront: 0.82, rzBack: 1.02, oz: -0.02 }, // temple sweep
      { y: 0.86, rx: 0.76, rzFront: 0.92, rzBack: 0.96, oz: -0.01, ox: 0.03 }, // subtle natural side part!
      { y: 1.16, rx: 0.32, rzFront: 0.38, rzBack: 0.40, oz: -0.02 },
    ],
    { radialSegments: Math.max(18, radial + 6), capStart: true, capEnd: true },
  );
  return bob;
}

/** Sleek pulled-back crown + hair-tie + cascading S-curve 3D ponytail behind the head (-Z). */
function buildHairPonytailGeometry(radial: number): THREE.BufferGeometry {
  const crown = createLoftedGeometry(
    [
      { y: -0.18, rx: 0.68, rzFront: 0.46, rzBack: 0.92, oz: -0.05 },
      { y: 0.22, rx: 0.78, rzFront: 0.58, rzBack: 0.99, oz: -0.03 },
      { y: 0.68, rx: 0.77, rzFront: 0.90, rzBack: 0.98, oz: -0.02 },
      { y: 0.98, rx: 0.61, rzFront: 0.73, rzBack: 0.78, oz: -0.03 },
      { y: 1.15, rx: 0.24, rzFront: 0.28, rzBack: 0.30, oz: -0.03 },
    ],
    { radialSegments: Math.max(16, radial + 4), capEnd: true },
  );

  const tail = createLoftedGeometry(
    [
      { y: 0.34, rx: 0.16, rzFront: 0.16, rzBack: 0.16, oz: -0.96 }, // hair-tie root
      { y: 0.20, rx: 0.24, rzFront: 0.22, rzBack: 0.26, oz: -1.14, lobes: [{ frequency: 5, amplitude: 0.018 }] }, // high arch
      { y: -0.18, rx: 0.26, rzFront: 0.22, rzBack: 0.26, oz: -1.26, lobes: [{ frequency: 5, amplitude: 0.022 }] }, // mid cascade
      { y: -0.62, rx: 0.19, rzFront: 0.17, rzBack: 0.20, oz: -1.22, lobes: [{ frequency: 4, amplitude: 0.016 }] }, // wave return
      { y: -0.98, rx: 0.07, rzFront: 0.07, rzBack: 0.08, oz: -1.30 }, // tapered tip
    ],
    { radialSegments: 14, capStart: true, capEnd: true },
  );

  const merged = mergeGeometries(prepareMergeParts([crown, tail]), false)!;
  merged.computeVertexNormals();
  fixZeroNormals(merged);
  merged.computeBoundingSphere();
  return merged;
}

/** 6-panel street baseball cap with curved front visor (+Z). */
function buildStreetCapGeometry(radial: number): THREE.BufferGeometry {
  const crown = createLoftedGeometry(
    [
      { y: 0.36, rx: 0.79, rzFront: 0.92, rzBack: 0.97, oz: -0.01 },
      { y: 0.68, rx: 0.78, rzFront: 0.90, rzBack: 0.95, oz: -0.01 },
      { y: 0.98, rx: 0.64, rzFront: 0.75, rzBack: 0.79, oz: -0.02 },
      { y: 1.18, rx: 0.22, rzFront: 0.26, rzBack: 0.28, oz: -0.02 },
    ],
    { radialSegments: Math.max(16, radial + 4), capEnd: true },
  );

  // Curved front visor (+Z)
  const cols = 12;
  const rows = 6;
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const thick = 0.042;
  for (const layer of [0, 1] as const) {
    const dy = layer === 0 ? thick * 0.5 : -thick * 0.5;
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      const halfW = 0.64 * (1 - 0.24 * v * v);
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const across = (u - 0.5) * 2;
        const x = across * halfW;
        const arch = (1 - across * across) * 0.12;
        const y = 0.36 - v * 0.14 + arch + dy;
        const z = 0.86 + v * 0.64 - across * across * 0.10;
        verts.push(x, y, z);
        uvs.push(u, v);
      }
    }
  }
  const stride = (rows + 1) * (cols + 1);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = a + (cols + 1);
      const e = d + 1;
      // Here d - a moves along +Z, b - a moves along +X -> (d - a) x (b - a) = +Y (upward!)
      indices.push(a, d, b, b, d, e);
      const a2 = stride + a, b2 = stride + b, d2 = stride + d, e2 = stride + e;
      indices.push(a2, b2, d2, b2, e2, d2);
    }
  }
  const bill = new THREE.BufferGeometry();
  bill.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  bill.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  bill.setIndex(indices);
  bill.computeVertexNormals();

  const merged = mergeGeometries(prepareMergeParts([crown, bill]), false)!;
  merged.computeVertexNormals();
  fixZeroNormals(merged);
  merged.computeBoundingSphere();
  return merged;
}

/** 3D Wayfarer/Aviator sunglasses sitting on the nasal bridge with temple arms to the ears. */
function buildSunglassesGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const lens = new THREE.BoxGeometry(0.32, 0.21, 0.045);
    lens.rotateY(side * -0.14);
    lens.rotateX(0.08);
    lens.translate(side * 0.34, 0.17, 0.91);
    parts.push(lens);

    const temple = new THREE.BoxGeometry(0.032, 0.036, 0.92);
    temple.translate(side * 0.72, 0.19, 0.42);
    parts.push(temple);
  }
  const bridge = new THREE.BoxGeometry(0.14, 0.034, 0.04);
  bridge.translate(0, 0.22, 0.95);
  parts.push(bridge);

  const merged = mergeGeometries(prepareMergeParts(parts), false)!;
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Sculpted anatomical bare-skin limb (`y = 0` proximal -> `y = -1` distal) with
 * rounded ball-in-socket caps, posterior gastrocnemius/flexor fullness (-Z) and ankle/wrist taper.
 */
function buildSkinLimbGeometry(radial: number): THREE.BufferGeometry {
  return createLoftedGeometry(
    [
      { y: 0.12, rx: 0.88, rzFront: 0.88, rzBack: 0.88 }, // ball-in-socket joint overlap
      { y: 0.0, rx: 1.00, rzFront: 1.02, rzBack: 1.00 }, // proximal joint (knee / elbow / neck)
      { y: -0.28, rx: 1.05, rzFront: 0.94, rzBack: 1.24, oz: -0.08 }, // gastrocnemius calf / flexor belly!
      { y: -0.56, rx: 0.90, rzFront: 0.84, rzBack: 1.02, oz: -0.04 }, // mid-shaft muscle taper
      { y: -0.84, rx: 0.74, rzFront: 0.70, rzBack: 0.76 }, // Achilles / distal forearm taper
      { y: -1.00, rx: 0.70, rzFront: 0.66, rzBack: 0.70 }, // ankle / wrist
    ],
    { radialSegments: radial, capStart: true, capEnd: true },
  );
}

/**
 * Tailored sleeve / trouser / summer-short leg (`y = 0` proximal -> `y = -1` distal)
 * with rounded shoulder/hip cap, subtle fabric drape folds and stitched hem.
 */
function buildClothLimbGeometry(radial: number): THREE.BufferGeometry {
  return createLoftedGeometry(
    [
      { y: 0.14, rx: 0.90, rzFront: 0.90, rzBack: 0.92 }, // seamless shoulder / hip overlap
      { y: 0.0, rx: 1.02, rzFront: 1.02, rzBack: 1.06 },
      {
        y: -0.34,
        rx: 0.98,
        rzFront: 0.98,
        rzBack: 1.02,
        lobes: [{ frequency: 4, phase: 0.4, amplitude: 0.025 }],
      },
      {
        y: -0.72,
        rx: 0.88,
        rzFront: 0.88,
        rzBack: 0.90,
        lobes: [{ frequency: 5, phase: 0.9, amplitude: 0.028 }],
      },
      {
        y: -1.00,
        rx: 0.82,
        rzFront: 0.83,
        rzBack: 0.84,
        lobes: [{ frequency: 6, phase: 0.2, amplitude: 0.022 }],
      },
    ],
    { radialSegments: radial, capStart: true, capEnd: true },
  );
}

/**
 * Sculpted 5-finger 3D hand (`y = 0` at wrist -> `y = -1.0` at middle fingertip).
 * `side = -1` is left slot (-X), `side = +1` is right slot (+X); palm faces inward (-side * X)
 * and thumb points forward (+Z).
 */
function buildHandGeometry(side: -1 | 1): THREE.BufferGeometry {
  const palm = createLoftedGeometry(
    [
      { y: 0.06, rx: 0.15, rzFront: 0.22, rzBack: 0.21 },
      { y: -0.22, rx: 0.16, rzFront: 0.31, rzBack: 0.27, oz: 0.03 },
      { y: -0.52, rx: 0.14, rzFront: 0.30, rzBack: 0.28, oz: 0.02 },
    ],
    { radialSegments: 14, capStart: true, capEnd: true },
  );

  const thumb = createLoftedGeometry(
    [
      { y: 0, rx: 0.095, rzFront: 0.10, rzBack: 0.10 },
      { y: -0.20, rx: 0.082, rzFront: 0.085, rzBack: 0.085, ox: -side * 0.04, oz: 0.09 },
      { y: -0.38, rx: 0.068, rzFront: 0.070, rzBack: 0.070, ox: -side * 0.07, oz: 0.16 },
    ],
    { radialSegments: 8, capStart: true, capEnd: true },
  );
  thumb.translate(-side * 0.03, -0.17, 0.22);

  const parts: THREE.BufferGeometry[] = [palm, thumb];
  const fingers: ReadonlyArray<{ z: number; len: number; r: number }> = [
    { z: 0.21, len: 0.44, r: 0.062 }, // index
    { z: 0.07, len: 0.49, r: 0.065 }, // middle
    { z: -0.07, len: 0.45, r: 0.061 }, // ring
    { z: -0.20, len: 0.37, r: 0.054 }, // pinky
  ];
  for (const f of fingers) {
    const digit = createLoftedGeometry(
      [
        { y: 0, rx: f.r, rzFront: f.r, rzBack: f.r },
        { y: -f.len * 0.52, rx: f.r * 0.9, rzFront: f.r * 0.9, rzBack: f.r * 0.9, ox: -side * 0.05 },
        { y: -f.len, rx: f.r * 0.76, rzFront: f.r * 0.76, rzBack: f.r * 0.76, ox: -side * 0.13 },
      ],
      { radialSegments: 8, capStart: true, capEnd: true },
    );
    digit.translate(side * 0.015, -0.50, f.z);
    parts.push(digit);
  }

  const merged = mergeGeometries(prepareMergeParts(parts), false)!;
  merged.computeVertexNormals();
  fixZeroNormals(merged);
  merged.computeBoundingSphere();
  return merged;
}

/** Sculpted anatomical torso shell (`y = 0` top -> `y = -1` bottom) with pectoral fullness & V-taper. */
function buildTorsoGeometry(radial: number): THREE.BufferGeometry {
  return createLoftedGeometry(
    [
      { y: 0.06, rx: 0.72, rzFront: 0.74, rzBack: 0.72 },
      {
        y: -0.16,
        rx: 1.04,
        rzFront: 1.08,
        rzBack: 0.98,
        oz: 0.05,
        lobes: [{ frequency: 2, phase: Math.PI, amplitude: 0.035 }],
      }, // broad chest / bust & lats
      { y: -0.52, rx: 0.92, rzFront: 0.96, rzBack: 0.90, oz: 0.03 },
      { y: -0.82, rx: 0.84, rzFront: 0.88, rzBack: 0.84, oz: 0.01 },
      {
        y: -1.04,
        rx: 0.86,
        rzFront: 0.90,
        rzBack: 0.88,
        lobes: [{ frequency: 6, phase: 0.5, amplitude: 0.024 }],
      }, // natural tucked/draped hem folds
    ],
    { radialSegments: Math.max(16, radial + 4), capStart: true, capEnd: true },
  );
}

/** 3D tailored open V-neck shirt collar sitting around the base of the neck. */
function buildCollarGeometry(radial: number): THREE.BufferGeometry {
  const collar = createLoftedGeometry(
    [
      { y: 0.0, rx: 0.88, rzFront: 0.92, rzBack: 0.90 },
      { y: -0.55, rx: 1.02, rzFront: 1.06, rzBack: 1.00 },
      { y: -1.00, rx: 1.12, rzFront: 1.16, rzBack: 1.06 },
    ],
    { radialSegments: Math.max(14, radial) },
  );
  // Dip the centre-front (+Z) into a crisp V-collar point!
  const pos = collar.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (z > 0.3 && Math.abs(x) < 0.45) {
      const vDip = (1 - Math.abs(x) / 0.45) * 0.42;
      pos.setY(i, y - vDip * (1 + y));
    }
  }
  collar.computeVertexNormals();
  fixZeroNormals(collar);
  collar.computeBoundingSphere();
  return collar;
}

/** Open-front tailored coat / blazer / trench shell with lapel ridges & flared hem drape. */
function buildCoatGeometry(radial: number): THREE.BufferGeometry {
  return createLoftedGeometry(
    [
      { y: 0.0, rx: 1.02, rzFront: 1.04, rzBack: 1.02 },
      {
        y: -0.24,
        rx: 1.04,
        rzFront: 1.08,
        rzBack: 1.02,
        lobes: [{ frequency: 3, amplitude: 0.032 }],
      }, // lapel chest fullness
      { y: -0.54, rx: 0.94, rzFront: 0.98, rzBack: 0.96 }, // tailored waist suppression
      {
        y: -0.82,
        rx: 1.04,
        rzFront: 1.06,
        rzBack: 1.08,
        lobes: [{ frequency: 5, phase: 0.4, amplitude: 0.034 }],
      },
      {
        y: -1.00,
        rx: 1.10,
        rzFront: 1.10,
        rzBack: 1.14,
        lobes: [{ frequency: 7, phase: 0.9, amplitude: 0.042 }],
      }, // flared coat hem folds
    ],
    { radialSegments: Math.max(18, radial + 4), capStart: true, capEnd: false },
  );
}

/** Anatomically contoured pelvis & glute seat block (`rzBack > rzFront`). */
function buildPelvisGeometry(radial: number): THREE.BufferGeometry {
  return createLoftedGeometry(
    [
      { y: 0.10, rx: 0.94, rzFront: 0.88, rzBack: 0.96 },
      { y: -0.22, rx: 1.00, rzFront: 0.94, rzBack: 1.10, oz: -0.04 },
      { y: -0.64, rx: 1.03, rzFront: 0.95, rzBack: 1.16, oz: -0.06 }, // sculpted glute contour (-Z)
      { y: -1.00, rx: 0.96, rzFront: 0.90, rzBack: 1.04, oz: -0.04 },
    ],
    { radialSegments: Math.max(16, radial + 2), capStart: true, capEnd: true },
  );
}

/** Folded 3D sleeve cuff / ribbed crew-sock band. */
function buildCuffGeometry(radial: number): THREE.BufferGeometry {
  return createLoftedGeometry(
    [
      { y: 0.0, rx: 1.02, rzFront: 1.02, rzBack: 1.02, lobes: [{ frequency: 10, amplitude: 0.02 }] },
      { y: -0.50, rx: 1.06, rzFront: 1.06, rzBack: 1.06 },
      { y: -1.00, rx: 1.00, rzFront: 1.00, rzBack: 1.00, lobes: [{ frequency: 10, amplitude: 0.02 }] },
    ],
    { radialSegments: radial, capStart: true, capEnd: true },
  );
}

/** 3D leather waist belt + raised brushed-silver front buckle. */
function buildBeltGeometry(radial: number): THREE.BufferGeometry {
  const strap = paintVertexColor(
    createLoftedGeometry(
      [
        { y: 0.0, rx: 1.01, rzFront: 0.96, rzBack: 1.04, oz: -0.02 },
        { y: -1.0, rx: 1.01, rzFront: 0.96, rzBack: 1.04, oz: -0.02 },
      ],
      { radialSegments: Math.max(16, radial) },
    ),
    "#241d19",
  );
  const buckle = paintVertexColor(new THREE.BoxGeometry(0.28, 1.18, 0.12), "#dce2e8");
  buckle.translate(0, -0.50, 0.96);

  const merged = mergeGeometries(prepareMergeParts([strap, buckle], true), false)!;
  merged.computeVertexNormals();
  fixZeroNormals(merged);
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Multi-zone sculpted 3D court sneaker / oxford (`ankle` at (0,0,0), tread bottom at y = -1.0,
 * heel at z = -0.32, rounded toe box at z = +0.68). Vertex-shaded so the cushioned midsole & laces
 * contrast crisply against every pedestrian's shoe upper colour!
 */
function buildShoeGeometry(radial: number): THREE.BufferGeometry {
  const cols = Math.max(14, radial) + 1;
  const segs = cols - 1;
  const makeShell = (
    stations: ReadonlyArray<{ z: number; halfW: number; yBottom: number; yTop: number }>,
    hex: string,
  ): THREE.BufferGeometry => {
    const rings = stations.length;
    const positions = new Float32Array(rings * cols * 3);
    const uvs = new Float32Array(rings * cols * 2);
    const indices: number[] = [];
    let p = 0;
    let u = 0;
    for (let r = 0; r < rings; r++) {
      const st = stations[r];
      const midY = (st.yBottom + st.yTop) * 0.5;
      const halfH = Math.max(0.01, (st.yTop - st.yBottom) * 0.5);
      for (let c = 0; c <= segs; c++) {
        const uu = c / segs;
        const a = uu * Math.PI * 2;
        const sinA = Math.sin(a);
        const cosA = Math.cos(a);
        const yProfile = cosA >= 0 ? Math.pow(cosA, 0.78) : -Math.pow(-cosA, 0.42);
        positions[p++] = sinA * st.halfW;
        positions[p++] = midY + yProfile * halfH;
        positions[p++] = st.z;
        uvs[u++] = uu;
        uvs[u++] = r / Math.max(1, rings - 1);
      }
    }
    for (let r = 0; r < rings - 1; r++) {
      for (let c = 0; c < segs; c++) {
        const a = r * cols + c;
        const b = a + 1;
        const d = (r + 1) * cols + c;
        const e = d + 1;
        // Outward normal: (d - a) is +Z, (b - a) at top is +X -> (d - a) x (b - a) = +Y
        indices.push(a, d, b, b, d, e);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    return paintVertexColor(g, hex);
  };

  const outsole = makeShell(
    [
      { z: -0.32, halfW: 0.14, yBottom: -1.00, yTop: -0.82 },
      { z: -0.26, halfW: 0.42, yBottom: -1.00, yTop: -0.80 },
      { z: 0.04, halfW: 0.40, yBottom: -1.00, yTop: -0.80 },
      { z: 0.36, halfW: 0.48, yBottom: -1.00, yTop: -0.80 },
      { z: 0.60, halfW: 0.40, yBottom: -0.98, yTop: -0.78 },
      { z: 0.68, halfW: 0.15, yBottom: -0.92, yTop: -0.75 },
    ],
    "#3a3d42",
  );

  const midsole = makeShell(
    [
      { z: -0.32, halfW: 0.15, yBottom: -0.82, yTop: -0.56 },
      { z: -0.25, halfW: 0.44, yBottom: -0.82, yTop: -0.54 },
      { z: 0.06, halfW: 0.42, yBottom: -0.82, yTop: -0.56 },
      { z: 0.37, halfW: 0.50, yBottom: -0.82, yTop: -0.58 },
      { z: 0.61, halfW: 0.42, yBottom: -0.80, yTop: -0.58 },
      { z: 0.69, halfW: 0.16, yBottom: -0.77, yTop: -0.60 },
    ],
    "#ffffff",
  );

  const upper = makeShell(
    [
      { z: -0.30, halfW: 0.14, yBottom: -0.57, yTop: -0.05 },
      { z: -0.21, halfW: 0.42, yBottom: -0.57, yTop: 0.14 }, // padded heel collar
      { z: 0.06, halfW: 0.43, yBottom: -0.58, yTop: 0.10 }, // instep collar
      { z: 0.34, halfW: 0.47, yBottom: -0.59, yTop: -0.10 }, // vamp
      { z: 0.58, halfW: 0.40, yBottom: -0.59, yTop: -0.24 }, // rounded toe box
      { z: 0.67, halfW: 0.15, yBottom: -0.61, yTop: -0.40 },
    ],
    "#d8d8d8",
  );

  const parts: THREE.BufferGeometry[] = [outsole, midsole, upper];
  for (let i = 0; i < 3; i++) {
    const t = i / 2;
    const lace = paintVertexColor(new THREE.BoxGeometry(0.46 - t * 0.05, 0.06, 0.05), "#ffffff");
    lace.rotateX(0.32);
    lace.translate(0, 0.04 - t * 0.18, 0.14 + t * 0.20);
    parts.push(lace);
  }

  const merged = mergeGeometries(prepareMergeParts(parts, true), false)!;
  merged.computeVertexNormals();
  fixZeroNormals(merged);
  merged.computeBoundingSphere();
  return merged;
}

/** Contoured daypack with front zip pocket and twin 3D shoulder straps. */
function buildBackpackGeometry(): THREE.BufferGeometry {
  const pack = createLoftedGeometry(
    [
      { y: -0.50, rx: 0.42, rzFront: 0.18, rzBack: 0.34 },
      { y: -0.18, rx: 0.50, rzFront: 0.20, rzBack: 0.42 },
      { y: 0.24, rx: 0.47, rzFront: 0.20, rzBack: 0.38 },
      { y: 0.50, rx: 0.34, rzFront: 0.16, rzBack: 0.26 },
    ],
    { radialSegments: 16, capStart: true, capEnd: true },
  );

  const pouch = new THREE.BoxGeometry(0.68, 0.44, 0.18);
  pouch.translate(0, -0.18, -0.40);

  const parts: THREE.BufferGeometry[] = [pack, pouch];
  for (const side of [-1, 1] as const) {
    const strap = new THREE.BoxGeometry(0.11, 0.88, 0.52);
    strap.translate(side * 0.34, 0.04, 0.34);
    parts.push(strap);
  }

  const merged = mergeGeometries(prepareMergeParts(parts), false)!;
  merged.computeVertexNormals();
  fixZeroNormals(merged);
  merged.computeBoundingSphere();
  return merged;
}

/** Structured tapered shopper tote with twin arched 3D handles rising from the top rim. */
function buildToteGeometry(): THREE.BufferGeometry {
  const bag = createLoftedGeometry(
    [
      { y: -1.00, rx: 0.22, rzFront: 0.44, rzBack: 0.44 },
      { y: -0.52, rx: 0.26, rzFront: 0.52, rzBack: 0.52 },
      { y: -0.18, rx: 0.24, rzFront: 0.56, rzBack: 0.56 },
    ],
    { radialSegments: 14, capStart: true, capEnd: true },
  );

  const parts: THREE.BufferGeometry[] = [bag];
  for (const side of [-1, 1] as const) {
    const handle = new THREE.TorusGeometry(0.20, 0.028, 6, 14, Math.PI);
    handle.rotateY(Math.PI / 2);
    handle.translate(side * 0.14, -0.18, 0);
    parts.push(handle);
  }

  const merged = mergeGeometries(prepareMergeParts(parts), false)!;
  merged.computeVertexNormals();
  fixZeroNormals(merged);
  merged.computeBoundingSphere();
  return merged;
}

/** Contoured saddle/messenger hip bag + diagonal crossbody strap. */
function buildShoulderBagGeometry(): THREE.BufferGeometry {
  const body = createLoftedGeometry(
    [
      { y: -0.46, rx: 0.26, rzFront: 0.48, rzBack: 0.48 },
      { y: 0.0, rx: 0.32, rzFront: 0.54, rzBack: 0.54 },
      { y: 0.42, rx: 0.26, rzFront: 0.46, rzBack: 0.46 },
    ],
    { radialSegments: 14, capStart: true, capEnd: true },
  );

  const flap = new THREE.BoxGeometry(0.66, 0.38, 1.02);
  flap.translate(0.03, 0.18, 0);

  const merged = mergeGeometries(prepareMergeParts([body, flap]), false)!;
  merged.computeVertexNormals();
  fixZeroNormals(merged);
  merged.computeBoundingSphere();
  return merged;
}

/** 3D Wristwatch (strap + silver bezel + dark dial via vertex colours). */
function buildWatchGeometry(): THREE.BufferGeometry {
  const strap = paintVertexColor(
    createLoftedGeometry(
      [
        { y: 0.45, rx: 1.06, rzFront: 0.88, rzBack: 0.90 },
        { y: -0.45, rx: 1.04, rzFront: 0.86, rzBack: 0.88 },
      ],
      { radialSegments: 16 },
    ),
    "#202328",
  );
  const bezel = paintVertexColor(new THREE.CylinderGeometry(0.68, 0.72, 0.32, 14), "#d6dde4");
  bezel.rotateZ(Math.PI / 2);
  bezel.translate(-1.02, 0, 0.05);

  const dial = paintVertexColor(new THREE.CylinderGeometry(0.52, 0.52, 0.35, 14), "#142030");
  dial.rotateZ(Math.PI / 2);
  dial.translate(-1.04, 0, 0.05);

  const merged = mergeGeometries(prepareMergeParts([strap, bezel, dial], true), false)!;
  merged.computeVertexNormals();
  fixZeroNormals(merged);
  merged.computeBoundingSphere();
  return merged;
}

/** Sleek 3D smartphone with dark chassis and softly illuminated display face. */
function buildPhoneGeometry(): THREE.BufferGeometry {
  const chassis = paintVertexColor(new THREE.BoxGeometry(0.74, 1.48, 0.09), "#1f242c");
  const screen = paintVertexColor(new THREE.BoxGeometry(0.66, 1.36, 0.02), "#d6ebff");
  screen.translate(0, 0, -0.048);
  const merged = mergeGeometries(prepareMergeParts([chassis, screen], true), false)!;
  merged.computeVertexNormals();
  fixZeroNormals(merged);
  merged.computeBoundingSphere();
  return merged;
}

/** Sculpted unit geometry per MeshKind; instances scale it smoothly to each pedestrian's anthropometry. */
export function createPartGeometry(kind: MeshKind, detail: PedestrianDetail): THREE.BufferGeometry {
  const segments = Math.max(8, detail.segments);
  switch (kind) {
    case "head":
      return buildCrowdHeadGeometry(segments);
    case "eyes":
      return buildCrowdEyesGeometry(segments);
    case "hairCrop":
      return buildHairCropGeometry(segments);
    case "hairBob":
      return buildHairBobGeometry(segments);
    case "hairPonytail":
      return buildHairPonytailGeometry(segments);
    case "hat":
      return buildStreetCapGeometry(segments);
    case "sunglasses":
      return buildSunglassesGeometry();
    case "skinLimb":
      return buildSkinLimbGeometry(segments);
    case "leftHand":
      return buildHandGeometry(-1);
    case "rightHand":
      return buildHandGeometry(1);
    case "torso":
      return buildTorsoGeometry(segments);
    case "collar":
      return buildCollarGeometry(segments);
    case "coat":
      return buildCoatGeometry(segments);
    case "pelvis":
      return buildPelvisGeometry(segments);
    case "clothLimb":
      return buildClothLimbGeometry(segments);
    case "cuff":
      return buildCuffGeometry(segments);
    case "belt":
      return buildBeltGeometry(segments);
    case "shoe":
      return buildShoeGeometry(segments);
    case "bagBackpack":
      return buildBackpackGeometry();
    case "bagTote":
      return buildToteGeometry();
    case "bagShoulder":
      return buildShoulderBagGeometry();
    case "watch":
      return buildWatchGeometry();
    case "phone":
      return buildPhoneGeometry();
  }
}

/* ------------------------------------ Full-3D Biomechanical Matrix Solver */

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _xAxis = new THREE.Vector3();
const _yAxis = new THREE.Vector3();
const _zAxis = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _centre = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _basis = new THREE.Matrix4();
const _local = new THREE.Matrix4();
const _world = new THREE.Matrix4();
const _euler = new THREE.Euler();

/**
 * Places a descending sculpted segment (`y = 0` at `from`, `y = -1` at `to`)
 * with local +Z locked toward `forwardHint` and independent `(rx, length, rz)` scaling.
 */
function orientedSegment(
  from: Point3,
  to: Point3,
  rx: number,
  rz: number,
  forwardHint: THREE.Vector3,
): THREE.Matrix4 {
  _a.set(from.x, from.y, from.z);
  _b.set(to.x, to.y, to.z);
  _yAxis.subVectors(_a, _b);
  const length = _yAxis.length();
  if (length < 1e-4) {
    _quat.identity();
    _scale.set(rx, 1e-3, rz);
    return _local.compose(_a, _quat, _scale);
  }
  _yAxis.multiplyScalar(1 / length);

  _xAxis.crossVectors(_yAxis, forwardHint);
  if (_xAxis.lengthSq() < 1e-6) {
    _xAxis.set(1, 0, 0);
  } else {
    _xAxis.normalize();
  }
  _zAxis.crossVectors(_xAxis, _yAxis).normalize();

  _basis.makeBasis(_xAxis, _yAxis, _zAxis);
  _quat.setFromRotationMatrix(_basis);
  _scale.set(rx, length, rz);
  return _local.compose(_a, _quat, _scale);
}

function composedEuler(
  at: Point3,
  sx: number,
  sy: number,
  sz: number,
  pitch: number,
  yaw: number,
  roll = 0,
): THREE.Matrix4 {
  _centre.set(at.x, at.y, at.z);
  _euler.set(pitch, yaw, roll, "YXZ");
  _quat.setFromEuler(_euler);
  _scale.set(sx, sy, sz);
  return _local.compose(_centre, _quat, _scale);
}

const partSets = new WeakMap<readonly BodyPart[], Set<BodyPart>>();
function partSet(parts: readonly BodyPart[]): Set<BodyPart> {
  let set = partSets.get(parts);
  if (!set) {
    set = new Set(parts);
    partSets.set(parts, set);
  }
  return set;
}

/** True when this pedestrian actually wears the given part on the active quality tier. */
export function wearsPart(appearance: Appearance, part: BodyPart, enabled: Set<BodyPart>): boolean {
  if (!enabled.has(part)) return false;
  switch (part) {
    case "bag":
      return appearance.bag !== "none";
    case "coat":
      return appearance.hasCoat;
    case "hair":
      return appearance.hairStyle !== "bald";
    case "hat":
      return appearance.hatStyle === "cap" && appearance.hairStyle !== "ponytail";
    case "sunglasses":
      return Boolean(appearance.sunglasses);
    case "watch":
      return Boolean(appearance.watch);
    case "phone":
      return Boolean(appearance.holdingPhone);
    case "leftSleeveCuff":
    case "rightSleeveCuff":
      return !appearance.hasCoat && appearance.sleeveStyle === "rolled";
    case "leftSock":
    case "rightSock":
      return Boolean(appearance.bareCalves);
    case "belt":
      return !appearance.hasCoat || appearance.coatLength < 0.32;
    default:
      return true;
  }
}

/** Writes every articulated world matrix for one pedestrian without heap allocations in the hot loop. */
export function pedestrianMatrices(
  pose: WalkPose,
  metrics: BodyMetrics,
  appearance: Appearance,
  personMatrix: THREE.Matrix4,
  write: (part: BodyPart, matrix: THREE.Matrix4) => void,
): void {
  const { spine, arms, legs } = pose;
  _world.copy(personMatrix);
  const result = new THREE.Matrix4();
  const enabled = partSet(appearance.parts);
  const emit = (part: BodyPart, matrix: THREE.Matrix4) => {
    if (!wearsPart(appearance, part, enabled)) return;
    write(part, result.multiplyMatrices(_world, matrix));
  };

  const feminine = appearance.archetype === "feminine";
  const fit = 1;
  const shoulderScale = feminine ? 0.89 : 1.04;
  const waistScale = feminine ? 0.84 : 0.96;
  const hipScale = feminine ? 1.06 : 0.96;

  // Real 3D biomechanical counter-rotation: shoulders twist against pelvis!
  const chestYaw = pose.twist * 0.52;
  const pelvisYaw = -pose.twist * 0.34;
  const pelvisRoll = pose.roll * (feminine ? 1.32 : 1.12);
  const cosC = Math.cos(chestYaw);
  const sinC = Math.sin(chestYaw);
  const cosP = Math.cos(pelvisYaw);
  const sinP = Math.sin(pelvisYaw);

  // 1. Contoured Pelvis & Waist Belt
  const pelvisTop = { x: spine.waist.x, y: spine.waist.y - 0.01, z: spine.waist.z };
  const pelvisBot = { x: pose.hip.x, y: pose.hip.y - metrics.thigh * 0.16, z: pose.hip.z };
  _fwd.set(sinP, 0, cosP);
  const hipRx = spine.hipWidth * hipScale * fit;
  const hipRz = spine.hipDepth * (feminine ? 1.08 : 1.0);
  emit("pelvis", orientedSegment(pelvisTop, pelvisBot, hipRx, hipRz, _fwd));

  const beltBot = { x: spine.waist.x, y: spine.waist.y - 0.038, z: spine.waist.z };
  emit("belt", orientedSegment(pelvisTop, beltBot, hipRx * 0.97, hipRz * 0.97, _fwd));

  // 2. Sculpted Abdomen, Chest & 3D Shirt Collar
  const midYaw = (pelvisYaw + chestYaw) * 0.5;
  _fwd.set(Math.sin(midYaw), 0, Math.cos(midYaw));
  emit(
    "abdomen",
    orientedSegment(
      spine.chest,
      spine.waist,
      spine.waistWidth * waistScale,
      spine.waistDepth * 0.98,
      _fwd,
    ),
  );

  _fwd.set(sinC, 0, cosC);
  const collarTop = {
    x: spine.neck.x,
    y: spine.chest.y + (spine.neck.y - spine.chest.y) * 0.55,
    z: spine.chest.z + (spine.neck.z - spine.chest.z) * 0.55,
  };
  emit(
    "chest",
    orientedSegment(
      collarTop,
      spine.waist,
      spine.chestWidth * shoulderScale * 1.04,
      spine.chestDepth * (feminine ? 1.08 : 1.04),
      _fwd,
    ),
  );

  const collarBot = {
    x: spine.chest.x,
    y: spine.chest.y - 0.035,
    z: spine.chest.z,
  };
  emit(
    "collar",
    orientedSegment(
      collarTop,
      collarBot,
      spine.headRadius * 0.62,
      spine.headRadius * 0.64,
      _fwd,
    ),
  );

  // 3. Neck, Sculpted Head, 3D Wet-Cornea Eyes, Hairstyles, Cap & Sunglasses
  emit(
    "neck",
    orientedSegment(
      spine.head,
      spine.chest,
      spine.headRadius * (feminine ? 0.34 : 0.39),
      spine.headRadius * (feminine ? 0.35 : 0.40),
      _fwd,
    ),
  );

  const phonePitch = appearance.holdingPhone ? 0.30 : 0;
  const totalHeadPitch = pose.headPitch + pose.lean * 0.20 + phonePitch;
  const totalHeadYaw = pose.headYaw + (appearance.lookYawOffset ?? 0);
  const headR = spine.headRadius;
  const headMat = composedEuler(
    spine.head,
    headR * (feminine ? 0.95 : 1.0),
    headR,
    headR,
    totalHeadPitch,
    totalHeadYaw,
    0,
  );
  emit("head", headMat);
  emit("eyes", headMat);
  if (appearance.hairStyle !== "bald") {
    emit("hair", headMat);
  }
  emit("hat", headMat);
  emit("sunglasses", headMat);

  // 4. Sculpted Muscular/Graceful Arms, 5-Finger Hands, Rolled Cuffs, Watch & Smartphone
  const shortSleeves = !appearance.hasCoat && appearance.sleeveStyle === "short";
  for (const side of [-1, 1] as const) {
    const srcArm = side === -1 ? arms.left : arms.right;
    const prefix = side === -1 ? "left" : "right";
    const sxLocal = side * spine.chestWidth * shoulderScale * 0.92;

    const shoulder: Point3 = {
      x: spine.chest.x + sxLocal * cosC,
      y: srcArm.shoulder.y,
      z: spine.chest.z - sxLocal * sinC,
    };

    // Natural carrying angle so arms clear the lats & hips cleanly
    const abduct = side * 0.028;
    const armSwingZ = srcArm.elbow.z - srcArm.shoulder.z;
    const wristSwingZ = srcArm.hand.z - srcArm.shoulder.z;

    let elbow: Point3 = {
      x: shoulder.x + abduct * cosC + armSwingZ * sinC,
      y: srcArm.elbow.y,
      z: shoulder.z - abduct * sinC + armSwingZ * cosC,
    };
    let wrist: Point3 = {
      x: shoulder.x + abduct * 1.6 * cosC + wristSwingZ * sinC,
      y: srcArm.hand.y,
      z: shoulder.z - abduct * 1.6 * sinC + wristSwingZ * cosC,
    };

    // Right-hand smartphone reading pose while waiting on the pavement!
    const holdingPhoneHere = Boolean(appearance.holdingPhone) && side === 1;
    if (holdingPhoneHere) {
      elbow = {
        x: shoulder.x + 0.02 * cosC + 0.08 * sinC,
        y: shoulder.y - metrics.upperArm * 0.86,
        z: shoulder.z - 0.02 * sinC + 0.08 * cosC,
      };
      wrist = {
        x: shoulder.x - 0.07 * cosC + 0.25 * sinC,
        y: shoulder.y - metrics.upperArm * 0.56,
        z: shoulder.z + 0.07 * sinC + 0.25 * cosC,
      };
    }

    _fwd.set(sinC, 0, cosC);
    const upperR = metrics.upperArm * (feminine ? 0.132 : 0.152) * metrics.build;
    if (shortSleeves) {
      // Short tee sleeve caps the deltoid & upper bicep, then bare skin continues to the elbow!
      const sleeveHem: Point3 = {
        x: shoulder.x + (elbow.x - shoulder.x) * 0.52,
        y: shoulder.y + (elbow.y - shoulder.y) * 0.52,
        z: shoulder.z + (elbow.z - shoulder.z) * 0.52,
      };
      emit(`${prefix}UpperArm` as BodyPart, orientedSegment(shoulder, sleeveHem, upperR * 1.08, upperR * 1.08, _fwd));
      // Extend bare forearm from mid-bicep down to wrist seamlessly!
      const pronateYaw = chestYaw - side * 0.48;
      _fwd.set(Math.sin(pronateYaw), 0, Math.cos(pronateYaw));
      const foreR = metrics.forearm * (feminine ? 0.122 : 0.142) * metrics.build;
      emit(`${prefix}Forearm` as BodyPart, orientedSegment(sleeveHem, wrist, foreR * 1.06, foreR * 1.04, _fwd));
    } else {
      emit(`${prefix}UpperArm` as BodyPart, orientedSegment(shoulder, elbow, upperR, upperR, _fwd));
      const pronateYaw = holdingPhoneHere ? chestYaw - 1.15 : chestYaw - side * 0.48;
      _fwd.set(Math.sin(pronateYaw), 0, Math.cos(pronateYaw));
      const foreR = metrics.forearm * (feminine ? 0.122 : 0.142) * metrics.build;
      emit(`${prefix}Forearm` as BodyPart, orientedSegment(elbow, wrist, foreR, foreR * 0.96, _fwd));
    }

    // Rolled-up 3D sleeve cuff near the upper forearm
    const cuffEnd: Point3 = {
      x: elbow.x + (wrist.x - elbow.x) * 0.34,
      y: elbow.y + (wrist.y - elbow.y) * 0.34,
      z: elbow.z + (wrist.z - elbow.z) * 0.34,
    };
    const cuffR = metrics.forearm * 0.155 * metrics.build;
    emit(`${prefix}SleeveCuff` as BodyPart, orientedSegment(elbow, cuffEnd, cuffR, cuffR, _fwd));

    // Left-wrist 3D watch (`side === -1`)
    if (side === -1 && appearance.watch) {
      const watchPos: Point3 = {
        x: elbow.x + (wrist.x - elbow.x) * 0.88,
        y: elbow.y + (wrist.y - elbow.y) * 0.88,
        z: elbow.z + (wrist.z - elbow.z) * 0.88,
      };
      const wScale = metrics.forearm * 0.105 * metrics.build;
      emit("watch", composedEuler(watchPos, wScale, wScale, wScale, 0, chestYaw - side * 0.48, 0));
    }

    // Sculpted 5-finger hand continuing the forearm vector
    const handDx = wrist.x - elbow.x;
    const handDy = wrist.y - elbow.y;
    const handDz = wrist.z - elbow.z;
    const fLen = Math.hypot(handDx, handDy, handDz) || 1;
    const hLen = metrics.handLength * 1.95;
    const handTip: Point3 = {
      x: wrist.x + (handDx / fLen) * hLen,
      y: wrist.y + (handDy / fLen) * hLen,
      z: wrist.z + (handDz / fLen) * hLen,
    };
    const handPronate = holdingPhoneHere ? chestYaw - 1.25 : chestYaw - side * 0.48;
    _fwd.set(Math.sin(handPronate), 0, Math.cos(handPronate));
    emit(`${prefix}Hand` as BodyPart, orientedSegment(wrist, handTip, hLen, hLen, _fwd));

    // Held 3D smartphone tilted toward the pedestrian's eyes!
    if (holdingPhoneHere) {
      const phonePos: Point3 = {
        x: wrist.x - 0.02 * cosC + 0.04 * sinC,
        y: wrist.y + 0.03,
        z: wrist.z + 0.02 * sinC + 0.04 * cosC,
      };
      emit("phone", composedEuler(phonePos, 0.095, 0.095, 0.095, -0.52, chestYaw, 0));
    }

    // 5. Sculpted Thighs, Calves / Trousers, Crew Socks & Multi-Part 3D Shoes
    const leg = side === -1 ? legs.left : legs.right;
    const hxLocal = side * spine.hipWidth * hipScale * 0.52;
    const hip: Point3 = {
      x: pose.hip.x + hxLocal * cosP,
      y: pose.hip.y + side * pelvisRoll * spine.hipWidth * 0.5,
      z: pose.hip.z - hxLocal * sinP,
    };
    const knee: Point3 = { x: pose.hip.x + hxLocal * 0.98, y: leg.knee.y, z: leg.knee.z };
    const ankle: Point3 = { x: pose.hip.x + hxLocal, y: leg.ankle.y, z: leg.ankle.z };

    // Natural ~4 degree outward foot/leg turnout
    const legYaw = pelvisYaw * 0.35 + side * 0.068;
    _fwd.set(Math.sin(legYaw), 0, Math.cos(legYaw));

    const thighR = metrics.thigh * (feminine ? 0.168 : 0.175) * metrics.build;
    if (appearance.bareCalves) {
      // Tailored knee-length shorts hem stops just above the kneecap!
      const shortsHem: Point3 = {
        x: hip.x + (knee.x - hip.x) * 0.88,
        y: hip.y + (knee.y - hip.y) * 0.88,
        z: hip.z + (knee.z - hip.z) * 0.88,
      };
      emit(`${prefix}Thigh` as BodyPart, orientedSegment(hip, shortsHem, thighR * 1.06, thighR * 1.06, _fwd));
    } else {
      emit(`${prefix}Thigh` as BodyPart, orientedSegment(hip, knee, thighR, thighR * 1.02, _fwd));
    }

    const shinR = metrics.shin * (appearance.bareCalves ? 0.125 : 0.142) * metrics.build;
    emit(`${prefix}Shin` as BodyPart, orientedSegment(knee, ankle, shinR, shinR, _fwd));

    if (appearance.bareCalves) {
      const sockTop: Point3 = {
        x: knee.x + (ankle.x - knee.x) * 0.78,
        y: knee.y + (ankle.y - knee.y) * 0.78,
        z: knee.z + (ankle.z - knee.z) * 0.78,
      };
      emit(`${prefix}Sock` as BodyPart, orientedSegment(sockTop, ankle, shinR * 0.78, shinR * 0.80, _fwd));
    }

    // Multi-zone 3D shoe pivoting around the ankle without burying heel or toe into pavement!
    const pitch = leg.footPitch;
    const shoeLen = metrics.footLength * 1.88;
    const shoeW = metrics.footLength * 0.62;
    const shoeH = metrics.ankleHeight;
    const soleLift = pitch > 0
      ? Math.sin(pitch) * shoeLen * 0.42
      : Math.sin(-pitch) * shoeLen * 0.22;
    emit(
      `${prefix}Foot` as BodyPart,
      composedEuler(
        { x: ankle.x, y: ankle.y + soleLift * 0.45, z: ankle.z },
        shoeW,
        shoeH,
        shoeLen,
        pitch,
        legYaw,
        0,
      ),
    );
  }

  // 6. Tailored Open-Front Coat / Blazer / Trench
  if (appearance.hasCoat) {
    const reach = Math.max(0.25, Math.min(1, appearance.coatLength));
    const hemY = pose.hip.y - metrics.thigh * (0.12 + reach * 0.52);
    _fwd.set(sinC, 0, cosC);
    emit(
      "coat",
      orientedSegment(
        { x: spine.chest.x, y: spine.chest.y + 0.015, z: spine.chest.z },
        { x: pose.hip.x, y: hemY, z: pose.hip.z },
        spine.chestWidth * shoulderScale * 1.07,
        spine.chestDepth * 1.12,
        _fwd,
      ),
    );
  }

  // 7. 3D Sculpted Bags (Backpack with shoulder straps, Tote in hand, Crossbody at hip)
  if (appearance.bag === "backpack") {
    const bpPos: Point3 = {
      x: spine.chest.x - spine.chestDepth * 0.95 * sinC,
      y: spine.chest.y - metrics.upperArm * 0.42,
      z: spine.chest.z - spine.chestDepth * 0.95 * cosC,
    };
    const bpScale = metrics.height * 0.165;
    emit("bag", composedEuler(bpPos, bpScale, bpScale * 1.18, bpScale, pose.lean * 0.8, chestYaw, 0));
  } else if (appearance.bag === "tote") {
    const hand = arms.left.hand;
    const sxLocal = -spine.chestWidth * shoulderScale * 0.92;
    const handWorld: Point3 = {
      x: spine.chest.x + (sxLocal - 0.04) * cosC + (hand.z - arms.left.shoulder.z) * sinC,
      y: hand.y - 0.02,
      z: spine.chest.z - (sxLocal - 0.04) * sinC + (hand.z - arms.left.shoulder.z) * cosC,
    };
    const toteScale = metrics.height * 0.18;
    emit("bag", composedEuler(handWorld, toteScale, toteScale, toteScale, arms.left.swing * 0.35, chestYaw, 0));
  } else if (appearance.bag === "shoulder") {
    const hxLocal = -spine.hipWidth * hipScale * 1.08;
    const hipBag: Point3 = {
      x: pose.hip.x + hxLocal * cosP,
      y: pose.hip.y - 0.02,
      z: pose.hip.z - hxLocal * sinP - 0.02,
    };
    const sbScale = metrics.height * 0.125;
    emit("bag", composedEuler(hipBag, sbScale, sbScale, sbScale, 0, pelvisYaw, 0.08));
  }
}
