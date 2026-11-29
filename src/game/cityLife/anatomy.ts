/**
 * The pedestrian rig.
 *
 * The old crowd was a mannequin for a simple reason: every limb was one rigid
 * rod hung off a joint angle, so a walk had no knees, no ankles and no feet
 * leaving the ground. What sells a person at fifty metres is the silhouette --
 * a bent knee, a heel that lifts, an elbow that folds -- so the rig solves the
 * leg as two links against a foot target that actually plants.
 *
 * Everything here is pure maths in a local frame: x is the pedestrian's right,
 * y is up, +z is the way they face. The walker's own transform does the turning.
 */

const TAU = Math.PI * 2;

/** Matches the stride frequency used by pedestrianPosition, so feet do not skate. */
export const STRIDE_RATE = 5.4;

export interface Point2 {
  /** Forward along the facing direction. */
  z: number;
  /** Up from the pavement. */
  y: number;
}

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

export interface BodyMetrics {
  height: number;
  build: number;
  thigh: number;
  shin: number;
  ankleHeight: number;
  /** Pelvis height when standing with straight legs. */
  hipHeight: number;
  shoulderHeight: number;
  neckHeight: number;
  headRadius: number;
  shoulderHalfWidth: number;
  hipHalfWidth: number;
  chestHalfWidth: number;
  chestHalfDepth: number;
  waistHalfWidth: number;
  upperArm: number;
  forearm: number;
  handLength: number;
  footLength: number;
  /** Half of a full stride, in metres. */
  stride: number;
  footLift: number;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

const mod = (value: number, period: number) => ((value % period) + period) % period;

/** Linear blend that does not care about the order of its arguments. */
const mix = (from: number, to: number, t: number) => from + (to - from) * clamp(t, 0, 1);

/**
 * Joint positions and segment lengths, scaled from a 1.75 m reference skeleton.
 * A taller person gets longer legs rather than a longer torso, which is what
 * stops the crowd reading as the same body at six sizes.
 */
export function bodyMetrics(height: number, build: number): BodyMetrics {
  const h = Number.isFinite(height) ? clamp(height, 1.2, 2.2) : 1.75;
  const b = Number.isFinite(build) ? clamp(build, 0.7, 1.45) : 1;
  // Anthropometry, as fractions of stature: hip at 0.53, knee at 0.285, ankle at
  // 0.045, shoulder at 0.815, chin at 0.87, crown at 1.0. The old rig put the
  // shoulders at 0.82 and the head straight on top of them, so the crowd had no
  // necks and read as chess pieces.
  const thigh = h * 0.245;
  const shin = h * 0.24;
  const ankleHeight = h * 0.045;
  // A knee is never locked straight in a walk, so standing height keeps a little give.
  const hipHeight = ankleHeight + (thigh + shin) * 0.985;
  return {
    height: h,
    build: b,
    thigh,
    shin,
    ankleHeight,
    hipHeight,
    shoulderHeight: h * 0.815,
    neckHeight: h * 0.862,
    // Head height (chin to crown) is about an eighth of stature: 0.125 h, so the
    // radius is its quarter of that, 0.0625 h. The old 0.071 h was a bigger head
    // than the rig's neck could carry.
    headRadius: h * 0.070,
    // Biacromial (shoulder) breadth is roughly a quarter of stature; the hips
    // a little less. The old 0.09 h gave a shoulder span of 24 cm on an adult.
    shoulderHalfWidth: h * 0.112 * b,
    hipHalfWidth: h * 0.092 * b,
    chestHalfWidth: h * 0.097 * b,
    chestHalfDepth: h * 0.065 * b,
    waistHalfWidth: h * 0.074 * b,
    upperArm: h * 0.176,
    forearm: h * 0.146,
    handLength: h * 0.052,
    footLength: h * 0.148,
    // A planted foot has to travel backwards at exactly the body's speed, or the
    // crowd skates. The phase clock runs at speed * STRIDE_RATE, so the foot's
    // half-stride over half a cycle must be one stride length: π / STRIDE_RATE.
    // Anything smaller looks like a waddle on ice.
    stride: Math.PI / STRIDE_RATE,
    footLift: h * 0.05,
  };
}

/** Where the ankle sits in the walk cycle: planted through stance, swinging through swing. */
export function footTarget(phase: number, stride: number, lift: number, ankleHeight: number): Point2 {
  const p = mod(phase, TAU);
  if (p < Math.PI) {
    const u = p / Math.PI;
    return { z: stride * (0.5 - u), y: ankleHeight };
  }
  const u = (p - Math.PI) / Math.PI;
  return { z: stride * (u - 0.5), y: ankleHeight + lift * Math.sin(Math.PI * u) };
}

/** Heel strike, flat foot, toe-off, then the toe lifts again before the next strike. */
export function footPitch(phase: number): number {
  const p = mod(phase, TAU);
  if (p < Math.PI) {
    const u = p / Math.PI;
    if (u < 0.12) return -0.3 * (1 - u / 0.12);
    if (u < 0.72) return 0;
    return 0.55 * ((u - 0.72) / 0.28);
  }
  const u = (p - Math.PI) / Math.PI;
  return 0.33 * (1 - u) + -0.3 * u;
}

/**
 * Two-link knee solve. The knee is pushed forward, which is the only way a
 * human knee bends; an unreachable target is clamped instead of snapping the
 * shin through the thigh.
 */
export function solveKnee(hip: Point2, ankle: Point2, thigh: number, shin: number): Point2 {
  const dz = ankle.z - hip.z;
  const dy = ankle.y - hip.y;
  const distance = Math.hypot(dz, dy);
  if (!Number.isFinite(distance) || distance <= 1e-6) return { z: hip.z + thigh * 0.2, y: hip.y - thigh };
  const reach = Math.min(thigh + shin - 1e-4, Math.max(Math.abs(thigh - shin) + 1e-4, distance));
  const along = (thigh * thigh - shin * shin + reach * reach) / (2 * reach);
  const across = Math.sqrt(Math.max(0, thigh * thigh - along * along));
  const uz = dz / distance;
  const uy = dy / distance;
  // Perpendicular pointing forward (+z) and, when the leg is vertical, forward too.
  const pz = -uy;
  const py = uz;
  const forward = pz >= 0 ? 1 : -1;
  return { z: hip.z + uz * along + pz * across * forward, y: hip.y + uy * along + py * across * forward };
}

export interface LegPose {
  knee: Point2;
  ankle: Point2;
  /** Radians; positive tips the toe down. */
  footPitch: number;
  /** True while the foot is carrying weight. */
  planted: boolean;
}

export interface ArmPose {
  shoulder: Point3;
  elbow: Point3;
  hand: Point3;
  /** Swing angle, 0 hanging straight down, positive forward. */
  swing: number;
  /** Elbow flexion, always positive (the joint does not hyperextend). */
  bend: number;
}

export interface SpinePose {
  /** Base of the spine, where the legs meet. */
  hip: Point3;
  /** Waist, a little higher and a little further forward than the hip. */
  waist: Point3;
  /** Chest centre at shoulder height. */
  chest: Point3;
  /** Base of the skull. */
  neck: Point3;
  /** Centre of the skull. */
  head: Point3;
  /** Half-widths and half-depths at each level, for shells. */
  hipWidth: number;
  hipDepth: number;
  waistWidth: number;
  waistDepth: number;
  chestWidth: number;
  chestDepth: number;
  shoulderWidth: number;
  headRadius: number;
}

export interface WalkPose {
  hip: Point3;
  /** The spine as anchors, so the renderer never re-derives the lean. */
  spine: SpinePose;
  /** Torso lean, radians forward. */
  lean: number;
  /** Pelvis roll towards the weight-bearing leg. */
  roll: number;
  /** Shoulder counter-rotation against the pelvis. */
  twist: number;
  headYaw: number;
  headPitch: number;
  legs: { left: LegPose; right: LegPose };
  arms: { left: ArmPose; right: ArmPose };
  /** Stride mix, 0 while standing. */
  activity: number;
}

export interface RigOptions {
  /** Arm swing multiplier: some people stroll, some have their hands in pockets. */
  armSwing: number;
  /** Lateral sway and idle drift, unique per person so a crowd never marches in step. */
  idlePhase: number;
  /**
   * Hands in pockets. Half the people standing at a crossing do this, and it is
   * the cheapest possible cure for a crowd that looks like it is on parade.
   */
  handsInPockets?: boolean;
  /**
   * A greeting wave. Two people per pavement know each other; one of them
   * raises a hand for a second. It is the only thing in the scene that reacts
   * to the player, and it costs nothing but an angle.
   */
  wave?: number;
}

/** Point on the arm chain, given the shoulder and two joint angles. */
function armChain(shoulder: Point3, swing: number, bend: number, upperArm: number, forearm: number, handLength: number) {
  const elbow = {
    x: shoulder.x,
    y: shoulder.y - Math.cos(swing) * upperArm,
    z: shoulder.z + Math.sin(swing) * upperArm,
  };
  const fore = swing + bend;
  const hand = {
    x: shoulder.x,
    y: elbow.y - Math.cos(fore) * (forearm + handLength * 0.5),
    z: elbow.z + Math.sin(fore) * (forearm + handLength * 0.5),
  };
  return { elbow, hand };
}

/**
 * The full body pose for one instant. `phase` runs 0..2π over a stride; `idle`
 * is a slow clock in seconds for the things that happen while standing still.
 */
export function walkPose(
  metrics: BodyMetrics,
  phase: number,
  waiting: boolean,
  idle: number,
  options: RigOptions,
): WalkPose {
  const left = footTarget(phase + Math.PI, metrics.stride, metrics.footLift, metrics.ankleHeight);
  const right = footTarget(phase, metrics.stride, metrics.footLift, metrics.ankleHeight);
  const stanceLeft = mod(phase + Math.PI, TAU) < Math.PI;
  const stanceRight = mod(phase, TAU) < Math.PI;

  // The pelvis rides on whichever leg can reach the ground: when a walker's legs
  // are spread the body drops, which is the bob nobody draws and everybody feels.
  const reach = (metrics.thigh + metrics.shin) * 0.985;
  const heightFor = (foot: Point2) => foot.y + Math.sqrt(Math.max(0.0004, reach * reach - foot.z * foot.z));
  const support = waiting ? Math.min(heightFor(left), heightFor(right)) : Math.min(
    stanceLeft ? heightFor(left) : Infinity,
    stanceRight ? heightFor(right) : Infinity,
  );
  const hipHeight = Number.isFinite(support) ? support : heightFor(left);

  const sway = waiting
    ? Math.sin(idle * 0.55 + options.idlePhase) * 0.035
    : Math.sin(phase) * metrics.hipHalfWidth * 0.22;
  const roll = waiting
    ? Math.sin(idle * 0.55 + options.idlePhase) * 0.02
    : Math.sin(phase) * 0.045 * (stanceLeft ? -1 : 1);
  const lean = waiting ? 0.02 : 0.045 + Math.cos(phase * 2) * 0.008;

  const hip = { x: sway, y: hipHeight, z: 0 };
  // The spine tips forward as one piece from the hip; the shoulders and head ride
  // on it, and the arms hang from the leaned shoulders rather than from a flagpole.
  const spineAt = (heightAboveHip: number): Point3 => ({
    x: sway,
    y: hipHeight + Math.cos(lean) * heightAboveHip,
    z: Math.sin(lean) * heightAboveHip,
  });
  const chest = spineAt(metrics.shoulderHeight - metrics.hipHeight);
  const neck = spineAt(metrics.neckHeight - metrics.hipHeight);
  // Head centre, so the crown lands on the person's height and the chin clears
  // the shoulders: 0.9375 h is 1 - 0.0625 h above the hip once the lean is undone.
  const head = spineAt(metrics.height * 0.9375 - metrics.hipHeight);
  const legPose = (foot: Point2, planted: boolean, footPhase: number): LegPose => ({
    ankle: foot,
    knee: solveKnee({ z: 0, y: hipHeight }, foot, metrics.thigh, metrics.shin),
    footPitch: planted ? footPitch(footPhase) : footPitch(footPhase) * 0.8,
    planted,
  });

  // Arms swing against the legs. Using the foot's own position keeps the two in
  // phase without a second trigonometry, and mirrors itself on the left.
  // An arm swings about 22 degrees either side of vertical in an ordinary walk.
  // Anything past that and the crowd looks like it is marching or skiing.
  const swingFor = (foot: Point2) => clamp(-(foot.z / metrics.stride) * 0.85 * options.armSwing, -0.42, 0.42);
  const rightSwing = waiting ? 0.03 : swingFor(right);
  const leftSwing = waiting ? 0.03 : swingFor(left);
  // An elbow is never straight and never hyperextends: it folds on the forward
  // swing and stays a little bent on the way back.
  const bendFor = (swing: number) => 0.16 + Math.max(0, swing) * 0.62 + (waiting ? 0.1 : 0);
  const armFor = (side: -1 | 1, swing: number): ArmPose => {
    const shoulder = { x: chest.x + side * metrics.shoulderHalfWidth * 0.92, y: chest.y - metrics.headRadius * 0.16, z: chest.z };
    // Pockets: the upper arm hangs almost still and the forearm folds back and
    // inwards, so the hand disappears into the coat instead of swinging free.
    if (options.handsInPockets && waiting === false) {
      const pocketSwing = swing * 0.25;
      const bend = 1.02;
      const elbow = {
        x: shoulder.x,
        y: shoulder.y - Math.cos(pocketSwing) * metrics.upperArm,
        z: shoulder.z + Math.sin(pocketSwing) * metrics.upperArm,
      };
      const hand = {
        x: shoulder.x - side * metrics.handLength * 0.15,
        y: elbow.y - metrics.forearm * 0.34,
        z: elbow.z + metrics.forearm * 0.26,
      };
      return { shoulder, elbow, hand, swing: pocketSwing, bend };
    }
    const bend = bendFor(swing);
    const { elbow, hand } = armChain(shoulder, swing, bend, metrics.upperArm, metrics.forearm, metrics.handLength);
    return { shoulder, elbow, hand, swing, bend };
  };

  // Greeting: the right arm comes up beside the head and rocks from the elbow.
  const waving = !waiting && (options.wave ?? 0) > 0 ? clamp(options.wave ?? 0, 0, 1) : 0;

  // While standing, people look around; while walking, the head holds the way ahead.
  const headYaw = waiting ? Math.sin(idle * 0.31 + options.idlePhase) * 0.42 : Math.sin(phase * 0.5 + options.idlePhase) * 0.05;
  const headPitch = waiting ? Math.sin(idle * 0.19 + options.idlePhase * 2) * 0.06 : -0.02;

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
    roll,
    twist: waiting ? 0 : -rightSwing * 0.35,
    headYaw,
    headPitch,
    legs: {
      left: legPose(left, stanceLeft || waiting, phase + Math.PI),
      right: legPose(right, stanceRight || waiting, phase),
    },
    arms: (() => {
      const left = armFor(-1, leftSwing);
      const right = armFor(1, rightSwing);
      if (waving <= 0) return { left, right };
      const shoulder = right.shoulder;
      // Blend from the walking swing into a raised arm, so the hand never jumps.
      const raised = { x: shoulder.x + metrics.shoulderHalfWidth * 0.35, y: shoulder.y - metrics.upperArm * 0.12, z: shoulder.z - metrics.upperArm * 0.22 };
      const elbow = {
        x: mix(shoulder.x, raised.x + metrics.upperArm * 0.38, waving),
        y: mix(right.elbow.y, raised.y + metrics.upperArm * 0.72, waving),
        z: mix(right.elbow.z, raised.z, waving),
      };
      const waveAngle = Math.sin(idle * 7.5) * 0.42 * waving;
      const hand = {
        x: elbow.x + Math.sin(waveAngle) * metrics.forearm * 1.05,
        y: elbow.y + Math.cos(waveAngle) * metrics.forearm * 1.05,
        z: elbow.z - metrics.forearm * 0.18,
      };
      return {
        left,
        right: { shoulder, elbow, hand, swing: right.swing, bend: 1.1 + Math.abs(waveAngle) },
      };
    })(),
    activity: waiting ? 0 : 1,
  };
}

/** Phase of the stride in radians, from a walking clock and speed. */
export function stridePhase(walkingTime: number, speed: number, offset: number): number {
  if (![walkingTime, speed, offset].every(Number.isFinite)) return 0;
  return mod(walkingTime * Math.max(0, speed) * STRIDE_RATE + offset, TAU);
}
