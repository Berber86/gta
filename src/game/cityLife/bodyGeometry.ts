import * as THREE from "three";
import type { BodyPart, PedestrianDetail } from "./appearance.ts";
import type { BodyMetrics, Point3, WalkPose } from "./anatomy.ts";

/**
 * The renderer never poses the body itself. The rig in anatomy.ts solves the
 * joints, and this file only turns joint A and joint B into one stretched,
 * tapered shell. That split is why the crowd can be instanced: the expensive
 * part is per person, the cheap part is per instance.
 */

const up = new THREE.Vector3(0, 1, 0);
const right = new THREE.Vector3(1, 0, 0);
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const axis = new THREE.Vector3();
const centre = new THREE.Vector3();
const quaternion = new THREE.Quaternion();
const size = new THREE.Vector3();
const local = new THREE.Matrix4();
const world = new THREE.Matrix4();

/** Front is +z, up is +y, right is +x in the pedestrian's own frame. */
export type MeshKind = "head" | "hair" | "neck" | "hand" | "foot" | "shell" | "cuff" | "bag";

const MESH_KINDS: Record<BodyPart, MeshKind> = {
  pelvis: "shell",
  abdomen: "shell",
  chest: "shell",
  neck: "neck",
  head: "head",
  hair: "hair",
  leftUpperArm: "shell",
  leftForearm: "shell",
  leftHand: "hand",
  rightUpperArm: "shell",
  rightForearm: "shell",
  rightHand: "hand",
  leftThigh: "shell",
  leftShin: "shell",
  leftFoot: "foot",
  rightThigh: "shell",
  rightShin: "shell",
  rightFoot: "foot",
  coat: "cuff",
  leftSleeveCuff: "cuff",
  rightSleeveCuff: "cuff",
  bag: "bag",
};

export function meshKindFor(part: BodyPart): MeshKind {
  return MESH_KINDS[part];
}

export const MESH_KIND_LIST: readonly MeshKind[] = ["head", "hair", "neck", "hand", "foot", "shell", "cuff", "bag"];

function shadeGeometryY(
  geo: THREE.BufferGeometry,
  shadeFn: (x: number, y: number, z: number) => number,
): THREE.BufferGeometry {
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const s = Math.max(0.65, Math.min(1.05, shadeFn(pos.getX(i), pos.getY(i), pos.getZ(i))));
    const lin = Math.pow(s, 2.2);
    col[i * 3] = lin;
    col[i * 3 + 1] = lin;
    col[i * 3 + 2] = lin;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return geo;
}

