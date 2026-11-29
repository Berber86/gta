import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Sky, Environment, Lightformer, PerformanceMonitor, Clouds, Cloud } from "@react-three/drei";
import { EffectComposer, Bloom, Vignette, SMAA, ChromaticAberration, BrightnessContrast, HueSaturation, N8AO } from "@react-three/postprocessing";
import { BlendFunction } from "postprocessing";
import * as THREE from "three";
import { City } from "./City";
import { Outskirts } from "./Outskirts";
import { PlayerCar } from "./PlayerCar";
import { Traffic } from "./Traffic";
import { skyGradientTexture } from "./textures";
import { useGame, SUN_DIR } from "./store";
import { FpsSampler } from "./fps";
import { useSettings } from "./settings/store";
import { RouteOverlay } from "./navigation/RouteOverlay";

const SUN = new THREE.Vector3(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z).normalize();

/** Measure frames rendered by the actual canvas, not a separate animation loop. */
function FrameRateMonitor() {
  const sampler = useRef(new FpsSampler());
  useEffect(() => {
    const reset = () => {
      sampler.current.reset();
      useGame.getState().setFps(null);
    };
    document.addEventListener("visibilitychange", reset);
    return () => document.removeEventListener("visibilitychange", reset);
  }, []);
  useFrame(() => {
    if (document.hidden) return;
    const fps = sampler.current.sample(performance.now());
    if (fps !== null) useGame.getState().setFps(fps);
  });
  return null;
}

function Lighting() {
  const sun = useRef<THREE.DirectionalLight>(null);
  useLayoutEffect(() => {
    const l = sun.current;
    if (!l) return;
    // R3F does not refresh the shadow camera projection after prop changes -> do it manually
    const c = l.shadow.camera;
    c.left = -46;
    c.right = 46;
    c.top = 46;
    c.bottom = -46;
    c.near = 5;
    c.far = 220;
    c.updateProjectionMatrix();
    l.shadow.mapSize.set(2048, 2048);
    l.shadow.bias = -0.00025;
    l.shadow.normalBias = 0.025;
    l.shadow.needsUpdate = true;
  }, []);
  return (
    <>
      <directionalLight ref={sun} color="#ffd8ae" intensity={4.2} position={[SUN.x * 70, SUN.y * 70, SUN.z * 70]} castShadow />
      <hemisphereLight color="#9fbde6" groundColor="#7d5c43" intensity={0.55} />
      <ambientLight intensity={0.08} color="#ffe0c0" />
      <PlayerCar sun={sun} />
    </>
  );
}

function ProceduralEnvironment() {
  const grad = useMemo(() => skyGradientTexture(), []);
  return (
    <Environment resolution={128} frames={1} background={false}>
      <mesh scale={200}>
        <sphereGeometry args={[1, 32, 16]} />
        <meshBasicMaterial map={grad} side={THREE.BackSide} />
      </mesh>
      <Lightformer form="circle" intensity={2.5} color="#ffdcb0" scale={7} position={SUN.clone().multiplyScalar(90).toArray()} target={[0, 0, 0]} />
      <Lightformer form="rect" intensity={0.6} color="#a8c8f0" scale={[200, 60, 1]} position={[0, 60, 0]} rotation-x={Math.PI / 2} />
      <Lightformer form="rect" intensity={0.35} color="#ffc19a" scale={[200, 24, 1]} position={[0, 10, -120]} />
      <Lightformer form="rect" intensity={0.35} color="#ffc19a" scale={[200, 24, 1]} position={[0, 10, 120]} rotation-y={Math.PI} />
    </Environment>
  );
}

function SkyClouds() {
  return (
    <Clouds material={THREE.MeshBasicMaterial} limit={200}>
      <Cloud seed={1} segments={14} bounds={[120, 8, 40]} volume={50} color="#ffd9c2" opacity={0.55} speed={0.05} fade={400} position={[-80, 110, -420]} />
      <Cloud seed={2} segments={12} bounds={[90, 6, 30]} volume={40} color="#ffe4d0" opacity={0.5} speed={0.05} fade={400} position={[120, 130, -520]} />
      <Cloud seed={3} segments={10} bounds={[70, 6, 30]} volume={35} color="#f6cdb6" opacity={0.45} speed={0.05} fade={400} position={[30, 95, -300]} />
      <Cloud seed={4} segments={12} bounds={[120, 8, 40]} volume={50} color="#ffd9c2" opacity={0.5} speed={0.05} fade={400} position={[-60, 120, -800]} />
      <Cloud seed={5} segments={10} bounds={[80, 6, 30]} volume={40} color="#ffe4d0" opacity={0.45} speed={0.05} fade={400} position={[160, 100, -150]} />
    </Clouds>
  );
}

function Effects({ low }: { low: boolean }) {
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      {low ? <></> : <N8AO aoRadius={1.15} intensity={1.35} distanceFalloff={1.0} quality="low" halfRes color="#1a1008" />}
      <Bloom intensity={low ? 0.22 : 0.32} luminanceThreshold={1.1} luminanceSmoothing={0.2} mipmapBlur radius={0.65} />
      <HueSaturation saturation={0.04} />
      <BrightnessContrast contrast={0.07} brightness={0} />
      <ChromaticAberration offset={new THREE.Vector2(0.0002, 0.0002)} radialModulation modulationOffset={0.45} blendFunction={BlendFunction.NORMAL} />
      <Vignette eskil={false} offset={0.3} darkness={0.4} />
      <SMAA />
    </EffectComposer>
  );
}

export function Scene() {
  const [dpr, setDpr] = useState(() => (navigator.maxTouchPoints > 0 ? 1 : Math.min(1.5, window.devicePixelRatio)));
  const lowQ = useGame((s) => s.lowQuality);
  const graphics = useSettings((s) => s.preferences.graphics);
  const setLowQ = useGame((s) => s.setLowQuality);
  return (
    <Canvas
      shadows="soft"
      dpr={graphics === "performance" ? 1 : graphics === "high" ? Math.min(1.5, window.devicePixelRatio) : dpr}
      camera={{ fov: 60, near: 0.3, far: 1600, position: [0, 3, 8] }}
      gl={{
        antialias: false,
        powerPreference: "high-performance",
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 0.95,
        stencil: false,
        depth: true,
      }}
      style={{ position: "absolute", inset: 0, touchAction: "none" }}
    >
      <FrameRateMonitor />
      <PerformanceMonitor
        onDecline={() => {
          if (useSettings.getState().preferences.graphics === "auto") {
            setDpr(1);
            setLowQ(true);
          }
        }}
        onIncline={() => {
          if (useSettings.getState().preferences.graphics === "auto") {
            setDpr(navigator.maxTouchPoints > 0 ? 1 : Math.min(1.5, window.devicePixelRatio));
            setLowQ(false);
          }
        }}
        flipflops={2}
      />
      <color attach="background" args={["#e3b494"]} />
      <fog attach="fog" args={["#dcb79c", 110, 620]} />
      <Sky distance={4000} sunPosition={SUN.toArray()} turbidity={5} rayleigh={1.6} mieCoefficient={0.004} mieDirectionalG={0.85} />
      <Suspense fallback={null}>
        <ProceduralEnvironment />
        <SkyClouds />
        <Lighting />
        <City />
        <Outskirts />
        <RouteOverlay />
        <Traffic />
      </Suspense>
      <Effects low={graphics === "performance" || (graphics === "auto" && lowQ)} />
    </Canvas>
  );
}
