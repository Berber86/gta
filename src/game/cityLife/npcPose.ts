import { NPC_BASE } from "./npcProportions.ts";

export interface NpcLimbAngles {
  upperX: number;
  upperZ: number;
  lowerX: number;
  endX: number;
  endZ: number;
  fingerCurl: number;
}

export interface NpcLegAngles {
  hipX: number;
  hipZ: number;
  kneeX: number;
  ankleX: number;
}

export interface NpcPose {
  pelvisY: number;
  /** Lateral weight shift, metres: a walk is a controlled fall from hip to hip. */
  pelvisX: number;
  pelvisYaw: number;
  pelvisRoll: number;
  torsoPitch: number;
  torsoYaw: number;
  torsoRoll: number;
  breathScale: number;
  headYaw: number;
  headPitch: number;
  blink: number;
  ponytailPitch: number;
  ponytailRoll: number;
  leftLeg: NpcLegAngles;
  rightLeg: NpcLegAngles;
  leftArm: NpcLimbAngles;
  rightArm: NpcLimbAngles;
}

export interface NpcPoseInput {
  gait: number;
  idleTime: number;
  waiting: boolean;
  speed: number;
  armSwing: number;
  handsInPockets: boolean;
  feminine: boolean;
  wave: number;
  lookAtYaw: number;
  rain: boolean;
  socialGlance?: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function computeNpcPose(input: NpcPoseInput): NpcPose {
  const move = input.waiting ? 0 : 1;
  const speedNorm = clamp(input.speed / 1.45, 0.65, 1.25);
  const strideAngle = (input.feminine ? 0.36 : 0.41) * speedNorm * move;
  const swingScale = clamp(input.armSwing, 0.45, 1.35);

  // Subtle staggered eye blink per individual
  const blinkPhase = (input.idleTime + 0.7) % 4.3;
  const blink = blinkPhase < 0.14 ? Math.sin((blinkPhase / 0.14) * Math.PI) : 0;

  const breath = Math.sin(input.idleTime * 1.8);
  const idleSway = Math.sin(input.idleTime * 0.75) * (1 - move);

  // Pelvis drops at double stride frequency when legs scissor apart
  const bob = Math.abs(Math.sin(input.gait)) * (input.feminine ? 0.016 : 0.019) * move;
  const pelvisY = NPC_BASE.hipY - bob;
  // Weight rides over the stance foot instead of down the centre line.
  const pelvisX = idleSway * 0.014 + Math.sin(input.gait) * 0.011 * move;
  const pelvisYaw = Math.sin(input.gait) * (input.feminine ? 0.095 : 0.062) * move;
  const pelvisRoll = idleSway * 0.025 + Math.cos(input.gait) * (input.feminine ? 0.048 : 0.028) * move;

  // Rain hunch tilts torso slightly forward & drops chin
  const rainHunch = input.rain ? 0.06 : 0;
  const torsoPitch = (0.042 * move + breath * 0.008 * (1 - move)) + rainHunch;
  const torsoYaw = -Math.sin(input.gait) * (input.feminine ? 0.065 : 0.095) * swingScale * move;
  const torsoRoll = -idleSway * 0.020;

  // Head look: gazes around when waiting, turns naturally toward player on close approach/horn/wave
  const waitGlance = Math.sin(input.idleTime * 0.62) * 0.24 * (1 - move);
  const walkGlance = Math.sin(input.idleTime * 0.38) * 0.08 * move;
  const engage = Math.max(input.wave, clamp(input.socialGlance ?? 0, 0, 1));
  const headYaw = lerp(waitGlance + walkGlance - torsoYaw * 0.45, clamp(input.lookAtYaw, -0.75, 0.75), engage);
  const headPitch = -torsoPitch * 0.65 + (input.rain ? 0.06 : Math.sin(input.idleTime * 0.55) * 0.025);

  const solveLeg = (phase: number, side: -1 | 1): NpcLegAngles => {
    const s = Math.sin(phase);
    const lift = Math.max(0, Math.cos(phase));
    const hipX = -s * strideAngle;
    const kneeX = Math.max(
      0,
      (lift * 0.54 + Math.max(0, -Math.cos(phase)) * 0.14) * move + 0.03 * (1 - move),
    );
    // Heel strike rolls into push-off; a flat foot sliding under the body is
    // the single most obvious tell that a crowd is not walking.
    const ankleX = -(hipX * 0.32 + kneeX * 0.46) + Math.cos(phase) * 0.17 * move;
    // Narrower hip track on feminine stride for natural balance
    const hipZ = side * (input.feminine ? 0.004 : 0.016) * (1 - move * 0.4);
    return { hipX, hipZ, kneeX, ankleX };
  };

  const solveArm = (phase: number, side: -1 | 1): NpcLimbAngles => {
    const s = Math.sin(phase);
    const amp = 0.40 * swingScale * move;

    // Hands in pockets posture: shoulders drop slightly back, elbows bent into front hip pockets
    const pocketBlend = input.handsInPockets ? (side === -1 ? 1 - input.wave : 1) : 0;
    const baseUpperX = -s * amp + 0.02 * (1 - move);
    const baseUpperZ = side * (input.feminine ? 0.085 : 0.105) + side * 0.012 * breath * (1 - move);
    const baseLowerX = -(0.20 + 0.14 * move + Math.max(0, s) * 0.18 * swingScale * move);

    let upperX = lerp(baseUpperX, 0.16, pocketBlend);
    let upperZ = lerp(baseUpperZ, side * 0.025, pocketBlend);
    let lowerX = lerp(baseLowerX, -0.58, pocketBlend);
    let endX = lerp(0.03, 0.08, pocketBlend);
    let endZ = -side * 0.06;
    let fingerCurl = lerp(0.46, 0.62, pocketBlend);

    // Friendly wave on right arm (-1)
    if (side === -1 && input.wave > 0.001) {
      const w = clamp(input.wave, 0, 1);
      const waveOsc = Math.sin(input.idleTime * 7.8) * 0.24;
      upperX = lerp(upperX, -2.08, w);
      upperZ = lerp(upperZ, -0.46, w);
      lowerX = lerp(lowerX, -0.82 + waveOsc, w);
      endX = lerp(endX, -0.14, w);
      endZ = lerp(endZ, -0.18, w);
      fingerCurl = lerp(fingerCurl, 0.06, w);
    }

    return { upperX, upperZ, lowerX, endX, endZ, fingerCurl };
  };

  const ponytailPitch = 0.12 + Math.abs(Math.sin(input.gait)) * 0.16 * move + torsoPitch * 0.4;
  const ponytailRoll = Math.sin(input.gait) * 0.09 * move;

  return {
    pelvisY,
    pelvisX,
    pelvisYaw,
    pelvisRoll,
    torsoPitch,
    torsoYaw,
    torsoRoll,
    breathScale: 1 + breath * 0.011,
    headYaw,
    headPitch,
    blink,
    ponytailPitch,
    ponytailRoll,
    leftLeg: solveLeg(input.gait, 1),
    rightLeg: solveLeg(input.gait + Math.PI, -1),
    leftArm: solveArm(input.gait + Math.PI, 1),
    rightArm: solveArm(input.gait, -1),
  };
}
