import { SIDE_STREETS, roadEndForScope, roadStartForScope, type WorldScope } from "../world.ts";
import { outskirtsHeight } from "../outskirts.ts";
import { Random } from "../graphics/random.ts";

export interface WindowBand {
  x: number;
  y: number;
  z: number;
  width: number;
  facing: -1 | 1;
  /** Yaw that turns the plane onto this wall. */
  rotation: number;
  shade: number;
}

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

/**
 * Distant, non-drivable skyline: positioned between road-extension sightlines.
 *
 * The row used to be four towers across, three deep: it closed the boulevard with
 * a picket fence that a player could see the sky between, and past it the view was
 * flat. Four rows deep, with only the columns that fit between the cross-street
 * sightlines, gives the silhouette some variation; each row stands entirely above
 * the one in front of it, so the deck reads four deep and not one.
 */
export function createSkyline(seed = 9006, scope: WorldScope = "full"): SkylineBuilding[] {
  const random = new Random(seed);
  const result: SkylineBuilding[] = [];
  const zStart = roadStartForScope(scope);
  const zEnd = roadEndForScope(scope);
  const edgeGap = scope === "district" ? 105 : 110;
  for (const facing of [-1, 1] as const) {
    for (const row of [0, 1, 2, 3]) {
      const z = facing === -1 ? zStart + edgeGap + row * 32 : zEnd - edgeGap - row * 32;
      // Columns are only placed where the tower still clears every cross-street
      // sightline; a 16 m tower at x = 45 would stand in the roadway's view.
      for (const x of [-96, -75, -51, -26, -9, 9, 26, 51, 75, 96]
        .filter((x) => skylineClearsRoads({ x, width: 19 } as SkylineBuilding))) {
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
          // Every row behind the first has to beat the one in front of it, or it
          // is hidden and the deck stays one row deep on screen. The rise is the
          // same for every column, so the rows never cross each other.
          height: random.range(30, 46) + row * 17,
          roofHeight: random.range(2, 6),
          shade: random.range(0.78, 1),
          facing,
        });
      }
    }
  }
  return result;
}

/**
 * Window bands on the street face and both flanks.
 *
 * A band used to be one fixed fraction of the wall (0.8 of the width, 0.78 of the
 * depth) scaled to 2.1 m tall. On a 12 m tower a band is two shop windows; on a
 * 96 m facade it is one unbroken ribbon eight windows wide, and those wide towers
 * are exactly the ones at the end of the avenue. Bands are now a row of windows
 * with piers between them, so the distant frontage keeps its rhythm.
 */
// Two bays per 4.2 m: the towers stand 800 m out, where a single bay is under a
// pixel wide and the whole wall would average into flat fog.
const WINDOW_PITCH = 2.4;
const BAND_STOREY = 5.4;

/** One wall's worth of bands: a pier at each end, windows between. */
export function skylineBands(buildings: readonly SkylineBuilding[]): WindowBand[] {
  const bands: WindowBand[] = [];
  for (const building of buildings) {
    for (let y = 6; y < building.height - 3; y += BAND_STOREY) {
      // Street face: the whole width, window by window.
      const across = Math.max(1, Math.floor((building.width - 1.6) / WINDOW_PITCH));
      const pitchX = (building.width - 1.6) / across;
      for (let w = 0; w < across; w++) {
        bands.push({
          x: building.x - (building.width - 1.6) / 2 + pitchX * (w + 0.5),
          y: building.y + y,
          z: building.z + building.facing * (building.depth / 2 + 0.025),
          width: pitchX * 0.66,
          facing: building.facing,
          rotation: building.facing < 0 ? Math.PI : 0,
          shade: building.shade,
        });
      }
      // Both flanks, so the rows read as towers from the side as well.
      const flank = Math.max(1, Math.floor((building.depth - 1.6) / WINDOW_PITCH));
      const pitchZ = (building.depth - 1.6) / flank;
      for (const side of [-1, 1] as const) {
        for (let w = 0; w < flank; w++) {
          bands.push({
            x: building.x + side * (building.width / 2 + 0.025),
            y: building.y + y,
            z: building.z - (building.depth - 1.6) / 2 + pitchZ * (w + 0.5),
            width: pitchZ * 0.66,
            facing: building.facing,
            rotation: side > 0 ? Math.PI / 2 : -Math.PI / 2,
            shade: building.shade,
          });
        }
      }
    }
  }
  return bands;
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
