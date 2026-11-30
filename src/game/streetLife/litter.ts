import { Random } from "../graphics/random.ts";
import { CROSS_HALF, crossStreetsForScope, type WorldScope } from "../world.ts";
import { BUS_STOPS, streetPlanters, streetTrees } from "../composition/streetTrees.ts";
import { createStreetLights } from "../graphics/streetLights.ts";
import { pavementPoint, type PavementStrip } from "../composition/lotSurfaces.ts";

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

  const blocked = (x: number, z: number, side: -1 | 1): boolean => {
    if (BUS_STOPS.some((stop) => stop.side === side && Math.abs(stop.z - z) < 4.2)) return true;
    if (lamps.some((lamp) => Math.abs(lamp.x - x) < BIN_CLEARANCE && Math.abs(lamp.z - z) < BIN_CLEARANCE)) return true;
    if (planters.some((planter) => Math.abs(planter.x - x) < BIN_CLEARANCE + 0.3 && Math.abs(planter.z - z) < BIN_CLEARANCE)) return true;
    if (trees.some((tree) => Math.abs(tree.x - x) < BIN_CLEARANCE && Math.abs(tree.z - z) < BIN_CLEARANCE)) return true;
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
      if (blocked(binX, z, strip.side)) continue;
      const kind: BinKind = random.chance(0.62) ? "drum" : "steel";
      bins.push({
        id: `bin-${strip.id}-${bins.length}`,
        kind,
        x: binX + random.signed(0.06),
        z,
        yaw: random.chance(0.5) ? 0 : Math.PI,
        tint: kind === "drum" ? random.range(0.82, 1.05) : random.range(0.7, 0.95),
      });
      // Half of them have a collection waiting beside them.
      if (!random.chance(0.52)) {
        const pileKind = random.pick(["bags", "bags", "cardboard", "crate"] as const)!;
        const along = random.range(0.55, 1.15);
        piles.push({
          id: `pile-${strip.id}-${piles.length}`,
          kind: pileKind,
          x: pavementPoint(strip, pileKind === "bags" ? 0.86 : 0.98, 0.9) + random.signed(0.1),
          z: z + (random.chance(0.5) ? along : -along),
          yaw: random.range(0, Math.PI),
          count: pileKind === "bags" ? random.integer(2, 5) : pileKind === "cardboard" ? random.integer(2, 4) : random.integer(2, 4),
          scale: random.range(0.85, 1.15),
          tint: random.range(0.62, 1),
        });
        // Litter collects around the bin too, so put a couple of pieces with it,
        // plus the cigarette ends that accumulate wherever people stand still.
        for (let i = 0; i < 2; i++) {
          pieces.push({
            id: `piece-${strip.id}-${pieces.length}`,
            kind: random.pick(["cup", "can", "paper"] as const)!,
            x: pavementPoint(strip, 0.86, 0.6) + random.signed(0.5),
            z: z + random.signed(1.3),
            yaw: random.range(0, Math.PI * 2),
            scale: random.range(0.8, 1.2),
            tint: random.range(0.7, 1.1),
          });
        }
        for (let i = 0; i < random.integer(3, 7); i++) {
          pieces.push({
            id: `butt-${strip.id}-${pieces.length}`,
            kind: "butt",
            x: pavementPoint(strip, random.range(0.7, 0.98), 0.1),
            z: z + random.signed(1.6),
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

  return { bins, piles, pieces };
}
