import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import {
  ROAD_START,
  ROAD_END,
  SIDE_STREETS,
  CITY_HALF_WIDTH,
  crossStreetsForScope,
  inWorldScope,
  roadEndForScope,
  type WorldScope,
} from "./world";
import { outskirtsHeight, isOutskirtsBuildingSite, houseWindowBands, HOUSE_WINDOW_BANDS } from "./outskirts";
import { rng, asphaltTexture, billboardTexture } from "./textures";
import { groupByGrid } from "./performance/sections";
import { isSkylineReserved } from "./composition/skyline";
import { Skyline } from "./composition/Skyline";

const dummy = new THREE.Object3D();
const color = new THREE.Color();
const palettes = ["#bcae97", "#c8bba5", "#afa79c", "#c6b196", "#a29d8e", "#d1c5b1"];


/** Grid strips meet exactly on shared vertices, avoiding cracks at city edges. */
function terrainGeometry(x0: number, x1: number, z0: number, z1: number) {
  const nx = Math.round((x1 - x0) / 20), nz = Math.round((z1 - z0) / 20);
  const vertices: number[] = [], colors: number[] = [], indices: number[] = [];
  const low = new THREE.Color("#777c60"), high = new THREE.Color("#858279");
  for (let z = 0; z <= nz; z++) for (let x = 0; x <= nx; x++) {
    const px = x0 + (x1 - x0) * x / nx, pz = z0 + (z1 - z0) * z / nz;
    const h = outskirtsHeight(px, pz);
    vertices.push(px, h, pz);
    color.copy(low).lerp(high, Math.min(1, h / 75));
    const variation = 0.94 + 0.06 * Math.sin(px / 75 + pz / 58);
    colors.push(color.r * variation, color.g * variation, color.b * variation);
  }
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    const a = z * (nx + 1) + x, b = a + nx + 1;
    indices.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function Hills({ scope }: { scope: WorldScope }) {
  const zEnd = roadEndForScope(scope);
  const southStart = scope === "district" ? -900 : -1320;
  const pieces = useMemo(() => [
    terrainGeometry(-800, -CITY_HALF_WIDTH, zEnd, ROAD_START),
    terrainGeometry(CITY_HALF_WIDTH, 800, zEnd, ROAD_START),
    terrainGeometry(-800, 800, ROAD_START, 680),
    terrainGeometry(-800, 800, southStart, zEnd),
  ], [zEnd, southStart]);
  return <group>{pieces.map((geometry, i) => <mesh key={i} geometry={geometry} receiveShadow>
    <meshStandardMaterial vertexColors roughness={1} />
  </mesh>)}</group>;
}

interface House { x: number; y: number; z: number; w: number; d: number; h: number; palette: number }
function DistantNeighborhoods({ scope }: { scope: WorldScope }) {
  const houses = useMemo(() => {
    const r = rng(711);
    const out: House[] = [];
    const add = (x: number, z: number) => {
      x += (r() - 0.5) * 12; z += (r() - 0.5) * 12;
      if (!isOutskirtsBuildingSite(x, z) || isSkylineReserved(x, z, 10)) return;
      if (!inWorldScope(z, scope, 240)) return;
      out.push({ x, y: outskirtsHeight(x, z), z, w: 9 + r() * 8, d: 9 + r() * 7, h: 5 + r() * 9, palette: Math.floor(r() * palettes.length) });
    };
    for (const side of [-1, 1]) for (const x of [160, 205, 255, 310]) {
      for (let z = ROAD_END - 20; z <= ROAD_START + 20; z += 37) if (r() > 0.13) add(side * x, z);
    }
    for (const side of [-1, 1]) for (const offset of [45, 85, 130, 180]) {
      const z = side > 0 ? ROAD_START + offset : ROAD_END - offset;
      for (let x = -290; x <= 290; x += 38) if (r() > 0.18) add(x, z);
    }
    return out;
  }, [scope]);
  const cells = useMemo(() => groupByGrid(houses), [houses]);
  return <>{cells.map((cell) => <HouseCell key={cell.key} houses={cell.items} />)}</>;
}

function HouseCell({ houses }: { houses: House[] }) {
  const bodies = useRef<THREE.InstancedMesh>(null);
  const roofs = useRef<THREE.InstancedMesh>(null);
  const windows = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!bodies.current || !roofs.current || !windows.current) return;
    houses.forEach((h, i) => {
      dummy.rotation.set(0, 0, 0); dummy.position.set(h.x, h.y + h.h / 2, h.z); dummy.scale.set(h.w, h.h, h.d); dummy.updateMatrix();
      bodies.current!.setMatrixAt(i, dummy.matrix); bodies.current!.setColorAt(i, color.set(palettes[h.palette]));
      dummy.position.set(h.x, h.y + h.h + 1, h.z); dummy.rotation.set(0, Math.PI / 4, 0);
      dummy.scale.set(h.w * 0.72, 2, h.d * 0.72); dummy.updateMatrix(); roofs.current!.setMatrixAt(i, dummy.matrix);
      houseWindowBands(h).forEach((band, k) => {
        dummy.rotation.set(0, band.rotation, 0);
        dummy.position.set(band.x, band.y, band.z);
        dummy.scale.set(band.width, 0.95, 1);
        dummy.updateMatrix();
        windows.current!.setMatrixAt(i * HOUSE_WINDOW_BANDS + k, dummy.matrix);
      });
    });
    for (const mesh of [bodies.current, roofs.current, windows.current]) { mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); }
    if (bodies.current.instanceColor) bodies.current.instanceColor.needsUpdate = true;
  }, [houses]);
  return <group>
    <instancedMesh ref={bodies} args={[undefined, undefined, houses.length]}><boxGeometry /><meshStandardMaterial roughness={0.9} /></instancedMesh>
    <instancedMesh ref={roofs} args={[undefined, undefined, houses.length]}><coneGeometry args={[1, 1, 4]} /><meshStandardMaterial color="#6d5e54" roughness={0.95} /></instancedMesh>
    <instancedMesh ref={windows} args={[undefined, undefined, houses.length * HOUSE_WINDOW_BANDS]}><planeGeometry /><meshStandardMaterial color="#465b61" roughness={0.5} metalness={0.15} /></instancedMesh>
  </group>;
}

