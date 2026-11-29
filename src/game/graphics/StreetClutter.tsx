import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createStreetClutter, type FurnitureKind, type StreetClutter } from "./streetClutter";
import { getCarBody, getCarGlass, getCarWheels } from "../carGeometry";

const dummy = new THREE.Object3D();
const shade = new THREE.Color();

function merged(parts: Array<THREE.BufferGeometry | null>) {
  const usable = parts.filter(Boolean) as THREE.BufferGeometry[];
  const geometry = mergeGeometries(usable, false);
  if (!geometry) throw new Error("street clutter geometry merge failed");
  usable.forEach((part) => part.dispose());
  return geometry;
}

function box(w: number, h: number, d: number, x = 0, y = 0, z = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

function cylinder(rTop: number, rBottom: number, h: number, x = 0, y = 0, z = 0, radial = 10) {
  const g = new THREE.CylinderGeometry(rTop, rBottom, h, radial);
  g.translate(x, y, z);
  return g;
}

const FURNITURE_BUILDERS: Record<FurnitureKind, () => THREE.BufferGeometry> = {
  bench: () => merged([
    box(0.5, 0.07, 1.6, 0, 0.44, 0),
    box(0.06, 0.46, 1.6, 0.24, 0.68, 0),
    box(0.08, 0.44, 0.1, -0.16, 0.22, -0.62),
    box(0.08, 0.44, 0.1, -0.16, 0.22, 0.62),
  ]),
  bin: () => merged([
    cylinder(0.28, 0.25, 0.82, 0, 0.41, 0),
    cylinder(0.32, 0.3, 0.08, 0, 0.86, 0),
  ]),
  hydrant: () => merged([
    cylinder(0.11, 0.13, 0.55, 0, 0.275, 0),
    cylinder(0.145, 0.115, 0.1, 0, 0.6, 0),
    box(0.34, 0.11, 0.11, 0, 0.36, 0),
  ]),
  meter: () => merged([
    cylinder(0.035, 0.04, 1.15, 0, 0.575, 0, 8),
    box(0.17, 0.27, 0.11, 0, 1.3, 0),
  ]),
  mailbox: () => merged([
    box(0.56, 0.5, 0.62, 0, 0.86, 0),
    box(0.5, 0.14, 0.56, 0, 1.16, 0),
    box(0.07, 0.6, 0.5, -0.18, 0.3, 0),
    box(0.07, 0.6, 0.5, 0.18, 0.3, 0),
  ]),
  bollard: () => merged([
    cylinder(0.085, 0.1, 0.82, 0, 0.41, 0, 8),
    cylinder(0.1, 0.085, 0.05, 0, 0.85, 0, 8),
  ]),
  planter: () => merged([
    box(1.08, 0.52, 1.08, 0, 0.26, 0),
    new THREE.SphereGeometry(0.62, 10, 8).translate(0, 0.92, 0),
  ]),
  newsbox: () => merged([
    box(0.46, 0.72, 0.42, 0, 0.92, 0),
    box(0.42, 0.16, 0.38, 0, 1.34, 0),
    box(0.06, 0.56, 0.32, -0.15, 0.28, 0),
    box(0.06, 0.56, 0.32, 0.15, 0.28, 0),
  ]),
};

const FURNITURE_TONE: Record<FurnitureKind, number> = {
  bench: 0x6f5c44, bin: 0x39564a, hydrant: 0xa2372c, meter: 0x5b6367,
  mailbox: 0x3b4d63, bollard: 0x3c4246, planter: 0x7a7268, newsbox: 0x9b7b3f,
};

function FurniturePiece({ clutter, kind }: { clutter: StreetClutter; kind: FurnitureKind }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const items = useMemo(() => clutter.furniture.filter((item) => item.kind === kind), [clutter, kind]);
  const geometry = useMemo(() => FURNITURE_BUILDERS[kind](), [kind]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useLayoutEffect(() => {
    if (!ref.current) return;
    items.forEach((item, index) => {
      dummy.position.set(item.x, 0.15, item.z);
      dummy.rotation.set(0, item.yaw, 0);
      dummy.scale.setScalar(item.scale);
      dummy.updateMatrix();
      ref.current!.setMatrixAt(index, dummy.matrix);
      shade.setHex(FURNITURE_TONE[kind]).multiplyScalar(item.tint);
      ref.current!.setColorAt(index, shade);
    });
    ref.current.instanceMatrix.needsUpdate = true;
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
  }, [items, kind]);
  if (!items.length) return null;
  return (
    <instancedMesh ref={ref} args={[geometry, undefined, items.length]} castShadow receiveShadow>
      <meshStandardMaterial roughness={kind === "meter" || kind === "bollard" ? 0.55 : 0.85} metalness={kind === "meter" ? 0.5 : 0.08} />
    </instancedMesh>
  );
}

function Poles({ clutter }: { clutter: StreetClutter }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => merged([
    cylinder(0.13, 0.17, 9, 0, 4.5, 0, 8),
    box(0.12, 0.12, 1.7, 0, 8.05, 0),
    box(0.1, 0.1, 1.25, 0, 7.55, 0.18),
    box(0.16, 0.12, 0.16, 0, 8.18, -0.62),
    box(0.16, 0.12, 0.16, 0, 8.18, 0.62),
  ]), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useLayoutEffect(() => {
    if (!ref.current) return;
    clutter.poles.forEach((pole, index) => {
      dummy.position.set(pole.x, 0.15, pole.z);
      dummy.rotation.set(0, pole.yaw, 0);
      dummy.scale.set(1, pole.height / 9, 1);
      dummy.updateMatrix();
      ref.current!.setMatrixAt(index, dummy.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  }, [clutter]);
  return (
    <instancedMesh ref={ref} args={[geometry, undefined, clutter.poles.length]} castShadow>
      <meshStandardMaterial color="#4c443a" roughness={0.92} />
    </instancedMesh>
  );
}

function Wires({ clutter }: { clutter: StreetClutter }) {
  const geometry = useMemo(() => {
    const points: number[] = [];
    for (const span of clutter.wires) {
      let px = span.ax, py = span.ay, pz = span.az;
      for (let i = 1; i <= span.segments; i++) {
        const t = i / span.segments;
        const x = span.ax + (span.bx - span.ax) * t;
        const z = span.az + (span.bz - span.az) * t;
        const y = span.ay + (span.by - span.ay) * t - span.sag * 4 * t * (1 - t);
        points.push(px, py, pz, x, y, z);
        px = x; py = y; pz = z;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    return g;
  }, [clutter]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <lineSegments geometry={geometry}>
      <lineBasicMaterial color="#191a1c" transparent opacity={0.85} />
    </lineSegments>
  );
}

function ParkedCars({ clutter }: { clutter: StreetClutter }) {
  const body = useRef<THREE.InstancedMesh>(null);
  const glass = useRef<THREE.InstancedMesh>(null);
  const wheels = useRef<THREE.InstancedMesh>(null);
  const bodyGeo = useMemo(() => getCarBody(), []);
  const glassGeo = useMemo(() => getCarGlass(), []);
  const wheelGeo = useMemo(() => getCarWheels(), []);
  useLayoutEffect(() => {
    if (!body.current || !glass.current || !wheels.current) return;
    clutter.cars.forEach((car, index) => {
      dummy.position.set(car.x, 0.02, car.z);
      dummy.rotation.set(0, car.yaw, 0);
      dummy.scale.setScalar(car.scale);
      dummy.updateMatrix();
      body.current!.setMatrixAt(index, dummy.matrix);
      glass.current!.setMatrixAt(index, dummy.matrix);
      wheels.current!.setMatrixAt(index, dummy.matrix);
      shade.set(car.color);
      body.current!.setColorAt(index, shade);
    });
    for (const mesh of [body.current, glass.current, wheels.current]) mesh!.instanceMatrix.needsUpdate = true;
    if (body.current.instanceColor) body.current.instanceColor.needsUpdate = true;
  }, [clutter]);
  return (
    <group>
      <instancedMesh ref={body} args={[bodyGeo, undefined, clutter.cars.length]} castShadow receiveShadow>
        <meshStandardMaterial roughness={0.38} metalness={0.42} envMapIntensity={1.15} />
      </instancedMesh>
      <instancedMesh ref={glass} args={[glassGeo, undefined, clutter.cars.length]} castShadow>
        <meshStandardMaterial color="#1b2831" roughness={0.16} metalness={0.65} envMapIntensity={1.3} />
      </instancedMesh>
      <instancedMesh ref={wheels} args={[wheelGeo, undefined, clutter.cars.length]} castShadow>
        <meshStandardMaterial color="#17181a" roughness={0.9} />
      </instancedMesh>
    </group>
  );
}

function ParkingTicks({ clutter }: { clutter: StreetClutter }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    clutter.ticks.forEach((tick, index) => {
      dummy.position.set(tick.x, 0.018, tick.z);
      dummy.rotation.set(-Math.PI / 2, 0, tick.yaw);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      ref.current!.setMatrixAt(index, dummy.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  }, [clutter]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, clutter.ticks.length]}>
      <planeGeometry args={[0.09, 1.65]} />
      <meshStandardMaterial color="#e2e2da" roughness={0.72} />
    </instancedMesh>
  );
}

function WheelPolish() {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    let i = 0;
    for (const avenue of [-78, 0, 78]) {
      for (const x of [-4.3, -1.75, 1.75, 4.3]) {
        dummy.position.set(avenue + x, 0.01, -320);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(1, 760, 1);
        dummy.updateMatrix();
        ref.current!.setMatrixAt(i++, dummy.matrix);
      }
    }
    ref.current.instanceMatrix.needsUpdate = true;
  }, []);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, 12]}>
      <planeGeometry args={[0.72, 1]} />
      <meshStandardMaterial color="#252527" transparent opacity={0.32} roughness={0.32} metalness={0.18} depthWrite={false} />
    </instancedMesh>
  );
}

export function StreetClutterView() {
  const clutter = useMemo(() => createStreetClutter(), []);
  return (
    <group>
      <Poles clutter={clutter} />
      <Wires clutter={clutter} />
      {(["bench", "bin", "hydrant", "meter", "mailbox", "bollard", "planter", "newsbox"] as FurnitureKind[]).map((kind) => (
        <FurniturePiece key={kind} clutter={clutter} kind={kind} />
      ))}
      <ParkedCars clutter={clutter} />
      <ParkingTicks clutter={clutter} />
      <WheelPolish />
    </group>
  );
}
