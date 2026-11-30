import type { BuildingInput, BuildingStyle } from "./design.ts";
import { Random } from "../graphics/random.ts";

/**
 * The window grid a facade is punched with.
 *
 * Until now every opening in the city was a rectangle painted into the wall
 * texture: from the pavement the wall read as wallpaper, because a painted
 * rectangle has no jamb to catch the sun, no sill to throw a shadow and no
 * parallax when the player walks past it. The textures stay -- they carry the
 * masonry, the grime and the skyline windows -- but the storeys the player can
 * actually see now get real openings.
 *
 * The layout below is deliberately style-specific: a civic block with tall deep
 * openings, a modern tower with a continuous ribbon of glass and an industrial
 * shed with big multi-pane grids have to be tellable apart from the far end of
 * the street, not just by their cornice.
 */
export interface WindowRhythm {
  /** Clear width of one opening. */
  width: number;
  /** Clear height of one opening. */
  height: number;
  /** Smallest centre-to-centre spacing along the street. */
  pitch: number;
  /** Underside height of the lowest opening; the shopfront owns everything below. */
  firstSill: number;
  /** Depth from the wall plane back to the glass. */
  reveal: number;
  /** Projection of the stone sill; a flush curtain wall has none. */
  sill: number;
  /** Number of vertical bars inside the opening. */
  mullions: number;
  /**
   * Storeys a reference building of this style carries. The panel models every
   * storey it has, so this is a description rather than a cap -- capping it left
   * blank masonry above the third floor on every tower.
   */
  rows: number;
  /** Opening height / width that the style wants when the wall allows it. */
  bays: "paired" | "ribbon" | "grid" | "civic";
  /** Force a transom bar across every opening, whatever its height. */
  transom?: boolean;
}

/** Storey height the whole city is modelled on; the facade texture tiles at 4 of these. */
export const STOREY = 3.2;

/**
 * Every number here is a building decision, not a texture one. The reveal depth
 * is what sells the opening: 12-20 cm is a real masonry wall, 6 cm is a modern
 * curtain wall with a thin shadow gap, and a ribbon window has no sill at all.
 */
export const WINDOW_RHYTHMS: Record<BuildingStyle, WindowRhythm> = {
  civic: { width: 1.25, height: 2.35, pitch: 3.5, firstSill: 4.55, reveal: 0.2, sill: 0.14, mullions: 0, rows: 3, bays: "civic" },
  modern: { width: 2.45, height: 2.1, pitch: 2.8, firstSill: 4.35, reveal: 0.07, sill: 0, mullions: 2, rows: 4, bays: "ribbon" },
  masonry: { width: 1.35, height: 1.75, pitch: 3.05, firstSill: 4.45, reveal: 0.17, sill: 0.12, mullions: 1, rows: 3, bays: "paired" },
  residential: { width: 1.45, height: 1.65, pitch: 3.25, firstSill: 4.4, reveal: 0.15, sill: 0.1, mullions: 1, rows: 3, bays: "paired" },
  industrial: { width: 2.3, height: 1.95, pitch: 2.7, firstSill: 4.6, reveal: 0.12, sill: 0.06, mullions: 3, rows: 3, bays: "grid" },
  "art-deco": { width: 1.15, height: 2.1, pitch: 2.65, firstSill: 4.6, reveal: 0.18, sill: 0.13, mullions: 0, rows: 3, bays: "civic" },
};

export function windowRhythm(style: BuildingStyle): WindowRhythm {
  return WINDOW_RHYTHMS[style];
}

/** Salted differently from the massing seed: the openings may vary without moving the building. */
function facadeSeed(building: BuildingInput): number {
  const x = Math.round(building.x * 100);
  const z = Math.round(building.z * 100);
  const variant = Number.isFinite(building.v) ? Math.trunc(building.v) : 0;
  return (Math.imul(x, 2654435761) ^ Math.imul(z, 40503) ^ Math.imul(variant + 1, 0x9e3779b1)) >>> 0;
}

/**
 * The rhythm one building actually gets.
 *
 * The style decides the kind of window -- a civic block still has tall single
 * openings and a modern tower still has a ribbon -- but the building's own seed
 * bends the bay width, the reveal depth, the sill and the joinery by up to a
 * sixth. Two masonry blocks side by side were previously the same window
 * repeated on a different wall, which is what makes a procedural street read as
 * wallpaper.
 */
