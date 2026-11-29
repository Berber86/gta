import { CROSS_HALF, CROSS_STREETS, ROAD_END, ROAD_START, SIDE_STREETS } from "../world.ts";
import { Random } from "../graphics/random.ts";

export interface SidewalkSegment {
  avenue: number;
  side: -1 | 1;
  x: number;
  minZ: number;
  maxZ: number;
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
  gaitOffset: number;
  walkSeconds: number;
  pauseSeconds: number;
  scheduleOffset: number;
}

export interface PedestrianPosition {
  x: number;
  z: number;
  direction: -1 | 1;
  gait: number;
  waiting: boolean;
}

const SHIRTS = ["#966453", "#405a69", "#d0c2a9", "#6c795d", "#6b5261", "#b28b58", "#788b8c", "#363f49"];
const TROUSERS = ["#414953", "#303d4b", "#786e5e", "#4b5148", "#30343a", "#756456"];
const SKINS = ["#d6ad8c", "#b98766", "#8b604d", "#674735", "#e1bea1"];
const HAIR = ["#292621", "#564638", "#332d2b", "#867060", "#ae8b60"];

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
    const count = Math.max(1, Math.min(3, Math.floor(length / 42)));
    for (let i = 0; i < count; i++) {
      const initialDistance = length * (i + 0.25 + random.range(0, 0.5)) / count;
      people.push({
        id: people.length,
        segment,
        initialDistance,
        direction: random.chance(0.5) ? 1 : -1,
        speed: random.range(0.85, 1.45),
        height: random.range(1.52, 1.91),
        build: random.range(0.88, 1.13),
        shirt: random.pick(SHIRTS)!,
        trousers: random.pick(TROUSERS)!,
        skin: random.pick(SKINS)!,
        hair: random.pick(HAIR)!,
        gaitOffset: random.range(0, Math.PI * 2),
        walkSeconds: random.range(14, 28),
        pauseSeconds: random.range(1.2, 3.5),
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
    return { x: person.segment.x, z: person.segment.minZ, direction: person.direction, gait: 0, waiting: false };
  }
  const schedule = walkingSchedule(Math.max(0, elapsed), person.walkSeconds, person.pauseSeconds, person.scheduleOffset);
  const initial = person.direction === 1 ? person.initialDistance : 2 * length - person.initialDistance;
  const travel = initial + schedule.walkingTime * person.speed;
  const period = length * 2;
  const phase = ((travel % period) + period) % period;
  const forward = phase < length;
  const distance = forward ? phase : period - phase;
  return {
    x: person.segment.x,
    z: person.segment.minZ + distance,
    direction: forward ? 1 : -1,
    gait: schedule.waiting ? 0 : Math.sin(schedule.walkingTime * person.speed * 5.4 + person.gaitOffset),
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
