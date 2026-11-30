import { CITY_HALF_WIDTH, CROSS_HALF, CROSS_STREETS, ROAD_END, ROAD_START, SIDE_STREETS } from "../world.ts";
import { Random } from "./random.ts";
import { createUtilityPoles } from "../composition/utilityLines.ts";
import { createStreetLights } from "./streetLights.ts";
import { PALM_DEPTH } from "../composition/lotSurfaces.ts";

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

/** Opposing signs face approaching traffic and stay clear of poles, lamps, and palms. */
export function createSpeedSigns(): SpeedSign[] {
  const signs: SpeedSign[] = [];
  const poles = createUtilityPoles();
  const lamps = createStreetLights();
  const palmPositions: Array<{ x: number; z: number }> = [];
  for (const avenue of SIDE_STREETS) {
    for (const side of [-1, 1] as const) {
      const spacing = avenue === 0 ? 24 : 44;
      for (let z = ROAD_START - 6 + (side > 0 ? 0 : spacing / 2); z > ROAD_END + 2; z -= spacing) {
        if (CROSS_STREETS.some((c) => Math.abs(z - c) < CROSS_HALF + 4)) continue;
        palmPositions.push({ x: avenue + side * PALM_DEPTH, z });
      }
    }
  }
  const clearAt = (x: number, z: number): boolean => {
    if (z >= ROAD_START - 4 || z <= ROAD_END + 4) return false;
    if (CROSS_STREETS.some((c) => Math.abs(z - c) < CROSS_HALF + 6)) return false;
    if (poles.some((p) => Math.abs(p.x - x) < 1.8 && Math.abs(p.z - z) < 4.2)) return false;
    if (lamps.some((l) => Math.abs(l.x - x) < 1.8 && Math.abs(l.z - z) < 3.5)) return false;
    if (palmPositions.some((p) => Math.abs(p.x - x) < 1.8 && Math.abs(p.z - z) < 3.5)) return false;
    return true;
  };
  const place = (x: number, baseZ: number, yaw: number) => {
    for (const dz of [0, 5, -5, 10, -10, 15, -15]) {
      const z = baseZ + dz;
      if (clearAt(x, z)) {
        signs.push({ x, z, yaw });
        return;
      }
    }
    signs.push({ x, z: baseZ, yaw });
  };
  for (const avenue of SIDE_STREETS) {
    for (const z of [-55, -205, -335, -465, -595]) {
      place(avenue + 7.9, z, 0);
      place(avenue - 7.9, z - 16, Math.PI);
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
