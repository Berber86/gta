import { createBuildingLots } from "../composition/districts.ts";
import {
  crossStreetsForScope,
  halfWidthForScope,
  roadEndForScope,
  roadStartForScope,
  sideStreetsForScope,
  type WorldScope,
} from "../world.ts";
import { PLAZA_SITES } from "../composition/districts.ts";

/**
 * The blocks behind the minimap's roads.
 *
 * The minimap drew the avenues and the cross streets and nothing else, so
 * between two streets it was one flat field of dark green: a player standing in
 * a shop could not tell a block from a square, and the reference's map — which
 * shows the city as a plan, with roofs between the roads — reads at a glance
 * where ours read as a debug overlay. The blocks come from the same lot
 * generator the city is built from, so the map is the city and not a picture of
 * one.
 *
 * These are cheap rectangles, merged into a single path by the caller: a
 * hundred-odd roofs cost one SVG element and no layout work per frame.
 */
export interface MinimapBlock {
  x: number;
  z: number;
  w: number;
  d: number;
  /** Taller buildings are drawn a shade lighter, so the centre reads as denser. */
  tall: boolean;
}

const blocksCache = new Map<WorldScope, MinimapBlock[]>();

export function minimapBlocks(scope: WorldScope): MinimapBlock[] {
  const cached = blocksCache.get(scope);
  if (cached) return cached;
  const roadStart = roadStartForScope(scope);
  const roadEnd = roadEndForScope(scope);
  const halfWidth = halfWidthForScope(scope);
  const blocks: MinimapBlock[] = createBuildingLots()
    .filter((lot) => lot.x > -halfWidth && lot.x < halfWidth && lot.z < roadStart && lot.z > roadEnd)
    .map((lot) => ({ x: lot.x, z: lot.z, w: lot.d, d: lot.w, tall: lot.h > 16 }));
  blocksCache.set(scope, blocks);
  return blocks;
}

/** The parks and squares, in world coordinates, for the same plan. */
export function minimapPlazas(scope: WorldScope) {
  const halfWidth = halfWidthForScope(scope);
  const roadStart = roadStartForScope(scope);
  const roadEnd = roadEndForScope(scope);
  return PLAZA_SITES.filter((p) => p.x > -halfWidth - 20 && p.x < halfWidth + 20 && p.z < roadStart + 20 && p.z > roadEnd - 20);
}

/** A single SVG path holding every roof, so the map costs one element. */
export function minimapBlockPath(blocks: readonly MinimapBlock[], tall: boolean): string {
  const parts: string[] = [];
  for (const block of blocks) {
    if (block.tall !== tall) continue;
    parts.push(`M${(block.x - block.w / 2).toFixed(1)} ${(block.z - block.d / 2).toFixed(1)}h${block.w.toFixed(1)}v${block.d.toFixed(1)}h${(-block.w).toFixed(1)}z`);
  }
  return parts.join("");
}

/**
 * The road network as one path per street class: a plan reads as roads first
 * and blocks second, so the map draws a light grid and the roofs sit between
 * the lines instead of on top of them.
 */
export function minimapAvenues(scope: WorldScope): string {
  const roadStart = roadStartForScope(scope);
  const roadEnd = roadEndForScope(scope);
  const height = Math.abs(roadStart - roadEnd);
  return [...sideStreetsForScope(scope)]
    .map((x) => `M${(x - 7).toFixed(1)} ${roadEnd.toFixed(1)}h14v${height.toFixed(1)}h-14z`)
    .join("");
}

export function minimapCrossStreets(scope: WorldScope): string {
  const halfWidth = halfWidthForScope(scope);
  const width = halfWidth * 2;
  return [...crossStreetsForScope(scope)]
    .map((z) => `M${(-halfWidth).toFixed(1)} ${(z - 8).toFixed(1)}h${width.toFixed(1)}v16h${(-width).toFixed(1)}z`)
    .join("");
}

/** A compass rose's north, for the corner of the map. */
export const MINIMAP_NORTH = { letter: "С", x: 0, z: -1 } as const;

/** Re-exported so a caller can draw the roads without importing the world. */
export { crossStreetsForScope, roadEndForScope, roadStartForScope, sideStreetsForScope, halfWidthForScope };
