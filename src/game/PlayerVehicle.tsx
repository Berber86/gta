import { Component, Suspense, forwardRef, useImperativeHandle, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";
import { useGLTF } from "@react-three/drei";
import { CarModel, type CarModelHandle } from "./CarModel";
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
  const tail = useMemo(() => new THREE.MeshStandardMaterial({ color: "#300000", emissive: "#ff2020", emissiveIntensity: 2.2, toneMapped: false }), []);
  const contact = useMemo(() => contactShadowTexture(), []);

  const mats = useMemo(
    () => ({
      body: new THREE.MeshPhysicalMaterial({ color, metalness: 0.35, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.3 }),
      details: new THREE.MeshStandardMaterial({ color: "#d9dce0", metalness: 1, roughness: 0.35 }),
      glass: new THREE.MeshPhysicalMaterial({ color: "#0a0d12", metalness: 0.9, roughness: 0.04, clearcoat: 1, envMapIntensity: 2 }),
    }),
    [color]
  );

  useLayoutEffect(() => {
    const car = scene.children[0] ?? scene;
    const set = (name: string, m: THREE.Material) => {
      const o = car.getObjectByName(name) as THREE.Mesh | undefined;
      if (o) o.material = m;
    };
    set("body", mats.body);
    ["rim_fl", "rim_fr", "rim_rr", "rim_rl", "trim"].forEach((n) => set(n, mats.details));
    set("glass", mats.glass);
    car.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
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
      {/* round tail lamps */}
      {[-0.58, 0.58].map((x) => (
        <mesh key={x} position={[x, 0.78, 2.22]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.1, 0.1, 0.04, 16]} />
          <primitive object={tail} attach="material" />
        </mesh>
      ))}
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
