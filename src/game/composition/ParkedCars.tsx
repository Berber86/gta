import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BODY_HALF_LENGTH, BODY_HALF_WIDTH, parkedCars, type LotSurface } from "./lotSurfaces";
import { getCarBody, getCarGlass, getCarTrim } from "../carGeometry";
import { contactShadowTexture } from "../textures";

/**
 * Sculpted clearcoat vehicles parked across Sunset City's courtyards.
 *
 * Batched in 45 m sections so walking into any courtyard on foot reveals real
 * beveled sedans & SUVs with tinted glasshouses, shutlines, alloy rims, head/tail
 * lamp lenses and contact shadows at static instanced draw-call cost (zero per-frame CPU).
 */
const BODY_LENGTH = BODY_HALF_LENGTH * 2;
const HALF_WIDTH = BODY_HALF_WIDTH;
const WHEEL = { radius: 0.35, width: 0.24 };
const CAR_SECTION = 45;

interface Section {
  section: number;
  cars: ReturnType<typeof parkedCars>;
}

function sectionsOf(cars: ReturnType<typeof parkedCars>): Section[] {
  const map = new Map<number, Section>();
  for (const car of cars) {
    const section = Math.floor(car.z / CAR_SECTION);
    const entry = map.get(section) ?? { section, cars: [] };
    entry.cars.push(car);
    map.set(section, entry);
  }
  return [...map.values()].sort((a, b) => a.section - b.section);
}

let cachedTrimAndGrille: THREE.BufferGeometry | null = null;
function getParkedDarkTrimGeometry(): THREE.BufferGeometry {
  if (cachedTrimAndGrille) return cachedTrimAndGrille;
  const baseTrim = getCarTrim("sedan").clone();
  const grille = new THREE.BoxGeometry(0.92, 0.24, 0.06);
  grille.translate(0, 0.62, 2.49);
  const rearDiffuser = new THREE.BoxGeometry(1.52, 0.14, 0.08);
  rearDiffuser.translate(0, 0.36, -2.42);
  const plateRear = new THREE.BoxGeometry(0.50, 0.15, 0.03);
  plateRear.translate(0, 0.60, -2.48);
  cachedTrimAndGrille = mergeGeometries([baseTrim, grille, rearDiffuser, plateRear], false)!;
  baseTrim.dispose();
  grille.dispose();
  rearDiffuser.dispose();
  plateRear.dispose();
  return cachedTrimAndGrille;
}

let cachedTaillightGeo: THREE.BufferGeometry | null = null;
function getParkedTaillightGeometry(): THREE.BufferGeometry {
  if (cachedTaillightGeo) return cachedTaillightGeo;
  const left = new THREE.BoxGeometry(0.48, 0.095, 0.05);
  left.translate(-0.62, 0.82, -2.47);
  const right = new THREE.BoxGeometry(0.48, 0.095, 0.05);
  right.translate(0.62, 0.82, -2.47);
  cachedTaillightGeo = mergeGeometries([left, right], false)!;
  left.dispose();
  right.dispose();
  return cachedTaillightGeo;
}

let cachedHeadlightGeo: THREE.BufferGeometry | null = null;
function getParkedHeadlightGeometry(): THREE.BufferGeometry {
  if (cachedHeadlightGeo) return cachedHeadlightGeo;
  const left = new THREE.BoxGeometry(0.42, 0.12, 0.06);
  left.translate(-0.66, 0.70, 2.47);
  const right = new THREE.BoxGeometry(0.42, 0.12, 0.06);
  right.translate(0.66, 0.70, 2.47);
  cachedHeadlightGeo = mergeGeometries([left, right], false)!;
  left.dispose();
  right.dispose();
  return cachedHeadlightGeo;
}

const parkedShared = {
  bodyMat: new THREE.MeshPhysicalMaterial({
    color: "#ffffff",
    roughness: 0.28,
    metalness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.07,
    envMapIntensity: 1.35,
  }),
  glassMat: new THREE.MeshPhysicalMaterial({
    color: "#1a2430",
    roughness: 0.06,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 2.1,
  }),
  trimMat: new THREE.MeshStandardMaterial({
    color: "#171b22",
    roughness: 0.58,
    metalness: 0.25,
  }),
  tireGeo: new THREE.CylinderGeometry(WHEEL.radius, WHEEL.radius, WHEEL.width, 16),
  rimGeo: new THREE.CylinderGeometry(0.22, 0.22, WHEEL.width + 0.014, 12),
  tireMat: new THREE.MeshStandardMaterial({ color: "#1a1c20", roughness: 0.88, metalness: 0.04 }),
  rimMat: new THREE.MeshStandardMaterial({ color: "#cfd6e0", roughness: 0.16, metalness: 0.92 }),
  tailMat: new THREE.MeshStandardMaterial({
    color: "#b91c1c",
    emissive: "#7f1d1d",
    emissiveIntensity: 0.35,
    roughness: 0.2,
  }),
  headMat: new THREE.MeshStandardMaterial({
    color: "#e6edf7",
    roughness: 0.14,
    metalness: 0.35,
  }),
};

