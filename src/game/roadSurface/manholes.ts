import { CITY_HALF_WIDTH, CROSS_HALF, CROSS_STREETS, ROAD_END, ROAD_START, SIDE_STREETS } from "../world.ts";
import { Random } from "../graphics/random.ts";

export interface Manhole {
  x: number;
  z: number;
  radius: number;
  rotation: number;
  shade: number;
}

/** Utility covers avoid painted lines, intersections and road edges. */
export function createManholes(seed = 6072): Manhole[] {
  const random = new Random(seed);
  const covers: Manhole[] = [];
  for (const avenue of SIDE_STREETS) {
    for (let z = ROAD_START - 28; z > ROAD_END + 16; z -= 34) {
      if (CROSS_STREETS.some((cross) => Math.abs(z - cross) < CROSS_HALF + 8)) continue;
      const side = random.chance(0.5) ? 1 : -1;
      covers.push({
        x: avenue + side * 4.85,
        z: z + random.signed(2),
        radius: random.range(0.37, 0.45),
        rotation: random.range(0, Math.PI * 2),
        shade: random.range(0.75, 1),
      });
    }
  }
  for (const cross of CROSS_STREETS) {
    for (const x of [-105, -39, 39, 105]) {
      if (Math.abs(x) >= CITY_HALF_WIDTH - 4) continue;
      covers.push({
        x: x + random.signed(2),
        z: cross + (random.chance(0.5) ? -4.8 : 4.8),
        radius: random.range(0.37, 0.45),
        rotation: random.range(0, Math.PI * 2),
        shade: random.range(0.75, 1),
      });
    }
  }
  return covers;
}
