import { HERO_PROPORTIONS } from "./heroProportions.ts";

export interface LimbJointAngles {
  /** Swing about X: negative brings a hanging arm forward. */
  upperX: number;
  /** Abduction about Z: pushes the arm away from the ribs. */
  upperZ: number;
  /** Shrug about Y: rolls the shoulder blade up and back. */
  upperY: number;
  /** Elbow flexion, always <= 0 (bends forward). */
  lowerX: number;
  endX: number;
  endY: number;
  endZ: number;
  fingerCurl: number;
}

export interface LegJointAngles {
  hipX: number;
  hipZ: number;
  hipY: number;
  kneeX: number;
  ankleX: number;
  /** Toe joint: negative points the toes down at push-off. */
  toeX: number;
}

export interface HeroJointPose {
  pelvisY: number;
  /** Lateral weight shift, metres. Positive loads the left leg. */
  pelvisX: number;
  pelvisYaw: number;
  pelvisRoll: number;
  torsoPitch: number;
  torsoYaw: number;
  torsoRoll: number;
  breathScale: number;
  neckYaw: number;
  neckPitch: number;
  headYaw: number;
  headPitch: number;
  blink: number;
  chainSwing: number;
  leftArm: LimbJointAngles;
  rightArm: LimbJointAngles;
  leftLeg: LegJointAngles;
  rightLeg: LegJointAngles;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function blinkEnvelope(idleTime: number): number {
  // Two blinks close together, then a long gap — a metronome blink reads robotic.
  const period = 4.9;
  const phase = idleTime % period;
  // One blink early in the cycle, then a double blink — a metronome blink reads
  // robotic, and the double keeps the ~4s rhythm human.
  const single = Math.max(0, 1 - Math.abs(phase - 1.18) / 0.10);
  const doubleA = Math.max(0, 1 - Math.abs(phase - 4.17) / 0.09);
  const doubleB = Math.max(0, 1 - Math.abs(phase - 4.52) / 0.09);
  return Math.min(1, Math.max(single, doubleA, doubleB));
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
  const idle = 1 - blend;
  const run = clamp((speedRatio - 0.85) / 1.15, 0, 1);
  const strideAngle = lerp(0.46, 0.82, run) * blend;

  // ---- Idle -----------------------------------------------------------------
  // A standing person is never still: they breathe, settle from one hip to the
  // other, and let the arms hang with a little elbow bend.
  const breath = Math.sin(idleTime * 1.72);
  const shift = Math.sin(idleTime * 0.58);
  const shift2 = Math.sin(idleTime * 0.58 + 1.9);
  const idleGlance = Math.sin(idleTime * 0.37) * 0.16 * idle;
  const idleNod = Math.sin(idleTime * 0.51 + 1.1) * 0.035 * idle;

  // ---- Locomotion -----------------------------------------------------------
  const bob = Math.abs(Math.sin(gait)) * lerp(0.020, 0.040, run) * blend;
  const pelvisY = HERO_PROPORTIONS.hipY - bob;
  const pelvisX = shift * 0.016 * idle + Math.sin(gait) * 0.010 * blend;
  const pelvisYaw = Math.sin(gait) * lerp(0.07, 0.12, run) * blend;
  const pelvisRoll = shift * 0.035 * idle + Math.cos(gait) * lerp(0.030, 0.045, run) * blend;

  const torsoPitch = lerp(0.025, 0.175, run) * blend + breath * 0.006 * idle;
  const torsoYaw = -Math.sin(gait) * lerp(0.085, 0.17, run) * blend + shift * 0.012 * idle;
  const torsoRoll = clamp(turnLean, -0.18, 0.18) * blend - shift * 0.020 * idle;

  // Neck carries part of the head turn so the head does not swivel on a stick.
  const neckYaw = idleGlance * 0.35 - torsoYaw * 0.25;
  const neckPitch = -torsoPitch * 0.35 + idleNod * 0.4;
  const headYaw = idleGlance * 0.65 - torsoYaw * 0.40 + clamp(turnLean, -0.35, 0.35) * 0.30 * blend;
  const headPitch = -torsoPitch * 0.55 + idleNod * 0.6;

  const solveLeg = (phase: number, side: -1 | 1): LegJointAngles => {
    const swing = Math.sin(phase);
    const lift = Math.max(0, Math.cos(phase));
    const hipX = -swing * strideAngle;
    // Knee flexes through swing and cushions just after heel strike.
    const swingKnee = lift * lerp(0.60, 1.15, run) * blend;
    const stanceCushion = Math.max(0, -Math.cos(phase)) * lerp(0.12, 0.26, run) * blend;
    const kneeIdle = 0.03 * idle;
    // The unloaded leg softens while the weight sits on the other hip.
    const idleSoften = Math.max(0, side * shift) * 0.10 * idle;
    const kneeX = Math.max(0, swingKnee + stanceCushion + kneeIdle + idleSoften);
    // Heel strike (toe up) rolling into push-off (toe down), then a level swing.
    const strike = Math.cos(phase);
    const ankleX = -(hipX * 0.30 + kneeX * 0.45) + strike * 0.16 * blend;
    const toeX = -Math.max(0, -swing) * 0.35 * blend - Math.max(0, strike) * 0.12 * blend;
    const hipZ = side * (0.020 + Math.max(0, side * shift) * 0.012) * idle + side * 0.008 * blend;
    const hipY = side * Math.sin(gait) * 0.03 * blend;
    return { hipX, hipZ, hipY, kneeX, ankleX, toeX };
  };

  const solveArm = (phase: number, side: -1 | 1): LimbJointAngles => {
    const swing = Math.sin(phase);
    const armAmp = lerp(0.44, 0.80, run) * blend;
    // Idle: arms hang relaxed away from ribs with natural elbow bend & slight L/R asymmetry.
    const idleAsym = side > 0 ? 0.04 : -0.02;
    const upperX = -swing * armAmp + (-0.035 + idleAsym + shift * 0.025 * side) * idle;
    const upperZ = side * (lerp(0.105, 0.095, run) + (0.014 * breath + 0.010) * idle);
    const upperY = side * (0.05 + 0.02 * breath * idle);
    const baseBend = lerp(0.16 + (side > 0 ? 0.03 : 0), 0.66 + 0.5 * run, blend);
    const dynamicPump = Math.max(0, swing) * lerp(0.16, 0.45, run) * blend;
    const lowerX = -(baseBend + dynamicPump);
    const endX = 0.06 * idle;
    const endY = side * lerp(0.32, 0.12, blend);
    const endZ = -side * 0.06;
    const fingerCurl = lerp(0.36, 0.82, run * blend) + 0.06 * Math.sin(idleTime * 0.9 + side) * idle;
    return { upperX, upperZ, upperY, lowerX, endX, endY, endZ, fingerCurl };
  };

  return {
    pelvisY,
    pelvisX,
    pelvisYaw,
    pelvisRoll,
    torsoPitch,
    torsoYaw,
    torsoRoll,
    breathScale: 1 + breath * 0.010,
    neckYaw,
    neckPitch,
    headYaw,
    headPitch,
    blink: blinkEnvelope(idleTime),
    chainSwing: Math.max(0, torsoPitch * 0.6 + Math.abs(Math.cos(gait)) * 0.06 * blend) + shift2 * 0.02 * idle,
    leftLeg: solveLeg(gait, 1),
    rightLeg: solveLeg(gait + Math.PI, -1),
    leftArm: solveArm(gait + Math.PI, 1),
    rightArm: solveArm(gait, -1),
  };
}
