import { CITY_HALF_WIDTH, ROAD_START, ROAD_END, CROSS_STREETS, SIDE_STREETS } from './world.ts';
import { shapeOutskirtsTerrain } from './composition/countryside.ts';

/** Flat at the city seam; hills rise smoothly beyond the suburban foreground. */
export function distanceFromCity(x: number, z: number) {
  return Math.max(0, Math.abs(x) - CITY_HALF_WIDTH, z - ROAD_START, ROAD_END - z);
}

export function outskirtsHeight(x: number, z: number) {
  const d = distanceFromCity(x, z);
  const t = Math.max(0, Math.min(1, (d - 55) / 360));
  const fade = t * t * (3 - 2 * t);
  const ridges = 54 + 18 * Math.sin(x / 110 + z / 170) + 13 * Math.sin(z / 82 - x / 155) + 8 * Math.cos(x / 55 + z / 105);
  const base = 0.015 + fade * Math.max(20, ridges);
  return shapeOutskirtsTerrain(x, z, base);
}

/** Reserve views down roads and keep scenery outside the drivable area. */
export function isOutskirtsBuildingSite(x: number, z: number) {
  if (distanceFromCity(x, z) < 25) return false;
  if (z >= ROAD_END - 25 && z <= ROAD_START + 25 && CROSS_STREETS.some((road) => Math.abs(z - road) < 18)) return false;
  if (Math.abs(x) < CITY_HALF_WIDTH + 25 && SIDE_STREETS.some((road) => Math.abs(x - road) < 17)) return false;
  return true;
}

export interface HouseFace {
  /** Outward normal on x and z. */
  x: number;
  z: number;
  /** Yaw that turns a plane onto this wall. */
  rotation: number;
  /** Which footprint side the strip spans. */
  span: "w" | "d";
}

/** Four walls of a distant house. */
export const HOUSE_FACES: readonly HouseFace[] = [
  { x: 0, z: 1, rotation: 0, span: "w" },
  { x: 0, z: -1, rotation: Math.PI, span: "w" },
  { x: 1, z: 0, rotation: Math.PI / 2, span: "d" },
  { x: -1, z: 0, rotation: -Math.PI / 2, span: "d" },
];

/** Window bands per house: two storeys on each of the four walls. */
export const HOUSE_WINDOW_BANDS = 8;

/**
 * One strip per storey per wall. A house used to carry a single band on its +z
 * face, so most of the distant town read as blank painted boxes from the road.
 */
export function houseWindowBands(house: { x: number; y: number; z: number; w: number; d: number; h: number }) {
  const bands: Array<{ x: number; y: number; z: number; width: number; rotation: number }> = [];
  for (const level of [0.32, 0.68]) {
    for (const face of HOUSE_FACES) {
      bands.push({
        x: house.x + face.x * (house.w / 2 + 0.03),
        y: house.y + house.h * level,
        z: house.z + face.z * (house.d / 2 + 0.03),
        width: (face.span === "w" ? house.w : house.d) * 0.62,
        rotation: face.rotation,
      });
    }
  }
  return bands;
}
