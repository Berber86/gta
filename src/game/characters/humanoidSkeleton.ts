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
 * Canonical 7.8-heads adult athletic hero proportions (1.82 m):
 * scan-calibrated adult cranium (~16.8 cm wide, ~22.8 cm tall), muscular V-taper
 * deltoids/pecs, compact cervical neck framed by trapezius, and athletic limbs.
 */
export const HERO_ADULT_METRICS: HumanoidMetrics = {
  totalHeight: 1.82,
  ankleY: 0.084,
  kneeY: 0.514,
  hipY: 0.960,
  hipHalfSpan: 0.096,
  waistY: 1.115,
  chestY: 1.338,
  shoulderY: 1.474,
  shoulderHalfSpan: 0.192,
  neckBaseY: 1.536,
  headCenterY: 1.682,
  headRadiusX: 0.084,
  headRadiusY: 0.114,
  headRadiusZ: 0.100,
  thighLength: 0.960 - 0.514,
  shinLength: 0.514 - 0.084,
  upperArmLength: 0.300,
  forearmLength: 0.264,
};

/**
 * Canonical adult street NPC base metrics (1.78 m before per-person height/build scaling).
 */
export const NPC_ADULT_METRICS: HumanoidMetrics = {
  totalHeight: 1.78,
  ankleY: 0.082,
  kneeY: 0.502,
  hipY: 0.938,
  hipHalfSpan: 0.094,
  waistY: 1.092,
  chestY: 1.308,
  shoulderY: 1.442,
  shoulderHalfSpan: 0.184,
  neckBaseY: 1.502,
  headCenterY: 1.645,
  headRadiusX: 0.082,
  headRadiusY: 0.111,
  headRadiusZ: 0.098,
  thighLength: 0.938 - 0.502,
  shinLength: 0.502 - 0.082,
  upperArmLength: 0.292,
  forearmLength: 0.256,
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

const CERVICAL_SPINE_Z = -0.016;

export function createHumanoidSkeleton(m: HumanoidMetrics, feminine = false): HumanoidRigBones {
  const shoulderSpan = m.shoulderHalfSpan * (feminine ? 0.87 : 1.0);
  const hipSpan = m.hipHalfSpan * (feminine ? 1.04 : 1.0);
  const clavX = 0.046 * (feminine ? 0.88 : 1.0);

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
  const neck = makeBone(BONE_INDEX.neck, "neck", 0, m.neckBaseY - m.chestY, CERVICAL_SPINE_Z, chest);
  const head = makeBone(BONE_INDEX.head, "head", 0, m.headCenterY - m.neckBaseY, -CERVICAL_SPINE_Z, neck);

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
  const shinR = makeBone(BONE_INDEX.shinR, "shinL_R", 0, -m.thighLength, 0, thighR);
  shinR.name = "shinR";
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
  const clavX = 0.046 * (feminine ? 0.88 : 1.0);

  for (const b of rig.bones) {
    b.rotation.set(0, 0, 0);
    b.quaternion.identity();
    b.scale.set(1, 1, 1);
  }

  rig.pelvis.position.set(0, m.hipY, 0);
  rig.spine.position.set(0, m.waistY - m.hipY, 0);
  rig.chest.position.set(0, m.chestY - m.waistY, 0);
  rig.neck.position.set(0, m.neckBaseY - m.chestY, CERVICAL_SPINE_Z);
  rig.head.position.set(0, m.headCenterY - m.neckBaseY, -CERVICAL_SPINE_Z);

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
      else if (absX > Math.max(shoulderSpan * 1.02, 0.176) && y <= m.shoulderY + 0.06 && y >= wristY - 0.20) {
        d = x >= 0 ? "armL" : "armR";
      } else {
        d = "torso";
      }
    }

    if (d === "head") {
      const tHead = smoothstep(m.neckBaseY - 0.01, m.headCenterY - 0.065, y);
      const tNeck = smoothstep(m.shoulderY + 0.01, m.neckBaseY + 0.012, y);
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

      if (y > elbowY + 0.048) {
        // Continuous C1 deltoid-clavicle-chest socket blend
        const socketMask =
          smoothstep(m.shoulderY - 0.105, m.shoulderY + 0.005, y) *
          (1 - smoothstep(shoulderSpan - 0.036, shoulderSpan + 0.036, absX));
        const chestW = socketMask * (1 - smoothstep(m.chestY + 0.03, m.shoulderY - 0.010, y)) * 0.44;
        const clavW = socketMask * (1 - chestW) * 0.82;
        const upW = Math.max(0, 1 - chestW - clavW);
        push4(i, up, upW, clav, clavW, BONE_INDEX.chest, chestW);
      } else if (y > elbowY - 0.048) {
        const t = smoothstep(elbowY + 0.048, elbowY - 0.048, y);
        push4(i, up, 1 - t, fore, t);
      } else if (y > wristY + 0.028) {
        push4(i, fore, 1);
      } else if (y > wristY - 0.024) {
        const t = smoothstep(wristY + 0.028, wristY - 0.024, y);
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

      if (y > m.hipY - 0.060) {
        const hipT = smoothstep(m.hipY + 0.040, m.hipY - 0.060, y);
        push4(i, BONE_INDEX.pelvis, 1 - hipT, thigh, hipT);
      } else if (y > m.kneeY + 0.046) {
        push4(i, thigh, 1);
      } else if (y > m.kneeY - 0.046) {
        const t = smoothstep(m.kneeY + 0.046, m.kneeY - 0.046, y);
        push4(i, thigh, 1 - t, shin, t);
      } else if (y > m.ankleY + 0.032) {
        push4(i, shin, 1);
      } else if (y > m.ankleY - 0.024) {
        const t = smoothstep(m.ankleY + 0.032, m.ankleY - 0.024, y);
        push4(i, shin, 1 - t, foot, t);
      } else {
        push4(i, foot, 1);
      }
      continue;
    }

    // Torso (pelvis/spine/chest/neck/clavicles seamlessly integrated, zero arm-bone weights)
    if (y < m.hipY - 0.02) {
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
      const neckT = smoothstep(m.shoulderY + 0.005, m.neckBaseY, y) * (1 - smoothstep(0.045, 0.115, absX));
      const clavT = smoothstep(0.06, shoulderSpan * 0.85, absX) * smoothstep(m.chestY + 0.04, m.shoulderY, y);
      const clav = x >= 0 ? BONE_INDEX.clavicleL : BONE_INDEX.clavicleR;
      const chestW = Math.max(0.05, 1 - neckT - clavT);
      push4(i, BONE_INDEX.chest, chestW, BONE_INDEX.neck, neckT, clav, clavT);
    } else {
      const headT = smoothstep(m.neckBaseY + 0.008, m.headCenterY - 0.068, y);
      push4(i, BONE_INDEX.neck, 1 - headT, BONE_INDEX.head, headT);
    }
  }

  geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(indices, 4));
  geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weights, 4));
  return geo;
}
