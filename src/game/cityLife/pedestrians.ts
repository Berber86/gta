import {
  CROSS_HALF,
  crossStreetsForScope,
  roadEndForScope,
  roadStartForScope,
  sideStreetsForScope,
  type WorldScope,
} from "../world.ts";
import { Random } from "../graphics/random.ts";
import { createPalms } from "../composition/palms.ts";
import { createBuildingLots } from "../composition/districts.ts";
import { shopDoorline } from "../storefronts/layout.ts";
import { createPalmField, walkableLine, type PalmField } from "./palmAvoidance.ts";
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
  /** Long-sleeved top, always worn. */
  shirt: string;
  /** A jacket over it, or null on a warm evening. */
  coat: string | null;
  trousers: string;
  shoes: string;
  skin: string;
  hair: string;
  /** A bag on one shoulder: the single most humanising prop at fifty metres. */
  bag: "none" | "tote" | "backpack" | "shoulder";
  /** Loose or fitted; rides on top of the body build. */
  fit: number;
  /** Hair is a cap on the skull, a bob, a ponytail or a bald crown. */
  hairStyle: "crop" | "bob" | "ponytail" | "bald";
  /** Share of the torso covered by the coat, 0..1. */
  coatLength: number;
}

export interface Pedestrian {
  id: number;
  segment: SidewalkSegment;
  /** Which world the person was planned for; palmeries differ per scope. */
  scope: WorldScope;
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
  /** This person greets the player when the car is close. */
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
  /**
   * Where the body points, as a yaw. Walking down the pavement this is 0 or PI;
   * a person who has stopped in front of a shop turns to the glass instead.
   */
  facing: number;
  /** True when the pause is a shop window rather than a rest. */
  browsing: boolean;
  /** Leg phase in radians from `stridePhase`, not a sine of it. */
  gait: number;
  /** Seconds of walking accumulated, the clock the rig animates against. */
  walkingTime: number;
  waiting: boolean;
}

const SHIRTS = ["#966453", "#405a69", "#d0c2a9", "#6c795d", "#6b5261", "#b28b58", "#788b8c", "#363f49", "#7a3b34", "#2f4b3f", "#c8b393", "#4a4458"];
const COATS = ["#2f3a44", "#5d4a3c", "#7c2f30", "#33383d", "#465243", "#8a7a5f", "#2b3340", "#a8a08f"];
const TROUSERS = ["#414953", "#303d4b", "#786e5e", "#4b5148", "#30343a", "#756456", "#8d8a80", "#2a3542"];
const SKINS = ["#d6ad8c", "#b98766", "#8b604d", "#674735", "#e1bea1", "#c49a76", "#5c3d2c"];
const HAIR = ["#292621", "#564638", "#332d2b", "#867060", "#ae8b60", "#1d1a17", "#6e5a4a"];
const SHOES = ["#261f1c", "#3a3632", "#574b40", "#7a7368", "#1a2226"];

/** A wardrobe drawn once per person; the seed makes it reproducible. */
export function createOutfit(random: {
  next(): number;
  pick<T>(items: readonly T[]): T | undefined;
  chance(probability: number): boolean;
  range(low: number, high: number): number;
}): Outfit {
  // A third of the crowd wears a jacket, and every jacket is over its own shirt.
  // On a warm evening most of those are short; an overcoat is the exception.
  const coat = random.chance(0.34) ? random.pick(COATS)! : null;
  const picks = ["none", "tote", "backpack", "shoulder"] as const;
  return {
    shirt: random.pick(SHIRTS)!,
    coat,
    trousers: random.pick(TROUSERS)!,
    shoes: random.pick(SHOES)!,
    skin: random.pick(SKINS)!,
    hair: random.pick(HAIR)!,
    bag: random.pick(picks)!,
    fit: random.range(0.9, 1.12),
    hairStyle: random.pick(["crop", "bob", "ponytail", "bald"] as const)!,
    // A jacket ends at the hip; one coat in five is long enough to cover a knee.
    coatLength: coat ? (random.chance(0.2) ? random.range(0.6, 0.95) : random.range(0.12, 0.42)) : 0,
  };
}

