import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer, PerformanceMonitor, Clouds, Cloud } from "@react-three/drei";
import { EffectComposer, Bloom, Vignette, SMAA, BrightnessContrast, HueSaturation, N8AO } from "@react-three/postprocessing";
import * as THREE from "three";
import { City } from "./City";
import { Outskirts } from "./Outskirts";
import { PlayerCar } from "./PlayerCar";
import { Traffic } from "./Traffic";
import { Pedestrians } from "./cityLife/Pedestrians";
import { useGame } from "./store";
import { FpsSampler } from "./fps";
import { useSettings } from "./settings/store";
import { RouteOverlay } from "./navigation/RouteOverlay";
import { getAtmosphere, normalizedDirection, weatherLighting, type AtmosphereProfile } from "./graphics/atmosphere";
import { surfaceLighting } from "./graphics/surfaceLighting";
import { createSkyTexture } from "./graphics/skyTexture";
import { WeatherEffects } from "./graphics/WeatherEffects";
import { CityIllumination } from "./graphics/CityIllumination";
import { NightSky } from "./graphics/NightSky";
import { SunSky } from "./graphics/SunSky";
import { StreetDetails } from "./graphics/StreetDetails";
import { StreetClutterView } from "./graphics/StreetClutter";
import { requestedPixelRatio } from "./performance/quality";
import { ResolutionController } from "./performance/ResolutionController";
import { Diagnostics } from "./performance/Diagnostics";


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

function Lighting({ profile, low }: { profile: AtmosphereProfile; low: boolean }) {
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
    const size = low ? 1024 : 2048;
    if (l.shadow.mapSize.x !== size || l.shadow.mapSize.y !== size) {
      l.shadow.map?.dispose();
      l.shadow.map = null;
      l.shadow.mapSize.set(size, size);
    }
    l.shadow.autoUpdate = !low;
    l.shadow.bias = -0.00025;
    l.shadow.normalBias = 0.025;
    l.shadow.needsUpdate = true;
  }, [low]);
  const shadowTimer = useRef(0);
  useFrame((_, delta) => {
    if (!low || !sun.current) return;
    shadowTimer.current += delta;
    if (shadowTimer.current >= 1 / 20) {
      sun.current.shadow.needsUpdate = true;
      shadowTimer.current = 0;
    }
  });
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
  const reflection = surfaceLighting(profile.id, useSettings((state) => state.preferences.weather));
  return (
    <Environment resolution={128} frames={1} background={false}>
      <mesh scale={200}>
        <sphereGeometry args={[1, 32, 16]} />
        <meshBasicMaterial map={grad} side={THREE.BackSide} />
      </mesh>
      <Lightformer form="circle" intensity={reflection.reflectionSun} color={profile.sunColor} scale={7} position={sun} target={[0, 0, 0]} />
      <Lightformer form="rect" intensity={reflection.reflectionSky} color={profile.skyColor} scale={[200, 60, 1]} position={[0, 60, 0]} rotation-x={Math.PI / 2} />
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
      <Bloom resolutionScale={low ? 0.35 : 0.5} intensity={low ? bloom * 0.5 : bloom * 0.7} luminanceThreshold={1.3} luminanceSmoothing={0.2} mipmapBlur radius={0.65} />
      <HueSaturation saturation={0.04} />
      <BrightnessContrast contrast={0.07} brightness={0} />
      <Vignette eskil={false} offset={0.3} darkness={0.4} />
      <SMAA />
    </EffectComposer>
  );
}

export function Scene() {
  const touch = navigator.maxTouchPoints > 0;
  const [deviceRatio, setDeviceRatio] = useState(() => window.devicePixelRatio);
  useEffect(() => {
    const update = () => setDeviceRatio(window.devicePixelRatio);
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  const [adaptiveLow, setAdaptiveLow] = useState(touch);
  const graphics = useSettings((s) => s.preferences.graphics);
  const resolution = useSettings((s) => s.preferences.resolution);
  const pixelRatio = requestedPixelRatio(resolution, deviceRatio);
  const [fitted, setFitted] = useState<{ requested: number; value: number } | null>(null);
  const onResolutionFit = useCallback((requested: number, value: number) => {
    setFitted((old) => old?.requested === requested && old.value === value ? old : { requested, value });
  }, []);
  const actualRatio = fitted?.requested === pixelRatio ? fitted.value : pixelRatio;
  const timeOfDay = useSettings((s) => s.preferences.timeOfDay);
  const weather = useSettings((s) => s.preferences.weather);
  const profile = useMemo(() => weatherLighting(getAtmosphere(timeOfDay), weather), [timeOfDay, weather]);
  const low = graphics === "performance" || (graphics === "auto" && adaptiveLow);
  const sunDirection = normalizedDirection(profile.sunDirection);
  return (
    <Canvas
      shadows="soft"
      dpr={actualRatio}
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
      <ResolutionController requested={pixelRatio} onFit={onResolutionFit} />
      <FrameRateMonitor />
      <PerformanceMonitor
        bounds={() => [34, 55]}
        onDecline={() => {
          if (useSettings.getState().preferences.graphics === "auto" && !useGame.getState().paused) {
            setAdaptiveLow(true);
          }
        }}
        onIncline={() => {
          if (useSettings.getState().preferences.graphics === "auto" && !useGame.getState().paused) {
            setAdaptiveLow(false);
          }
        }}
      />
      <color attach="background" args={[profile.backgroundColor]} />
      <fog attach="fog" args={[profile.fogColor, profile.fogNear, profile.fogFar]} />
      <Exposure value={profile.exposure} />
      {timeOfDay === "night"
        ? <NightSky top={profile.skyTop} horizon={profile.skyHorizon} ground={profile.skyGround} />
        : <SunSky top={profile.skyTop} middle={profile.skyMiddle} horizon={profile.skyHorizon} ground={profile.skyGround} sunColor={profile.sunColor} sunDirection={sunDirection} />}
      <Suspense fallback={null}>
        <ProceduralEnvironment key={`${timeOfDay}-${weather}`} profile={profile} />
        <SkyClouds profile={profile} />
        <Lighting profile={profile} low={low} />
        {profile.streetLights > 0 && <CityIllumination intensity={profile.streetLights} low={low} />}
        <WeatherEffects weather={weather} stars={profile.stars} low={low} night={timeOfDay === "night"} />
        <City />
        <StreetDetails />
        <StreetClutterView />
        <Outskirts />
        <RouteOverlay />
        <Traffic />
        <Pedestrians />
      </Suspense>
      <Effects low={low} bloom={profile.bloom} />
      {new URLSearchParams(window.location.search).get("perf") === "1" && <Diagnostics />}
    </Canvas>
  );
}
