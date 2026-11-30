import { PALM_WELL_RADIUS, type PalmItem } from "../composition/palms.ts";

/**
 * Palm wells are 1.3 m across and stand in the middle of the pavement, so the
 * crowd used to walk straight through the trunks. People now swerve around a
 * well as they come up to it, easing in and out over a couple of metres so the
 * step never snaps sideways.
 */

/** How far either side of a well the swerve is felt. */
const REACH = 2.4;
/** Clearance kept from the centre of a well at its closest. */
export const PALM_CLEARANCE = PALM_WELL_RADIUS + 0.32;
/** Half-width of the walkable band, either side of a pavement's own centre. */
export const WALK_HALF = 1.2;
/** Bucket width for the spatial index, in metres of avenue. */
const BUCKET = 8;

export interface PalmField {
  /** Palms whose well could be within reach of `z`, nearest first. */
  near(z: number): PalmItem[];
}

export function createPalmField(palms: readonly PalmItem[]): PalmField {
  const buckets = new Map<number, PalmItem[]>();
  for (const palm of palms) {
    const key = Math.floor(palm.z / BUCKET);
    const list = buckets.get(key);
    if (list) list.push(palm);
    else buckets.set(key, [palm]);
  }
  return {
    near(z: number): PalmItem[] {
      const key = Math.floor(z / BUCKET);
      const out: PalmItem[] = [];
      for (let k = key - 1; k <= key + 1; k++) {
        const list = buckets.get(k);
        if (list) out.push(...list);
      }
      return out;
    },
  };
}

const smoothstep = (t: number) => t * t * (3 - 2 * t);

/**
 * Where a person at `x` walking past `z` actually puts their feet. `center` is
 * the middle of the strip they walk along, so the same rule works on every
 * avenue. Keeps them on the paving and eases them around any well ahead.
 */
export function walkableLine(
  x: number,
  z: number,
  center: number,
  palms: readonly PalmItem[] | PalmField,
): number {
  const near = center - WALK_HALF;
  const far = center + WALK_HALF;
  let result = Math.min(far, Math.max(near, x));
  const list: readonly PalmItem[] = Array.isArray(palms) ? palms : (palms as PalmField).near(z);
  // Two passes so a pair of wells a stride apart cannot squeeze anyone inside
  // one of them.
  for (let pass = 0; pass < 2; pass++) {
    for (const palm of list) {
      const dz = Math.abs(z - palm.z);
      if (dz >= REACH) continue;
      const want = PALM_CLEARANCE * smoothstep(1 - dz / REACH);
      const away = result - palm.x;
      if (Math.abs(away) >= want) continue;
      // Step to whichever side of the well is nearer, unless that leaves the
      // pavement; then take the other one.
      const first = away >= 0 ? palm.x + want : palm.x - want;
      const second = away >= 0 ? palm.x - want : palm.x + want;
      if (first >= near && first <= far) result = first;
      else if (second >= near && second <= far) result = second;
      else result = Math.min(far, Math.max(near, first));
    }
  }
  return result;
}
