import * as THREE from "three";

export const BONE_INDEX = {
  pelvis: 0,
  spine: 1,
  chest: 2,
  neck: 3,
  head: 4,
  clavicleL: 5,
  upperArmL: 6,
  forearmL: 7,
  handL: 8,
  clavicleR: 9,
  upperArmR: 10,
  forearmR: 11,
  handR: 12,
  thighL: 13,
  shinL: 14,
  footL: 15,
  thighR: 16,
  shinR: 17,
  footR: 18,
} as const;

export interface HumanoidMetrics {
  totalHeight: number;
  ankleY: number;
  kneeY: number;
  hipY: number;
  hipHalfSpan: number;
  waistY: number;
  chestY: number;
  shoulderY: number;
  shoulderHalfSpan: number;
  neckBaseY: number;
  headCenterY: number;
  headRadiusX: number;
  headRadiusY: number;
  headRadiusZ: number;
  thighLength: number;
  shinLength: number;
  upperArmLength: number;
  forearmLength: number;
}

/**
 * Canonical 8.0-heads adult athletic hero proportions (1.82 m):
 * compact sculpted head (~21.8 cm tall), broad V-taper shoulders, long athletic legs.
 */
export const HERO_ADULT_METRICS: HumanoidMetrics = {
  totalHeight: 1.82,
  ankleY: 0.082,
  kneeY: 0.510,
  hipY: 0.960,
  hipHalfSpan: 0.094,
  waistY: 1.115,
  chestY: 1.335,
  shoulderY: 1.468,
  shoulderHalfSpan: 0.186,
  neckBaseY: 1.542,
  headCenterY: 1.692,
  headRadiusX: 0.075,
  headRadiusY: 0.106,
  headRadiusZ: 0.094,
  thighLength: 0.960 - 0.510,
  shinLength: 0.510 - 0.082,
  upperArmLength: 0.298,
  forearmLength: 0.262,
};

/**
 * Canonical 7.9-heads adult street NPC base metrics (1.78 m before per-person height/build scaling).
 */
export const NPC_ADULT_METRICS: HumanoidMetrics = {
  totalHeight: 1.78,
  ankleY: 0.080,
  kneeY: 0.498,
  hipY: 0.936,
  hipHalfSpan: 0.092,
  waistY: 1.090,
  chestY: 1.305,
  shoulderY: 1.434,
  shoulderHalfSpan: 0.178,
  neckBaseY: 1.506,
  headCenterY: 1.652,
  headRadiusX: 0.074,
  headRadiusY: 0.104,
  headRadiusZ: 0.092,
  thighLength: 0.936 - 0.498,
  shinLength: 0.498 - 0.080,
  upperArmLength: 0.288,
  forearmLength: 0.254,
};

export interface HumanoidRigBones {
  rootBone: THREE.Bone;
  bones: THREE.Bone[];
  skeleton: THREE.Skeleton;
  pelvis: THREE.Bone;
  spine: THREE.Bone;
  chest: THREE.Bone;
  neck: THREE.Bone;
  head: THREE.Bone;
  clavicleL: THREE.Bone;
  upperArmL: THREE.Bone;
  forearmL: THREE.Bone;
  handL: THREE.Bone;
  clavicleR: THREE.Bone;
  upperArmR: THREE.Bone;
  forearmR: THREE.Bone;
  handR: THREE.Bone;
  thighL: THREE.Bone;
  shinL: THREE.Bone;
  footL: THREE.Bone;
  thighR: THREE.Bone;
  shinR: THREE.Bone;
  footR: THREE.Bone;
}

