import { HERO_PROPORTIONS } from "./heroProportions.ts";

export interface LimbJointAngles {
  upperX: number;
  upperZ: number;
  lowerX: number;
  endX: number;
  endZ: number;
  fingerCurl: number;
}

export interface HeroJointPose {
  pelvisY: number;
  pelvisYaw: number;
  pelvisRoll: number;
  torsoPitch: number;
  torsoYaw: number;
  torsoRoll: number;
  breathScale: number;
  headYaw: number;
  headPitch: number;
  blink: number;
  chainSwing: number;
  leftArm: LimbJointAngles;
  rightArm: LimbJointAngles;
  leftLeg: { hipX: number; hipZ: number; kneeX: number; ankleX: number };
  rightLeg: { hipX: number; hipZ: number; kneeX: number; ankleX: number };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function blinkEnvelope(idleTime: number): number {
  const period = 4.1;
  const phase = idleTime % period;
  if (phase < 0.14) {
    return Math.sin((phase / 0.14) * Math.PI);
  }
  return 0;
}

/**
 * Computes articulated joint rotations for the hero rig.
 * Sign conventions (local +Z forward, +Y up, +X left):
 * - Downward limbs: negative X rotation swings forward (+Z), positive X bends backward (-Z).
 * - Elbows bend forward (lowerX <= 0); knees bend backward (kneeX >= 0).
 * - Torso leaning forward (+Z) uses positive X rotation.
 */
export function computeHeroPose(
  gait: number,
  idleTime: number,
  moveBlend: number,
  speedRatio: number,
  turnLean = 0,
): HeroJointPose {
  const blend = clamp(moveBlend, 0, 1);
  const run = clamp((speedRatio - 0.85) / 1.15, 0, 1);
  const strideAngle = lerp(0.46, 0.78, run) * blend;

  // Idle life: subtle breathing, relaxed hip weight shift, natural head glance
  const breath = Math.sin(idleTime * 1.9);
  const idleSway = Math.sin(idleTime * 0.85) * (1 - blend);
  const idleGlance = Math.sin(idleTime * 0.55) * 0.08 * (1 - blend);

  // Double-frequency vertical pelvis drop when legs scissor apart
  const bob = Math.abs(Math.sin(gait)) * lerp(0.022, 0.044, run) * blend;
  const pelvisY = HERO_PROPORTIONS.hipY - bob;
  const pelvisYaw = Math.sin(gait) * lerp(0.06, 0.11, run) * blend;
  const pelvisRoll = idleSway * 0.028 + Math.cos(gait) * 0.032 * blend;

  // Forward lean during sprint; counter-twist against pelvis
  const torsoPitch = lerp(0.02, 0.17, run) * blend + breath * 0.008 * (1 - blend);
  const torsoYaw = -Math.sin(gait) * lerp(0.08, 0.16, run) * blend;
  const torsoRoll = clamp(turnLean, -0.18, 0.18) * blend - idleSway * 0.022;

  // Head compensates torso lean to keep eyes level on the horizon & anticipates turns
  const headPitch = -torsoPitch * 0.72 + Math.sin(idleTime * 0.7) * 0.02 * (1 - blend);
  const headYaw = idleGlance - torsoYaw * 0.45 + clamp(turnLean, -0.35, 0.35) * 0.28 * blend;

  const solveLeg = (phase: number, side: -1 | 1) => {
    const swing = Math.sin(phase);
    const lift = Math.max(0, Math.cos(phase));
    // Swing forward (-X) when swing > 0
    const hipX = -swing * strideAngle;
    // Knee always bends backward (>= 0): peak flexion during swing-through, soft cushion on stance
    const swingKnee = lift * lerp(0.58, 1.08, run) * blend;
    const stanceKnee = Math.max(0, -Math.cos(phase)) * 0.16 * blend + 0.03 * (1 - blend);
    const kneeX = Math.max(0, swingKnee + stanceKnee);
    // Keep foot near level on stance and roll cleanly on push-off / heel-strike
    const ankleX = -(hipX * 0.35 + kneeX * 0.52) + Math.cos(phase) * 0.14 * blend;
    const hipZ = side * 0.018 * (1 - blend);
    return { hipX, hipZ, kneeX, ankleX };
  };

  const solveArm = (phase: number, side: -1 | 1): LimbJointAngles => {
    // Opposite arm swings forward (+Z => negative X) when opposite leg drives forward
    const swing = Math.sin(phase);
    const armAmp = lerp(0.42, 0.78, run) * blend;
    const upperX = -swing * armAmp + 0.025 * (1 - blend);
    const upperZ = side * (lerp(0.095, 0.135, run) + 0.015 * breath * (1 - blend));
    // Elbow always bends forward (<= 0): relaxed ~8 deg idle, ~45-85 deg running pump
    const baseBend = lerp(0.14, 0.62 + 0.55 * run, blend);
    const dynamicPump = Math.max(0, swing) * lerp(0.18, 0.48, run) * blend;
    const lowerX = -(baseBend + dynamicPump);
    const endX = 0.04 * (1 - blend);
    const endZ = -side * 0.06;
    const fingerCurl = lerp(0.32, 0.88, run * blend);
    return { upperX, upperZ, lowerX, endX, endZ, fingerCurl };
  };

  return {
    pelvisY,
    pelvisYaw,
    pelvisRoll,
    torsoPitch,
    torsoYaw,
    torsoRoll,
    breathScale: 1 + breath * 0.012,
    headYaw,
    headPitch,
    blink: blinkEnvelope(idleTime),
    chainSwing: Math.max(0, torsoPitch * 0.6 + Math.abs(Math.cos(gait)) * 0.06 * blend),
    leftLeg: solveLeg(gait, 1),
    rightLeg: solveLeg(gait + Math.PI, -1),
    leftArm: solveArm(gait + Math.PI, 1),
    rightArm: solveArm(gait, -1),
  };
}
