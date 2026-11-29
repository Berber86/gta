/** Shared layout for rendering, driving and the minimap, in metres. */
export type WorldScope = "full" | "district";

export const ROAD_START = 60;
export const ROAD_END = -700;
export const DISTRICT_ROAD_END = -160;
export const SIDE_STREETS = [-78, 0, 78] as const;
export const CROSS_STREETS = [35, -130, -260, -390, -520, -650] as const;
export const DISTRICT_CROSS_STREETS = [35, -130] as const;
export const CROSS_HALF = 8;
export const CITY_HALF_WIDTH = 120;
export const LANDMARKS = [
  { x: 40, z: -195, name: "Солнечная башня" },
  { x: -40, z: -455, name: "Аркадия" },
] as const;

export function roadEndForScope(scope: WorldScope = "full"): number {
  return scope === "district" ? DISTRICT_ROAD_END : ROAD_END;
}

export function crossStreetsForScope(scope: WorldScope = "full"): readonly number[] {
  return scope === "district" ? DISTRICT_CROSS_STREETS : CROSS_STREETS;
}

export function inWorldScope(z: number, scope: WorldScope = "full", margin = 0): boolean {
  if (scope === "full") return true;
  return Number.isFinite(z) && z >= DISTRICT_ROAD_END - margin && z <= ROAD_START + 25 + margin;
}

/** Streets plus curb margins; prevents driving through buildings between blocks. */
export function isDriveable(x: number, z: number, scope: WorldScope = "full") {
  const zEnd = roadEndForScope(scope);
  if (x < -CITY_HALF_WIDTH + 2 || x > CITY_HALF_WIDTH - 2 || z < zEnd + 2 || z > ROAD_START - 2) return false;
  return SIDE_STREETS.some((road) => Math.abs(x - road) <= 10.3)
    || crossStreetsForScope(scope).some((road) => Math.abs(z - road) <= 9.5);
}
