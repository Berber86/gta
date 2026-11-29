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
import { getAtmosphere, normalizedDirection, shadowDirection, shadowExtent, starOpacity, weatherLighting, type AtmosphereProfile } from "./graphics/atmosphere";
import { surfaceLighting } from "./graphics/surfaceLighting";
import { createSkyTexture } from "./graphics/skyTexture";
import { WeatherEffects } from "./graphics/WeatherEffects";
import { CityIllumination } from "./graphics/CityIllumination";
import { SkyDome } from "./graphics/SkyDome";
import { StreetDetails } from "./graphics/StreetDetails";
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
  // The shadow frustum depends on the preset, so it has to follow both props.
  useLayoutEffect(() => {
    const l = sun.current;
    if (!l) return;
    // R3F does not refresh the shadow camera projection after prop changes -> do it manually
    const c = l.shadow.camera;
    const extent = shadowExtent(profile);
    c.left = -extent;
    c.right = extent;
    c.top = extent;
    c.bottom = -extent;
    c.near = 5;
    c.far = 260;
    c.updateProjectionMatrix();
    const size = low ? 1024 : 2048;
    if (l.shadow.mapSize.x !== size || l.shadow.mapSize.y !== size) {
      l.shadow.map?.dispose();
      l.shadow.map = null;
      l.shadow.mapSize.set(size, size);
    }
    l.shadow.autoUpdate = !low;
    l.shadow.bias = -0.0004;
    l.shadow.normalBias = 0.035;
    l.shadow.needsUpdate = true;
  }, [low, profile]);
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
      <directionalLight ref={sun} color={profile.sunColor} intensity={profile.sunIntensity} position={[shadowDirection(profile.sunDirection).x * 70, shadowDirection(profile.sunDirection).y * 70, shadowDirection(profile.sunDirection).z * 70]} castShadow />
      <hemisphereLight color={profile.skyColor} groundColor={profile.groundColor} intensity={profile.hemisphereIntensity} />
      <SkyFill profile={profile} />
      <ambientLight intensity={profile.ambientIntensity} color={profile.ambientColor} />
      <PlayerCar sun={sun} sunDirection={shadowDirection(profile.sunDirection)} />
    </>
  );
}

function ProceduralEnvironment({ profile }: { profile: AtmosphereProfile }) {
  const grad = useMemo(() => createSkyTexture(profile), [profile]);
  const sun = useMemo(() => {
    const direction = normalizedDirection(profile.sunDirection);
    // Keep the reflector on the visible disc even when the light rig is lifted.
    return [direction.x * 90, Math.max(direction.y, 0.12) * 90, direction.z * 90] as [number, number, number];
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

/**
 * Clouds are the same five volumes in every preset; only their vertical extent,
 * opacity and colour change. Low profile drops puffs and flattens the deck.
 */
function SkyClouds({ profile, low }: { profile: AtmosphereProfile; low: boolean }) {
  const height = Math.max(2.5, profile.cloudHeight);
  const puffs: Array<[number, number, number, number, number, number]> = low
    ? [
        [1, 8, 130, 60, 0.9, -380],
        [4, 8, 150, 70, 0.8, -700],
      ]
    : [
        [1, 14, 120, 50, 1, -420],
        [2, 12, 90, 40, 0.9, -520],
        [3, 10, 70, 35, 0.85, -300],
        [4, 12, 120, 50, 1, -800],
        [5, 10, 80, 40, 0.85, -150],
      ];
  return (
    <Clouds material={THREE.MeshBasicMaterial} limit={200}>
      {puffs.map(([seed, segments, width, volume, opacity, z], index) => (
        <Cloud
          key={seed}
          seed={seed}
          segments={segments}
          bounds={[width, height, 30]}
          volume={volume}
          color={profile.cloudColor}
          opacity={profile.cloudOpacity * opacity}
          speed={0.05}
          fade={400}
          position={[index % 2 ? 120 : -80, 110 + index * 6, z]}
        />
      ))}
    </Clouds>
  );
}

/**
 * Fill light bounced from the sky, opposite the sun. Without it the shaded
 * facades and the side of the car facing the camera collapse to near black at
 * sunset, which is what made the old preset look like a flat noon render.
 */
function SkyFill({ profile }: { profile: AtmosphereProfile }) {
  const direction = useMemo(() => {
    const sun = normalizedDirection(profile.sunDirection);
    const horizontal = Math.hypot(sun.x, sun.z) || 1;
    return { x: (sun.x / horizontal) * 55, y: 40, z: (sun.z / horizontal) * 55 };
  }, [profile]);
  return (
    <directionalLight
      color={profile.skyColor}
      intensity={profile.hemisphereIntensity * 0.55}
      position={[direction.x, direction.y, direction.z]}
    />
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
      <SkyDome
        top={profile.skyTop}
        middle={profile.skyMiddle}
        horizon={profile.skyHorizon}
        ground={profile.skyGround}
        sunDirection={sunDirection}
        sunGlow={profile.sunGlow}
        sunDisc={profile.sunDisc}
        stars={starOpacity(profile)}
        horizonPower={profile.horizonPower}
      />
      <Suspense fallback={null}>
        <ProceduralEnvironment key={`${timeOfDay}-${weather}`} profile={profile} />
        <SkyClouds profile={profile} low={low} />
        <Lighting profile={profile} low={low} />
        {profile.streetLights > 0 && <CityIllumination intensity={profile.streetLights} low={low} />}
        <WeatherEffects weather={weather} stars={starOpacity(profile)} low={low} night={timeOfDay === "night"} />
        <City />
        <StreetDetails />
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
