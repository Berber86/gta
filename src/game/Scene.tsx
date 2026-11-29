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
import { PIXEL_BUDGETS, DynamicResolution, pixelRatioFor } from "./performance/dynamicResolution";
import { qualityProfile, resolveTier, startingTier, stepDown, stepUp, type QualityTier } from "./performance/qualityProfile";
import { ShadowController } from "./performance/ShadowController";
import { QualityContext } from "./performance/QualityContext";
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

/** Keeps the React state in sync with the canvas size so the pixel budget is real. */
function RendererSize({ onSize }: { onSize: (size: { width: number; height: number }) => void }) {
  const size = useThree((state) => state.size);
  useEffect(() => { onSize({ width: size.width, height: size.height }); }, [onSize, size.width, size.height]);
  return null;
}

/** Feeds measured frame time into the dynamic resolution controller. */
function DynamicResolutionDriver({
  controller,
  onRatio,
}: {
  controller: React.RefObject<DynamicResolution | null>;
  onRatio: (ratio: number) => void;
}) {
  useFrame((_, delta) => {
    if (useGame.getState().paused) return;
    const next = controller.current?.update(delta) ?? null;
    if (next !== null) onRatio(next);
  }, 3);
  return null;
}

/**
 * Auto mode steps one tier at a time and only after a sustained miss, so the
 * picture degrades gradually instead of flipping between two looks.
 */
function AdaptiveQuality({
  tier,
  onTier,
  graphics,
  ratio,
  maxRatio,
}: {
  tier: QualityTier;
  onTier: (tier: QualityTier) => void;
  graphics: "auto" | "high" | "performance";
  /** Current drawing-buffer ratio and the ceiling it may climb back to. */
  ratio: number;
  maxRatio: number;
}) {
  const lastChange = useRef(0);
  const changed = (now: number) => {
    // A cooldown keeps a tier from flapping while the frame settles.
    if (now - lastChange.current < 15_000) return false;
    lastChange.current = now;
    return true;
  };
  return (
    <PerformanceMonitor
      bounds={() => (tier === "high" ? [40, 56] : [26, 40])}
      flipflops={2}
      onDecline={() => {
        if (graphics !== "auto" || useGame.getState().paused) return;
        const next = stepDown(tier);
        if (next === tier || !changed(performance.now())) return;
        onTier(next);
        useGame.getState().setLowQuality(next === "low");
      }}
      onIncline={() => {
        if (graphics !== "auto" || useGame.getState().paused) return;
        // Only climb back when the pixel budget is not already the bottleneck;
        // otherwise the two controllers would take turns undoing each other.
        if (ratio < maxRatio * 0.98) return;
        const next = stepUp(tier);
        if (next === tier || !changed(performance.now())) return;
        onTier(next);
        useGame.getState().setLowQuality(next === "low");
      }}
    />
  );
}

