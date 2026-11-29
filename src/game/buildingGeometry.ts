import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export interface BuildingDimensions {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
}

/** Build batched, world-space walls and roof tops, keeping facade UVs in metres. */
export function buildBuildingGeometry(buildings: readonly BuildingDimensions[], tileW: number, tileH: number) {
  if (tileW <= 0 || tileH <= 0) throw new Error("Facade tile dimensions must be positive");
  const walls: THREE.BufferGeometry[] = [];
  const roofs: THREE.BufferGeometry[] = [];
  for (const b of buildings) {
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
    wall.setIndex(indices([0, 1, 4, 5]));
    wall.translate(b.x, b.h / 2, b.z);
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
