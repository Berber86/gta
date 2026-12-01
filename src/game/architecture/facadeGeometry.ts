import * as THREE from "three";
import type { FacadeWindows, WindowOpening } from "./facadeWindows.ts";

/**
 * Geometry for the punched storeys: a wall panel with the openings cut out, the
 * reveal tubes behind them, the sills that project under them and the glass at
 * the back of each reveal.
 *
 * Everything is emitted as flat, non-indexed triangles with vertex colours, so
 * one material can serve every style (the trim is tinted per building from the
 * same dressed-stone palette the textures use) and one mesh per z-section keeps
 * the draw calls where they were.
 */

type Vec3 = [number, number, number];

class MeshBuilder {
  readonly positions: number[] = [];
  readonly uvs: number[] = [];
  readonly colours: number[] = [];

  /**
   * Push a quad as two triangles, flipping the winding if needed so the face
   * points along `normal`. Getting this wrong on a reveal turns a hole into a
   * hole you can see straight through, so it is checked rather than trusted.
   */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, uv: readonly [number, number][], colour: THREE.Color, normal: Vec3) {
    const e1: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const e2: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cross: Vec3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const flip = cross[0] * normal[0] + cross[1] * normal[1] + cross[2] * normal[2] < 0;
    const corners = flip ? [a, d, c, b] : [a, b, c, d];
    const coords = flip ? [uv[0], uv[3], uv[2], uv[1]] : [uv[0], uv[1], uv[2], uv[3]];
    const order = [0, 1, 2, 0, 2, 3];
    for (const index of order) {
      const p = corners[index];
      this.positions.push(p[0], p[1], p[2]);
      this.uvs.push(coords[index][0], coords[index][1]);
      this.colours.push(colour.r, colour.g, colour.b);
    }
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colours, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }

  get empty(): boolean {
    return this.positions.length === 0;
  }
}

/**
 * How far the panel stands proud of the wall it covers.
 *
 * It has to clear the wall by more than a depth-buffer step at the distance the
 * avenue is viewed from -- 12 mm shimmered on the far side of the street -- and
 * stay behind the shopfront's painted display, which now starts at 75 mm.
 */
export const PANEL_PROUD = 0.03;
/** Sill slab thickness and overhang past the opening. */
const SILL_THICKNESS = 0.09;
const SILL_OVERHANG = 0.08;
/** Distance from the wall plane to the glass. */
const GLASS_GAP = 0.006;
/** Mullion bar width. */
const MULLION = 0.055;

const FLAT_UV: readonly [number, number][] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

function sameEdge(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-4;
}

/** Indices of the grid cells that are openings, keyed `column:row`. */
function holeCells(windows: FacadeWindows): Set<string> {
  const holes = new Set<string>();
  const { columns, rows, openings } = windows;
  for (let i = 0; i < columns.length - 1; i++) {
    for (let j = 0; j < rows.length - 1; j++) {
      const width = columns[i + 1] - columns[i];
      const height = rows[j + 1] - rows[j];
      const zc = (columns[i] + columns[i + 1]) / 2;
      const yc = (rows[j] + rows[j + 1]) / 2;
      const hit = openings.some(
        (o) =>
          sameEdge(o.width, width) &&
          sameEdge(o.height, height) &&
          Math.abs(o.z - zc) < 1e-4 &&
          Math.abs(o.y + o.height / 2 - yc) < 1e-4,
      );
      if (hit) holes.add(`${i}:${j}`);
    }
  }
  return holes;
}

/**
 * The wall itself, rebuilt as a grid with the openings left empty. It sits a
 * couple of centimetres in front of the original box so it covers the painted
 * windows underneath without fighting them for depth.
 */
