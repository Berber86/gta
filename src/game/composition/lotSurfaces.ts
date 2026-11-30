import {
  CITY_HALF_WIDTH,
  ROAD_END,
  ROAD_START,
  SIDE_STREETS,
  roadEndForScope,
  roadStartForScope,
  sideStreetsForScope,
  type WorldScope,
} from "../world.ts";
import { Random } from "../graphics/random.ts";
import { createBuildingLots, createCityBlocks, overlapsPlaza, PLAZA_SITES } from "./districts.ts";

/**
 * Block interiors used to be two enormous planes of one flat colour, which is
 * what made the city look like billboards on a diorama. They are now paving with
 * a parking court, a back-yard lawn and service alleys, so every gap between
 * buildings reads as a place rather than a void.
 */
export type LotSurfaceKind = "paving" | "parking" | "lawn" | "alley";

export interface LotSurface {
  id: string;
  kind: LotSurfaceKind;
  side: -1 | 1;
  block: number;
  /** Centre in world metres. */
  x: number;
  z: number;
  width: number;
  length: number;
}

export interface ParkingStall {
  x: number;
  z: number;
  /** Facing along z, like the avenue. */
  angle: number;
}

/** Bands are measured from the avenue centre and never overlap each other. */
export const STREET_ROW_FRONT = 11.3;
export const PARKING_NEAR = 17.4;
export const PARKING_FAR = 30.8;
export const LAWN_NEAR = 32.2;
export const LAWN_FAR = 49.8;
export const REAR_BAND_FAR = 63.6;
export const INNER_END = 66.8;
export const EDGE_START = 90.2;
export const EDGE_END = CITY_HALF_WIDTH - 1;

function band(id: string, kind: LotSurfaceKind, side: -1 | 1, block: number, near: number, far: number, centreZ: number, length: number): LotSurface {
  return { id, kind, side, block, x: side * (near + far) / 2, z: centreZ, width: far - near, length };
}

/**
 * Each block interior is split into adjacent bands: a strip between the street
 * row and the mid-block row, a parking court, a lawn, a strip closed by the rear
 * row, and the service alley. No two surfaces overlap, so nothing z-fights.
 */
/**
 * The pavement used to be built per block in City.tsx, so every cross street cut
 * through it and left a paving slab lying across the roadway. Pavement is now
 * described here, next to the courtyards, as strips per avenue side and block:
 * it stops at the kerb of a cross street and the corners stay walkable.
 */
export interface PavementStrip {
  id: string;
  /** Avenue centre line this strip belongs to. */
  avenue: number;
  side: -1 | 1;
  block: number;
  /** Centre in world metres. */
  x: number;
  z: number;
  /** Width across the avenue, length along it. */
  width: number;
  length: number;
}

/** Kerb line: pavement runs from the roadway edge to the building frontage. */
export const PAVEMENT_NEAR = 7;
export const PAVEMENT_FAR = 11.3;
/** Centre of a pavement strip, measured from the avenue centre. */
export const PAVEMENT_MID = (PAVEMENT_NEAR + PAVEMENT_FAR) / 2;
/** Top face of a paving slab, in metres above the road. */
export const PAVEMENT_TOP = 0.15;
/**
 * Where a palm stands: centred in the pavement band, not on the kerb line. The
 * old 7.6 m offset put the trunk half a metre from the kerb with its root flare
 * hanging over the gutter, and the trunk itself started at road level, so the
 * flare was inside the stone.
 */
export const PALM_DEPTH = (PAVEMENT_NEAR + PAVEMENT_FAR) / 2;

/**
 * A point across a pavement strip, clamped so that something `size` metres wide
 * centred there still fits on the paving. `fraction` runs 0 at the kerb to 1 at
 * the shopfronts.
 */
export function pavementPoint(strip: PavementStrip, fraction: number, size = 0): number {
  const limit = Math.max(0, strip.width / 2 - size / 2 - 0.02);
  const offset = Math.max(-limit, Math.min(limit, (fraction - 0.5) * strip.width));
  return strip.x + strip.side * offset;
}

