import { HERO_ADULT_METRICS } from "../characters/humanoidSkeleton.ts";

export interface HeroProportions {
  totalHeight: number;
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
  headRadiusY: number;
  headRadiusX: number;
  headRadiusZ: number;
  thighLength: number;
  shinLength: number;
  upperArmLength: number;
  forearmLength: number;
  handLength: number;
  footLength: number;
}

/**
 * Canonical 8.0-heads adult athletic hero proportions (1.82 m).
 * Character faces +Z in local space (PlayerCharacter rotates by heading + PI
 * so heading = 0 faces world -Z).
 */
export const HERO_PROPORTIONS: HeroProportions = {
  ...HERO_ADULT_METRICS,
  handLength: 0.174,
  footLength: 0.258,
};