/** Unit geometry per kind; instances scale it. */
export function createPartGeometry(kind: MeshKind, detail: PedestrianDetail): THREE.BufferGeometry {
  const segments = detail.segments;
  switch (kind) {
    case "head": {
      const segU = Math.max(8, segments + 4);
      const segV = Math.max(6, segments + 2);
      const geometry = new THREE.SphereGeometry(1, segU, segV);
      const pos = geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        // Sculpt subtle anatomical cranial taper, jawline, chin & nasal bridge (+Z forward)
        const jawTaper = y < 0 ? 1 + y * 0.16 : 1;
        const chin = z > 0.45 && y < -0.25 && y > -0.82 ? 0.10 * (1 - Math.abs(x) * 2.2) : 0;
        const nose = z > 0.72 && Math.abs(x) < 0.22 && y > -0.22 && y < 0.25 ? 0.14 * (1 - Math.abs(x) / 0.22) : 0;
        pos.setXYZ(i, x * 0.85 * jawTaper, y * 1.08, z * 0.96 + Math.max(0, chin) + Math.max(0, nose));
      }
      geometry.computeVertexNormals();
      return shadeGeometryY(geometry, () => 1.0);
    }
    case "hair": {
      const segU = Math.max(8, segments + 4);
      const segV = Math.max(5, segments);
      const geometry = new THREE.SphereGeometry(1, segU, segV, 0, Math.PI * 2, 0, Math.PI * 0.62);
      const pos = geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i);
        let y = pos.getY(i);
        let z = pos.getZ(i);
        // Subtle crown loft + natural sideburn/nape taper so hair reads as layered locks, not a helmet
        const frontWave = z > 0.3 && y > 0.15 ? 0.08 * (1 - Math.abs(x)) : 0;
        const strand = 1 + 0.025 * Math.sin(Math.atan2(z, x) * 9);
        y += frontWave;
        x *= strand;
        z *= strand;
        pos.setXYZ(i, x, y, z);
      }
      geometry.computeVertexNormals();
      return shadeGeometryY(geometry, (_x, y) => 0.84 + 0.16 * Math.min(1, Math.max(0, (y + 0.2) / 1.1)));
    }
    case "neck":
    case "shell":
    case "cuff": {
      // Smooth rounded barrel profile (0.90 at caps -> seamless joint overlap without hourglass pinching)
      const rad = Math.max(6, segments);
      const rows = 5;
      const profile: THREE.Vector2[] = [];
      for (let r = 0; r < rows; r++) {
        const t = r / (rows - 1);
        const y = -0.5 + t;
        const endCap = t === 0 || t === 1 ? 0.90 : t < 0.25 || t > 0.75 ? 0.98 : 1.0;
        profile.push(new THREE.Vector2(endCap, y));
      }
      const geometry = new THREE.LatheGeometry(profile, rad);
      geometry.computeVertexNormals();
      if (kind === "neck") return shadeGeometryY(geometry, () => 1.0);
      return shadeGeometryY(geometry, (_x, y) => 0.92 + 0.08 * (1 - Math.abs(y) * 1.4));
    }
    case "hand": {
      const geometry = new THREE.SphereGeometry(1, Math.max(6, segments), Math.max(5, segments - 1));
      geometry.scale(0.68, 1.05, 0.90);
      geometry.computeVertexNormals();
      return shadeGeometryY(geometry, () => 1.0);
    }
    case "foot": {
      // Sculpted sneaker unit volume spanning [-0.5..+0.5] with rounded toe (+Z), sole flare & contoured instep
      const geo = new THREE.BoxGeometry(1, 1, 1, 4, 3, 6);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i);
        let y = pos.getY(i);
        const z = pos.getZ(i);
        const frontT = Math.max(0, z + 0.5);
        const toeNarrow = frontT > 0.68 ? 1 - Math.pow((frontT - 0.68) / 0.32, 1.6) * 0.34 : 1;
        const soleFlare = y < -0.18 ? 1.06 : 1.0;
        x *= toeNarrow * soleFlare * (0.94 - Math.max(0, y) * 0.14);
        if (y > 0) {
          y *= Math.max(0.42, 1.0 - frontT * 0.56);
        } else if (z > 0.35) {
          y += (z - 0.35) * 0.45;
        }
        pos.setXYZ(i, x, y, z);
      }
      geo.computeVertexNormals();
      return shadeGeometryY(geo, (_x, y) => (y < -0.18 ? 0.78 : 0.92 + 0.08 * (y + 0.5)));
    }
    case "bag": {
      const geo = new THREE.BoxGeometry(1, 1, 1, 4, 4, 3);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const topTaper = y > 0.15 ? 1 - (y - 0.15) * 0.32 : 1.0;
        const corner = Math.max(0.76, 1 - (x * x + y * y) * 0.28);
        pos.setXYZ(i, x * topTaper * corner, y * (0.92 + 0.08 * corner), z * corner);
      }
      geo.computeVertexNormals();
      return shadeGeometryY(geo, (_x, y) => 0.88 + 0.12 * (y + 0.5));
    }
  }
}

/**
 * Stretch a unit cylinder between two joints, running both ends past the joint
 * by most of their radius. Without that, every knee and elbow is two cylinders
 * meeting at a point and the gap shows as a notch in the silhouette; with it, the
 * barrels overlap and the joint closes itself, which is cheaper and steadier than
 * hanging a sphere on every joint.
 */
function between(
  from: Point3,
  to: Point3,
  radius: number,
  radiusEnd = radius,
  overlap = 0.82,
  depthScale = 1,
): THREE.Matrix4 {
  a.set(from.x, from.y, from.z);
  b.set(to.x, to.y, to.z);
  axis.subVectors(b, a);
  const length = axis.length();
  if (length < 1e-4) {
    quaternion.identity();
    centre.set(from.x, from.y, from.z);
    size.set(radius, 1e-3, radius * depthScale);
    return local.compose(centre, quaternion, size);
  }
  const unit = axis.divideScalar(length);
  // The overlap may never exceed a third of the segment: a fat torso barrel given
  // a radius-sized overshoot swallowed the head, and a thigh swallowed the hip.
  const reachEnd = Math.min(radiusEnd * overlap, length * 0.34);
  const reachStart = Math.min(radius * overlap, length * 0.34);
  a.addScaledVector(unit, -reachStart);
  b.addScaledVector(unit, reachEnd);
  centre.addVectors(a, b).multiplyScalar(0.5);
  quaternion.setFromUnitVectors(up, unit);
  const meanR = (radius + radiusEnd) / 2;
  size.set(meanR, a.distanceTo(b), meanR * depthScale);
  return local.compose(centre, quaternion, size);
}

