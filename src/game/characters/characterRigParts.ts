import * as THREE from "three";
import { type HumanoidMetrics } from "./humanoidSkeleton.ts";
import {
  applyVertexTone,
  createAdultEyeGeometry,
  createAdultEyelidGeometry,
  createLayeredHairGeometry,
  createSkinnedArmGeometry,
  createSkinnedLegGeometry,
  createUnifiedHeadNeckTorsoGeometry,
  loftCurveStrap,
  mergeSkinnedParts,
  type HairStyleKind,
} from "./skinnedHeadAndBody.ts";

export interface CoreBodyGeometries {
  headAndTorso: THREE.BufferGeometry;
  armsAndLegs: THREE.BufferGeometry;
  eyeball: THREE.BufferGeometry;
  upperLid: THREE.BufferGeometry;
  lowerLid: THREE.BufferGeometry;
  brow: THREE.BufferGeometry;
  hair: Record<Exclude<HairStyleKind, "bald">, ReturnType<typeof createLayeredHairGeometry>>;
}

export function buildCoreBodyGeometries(
  m: HumanoidMetrics,
  feminine: boolean,
): CoreBodyGeometries {
  const headAndTorso = createUnifiedHeadNeckTorsoGeometry(m, feminine);

  const armL = createSkinnedArmGeometry(m, 1, feminine);
  const armR = createSkinnedArmGeometry(m, -1, feminine);
  const legL = createSkinnedLegGeometry(m, 1, feminine);
  const legR = createSkinnedLegGeometry(m, -1, feminine);
  const armsAndLegs = mergeSkinnedParts([armL, armR, legL, legR]);
  armL.dispose();
  armR.dispose();
  legL.dispose();
  legR.dispose();

  const eyeball = createAdultEyeGeometry();
  const { upper: upperLid, lower: lowerLid } = createAdultEyelidGeometry();

  // Sculpted tapered eyebrow arch in local brow space
  const brow = loftCurveStrap(
    [
      new THREE.Vector3(-0.015, -0.001, 0.001),
      new THREE.Vector3(-0.003, 0.0032, 0.004),
      new THREE.Vector3(0.010, 0.0022, 0.001),
      new THREE.Vector3(0.018, -0.0015, -0.004),
    ],
    0.0036,
    0.0018,
    8,
    5,
  );
  applyVertexTone(brow, () => 0.90);

  const hair = {
    crop: createLayeredHairGeometry(m, "crop", feminine),
    bob: createLayeredHairGeometry(m, "bob", feminine),
    ponytail: createLayeredHairGeometry(m, "ponytail", feminine),
    cap: createLayeredHairGeometry(m, "cap", feminine),
  };

  return {
    headAndTorso,
    armsAndLegs,
    eyeball,
    upperLid,
    lowerLid,
    brow,
    hair,
  };
}