interface OutskirtsTree { x: number; z: number; y: number; size: number; shade: number }
function OutskirtsTrees({ scope }: { scope: WorldScope }) {
  const trees = useMemo(() => {
    const r = rng(3141);
    const result: OutskirtsTree[] = [];
    for (let i = 0; i < 1000; i++) {
      const x = (r() - 0.5) * 1100;
      const z = ROAD_END - 330 + r() * (ROAD_START - ROAD_END + 660);
      if (!isOutskirtsBuildingSite(x, z) || isSkylineReserved(x, z, 5) || r() < 0.24) continue;
      if (!inWorldScope(z, scope, 260)) continue;
      result.push({ x, z, y: outskirtsHeight(x, z), size: 0.7 + r() * 1.3, shade: r() });
    }
    return result;
  }, [scope]);
  const cells = useMemo(() => groupByGrid(trees), [trees]);
  return <>{cells.map((cell) => <OutskirtsTreeCell key={cell.key} trees={cell.items} />)}</>;
}

function OutskirtsTreeCell({ trees }: { trees: OutskirtsTree[] }) {
  const trunks = useRef<THREE.InstancedMesh>(null);
  const canopies = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!trunks.current || !canopies.current) return;
    trees.forEach((tree, i) => {
      dummy.rotation.set(0, 0, 0); dummy.position.set(tree.x, tree.y + 1.5 * tree.size, tree.z);
      dummy.scale.set(0.24 * tree.size, 3 * tree.size, 0.24 * tree.size); dummy.updateMatrix();
      trunks.current!.setMatrixAt(i, dummy.matrix);
      dummy.position.set(tree.x, tree.y + 4.1 * tree.size, tree.z);
      dummy.scale.set(2.6 * tree.size, 2.3 * tree.size, 2.6 * tree.size); dummy.updateMatrix();
      canopies.current!.setMatrixAt(i, dummy.matrix);
      color.set(tree.shade > 0.6 ? "#788158" : tree.shade > 0.3 ? "#596d4e" : "#495f47");
      canopies.current!.setColorAt(i, color);
    });
    for (const mesh of [trunks.current, canopies.current]) { mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); }
    if (canopies.current.instanceColor) canopies.current.instanceColor.needsUpdate = true;
  }, [trees]);
  return <group>
    <instancedMesh ref={trunks} args={[undefined, undefined, trees.length]}><cylinderGeometry args={[0.7, 1, 1, 6]} /><meshStandardMaterial color="#625747" roughness={1} /></instancedMesh>
    <instancedMesh ref={canopies} args={[undefined, undefined, trees.length]}><icosahedronGeometry args={[1, 1]} /><meshStandardMaterial roughness={1} /></instancedMesh>
  </group>;
}

