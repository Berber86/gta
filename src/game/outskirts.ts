import { CITY_HALF_WIDTH, ROAD_START, ROAD_END, CROSS_STREETS, SIDE_STREETS } from './world.ts';

/** Flat at the city seam; hills rise smoothly beyond the suburban foreground. */
export function distanceFromCity(x: number, z: number) {
  return Math.max(0, Math.abs(x) - CITY_HALF_WIDTH, z - ROAD_START, ROAD_END - z);
}

export function outskirtsHeight(x: number, z: number) {
  const d = distanceFromCity(x, z);
  const t = Math.max(0, Math.min(1, (d - 55) / 360));
  const fade = t * t * (3 - 2 * t);
  const ridges = 54 + 18 * Math.sin(x / 110 + z / 170) + 13 * Math.sin(z / 82 - x / 155) + 8 * Math.cos(x / 55 + z / 105);
  return 0.015 + fade * Math.max(20, ridges);
}

/** Reserve views down roads and keep scenery outside the drivable area. */
export function isOutskirtsBuildingSite(x: number, z: number) {
  if (distanceFromCity(x, z) < 25) return false;
  if (z >= ROAD_END - 25 && z <= ROAD_START + 25 && CROSS_STREETS.some((road) => Math.abs(z - road) < 18)) return false;
  if (Math.abs(x) < CITY_HALF_WIDTH + 25 && SIDE_STREETS.some((road) => Math.abs(x - road) < 17)) return false;
  return true;
}