export function buildFacadePanel(
  windows: FacadeWindows,
  tileW: number,
  tileH: number,
  tint?: THREE.Color,
  shopOpening?: { zMin: number; zMax: number; height: number },
): THREE.BufferGeometry {
  if (!(tileW > 0) || !(tileH > 0)) throw new Error("Facade tile dimensions must be positive");
  const builder = new MeshBuilder();
  const { columns, rows, faceX, facing, zStart, zEnd, height } = windows;
  const holes = holeCells(windows);

  let cols = columns;
  let rowEdges = rows;
  let openZ0 = 0;
  let openZ1 = 0;
  let openTop = 0;
  const hasShopOpening = Boolean(
    shopOpening &&
      shopOpening.height > 0 &&
      Math.min(zEnd, shopOpening.zMax) > Math.max(zStart, shopOpening.zMin) + 1e-4,
  );
  if (hasShopOpening && shopOpening) {
    openZ0 = Math.max(zStart, shopOpening.zMin);
    openZ1 = Math.min(zEnd, shopOpening.zMax);
    openTop = Math.min(height, shopOpening.height);
    const addUnique = (arr: number[], value: number) => {
      if (!arr.some((v) => Math.abs(v - value) < 1e-4)) arr.push(value);
    };
    cols = [...columns];
    addUnique(cols, openZ0);
    addUnique(cols, openZ1);
    cols.sort((a, b) => a - b);

    rowEdges = [...rows];
    addUnique(rowEdges, openTop);
    rowEdges.sort((a, b) => a - b);
  }

  const x = faceX + facing * PANEL_PROUD;
  const white = tint ?? new THREE.Color(1, 1, 1);
  const normal: Vec3 = [facing, 0, 0];
  for (let i = 0; i < cols.length - 1; i++) {
    const z0 = cols[i];
    const z1 = cols[i + 1];
    if (z1 - z0 <= 1e-5) continue;
    const zc = (z0 + z1) / 2;
    for (let j = 0; j < rowEdges.length - 1; j++) {
      const y0 = rowEdges[j];
      const y1 = rowEdges[j + 1];
      if (y1 - y0 <= 1e-5) continue;
      const yc = (y0 + y1) / 2;
      if (
        hasShopOpening &&
        zc > openZ0 + 1e-4 &&
        zc < openZ1 - 1e-4 &&
        yc > 1e-4 &&
        yc < openTop - 1e-4
      ) {
        continue;
      }
      if (holes.size > 0) {
        const colIdx = columns.findIndex((_, idx) => idx < columns.length - 1 && zc >= columns[idx] - 1e-4 && zc <= columns[idx + 1] + 1e-4);
        const rowIdx = rows.findIndex((_, idx) => idx < rows.length - 1 && yc >= rows[idx] - 1e-4 && yc <= rows[idx + 1] + 1e-4);
        if (colIdx >= 0 && rowIdx >= 0 && holes.has(`${colIdx}:${rowIdx}`)) continue;
      }
      const corners: Vec3[] = [
        [x, y0, z0],
        [x, y0, z1],
        [x, y1, z1],
        [x, y1, z0],
      ];
      const uv = corners.map((p) => [(p[2] - zStart) / tileW, p[1] / tileH] as [number, number]);
      builder.quad(corners[0], corners[1], corners[2], corners[3], uv, white, normal);
    }
  }
  return builder.build();
}

/**
 * Reveals, sills and mullions for every opening.
 *
 * The reveal is four inward-facing quads: the head is the darkest surface on the
 * whole facade, the jambs fall off into it and the sill is the one plane that
 * catches the sky. That contrast is the entire difference between a hole and a
 * sticker, and it is why this geometry is worth its triangles.
 */