/** Pavement sections exclude the cross streets and the finite map edges. */
export function createSidewalkSegments(scope: WorldScope = "full"): SidewalkSegment[] {
  const intersections = [...crossStreetsForScope(scope)].sort((a, b) => b - a);
  const roadStart = roadStartForScope(scope);
  const roadEnd = roadEndForScope(scope);
  const sideStreets = sideStreetsForScope(scope);
  const ranges: Array<[number, number]> = [];
  let top = roadStart - 2;
  for (const crossing of intersections) {
    const bottom = crossing + CROSS_HALF + 1.2;
    if (top - bottom >= 5) ranges.push([bottom, top]);
    top = crossing - CROSS_HALF - 1.2;
  }
  if (top - (roadEnd + 2) >= 5) ranges.push([roadEnd + 2, top]);
  const segments: SidewalkSegment[] = [];
  for (const avenue of sideStreets) {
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
export function createPedestrians(seed = 48301, scope: WorldScope = "full"): Pedestrian[] {
  const random = new Random(seed);
  const people: Pedestrian[] = [];
  for (const segment of createSidewalkSegments(scope)) {
    const length = segment.maxZ - segment.minZ;
    // A crowd of six to ten per block, not a token pair: an empty pavement was
    // half of why the street felt like a model.
    const count = Math.max(4, Math.min(11, Math.round(length / 16)));
    for (let i = 0; i < count; i++) {
      const initialDistance = length * (i + 0.2 + random.range(0, 0.6)) / count;
      const outfit = createOutfit(random);
      // Walking speed and stride must agree or the foot skates: the rig turns a
      // stride phase of 5.4 radians per metre travelled, so the phase clock has to
      // run at the same speed the person walks. A slow person takes slower steps
      // with the same geometry, not shorter ones.
      const speed = random.range(0.95, 1.6);
      // Age and temperament show in the step length, never in a mismatch between
      // the step and the ground: the stride is only a scale on the same clock.
      const strideSpeed = speed;
      people.push({
        id: people.length,
        segment,
        scope,
        initialDistance,
        direction: random.chance(0.5) ? 1 : -1,
        speed,
        height: random.range(1.5, 1.94),
        build: random.range(0.86, 1.16),
        shirt: outfit.shirt,
        trousers: outfit.trousers,
        skin: outfit.skin,
        hair: outfit.hair,
        outfit,
        strideSpeed,
        // The pavement runs from 7 to 11.3 m off the centreline; nobody walks
        // in a perfect file, so each person keeps their own line inside it.
        kerbOffset: random.range(8.1, 10.4) - 9.1,
        weaveAmplitude: random.range(0.15, 0.45),
        weaveRate: random.range(0.12, 0.3),
        armSwing: random.range(0.55, 1.25),
        handsInPockets: random.chance(0.3),
        // One person in six looks up and waves when the car passes.
        greets: random.chance(0.17),
        idlePhase: random.range(0, Math.PI * 2),
        gaitOffset: random.range(0, Math.PI * 2),
        walkSeconds: random.range(14, 28),
        pauseSeconds: random.range(1.2, 3.5),
        scheduleOffset: random.range(0, 8),
      });
    }
  }
  return people;
}

/** A stretch of pavement with a shopfront behind it. */
export interface ShopBand {
  avenue: number;
  side: -1 | 1;
  minZ: number;
  maxZ: number;
}

const shopBands = new Map<WorldScope, ShopBand[]>();

/**
 * Where the shops actually are. A person who stops mid-block on a blank wall
 * keeps facing down the street; only a stop with a window behind it turns them.
 */
export function shopBandsFor(scope: WorldScope): ShopBand[] {
  const cached = shopBands.get(scope);
  if (cached) return cached;
  const avenues = [...sideStreetsForScope(scope)];
  const bands: ShopBand[] = [];
  for (const building of createBuildingLots()) {
    const line = shopDoorline(building);
    if (!line) continue;
    // The pavement band runs seven to eleven metres off an avenue and the wall
    // stands just past eleven and a half, on the far side from the roadway, so
    // stepping that far back from the wall along `direction` finds the avenue.
    let avenue = avenues[0];
    let best = Infinity;
    for (const candidate of avenues) {
      const gap = Math.abs(line.wallX + line.direction * 11.5 - candidate);
      if (gap < best) {
        best = gap;
        avenue = candidate;
      }
    }
    if (best > 3) continue;
    bands.push({ avenue, side: line.direction, minZ: building.z - building.w / 2, maxZ: building.z + building.w / 2 });
  }
  shopBands.set(scope, bands);
  return bands;
}

/** Is there a shopfront behind this stretch of pavement? */
export function shopBehind(scope: WorldScope, avenue: number, side: -1 | 1, z: number): boolean {
  return shopBandsFor(scope).some((band) =>
    band.avenue === avenue && band.side === side && z >= band.minZ - 0.4 && z <= band.maxZ + 0.4);
}

const palmFields = new Map<WorldScope, PalmField>();

/** One obstacle index per scope, built on first use and shared by the crowd. */
function palmField(scope: WorldScope): PalmField {
  let field = palmFields.get(scope);
  if (!field) {
    field = createPalmField(createPalms(scope));
    palmFields.set(scope, field);
  }
  return field;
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
    return { x: person.segment.x, z: person.segment.minZ, direction: person.direction, facing: person.direction === 1 ? 0 : Math.PI, browsing: false, gait: 0, walkingTime: 0, waiting: false };
  }
  const schedule = walkingSchedule(Math.max(0, elapsed), person.walkSeconds, person.pauseSeconds, person.scheduleOffset);
  const initial = person.direction === 1 ? person.initialDistance : 2 * length - person.initialDistance;
  const travel = initial + schedule.walkingTime * person.speed;
  const period = length * 2;
  const phase = ((travel % period) + period) % period;
  const forward = phase < length;
  const distance = forward ? phase : period - phase;
  // A slow drift across the pavement stops the crowd reading as a single-file
  // queue, and it never takes anyone off the kerb because the amplitude is
  // smaller than the pavement is wide.
  const weave = Math.sin(schedule.walkingTime * person.weaveRate + person.gaitOffset) * person.weaveAmplitude;
  const rawX = person.segment.x + person.kerbOffset + weave;
  const z = person.segment.minZ + distance;
  // A stop with a shop window behind it is window shopping: the body turns to
  // the glass, at a slight angle so a crowd at the frontage is not a row of
  // soldiers. Anywhere else a pause is just standing still.
  const towardWall = person.segment.side * (rawX - person.segment.x) > 0.3;
  const browsing = schedule.waiting && towardWall
    && shopBehind(person.scope, person.segment.avenue, person.segment.side, z);
  const facing = browsing
    ? person.segment.side * (Math.PI / 2 + Math.sin(person.idlePhase * 1.7) * 0.24)
    : forward ? 0 : Math.PI;
  return {
    x: walkableLine(rawX, z, person.segment.x, palmField(person.scope)),
    z,
    direction: forward ? 1 : -1,
    facing,
    browsing,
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