export function facadeRhythm(building: BuildingInput, style: BuildingStyle): WindowRhythm {
  const base = windowRhythm(style);
  if (![building.x, building.z].every(Number.isFinite)) return base;
  const random = new Random(facadeSeed(building));
  const vary = (value: number, spread: number, floor = 0) =>
    Math.max(floor, value * (1 - spread + random.next() * spread * 2));
  const mullions = base.mullions === 0
    ? (random.chance(0.3) ? 1 : 0)
    : Math.max(0, base.mullions + (random.chance(0.5) ? -1 : 1));
  return {
    ...base,
    width: vary(base.width, 0.1, 0.65),
    height: vary(base.height, 0.06, 1.3),
    pitch: vary(base.pitch, 0.08, base.width + 0.85),
    reveal: vary(base.reveal, 0.12, 0.05),
    sill: base.sill > 0 ? vary(base.sill, 0.25, 0.04) : 0,
    mullions,
    transom: base.height > 2.15 || random.chance(0.35),
  };
}

export interface WindowOpening {
  /** Centre of the opening along the facade, in world Z. */
  z: number;
  /** World Y of the opening's underside. */
  y: number;
  width: number;
  height: number;
}

export interface FacadeWindows {
  /** X of the wall plane the openings are punched into. */
  faceX: number;
  /** Which way the facade looks: +1 towards +X, -1 towards -X. */
  facing: -1 | 1;
  /** World Z of the facade's two ends, low to high. */
  zStart: number;
  zEnd: number;
  height: number;
  openings: WindowOpening[];
  /** Vertical edges of the wall panel, in world Z: [start, opening…, end]. */
  columns: number[];
  /** Horizontal edges of the wall panel, in world Y: [0, sill…, height]. */
  rows: number[];
  rhythm: WindowRhythm;
}

/**
 * The buildings that get real openings are the ones whose facade the player can
 * walk up to: the street wall of the avenue. Everything deeper into the block
 * keeps its painted windows, which is also what the frame budget can afford --
 * all 270 lots at this detail would cost a quarter of a million triangles.
 */
export const FACADE_DETAIL_MAX_X = 32;

export function usesFacadeDetail(building: BuildingInput): boolean {
  if (!Number.isFinite(building.x) || !Number.isFinite(building.z)) return false;
  if (Math.abs(building.x) >= FACADE_DETAIL_MAX_X) return false;
  if (!(building.w >= 6) || !(building.h >= 8) || !(building.d >= 6)) return false;
  return true;
}

/**
 * Lay the grid out in metres. The openings are centred so the piers at the two
 * ends are equal: an odd leftover on one side is the first thing that makes a
 * facade look generated rather than built.
 */
export function layoutFacadeWindows(building: BuildingInput, style: BuildingStyle): FacadeWindows | null {
  const rhythm = facadeRhythm(building, style);
  if (![building.x, building.z, building.w, building.d, building.h].every(Number.isFinite)) return null;
  if (building.w < 6 || building.h < 8) return null;
  const side = Math.sign(building.x) || 1;
  const facing = (-side) as -1 | 1;
  const faceX = building.x - side * (building.d / 2);
  const zStart = building.z - building.w / 2;
  const zEnd = building.z + building.w / 2;
  const margin = Math.min(0.9, building.w * 0.12);
  const usable = building.w - margin * 2;
  if (usable <= rhythm.width) return null;

  const fit = (pitch: number) => Math.max(1, Math.floor(usable / pitch));
  let count = fit(rhythm.pitch);
  // A wide facade keeps its pitch; a narrow one drops to a single bay rather than
  // squeezing two openings into a pier that was never designed to be that thin.
  while (count > 1 && usable / count < rhythm.width + 0.55) count -= 1;
  const pitch = usable / count;
  const width = Math.min(rhythm.width, pitch * 0.78);

  // Punch every storey the building has. The old three-row cap was a triangle
  // budget from before the detail was limited to the avenue frontage; what it
  // actually bought was a tower with windows up to the fourth floor and bare
  // masonry above, which is the one thing that made the skyline look unfinished.
  const lastRow = building.h - rhythm.height - 0.7;
  const rows = Math.max(0, Math.floor((lastRow - rhythm.firstSill) / STOREY) + 1);
  if (rows <= 0) return null;

  const openings: WindowOpening[] = [];
  for (let row = 0; row < rows; row++) {
    const y = rhythm.firstSill + row * STOREY;
    for (let bay = 0; bay < count; bay++) {
      const centre = zStart + margin + pitch * (bay + 0.5);
      openings.push({ z: centre, y, width, height: rhythm.height });
    }
  }

  // Panel edges: the wall is rebuilt as a grid of quads with the openings cut
  // out, so the verticals are the opening edges and the horizontals are the
  // sills, the heads and the storey lines between them.
  const columns: number[] = [zStart, zEnd];
  for (const opening of openings.slice(0, count)) {
    columns.push(opening.z - opening.width / 2, opening.z + opening.width / 2);
  }
  columns.sort((a, b) => a - b);
  const rowsEdges: number[] = [0, building.h];
  for (const opening of openings) {
    rowsEdges.push(opening.y, opening.y + opening.height);
  }
  rowsEdges.sort((a, b) => a - b);

  return { faceX, facing, zStart, zEnd, height: building.h, openings, columns, rows: rowsEdges, rhythm };
}
