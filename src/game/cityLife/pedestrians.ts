import { CROSS_HALF, CROSS_STREETS, ROAD_END, ROAD_START, SIDE_STREETS } from "../world.ts";
import { Random } from "../graphics/random.ts";
import { stridePhase } from "./anatomy.ts";

export interface SidewalkSegment {
  avenue: number;
  side: -1 | 1;
  x: number;
  minZ: number;
  maxZ: number;
}

/** What a person wears. Enough variety that forty of them do not read as a unit. */
export interface Outfit {
  /** Primary top (shirt, polo, blouse or knit), always worn. */
  shirt: string;
  /** A jacket/blazer/trench over it, or null on a warm evening. */
  coat: string | null;
  trousers: string;
  shoes: string;
  skin: string;
  hair: string;
  /** A bag on one shoulder, back or hand: the single most humanising prop at fifty metres. */
  bag: "none" | "tote" | "backpack" | "shoulder";
  bagColor: string;
  /** Loose or fitted; rides on top of the body build. */
  fit: number;
  /** Sculpted 3D hair silhouette: faded crop, wavy bob, cascading ponytail or clean bald crown. */
  hairStyle: "crop" | "bob" | "ponytail" | "bald";
  /** Share of the thigh covered by the coat, 0..1. */
  coatLength: number;
  /** Body proportion archetype driving shoulder-waist-hip taper. */
  archetype: "masculine" | "feminine";
  /** Full-length tailored trousers/chinos or knee-length summer shorts/skirt with bare calves. */
  bottomStyle: "trousers" | "shorts";
  /** Sleeve coverage when no outer coat is worn. */
  sleeveStyle: "long" | "rolled" | "short";
  /** Optional street cap worn when hair is not in a high ponytail. */
  hatStyle: "none" | "cap";
  hatColor: string;
  /** Reflective 3D Wayfarer/Aviator sunglasses on sunny Sunset Boulevard. */
  sunglasses: boolean;
  /** 3D wristwatch on the left wrist. */
  watch: boolean;
  /** Carries a 3D smartphone and glances at it while pausing on the pavement. */
  checksPhone: boolean;
  /** Per-person iris colour for the 3D eyeballs. */
  eyeColor: string;
}

export interface Pedestrian {
  id: number;
  segment: SidewalkSegment;
  initialDistance: number;
  direction: -1 | 1;
  speed: number;
  height: number;
  build: number;
  shirt: string;
  trousers: string;
  skin: string;
  hair: string;
  outfit: Outfit;
  /** Mirrors the way this person actually walks, so the feet do not skate. */
  strideSpeed: number;
  /** Distance from the kerb, inside the seven to eleven metre pavement band. */
  kerbOffset: number;
  /** How far this person drifts across the pavement, and how fast. */
  weaveAmplitude: number;
  weaveRate: number;
  /** Arms: a stroll, a normal walk or a brisk one. */
  armSwing: number;
  /** Hands in the pockets instead of swinging. */
  handsInPockets: boolean;
  /** This person greets the player when the car or walker is close. */
  greets: boolean;
  /** Unique offset for the idle clock, so nobody breathes in unison. */
  idlePhase: number;
  gaitOffset: number;
  walkSeconds: number;
  pauseSeconds: number;
  scheduleOffset: number;
}

export interface PedestrianPosition {
  x: number;
  z: number;
  direction: -1 | 1;
  /** Leg phase in radians from `stridePhase`, not a sine of it. */
  gait: number;
  /** Seconds of walking accumulated, the clock the rig animates against. */
  walkingTime: number;
  waiting: boolean;
}

const SHIRTS = [
  "#e4ddd0", "#9c6652", "#3e596a", "#d2c3a8",
  "#68785a", "#6e5162", "#b88d57", "#768b8d",
  "#353f4b", "#823c35", "#2e4d40", "#cbb594",
  "#4c455c", "#c97d63", "#52687a", "#ded6c6",
];
const COATS = [
  "#2e3944", "#5f4b3c", "#7b2f31", "#32373d",
  "#465343", "#8d7c60", "#293240", "#a9a08e",
];
const TROUSERS = [
  "#3f4854", "#2e3c4c", "#7a705f", "#4a5247",
  "#2f333a", "#766455", "#918d82", "#293543",
  "#5a6350", "#c2b69f",
];
const SKINS = [
  "#e3bfa3", "#d7ad8c", "#ca9672", "#b98664",
  "#9e6e52", "#8b604d", "#6d4a37", "#593b2b",
];
const HAIR = [
  "#221c18", "#3a2e25", "#564536", "#312b29",
  "#876f5c", "#b38e61", "#191716", "#6f4733",
  "#7b7772",
];
const SHOES = [
  "#e6e2d8", "#2b231f", "#3b3733", "#5c4e41",
  "#7d766b", "#222b33", "#c9c2b4", "#6b382f",
];
const BAGS = [
  "#4a3529", "#24272b", "#6e533f", "#84694f",
  "#353c34", "#5c2b29", "#cfc5b2",
];
const HATS = [
  "#333942", "#4b433b", "#645a4c", "#2b3d36",
  "#6e3531", "#c8bfa8",
];
const EYES = [
  "#4b321f", "#6b4b2d", "#3d5b6e", "#46624a",
  "#7b5531", "#241914",
];

