import { isCountrysideDriveable } from "./composition/countryside.ts";

/** Shared layout for rendering, driving and the minimap, in metres. */
export type WorldScope = "full" | "district";

export const ROAD_START = 60;
export const ROAD_END = -700;
export const DISTRICT_ROAD_START = 48;
export const DISTRICT_ROAD_END = -144;
export const SIDE_STREETS = [-78, 0, 78] as const;
export const DISTRICT_SIDE_STREETS = [0] as const;
export const CROSS_STREETS = [35, -130, -260, -390, -520, -650] as const;
export const DISTRICT_CROSS_STREETS = [35, -130] as const;
export const CROSS_HALF = 8;
export const CITY_HALF_WIDTH = 120;
export const DISTRICT_HALF_WIDTH = 67;
export const LANDMARKS = [
  { x: 40, z: -195, name: "Солнечная башня" },
  { x: -40, z: -455, name: "Аркадия" },
] as const;

export function roadStartForScope(scope: WorldScope = "full"): number {
  return scope === "district" ? DISTRICT_ROAD_START : ROAD_START;
}

export function roadEndForScope(scope: WorldScope = "full"): number {
  return scope === "district" ? DISTRICT_ROAD_END : ROAD_END;
}

export function halfWidthForScope(scope: WorldScope = "full"): number {
  return scope === "district" ? DISTRICT_HALF_WIDTH : CITY_HALF_WIDTH;
}

export function sideStreetsForScope(scope: WorldScope = "full"): readonly number[] {
  return scope === "district" ? DISTRICT_SIDE_STREETS : SIDE_STREETS;
}

export function crossStreetsForScope(scope: WorldScope = "full"): readonly number[] {
  return scope === "district" ? DISTRICT_CROSS_STREETS : CROSS_STREETS;
}

export function inWorldScope(z: number, scope: WorldScope = "full", margin = 0): boolean {
  if (scope === "full") return true;
  return Number.isFinite(z) && z >= DISTRICT_ROAD_END - margin && z <= DISTRICT_ROAD_START + margin;
}

export function inWorldScopeXZ(x: number, z: number, scope: WorldScope = "full", marginX = 0, marginZ = 0): boolean {
  if (scope === "full") return true;
  return Number.isFinite(x) && Math.abs(x) <= DISTRICT_HALF_WIDTH + marginX && inWorldScope(z, scope, marginZ);
}

/** Streets plus curb margins (and countryside highways in full-city mode). */
export function isDriveable(x: number, z: number, scope: WorldScope = "full") {
  if (isCountrysideDriveable(x, z, scope)) return true;
  const halfWidth = halfWidthForScope(scope);
  const zStart = roadStartForScope(scope);
  const zEnd = roadEndForScope(scope);
  if (x < -halfWidth + 2 || x > halfWidth - 2 || z < zEnd + 2 || z > zStart - 2) return false;
  return sideStreetsForScope(scope).some((road) => Math.abs(x - road) <= 10.3)
    || crossStreetsForScope(scope).some((road) => Math.abs(z - road) <= 9.5);
}
