import { Random } from "../graphics/random.ts";
import { createSidewalkSegments } from "./pedestrians.ts";
import { PLAZA_SITES } from "../composition/districts.ts";
import { inWorldScopeXZ, type WorldScope } from "../world.ts";

/**
 * Pigeons are the cheapest thing in a city that reads as life: a knot of them
 * pecking at something on the pavement, a few half-running out of the way. They
 * are placed in flocks so they look like they found food, not like sprinkles.
 */
export type PigeonStyle = "peck" | "walk" | "stand";

export interface Pigeon {
  id: number;
  /** Where the bird lives; a flutter or a wander never takes it further. */
  x: number;
  z: number;
  /** Height of the surface it stands on: pavement, or plaza paving. */
  ground: number;
  /** Facing, radians, 0 = down the avenue. */
  yaw: number;
  scale: number;
  /** 0 = pale blue-grey, 1 = dark slate; a couple are piebald. */
  tint: number;
  style: PigeonStyle;
  /** Clock offset so a flock does not peck in unison. */
  phase: number;
  /** Seconds between flutter-hops; 0 means this one stays on its feet. */
  flightGap: number;
  /** How far a flutter takes it, in metres. */
  hop: number;
  /** How high it gets at the top of the hop. */
  hopHeight: number;
  /** Sideways drift of the walk cycle, metres. */
  drift: number;
  /** Pecking or bobbing rate. */
  rate: number;
  /** The paving this bird is allowed to retreat across when it is startled. */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export interface PigeonPose {
  x: number;
  z: number;
  y: number;
  yaw: number;
  /** Nose-down pitch while pecking, radians. */
  pitch: number;
  /** 0 = wings folded, 1 = fully raised. */
  wing: number;
  flying: boolean;
}

/** Plaza paving sits a little below the kerb, so a bird there must stand lower. */
const PLAZA_TOP = 0.035;
const PAVEMENT_TOP = 0.15;

function groundAt(x: number, z: number): number {
  const onPlaza = PLAZA_SITES.some((plaza) =>
    Math.abs(x - plaza.x) < plaza.width / 2 - 0.6 && Math.abs(z - plaza.z) < plaza.length / 2 - 0.6);
  return onPlaza ? PLAZA_TOP : PAVEMENT_TOP;
}

export function createPigeons(seed = 5107, scope: WorldScope = "full"): Pigeon[] {
  const random = new Random(seed);
  const birds: Pigeon[] = [];

  interface FlockBounds {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  }

  const addFlock = (cx: number, cz: number, radius: number, size: number, area: FlockBounds) => {
    const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
    // The flock owns a patch of paving, not the whole block: a bird that is put
    // up retreats a step or two and stops, the way a real one does.
    const bounds: FlockBounds = {
      minX: Math.max(area.minX, cx - radius * 1.5),
      maxX: Math.min(area.maxX, cx + radius * 1.5),
      minZ: Math.max(area.minZ, cz - radius * 1.5),
      maxZ: Math.min(area.maxZ, cz + radius * 1.5),
    };
    for (let i = 0; i < size; i++) {
      const angle = random.range(0, Math.PI * 2);
      const distance = Math.sqrt(random.next()) * radius;
      // A flock spills where it likes, but a bird is never left standing on a
      // different surface height than the one it was built on.
      const x = clamp(cx + Math.cos(angle) * distance, bounds.minX, bounds.maxX);
      const z = clamp(cz + Math.sin(angle) * distance, bounds.minZ, bounds.maxZ);
      const style = random.pick(["peck", "peck", "peck", "walk", "stand"] as const)!;
      birds.push({
        id: birds.length,
        x,
        z,
        ground: groundAt(x, z),
        // Birds in a flock face roughly the same way, the way real ones do.
        yaw: angle + Math.PI / 2 + random.signed(0.7),
        scale: random.range(0.88, 1.12),
        // Most are the same blue-grey; a few are slate-dark and a few piebald pale.
        tint: random.chance(0.1) ? 0.44 : random.chance(0.07) ? 1.14 : random.range(0.86, 1.04),
        style,
        phase: random.range(0, 100),
        // Most pigeons will flutter out of the way eventually; a few never do.
        flightGap: random.chance(0.78) ? random.range(7, 24) : 0,
        hop: random.range(0.5, 1.6),
        hopHeight: random.range(0.28, 0.7),
        drift: style === "walk" ? random.range(0.25, 0.6) : random.range(0.04, 0.14),
        rate: random.range(0.7, 1.5),
        bounds,
      });
    }
  };

  // One flock per stretch of pavement that runs past shops; the pavements are
  // where the food is, and the groups read along the whole avenue.
  for (const segment of createSidewalkSegments(scope)) {
    const length = segment.maxZ - segment.minZ;
    if (length < 8) continue;
    // A long block gets two knots of birds, the way a street with a bakery and a
    // bench does; a short one gets a single flock most of the time.
    const flocks = length > 45 ? 2 : random.chance(0.82) ? 1 : 0;
    for (let i = 0; i < flocks; i++) {
      const z = segment.minZ + random.range(3, length - 3);
      const x = segment.x + random.range(-0.9, 0.9);
      const band = segment.side > 0
        ? { minX: segment.avenue + 7.2, maxX: segment.avenue + 11.1 }
        : { minX: segment.avenue - 11.1, maxX: segment.avenue - 7.2 };
      addFlock(x, z, 1.7, random.integer(5, 11), {
        ...band,
        minZ: segment.minZ + 0.6,
        maxZ: segment.maxZ - 0.6,
      });
    }
  }

  // Plazas are where people eat lunch, so they get the biggest flocks on the open
  // boulevard-side forecourt clear of central towers, fountains and corner planters.
  for (const plaza of PLAZA_SITES) {
    if (!inWorldScopeXZ(plaza.x, plaza.z, scope, -4, -4)) continue;
    const streetDir = plaza.x < 0 ? 1 : -1;
    const forecourtMinX = streetDir > 0 ? plaza.x + 4.0 : plaza.x - 10.4;
    const forecourtMaxX = streetDir > 0 ? plaza.x + 10.4 : plaza.x - 4.0;
    addFlock(
      plaza.x + streetDir * random.range(5.6, 8.2),
      plaza.z + random.range(-3.2, 3.2),
      2.1,
      random.integer(6, 11),
      {
        minX: forecourtMinX,
        maxX: forecourtMaxX,
        minZ: plaza.z - 5.2,
        maxZ: plaza.z + 5.2,
      },
    );
  }

  return birds;
}

/**
 * Everything a pigeon does is a slow loop: a bob, a peck deep enough to reach the
 * ground, a drift while walking, and now and then a flutter that lifts it a
 * hand's width and puts it back down. Pure, so the component only has to feed it
 * a clock.
 */
export function pigeonPose(pigeon: Pigeon, elapsed: number): PigeonPose {
  const t = elapsed * pigeon.rate + pigeon.phase;
  const cycle = pigeon.flightGap > 0
    ? ((elapsed + pigeon.phase * 3.1) % pigeon.flightGap + pigeon.flightGap) % pigeon.flightGap
    : Number.POSITIVE_INFINITY;
  const flying = cycle < 1.15;
  const hopPhase = flying ? cycle / 1.15 : 0;

  if (flying) {
    // Out and back, so the bird lands where it took off: no path finding, and no
    // pigeon wandering into a shop window.
    const arc = Math.sin(Math.PI * hopPhase);
    return {
      x: pigeon.x + Math.cos(pigeon.yaw) * pigeon.hop * arc,
      z: pigeon.z - Math.sin(pigeon.yaw) * pigeon.hop * arc,
      y: pigeon.ground + arc * pigeon.hopHeight,
      yaw: pigeon.yaw,
      pitch: -0.16 * Math.sin(Math.PI * hopPhase * 2),
      wing: Math.abs(Math.sin(elapsed * 26 + pigeon.phase)),
      flying: true,
    };
  }

  if (pigeon.style === "peck") {
    // A short, sharp dip with a pause between: a sine alone looks like a nodding
    // dashboard ornament.
    const bite = Math.pow(Math.max(0, Math.sin(t * 2.1)), 10);
    const settle = Math.pow(Math.max(0, Math.sin(t * 0.7)), 4);
    return {
      x: pigeon.x + Math.sin(t * 0.21) * pigeon.drift * 0.35,
      z: pigeon.z + Math.cos(t * 0.17) * pigeon.drift * 0.35,
      y: pigeon.ground - bite * 0.012,
      yaw: pigeon.yaw + Math.sin(t * 0.23) * 0.24,
      pitch: -1.02 * bite - 0.06 * settle,
      wing: 0,
      flying: false,
    };
  }

  if (pigeon.style === "walk") {
    // Step, step, pause: the gait only advances while the sine is above zero.
    const gait = Math.max(0, Math.sin(t * 0.9));
    const step = Math.abs(Math.sin(t * 7.4));
    return {
      x: pigeon.x + Math.sin(t * 0.9) * pigeon.drift,
      z: pigeon.z + Math.cos(t * 0.63) * pigeon.drift * 0.6,
      y: pigeon.ground + step * 0.008 * gait,
      yaw: pigeon.yaw + Math.sin(t * 0.9) * 0.5,
      pitch: 0.05 + step * 0.05 * gait,
      wing: 0,
      flying: false,
    };
  }

  const breathe = Math.sin(t * 1.05);
  return {
    x: pigeon.x + Math.sin(t * 0.13) * pigeon.drift,
    z: pigeon.z + Math.cos(t * 0.11) * pigeon.drift,
    y: pigeon.ground + Math.max(0, breathe) * 0.004,
    yaw: pigeon.yaw + Math.sin(t * 0.19) * 0.18,
    pitch: -0.02 + breathe * 0.02,
    wing: 0,
    flying: false,
  };
}
