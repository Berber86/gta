import { Random } from "../graphics/random.ts";
import { CROSS_HALF, crossStreetsForScope, type WorldScope } from "../world.ts";
import { BUS_STOPS, streetPlanters, streetTrees } from "../composition/streetTrees.ts";
import { createStreetLights } from "../graphics/streetLights.ts";
import { pavementPoint, type PavementStrip } from "../composition/lotSurfaces.ts";
import { planPavementWear } from "../composition/pavementWear.ts";
import { createBuildingLots } from "../composition/districts.ts";
import { shopDoorline } from "../storefronts/layout.ts";

/**
 * A city pavement is a working surface, not a display shelf. Two bin types, bags
 * waiting for a collection that is late, flattened cardboard against the wall,
 * crates outside a grocer and the small stuff that misses the bin are what make
 * forty metres of pavement feel used.
 */
export type BinKind = "drum" | "steel";
export type PileKind = "bags" | "cardboard" | "crate";
export type PieceKind = "cup" | "can" | "paper" | "butt";

export interface LitterBin {
  id: string;
  kind: BinKind;
  x: number;
  z: number;
  yaw: number;
  /** Body tint; the drums are municipal green, the steel boxes are plain. */
  tint: number;
}

export interface LitterPile {
  id: string;
  kind: PileKind;
  x: number;
  z: number;
  yaw: number;
  /** How many bags, sheets or crates are stacked here. */
  count: number;
  scale: number;
  tint: number;
}

export interface LitterPiece {
  id: string;
  kind: PieceKind;
  x: number;
  z: number;
  yaw: number;
  scale: number;
  tint: number;
}

export interface StreetLitterPlan {
  bins: LitterBin[];
  piles: LitterPile[];
  pieces: LitterPiece[];
}

/** Clearance a bin needs from the furniture that already owns that patch. */
const BIN_CLEARANCE = 1.5;

/** A shop threshold stays clear: bins and piles in a doorway block the walk-in. */
const DOOR_ALONG = 1.35;
const DOOR_OUT = 2.4;

/** Covers are flush steel set into the slabs; nothing rattles about on top of them. */
const COVER_CLEAR = 0.18;

export interface ShopFrontage {
  wallX: number;
  centerZ: number;
  width: number;
  doorZ: number;
  doorWidth: number;
}

let frontageCache: ShopFrontage[] | null = null;

/**
 * Every frontage in the city: where its wall runs and where its door lands,
 * planned without planning a single interior. The litter uses it to keep
 * thresholds clear and to stop piles leaning through shop windows.
 */
export function shopFrontages(): ShopFrontage[] {
  if (frontageCache) return frontageCache;
  frontageCache = [];
  for (const building of createBuildingLots()) {
    const line = shopDoorline(building);
    if (line) frontageCache.push({ wallX: line.wallX, centerZ: building.z, width: building.w, doorZ: line.doorZ, doorWidth: line.doorWidth });
  }
  return frontageCache;
}