function Lighting({ profile, tier }: { profile: AtmosphereProfile; tier: QualityTier }) {
  const sun = useRef<THREE.DirectionalLight>(null);
  const quality = qualityProfile(tier);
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
    l.shadow.bias = -0.0004;
    l.shadow.normalBias = 0.035;
    l.shadow.needsUpdate = true;
  }, [profile]);
  return (
    <>
      <ShadowController target={sun} tier={tier} />
      <directionalLight ref={sun} color={profile.sunColor} intensity={profile.sunIntensity} position={[shadowDirection(profile.sunDirection).x * 70, shadowDirection(profile.sunDirection).y * 70, shadowDirection(profile.sunDirection).z * 70]} castShadow />
      <hemisphereLight color={profile.skyColor} groundColor={profile.groundColor} intensity={profile.hemisphereIntensity} />
      <SkyFill profile={profile} />
      <ambientLight intensity={profile.ambientIntensity} color={profile.ambientColor} />
      <PlayerCar sun={sun} sunDirection={shadowDirection(profile.sunDirection)} headlights={quality.pointLights.headlights} />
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
function SkyClouds({ profile, tier }: { profile: AtmosphereProfile; tier: QualityTier }) {
  const height = Math.max(2.5, profile.cloudHeight);
  const count = qualityProfile(tier).clouds;
  const puffs: Array<[number, number, number, number, number, number]> = count <= 2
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
      {puffs.slice(0, count).map(([seed, segments, width, volume, opacity, z], index) => (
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

function Effects({ tier, bloom }: { tier: QualityTier; bloom: number }) {
  const quality = qualityProfile(tier);
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      {quality.ao ? <N8AO aoRadius={1.15} intensity={1.35} distanceFalloff={1.0} quality="low" halfRes color="#1a1008" /> : <></>}
      <Bloom resolutionScale={quality.tier === "high" ? 0.5 : 0.35} intensity={bloom * 0.7 * quality.bloom} luminanceThreshold={1.3} luminanceSmoothing={0.2} mipmapBlur radius={0.65} />
      <HueSaturation saturation={0.04} />
      <BrightnessContrast contrast={0.07} brightness={0} />
      <Vignette eskil={false} offset={0.3} darkness={0.4} />
      <SMAA />
    </EffectComposer>
  );
}

/**
 * Resolution and quality are decided here:
 * - a quality tier (low/medium/high) drives effects, shadows, foliage density
 *   and point-light budgets,
 * - the frame keeps a pixel budget so a dense phone screen does not render 9x
 *   the pixels of a desktop canvas,
 * - a dynamic controller lowers the ratio when frame time is too high, which is
 *   the only thing that reliably rescues an already-overloaded device.
 */
export function Scene() {
  const touch = useMemo(() => (typeof navigator === "undefined" ? false : navigator.maxTouchPoints > 0), []);
  const [deviceRatio, setDeviceRatio] = useState(() => (typeof window === "undefined" ? 1 : window.devicePixelRatio));
  useEffect(() => {
    const update = () => setDeviceRatio(window.devicePixelRatio);
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  const graphics = useSettings((s) => s.preferences.graphics);
  const resolution = useSettings((s) => s.preferences.resolution);
  const [autoTier, setAutoTier] = useState<QualityTier>(() => startingTier(touch));
  const tier = resolveTier(graphics, touch, autoTier);
  const requested = requestedPixelRatio(resolution, deviceRatio);

  // Budget and GPU clamp: never allocate past what the framebuffer allows.
  const [fitted, setFitted] = useState<{ requested: number; value: number } | null>(null);
  const onResolutionFit = useCallback((requestedRatio: number, value: number) => {
    setFitted((old) => old?.requested === requestedRatio && old.value === value ? old : { requested: requestedRatio, value });
  }, []);
  const clamped = fitted?.requested === requested ? fitted.value : requested;
  const [size, setSize] = useState({ width: 1280, height: 720 });
  const [ratio, setRatio] = useState(() => pixelRatioFor(clamped, size.width, size.height, {
    maxPixels: PIXEL_BUDGETS[tier],
    minRatio: 0.5,
    maxRatio: clamped,
  }));
  const dynamic = useRef<DynamicResolution | null>(null);

  useEffect(() => {
    const budget = { maxPixels: PIXEL_BUDGETS[tier], minRatio: 0.5, maxRatio: clamped };
    const next = pixelRatioFor(clamped, size.width, size.height, budget);
    dynamic.current = new DynamicResolution(next, budget);
    setRatio(next);
  }, [clamped, size.width, size.height, tier]);

  const timeOfDay = useSettings((s) => s.preferences.timeOfDay);
  const weather = useSettings((s) => s.preferences.weather);
  const profile = useMemo(() => weatherLighting(getAtmosphere(timeOfDay), weather), [timeOfDay, weather]);
  const sunDirection = normalizedDirection(profile.sunDirection);
  return (
    <Canvas
      shadows="soft"
      dpr={ratio}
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
      <QualityContext.Provider value={tier}>
      <RendererSize onSize={setSize} />
      <DynamicResolutionDriver controller={dynamic} onRatio={setRatio} />
      <AdaptiveQuality tier={tier} onTier={setAutoTier} graphics={graphics} ratio={ratio} maxRatio={clamped} />
      <ResolutionController requested={requested} onFit={onResolutionFit} />
      <FrameRateMonitor />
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
        <SkyClouds profile={profile} tier={tier} />
        <Lighting profile={profile} tier={tier} />
        {profile.streetLights > 0 && <CityIllumination intensity={profile.streetLights} tier={tier} />}
        <WeatherEffects weather={weather} stars={starOpacity(profile)} low={tier === "low"} night={timeOfDay === "night"} />
        <City tier={tier} />
        <StreetDetails />
        <Outskirts />
        <RouteOverlay />
        <Traffic />
        <Pedestrians />
      </Suspense>
      <Effects tier={tier} bloom={profile.bloom} />
      {new URLSearchParams(window.location.search).get("perf") === "1" && <Diagnostics tier={tier} />}
      </QualityContext.Provider>
    </Canvas>
  );
}
