import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { groupByGrid } from "../performance/sections";
import { createSkyline, skylineBands, type SkylineBuilding } from "./skyline";
import { outskirtsHeight } from "../outskirts";
import { useSettings } from "../settings/store";
import { surfaceLighting } from "../graphics/surfaceLighting";
import type { WorldScope } from "../world";
import { useQuality } from "../performance/QualityContext";
import { StreamingSection } from "../performance/StreamingSection";

function SkylineCell({ buildings, windowEmission }: { buildings: SkylineBuilding[]; windowEmission: number }) {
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
  return (
    <>
      <instancedMesh ref={bodies} args={[undefined, undefined, buildings.length]}>
        <boxGeometry />
        <meshStandardMaterial color="#9f9d96" roughness={0.92} />
      </instancedMesh>
      <instancedMesh ref={caps} args={[undefined, undefined, buildings.length]}>
        <boxGeometry />
        <meshStandardMaterial color="#c1b5a0" roughness={0.82} />
      </instancedMesh>
      <instancedMesh ref={windows} args={[undefined, undefined, bands.length]}>
        <planeGeometry />
        <meshStandardMaterial
          color="#4c6773"
          emissive="#ffb874"
          emissiveIntensity={windowEmission * 0.85}
          roughness={0.22}
          metalness={0.54}
          envMapIntensity={1.65}
        />
      </instancedMesh>
    </>
  );
}

interface CraneSite {
  x: number;
  z: number;
  baseY: number;
  height: number;
  jibYaw: number;
  jibLen: number;
}

const FULL_CRANE_SITES: readonly Omit<CraneSite, "baseY">[] = [
  { x: -46, z: -745, height: 112, jibYaw: 0.42, jibLen: 42 },
  { x: 34, z: -785, height: 128, jibYaw: -0.68, jibLen: 46 },
  { x: -32, z: 205, height: 116, jibYaw: 2.4, jibLen: 44 },
];

const DISTRICT_CRANE_SITES: readonly Omit<CraneSite, "baseY">[] = [
  { x: -24, z: -236, height: 88, jibYaw: 0.46, jibLen: 40 },
  { x: 36, z: -278, height: 104, jibYaw: -0.72, jibLen: 44 },
  { x: -24, z: 148, height: 92, jibYaw: 2.35, jibLen: 40 },
];

const craneSteelMat = new THREE.MeshStandardMaterial({ color: "#c28f3a", roughness: 0.56, metalness: 0.08 });
const craneCabMat = new THREE.MeshStandardMaterial({ color: "#edeae2", roughness: 0.55 });
const craneWeightMat = new THREE.MeshStandardMaterial({ color: "#585c60", roughness: 0.85 });
const craneBeaconMat = new THREE.MeshStandardMaterial({
  color: "#ff2a18",
  emissive: "#ff2a18",
  emissiveIntensity: 3.4,
  toneMapped: false,
});

/** Tall downtown lattice tower cranes silhouetted against the sunset sky. */
function TowerCranes({ scope }: { scope: WorldScope }) {
  const sites = useMemo<CraneSite[]>(
    () =>
      (scope === "district" ? DISTRICT_CRANE_SITES : FULL_CRANE_SITES).map((s) => ({
        ...s,
        baseY: outskirtsHeight(s.x, s.z),
      })),
    [scope],
  );

  return (
    <group>
      {sites.map((crane, idx) => (
        <group key={idx} position={[crane.x, crane.baseY, crane.z]}>
          {/* Lattice mast */}
          <mesh position={[0, crane.height / 2, 0]} material={craneSteelMat}>
            <boxGeometry args={[2.1, crane.height, 2.1]} />
          </mesh>
          {/* Rotating slewing assembly */}
          <group position={[0, crane.height, 0]} rotation-y={crane.jibYaw}>
            {/* Operator cab */}
            <mesh position={[1.4, 1.2, 0]} material={craneCabMat}>
              <boxGeometry args={[2.1, 2.4, 1.9]} />
            </mesh>
            {/* Apex cathead */}
            <mesh position={[0, 4.5, 0]} material={craneSteelMat}>
              <coneGeometry args={[1.4, 9, 4]} />
            </mesh>
            {/* Main jib */}
            <mesh position={[0, 1.5, crane.jibLen * 0.45]} material={craneSteelMat}>
              <boxGeometry args={[1.6, 1.8, crane.jibLen]} />
            </mesh>
            {/* Counter-jib */}
            <mesh position={[0, 1.5, -9]} material={craneSteelMat}>
              <boxGeometry args={[1.6, 1.5, 18]} />
            </mesh>
            {/* Concrete counterweight */}
            <mesh position={[0, 0.4, -15.5]} material={craneWeightMat}>
              <boxGeometry args={[2.8, 3.2, 4.6]} />
            </mesh>
            {/* Trolley cable & hook block */}
            <mesh position={[0, -9, crane.jibLen * 0.62]} material={craneWeightMat}>
              <cylinderGeometry args={[0.12, 0.12, 20, 5]} />
            </mesh>
            {/* Red aviation beacons */}
            <mesh position={[0, 9.3, 0]} material={craneBeaconMat}>
              <sphereGeometry args={[0.55, 8, 8]} />
            </mesh>
            <mesh position={[0, 2.5, crane.jibLen * 0.92]} material={craneBeaconMat}>
              <sphereGeometry args={[0.45, 8, 8]} />
            </mesh>
          </group>
        </group>
      ))}
    </group>
  );
}

const SKYLINE_CELL = 200;

/** Distant framing objects are sectioned to retain frustum culling, then streamed out entirely. */
export function Skyline({ scope = "full" }: { scope?: WorldScope }) {
  const timeOfDay = useSettings((s) => s.preferences.timeOfDay);
  const weather = useSettings((s) => s.preferences.weather);
  const tier = useQuality().tier;
  const windowEmission = surfaceLighting(timeOfDay, weather).windowEmission;
  const skylineRange = tier === "high" ? 720 : 480;
  const cells = useMemo(() => groupByGrid(createSkyline(9006, scope), SKYLINE_CELL), [scope]);
  return (
    <>
      {cells.map((cell) => {
        const [ix, iz] = cell.key.split(":").map(Number);
        const centerX = (Number.isFinite(ix) ? ix : 0) * SKYLINE_CELL + SKYLINE_CELL / 2;
        const centerZ = (Number.isFinite(iz) ? iz : 0) * SKYLINE_CELL + SKYLINE_CELL / 2;
        return (
          <StreamingSection
            key={cell.key}
            x={centerX}
            z={centerZ}
            halfExtent={SKYLINE_CELL * 0.75}
            range={skylineRange}
            hysteresis={2.5}
          >
            <SkylineCell buildings={cell.items} windowEmission={windowEmission} />
          </StreamingSection>
        );
      })}
      <TowerCranes scope={scope} />
    </>
  );
}
