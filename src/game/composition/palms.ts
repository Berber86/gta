import { BUS_STOPS } from "./streetTrees.ts";
import { PALM_DEPTH } from "./lotSurfaces.ts";
import { crossStreetsForScope, roadEndForScope, roadStartForScope, sideStreetsForScope } from "../world.ts";
import { CROSS_HALF } from "../world.ts";

import type { WorldScope } from "../world.ts";

/**
 * One palm: where it stands, how tall it grows and how it leans. Shared by the
 * tree renderer and by the crowd, which steps around the well rather than
 * walking through the trunk.
 */
export interface PalmItem {
  x: number;
  z: number;
  h: number;
  lean: number;
  rot: number;
  seed: number;
}

/** Same linear congruential generator the texture atlas uses, kept local so the
 * palm plan does not drag the whole texture module into every test. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Radius of the stone well around the trunk, in metres. */
export const PALM_WELL_RADIUS = 0.65;

const inCrossFor = (z: number, crossList: readonly number[], margin = 0) =>
  crossList.some((c) => Math.abs(z - c) < CROSS_HALF + margin);

const cache = new Map<WorldScope, PalmItem[]>();

/** Every palm in a scope, laid out once and shared. */
export function createPalms(scope: WorldScope = "full"): PalmItem[] {
  const cached = cache.get(scope);
  if (cached) return cached;
  const zStart = roadStartForScope(scope);
  const zEnd = roadEndForScope(scope);
  const sideStreets = sideStreetsForScope(scope);
  const cross = crossStreetsForScope(scope);
  const r = rng(31);
  const arr: PalmItem[] = [];
  for (const avenue of sideStreets) for (const side of [-1, 1]) {
    const spacing = avenue === 0 ? 24 : 44;
    for (let z = zStart - 6 + (side > 0 ? 0 : spacing / 2); z > zEnd + 2; z -= spacing) {
      if (inCrossFor(z, cross, 4)) continue;
      if (avenue === 0 && BUS_STOPS.some((s) => s.side === side && Math.abs(s.z - z) < 3.8)) continue;
      const height = r();
      const leanRoll = r();
      const spin = r();
      const seed = r();
      arr.push({
        x: avenue + side * PALM_DEPTH,
        z,
        h: scope === "district" ? 11.4 + height * 7.2 : 9 + height * 4.5,
        lean: (leanRoll - 0.5) * 0.16,
        rot: spin * Math.PI * 2,
        seed: seed * 100,
      });
    }
  }
  // Frame the two district cross streets with matching tall palms at mid-block alley mouths.
  if (scope === "district") {
    const crossSpots: Array<[number, number]> = [
      [-28.8, 26.2], [28.8, 26.2], [-50.2, 26.2], [50.2, 26.2],
      [-28.8, 43.8], [28.8, 43.8], [-50.2, 43.8], [50.2, 43.8],
      [-28.8, -121.2], [28.8, -121.2], [-50.2, -121.2], [50.2, -121.2],
      [-28.8, -138.8], [-50.2, -138.8], [50.2, -138.8],
    ];
    for (const [x, z] of crossSpots) {
      arr.push({
        x,
        z,
        h: 11.0 + r() * 4.5,
        lean: (r() - 0.5) * 0.12,
        rot: r() * Math.PI * 2,
        seed: r() * 100,
      });
    }
  }
  arr.sort((a, b) => a.z - b.z);
  cache.set(scope, arr);
  return arr;
}
