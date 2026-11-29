import { Suspense, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Sky, Environment, Lightformer, PerformanceMonitor } from "@react-three/drei";
import { EffectComposer, Bloom, Vignette, SMAA, ChromaticAberration, BrightnessContrast, HueSaturation, N8AO, GodRays } from "@react-three/postprocessing";
import { BlendFunction, KernelSize } from "postprocessing";
import * as THREE from "three";
import { City } from "./City";
import { PlayerCar } from "./PlayerCar";
import { Traffic } from "./Traffic";
import { skyGradientTexture, cloudTexture, rng } from "./textures";
import { useGame, SUN_DIR } from "./store";

const SUN = new THREE.Vector3(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z).normalize();

function Lighting({ quality }: { quality: "high" | "low" }) {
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
    c.near = 8;
    c.far = 240;
    c.updateProjectionMatrix();
    l.shadow.mapSize.set(quality === "high" ? 2048 : 1024, quality === "high" ? 2048 : 1024);
    l.shadow.bias = -0.00022;
    l.shadow.normalBias = 0.035;
    l.shadow.needsUpdate = true;
  }, [quality]);
  return (
    <>
      {/* key: warm low sun */}
      <directionalLight ref={sun} color="#ffd2a0" intensity={4.6} position={[SUN.x * 70, SUN.y * 70, SUN.z * 70]} castShadow />
      {/* cool sky fill */}
      <hemisphereLight color="#a9c6ea" groundColor="#8a6248" intensity={0.7} />
      {/* warm bounce from the road */}
      <directionalLight color="#ff9e66" intensity={0.5} position={[SUN.x * -50, 18, SUN.z * -50]} />
      <ambientLight intensity={0.1} color="#ffd9b8" />
      <PlayerCar sun={sun} />
    </>
  );
}

/** Visible sun disc — the source mesh for GodRays */
function SunDisc({ onReady }: { onReady: (m: THREE.Mesh) => void }) {
  return (
    <mesh ref={onReady} position={SUN.clone().multiplyScalar(900).toArray()} frustumCulled={false} name="sun-disc">
      <sphereGeometry args={[30, 24, 16]} />
      <meshBasicMaterial color="#fff3d6" toneMapped={false} fog={false} />
    </mesh>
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
      <Lightformer form="circle" intensity={5} color="#ffe2b8" scale={12} position={SUN.clone().multiplyScalar(90).toArray()} target={[0, 0, 0]} />
      <Lightformer form="rect" intensity={0.8} color="#a8c8f0" scale={[200, 60, 1]} position={[0, 60, 0]} rotation-x={Math.PI / 2} />
      {/* warm ground bounce for under-car / facade fill */}
      <Lightformer form="rect" intensity={0.5} color="#c97f4e" scale={[200, 200, 1]} position={[0, -12, 0]} rotation-x={-Math.PI / 2} />
      <Lightformer form="rect" intensity={0.4} color="#ffb478" scale={[200, 24, 1]} position={[0, 10, -120]} />
      <Lightformer form="rect" intensity={0.4} color="#ffc19a" scale={[200, 24, 1]} position={[0, 10, 120]} rotation-y={Math.PI} />
    </Environment>
  );
}

/** Fully procedural cloud layer — no external assets, warm sunset tinting */
function SkyClouds() {
  const group = useRef<THREE.Group>(null);
  const clouds = useMemo(() => {
    const r = rng(400);
    const arr: { p: [number, number, number]; s: number; rot: number; op: number; v: number }[] = [];
    // banks drifting around the sky, denser toward the sun ahead (-z)
    for (let i = 0; i < 26; i++) {
      const ahead = i < 16;
      const x = (r() - 0.5) * (ahead ? 900 : 1600);
      const y = 95 + r() * 190;
      const z = ahead ? -220 - r() * 1100 : (r() - 0.5) * 1600;
      arr.push({ p: [x, y, z], s: 130 + r() * 260, rot: r() * Math.PI * 2, op: 0.32 + r() * 0.4, v: 0.6 + r() * 1.6 });
    }
    return arr;
  }, []);
  useFrame((_, dt) => {
    if (!group.current) return;
    group.current.children.forEach((c, i) => {
      c.position.x += clouds[i].v * dt * 0.55;
      if (c.position.x > 950) c.position.x = -950;
    });
  });
  return (
    <group ref={group}>
      {clouds.map((c, i) => (
        <sprite key={i} position={c.p} scale={[c.s, c.s * 0.52, 1]}>
          <spriteMaterial
            map={cloudTexture(i % 2)}
            color={i < 16 ? "#ffd9bd" : "#efe2e6"}
            transparent
            opacity={c.op}
            depthWrite={false}
            fog={false}
            rotation={c.rot}
          />
        </sprite>
      ))}
    </group>
  );
}