export function createPavements(): PavementStrip[] {
  const strips: PavementStrip[] = [];
  const width = PAVEMENT_FAR - PAVEMENT_NEAR;
  createCityBlocks().forEach(([top, bottom]: [number, number], block: number) => {
    const from = Math.min(top, ROAD_START);
    const to = Math.max(bottom, ROAD_END);
    if (from - to <= 0.5) return;
    for (const avenue of SIDE_STREETS) {
      for (const side of [-1, 1] as const) {
        strips.push({
          id: `walk-${avenue}-${block}-${side}`,
          avenue,
          side,
          block,
          x: avenue + side * PAVEMENT_MID,
          z: (from + to) / 2,
          width,
          length: from - to,
        });
      }
    }
  });
  return strips.sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * Pavement clipped to one scope: the compact district keeps the central avenue
 * and the two blocks around the start of the map, so nothing is drawn seventy
 * metres past the end of the drivable road.
 */
export function createPavementsForScope(scope: WorldScope = "full"): PavementStrip[] {
  const avenues = new Set<number>(sideStreetsForScope(scope));
  const zStart = roadStartForScope(scope);
  const zEnd = roadEndForScope(scope);
  const strips: PavementStrip[] = [];
  for (const strip of createPavements()) {
    if (!avenues.has(strip.avenue)) continue;
    const top = Math.min(strip.z + strip.length / 2, zStart);
    const bottom = Math.max(strip.z - strip.length / 2, zEnd);
    if (top - bottom <= 0.5) continue;
    strips.push({ ...strip, z: (top + bottom) / 2, length: top - bottom });
  }
  return strips;
}

/** Buildings are needed to place fences in the gaps between them. */
const buildings = createBuildingLots();

export function createLotSurfaces(): LotSurface[] {
  const surfaces: LotSurface[] = [];
  createCityBlocks().forEach(([top, bottom]: [number, number], block: number) => {
    const shortLength = Math.min(top, ROAD_START) - Math.max(bottom, ROAD_END);
    if (shortLength <= 0) return;
    const centreZ = (Math.min(top, ROAD_START) + Math.max(bottom, ROAD_END)) / 2;
    for (const side of [-1, 1] as const) {
      surfaces.push(band(`inner-${block}-${side}`, "paving", side, block, PARKING_FAR, LAWN_NEAR, centreZ, shortLength));
      surfaces.push(band(`parking-${block}-${side}`, "parking", side, block, PARKING_NEAR, PARKING_FAR, centreZ, Math.max(6, shortLength - 4)));
      surfaces.push(band(`lawn-${block}-${side}`, "lawn", side, block, LAWN_NEAR, LAWN_FAR, centreZ, Math.max(8, shortLength - 8)));
      surfaces.push(band(`rear-${block}-${side}`, "paving", side, block, LAWN_FAR, INNER_END - 3.2, centreZ, shortLength));
      surfaces.push(band(`alley-${block}-${side}`, "alley", side, block, INNER_END - 3.2, INNER_END, centreZ, shortLength));
      surfaces.push(band(`edge-${block}-${side}`, "paving", side, block, EDGE_START, EDGE_END, centreZ, shortLength));
    }
  });
  // Deterministic ordering keeps batching and tests stable across reloads.
  return surfaces.sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * Half the length of a parked car, shared with the batch that draws them: the
 * stall layout below is only correct if the two agree on how much room a car
 * needs. A stall is 3.1 m of kerb, so neighbouring cars overlap in depth.
 */
export const BODY_HALF_LENGTH = 2.35;
export const BODY_HALF_WIDTH = 0.9;
const STALL_PITCH = 3.1;

/** Stalls along both edges of a parking court, clear of the kerbs. */
export function parkingStalls(surface: LotSurface): ParkingStall[] {
  if (surface.kind !== "parking") return [];
  const stalls: ParkingStall[] = [];
  const offset = surface.width / 2 - 1.5;
  // A stall has to hold the whole car: the old 1.9 m inset at the high end was
  // smaller than a car's 2.35 m half, so the first and last cars of every court
  // hung over the lawn behind it. The painted line was short enough that nobody
  // noticed until there were cars in the stalls.
  const clearance = BODY_HALF_LENGTH + 0.15;
  const first = surface.z + surface.length / 2 - clearance;
  const last = surface.z - surface.length / 2 + clearance;
  for (const side of [-1, 1]) {
    const stallX = surface.x + side * offset;
    for (let z = first; z >= last; z -= STALL_PITCH) {
      const footprint = { x: stallX, z, d: BODY_HALF_WIDTH * 2, w: BODY_HALF_LENGTH * 2 };
      if (PLAZA_SITES.some((plaza) => overlapsPlaza(footprint, plaza, 0.8))) continue;
      stalls.push({ x: stallX, z, angle: 0 });
    }
  }
  return stalls;
}

/** A car asleep in a stall. `angle` is a yaw in radians about the world Y axis. */
export interface ParkedCar extends ParkingStall {
  color: string;
  /** How carefully it was left: 0 dead centre, 1 crooked enough to notice. */
  careless: number;
  /** Determined by the stall, not by the clock, so a car stays put across reloads. */
  seed: number;
}

/**
 * Cars parked in the courts. Nothing was parked anywhere before: the courts were
 * painted asphalt with white stall lines and not a single car in 808 stalls,
 * which is what made every courtyard read as an empty painted diagram.
 *
 * Most stalls stay empty, because a full court is a car park and not a street.
 * The colour comes from the paint shop palette rather than the seed alone, so a
 * court reads as a handful of different cars rather than one repeated model.
 */
const PARKED_COLORS = ["#1b1f2a", "#c7c9cc", "#6b1d1d", "#1f3a63", "#2f2f2f", "#8a6d3b", "#e8e6e1", "#294d2a", "#4a4a52", "#7d3f24"];

export function parkedCars(surfaces: readonly LotSurface[] = createLotSurfaces(), seed = 57): ParkedCar[] {
  const random = new Random(seed);
  const cars: ParkedCar[] = [];
  for (const surface of surfaces) {
    // Side courts get one parked car in five stalls; the courtyard in the middle
    // of a block is half a block long, so the same density fills more of it.
    for (const stall of parkingStalls(surface)) {
      if (!random.chance(0.2)) continue;
      cars.push({
        ...stall,
        color: random.pick(PARKED_COLORS)! ?? PARKED_COLORS[0],
        careless: random.next(),
        seed: random.next() * 100,
      });
    }
  }
  return cars;
}

/** Back-yard trees: one per inner block, kept off the parking court. */
export function backyardTrees(seed = 33): Array<{ x: number; z: number; scale: number }> {
  const random = new Random(seed);
  const trees: Array<{ x: number; z: number; scale: number }> = [];
  for (const surface of createLotSurfaces()) {
    if (surface.kind !== "lawn") continue;
    const count = Math.max(1, Math.round(surface.length / 34));
    for (let i = 0; i < count; i++) {
      trees.push({
        x: surface.x + (random.next() - 0.5) * (surface.width - 4),
        z: surface.z + surface.length / 2 - 6 - (i + random.next()) * (surface.length - 10) / count,
        scale: 0.75 + random.next() * 0.5,
      });
    }
  }
  return trees;
}

/**
 * Low walls and railings close the rear courtyards. They are decoration: the
 * drivable area is unchanged, so a fence can never trap the player.
 */
export interface CourtyardFence {
  x: number;
  z: number;
  /** Length along z. */
  length: number;
  side: -1 | 1;
}

/** Free gaps between buildings along a line, so a fence never grows through a wall. */
function freeSpans(side: -1 | 1, z: number, length: number, x: number, margin = 0.6): Array<[number, number]> {
  const blocks = buildings.filter((lot) => Math.sign(lot.x) === side
    && Math.abs(Math.abs(lot.x) - x) < lot.d / 2 + 0.34 + margin)
    .map((lot) => [lot.z - lot.w / 2 - margin, lot.z + lot.w / 2 + margin] as [number, number])
    .sort((a, b) => a[0] - b[0]);
  const spans: Array<[number, number]> = [];
  let cursor = z - length / 2;
  const end = z + length / 2;
  for (const [from, to] of blocks) {
    if (to <= cursor) continue;
    if (from >= end) break;
    if (from > cursor) spans.push([cursor, from]);
    cursor = Math.max(cursor, to);
  }
  if (cursor < end) spans.push([cursor, end]);
  return spans.filter(([from, to]) => to - from > 2.5);
}

export function courtyardFences(): CourtyardFence[] {
  const fences: CourtyardFence[] = [];
  for (const surface of createLotSurfaces()) {
    if (surface.kind !== "alley") continue;
    // The fence runs along the inner edge of the service alley, only in the gaps
    // between buildings, so it reads as a closed yard instead of a crossed wall.
    for (const [from, to] of freeSpans(surface.side, surface.z, surface.length, Math.abs(surface.x))) {
      fences.push({
        x: surface.side * (INNER_END - 0.35),
        z: (from + to) / 2,
        length: Math.min(12, to - from),
        side: surface.side,
      });
    }
  }
  return fences;
}

/** Corridors that must stay clear: used by tests and by the layout itself. */
export const LOT_CORRIDORS = {
  avenues: SIDE_STREETS,
  inner: [STREET_ROW_FRONT, INNER_END],
  parking: [PARKING_NEAR, PARKING_FAR],
  lawn: [LAWN_NEAR, LAWN_FAR],
  edge: [EDGE_START, EDGE_END],
} as const;
