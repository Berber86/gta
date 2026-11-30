import { Random } from "../graphics/random.ts";
import { buildingSeed, styleForBuilding, type BuildingInput, type BuildingStyle } from "./design.ts";
import { PANEL_PROUD } from "./facadeGeometry.ts";
import { layoutFacadeWindows, usesFacadeDetail } from "./facadeWindows.ts";

/**
 * The small things a tenant adds to a facade: a Juliet rail on a window that
 * opens onto the street, a planter box on a sill.
 *
 * Without them every opening on the avenue is the same opening. They are not
 * painted into the wall either -- a rail sits in front of the wall and a planter
 * sits on the stone, so both catch the light and move as the player walks past.
 */
export interface DressingItem {
  x: number;
  y: number;
  z: number;
  /** Per-item colour, used where one building dresses all its windows alike. */
  tint?: [number, number, number];
  /** Extent across the wall, i.e. the direction the street runs towards. */
  width: number;
  height: number;
  /** Extent along the frontage. */
  depth: number;
}

export interface FacadeDressing {
  /** Horizontal rail of a Juliet balcony, at hand height. */
  rails: DressingItem[];
  /** The two standards that carry the rail. */
  posts: DressingItem[];
  /** Timber planter standing on a sill. */
  planters: DressingItem[];
  /** The planting in the planter, a shade proud of its lip. */
  planting: DressingItem[];
  /** Pairs of timber shutters on the blocks that have them. */
  shutters: DressingItem[];
  /** Projecting balcony slabs, one per residential flat that has one. */
  balconies: DressingItem[];
  /** The rail around a balcony: front bar plus two returns. */
  balconyRails: DressingItem[];
}

const EMPTY: FacadeDressing = {
  rails: [], posts: [], planters: [], planting: [], shutters: [], balconies: [], balconyRails: [],
};

/**
 * Painted timber the shutters are drawn from. A block keeps one colour for all
 * its windows, which is how a street reads: one house green, the next oxblood.
 */
const SHUTTER_TINTS: readonly [number, number, number][] = [
  [0.24, 0.36, 0.28],
  [0.44, 0.24, 0.2],
  [0.26, 0.32, 0.4],
  [0.52, 0.45, 0.3],
  [0.32, 0.28, 0.34],
  [0.18, 0.24, 0.24],
];

/** How often a window of a given style opens onto a rail or carries a planter. */
const DRESSING: Partial<Record<BuildingStyle, { rail: number; planter: number }>> = {
  residential: { rail: 0.3, planter: 0.1 },
  masonry: { rail: 0.16, planter: 0.13 },
  "art-deco": { rail: 0.14, planter: 0.09 },
  civic: { rail: 0.07, planter: 0.05 },
  industrial: { rail: 0.04, planter: 0 },
};

/**
 * Lay the dressing out in world space. Only the modelled openings of the
 * street-wall frontage take part, because an opening deeper in the block is a
 * painted rectangle and has nothing to hang a rail on.
 */
export function planFacadeDressing(buildings: readonly BuildingInput[]): FacadeDressing {
  if (!buildings.length) return EMPTY;
  const rails: DressingItem[] = [];
  const posts: DressingItem[] = [];
  const planters: DressingItem[] = [];
  const planting: DressingItem[] = [];
  const shutters: DressingItem[] = [];
  const balconies: DressingItem[] = [];
  const balconyRails: DressingItem[] = [];
  for (const building of buildings) {
    if (!usesFacadeDetail(building)) continue;
    const style = styleForBuilding(building);
    const odds = DRESSING[style];
    if (!odds) continue;
    const windows = layoutFacadeWindows(building, style);
    if (!windows) continue;
    const random = new Random((buildingSeed(building) ^ 0x5bf03635) >>> 0);
    const { faceX, facing, rhythm } = windows;
    // Some blocks shuttered, some not: the choice is the building's, not the
    // window's, so the shutters read as one household.
    const shutterTint = random.next() < (style === "residential" ? 0.42 : 0.18)
      ? SHUTTER_TINTS[Math.floor(random.next() * SHUTTER_TINTS.length)]
      : null;
    for (const opening of windows.openings) {
      const y0 = opening.y;
      const railRoll = random.next();
      if (railRoll < odds.rail) {
        const x = faceX + facing * (PANEL_PROUD + 0.05);
        const half = opening.width / 2 + 0.05;
        rails.push({ x, y: y0 + 0.98, z: opening.z, width: 0.05, height: 0.07, depth: half * 2 });
        for (const side of [-1, 1]) {
          posts.push({ x, y: y0 + 0.52, z: opening.z + side * half, width: 0.05, height: 0.86, depth: 0.05 });
        }
      }
      if (shutterTint) {
        const leaf = Math.min(0.34, opening.width * 0.3);
        const offset = opening.width / 2 + leaf / 2 + 0.04;
        for (const side of [-1, 1]) {
          shutters.push({
            x: faceX + facing * (PANEL_PROUD + 0.03),
            y: y0 + opening.height * 0.47,
            z: opening.z + side * offset,
            width: 0.05,
            height: opening.height * 0.94,
            depth: leaf,
            tint: shutterTint,
          });
        }
      }
      // A projecting balcony: a slab under the window with a rail round it.
      // Only on flats that would plausibly have one, and never on the lowest
      // punched storey, where it would overhang the shopfront awning.
      if (style === "residential" && opening.y > 6 && random.next() < 0.22) {
        const depth = opening.width + 0.25;
        const out = 1.15;
        balconies.push({
          x: faceX + facing * (out / 2 + 0.02),
          y: y0 - 0.08,
          z: opening.z,
          width: out,
          height: 0.14,
          depth,
        });
        const railX = faceX + facing * (out - 0.02);
        balconyRails.push({ x: railX, y: y0 + 0.46, z: opening.z, width: 0.05, height: 0.9, depth });
        for (const side of [-1, 1]) {
          balconyRails.push({
            x: faceX + facing * (out / 2 + 0.02),
            y: y0 + 0.46,
            z: opening.z + side * (depth / 2 - 0.03),
            width: out,
            height: 0.9,
            depth: 0.05,
          });
        }
      }
      // A planter needs a sill to stand on.
      if (rhythm.sill <= 0) continue;
      if (random.next() >= odds.planter) continue;
      const depth = Math.min(opening.width - 0.08, 1);
      if (depth < 0.45) continue;
      const x = faceX + facing * (rhythm.sill + 0.16);
      planters.push({ x, y: y0 + 0.1, z: opening.z, width: 0.26, height: 0.2, depth });
      planting.push({ x, y: y0 + 0.28, z: opening.z, width: 0.22, height: 0.16, depth: depth * 0.9 });
    }
  }
  return { rails, posts, planters, planting, shutters, balconies, balconyRails };
}
