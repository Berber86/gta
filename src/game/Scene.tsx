import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import { EffectComposer, Bloom, ToneMapping, Vignette, SMAA, BrightnessContrast, HueSaturation, N8AO } from "@react-three/postprocessing";
import * as THREE from "three";
import { City } from "./City";
import { Outskirts } from "./Outskirts";
import { PlayerCar } from "./PlayerCar";
import { PlayerBoat } from "./PlayerBoat";
import { PlayerCharacter } from "./PlayerCharacter";
import { Traffic } from "./Traffic";
import { Pedestrians } from "./cityLife/Pedestrians";
import { Pigeons } from "./cityLife/Pigeons";
import { StreetLitter } from "./streetLife/StreetLitter";
import { focusPosition, useGame } from "./store";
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
import { PIXEL_BUDGETS, pixelRatioFor } from "./performance/dynamicResolution";
import { CLOUDS_PER_SLOT, CloudCover } from "./graphics/Clouds";
import { qualityProfile, resolveTier, shadowMapSize, type QualityTier } from "./performance/qualityProfile";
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

/**
 * The shadow frustum is only 80 m across, so it has to travel with the player:
 * a fixed rig left the car unlit-shadowed and the kerb shadows coarse. The light
 * and its target move together, snapped to a texel-sized grid so the shadow edges
 * do not crawl while driving.
 */
function ShadowFollow({ target, profile, tier }: { target: React.RefObject<THREE.DirectionalLight | null>; profile: AtmosphereProfile; tier: QualityTier }) {
  const extent = shadowExtent(profile);
  const quality = qualityProfile(tier);
  const mapSize = shadowMapSize(quality, 2048);
  const texel = (extent * 2) / mapSize;
  const accumulator = useRef(0);
  useLayoutEffect(() => {
    const light = target.current;
    if (!light) return;
    const focus = focusPosition();
    const anchorX = Math.round(focus.x / texel) * texel;
    const anchorZ = Math.round(focus.z / texel) * texel;
    const direction = shadowDirection(profile.sunDirection);
    light.position.set(anchorX + direction.x * 70, direction.y * 70, anchorZ + direction.z * 70);
    light.target.position.set(anchorX, 0, anchorZ);
    light.target.updateMatrixWorld();
  }, [target, profile, texel]);
  useFrame((_, delta) => {
    const light = target.current;
    if (!light) return;
    if (tier !== "high") {
      accumulator.current += Math.min(delta, 0.1);
      const interval = 1 / Math.max(1, quality.shadowUpdatesPerSecond);
      if (accumulator.current < interval) return;
      accumulator.current = 0;
    }
    // Snap the anchor to the texel grid in light space; without this the whole
    // shadow map shimmers as the car creeps forward.
    const focus = focusPosition();
    const anchorX = Math.round(focus.x / texel) * texel;
    const anchorZ = Math.round(focus.z / texel) * texel;
    const direction = shadowDirection(profile.sunDirection);
    light.position.set(anchorX + direction.x * 70, direction.y * 70, anchorZ + direction.z * 70);
    light.target.position.set(anchorX, 0, anchorZ);
    light.target.updateMatrixWorld();
  }, -2);
  return null;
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
    l.shadow.bias = tier === "low" ? -0.0007 : -0.0004;
    l.shadow.normalBias = 0.035;
    l.shadow.needsUpdate = true;
  }, [profile, tier]);
  return (
    <>
      <ShadowController target={sun} tier={tier} />
      <ShadowFollow target={sun} profile={profile} tier={tier} />
      <directionalLight ref={sun} color={profile.sunColor} intensity={profile.sunIntensity} position={[shadowDirection(profile.sunDirection).x * 70, shadowDirection(profile.sunDirection).y * 70, shadowDirection(profile.sunDirection).z * 70]} castShadow />
      <hemisphereLight
        color={profile.skyColor}
        groundColor={profile.groundColor}
        intensity={tier === "high" ? profile.hemisphereIntensity : profile.hemisphereIntensity * 1.08}
      />
      <SkyFill profile={profile} />
      <ambientLight intensity={profile.ambientIntensity} color={profile.ambientColor} />
      <PlayerBoat />
      <PlayerCar headlights={quality.pointLights.headlights} />
      <PlayerCharacter />
    </>
  );
}

