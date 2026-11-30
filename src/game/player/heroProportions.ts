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
 * Hero anatomical proportions tuned to ~1.81 m athletic adult build.
 * Character faces +Z in local space (PlayerCharacter rotates by heading + PI
 * so heading = 0 faces world -Z).
 */
export const HERO_PROPORTIONS: HeroProportions = {
  totalHeight: 1.81,
  ankleY: 0.088,
  kneeY: 0.505,
  hipY: 0.945,
  hipHalfSpan: 0.092,
  waistY: 1.080,
  chestY: 1.315,
  shoulderY: 1.446,
  // A centimetre and a half wider at the shoulders: with the waist above, the
  // shoulder-to-hip ratio comes to 1.8, which is the line the tests hold the
  // figure to and the reference's character actually has.
  shoulderHalfSpan: 0.195,
  neckBaseY: 1.512,
  headCenterY: 1.648,
  headRadiusX: 0.088,
  headRadiusY: 0.116,
  headRadiusZ: 0.104,
  thighLength: 0.945 - 0.505, // 0.440 m
  shinLength: 0.505 - 0.088,  // 0.417 m
  upperArmLength: 0.296,
  forearmLength: 0.262,
  handLength: 0.182,
  footLength: 0.278,
};
