import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { focusPosition, useGame } from "../store";
import { inWorldScopeXZ, isDriveable, type WorldScope } from "../world";
import { createRainParticles, createRippleSeeds, createStarParticles, rippleAge } from "./particles";
import { createPuddles } from "./puddles";
import type { WeatherMode } from "./atmosphere";

const RAIN_VERTEX = `
  attribute float aSpeed;
  attribute float aTip;
  attribute float aLength;
  uniform float uTime;
  uniform float uHeight;
  uniform float uWind;
  varying float vFade;

  void main() {
    float y = mod(position.y - uTime * aSpeed + uHeight * 100.0, uHeight);
    vec3 p = vec3(position.x + y * uWind, y + aTip * aLength, position.z);
    vFade = smoothstep(0.0, 2.0, y) * (1.0 - smoothstep(uHeight - 3.0, uHeight, y));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const RAIN_FRAGMENT = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vFade;

  void main() {
    gl_FragColor = vec4(uColor, uOpacity * vFade);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const STAR_VERTEX = `
  attribute float aSize;
  attribute float aBrightness;
  uniform float uPixelRatio;
  varying float vBrightness;

  void main() {
    vBrightness = aBrightness;
    gl_PointSize = aSize * uPixelRatio;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const STAR_FRAGMENT = `
  uniform float uOpacity;
  varying float vBrightness;

  void main() {
    float radius = length(gl_PointCoord - vec2(0.5));
    float alpha = (1.0 - smoothstep(0.15, 0.5, radius)) * vBrightness * uOpacity;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(0.84, 0.91, 1.0, alpha);
    #include <colorspace_fragment>
  }
`;

function Rain({ low, night }: { low: boolean; night: boolean }) {
  const group = useRef<THREE.Group>(null);
  const material = useRef<THREE.ShaderMaterial>(null);
  const { camera } = useThree();
  const data = useMemo(() => createRainParticles(low ? 600 : 1500, 38, 26), [low]);
  const geometry = useMemo(() => {
    const result = new THREE.BufferGeometry();
    result.setAttribute("position", new THREE.BufferAttribute(data.positions, 3));
    result.setAttribute("aSpeed", new THREE.BufferAttribute(data.speeds, 1));
    result.setAttribute("aTip", new THREE.BufferAttribute(data.tips, 1));
    result.setAttribute("aLength", new THREE.BufferAttribute(data.lengths, 1));
    return result;
  }, [data]);
  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uHeight: { value: data.height },
    uWind: { value: 0.12 },
    uColor: { value: new THREE.Color(night ? "#9ab1c1" : "#c5d5dc") },
    uOpacity: { value: night ? 0.38 : 0.5 },
  }), [data.height, night]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame((_, delta) => {
    if (group.current) group.current.position.set(camera.position.x, 0, camera.position.z);
    if (material.current && !useGame.getState().paused) {
      material.current.uniforms.uTime.value += Math.min(delta, 0.05);
    }
  });
  return <group ref={group}>
    <lineSegments geometry={geometry} frustumCulled={false}>
      <shaderMaterial
        ref={material}
        vertexShader={RAIN_VERTEX}
        fragmentShader={RAIN_FRAGMENT}
        uniforms={uniforms}
        transparent
        depthWrite={false}
      />
    </lineSegments>
  </group>;
}

