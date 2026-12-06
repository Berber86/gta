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
  type ArmSkinCoverage,
  type HairStyleKind,
  type LegSkinCoverage,
  type TorsoGarmentFit,
} from "./skinnedHeadAndBody.ts";

export interface CoreBodyGeometries {
  headAndTorso: THREE.BufferGeometry;
  armsAndLegs: THREE.BufferGeometry;
  armsAndLegsShortSleeve: THREE.BufferGeometry;
  armsAndLegsLongSleeve: THREE.BufferGeometry;
  eyeball: THREE.BufferGeometry;
  upperLid: THREE.BufferGeometry;
  lowerLid: THREE.BufferGeometry;
  brow: THREE.BufferGeometry;
  hair: Record<Exclude<HairStyleKind, "bald">, ReturnType<typeof createLayeredHairGeometry>>;
}

function buildLimbSet(
  m: HumanoidMetrics,
  feminine: boolean,
  armCov: ArmSkinCoverage,
  legCov: LegSkinCoverage,
): THREE.BufferGeometry {
  const armL = createSkinnedArmGeometry(m, 1, feminine, armCov);
  const armR = createSkinnedArmGeometry(m, -1, feminine, armCov);
  const legL = createSkinnedLegGeometry(m, 1, feminine, legCov);
  const legR = createSkinnedLegGeometry(m, -1, feminine, legCov);
  const merged = mergeSkinnedParts([armL, armR, legL, legR]);
  armL.dispose();
  armR.dispose();
  legL.dispose();
  legR.dispose();
  return merged;
}

export function buildCoreBodyGeometries(
  m: HumanoidMetrics,
  feminine: boolean,
  garmentFit: TorsoGarmentFit = "tank",
  includeHead = true,
): CoreBodyGeometries {
  const headAndTorso = createUnifiedHeadNeckTorsoGeometry(m, feminine, true, garmentFit, includeHead);

  const armsAndLegs = buildLimbSet(m, feminine, "bare", "shorts");
  const armsAndLegsShortSleeve = buildLimbSet(m, feminine, "shortSleeve", "trousers");
  const armsAndLegsLongSleeve = buildLimbSet(m, feminine, "longSleeve", "trousers");

  const eyeball = createAdultEyeGeometry();
  const { upper: upperLid, lower: lowerLid } = createAdultEyelidGeometry();

  // Sculpted tapered eyebrow arch in local brow space
  const brow = loftCurveStrap(
    [
      new THREE.Vector3(-0.015, -0.001, 0.001),
      new THREE.Vector3(-0.003, 0.0028, 0.0038),
      new THREE.Vector3(0.010, 0.0018, 0.0008),
      new THREE.Vector3(0.018, -0.0018, -0.0038),
    ],
    0.0026,
    0.0011,
    8,
    5,
    0.72,
  );
  applyVertexTone(brow, () => 0.94);

  const hair = {
    crop: createLayeredHairGeometry(m, "crop", feminine),
    bob: createLayeredHairGeometry(m, "bob", feminine),
    ponytail: createLayeredHairGeometry(m, "ponytail", feminine),
    cap: createLayeredHairGeometry(m, "cap", feminine),
  };

  return {
    headAndTorso,
    armsAndLegs,
    armsAndLegsShortSleeve,
    armsAndLegsLongSleeve,
    eyeball,
    upperLid,
    lowerLid,
    brow,
    hair,
  };
}
