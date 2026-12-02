import {
  solveKnee,
  STRIDE_RATE,
  walkPose,
  type ArmPose,
  type BodyMetrics,
  type LegPose,
  type Point2,
  type Point3,
  type WalkPose,
} from "../cityLife/anatomy.ts";
import type { CameraMode } from "../settings/preferences.ts";

export const WALK_MIN_SPEED = 1.6; // m/s (~5.8 km/h)
export const JOG_SPEED = 3.8; // m/s (~13.7 km/h)
export const SPRINT_SPEED = 6.3; // m/s (~22.7 km/h)
export const EXIT_CAR_MAX_SPEED = 8.0; // m/s (~28.8 km/h)
export const EXIT_BOAT_MAX_SPEED = 4.5; // m/s (~8.7 knots)

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * clamp(t, 0, 1);

export function wrapAngle(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  return ((((angle + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
}

export function shortestAngleDelta(from: number, to: number): number {
  return wrapAngle(to - from);
}

export function dampScalar(current: number, target: number, lambda: number, dt: number): number {
  if (![current, target, lambda, dt].every(Number.isFinite) || dt <= 0) return current;
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  if (![current, target, lambda, dt].every(Number.isFinite) || dt <= 0) return current;
  const delta = shortestAngleDelta(current, target);
  return wrapAngle(current + delta * (1 - Math.exp(-lambda * dt)));
}

export function targetWalkSpeed(magnitude: number, sprint: boolean): number {
  if (!Number.isFinite(magnitude) || magnitude <= 0) return 0;
  const mag = clamp(magnitude, 0, 1);
  if (sprint) return SPRINT_SPEED * Math.max(0.75, mag);
  return WALK_MIN_SPEED + (JOG_SPEED - WALK_MIN_SPEED) * mag;
}

export function walkCameraDistance(mode: CameraMode): number {
  if (mode === "near") return 3.0;
  if (mode === "far") return 5.0;
  return 3.9;
}

/** Negative camPitch aims skyward (up to ~64 deg up); positive camPitch orbits overhead looking down. */
export const WALK_CAM_PITCH_MIN = -1.12;
export const WALK_CAM_PITCH_MAX = 0.80;

export function stepWalkCameraPitch(
  camPitch: number,
  camTilt: -1 | 0 | 1,
  dpitch: number,
  dt: number,
): number {
  const base = Number.isFinite(camPitch) ? camPitch : 0.28;
  const delta = (Number.isFinite(dpitch) ? dpitch : 0) + camTilt * 1.65 * Math.max(0, Number.isFinite(dt) ? dt : 0);
  return clamp(base + delta, WALK_CAM_PITCH_MIN, WALK_CAM_PITCH_MAX);
}

export interface WalkCameraRigParams {
  playerX: number;
  playerY: number;
  playerZ: number;
  camYaw: number;
  camPitch: number;
  baseDist: number;
  /** Ray-clamped horizontal boom clearance from `(playerX, playerZ)`. */
  resolveHoriz: (desiredHoriz: number) => number;
  /** Surface ground elevation under a world `(x, z)` point so upward tilt never dips below paving. */
  groundAt: (x: number, z: number) => number;
  /** True when inside a shop interior so overhead pitch stays under the ceiling. */
  insideInterior?: boolean;
}

export interface WalkCameraRigResult {
  camX: number;
  camY: number;
  camZ: number;
  lookX: number;
  lookY: number;
  lookZ: number;
  horiz: number;
}

/**
 * Continuous third-person walking camera solver:
 * - Positive `camPitch` orbits above the player looking slightly down.
 * - Negative `camPitch` glides into a low-angle over-the-shoulder shot and tilts `lookY`
 *   smoothly skyward (up to ~65° elevation) without ever clipping below the ground surface.
 */
export function solveWalkCameraRig(params: WalkCameraRigParams): WalkCameraRigResult {
  const pitch = clamp(
    Number.isFinite(params.camPitch) ? params.camPitch : 0.28,
    WALK_CAM_PITCH_MIN,
    WALK_CAM_PITCH_MAX,
  );
  const yaw = Number.isFinite(params.camYaw) ? params.camYaw : 0;
  const sinYaw = Math.sin(yaw);
  const cosYaw = Math.cos(yaw);

  const upT = pitch < 0 ? clamp(-pitch / -WALK_CAM_PITCH_MIN, 0, 1) : 0;
  const desiredHoriz =
    pitch >= 0
      ? Math.cos(pitch) * params.baseDist
      : params.baseDist * (1 - 0.38 * upT);

  const horiz = Math.max(0, params.resolveHoriz(desiredHoriz));
  const camX = params.playerX + sinYaw * horiz;
  const camZ = params.playerZ + cosYaw * horiz;

  const pivotY = params.playerY + 1.40;
  let rawCamY =
    pitch >= 0
      ? pivotY + Math.sin(pitch) * params.baseDist
      : pivotY + Math.sin(pitch) * Math.min(params.baseDist * 0.24, 0.88);
  if (params.insideInterior) {
    rawCamY = Math.min(rawCamY, params.playerY + 2.65);
  }
  const camGroundY = params.groundAt(camX, camZ);
  const camY = Math.max(rawCamY, camGroundY + 0.38);

  const aheadDist = 1.2;
  const lookX = params.playerX - sinYaw * aheadDist;
  const lookZ = params.playerZ - cosYaw * aheadDist;
  const rayHoriz = horiz + aheadDist;
  const skyLift = pitch < 0 ? Math.tan(-pitch) * rayHoriz : 0;
  const lookY = params.playerY + 1.34 + skyLift;

  return { camX, camY, camZ, lookX, lookY, lookZ, horiz };
}

export function stepWalkCameraYaw(
  camYaw: number,
  camTurn: -1 | 0 | 1,
  dyaw: number,
  localX: number,
  localY: number,
  magnitude: number,
  dt: number,
): number {
  let next = Number.isFinite(camYaw) ? camYaw : 0;
  const manualYaw = (Number.isFinite(dyaw) ? dyaw : 0) + camTurn * 2.1 * dt;
  next += manualYaw;
  // Gentle auto-follow when walking laterally without manual camera drag,
  // excluding backward motion toward the camera so backing up does not spin the view.
  if (Math.abs(manualYaw) < 1e-5 && magnitude > 0.15 && localY >= -0.25 && dt > 0) {
    next -= localX * magnitude * 0.72 * dt;
  }
  return wrapAngle(next);
}

export function advanceStrideGait(gait: number, speed: number, dt: number): number {
  if (![gait, speed, dt].every(Number.isFinite) || dt <= 0 || speed <= 0) return gait;
  return (gait + speed * STRIDE_RATE * dt) % (Math.PI * 2);
}

function lerpPoint2(a: Point2, b: Point2, t: number): Point2 {
  return { z: lerp(a.z, b.z, t), y: lerp(a.y, b.y, t) };
}

function lerpPoint3(a: Point3, b: Point3, t: number): Point3 {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) };
}

function lerpLeg(a: LegPose, b: LegPose, t: number): LegPose {
  return {
    ankle: lerpPoint2(a.ankle, b.ankle, t),
    knee: lerpPoint2(a.knee, b.knee, t),
    footPitch: lerp(a.footPitch, b.footPitch, t),
    planted: t < 0.5 ? a.planted : b.planted,
  };
}

function lerpArm(a: ArmPose, b: ArmPose, t: number): ArmPose {
  return {
    shoulder: lerpPoint3(a.shoulder, b.shoulder, t),
    elbow: lerpPoint3(a.elbow, b.elbow, t),
    hand: lerpPoint3(a.hand, b.hand, t),
    swing: lerp(a.swing, b.swing, t),
    bend: lerp(a.bend, b.bend, t),
  };
}

function standingIdlePose(metrics: BodyMetrics, idleTime: number): WalkPose {
  const breathe = Math.sin(idleTime * 1.9) * 0.005;
  const sway = Math.sin(idleTime * 0.65) * 0.014;
  const hipHeight = metrics.hipHeight + breathe;
  const lean = 0.025 + Math.sin(idleTime * 1.9) * 0.006;

  const hip: Point3 = { x: sway, y: hipHeight, z: 0 };
  const spineAt = (heightAboveHip: number): Point3 => ({
    x: sway,
    y: hipHeight + Math.cos(lean) * heightAboveHip,
    z: Math.sin(lean) * heightAboveHip,
  });

  const chest = spineAt(metrics.shoulderHeight - metrics.hipHeight);
  const neck = spineAt(metrics.neckHeight - metrics.hipHeight);
  const head = spineAt(metrics.height * 0.9375 - metrics.hipHeight);

  const leftFoot: Point2 = { z: 0.035, y: metrics.ankleHeight };
  const rightFoot: Point2 = { z: -0.035, y: metrics.ankleHeight };

  const armFor = (side: -1 | 1): ArmPose => {
    const shoulder: Point3 = {
      x: chest.x + side * metrics.shoulderHalfWidth * 0.92,
      y: chest.y - metrics.headRadius * 0.16,
      z: chest.z,
    };
    const swing = 0.025 * side * Math.sin(idleTime * 0.8);
    const bend = 0.24;
    const elbow: Point3 = {
      x: shoulder.x + side * 0.015,
      y: shoulder.y - Math.cos(swing) * metrics.upperArm,
      z: shoulder.z + Math.sin(swing) * metrics.upperArm,
    };
    const hand: Point3 = {
      x: elbow.x - side * 0.01,
      y: elbow.y - Math.cos(swing + bend) * (metrics.forearm + metrics.handLength * 0.5),
      z: elbow.z + Math.sin(swing + bend) * (metrics.forearm + metrics.handLength * 0.5),
    };
    return { shoulder, elbow, hand, swing, bend };
  };

  return {
    hip,
    spine: {
      hip,
      waist: spineAt(metrics.height * 0.625 - metrics.hipHeight),
      chest,
      neck,
      head,
      hipWidth: metrics.hipHalfWidth,
      hipDepth: metrics.chestHalfDepth * 0.92,
      waistWidth: metrics.waistHalfWidth,
      waistDepth: metrics.chestHalfDepth * 0.82,
      chestWidth: metrics.chestHalfWidth,
      chestDepth: metrics.chestHalfDepth,
      shoulderWidth: metrics.shoulderHalfWidth,
      headRadius: metrics.headRadius,
    },
    lean,
    roll: sway * 0.35,
    twist: 0,
    headYaw: Math.sin(idleTime * 0.52) * 0.16,
    headPitch: Math.sin(idleTime * 0.34) * 0.04,
    legs: {
      left: {
        ankle: leftFoot,
        knee: solveKnee({ z: 0, y: hipHeight }, leftFoot, metrics.thigh, metrics.shin),
        footPitch: 0,
        planted: true,
      },
      right: {
        ankle: rightFoot,
        knee: solveKnee({ z: 0, y: hipHeight }, rightFoot, metrics.thigh, metrics.shin),
        footPitch: 0,
        planted: true,
      },
    },
    arms: {
      left: armFor(-1),
      right: armFor(1),
    },
    activity: 0,
  };
}

/** Smoothly blends a neutral grounded standing pose with the articulated walk/run cycle. */
export function playerWalkPose(
  metrics: BodyMetrics,
  gait: number,
  idleTime: number,
  moveBlend: number,
  speedRatio: number,
): WalkPose {
  const t = clamp(moveBlend, 0, 1);
  const idle = standingIdlePose(metrics, idleTime);
  if (t <= 1e-4) return idle;

  const armSwing = 0.82 + clamp(speedRatio, 0, 1.5) * 0.42;
  const active = walkPose(metrics, gait, false, idleTime, { armSwing, idlePhase: 0 });
  if (t >= 1 - 1e-4) return active;

  return {
    hip: lerpPoint3(idle.hip, active.hip, t),
    spine: {
      ...active.spine,
      hip: lerpPoint3(idle.spine.hip, active.spine.hip, t),
      waist: lerpPoint3(idle.spine.waist, active.spine.waist, t),
      chest: lerpPoint3(idle.spine.chest, active.spine.chest, t),
      neck: lerpPoint3(idle.spine.neck, active.spine.neck, t),
      head: lerpPoint3(idle.spine.head, active.spine.head, t),
    },
    lean: lerp(idle.lean, active.lean, t),
    roll: lerp(idle.roll, active.roll, t),
    twist: lerp(idle.twist, active.twist, t),
    headYaw: lerp(idle.headYaw, active.headYaw, t),
    headPitch: lerp(idle.headPitch, active.headPitch, t),
    legs: {
      left: lerpLeg(idle.legs.left, active.legs.left, t),
      right: lerpLeg(idle.legs.right, active.legs.right, t),
    },
    arms: {
      left: lerpArm(idle.arms.left, active.arms.left, t),
      right: lerpArm(idle.arms.right, active.arms.right, t),
    },
    activity: t,
  };
}
