import * as THREE from "three";
import { bodyMetrics, type BodyMetrics } from "../cityLife/anatomy.ts";
import { playerLocomotionPose, type PedestrianState } from "../onFoot.ts";

export interface PartTransform {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  scale: THREE.Vector3;
}

export interface HeroRigTransforms {
  pelvis: PartTransform;
  tankTop: PartTransform;
  neckShoulders: PartTransform;
  head: PartTransform;
  leftUpperArm: PartTransform;
  rightUpperArm: PartTransform;
  leftForearm: PartTransform;
  rightForearm: PartTransform;
  leftHand: PartTransform;
  rightHand: PartTransform;
  leftThigh: PartTransform;
  rightThigh: PartTransform;
  leftLowerLeg: PartTransform;
  rightLowerLeg: PartTransform;
  leftSneaker: PartTransform;
  rightSneaker: PartTransform;
}

/** Tall, broad-shouldered athletic metrics for the playable protagonist (~1.83 m). */
export const HERO_METRICS: BodyMetrics = {
  ...bodyMetrics(1.83, 1.05),
  shoulderHalfWidth: 0.212,
  hipHalfWidth: 0.094,
};

const REST_UPPER_ARM = 0.315;
const REST_FOREARM = 0.262;
const REST_THIGH = 0.432;
const REST_LOWER_LEG = 0.428;

function createPartTransform(): PartTransform {
  return {
    position: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    scale: new THREE.Vector3(1, 1, 1),
  };
}

export function createHeroRigTransforms(): HeroRigTransforms {
  return {
    pelvis: createPartTransform(),
    tankTop: createPartTransform(),
    neckShoulders: createPartTransform(),
    head: createPartTransform(),
    leftUpperArm: createPartTransform(),
    rightUpperArm: createPartTransform(),
    leftForearm: createPartTransform(),
    rightForearm: createPartTransform(),
    leftHand: createPartTransform(),
    rightHand: createPartTransform(),
    leftThigh: createPartTransform(),
    rightThigh: createPartTransform(),
    leftLowerLeg: createPartTransform(),
    rightLowerLeg: createPartTransform(),
    leftSneaker: createPartTransform(),
    rightSneaker: createPartTransform(),
  };
}

const _xAxis = new THREE.Vector3();
const _yAxis = new THREE.Vector3();
const _zAxis = new THREE.Vector3();
const _basis = new THREE.Matrix4();
const _euler = new THREE.Euler();

/**
 * Places a descending limb segment (proximal pivot at local y = 0, distal end at
 * local y = -restLength) from `proximal` to `distal` with local +Z locked toward
 * `forwardHint` so muscles, kneecaps, pockets and watch dials never twist-flip.
 */
function solveLimbSegment(
  out: PartTransform,
  proximal: THREE.Vector3,
  distal: THREE.Vector3,
  forwardHint: THREE.Vector3,
  restLength: number,
): void {
  out.position.copy(proximal);
  _yAxis.subVectors(proximal, distal);
  const length = _yAxis.length();
  if (length < 1e-5) {
    out.quaternion.identity();
    out.scale.set(1, 1, 1);
    return;
  }
  _yAxis.multiplyScalar(1 / length);

  // Right-handed basis: x = y × forward, z = x × y
  _xAxis.crossVectors(_yAxis, forwardHint);
  if (_xAxis.lengthSq() < 1e-6) {
    _xAxis.set(1, 0, 0);
  } else {
    _xAxis.normalize();
  }
  _zAxis.crossVectors(_xAxis, _yAxis).normalize();

  _basis.makeBasis(_xAxis, _yAxis, _zAxis);
  out.quaternion.setFromRotationMatrix(_basis);
  out.scale.set(1, length / restLength, 1);
}

const _shoulderPos = new THREE.Vector3();
const _elbowPos = new THREE.Vector3();
const _wristPos = new THREE.Vector3();
const _handEnd = new THREE.Vector3();
const _hipPos = new THREE.Vector3();
const _kneePos = new THREE.Vector3();
const _anklePos = new THREE.Vector3();
const _fwd = new THREE.Vector3();

/**
 * Solves full-body 3D joint articulation for the hero, adding real pelvic yaw/roll,
 * opposite thoracic/shoulder twist, idle breathing, natural arm carrying angle
 * and anatomical forearm pronation on top of the foot-planted walk/run cycle.
 */
