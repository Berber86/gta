import { Random } from "../graphics/random.ts";
import { CROSS_HALF, crossStreetsForScope, type WorldScope } from "../world.ts";
import { pavementPoint, type PavementStrip } from "./lotSurfaces.ts";
import { BUS_STOPS } from "./streetTrees.ts";
import { PLAZA_SITES } from "./districts.ts";

/**
 * A pavement is not a single extruded slab. Every real one is a patchwork: a
 * repair of hot asphalt where a pipe was dug up, a few replaced slabs that never
 * weathered to the same grey, tarred cracks, oil stains, gum, service covers and
 * the damp gutter that runs along the kerb. All of that used to be missing, so
 * forty metres of pavement read as one flat, repeating rectangle.
 *
 * These are decals, not geometry: nothing here moves, so the layout is planned
 * once and instanced.
 */
export type PavementWearKind = "repair" | "slab" | "crack" | "stain" | "gum" | "leaf";

export interface PavementWear {
  id: string;
  kind: PavementWearKind;
  /** Centre in world metres. */
  x: number;
  z: number;
  /** Across the pavement and along the avenue. */
  width: number;
  length: number;
  yaw: number;
  /** Greyscale multiplier baked into the instance colour. */
  tint: number;
}

export type PavementCoverKind = "round" | "valve" | "grate";

export interface PavementCover {
  id: string;
  kind: PavementCoverKind;
  x: number;
  z: number;
  yaw: number;
  size: number;
  tint: number;
}

/** Blistered tactile paving at every kerb ramp, in the yellow the code calls for. */
export interface TactilePad {
  id: string;
  x: number;
  z: number;
  width: number;
  length: number;
  avenue: number;
  side: -1 | 1;
}

/**
 * A band of different paving: the brick apron in front of a square or a bus
 * shelter, where the city ran out of the standard slabs.
 */
export interface PavementBand {
  id: string;
  /** `edge` runs the length of the block against the shopfronts, `apron` is a
   *  patch in front of a square or a shelter. */
  kind: "edge" | "apron";
  x: number;
  z: number;
  width: number;
  length: number;
}

/** Damp run-off along the kerb; a thin strip, not a puddle. */
export interface KerbDamp {
  id: string;
  x: number;
  z: number;
  width: number;
  length: number;
  side: -1 | 1;
}

export interface PavementWearPlan {
  wear: PavementWear[];
  covers: PavementCover[];
  tactile: TactilePad[];
  kerb: KerbDamp[];
  bands: PavementBand[];
}

/** Distance from the kerb face to the middle of a strip, as a 0..1 fraction. */
function across(strip: PavementStrip, fraction: number, size = 0): number {
  return pavementPoint(strip, fraction, size);
}

/**
 * The tactile band sits one ramp-length in from the crossing, clear of the
 * pavement edge, so a wheelchair or a pram meets it before the kerb.
 */
const TACTILE_DEPTH = 0.9;
const TACTILE_SETBACK = CROSS_HALF + 1.44 + TACTILE_DEPTH / 2 + 0.02;

