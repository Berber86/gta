import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useSettings } from "../settings/store";
import { ATMOSPHERES, weatherLighting } from "./atmosphere";
import {
  createCourtyardFenceLayout,
  createPaintedCurbZones,
  createRoadStudLayout,
  createTowerCraneGeometry,
  createTowerCranePlacements,
  createUtilityGridLayout,
  createUtilityPoleGeometry,
  createWroughtIronFenceUnitGeometry,
} from "./urbanRealism";

const dummy = new THREE.Object3D();

export function UrbanRealism() {
  const timeOfDay = useSettings((s) => s.preferences.timeOfDay);
  const weather = useSettings((s) => s.preferences.weather);
  const lampFactor = weatherLighting(ATMOSPHERES[timeOfDay], weather).streetLights;

  /* ---------------- 1. Utility Poles, Transformers & Overhead Wires ---------------- */
  const utilityGrid = useMemo(() => createUtilityGridLayout(), []);
  const poleGeos = useMemo(() => createUtilityPoleGeometry(), []);
  const transformerPoles = useMemo(
    () => utilityGrid.poles.filter((p) => p.hasTransformer),
    [utilityGrid],
  );
  const wireGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(utilityGrid.wirePositions, 3));
    g.computeBoundingSphere();
    return g;
  }, [utilityGrid]);

  const poleWoodRef = useRef<THREE.InstancedMesh>(null);
  const poleHwRef = useRef<THREE.InstancedMesh>(null);
  const poleTxRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const wood = poleWoodRef.current;
    const hw = poleHwRef.current;
    if (wood && hw) {
      utilityGrid.poles.forEach((p, i) => {
        dummy.position.set(p.x, 0, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        wood.setMatrixAt(i, dummy.matrix);
        hw.setMatrixAt(i, dummy.matrix);
      });
      wood.instanceMatrix.needsUpdate = true;
      hw.instanceMatrix.needsUpdate = true;
      wood.computeBoundingSphere();
      hw.computeBoundingSphere();
    }
    const tx = poleTxRef.current;
    if (tx) {
      transformerPoles.forEach((p, i) => {
        dummy.position.set(p.x, 0, p.z);
        dummy.rotation.set(0, p.side === -1 ? 0 : Math.PI, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        tx.setMatrixAt(i, dummy.matrix);
      });
      tx.instanceMatrix.needsUpdate = true;
      tx.computeBoundingSphere();
    }
  }, [utilityGrid, transformerPoles]);

  /* ------------------ 2. Skyline Lattice Construction Tower Cranes ------------------ */
  const craneGeo = useMemo(() => createTowerCraneGeometry(), []);
  const cranePlacements = useMemo(() => createTowerCranePlacements(), []);

  /* -------------------- 3. Painted Red & Yellow Curb Zones -------------------- */
  const curbZones = useMemo(() => createPaintedCurbZones(), []);
  const redZones = useMemo(() => curbZones.filter((z) => z.kind === "red"), [curbZones]);
  const yellowZones = useMemo(() => curbZones.filter((z) => z.kind === "yellow"), [curbZones]);
  const redCurbRef = useRef<THREE.InstancedMesh>(null);
  const yellowCurbRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const applyZones = (mesh: THREE.InstancedMesh | null, list: typeof redZones) => {
      if (!mesh) return;
      list.forEach((zone, i) => {
        dummy.position.set(zone.x, zone.y, zone.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, zone.length);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    };
    applyZones(redCurbRef.current, redZones);
    applyZones(yellowCurbRef.current, yellowZones);
  }, [redZones, yellowZones]);

  /* ---------------- 4. Retroreflective Raised Pavement Road Studs ---------------- */
  const studs = useMemo(() => createRoadStudLayout(), []);
  const amberStuds = useMemo(() => studs.filter((s) => s.kind === "amber"), [studs]);
  const whiteStuds = useMemo(() => studs.filter((s) => s.kind === "white"), [studs]);
  const amberStudRef = useRef<THREE.InstancedMesh>(null);
  const whiteStudRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const placeStuds = (mesh: THREE.InstancedMesh | null, list: typeof amberStuds) => {
      if (!mesh) return;
      list.forEach((s, i) => {
        dummy.position.set(s.x, 0.015, s.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    };
    placeStuds(amberStudRef.current, amberStuds);
    placeStuds(whiteStudRef.current, whiteStuds);
  }, [amberStuds, whiteStuds]);

  /* ----------- 5. Wrought-Iron Courtyard Fences & Boxwood Hedge Banks ----------- */
  const fenceSpans = useMemo(() => createCourtyardFenceLayout(), []);
  const fenceUnitGeo = useMemo(() => createWroughtIronFenceUnitGeometry(), []);
  const fenceUnits = useMemo(() => {
    const units: Array<{ x: number; z: number; side: -1 | 1 }> = [];
    for (const span of fenceSpans) {
      const count = Math.max(1, Math.round(span.length / 4));
      const startZ = span.z - ((count - 1) * 4) / 2;
      for (let k = 0; k < count; k++) {
        units.push({ x: span.x, z: startZ + k * 4, side: span.side });
      }
    }
    return units;
  }, [fenceSpans]);

  const fenceRef = useRef<THREE.InstancedMesh>(null);
  const hedgeRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const fence = fenceRef.current;
    if (fence) {
      fenceUnits.forEach((u, i) => {
        dummy.position.set(u.x, 0.14, u.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        fence.setMatrixAt(i, dummy.matrix);
      });
      fence.instanceMatrix.needsUpdate = true;
      fence.computeBoundingSphere();
    }
    const hedge = hedgeRef.current;
    if (hedge) {
      fenceSpans.forEach((span, i) => {
        dummy.position.set(span.x + span.side * 0.42, 0.56, span.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0.72, 0.86, span.length - 0.35);
        dummy.updateMatrix();
        hedge.setMatrixAt(i, dummy.matrix);
      });
      hedge.instanceMatrix.needsUpdate = true;
      hedge.computeBoundingSphere();
    }
  }, [fenceUnits, fenceSpans]);

  useEffect(
    () => () => {
      poleGeos.wood.dispose();
      poleGeos.hardware.dispose();
      poleGeos.transformer.dispose();
      wireGeo.dispose();
      craneGeo.steelYellow.dispose();
      craneGeo.darkRigging.dispose();
      craneGeo.counterweight.dispose();
      fenceUnitGeo.dispose();
    },
    [poleGeos, wireGeo, craneGeo, fenceUnitGeo],
  );

  const studGlow = 0.35 + lampFactor * 2.1 + (timeOfDay === "sunset" ? 0.65 : 0);
  const beaconGlow = 1.2 + lampFactor * 4.5 + (timeOfDay === "sunset" ? 1.4 : 0);

  return (
    <group name="urban-realism">
      {/* 1. Utility Poles, Crossarms, Transformers & Multi-Cable Overhead Grid */}
      <instancedMesh
        ref={poleWoodRef}
        args={[poleGeos.wood, undefined, utilityGrid.poles.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#594739" roughness={0.88} metalness={0.04} />
      </instancedMesh>
      <instancedMesh ref={poleHwRef} args={[poleGeos.hardware, undefined, utilityGrid.poles.length]}>
        <meshStandardMaterial color="#8d99a6" roughness={0.38} metalness={0.68} />
      </instancedMesh>
      <instancedMesh
        ref={poleTxRef}
        args={[poleGeos.transformer, undefined, transformerPoles.length]}
        castShadow
      >
        <meshStandardMaterial color="#6e7782" roughness={0.44} metalness={0.62} />
      </instancedMesh>
      <lineSegments geometry={wireGeo}>
        <lineBasicMaterial color="#181c22" transparent opacity={0.78} />
      </lineSegments>

      {/* 2. Skyline Lattice Construction Tower Cranes */}
      {cranePlacements.map((c, idx) => (
        <group key={`crane-${idx}`} position={[c.x, c.y, c.z]} rotation-y={c.yaw} scale={c.scale}>
          <mesh geometry={craneGeo.steelYellow} castShadow>
            <meshStandardMaterial color="#d89624" roughness={0.46} metalness={0.45} />
          </mesh>
          <mesh geometry={craneGeo.darkRigging}>
            <meshStandardMaterial color="#232830" roughness={0.42} metalness={0.65} />
          </mesh>
          <mesh geometry={craneGeo.counterweight}>
            <meshStandardMaterial color="#9aa0a6" roughness={0.85} metalness={0.05} />
          </mesh>
          <mesh position={craneGeo.beaconPos}>
            <sphereGeometry args={[0.28, 10, 8]} />
            <meshStandardMaterial
              color="#ff2a2a"
              emissive="#ff1f1f"
              emissiveIntensity={beaconGlow}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}

      {/* 3. Painted Municipal Red & Commercial Yellow Curb Zones */}
      <instancedMesh ref={redCurbRef} args={[undefined, undefined, redZones.length]} castShadow receiveShadow>
        <boxGeometry args={[0.115, 0.156, 1]} />
        <meshStandardMaterial color="#ab2f29" roughness={0.68} metalness={0.04} />
      </instancedMesh>
      <instancedMesh ref={yellowCurbRef} args={[undefined, undefined, yellowZones.length]} castShadow receiveShadow>
        <boxGeometry args={[0.115, 0.156, 1]} />
        <meshStandardMaterial color="#cf9728" roughness={0.66} metalness={0.04} />
      </instancedMesh>

      {/* 4. Raised Retroreflective Amber & White Pavement Studs (Cat's-Eyes) */}
      <instancedMesh ref={amberStudRef} args={[undefined, undefined, amberStuds.length]}>
        <boxGeometry args={[0.105, 0.024, 0.105]} />
        <meshStandardMaterial
          color="#f59e0b"
          emissive="#fb923c"
          emissiveIntensity={studGlow}
          roughness={0.24}
          metalness={0.35}
        />
      </instancedMesh>
      <instancedMesh ref={whiteStudRef} args={[undefined, undefined, whiteStuds.length]}>
        <boxGeometry args={[0.105, 0.024, 0.105]} />
        <meshStandardMaterial
          color="#f1f5f9"
          emissive="#e2e8f0"
          emissiveIntensity={studGlow * 0.85}
          roughness={0.22}
          metalness={0.38}
        />
      </instancedMesh>

      {/* 5. Wrought-Iron Courtyard Perimeter Picket Fences & Manicured Boxwood Hedges */}
      <instancedMesh
        ref={fenceRef}
        args={[fenceUnitGeo, undefined, fenceUnits.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#1b1f26" roughness={0.42} metalness={0.78} />
      </instancedMesh>
      <instancedMesh
        ref={hedgeRef}
        args={[undefined, undefined, fenceSpans.length]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#2f5732" roughness={0.86} metalness={0.02} />
      </instancedMesh>
    </group>
  );
}
