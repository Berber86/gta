import { CITY_HALF_WIDTH, CROSS_HALF, CROSS_STREETS, ROAD_END, ROAD_START, SIDE_STREETS } from "../world.ts";
import { Random } from "../graphics/random.ts";

export type WearKind = "patch" | "crack" | "tire" | "stain" | "seam";
export type RoadAxis = "avenue" | "cross";

export interface RoadWear {
  kind: WearKind;
  axis: RoadAxis;
  x: number;
  z: number;
  width: number;
  length: number;
  opacity: number;
  tint: number;
}

export interface WearBatch {
  key: string;
  kind: WearKind;
  section: number;
  items: RoadWear[];
}

const KINDS: readonly WearKind[] = ["patch", "crack", "tire", "stain", "seam"];
const AVENUE_LANES = [-5.45, -1.75, 1.75, 5.45] as const;
const CROSS_LANES = [-5, -2.5, 2.5, 5] as const;

/** Keep even the longest decal clear of crossing paint, stop lines and junctions. */
function clearOfCrossing(position: number, length: number, centres: readonly number[]): boolean {
  return centres.every((centre) => Math.abs(position - centre) >= CROSS_HALF + 6.5 + length / 2);
}

function dimensions(kind: WearKind, random: Random): { width: number; length: number; opacity: number } {
  switch (kind) {
    case "patch": return { width: random.range(0.9, 1.5), length: random.range(1.8, 3.5), opacity: random.range(0.45, 0.7) };
    case "crack": return { width: random.range(0.8, 1.4), length: random.range(2.4, 4.4), opacity: random.range(0.38, 0.65) };
    case "tire": return { width: random.range(0.65, 1.0), length: random.range(4, 7), opacity: random.range(0.2, 0.4) };
    case "stain": return { width: random.range(0.5, 1.0), length: random.range(0.8, 1.8), opacity: random.range(0.22, 0.44) };
    case "seam": return { width: random.range(1.1, 1.6), length: random.range(1.8, 3.8), opacity: random.range(0.32, 0.52) };
  }
}

/** Reproducible details distributed on individual lanes instead of one central strip. */
export function createRoadWear(seed = 75013): RoadWear[] {
  const random = new Random(seed);
  const result: RoadWear[] = [];
  for (const avenue of SIDE_STREETS) {
    for (const lane of AVENUE_LANES) {
      for (let z = ROAD_START - 12; z > ROAD_END + 12; z -= 22) {
        if (random.chance(0.2)) continue;
        const kind = KINDS[random.integer(0, KINDS.length)];
        const style = dimensions(kind, random);
        const location = z + random.signed(3);
        if (!clearOfCrossing(location, style.length, CROSS_STREETS)) continue;
        if (location - style.length / 2 < ROAD_END || location + style.length / 2 > ROAD_START) continue;
        result.push({
          kind,
          axis: "avenue",
          x: avenue + lane + random.signed(0.22),
          z: location,
          ...style,
          tint: random.range(0.78, 1),
        });
      }
    }
  }
  for (const cross of CROSS_STREETS) {
    for (const lane of CROSS_LANES) {
      for (let x = -CITY_HALF_WIDTH + 10; x < CITY_HALF_WIDTH - 10; x += 19) {
        if (random.chance(0.25)) continue;
        const kind = KINDS[random.integer(0, KINDS.length)];
        const style = dimensions(kind, random);
        const location = x + random.signed(2);
        if (!clearOfCrossing(location, style.length, SIDE_STREETS)) continue;
        if (Math.abs(location) + style.length / 2 > CITY_HALF_WIDTH) continue;
        result.push({
          kind,
          axis: "cross",
          x: location,
          z: cross + lane + random.signed(0.18),
          ...style,
          tint: random.range(0.78, 1),
        });
      }
    }
  }
  return result;
}

/** Use short world-space sections so offscreen details can be culled. */
export function batchRoadWear(items: readonly RoadWear[], sectionSize = 100): WearBatch[] {
  if (!Number.isFinite(sectionSize) || sectionSize <= 0) throw new Error("Road wear section must be positive");
  const batches = new Map<string, WearBatch>();
  for (const item of items) {
    const section = Math.floor(item.z / sectionSize);
    const key = `${section}:${item.kind}`;
    let batch = batches.get(key);
    if (!batch) {
      batch = { key, kind: item.kind, section, items: [] };
      batches.set(key, batch);
    }
    batch.items.push(item);
  }
  return [...batches.values()].sort((a, b) => a.key.localeCompare(b.key));
}
