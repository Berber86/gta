import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Sky, Environment, Lightformer, PerformanceMonitor, Clouds, Cloud } from "@react-three/drei";
import { EffectComposer, Bloom, Vignette, SMAA, ChromaticAberration, BrightnessContrast, HueSaturation, N8AO } from "@react-three/postprocessing";
import { BlendFunction } from "postprocessing";
import * as THREE from "three";
import { City } from "./City";
import { Outskirts } from "./Outskirts";
import { PlayerCar } from "./PlayerCar";
import { Traffic } from "./Traffic";
import { useGame } from "./store";
import { FpsSampler } from "./fps";
import { useSettings } from "./settings/store";
import { RouteOverlay } from "./navigation/RouteOverlay";
import { getAtmosphere, normalizedDirection, weatherLighting, type AtmosphereProfile } from "./graphics/atmosphere";
import { createSkyTexture } from "./graphics/skyTexture";
import { WeatherEffects } from "./graphics/WeatherEffects";
import { CityIllumination } from "./graphics/CityIllumination";
import { NightSky } from "./graphics/NightSky";
import { StreetDetails } from "./graphics/StreetDetails";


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

function Lighting({ profile }: { profile: AtmosphereProfile }) {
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
      <directionalLight ref={sun} color={profile.sunColor} intensity={profile.sunIntensity} position={[profile.sunDirection.x * 70, profile.sunDirection.y * 70, profile.sunDirection.z * 70]} castShadow />
      <hemisphereLight color={profile.skyColor} groundColor={profile.groundColor} intensity={profile.hemisphereIntensity} />
      <ambientLight intensity={profile.ambientIntensity} color={profile.ambientColor} />
      <PlayerCar sun={sun} sunDirection={normalizedDirection(profile.sunDirection)} />
    </>
  );
}

function ProceduralEnvironment({ profile }: { profile: AtmosphereProfile }) {
  const grad = useMemo(() => createSkyTexture(profile), [profile]);
  const sun = useMemo(() => {
    const direction = normalizedDirection(profile.sunDirection);
    return [direction.x * 90, direction.y * 90, direction.z * 90] as [number, number, number];
  }, [profile]);
  useEffect(() => () => grad.dispose(), [grad]);
  return (
    <Environment resolution={128} frames={1} background={false}>
      <mesh scale={200}>
        <sphereGeometry args={[1, 32, 16]} />
        <meshBasicMaterial map={grad} side={THREE.BackSide} />
      </mesh>
      <Lightformer form="circle" intensity={profile.id === "night" ? 0.6 : 2.5} color={profile.sunColor} scale={7} position={sun} target={[0, 0, 0]} />
      <Lightformer form="rect" intensity={profile.id === "night" ? 0.2 : 0.6} color={profile.skyColor} scale={[200, 60, 1]} position={[0, 60, 0]} rotation-x={Math.PI / 2} />
      <Lightformer form="rect" intensity={0.25} color={profile.skyHorizon} scale={[200, 24, 1]} position={[0, 10, -120]} />
      <Lightformer form="rect" intensity={0.25} color={profile.skyHorizon} scale={[200, 24, 1]} position={[0, 10, 120]} rotation-y={Math.PI} />
    </Environment>
  );
}

function SkyClouds({ profile }: { profile: AtmosphereProfile }) {
  return (
    <Clouds material={THREE.MeshBasicMaterial} limit={200}>
      <Cloud seed={1} segments={14} bounds={[120, 8, 40]} volume={50} color={profile.cloudColor} opacity={profile.cloudOpacity} speed={0.05} fade={400} position={[-80, 110, -420]} />
      <Cloud seed={2} segments={12} bounds={[90, 6, 30]} volume={40} color={profile.cloudColor} opacity={profile.cloudOpacity * 0.9} speed={0.05} fade={400} position={[120, 130, -520]} />
      <Cloud seed={3} segments={10} bounds={[70, 6, 30]} volume={35} color={profile.cloudColor} opacity={profile.cloudOpacity * 0.85} speed={0.05} fade={400} position={[30, 95, -300]} />
      <Cloud seed={4} segments={12} bounds={[120, 8, 40]} volume={50} color={profile.cloudColor} opacity={profile.cloudOpacity} speed={0.05} fade={400} position={[-60, 120, -800]} />
      <Cloud seed={5} segments={10} bounds={[80, 6, 30]} volume={40} color={profile.cloudColor} opacity={profile.cloudOpacity * 0.85} speed={0.05} fade={400} position={[160, 100, -150]} />
    </Clouds>
  );
}

function Exposure({ value }: { value: number }) {
  const { gl } = useThree();
  useEffect(() => {
    const previous = gl.toneMappingExposure;
    gl.toneMappingExposure = value;
    return () => { gl.toneMappingExposure = previous; };
  }, [gl, value]);
  return null;
}

function Effects({ low, bloom }: { low: boolean; bloom: number }) {
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      {low ? <></> : <N8AO aoRadius={1.15} intensity={1.35} distanceFalloff={1.0} quality="low" halfRes color="#1a1008" />}
      <Bloom intensity={low ? bloom * 0.7 : bloom} luminanceThreshold={1.1} luminanceSmoothing={0.2} mipmapBlur radius={0.65} />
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
  const timeOfDay = useSettings((s) => s.preferences.timeOfDay);
  const weather = useSettings((s) => s.preferences.weather);
  const profile = useMemo(() => weatherLighting(getAtmosphere(timeOfDay), weather), [timeOfDay, weather]);
  const low = graphics === "performance" || (graphics === "auto" && lowQ);
  const sunDirection = normalizedDirection(profile.sunDirection);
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
      <color attach="background" args={[profile.backgroundColor]} />
      <fog attach="fog" args={[profile.fogColor, profile.fogNear, profile.fogFar]} />
      <Exposure value={profile.exposure} />
      {timeOfDay === "night"
        ? <NightSky top={profile.skyTop} horizon={profile.skyHorizon} ground={profile.skyGround} />
        : <Sky distance={4000} sunPosition={[sunDirection.x, sunDirection.y, sunDirection.z]} turbidity={profile.skyTurbidity} rayleigh={profile.skyRayleigh} mieCoefficient={0.004} mieDirectionalG={0.85} />}
      <Suspense fallback={null}>
        <ProceduralEnvironment key={`${timeOfDay}-${weather}`} profile={profile} />
        <SkyClouds profile={profile} />
        <Lighting profile={profile} />
        <CityIllumination intensity={profile.streetLights} low={low} />
        <WeatherEffects weather={weather} stars={profile.stars} low={low} night={timeOfDay === "night"} />
        <City />
        <StreetDetails />
        <Outskirts />
        <RouteOverlay />
        <Traffic />
      </Suspense>
      <Effects low={low} bloom={profile.bloom} />
    </Canvas>
  );
}
