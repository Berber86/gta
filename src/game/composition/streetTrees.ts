import { Random } from "../graphics/random.ts";
import { createBuildingLots } from "./districts.ts";
import { CROSS_HALF, CROSS_STREETS, ROAD_END, ROAD_START } from "../world.ts";
import { PAVEMENT_FAR, PAVEMENT_NEAR } from "./lotSurfaces.ts";

/** Shelters on the pavement; a tree must not grow through one. */
export const BUS_STOPS = [
  { side: 1, z: -38 }, { side: -1, z: -105 },
  { side: 1, z: -202 }, { side: -1, z: -310 },
  { side: 1, z: -450 }, { side: -1, z: -560 },
] as const;

/** Planters along the centre avenue, seeded so they stay put between reloads. */
export function streetPlanters(seed = 883) {
  const rng = new Random(seed);
  const r = () => rng.next();
  const planters: { x: number; z: number; size: number }[] = [];
  for (let z = 18; z > ROAD_END + 20; z -= 31) {
    if (inCross(z, 8) || BUS_STOPS.some((stop) => Math.abs(stop.z - z) < 7)) continue;
    const side = r() > 0.5 ? 1 : -1;
    planters.push({ x: side * 10.25, z: z + r() * 3, size: 0.8 + r() * 0.3 });
  }
  return planters;
}

export interface StreetTree {
  x: number;
  z: number;
  side: number;
  s: number;
  seed: number;
}

/** Distance from the avenue centre line to the middle of the pavement slab. */
export const TREE_OFFSET = (PAVEMENT_NEAR + PAVEMENT_FAR) / 2;
/** Half footprint a tree needs clear of any building. */
export const TREE_PAD = 2.2;
const AVENUES = [-78, 0, 78] as const;

function inCross(z: number, margin = 0) {
  return CROSS_STREETS.some((c) => Math.abs(z - c) < CROSS_HALF + margin);
}

/**
 * A street tree may only stand on pavement that no lot claims. Without this check
 * the row put twenty of twenty one trees inside a facade: the trunk vanished into
 * the wall while the crown stuck out above the roof, which read as a floating tree.
 */
/** Street furniture that already owns a patch of pavement. */
function furnitureBlocks(x: number, z: number): boolean {
  return BUS_STOPS.some((stop) => Math.abs(stop.side * 8.85 - x) < 2.6 && Math.abs(stop.z - z) < 2.8);
}

export function streetTreeFits(
  lots: readonly { x: number; z: number; w: number; d: number }[],
  x: number,
  z: number,
  pad = TREE_PAD,
): boolean {
  return !lots.some((lot) =>
    Math.min(x + pad, lot.x + lot.d / 2) - Math.max(x - pad, lot.x - lot.d / 2) > 0.1
    && Math.min(z + pad, lot.z + lot.w / 2) - Math.max(z - pad, lot.z - lot.w / 2) > 0.1);
}

/** Deterministic street tree row: both pavement sides, never overlapping a lot. */
export function streetTrees(seed = 77): StreetTree[] {
  const rng = new Random(seed);
  const r = () => rng.next();
  const lots = createBuildingLots();
  const trees: StreetTree[] = [];
  for (const avenue of AVENUES) {
    const spacing = avenue === 0 ? 44 : 88;
    for (let z = ROAD_START - 20; z > ROAD_END; z -= spacing) {
      if (inCross(z, 6)) continue;
      // Try both sides and a few offsets along the pavement before giving up on a slot.
      const sides = r() > 0.5 ? [1, -1] : [-1, 1];
      for (const side of sides) {
        const x = avenue + side * TREE_OFFSET;
        for (const shift of [0, 3, -3, 6, -6]) {
          const zz = z + shift;
          if (inCross(zz, 6) || furnitureBlocks(x, zz) || !streetTreeFits(lots, x, zz)) continue;
          trees.push({ x, z: zz, side, s: 0.9 + r() * 0.5, seed: r() * 100 });
          break;
        }
      }
    }
  }
  return trees;
}