export function createHumanoidSkeleton(m: HumanoidMetrics, feminine = false): HumanoidRigBones {
  const shoulderSpan = m.shoulderHalfSpan * (feminine ? 0.87 : 1.0);
  const hipSpan = m.hipHalfSpan * (feminine ? 1.04 : 1.0);
  const clavX = 0.044 * (feminine ? 0.88 : 1.0);

  const bones: THREE.Bone[] = new Array(19);
  const makeBone = (idx: number, name: string, x: number, y: number, z: number, parent?: THREE.Bone) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    if (parent) parent.add(b);
    bones[idx] = b;
    return b;
  };

  const pelvis = makeBone(BONE_INDEX.pelvis, "pelvis", 0, m.hipY, 0);
  const spine = makeBone(BONE_INDEX.spine, "spine", 0, m.waistY - m.hipY, 0, pelvis);
  const chest = makeBone(BONE_INDEX.chest, "chest", 0, m.chestY - m.waistY, 0, spine);
  const neck = makeBone(BONE_INDEX.neck, "neck", 0, m.neckBaseY - m.chestY, 0, chest);
  const head = makeBone(BONE_INDEX.head, "head", 0, m.headCenterY - m.neckBaseY, 0, neck);

  const clavicleL = makeBone(BONE_INDEX.clavicleL, "clavicleL", clavX, m.shoulderY - m.chestY, 0, chest);
  const upperArmL = makeBone(BONE_INDEX.upperArmL, "upperArmL", shoulderSpan - clavX, 0, 0, clavicleL);
  const forearmL = makeBone(BONE_INDEX.forearmL, "forearmL", 0, -m.upperArmLength, 0, upperArmL);
  const handL = makeBone(BONE_INDEX.handL, "handL", 0, -m.forearmLength, 0, forearmL);

  const clavicleR = makeBone(BONE_INDEX.clavicleR, "clavicleR", -clavX, m.shoulderY - m.chestY, 0, chest);
  const upperArmR = makeBone(BONE_INDEX.upperArmR, "upperArmR", -(shoulderSpan - clavX), 0, 0, clavicleR);
  const forearmR = makeBone(BONE_INDEX.forearmR, "forearmR", 0, -m.upperArmLength, 0, upperArmR);
  const handR = makeBone(BONE_INDEX.handR, "handR", 0, -m.forearmLength, 0, forearmR);

  const thighL = makeBone(BONE_INDEX.thighL, "thighL", hipSpan, 0, 0, pelvis);
  const shinL = makeBone(BONE_INDEX.shinL, "shinL", 0, -m.thighLength, 0, thighL);
  const footL = makeBone(BONE_INDEX.footL, "footL", 0, -m.shinLength, 0, shinL);

  const thighR = makeBone(BONE_INDEX.thighR, "thighR", -hipSpan, 0, 0, pelvis);
  const shinR = makeBone(BONE_INDEX.shinR, "shinR", 0, -m.thighLength, 0, thighR);
  const footR = makeBone(BONE_INDEX.footR, "footR", 0, -m.shinLength, 0, shinR);

  pelvis.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  skeleton.calculateInverses();

  return {
    rootBone: pelvis,
    bones,
    skeleton,
    pelvis,
    spine,
    chest,
    neck,
    head,
    clavicleL,
    upperArmL,
    forearmL,
    handL,
    clavicleR,
    upperArmR,
    forearmR,
    handR,
    thighL,
    shinL,
    footL,
    thighR,
    shinR,
    footR,
  };
}

export type HumanoidSkeletonRig = HumanoidRigBones;

export function resetHumanoidSkeletonPose(
  rig: HumanoidRigBones,
  m: HumanoidMetrics,
  feminine: boolean,
): void {
  const shoulderSpan = m.shoulderHalfSpan * (feminine ? 0.87 : 1.0);
  const hipSpan = m.hipHalfSpan * (feminine ? 1.04 : 1.0);
  const clavX = 0.044 * (feminine ? 0.88 : 1.0);

  for (const b of rig.bones) {
    b.rotation.set(0, 0, 0);
    b.quaternion.identity();
    b.scale.set(1, 1, 1);
  }

  rig.pelvis.position.set(0, m.hipY, 0);
  rig.spine.position.set(0, m.waistY - m.hipY, 0);
  rig.chest.position.set(0, m.chestY - m.waistY, 0);
  rig.neck.position.set(0, m.neckBaseY - m.chestY, 0);
  rig.head.position.set(0, m.headCenterY - m.neckBaseY, 0);

  rig.clavicleL.position.set(clavX, m.shoulderY - m.chestY, 0);
  rig.upperArmL.position.set(shoulderSpan - clavX, 0, 0);
  rig.forearmL.position.set(0, -m.upperArmLength, 0);
  rig.handL.position.set(0, -m.forearmLength, 0);

  rig.clavicleR.position.set(-clavX, m.shoulderY - m.chestY, 0);
  rig.upperArmR.position.set(-(shoulderSpan - clavX), 0, 0);
  rig.forearmR.position.set(0, -m.upperArmLength, 0);
  rig.handR.position.set(0, -m.forearmLength, 0);

  rig.thighL.position.set(hipSpan, 0, 0);
  rig.shinL.position.set(0, -m.thighLength, 0);
  rig.footL.position.set(0, -m.shinLength, 0);

  rig.thighR.position.set(-hipSpan, 0, 0);
  rig.shinR.position.set(0, -m.thighLength, 0);
  rig.footR.position.set(0, -m.shinLength, 0);
}

