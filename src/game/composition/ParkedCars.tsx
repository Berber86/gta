import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { BODY_HALF_LENGTH, BODY_HALF_WIDTH, parkedCars, type LotSurface, type ParkedCar } from "./lotSurfaces";
import { contactShadowTexture } from "../textures";
import {
  getVehicleVariant,
  getWheelAlloyGeometry,
  resolveVehicleArchetype,
  VEHICLE_ARCHETYPES,
  type VehicleArchetype,
} from "../vehicles/vehicleVariants";
import { StreamingSection } from "../performance/StreamingSection";
import { useQuality } from "../performance/QualityContext";
import { inWorldScopeXZ, type WorldScope } from "../world";

const CAR_SECTION = 120;

const parkedBodyMat = new THREE.MeshPhysicalMaterial({
  color: "#ffffff",
  metalness: 0.24,
  roughness: 0.28,
  clearcoat: 1,
  clearcoatRoughness: 0.04,
  envMapIntensity: 1.48,
});
const parkedBodyLiteMat = new THREE.MeshStandardMaterial({
  color: "#ffffff",
  metalness: 0.34,
  roughness: 0.22,
  envMapIntensity: 1.35,
});
const parkedGlassMat = new THREE.MeshPhysicalMaterial({
  color: "#090f14",
  metalness: 0.14,
  roughness: 0.04,
  clearcoat: 1,
  clearcoatRoughness: 0.02,
  envMapIntensity: 1.72,
  transparent: true,
  opacity: 0.88,
});
const parkedGlassLiteMat = new THREE.MeshStandardMaterial({
  color: "#0a1016",
  metalness: 0.32,
  roughness: 0.07,
  envMapIntensity: 1.5,
  transparent: true,
  opacity: 0.88,
});
const parkedTrimMat = new THREE.MeshStandardMaterial({ color: "#15171a", roughness: 0.56, metalness: 0.28 });
const parkedChromeMat = new THREE.MeshStandardMaterial({ color: "#e4e7ec", roughness: 0.15, metalness: 0.96, envMapIntensity: 1.55 });
const parkedWheelMat = new THREE.MeshStandardMaterial({ color: "#131416", roughness: 0.92 });
const parkedBrakeMat = new THREE.MeshStandardMaterial({ color: "#1b1d21", roughness: 0.68, metalness: 0.35 });
const parkedRimMat = new THREE.MeshStandardMaterial({ color: "#c2c6ce", roughness: 0.24, metalness: 0.92, envMapIntensity: 1.25 });
const parkedHeadMat = new THREE.MeshStandardMaterial({ color: "#e5ecf5", emissive: "#cdd8e8", emissiveIntensity: 0.12, roughness: 0.14, metalness: 0.2 });
const parkedPlateMat = new THREE.MeshStandardMaterial({ color: "#efeee8", roughness: 0.45 });
const parkedTailMat = new THREE.MeshStandardMaterial({
  color: "#520909",
  emissive: "#a01616",
  emissiveIntensity: 0.18,
  roughness: 0.25,
});

interface Section {
  section: number;
  byType: Record<VehicleArchetype, ParkedCar[]>;
}

function sectionsOf(cars: ParkedCar[]): Section[] {
  const map = new Map<number, Section>();
  for (const car of cars) {
    const section = Math.floor(car.z / CAR_SECTION);
    let entry = map.get(section);
    if (!entry) {
      entry = {
        section,
        byType: { sedan: [], coupe: [], suv: [], pickup: [] },
      };
      map.set(section, entry);
    }
    const archetype = resolveVehicleArchetype(car.seed);
    entry.byType[archetype].push(car);
  }
  return [...map.values()].sort((a, b) => a.section - b.section);
}

export function ParkedCars({ surfaces, scope = "full" }: { surfaces?: readonly LotSurface[]; scope?: WorldScope }) {
  const sections = useMemo(
    () => sectionsOf(parkedCars(surfaces).filter((c) => inWorldScopeXZ(c.x, c.z, scope, -2, -2))),
    [surfaces, scope],
  );
  return (
    <>
      {sections.map((section) => (
        <StreamingSection
          key={section.section}
          z={(section.section + 0.5) * CAR_SECTION}
          range={240}
          hysteresis={1.5}
          from={(section.section + 0.5) * CAR_SECTION - CAR_SECTION / 2}
          to={(section.section + 0.5) * CAR_SECTION + CAR_SECTION / 2}
        >
          {VEHICLE_ARCHETYPES.map((archetype) =>
            section.byType[archetype].length > 0 ? (
              <ParkedCarBatch
                key={archetype}
                archetype={archetype}
                cars={section.byType[archetype]}
              />
            ) : null,
          )}
        </StreamingSection>
      ))}
    </>
  );
}