/** A slab centred on a point, pitched about the pedestrian's right axis. */
function slab(at: Point3, dimensions: [number, number, number], pitch = 0): THREE.Matrix4 {
  quaternion.setFromAxisAngle(right, pitch);
  centre.set(at.x, at.y, at.z);
  size.set(...dimensions);
  return local.compose(centre, quaternion, size);
}

function sphere(at: Point3, radius: number, yaw = 0, flatten = 1): THREE.Matrix4 {
  quaternion.setFromAxisAngle(up, yaw);
  centre.set(at.x, at.y, at.z);
  size.set(radius, radius * flatten, radius);
  return local.compose(centre, quaternion, size);
}

export interface Appearance {
  hairStyle: "crop" | "bob" | "ponytail" | "bald";
  bag: "none" | "tote" | "backpack" | "shoulder";
  /** Without a coat, there is no hem. Half the crowd was wearing invisible shorts. */
  hasCoat: boolean;
  /** How far down the thigh the coat reaches, 0..1. */
  coatLength: number;
  /** Cuff and bag parts only exist when the person is wearing them. */
  parts: readonly BodyPart[];
}

/**
 * Per person, per tier, built once. The crowd rebuilds this every frame otherwise
 * and a Set per head in the hot loop is exactly the kind of thing the phone paid
 * for at six frames a second.
 */
const partSets = new WeakMap<readonly BodyPart[], Set<BodyPart>>();
function partSet(parts: readonly BodyPart[]): Set<BodyPart> {
  let set = partSets.get(parts);
  if (!set) {
    set = new Set(parts);
    partSets.set(parts, set);
  }
  return set;
}

/** True when this appearance actually wears the part, so the rig can skip it. */
export function wearsPart(appearance: Appearance, part: BodyPart, enabled: Set<BodyPart>): boolean {
  if (!enabled.has(part)) return false;
  if (part === "bag") return appearance.bag !== "none";
  if (part === "coat") return appearance.hasCoat;
  if (part === "hair") return appearance.hairStyle !== "bald";
  return true;
}

