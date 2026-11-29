import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { groupByGrid } from "../performance/sections";
import { createSkyline, type SkylineBuilding } from "./skyline";

interface WindowBand {
  x: number;
  y: number;
  z: number;
  width: number;
  facing: -1 | 1;
  /** Yaw that turns the plane onto this wall. */
  rotation: number;
  shade: number;
}

/**
 * Window bands on the street face and on both flanks. The skyline closes the
 * boulevard, so its front wall is the first thing visible down the road; bands on
 * one face only left the towers flanking the axis as blank slabs.
 */
function skylineBands(buildings: readonly SkylineBuilding[]): WindowBand[] {
  const bands: WindowBand[] = [];
  for (const building of buildings) {
    for (let y = 6; y < building.height - 3; y += 5.4) {
      // Street face.
      bands.push({
        x: building.x,
        y: building.y + y,
        z: building.z + building.facing * (building.depth / 2 + 0.025),
        width: building.width * 0.8,
        facing: building.facing,
        rotation: building.facing < 0 ? Math.PI : 0,
        shade: building.shade,
      });
      // Both flanks, so the rows read as towers from the side as well.
      for (const side of [-1, 1] as const) {
        bands.push({
          x: building.x + side * (building.width / 2 + 0.025),
          y: building.y + y,
          z: building.z,
          width: building.depth * 0.78,
          facing: building.facing,
          rotation: side > 0 ? Math.PI / 2 : -Math.PI / 2,
          shade: building.shade,
        });
      }
    }
  }
  return bands;
}

function SkylineCell({ buildings }: { buildings: SkylineBuilding[] }) {
  const bodies = useRef<THREE.InstancedMesh>(null);
  const caps = useRef<THREE.InstancedMesh>(null);
  const windows = useRef<THREE.InstancedMesh>(null);
  const bands = useMemo(() => skylineBands(buildings), [buildings]);
  useLayoutEffect(() => {
    if (!bodies.current || !caps.current || !windows.current) return;
    const transform = new THREE.Object3D();
    const shade = new THREE.Color();
    buildings.forEach((building, index) => {
      transform.rotation.set(0, 0, 0);
      transform.position.set(building.x, building.y + building.height / 2, building.z);
      transform.scale.set(building.width, building.height, building.depth);
      transform.updateMatrix();
      bodies.current!.setMatrixAt(index, transform.matrix);
      shade.setScalar(building.shade);
      bodies.current!.setColorAt(index, shade);
      transform.position.set(building.x, building.y + building.height + building.roofHeight / 2, building.z);
      transform.scale.set(building.width * 0.65, building.roofHeight, building.depth * 0.65);
      transform.updateMatrix();
      caps.current!.setMatrixAt(index, transform.matrix);
      caps.current!.setColorAt(index, shade);
    });
    bands.forEach((band, index) => {
      transform.position.set(band.x, band.y, band.z);
      transform.rotation.set(0, band.rotation, 0);
      transform.scale.set(band.width, 2.1, 1);
      transform.updateMatrix();
      windows.current!.setMatrixAt(index, transform.matrix);
      shade.setScalar(band.shade);
      windows.current!.setColorAt(index, shade);
    });
    for (const mesh of [bodies.current, caps.current, windows.current]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [buildings, bands]);
  return <>
    <instancedMesh ref={bodies} args={[undefined, undefined, buildings.length]}>
      <boxGeometry /><meshStandardMaterial color="#9f9d96" roughness={0.92} />
    </instancedMesh>
    <instancedMesh ref={caps} args={[undefined, undefined, buildings.length]}>
      <boxGeometry /><meshStandardMaterial color="#c1b5a0" roughness={0.82} />
    </instancedMesh>
    <instancedMesh ref={windows} args={[undefined, undefined, bands.length]}>
      <planeGeometry /><meshStandardMaterial color="#60727a" roughness={0.45} metalness={0.2} />
    </instancedMesh>
  </>;
}

/** Distant framing objects are sectioned to retain frustum culling. */
export function Skyline() {
  const cells = useMemo(() => groupByGrid(createSkyline(), 200), []);
  return <>{cells.map((cell) => <SkylineCell key={cell.key} buildings={cell.items} />)}</>;
}
