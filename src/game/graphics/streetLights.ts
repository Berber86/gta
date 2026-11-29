import { CROSS_HALF, CROSS_STREETS, ROAD_END, ROAD_START, SIDE_STREETS } from "../world.ts";

export interface StreetLight {
  x: number;
  z: number;
  side: number;
  headX: number;
  headY: number;
}

export interface LightCandidate {
  light: StreetLight;
  distanceSquared: number;
}

/** One layout powers both visible fixtures and local illumination. */
export function createStreetLights(): StreetLight[] {
  const lights: StreetLight[] = [];
  for (const avenue of SIDE_STREETS) {
    const spacing = avenue === 0 ? 34 : 68;
    let index = 0;
    for (let z = ROAD_START - 1; z > ROAD_END; z -= spacing, index++) {
      if (CROSS_STREETS.some((cross) => Math.abs(z - cross) < CROSS_HALF + 3)) continue;
      const side = index % 2 === 0 ? 1 : -1;
      const x = avenue + side * 7.4;
      lights.push({ x, z, side, headX: x - side * 3.1, headY: 8.6 });
    }
  }
  return lights;
}

/** Deterministic nearest-light selection with a radius cap. */
export function closestStreetLights(
  lights: readonly StreetLight[],
  x: number,
  z: number,
  limit: number,
  radius: number,
): LightCandidate[] {
  if (![x, z, limit, radius].every(Number.isFinite) || limit <= 0 || radius <= 0) return [];
  const radiusSquared = radius * radius;
  return lights.map((light) => ({
    light,
    distanceSquared: (light.headX - x) ** 2 + (light.z - z) ** 2,
  })).filter((candidate) => candidate.distanceSquared <= radiusSquared)
    .sort((a, b) => a.distanceSquared - b.distanceSquared)
    .slice(0, Math.floor(limit));
}

/** Fade lamps near the selection radius instead of abruptly switching them off. */
export function streetLightStrength(distanceSquared: number, radius: number): number {
  if (!Number.isFinite(distanceSquared) || !Number.isFinite(radius) || radius <= 0) return 0;
  const distance = Math.sqrt(Math.max(0, distanceSquared));
  const start = radius * 0.7;
  if (distance <= start) return 1;
  return Math.max(0, Math.min(1, (radius - distance) / (radius - start)));
}