/** Every matrix that differs from the last build, keyed by part. */
export function pedestrianMatrices(
  pose: WalkPose,
  metrics: BodyMetrics,
  appearance: Appearance,
  personMatrix: THREE.Matrix4,
  write: (part: BodyPart, matrix: THREE.Matrix4) => void,
): void {
  const { spine, arms, legs } = pose;
  world.copy(personMatrix);
  const result = new THREE.Matrix4();
  const enabled = partSet(appearance.parts);
  // Four hundred people times twenty parts is eight thousand allocations a frame
  // if this makes a new matrix per part; the consumer copies it on the spot, so
  // one scratch matrix does the whole body.
  const emit = (part: BodyPart, matrix: THREE.Matrix4) => {
    if (!wearsPart(appearance, part, enabled)) return;
    write(part, result.multiplyMatrices(world, matrix));
  };
  const hipX = (side: -1 | 1) => pose.hip.x + side * spine.hipWidth * 0.46;
  // Place shoulders outboard of the chest contour so sleeves & arms never get
  // buried inside the torso or jacket barrel.
  const armX = (side: -1 | 1) => spine.chest.x + side * spine.chestWidth * 1.02;

  // Trunk: three elliptical shells stacked along the spine (width > chest depth).
  emit("pelvis", between(spine.hip, spine.waist, spine.hipWidth, spine.hipWidth * 0.94, 0.82, 0.64));
  emit("abdomen", between(spine.waist, spine.chest, spine.waistWidth, spine.chestWidth * 0.86, 0.82, 0.62));
  // The chest tapers to a collar narrower than the skull: a barrel that stays
  // shoulder-wide all the way to the neck reads as a bucket with a head in it.
  emit("chest", between(spine.chest, spine.neck, spine.chestWidth * 1.0, spine.headRadius * 0.86, 0.82, 0.64));
  emit("neck", between(
    { x: spine.neck.x, y: spine.neck.y, z: spine.neck.z - 0.014 },
    { x: spine.head.x, y: spine.head.y, z: spine.head.z - 0.010 },
    spine.headRadius * 0.56,
    spine.headRadius * 0.54,
  ));

  // Head, turned and tilted on the neck.
  const headCentre = { x: spine.head.x, y: spine.head.y, z: spine.head.z };
  emit("head", sphere(headCentre, spine.headRadius, pose.headYaw));
  if (appearance.hairStyle !== "bald") {
    const cap = appearance.hairStyle === "crop" ? 1.02 : appearance.hairStyle === "bob" ? 1.09 : 1.05;
    quaternion.setFromAxisAngle(up, pose.headYaw);
    centre.set(headCentre.x, headCentre.y + spine.headRadius * 0.1, headCentre.z - spine.headRadius * 0.04);
    size.set(spine.headRadius * cap, spine.headRadius * cap * 0.94, spine.headRadius * cap);
    emit("hair", local.compose(centre, quaternion, size));
  }

  for (const side of [-1, 1] as const) {
    const arm = side === -1 ? arms.left : arms.right;
    const prefix = side === -1 ? "left" : "right";
    // Shoulder is offset outboard, so the sleeve sits on the deltoid, not the spine.
    const shoulder = { x: armX(side), y: arm.shoulder.y, z: arm.shoulder.z };
    emit(`${prefix}UpperArm` as BodyPart, between(shoulder, arm.elbow, metrics.upperArm * 0.128 * metrics.build, metrics.upperArm * 0.112 * metrics.build));
    emit(`${prefix}Forearm` as BodyPart, between(arm.elbow, arm.hand, metrics.forearm * 0.116 * metrics.build, metrics.forearm * 0.098 * metrics.build));
    const handRadius = metrics.handLength * 0.34;
    emit(`${prefix}Hand` as BodyPart, sphere({ x: arm.hand.x, y: arm.hand.y - handRadius * 0.5, z: arm.hand.z }, handRadius, 0, 1.15));

    const leg = side === -1 ? legs.left : legs.right;
    const hip = { x: hipX(side), y: pose.hip.y, z: pose.hip.z };
    emit(`${prefix}Thigh` as BodyPart, between(hip, { ...leg.knee, x: hip.x }, metrics.thigh * 0.185 * metrics.build, metrics.thigh * 0.148 * metrics.build));
    emit(`${prefix}Shin` as BodyPart, between({ ...leg.knee, x: hip.x }, { ...leg.ankle, x: hip.x }, metrics.shin * 0.142 * metrics.build, metrics.shin * 0.106 * metrics.build));

    // The foot pivots about the ankle, so a heel strike and a toe-off are
    // different silhouettes instead of one flat brick.
    // A shoe is long and low: the ankle sits a third of the way back, the toe
    // reaches forward, and the sole is a couple of centimetres thick.
    const pitch = leg.footPitch;
    const length = metrics.footLength;
    const height = metrics.ankleHeight * 0.8;
    // Rotating a long sole about its centre drives one end into the pavement, so
    // the slab rises by the amount the pitch would have buried it.
    const lift = Math.abs(Math.sin(pitch)) * length * 0.5;
    emit(`${prefix}Foot` as BodyPart, slab(
      {
        x: hip.x,
        y: Math.max(height * 0.5, leg.ankle.y - height * 0.35) + lift,
        z: leg.ankle.z + length * 0.3,
      },
      [length * 0.44, height, length * 0.94],
      pitch,
    ));

    // Rolled sleeve: a shell over the top half of the forearm.
    const half = { x: arm.elbow.x + (arm.hand.x - arm.elbow.x) * 0.42, y: arm.elbow.y + (arm.hand.y - arm.elbow.y) * 0.42, z: arm.elbow.z + (arm.hand.z - arm.elbow.z) * 0.42 };
    emit(`${prefix}SleeveCuff` as BodyPart, between(arm.elbow, half, metrics.forearm * 0.115 * metrics.build, metrics.forearm * 0.12 * metrics.build));
  }

  if (appearance.hasCoat) {
    // Tailored elliptical coat skirt from waist down past the hips so the chest,
    // shoulders and swinging arms stay cleanly sculpted above it.
    const reach = Math.max(0.35, Math.min(1, appearance.coatLength));
    const hemY = pose.hip.y - metrics.thigh * (0.15 + reach * 0.46);
    emit("coat", between(
      { x: spine.waist.x, y: spine.waist.y + 0.04, z: spine.waist.z },
      { x: pose.hip.x, y: hemY, z: pose.hip.z },
      spine.waistWidth * 0.96,
      spine.hipWidth * 1.08,
      0.82,
      0.66,
    ));
  }

  if (appearance.bag !== "none") {
    // Totes hang from a hand; backpacks sit high on the back; shoulder bags ride
    // on the hip, on the side away from the leading arm.
    const onBack = appearance.bag === "backpack";
    const side = arms.right.swing >= arms.left.swing ? 1 : -1;
    const at = onBack
      ? { x: spine.chest.x, y: spine.chest.y - spine.chestDepth * 0.9, z: spine.chest.z - spine.chestDepth * 1.35 }
      : { x: spine.waist.x + side * (spine.hipWidth + metrics.handLength * 0.42), y: spine.waist.y - metrics.handLength * 0.9, z: spine.waist.z };
    const h = metrics.handLength;
    emit("bag", slab(at, onBack ? [h * 2.1, h * 2.4, h * 1.1] : [h * 1.3, h * 1.9, h * 0.8]));
  }
}