function Stars({ opacity }: { opacity: number }) {
  const group = useRef<THREE.Group>(null);
  const { camera, gl } = useThree();
  const data = useMemo(() => createStarParticles(420, 550), []);
  const geometry = useMemo(() => {
    const result = new THREE.BufferGeometry();
    result.setAttribute("position", new THREE.BufferAttribute(data.positions, 3));
    result.setAttribute("aSize", new THREE.BufferAttribute(data.sizes, 1));
    result.setAttribute("aBrightness", new THREE.BufferAttribute(data.brightness, 1));
    return result;
  }, [data]);
  const uniforms = useMemo(() => ({
    uOpacity: { value: opacity },
    uPixelRatio: { value: Math.min(gl.getPixelRatio(), 2) },
  }), [gl, opacity]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(() => {
    if (group.current) group.current.position.set(camera.position.x, 0, camera.position.z);
  });
  if (opacity <= 0) return null;
  return <group ref={group}>
    <points geometry={geometry} frustumCulled={false}>
      <shaderMaterial
        vertexShader={STAR_VERTEX}
        fragmentShader={STAR_FRAGMENT}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  </group>;
}

function createPuddleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to create puddle texture");
  const gradient = context.createRadialGradient(128, 128, 18, 128, 128, 120);
  gradient.addColorStop(0, "rgba(138,162,176,.88)");
  gradient.addColorStop(0.58, "rgba(102,130,148,.66)");
  gradient.addColorStop(0.86, "rgba(86,112,130,.28)");
  gradient.addColorStop(1, "rgba(86,112,130,0)");
  context.fillStyle = gradient;
  context.beginPath();
  context.moveTo(14, 124);
  context.bezierCurveTo(22, 58, 72, 32, 128, 22);
  context.bezierCurveTo(188, 10, 248, 62, 236, 128);
  context.bezierCurveTo(226, 178, 184, 234, 126, 228);
  context.bezierCurveTo(58, 224, 8, 180, 14, 124);
  context.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const transform = new THREE.Object3D();
const instanceColor = new THREE.Color();

function WetPatches({ scope }: { scope: WorldScope }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const puddles = useMemo(() => createPuddles().filter((p) => inWorldScopeXZ(p.x, p.z, scope, -3, -3)), [scope]);
  const texture = useMemo(createPuddleTexture, []);
  useEffect(() => () => texture.dispose(), [texture]);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    puddles.forEach((puddle, i) => {
      transform.position.set(puddle.x, 0.021, puddle.z);
      transform.rotation.set(-Math.PI / 2, 0, puddle.angle);
      transform.scale.set(puddle.width, puddle.length, 1);
      transform.updateMatrix();
      mesh.current!.setMatrixAt(i, transform.matrix);
      instanceColor.setScalar(puddle.brightness);
      mesh.current!.setColorAt(i, instanceColor);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
  }, [puddles]);
  return <instancedMesh ref={mesh} args={[undefined, undefined, Math.max(1, puddles.length)]}>
    <planeGeometry />
    <meshStandardMaterial
      map={texture}
      color="#9fb4be"
      transparent
      opacity={0.72}
      roughness={0.02}
      metalness={0.2}
      envMapIntensity={2.55}
      depthWrite={false}
      polygonOffset
      polygonOffsetFactor={-1}
    />
  </instancedMesh>;
}

function Ripples({ low, scope }: { low: boolean; scope: WorldScope }) {
  const group = useRef<THREE.Group>(null);
  const mesh = useRef<THREE.InstancedMesh>(null);
  const elapsed = useRef(0);
  const seeds = useMemo(() => createRippleSeeds(low ? 15 : 32, 18), [low]);
  useFrame((_, delta) => {
    if (!group.current || !mesh.current) return;
    if (!useGame.getState().paused) elapsed.current += Math.min(delta, 0.05);
    const focus = focusPosition();
    group.current.position.set(focus.x, 0, focus.z);
    seeds.forEach((seed, i) => {
      const age = rippleAge(elapsed.current, seed);
      const visible = isDriveable(focus.x + seed.x, focus.z + seed.z, scope) && age < 0.85;
      const scale = visible ? seed.radius * (0.35 + age) : 0.0001;
      transform.position.set(seed.x, 0.035, seed.z);
      transform.rotation.set(-Math.PI / 2, 0, 0);
      transform.scale.set(scale, scale, 1);
      transform.updateMatrix();
      mesh.current!.setMatrixAt(i, transform.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  return <group ref={group}>
    <instancedMesh ref={mesh} args={[undefined, undefined, seeds.length]} frustumCulled={false}>
      <ringGeometry args={[0.88, 1, 20]} />
      <meshBasicMaterial color="#c4dbe0" transparent opacity={0.34} depthWrite={false} />
    </instancedMesh>
  </group>;
}

export function WeatherEffects({
  weather,
  stars,
  low,
  night,
  scope = "full",
}: {
  weather: WeatherMode;
  stars: number;
  low: boolean;
  night: boolean;
  scope?: WorldScope;
}) {
  return <>
    {stars > 0 && <Stars opacity={stars} />}
    {weather === "rain" && <>
      <WetPatches scope={scope} />
      <Rain low={low} night={night} />
      <Ripples low={low} scope={scope} />
    </>}
  </>;
}
