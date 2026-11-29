import { CITY_HALF_WIDTH, CROSS_STREETS, ROAD_END, ROAD_START, SIDE_STREETS } from "../world.ts";
import { Random } from "./random.ts";

export interface Puddle {
  x: number;
  z: number;
  width: number;
  length: number;
  angle: number;
  brightness: number;
}

/** Non-overlapping seed layout on the drivable road surfaces, not sidewalks. */
export function createPuddles(seed = 630): Puddle[] {
  const random = new Random(seed);
  const result: Puddle[] = [];
  for (const avenue of SIDE_STREETS) {
    for (let z = ROAD_START - 8; z > ROAD_END + 8; z -= 12) {
      if (CROSS_STREETS.some((cross) => Math.abs(cross - z) < 10)) continue;
      for (let i = 0; i < 2; i++) {
        result.push({
          x: avenue + random.signed(5.2),
          z: z + random.signed(3),
          width: random.range(0.45, 1.6),
          length: random.range(1.2, 3.8),
          angle: random.signed(0.2),
          brightness: random.range(0.65, 1),
        });
      }
    }
  }
  for (const z of CROSS_STREETS) {
    for (let x = -CITY_HALF_WIDTH + 12; x < CITY_HALF_WIDTH - 12; x += 15) {
      if (SIDE_STREETS.some((avenue) => Math.abs(avenue - x) < 10)) continue;
      result.push({
        x: x + random.signed(3),
        z: z + random.signed(5),
        width: random.range(0.5, 1.4),
        length: random.range(1.4, 3.2),
        angle: Math.PI / 2 + random.signed(0.15),
        brightness: random.range(0.65, 1),
      });
    }
  }
  return result;
}
