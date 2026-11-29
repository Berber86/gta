/** Shared layout for rendering, driving and the minimap, in metres. */
export const ROAD_START = 60;
export const ROAD_END = -700;
export const SIDE_STREETS = [-78, 0, 78] as const;
export const CROSS_STREETS = [35, -130, -260, -390, -520, -650] as const;
export const CROSS_HALF = 8;
export const CITY_HALF_WIDTH = 120;
export const LANDMARKS = [
  { x: 40, z: -195, name: "Солнечная башня" },
  { x: -40, z: -455, name: "Аркадия" },
] as const;

/** Streets plus curb margins; prevents driving through buildings between blocks. */
export function isDriveable(x: number, z: number) {
  if (x < -CITY_HALF_WIDTH + 2 || x > CITY_HALF_WIDTH - 2 || z < ROAD_END + 2 || z > ROAD_START - 2) return false;
  return SIDE_STREETS.some((road) => Math.abs(x - road) <= 10.3)
    || CROSS_STREETS.some((road) => Math.abs(z - road) <= 9.5);
}