export function updateHumanoidSkeletonMetrics(
  rig: HumanoidRigBones,
  m: HumanoidMetrics,
  feminine: boolean,
): void {
  resetHumanoidSkeletonPose(rig, m, feminine);

  // Compute boneInverses strictly in character-local bind space (isolated from root world translation/rotation/scale)
  const savedParent = rig.rootBone.parent;
  if (savedParent) rig.rootBone.parent = null;
  rig.rootBone.updateMatrixWorld(true);
  rig.skeleton.calculateInverses();
  if (savedParent) {
    rig.rootBone.parent = savedParent;
    rig.rootBone.updateMatrixWorld(true);
  }
}

export function bindSkinnedMesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  rigOrSkeleton: HumanoidRigBones | THREE.Skeleton,
): THREE.SkinnedMesh {
  const skeleton = "skeleton" in rigOrSkeleton ? rigOrSkeleton.skeleton : rigOrSkeleton;
  const mesh = new THREE.SkinnedMesh(geo, mat);
  if ("rootBone" in rigOrSkeleton && !rigOrSkeleton.rootBone.parent) {
    mesh.add(rigOrSkeleton.rootBone);
  }
  mesh.bind(skeleton);
  mesh.frustumCulled = false;
  return mesh;
}

export function shareSkinnedMesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  rigOrSkeleton: HumanoidRigBones | THREE.Skeleton,
): THREE.SkinnedMesh {
  const skeleton = "skeleton" in rigOrSkeleton ? rigOrSkeleton.skeleton : rigOrSkeleton;
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.bind(skeleton);
  mesh.frustumCulled = false;
  return mesh;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1)));
  return t * t * (3 - 2 * t);
}

export type SkinDomain = "head" | "torso" | "armL" | "armR" | "legL" | "legR" | "auto";

/**
 * Computes normalized 4-bone skinIndex and skinWeight attributes for any vertex in world rest coordinates (y=0..totalHeight).
 */