export function solveHeroRig(
  state: Pick<PedestrianState, "speed" | "strideClock" | "idleClock"> & Partial<PedestrianState>,
  out: HeroRigTransforms = createHeroRigTransforms(),
): HeroRigTransforms {
  const fullState: PedestrianState = {
    x: state.x ?? 0,
    y: state.y ?? 0,
    z: state.z ?? 0,
    vx: state.vx ?? 0,
    vz: state.vz ?? 0,
    heading: state.heading ?? 0,
    speed: state.speed,
    sprinting: state.sprinting ?? state.speed > 2.2,
    strideClock: state.strideClock,
    idleClock: state.idleClock,
    camYaw: state.camYaw ?? 0,
    camPitch: state.camPitch ?? 0.24,
    manualLookHold: state.manualLookHold ?? 0,
    hitCooldown: state.hitCooldown ?? 0,
  };

  const pose = playerLocomotionPose(HERO_METRICS, fullState);
  const { spine } = pose;

  const moving = Math.min(1, Math.max(0, state.speed / 1.8));
  const idleShare = 1 - moving;
  const breath = Math.sin(state.idleClock * 2.1) * 0.004 * idleShare;
  const idleLookYaw = Math.sin(state.idleClock * 0.55) * 0.08 * idleShare;

  // Real counter-rotation: shoulders twist with pose.twist, hips counter-rotate opposite!
  const chestYaw = pose.twist * 0.55;
  const pelvisYaw = -pose.twist * 0.34;
  const pelvisRoll = pose.roll * 1.15;

  // 1. Pelvis / Cargo Shorts Seat + Belt
  out.pelvis.position.set(spine.hip.x, spine.hip.y, spine.hip.z);
  _euler.set(pose.lean * 0.45, pelvisYaw, pelvisRoll, "YXZ");
  out.pelvis.quaternion.setFromEuler(_euler);
  out.pelvis.scale.set(1, 1, 1);

  // 2. Ribbed Tank Top Torso (rooted at hip, aimed up through chest with breathing expansion)
  const spineDx = spine.chest.x - spine.hip.x;
  const spineDy = spine.chest.y + breath - spine.hip.y;
  const spineDz = spine.chest.z - spine.hip.z;
  const torsoPitch = Math.atan2(spineDz, spineDy);
  const torsoRoll = -Math.atan2(spineDx, spineDy) + pelvisRoll * 0.35;
  out.tankTop.position.set(spine.hip.x, spine.hip.y, spine.hip.z);
  _euler.set(torsoPitch, (pelvisYaw + chestYaw) * 0.55, torsoRoll, "YXZ");
  out.tankTop.quaternion.setFromEuler(_euler);
  const breathScale = 1 + Math.sin(state.idleClock * 2.1) * 0.009 * idleShare;
  out.tankTop.scale.set(
    breathScale,
    spineDy / (HERO_METRICS.shoulderHeight - HERO_METRICS.hipHeight),
    breathScale,
  );

  // 3. Exposed Neck, Traps, Clavicles & Metallic Chain
  out.neckShoulders.position.set(spine.chest.x, spine.chest.y + breath, spine.chest.z);
  _euler.set(pose.lean * 0.65, chestYaw, torsoRoll * 0.5, "YXZ");
  out.neckShoulders.quaternion.setFromEuler(_euler);
  out.neckShoulders.scale.set(1, 1, 1);

  // 4. Sculpted Head, Hair & Backwards Cap (stabilised gaze + subtle natural idle scan)
  out.head.position.set(spine.head.x, spine.head.y + breath * 0.8, spine.head.z);
  _euler.set(
    pose.headPitch + pose.lean * 0.18,
    chestYaw * 0.22 + idleLookYaw,
    0,
    "YXZ",
  );
  out.head.quaternion.setFromEuler(_euler);
  out.head.scale.set(1, 1, 1);

  // 5. Left (+1, +X) & Right (-1, -X) Muscular Arms, Watch/Bracelet & Hands
  const cosC = Math.cos(chestYaw);
  const sinC = Math.sin(chestYaw);
  for (const side of [1, -1] as const) {
    const srcArm = side === 1 ? pose.arms.right : pose.arms.left;
    const sxLocal = side * HERO_METRICS.shoulderHalfWidth;

    // Rotate shoulder anchor around chest centre by chestYaw
    _shoulderPos.set(
      spine.chest.x + sxLocal * cosC,
      spine.chest.y + breath - 0.014,
      spine.chest.z - sxLocal * sinC,
    );

    // Athletic carrying angle (~7.5 deg outward abduction so deltoids & lats clear the tank top!)
    const elbowAbduct = side * 0.036;
    const wristAbduct = side * (0.056 + 0.010 * idleShare);
    const armSwingZ = srcArm.elbow.z - srcArm.shoulder.z;
    const wristSwingZ = srcArm.hand.z - srcArm.shoulder.z;

    _elbowPos.set(
      _shoulderPos.x + elbowAbduct * cosC + armSwingZ * sinC,
      srcArm.elbow.y + breath * 0.5,
      _shoulderPos.z - elbowAbduct * sinC + armSwingZ * cosC,
    );

    // Relaxed natural forward rest for hands while standing (matching images.jpg!)
    const idleForwardBias = 0.034 * idleShare;
    const totalWristZ = wristSwingZ + idleForwardBias;
    _wristPos.set(
      _shoulderPos.x + wristAbduct * cosC + totalWristZ * sinC,
      srcArm.hand.y + 0.008 * idleShare,
      _shoulderPos.z - wristAbduct * sinC + totalWristZ * cosC,
    );

    // Upper-arm forward hint follows chest yaw
    _fwd.set(sinC, 0, cosC);
    const upperOut = side === 1 ? out.leftUpperArm : out.rightUpperArm;
    solveLimbSegment(upperOut, _shoulderPos, _elbowPos, _fwd, REST_UPPER_ARM);

    // Forearm forward hint adds ~28 deg natural human pronation so watch dial & dorsal hand face forward-outward!
    const pronateYaw = chestYaw - side * 0.50;
    _fwd.set(Math.sin(pronateYaw), 0, Math.cos(pronateYaw));
    const foreOut = side === 1 ? out.leftForearm : out.rightForearm;
    solveLimbSegment(foreOut, _elbowPos, _wristPos, _fwd, REST_FOREARM);

    // Hand continues forearm axis cleanly
    _handEnd.subVectors(_wristPos, _elbowPos).normalize().multiplyScalar(0.16);
    _handEnd.add(_wristPos);
    const handOut = side === 1 ? out.leftHand : out.rightHand;
    solveLimbSegment(handOut, _wristPos, _handEnd, _fwd, 0.16);
    handOut.scale.set(1, 1, 1);
  }

  // 6. Left (+1, +X) & Right (-1, -X) Cargo Shorts Legs, Calves, Socks & Sneakers
  const cosP = Math.cos(pelvisYaw);
  const sinP = Math.sin(pelvisYaw);
  for (const side of [1, -1] as const) {
    const leg = side === 1 ? pose.legs.right : pose.legs.left;
    const hxLocal = side * HERO_METRICS.hipHalfWidth;
    const stanceX = side * (HERO_METRICS.hipHalfWidth + 0.012 * idleShare);

    _hipPos.set(
      spine.hip.x + hxLocal * cosP,
      spine.hip.y + side * pelvisRoll * HERO_METRICS.hipHalfWidth,
      spine.hip.z - hxLocal * sinP,
    );
    _kneePos.set(stanceX * 0.98, leg.knee.y, leg.knee.z);
    _anklePos.set(stanceX, leg.ankle.y, leg.ankle.z);

    // Slight natural outward turnout (~4 deg: +side * 0.07 rad around Y)
    const legYaw = pelvisYaw * 0.35 + side * 0.07;
    _fwd.set(Math.sin(legYaw), 0, Math.cos(legYaw));

    const thighOut = side === 1 ? out.leftThigh : out.rightThigh;
    solveLimbSegment(thighOut, _hipPos, _kneePos, _fwd, REST_THIGH);

    const lowerOut = side === 1 ? out.leftLowerLeg : out.rightLowerLeg;
    solveLimbSegment(lowerOut, _kneePos, _anklePos, _fwd, REST_LOWER_LEG);

    const shoeOut = side === 1 ? out.leftSneaker : out.rightSneaker;
    shoeOut.position.copy(_anklePos);
    _euler.set(leg.footPitch, legYaw, 0, "YXZ");
    shoeOut.quaternion.setFromEuler(_euler);
    shoeOut.scale.set(1, 1, 1);
  }

  return out;
}

export function applyPartTransform(object: THREE.Object3D | null, tf: PartTransform): void {
  if (!object) return;
  object.position.copy(tf.position);
  object.quaternion.copy(tf.quaternion);
  object.scale.copy(tf.scale);
}