function RoadsBeyond({ scope }: { scope: WorldScope }) {
  const zEnd = roadEndForScope(scope);
  const cross = useMemo(() => crossStreetsForScope(scope), [scope]);
  const tex = useMemo(() => { const t = asphaltTexture().clone(); t.repeat.set(2, 14); t.needsUpdate = true; return t; }, []);
  return <group>
    {SIDE_STREETS.flatMap((x) => [ROAD_START + 50, zEnd - 50].map((z) => <mesh key={`${x}-${z}`} position={[x, 0.035, z]} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[14, 100]} /><meshStandardMaterial map={tex} roughness={0.9} />
    </mesh>))}
    {cross.flatMap((z) => [-1, 1].map((side) => <mesh key={`${z}-${side}`} position={[side * (CITY_HALF_WIDTH + 45), 0.035, z]} rotation-x={-Math.PI / 2} rotation-z={Math.PI / 2}>
      <planeGeometry args={[14, 90]} /><meshStandardMaterial map={tex} roughness={0.9} />
    </mesh>))}
  </group>;
}

/** Visible closures match the existing physical limits, rather than invisible walls. */
function CityLimits({ scope }: { scope: WorldScope }) {
  const zEnd = roadEndForScope(scope);
  const cross = useMemo(() => crossStreetsForScope(scope), [scope]);
  const sign = useMemo(() => billboardTexture(["ROAD CLOSED", "LOCAL ACCESS ONLY"], "#e9e0c9", "#9b3f25"), []);
  const barriers = useMemo(() => [
    ...SIDE_STREETS.flatMap((x) => [{ x, z: ROAD_START - 0.5, yaw: 0 }, { x, z: zEnd + 0.5, yaw: Math.PI }]),
    ...cross.flatMap((z) => [{ x: CITY_HALF_WIDTH - 0.5, z, yaw: Math.PI / 2 }, { x: -CITY_HALF_WIDTH + 0.5, z, yaw: -Math.PI / 2 }]),
  ], [zEnd, cross]);
  return <group>{barriers.map((b, i) => <group key={i} position={[b.x, 0, b.z]} rotation-y={b.yaw}>
    <mesh position={[0, 1, 0]}><boxGeometry args={[13.5, 0.36, 0.25]} /><meshStandardMaterial color="#e4dfd2" roughness={0.8} /></mesh>
    {[-5, -3, -1, 1, 3, 5].map((x) => <mesh key={x} position={[x, 1, 0.14]} rotation-z={-0.35}><planeGeometry args={[0.52, 0.37]} /><meshStandardMaterial color="#db7842" side={THREE.DoubleSide} /></mesh>)}
    {[-5.7, 5.7].map((x) => <mesh key={x} position={[x, 0.58, 0]}><boxGeometry args={[0.15, 1.16, 0.4]} /><meshStandardMaterial color="#565957" metalness={0.5} roughness={0.6} /></mesh>)}
    <mesh position={[0, 1.5, -0.14]} rotation-y={Math.PI}><planeGeometry args={[2.6, 0.65]} /><meshStandardMaterial map={sign} side={THREE.DoubleSide} /></mesh>
  </group>)}</group>;
}

export function Outskirts({ scope = "full" }: { scope?: WorldScope }) {
  return <group><Hills scope={scope} /><RoadsBeyond scope={scope} /><DistantNeighborhoods scope={scope} /><OutskirtsTrees scope={scope} /><Skyline /><CityLimits scope={scope} /></group>;
}
