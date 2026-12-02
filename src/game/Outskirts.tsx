import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import {
  ROAD_START,
  ROAD_END,
  crossStreetsForScope,
  halfWidthForScope,
  inWorldScope,
  roadEndForScope,
  roadStartForScope,
  sideStreetsForScope,
  type WorldScope,
} from "./world";
import { outskirtsHeight, isOutskirtsBuildingSite, houseWindowBands, HOUSE_WINDOW_BANDS } from "./outskirts";
import { Countryside } from "./composition/Countryside";
import { isCountrysideSceneryReserved, isOpenCityGateway } from "./composition/countryside";
import { rng, asphaltTexture, billboardTexture, foliageTexture, stoneStuccoTexture } from "./textures";
import { createCanopyMassGeometry } from "./vegetation/palmGeometry";
import { groupByGrid } from "./performance/sections";
import { SectionGroup } from "./performance/Culling";
import { isSkylineReserved } from "./composition/skyline";
import { Skyline } from "./composition/Skyline";
import { useQuality } from "./performance/QualityContext";
import { useSettings } from "./settings/store";
import { surfaceLighting } from "./graphics/surfaceLighting";

const dummy = new THREE.Object3D();
const color = new THREE.Color();
const palettes = ["#bcae97", "#c8bba5", "#afa79c", "#c6b196", "#a29d8e", "#d1c5b1"];

/** Grid strips meet exactly on shared vertices, avoiding cracks at city edges. */
function terrainGeometry(x0: number, x1: number, z0: number, z1: number, nx = Math.max(4, Math.round((x1 - x0) / 20)), nz = Math.max(4, Math.round((z1 - z0) / 20))) {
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
  const quality = useQuality();
  const halfW = halfWidthForScope(scope);
  const zStart = roadStartForScope(scope);
  const zEnd = roadEndForScope(scope);
  const southStart = scope === "district" ? -900 : -1320;
  const pieces = useMemo(() => {
    const nxSide = Math.max(8, Math.round((800 - halfW) / 20));
    const nxCenter = Math.max(4, Math.round((halfW * 2) / 20));
    const nzNorth = Math.max(8, Math.round((680 - zStart) / 20));
    const nzMid = Math.max(6, Math.round((zStart - zEnd) / 20));
    const nzSouth = Math.max(8, Math.round((zEnd - southStart) / 20));
    return [
      terrainGeometry(-800, -halfW, zStart, 680, nxSide, nzNorth),
      terrainGeometry(-halfW, halfW, zStart, 680, nxCenter, nzNorth),
      terrainGeometry(halfW, 800, zStart, 680, nxSide, nzNorth),
      terrainGeometry(-800, -halfW, zEnd, zStart, nxSide, nzMid),
      terrainGeometry(halfW, 800, zEnd, zStart, nxSide, nzMid),
      terrainGeometry(-800, -halfW, southStart, zEnd, nxSide, nzSouth),
      terrainGeometry(-halfW, halfW, southStart, zEnd, nxCenter, nzSouth),
      terrainGeometry(halfW, 800, southStart, zEnd, nxSide, nzSouth),
    ];
  }, [halfW, zStart, zEnd, southStart]);
  return <group>{pieces.map((geometry, i) => <mesh key={i} geometry={geometry} receiveShadow={quality.tier === "high"}>
    <meshStandardMaterial vertexColors roughness={1} />
  </mesh>)}</group>;
}

