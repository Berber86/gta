import { Component, Suspense, forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";
import { useGLTF } from "@react-three/drei";
import { CarModel, type CarModelHandle } from "./CarModel";
import { createCarMaterials, materialFor } from "./carMaterials";
import { getVehicleGlowTexture } from "./vehicles/vehicleGlow";
import { contactShadowTexture } from "./textures";
import { useGame } from "./store";
import { useQuality } from "./performance/QualityContext";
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
  const quality = useQuality();
  const lightweight = quality.tier !== "high";
  const timeOfDay = useSettings((s) => s.preferences.timeOfDay);
  const weather = useSettings((s) => s.preferences.weather);
  const lowLight = timeOfDay === "sunset" || timeOfDay === "night" || weather === "rain";
  const tail = useMemo(() => new THREE.MeshStandardMaterial({ color: "#260204", emissive: "#d90814", emissiveIntensity: 1.55, toneMapped: false }), []);
  const reverse = useMemo(() => new THREE.MeshStandardMaterial({ color: "#d6dee8", emissive: "#eef6ff", emissiveIntensity: 0, roughness: 0.2, toneMapped: false }), []);
  const drlMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#eef5ff",
        emissive: "#dceaff",
        emissiveIntensity: timeOfDay === "night" ? 2.6 : lowLight ? 1.8 : 0.75,
        toneMapped: false,
      }),
    [timeOfDay, lowLight],
  );
  const blinkLMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#4f2a06",
        emissive: "#ff9f1c",
        emissiveIntensity: 0,
        roughness: 0.22,
        toneMapped: false,
      }),
    [],
  );
  const blinkRMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#4f2a06",
        emissive: "#ff9f1c",
        emissiveIntensity: 0,
        roughness: 0.22,
        toneMapped: false,
      }),
    [],
  );
  useEffect(() => () => {
    tail.dispose();
    reverse.dispose();
    drlMat.dispose();
    blinkLMat.dispose();
    blinkRMat.dispose();
  }, [tail, reverse, drlMat, blinkLMat, blinkRMat]);
  const tailSpriteL = useRef<THREE.Sprite>(null);
  const tailSpriteR = useRef<THREE.Sprite>(null);
  const glowTex = useMemo(() => getVehicleGlowTexture(), []);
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
  }, [mats]);

  useLayoutEffect(() => {
    const car = scene.children[0] ?? scene;
    // Part name first, the model's own material name second: see carMaterials.ts.
    car.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const current = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const sourceMaterial = (mesh.userData.sourceMaterialName as string | undefined) ?? current?.name ?? "";
      mesh.userData.sourceMaterialName = sourceMaterial;
      const key = materialFor(mesh.name, sourceMaterial);
      if (key) mesh.material = mats[key];
      const interiorOrSmall =
        key === "leather" ||
        key === "leatherRed" ||
        key === "interior" ||
        key === "carpet" ||
        key === "glass" ||
        key === "lamp" ||
        key === "lens" ||
        key === "blue" ||
        key === "yellow";
      mesh.castShadow = !lightweight || !interiorOrSmall;
      mesh.receiveShadow = !lightweight || !interiorOrSmall;
    });
    wheels.current = ["wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr"].map((n) => car.getObjectByName(n)!).filter(Boolean);
    wheels.current.forEach((w) => (w.rotation.order = "YXZ"));
  }, [scene, mats, lightweight]);

  useImperativeHandle(ref, () => ({
    setWheels(spin, steer) {
      wheels.current.forEach((w, i) => {
        w.rotation.x = -spin;
        w.rotation.y = i < 2 ? steer : 0;
      });
    },
    setBrake(on) {
      tail.emissiveIntensity = on ? 4.8 : lowLight ? 1.75 : 1.25;
      const s = on ? 0.72 : 0.46;
      if (tailSpriteL.current) tailSpriteL.current.scale.set(s, s * 0.56, 1);
      if (tailSpriteR.current) tailSpriteR.current.scale.set(s, s * 0.56, 1);
    },
    setReverse(on) {
      reverse.emissiveIntensity = on ? 3.4 : 0;
    },
    setTurnSignal(dir) {
      blinkLMat.emissiveIntensity = dir === 1 ? 3.6 : 0;
      blinkRMat.emissiveIntensity = dir === -1 ? 3.6 : 0;
    },
    setHighBeam(on) {
      drlMat.emissiveIntensity = on ? 4.4 : timeOfDay === "night" ? 2.6 : lowLight ? 1.8 : 0.75;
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
  useEffect(() => () => {
    for (const l of lights) l.dispose();
  }, [lights]);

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
      {/* Crisp LED DRL bars & corner turn indicators */}
      {[-0.68, 0.68].map((x) => (
        <mesh key={`drl-${x}`} position={[x, 0.64, -1.96]} rotation-y={x < 0 ? 0.26 : -0.26}>
          <boxGeometry args={[0.16, 0.04, 0.05]} />
          <primitive object={drlMat} attach="material" />
        </mesh>
      ))}
      {/* Front & rear amber turn indicators: -X is driver's left, +X is driver's right */}
      <mesh position={[-0.81, 0.63, -1.90]} rotation-y={0.32}>
        <boxGeometry args={[0.075, 0.042, 0.045]} />
        <primitive object={blinkLMat} attach="material" />
      </mesh>
      <mesh position={[0.81, 0.63, -1.90]} rotation-y={-0.32}>
        <boxGeometry args={[0.075, 0.042, 0.045]} />
        <primitive object={blinkRMat} attach="material" />
      </mesh>
      <mesh position={[-0.74, 0.77, 2.20]}>
        <boxGeometry args={[0.09, 0.055, 0.04]} />
        <primitive object={blinkLMat} attach="material" />
      </mesh>
      <mesh position={[0.74, 0.77, 2.20]}>
        <boxGeometry args={[0.09, 0.055, 0.04]} />
        <primitive object={blinkRMat} attach="material" />
      </mesh>
      {glowTex && lowLight && [-0.68, 0.68].map((x) => (
        <sprite key={`hl-${x}`} position={[x, 0.64, -2.04]} scale={[0.68, 0.40, 1]}>
          <spriteMaterial
            map={glowTex}
            color="#e9f3ff"
            transparent
            opacity={timeOfDay === "night" ? 0.55 : 0.28}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </sprite>
      ))}
      {/* round tail lamps + crimson corona */}
      {[-0.58, 0.58].map((x) => (
        <mesh key={x} position={[x, 0.78, 2.22]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.1, 0.1, 0.04, 16]} />
          <primitive object={tail} attach="material" />
        </mesh>
      ))}
      {glowTex && (
        <>
          <sprite ref={tailSpriteL} position={[-0.58, 0.78, 2.28]} scale={[0.46, 0.26, 1]}>
            <spriteMaterial
              map={glowTex}
              color="#d41214"
              transparent
              opacity={lowLight ? 0.34 : 0.14}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </sprite>
          <sprite ref={tailSpriteR} position={[0.58, 0.78, 2.28]} scale={[0.46, 0.26, 1]}>
            <spriteMaterial
              map={glowTex}
              color="#d41214"
              transparent
              opacity={lowLight ? 0.34 : 0.14}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </sprite>
        </>
      )}
      {/* Rear license plate + subtle warm backlight + twin reverse lamps */}
      <mesh position={[0, 0.53, 2.21]}>
        <boxGeometry args={[0.48, 0.13, 0.025]} />
        <meshStandardMaterial
          color="#f3f1e8"
          emissive="#fff2d0"
          emissiveIntensity={lowLight ? 0.55 : 0.08}
          roughness={0.45}
        />
      </mesh>
      {[-0.35, 0.35].map((x) => (
        <mesh key={`rev-${x}`} position={[x, 0.56, 2.21]}>
          <boxGeometry args={[0.11, 0.04, 0.025]} />
          <primitive object={reverse} attach="material" />
        </mesh>
      ))}
    </group>
  );
});