/** A wardrobe drawn once per person; the seed makes it reproducible. */
export function createOutfit(random: {
  next(): number;
  pick<T>(items: readonly T[]): T | undefined;
  chance(probability: number): boolean;
  range(low: number, high: number): number;
}): Outfit {
  const archetype = random.chance(0.48) ? "feminine" : "masculine";
  // A third of the crowd wears a jacket, and every jacket is over its own shirt.
  const coat = random.chance(0.34) ? random.pick(COATS)! : null;
  const bagPicks = ["none", "tote", "backpack", "shoulder"] as const;
  const hairChoices = archetype === "feminine"
    ? (["bob", "ponytail", "bob", "ponytail", "crop"] as const)
    : (["crop", "crop", "bob", "bald", "ponytail"] as const);
  const hairStyle = random.pick(hairChoices)!;
  const coatLength = coat ? (random.chance(0.2) ? random.range(0.6, 0.95) : random.range(0.12, 0.42)) : 0;
  // On a warm boulevard, people without long coats often wear tailored shorts or summer chinos.
  const bottomStyle = (!coat || coatLength < 0.35) && random.chance(0.30) ? "shorts" : "trousers";
  const sleeveStyle = coat
    ? "long"
    : random.chance(0.38)
      ? "short"
      : random.chance(0.45)
        ? "rolled"
        : "long";
  const hatStyle = hairStyle !== "ponytail" && random.chance(0.20) ? "cap" : "none";

  return {
    shirt: random.pick(SHIRTS)!,
    coat,
    trousers: random.pick(TROUSERS)!,
    shoes: random.pick(SHOES)!,
    skin: random.pick(SKINS)!,
    hair: random.pick(HAIR)!,
    bag: random.pick(bagPicks)!,
    bagColor: random.pick(BAGS)!,
    fit: random.range(0.92, 1.10),
    hairStyle,
    coatLength,
    archetype,
    bottomStyle,
    sleeveStyle,
    hatStyle,
    hatColor: random.pick(HATS)!,
    sunglasses: random.chance(0.26),
    watch: random.chance(0.46),
    checksPhone: random.chance(0.32),
    eyeColor: random.pick(EYES)!,
  };
}

/** Pavement sections exclude the cross streets and the finite map edges. */
export function createSidewalkSegments(): SidewalkSegment[] {
  const intersections = [...CROSS_STREETS].sort((a, b) => b - a);
  const ranges: Array<[number, number]> = [];
  let top = ROAD_START - 2;
  for (const crossing of intersections) {
    const bottom = crossing + CROSS_HALF + 1.2;
    if (top - bottom >= 5) ranges.push([bottom, top]);
    top = crossing - CROSS_HALF - 1.2;
  }
  if (top - (ROAD_END + 2) >= 5) ranges.push([ROAD_END + 2, top]);
  const segments: SidewalkSegment[] = [];
  for (const avenue of SIDE_STREETS) {
    for (const side of [-1, 1] as const) {
      for (const [minZ, maxZ] of ranges) {
        // Pavement is 7–11 metres from each avenue centreline. Keep people
        // safely inside it, away from traffic and building facades.
        segments.push({ avenue, side, x: avenue + side * 9.1, minZ, maxZ });
      }
    }
  }
  return segments;
}