export function planPavementWear(
  strips: readonly PavementStrip[],
  scope: WorldScope = "full",
  seed = 6151,
): PavementWearPlan {
  const random = new Random(seed);
  const wear: PavementWear[] = [];
  const covers: PavementCover[] = [];
  const tactile: TactilePad[] = [];
  const kerb: KerbDamp[] = [];
  const bands: PavementBand[] = [];
  const crossings = crossStreetsForScope(scope);

  for (const strip of strips) {
    const top = strip.z + strip.length / 2;
    const bottom = strip.z - strip.length / 2;
    if (strip.length < 3) continue;

    // Walk the block at a human pace; a 149 m block is a lot of pavement, and a
    // uniform scatter would look like noise rather than maintenance history.
    let step = 0;
    for (let z = top - 2.2; z > bottom + 2; z -= 4.1 + random.next() * 3.4) {
      step += 1;

      if (random.chance(0.19)) {
        const width = random.range(0.8, 1.9);
        wear.push({
          id: `repair-${strip.id}-${step}`,
          kind: "repair",
          x: across(strip, random.range(0.16, 0.88), width),
          z,
          width,
          length: random.range(1.1, 2.7),
          yaw: random.range(-0.05, 0.05),
          tint: random.range(0.58, 0.78),
        });
      }
      if (random.chance(0.27)) {
        const size = random.chance(0.4) ? 2 : 1;
        const width = Math.min(strip.width - 0.3, size);
        wear.push({
          id: `slab-${strip.id}-${step}`,
          kind: "slab",
          x: across(strip, random.range(0.12, 0.9), width),
          z,
          width,
          length: size,
          yaw: 0,
          tint: random.range(0.88, 1.12),
        });
      }
      if (random.chance(0.45)) {
        const width = random.range(0.7, 1.6);
        wear.push({
          id: `crack-${strip.id}-${step}`,
          kind: "crack",
          x: across(strip, random.range(0.1, 0.94), width),
          z,
          width,
          length: random.range(1.2, 2.6),
          yaw: random.range(-0.14, 0.14),
          tint: random.range(0.6, 0.95),
        });
      }
      if (random.chance(0.32)) {
        const width = random.range(0.7, 2);
        wear.push({
          id: `stain-${strip.id}-${step}`,
          kind: "stain",
          x: across(strip, random.range(0.15, 0.9), width),
          z,
          width,
          length: random.range(1.1, 2.6),
          yaw: random.range(0, Math.PI),
          tint: random.range(0.55, 0.85),
        });
      }
      if (random.chance(0.42)) {
        // Dry leaves collect against the shopfronts and along the gutter, where
        // the wind and the sweeper leave them.
        const gutter = random.chance(0.5);
        const width = random.range(0.7, 1.5);
        wear.push({
          id: `leaf-${strip.id}-${step}`,
          kind: "leaf",
          x: across(strip, gutter ? random.range(0.02, 0.3) : random.range(0.68, 0.98), width),
          z: z + random.signed(1.2),
          width,
          length: random.range(0.7, 1.6),
          yaw: random.range(0, Math.PI * 2),
          tint: random.range(0.82, 1.14),
        });
      }
      if (random.chance(0.55)) {
        const width = random.range(0.45, 0.8);
        wear.push({
          id: `gum-${strip.id}-${step}`,
          kind: "gum",
          x: across(strip, random.range(0.28, 0.94), width),
          z: z + random.signed(1.4),
          width,
          length: random.range(0.45, 0.8),
          yaw: random.range(0, Math.PI),
          tint: random.range(0.5, 0.9),
        });
      }

      if (random.chance(0.32)) {
        const kind = random.pick(["round", "round", "valve", "grate"] as const)!;
        const size = kind === "round" ? random.range(0.62, 0.8) : kind === "grate" ? random.range(0.66, 0.86) : 0.38;
        covers.push({
          id: `cover-${strip.id}-${step}`,
          kind,
          x: across(strip, kind === "grate" ? random.range(0.04, 0.2) : random.range(0.25, 0.9), size),
          z: z + random.signed(0.9),
          yaw: kind === "valve" ? 0 : random.range(0, Math.PI),
          size,
          tint: random.range(0.7, 1),
        });
      }
    }

    // The ramp pad at each crossing that this strip actually reaches.
    for (const crossZ of crossings) {
      for (const sz of [-1, 1] as const) {
        const z = crossZ + sz * TACTILE_SETBACK;
        if (z > top - TACTILE_DEPTH / 2 - 0.1 || z < bottom + TACTILE_DEPTH / 2 + 0.1) continue;
        tactile.push({
          id: `tactile-${strip.id}-${crossZ}-${sz}`,
          x: strip.x,
          z,
          width: Math.min(strip.width - 0.7, 3.3),
          length: TACTILE_DEPTH,
          avenue: strip.avenue,
          side: strip.side,
        });
      }
    }

    // The brick band against the shopfronts: the paving changes material where
    // the shopfronts begin, and it changes back at the kerb.
    if (strip.length > 6) {
      const width = 1.5;
      bands.push({
        id: `band-edge-${strip.id}`,
        kind: "edge",
        x: pavementPoint(strip, 1 - width / 2 / strip.width, width),
        z: strip.z,
        width,
        length: strip.length - 0.35,
      });
    }

    // Brick aprons: a square and a bus shelter both get their own paving in
    // front of them, which is the sort of seam a real pavement has.
    for (const plaza of PLAZA_SITES) {
      // Every square opens onto the central boulevard, not onto a side avenue.
      if (strip.avenue !== 0 || Math.sign(plaza.x) !== strip.side) continue;
      if (Math.abs(plaza.z - strip.z) > strip.length / 2) continue;
      bands.push({
        id: `band-plaza-${strip.id}-${plaza.id}`,
        kind: "apron",
        x: strip.x,
        z: plaza.z,
        width: strip.width - 0.1,
        length: Math.min(9, plaza.length * 0.5),
      });
    }
    for (const stop of BUS_STOPS) {
      if (stop.side !== strip.side || strip.avenue !== 0) continue;
      if (Math.abs(stop.z - strip.z) > strip.length / 2) continue;
      bands.push({
        id: `band-stop-${strip.id}-${stop.z}`,
        kind: "apron",
        x: strip.x,
        z: stop.z,
        width: strip.width - 0.1,
        length: 5.2,
      });
    }

    if (strip.length > 5) {
      kerb.push({
        id: `kerb-${strip.id}`,
        x: across(strip, 0.055),
        z: strip.z,
        width: 0.5,
        length: strip.length - 0.6,
        side: strip.side,
      });
    }
  }

  return { wear, covers, tactile, kerb, bands };
}