function Effects({ low, sunMesh, noAo, noGod }: { low: boolean; sunMesh: THREE.Mesh | null; noAo: boolean; noGod: boolean }) {
  return (
    <EffectComposer multisampling={0} enableNormalPass={false} autoClear={false}>
      {!low && !noAo && <N8AO aoRadius={1.6} intensity={2.2} distanceFalloff={1} quality="low" halfRes color="#241408" />}
      {sunMesh && !noGod && (
        <GodRays
          sun={sunMesh}
          blendFunction={BlendFunction.SCREEN}
          samples={low ? 18 : 32}
          density={0.94}
          decay={0.92}
          weight={0.32}
          exposure={0.34}
          clampMax={0.92}
          blur
          kernelSize={KernelSize.SMALL}
        />
      )}
      <Bloom intensity={low ? 0.55 : 0.85} luminanceThreshold={0.72} luminanceSmoothing={0.28} mipmapBlur radius={0.72} />
      {/* teal-orange cinematic grade */}
      <HueSaturation saturation={0.2} hue={0.012} />
      <BrightnessContrast contrast={0.17} brightness={-0.01} />
      <ChromaticAberration offset={new THREE.Vector2(0.0006, 0.0006)} radialModulation modulationOffset={0.45} blendFunction={BlendFunction.NORMAL} />
      <Vignette eskil={false} offset={0.2} darkness={0.68} />
      <SMAA />
    </EffectComposer>
  );
}

export function Scene() {
  if (new URLSearchParams(window.location.search).has("minimal")) {
    return (
      <Canvas shadows="soft" camera={{ position: [0, 2, 5] }}>
        <ambientLight intensity={0.5} />
        <directionalLight position={[5, 5, 5]} castShadow />
        <mesh><boxGeometry args={[1, 1, 1]} /><meshStandardMaterial color="orange" /></mesh>
      </Canvas>
    );
  }
  const [dpr, setDpr] = useState(() => (navigator.maxTouchPoints > 0 ? 1 : Math.min(1.5, window.devicePixelRatio)));
  const [sunMesh, setSunMesh] = useState<THREE.Mesh | null>(null);
  const lowQ = useGame((s) => s.lowQuality);
  const setLowQ = useGame((s) => s.setLowQuality);
  const quality = lowQ ? "low" : "high";
  // debug / weak-device switches: ?q=low  ?noref=1  ?nogod=1  ?nao=1
  const flags = useMemo(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get("q") === "low") queueMicrotask(() => setLowQ(true));
    return { noref: p.has("noref"), noGod: p.has("nogod"), noAo: p.has("nao"), only: p.get("only") || undefined, noTraffic: p.has("notraffic"), noClouds: p.has("noclouds"), noFx: p.has("nofx"), noShadow: p.has("noshadow"), noSky: p.has("nosky"), noEnv: p.has("noenv") };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Canvas
      shadows={flags.noShadow ? false : "soft"}
      dpr={dpr}
      camera={{ fov: 60, near: 0.3, far: 1800, position: [0, 3, 8] }}
      gl={{
        antialias: false,
        powerPreference: "high-performance",
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.05,
        stencil: false,
        depth: true,
      }}
      style={{ position: "absolute", inset: 0, touchAction: "none" }}
    >
      {!new URLSearchParams(window.location.search).has("nopm") && <PerformanceMonitor
        onDecline={() => {
          setDpr(1);
          setLowQ(true);
        }}
        onIncline={() => setDpr(Math.min(1.75, window.devicePixelRatio))}
        flipflops={2}
      />}
      <color attach="background" args={["#e8b48a"]} />
      {/* warm sunset haze: hides the world edge, glows toward the sun */}
      <fog attach="fog" args={["#e2a878", 120, 1150]} />
      {!flags.noSky && <Sky distance={4000} sunPosition={SUN.toArray()} turbidity={3.8} rayleigh={1.9} mieCoefficient={0.005} mieDirectionalG={0.88} />}
      {!new URLSearchParams(window.location.search).has("nosun") && <SunDisc onReady={setSunMesh} />}
      <Suspense fallback={null}>
        {!flags.noEnv && <ProceduralEnvironment />}
        {!flags.noClouds && <SkyClouds />}
        {!new URLSearchParams(window.location.search).has("nolighting") && <Lighting quality={quality} />}
        {!new URLSearchParams(window.location.search).has("nocity") && <City lowQuality={lowQ || flags.noref} only={flags.only} />}
        {!flags.noTraffic && <Traffic />}
      </Suspense>
      {!flags.noFx ? <Effects low={lowQ} sunMesh={sunMesh} noAo={flags.noAo} noGod={flags.noGod} /> : null}
    </Canvas>
  );
}