export function buildWindowTrim(windows: FacadeWindows, trim: THREE.Color, joinery: THREE.Color): THREE.BufferGeometry {
  const builder = new MeshBuilder();
  const { faceX, facing, rhythm } = windows;
  const back = faceX;
  const front = faceX + facing * PANEL_PROUD;
  const headColour = trim.clone().multiplyScalar(0.66);
  const jambColour = trim.clone().multiplyScalar(0.82);
  const sillColour = trim.clone().multiplyScalar(1.08);
  const soffitColour = trim.clone().multiplyScalar(0.7);
  const down: Vec3 = [0, -1, 0];
  const up: Vec3 = [0, 1, 0];
  const out: Vec3 = [facing, 0, 0];

  for (const opening of windows.openings) {
    const z0 = opening.z - opening.width / 2;
    const z1 = opening.z + opening.width / 2;
    const y0 = opening.y;
    const y1 = opening.y + opening.height;

    // Head, sill reveal and the two jambs, each looking into the opening.
    builder.quad([front, y1, z0], [back, y1, z0], [back, y1, z1], [front, y1, z1], FLAT_UV, headColour, down);
    builder.quad([front, y0, z0], [back, y0, z0], [back, y0, z1], [front, y0, z1], FLAT_UV, sillColour, up);
    builder.quad([back, y0, z0], [back, y1, z0], [front, y1, z0], [front, y0, z0], FLAT_UV, jambColour, [0, 0, 1]);
    builder.quad([back, y0, z1], [back, y1, z1], [front, y1, z1], [front, y0, z1], FLAT_UV, jambColour, [0, 0, -1]);

    // Projecting stone sill: top, face and soffit are all the player sees.
    if (rhythm.sill > 0) {
      const sz0 = z0 - SILL_OVERHANG;
      const sz1 = z1 + SILL_OVERHANG;
      const sy0 = y0 - SILL_THICKNESS;
      const sy1 = y0;
      const tip = back + facing * rhythm.sill;
      builder.quad([back, sy1, sz0], [tip, sy1, sz0], [tip, sy1, sz1], [back, sy1, sz1], FLAT_UV, sillColour, up);
      builder.quad([tip, sy1, sz0], [tip, sy1, sz1], [tip, sy0, sz1], [tip, sy0, sz0], FLAT_UV, sillColour, out);
      builder.quad([back, sy0, sz0], [tip, sy0, sz0], [tip, sy0, sz1], [back, sy0, sz1], FLAT_UV, soffitColour, down);
    }

    // Joinery inside the opening: vertical bars, plus a transom on the tall ones.
    const mullX = back + facing * 0.012;
    for (let m = 1; m <= rhythm.mullions; m++) {
      const mz = z0 + (opening.width * m) / (rhythm.mullions + 1);
      const half = MULLION / 2;
      builder.quad([mullX, y0, mz - half], [mullX, y1, mz - half], [mullX, y1, mz + half], [mullX, y0, mz + half], FLAT_UV, joinery, out);
    }
    if (rhythm.transom || opening.height > 2.15) {
      const my = y0 + opening.height * 0.66;
      builder.quad([mullX, my - MULLION / 2, z0], [mullX, my + MULLION / 2, z0], [mullX, my + MULLION / 2, z1], [mullX, my - MULLION / 2, z1], FLAT_UV, joinery, out);
    }
  }
  return builder.build();
}

/** Deterministic per-window choice, so a wall does not flicker between builds. */
export function windowLit(opening: WindowOpening, seed: number): boolean {
  const value = Math.sin(opening.z * 12.9898 + opening.y * 78.233 + seed * 3.17) * 43758.5453;
  return value - Math.floor(value) > 0.72;
}

/**
 * The glass, one quad per opening, sitting at the back of its reveal. Windows
 * are split into a dark and a lit set so the night glow is a material switch
 * rather than an emissive texture nobody can vary per building.
 */
export function buildWindowGlass(windows: FacadeWindows, seed: number, wantLit: boolean): THREE.BufferGeometry {
  const builder = new MeshBuilder();
  const { faceX, facing } = windows;
  const x = faceX + facing * GLASS_GAP;
  const normal: Vec3 = [facing, 0, 0];
  for (const opening of windows.openings) {
    if (windowLit(opening, seed) !== wantLit) continue;
    const z0 = opening.z - opening.width / 2;
    const z1 = opening.z + opening.width / 2;
    const y0 = opening.y;
    const y1 = opening.y + opening.height;
    // A little variation keeps a wall of glass from reading as one pane.
    const hash = Math.abs(Math.sin(opening.z * 7.13 + opening.y * 3.71 + seed)) % 1;
    const shade = 0.82 + hash * 0.34;
    const colour = new THREE.Color(shade, shade, shade);
    builder.quad([x, y0, z0], [x, y1, z0], [x, y1, z1], [x, y0, z1], FLAT_UV, colour, normal);
  }
  return builder.build();
}