export function ParkedCars({ surfaces }: { surfaces?: readonly LotSurface[] }) {
  const sections = useMemo(() => sectionsOf(parkedCars(surfaces)), [surfaces]);
  return (
    <>
      {sections.map((section) => (
        <ParkedCarSection key={section.section} z={(section.section + 0.5) * CAR_SECTION} cars={section.cars} />
      ))}
    </>
  );
}

function ParkedCarSection({ z, cars }: { z: number; cars: Section["cars"] }) {
  const bodies = useRef<THREE.InstancedMesh>(null);
  const cabins = useRef<THREE.InstancedMesh>(null);
  const trims = useRef<THREE.InstancedMesh>(null);
  const tails = useRef<THREE.InstancedMesh>(null);
  const heads = useRef<THREE.InstancedMesh>(null);
  const wheels = useRef<THREE.InstancedMesh>(null);
  const rims = useRef<THREE.InstancedMesh>(null);
  const patches = useRef<THREE.InstancedMesh>(null);

  const bodyGeo = useMemo(() => getCarBody("sedan"), []);
  const glassGeo = useMemo(() => getCarGlass("sedan"), []);
  const trimGeo = useMemo(() => getParkedDarkTrimGeometry(), []);
  const tailGeo = useMemo(() => getParkedTaillightGeometry(), []);
  const headGeo = useMemo(() => getParkedHeadlightGeometry(), []);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tint = useMemo(() => new THREE.Color(), []);
  const contact = useMemo(() => contactShadowTexture(), []);

  useLayoutEffect(() => {
    const body = bodies.current;
    const cabin = cabins.current;
    const trim = trims.current;
    const tail = tails.current;
    const head = heads.current;
    const wheel = wheels.current;
    const rim = rims.current;
    const patch = patches.current;
    if (!body || !cabin || !trim || !tail || !head || !wheel || !rim || !patch) return;

    cars.forEach((car, i) => {
      const yaw = car.angle + (car.careless - 0.5) * 0.09;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      // Subtle SUV vs sedan scale variety across parked stalls
      const isTall = (i * 7 + Math.round(Math.abs(car.x))) % 3 === 0;
      const sx = isTall ? 1.04 : 1.0;
      const sy = isTall ? 1.18 : 1.0;
      const sz = isTall ? 1.05 : 1.0;

      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.position.set(car.x, 0, car.z);
      dummy.updateMatrix();
      body.setMatrixAt(i, dummy.matrix);
      body.setColorAt(i, tint.set(car.color));
      cabin.setMatrixAt(i, dummy.matrix);
      trim.setMatrixAt(i, dummy.matrix);
      tail.setMatrixAt(i, dummy.matrix);
      head.setMatrixAt(i, dummy.matrix);

      for (let w = 0; w < 4; w++) {
        const across = (w < 2 ? -1 : 1) * 0.94 * sx;
        const along = (w % 2 === 0 ? 1.35 : -1.35) * sz;
        dummy.position.set(
          car.x + across * cos + along * sin,
          WHEEL.radius,
          car.z - across * sin + along * cos,
        );
        dummy.rotation.set(0, yaw, Math.PI / 2);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        wheel.setMatrixAt(i * 4 + w, dummy.matrix);
        rim.setMatrixAt(i * 4 + w, dummy.matrix);
      }

      dummy.rotation.set(-Math.PI / 2, 0, yaw);
      dummy.position.set(car.x, 0.014, car.z);
      dummy.scale.set(HALF_WIDTH * 2.55 * sx, BODY_LENGTH * 1.16 * sz, 1);
      dummy.updateMatrix();
      patch.setMatrixAt(i, dummy.matrix);
    });

    for (const mesh of [body, cabin, trim, tail, head, wheel, rim, patch]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    if (body.instanceColor) body.instanceColor.needsUpdate = true;
  }, [cars, dummy, tint]);

  if (!cars.length) return null;
  return (
    <group name={`parked-${Math.round(z)}`}>
      <instancedMesh ref={bodies} args={[bodyGeo, parkedShared.bodyMat, cars.length]} castShadow receiveShadow />
      <instancedMesh ref={cabins} args={[glassGeo, parkedShared.glassMat, cars.length]} />
      <instancedMesh ref={trims} args={[trimGeo, parkedShared.trimMat, cars.length]} />
      <instancedMesh ref={tails} args={[tailGeo, parkedShared.tailMat, cars.length]} />
      <instancedMesh ref={heads} args={[headGeo, parkedShared.headMat, cars.length]} />
      <instancedMesh ref={wheels} args={[parkedShared.tireGeo, parkedShared.tireMat, cars.length * 4]} castShadow />
      <instancedMesh ref={rims} args={[parkedShared.rimGeo, parkedShared.rimMat, cars.length * 4]} />
      <instancedMesh ref={patches} args={[undefined, undefined, cars.length]} renderOrder={1}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={contact}
          transparent
          depthWrite={false}
          opacity={0.78}
          toneMapped={false}
          polygonOffset
          polygonOffsetFactor={-1}
        />
      </instancedMesh>
    </group>
  );
}
