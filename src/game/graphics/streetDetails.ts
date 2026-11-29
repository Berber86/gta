import { CITY_HALF_WIDTH, CROSS_STREETS, ROAD_END, ROAD_START, SIDE_STREETS } from "../world.ts";
import { Random } from "./random.ts";

export interface RoadArrow {
  x: number;
  z: number;
  yaw: number;
  scale: number;
  kind?: "straight" | "combo" | "left";
}

export interface Drain {
  x: number;
  z: number;
  yaw: number;
}

export interface SpeedSign {
  x: number;
  z: number;
  yaw: number;
}

/** White directional arrows before each signal and mid-block, with no overlap at junctions. */
export function createRoadArrows(): RoadArrow[] {
  const arrows: RoadArrow[] = [];
  for (const avenue of SIDE_STREETS) {
    for (const cross of CROSS_STREETS) {
      for (const lane of [1.75, 5.25]) {
        const northboundZ = cross + 20;
        const southboundZ = cross - 20;
        const kind = lane > 3 ? "combo" : "left";
        if (northboundZ < ROAD_START - 2) {
          arrows.push({ x: avenue + lane, z: northboundZ, yaw: 0, scale: 1, kind });
        }
        if (southboundZ > ROAD_END + 2) {
          arrows.push({ x: avenue - lane, z: southboundZ, yaw: Math.PI, scale: 1, kind });
        }
      }
    }
    // Mid-block lane arrows along Central Blvd give continuous directional road markings.
    if (avenue === 0) {
      for (const z of [-24, -64, -84]) {
        arrows.push({ x: 1.75, z, yaw: 0, scale: 1, kind: "straight" });
        arrows.push({ x: 5.25, z, yaw: 0, scale: 1, kind: "straight" });
        arrows.push({ x: -1.75, z, yaw: Math.PI, scale: 1, kind: "straight" });
        arrows.push({ x: -5.25, z, yaw: Math.PI, scale: 1, kind: "straight" });
      }
    }
  }
  for (const z of CROSS_STREETS) {
    for (const avenue of SIDE_STREETS) {
      for (const offset of [20, 44]) {
        const left = avenue - offset;
        const right = avenue + offset;
        if (left > -CITY_HALF_WIDTH + 8) {
          arrows.push({ x: left, z: z + 2.3, yaw: -Math.PI / 2, scale: 0.9, kind: "straight" });
        }
        if (right < CITY_HALF_WIDTH - 8) {
          arrows.push({ x: right, z: z - 2.3, yaw: Math.PI / 2, scale: 0.9, kind: "straight" });
        }
      }
    }
  }
  return arrows;
}

/** Drains sit at the edge of asphalt, never in a pedestrian crossing. */
export function createDrainLayout(): Drain[] {
  const drains: Drain[] = [];
  for (const avenue of SIDE_STREETS) {
    // The central boulevard already has its original drains.
    if (avenue === 0) continue;
    for (let z = ROAD_START - 15; z > ROAD_END + 15; z -= 38) {
      if (CROSS_STREETS.some((cross) => Math.abs(z - cross) < 16)) continue;
      for (const side of [-1, 1]) drains.push({ x: avenue + side * 6.7, z, yaw: 0 });
    }
  }
  return drains;
}

/** Opposing signs face approaching traffic and stay on the pavement. */
export function createSpeedSigns(): SpeedSign[] {
  const signs: SpeedSign[] = [];
  for (const avenue of SIDE_STREETS) {
    for (const z of [-55, -205, -335, -465, -595]) {
      signs.push({ x: avenue + 7.9, z, yaw: 0 });
      signs.push({ x: avenue - 7.9, z: z - 16, yaw: Math.PI });
    }
  }
  return signs;
}

export interface StreetDebris {
  x: number;
  z: number;
  yaw: number;
  scale: number;
  tint: number;
}

/** Small, static sidewalk debris; deliberately avoids junctions and driving lanes. */
export function createSidewalkDebris(seed = 415): StreetDebris[] {
  const random = new Random(seed);
  const debris: StreetDebris[] = [];
  for (const avenue of SIDE_STREETS) {
    for (const side of [-1, 1]) {
      for (let z = ROAD_START - 5; z > ROAD_END + 5; z -= 9) {
        if (CROSS_STREETS.some((cross) => Math.abs(z - cross) < 14)) continue;
        if (random.chance(0.27)) continue;
        debris.push({
          x: avenue + side * random.range(7.5, 10.5),
          z: z + random.signed(3),
          yaw: random.range(0, Math.PI * 2),
          scale: random.range(0.12, 0.35),
          tint: random.range(0.65, 1),
        });
      }
    }
  }
  return debris;
}