interface House { x: number; y: number; z: number; w: number; d: number; h: number; palette: number }
function DistantNeighborhoods({ scope }: { scope: WorldScope }) {
  const timeOfDay = useSettings((s) => s.preferences.timeOfDay);
  const weather = useSettings((s) => s.preferences.weather);
  const windowEmission = surfaceLighting(timeOfDay, weather).windowEmission;
  const houses = useMemo(() => {
    const r = rng(711);
    const out: House[] = [];
    const add = (x: number, z: number) => {
      x += (r() - 0.5) * 12; z += (r() - 0.5) * 12;
      if (!isOutskirtsBuildingSite(x, z) || isSkylineReserved(x, z, 10) || isCountrysideSceneryReserved(x, z, scope)) return;
      if (!inWorldScope(z, scope, 220)) return;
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
  return <>
    {cells.map((cell) => {
      const zs = cell.items.map((h) => h.z);
      const from = Math.min(...zs) - 20;
      const to = Math.max(...zs) + 20;
      return (
        <SectionGroup key={cell.key} z={(from + to) / 2} range={420} from={from} to={to}>
          <HouseCell houses={cell.items} windowEmission={windowEmission} />
        </SectionGroup>
      );
    })}
  </>;
}

function HouseCell({ houses, windowEmission }: { houses: House[]; windowEmission: number }) {
  const bodies = useRef<THREE.InstancedMesh>(null);
  const roofs = useRef<THREE.InstancedMesh>(null);
  const windows = useRef<THREE.InstancedMesh>(null);
  const stucco = useMemo(() => stoneStuccoTexture(), []);
  const bands = useMemo(() => houses.flatMap(houseWindowBands), [houses]);
  useLayoutEffect(() => {
    if (!bodies.current || !roofs.current || !windows.current) return;
    houses.forEach((h, i) => {
      dummy.rotation.set(0, 0, 0); dummy.position.set(h.x, h.y + h.h / 2, h.z);
      dummy.scale.set(h.w, h.h, h.d); dummy.updateMatrix(); bodies.current!.setMatrixAt(i, dummy.matrix);
      color.set(palettes[h.palette]); bodies.current!.setColorAt(i, color);
      dummy.position.set(h.x, h.y + h.h + 1.1, h.z); dummy.rotation.set(0, Math.PI / 4, 0);
      dummy.scale.set(h.w * 0.78, 2.2, h.d * 0.78); dummy.updateMatrix(); roofs.current!.setMatrixAt(i, dummy.matrix);
    });
    bands.forEach((band, i) => {
      dummy.position.set(band.x, band.y, band.z); dummy.rotation.set(0, band.rotation, 0);
      dummy.scale.set(band.width, 0.9, 1); dummy.updateMatrix(); windows.current!.setMatrixAt(i, dummy.matrix);
    });
    for (const mesh of [bodies.current, roofs.current, windows.current]) { mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); }
    if (bodies.current.instanceColor) bodies.current.instanceColor.needsUpdate = true;
  }, [houses, bands]);
  return <group>
    <instancedMesh ref={bodies} args={[undefined, undefined, houses.length]}><boxGeometry /><meshStandardMaterial map={stucco} roughness={0.92} /></instancedMesh>
    <instancedMesh ref={roofs} args={[undefined, undefined, houses.length]}><coneGeometry args={[1, 1, 4]} /><meshStandardMaterial color="#6d5e54" roughness={0.95} /></instancedMesh>
    <instancedMesh ref={windows} args={[undefined, undefined, houses.length * HOUSE_WINDOW_BANDS]}><planeGeometry /><meshStandardMaterial color="#3c5056" emissive="#ffc486" emissiveIntensity={windowEmission * 0.55} roughness={0.4} metalness={0.22} /></instancedMesh>
  </group>;
}

interface OutskirtsTree { x: number; z: number; y: number; size: number; shade: number }
function OutskirtsTrees({ scope }: { scope: WorldScope }) {
  const halfW = halfWidthForScope(scope);
  const zStart = roadStartForScope(scope);
  const zEnd = roadEndForScope(scope);
  const cross = useMemo(() => crossStreetsForScope(scope), [scope]);
  const trees = useMemo(() => {
    const r = rng(3141);
    const result: OutskirtsTree[] = [];
    for (let i = 0; i < 1000; i++) {
      const x = (r() - 0.5) * 1100;
      const z = ROAD_END - 330 + r() * (ROAD_START - ROAD_END + 660);
      if (!isOutskirtsBuildingSite(x, z) || isSkylineReserved(x, z, 5) || isCountrysideSceneryReserved(x, z, scope) || r() < 0.24) continue;
      if (!inWorldScope(z, scope, 240)) continue;
      result.push({ x, z, y: outskirtsHeight(x, z), size: 0.7 + r() * 1.3, shade: r() });
    }
    if (scope === "district") {
      // Frame the compact district's outer green belt and horizon corridor flanks without blocking roadways.
      for (let i = 0; i < 165; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const inCorridor = i >= 110;
        const x = inCorridor
          ? side * (12.5 + r() * 48)
          : side * (halfW + 14 + r() * 55);
        const z = inCorridor
          ? (i % 4 < 2 ? zEnd - 8 - r() * 78 : zStart + 8 + r() * 72)
          : zEnd - 45 + r() * (zStart - zEnd + 90);
        if (!inCorridor && cross.some((cz) => Math.abs(z - cz) < 18)) continue;
        if (Math.abs(x) < 12) continue;
        result.push({ x, z, y: outskirtsHeight(x, z), size: 0.85 + r() * 1.15, shade: r() });
      }
    }
    return result;
  }, [scope, halfW, zStart, zEnd, cross]);
  const cells = useMemo(() => groupByGrid(trees), [trees]);
  return <>
    {cells.map((cell) => {
      const zs = cell.items.map((t) => t.z);
      const from = Math.min(...zs) - 10;
      const to = Math.max(...zs) + 10;
      return (
        <SectionGroup key={cell.key} z={(from + to) / 2} range={420} from={from} to={to}>
          <OutskirtsTreeCell trees={cell.items} />
        </SectionGroup>
      );
    })}
  </>;
}

function OutskirtsTreeCell({ trees }: { trees: OutskirtsTree[] }) {
  const trunks = useRef<THREE.InstancedMesh>(null);
  const canopies = useRef<THREE.InstancedMesh>(null);
  const canopyGeo = useMemo(() => createCanopyMassGeometry({ radius: 1, lumpiness: 0.34, widthSegments: 10, seed: 5.2 }), []);
  const foliage = useMemo(() => foliageTexture(), []);
  useEffect(() => () => canopyGeo.dispose(), [canopyGeo]);
  useLayoutEffect(() => {
    if (!trunks.current || !canopies.current) return;
    trees.forEach((tree, i) => {
      dummy.rotation.set(0, 0, 0); dummy.position.set(tree.x, tree.y + 1.5 * tree.size, tree.z);
      dummy.scale.set(0.24 * tree.size, 3 * tree.size, 0.24 * tree.size); dummy.updateMatrix();
      trunks.current!.setMatrixAt(i, dummy.matrix);
      dummy.position.set(tree.x, tree.y + 4.1 * tree.size, tree.z);
      dummy.rotation.set(0, tree.shade * Math.PI * 2, 0);
      dummy.scale.set(2.45 * tree.size, 2.05 * tree.size, 2.45 * tree.size); dummy.updateMatrix();
      canopies.current!.setMatrixAt(i, dummy.matrix);
      color.set(tree.shade > 0.6 ? "#a0b07e" : tree.shade > 0.3 ? "#829a70" : "#6c8664");
      canopies.current!.setColorAt(i, color);
    });
    for (const mesh of [trunks.current, canopies.current]) { mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); }
    if (canopies.current.instanceColor) canopies.current.instanceColor.needsUpdate = true;
  }, [trees]);
  return <group>
    <instancedMesh ref={trunks} args={[undefined, undefined, trees.length]}><cylinderGeometry args={[0.7, 1, 1, 6]} /><meshStandardMaterial color="#625747" roughness={1} /></instancedMesh>
    <instancedMesh ref={canopies} args={[canopyGeo, undefined, trees.length]}><meshStandardMaterial map={foliage} roughness={0.96} /></instancedMesh>
  </group>;
}

/** Mid-ground urban buildings flanking road extensions so the boulevard connects smoothly to the skyline. */
function HorizonMidground({ scope }: { scope: WorldScope }) {
  const timeOfDay = useSettings((s) => s.preferences.timeOfDay);
  const weather = useSettings((s) => s.preferences.weather);
  const windowEmission = surfaceLighting(timeOfDay, weather).windowEmission;
  const blocks = useMemo(() => {
    const r = rng(941);
    const zStart = roadStartForScope(scope);
    const zEnd = roadEndForScope(scope);
    const edgeGap = scope === "district" ? 78 : 104;
    const out: House[] = [];
    for (const dir of [-1, 1] as const) {
      const zMin = dir < 0 ? zEnd - edgeGap + 8 : zStart + 12;
      const zMax = dir < 0 ? zEnd - 12 : zStart + edgeGap - 8;
      for (const side of [-1, 1] as const) {
        for (const colX of [22, 42]) {
          for (let z = zMin; z <= zMax; z += 22) {
            const x = side * colX + (r() - 0.5) * 3;
            const w = 13 + r() * 6;
            const d = 14 + r() * 5;
            const h = 9 + r() * 12;
            out.push({ x, y: outskirtsHeight(x, z), z, w, d, h, palette: Math.floor(r() * palettes.length) });
          }
        }
      }
    }
    return out;
  }, [scope]);
  return <HouseCell houses={blocks} windowEmission={windowEmission} />;
}

function RoadsBeyond({ scope }: { scope: WorldScope }) {
  const halfW = halfWidthForScope(scope);
  const zStart = roadStartForScope(scope);
  const zEnd = roadEndForScope(scope);
  const sideStreets = useMemo(() => sideStreetsForScope(scope), [scope]);
  const cross = useMemo(() => crossStreetsForScope(scope), [scope]);
  const tex = useMemo(() => { const t = asphaltTexture().clone(); t.repeat.set(2, 14); t.needsUpdate = true; return t; }, []);
  return <group>
    {sideStreets.flatMap((x) => [zStart + 50, zEnd - 50].map((z) => <group key={`${x}-${z}`}>
      <mesh position={[x, 0.035, z]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[14, 100]} /><meshStandardMaterial map={tex} roughness={0.9} />
      </mesh>
      {[-9.15, 9.15].map((sx) => (
        <mesh key={sx} position={[x + sx, 0.075, z]}>
          <boxGeometry args={[4.3, 0.15, 100]} />
          <meshStandardMaterial color="#a69f93" roughness={0.92} />
        </mesh>
      ))}
      {[-0.18, 0.18].map((offset) => (
        <mesh key={offset} position={[x + offset, 0.042, z]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[0.12, 96]} />
          <meshStandardMaterial color="#d29f33" roughness={0.8} />
        </mesh>
      ))}
    </group>))}
    {cross.flatMap((z) => ([-1, 1] as const)
      .filter((side) => !isOpenCityGateway(side, z, scope))
      .map((side) => <group key={`${z}-${side}`}>
      <mesh position={[side * (halfW + 45), 0.035, z]} rotation-x={-Math.PI / 2} rotation-z={Math.PI / 2}>
        <planeGeometry args={[14, 90]} /><meshStandardMaterial map={tex} roughness={0.9} />
      </mesh>
      {[-0.18, 0.18].map((offset) => (
        <mesh key={offset} position={[side * (halfW + 45), 0.042, z + offset]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[86, 0.12]} />
          <meshStandardMaterial color="#d29f33" roughness={0.8} />
        </mesh>
      ))}
    </group>))}
  </group>;
}

/** Visible closures match the existing physical limits, rather than invisible walls. */
function CityLimits({ scope }: { scope: WorldScope }) {
  const halfW = halfWidthForScope(scope);
  const zStart = roadStartForScope(scope);
  const zEnd = roadEndForScope(scope);
  const sideStreets = useMemo(() => sideStreetsForScope(scope), [scope]);
  const cross = useMemo(() => crossStreetsForScope(scope), [scope]);
  const stucco = useMemo(() => stoneStuccoTexture(), []);
  const sign = useMemo(() => billboardTexture(["ROAD CLOSED", "LOCAL ACCESS ONLY"], "#dfd6c2", "#9b3f25"), []);
  const barriers = useMemo(() => [
    ...sideStreets.flatMap((x) => [{ x, z: zStart - 0.5, yaw: 0 }, { x, z: zEnd + 0.5, yaw: Math.PI }]),
    ...cross.flatMap((z) => [
      ...(!isOpenCityGateway(1, z, scope) ? [{ x: halfW - 0.5, z, yaw: Math.PI / 2 }] : []),
      ...(!isOpenCityGateway(-1, z, scope) ? [{ x: -halfW + 0.5, z, yaw: -Math.PI / 2 }] : []),
    ]),
  ], [halfW, zStart, zEnd, sideStreets, cross, scope]);
  return <group>{barriers.map((b, i) => <group key={i} position={[b.x, 0, b.z]} rotation-y={b.yaw}>
    <mesh position={[0, 0.34, 0]}><boxGeometry args={[13.6, 0.68, 0.55]} /><meshStandardMaterial color="#a9a398" map={stucco} roughness={0.92} /></mesh>
    <mesh position={[0, 0.96, 0]}><boxGeometry args={[13.5, 0.32, 0.22]} /><meshStandardMaterial color="#dfd9cb" map={stucco} roughness={0.85} /></mesh>
    {[-5, -3, -1, 1, 3, 5].map((x) => <mesh key={x} position={[x, 0.96, 0.12]} rotation-z={-0.35}><planeGeometry args={[0.52, 0.33]} /><meshStandardMaterial color="#db7842" side={THREE.DoubleSide} /></mesh>)}
    {[-5.7, 5.7].map((x) => <group key={x}>
      <mesh position={[x, 0.58, 0]}><boxGeometry args={[0.16, 1.16, 0.42]} /><meshStandardMaterial color="#565957" metalness={0.5} roughness={0.6} /></mesh>
      <mesh position={[x, 1.24, 0]}><cylinderGeometry args={[0.09, 0.11, 0.16, 10]} /><meshStandardMaterial color="#b46918" emissive="#e88d22" emissiveIntensity={1.4} roughness={0.3} /></mesh>
    </group>)}
    {[-4.2, 4.2].map((x) => <group key={`cone-${x}`} position={[x, 0, 1.05]}>
      <mesh position={[0, 0.025, 0]}><boxGeometry args={[0.38, 0.05, 0.38]} /><meshStandardMaterial color="#232527" roughness={0.9} /></mesh>
      <mesh position={[0, 0.34, 0]}><cylinderGeometry args={[0.05, 0.16, 0.62, 10]} /><meshStandardMaterial color="#d85f24" roughness={0.65} /></mesh>
    </group>)}
    <mesh position={[0, 1.48, -0.14]} rotation-y={Math.PI}><planeGeometry args={[2.6, 0.65]} /><meshStandardMaterial map={sign} roughness={0.72} side={THREE.DoubleSide} /></mesh>
  </group>)}</group>;
}

export function Outskirts({ scope = "full" }: { scope?: WorldScope }) {
  return <group><Hills scope={scope} /><Countryside scope={scope} /><RoadsBeyond scope={scope} /><HorizonMidground scope={scope} /><DistantNeighborhoods scope={scope} /><OutskirtsTrees scope={scope} /><Skyline scope={scope} /><CityLimits scope={scope} /></group>;
}