function ParkedCarBatch({ archetype, cars }: { archetype: VehicleArchetype; cars: ParkedCar[] }) {
  const quality = useQuality();
  const lightweight = quality.tier !== "high";
  const variant = useMemo(() => getVehicleVariant(archetype), [archetype]);
  const bodies = useRef<THREE.InstancedMesh>(null);
  const glasses = useRef<THREE.InstancedMesh>(null);
  const trims = useRef<THREE.InstancedMesh>(null);
  const chromes = useRef<THREE.InstancedMesh>(null);
  const heads = useRef<THREE.InstancedMesh>(null);
  const tails = useRef<THREE.InstancedMesh>(null);
  const plates = useRef<THREE.InstancedMesh>(null);
  const wheels = useRef<THREE.InstancedMesh>(null);
  const brakes = useRef<THREE.InstancedMesh>(null);
  const rims = useRef<THREE.InstancedMesh>(null);
  const patches = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tint = useMemo(() => new THREE.Color(), []);
  const contact = useMemo(() => contactShadowTexture(), []);
  const alloyGeo = useMemo(
    () => getWheelAlloyGeometry(variant.dims.wheelRadius, variant.dims.wheelWidth, 1),
    [variant],
  );

  useLayoutEffect(() => {
    const body = bodies.current;
    const glass = glasses.current;
    const trim = trims.current;
    const chrome = chromes.current;
    const head = heads.current;
    const tail = tails.current;
    const plate = plates.current;
    const wheel = wheels.current;
    const brake = brakes.current;
    const rim = rims.current;
    const patch = patches.current;
    if (!body || !glass || !trim || !chrome || !head || !tail || !plate || !wheel || !brake || !rim || !patch) return;

    const d = variant.dims;
    const wheelOffsets: [number, number][] = [
      [-d.wheelX, d.frontAxleZ],
      [d.wheelX, d.frontAxleZ],
      [-d.wheelX, d.rearAxleZ],
      [d.wheelX, d.rearAxleZ],
    ];

    cars.forEach((car, i) => {
      const yaw = car.angle + (car.careless - 0.5) * 0.09;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);

      dummy.position.set(car.x, 0, car.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();

      body.setMatrixAt(i, dummy.matrix);
      body.setColorAt(i, tint.set(car.color));
      glass.setMatrixAt(i, dummy.matrix);
      trim.setMatrixAt(i, dummy.matrix);
      chrome.setMatrixAt(i, dummy.matrix);
      head.setMatrixAt(i, dummy.matrix);
      tail.setMatrixAt(i, dummy.matrix);
      plate.setMatrixAt(i, dummy.matrix);

      for (let w = 0; w < 4; w++) {
        const [across, along] = wheelOffsets[w];
        const wx = car.x + across * cos + along * sin;
        const wz = car.z - across * sin + along * cos;
        dummy.position.set(wx, d.wheelRadius, wz);
        dummy.rotation.set(0, yaw, Math.PI / 2);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        wheel.setMatrixAt(i * 4 + w, dummy.matrix);

        const side = Math.sign(across);
        const bx = wx + side * (d.wheelWidth * 0.495) * cos;
        const bz = wz - side * (d.wheelWidth * 0.495) * sin;
        dummy.position.set(bx, d.wheelRadius, bz);
        dummy.updateMatrix();
        brake.setMatrixAt(i * 4 + w, dummy.matrix);

        dummy.position.set(wx, d.wheelRadius, wz);
        dummy.rotation.set(0, yaw + (side < 0 ? Math.PI : 0), 0);
        dummy.updateMatrix();
        rim.setMatrixAt(i * 4 + w, dummy.matrix);
      }

      dummy.rotation.set(-Math.PI / 2, 0, yaw);
      dummy.position.set(car.x, 0.014, car.z);
      dummy.scale.set(BODY_HALF_WIDTH * 2.55, BODY_HALF_LENGTH * 2.2, 1);
      dummy.updateMatrix();
      patch.setMatrixAt(i, dummy.matrix);
    });

    for (const mesh of [body, glass, trim, chrome, head, tail, plate, wheel, brake, rim, patch]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    if (body.instanceColor) body.instanceColor.needsUpdate = true;
  }, [cars, variant, dummy, tint]);

  const d = variant.dims;
  return (
    <>
      <instancedMesh
        ref={bodies}
        args={[variant.body, lightweight ? parkedBodyLiteMat : parkedBodyMat, cars.length]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={glasses}
        args={[variant.glass, lightweight ? parkedGlassLiteMat : parkedGlassMat, cars.length]}
        castShadow={!lightweight}
      />
      <instancedMesh ref={trims} args={[variant.trim, parkedTrimMat, cars.length]} />
      <instancedMesh ref={chromes} args={[variant.chrome, parkedChromeMat, cars.length]} />
      <instancedMesh ref={heads} args={[variant.headlights, parkedHeadMat, cars.length]} />
      <instancedMesh ref={tails} args={[variant.taillights, parkedTailMat, cars.length]} />
      <instancedMesh ref={plates} args={[variant.plate, parkedPlateMat, cars.length]} />
      <instancedMesh ref={wheels} args={[undefined, parkedWheelMat, cars.length * 4]}>
        <cylinderGeometry args={[d.wheelRadius, d.wheelRadius, d.wheelWidth, 18]} />
      </instancedMesh>
      <instancedMesh ref={brakes} args={[undefined, parkedBrakeMat, cars.length * 4]}>
        <cylinderGeometry args={[d.wheelRadius * 0.68, d.wheelRadius * 0.68, 0.016, 16]} />
      </instancedMesh>
      <instancedMesh ref={rims} args={[alloyGeo, parkedRimMat, cars.length * 4]} />
      <instancedMesh ref={patches} args={[undefined, undefined, cars.length]}>
        <planeGeometry />
        <meshBasicMaterial
          map={contact}
          transparent
          depthWrite={false}
          opacity={0.76}
          toneMapped={false}
          polygonOffset
          polygonOffsetFactor={-2}
        />
      </instancedMesh>
    </>
  );
}
