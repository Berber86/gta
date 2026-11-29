import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { BODY_HALF_LENGTH, BODY_HALF_WIDTH, parkedCars, type LotSurface } from "./lotSurfaces";
import { contactShadowTexture } from "../textures";

/**
 * Cars left in the courtyards.
 *
 * Nothing was parked anywhere: the courts had painted stall lines and 808 empty
 * places, which is what made every courtyard read as a diagram rather than a
 * place. These cars are static, so they cost four instanced draw calls per street
 * section and nothing per frame.
 *
 * The instanced body is deliberately not the player's car. A parked car is seen
 * from the pavement at twenty metres, where a body shell, four pillars, seventeen
 * trims and four wheels per car would be a hundred draw calls in one court; the
 * silhouette, the glazing band and the wheels are what read at that range.
 */
const BODY_LENGTH = BODY_HALF_LENGTH * 2;
const BODY_HEIGHT = 0.9;
const HALF_WIDTH = BODY_HALF_WIDTH;
const WHEEL = { radius: 0.34, width: 0.24 };
/** Cars are batched in the same 45 m runs as the palms so they cull as well. */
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

export function ParkedCars({ surfaces }: { surfaces?: readonly LotSurface[] }) {
  const sections = useMemo(() => sectionsOf(parkedCars(surfaces)), [surfaces]);
  return <>{sections.map((section) => (
    <ParkedCarSection key={section.section} z={(section.section + 0.5) * CAR_SECTION} cars={section.cars} />
  ))}</>;
}

function ParkedCarSection({ z, cars }: { z: number; cars: Section["cars"] }) {
  const bodies = useRef<THREE.InstancedMesh>(null);
  const cabins = useRef<THREE.InstancedMesh>(null);
  const wheels = useRef<THREE.InstancedMesh>(null);
  const patches = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tint = useMemo(() => new THREE.Color(), []);
  const contact = useMemo(() => contactShadowTexture(), []);

  useLayoutEffect(() => {
    const body = bodies.current, cabin = cabins.current, wheel = wheels.current, patch = patches.current;
    if (!body || !cabin || !wheel || !patch) return;
    cars.forEach((car, i) => {
      // The stall angle is a heading about Y; a careless park is at most a couple
      // of degrees off, which is enough to read as "someone left it in a hurry".
      const yaw = car.angle + (car.careless - 0.5) * 0.09;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);

      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.position.set(car.x, WHEEL.radius + BODY_HEIGHT / 2, car.z);
      dummy.updateMatrix();
      body.setMatrixAt(i, dummy.matrix);
      body.setColorAt(i, tint.set(car.color));

      dummy.position.set(car.x, WHEEL.radius + BODY_HEIGHT + 0.3, car.z);
      dummy.updateMatrix();
      cabin.setMatrixAt(i, dummy.matrix);

      // Two wheels a side, 1.5 m either side of the middle of the body. The
      // offsets are rotated by the car's own yaw so the wheels stay under the
      // arches when a car is not perfectly straight.
      for (let w = 0; w < 4; w++) {
        const across = (w < 2 ? -1 : 1) * (HALF_WIDTH - 0.04);
        const along = w % 2 === 0 ? 1.5 : -1.5;
        dummy.position.set(car.x + across * cos - along * sin, WHEEL.radius, car.z - across * sin - along * cos);
        dummy.rotation.set(0, yaw, Math.PI / 2);
        dummy.updateMatrix();
        wheel.setMatrixAt(i * 4 + w, dummy.matrix);
      }

      // The inverse of the contact patch: the shadow is drawn as a flat quad on
      // the court, slightly larger than the car, so it does not float on the tarmac.
      dummy.rotation.set(-Math.PI / 2, 0, yaw);
      dummy.position.set(car.x, 0.014, car.z);
      dummy.scale.set(HALF_WIDTH * 2.4, BODY_LENGTH * 1.12, 1);
      dummy.updateMatrix();
      patch.setMatrixAt(i, dummy.matrix);
    });
    for (const mesh of [body, cabin, wheel, patch]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    if (body.instanceColor) body.instanceColor.needsUpdate = true;
  }, [cars, dummy, tint]);

  void z;
  return <>
    <instancedMesh ref={bodies} args={[undefined, undefined, cars.length]} castShadow receiveShadow>
      <boxGeometry args={[HALF_WIDTH * 2, BODY_HEIGHT, BODY_LENGTH]} />
      <meshStandardMaterial vertexColors roughness={0.4} metalness={0.35} envMapIntensity={1} />
    </instancedMesh>
    <instancedMesh ref={cabins} args={[undefined, undefined, cars.length]} castShadow>
      <boxGeometry args={[HALF_WIDTH * 2 - 0.14, 0.6, BODY_LENGTH * 0.46]} />
      <meshStandardMaterial color="#242b31" roughness={0.16} metalness={0.6} envMapIntensity={1.3} />
    </instancedMesh>
    <instancedMesh ref={wheels} args={[undefined, undefined, cars.length * 4]}>
      <cylinderGeometry args={[WHEEL.radius, WHEEL.radius, WHEEL.width, 10]} />
      <meshStandardMaterial color="#1a1a1c" roughness={0.88} />
    </instancedMesh>
    <instancedMesh ref={patches} args={[undefined, undefined, cars.length]}>
      <planeGeometry />
      <meshBasicMaterial map={contact} transparent depthWrite={false} opacity={0.72} toneMapped={false} polygonOffset polygonOffsetFactor={-2} />
    </instancedMesh>
  </>;
}
