import { ROAD_END, ROAD_START, SIDE_STREETS } from "../world.ts";
import { outskirtsHeight } from "../outskirts.ts";
import { Random } from "../graphics/random.ts";

export interface SkylineBuilding {
  x: number;
  z: number;
  y: number;
  width: number;
  depth: number;
  height: number;
  roofHeight: number;
  shade: number;
  facing: -1 | 1;
}

/** Distant, non-drivable skyline: positioned between road-extension sightlines. */
export function createSkyline(seed = 9006): SkylineBuilding[] {
  const random = new Random(seed);
  const result: SkylineBuilding[] = [];
  for (const facing of [-1, 1] as const) {
    for (const row of [0, 1, 2]) {
      const z = facing === -1 ? ROAD_START + 110 + row * 32 : ROAD_END - 110 - row * 32;
      for (const x of [-51, -26, 26, 51]) {
        const width = random.range(12, 17);
        const depth = random.range(15, 21);
        const y = Math.min(
          outskirtsHeight(x - width / 2, z - depth / 2),
          outskirtsHeight(x + width / 2, z - depth / 2),
          outskirtsHeight(x - width / 2, z + depth / 2),
          outskirtsHeight(x + width / 2, z + depth / 2),
        ) - 1;
        result.push({
          x, z, y, width, depth,
          height: random.range(32, 58) + row * 8,
          roofHeight: random.range(2, 6),
          shade: random.range(0.78, 1),
          facing,
        });
      }
    }
  }
  return result;
}

/** Keep low-rise suburb scenery away from skyline buildings, including their footprint. */
const SKYLINE_RESERVATIONS = createSkyline();

export function isSkylineReserved(x: number, z: number, margin = 0): boolean {
  if (![x, z, margin].every(Number.isFinite)) return false;
  return SKYLINE_RESERVATIONS.some((building) => Math.abs(x - building.x) < building.width / 2 + Math.max(0, margin)
    && Math.abs(z - building.z) < building.depth / 2 + Math.max(0, margin));
}

/** Check the entire footprint against each road's continuation, not just its centre. */
export function skylineClearsRoads(building: SkylineBuilding, roadHalfWidth = 7): boolean {
  return SIDE_STREETS.every((road) => Math.abs(building.x - road) >= building.width / 2 + roadHalfWidth);
}