export function applyHumanoidSkinWeights(
  geo: THREE.BufferGeometry,
  m: HumanoidMetrics,
  domain: SkinDomain = "auto",
  feminine = false,
): THREE.BufferGeometry {
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const count = pos.count;
  const indices = new Uint16Array(count * 4);
  const weights = new Float32Array(count * 4);
  const shoulderSpan = m.shoulderHalfSpan * (feminine ? 0.87 : 1.0);
  const elbowY = m.shoulderY - m.upperArmLength;
  const wristY = elbowY - m.forearmLength;

  const push4 = (vIdx: number, b0: number, w0: number, b1 = 0, w1 = 0, b2 = 0, w2 = 0, b3 = 0, w3 = 0) => {
    const sum = w0 + w1 + w2 + w3 || 1;
    const o = vIdx * 4;
    indices[o] = b0;
    indices[o + 1] = b1;
    indices[o + 2] = b2;
    indices[o + 3] = b3;
    weights[o] = w0 / sum;
    weights[o + 1] = w1 / sum;
    weights[o + 2] = w2 / sum;
    weights[o + 3] = w3 / sum;
  };

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const absX = Math.abs(x);

    let d = domain;
    if (d === "auto") {
      if (y >= m.neckBaseY + 0.04) d = "head";
      else if (y < m.hipY - 0.08 && absX > 0.025) d = x >= 0 ? "legL" : "legR";
      else if (absX > shoulderSpan * 0.96 && y <= m.shoulderY + 0.06 && y >= wristY - 0.20) {
        d = x >= 0 ? "armL" : "armR";
      } else {
        d = "torso";
      }
    }

    if (d === "head") {
      const tHead = smoothstep(m.neckBaseY - 0.01, m.headCenterY - 0.055, y);
      const tNeck = smoothstep(m.shoulderY + 0.01, m.neckBaseY + 0.015, y);
      if (tHead >= 0.995) {
        push4(i, BONE_INDEX.head, 1);
      } else if (tNeck >= 0.995) {
        push4(i, BONE_INDEX.head, tHead, BONE_INDEX.neck, 1 - tHead);
      } else {
        const wH = tHead * tNeck;
        const wN = (1 - tHead) * tNeck;
        const wC = 1 - tNeck;
        push4(i, BONE_INDEX.head, wH, BONE_INDEX.neck, wN, BONE_INDEX.chest, wC);
      }
      continue;
    }

    if (d === "armL" || d === "armR") {
      const sideL = d === "armL";
      const clav = sideL ? BONE_INDEX.clavicleL : BONE_INDEX.clavicleR;
      const up = sideL ? BONE_INDEX.upperArmL : BONE_INDEX.upperArmR;
      const fore = sideL ? BONE_INDEX.forearmL : BONE_INDEX.forearmR;
      const hand = sideL ? BONE_INDEX.handL : BONE_INDEX.handR;

      if (y > elbowY + 0.045) {
        // Continuous C1 deltoid-clavicle-chest socket blend with zero threshold seams
        const socketMask =
          smoothstep(m.shoulderY - 0.095, m.shoulderY - 0.005, y) *
          (1 - smoothstep(shoulderSpan - 0.032, shoulderSpan + 0.034, absX));
        const chestW = socketMask * (1 - smoothstep(m.chestY + 0.04, m.shoulderY - 0.012, y)) * 0.42;
        const clavW = socketMask * (1 - chestW) * 0.84;
        const upW = Math.max(0, 1 - chestW - clavW);
        push4(i, up, upW, clav, clavW, BONE_INDEX.chest, chestW);
      } else if (y > elbowY - 0.045) {
        const t = smoothstep(elbowY + 0.045, elbowY - 0.045, y);
        push4(i, up, 1 - t, fore, t);
      } else if (y > wristY + 0.028) {
        push4(i, fore, 1);
      } else if (y > wristY - 0.025) {
        const t = smoothstep(wristY + 0.028, wristY - 0.025, y);
        push4(i, fore, 1 - t, hand, t);
      } else {
        push4(i, hand, 1);
      }
      continue;
    }

    if (d === "legL" || d === "legR") {
      const sideL = d === "legL";
      const thigh = sideL ? BONE_INDEX.thighL : BONE_INDEX.thighR;
      const shin = sideL ? BONE_INDEX.shinL : BONE_INDEX.shinR;
      const foot = sideL ? BONE_INDEX.footL : BONE_INDEX.footR;

      if (y > m.hipY - 0.055) {
        const hipT = smoothstep(m.hipY + 0.035, m.hipY - 0.055, y);
        push4(i, pelvisWeightBone(), 1 - hipT, thigh, hipT);
      } else if (y > m.kneeY + 0.045) {
        push4(i, thigh, 1);
      } else if (y > m.kneeY - 0.045) {
        const t = smoothstep(m.kneeY + 0.045, m.kneeY - 0.045, y);
        push4(i, thigh, 1 - t, shin, t);
      } else if (y > m.ankleY + 0.032) {
        push4(i, shin, 1);
      } else if (y > m.ankleY - 0.025) {
        const t = smoothstep(m.ankleY + 0.032, m.ankleY - 0.025, y);
        push4(i, shin, 1 - t, foot, t);
      } else {
        push4(i, foot, 1);
      }
      continue;
    }

    // Torso (plus pelvis/spine/chest/neck/clavicles seamlessly integrated)
    if (y < m.hipY - 0.02) {
      // Skirt / apron / coat tails below hip crease gently follow thigh swing slightly on sides
      const legMix = smoothstep(m.hipY - 0.02, m.kneeY, y) * smoothstep(0.03, 0.14, absX) * 0.52;
      const legBone = x >= 0 ? BONE_INDEX.thighL : BONE_INDEX.thighR;
      push4(i, BONE_INDEX.pelvis, 1 - legMix, legBone, legMix);
    } else if (y < m.waistY) {
      const t = smoothstep(m.hipY, m.waistY, y);
      push4(i, BONE_INDEX.pelvis, 1 - t, BONE_INDEX.spine, t);
    } else if (y < m.chestY) {
      const t = smoothstep(m.waistY, m.chestY, y);
      push4(i, BONE_INDEX.spine, 1 - t, BONE_INDEX.chest, t);
    } else if (y < m.neckBaseY) {
      const neckT = smoothstep(m.shoulderY - 0.01, m.neckBaseY, y) * (1 - smoothstep(0.04, 0.11, absX));
      const clavT = smoothstep(0.06, shoulderSpan * 0.85, absX) * smoothstep(m.chestY + 0.04, m.shoulderY, y);
      const clav = x >= 0 ? BONE_INDEX.clavicleL : BONE_INDEX.clavicleR;
      const chestW = Math.max(0.05, 1 - neckT - clavT);
      push4(i, BONE_INDEX.chest, chestW, BONE_INDEX.neck, neckT, clav, clavT);
    } else {
      const headT = smoothstep(m.neckBaseY + 0.01, m.headCenterY - 0.055, y);
      push4(i, BONE_INDEX.neck, 1 - headT, BONE_INDEX.head, headT);
    }
  }

  function pelvisWeightBone() {
    return BONE_INDEX.pelvis;
  }

  geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(indices, 4));
  geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weights, 4));
  return geo;
}