function ProceduralEnvironment({ profile, tier }: { profile: AtmosphereProfile; tier: QualityTier }) {
  const grad = useMemo(() => createSkyTexture(profile), [profile]);
  const sun = useMemo(() => {
    const direction = normalizedDirection(profile.sunDirection);
    // Keep the reflector on the visible disc even when the light rig is lifted.
    return [direction.x * 90, Math.max(direction.y, 0.12) * 90, direction.z * 90] as [number, number, number];
  }, [profile]);
  useEffect(() => () => grad.dispose(), [grad]);
  const reflection = surfaceLighting(profile.id, useSettings((state) => state.preferences.weather));
  return (
    <Environment resolution={tier === "high" ? 128 : 64} frames={1} background={false}>
      <mesh scale={200}>
        <sphereGeometry args={[1, 32, 16]} />
        <meshBasicMaterial map={grad} side={THREE.BackSide} />
      </mesh>
      <Lightformer form="circle" intensity={reflection.reflectionSun} color={profile.sunColor} scale={8} position={sun} target={[0, 0, 0]} />
      <Lightformer form="rect" intensity={reflection.reflectionSky} color={profile.skyColor} scale={[200, 60, 1]} position={[0, 60, 0]} rotation-x={Math.PI / 2} />
      <Lightformer form="rect" intensity={0.55} color={profile.skyHorizon} scale={[200, 26, 1]} position={[0, 10, -120]} />
      <Lightformer form="rect" intensity={0.42} color={profile.skyHorizon} scale={[200, 26, 1]} position={[0, 10, 120]} rotation-y={Math.PI} />
      {/* Lateral boulevard warm reflection strips give vehicle flanks & windows GTA V canyon highlights. */}
      <Lightformer form="rect" intensity={0.58} color={profile.sunGlow} scale={[180, 12, 1]} position={[-110, 9, 0]} rotation-y={Math.PI / 2} />
      <Lightformer form="rect" intensity={0.46} color={profile.skyMiddle} scale={[180, 12, 1]} position={[110, 9, 0]} rotation-y={-Math.PI / 2} />
      {/* Ground-plane bounce keeps car sills, chrome trim, and glass from reflecting bright sky from underneath. */}
      <Lightformer form="rect" intensity={0.28} color={profile.skyGround} scale={[260, 260, 1]} position={[0, -45, 0]} rotation-x={-Math.PI / 2} />
    </Environment>
  );
}

/** Cloud deck: sheets placed by elevation angle, one instanced draw per cell. */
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
  if (!quality.postprocessing) return null;
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      {quality.ao ? <N8AO aoRadius={1.22} intensity={1.65} distanceFalloff={0.95} quality="low" halfRes color="#1a1008" /> : <></>}
      <Bloom resolutionScale={0.5} intensity={bloom * 0.96 * quality.bloom} luminanceThreshold={0.98} luminanceSmoothing={0.26} mipmapBlur radius={0.74} />
      {/* EffectComposer forces gl.toneMapping = NoToneMapping; apply ACES Filmic here (ToneMappingMode.ACES_FILMIC = 6) so high tier matches medium/low. */}
      <ToneMapping mode={6} />
      <HueSaturation saturation={0.07} />
      <BrightnessContrast contrast={0.08} brightness={0.01} />
      <Vignette eskil={false} offset={0.3} darkness={0.4} />
      <SMAA />
    </EffectComposer>
  );
}