/** A fixed population per segment, with position and clothing seeded for variety. */
export function createPedestrians(seed = 48301): Pedestrian[] {
  const random = new Random(seed);
  const people: Pedestrian[] = [];
  for (const segment of createSidewalkSegments()) {
    const length = segment.maxZ - segment.minZ;
    // A crowd of six to ten per block, not a token pair: an empty pavement was
    // half of why the street felt like a model.
    const count = Math.max(4, Math.min(11, Math.round(length / 16)));
    for (let i = 0; i < count; i++) {
      const initialDistance = length * (i + 0.2 + random.range(0, 0.6)) / count;
      const outfit = createOutfit(random);
      // Walking speed and stride must agree or the foot skates.
      const speed = random.range(0.95, 1.6);
      const strideSpeed = speed;
      const heightRange = outfit.archetype === "feminine"
        ? random.range(1.56, 1.79)
        : random.range(1.66, 1.93);
      const buildRange = outfit.archetype === "feminine"
        ? random.range(0.86, 1.04)
        : random.range(0.92, 1.15);
      people.push({
        id: people.length,
        segment,
        initialDistance,
        direction: random.chance(0.5) ? 1 : -1,
        speed,
        height: heightRange,
        build: buildRange,
        shirt: outfit.shirt,
        trousers: outfit.trousers,
        skin: outfit.skin,
        hair: outfit.hair,
        outfit,
        strideSpeed,
        kerbOffset: random.range(8.1, 10.4) - 9.1,
        weaveAmplitude: random.range(0.15, 0.45),
        weaveRate: random.range(0.12, 0.3),
        armSwing: random.range(0.55, 1.25),
        handsInPockets: random.chance(0.26),
        greets: random.chance(0.18),
        idlePhase: random.range(0, Math.PI * 2),
        gaitOffset: random.range(0, Math.PI * 2),
        walkSeconds: random.range(14, 28),
        pauseSeconds: random.range(1.6, 4.2),
        scheduleOffset: random.range(0, 8),
      });
    }
  }
  return people;
}

export interface WalkingSchedule {
  walkingTime: number;
  waiting: boolean;
}

/** Each person occasionally pauses, while accumulated walking time stays continuous. */
export function walkingSchedule(elapsed: number, walkSeconds: number, pauseSeconds: number, offset: number): WalkingSchedule {
  if (![elapsed, walkSeconds, pauseSeconds, offset].every(Number.isFinite) || elapsed < 0 || walkSeconds <= 0 || pauseSeconds < 0) {
    return { walkingTime: 0, waiting: false };
  }
  const duration = walkSeconds + pauseSeconds;
  const accumulated = (time: number) => {
    const cycles = Math.floor(time / duration);
    const remainder = time - cycles * duration;
    return cycles * walkSeconds + Math.min(remainder, walkSeconds);
  };
  const origin = Math.max(0, offset);
  const phase = (elapsed + origin) % duration;
  return {
    walkingTime: accumulated(elapsed + origin) - accumulated(origin),
    waiting: pauseSeconds > 0 && phase >= walkSeconds,
  };
}

/** A triangle wave turns walkers around at the end of a block. */
export function pedestrianPosition(person: Pedestrian, elapsed: number): PedestrianPosition {
  const length = person.segment.maxZ - person.segment.minZ;
  if (!Number.isFinite(length) || length <= 0 || !Number.isFinite(elapsed)) {
    return { x: person.segment.x, z: person.segment.minZ, direction: person.direction, gait: 0, walkingTime: 0, waiting: false };
  }
  const schedule = walkingSchedule(Math.max(0, elapsed), person.walkSeconds, person.pauseSeconds, person.scheduleOffset);
  const initial = person.direction === 1 ? person.initialDistance : 2 * length - person.initialDistance;
  const travel = initial + schedule.walkingTime * person.speed;
  const period = length * 2;
  const phase = ((travel % period) + period) % period;
  const forward = phase < length;
  const distance = forward ? phase : period - phase;
  const weave = Math.sin(schedule.walkingTime * person.weaveRate + person.gaitOffset) * person.weaveAmplitude;
  return {
    x: person.segment.x + person.kerbOffset + weave,
    z: person.segment.minZ + distance,
    direction: forward ? 1 : -1,
    gait: stridePhase(schedule.walkingTime, person.strideSpeed, person.gaitOffset),
    walkingTime: schedule.walkingTime,
    waiting: schedule.waiting,
  };
}

/** Sort by distance with an id tie-break so the visible set does not flicker. */
export function nearestPedestrians(people: readonly Pedestrian[], elapsed: number, x: number, z: number, radius: number, limit: number): Pedestrian[] {
  if (![elapsed, x, z, radius, limit].every(Number.isFinite) || radius <= 0 || limit <= 0) return [];
  const radiusSquared = radius * radius;
  return people.map((person) => {
    const point = pedestrianPosition(person, elapsed);
    return { person, distance: (point.x - x) ** 2 + (point.z - z) ** 2 };
  }).filter((item) => item.distance <= radiusSquared)
    .sort((a, b) => a.distance - b.distance || a.person.id - b.person.id)
    .slice(0, Math.floor(limit))
    .map((item) => item.person);
}
