import type { Pedestrian } from "./pedestrians.ts";

export type NpcArchetype = "bomber" | "blazer" | "hoodie" | "chic";
export type NpcHairKind = "crop" | "bob" | "ponytail" | "bald" | "cap";
export type NpcEyewearKind = "none" | "aviators" | "wayfarers";
export type NpcFacialHairKind = "none" | "stubble" | "beard";

export interface NpcProfile {
  archetype: NpcArchetype;
  feminine: boolean;
  hairKind: NpcHairKind;
  eyewear: NpcEyewearKind;
  facialHair: NpcFacialHairKind;
  eyeColor: string;
  lipTint: string;
  accentColor: string;
  watchWrist: -1 | 1 | 0;
  hasNecklace: boolean;
  hasEarrings: boolean;
}

export interface NpcMetrics {
  height: number;
  build: number;
  feminine: boolean;
  hipY: number;
  kneeY: number;
  ankleY: number;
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
  handLength: number;
  footLength: number;
}

/** Canonical 1.0x reference stature (1.76 m) before per-person height/build scaling. */
export const NPC_BASE = {
  height: 1.76,
  ankleY: 0.086,
  kneeY: 0.492,
  hipY: 0.922,
  hipHalfSpan: 0.095,
  waistY: 1.055,
  chestY: 1.280,
  shoulderY: 1.412,
  shoulderHalfSpan: 0.178,
  neckBaseY: 1.464,
  headCenterY: 1.616,
  headRadiusX: 0.088,
  headRadiusY: 0.106,
  headRadiusZ: 0.101,
  thighLength: 0.922 - 0.492,
  shinLength: 0.492 - 0.086,
  upperArmLength: 0.288,
  forearmLength: 0.254,
  handLength: 0.174,
  footLength: 0.268,
} as const;

const EYE_COLORS = ["#6b7c59", "#4f6d82", "#5d4332", "#75603e", "#3d4e5a", "#664c38"] as const;
const ACCENTS = ["#c9a86c", "#b85c48", "#4d6d7a", "#7f8f6a", "#8d7660", "#d4cbc0"] as const;

/** Deterministic stylistic profile for any Pedestrian so appearance never flickers. */
export function resolveNpcProfile(person: Pedestrian): NpcProfile {
  const h = person.id * 2654435761 >>> 0;
  const hairRaw = person.outfit.hairStyle;

  // Feminine silhouette aligns naturally with bob/ponytail plus a balanced share of crops
  const feminine =
    hairRaw === "bob" || hairRaw === "ponytail"
      ? (h % 10) !== 0
      : hairRaw === "crop"
        ? (h % 5) === 0
        : false;

  let archetype: NpcArchetype;
  if (feminine) {
    archetype = (h % 3 === 0 && person.outfit.coat !== null) ? "blazer" : "chic";
  } else if (person.outfit.coat !== null) {
    archetype = (h & 1) === 0 ? "bomber" : "blazer";
  } else {
    archetype = (h % 3 === 0) ? "bomber" : "hoodie";
  }

  let hairKind: NpcHairKind = hairRaw;
  if (!feminine && (hairRaw === "bob" || hairRaw === "ponytail")) {
    hairKind = (h % 4) === 0 ? "cap" : "crop";
  } else if (feminine && hairRaw === "bald") {
    hairKind = (h % 2) === 0 ? "bob" : "ponytail";
  } else if (!feminine && hairRaw === "bald") {
    hairKind = (h % 4) === 0 ? "cap" : "crop";
  } else if (!feminine && hairRaw === "crop" && (h % 5) === 0) {
    hairKind = "cap";
  }

  const eyewearRoll = (h >>> 4) % 12;
  const eyewear: NpcEyewearKind =
    eyewearRoll === 0 || eyewearRoll === 1
      ? "aviators"
      : eyewearRoll === 2
        ? "wayfarers"
        : "none";

  const facialRoll = (h >>> 8) % 6;
  const facialHair: NpcFacialHairKind = feminine
    ? "none"
    : facialRoll === 0
      ? "beard"
      : facialRoll <= 2
        ? "stubble"
        : "none";

  return {
    archetype,
    feminine,
    hairKind,
    eyewear,
    facialHair,
    eyeColor: EYE_COLORS[(h >>> 12) % EYE_COLORS.length],
    lipTint: feminine ? "#b86b68" : "#9e645c",
    accentColor: ACCENTS[(h >>> 16) % ACCENTS.length],
    watchWrist: (h >>> 20) % 3 === 0 ? 0 : ((h >>> 21) & 1) === 0 ? 1 : -1,
    hasNecklace: (h >>> 22) % 3 === 0,
    hasEarrings: feminine && (h >>> 24) % 2 === 0,
  };
}

/** Computes scaled anatomical metrics while keeping canonical local unit rig proportions coherent. */
export function npcMetrics(height: number, build: number, feminine: boolean): NpcMetrics {
  const h = Number.isFinite(height) ? Math.min(2.05, Math.max(1.45, height)) : 1.76;
  const b = Number.isFinite(build) ? Math.min(1.25, Math.max(0.82, build)) : 1.0;
  const s = h / NPC_BASE.height;
  const shoulderMul = feminine ? b * 0.89 : b * 1.02;
  const hipMul = feminine ? b * 1.06 : b * 0.96;

  return {
    height: h,
    build: b,
    feminine,
    ankleY: NPC_BASE.ankleY * s,
    kneeY: NPC_BASE.kneeY * s,
    hipY: NPC_BASE.hipY * s,
    hipHalfSpan: NPC_BASE.hipHalfSpan * s * hipMul,
    waistY: NPC_BASE.waistY * s,
    chestY: NPC_BASE.chestY * s,
    shoulderY: NPC_BASE.shoulderY * s,
    shoulderHalfSpan: NPC_BASE.shoulderHalfSpan * s * shoulderMul,
    neckBaseY: NPC_BASE.neckBaseY * s,
    headCenterY: NPC_BASE.headCenterY * s,
    headRadiusX: NPC_BASE.headRadiusX * s * (feminine ? 0.94 : 1.0),
    headRadiusY: NPC_BASE.headRadiusY * s,
    headRadiusZ: NPC_BASE.headRadiusZ * s * (feminine ? 0.96 : 1.0),
    thighLength: NPC_BASE.thighLength * s,
    shinLength: NPC_BASE.shinLength * s,
    upperArmLength: NPC_BASE.upperArmLength * s,
    forearmLength: NPC_BASE.forearmLength * s,
    handLength: NPC_BASE.handLength * s,
    footLength: NPC_BASE.footLength * s,
  };
}