export const PlayerVehicle = forwardRef<CarModelHandle, { color: string; allowHeadlights?: boolean }>(function PlayerVehicle({ color, allowHeadlights = true }, ref) {
  // Headlight spot lights are a real cost, so the quality profile can disable them
  // even when it is dark or raining. Also turn them off when the player exits the car.
  const driving = useGame((state) => state.playerMode === "driving");
  const lowLight = useSettings((state) => state.preferences.timeOfDay === "night" || state.preferences.weather === "rain");
  const headlights = allowHeadlights && driving && lowLight;
  const real = useRef<CarModelHandle>(null);
  const fallback = useRef<CarModelHandle>(null);
  useImperativeHandle(ref, () => ({
    setWheels: (s, st) => (real.current ?? fallback.current)?.setWheels(s, st),
    setBrake: (on) => (real.current ?? fallback.current)?.setBrake(on),
    setReverse: (on) => (real.current ?? fallback.current)?.setReverse?.(on),
    setTurnSignal: (dir) => (real.current ?? fallback.current)?.setTurnSignal?.(dir),
    setHighBeam: (on) => (real.current ?? fallback.current)?.setHighBeam?.(on),
    get group() {
      return (real.current ?? fallback.current)?.group ?? null;
    },
  }));
  const procedural = (
    <group rotation-y={Math.PI}>
      <CarModel ref={fallback} color={color} archetype="coupe" headlights={headlights} />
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
