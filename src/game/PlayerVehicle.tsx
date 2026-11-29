import { Component, Suspense, forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";
import { useGLTF } from "@react-three/drei";
import { CarModel, type CarModelHandle } from "./CarModel";
import { getLicensePlateTexture } from "./carGeometry";
import { createCarMaterials, materialFor } from "./carMaterials";
import { contactShadowTexture } from "./textures";
import { useSettings } from "./settings/store";

/** Bundled locally so the hero vehicle does not depend on a third-party CDN. */
const CAR_URL = `${import.meta.env.BASE_URL}models/ferrari.glb`;
const DRACO_PATH = `${import.meta.env.BASE_URL}draco/`;
/** Model nose direction fix: our car drives toward -z */
const MODEL_YAW = 0;

useGLTF.preload(CAR_URL, DRACO_PATH);

class ErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const Ferrari = forwardRef<CarModelHandle, { color: string; headlights: boolean }>(function Ferrari({ color, headlights }, ref) {
  const { scene } = useGLTF(CAR_URL, DRACO_PATH) as unknown as { scene: THREE.Group };
  const group = useRef<THREE.Group>(null);
  const wheels = useRef<THREE.Object3D[]>([]);
  const tail = useMemo(() => new THREE.MeshStandardMaterial({ color: "#300000", emissive: "#ff2020", emissiveIntensity: 2.4, roughness: 0.16, toneMapped: false }), []);
  const plateTex = useMemo(() => getLicensePlateTexture(7), []);
  const plateMat = useMemo(() => new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.34, metalness: 0.12 }), [plateTex]);
  const plateFrameMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#151920", roughness: 0.4, metalness: 0.58 }), []);
  const contact = useMemo(() => contactShadowTexture(), []);

  // Every part gets a material chosen for what it is. Before, three names out of
  // thirty were replaced and the rest kept the model's `metallic 0.2 / roughness
  // 0.8` grey: leather, tyres, chrome and the underbody all read as the same
  // matte plastic, and the body itself was one clear-coated layer with no tinted
  // base under it. See carMaterials.ts.
  const mats = useMemo(() => createCarMaterials(color), [color]);
  useEffect(() => () => {
    for (const material of Object.values(mats)) {
      // The grain map is shared: disposing it here would blank the carpet on the
      // next mount, so only the materials themselves are released.
      material.dispose();
    }
    tail.dispose();
    plateMat.dispose();
    plateFrameMat.dispose();
  }, [mats, tail, plateMat, plateFrameMat]);

  useLayoutEffect(() => {
    const car = scene.children[0] ?? scene;
    // Part name first, the model's own material name second: see carMaterials.ts.
    car.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const current = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const key = materialFor(mesh.name, current?.name);
      if (key) mesh.material = mats[key];
    });
    wheels.current = ["wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr"].map((n) => car.getObjectByName(n)!).filter(Boolean);
    wheels.current.forEach((w) => (w.rotation.order = "YXZ"));
  }, [scene, mats]);

  useImperativeHandle(ref, () => ({
    setWheels(spin, steer) {
      wheels.current.forEach((w, i) => {
        w.rotation.x = -spin;
        w.rotation.y = i < 2 ? steer : 0;
      });
    },
    setBrake(on) {
      tail.emissiveIntensity = on ? 9 : 2.2;
    },
    get group() {
      return group.current;
    },
  }));

  const lights = useMemo(() => {
    const mk = (x: number) => {
      const l = new THREE.SpotLight("#e4ecff", 80, 50, 0.5, 0.65, 1.2);
      l.position.set(x, 0.6, -2.0);
      l.target.position.set(x * 1.6, -0.45, -26);
      return l;
    };
    return [mk(-0.7), mk(0.7)];
  }, []);

  return (
    <group ref={group} rotation-y={MODEL_YAW}>
      {/* The body is 2.26 m wide and 4.4 m long with the sills at 0.25 m, so a
          plane pressed to the road is hidden by the shell. Sits just proud of the
          asphalt and follows the footprint with a margin for the soft falloff. */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.02, 0]} scale={[2.9, 5.2, 1]} renderOrder={1}>
        <planeGeometry />
        <meshBasicMaterial map={contact} transparent depthWrite={false} opacity={0.85} toneMapped={false} polygonOffset polygonOffsetFactor={-2} />
      </mesh>
      <primitive object={scene} />
      {headlights && lights.map((l, i) => (
        <group key={i}>
          <primitive object={l} />
          <primitive object={l.target} />
        </group>
      ))}
      {/* Quad Ferrari jewel LED tail lamps + F1 central rear brake bar */}
      {[-0.64, -0.45, 0.45, 0.64].map((x) => (
        <mesh key={x} position={[x, 0.78, 2.22]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.072, 0.072, 0.04, 18]} />
          <primitive object={tail} attach="material" />
        </mesh>
      ))}
      <mesh position={[0, 0.34, 2.25]}>
        <boxGeometry args={[0.16, 0.036, 0.03]} />
        <primitive object={tail} attach="material" />
      </mesh>
      {/* Framed Sunset State rear license plate matching reference hero car */}
      <group position={[0, 0.56, 2.26]}>
        <mesh material={plateFrameMat} position={[0, 0, -0.006]}>
          <boxGeometry args={[0.50, 0.16, 0.018]} />
        </mesh>
        <mesh material={plateMat} position={[0, 0, 0.005]}>
          <planeGeometry args={[0.46, 0.135]} />
        </mesh>
      </group>
    </group>
  );
});

export const PlayerVehicle = forwardRef<CarModelHandle, { color: string; allowHeadlights?: boolean }>(function PlayerVehicle({ color, allowHeadlights = true }, ref) {
  // Headlight spot lights are a real cost, so the quality profile can disable them
  // even when it is dark or raining.
  const headlights = allowHeadlights && useSettings((state) => state.preferences.timeOfDay === "night" || state.preferences.weather === "rain");
  const real = useRef<CarModelHandle>(null);
  const fallback = useRef<CarModelHandle>(null);
  useImperativeHandle(ref, () => ({
    setWheels: (s, st) => (real.current ?? fallback.current)?.setWheels(s, st),
    setBrake: (on) => (real.current ?? fallback.current)?.setBrake(on),
    get group() {
      return (real.current ?? fallback.current)?.group ?? null;
    },
  }));
  const procedural = (
    <group rotation-y={Math.PI}>
      <CarModel ref={fallback} color={color} headlights={headlights} />
    </group>
  );
  return (
    <ErrorBoundary fallback={procedural}>
      <Suspense fallback={procedural}>
        <Ferrari ref={real} color={color} headlights={headlights} />
      </Suspense>
    </ErrorBoundary>
  );
});
