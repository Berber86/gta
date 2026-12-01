import { NPC_ADULT_METRICS } from "../characters/humanoidSkeleton.ts";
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

/** Canonical 1.0x adult 8-head reference stature (1.78 m) before per-person height/build scaling. */
export const NPC_BASE = {
  height: NPC_ADULT_METRICS.totalHeight,
  ankleY: NPC_ADULT_METRICS.ankleY,
  kneeY: NPC_ADULT_METRICS.kneeY,
  hipY: NPC_ADULT_METRICS.hipY,
  hipHalfSpan: NPC_ADULT_METRICS.hipHalfSpan,
  waistY: NPC_ADULT_METRICS.waistY,
  chestY: NPC_ADULT_METRICS.chestY,
  shoulderY: NPC_ADULT_METRICS.shoulderY,
  shoulderHalfSpan: NPC_ADULT_METRICS.shoulderHalfSpan,
  neckBaseY: NPC_ADULT_METRICS.neckBaseY,
  headCenterY: NPC_ADULT_METRICS.headCenterY,
  headRadiusX: NPC_ADULT_METRICS.headRadiusX,
  headRadiusY: NPC_ADULT_METRICS.headRadiusY,
  headRadiusZ: NPC_ADULT_METRICS.headRadiusZ,
  thighLength: NPC_ADULT_METRICS.thighLength,
  shinLength: NPC_ADULT_METRICS.shinLength,
  upperArmLength: NPC_ADULT_METRICS.upperArmLength,
  forearmLength: NPC_ADULT_METRICS.forearmLength,
  handLength: 0.172,
  footLength: 0.256,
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
  } else if (!feminine && (hairRaw === "bald" || hairRaw === "crop") && (h % 5) === 0) {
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
