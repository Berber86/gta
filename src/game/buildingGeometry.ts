import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export interface BuildingDimensions {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  /** A doorway cut through the street wall, for a shop you can walk into. */
  opening?: { zMin: number; zMax: number; height: number };
}

/**
 * A per-building tint, kept within a few per cent of neutral.
 *
 * Every block of one facade style used to be the same texture on the same
 * colour wall, so a street read as one building repeated. A warm or cool cast
 * plus a small lightness offset is enough to tell neighbours apart without
 * breaking the style; the tint rides along as a vertex colour, so it costs no
 * extra draw call.
 */
export function buildingTint(building: { x: number; z: number; v?: number }): [number, number, number] {
  const x = Math.round(building.x * 100) || 0;
  const z = Math.round(building.z * 100) || 0;
  const variant = Number.isFinite(building.v) ? Math.trunc(building.v as number) : 0;
  let h = (Math.imul(x, 0x27d4eb2d) ^ Math.imul(z, 0x165667b1) ^ Math.imul(variant + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  const warmth = ((h & 0xff) / 255 - 0.5) * 0.16;
  const lightness = 0.92 + (((h >>> 8) & 0xff) / 255) * 0.16;
  return [lightness * (1 + warmth), lightness, lightness * (1 - warmth)];
}

/** The street wall of a shop building, rebuilt with a doorway cut through it. */
function openWall(
  b: BuildingDimensions,
  streetNegX: boolean,
  opening: { zMin: number; zMax: number; height: number },
  tileW: number,
  tileH: number,
  tint: [number, number, number],
): THREE.BufferGeometry {
  const faceX = b.x + (streetNegX ? -b.d / 2 : b.d / 2);
  const zStart = b.z - b.w / 2;
  const zEnd = b.z + b.w / 2;
  const zMin = Math.max(zStart, opening.zMin);
  const zMax = Math.min(zEnd, opening.zMax);
  const top = Math.min(b.h, opening.height);
  /** z0, z1, y0, y1, and whether the panel must also face into the shop. */
  const quads: Array<[number, number, number, number, boolean]> = [];
  if (zMin > zStart) quads.push([zStart, zMin, 0, b.h, false]);
  if (zEnd > zMax) quads.push([zMax, zEnd, 0, b.h, false]);
  // The band over the doorway is seen from both sides: the street, and from
  // inside the shop when you stand at the threshold and look back out.
  if (zMax > zMin && b.h > top) quads.push([zMin, zMax, top, b.h, true]);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colours: number[] = [];
  const indices: number[] = [];
  const normalX = streetNegX ? -1 : 1;
  for (const [z0, z1, y0, y1, bothSides] of quads) {
    const sides = bothSides ? [normalX, -normalX] : [normalX];
    for (const faceNormal of sides) {
      const base = positions.length / 3;
      const corners: Array<[number, number]> = [[z0, y0], [z1, y0], [z1, y1], [z0, y1]];
      for (const [z, y] of corners) {
        positions.push(faceX, y, z);
        normals.push(faceNormal, 0, 0);
        uvs.push((z - zStart) / tileW, y / tileH);
        colours.push(tint[0], tint[1], tint[2]);
      }
      // Wound so the visible side faces the way the normal points.
      if (faceNormal < 0) indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      else indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  geometry.setIndex(indices);
  return geometry;
}

/** Build batched, world-space walls and roof tops, keeping facade UVs in metres. */
export function buildBuildingGeometry(buildings: readonly BuildingDimensions[], tileW: number, tileH: number) {
  if (tileW <= 0 || tileH <= 0) throw new Error("Facade tile dimensions must be positive");
  const walls: THREE.BufferGeometry[] = [];
  const roofs: THREE.BufferGeometry[] = [];
  for (const b of buildings) {
    // The street wall is the one nearer the avenue; it is the only face a shop
    // can open a doorway through.
    const streetNegX = b.x > 0;
    const streetFace = streetNegX ? 1 : 0;
    const box = new THREE.BoxGeometry(b.d, b.h, b.w);
    const uv = box.getAttribute("uv") as THREE.BufferAttribute;
    // BoxGeometry contains four vertices per face: +x, -x, +y, -y, +z, -z.
    for (const face of [0, 1, 4, 5]) {
      const width = face < 2 ? b.w : b.d;
      for (let v = face * 4; v < face * 4 + 4; v++) {
        uv.setXY(v, uv.getX(v) * width / tileW, uv.getY(v) * b.h / tileH);
      }
    }
    const original = box.getIndex()!;
    const indices = (faces: number[]) => faces.flatMap((face) =>
      Array.from({ length: 6 }, (_, offset) => original.getX(face * 6 + offset)));
    const wall = box.clone();
    wall.clearGroups();
    const opening = b.opening;
    const sideFaces = opening ? [0, 1, 4, 5].filter((face) => face !== streetFace) : [0, 1, 4, 5];
    wall.setIndex(indices(sideFaces));

    const tint = buildingTint(b);
    const colours = new Float32Array(wall.getAttribute("position").count * 3);
    for (let i = 0; i < colours.length; i += 3) {
      colours[i] = tint[0];
      colours[i + 1] = tint[1];
      colours[i + 2] = tint[2];
    }
    wall.setAttribute("color", new THREE.BufferAttribute(colours, 3));
    wall.translate(b.x, b.h / 2, b.z);
    if (opening) {
      // Rebuild the street wall around the doorway: a pier each side and a band
      // across the top, so the shop is a hole in the building and not a picture.
      const face = openWall(b, streetNegX, opening, tileW, tileH, tint);
      const merged = mergeGeometries([wall, face], false);
      face.dispose();
      if (merged) {
        wall.dispose();
        walls.push(merged);
        const roof = box.clone();
        roof.clearGroups();
        roof.setIndex(indices([2]));
        roof.translate(b.x, b.h / 2, b.z);
        roofs.push(roof);
        box.dispose();
        continue;
      }
    }
    const roof = box.clone();
    roof.clearGroups();
    roof.setIndex(indices([2]));
    roof.translate(b.x, b.h / 2, b.z);
    walls.push(wall); roofs.push(roof);
    box.dispose();
  }
  const result = {
    walls: walls.length ? mergeGeometries(walls) : new THREE.BufferGeometry(),
    roofs: roofs.length ? mergeGeometries(roofs) : new THREE.BufferGeometry(),
  };
  walls.forEach((g) => g.dispose());
  roofs.forEach((g) => g.dispose());
  if (!result.walls || !result.roofs) throw new Error("Unable to batch building geometry");
  result.walls.computeBoundingSphere();
  result.roofs.computeBoundingSphere();
  return { walls: result.walls, roofs: result.roofs };
}

/**
 * A single landmark volume with the facade tile measured in metres, so a tower
 * keeps the same storey height as the shop blocks instead of stretching one
 * tile over fifty metres. The roof cap is returned separately to stay matte.
 */
export function buildMonumentGeometry(
  width: number,
  height: number,
  depth: number,
  tileW: number,
  tileH: number,
) {
  if (![width, height, depth, tileW, tileH].every(Number.isFinite) || width <= 0 || height <= 0 || depth <= 0) {
    throw new Error("Monument dimensions must be positive");
  }
  if (tileW <= 0 || tileH <= 0) throw new Error("Facade tile dimensions must be positive");
  const box = new THREE.BoxGeometry(width, height, depth);
  const uv = box.getAttribute("uv") as THREE.BufferAttribute;
  // BoxGeometry: four vertices per face, in the order +x, -x, +y, -y, +z, -z.
  for (const face of [0, 1, 4, 5]) {
    const faceWidth = face < 2 ? depth : width;
    for (let v = face * 4; v < face * 4 + 4; v++) {
      uv.setXY(v, (uv.getX(v) * faceWidth) / tileW, (uv.getY(v) * height) / tileH);
    }
  }
  const index = box.getIndex()!;
  const pick = (faces: number[]) => faces.flatMap((face) =>
    Array.from({ length: 6 }, (_, offset) => index.getX(face * 6 + offset)));
  const walls = box.clone();
  walls.clearGroups();
  walls.setIndex(pick([0, 1, 4, 5]));
  walls.translate(0, height / 2, 0);
  const roof = box.clone();
  roof.clearGroups();
  roof.setIndex(pick([2]));
  roof.translate(0, height / 2, 0);
  box.dispose();
  walls.computeBoundingSphere();
  roof.computeBoundingSphere();
  return { walls, roof };
}