/**
 * Resolution and quality are decided here and nowhere else:
 * - the quality tier comes from the player's setting (high / medium /
 *   performance); nothing lowers it while driving,
 * - the drawing buffer keeps a pixel budget per tier, so a dense phone screen
 *   does not render nine times the pixels of a desktop canvas while the chosen
 *   sharpness still means what it says.
 */
export function Scene() {
  const [deviceRatio, setDeviceRatio] = useState(() => (typeof window === "undefined" ? 1 : window.devicePixelRatio));
  useEffect(() => {
    const update = () => setDeviceRatio(window.devicePixelRatio);
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  const graphics = useSettings((s) => s.preferences.graphics);
  const resolution = useSettings((s) => s.preferences.resolution);
  const tier = resolveTier(graphics);
  const requested = requestedPixelRatio(resolution, deviceRatio);

  // Budget and GPU clamp: never allocate past what the framebuffer allows.
  const [fitted, setFitted] = useState<{ requested: number; value: number } | null>(null);
  const onResolutionFit = useCallback((requestedRatio: number, value: number) => {
    setFitted((old) => old?.requested === requestedRatio && old.value === value ? old : { requested: requestedRatio, value });
  }, []);
  const clamped = fitted?.requested === requested ? fitted.value : requested;
  const [size, setSize] = useState({ width: 1280, height: 720 });
  const ratio = pixelRatioFor(clamped, size.width, size.height, {
    maxPixels: PIXEL_BUDGETS[tier],
    minRatio: 0.5,
    maxRatio: clamped,
  });

  const timeOfDay = useSettings((s) => s.preferences.timeOfDay);
  const weather = useSettings((s) => s.preferences.weather);
  const worldScope = useGame((s) => s.worldScope);
  const profile = useMemo(() => weatherLighting(getAtmosphere(timeOfDay), weather), [timeOfDay, weather]);
  const sunDirection = normalizedDirection(profile.sunDirection);
  const tierQuality = qualityProfile(tier);
  const enableLampPointLights =
    tierQuality.pointLights.streetLamps > 0 &&
    (profile.streetLights >= 0.5 || (tier === "high" && profile.streetLights > 0));
  return (
    <Canvas
      shadows={tier === "high" ? "soft" : tier === "medium" ? "percentage" : "basic"}
      dpr={ratio}
      camera={{ fov: 60, near: 0.3, far: 1600, position: [0, 3, 8] }}
      gl={{
        antialias: tier !== "low",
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
        <ProceduralEnvironment key={`${timeOfDay}-${weather}-${tier}`} profile={profile} tier={tier} />
        <CloudCover profile={profile} count={tierQuality.clouds * CLOUDS_PER_SLOT} cells={tier === "high" ? 2 : 1} />
        <Lighting profile={profile} tier={tier} />
        {enableLampPointLights && <CityIllumination key={worldScope} intensity={profile.streetLights} tier={tier} scope={worldScope} />}
        <WeatherEffects key={worldScope} weather={weather} stars={starOpacity(profile)} low={tier === "low"} night={timeOfDay === "night"} scope={worldScope} />
        <City key={worldScope} tier={tier} scope={worldScope} />
        <StreetDetails key={`details-${worldScope}`} scope={worldScope} />
        <StreetLitter key={`litter-${worldScope}`} scope={worldScope} />
        <Outskirts key={`outskirts-${worldScope}`} scope={worldScope} />
        <RouteOverlay />
        <Traffic key={`traffic-${worldScope}`} scope={worldScope} />
        <Pedestrians key={`pedestrians-${worldScope}`} scope={worldScope} />
        <Pigeons key={`pigeons-${worldScope}`} scope={worldScope} />
      </Suspense>
      <Effects tier={tier} bloom={profile.bloom} />
      {new URLSearchParams(window.location.search).get("perf") === "1" && <Diagnostics tier={tier} />}
      </QualityContext.Provider>
    </Canvas>
  );
}