export function planStreetLitter(
  strips: readonly PavementStrip[],
  scope: WorldScope = "full",
  seed = 2411,
): StreetLitterPlan {
  const random = new Random(seed);
  const bins: LitterBin[] = [];
  const piles: LitterPile[] = [];
  const pieces: LitterPiece[] = [];
  const lamps = createStreetLights();
  const planters = streetPlanters(883);
  const trees = streetTrees(77);
  const crossings = crossStreetsForScope(scope);
  const fronts = shopFrontages();
  const covers = planPavementWear(strips, scope).covers;

  /**
   * Everything here is measured from the avenue the strip belongs to, not from
   * the origin: the city has avenues at seventy metres, and a bin on that walk
   * is nine metres from its own centreline and not seventy.
   */
  const outFrom = (strip: PavementStrip, x: number) => Math.abs(x - strip.avenue);
  const wallOut = (front: { wallX: number }, strip: PavementStrip) => Math.abs(front.wallX - strip.avenue);

  /** A doorway in the frontage this point stands in front of. */
  const nearDoor = (strip: PavementStrip, x: number, z: number): boolean =>
    fronts.some((front) => Math.sign(front.wallX - strip.avenue) === strip.side
      && Math.abs(front.doorZ - z) < DOOR_ALONG
      && Math.abs(wallOut(front, strip) - outFrom(strip, x)) < DOOR_OUT);
  /**
   * How far the shop wall behind a point stands from its avenue centre. Nearest
   * wins, and only within a few metres: a wall two avenues away is not the wall
   * a bin is standing against.
   */
  const wallAt = (strip: PavementStrip, x: number, z: number): number => {
    let nearest = Infinity;
    let bestGap = 3.5;
    for (const front of fronts) {
      if (Math.sign(front.wallX - strip.avenue) !== strip.side) continue;
      if (Math.abs(front.centerZ - z) > front.width / 2) continue;
      const gap = Math.abs(wallOut(front, strip) - outFrom(strip, x));
      if (gap < bestGap) {
        bestGap = gap;
        nearest = wallOut(front, strip);
      }
    }
    return nearest;
  };
  /** Pulls a footprint back off the shop wall, whatever its depth on the block. */
  const offWall = (strip: PavementStrip, x: number, z: number, footprint: number): number => {
    const wall = wallAt(strip, x, z);
    if (!Number.isFinite(wall)) return x;
    const limit = wall - footprint - 0.05;
    if (outFrom(strip, x) <= limit) return x;
    return strip.avenue + strip.side * limit;
  };
  const onCover = (x: number, z: number, pad: number): boolean =>
    covers.some((cover) => Math.hypot(cover.x - x, cover.z - z) < cover.size / 2 + pad);
  /** Keeps a footprint inside the walk: the shop wall stands just past the strip. */
  const insideWalk = (strip: PavementStrip, x: number, halfWidth: number): number => {
    const edge = strip.x + strip.side * (strip.width / 2 - 0.05);
    return strip.side > 0 ? Math.min(x, edge - halfWidth) : Math.max(x, edge + halfWidth);
  };

  const blocked = (strip: PavementStrip, x: number, z: number): boolean => {
    if (BUS_STOPS.some((stop) => stop.side === strip.side && Math.abs(stop.z - z) < 4.2)) return true;
    if (lamps.some((lamp) => Math.abs(lamp.x - x) < BIN_CLEARANCE && Math.abs(lamp.z - z) < BIN_CLEARANCE)) return true;
    if (planters.some((planter) => Math.abs(planter.x - x) < BIN_CLEARANCE + 0.3 && Math.abs(planter.z - z) < BIN_CLEARANCE)) return true;
    if (trees.some((tree) => Math.abs(tree.x - x) < BIN_CLEARANCE && Math.abs(tree.z - z) < BIN_CLEARANCE)) return true;
    if (nearDoor(strip, x, z)) return true;
    if (onCover(x, z, 0.34)) return true;
    return crossings.some((cross) => Math.abs(z - cross) < CROSS_HALF + 2.4);
  };

  for (const strip of strips) {
    const top = strip.z + strip.length / 2;
    const bottom = strip.z - strip.length / 2;
    if (strip.length < 6) continue;
    // Bins stand against the shopfronts, where a shopper actually needs them.
    const binX = pavementPoint(strip, 1, 0.6);

    let stop = top - 5;
    while (stop > bottom + 3) {
      const z = stop + random.signed(1.2);
      stop -= random.range(19, 31);
      if (blocked(strip, binX, z)) continue;
      const kind: BinKind = random.chance(0.62) ? "drum" : "steel";
      bins.push({
        id: `bin-${strip.id}-${bins.length}`,
        kind,
        // A drum is 0.54 m across: keep it off the wall whatever depth this
        // building happens to stand at.
        x: offWall(strip, binX + random.signed(0.06), z, 0.3),
        z,
        yaw: random.chance(0.5) ? 0 : Math.PI,
        tint: kind === "drum" ? random.range(0.82, 1.05) : random.range(0.7, 0.95),
      });
      // Half of them have a collection waiting beside them.
      if (!random.chance(0.52)) {
        const pileKind = random.pick(["bags", "bags", "cardboard", "crate"] as const)!;
        const along = random.range(0.55, 1.15);
        const pileScale = random.range(0.85, 1.15);
        const pileZ = z + (random.chance(0.5) ? along : -along);
        // The footprint is ~0.45 m across once the bags spread; clamp it inside
        // the walk so a pile cannot lean through the shop glass, and keep the
        // doorstep free.
        const pileFootprint = 0.45 * pileScale + 0.24;
        const pileX = offWall(
          strip,
          insideWalk(strip, pavementPoint(strip, pileKind === "bags" ? 0.86 : 0.98, 0.9) + random.signed(0.1), pileFootprint),
          pileZ,
          pileFootprint,
        );
        if (nearDoor(strip, pileX, pileZ) || onCover(pileX, pileZ, 0.55)) continue;
        piles.push({
          id: `pile-${strip.id}-${piles.length}`,
          kind: pileKind,
          x: pileX,
          z: pileZ,
          yaw: random.range(0, Math.PI),
          count: pileKind === "bags" ? random.integer(2, 5) : pileKind === "cardboard" ? random.integer(2, 4) : random.integer(2, 4),
          scale: pileScale,
          tint: random.range(0.62, 1),
        });
        // Litter collects around the bin too, so put a couple of pieces with it,
        // plus the cigarette ends that accumulate wherever people stand still.
        // Around the bin, never in it: a can drawn inside a steel bin is a can
        // you can see through the lid.
        for (let i = 0; i < 2; i++) {
          const angle = random.range(0, Math.PI * 2);
          const radius = random.range(0.44, 1.05);
          const x = insideWalk(strip, binX + Math.cos(angle) * radius, 0.14);
          const pieceZ = z + Math.sin(angle) * radius;
          if (onCover(x, pieceZ, COVER_CLEAR)) continue;
          pieces.push({
            id: `piece-${strip.id}-${pieces.length}`,
            kind: random.pick(["cup", "can", "paper"] as const)!,
            x,
            z: pieceZ,
            yaw: random.range(0, Math.PI * 2),
            scale: random.range(0.8, 1.2),
            tint: random.range(0.7, 1.1),
          });
        }
        for (let i = 0; i < random.integer(3, 7); i++) {
          const x = insideWalk(strip, pavementPoint(strip, random.range(0.7, 0.98), 0.1), 0.1);
          const pieceZ = z + random.signed(1.6);
          if (Math.hypot(x - binX, pieceZ - z) < 0.42 || onCover(x, pieceZ, COVER_CLEAR)) continue;
          pieces.push({
            id: `butt-${strip.id}-${pieces.length}`,
            kind: "butt",
            x,
            z: pieceZ,
            yaw: random.range(0, Math.PI * 2),
            scale: random.range(0.8, 1.2),
            tint: random.range(0.85, 1.1),
          });
        }
      }
    }

    // Wind-driven scraps across the rest of the walk. Sparse, otherwise it reads
    // as a rubbish heap instead of a street.
    let along = top - 2.4;
    while (along - 6.4 > bottom + 2) {
      along -= random.range(3.2, 6.4);
      if (!random.chance(0.42)) continue;
      const x = pavementPoint(strip, random.range(0.08, 0.94), 0.3);
      if (crossings.some((cross) => Math.abs(along - cross) < CROSS_HALF + 1)) continue;
      if (onCover(x, along, COVER_CLEAR) || nearDoor(strip, x, along)) continue;
      pieces.push({
        id: `scrap-${strip.id}-${pieces.length}`,
        kind: random.pick(["cup", "paper", "paper", "can"] as const)!,
        x,
        z: along,
        yaw: random.range(0, Math.PI * 2),
        scale: random.range(0.7, 1.25),
        tint: random.range(0.66, 1.08),
      });
    }
  }

  // Nothing drawn inside a bin: a cup poking through a steel drum is a hole in
  // the drum, and it is the kind of overlap you cannot unsee once you spot it.
  const outsideBins = pieces.filter((piece) =>
    !bins.some((bin) => Math.hypot(bin.x - piece.x, bin.z - piece.z) < 0.44),
  );
  return { bins, piles, pieces: outsideBins };
}
